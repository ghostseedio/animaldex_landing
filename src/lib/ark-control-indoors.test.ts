/**
 * Indoors on the town island (PC-FEEL, coordinator 70, 2026-12-04: "a start at its real spot indoors, with walls,
 * floors and doors as colliders, so it can walk out of the door"). On the server's own town terrain: a cat drawn inside
 * a house starts on its floor, walks out of its front door onto the street and back in, every pose the server's
 * validator accepts; pushed into a wall it stays inside; upstairs it keeps to its storey; in a garden room it keeps to
 * the room; a bird drawn on a roof starts there; a spider drawn on a wall starts held on it.
 */
import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell, roofTopOf} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {standingStart} from "@/ark-control/rules";
import {onWallFace} from "@/ark-control/wall-cling";
import {IndoorIndex, type IndoorRoom} from "@/ark-control/indoors";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townPlan, type Building} from "@/ark-scene/islands/town/plan";
import {homeDoors} from "@/ark-scene/islands/town/doors";
import {local} from "@/ark-scene/islands/town/geom";

let terrain: LazyTerrain;
let house: Building;
let ground0: IndoorRoom;

before(async () => {
    const open = launchEnclosures();
    terrain = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    house = townPlan().buildings.find((b) => b.kind === "house" && b.floors >= 2)!;
    ground0 = terrain.indoors!.rooms.find((r) => r.id === `${house.id}~storey0`)!;
});

const CAT = "domestic-cat";
const factsOf = (slug: string) => ({id: "a", slug, zone: "farm_garden" as const, area: "house" as const, enclosure: null});

