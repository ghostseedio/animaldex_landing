import assert from "node:assert/strict";
import test from "node:test";
import {
    ARK_FOCUS_SECTIONS, arkChatRequestsAccepted, arkFocusBand, arkFocusCondition, arkFocusEffect, arkFocusHunt, arkFocusOpenOrders, arkFocusRhythmDayFor, arkFocusRhythmKept,
    arkFocusStep, arkFocusSubtitle, arkFocusTap, decodeArkFocusRhythm, emitArkChatRequest, onArkChatRequest, watchArkChatRequests
} from "@/lib/ark-focus";

// The Ark's focus panel on the web (2026-12-19; iOS ArkFocusPanel): the owner's order of sections, the decoders of its reads and the panel's heights.

test("the sections come in iOS's order (FOCUS-GAPS; SURVIVAL-ODDS first): survival, then rarity, its life last, care and brood before life so far and its origin", () => {
    assert.deepEqual([...ARK_FOCUS_SECTIONS], ["survival", "rarity", "rightNow", "injuries", "dangers", "peril", "post", "around", "goals", "lesson", "rhythm", "day", "care", "brood", "lifeSoFar", "origin", "overheard", "life"]);
    assert.equal(new Set(ARK_FOCUS_SECTIONS).size, ARK_FOCUS_SECTIONS.length);
});

test("how well its lesson works is its condition band: prime working, good partly, ordinary not yet", () => {
    assert.equal(arkFocusEffect("prime"), "working");
    assert.equal(arkFocusEffect("good"), "partly");
    assert.equal(arkFocusEffect("ordinary"), "notYet");
    assert.equal(arkFocusBand("prime"), "prime");
    assert.equal(arkFocusBand("great"), null);
    assert.equal(arkFocusBand(undefined), null);
    assert.equal(arkFocusCondition("well_fed"), "well_fed");
    assert.equal(arkFocusCondition("starving"), null);
});

const keptLine = Array.from({length: 24}, (_, hour) => (hour >= 6 && hour < 18 ? 0.6 : 0));
const body = {day: {slug: "aardvark", tempo: "mid", score: 1, state: "in", bout: 6.8, line: keptLine, shares: [["dig", 1, 0.8]], ordinary: {state: "out", score: 0.4, line: keptLine.map((n) => n / 2)}}};

test("decodes its kind's sample day: kept well, kept ordinarily, and its tempo", () => {
    const rhythm = decodeArkFocusRhythm(body);
    assert.ok(rhythm);
    assert.equal(rhythm.tempo, "MID");
    assert.equal(rhythm.kept.state, "in");
    assert.equal(rhythm.kept.line.length, 24);
    assert.equal(rhythm.ordinary?.state, "out");
    assert.equal(rhythm.ordinary?.line[6], 0.3);
});

test("a sample day with no line, an unknown state or a bad body is nothing; a missing ordinary day is just not there", () => {
    assert.equal(decodeArkFocusRhythm(null), null);
    assert.equal(decodeArkFocusRhythm({day: null}), null);
    assert.equal(decodeArkFocusRhythm({day: {state: "in", line: []}}), null);
    assert.equal(decodeArkFocusRhythm({day: {state: "fine", line: [0.5]}}), null);
    const plain = decodeArkFocusRhythm({day: {state: "slightly", score: 0.7, line: [2, -1, 0.5], tempo: "weird"}});
    assert.ok(plain);
    assert.equal(plain.tempo, null);
    assert.deepEqual(plain.kept.line, [1, 0, 0.5], "values stay between 0 and 1");
    assert.equal(plain.ordinary, null);
});

test("the day it shows is in its own condition: ordinary uses the ordinary day, prime and good the kept one", () => {
    const rhythm = decodeArkFocusRhythm(body)!;
    assert.equal(arkFocusRhythmDayFor(rhythm, "ordinary").state, "out");
    assert.equal(arkFocusRhythmDayFor(rhythm, "prime").state, "in");
    assert.equal(arkFocusRhythmDayFor(rhythm, "good").state, "in");
    assert.equal(arkFocusRhythmDayFor(rhythm, null).state, "in");
    // No ordinary day in the table: the kept one.
    const noOrdinary = decodeArkFocusRhythm({day: {state: "in", line: [0.5]}})!;
    assert.equal(arkFocusRhythmDayFor(noOrdinary, "ordinary").state, "in");
});

