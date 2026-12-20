import assert from "node:assert/strict";
import test from "node:test";
import {
    AWARE_MIN_GAP_S,
    awareChipAction,
    awareWindowLeft,
    awareDoingWord,
    awareHearBody,
    awareLookBody,
    awareMayLook,
    awareModeOf,
    awareNextDelayMs,
    awareQuizDone,
    awareResend,
    awareTapOf,
    awareUpstreamBody,
    AWARE_TAP_FRESH_MS,
    decodeAwareChip,
    decodeAwareDone,
    decodeAwareHear,
    decodeAwareInsist,
    decodeAwareLook
} from "@/lib/ark-aware";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

test("presence: the most specific place first, nothing when the person is not there", () => {
    assert.equal(awareModeOf({viewing: true, guiding: true, voice: true, chatting: true}), "guiding");
    assert.equal(awareModeOf({viewing: true, guiding: false, voice: true, chatting: true}), "voice");
    assert.equal(awareModeOf({viewing: true, guiding: false, voice: false, chatting: true}), "chatting");
    assert.equal(awareModeOf({viewing: true, guiding: false, voice: false, chatting: false}), "viewing");
    assert.equal(awareModeOf({viewing: false, guiding: false, voice: false, chatting: false}), null);
});

test("schedule: next_s held to 15-60 s, 30 s when missing; never sooner than 15 s after the last look", () => {
    assert.equal(awareNextDelayMs(30), 30_000);
    assert.equal(awareNextDelayMs(2), AWARE_MIN_GAP_S * 1000);
    assert.equal(awareNextDelayMs(900), 60_000);
    assert.equal(awareNextDelayMs(undefined), 30_000);
    assert.equal(awareNextDelayMs("30"), 30_000);
    const base = {mode: "viewing" as const, visible: true, stopped: false};
    assert.equal(awareMayLook({...base, lastAt: null, now: 1000}), true, "right when presence starts");
    assert.equal(awareMayLook({...base, lastAt: 1000, now: 1000 + 14_000}), false);
    assert.equal(awareMayLook({...base, lastAt: 1000, now: 1000 + 15_000}), true);
    assert.equal(awareMayLook({...base, lastAt: null, now: 1000, visible: false}), false, "never when the page is hidden");
    assert.equal(awareMayLook({...base, lastAt: null, now: 1000, stopped: true}), false, "off: stops until the screen is opened again");
    assert.equal(awareMayLook({...base, lastAt: null, now: 1000, mode: null}), false);
});

test("the look's body: presence rounded, the guide only while guiding and only with what the scene read", () => {
    const body = awareLookBody({
        captureId: ID,
        presence: {mode: "guiding", typing: false, speaking: true, since_input_s: 41.6},
        guide: {mode: "live", moving: "run", toward: {animal_id: ID2.toUpperCase()}, terrain: "deep_water", since_s: 95.4}
    });
    assert.deepEqual(body, {
        action: "look",
        capture_id: ID,
        presence: {mode: "guiding", typing: false, speaking: true, since_input_s: 42},
        guide: {mode: "live", moving: "run", toward: {animal_id: ID2}, terrain: "deep_water", since_s: 95}
    });
    const chatting = awareLookBody({captureId: ID, presence: {mode: "chatting", typing: true, speaking: false, since_input_s: 3}, guide: {moving: "run"}});
    assert.equal("guide" in chatting, false, "no guide object outside guide mode");
    const bare = awareLookBody({captureId: ID, presence: {mode: "guiding", typing: false, speaking: false, since_input_s: 0}, guide: {toward: {animal_id: "not-an-id"}, moving: "sprint" as never}});
    assert.equal("guide" in bare, false, "a guide the scene could not read says nothing");
});

