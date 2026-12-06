import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {FAMILIES, SHOWN_MOST, matingFamilyOf} from "@/ark-scene/mating-acts";
import {MATING_CUE_ENGLISH, MATING_CUE_PAD, matingCueText, matingCuesNow} from "@/ark-scene/mating-cue";
import {STEER_MATE_IN, STEER_MATE_OUT, steerMateEnd, steerMateOf, steerMatePlan, steerMatePoses, type SteerMateBody} from "@/ark-scene/steered-mating";

// MATING ACTS STAGE 2 (coordinator 70, 12-06, from ANIMATIONS' queue): (1) a long act's time cue by the pair, in 45
// languages; (2) a killcam's mating at a natural distance (`ark-replay.test.ts`, `ark-killcam.test.ts`); (3) a steered
// Court answered yes plays the kind's own act, live and in practice, with its mating calls. The scene is WebGL/WebGPU
// (checked in a browser); these pin the pure parts and the wiring.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const index = read("src/ark-scene/index.ts");
const watch = read("src/ark-scene/seen/watch.ts");

const plan = (act: [number, number], cue: "minutes" | "hours" | null) => ({act, cue, approach: [0, 0] as const, after: [act[1], act[1] + 5] as const, real: null, family: null, who: null});

test("the cue shows while the act that took is on, a little either side, and only for a long act", () => {
    const plans = [
        {key: "a", a: "m1", b: "f1", t0: 100, plan: plan([20, 50], "hours")},
        {key: "b", a: "m2", b: "f2", t0: 100, plan: plan([20, 50], null)}
    ];
    assert.deepEqual(matingCuesNow(plans, 100 + 19), []);
    assert.deepEqual(matingCuesNow(plans, 100 + 20 - MATING_CUE_PAD + 0.01), [{key: "a", a: "m1", b: "f1", cue: "hours"}]);
    assert.deepEqual(matingCuesNow(plans, 100 + 35).map((c) => c.key), ["a"], "a shown-as-is act has no cue");
    assert.deepEqual(matingCuesNow(plans, 100 + 50 + MATING_CUE_PAD + 0.01), []);
});

test("the cue's words: the reader's language, English where the bundle lacks it", () => {
    assert.equal(matingCueText("hours", {hours: "Dauert Stunden"}), "Dauert Stunden");
    assert.equal(matingCueText("minutes", {hours: "Dauert Stunden"}), MATING_CUE_ENGLISH.minutes);
    assert.equal(matingCueText("hours", null), MATING_CUE_ENGLISH.hours);
    assert.equal(matingCueText("hours", {hours: "  "}), MATING_CUE_ENGLISH.hours);
});

test("all 45 Ark languages carry ark.steer.matingCue (minutes, hours), each its own", () => {
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync(path.join(process.cwd(), "src/data/locales/ark")).filter((f) => f.endsWith(".json")).map((f) => `src/data/locales/ark/${f}`)];
    assert.equal(files.length, 45);
    for (const file of files) {
        const cue = (JSON.parse(read(file)) as {ark?: {steer?: {matingCue?: Record<string, string>}}}).ark?.steer?.matingCue;
        if (!cue?.minutes?.trim() || !cue.hours?.trim()) assert.fail(`${file}: ark.steer.matingCue`);
        assert.notEqual(cue.minutes, cue.hours, file);
        if (!file.endsWith("/en.json")) assert.notEqual(cue.hours, MATING_CUE_ENGLISH.hours, `${file}: translated`);
    }
    assert.deepEqual(JSON.parse(read("src/data/locales/en.json")).ark.steer.matingCue, MATING_CUE_ENGLISH);
});

