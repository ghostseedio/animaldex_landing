/**
 * Lane CLIMB, milestone 3 (the owner, 2026-12-01: "when i try to control a cat flea on a cat, the cat shrinks in size, the
 * camera is all off - should allow me to walk all over the cat and jump off also"). A steered cat flea on a walking cat:
 * it stays on the cat's surface (within a few mm) for 30 s while it is walked over its back, down its flank and under its
 * belly (upside down) and back; it jumps off in a real flea's arc to the ground, and back on.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {hostSurface, trunkOf, HOP_APEX, type HostFrame} from "@/ark-scene/riders";
import {BOARD_REACH, JUMP_BODIES, TURN_RATE, type RideHost} from "@/ark-practice/ride";
import {PracticeRoom} from "@/ark-practice/room";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {NO_INPUT} from "@/ark-control/movement";
import {abilitiesOf} from "@/ark-control/species";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {bodyShape} from "@/ark-scene/collide/bodies";

const flat: Terrain = {
    height: () => 0,
    cell: (): TerrainCell => ({height: 0, slope: 0, depth: 0, water: 0, flags: CELL.WALK, climbTop: 0, zone: "farm_garden", area: null, pen: null}) as unknown as TerrainCell
} as unknown as Terrain;

/** A cat walking a 2 m circle at `pace` m/s (its body bobbing 1 cm at its stride), from t = 0. */
function cat(t: number, pace: number): HostFrame {
    const R = 2;
    const a = (pace * t) / R;
    const bob = 0.01 * Math.sin(t * 2 * Math.PI * 2.2);
    return {x: R * Math.sin(a), y: bob, z: R * (1 - Math.cos(a)), nx: 0, ny: 1, nz: 0, tx: Math.cos(a), ty: 0, tz: Math.sin(a), length: 0.46, height: 0.3, radius: 0.075, body: "m", rest: 0};
}

/** How far a point is off the host's trunk surface (m), along the trunk's own axes (0 on it). */
function offSurface(host: HostFrame, p: {x: number; y: number; z: number}): number {
    const {mid, a, b, c} = trunkOf(host);
    const sx = host.ty * host.nz - host.tz * host.ny;
    const sy = host.tz * host.nx - host.tx * host.nz;
    const sz = host.tx * host.ny - host.ty * host.nx;
    const dx = p.x - (host.x + host.nx * mid);
    const dy = p.y - (host.y + host.ny * mid);
    const dz = p.z - (host.z + host.nz * mid);
    const lf = dx * host.tx + dy * host.ty + dz * host.tz;
    const lu = dx * host.nx + dy * host.ny + dz * host.nz;
    const ls = dx * sx + dy * sy + dz * sz;
    const k = Math.hypot(lf / a, lu / b, ls / c);
    // (Along its ray from the middle: how far it is from where that ray meets the surface.)
    return Math.abs(1 - 1 / k) * Math.hypot(lf, lu, ls);
}

