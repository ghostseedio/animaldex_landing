import assert from "node:assert/strict";
import test from "node:test";
import {resolveLessonCheckStatus} from "@/components/card-level/card-lesson-check-band";
import type {SpeciesTraining} from "@/lib/species-training";

const training = (over: Partial<SpeciesTraining> = {}): SpeciesTraining => ({
    speciesProfileId: "s", available: true, completed: false, unlocked: true, rewardXP: 5, rewardCredits: 0, contentVersion: 1,
    questions: [{index: 0, prompt: "Q?", choices: ["a", "b"]}], ...over
});

test("the lesson check band: loading, hidden, not taken, passed (as iOS CardLessonCheckStatus.resolve)", () => {
    assert.equal(resolveLessonCheckStatus(null, false), "loading");
    assert.equal(resolveLessonCheckStatus(null, true), "hidden", "a failed read keeps the band out");
    assert.equal(resolveLessonCheckStatus(training({available: false}), true), "hidden", "no quiz");
    assert.equal(resolveLessonCheckStatus(training({questions: []}), true), "hidden");
    assert.equal(resolveLessonCheckStatus(training(), true), "notTaken");
    assert.equal(resolveLessonCheckStatus(training({completed: true}), true), "passed");
    assert.equal(resolveLessonCheckStatus(training(), true, true), "passed", "passed here shows at once");
    assert.equal(resolveLessonCheckStatus(training({unlocked: false}), true), "hidden", "not captured: no quiz to take");
});
