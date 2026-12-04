import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {cameraWorldOf, chaseDistance, ChaseView, LOOK_HOLD_S, MOVED_HOLD_S, thirdPerson, type CameraWorld} from "@/ark-scene/control/camera";
import {castEye} from "@/ark-scene/runtime/cast-eye";
import {CameraObstacles, meetDistance} from "@/ark-scene/runtime/camera";
import {HUD_GLASS} from "@/ark-scene/control/hud";
import {abilitiesOf} from "@/ark-control/species";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

// The four camera tests of v1's `ark-live-camera.test.ts`, ported to the obstacle cast (read-scene §4.1): its two
// first-person tests and its clips test are dropped with first person and `clips.ts`; third person's one test is
// split in four.

const flat: CameraWorld = {ground: () => 0, water: () => null};

test("camera: behind the animal on the view's turn, 0.6 D up, at practice's chase distance, 1.5 × in flight", () => {
    const fox = abilitiesOf("red-fox");
    const open = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: 0, pitch: -0.25}, flat);
    const back = Math.hypot(open.eye.x - open.target.x, open.eye.y - open.target.y - 0.6 * fox.D, open.eye.z - open.target.z);
    assert.ok(open.eye.z < 0 && Math.abs(open.eye.x) < 1e-9, "behind it, looking along +z");
    assert.ok(Math.abs(back - chaseDistance(fox.D, "ground")) < 0.05, `back ${back.toFixed(2)} m`);
    // Practice's chase camera (index.ts chasePuppet): 5 lengths back (4 on a phone), 3.5 m to 30 m.
    assert.equal(chaseDistance(fox.D, "ground"), Math.min(Math.max(5 * fox.D, 3.5), 30));
    assert.equal(chaseDistance(0.8, "ground", {phone: true}), 3.5, "never nearer than 3.5 m (a mid-sized one)");
    assert.equal(chaseDistance(2, "ground"), 10);
    assert.equal(chaseDistance(2, "ground", {phone: true}), 8);
    assert.equal(chaseDistance(25, "swim"), 30, "never further than 30 m (a whale)");
    // A small one framed as the scene meets it; a tiny one (a flea, drawn lifted) 14 of its drawn lengths off.
    assert.equal(chaseDistance(0.1, "ground", {aspect: 1.5}), meetDistance(0.1, 1.5) * 1.3);
    assert.ok(chaseDistance(0.1, "ground") < 1, "a mouse is not chased from 3.5 m");
    assert.equal(chaseDistance(0.05, "ground", {trueLength: 0.0014}), 0.05 * 14);
    assert.equal(chaseDistance(0.001, "ground", {trueLength: 0.001}), 0.02, "never nearer than 2 cm");
    assert.equal(chaseDistance(0.001, "ground", {trueLength: 0.001, minDistance: 0.05}), 0.05, "nor than the orbit's nearest");
    const eagle = abilitiesOf("golden-eagle");
    assert.ok(Math.abs(chaseDistance(eagle.D, "air") - chaseDistance(eagle.D, "ground") * 1.5) < 1e-9, "1.5 × in flight");
    const east = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: Math.PI / 2, pitch: -0.25}, flat);
    assert.ok(east.eye.x < -1 && Math.abs(east.eye.z) < 1e-6, "turning the view turns the eye round it");
    // The view's distance, when it has one, is the one used (eased in and out of flight over practice's 0.45 s).
    const view = new ChaseView(0, -0.25);
    assert.equal(view.ease(4, 1 / 60), 4, "the first frame is where it wants");
    for (let i = 0; i < 27; i++) view.ease(6, 1 / 60);
    assert.ok(view.distance! > 4.9 && view.distance! < 5.4, `about 63% of the way in 0.45 s: ${view.distance!.toFixed(2)}`);
    const held = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: 0, pitch: 0, distance: 5}, flat);
    assert.ok(Math.abs(Math.hypot(held.eye.z - held.target.z, held.eye.x - held.target.x) - 5) < 0.01);
});

test("camera: pulled in before an obstacle by the runtime's cast (a trunk), never through it", () => {
    const fox = abilitiesOf("red-fox");
    // A trunk 1.5 m behind the fox (its capsule from the ground to 3 m).
    const obstacles = new CameraObstacles([], [{kind: "capsule", x: 0, z: -1.5, y0: 0, y1: 3, r: 0.25}]);
    const world: CameraWorld = {...flat, cast: (from, to, radius) => castEye(obstacles, from, to, radius)};
    const tight = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: 0, pitch: -0.1}, world);
    assert.ok(tight.eye.z > -1.5 + 0.25, `in front of the trunk: ${tight.eye.z.toFixed(2)}`);
    const clear = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: 0, pitch: -0.1}, {...flat, cast: (from, to, radius) => castEye(new CameraObstacles([]), from, to, radius)});
    assert.ok(clear.eye.z < tight.eye.z - 0.3, "with nothing there it stays back");
    // A crown the animal is inside (it climbed) never stops the cast.
    const crown = new CameraObstacles([], [{kind: "ellipsoid", x: 0, y: 3, z: 0, rx: 2, ry: 1.5, rz: 2, solid: false}]);
    assert.equal(castEye(crown, {x: 0, y: 3, z: 0}, {x: 0, y: 3.5, z: -3}, 0.35), 1);
    // The forest fill counts only under the tier's share.
    const ranked = new CameraObstacles([], [{kind: "capsule", x: 0, z: -1.5, y0: 0, y1: 3, r: 0.25, rank: 0.8}]);
    assert.equal(castEye(ranked, {x: 0, y: 0.5, z: 0}, {x: 0, y: 0.5, z: -3}, 0.35, 0.5), 1, "not drawn at this tier");
    assert.ok(castEye(ranked, {x: 0, y: 0.5, z: 0}, {x: 0, y: 0.5, z: -3}, 0.35, 1) < 0.5);
});

