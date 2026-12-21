import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {refocusBusy, refocusChatSet, refocusFace, refocusPicked, refocusTarget, type RefocusBusyFacts, type RefocusChat, type RefocusTargetFacts} from "@/lib/ark-refocus";

const calm: RefocusBusyFacts = {chat: false, flight: false, arriving: false, opening: false, replay: false, recording: false, directing: false};
const CROW = {id: "c1", name: "Carrion Crow", icon: "/crow.png"};
const FLY = {id: "f1", name: "Bluebottle Fly", icon: null};

test("refocus: the director no longer hides the chip while a chat is open (owner 2026-12-21: the crow was lost, the Watch had cut to a pond)", () => {
    assert.equal(refocusBusy({...calm, chat: true, directing: true}), null, "chat open, Watch on: look at where the animal is");
    // (No chat: the chip is about the selected or followed animal, which the director is changing: nothing offered.)
    assert.equal(refocusBusy({...calm, directing: true}), "hide");
});

test("refocus: a flight or the arrival only holds the chip as it is while a chat is open", () => {
    assert.equal(refocusBusy({...calm, chat: true, flight: true}), "keep");
    assert.equal(refocusBusy({...calm, chat: true, arriving: true}), "keep");
    assert.equal(refocusBusy({...calm, flight: true}), "hide");
    assert.equal(refocusBusy({...calm, arriving: true}), "hide");
    assert.equal(refocusBusy(calm), null);
});

test("refocus: a replay, a recording and the opening shot never carry a chip, chat or not", () => {
    for (const chat of [true, false]) {
        assert.equal(refocusBusy({...calm, chat, replay: true}), "hide");
        assert.equal(refocusBusy({...calm, chat, recording: true}), "hide");
        assert.equal(refocusBusy({...calm, chat, opening: true}), "hide");
    }
});

const target = (chat: RefocusChat, facts: Partial<RefocusTargetFacts> = {}) =>
    refocusTarget({chatId: chat.id, dismissed: chat.dismissed, chat: null, hint: null, steered: null, ...facts});
const closed: RefocusChat = {id: null, dismissed: false};

test("refocus: with a chat open the chip is the chat's animal's and nobody else's", () => {
    const open = refocusChatSet(closed, CROW.id);
    // In the scene: it.
    assert.deepEqual(target(open, {chat: CROW, steered: FLY}), {...CROW, placed: true});
    // Not in the scene yet (the other island's before the town has joined): the page's name, placed false, never another animal.
    assert.deepEqual(target(open, {hint: CROW, steered: FLY}), {...CROW, placed: false});
    // A hint for another animal (a switch of chat not yet told) is not it.
    assert.equal(target(open, {hint: FLY}), null);
});

test("refocus: chat closed: no chip, whatever was selected or followed last (owner 2026-12-21: 'always showing back to american cockroach')", () => {
    // The page says null when the chat closes: the scene's chat state is the closed one.
    const was = refocusChatSet(closed, CROW.id);
    const after = refocusChatSet(was, null);
    assert.deepEqual(after, closed);
    assert.equal(target(after), null);
    // Not the animal last selected or followed (the scene no longer hands those over: only the steered one).
    assert.equal(target(after, {chat: null, hint: CROW}), null);
    // The animal being steered is the one other case.
    assert.deepEqual(target(after, {steered: FLY}), {...FLY, placed: true});
});

test("refocus: chat on A, then the reader selects B: the chip goes away; selecting A again brings it back", () => {
    const withA = refocusChatSet(closed, CROW.id);
    const chose = refocusPicked(withA, FLY.id, true);
    assert.equal(chose.dismissed, true);
    assert.equal(target(chose, {chat: CROW}), null, "no chip over B");
    assert.equal(refocusBusy({...calm, chat: !chose.dismissed && chose.id !== null, directing: true}), "hide", "and the director's rule is the no-chat one");
    const back = refocusPicked(chose, CROW.id, true);
    assert.equal(back.dismissed, false);
    assert.deepEqual(target(back, {chat: CROW}), {...CROW, placed: true});
});

test("refocus: a pick that is not the reader's own (director, watched 'Now' line, replay, steering) leaves the chip alone", () => {
    const withA = refocusChatSet(closed, CROW.id);
    assert.equal(refocusPicked(withA, FLY.id, false), withA);
    // No chat: nothing to dismiss.
    assert.equal(refocusPicked(closed, FLY.id, true), closed);
    // The same pick twice changes nothing (same object, no churn).
    const chose = refocusPicked(withA, FLY.id, true);
    assert.equal(refocusPicked(chose, FLY.id, true), chose);
});

