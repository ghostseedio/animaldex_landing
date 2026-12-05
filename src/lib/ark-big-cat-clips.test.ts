/**
 * ANIMATIONS (PC-FEEL for coordinator 70, 2026-12-05): a big cat's posed `clamber` and `leap_swipe`
 * (`locomotion/big-cat-pose.ts`) on the real lion and cheetah skeletons; and feed_lie, lying over its carcass at a meal.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {DataUtils, Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {BigCatPose, bigCatShaped, CLAMBER_FRAMES, CLAMBER_PITCH_DEG, FEED_CARCASS, FEED_GATE, FEED_LIE_FRAMES, FEED_LIE_SECONDS, feedLieFits, LEAP_AT, LEAP_FRAMES, LEAP_RISE_H, posedBigCatRows} from "@/ark-scene/locomotion/big-cat-pose";

const rawOf = (slug: string) => JSON.parse(readFileSync(path.join(process.cwd(), "src/ark-scene/locomotion/fixtures", `${slug}.json`), "utf8")) as RawSkeleton;
const rigOf = (slug: string) => buildLocoRig(rawOf(slug));
const at = (m: Matrix4) => new Vector3(m.elements[12], m.elements[13], m.elements[14]);
const fresh = (pose: BigCatPose) => pose.rig.bones.map(() => new Matrix4());

test("the big cats take the clips; a dog does not", () => {
    assert.ok(bigCatShaped("african-lion", rigOf("african-lion")));
    assert.ok(bigCatShaped("cheetah", rigOf("cheetah")));
    assert.equal(bigCatShaped("domestic-dog", rigOf("domestic-dog")), false);
    assert.equal(posedBigCatRows("domestic-dog", rigOf("domestic-dog"), new Uint16Array(0), rigOf("domestic-dog").bones.length, DataUtils.toHalfFloat), null);
});

test("clamber: the body up along the trunk at its pitch through the whole cycle, the fore paws reaching above the hind", () => {
    const rig = rigOf("african-lion");
    const pose = new BigCatPose(rig);
    for (let k = 0; k < 8; k++) {
        const w = pose.clamber(k / 8, fresh(pose));
        const head = at(w[rig.head]), hips = at(w[rig.hips]);
        const rise = Math.atan2(head.y - hips.y, Math.abs(head.z - hips.z)) * (180 / Math.PI);
        assert.ok(rise > CLAMBER_PITCH_DEG - 15, `phase ${k / 8}: head ${rise.toFixed(0)}° up from the hips`);
        const foreY = Math.max(...rig.legs.filter((l) => l.end === "fore").map((l) => at(w[l.foot]).y));
        const hindY = Math.max(...rig.legs.filter((l) => l.end === "hind").map((l) => at(w[l.foot]).y));
        assert.ok(foreY > hindY, `phase ${k / 8}: fore paws above the hind`);
    }
});

test("leap_swipe: crouches, rises about its rise at the top with a fore paw over its head, and ends standing as it began", () => {
    const rig = rigOf("african-lion");
    const pose = new BigCatPose(rig);
    const rest = at(rig.bones[rig.hips].restWorld);
    const hipsAt = (t: number) => at(pose.leap(t, fresh(pose))[rig.hips]).y - rest.y;
    assert.ok(hipsAt(LEAP_AT.crouch) < -0.1 * rig.legHeight, "crouched before the spring");
    const top = Math.max(...[0.45, 0.5, 0.55, 0.6].map(hipsAt));
    assert.ok(top > 0.8 * LEAP_RISE_H * rig.legHeight, `hips up ${(top / rig.legHeight).toFixed(2)} leg heights at the top`);
    const w = pose.leap((LEAP_AT.swipe0 + LEAP_AT.swipe1) / 2, fresh(pose));
    const swiper = rig.legs.find((l) => l.end === "fore" && l.side === 1)!;
    assert.ok(at(w[swiper.foot]).y > at(w[rig.head]).y - 0.3 * rig.legHeight, "the striking paw up by the head");
    const end = pose.leap(1, fresh(pose));
    rig.bones.forEach((b, i) => assert.ok(at(end[i]).distanceTo(at(b.restWorld)) < 1e-3 * rig.length, `bone ${i} back at rest`));
});

test("the clips' rows and metadata", () => {
    const rig = rigOf("cheetah");
    const per = rig.bones.length * 12;
    const own = new Uint16Array(per * 3);
    const out = posedBigCatRows("cheetah", rig, own, rig.bones.length, DataUtils.toHalfFloat)!;
    const [clamber, leap] = out.clips;
    assert.equal(clamber.name, "clamber");
    assert.equal(clamber.loop, true);
    assert.equal(clamber.row, 3);
    assert.equal(leap.name, "leap_swipe");
    assert.equal(leap.loop, false);
    assert.equal(leap.row, 3 + clamber.rows);
    assert.equal(out.data.length, own.length + (clamber.rows + leap.rows) * per);
    assert.ok(leap.name === "leap_swipe" && leap.rise > 0);
});

test("nothing under the ground (coordinator 70: the lion sank to its head in the crouch): no vertex below the ground in any leap frame, none into the bark in any clamber frame, the paws planted standing", () => {
    for (const slug of ["african-lion", "cheetah"]) {
        const raw = rawOf(slug);
        const rig = buildLocoRig(raw);
        const pose = new BigCatPose(rig, {positions: raw.positions, joints: raw.joints, weights: raw.weights});
        const probe = new BigCatPose(rig, {positions: raw.positions, joints: raw.joints, weights: raw.weights});
        const ground = pose.groundY;
        const eps = 1e-4 * rig.height;
        for (let k = 0; k <= LEAP_FRAMES; k++) {
            const t = k / LEAP_FRAMES;
            const w = pose.leap(t, fresh(pose));
            const low = probe.lowestVertex(w);
            assert.ok(low >= ground - eps, `${slug} leap ${t.toFixed(2)}: lowest ${((low - ground) / rig.height).toFixed(3)} heights`);
            // (Standing, crouching, springing and landing: on the ground, not over it.)
            if (t <= LEAP_AT.off || t >= LEAP_AT.down) assert.ok(low <= ground + 0.02 * rig.height, `${slug} leap ${t.toFixed(2)}: on the ground`);
        }
        for (let k = 0; k < CLAMBER_FRAMES; k++) {
            const low = probe.lowestVertex(pose.clamber(k / CLAMBER_FRAMES, fresh(pose), false));
            assert.ok(low >= ground - eps, `${slug} clamber ${k}: into the bark`);
        }
        // The crouch is its bent legs: the hips down a quarter of a leg height or more.
        const y0 = rig.bones[rig.hips].restWorld.elements[13];
        assert.ok(pose.leap(LEAP_AT.crouch, fresh(pose))[rig.hips].elements[13] - y0 < -0.25 * rig.legHeight, `${slug} crouches`);
    }
});

test("feed_lie (coordinator 70: a big cat lying at its meal): on the ground, belly down, its body out of the carcass and its head at it; a loop of two tugs twisting each way", () => {
    for (const slug of ["african-lion", "cheetah"]) {
        const raw = rawOf(slug);
        const rig = buildLocoRig(raw);
        const skin = {positions: raw.positions, joints: raw.joints, weights: raw.weights};
        const pose = new BigCatPose(rig, skin);
        const probe = new BigCatPose(rig, skin);
        const ground = pose.groundY;
        const eps = 1e-4 * rig.height;
        const hipsRest = rig.bones[rig.hips].restWorld.elements[13];
        for (let k = 0; k < FEED_LIE_FRAMES; k++) {
            const w = pose.feedLie(k / FEED_LIE_FRAMES, fresh(pose));
            // Lying: its lowest point on the ground, nothing under it; the hips well down from standing.
            const low = probe.lowestVertex(w);
            assert.ok(Math.abs(low - ground) <= eps, `${slug} frame ${k}: lowest ${((low - ground) / rig.height).toFixed(3)} heights from the ground`);
            assert.ok(w[rig.hips].elements[13] - hipsRest < -0.3 * rig.legHeight, `${slug} frame ${k}: lying, not standing`);
            const check = probe.carcassCheck(w)!;
            assert.ok(check.inside <= FEED_GATE.inside * check.body, `${slug} frame ${k}: ${check.inside} of ${check.body} body vertices in the carcass`);
            // Its head never far from the carcass (it eats it).
            assert.ok(check.reach < 0.3, `${slug} frame ${k}: head ${check.reach.toFixed(2)} lengths off the carcass`);
        }
        assert.ok(feedLieFits(pose, fresh(pose)), `${slug}: the gate`);
        // A loop: its first frame is its last's next.
        const a = pose.feedLie(0, fresh(pose)), b = pose.feedLie(1, fresh(pose));
        rig.bones.forEach((_, i) => assert.ok(at(a[i]).distanceTo(at(b[i])) < 1e-6 * rig.length, `${slug} bone ${i} loops`));
        // The tugs twist the head each way: its up axis tips one way on the first tug and the other on the second.
        const twistAxis = (u: number) => {
            const w = pose.feedLie(u, fresh(pose));
            const e = w[rig.head].elements;
            return e[1];
        };
        assert.notEqual(Math.sign(twistAxis(0.31) - twistAxis(0.02)), Math.sign(twistAxis(0.81) - twistAxis(0.52)) || 2, `${slug}: twists each way`);
    }
});

test("feed_lie's gate catches a body in the carcass, and its rows come only where wanted", () => {
    const raw = rawOf("african-lion");
    const rig = buildLocoRig(raw);
    // Its own skin plus a few vertices on the hips that the lie carries into the carcass's middle: its body in it.
    const skinned = {positions: raw.positions, joints: raw.joints, weights: raw.weights};
    const real = new BigCatPose(rig, skinned);
    const posed = real.feedLie(0, fresh(real));
    const mid = rig.legs.reduce((sum, l) => sum + l.hip[2], 0) / rig.legs.length;
    const centre = new Vector3(0, real.groundY + FEED_CARCASS.radius * rig.length, mid + real.fwd * FEED_CARCASS.ahead * rig.length);
    const back = posed[rig.hips].clone().invert().premultiply(rig.bones[rig.hips].restWorld);
    const extra = [-0.02, 0, 0.02].map((dx) => centre.clone().add(new Vector3(dx * rig.length, 0, 0)).applyMatrix4(back));
    const bad = {
        positions: [...Array.from(raw.positions), ...extra.flatMap((v) => [v.x, v.y, v.z])],
        joints: [...Array.from(raw.joints), ...extra.flatMap(() => [rig.hips, 0, 0, 0])],
        weights: [...Array.from(raw.weights), ...extra.flatMap(() => [1, 0, 0, 0])]
    };
    const check = new BigCatPose(rig, bad).carcassCheck(posed)!;
    assert.ok(check.inside >= 3, `${check.inside} in it`);
    assert.equal(feedLieFits(new BigCatPose(rig, bad), fresh(real)), false, "a body in the carcass fails it");
    assert.equal(feedLieFits(real, fresh(real)), true, "its own body does not");
    const per = rig.bones.length * 12;
    const own = new Uint16Array(per * 3);
    const both = posedBigCatRows("african-lion", rig, own, rig.bones.length, DataUtils.toHalfFloat, skinned, {climb: true, feed: true})!;
    assert.deepEqual(both.clips.map((c) => c.name), ["feed_lie", "clamber", "leap_swipe"]);
    const feed = both.clips[0];
    assert.ok(feed.name === "feed_lie" && feed.loop && feed.seconds === FEED_LIE_SECONDS && feed.rows === FEED_LIE_FRAMES + 1);
    assert.equal(both.data.length, own.length + both.clips.reduce((s, c) => s + c.rows, 0) * per);
    const feedOnly = posedBigCatRows("african-lion", rig, own, rig.bones.length, DataUtils.toHalfFloat, skinned, {climb: false, feed: true})!;
    assert.deepEqual(feedOnly.clips.map((c) => c.name), ["feed_lie"]);
    assert.equal(feedOnly.clips[0].row, 3);
    assert.equal(posedBigCatRows("african-lion", rig, own, rig.bones.length, DataUtils.toHalfFloat, skinned, {climb: false, feed: false}), null);
    // The default (as before this): the climb clips alone.
    assert.deepEqual(posedBigCatRows("cheetah", rigOf("cheetah"), new Uint16Array(rigOf("cheetah").bones.length * 12 * 3), rigOf("cheetah").bones.length, DataUtils.toHalfFloat)!.clips.map((c) => c.name), ["clamber", "leap_swipe"]);
});
