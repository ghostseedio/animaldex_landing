/**
 * C34-ANIM: the animation foundation's body layers (src/ark-scene/anim/, docs/ark/anim-foundation.md), on the real
 * skeletons of the locomotion fixtures. Every layer is off unless its switch is on; on, each moves only what it
 * should (breath: the chest; a look: the chest and up, never the feet; a death: onto its side, low), and every timeline
 * is deterministic.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {newLocoAnimal} from "@/ark-scene/locomotion/layer";
import {flatGround} from "@/ark-scene/locomotion/ground";
import type {LocoInput, LocoRig} from "@/ark-scene/locomotion/types";
import {animLayer, breathShape, deathRoll, recoilCurve} from "@/ark-scene/anim/layers";
import {animOverride, setAnimRemoteForTest, animOn} from "@/ark-scene/anim/switches";
import {animSpecies, breathHzOf, fightStyleOf, massOf} from "@/ark-scene/anim/species";
import {splitLook} from "@/ark-scene/anim/look";
import {headLimits} from "@/ark-scene/head-look";
import {attackerOf, makePair, pairPose, pairSpacing} from "@/ark-scene/anim/contact";
import {animCues, clearAnimCues, setDeath} from "@/ark-scene/anim/cues";
import {boneSets, jointNow, pivotMotion, transformBones} from "@/ark-scene/anim/rows";

const FIXTURES = path.join(process.cwd(), "src/ark-scene/locomotion/fixtures");
const rigOf = (slug: string): LocoRig => buildLocoRig(JSON.parse(readFileSync(path.join(FIXTURES, `${slug}.json`), "utf8")) as RawSkeleton);

/** The rest pose as a skin row (identity per bone). */
const restRow = (rig: LocoRig) => {
    const rows = new Float32Array(rig.bones.length * 12);
    for (let b = 0; b < rig.bones.length; b++) rows.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], b * 12);
    return rows;
};

const inputOf = (rig: LocoRig, clock: number, extra: Partial<LocoInput> = {}): LocoInput => ({
    instance: new Matrix4().makeScale(2 / rig.length, 2 / rig.length, 2 / rig.length),
    scale: 2 / rig.length,
    yaw: 0,
    dt: 1 / 60,
    clock,
    seed: 0.3,
    ground: flatGround(0),
    grounded: true,
    clipNow: "idle",
    clipFrom: null,
    clipPhase: 0,
    anim: {id: "a1", slug: rig.slug, lengthM: 2, clips: new Set(["idle", "walk"])},
    ...extra
});

const withSwitches = (on: string, fn: () => void) => {
    const g = globalThis as {__arkAnim?: unknown};
    const before = g.__arkAnim;
    g.__arkAnim = on;
    try {
        fn();
    } finally {
        g.__arkAnim = before;
    }
};

test("switches: off unless the server or the development override says on", () => {
    setAnimRemoteForTest(null);
    assert.equal(animOn("breath"), false);
    setAnimRemoteForTest({breath: true});
    assert.equal(animOn("breath"), true);
    assert.equal(animOn("react"), false);
    setAnimRemoteForTest(null);
    assert.deepEqual(Array.from(animOverride("all") ?? []).sort(), ["acts", "blood", "breath", "burst", "collide", "contact", "lookat", "react", "settle", "sprint"]);
    assert.deepEqual(Array.from(animOverride("react,contact,bogus") ?? []), ["react", "contact"]);
    assert.equal(animOverride("none")?.size, 0);
    assert.equal(animOverride(undefined), null);
});

test("every layer off: the frame is untouched", () => {
    const rig = rigOf("red-deer");
    const rows = restRow(rig);
    const before = rows.slice();
    withSwitches("none", () => animLayer(rig, rows, 0, inputOf(rig, 1000), newLocoAnimal(), null));
    assert.deepEqual(rows, before);
});

test("species data: breathing slows with size, and fight styles come from the clips and the body", () => {
    assert.ok(breathHzOf("quadruped", 5000) < breathHzOf("quadruped", 100));
    assert.ok(breathHzOf("quadruped", 100) < breathHzOf("quadruped", 1));
    // A deer of about 100 kg breathes 12-25 times a minute at rest.
    const deer = breathHzOf("quadruped", 100) * 60;
    assert.ok(deer > 12 && deer < 25, `deer ${deer}`);
    assert.ok(breathHzOf("lizard", 10) < breathHzOf("quadruped", 10));
    assert.ok(massOf("red-deer", 2) > 50);
    assert.equal(fightStyleOf("red-deer", "quadruped", new Set(["clash"])), "butt");
    assert.equal(fightStyleOf("brown-bear", "quadruped", new Set(["fight"])), "rear");
    assert.equal(fightStyleOf("eurasian-wolf", "quadruped", new Set(["fight"])), "bite");
    assert.equal(fightStyleOf("mallard", "flying_bird", new Set()), "peck");
    assert.equal(fightStyleOf("komodo-dragon", "lizard", new Set()), "wrestle");
    const elephant = animSpecies("african-bush-elephant", "quadruped", 6);
    const mouse = animSpecies("house-mouse", "quadruped", 0.085);
    assert.ok(elephant.recoil < mouse.recoil && elephant.bodyHz < mouse.bodyHz);
});

