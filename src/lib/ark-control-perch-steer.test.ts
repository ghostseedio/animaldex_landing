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
import {NO_LANDING_WATER, perchTarget} from "@/ark-control/perch-steer";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as these fixtures were made for: at the wall clock's high water the crown descent's tree foot at
// 0 m stood in the sea and the macaque ended in it, "on the ground (0.054)". `ark-control-fixtures.ts` likewise.)
setSeaLevelSource(() => 0);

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

// PC-FEEL (the owner, 12-03: "if a bird has nowhere near to land and the user tries to land by pressing F, it sometimes
// spins in circles"). A big bird steered at a branch it overshoots gives it up and lands below; with no branch, F lands
// it straight down on the ground, a swimmer settles on water, and over water it can't land on it says so and flies on.

const water = {...(base as object), height: -2, depth: 2, water: WATER_KIND.FRESH, flags: CELL.WATER, surface: 0, floor: 0} as unknown as TerrainCell;

function flyF(slug: string, start: {x: number; z: number; y: number; yaw?: number}, opts: {trees?: TreeIndex | null; cell?: TerrainCell; seconds?: number} = {}) {
    const trees = opts.trees ?? null;
    const cell = opts.cell ?? base;
    const terrain = {island: "wild", half: 200, solids: null, trees, height: () => cell.height, cell: (x: number, z: number) => cellAtPoint(null, cell, x, z, null, trees ?? undefined)} as unknown as Terrain;
    let clock = 0;
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000b3", slug, zone: "woodland", area: null}, {x: start.x, y: start.y, z: start.z, yaw: start.yaw ?? 0, mode: "air"}, {selfCheck: true, now: () => clock, autoPerch: true});
    let pose = m.pose();
    let turned = 0;
    let last = pose.yaw;
    let lowest = pose.y;
    const words = new Set<string>();
    for (let i = 0; i < 60 * (opts.seconds ?? 12) && pose.mode === "air"; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, climb: i === 0}, 1 / 60);
        turned += Math.abs(Math.atan2(Math.sin(pose.yaw - last), Math.cos(pose.yaw - last)));
        last = pose.yaw;
        lowest = Math.min(lowest, pose.y);
        if (m.hurdleWord) words.add(m.hurdleWord);
    }
    return {pose, turnedDeg: (turned * 180) / Math.PI, lowest, words: Array.from(words), corrections: m.corrections};
}

test("owner 12-03: a macaw or an eagle F'd at a branch it overshoots never goes round and round it: it lands below", () => {
    for (const slug of ["hyacinth-macaw", "golden-eagle"]) {
        const r = flyF(slug, {x: 3, z: 3, y: 5}, {trees: tree()});
        assert.ok(r.turnedDeg < 300, `${slug} turned ${r.turnedDeg.toFixed(0)} degrees (it went round 3 times and stayed up)`);
        assert.notEqual(r.pose.mode, "air", `${slug} is down: ${r.pose.mode} at ${r.pose.y.toFixed(2)}`);
        assert.equal(r.corrections, 0, slug);
    }
    // (A sparrow, whose turn fits, still takes the branch.)
    assert.equal(flyF("house-sparrow", {x: 3, z: 3, y: 5}, {trees: tree()}).pose.mode, "climb");
});

test("owner 12-03: no branch near, F lands it straight down on the ground below, never a turn", () => {
    for (const slug of ["hyacinth-macaw", "golden-eagle", "house-sparrow"]) {
        const r = flyF(slug, {x: 0, z: 0, y: 12, yaw: 0.7});
        assert.equal(r.pose.mode, "ground", `${slug}: ${r.pose.mode} at y ${r.pose.y.toFixed(2)}`);
        assert.ok(r.turnedDeg < 2, `${slug} turned ${r.turnedDeg.toFixed(1)} degrees`);
        assert.deepEqual(r.words, ["Landing"], slug);
        assert.equal(r.corrections, 0, slug);
    }
});

