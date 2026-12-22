import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test, {afterEach, beforeEach} from "node:test";
import {arkAsleepLine} from "@/lib/ark-asleep";
import {arkAsleepHours, arkTalkCard, arkTalkReason, arkTalkWords} from "@/lib/ark-talk";
import {arkTalkNow, arkTalkTargetOf, closeArkTalk, openArkTalk} from "@/components/ark/ark-talk-store";
import {arkTalkNoticeNow, installArkTalkVoice, setArkTalkAsleep, setArkTalkGate, setArkTalkNotice, setArkVoiceOffer} from "@/components/ark/ark-talk-voice";
import {animalCallArmed, disarmAnimalCall} from "@/lib/ark/animal-voice";

// WEB-ARK-VOICE (owner 2026-12-21: "if animals are sleeping, they shouldn't allow talking"): Talk, the chat bar and voice mode show
// "Asleep · Wakes about 06:30" and are not offered while the animal sleeps; the chat function's 409 animal_asleep is said, not an error.

const WORDS = {asleep: "Asleep", wakes: "Wakes about {time}"};
const time = (at: number, locale: string) => `${locale}:${at}`;
const read = (file: string) => readFileSync(file, "utf8");

let uninstall: (() => void) | null = null;
beforeEach(() => {
    uninstall = installArkTalkVoice();
});
afterEach(() => {
    uninstall?.();
    setArkTalkGate(null);
    setArkTalkNotice(null);
    setArkTalkAsleep(null);
    setArkVoiceOffer(null);
    disarmAnimalCall();
    closeArkTalk();
});

test("asleep says so with its wake time; awake, or not known yet, says nothing (Talk is never refused on a guess)", () => {
    assert.equal(arkAsleepLine({activity: "sleeping", goal: {kind: "wakes", at: 1234}}, WORDS, "en", time), "Asleep · Wakes about en:1234");
    assert.equal(arkAsleepLine({activity: "sleeping", goal: null}, WORDS, "en", time), "Asleep");
    assert.equal(arkAsleepLine({activity: "sleeping", goal: {kind: "next"}}, WORDS, "en", time), "Asleep");
    assert.equal(arkAsleepLine({activity: "foraging", goal: {kind: "wakes", at: 5}}, WORDS, "en", time), null);
    assert.equal(arkAsleepLine({activity: null}, WORDS, "en", time), null);
    assert.equal(arkAsleepLine(null, WORDS, "en", time), null);
    assert.equal(arkAsleepLine({activity: "sleeping"}, null, "en", time), null, "no words yet: nothing said");
});

test("Talk on a sleeper opens no chat and no voice mode; it says why, and an awake animal (or its kind) talks as before", () => {
    setArkVoiceOffer(() => true);
    setArkTalkGate((target) => (target.animalId === "owl" ? "Asleep · Wakes about 06:30" : null));
    openArkTalk(arkTalkTargetOf({id: "owl", name: "Owl", model_slug: "barn-owl"}));
    assert.equal(animalCallArmed(), false, "no voice mode for a sleeper");
    assert.equal(arkTalkNoticeNow(), "Asleep · Wakes about 06:30", "it says so instead");
    assert.equal(arkTalkNow().target, null, "and opens no chat");
    openArkTalk(arkTalkTargetOf({id: "fox", name: "Fox", model_slug: "red-fox"}));
    assert.equal(animalCallArmed(), true, "an awake one opens voice mode as it does");
    closeArkTalk();
    // Its kind is not it: the species' chat opens for a sleeper's kind.
    openArkTalk(arkTalkTargetOf({id: "owl", name: "Owl", model_slug: "barn-owl"}, true));
    assert.equal(animalCallArmed(), true);
});

test("the chat function's refusal: 'animal_asleep' (asleep, dormant, lying up) is said with when it wakes, never as a failure", () => {
    assert.equal(arkTalkReason("dormant"), "asleep");
    assert.equal(arkTalkReason("asleep"), "asleep");
    assert.equal(arkAsleepHours(95), 2);
    assert.equal(arkAsleepHours(30), 1);
    assert.equal(arkAsleepHours(0), null);
    assert.equal(arkAsleepHours(null), null);
    const words = arkTalkWords(JSON.parse(read("src/data/locales/en.json")).askAnimalDex.arkTalk, JSON.parse(read("src/data/locales/en.json")).askAnimalDex.arkTalk);
    const card = arkTalkCard("asleep", words, {name: "Barn Owl", hasSpeciesChat: true, backInHours: 3});
    assert.equal(card?.text, "Asleep, wakes in about 3 hours.");
    assert.equal(card?.action?.kind, "species");
    assert.equal(arkTalkCard("asleep", words, {name: "Barn Owl", hasSpeciesChat: true})?.text, "Asleep, wakes soon.");
    const id = JSON.parse(read("src/data/locales/id.json")).askAnimalDex.arkTalk;
    assert.ok(id.asleep.includes("{hours}") && id.asleepSoon.length > 0);
});

test("the wiring: the bar and the open chat show the state in place of their input, 409 animal_asleep is read, wakes_in_minutes passes through", () => {
    const bar = read("src/components/ark/ark-talk-bar.tsx");
    assert.match(bar, /data-testid="ark-talk-bar-asleep"/);
    assert.match(bar, /voiceOffered && !asleep/);
    assert.match(bar, /disabled=\{!text\.trim\(\) \|\| Boolean\(asleep\)\}/);
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(conversation, /\) : asleepLine \? \(/);
    assert.match(conversation, /data-testid="ark-talk-asleep"/);
    const thread = read("src/components/ask-animaldex/use-ask-thread.ts");
    assert.match(thread, /payload\.error === "animal_asleep"/);
    assert.match(thread, /arkAsleepHours\(payload\.wakes_in_minutes\)/);
    const route = read("src/app/api/ark/animal-now/route.ts");
    assert.match(route, /wakes_in_minutes/);
    const host = read("src/components/ark/ark-speech-host.tsx");
    assert.match(host, /installArkTalkVoice\(\)/);
    assert.match(host, /setArkTalkGate\(/);
    assert.match(host, /setArkTalkAsleep\(/);
    assert.match(host, /data-testid="ark-talk-notice"/);
});
