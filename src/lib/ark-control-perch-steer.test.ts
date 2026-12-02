/**
 * PC-FEEL item 6, live F-perch: F pressed once in the air flies a bird to the nearest branch and down onto it, where
 * lane SURFACES' perch takes it; every pose through the server's own check (the mover's self check at 10 Hz). No branch
 * in reach: F lands it on the ground, as before.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {CELL, WATER_KIND, cellAtPoint, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {NO_INPUT} from "@/ark-control/movement";
import {perchTarget} from "@/ark-control/perch-steer";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";

/** A branch 4 m up along +x (places every 0.4 m, facing up), its trunk's bark below it. */
function tree(): TreeIndex {
    const places: Omit<TreePlace, "id">[] = Array.from({length: 6}, (_, i) => ({host: "decor1", x: i * 0.4, y: 4, z: 0, nx: 0, ny: 1, nz: 0, r: 0.15, blade: false, tag: "branch" as const}));
    places.push({host: "decor1", x: -0.3, y: 2, z: 0, nx: -1, ny: 0, nz: 0, r: 0.3, blade: false, tag: "bark"});
    return new TreeIndex(places).canonical();
}

const base: TerrainCell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;

function fly(start: {x: number; z: number; y: number}, trees: TreeIndex | null) {
    const terrain = {island: "wild", half: 50, solids: null, trees, height: () => 0, cell: (x: number, z: number) => cellAtPoint(null, base, x, z, null, trees ?? undefined)} as unknown as Terrain;
    let clock = 0;
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000b2", slug: "house-sparrow", zone: "woodland", area: null}, {...start, yaw: 0, mode: "air"}, {selfCheck: true, now: () => clock, autoPerch: true});
    let pose = m.pose();
    const words = new Set<string>();
    for (let i = 0; i < 60 * 8 && pose.mode === "air"; i++) {
        clock += 1000 / 60;
        // (F once, then nothing pressed: the rest is the mover's.)
        pose = m.step({...NO_INPUT, climb: i === 0}, 1 / 60);
        if (m.hurdleWord) words.add(m.hurdleWord);
    }
    return {pose, words: Array.from(words), corrections: m.corrections};
}

test("PC-FEEL item 6 live: F in the air flies a sparrow 4 m to the branch and perches it there, no correction", () => {
    const r = fly({x: 3, z: 3, y: 5}, tree());
    assert.equal(r.pose.mode, "climb", `perched (${r.pose.mode} at ${r.pose.x.toFixed(2)}, ${r.pose.y.toFixed(2)}, ${r.pose.z.toFixed(2)})`);
    assert.ok(Math.abs(r.pose.y - 4) < 0.02 && Math.abs(r.pose.z) < 0.4, `on the branch's top: y ${r.pose.y.toFixed(3)}, z ${r.pose.z.toFixed(2)}`);
    assert.deepEqual(r.words, ["Landing on a branch"]);
    assert.equal(r.corrections, 0);
});

test("PC-FEEL item 6 live: F with no branch in reach lands it on the ground as before", () => {
    const r = fly({x: 20, z: 20, y: 3}, tree());
    assert.equal(r.pose.mode, "ground");
    assert.ok(Math.abs(r.pose.y) < 0.02);
    assert.equal(r.corrections, 0);
});

test("PC-FEEL item 6: the branch F picks is wood facing up, off the ground, never bark, no higher than 1.5 m over it", () => {
    const t = tree();
    assert.ok(perchTarget(t.list, {x: 1, y: 4.5, z: 1}, 0.15, () => 0)?.id.startsWith("decor1#"));
    assert.equal(perchTarget(t.list, {x: 1, y: 2, z: 1}, 0.15, () => 0), null, "2 m below the branch: none");
    assert.equal(perchTarget(t.list, {x: 1, y: 4.5, z: 1}, 0.15, () => 3.8), null, "ground just under it: none");
});
