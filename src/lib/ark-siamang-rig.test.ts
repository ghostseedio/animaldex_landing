/**
 * PRIMATES (the owner, 2026-12-01: "the siamang needs desperate improvement"): the siamang's rig rebuilt on a primate
 * skeleton (`pets/gibbon.py` in the app repo: shoulder, elbow, wrist, hooked fingers, legs, no tail; no sitting rest
 * pose), so its hands can take the canopy's holds; on its route it plays its own baked brachiation locked to the swing,
 * and it keeps its own sitting sleep.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import path from "node:path";
import {Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {armsFit, brachiateDriver, brachiateSync, type LocoCanopy} from "@/ark-scene/locomotion/brachiate";
import type {LocoInput, LocoLeg, LocoRig} from "@/ark-scene/locomotion/types";
import {flatGround} from "@/ark-scene/locomotion/ground";
import {bakesOwnSit} from "@/ark-scene/rig-player";

const rig: LocoRig = buildLocoRig(JSON.parse(readFileSync(path.join(process.cwd(), "src/lib/__fixtures__/primates/siamang-skeleton.json"), "utf8")) as RawSkeleton);
const arm = (side: 1 | -1) => rig.legs.find((l) => l.end === "fore" && l.side === side)!;
const tip = (world: Matrix4[], leg: LocoLeg) => new Vector3(...leg.contact).applyMatrix4(rig.bones[leg.foot].restWorld.clone().invert()).applyMatrix4(world[leg.foot]);

test("the new siamang rig has two arms that can hold (no sitting rest pose, no tail chain)", () => {
    assert.equal(rig.plan, "primate");
    assert.equal(rig.sitting, false);
    assert.ok(armsFit(rig), "its arms fit the brachiation driver");
    assert.equal(rig.legs.filter((l) => l.end === "hind").length, 2);
});

test("on its holds the hand it hangs from is on the wood, the left then the right", () => {
    const shoulder = new Vector3().setFromMatrixPosition(rig.bones[arm(1).upper].restWorld);
    const reach = arm(1).upperLength + arm(1).lowerLength;
    for (const lead of [1, -1] as const) {
        const hold = shoulder.clone().add(new Vector3(0, 0.9 * reach, 0.1 * reach));
        const next = hold.clone().add(new Vector3(0, 0, 1.6 * reach));
        const canopy: LocoCanopy = {phase: "swing", hand: {x: hold.x, y: hold.y, z: hold.z}, next: {x: next.x, y: next.y, z: next.z}, lead, u: 0.4, brachiate: true};
        const world = rig.bones.map((b) => b.restWorld.clone());
        const input = {instance: new Matrix4(), scale: 1, yaw: 0, dt: 1 / 60, clock: 0, seed: 0.3, ground: flatGround(0), grounded: false, clipNow: "brachiate", clipFrom: null, clipPhase: 0, canopy} as unknown as LocoInput;
        assert.ok(brachiateDriver.takes(rig, input));
        brachiateDriver.pose(rig, input, world, brachiateDriver.init(rig));
        assert.ok(tip(world, arm(lead)).distanceTo(hold) < 0.02 * rig.height, `hand on hold: ${tip(world, arm(lead)).distanceTo(hold).toFixed(4)}`);
    }
});

test("the baked brachiation is locked to the route: the left hand's hold is the clip's first half, the right's its second", () => {
    assert.equal(brachiateSync(1, 0), 0);
    assert.equal(brachiateSync(1, 1), 0.5);
    assert.equal(brachiateSync(-1, 0), 0.5);
    assert.ok(brachiateSync(-1, 1) < 1 && brachiateSync(-1, 1) > 0.99);
    assert.equal(brachiateSync(1, 0.5), brachiateSync(1, 0.5), "pure: the same for every viewer");
});

test("a rig that bakes its own brachiation keeps its own sitting sleep; others get the posed sit", () => {
    assert.equal(bakesOwnSit({idle: 1, brachiate: 1, sit: 1, sleep: 1}), true);
    assert.equal(bakesOwnSit({idle: 1, sit: 1, sleep: 1}), false);
});
