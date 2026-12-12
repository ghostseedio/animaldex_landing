/**
 * C34-ANIM round 4: a body lowered with its legs folded under it (`src/ark-scene/anim/fold.ts`). On the real red-deer
 * skeleton, a crouch keeps every leg's top joint the same distance from the body (nothing tears at the shoulder or
 * hip: the "sliver" at a downed deer's neck) and brings each foot most of the way back to where it stood, bending mostly at the knee.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import type {LocoRig} from "@/ark-scene/locomotion/types";
import {crouchFold, legIk, IK_MAX_UPPER} from "@/ark-scene/anim/fold";
import {boneSets, jointNow, pivotMotion} from "@/ark-scene/anim/rows";
import {Matrix4} from "three";

const m = new Matrix4();

const FIXTURES = path.join(process.cwd(), "src/ark-scene/locomotion/fixtures");
const rigOf = (slug: string): LocoRig => buildLocoRig(JSON.parse(readFileSync(path.join(FIXTURES, `${slug}.json`), "utf8")) as RawSkeleton);

const restRow = (rig: LocoRig) => {
    const rows = new Float32Array(rig.bones.length * 12);
    for (let b = 0; b < rig.bones.length; b++) rows.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], b * 12);
    return rows;
};

test("legIk bends mostly at the knee: the upper joint within its clamp, the foot onto a near mark", () => {
    const u = new Vector3(0, 1, 0), knee = new Vector3(0, 0.5, 0.05), foot = new Vector3(0, 0, 0);
    const ik = legIk(u, knee, foot, new Vector3(0, 0.12, 0), 1);
    assert.ok(Math.abs(ik.upper) <= IK_MAX_UPPER + 1e-9, `upper ${ik.upper}`);
    pivotMotion(m, u, 0, ik.upper, 0);
    const k = knee.clone().applyMatrix4(m), f = foot.clone().applyMatrix4(m);
    f.applyMatrix4(pivotMotion(m, k, 0, ik.lower, 0));
    assert.ok(f.distanceTo(new Vector3(0, 0.12, 0)) < 0.05, `foot at ${f.y.toFixed(3)}, ${f.z.toFixed(3)}`);
    assert.ok(Math.abs(ik.lower) > 0.1, "the knee bent further");
});

test("a crouch on the red deer keeps its legs joined to the body and its feet near the ground", () => {
    const rig = rigOf("red-deer");
    assert.equal(rig.plan, "quadruped");
    const rows = restRow(rig);
    const sets = boneSets(rig);
    const legs = rig.legs.filter((l) => l.upper >= 0 && l.end !== "mid" && l.foot >= 0 && l.lower >= 0);
    assert.ok(legs.length >= 4, "four legs");
    const parentOf = (b: number) => rig.bones[b].parent;
    const gap = (l: (typeof legs)[number]) => {
        const p = parentOf(l.upper);
        return jointNow(rig, rows, 0, l.upper, new Vector3()).distanceTo(jointNow(rig, rows, 0, p, new Vector3()));
    };
    const before = legs.map((l) => ({gap: gap(l), foot: jointNow(rig, rows, 0, l.foot, new Vector3()), top: jointNow(rig, rows, 0, l.upper, new Vector3()).y}));
    const depth = 0.35 * rig.legHeight;
    crouchFold(rig, rows, 0, sets, depth);
    legs.forEach((l, i) => {
        assert.ok(Math.abs(gap(l) - before[i].gap) < 1e-4, `leg ${i} stays joined`);
        const top = jointNow(rig, rows, 0, l.upper, new Vector3()).y;
        assert.ok(Math.abs(before[i].top - depth - top) < 1e-4, `leg ${i} top went down with the body`);
        // (Mostly back up: the knee does what the clamped shoulder or thigh can't; a deep buckle sinks the hooves a little.)
        const foot = jointNow(rig, rows, 0, l.foot, new Vector3());
        assert.ok(before[i].foot.y - foot.y < 0.4 * depth, `leg ${i} foot within reach of its mark (sank ${(before[i].foot.y - foot.y).toFixed(3)} of ${depth.toFixed(3)})`);
    });
});

test("sprint: the spine arches with the feet gathered, stretches with them apart, only at a gallop's pace", async () => {
    const {strideFlex, sprintShare, sprintFlex, restSpread} = await import("@/ark-scene/anim/sprint");
    const {newSpring} = await import("@/ark-scene/locomotion/secondary");
    assert.ok(strideFlex(0.5, 1) > 0.9, "gathered: arched");
    assert.ok(strideFlex(1.4, 1) < -0.8, "reaching: stretched");
    assert.equal(sprintShare(2), 0);
    assert.equal(sprintShare(7), 1);
    const rig = rigOf("cheetah");
    assert.ok((restSpread(rig) ?? 0) > 0, "fore feet ahead of the hind");
    const rows = restRow(rig);
    // (Standing feet, a gallop's pace: no flex wanted; a walk's pace: none either.)
    const spring = newSpring();
    for (let i = 0; i < 30; i++) sprintFlex(rig, rows.slice(), 0, boneSets(rig), spring, 7, true, 1 / 60);
    assert.ok(Math.abs(sprintFlex(rig, rows.slice(), 0, boneSets(rig), spring, 7, true, 1 / 60)) < 1e-3);
});
