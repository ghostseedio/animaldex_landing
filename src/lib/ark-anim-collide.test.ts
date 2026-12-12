/**
 * C34-ANIM round 3 (`ark_anim_collide`): heads kept apart in a paired grapple or spar (`src/ark-scene/anim/collide.ts`).
 * The push is half the overlap and only ever outward, clamped; the muzzle moves by it about the neck joint. On the real
 * brown-bear skeleton, two bears face to face with their heads sunk into each other end up further apart with the
 * switch on, and nothing changes with it off, outside a grapple or spar, or before the partner has drawn.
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
import {animLayer} from "@/ark-scene/anim/layers";
import {halfPush, headsDrawn, pushMotion, HEAD_R} from "@/ark-scene/anim/collide";
import {makePair} from "@/ark-scene/anim/contact";
import {animCues, clearAnimCues, type PairKind} from "@/ark-scene/anim/cues";
import {jointNow} from "@/ark-scene/anim/rows";

const FIXTURES = path.join(process.cwd(), "src/ark-scene/locomotion/fixtures");
const rigOf = (slug: string): LocoRig => buildLocoRig(JSON.parse(readFileSync(path.join(FIXTURES, `${slug}.json`), "utf8")) as RawSkeleton);

const restRow = (rig: LocoRig) => {
    const rows = new Float32Array(rig.bones.length * 12);
    for (let b = 0; b < rig.bones.length; b++) rows.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], b * 12);
    return rows;
};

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

test("halfPush: nothing when apart; half the overlap along the line between centres; clamped", () => {
    const out = new Vector3();
    halfPush([{x: 0, y: 0, z: 0, r: 1}], [{x: 3, y: 0, z: 0, r: 1}], 10, out);
    assert.equal(out.length(), 0);
    halfPush([{x: 0, y: 0, z: 0, r: 1}], [{x: 1.5, y: 0, z: 0, r: 1}], 10, out);
    assert.ok(Math.abs(out.x - -0.25) < 1e-9 && Math.abs(out.y) < 1e-9 && Math.abs(out.z) < 1e-9, `push ${out.toArray()}`);
    halfPush([{x: 0, y: 0, z: 0, r: 1}], [{x: 0.1, y: 0, z: 0, r: 1}], 0.2, out);
    assert.ok(Math.abs(out.length() - 0.2) < 1e-9 && out.x < 0);
    // (Dead centre on: still a direction.)
    halfPush([{x: 0, y: 0, z: 0, r: 1}], [{x: 0, y: 0, z: 0, r: 1}], 10, out);
    assert.ok(out.length() > 0.5);
});

test("pushMotion: the muzzle moves by the push across the neck, the pivot stays, a push along the neck is a shift", () => {
    const pivot = new Vector3(0, 1, 0), lever = new Vector3(0, 1, 1);
    const turn = new Matrix4(), shift = new Vector3();
    pushMotion(pivot, lever, new Vector3(0.05, 0, 0), 0.6, turn, shift);
    const moved = lever.clone().applyMatrix4(turn);
    assert.ok(Math.abs(moved.x - 0.05) < 2e-3, `muzzle x ${moved.x}`);
    assert.ok(pivot.clone().applyMatrix4(turn).distanceTo(pivot) < 1e-9);
    assert.ok(shift.length() < 1e-9);
    pushMotion(pivot, lever, new Vector3(0, 0, -0.04), 0.6, turn, shift);
    assert.ok(Math.abs(shift.z - -0.04) < 1e-9);
    assert.ok(lever.clone().applyMatrix4(turn).distanceTo(lever) < 1e-9);
});

/** Two brown bears face to face, `gap` m between their roots, drawn A, B, A, B at the cue's start (the pair's own pose is still at rest). */
function faceToFace(switches: string, kind: PairKind, gap: number): number {
    const rig = rigOf("brown-bear");
    const s = 2 / rig.length;
    const at = 500;
    clearAnimCues();
    headsDrawn.clear();
    animCues.pairs.push(makePair(kind, "a", "b", at, 6, 1, 2));
    const instA = new Matrix4().makeScale(s, s, s);
    const instB = new Matrix4().makeTranslation(0, 0, gap).multiply(new Matrix4().makeRotationY(Math.PI)).multiply(new Matrix4().makeScale(s, s, s));
    const input = (id: string, inst: Matrix4): LocoInput => ({
        instance: inst,
        scale: s,
        yaw: id === "a" ? 0 : Math.PI,
        dt: 1 / 60,
        clock: at,
        seed: 0.3,
        ground: flatGround(0),
        grounded: true,
        clipNow: "idle",
        clipFrom: null,
        clipPhase: 0,
        anim: {id, slug: "brown-bear", lengthM: 2, clips: new Set(["idle", "walk"])}
    });
    let rowsA = restRow(rig), rowsB = restRow(rig);
    const animalA = newLocoAnimal(), animalB = newLocoAnimal();
    withSwitches(switches, () => {
        for (let k = 0; k < 2; k++) {
            rowsA = restRow(rig);
            rowsB = restRow(rig);
            animLayer(rig, rowsA, 0, input("a", instA), animalA, null);
            animLayer(rig, rowsB, 0, input("b", instB), animalB, null);
        }
    });
    const ha = jointNow(rig, rowsA, 0, rig.head, new Vector3()).applyMatrix4(instA);
    const hb = jointNow(rig, rowsB, 0, rig.head, new Vector3()).applyMatrix4(instB);
    return ha.distanceTo(hb);
}

test("bears face to face with their heads sunk in: apart with the switch on, untouched without it or outside a grapple", () => {
    const rig = rigOf("brown-bear");
    const headZ = rig.bones[rig.head].restWorld.elements[14] * (2 / rig.length);
    // (Roots placed so the two head joints sit a tenth of the sum of their radii apart: deep in each other.)
    const gap = 2 * headZ + 0.1 * 2 * HEAD_R * 2;
    const before = faceToFace("contact", "grapple", gap);
    const after = faceToFace("contact,collide", "grapple", gap);
    assert.ok(before < 2 * HEAD_R * 2 * 0.2, `the setup sinks the heads in (${before.toFixed(3)} m)`);
    assert.ok(after > before + 0.05, `pushed apart: ${before.toFixed(3)} → ${after.toFixed(3)} m`);
    assert.equal(faceToFace("contact,collide", "pin", gap).toFixed(6), before.toFixed(6));
    assert.equal(faceToFace("collide", "grapple", gap).toFixed(6), faceToFace("none", "grapple", gap).toFixed(6));
    // Far apart: nothing to push.
    assert.equal(faceToFace("contact,collide", "grapple", gap + 3).toFixed(6), faceToFace("contact", "grapple", gap + 3).toFixed(6));
});
