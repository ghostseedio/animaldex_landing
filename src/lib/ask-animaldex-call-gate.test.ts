import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

import {askCallsOffered, askCallSignInNeeded} from "./ask-animaldex/call-gate";
import {CALL_AFTER_SIGN_IN_KEY, callAfterSignIn, keepCallForAfterSignIn} from "./ask-animaldex/call-after-sign-in";
import {silentSpeech, silentSpeechDecibels} from "./ask-animaldex/silent-speech";

test("production offers no call until the switch is on", () => {
    assert.equal(askCallsOffered(true, {NODE_ENV: "production"}), false);
    assert.equal(askCallsOffered(true, {NODE_ENV: "production", NEXT_PUBLIC_ANIMAL_CALLS: "off"}), false);
    assert.equal(askCallsOffered(true, {NODE_ENV: "production", NEXT_PUBLIC_ANIMAL_CALLS: "on"}), true);
});

test("a signed-out reader never calls in production", () => {
    assert.equal(askCallsOffered(false, {NODE_ENV: "production", NEXT_PUBLIC_ANIMAL_CALLS: "on"}), false);
});

test("development offers the call to anyone, to try it locally", () => {
    assert.equal(askCallsOffered(false, {NODE_ENV: "development"}), true);
    assert.equal(askCallsOffered(true, {}), true);
});

test("a signed-out reader is shown the call and asked to sign in, wherever calls are on", () => {
    const on = {NODE_ENV: "production", NEXT_PUBLIC_ANIMAL_CALLS: "on"};
    assert.equal(askCallSignInNeeded(false, "", on), true);
    assert.equal(askCallSignInNeeded(true, "", on), false);
    assert.equal(askCallSignInNeeded(false, "", {NODE_ENV: "production"}), false);
    assert.equal(askCallSignInNeeded(false, "?callScript=hello", on), true, "the script is for development only");
    assert.equal(askCallSignInNeeded(false, "?callScript=hello", {NODE_ENV: "development"}), false);
});

test("the server still answers a call's turn only for a signed-in reader", () => {
    assert.match(readFileSync("src/app/api/ask/stream/route.ts", "utf8"), /body\.call === true && speaksAsAnimal && askCallsOffered\(viewer\.signedIn\)/);
});

test("before the call: no microphone, nothing sent, and the Ark's bar cannot open it", () => {
    const invite = readFileSync("src/components/ask-animaldex/voice-call/call-invite.tsx", "utf8");
    assert.doesNotMatch(invite, /fetch\(|getUserMedia|primeCallAudio|warmCallMicrophone|VoiceCallController/);
    const button = readFileSync("src/components/ask-animaldex/voice-call/ask-voice-call-button.tsx", "utf8");
    assert.match(button, /const ready = Boolean\(asset\) && !signIn;/);
});

test("the way to sign in is kept for half an hour, with the draft, and a broken note is thrown away", () => {
    const held = new Map<string, string>();
    const store = {getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value), removeItem: (key: string) => void held.delete(key)};
    const note = {threadKey: "species:european-robin", path: "/talk/european-robin", draft: "my half"};
    keepCallForAfterSignIn(note, store, 1_000);
    assert.deepEqual(callAfterSignIn(store, 2_000), note);
    assert.equal(callAfterSignIn(store, 1_000 + 31 * 60_000), null);
    assert.equal(held.size, 0);
    held.set(CALL_AFTER_SIGN_IN_KEY, "{");
    assert.equal(callAfterSignIn(store), null);
    assert.equal(held.size, 0);
});

test("the line without a sound: every word has its moment, the mouth opens in it and is shut after", () => {
    const words = silentSpeech("Sign in and we can talk out loud.");
    assert.equal(words.length, 8);
    assert.ok(words.every((word, index) => word.end > word.start && (index === 0 || word.start >= words[index - 1].end)));
    assert.ok(silentSpeechDecibels(words, (words[0].start + words[0].end) / 2) > -40 || silentSpeechDecibels(words, words[0].start + 0.05) > -40);
    assert.equal(silentSpeechDecibels(words, null), -120);
    assert.equal(silentSpeechDecibels(words, 99), -120);
});
