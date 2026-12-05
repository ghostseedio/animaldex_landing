/**
 * MATING ACTS (owner via coordinator 70, 2026-12-05): each kind's mating family and its pair's posture, the act's shown
 * length and its real-length cue, and the plan CALLS hangs the calls on.
 */

import assert from "node:assert/strict";
import test from "node:test";
import census from "../../data/ark/mating-acts-census.json";
import {FAMILIES, MATING_FAMILY_NAMES, matingFamilyOf, matingPlan, postureAt, REPRO_FAMILIES, SHOWN_MOST, shownSeconds, type MatingFamily} from "@/ark-scene/mating-acts";
import {matingPose, matingScript, type MatingBody} from "@/ark-scene/live-matings";

const body = (x: number, over: Partial<MatingBody> = {}): MatingBody => ({x, z: 0, pace: 1, length: 2, height: 1.4, plan: "quadruped", courtship: null, male: null, ...over});
/** A key whose mating has no failed try (`failedTries` 0). */
const keyOne = (() => {
    for (let i = 0; i < 200; i++) {
        const sc = matingScript(body(0, {male: true}), body(10, {male: false}), `k${i}`);
        if (sc && sc.attempts.length === 1) return `k${i}`;
    }
    throw new Error("no key");
})();

test("the owner's examples are in their families", () => {
    const want: Record<string, MatingFamily> = {
        ostrich: "ratite",
        emu: "ratite",
        "domestic-dog": "canid_tie",
        "red-fox": "canid_tie",
        mallard: "waterfowl",
        "green-anaconda": "snake",
        "monarch-butterfly": "end_to_end",
        "common-darter": "wheel",
        "leopard-slug": "hermaphrodite",
        "common-earthworm": "hermaphrodite",
        "common-octopus": "reach",
        "sumatran-tiger": "mount",
        "common-frog": "amplexus"
    };
    for (const [slug, family] of Object.entries(want)) assert.equal(matingFamilyOf(slug), family, slug);
});

test("census: every kind that mated aboard lately has a family, and every family with a posture or a repro act plays", () => {
    assert.deepEqual(census.none, []);
    for (const [family, row] of Object.entries(census.census as Record<string, {kinds: number; plays: boolean}>)) {
        assert.ok(MATING_FAMILY_NAMES.includes(family as MatingFamily), family);
        assert.ok(row.plays, `${family} plays`);
        assert.ok(FAMILIES[family as MatingFamily].posture || REPRO_FAMILIES.has(family as MatingFamily), `${family}: a posture or a repro act`);
    }
});

test("every posed family has its source and a real length; a long act is shown shortened with its cue, a short one at its length", () => {
    for (const name of MATING_FAMILY_NAMES) {
        const spec = FAMILIES[name];
        assert.ok(spec.source.length > 10, name);
        if (!spec.posture || name === "mount") continue;
        assert.ok(spec.real[0] > 0 && spec.real[1] >= spec.real[0], name);
        // (Never down into the ground: her lift is never negative.)
        assert.ok(spec.posture.her.lift >= 0, `${name}: her lift`);
    }
    const snake = shownSeconds("snake", 10);
    assert.ok(snake.seconds <= SHOWN_MOST && snake.cue === "hours");
    const bird = shownSeconds("bird", 10);
    assert.ok(bird.seconds <= 10 && bird.cue === null);
});

test("a canid pair ends rump to rump: he turns to face away early in the act and stays", () => {
    const p = FAMILIES.canid_tie.posture!;
    assert.equal(postureAt(p, 0, 0).yaw, 0);
    assert.ok(Math.abs(postureAt(p, 0.5, 30).yaw - Math.PI) < 1e-9);
    assert.ok(postureAt(p, 0.5, 30).along < -0.9, "behind her, rump to rump");
});

test("a snake pair's act: shortened to the shown most, with the hours cue on the script, and the two lie together, not mounted", () => {
    const sc = matingScript(body(0, {male: true, plan: "legless", family: "snake"}), body(10, {male: false, plan: "legless", family: "snake"}), keyOne)!;
    assert.equal(sc.family, "snake");
    assert.equal(sc.cue, "hours");
    const took = sc.attempts[sc.attempts.length - 1];
    assert.ok(took.off - took.on <= SHOWN_MOST + 1e-9);
    const mid = (took.on + took.off) / 2;
    const he = matingPose(sc, true, mid, () => 0, "b")!;
    const she = matingPose(sc, false, mid, () => 0, "a")!;
    assert.ok(Math.hypot(he.x - she.x, he.z - she.z) < 0.5, "alongside her");
    assert.ok(he.base < 0.1, "lying, not on her");
});

test("the plan CALLS hangs its calls on: approach, the act that took, after; who calls; the cue", () => {
    const sc = matingScript(body(0, {male: true, family: "canid_tie"}), body(10, {male: false, family: "canid_tie"}), keyOne)!;
    const plan = matingPlan(sc.family ?? null, sc, 5);
    const took = sc.attempts[sc.attempts.length - 1];
    assert.deepEqual(plan.act, [5 + took.on, 5 + took.off]);
    assert.deepEqual(plan.approach, [5, 5 + sc.courted]);
    assert.deepEqual(plan.after, [5 + sc.mounted, 5 + sc.paired]);
    assert.equal(plan.who, "female");
    assert.equal(plan.family, "canid_tie");
    assert.equal(plan.cue, sc.cue);
});

test("no family: the plan's mount as before (same script as without the field)", () => {
    const a = matingScript(body(0, {male: true}), body(10, {male: false}), keyOne)!;
    const b = matingScript(body(0, {male: true, family: null}), body(10, {male: false, family: null}), keyOne)!;
    assert.deepEqual({...a, family: null, cue: null}, {...b, family: null, cue: null});
    assert.equal(a.attempts.at(-1)!.off - a.attempts.at(-1)!.on, b.attempts.at(-1)!.off - b.attempts.at(-1)!.on);
});

test("a pose lifted onto its mate, or turned over, is flagged `raised` (drawn there, not set back on the ground); one with no family is not", () => {
    const bird = matingScript(body(0, {male: true, plan: "bird", family: "bird", length: 0.15, height: 0.1}), body(1, {male: false, plan: "bird", family: "bird", length: 0.15, height: 0.1}), keyOne)!;
    const took = bird.attempts.at(-1)!;
    const mid = (took.on + took.off) / 2;
    const he = matingPose(bird, true, mid, () => 0, "b")!;
    assert.ok(he.base > 0.05 && he.raised === true, "he is on her back, drawn there");
    const belly = matingScript(body(0, {male: true, family: "belly"}), body(10, {male: false, family: "belly"}), keyOne)!;
    const bt = belly.attempts.at(-1)!;
    const she = matingPose(belly, false, (bt.on + bt.off) / 2, () => 0, "a")!;
    assert.ok(Math.abs(she.roll - Math.PI) < 1e-9 && she.raised === true, "she is turned on her back, drawn so");
    const plain = matingScript(body(0, {male: true}), body(10, {male: false}), keyOne)!;
    const pt = plain.attempts.at(-1)!;
    assert.equal(matingPose(plain, true, (pt.on + pt.off) / 2, () => 0, "b")!.raised, undefined);
});
