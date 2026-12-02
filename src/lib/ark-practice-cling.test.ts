/**
 * Lane CLIMB, milestone 2 (the owner, 2026-12-01: "when i try to steer the gecko it doesn't get near to house walls but i
 * should be able to climb up them from the floor"). `ark-practice/cling.ts` and the practice room: a steered gecko walks
 * to a house's wall, walking into it climbs from the floor onto the face (its body turned onto it), moves over the face,
 * over the top edge onto the roof, and back down to the ground; it never goes through the wall (the binturong fix's
 * colliders). A cat, which climbs trees but not sheer walls, stays blocked. Which kinds cling comes from their data.
 */

import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import assert from "node:assert/strict";
import test from "node:test";
import {ColliderSet, colliderDistance, type Collider} from "@/ark-scene/collide/colliders";
import {clingFrame, clingStart, clingStep, clingTarget, nearestOnCollider, CLING_SKIN, CLING_TURN_S, type Cling, type ClingSurfaces} from "@/ark-practice/cling";
import {PracticeRoom, wallClinger} from "@/ark-practice/room";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {NO_INPUT} from "@/ark-control/movement";

// A house: a 6 × 4 m box turned 0.4 rad, its walls to 3 m (the eaves), a gable roof over it to a 4.5 m ridge.
const ROT = 0.4;
const HOUSE: Collider = {shape: "box", kind: "building", id: "test:house", cx: 10, cz: 0, cos: Math.cos(ROT), sin: Math.sin(ROT), hx0: -3, hx1: 3, hz0: -2, hz1: 2, y0: -0.3, y1: 4.65, reach: Math.hypot(3, 2), gap: 0};
const set = new ColliderSet([HOUSE], "test");
/** The roof's drawn top: from the eaves (3 m) at the long walls (local z ±2) to the ridge (4.5 m) along local z = 0. */
const roofAt = (x: number, z: number): number | null => {
    const dx = x - HOUSE.cx;
    const dz = z - HOUSE.cz;
    const lx = dx * HOUSE.cos - dz * HOUSE.sin;
    const lz = dx * HOUSE.sin + dz * HOUSE.cos;
    if (Math.abs(lx) > 3 || Math.abs(lz) > 2) return null;
    return 3 + 1.5 * (1 - Math.abs(lz) / 2);
};
const surfaces: ClingSurfaces = {colliders: set, ground: () => 0, topAt: roofAt};

/** A point on the house's front wall, and its outward normal. */
const front = nearestOnCollider(HOUSE, 10, 5);

test("on a collider's side: the nearest point and the outward normal (box, circle)", () => {
    const f = nearestOnCollider(HOUSE, 10, 5);
    assert.ok(Math.abs(colliderDistance(HOUSE, f.x, f.z)) < 1e-9);
    assert.ok(Math.abs(Math.hypot(f.nx, f.nz) - 1) < 1e-9);
    // Out of the box: a step along the normal is outside, against it inside.
    assert.ok(colliderDistance(HOUSE, f.x + f.nx * 0.1, f.z + f.nz * 0.1) > 0.09);
    assert.ok(colliderDistance(HOUSE, f.x - f.nx * 0.1, f.z - f.nz * 0.1) < -0.09);
    const rock: Collider = {shape: "circle", kind: "rock", id: "r", cx: 0, cz: 0, r: 1, y0: 0, y1: 1, reach: 1, gap: 0};
    const g = nearestOnCollider(rock, 3, 0);
    assert.deepEqual([g.x, g.z, g.nx, g.nz], [1, 0, 1, 0]);
});

/**
 * Walks a cling with a stick held for `seconds`, returning every state (and where it got off, if it did). `dir` is the
 * stick's way in the world, or a function of the cling now (the panel's stick is the camera's, and the camera on a wall
 * looks into it: "right" is along the face it is on now).
 */
function hold(c: Cling, dir: {x: number; z: number} | ((c: Cling) => {x: number; z: number}), seconds: number, speed = 0.3): {states: Cling[]; off: {x: number; z: number; y: number} | null} {
    const states: Cling[] = [];
    let now: Cling | null = c;
    for (let t = 0; t < seconds && now; t += 1 / 60) {
        const d = typeof dir === "function" ? dir(now) : dir;
        const step = clingStep(surfaces, now, {dirX: d.x, dirZ: d.z, amount: 1}, speed, 1 / 60);
        if (!step.cling) return {states, off: step.off ?? null};
        now = step.cling;
        states.push(now);
    }
    return {states, off: null};
}