test("camera: never under the ground, up a hill behind it", () => {
    const fox = abilitiesOf("red-fox");
    const hill: CameraWorld = {...flat, ground: (_x, z) => (z < 0 ? -z * 2 : 0)};
    const up = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: 0, pitch: 0.5}, hill);
    assert.ok(up.eye.y >= hill.ground(up.eye.x, up.eye.z) + 0.3, `over the ground: ${up.eye.y.toFixed(2)}`);
});

test("camera: on the animal's side of the water, the surface read from the sampler's waterSurface (a lake above the sea)", () => {
    // The bigger island's lake: its surface at 3 m, its bed at −1 m; the sea's 0 is under it.
    const lake = {
        version: "t",
        heightAt: () => -1,
        isWater: () => true,
        waterSurface: () => 3,
        slope: () => 0,
        zoneAt: () => "river_lake",
        attachPoints: () => [],
        blocked: () => false
    } as unknown as ArkWorldSampler;
    const world = cameraWorldOf(lake);
    assert.equal(world.water(0, 0), 3, "the lake's own level, not the sea's");
    const fish = thirdPerson({x: 0, y: 1.5, z: 0, mode: "swim"}, abilitiesOf("atlantic-salmon"), {yaw: 0, pitch: -1}, world);
    assert.ok(fish.eye.y < 3 - 0.19, `under the lake's surface with the fish: ${fish.eye.y.toFixed(2)}`);
    const duck = thirdPerson({x: 0, y: 3, z: 0, mode: "paddle"}, abilitiesOf("mallard"), {yaw: 0, pitch: 0.5}, world);
    assert.ok(duck.eye.y > 3 + 0.19, `over it with a paddling duck: ${duck.eye.y.toFixed(2)}`);
});

test("camera: the chase view swings round behind a moving animal, but not just after the reader looked round", () => {
    const view = new ChaseView(0, -0.25);
    for (let i = 0; i < 300; i++) view.follow(Math.PI / 2, true, 1 / 60, i / 60);
    assert.ok(Math.abs(view.yaw - Math.PI / 2) < 0.05, `behind it: ${view.yaw.toFixed(2)}`);
    view.look(1, 0, 10);
    const looked = view.yaw;
    view.follow(Math.PI / 2, true, 1 / 60, 10 + LOOK_HOLD_S / 2);
    assert.equal(view.yaw, looked, "held where the reader turned it");
    const still = new ChaseView(0, -0.25);
    for (let i = 0; i < 120; i++) still.follow(2, false, 1 / 60, i / 60);
    assert.equal(still.yaw, 0, "a still animal leaves the view alone");
    // Practice's: it keeps swinging for 0.6 s after the last step, then holds.
    const stopped = new ChaseView(0, -0.25);
    stopped.follow(2, true, 1 / 60, 0);
    const stepped = stopped.yaw;
    stopped.follow(2, false, 1 / 60, MOVED_HOLD_S / 2);
    const swung = stopped.yaw;
    assert.ok(swung > stepped, "still swinging just after it stopped");
    stopped.follow(2, false, 1 / 60, MOVED_HOLD_S + 0.1);
    assert.equal(stopped.yaw, swung, "held once it has been still a while");
});

test("hud: its glass is the Ark's (ARK_GLASS in ark-world-tools.tsx)", () => {
    const tools = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/ark/ark-world-tools.tsx"), "utf8");
    const glass = /const GLASS = "([^"]+)"/.exec(tools)?.[1];
    assert.equal(HUD_GLASS, glass);
});

test("camera: on a flat roof (a jackdaw on a block of flats), the eye backs off over the roof to a clear view, never down into the building", () => {
    // (flats-1: its drawn roof 12.21 m, a camera box of it up to 12.30 m; the bird's middle 0.18 m over the roof, within its eye's radius of the box's top.)
    const block = new CameraObstacles([], [{kind: "box", x: 0, z: 0, y0: 2.6, y1: 12.3, hx: 8.1, hz: 5.2, rotation: 0}]);
    const from = {x: 0, y: 12.39, z: 0};
    // Behind it and up a little (the chase view's): clear all the way, not pulled in against the bird.
    assert.equal(castEye(block, from, {x: 0, y: 13.6, z: -3.5}, 0.35), 1);
    const jackdaw = abilitiesOf("jackdaw");
    const roofWorld: CameraWorld = {ground: () => 2.6, water: () => null, cast: (a, b, r) => castEye(block, a, b, r)};
    const pose = thirdPerson({x: 0, y: 12.21, z: 0, mode: "ground"}, jackdaw, {yaw: 0, pitch: -0.2}, roofWorld);
    const back = Math.hypot(pose.eye.x - pose.target.x, pose.eye.z - pose.target.z);
    assert.ok(back > 0.8 * chaseDistance(jackdaw.D, "ground") * Math.cos(0.2), `the eye ${back.toFixed(2)} m back`);
    // Down behind it, into the roof: stopped before its middle goes in.
    const into = castEye(block, from, {x: 0, y: 10.4, z: -3}, 0.35);
    assert.ok(into < 1 && from.y + (10.4 - from.y) * into >= 12.3 - 1e-6, `stopped at the roof (${into.toFixed(2)})`);
    // (A wall in its way, not under it, still stops the whole sphere.)
    const wall = new CameraObstacles([], [{kind: "box", x: 0, z: -2, y0: 0, y1: 20, hx: 3, hz: 0.2, rotation: 0}]);
    assert.ok(castEye(wall, from, {x: 0, y: 13.6, z: -3.5}, 0.35) < 0.5);
});
