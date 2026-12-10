import "@/lib/ark-world-v3-first";
import test from "node:test";
import stands from "@/ark-scene/positions/forest-stands.json";
import {loggingsAround, inStand, type StandTable} from "@/ark-scene/positions/forestry";
import {saplingScale, treeFate} from "@/ark-scene/forestry/forest-state";
import {ForestPieces, forestPieces} from "@/ark-scene/forestry/forest-pieces";
import {forestStandTrees} from "@/ark-scene/forestry/forest-stand-trees";
import {ForestSurfaces, forestShapes} from "@/ark-control/forest";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {RockSurfaces, type RockPlace} from "@/ark-control/rock-surfaces";

const AFTER = process.env.AFTER === "1";
const q = (a: number[], p: number) => (a.length ? a.slice().sort((u, v) => u - v)[Math.min(a.length - 1, Math.floor(p * a.length))] : 0);

test("forest probe", async () => {
    const island = await openIsland("wild", {code: "test"});
    const server = new LazyTerrain(island, 1 << 21);
    const table = stands as unknown as StandTable;
    const trees = forestStandTrees(table);
    const ground = (x: number, z: number) => server.height(x, z);
    const layer = new ForestSurfaces(server);
    const pieces = new ForestPieces();
    const res = {dbg: 0, resolved: 0, wanted: 0, trunkWall: 0, trunkPts: 0, climbGap: [] as number[], perchAir: 0, perchPts: 0, perchGap: [] as number[], saplingGap: [] as number[], saplingPts: 0, pieceIn: 0, piecePts: 0, landGap: [] as number[], days: 0};
    let day = 303;
    for (let n = 0; n < 4000 && res.days < 60; n++, day += 0.137) {
        const gs = loggingsAround(table, 303, day);
        if (!gs.length) continue;
        forestPieces(gs, trees, day, ground, pieces);
        const felled = trees.filter((t) => gs.some((g) => inStand(g, t.x, t.z) && ["falling", "log", "stump"].includes(treeFate(g, t.x, t.z, day).state)));
        const growing = trees.flatMap((t) => {
            const g = gs.find((g) => inStand(g, t.x, t.z));
            const f = g ? treeFate(g, t.x, t.z, day) : null;
            return f && f.state === "sapling" && f.growth < 1 ? [{t, s: saplingScale(f.growth)}] : [];
        });
        if (!felled.length && !growing.length) continue;
        res.days++;
        layer.clear();
        const hostOf = (t: (typeof trees)[number]) => {
            const o = t.root ?? t;
            let best = Math.max(1, t.trunk * 2);
            let host: string | null = null;
            for (const s of server.solids?.near(o.x, o.z, best) ?? []) {
                if (s.kind !== "trunk" || s.shape !== "circle") continue;
                const d = Math.hypot(s.x - o.x, s.z - o.z);
                if (d < best) {
                    best = d;
                    host = s.id.slice(6);
                }
            }
            return host;
        };
        const felledHosts = new Set(felled.map(hostOf).filter((h): h is string => Boolean(h)));
        const growHosts = new Set(growing.map(({t}) => hostOf(t)).filter((h): h is string => Boolean(h)));
        res.resolved += felledHosts.size + growHosts.size;
        res.wanted += felled.length + growing.length;
        if (AFTER) layer.update(gs, trees, day, ground, pieces);
        // Truth: the pieces as drawn.
        const places: RockPlace[] = [];
        for (const [k, shape] of [["stumps", "forest:stump"], ["buttresses", "forest:buttress"], ["logs", "forest:log"], ["limbs", "forest:limb"], ["pile", "forest:log"]] as const) {
            const list = pieces[k];
            for (let i = 0; i < list.n; i++) places.push({id: `${k}:${i}`, shape, m: Array.from(list.m[i].elements)});
        }
        const truth = new RockSurfaces(new Map(forestShapes()), places);
        // A: at a felled tree's foot, an invisible trunk over the stump, and the climb ceiling over what is drawn.
        for (const t of felled) {
            const o = t.root ?? t;
            for (let k = 0; k < 12; k++) {
                const a = (k / 12) * Math.PI * 2;
                const x = o.x + Math.cos(a) * (t.trunk + 0.25), z = o.z + Math.sin(a) * (t.trunk + 0.25);
                const g = server.height(x, z);
                const top = Math.max(g, truth.top(x, z)?.y ?? -Infinity);
                res.trunkPts++;
                if (server.solids?.hit(x, z, top + 0.3, {radius: 0.15, height: 0.4})?.kind === "trunk") res.trunkWall++;
                const c = server.cell(x, z);
                // (What the standing neighbours give there: their places over the point, their trunks beside it.)
                let others = top;
                for (const pl of server.trees?.near(x, z, 0.9) ?? []) if (!felledHosts.has(pl.host) && !growHosts.has(pl.host)) others = Math.max(others, pl.y);
                for (const s of server.solids?.near(x, z, 0.6) ?? []) if (s.kind === "trunk" && !felledHosts.has(s.id.slice(6))) others = Math.max(others, s.y1);
                if (c && c.climbTop > 0) res.climbGap.push(Math.max(0, c.height + c.climbTop - others));
                else res.climbGap.push(0);
            }
            // B: perches over it (nothing drawn up there).
            for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
                const x = o.x + i, z = o.z + j;
                res.perchPts++;
                let p = -Infinity;
                for (const pl of server.trees?.near(x, z, 0.9) ?? []) if (felledHosts.has(pl.host)) p = Math.max(p, pl.y);
                const top = Math.max(server.height(x, z), truth.top(x, z)?.y ?? -Infinity);
                if (p > top + 0.3) {
                    res.perchAir++;
                    res.perchGap.push(p - top);
                }
            }
        }
        // B': a sapling's perches over its drawn height.
        for (const {t, s} of growing) {
            const o = t.root ?? t;
            const drawnTop = o.y + t.height * s;
            for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
                let p = -Infinity;
                for (const pl of server.trees?.near(o.x + i, o.z + j, 0.9) ?? []) if (growHosts.has(pl.host)) p = Math.max(p, pl.y);
                if (!Number.isFinite(p)) continue;
                res.saplingPts++;
                res.saplingGap.push(Math.max(0, p - drawnTop));
            }
        }
        // C: inside the pieces: does the terrain know the rock there? and a landing on a piece's top.
        for (const p of places) {
            const m = p.m;
            for (let k = 0; k < 9; k++) {
                const lx = (k % 3) / 2 - 0.5, lz = Math.floor(k / 3) / 2 - 0.5;
                // (Points across the piece: along its own x and z axes, its middle height.)
                const x = m[12] + m[0] * (p.shape === "forest:log" || p.shape === "forest:limb" ? 0.1 + 0.8 * ((k % 3) / 2) : lx * 0.8) + m[8] * lz * 0.6;
                const z = m[14] + m[2] * (p.shape === "forest:log" || p.shape === "forest:limb" ? 0.1 + 0.8 * ((k % 3) / 2) : lx * 0.8) + m[10] * lz * 0.6;
                const g = server.height(x, z);
                let span: [number, number] | null = null;
                truth.spans(x, z, (_id, lo, hi) => {
                    if (hi > g + 0.05 && !span) span = [lo, hi];
                }, g);
                if (!span) continue;
                res.piecePts++;
                const mid = (Math.max(span[0], g) + span[1]) / 2;
                let known = false;
                server.rocks?.spans(x, z, (id, lo, hi) => (known ||= id.startsWith("forest:") && lo <= mid && hi >= mid), g);
                if (known) res.pieceIn++;
                const top = truth.top(x, z)?.y;
                if (top !== undefined && top > g + 0.05) res.landGap.push(Math.abs(standingCell(server, x, z, "ground", top + 0.3).ground - top));
            }
        }
    }
    const f = (a: number[]) => `p95 ${q(a, 0.95).toFixed(2)} max ${q(a, 1).toFixed(2)}`;
    console.log(AFTER ? "AFTER" : "BEFORE", "days", res.days, "trees with a host", res.resolved, "of", res.wanted);
    console.log("felled: an invisible trunk over the stump", `${((100 * res.trunkWall) / Math.max(res.trunkPts, 1)).toFixed(1)}% of ${res.trunkPts}`, "| climb ceiling over the drawn (m)", f(res.climbGap));
    console.log("felled: perch in the air", `${((100 * res.perchAir) / Math.max(res.perchPts, 1)).toFixed(1)}% of ${res.perchPts}`, f(res.perchGap));
    console.log("sapling: perch over its drawn crown (m)", f(res.saplingGap), "of", res.saplingPts, "share > 0.3 m", `${((100 * res.saplingGap.filter((g) => g > 0.3).length) / Math.max(res.saplingGap.length, 1)).toFixed(1)}%`);
    console.log("pieces: the terrain knows the drawn piece", `${((100 * res.pieceIn) / Math.max(res.piecePts, 1)).toFixed(1)}% of ${res.piecePts}`, "| landing off its top (m)", f(res.landGap));
});
