/**
 * AUTO-STORY (owner 2026-12-20): the daily story clip's quality gate lets up to four shots through that failed on framing alone
 * (`scripts/ark-story-director/auto/gate-rules.mjs`); every other shot check stays strict.
 */
import assert from "node:assert/strict";
import {test} from "node:test";
import {describeShot, isFramingProblem, judgeShotChecks, MAX_FRAMING_SHOTS, SPEAKER_DRAWN_MIN_PCT} from "../../scripts/ark-story-director/auto/gate-rules.mjs";

const shot = (i: number, ...problems: string[]) => ({i, kind: "medium", on: "c0", t0: i * 3, t1: i * 3 + 3, problems});
const small = (k = 0) => `speaker c0 too small for line ${k} (20% < 25%)`;

test("the limit is four framing-only shots", () => {
    assert.equal(MAX_FRAMING_SHOTS, 4);
    assert.ok(SPEAKER_DRAWN_MIN_PCT > 0 && SPEAKER_DRAWN_MIN_PCT <= 100);
});

test("framing problems: small, off-centre, cut at the top, too big, a foreground animal undrawn", () => {
    for (const p of [
        "speaker c0 too small for line 3 (20% < 25%)",
        "speaker c1 drawn off-centre for line 5 (x 0.41)",
        "speaker c2 cut off at the top (no headroom) for line 7",
        "speaker c0 too big / cut off for line 11",
        "c2 not drawn on screen in the two (0%)",
        "c1 not drawn on screen in the track (9%)",
        "speaker c0 not drawn on screen for line 4 (78%)",
    ]) assert.equal(isFramingProblem(p), true, p);
});

test("every other problem is strict", () => {
    for (const p of [
        "speaker c0 mouth not moving on line 0 (sd 0.071)",
        "c0's directed clip not playing (26%: walk/sit_down/eat_hold)",
        "c0 moved backwards (100%)",
        "c0 jumped 2x",
        "too dark (luma 52)",
        "speaker c0 not drawn on screen for line 4 (0%)",
        `speaker c0 not drawn on screen for line 4 (${SPEAKER_DRAWN_MIN_PCT - 1}%)`,
        "no stage QC",
        "",
    ]) assert.equal(isFramingProblem(p), false, p);
    assert.equal(isFramingProblem(undefined), false);
});

test("a clip with up to four framing-only shots passes and lists them", () => {
    const shots = [shot(0), shot(1, small(0)), shot(2, small(1), "speaker c0 drawn off-centre for line 1 (x 0.4)"), shot(3), shot(4, "c2 not drawn on screen in the two (0%)"), shot(5, small(9))];
    const j = judgeShotChecks(shots);
    assert.equal(j.ok, true);
    assert.equal(j.framingShots, 4);
    assert.equal(j.hardShots, 0);
    assert.deepEqual(j.failures, []);
    assert.equal(j.accepted.length, 4);
    assert.equal(j.accepted[0], describeShot(shots[1]));
});

test("five framing-only shots fail, with a count line and every failing shot", () => {
    const shots = [1, 2, 3, 4, 5].map((i) => shot(i, small(i)));
    const j = judgeShotChecks(shots);
    assert.equal(j.ok, false);
    assert.equal(j.framingShots, 5);
    assert.deepEqual(j.accepted, []);
    assert.equal(j.failures.length, 6);
    assert.match(j.failures[0], /5 shots failed on framing alone \(the gate lets 4 through\)/);
    assert.match(j.failures[1], /^shot 1 \(medium on "c0", 3-6 s\): speaker c0 too small for line 1/);
});

test("one strict problem fails the clip, even among a few framing shots", () => {
    for (const hard of ["speaker c0 mouth not moving on line 2 (sd 0.03)", "c1 moved backwards (50%)", "c1 jumped 1x", "too dark (luma 40)", "c2's directed clip not playing (0%: idle)", "speaker c2 not drawn on screen for line 6 (0%)"]) {
        const j = judgeShotChecks([shot(1, small(0)), shot(2, hard), shot(3, small(2))]);
        assert.equal(j.ok, false, hard);
        assert.equal(j.hardShots, 1);
        assert.equal(j.framingShots, 2);
        assert.deepEqual(j.accepted, []);
        assert.equal(j.failures.length, 3, hard);
        assert.ok(j.failures.some((f) => f.includes(hard)));
    }
});

test("a shot with a framing problem and a strict one is a strict shot", () => {
    const j = judgeShotChecks([shot(1, small(0), "speaker c0 mouth not moving on line 0 (sd 0.02)")]);
    assert.equal(j.ok, false);
    assert.equal(j.hardShots, 1);
    assert.equal(j.framingShots, 0);
});

test("a clean take passes with nothing listed; the limit can be changed", () => {
    assert.deepEqual(judgeShotChecks([shot(0), shot(1)]), {ok: true, failures: [], accepted: [], framingShots: 0, hardShots: 0});
    assert.deepEqual(judgeShotChecks(undefined), {ok: true, failures: [], accepted: [], framingShots: 0, hardShots: 0});
    assert.equal(judgeShotChecks([shot(1, small(0)), shot(2, small(1))], 1).ok, false);
    assert.equal(judgeShotChecks([shot(1, small(0)), shot(2, small(1))], 2).ok, true);
});

test("the recorded held dry runs of 2026-12-20, judged by the new rule", () => {
    // Ocean's Eleven: two close shots with the speaker too small: now passes
    const ocean = [shot(7, "speaker c2 too small for line 7 (24% < 33%)"), shot(14, "speaker c2 too small for line 13 (19% < 33%)")];
    assert.equal(judgeShotChecks(ocean).ok, true);
    // Chicken Little: speaker not drawn at all (0%), backwards motion and a jump: still held
    const chicken = [shot(1, small(0)), shot(4, "speaker c0 not drawn on screen for line 3 (0%)", "c0 not drawn on screen in the ots (0%)"), shot(16, "speaker c0 not drawn on screen for line 13 (0%)", "c0 jumped 2x", "c0 moved backwards (50%)")];
    assert.equal(judgeShotChecks(chicken).ok, false);
});