test("up the face from the floor, over the eave onto the roof, over the ridge, down the far wall head first, and off onto the ground", () => {
    // Standing in front of the front wall, pushing into it.
    const at = {x: front.x + front.nx * 0.05, z: front.z + front.nz * 0.05};
    const into = {x: -front.nx, z: -front.nz};
    const target = clingTarget(set, at.x, at.z, 0.04, {dirX: into.x, dirZ: into.z, amount: 1}, 0);
    assert.equal(target?.id, HOUSE.id);
    // Not when it walks along the wall, nor away.
    assert.equal(clingTarget(set, at.x, at.z, 0.04, {dirX: -front.nz, dirZ: front.nx, amount: 1}, 0), null);
    const start = clingStart(surfaces, HOUSE, at.x, at.z);
    assert.equal(start.on, "face");
    // Its body turns onto the wall over CLING_TURN_S: level at first, the wall's normal after.
    const f0 = clingFrame(start);
    assert.ok(f0.ny > 0.99, "starts level");
    const up = hold(start, into, 30);
    assert.equal(up.off, null);
    let wasTop = false;
    let topSeen = 0;
    for (const s of up.states) {
        // Never inside the house: on the face or the roof, out of the collider by its skin.
        const d = colliderDistance(HOUSE, s.x, s.z);
        if (s.on === "face") {
            assert.ok(d > 0 && d < CLING_SKIN + 1e-6, `on the face ${d} m out`);
            assert.ok(!wasTop || s.hy < 0, "back on a face only going down");
        } else {
            wasTop = true;
            topSeen = Math.max(topSeen, s.y);
            // On the drawn roof, not in it nor over it.
            const roof = roofAt(s.x, s.z);
            assert.ok(roof !== null && Math.abs(s.y - roof - CLING_SKIN) < 1e-6, `${s.y} vs roof ${roof}`);
        }
    }
    assert.ok(wasTop, "it reached the roof");
    assert.ok(topSeen > 4.4, `over the ridge (${topSeen})`);
    // On the face, after the turn: the wall's normal is its up, its heading up the wall.
    const onFace = up.states.find((s, i) => s.on === "face" && i * (1 / 60) > CLING_TURN_S + 0.1 && s.y > 1)!;
    const frame = clingFrame(onFace);
    assert.ok(Math.abs(frame.ny) < 1e-6 && Math.abs(frame.nx - front.nx) < 1e-6 && frame.ty > 0.99);
    // Over the ridge it comes to the back eave and goes head first down the back wall to the ground.
    const last = up.states[up.states.length - 1];
    assert.equal(last.on, "face");
    assert.ok(last.hy < -0.99, "head first down the back wall");
    assert.ok(last.nx * front.nx + last.nz * front.nz < -0.99, "the back wall");
    // Pushing on (now away from the house's middle = down that wall): off onto the ground at its foot.
    const down = hold(last, into, 60);
    assert.ok(down.off, "off onto the ground");
    assert.ok(colliderDistance(HOUSE, down.off!.x, down.off!.z) > 0.01 && down.off!.y === 0);
});

test("across the face, round the corner onto the next wall: always on the face, never inside", () => {
    const start = {...clingStart(surfaces, HOUSE, front.x + front.nx * 0.05, front.z + front.nz * 0.05), y: 1.5, turn: 0, from: null};
    // "Right" on the stick, the camera looking into the face it is on.
    const run = hold(start, (c) => ({x: -c.nz, z: c.nx}), 40);
    let turned = 1;
    for (const s of run.states) {
        const d = colliderDistance(HOUSE, s.x, s.z);
        assert.ok(d > -1e-9 && d < CLING_SKIN + 0.002, `${d}`);
        assert.ok(Math.abs(s.y - 1.5) < 1e-9, "level across");
        turned = Math.min(turned, s.nx * front.nx + s.nz * front.nz);
    }
    assert.ok(turned < 0.01, `round a corner onto the next wall (${turned})`);
});

// The practice room: a flat island, the house's collider, a gecko and a cat walking into the wall.
const flat: Terrain = {
    height: () => 0,
    cell: (): TerrainCell => ({height: 0, slope: 0, depth: 0, water: 0, flags: CELL.WALK, climbTop: 0, zone: "farm_garden", area: null, pen: null}) as unknown as TerrainCell
} as unknown as Terrain;

function walkInto(slug: string, seconds: number): {frames: ReturnType<PracticeRoom["step"]>[]} {
    const start = {x: front.x + front.nx * 1.5, z: front.z + front.nz * 1.5, yaw: Math.atan2(-front.nx, -front.nz)};
    const room = new PracticeRoom({animal: {id: `t-${slug}`, slug, zone: "farm_garden", area: null}, start, terrain: flat, now: 0, colliders: set, climbTop: roofAt});
    const frames = [];
    let now = 0;
    for (let k = 0; k < seconds * 60; k++) {
        now += 1000 / 60;
        frames.push(room.step({...NO_INPUT, dirX: -front.nx, dirZ: -front.nz, amount: 1}, 1 / 60, now));
    }
    return {frames};
}

test("which kinds climb a sheer wall comes from their data: a gecko clings, a cat does not", () => {
    assert.equal(wallClinger("common-wall-gecko"), true);
    assert.equal(wallClinger("common-house-gecko"), true);
    assert.equal(wallClinger("domestic-cat"), false);
    assert.equal(wallClinger("binturong"), false);
});

