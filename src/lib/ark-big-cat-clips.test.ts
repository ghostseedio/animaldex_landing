/**
 * ANIMATIONS (PC-FEEL for coordinator 70, 2026-12-05): a big cat's posed `clamber` and `leap_swipe`
 * (`locomotion/big-cat-pose.ts`) on the real lion and cheetah skeletons.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {DataUtils, Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {BigCatPose, bigCatShaped, CLAMBER_FRAMES, CLAMBER_PITCH_DEG, LEAP_AT, LEAP_FRAMES, LEAP_RISE_H, posedBigCatRows} from "@/ark-scene/locomotion/big-cat-pose";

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