test("a steered cat flea on a walking cat: over its back, down its flank, under its belly and back, on its surface within 3 mm for 30 s", () => {
    let t = 0;
    let pace = 0.5;
    const host: RideHost = {id: "cat", at: (spot) => hostSurface(cat(t, pace), spot)};
    const room = new PracticeRoom({animal: {id: "flea", slug: "cat-flea", zone: "farm_garden", area: null}, start: {x: 0, z: 0, y: 0.3, yaw: 0}, terrain: flat, now: 0, colliders: null, rideHost: host, rideOn: {s: 0, phi: 0}});
    let now = 0;
    let worst = 0;
    let belly = false;
    let travelled = 0;
    let last: {s: number; phi: number} | null = null;
    for (let k = 0; k < 60 * 30; k++) {
        t += 1 / 60;
        now += 1000 / 60;
        const sec = t;
        // The stick in its own frame: ahead along the back, a turn right (a quarter turn), on round its right flank, under its
        // belly and up the other side, round again, then a curve.
        const tilt = sec < 1.2 ? {x: 0, y: 1} : sec < 1.2 + Math.PI / 2 / TURN_RATE ? {x: 1, y: 0} : sec < 22 ? {x: 0, y: 1} : {x: 0.3, y: 0.95};
        const f = room.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60, now, {tilt});
        assert.ok(f.ride && f.surface, `on its host at ${sec.toFixed(2)} s`);
        worst = Math.max(worst, offSurface(cat(t, pace), f));
        if (f.surface.ny < -0.9) belly = true;
        if (last) travelled += Math.hypot(f.ride.s - last.s, f.ride.phi - last.phi);
        last = {s: f.ride.s, phi: f.ride.phi};
    }
    assert.ok(worst < 0.003, `on the cat's surface (${(worst * 1000).toFixed(2)} mm off at worst)`);
    assert.ok(belly, "under its belly, upside down");
    assert.ok(travelled > 2, `walked about on it (${travelled.toFixed(2)})`);
    // (Stickless: going nowhere on the host, though the cat walks on.)
    const before = room.step(NO_INPUT, 1 / 60, (now += 1000 / 60)).ride!;
    t += 1;
    const after = room.step(NO_INPUT, 1 / 60, (now += 1000 / 60)).ride!;
    assert.deepEqual([after.s, after.phi], [before.s, before.phi]);

    // The cat stops; Space: off in a flea's arc to the ground, a mean jump away.
    pace = 0;
    const top = room.step(NO_INPUT, 1 / 60, (now += 1000 / 60));
    const from = {x: top.x, y: top.y, z: top.z};
    let f = room.step({...NO_INPUT, jump: true}, 1 / 60, (now += 1000 / 60));
    let apex = from.y;
    let frames = 0;
    while (f.mode !== "ground" || f.surface) {
        assert.ok(!f.ride, "off its host in the air");
        apex = Math.max(apex, f.y);
        f = room.step(NO_INPUT, 1 / 60, (now += 1000 / 60));
        assert.ok(++frames < 120, "lands within 2 s");
    }
    const length = Math.hypot(f.x - from.x, f.z - from.z);
    const L = 0.002;
    assert.ok(Math.abs(length - L * JUMP_BODIES) < 0.01, `a flea's jump (${(length * 100).toFixed(1)} cm)`);
    assert.ok(apex - from.y > length * HOP_APEX * 0.8, `up in an arc (${((apex - from.y) * 100).toFixed(1)} cm)`);
    assert.equal(f.y, 0, "on the ground");
    // Space on the ground within a jump of the cat: back onto it, on its surface.
    assert.ok(Math.hypot(f.x - cat(t, 0).x, f.z - cat(t, 0).z) < BOARD_REACH);
    f = room.step({...NO_INPUT, jump: true}, 1 / 60, (now += 1000 / 60));
    for (let k = 0; k < 120 && !f.ride; k++) f = room.step(NO_INPUT, 1 / 60, (now += 1000 / 60));
    assert.ok(f.ride, "back on its cat");
    assert.ok(offSurface(cat(t, 0), f) < 0.003);
});

test("steered on its host in its own frame: a turn right is towards the host's right on its back; on the belly it still walks on", () => {
    const h = cat(0, 0);
    const host: RideHost = {id: "cat", at: (spot) => hostSurface(h, spot)};
    const room = new PracticeRoom({animal: {id: "flea", slug: "cat-flea", zone: "farm_garden", area: null}, start: {x: 0, z: 0, y: 0.3, yaw: 0}, terrain: flat, now: 0, colliders: null, rideHost: host, rideOn: {s: 0, phi: 0}});
    let now = 0;
    // A quarter turn right, then ahead: down its right flank (phi from 0 towards +π/2: the side t × n).
    for (let k = 0; k < Math.round((60 * Math.PI) / 2 / TURN_RATE); k++) room.step({...NO_INPUT, amount: 1}, 1 / 60, (now += 1000 / 60), {tilt: {x: 1, y: 0}});
    let f = room.step({...NO_INPUT, amount: 1}, 1 / 60, (now += 1000 / 60), {tilt: {x: 0, y: 1}});
    // (PC-FEEL, 2026-12-04: at its measured walk, 4 body lengths a second for an insect, a flea goes about a centimetre a
    // second: 6 s down the flank, 60 s round under the belly.)
    for (let k = 0; k < 360; k++) f = room.step({...NO_INPUT, amount: 1}, 1 / 60, (now += 1000 / 60), {tilt: {x: 0, y: 1}});
    const side = {x: h.ty * h.nz - h.tz * h.ny, z: h.tx * h.ny - h.ty * h.nx};
    assert.ok(f.ride!.phi > 0.3 && f.x * side.x + f.z * side.z > 0, `down its right flank (phi ${f.ride!.phi.toFixed(2)})`);
    // On round under the belly and up the other side: phi goes all the way round.
    let under = false;
    for (let k = 0; k < 60 * 60; k++) {
        f = room.step({...NO_INPUT, amount: 1}, 1 / 60, (now += 1000 / 60), {tilt: {x: 0, y: 1}});
        if (Math.abs(Math.abs(f.ride!.phi) - Math.PI) < 0.2) under = true;
    }
    assert.ok(under, "under the belly");
    assert.ok(f.ride!.phi < 0 || under, "and on round");
});

