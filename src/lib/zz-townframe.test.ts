// Probe (never commit): the town zoo's drawn rocks vs what the town's control terrain stands a body on, walks it into.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {Matrix4, Quaternion, Vector3} from "three";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {RockSurfaces, type RockPlace, type RockShape} from "@/ark-control/rock-surfaces";
import {townBuildData} from "@/ark-scene/islands/town/render/index";
import {rockShape, ROCK_STRIDE} from "@/ark-scene/islands/town/render/rock-instances";
import {ROCK_VARIANTS} from "@/ark-scene/rock-shapes";

const q = (v: number[], p: number) => (v.length ? v.slice().sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(p * v.length))] : NaN);
const EVERY = Number(process.env.EVERY ?? 3);

test("town rocks probe", {timeout: 3_600_000}, async () => {
    const src = await openIsland("town", {code: "probe"});
    const server = new LazyTerrain(src, 1 << 22);
    const data = townBuildData();
    const rec: number[] = [];
    data.zoo.chunks.forEach((c) => c.solid.rocks?.forEach((v) => rec.push(v)));
    const n = rec.length / ROCK_STRIDE;
    const shapes = new Map<string, RockShape>();
    const places: RockPlace[] = [];
    const m = new Matrix4();
    for (let i = 0; i < n; i++) {
        const o = i * ROCK_STRIDE;
        const key = (Math.round(rec[o + 10]) % ROCK_VARIANTS.boulder) * 8 + Math.round(rec[o + 11]);
        const name = `zoo-rock:${key}`;
        if (!shapes.has(name)) {
            const g = rockShape(Math.floor(key / 8), key % 8);
            shapes.set(name, {positions: Float32Array.from(g.getAttribute("position").array as Float32Array), index: Uint32Array.from(g.getIndex()!.array)});
        }
        m.compose(new Vector3(rec[o], rec[o + 1], rec[o + 2]), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -rec[o + 6]), new Vector3(rec[o + 3], rec[o + 4], rec[o + 5]));
        places.push({id: `zoo-rock:${i}`, shape: name, m: Array.from(m.elements)});
    }
    const truth = new RockSurfaces(shapes, places);
    console.log("zoo rocks", n, "shapes", shapes.size, "x range", Math.min(...places.map((p) => p.m[12])).toFixed(0), Math.max(...places.map((p) => p.m[12])).toFixed(0), "town half", src.half);
    let near = 0, nearRock = 0;
    const kindsNear: Record<string, number> = {};
    for (const p of places) {
        const ss = server.solids?.near(p.m[12], p.m[14], 0.6) ?? [];
        if (ss.length) near++;
        const r = ss.find((s) => s.kind === "rock");
        if (r) nearRock++;
        for (const s of ss) kindsNear[s.id.replace(/[:\-]?\d+/g, "#").slice(0, 40)] = (kindsNear[s.id.replace(/[:\-]?\d+/g, "#").slice(0, 40)] ?? 0) + 1;
    }
    console.log("rocks with a solid within 0.6 m", near, "a rock solid", nearRock, Object.entries(kindsNear).sort((a, b) => b[1] - a[1]).slice(0, 12));
    return;
    // A: standing on a rock: the drawn top vs the control's.
    const stand: number[] = [];
    let pts = 0;
    const kinds: Record<string, number> = {};
    for (const p of places.filter((_, k) => k % EVERY === 0)) {
        const sx = Math.hypot(p.m[0], p.m[1], p.m[2]);
        const sz = Math.hypot(p.m[8], p.m[9], p.m[10]);
        for (let i = -3; i <= 3; i++)
            for (let j = -3; j <= 3; j++) {
                const x = p.m[12] + (i / 3.5) * sx;
                const z = p.m[14] + (j / 3.5) * sz;
                const g = server.height(x, z);
                const top = truth.top(x, z)?.y;
                if (top === undefined || top < g + 0.03) continue;
                const cell = server.cell(x, z);
                if (!cell || cell.depth > 0) continue;
                pts++;
                const st = standingCell(server, x, z, "ground", top + 0.3);
                const gap = st.ground - top;
                stand.push(Math.abs(gap));
                const k = Math.abs(gap) < 0.02 ? "on" : gap > 0 ? "mid-air" : "sunk in";
                kinds[k] = (kinds[k] ?? 0) + 1;
            }
    }
    console.log(`stand on a rock: ${pts} points, p50 ${q(stand, 0.5).toFixed(2)} p95 ${q(stand, 0.95).toFixed(2)} max ${q(stand, 1).toFixed(2)} m`, kinds);
    // B: walked across: steps inside the drawn rock, off the drawn surface.
    for (const slug of (process.env.SLUGS ?? "common-wall-lizard,red-fox").split(",")) {
        const a = abilitiesOf(slug);
        const facts: AnimalFacts = {id: "p", slug, zone: "grassland" as never, area: null, enclosure: null};
        let steps = 0;
        let inside = 0;
        let off = 0;
        let lines = 0;
        let stopped = 0;
        const offs: number[] = [];
        for (const p of places.filter((_, k) => k % EVERY === 0)) {
            const cx = p.m[12];
            const cz = p.m[14];
            const R = Math.max(Math.hypot(p.m[0], p.m[2]), Math.hypot(p.m[8], p.m[10])) + 0.5;
            for (const h of [0.0371, 1.6079]) {
                lines++;
                const dx = Math.sin(h);
                const dz = Math.cos(h);
                let x = cx - dx * R;
                let z = cz - dz * R;
                let st0 = standingCell(server, x, z, "ground", server.height(x, z));
                if (!st0.cell || st0.cell.depth > 0) continue;
                let y = st0.ground;
                for (let s = 0.02; s <= 2 * R; s += 0.02) {
                    const nx = cx - dx * R + dx * s;
                    const nz = cz - dz * R + dz * s;
                    const st = standingCell(server, nx, nz, "ground", rockStepOnto(a, server, nx, nz, y) ?? y);
                    if (!st.cell || pathVerdict(a, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) {
                        stopped++;
                        break;
                    }
                    x = nx;
                    z = nz;
                    y = st.ground;
                    steps++;
                    const g = server.height(x, z);
                    const under = truth.top(x, z, y + 0.05)?.y;
                    const drawn = under !== undefined && under > g ? under : g;
                    if (Math.abs(y - drawn) > 0.02) {
                        off++;
                        offs.push(Math.abs(y - drawn));
                    }
                    let inIt = false;
                    truth.spans(x, z, (_id, lo, hi) => (inIt ||= y < hi - 0.02 && y + a.height > lo + 0.02), g);
                    if (inIt) inside++;
                }
            }
        }
        console.log(`${slug}: lines ${lines}, stopped ${stopped}, steps ${steps}, inside a drawn rock ${((100 * inside) / steps).toFixed(1)}%, off the drawn >2cm ${((100 * off) / steps).toFixed(1)}% (p95 ${q(offs, 0.95).toFixed(2)}, max ${q(offs, 1).toFixed(2)} m)`);
    }
});