test("owner 12-03: over open water F settles a duck on it; a macaw can't land there: it says why and flies straight on", () => {
    const duck = flyF("mallard", {x: 0, z: 0, y: 8}, {cell: water});
    assert.ok(duck.pose.mode === "paddle" || duck.pose.mode === "swim", `the mallard is on the water: ${duck.pose.mode}`);
    assert.ok(duck.turnedDeg < 2);
    const macaw = flyF("hyacinth-macaw", {x: 0, z: 0, y: 8, yaw: 1.1}, {cell: water, seconds: 8});
    assert.equal(macaw.pose.mode, "air");
    assert.ok(macaw.turnedDeg < 2, `straight on: turned ${macaw.turnedDeg.toFixed(1)} degrees`);
    assert.deepEqual(macaw.words, [NO_LANDING_WATER]);
    assert.ok(macaw.lowest > 1, `kept over the water, lowest ${macaw.lowest.toFixed(2)} m`);
    assert.equal(macaw.corrections, 0);
});

test("PC-FEEL crown descent (owner 12-03): back on the stick up in a tree takes a macaque over to its trunk and down it, jumping the last metre, every pose accepted", async () => {
    const {SolidIndex} = await import("@/ark-control/solids");
    // A branch 5 m up running out along +x from a trunk at the origin (r 0.25, 7 m), places every 0.3 m.
    const places: Omit<TreePlace, "id">[] = Array.from({length: 10}, (_, i) => ({host: "decor1", x: 0.4 + i * 0.3, y: 5, z: 0, nx: 0, ny: 1, nz: 0, r: 0.12, blade: false, tag: "branch" as const}));
    const trees = new TreeIndex(places).canonical();
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:decor1", y0: -0.2, y1: 7, gap: 0, shape: "circle", x: 0, z: 0, r: 0.25}]);
    const terrain = {island: "wild", half: 50, solids, trees, height: () => 0, cell: (x: number, z: number) => cellAtPoint(solids, base, x, z, null, trees)} as unknown as Terrain;
    let clock = 0;
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000d2", slug: "northern-pig-tailed-macaque", zone: "woodland", area: null}, {x: 2.8, y: 5, z: 0, yaw: Math.PI / 2, mode: "climb"}, {selfCheck: true, now: () => clock, autoPerch: true, autoJump: true});
    let pose = m.pose();
    assert.equal(pose.mode, "climb");
    let lowest = Infinity;
    for (let i = 0; i < 60 * 30 && pose.mode !== "ground"; i++) {
        clock += 1000 / 60;
        // (Back: against the way it faces, as a chase camera's down arrow.)
        const yaw = m.state().yaw;
        pose = m.step({...NO_INPUT, dirX: -Math.sin(yaw), dirZ: -Math.cos(yaw), amount: 1}, 1 / 60);
        if (pose.mode === "climb" && Math.hypot(pose.x, pose.z) < 0.6) lowest = Math.min(lowest, pose.y);
    }
    assert.equal(pose.mode, "ground", "down and off near the foot");
    // (Down the bark to a metre over the ground, and it jumps the rest (the owner 12-05: "jump the last 1–2 m").)
    assert.ok(lowest <= 1.05, `down the trunk's bark (to ${lowest.toFixed(2)} m)`);
    assert.equal(pose.clip, "leap");
    for (let i = 0; i < 120 && pose.clip === "leap"; i++) {
        clock += 1000 / 60;
        pose = m.step(NO_INPUT, 1 / 60);
    }
    assert.ok(Math.abs(pose.y) < 0.02, `on the ground (${pose.y.toFixed(3)})`);
    assert.ok(Math.hypot(pose.x, pose.z) < 1.5, `down by the trunk's foot (${Math.hypot(pose.x, pose.z).toFixed(2)} m out)`);
    assert.equal(m.corrections, 0);
});

test("PC-FEEL tree crossing (owner 12-03): pushed on at the wood's end with no tree in reach that way, it stops and says so", async () => {
    const {tooFarWord} = await import("@/ark-scene/control/crossing");
    assert.equal(tooFarWord("leap"), "No tree near enough to leap to");
    assert.equal(tooFarWord("swing"), "No tree near enough to swing to");
    assert.equal(tooFarWord("glide"), "No tree near enough to glide to");
});