test("an ordinary one that is off its rhythm says a Trial that works brings it back; one kept well does not", () => {
    const rhythm = decodeArkFocusRhythm(body)!;
    assert.deepEqual(arkFocusRhythmKept(rhythm, "ordinary"), {showsKept: true, trialBringsBack: true});
    assert.deepEqual(arkFocusRhythmKept(rhythm, "prime"), {showsKept: false, trialBringsBack: false});
    const same = decodeArkFocusRhythm({day: {state: "in", line: [0.5], ordinary: {state: "in", line: [0.4]}}})!;
    assert.deepEqual(arkFocusRhythmKept(same, "ordinary"), {showsKept: true, trialBringsBack: false});
    const noOrdinary = decodeArkFocusRhythm({day: {state: "in", line: [0.5]}})!;
    assert.deepEqual(arkFocusRhythmKept(noOrdinary, "ordinary"), {showsKept: false, trialBringsBack: false});
});

test("its goals: the orders still open, and when it hunts", () => {
    const order = (id: string, state: string) => ({id, act: "go_to_the_water", state, at: 1, hour: 1, etaAt: null, etaHour: null, outcome: null});
    assert.deepEqual(arkFocusOpenOrders({orders: [order("a", "open"), order("b", "settled"), order("c", "refused"), order("d", "open")]}).map((one) => one.id), ["a", "d"]);
    assert.deepEqual(arkFocusOpenOrders(null), []);
    assert.deepEqual(arkFocusHunt({huntDue: true, huntAt: null}), {kind: "due"});
    assert.deepEqual(arkFocusHunt({huntDue: false, huntAt: 1_000}), {kind: "at", at: 1_000});
    assert.equal(arkFocusHunt({huntDue: false, huntAt: null}), null);
    assert.equal(arkFocusHunt(null), null);
});

test("the panel's heights: a tap on the handle goes up from the peek and down from anywhere else", () => {
    assert.equal(arkFocusTap("peek"), "half");
    assert.equal(arkFocusTap("half"), "peek");
    assert.equal(arkFocusTap("full"), "half");
    assert.equal(arkFocusTap("hidden"), "half");
    assert.equal(arkFocusStep("half", true), "full");
    assert.equal(arkFocusStep("full", true), "peek");
    assert.equal(arkFocusStep("peek", false), "half");
});

test("the line under its name: its kind when it has its own name, what it is doing, its condition", () => {
    assert.equal(arkFocusSubtitle({name: "Rusty", kind: "Red Fox", activity: "Resting", band: "In prime condition"}), "Red Fox \u00b7 Resting \u00b7 In prime condition");
    assert.equal(arkFocusSubtitle({name: "Red Fox", kind: "red fox", activity: null, band: null}), "");
    assert.equal(arkFocusSubtitle({name: "Rusty", kind: "", activity: "Awake"}), "Awake");
});

test("a chat that listens takes an order, an idea or a mention for its own card only; nobody listening is said", () => {
    assert.equal(arkChatRequestsAccepted(), false);
    assert.equal(emitArkChatRequest({kind: "order", captureId: "c1"}), false);
    let told = 0;
    const watcher = () => { told++; };
    const unwatch = watchArkChatRequests(watcher);
    const seen: string[] = [];
    const stop = onArkChatRequest((request) => {
        if (request.captureId !== "mine") return false;
        seen.push(request.kind);
        return true;
    });
    assert.equal(arkChatRequestsAccepted(), true);
    assert.equal(told, 1, "told when a chat starts listening");
    assert.equal(emitArkChatRequest({kind: "idea", captureId: "mine", text: "go to the water"}), true);
    assert.equal(emitArkChatRequest({kind: "talk", captureId: "mine"}), true);
    assert.equal(emitArkChatRequest({kind: "order", captureId: "someone else's"}), false);
    assert.deepEqual(seen, ["idea", "talk"]);
    // A listener that throws never stops the others, and the request is still taken by the one that answers.
    const stopBad = onArkChatRequest(() => { throw new Error("boom"); });
    assert.equal(emitArkChatRequest({kind: "order", captureId: "mine"}), true);
    stopBad();
    stop();
    assert.equal(arkChatRequestsAccepted(), false);
    assert.equal(told, 4, "and when it stops");
    unwatch();
});
