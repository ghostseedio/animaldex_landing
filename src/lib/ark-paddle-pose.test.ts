/**
 * ANIMATIONS (the owner, 2026-12-05: the Sumatran tiger "appears frozen" in the sea): a four-legged mammal's dog paddle
 * posed from its skeleton (`locomotion/paddle-pose.ts`), on the real rigs' skeletons (src/ark-scene/locomotion/fixtures/).
 */

import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {DataUtils, Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {LEG_PHASE, legStroke, PADDLE_FRAMES, PaddlePose, paddleShaped, POWER_SHARE, posedPaddleRows} from "@/ark-scene/locomotion/paddle-pose";
import {cyclesFor} from "@/ark-scene/rig-player";
import {paddleClip} from "@/ark-scene/locomotion/paddle-clip";

const FIXTURES = path.join(process.cwd(), "src/ark-scene/locomotion/fixtures");
const raws = readdirSync(FIXTURES)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(FIXTURES, f), "utf8")) as RawSkeleton);
const at = (m: Matrix4) => new Vector3(m.elements[12], m.elements[13], m.elements[14]);

test("the four-legged mammals paddle (the big cats, a dog, a bear, a deer, an elephant), and primates and tortoises; birds, insects and frogs don't (theirs: ark-water-strokes.test.ts)", () => {
    const shaped = raws.filter((raw) => paddleShaped(buildLocoRig(raw))).map((raw) => raw.slug);
    for (const slug of ["african-bush-elephant", "african-lion", "brown-bear", "cheetah", "domestic-dog", "red-deer", "chimpanzee", "aldabra-giant-tortoise"]) assert.ok(shaped.includes(slug), slug);
    for (const slug of ["black-ant", "carolina-wolf-spider", "coconut-crab", "american-bullfrog", "mallard", "komodo-dragon"]) assert.ok(!shaped.includes(slug), `${slug} doesn't paddle this way`);
});

test("each leg is straight through its power stroke and sweeps back; folded on the way forward", () => {
    for (const end of ["fore", "hind"] as const) {
        const start = legStroke(end, 0);
        const end_ = legStroke(end, POWER_SHARE - 1e-6);
        assert.ok(end_.upper < start.upper - 40, `${end}: sweeps back`);
        for (const u of [0.05, 0.2, 0.4]) {
            const s = legStroke(end, u);
            assert.equal(s.lower, s.upper, `${end} at ${u}: extended`);
        }
        const mid = legStroke(end, POWER_SHARE + (1 - POWER_SHARE) / 2);
        assert.ok(mid.lower < mid.upper - 60, `${end}: the lower limb folded back at mid-recovery`);
        // (A loop: the end of the recovery is the start of the power stroke.)
        assert.ok(Math.abs(legStroke(end, 1 - 1e-6).upper - start.upper) < 0.01);
    }
});

test("no diagonal pair strokes together (Fish & DiNenno: not a trot); the forelegs alternate", () => {
    const phase = (end: "fore" | "hind", side: 1 | -1) => LEG_PHASE[end][String(side) as "1" | "-1"];
    assert.notEqual(phase("fore", 1), phase("hind", -1));
    assert.notEqual(phase("fore", -1), phase("hind", 1));
    assert.equal(Math.abs(phase("fore", 1) - phase("fore", -1)), 0.5);
});

test("on the tiger-shaped rigs the paws move through the cycle and the loop closes; the head is lifted", () => {
    for (const raw of raws) {
        const rig = buildLocoRig(raw);
        if (!paddleShaped(rig)) continue;
        const pose = new PaddlePose(rig);
        const w = () => rig.bones.map(() => new Matrix4());
        const a = pose.pose(0, w());
        const b = pose.pose(0.25, w());
        const c = pose.pose(1, w());
        for (const leg of rig.legs) {
            assert.ok(at(a[leg.foot]).distanceTo(at(b[leg.foot])) > rig.height * 0.05, `${raw.slug} ${leg.key}: its paw moves`);
            assert.ok(at(a[leg.foot]).distanceTo(at(c[leg.foot])) < 1e-6, `${raw.slug} ${leg.key}: the loop closes`);
        }
        // (A head carried forward lifts; a primate's, already up over its shoulders, stays where it is.)
        if (rig.head >= 0) assert.ok(at(a[rig.head]).y > at(rig.bones[rig.head].restWorld).y - 1e-6, `${raw.slug}: the head up`);
    }
});

test("the rows are appended after the rig's own, a loop played by distance, at a stroke cycle per 0.35 body lengths", () => {
    const raw = raws.find((r) => r.slug === "african-lion")!;
    const rig = buildLocoRig(raw);
    const bones = rig.bones.length;
    const own = new Uint16Array(bones * 12 * 3);
    const out = posedPaddleRows(rig, own, bones, DataUtils.toHalfFloat)!;
    assert.ok(out);
    assert.equal(out.data.length, own.length + (PADDLE_FRAMES + 1) * bones * 12);
    assert.equal(out.clip.row, 3);
    assert.equal(out.clip.loop, true);
    assert.equal(out.clip.family, "dog");
    assert.ok(Math.abs(cyclesFor(out.clip, rig.length * 0.35) - 1) < 1e-9);
    // (Afloat, the scene plays it by the distance moving and in time still: `paddle-clip.ts`.)
    assert.deepEqual(paddleClip("idle", (n) => n === "paddle" || n === "walk", true), {name: "paddle", mode: "distance"});
    assert.deepEqual(paddleClip("idle", (n) => n === "paddle", false), {name: "paddle", mode: "time"});
});
