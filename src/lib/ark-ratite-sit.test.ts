/**
 * RATITE SIT (ANIMATIONS for coordinator 70, 2026-12-05): an ostrich, emu, rhea or cassowary sitting on its hocks, posed
 * from its skeleton (`locomotion/ratite-sit.ts`), on the live ostrich and emu rigs (decimated: `fixtures-ratites/`, from
 * the behaviours harness's `--dump`); and the ratite pair's mating on it (`mating-acts.ts`, `live-matings.ts`).
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {DataUtils, Matrix4, Quaternion, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {posedRatiteRows, RatiteSit, ratiteShaped, SIT_FRAMES, SIT_GATE, SIT_LEGS} from "@/ark-scene/locomotion/ratite-sit";
import {FAMILIES, MATING_FAMILY_NAMES, matingFamilyOf, mountLiftOf, RATITE_MOUNT_LIFT} from "@/ark-scene/mating-acts";
import {matingPose, matingScript, type MatingBody} from "@/ark-scene/live-matings";
import table from "@/ark-scene/mating-acts.json";

type Raw = RawSkeleton & {positions: number[]; joints: number[]; weights: number[]};
const rawOf = (dir: string, slug: string) => JSON.parse(readFileSync(path.join(process.cwd(), "src/ark-scene/locomotion", dir, `${slug}.json`), "utf8")) as Raw;
const ratite = (slug: string) => {
    const raw = rawOf("fixtures-ratites", slug);
    const rig = buildLocoRig(raw);
    return {raw, rig, sit: new RatiteSit(rig, raw)};
};
const at = (m: Matrix4) => new Vector3(m.elements[12], m.elements[13], m.elements[14]);
const fresh = (n: number) => Array.from({length: n}, () => new Matrix4());

test("the ratites sit (the mating table's ratite family on two legs); a chicken does not", () => {
    for (const slug of ["ostrich", "emu"]) assert.ok(ratiteShaped(slug, ratite(slug).rig), slug);
    const chicken = rawOf("fixtures", "domestic-chicken");
    const rig = buildLocoRig(chicken);
    assert.equal(ratiteShaped("domestic-chicken", rig), false);
    assert.equal(posedRatiteRows("domestic-chicken", rig, new Uint16Array(0), rig.bones.length, DataUtils.toHalfFloat, chicken).data, null);
    // (The ostrich's skeleton under another kind's name is not a ratite either: the kind decides.)
    assert.equal(ratiteShaped("domestic-chicken", ratite("ostrich").rig), false);
});

test("sat: down on its keel (the belly at the ground, nothing under it), the shanks flat forward, the toes as standing, the neck up", () => {
    for (const slug of ["ostrich", "emu"]) {
        const {rig, sit} = ratite(slug);
        const check = sit.check();
        assert.ok(check.ok, `${slug}: ${check.reason}`);
        assert.ok(check.belly <= SIT_GATE.belly && check.sink <= SIT_GATE.sink, `${slug} belly ${check.belly} sink ${check.sink}`);
        const w = sit.pose(1, fresh(rig.bones.length));
        const rest = rig.bones.map((b) => b.restWorld);
        // Down by most of its legs' height.
        const drop = at(rest[rig.hips]).y - at(w[rig.hips]).y;
        assert.ok(drop > 0.6 * rig.legHeight, `${slug}: hips down ${(drop / rig.legHeight).toFixed(2)} of its leg height`);
        for (const leg of rig.legs) {
            // The shank (tarsometatarsus) along the ground, forward from the joint.
            const d = at(w[leg.foot]).sub(at(w[leg.lower]));
            const deg = (Math.atan2(sit.fwd * d.z, -d.y) * 180) / Math.PI;
            assert.ok(Math.abs(deg - SIT_LEGS.lower) < 3, `${slug} ${leg.key}: shank at ${deg.toFixed(0)}°`);
            // The foot turned as it stands (the rigs have no toe bone: turned with the shank, the toes pointed up and back).
            const q = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(w[leg.foot]));
            const q0 = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(rest[leg.foot]));
            assert.ok(q.angleTo(q0) < 1e-3, `${slug} ${leg.key}: foot turned ${q.angleTo(q0)}`);
        }
        // The head held up over the back.
        assert.ok(at(w[rig.head]).y > at(w[rig.hips]).y + 0.25 * rig.height, `${slug}: head up`);
        // Asleep the head comes down in front, still over the ground.
        const asleep = sit.pose(1, fresh(rig.bones.length), true);
        assert.ok(at(asleep[rig.head]).y < at(w[rig.head]).y - 0.05 * rig.height, `${slug}: head lower asleep`);
        assert.ok(sit.lowest(asleep, null) >= sit.lowest(rest.map((m) => m.clone()), null) - 1e-6, `${slug}: nothing under the ground asleep`);
    }
});

test("its way down: from standing as at rest (t 0), never under the ground on the way", () => {
    const {rig, sit} = ratite("ostrich");
    const ground = sit.lowest(rig.bones.map((b) => b.restWorld.clone()), null);
    const w0 = sit.pose(0, fresh(rig.bones.length));
    rig.bones.forEach((b, i) => assert.ok(w0[i].equals(b.restWorld) || at(w0[i]).distanceTo(at(b.restWorld)) < 1e-9, `bone ${b.name} at rest`));
    for (let k = 0; k <= 10; k++) assert.ok(Math.abs(sit.lowest(sit.pose(k / 10, fresh(rig.bones.length)), null) - ground) < 1e-6, `t ${k / 10} on the ground`);
});

test("the rows: lie_down and get_up (each the other reversed), lie and sleep held, set down on the ground (grounded)", () => {
    const {raw, rig} = ratite("emu");
    const bones = rig.bones.length;
    const own = new Uint16Array(bones * 12 * 3);
    const out = posedRatiteRows("emu", rig, own, bones, DataUtils.toHalfFloat, raw);
    assert.ok(out.data, `refused: ${out.check?.reason}`);
    const by = Object.fromEntries(out.clips.map((c) => [c.name, c]));
    assert.deepEqual(Object.keys(by).sort(), ["get_up", "lie", "lie_down", "sleep"]);
    for (const c of out.clips) assert.equal(c.grounded, true);
    assert.equal(by.lie.base, "lying");
    assert.equal(by.sleep.base, "lying");
    assert.equal(by.lie_down.base, undefined);
    assert.equal(by.lie_down.rows, SIT_FRAMES + 1);
    assert.equal(by.lie_down.row, 3);
    assert.equal(out.data.length, own.length + (2 * (SIT_FRAMES + 1) + 4) * bones * 12);
    const per = bones * 12;
    const row = (r: number) => Array.from(out.data!.subarray(r * per, (r + 1) * per));
    assert.deepEqual(row(by.lie_down.row), row(by.get_up.row + by.get_up.rows - 1), "down's first is up's last");
    assert.deepEqual(row(by.lie_down.row + by.lie_down.rows - 1), row(by.lie.row), "down ends sat");
    assert.notDeepEqual(row(by.lie.row), row(by.sleep.row), "asleep, the neck bowed");
});

test("the ratite pair: every ratite kind has its mount's lift on her, and he squats on her back on his sit while she sits", () => {
    const kinds = Object.entries((table as {kinds: Record<string, number>}).kinds).filter(([, i]) => MATING_FAMILY_NAMES[i] === "ratite").map(([slug]) => slug).sort();
    assert.deepEqual(kinds, Object.keys(RATITE_MOUNT_LIFT).sort());
    for (const slug of kinds) {
        assert.equal(matingFamilyOf(slug), "ratite");
        assert.ok((mountLiftOf(slug) ?? 0) > 0.2 && (mountLiftOf(slug) ?? 1) < 0.4, slug);
    }
    assert.equal(mountLiftOf("plains-zebra"), null);
    assert.equal(FAMILIES.ratite.posture!.his, "rest");
    assert.equal(FAMILIES.ratite.posture!.her.state, "rest");
    const body = (x: number, over: Partial<MatingBody>): MatingBody => ({x, z: 0, pace: 1, length: 1.6, height: 2.2, plan: "flightless_bird", courtship: null, male: null, family: "ratite", ...over});
    let sc = null;
    for (let i = 0; i < 200 && !sc; i++) {
        const s = matingScript(body(0, {male: true, mountLift: mountLiftOf("ostrich")}), body(10, {male: false}), `r${i}`);
        if (s && s.attempts.length === 1) sc = s;
    }
    assert.ok(sc);
    assert.equal(sc.mountLift, RATITE_MOUNT_LIFT.ostrich);
    const took = sc.attempts[0];
    const mid = (took.on + took.off) / 2;
    const he = matingPose(sc, true, mid, () => 0, "b")!;
    const she = matingPose(sc, false, mid, () => 0, "a")!;
    // Both seated (their states played on the rigs' own clips: `ActPose.court`), he raised onto her by his kind's lift.
    assert.equal(she.state, "rest");
    assert.equal(she.court, true);
    assert.equal(he.state, "rest");
    assert.equal(he.court, true);
    assert.equal(he.raised, true);
    assert.ok(Math.abs(he.base - RATITE_MOUNT_LIFT.ostrich * 2.2) < 1e-6, `lift ${he.base}`);
    // A third of her length behind her middle.
    assert.ok(Math.abs(Math.hypot(he.x - she.x, he.z - she.z) - 0.3 * 1.6) < 1e-6);
    // His kantling before it: seated (rest), swaying.
    const kant = matingPose(sc, true, sc.walk + 0.5, () => 0, "b")!;
    assert.equal(kant.state, "rest");
    assert.equal(kant.court, true);
});
