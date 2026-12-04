import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import stands from "@/ark-scene/positions/forest-stands.json";
import {inStand, loggingsAround, type Logging, type StandTable} from "@/ark-scene/positions/forestry";
import {saplingScale, treeFate} from "@/ark-scene/forestry/forest-state";
import {ForestPieces, forestPieces} from "@/ark-scene/forestry/forest-pieces";
import {forestStandTrees} from "@/ark-scene/forestry/forest-stand-trees";
import {drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {worldSampler} from "@/ark-scene/world-sampler";
import {ForestSurfaces, forestShapes, type ForestTree} from "@/ark-control/forest";
import {forestAt} from "@/ark-control/forest-live";
import {LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {limbLinesOf} from "@/ark-control/limb-lines";
import {openIsland} from "@/ark-control/islands";
import {RockSurfaces, type RockPlace} from "@/ark-control/rock-surfaces";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {practiceWildSource} from "@/ark-practice/terrain";

/**
 * Logging as drawn (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "forest stumps, buttress stumps and
 * branches on the ground: solid as drawn"). The record fells a stand of the wild island about once a real day; the scene
 * draws the felled tree gone, its stump (an emergent's with its fins), its log, limbs and the stacked pile, and a sapling
 * growing back. The walkers' terrain was the trees as they stand: over 60 sampled moments an invisible trunk stood over
 * 66.5 % of the points round a stump, a climber's ceiling stood up to 23.9 m over what is drawn there, 21.9 % of the
 * points round a felled tree had a perch in the air (p95 21.8 m), 97.8 % of a sapling's perches were over its drawn
 * crown (p95 16.1 m), and no stump, log or limb was known at all (walked through). Now (`ark-control/forest.ts`) the
 * page's terrains (practice and live) and the server's follow the same pieces at the same moment.
 */

const table = stands as unknown as StandTable;
const FROM = 303;
let island: CellSource;
let server: LazyTerrain;
let trees: ForestTree[];
const ground = (x: number, z: number) => server.height(x, z);

type Moment = {day: number; gs: Logging[]; felled: ForestTree[]; growing: Array<{t: ForestTree; s: number}>};
/** Moments with something felled or growing, from the switch-on day. */
function moments(count: number): Moment[] {
    const out: Moment[] = [];
    let day = FROM;
    for (let n = 0; n < 4000 && out.length < count; n++, day += 0.337) {
        const gs = loggingsAround(table, FROM, day);
        const felled: ForestTree[] = [];
        const growing: Array<{t: ForestTree; s: number}> = [];
        for (const t of trees) {
            const g = gs.find((l) => inStand(l, t.x, t.z));
            if (!g) continue;
            const f = treeFate(g, t.x, t.z, day);
            if (f.state === "falling" || f.state === "log" || f.state === "stump") felled.push(t);
            else if (f.state === "sapling" && f.growth < 1) growing.push({t, s: saplingScale(f.growth)});
        }
        if (felled.length || growing.length) out.push({day, gs, felled, growing});
    }
    return out;
}

/** A tree's trunk as built (the island's: its host), or null. */
function hostOf(t: ForestTree): string | null {
    const o = t.root ?? t;
    let best = Math.max(1, t.trunk * 2);
    let host: string | null = null;
    for (const s of server.solids?.near(o.x, o.z, best) ?? []) {
        if (s.kind !== "trunk" || s.shape !== "circle" || !s.id.startsWith("trunk:")) continue;
        const d = Math.hypot(s.x - o.x, s.z - o.z);
        if (d < best) {
            best = d;
            host = s.id.slice("trunk:".length);
        }
    }
    return host;
}

/** The pieces as drawn, by themselves. */
function drawnPieces(pieces: ForestPieces): {places: RockPlace[]; truth: RockSurfaces} {
    const places: RockPlace[] = [];
    for (const [k, shape] of [["stumps", "forest:stump"], ["buttresses", "forest:buttress"], ["logs", "forest:log"], ["limbs", "forest:limb"], ["pile", "forest:log"]] as const) {
        const list = pieces[k];
        for (let i = 0; i < list.n; i++) places.push({id: `${k}:${i}`, shape, m: Array.from(list.m[i].elements)});
    }
    return {places, truth: new RockSurfaces(new Map(forestShapes()), places)};
}

before(async () => {
    island = await openIsland("wild", {code: "test"});
    server = new LazyTerrain(island, 1 << 21);
    trees = forestStandTrees(table);
});

test("the stands' trees are the island's: every one found by its trunk as built", () => {
    assert.ok(trees.length > 100, `trees in the stands: ${trees.length}`);
    const lost = trees.filter((t) => !hostOf(t));
    assert.deepEqual(lost.slice(0, 3), [], `${lost.length} trees with no trunk as built`);
});

test("a felled tree leaves no trunk, no hold and no perch where it stood; a sapling's are its drawn size; the stumps, logs and limbs are known as drawn", () => {
    const layer = new ForestSurfaces(server);
    const pieces = new ForestPieces();
    const bad: string[] = [];
    let trunkPts = 0;
    let piecePts = 0;
    let saplingPts = 0;
    for (const {day, gs, felled, growing} of moments(14)) {
        forestPieces(gs, trees, day, ground, pieces);
        layer.update(gs, trees, day, ground, pieces);
        const {places, truth} = drawnPieces(pieces);
        const felledHosts = new Set(felled.map(hostOf));
        const growHosts = new Set(growing.map(({t}) => hostOf(t)));
        for (const t of felled) {
            const o = t.root ?? t;
            for (let k = 0; k < 12; k++) {
                const a = (k / 12) * Math.PI * 2;
                const x = o.x + Math.cos(a) * (t.trunk + 0.25);
                const z = o.z + Math.sin(a) * (t.trunk + 0.25);
                const top = Math.max(server.height(x, z), truth.top(x, z)?.y ?? -Infinity);
                trunkPts++;
                if (server.solids?.hit(x, z, top + 0.3, {radius: 0.15, height: 0.4})?.kind === "trunk") bad.push(`day ${day.toFixed(2)}: a trunk over the stump at ${x.toFixed(1)},${z.toFixed(1)}`);
                // (The climb there: no higher than what is drawn, its standing neighbours' included.)
                const c = server.cell(x, z);
                let others = top;
                for (const pl of server.trees?.near(x, z, 0.9) ?? []) if (!felledHosts.has(pl.host) && !growHosts.has(pl.host)) others = Math.max(others, pl.y);
                for (const s of server.solids?.near(x, z, 0.6) ?? []) if (s.kind === "trunk" && !felledHosts.has(s.id.slice(6))) others = Math.max(others, s.y1);
                // (And a standing neighbour's limb over it, in to its trunk: `limb-lines.ts`, a felled tree's gone with it.)
                if (server.trees && server.solids) others = Math.max(others, limbLinesOf(server.trees, server.solids).top(x, z, server.trees));
                if (c && c.climbTop > 0 && c.height + c.climbTop > others + 0.01) bad.push(`day ${day.toFixed(2)}: a climb ${(c.height + c.climbTop - others).toFixed(2)} m over the drawn at ${x.toFixed(1)},${z.toFixed(1)}`);
            }
            for (let i = -4; i <= 4; i++)
                for (let j = -4; j <= 4; j++) {
                    for (const pl of server.trees?.near(o.x + i, o.z + j, 0.9) ?? []) if (felledHosts.has(pl.host)) bad.push(`day ${day.toFixed(2)}: a felled tree's place at ${pl.x.toFixed(1)},${pl.y.toFixed(1)},${pl.z.toFixed(1)}`);
                }
        }
        for (const {t, s} of growing) {
            const o = t.root ?? t;
            const drawnTop = o.y + t.height * s;
            for (let i = -3; i <= 3; i++)
                for (let j = -3; j <= 3; j++)
                    for (const pl of server.trees?.near(o.x + i, o.z + j, 0.9) ?? []) {
                        if (!growHosts.has(pl.host)) continue;
                        saplingPts++;
                        if (pl.y > drawnTop + 0.3) bad.push(`day ${day.toFixed(2)}: a sapling's place ${(pl.y - drawnTop).toFixed(2)} m over its drawn top`);
                    }
        }
        for (const p of places) {
            const m = p.m;
            const long = p.shape === "forest:log" || p.shape === "forest:limb";
            for (let k = 0; k < 9; k++) {
                const lx = (k % 3) / 2 - 0.5;
                const lz = Math.floor(k / 3) / 2 - 0.5;
                const a = long ? 0.1 + 0.8 * ((k % 3) / 2) : lx * 0.8;
                const x = m[12] + m[0] * a + m[8] * lz * 0.6;
                const z = m[14] + m[2] * a + m[10] * lz * 0.6;
                const g = server.height(x, z);
                let span: [number, number] | null = null;
                truth.spans(x, z, (_id, lo, hi) => {
                    if (hi > g + 0.05 && !span) span = [lo, hi];
                }, g);
                if (!span) continue;
                piecePts++;
                const mid = (Math.max(span[0], g) + span[1]) / 2;
                let known = false;
                server.rocks?.spans(x, z, (id, lo, hi) => (known ||= id.startsWith("forest:") && lo <= mid && hi >= mid), g);
                if (!known) bad.push(`day ${day.toFixed(2)}: ${p.shape} at ${x.toFixed(2)},${z.toFixed(2)} not known`);
                const top = truth.top(x, z)?.y;
                if (top !== undefined && top > g + 0.05) {
                    const landed = standingCell(server, x, z, "ground", top + 0.3).ground;
                    if (Math.abs(landed - top) > 0.01) bad.push(`day ${day.toFixed(2)}: a landing on ${p.shape} ${(landed - top).toFixed(2)} m off its top`);
                }
            }
        }
    }
    layer.clear();
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} wrong`);
    assert.ok(trunkPts > 600 && piecePts > 2000 && saplingPts > 100, `points: round stumps ${trunkPts}, in pieces ${piecePts}, sapling places ${saplingPts}`);
});

test("logging off, the terrain is as built again", () => {
    const layer = new ForestSurfaces(server);
    const [m] = moments(1);
    const o = m.felled[0] ?? m.growing[0].t;
    const before = {solids: server.solids!.near(o.x, o.z, 6).length, places: server.trees!.near(o.x, o.z, 6).length, cell: server.cell(o.x + 1, o.z)};
    layer.update(m.gs, trees, m.day, ground);
    layer.clear();
    assert.deepEqual({solids: server.solids!.near(o.x, o.z, 6).length, places: server.trees!.near(o.x, o.z, 6).length, cell: server.cell(o.x + 1, o.z)}, before);
    let extras = 0;
    server.rocks!.spans(o.x, o.z, (id) => (extras += id.startsWith("forest:") ? 1 : 0), server.height(o.x, o.z));
    assert.equal(extras, 0);
});

test("a bearded dragon walked across the stumps and logs climbs onto them or stops at them, never through one, never in mid air", () => {
    const layer = new ForestSurfaces(server);
    const pieces = new ForestPieces();
    const dragon = abilitiesOf("central-bearded-dragon");
    const df: AnimalFacts = {id: "a", slug: "central-bearded-dragon", zone: "grassland", area: null, enclosure: null};
    const rocks = server.rocks!;
    let steps = 0;
    let onPiece = 0;
    const bad: string[] = [];
    for (const {day, gs} of moments(14).filter((_, i) => i % 3 === 0)) {
        forestPieces(gs, trees, day, ground, pieces);
        layer.update(gs, trees, day, ground, pieces);
        const {places} = drawnPieces(pieces);
        for (const p of places.filter((q) => q.shape !== "forest:limb")) {
            const cx = p.m[12];
            const cz = p.m[14];
            const along = Math.atan2(p.m[0], p.m[2]);
            const h = along + Math.PI / 2;
            const dx = Math.sin(h);
            const dz = Math.cos(h);
            const L = 2.5;
            let x = cx - dx * L;
            let z = cz - dz * L;
            let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
            for (let s = 0.02; s <= 2 * L; s += 0.02) {
                const nx = cx - dx * L + dx * s;
                const nz = cz - dz * L + dz * s;
                const st = standingCell(server, nx, nz, "ground", rockStepOnto(dragon, server, nx, nz, y) ?? y);
                if (pathVerdict(dragon, df, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                x = nx;
                z = nz;
                y = st.ground;
                if (st.cell?.onRock && !st.cell.rockNormal) continue;
                steps++;
                const under = rocks.top(x, z, y + 0.05);
                const g = server.height(x, z);
                const drawn = under && under.y > g ? under.y : g;
                if (under?.id.startsWith("forest:") && under.y > g + 0.01) onPiece++;
                if (Math.abs(y - drawn) > 0.01) bad.push(`day ${day.toFixed(2)} ${p.shape} at ${x.toFixed(2)},${z.toFixed(2)}: ${(100 * (y - drawn)).toFixed(1)} cm off`);
                rocks.spans(x, z, (id, lo, hi) => {
                    if (id.startsWith("forest:") && y < hi - 0.02 && y + dragon.height > lo + 0.02) bad.push(`day ${day.toFixed(2)} ${id} at ${x.toFixed(2)},${z.toFixed(2)}: in it`);
                }, g);
            }
        }
    }
    layer.clear();
    console.log(`dragon: steps ${steps}, on a piece ${onPiece}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps off the drawn wood or in it`);
    assert.ok(steps > 2000 && onPiece > 100, `steps ${steps}, on a piece ${onPiece}`);
});

test("the page's terrains and the server's know the same logging: the pieces on the drawn ground, practice's wild terrain, the server's clock", () => {
    const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    const onPage = new ForestSurfaces(practice);
    const onServer = new ForestSurfaces(server);
    const page = new ForestPieces();
    const DAY_MS = (24 * 3600 * 1000 * 14) / 365;
    const start = Date.UTC(2026, 0, 1);
    const clock = forestAt(table, FROM, (ms) => (ms - start) / DAY_MS, ground);
    let checked = 0;
    for (const {day, gs} of moments(8)) {
        // (The scene's pieces stand on the drawn ground; the server's on its terrain's: the same on the wild island.)
        forestPieces(gs, trees, day, (x, z) => drawnGroundHeight(x, z), page);
        const now = clock(start + day * DAY_MS)!;
        assert.ok(now && Math.abs(now.day - day) < 1e-6);
        for (const k of ["stumps", "buttresses", "logs", "limbs", "pile"] as const) {
            assert.equal(now.pieces[k].n, page[k].n, `${k} on day ${day}`);
            for (let i = 0; i < page[k].n; i++) {
                const a = page[k].m[i].elements;
                const b = now.pieces[k].m[i].elements;
                for (let e = 0; e < 16; e++) assert.ok(Math.abs(a[e] - b[e]) < 0.01, `${k} ${i} [${e}] page ${a[e]} server ${b[e]}`);
            }
        }
        onPage.update(gs, trees, day, ground, page);
        onServer.update(now.loggings, now.trees, now.day, now.ground, now.pieces);
        for (const p of drawnPieces(page).places) {
            for (let k = 0; k < 6; k++) {
                const x = p.m[12] + Math.cos(k * 2.4) * 0.1 * k;
                const z = p.m[14] + Math.sin(k * 2.4) * 0.1 * k;
                assert.equal(standingCell(practice, x, z, "ground", 1000).ground, standingCell(server, x, z, "ground", 1000).ground, `at ${x},${z} on day ${day}`);
                checked++;
            }
        }
    }
    onPage.clear();
    onServer.clear();
    assert.equal(clock(start + (FROM - 1) * DAY_MS), null, "before the switch-on day: none");
    assert.ok(checked > 500, `points: ${checked}`);
});
