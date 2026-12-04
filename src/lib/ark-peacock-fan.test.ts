import test from "node:test";
import assert from "node:assert/strict";
import {BufferAttribute, BufferGeometry, Matrix4} from "three";
import {PeacockFans, TRAIN_FAN_CLIP, TRAIN_FAN_KINDS, TRAIN_FAN_OPEN_SECONDS, TRAIN_FAN_RADIUS, trainFanGeometry, trainFanOpen, trainRattle} from "@/ark-scene/peacock-fan";
import {RECIPE_CLIPS, recipeClip, trainOf} from "@/ark-scene/rig-player";
import type {HeadBone} from "@/ark-scene/meal-mouth";

test("a displaying peafowl plays its raise where its rig has one, else its display as before", () => {
    assert.deepEqual(RECIPE_CLIPS.display.clips.slice(0, 2), [TRAIN_FAN_CLIP, "display"]);
    assert.equal(recipeClip("display", (name) => name === TRAIN_FAN_CLIP || name === "display")?.name, TRAIN_FAN_CLIP);
    assert.equal(recipeClip("dance", (name) => name === "display")?.name, "display", "every other displaying kind is unchanged");
    assert.deepEqual(Object.keys(TRAIN_FAN_KINDS).sort(), ["green-peafowl", "indian-peafowl"]);
});

test("the wheel's hub: only a rig with the raise, at its rump (its body's rear, at its tail joint's height), carried by its hips", () => {
    const pivot = (name: string) => (name === "tail1" ? ([0, 0.4, -0.1] as [number, number, number]) : null);
    const bones = ["hips", "chest", "tail0", "tail1"];
    // A body from z -0.3 to 0.5 on the hips and chest, its train behind on tail1 (z to -0.9), 1.0 tall.
    const n = 100;
    const pos = new Float32Array(n * 3);
    const joints = new Float32Array(n * 4);
    const weights = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        const train = i >= 80;
        pos.set([0, train ? 0.3 : (i / 80) * 1.0, train ? -0.4 - (i - 80) * 0.025 : -0.3 + (i / 79) * 0.8], i * 3);
        joints.set([train ? 3 : i % 2, 2, 0, 0], i * 4);
        weights.set([0.8, 0.2, 0, 0], i * 4);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(pos, 3));
    geometry.setAttribute("arkJoints", new BufferAttribute(joints, 4));
    geometry.setAttribute("arkWeights", new BufferAttribute(weights, 4));
    const train = trainOf({train_fan: {}}, bones, pivot, geometry)!;
    assert.equal(train.hips, 0);
    assert.deepEqual(train.rest.slice(0, 2), [0, 0.4], "at the tail joint's height");
    assert.ok(train.rest[2] <= -0.28 && train.rest[2] >= -0.3, `the body's rear, not the train's tip nor the hips' middle (${train.rest[2]})`);
    assert.ok(Math.abs(train.height - 79 / 80) < 1e-6, "its standing height");
    assert.equal(trainOf({display: {}}, bones, pivot, geometry), null, "no raise: no wheel");
});

test("open with the rig's fade into the raise, closed with its fade out; the rattle in the loop's bout only", () => {
    assert.equal(trainFanOpen({now: {name: TRAIN_FAN_CLIP, phase: 0}, from: {name: "idle", phase: 0}, fade: 0.25}), 0.25);
    assert.equal(trainFanOpen({now: {name: "walk", phase: 0}, from: {name: TRAIN_FAN_CLIP, phase: 0}, fade: 0.25}), 0.75);
    assert.equal(trainFanOpen({now: {name: "walk", phase: 0}, from: null, fade: 1}), 0);
    assert.equal(trainRattle(0.1), 0);
    assert.equal(trainRattle(0.4), 1);
    assert.equal(trainRattle(0.7), 0);
    const fans = new PeacockFans();
    let open = 0;
    for (let t = 0; t < TRAIN_FAN_OPEN_SECONDS - 0.05; t += 0.05) open = fans.openOf("a", true, 0.05);
    assert.ok(open > 0.85 && open < 1, `opening over ${TRAIN_FAN_OPEN_SECONDS} s (${open})`);
    open = fans.openOf("a", true, 0.1);
    assert.equal(open, 1);
    for (let t = 0; t < 1; t += 0.05) open = fans.openOf("a", false, 0.05);
    assert.equal(open, 0, "closed again");
    fans.dispose();
});

test("the wheel stands on the rump as posed, the bird's size, carried by its hips; none when closed", () => {
    const fans = new PeacockFans();
    const still: HeadBone = {read: (_row, k) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0][k], a: [0, 0, 0, 1], b: [0, 0, 0, 0], rest: -1};
    const instance = new Matrix4().makeTranslation(10, 0, 5);
    fans.begin(0);
    fans.add(instance, still, [0, 0.4, -0.3], 0.9, 1, 0, 0, 7);
    fans.add(instance, still, [0, 0.4, -0.3], 0.9, 0, 0, 0, 7);
    fans.end();
    assert.equal(fans.mesh.count, 1, "a closed wheel is not drawn");
    const m = new Matrix4();
    fans.mesh.getMatrixAt(0, m);
    const e = m.elements;
    assert.deepEqual([e[12], e[13], e[14]].map((v) => Math.round(v * 1000) / 1000), [10, 0.4, 4.7], "on the rump");
    const r = Math.hypot(e[4], e[5], e[6]);
    assert.ok(Math.abs(r - TRAIN_FAN_RADIUS * 0.9) < 1e-6, "its radius the train's");
    assert.ok(e[6] > 0 && e[5] > 0.99 * r, "upright, its top tipped a little forward over the back");
    const geometry = trainFanGeometry();
    assert.ok(geometry.getAttribute("fanUV") && geometry.index!.count > 1000);
    fans.dispose();
});