test("breath moves the chest and barely the feet", () => {
    const rig = rigOf("red-deer");
    const rows = restRow(rig);
    const animal = newLocoAnimal();
    let maxChest = 0;
    let maxFoot = 0;
    withSwitches("breath", () => {
        for (let f = 0; f < 240; f++) {
            rows.set(restRow(rig));
            animLayer(rig, rows, 0, inputOf(rig, 1000 + f / 60), animal, null);
            const c = rows[rig.chest * 12] - 1;
            maxChest = Math.max(maxChest, Math.abs(c));
            for (const leg of rig.legs) maxFoot = Math.max(maxFoot, jointNow(rig, rows, 0, leg.foot, new Vector3()).distanceTo(new Vector3().setFromMatrixPosition(rig.bones[leg.foot].restWorld)));
        }
    });
    assert.ok(maxChest > 0.004 && maxChest < 0.05, `chest swell ${maxChest}`);
    assert.ok(maxFoot < 1e-6, `foot moved ${maxFoot}`);
});

test("look split: the spine takes a share, and what the head can't reach", () => {
    const lim = headLimits("quadruped", "red-deer");
    const small = splitLook({yaw: 0.4, pitch: 0}, lim, "quadruped");
    assert.ok(small.spine.yaw > 0 && small.spine.yaw < 0.2 && Math.abs(small.head.yaw + small.spine.yaw - 0.4) < 1e-9);
    const far = splitLook({yaw: 1.3, pitch: 0}, lim, "quadruped");
    assert.ok(far.head.yaw <= lim.yaw + 1e-9 && far.spine.yaw > 0.25);
    const fish = splitLook({yaw: 1, pitch: 0}, headLimits("fish"), "fish");
    assert.equal(fish.spine.yaw, 0);
});

test("death: buckles, falls onto its side and lies still; deterministic", () => {
    assert.equal(deathRoll(0).roll, 0);
    assert.ok(deathRoll(0.5).drop > 0.9);
    assert.ok(Math.abs(deathRoll(3).roll - 1.45) < 0.01);
    const rig = rigOf("red-deer");
    const rows = restRow(rig);
    clearAnimCues();
    setDeath("a1", {at: 1000, style: "side", side: 1});
    withSwitches("react", () => animLayer(rig, rows, 0, inputOf(rig, 1003), newLocoAnimal(), null));
    const hips = jointNow(rig, rows, 0, rig.hips, new Vector3());
    const head = jointNow(rig, rows, 0, rig.head, new Vector3());
    const restHead = new Vector3().setFromMatrixPosition(rig.bones[rig.head].restWorld);
    // Lying: the head far lower than standing, the hips moved toward its left (+x) side.
    assert.ok(head.y < restHead.y * 0.6, `head ${head.y} vs ${restHead.y}`);
    assert.ok(hips.x > 0, `hips x ${hips.x}`);
    // Down, its legs fold (knees bent): no stiff leg sticking out into a hunter at the throat (round 3).
    for (const l of rig.legs) {
        if (l.foot < 0 || l.upper < 0) continue;
        const reach = jointNow(rig, rows, 0, l.foot, new Vector3()).distanceTo(jointNow(rig, rows, 0, l.upper, new Vector3()));
        const rest = new Vector3().setFromMatrixPosition(rig.bones[l.foot].restWorld).distanceTo(new Vector3().setFromMatrixPosition(rig.bones[l.upper].restWorld));
        assert.ok(reach < rest * 0.93, `${l.key}: foot ${reach.toFixed(3)} from the hip, at rest ${rest.toFixed(3)}`);
    }
    clearAnimCues();
});

test("hits: a blow from its right pushes it to its left, then settles", () => {
    assert.equal(recoilCurve(-0.1, 2), 0);
    assert.ok(recoilCurve(0.08, 2) > 0.3);
    assert.ok(Math.abs(recoilCurve(2.4, 2)) < 0.01);
    const rig = rigOf("red-deer");
    clearAnimCues();
    // A blow travelling toward +x (from its right side to its left), at clock 1000.
    animCues.hits.set("a1", [{at: 1000, dx: 1, dz: 0, strength: 1}]);
    const rows = restRow(rig);
    withSwitches("react", () => animLayer(rig, rows, 0, inputOf(rig, 1000.08), newLocoAnimal(), null));
    const chest = jointNow(rig, rows, 0, rig.chest, new Vector3());
    const rest = new Vector3().setFromMatrixPosition(rig.bones[rig.chest].restWorld);
    assert.ok(chest.x > rest.x, `chest x ${chest.x} rest ${rest.x}`);
    clearAnimCues();
});