test("steered: a gecko walks to the wall and up it (never through it); a cat stops at it", () => {
    const gecko = walkInto("common-wall-gecko", 25).frames;
    const up = gecko.filter((f) => f.surface && Math.abs(f.surface.ny) < 0.1);
    assert.ok(up.length > 30, "on the wall's face");
    assert.ok(Math.max(...gecko.map((f) => f.y)) > 1, `climbed (${Math.max(...gecko.map((f) => f.y)).toFixed(2)} m)`);
    for (const f of gecko) assert.ok(colliderDistance(HOUSE, f.x, f.z) > -1e-6, "never inside the house");
    const cat = walkInto("domestic-cat", 8).frames;
    for (const f of cat) {
        assert.ok(colliderDistance(HOUSE, f.x, f.z) > 0, "the cat never inside");
        assert.ok(f.y < 0.05 && !f.surface, "the cat stays on the ground");
    }
});

test("steered where it is drawn on the wall (asleep there) or on the roof: it starts holding on there, not dropped", () => {
    const onFace = {x: front.x + front.nx * 0.01, z: front.z + front.nz * 0.01, y: 2, yaw: 0};
    const room = new PracticeRoom({animal: {id: "t-face", slug: "common-wall-gecko", zone: "farm_garden", area: null}, start: onFace, terrain: flat, now: 0, colliders: set, climbTop: roofAt});
    const f = room.step(NO_INPUT, 1 / 60, 1000 / 60);
    assert.ok(f.surface && Math.abs(f.surface.ny) < 1e-6 && Math.abs(f.y - 2) < 1e-6, "on the face at its height");
    const roofY = roofAt(10, 0)!;
    const roof = new PracticeRoom({animal: {id: "t-roof", slug: "common-wall-gecko", zone: "farm_garden", area: null}, start: {x: 10, z: 0, y: roofY, yaw: 0}, terrain: flat, now: 0, colliders: set, climbTop: roofAt});
    const g = roof.step(NO_INPUT, 1 / 60, 1000 / 60);
    assert.ok(g.surface && g.surface.ny > 0.99 && Math.abs(g.y - roofY - CLING_SKIN) < 1e-6, "on the roof");
});

test("the town as built: from the lawn into the flats' wall, up the face to the eave and onto the drawn roof; a cat comes right up to it and stops", async () => {
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {CentredTerrain} = await import("@/ark-practice/terrain");
    // (The page's town origin.)
    const origin = {x: 601.25, z: -249};
    const town = townColliderSet([], origin);
    const sampler = townWorldSampler([], origin, town);
    const terrain = new CentredTerrain("town", sampler.half, sampler, sampler.centre);
    const flats = town.list.find((c) => c.id === "town:flats-1")!;
    // 2 m out from its south wall, on the lawn (the core's metre cells stopped a walk 0.45 m short of this wall).
    // (v3: the same place by the same block, where the spread town stands it: `flats-1` is turned the same way.)
    const start = TOWN_V3 && flats.shape === "box" ? {x: flats.cx - 2.46, z: flats.cz + 7.25, yaw: Math.PI} : {x: 760.99, z: -178.25, yaw: Math.PI};
    const run = (slug: string) => {
        const room = new PracticeRoom({animal: {id: `t-${slug}`, slug, zone: "farm_garden", area: null}, start, terrain, now: 0, colliders: town, climbTop: sampler.climbTop});
        const frames = [];
        let now = 0;
        for (let k = 0; k < 60 * 30; k++) {
            now += 1000 / 60;
            const f = room.step({...NO_INPUT, dirX: 0, dirZ: -1, amount: 1, run: true}, 1 / 60, now);
            frames.push(f);
            if (f.surface && f.surface.ny > 0.99 && f.y > 10) break;
        }
        return frames;
    };
    const gecko = run("common-wall-gecko");
    const last = gecko[gecko.length - 1];
    assert.ok(last.surface && last.surface.ny > 0.99 && last.y > 12, `on the roof (${last.y.toFixed(2)} m)`);
    assert.ok(Math.abs(last.y - CLING_SKIN - sampler.climbTop!(last.x, last.z)!) < 1e-6, "on the drawn roof");
    assert.equal(last.corrections, 0);
    // (Below the eave: over it, the first frames on the roof still turn from the face.)
    for (const f of gecko) if (f.surface && Math.abs(f.surface.ny) < 0.01 && f.y < 12) assert.ok(Math.abs(colliderDistance(flats, f.x, f.z) - CLING_SKIN) < 1e-4, `on the face (${colliderDistance(flats, f.x, f.z)})`);
    const cat = run("domestic-cat");
    // (The whole body is checked, its capsule: its nose end comes up to the wall, its middle half a body behind it.)
    const {bodyShape} = await import("@/ark-scene/collide/bodies");
    const probe = new PracticeRoom({animal: {id: "t-cat-probe", slug: "domestic-cat", zone: "farm_garden", area: null}, start: cat[0], terrain, now: 0});
    const half = bodyShape("domestic-cat", (probe as unknown as {a: {D: number}}).a.D).half;
    const closest = Math.min(...cat.map((f) => colliderDistance(flats, f.x + Math.sin(f.yaw) * half, f.z + Math.cos(f.yaw) * half)));
    assert.ok(closest > 0 && closest < 0.1, `the cat's nose end comes up to the wall (${closest.toFixed(3)} m) and stops`);
    assert.ok(cat.every((f) => !f.surface && f.y < 2.7));
});