test("indoors (a cat on a room's floor, inside its house's collider): off onto the floor, never through the wall; it hops about the room and back onto the cat", async () => {
    const {ColliderSet, colliderDistance} = await import("@/ark-scene/collide/colliders");
    // A 3 × 3 m house round the cat; its room's floor 0.5 m over the island's ground (the cells there blocked whole).
    const house = {shape: "box" as const, kind: "building" as const, id: "house", cx: 0, cz: 0, cos: 1, sin: 0, hx0: -1.5, hx1: 1.5, hz0: -1.5, hz1: 1.5, y0: -0.3, y1: 4, reach: 2.2, gap: 0};
    const set = new ColliderSet([house], "t");
    const indoors: Terrain = {
        height: () => 0,
        cell: (x: number, z: number): TerrainCell => ({height: 0, slope: 0, depth: 0, water: 0, flags: Math.abs(x) < 2 && Math.abs(z) < 2 ? CELL.BLOCKED | CELL.ROOF : CELL.WALK, climbTop: 0, zone: "farm_garden", area: null, pen: null}) as unknown as TerrainCell
    } as unknown as Terrain;
    // The cat lies 5 cm from the room's east wall, facing it.
    const frame = (): HostFrame => ({x: 1.25, y: 0.5, z: 0, nx: 0, ny: 1, nz: 0, tx: 1, ty: 0, tz: 0, length: 0.46, height: 0.3, radius: 0.075, body: "m", rest: 1});
    const host: RideHost = {id: "cat", at: (spot) => hostSurface(frame(), spot), floor: () => 0.5};
    const room = new PracticeRoom({animal: {id: "flea", slug: "cat-flea", zone: "farm_garden", area: null}, start: {x: 1.25, z: 0, y: 0.6, yaw: 0}, terrain: indoors, now: 0, colliders: set, rideHost: host, rideOn: {s: 0.6, phi: 0}});
    let now = 0;
    const step = (input = NO_INPUT, tilt?: {x: number; y: number}) => room.step(input, 1 / 60, (now += 1000 / 60), tilt ? {tilt} : null);
    // Off, heading at the wall: it lands short of the wall, on the room's floor.
    let f = step({...NO_INPUT, jump: true});
    for (let k = 0; k < 120 && (f.mode !== "ground" || f.clip === "leap"); k++) f = step();
    assert.ok(!f.ride && f.surface && Math.abs(f.y - 0.5) < 1e-9, `on the room's floor (${f.y})`);
    assert.ok(colliderDistance(house, f.x, f.z) < 0, "inside its house");
    // Space on the floor within a jump of the cat: back onto it.
    now += 1000;
    f = step({...NO_INPUT, jump: true});
    for (let k = 0; k < 120 && !f.ride; k++) f = step();
    assert.ok(f.ride, "back on its cat");
    // Off again; then hops ahead (the stick's up, never onto the cat) over and over, turning now and then: it stays in the
    // room, on its floor.
    f = step({...NO_INPUT, jump: true});
    for (let k = 0; k < 60 * 20; k++) {
        f = step({...NO_INPUT, amount: 1}, k % 240 < 30 ? {x: 1, y: 0} : {x: 0, y: 1});
        assert.ok(!f.ride, `the stick never puts it on the cat (${k} ${f.mode} ${f.clip})`);
        assert.ok(colliderDistance(house, f.x, f.z) < 0, `never out through the wall (${f.x.toFixed(3)}, ${f.z.toFixed(3)})`);
        assert.ok(f.y >= 0.5 - 1e-9, "never under the floor");
    }
});

/** Lane SURFACES: an elephant walking a 20 m circle at `pace` m/s, and its body's capsule as `types.ts` animalBodies has it. */
function elephant(t: number, pace: number) {
    const L = abilitiesOf("african-bush-elephant").D;
    const shape = bodyShape("african-bush-elephant", L);
    const a = (pace * t) / 20;
    const frame: HostFrame = {x: 20 * Math.sin(a), y: 0, z: 20 * (1 - Math.cos(a)), nx: 0, ny: 1, nz: 0, tx: Math.cos(a), ty: 0, tz: Math.sin(a), length: L, height: shape.height, radius: shape.radius, body: "m", rest: 0};
    const body: Solid = {kind: "post", id: "animal:ele", y0: 0, y1: shape.height, gap: 0, shape: "segment", ax: frame.x - frame.tx * shape.half, az: frame.z - frame.tz * shape.half, bx: frame.x + frame.tx * shape.half, bz: frame.z + frame.tz * shape.half, r: shape.radius};
    return {frame, body};
}