/** Steer `slug` from (x, y, z) along each leg (seconds, the world way it pushes), validating at 10 Hz as the server. */
function drive(slug: string, at: {x: number; y: number; z: number}, legs: Array<[number, number, number]>, onFrame?: (s: MoverState) => void) {
    const a = abilitiesOf(slug);
    const ctx = {a, facts: factsOf(slug), terrain, sig: null};
    let s = startMover({x: at.x, y: at.y, z: at.z, yaw: 0, mode: "ground"}, ctx);
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0}, t0);
    const rejected: string[] = [];
    let frame = 0;
    for (const [secs, dx, dz] of legs) {
        for (let i = 0; i < 60 * secs; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: dx || dz ? 1 : 0}, 1 / 60, ctx);
            frame++;
            onFrame?.(s);
            if (frame % 6) continue;
            const now = t0 + Math.round((frame / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}`);
            else if (v.kind === "accept" && Math.abs(v.pose.y - s.y) > 0.01) rejected.push(`y set to ${v.pose.y.toFixed(2)} from ${s.y.toFixed(2)}`);
        }
    }
    return {s, rejected};
}

const roomOf = (s: {x: number; y: number; z: number}) => terrain.indoors!.roomAt(s.x, s.z, s.y);

test("a cat drawn inside a house starts on its floor there (before: refused, its cell a blocked building)", () => {
    const a = abilitiesOf(CAT);
    const p = local(house.at, 0, 0);
    const stood = standingStart(a, factsOf(CAT), terrain, p.x, p.z, ground0.floor + 0.4);
    assert.ok(stood && stood.indoor, "starts indoors");
    assert.ok(Math.abs(stood.y - ground0.floor) < 1e-6, "on the ground floor");
    assert.equal(standingCell(terrain, p.x, p.z, "ground", stood.y).cell?.indoor, ground0.id);
});

test("it walks out of the front door onto the street and back in, every pose accepted", () => {
    const door = homeDoors(house).find((d) => d.side === "front")!;
    const inside = local(house.at, door.u, house.at.d / 2 - 1.5);
    const outX = -Math.sin(house.at.rot);
    const outZ = Math.cos(house.at.rot);
    let wasOut = false;
    const {s, rejected} = drive(CAT, {x: inside.x, y: ground0.floor, z: inside.z}, [
        [6, outX, outZ],
        [6, -outX, -outZ]
    ], (st) => {
        if (!roomOf(st)) wasOut = true;
    });
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.ok(wasOut, "out of the door");
    assert.equal(roomOf(s)?.id, ground0.id, "back inside on the ground floor");
});

test("pushed into a wall it stays inside; upstairs it keeps to its storey", () => {
    const sideX = Math.cos(house.at.rot);
    const sideZ = Math.sin(house.at.rot);
    const mid = local(house.at, 0, 0);
    const {s, rejected} = drive(CAT, {x: mid.x, y: ground0.floor, z: mid.z}, [[12, sideX, sideZ]]);
    assert.deepEqual(rejected.slice(0, 5), []);
    assert.equal(roomOf(s)?.id, ground0.id, "still inside");
    assert.ok(IndoorIndex.clear(ground0, s.x, s.z, abilitiesOf(CAT).radius), "clear of the wall");
    const up = terrain.indoors!.rooms.find((r) => r.id === `${house.id}~storey1`)!;
    const door = homeDoors(house).find((d) => d.side === "front")!;
    const inside = local(house.at, door.u, house.at.d / 2 - 1.5);
    const upstairs = drive(CAT, {x: inside.x, y: up.floor, z: inside.z}, [[8, -Math.sin(house.at.rot), Math.cos(house.at.rot)]]);
    assert.deepEqual(upstairs.rejected.slice(0, 5), []);
    assert.equal(roomOf(upstairs.s)?.id, up.id, "no door upstairs: it keeps to its storey");
});

test("in a garden room it keeps to the room", () => {
    const room = terrain.indoors!.rooms.find((r) => r.id.endsWith("~room"))!;
    const {s, rejected} = drive(CAT, {x: room.x, y: room.floor, z: room.z}, [[8, 1, 0], [8, 0, 1]]);
    assert.deepEqual(rejected.slice(0, 5), []);
    assert.equal(roomOf(s)?.id, room.id);
});

test("a bird drawn on a roof starts on it; a spider drawn a hand off a wall starts held on the wall", () => {
    const top = local(house.at, 0, 0);
    const cell = terrain.cell(top.x, top.z)!;
    const roof = roofTopOf(terrain, cell)!;
    const bird = standingStart(abilitiesOf("domestic-pigeon"), factsOf("domestic-pigeon"), terrain, top.x, top.z, roof);
    assert.ok(bird && !bird.indoor && Math.abs(bird.y - roof) < 1e-6, "on the roof");
    // A spider drawn 0.2 m out from the middle of the house's side, 3 m up.
    const sideX = Math.cos(house.at.rot);
    const sideZ = Math.sin(house.at.rot);
    const by = local(house.at, house.at.w / 2 + 0.2, 0);
    const y = ground0.floor + 3;
    const spider = standingStart(abilitiesOf("common-house-spider"), factsOf("common-house-spider"), terrain, by.x, by.z, y);
    assert.ok(spider, "held on the wall");
    assert.ok(onWallFace(terrain, abilitiesOf("common-house-spider"), spider.x, spider.z, spider.y), "on the face");
    assert.ok(Math.hypot(spider.x - by.x, spider.z - by.z) < 0.25 && Math.abs((spider.x - by.x) * sideZ - (spider.z - by.z) * sideX) < 0.01, "moved only onto the face, along its normal");
});

test("a gecko on the lamp over the front door starts on the wall's face, not indoors (a doorway is only as tall as its door)", () => {
    const door = homeDoors(house).find((d) => d.side === "front")!;
    // (The town's lamp walls: on the front's outer face, 2.4 m over the floor, `areas.ts`; here at the door's own u.)
    const p = local(house.at, door.u, house.at.d / 2 + 0.01);
    const y = ground0.floor + 2.4;
    assert.equal(terrain.indoors!.roomAt(p.x, p.z, y), null, "over the door: not in its doorway");
    assert.equal(terrain.indoors!.roomAt(p.x, p.z, ground0.floor + 1)?.id, ground0.id, "in the doorway under its top");
    const gecko = standingStart(abilitiesOf("common-house-gecko"), factsOf("common-house-gecko"), terrain, p.x, p.z, y);
    assert.ok(!gecko?.indoor, "never dropped onto the floor inside");
});