test("a line: decoded as sent, chips kept only when they can be carried out", () => {
    const look = decodeAwareLook({
        ok: true,
        next_s: 30,
        quiet: "typing",
        line: {
            id: "l1", topic: "need.hungry", kind: "need", text: "My belly's rumbling… I could really use something to eat.", big: false, worded: "template", speak: true,
            chips: [
                {id: "act.eat", label: "Go and eat something", kind: "send", send: "Go and eat something"},
                {id: "client.slow", label: "Slow down", kind: "client", action: "slow"},
                {id: "insist.injury", label: "Do it anyway", kind: "insist", about: "injury"},
                {id: "lesson.warmup", label: "Two quick questions", kind: "lesson", lesson: "warmup", species_profile_id: ID},
                {id: "lesson.step", label: "Yes, let's", kind: "lesson", lesson: "step", step_id: ID2},
                {id: "skip", label: "Not now", kind: "skip"},
                {id: "bad.send", label: "Nothing to send", kind: "send"},
                {id: "bad.step", label: "No step", kind: "lesson", lesson: "step"},
                {id: "bad.kind", label: "What", kind: "dance"},
                {id: "bad.client", label: "No such action", kind: "client", action: "dance"}
            ],
            lesson: {kind: "warmup", species_profile_id: ID},
            quiz_words: {right: "Yes! That's it.", wrong: "Hmm… not quite.", done: "That's my lesson! +{1} XP", again: "Sorry… which one did you mean?"}
        }
    });
    assert.ok(look.ok);
    if (!look.ok) return;
    assert.equal(look.quiet, "typing");
    assert.equal(look.line?.speak, true);
    assert.deepEqual(look.line?.chips.map((c) => c.id), ["act.eat", "client.slow", "insist.injury", "lesson.warmup", "lesson.step", "skip"]);
    assert.deepEqual(look.line?.lesson, {kind: "warmup", speciesProfileId: ID});
    assert.equal(awareQuizDone(look.line!.quizWords!, 5), "That's my lesson! +5 XP");
});

test("a look that says no, or nothing readable, draws nothing", () => {
    assert.deepEqual(decodeAwareLook({ok: false, reason: "off"}), {ok: false, reason: "off"});
    assert.deepEqual(decodeAwareLook(null), {ok: false});
    assert.deepEqual(decodeAwareLook("x"), {ok: false});
    const quiet = decodeAwareLook({ok: true, next_s: 20, quiet: "gap", line: null});
    assert.ok(quiet.ok && quiet.line === null && quiet.nextS === 20);
    const noText = decodeAwareLook({ok: true, line: {id: "l", kind: "need", text: "  "}});
    assert.ok(noText.ok && noText.line === null);
});

test("a chip's action: what each kind does", () => {
    const chip = (raw: Record<string, unknown>) => decodeAwareChip({id: "c", label: "x", ...raw})!;
    assert.deepEqual(awareChipAction(chip({kind: "send", send: "chase brown hare", tapped_animal_id: ID})), {type: "send", text: "chase brown hare", tappedAnimalId: ID});
    assert.deepEqual(awareChipAction(chip({kind: "client", action: "slow"})), {type: "slow"});
    assert.deepEqual(awareChipAction(chip({kind: "client", action: "turn_back"})), {type: "turn_back"});
    assert.deepEqual(awareChipAction(chip({kind: "client", action: "guide_to", tapped_animal_id: ID})), {type: "guide_to", animalId: ID});
    assert.deepEqual(awareChipAction(chip({kind: "insist", about: "injury"})), {type: "insist", about: "injury"});
    assert.deepEqual(awareChipAction(chip({kind: "lesson", lesson: "warmup", species_profile_id: ID})), {type: "warmup", speciesProfileId: ID});
    assert.deepEqual(awareChipAction(chip({kind: "lesson", lesson: "step", step_id: ID})), {type: "step", stepId: ID});
    assert.deepEqual(awareChipAction(chip({kind: "skip"})), {type: "skip"});
    // A Trial comes as a plain send ("Let's do a Trial together"): the chat's own flow starts it; a lesson chip of that kind does nothing.
    const trial = decodeAwareChip({id: "c", label: "x", kind: "lesson", lesson: "trial"});
    assert.equal(trial && awareChipAction(trial), null);
});

test("done.aware: the chips under a reply and the 'which one?' choices", () => {
    const done = decodeAwareDone({
        chips: [
            {id: "alt", kind: "send", label: "chase · brown hare", send: "chase brown hare", tapped_animal_id: ID},
            {id: "guide_round", kind: "send", label: "I'll guide you round it", send: "I'll guide you round it"},
            {id: "lead_closer", kind: "client", action: "guide_to", label: "I'll lead you closer", tapped_animal_id: ID2}
        ],
        seen_choices: [{id: "s1", label: "The red deer on the left", tapped_animal_id: ID}, {id: "s2", label: "no id", tapped_animal_id: "x"}]
    });
    assert.deepEqual(done?.chips.map((c) => c.id), ["alt", "guide_round", "lead_closer"]);
    assert.deepEqual(done?.seenChoices, [{id: "s1", label: "The red deer on the left", tappedAnimalId: ID}]);
    assert.equal(decodeAwareDone({chips: [], seen_choices: []}), null);
    assert.equal(decodeAwareDone(null), null);
    // A tap on a "which one?" choice sends the person's LAST message again.
    assert.equal(awareResend([{role: "user", text: "chase that deer"}, {role: "assistant", text: "Which one?"}]), "chase that deer");
    assert.equal(awareResend([{role: "assistant", text: "hi"}]), null);
});

