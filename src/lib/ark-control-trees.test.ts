/**
 * Lane SURFACES, live trees: the drawn trees' places in the island's source and its atlas (`trees.ts`), read by the cells
 * (`cellAtPoint`: `perch`), by the rules (a flyer perches there, nowhere else) and by the live mover (a bird glides onto
 * a branch's top and walks it, every pose passing the server's own check).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {CELL, WATER_KIND, cellAtPoint, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {canSwitch, cellAllows} from "@/ark-control/rules";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";

/** A branch 4 m up along +x (places every 0.4 m, facing up) and one leaf by its end. */
function tree(): TreeIndex {
    const places: Omit<TreePlace, "id">[] = Array.from({length: 6}, (_, i) => ({host: "decor1", x: i * 0.4, y: 4, z: 0, nx: 0, ny: 1, nz: 0, r: 0.15, blade: false, tag: "branch" as const}));
    places.push({host: "decor1", x: 2.3, y: 4.1, z: 0.1, nx: 0, ny: 1, nz: 0, r: 0.08, blade: true, tag: "leaf"});
    return new TreeIndex(places).canonical();
}

const base: TerrainCell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;

test("the trees' places round-trip through the atlas's stored form, ids and all", () => {
    const t = tree();
    const back = TreeIndex.fromStored(t.stored());
    assert.deepEqual(back.list, t.list);
    assert.equal(back.top(1, 0.5), 4.1 > 4 && Math.hypot(2.3 - 1, 0.1 - 0.5) <= 0.9 ? 4.1 : 4);
    assert.equal(back.top(10, 10), -Infinity);
});

test("a point by a drawn branch may be perched on up to it; a flyer perches there, and nowhere else", () => {
    const t = tree();
    const at = cellAtPoint(null, base, 1, 0.3, null, t);
    assert.ok(at.perch !== undefined && Math.abs(at.perch - 4) < 1e-6, "perch over the ground there");
    assert.ok(at.flags & CELL.CLIMB);
    const away = cellAtPoint(null, base, 1, 3, null, t);
    assert.equal(away.perch, undefined);
    const bird = abilitiesOf("house-sparrow");
    assert.ok(canSwitch(bird, "air", "climb", at, 4, 0), "onto the branch from the air");
    assert.ok(!canSwitch(bird, "air", "climb", away, 4, 0), "not onto the air");
    assert.equal(cellAllows(bird, {id: "b", slug: "house-sparrow", zone: "woodland", area: null, enclosure: null}, "climb", at, 4, 0).ok, true);
    assert.equal(cellAllows(bird, {id: "b", slug: "house-sparrow", zone: "woodland", area: null, enclosure: null}, "climb", away, 4, 0).ok, false);
});

test("live: a sparrow comes down onto the branch, perches, hops along it and takes off, with no correction", () => {
    const trees = tree();
    const terrain = {island: "wild", half: 50, solids: null, trees, height: () => 0, cell: (x: number, z: number) => cellAtPoint(null, base, x, z, null, trees)} as unknown as Terrain;
    const world = ControlWorld.of({wild: {terrain}});
    let clock = 0;
    const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000b1", slug: "house-sparrow", zone: "woodland", area: null}, {x: 0.8, z: 1.5, y: 5, yaw: Math.PI, mode: "air"}, {selfCheck: true, now: () => clock});
    let pose = m.pose();
    for (let i = 0; i < 60 * 8 && pose.mode !== "climb"; i++) {
        clock += 1000 / 60;
        const dx = 0.8 - pose.x, dz = -pose.z, d = Math.hypot(dx, dz) || 1;
        pose = m.step({...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: d > 0.05 ? Math.min(1, d) : 0, flap: true, vertical: d < 0.3 ? -1 : 4.6 - pose.y, land: d < 0.3}, 1 / 60);
    }
    assert.equal(pose.mode, "climb", "perched");
    assert.ok(Math.abs(pose.y - 4) < 0.01, `on the branch's top (${pose.y.toFixed(3)} m)`);
    const from = pose.x;
    for (let i = 0; i < 120; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60);
    }
    assert.equal(pose.mode, "climb");
    assert.ok(pose.x > from + 0.1, `hopped along it (${(pose.x - from).toFixed(2)} m)`);
    for (let i = 0; i < 30; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, takeoff: i === 0, flap: true, vertical: 1}, 1 / 60);
    }
    assert.equal(pose.mode, "air", "took off");
    assert.equal((m as unknown as {corrections: number}).corrections, 0);
});
