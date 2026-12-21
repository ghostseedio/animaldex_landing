import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {refocusBusy, refocusFace, refocusTarget, type RefocusBusyFacts} from "@/lib/ark-refocus";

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

test("refocus: with a chat open the chip is the chat's animal's and nobody else's", () => {
    // In the scene: it.
    assert.deepEqual(refocusTarget({chatId: CROW.id, chat: CROW, hint: null, fallback: FLY}), {...CROW, placed: true});
    // Not in the scene yet (the other island's before the town has joined): the page's name, placed false, never the fly the camera is on.
    assert.deepEqual(refocusTarget({chatId: CROW.id, chat: null, hint: CROW, fallback: FLY}), {...CROW, placed: false});
    // A hint for another animal (a switch of chat not yet told) is not it.
    assert.equal(refocusTarget({chatId: CROW.id, chat: null, hint: FLY, fallback: FLY}), null);
    // No chat: the one steered, followed or selected.
    assert.deepEqual(refocusTarget({chatId: null, chat: null, hint: CROW, fallback: FLY}), {...FLY, placed: true});
    assert.equal(refocusTarget({chatId: null, chat: null, hint: null, fallback: null}), null);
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
    assert.match(host, /holdWatch\?\.\(chatAnimal !== null\)/, "the idle Watch stays off while a chat is open");
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(scene, /busy: \(\) => refocusBusy\(/, "the chip's busy is the shared rule");
    assert.match(scene, /if \(changed && state\.id && state\.fly !== false\) refocusOnOpen\(state\.id\)/, "a chat opening flies to its animal");
    assert.match(scene, /if \(!refocusFly\(id\)\) options\.onRefocusMissing\?\.\(id\)/, "the tap on an animal the scene lacks goes to the page's pick");
    assert.match(scene, /follow\(id\);\s*return true;/, "the tap flies there and follows");
    const archipelago = readFileSync("src/ark-scene/islands/archipelago.ts", "utf8");
    assert.match(archipelago, /onRefocusMissing: \(id\) => own\.select!\(id\)/, "a town animal's pick waits for the town");
});
