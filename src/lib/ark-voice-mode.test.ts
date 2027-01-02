import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test, {afterEach, beforeEach} from "node:test";
import {
    animalCallArmed,
    animalCallOffered,
    armAnimalCall,
    disarmAnimalCall,
    onAnimalCallOffered,
    onAnimalCallRequest,
    onAnimalTypeRequest,
    requestAnimalCall,
    requestAnimalType
} from "@/lib/ark/animal-voice";
import {arkTalkTargetOf, closeArkTalk, openArkTalk} from "@/components/ark/ark-talk-store";
import {installArkTalkVoice, setArkVoiceOffer} from "@/components/ark/ark-talk-voice";
import {callCopy, callCopyWith} from "@/lib/ask-animaldex/call-copy";

// WEB-ARK-VOICE (owner 2026-12-21): "it should be default voice-voice mode when clicking talk, hide the ui", the waveform on the
// chat bar, "Type instead", the microphone off falling back to the text bar.

const read = (file: string) => readFileSync(file, "utf8");
const call = read("src/components/ask-animaldex/voice-call/ask-voice-call-button.tsx");
const screen = read("src/components/ask-animaldex/voice-call/voice-call-screen.tsx");
const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
const bar = read("src/components/ark/ark-talk-bar.tsx");
const host = read("src/components/ark/ark-speech-host.tsx");

let uninstall: (() => void) | null = null;
beforeEach(() => {
    uninstall = installArkTalkVoice();
});
afterEach(() => {
    disarmAnimalCall();
    closeArkTalk();
    setArkVoiceOffer(null);
    uninstall?.();
});

const FOX = {id: "fox-1", name: "Fox", model_slug: "red-fox"};