test("pairs: deterministic contacts, turns, spacing, and the striker leans in", () => {
    const p1 = makePair("spar", "a", "b", 100, 8, 3, 2);
    const p2 = makePair("spar", "a", "b", 100, 8, 3, 2);
    assert.deepEqual(p1.contacts, p2.contacts);
    assert.ok(p1.contacts.length >= 3);
    assert.equal(attackerOf(p1, 0), "a");
    assert.equal(attackerOf(p1, 1), "b");
    assert.ok(pairSpacing(2, 2, "grapple").distance < pairSpacing(2, 2, "spar").distance);
    const sp = animSpecies("red-deer", "quadruped", 2, new Set(["clash"]));
    const strike = pairPose(p1, "a", p1.contacts[0], sp);
    assert.ok(strike.fwd > 0.05 && strike.headDown > 0.2, JSON.stringify(strike));
    const outside = pairPose(p1, "a", 99, sp);
    assert.equal(outside.fwd, 0);
    const bear = animSpecies("brown-bear", "quadruped", 2.2, new Set(["fight"]));
    const g = makePair("grapple", "a", "b", 0, 6, 0);
    assert.ok(pairPose(g, "a", 3, bear).rear > 0.5);
});

test("rows: a pivot motion keeps the pivot where it is, and moves only the bones listed", () => {
    const rig = rigOf("african-lion");
    const rows = restRow(rig);
    const sets = boneSets(rig);
    assert.ok(sets.legs.size >= 12 && sets.body.length > 0 && sets.body.every((b) => !sets.legs.has(b)));
    const pivot = jointNow(rig, rows, 0, rig.chest, new Vector3());
    transformBones(rows, 0, sets.chestUp, pivotMotion(new Matrix4(), pivot.clone(), 0.3, 0.2, 0.1));
    assert.ok(jointNow(rig, rows, 0, rig.chest, new Vector3()).distanceTo(pivot) < 1e-6);
    for (const leg of rig.legs) assert.ok(jointNow(rig, rows, 0, leg.foot, new Vector3()).distanceTo(new Vector3().setFromMatrixPosition(rig.bones[leg.foot].restWorld)) < 1e-6);
});

test("breath shape: in quicker than out, a pause at the bottom", () => {
    assert.equal(breathShape(0), 0);
    assert.ok(breathShape(0.38) > 0.99);
    assert.ok(breathShape(0.95) === 0);
});

test("solo acts: filled in only where the rig has no clip, shaped by the fight style", async () => {
    const {soloForAct, soloPose, soloSeconds} = await import("@/ark-scene/anim/acts");
    assert.equal(soloForAct("strike", new Set(["walk"])), "strike");
    assert.equal(soloForAct("strike", new Set(["strike"])), null);
    assert.equal(soloForAct("stalk", new Set(["stalk"])), null);
    assert.equal(soloForAct("freeze", new Set()), "crouch");
    assert.equal(soloForAct("walk", new Set()), null);
    const lion = animSpecies("african-lion", "quadruped", 2.2);
    const wolf = animSpecies("eurasian-wolf", "quadruped", 1.2, new Set(["fight"]));
    const s = soloSeconds("strike", 2.2);
    assert.ok(soloPose("strike", s * 0.45, s, lion).rear > 0.2, "a cat rears into its strike");
    assert.ok(soloPose("strike", s * 0.45, s, wolf).fwd > 0.1, "a wolf lunges");
    assert.ok(soloPose("strike", s * 0.15, s, wolf).drop > 0.05, "it gathers first");
    assert.ok(soloPose("crouch", 5, 1e9, lion).drop > 0.15);
    assert.ok(soloPose("stoop", 1, 1e9, lion, 1.2).pitch < -0.8);
    assert.equal(Math.abs(soloPose("stoop", 1, 1e9, lion, 0.1).pitch), 0);
});

test("acts layer: a filled-in strike moves the body forward, never the hind feet", () => {
    const rig = rigOf("african-lion");
    const rows = restRow(rig);
    const animal = newLocoAnimal();
    withSwitches("acts", () => {
        animLayer(rig, rows, 0, inputOf(rig, 1000, {actState: "strike"}), animal, null);
        rows.set(restRow(rig));
        animLayer(rig, rows, 0, inputOf(rig, 1000.35, {actState: "strike"}), animal, null);
    });
    const chest = jointNow(rig, rows, 0, rig.chest, new Vector3());
    const rest = new Vector3().setFromMatrixPosition(rig.bones[rig.chest].restWorld);
    assert.ok(chest.distanceTo(rest) > 1e-3, "the chest moved");
    for (const leg of rig.legs.filter((l) => l.end === "hind")) assert.ok(jointNow(rig, rows, 0, leg.foot, new Vector3()).distanceTo(new Vector3().setFromMatrixPosition(rig.bones[leg.foot].restWorld)) < 1e-6);
});
