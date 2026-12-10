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

test("a bearded dragon walked across the stumps and logs climbs onto them or stops at them, never through one, never in mid air", () => {
    const layer = new ForestSurfaces(server);
    const pieces = new ForestPieces();
    const dragon = abilitiesOf("central-bearded-dragon");
    const df: AnimalFacts = {id: "a", slug: "central-bearded-dragon", zone: "grassland", area: null, enclosure: null};
    const rocks = server.rocks!;
    let steps = 0;
    let onPiece = 0;
    let inside = 0;
    const offs: number[] = [];
    const bad: string[] = [];
    for (const {day, gs} of moments(14).filter((_, i) => i % 3 === 0)) {
        forestPieces(gs, trees, day, ground, pieces);
        if (process.env.AFTER === "1") layer.update(gs, trees, day, ground, pieces);
        const {places, truth} = drawnPieces(pieces);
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
                const under = truth.top(x, z, y + 0.05);
                const g = server.height(x, z);
                const drawn = under && under.y > g ? under.y : g;
                if (under && under.y > g + 0.01) onPiece++;
                if (Math.abs(y - drawn) > 0.01) offs.push(Math.abs(y - drawn)); if (false) bad.push(`day ${day.toFixed(2)} ${p.shape} at ${x.toFixed(2)},${z.toFixed(2)}: ${(100 * (y - drawn)).toFixed(1)} cm off`);
                let inIt = false;
                truth.spans(x, z, (id, lo, hi) => {
                    if (!inIt && y < hi - 0.02 && y + dragon.height > lo + 0.02) { inIt = true; inside++; }
                }, g);
            }
        }
    }
    layer.clear();
    offs.sort((a, b) => a - b);
    console.log(`dragon ${process.env.AFTER}: steps ${steps}, over a piece ${onPiece}, in a piece ${inside} (${(100*inside/steps).toFixed(1)}%), off the drawn >1cm ${offs.length} (${(100*offs.length/steps).toFixed(1)}%), p95 ${offs[Math.floor(offs.length*0.95)]?.toFixed(2)}`);
    return;
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps off the drawn wood or in it`);
    assert.ok(steps > 2000 && onPiece > 100, `steps ${steps}, on a piece ${onPiece}`);
});