test("Talk where voice mode is offered holds an ask; the first chat call button to register takes it once, and never later", async () => {
    setArkVoiceOffer(() => true);
    openArkTalk(arkTalkTargetOf(FOX));
    assert.equal(animalCallArmed(), true);
    let opened = 0;
    const off = onAnimalCallRequest(() => {
        opened += 1;
        return true;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(opened, 1, "opened at once, without a second tap");
    assert.equal(animalCallArmed(), false, "the ask is spent");
    off();
    // A button that registers later (a chat opened another time) is not opened by the old Talk.
    let again = 0;
    const off2 = onAnimalCallRequest(() => {
        again += 1;
        return true;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(again, 0);
    off2();
});

test("Talk where voice mode is not offered (signed out, no microphone, no model, switched off) opens the text chat as before", () => {
    setArkVoiceOffer(null);
    openArkTalk(arkTalkTargetOf(FOX));
    assert.equal(animalCallArmed(), false);
    setArkVoiceOffer(() => false);
    openArkTalk(arkTalkTargetOf(FOX));
    assert.equal(animalCallArmed(), false);
    setArkVoiceOffer(() => true);
    openArkTalk(arkTalkTargetOf({id: "x", name: "No model", model_slug: null}));
    assert.equal(animalCallArmed(), false, "an animal with no talking model has no voice mode");
    openArkTalk(arkTalkTargetOf(FOX), false);
    assert.equal(animalCallArmed(), false);
});

test("an ask held from Talk lapses; the host spends it when the chat is gone", () => {
    armAnimalCall(1_000);
    assert.equal(animalCallArmed(1_000 + 14_000), true);
    assert.equal(animalCallArmed(1_000 + 16_000), false);
    // (The store stays small: the Ark page's first JavaScript is capped to the byte. The speech host, which watches the chat's target,
    // spends the held ask when the chat is gone.)
    assert.match(host, /if \(!chat\) disarmAnimalCall\(\);/);
});

test("the bar's waveform asks the chat's call button; it shows only while one is mounted", () => {
    const seen: boolean[] = [];
    const stop = onAnimalCallOffered(() => seen.push(animalCallOffered()));
    assert.equal(animalCallOffered(), false);
    assert.equal(requestAnimalCall(), false, "nothing mounted: nothing opens");
    const off = onAnimalCallRequest(() => true);
    assert.equal(animalCallOffered(), true);
    assert.equal(requestAnimalCall(), true);
    off();
    assert.equal(animalCallOffered(), false);
    assert.deepEqual(seen, [true, false]);
    stop();
});

test("a busy chat does not take the ask (the call button answers false while a reply is on its way)", () => {
    const off = onAnimalCallRequest(() => false);
    assert.equal(requestAnimalCall(), false);
    off();
});

test("Type instead hands the cursor, with its reason, to whatever draws the line", () => {
    const notes: Array<string | null> = [];
    assert.equal(requestAnimalType("why"), false);
    const off = onAnimalTypeRequest((note) => {
        notes.push(note);
        return true;
    });
    assert.equal(requestAnimalType(null), true);
    assert.equal(requestAnimalType("The microphone is off for this site"), true);
    assert.deepEqual(notes, [null, "The microphone is off for this site"]);
    off();
});

test("the call's words: the Ark's language over the site's two, key by key", () => {
    const own = {typeInstead: "Stattdessen tippen", listening: "Hört zu", thinking: "  "};
    const copy = callCopyWith("de", own);
    assert.equal(copy.typeInstead, "Stattdessen tippen");
    assert.equal(copy.listening, "Hört zu");
    assert.equal(copy.thinking, callCopy("de").thinking, "an empty word falls back");
    assert.equal(callCopyWith("de", null).typeInstead, "Type instead");
    assert.equal(callCopyWith("id", {}).typeInstead, "Ketik saja");
});

test("all 45 Ark languages carry the bar's words and the call's, with their placeholders", () => {
    const dir = path.join(process.cwd(), "src/data/locales");
    const files = [path.join(dir, "en.json"), path.join(dir, "id.json"), ...readdirSync(path.join(dir, "ark")).map((f) => path.join(dir, "ark", f))];
    assert.equal(files.length, 45);
    const english = JSON.parse(read(files[0])).ark.bubbles as Record<string, unknown>;
    const callKeys = Object.keys(english.call as Record<string, string>);
    assert.ok(callKeys.includes("typeInstead") && callKeys.includes("micOffTypeNote") && callKeys.includes("allowMicrophone"));
    for (const file of files) {
        const bubbles = JSON.parse(read(file)).ark.bubbles as Record<string, unknown>;
        for (const key of ["voice", "closeBar", "move"]) assert.equal(typeof bubbles[key], "string", `${file} ark.bubbles.${key}`);
        const words = bubbles.call as Record<string, string>;
        for (const key of callKeys) {
            assert.equal(typeof words?.[key], "string", `${file} ark.bubbles.call.${key}`);
            for (const slot of ((english.call as Record<string, string>)[key].match(/\{\w+\}/g) ?? [])) assert.ok(words[key].includes(slot), `${file} ark.bubbles.call.${key} keeps ${slot}`);
        }
        assert.ok((bubbles.voice as string).includes("{name}"), `${file} voice keeps {name}`);
    }
});

test("the chat's call button: opened from outside, after the age check and consent, in the Ark's words, inside its full screen", () => {
    assert.match(call, /onAnimalCallRequest\(/);
    assert.match(call, /if \(beforeOpen && !\(await beforeOpen\(\)\)\) return false;/);
    assert.match(call, /callCopyWith\(locale, arkCall\)/);
    assert.match(call, /document\.fullscreenElement \?\? document\.body/);
    assert.match(call, /primeCallAudio\(\);\s*onOpen\?\.\(\);/);
    assert.match(conversation, /\(!arkTalk \|\| arkTalk\.voices\) && \(askCallsOffered\(context\?\.signedIn === true\) \|\| callSignIn\)/);
    assert.match(conversation, /beforeOpen=\{\(\) => aiGate\.request\(\)\}/);
    assert.match(conversation, /onTypeInstead=\{typeInstead\}/);
    // The call button sits in the composer, which under 13 is not drawn at all.
    assert.ok(conversation.indexOf("under13Body") < conversation.indexOf("<AskVoiceCallButton"));
});

test("the call screen: the focus view, Type instead, and a microphone that is off handing over to the text bar with its reason", () => {
    assert.match(screen, /useState\(!focus\)/);
    assert.match(screen, /data-testid="animal-voice-call-type"/);
    assert.match(screen, /state\.phase === "failed" && state\.failure === copy\.allowMicrophone/);
    assert.match(screen, /typeInstead\(t\(copy\.micOffTypeNote\)\)/);
    assert.match(screen, /copy: copyRef\.current/);
});

test("the bar: a waveform where a call can be held, a cross that closes it, a grip that moves it, and standing clear of the log", () => {
    assert.match(bar, /data-testid="ark-talk-bar-voice"/);
    assert.match(bar, /primeCallAudio\(\);\s*warmCallMicrophone\(\);\s*requestAnimalCall\(\);/);
    assert.match(bar, /data-testid="ark-talk-bar-close"/);
    assert.match(bar, /onClick=\{\(\) => closeArkTalk\(\)\}/);
    assert.match(bar, /data-testid="ark-talk-bar-grip"/);
    assert.match(bar, /setPointerCapture/);
    assert.match(bar, /localStorage\.setItem\(ARK_BAR_KEY/);
    assert.match(bar, /ARK_TALK_BAR_HEIGHT_VAR/);
    assert.match(bar, /onAnimalTypeRequest\(/);
    // Never reopens by itself: no effect here asks for the chat back.
    assert.doesNotMatch(bar, /openArkTalk\(/);
});

test("the Ark's lazy speech host says when voice mode can be held (a signed-in reader, calls on, a microphone and a recognizer)", () => {
    assert.match(host, /setArkVoiceOffer\(\(\) => askCallsOffered\(signedIn\) && browserCanCall\(\{serverHearing: signedIn\}\)\)/);
});