test("refocus: the chat switched from A to B: the chip is B's, fresh, even if A had been walked away from", () => {
    const chose = refocusPicked(refocusChatSet(closed, CROW.id), FLY.id, true);
    assert.equal(chose.dismissed, true);
    const switched = refocusChatSet(chose, FLY.id);
    assert.deepEqual(switched, {id: FLY.id, dismissed: false});
    assert.deepEqual(target(switched, {chat: FLY, hint: CROW}), {...FLY, placed: true});
    // The same chat told again (the page re-sends on every change of words) keeps what the reader did.
    assert.equal(refocusChatSet(chose, CROW.id), chose);
});

test("refocus: a chat with a KIND (a herd's, 'talk to its kind instead') is with no animal: the page sends no id, so no chip", () => {
    const kind = refocusChatSet(refocusChatSet(closed, CROW.id), null);
    assert.equal(target(kind, {chat: CROW, hint: CROW}), null);
    const host = readFileSync("src/components/ark/ark-speech-host.tsx", "utf8");
    assert.match(host, /const chatAnimal = chat && !chat\.kindOnly \? chat\.animalId : null;/);
    assert.match(host, /handle\.holdWatch\?\.\(chatOpen\)/, "a kind's chat still holds the idle Watch off");
});

test("refocus: the chip's words: an arrow where it can be pointed at, plain words where it is asleep out of sight or not placed", () => {
    const template = "Back to {name}";
    assert.deepEqual(refocusFace({template, name: "Crow", where: null, hiddenAsleep: false, placed: true}), {text: "Back to Crow", arrow: true});
    // Asleep out of sight, with the page's words for it: "Crow · Asleep", nothing to point at.
    assert.deepEqual(refocusFace({template, name: "Crow", where: "Asleep", hiddenAsleep: true, placed: true}), {text: "Crow · Asleep", arrow: false});
    // Asleep out of sight with no words from the page: the chip as ever.
    assert.deepEqual(refocusFace({template, name: "Crow", where: null, hiddenAsleep: true, placed: true}), {text: "Back to Crow", arrow: true});
    // What it is doing is only said when it cannot be seen: awake and in the picture or off to the side, the arrow.
    assert.deepEqual(refocusFace({template, name: "Crow", where: "Foraging", hiddenAsleep: false, placed: true}), {text: "Back to Crow", arrow: true});
    // Not in the scene yet: no arrow (nothing to point at), the tap flies there once it can.
    assert.deepEqual(refocusFace({template, name: "Crow", where: null, hiddenAsleep: false, placed: false}), {text: "Back to Crow", arrow: false});
});

test("refocus: the wiring (the page tells the scene the chat's animal, the scene asks the archipelago for one it lacks, a chat flies to its animal)", () => {
    const host = readFileSync("src/components/ark/ark-speech-host.tsx", "utf8");
    assert.match(host, /setRefocus\(\{id: chatAnimal, label: backLabel, name: chatName/, "the name goes with the id");
    assert.match(host, /holdWatch\?\.\(chatOpen\)/, "the idle Watch stays off while a chat is open");
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(scene, /busy: \(\) => refocusBusy\(/, "the chip's busy is the shared rule");
    assert.match(scene, /if \(changed && state\.id && state\.fly !== false\) refocusOnOpen\(state\.id\)/, "a chat opening flies to its animal");
    assert.match(scene, /if \(!refocusFly\(id\)\) options\.onRefocusMissing\?\.\(id\)/, "the tap on an animal the scene lacks goes to the page's pick");
    assert.match(scene, /follow\(id\);\s*return true;/, "the tap flies there and follows");
    assert.match(scene, /steered: animalOf\(findEntry\(puppet\?\.id \?\? null\)\)/, "no stand-in: not the last selected or followed animal");
    assert.doesNotMatch(scene, /puppet\?\.id \?\? followId \?\? selectedId\)\)\s*\}\);/, "the old fallback is gone from the chip");
    assert.match(scene, /refocusPicks\?\.\(id\);/, "every selection is told to the chip's state");
    const archipelago = readFileSync("src/ark-scene/islands/archipelago.ts", "utf8");
    assert.match(archipelago, /onRefocusMissing: \(id\) => own\.select!\(id\)/, "a town animal's pick waits for the town");
});