test("animals are solid to each other: a steered fox stops at an elephant's drawn body, within 3 cm", () => {
    const {body} = elephant(0, 0);
    const fox = abilitiesOf("red-fox");
    const room = new PracticeRoom({animal: {id: "fox", slug: "red-fox", zone: "farm_garden", area: null}, start: {x: 0, z: 6, yaw: Math.PI}, terrain: flat, now: 0, colliders: null, bodies: () => [body]});
    let now = 0;
    let f = room.step(NO_INPUT, 1 / 60, now);
    for (let k = 0; k < 60 * 10; k++) f = room.step({...NO_INPUT, dirX: 0, dirZ: -1, amount: 1}, 1 / 60, (now += 1000 / 60));
    const gap = solidDistance(body, f.x, f.z) - fox.radius;
    assert.ok(gap > -0.01 && gap < 0.03, `stopped ${(gap * 100).toFixed(1)} cm from its body`);
});

test("a sparrow lands on a walking elephant's back, rides it on its drawn back (within 3 mm) and takes off", () => {
    let t = 0;
    const host: RideHost = {id: "ele", at: (spot) => hostSurface(elephant(t, 1).frame, spot)};
    const room = new PracticeRoom({animal: {id: "b", slug: "house-sparrow", zone: "farm_garden", area: null}, start: {x: 0, z: 6, y: 5, yaw: Math.PI}, terrain: flat, now: 0, colliders: null, bodies: () => [elephant(t, 1).body], hostOf: (id) => (id === "ele" ? host : null)});
    let now = 0;
    let rode = 0;
    let worst = 0;
    let off = false;
    let at = room.step(NO_INPUT, 1 / 60, now);
    for (let k = 0; k < 60 * 25 && !off; k++) {
        t += 1 / 60;
        const {frame} = elephant(t, 1);
        const dx = frame.x - at.x, dz = frame.z - at.z, d = Math.hypot(dx, dz) || 1;
        const input = rode > 0 ? (t > 20 ? {...NO_INPUT, takeoff: true} : NO_INPUT) : {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: d > 0.3 ? 1 : 0, flap: true, vertical: d < 1.5 ? -1 : 0, land: d < 1.5};
        const f = (at = room.step(input, 1 / 60, (now += 1000 / 60)));
        if (f.ride) {
            rode++;
            worst = Math.max(worst, offSurface(frame, f));
        } else if (rode > 0) off = true;
    }
    assert.ok(rode > 60 * 5, `rode it ${(rode / 60).toFixed(1)} s`);
    assert.ok(worst < 0.003, `on its back (${(worst * 1000).toFixed(2)} mm off at worst)`);
    assert.ok(off, "took off from it");
});

test("lane SURFACES branches: a sparrow coming down perches on a drawn branch's top; a squirrel at a branch's end holds on", () => {
    // (A branch 4 m up along +x: places every 0.4 m, facing up.)
    const branch = Array.from({length: 6}, (_, i) => ({id: `tree:t:branch:${i}`, host: "tree:t", x: i * 0.4, y: 4, z: 0, nx: 0, ny: 1, nz: 0, r: 0.15, blade: false, tag: "branch" as const}));
    const canopy = (x: number, z: number, r: number) => branch.filter((p) => Math.hypot(p.x - x, p.z - z) <= r);
    const bird = new PracticeRoom({animal: {id: "b", slug: "house-sparrow", zone: "farm_garden", area: null}, start: {x: 0.8, z: 1.5, y: 5, yaw: Math.PI}, terrain: flat, now: 0, colliders: null, canopy});
    let now = 0;
    let f = bird.step(NO_INPUT, 1 / 60, now);
    for (let k = 0; k < 60 * 8 && f.mode !== "climb"; k++) {
        const dx = 0.8 - f.x, dz = -f.z, d = Math.hypot(dx, dz) || 1;
        f = bird.step({...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: Math.min(1, d), flap: true, vertical: d < 0.3 ? -1 : 0.5 * (4.6 - f.y), land: d < 0.3}, 1 / 60, (now += 1000 / 60));
    }
    assert.equal(f.mode, "climb", "perched");
    assert.ok(Math.abs(f.y - 4) < 0.01, `on the branch's top (${((f.y - 4) * 100).toFixed(1)} cm)`);
    // A squirrel on its last place, pushed on off the end for 3 s: it holds on.
    const sq = new PracticeRoom({animal: {id: "s", slug: "red-squirrel", zone: "farm_garden", area: null}, start: {x: 2, z: 0, y: 4.004, yaw: Math.PI / 2}, terrain: flat, now: 0, colliders: null, canopy});
    now = 0;
    let g = sq.step(NO_INPUT, 1 / 60, now);
    for (let k = 0; k < 180; k++) g = sq.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60, (now += 1000 / 60));
    assert.equal(g.mode, "climb", "held on at the branch's end");
    assert.ok(g.y > 3.9, `still up on the branch (${g.y.toFixed(2)} m)`);
});
