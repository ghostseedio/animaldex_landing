import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {cameraWorldOf, chaseDistance, ChaseView, LOOK_HOLD_S, thirdPerson, type CameraWorld} from "@/ark-scene/control/camera";
import {castEye} from "@/ark-scene/runtime/cast-eye";
import {CameraObstacles} from "@/ark-scene/runtime/camera";
import {HUD_GLASS} from "@/ark-scene/control/hud";
import {abilitiesOf} from "@/ark-control/species";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

// The four camera tests of v1's `ark-live-camera.test.ts`, ported to the obstacle cast (read-scene §4.1): its two
// first-person tests and its clips test are dropped with first person and `clips.ts`; third person's one test is
// split in four.

const flat: CameraWorld = {ground: () => 0, water: () => null};

test("camera: behind the animal on the view's turn, max(4 D, 0.6 m) back and 0.6 D up, 1.5 × in flight", () => {
    const fox = abilitiesOf("red-fox");
    const open = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: 0, pitch: -0.25}, flat);
    const back = Math.hypot(open.eye.x - open.target.x, open.eye.y - open.target.y - 0.6 * fox.D, open.eye.z - open.target.z);
    assert.ok(open.eye.z < 0 && Math.abs(open.eye.x) < 1e-9, "behind it, looking along +z");
    assert.ok(Math.abs(back - chaseDistance(fox.D, "ground")) < 0.05, `back ${back.toFixed(2)} m`);
    assert.equal(chaseDistance(fox.D, "ground"), Math.max(4 * fox.D, 0.6));
    assert.equal(chaseDistance(0.05, "ground"), 0.6, "never closer than 0.6 m (a mouse)");
    const eagle = abilitiesOf("golden-eagle");
    assert.ok(Math.abs(chaseDistance(eagle.D, "air") - Math.max(4 * eagle.D, 0.6) * 1.5) < 1e-9, "1.5 × in flight");
    const east = thirdPerson({x: 0, y: 0, z: 0, mode: "ground"}, fox, {yaw: Math.PI / 2, pitch: -0.25}, flat);
    assert.ok(east.eye.x < -1 && Math.abs(east.eye.z) < 1e-6, "turning the view turns the eye round it");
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
});

test("hud: its glass is the Ark's (ARK_GLASS in ark-world-tools.tsx)", () => {
    const tools = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/ark/ark-world-tools.tsx"), "utf8");
    const glass = /const GLASS = "([^"]+)"/.exec(tools)?.[1];
    assert.equal(HUD_GLASS, glass);
});