test("the cue is drawn in the scene's label layer from both plans, quiet in a recording and with reduced motion", () => {
    assert.match(index, /placeMatingCues\(\);/);
    assert.match(index, /\(liveMatings\.size \|\| steerMates\.size\) && !reducedMotion && !options\.recording \? matingCuesNow\(\[\.\.\.\(liveMatings\.size \? liveMatings\.plans\(\) : \[\]\), \.\.\.steerMatePlans\(\)\]/);
    assert.match(index, /new MatingCueTags\(labelLayer\)/);
    assert.match(index, /matingCueTags\?\.dispose\(\);/);
    assert.match(index, /\(steerWords as \{matingCue\?: unknown\} \| null\)\?\.matingCue/);
});

test("a killcam's mating replay: natural framing, and long enough for the act", () => {
    assert.match(watch, /replayed && replay\.kind === "mated" \? \{mount: "natural" as const\} : \{\}/);
    assert.match(watch, /const REPLAY_MOST_KIND: Record<string, number> = \{mated: 40\};/);
    assert.match(watch, /REPLAY_MOST_KIND\[replay\.kind\] \?\? REPLAY_MOST_SECONDS/);
});

const her: SteerMateBody = {x: 0, z: 0, base: 0, yaw: 0, length: 2, height: 1.4};
const him: SteerMateBody = {x: 0, z: -2.5, base: 0, yaw: 0, length: 2, height: 1.4};
const zebra = matingFamilyOf("plains-zebra");

test("a steered mating: the kind's family act, from where he stands to his place on her and back, no jump", () => {
    assert.equal(zebra, "mount");
    const m = steerMateOf({key: "k", t0: 1000, slug: "plains-zebra", plan: "mammal", maleId: "me", femaleId: "her", steeredId: "me", her, him})!;
    assert.ok(m, "a mount family plays");
    assert.ok(m.seconds >= 3 && m.seconds <= SHOWN_MOST);
    const end = steerMateEnd(m);
    assert.equal(end, STEER_MATE_IN + m.seconds + STEER_MATE_OUT);
    assert.equal(steerMatePoses(m, 999.9), null);
    assert.equal(steerMatePoses(m, 1000 + end), null);
    const first = steerMatePoses(m, 1000)!;
    assert.equal(first.phase, "in");
    assert.ok(Math.hypot(first.male.x - him.x, first.male.z - him.z) < 1e-6 && Math.abs(first.male.base - him.base) < 1e-6, "starts where he stands");
    const mid = steerMatePoses(m, 1000 + STEER_MATE_IN + m.seconds / 2)!;
    assert.equal(mid.phase, "act");
    const posture = FAMILIES.mount.posture!;
    // (She faces away from him (he came from behind, -z); he is on her hips: half her length back, lifted, nose down.)
    assert.ok(Math.abs(mid.female.yaw) < 1e-6, "she shows him her back");
    assert.ok(Math.abs(mid.male.z - posture.along * her.length) < 0.05 && Math.abs(mid.male.base - posture.lift * her.height) < 1e-6);
    assert.ok(mid.male.raised && mid.male.pitch < 0);
    const last = steerMatePoses(m, 1000 + end - 1e-3)!;
    assert.equal(last.phase, "out");
    assert.ok(Math.hypot(last.male.x - him.x, last.male.z - him.z) < 0.01 && Math.abs(last.male.base) < 0.01, "back where the stick has him");
    // (Its plan on the shared clock: the act from IN to its end, the cue its family's, who calls by the family.)
    const p = steerMatePlan(m);
    assert.deepEqual(p.act, [STEER_MATE_IN, STEER_MATE_IN + m.seconds]);
    assert.equal(p.cue, m.cue);
    assert.equal(p.who, FAMILIES.mount.who);
});

test("a steered mating: steered female, the partner moves; a kind with no posture, or one not come to him, plays nothing", () => {
    const m = steerMateOf({key: "k", t0: 0, slug: "plains-zebra", plan: "mammal", maleId: "npc", femaleId: "me", steeredId: "me", her, him})!;
    const a = steerMatePoses(m, STEER_MATE_IN + 1)!;
    assert.ok(Math.hypot(a.female.x - her.x, a.female.z - her.z) < 1e-6, "she, steered, holds her place");
    assert.ok(Math.hypot(a.male.x - him.x, a.male.z - him.z) > 1, "he comes to her");
    assert.equal(steerMateOf({key: "k", t0: 0, slug: "plains-zebra", plan: "mammal", maleId: "me", femaleId: "her", steeredId: "me", her, him: {...him, z: -40}}), null);
    const none = Object.keys(FAMILIES).find((f) => !FAMILIES[f as keyof typeof FAMILIES].posture);
    assert.ok(none, "some family has no posture of its own");
});

test("a steered mating is wired: Court's yes (live and practice) waits for her, the puppet draws the act, its calls and cue", () => {
    assert.match(index, /if \(accepted\) steerMateWaits\.set\(by, \{partner: partner\.animal\.id, until: now \+ COURT_STAY_S\}\);/);
    assert.match(index, /if \(receptive\) steerMateWaits\.set\(id, \{partner: court\.partner\.animal\.id, until: now \+ 8\}\);/);
    assert.match(index, /return base && steerMates\.size \? steerMateDrawn\(id, base\) : base;/);
    assert.match(index, /if \(steerMates\.size \|\| steerMateWaits\.size\) stepSteerMates\(worldMs\(\) \/ 1000\);/);
    assert.match(index, /const plans = steerMates\.size \? \[\.\.\.\(liveMatings\.size \? liveMatings\.plans\(\) : \[\]\), \.\.\.steerMatePlans\(\)\] : liveMatings\.plans\(\);\s*const due = matingCalls\.due\(plans,/);
    // (The player moving on ends it at once; the partner's act is let go only if it is still this one's.)
    assert.match(index, /\(p\.phase !== "out" && raw\.moving\)/);
    assert.match(index, /if \(other && one\.act && other\.act === one\.act\) other\.act = null;/);
});
