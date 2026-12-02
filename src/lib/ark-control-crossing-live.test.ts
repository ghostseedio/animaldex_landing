/**
 * PC-FEEL item 6, live tree crossings (coordinator 70 for the owner: "a monkey, a squirrel and a sloth crossing live with
 * 0 corrections"). The page's live mover and ark-control build the same canopy range round the session's start
 * (`canopy-live.ts`); up in its tree, the arrows alone (no Space) take it to the next tree on its kind's own crossing,
 * and every pose at 10 Hz passes the server's own check (`validatePose` with that range). The drawn places are the
 * range's holds (lane SURFACES' trees in the atlas carry the same lod0 attach points).
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {liveCanopyRange, liveCanopyWay, sessionRanges, type CanopyRangeSource} from "@/ark-control/canopy-live";
import {rangeCrossesFrom, rangeHoldNear, type CanopyRange, type RangeHop} from "@/ark-scene/positions/canopy-range";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {CELL, WATER_KIND, cellAtPoint, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";

const DIR = "src/ark-scene/positions";
const ways = JSON.parse(readFileSync(`${DIR}/canopy-ways.json`, "utf8"));
const source = (key: "v2" | "v3"): CanopyRangeSource => ({world: JSON.parse(readFileSync(`${DIR}/${key === "v3" ? "canopy-graph-v3.json" : "canopy-graph.json"}`, "utf8")).worlds[key], ways});

const base: TerrainCell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "rainforest", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;

/** A crossing to another tree over a real gap (1.5 m or more across: not one its walk on the wood would make anyway). */
const gapOf = (r: CanopyRange, h: RangeHop) => r.tree[h.b] !== r.tree[h.a] && Math.hypot(r.x[h.b] - r.x[h.a], r.z[h.b] - r.z[h.a]) >= 1.5;

/** A hold of a range with a crossing on to another tree, from a sweep of the island's woods (the first that has one). */
function startFor(src: CanopyRangeSource, slug: string): {range: CanopyRange; hop: RangeHop} | null {
    const D = abilitiesOf(slug).D;
    for (let x = -240; x <= 240; x += 20) {
        for (let z = -240; z <= 240; z += 20) {
            const seed = liveCanopyRange(src, slug, D, {x, z});
            if (!seed) continue;
            for (let a = 0; a < seed.hold.length; a++) {
                if (!rangeCrossesFrom(seed, a).some((h) => gapOf(seed, h))) continue;
                // (The session's own range: built round where it starts, as both sides build it.)
                const range = liveCanopyRange(src, slug, D, {x: seed.x[a], z: seed.z[a]});
                if (!range) continue;
                const at = rangeHoldNear(range, seed.x[a], seed.y[a], seed.z[a], 0.01);
                const hop = at >= 0 ? rangeCrossesFrom(range, at).find((h) => gapOf(range, h)) : undefined;
                if (hop) return {range, hop};
            }
        }
    }
    return null;
}

function crossLive(key: "v2" | "v3", slug: string) {
    const src = source(key);
    const found = startFor(src, slug);
    assert.ok(found, `${key} ${slug}: a hold with a crossing somewhere on the island`);
    const {range, hop} = found;
    const places: Omit<TreePlace, "id">[] = range.hold.map((_, i) => ({host: `tree${range.tree[i]}`, x: range.x[i], y: range.y[i], z: range.z[i], nx: 0, ny: 1, nz: 0, r: 0.2, blade: false, tag: "branch" as const}));
    const trees = new TreeIndex(places).canonical();
    const terrain = {island: "wild", half: 400, solids: null, trees, height: () => 0, cell: (x: number, z: number) => cellAtPoint(null, base, x, z, null, trees)} as unknown as Terrain;
    let clock = 0;
    const start = {x: range.x[hop.a], y: range.y[hop.a] + 0.01, z: range.z[hop.a]};
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000c3", slug, zone: "rainforest", area: null}, {...start, yaw: 0, mode: "climb"}, {selfCheck: true, now: () => clock});
    // (The page's range: round its start, `rangeAt`; the server's the same from `sessionRanges`.)
    const server = sessionRanges(src, true)!({id: "s1", slug, a: abilitiesOf(slug), rangeAt: {x: start.x, z: start.z}});
    const mine = liveCanopyRange(src, slug, abilitiesOf(slug).D, {x: start.x, z: start.z});
    assert.deepEqual(server, mine, "the server builds the very range the page does");
    m.setRange(mine);
    const dx = range.x[hop.b] - range.x[hop.a];
    const dz = range.z[hop.b] - range.z[hop.a];
    const l = Math.hypot(dx, dz) || 1;
    const poses: {x: number; y: number; z: number; mode: string}[] = [];
    for (let i = 0; i < Math.round((hop.seconds + 3) * 60); i++) {
        clock += 1000 / 60;
        const p = m.step({...NO_INPUT, dirX: dx / l, dirZ: dz / l, amount: 1}, 1 / 60);
        poses.push(p);
    }
    const treesVisited = new Set(poses.map((p) => rangeHoldNear(range, p.x, p.y, p.z, 1.5)).filter((n) => n >= 0).map((n) => range.tree[n]));
    return {poses, treesVisited, corrections: m.corrections, style: hop.style, way: liveCanopyWay(ways, slug)?.name};
}

// (The v2 island's sloth range has no gap of 1.5 m or more: its trees touch there, and it crawls across on the wood.)
for (const [label, slug, worlds] of [["a monkey", "tufted-capuchin", ["v3", "v2"]], ["a squirrel", "red-squirrel", ["v3", "v2"]], ["a sloth", "brown-throated-sloth", ["v3"]]] as const) {
    test(`PC-FEEL item 6 live: ${label} (${slug}) crosses to the next tree on the arrows alone, every pose accepted by ark-control's check`, () => {
        for (const key of worlds) {
            const r = crossLive(key, slug);
            assert.ok(r.treesVisited.size >= 2, `${key}: reached another tree (${r.way}, ${r.style})`);
            assert.ok(r.poses.every((p) => p.mode === "climb"), `${key}: never dropped`);
            for (let i = 1; i < r.poses.length; i++) assert.ok(Math.hypot(r.poses[i].x - r.poses[i - 1].x, r.poses[i].z - r.poses[i - 1].z) < 1.2, `${key}: no jump between frames`);
            assert.equal(r.corrections, 0, `${key}: 0 corrections`);
        }
    });
}