test("the tap: counts for the next message while it is fresh", () => {
    assert.equal(awareTapOf({id: ID.toUpperCase(), at: 1000}, 1000 + AWARE_TAP_FRESH_MS), ID);
    assert.equal(awareTapOf({id: ID, at: 1000}, 1001 + AWARE_TAP_FRESH_MS), null);
    assert.equal(awareTapOf(null, 5), null);
    assert.equal(awareTapOf({id: "nope", at: 1}, 2), null);
});

test("insist and hear: the server's answers, read tolerantly", () => {
    assert.equal(decodeAwareInsist({ok: true, text: " Okay… if you say so. "}), "Okay… if you say so.");
    assert.equal(decodeAwareInsist({ok: false}), null);
    assert.equal(decodeAwareHear({ok: true, pick: 1}, 3), 1);
    assert.equal(decodeAwareHear({ok: true, pick: null}, 3), null, "null: the animal says again");
    assert.equal(decodeAwareHear({ok: true, pick: 5}, 3), null);
    assert.deepEqual(awareHearBody(ID, "the second one", ["red", "blue", "green"], "Which is it?"), {action: "hear", capture_id: ID, said: "the second one", choices: ["red", "blue", "green"], question: "Which is it?"});
});

test("the scene's activity words, in plain words", () => {
    assert.equal(awareDoingWord("drinking"), "drinking");
    assert.equal(awareDoingWord("toWater"), "heading to water");
    assert.equal(awareDoingWord("wandering"), "wandering");
    assert.equal(awareDoingWord(null), undefined);
});

test("the route passes on only the contract's fields", () => {
    assert.equal(awareUpstreamBody({action: "look", capture_id: "nope"}), null);
    assert.equal(awareUpstreamBody({action: "launch", capture_id: ID}), null);
    assert.equal(awareUpstreamBody({action: "look", capture_id: ID, presence: {mode: "sleeping"}}), null);
    assert.deepEqual(awareUpstreamBody({action: "look", capture_id: ID.toUpperCase(), presence: {mode: "viewing", typing: "yes", speaking: true, since_input_s: 12.4, extra: 1}, junk: true}), {
        action: "look", capture_id: ID, presence: {mode: "viewing", typing: false, speaking: true, since_input_s: 12}
    });
    assert.deepEqual(awareUpstreamBody({action: "skip", capture_id: ID, topic: "need.hungry"}), {action: "skip", capture_id: ID, topic: "need.hungry"});
    assert.equal(awareUpstreamBody({action: "hear", capture_id: ID, said: "x", choices: ["only one"], question: "q"}), null);
    assert.deepEqual(awareUpstreamBody({action: "hear", capture_id: ID, said: "the red one", choices: ["red", "blue"], question: "Which?"}), {action: "hear", capture_id: ID, said: "the red one", choices: ["red", "blue"], question: "Which?"});
});

test("AWARE-FIX: an order chip carries its act; a peril window's countdown, support and own-animal guide chips", () => {
    const look = decodeAwareLook({
        ok: true,
        next_s: 30,
        line: {
            id: "w1", topic: "danger.window", kind: "danger", text: "A burmese python is close. I'll hide in about 6 min unless you tell me otherwise.", big: false, speak: true,
            window: {decide_by: "2026-12-20T04:26:00.000Z", act: "hide", label: "hide", after: "You didn't answer, so I chose for myself: I'll hide.", peril_k: 960},
            chips: [
                {id: "go.cover", label: "Go and hide", kind: "send", send: "Go and hide", order_act: "go.cover"},
                {id: "peril.support", label: "You've got this", kind: "support", peril_k: 960},
                {id: "peril.guide", label: "Guide it live", kind: "client", action: "guide_to"},
                {id: "peril.decide", label: "Let it decide", kind: "skip"}
            ]
        }
    });
    assert.ok(look.ok && look.line);
    if (!look.ok || !look.line) return;
    assert.deepEqual(look.line.chips.map((c) => c.id), ["go.cover", "peril.support", "peril.guide", "peril.decide"]);
    assert.deepEqual(awareChipAction(look.line.chips[0]), {type: "send", text: "Go and hide", orderAct: "go.cover"});
    assert.deepEqual(awareChipAction(look.line.chips[1]), {type: "support", perilK: 960});
    assert.deepEqual(awareChipAction(look.line.chips[2]), {type: "guide_to", animalId: ""});
    assert.equal(look.line.window?.act, "hide");
    assert.equal(look.line.window?.perilK, 960);
    const at = Date.parse("2026-12-20T04:26:00.000Z");
    assert.equal(awareWindowLeft(look.line.window!, at - 342_000), "5:42");
    assert.equal(awareWindowLeft(look.line.window!, at + 1), null);
});
