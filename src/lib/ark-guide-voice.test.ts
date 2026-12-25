import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test, {afterEach} from "node:test";
import {arkGuidedWire, linkArkGuideCapture, resetArkGuideForTests, setArkGuide} from "@/lib/ark-guide";

// WEB-ARK-VOICE x GUIDE (owner 2026-12-21: "when clicking 'guide' it should change to that animal for the talk as users should be able
// to voice control as well, giving orders and seeing them act on them live").

const read = (file: string) => readFileSync(file, "utf8");

afterEach(() => resetArkGuideForTests());

const CAPTURE = "11111111-1111-4111-8111-111111111111";

test("while the card's own animal is guided, what is said is an order and its live line (the first part, before the dot) is the call's status", () => {
    linkArkGuideCapture("crow-1", CAPTURE);
    assert.deepEqual(arkGuidedWire(CAPTURE), {}, "not guided: a call is a call");
    setArkGuide({animalId: "crow-1", name: "Crow", mode: "live", own: true}, () => "Heading to the water · 40 m");
    assert.equal(arkGuidedWire(CAPTURE).guided?.mode, "live", "guided: the typed path (orders), its reply spoken whole");
    assert.equal(arkGuidedWire(CAPTURE).guided?.doing, "Heading to the water");
    setArkGuide(null);
    assert.deepEqual(arkGuidedWire(CAPTURE), {});
});

test("someone else's animal in practice is never an order: its chat carries no `guided` and the orders path is not asked", () => {
    linkArkGuideCapture("crow-1", CAPTURE);
    setArkGuide({animalId: "crow-1", name: "Crow", mode: "practice", own: false}, () => "Resting");
    assert.deepEqual(arkGuidedWire(CAPTURE), {});
});

test("an unknown or empty line says nothing; a long one is cut; a scene that is gone says nothing", () => {
    linkArkGuideCapture("a", CAPTURE);
    setArkGuide({animalId: "a", name: "A", mode: "live", own: true}, () => "   ");
    assert.equal(arkGuidedWire(CAPTURE).guided?.doing, undefined);
    setArkGuide({animalId: "a", name: "A", mode: "live", own: true}, () => "x".repeat(300));
    assert.equal(arkGuidedWire(CAPTURE).guided?.doing?.length, 80);
    setArkGuide({animalId: "a", name: "A", mode: "live", own: true}, () => {
        throw new Error("scene gone");
    });
    assert.equal(arkGuidedWire(CAPTURE).guided?.doing, undefined);
});

test("the wiring: Guide puts the chat bar on that animal, a new order replaces the one being acted, the call sends orders the typed way", () => {
    const host = read("src/app/[locale]/(composited)/ark/ark-guide-host.tsx");
    assert.match(host, /openArkTalk\(arkTalkTargetOf\(guided\), false\);\s*setArkTalkCollapsed\(true\);/);
    assert.match(host, /if \(arkTalkNow\(\)\.target\?\.animalId === guided\.id\) return;/);
    assert.match(host, /const replacing = Boolean\(wait\);/);
    assert.doesNotMatch(host, /!mode \|\| wait\) return false/, "an order while another waits is taken, not refused");
    const button = read("src/components/ask-animaldex/voice-call/ask-voice-call-button.tsx");
    assert.match(button, /if \(asTextRef\.current\?\.\(\)\) return send\(said, options\);/);
    // (What goes with it is no call turn: the typed path.)
    assert.match(button, /const options = \{onCallConnection: turn\.onConnection, /);
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(conversation, /asText=\{\(\) => Boolean\(arkGuidedWire\(resolvedSubject\.captureId \?\? null\)\.guided\)\}/);
    assert.match(conversation, /status=\{\(\) => arkGuidedWire\(resolvedSubject\.captureId \?\? null\)\.guided\?\.doing \?\? null\}/);
    const screen = read("src/components/ask-animaldex/voice-call/voice-call-screen.tsx");
    assert.match(screen, /data-testid="animal-voice-call-live"/);
});
