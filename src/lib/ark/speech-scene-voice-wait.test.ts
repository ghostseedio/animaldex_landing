import assert from "node:assert/strict";
import test from "node:test";
import {SpeechScene, type SpeechBubblesLike, type SpeechSceneHooks} from "@/ark-scene/speech-scene";

// VOICE-WAIT: the chat's reply bubble is told that its reply will be heard, and then waits for the voice.

type Call = [string, ...unknown[]];

function rig() {
    const calls: Call[] = [];
    const has = new Set<string>();
    const bubbles = {
        start: (key: string, _speaker: unknown, _now: number, options?: {awaitVoice?: boolean}) => {
            has.add(key);
            calls.push(["start", key, options?.awaitVoice === true]);
        },
        has: (key: string) => has.has(key),
        feed: (key: string, chunk: string) => calls.push(["feed", key, chunk]),
        setText: () => undefined,
        voice: (key: string, word: number) => calls.push(["voice", key, word]),
        awaitVoice: (key: string) => calls.push(["awaitVoice", key]),
        voiceAwaited: (key: string, on: boolean) => calls.push(["voiceAwaited", key, on]),
        end: (key: string) => calls.push(["end", key]),
        dropAll: () => undefined,
        said: () => undefined,
        step: () => undefined,
        setReducedMotion: () => undefined,
        setFoot: () => undefined,
        dispose: () => undefined
    } as unknown as SpeechBubblesLike;
    const hooks: SpeechSceneHooks = {anchorOf: () => null, focusId: () => null, near: () => false, slugOf: () => null, talkAs: () => true};
    const scene = new SpeechScene(null as never, false, hooks, {dialogues: false, locale: "en", bubbles, clock: () => 100});
    return {scene, calls, has};
}

test("told its reply will be heard BEFORE it starts, the chat's line starts waiting for the voice", () => {
    const {scene, calls} = rig();
    scene.chatVoiceWait(true);
    scene.chatTalking("crow", true);
    scene.chatText("Hello there ");
    assert.deepEqual(calls.find((call) => call[0] === "start"), ["start", "chat", true]);
});

test("a reply that is not going to be heard starts as before, on the silent clock", () => {
    const {scene, calls} = rig();
    scene.chatTalking("crow", true);
    scene.chatText("Hello there ");
    assert.deepEqual(calls.find((call) => call[0] === "start"), ["start", "chat", false]);
});

test("told after the line began: that line waits too; told it is no longer awaited: it lets go (after its grace)", () => {
    const {scene, calls} = rig();
    scene.chatTalking("crow", true);
    scene.chatVoiceWait(true);
    assert.ok(calls.some((call) => call[0] === "awaitVoice" && call[1] === "chat"));
    scene.chatVoiceWait(false);
    assert.deepEqual(calls.filter((call) => call[0] === "voiceAwaited").pop(), ["voiceAwaited", "chat", false]);
});

test("the voice's words go to the same line: no second line is started when the voice arrives", () => {
    const {scene, calls} = rig();
    scene.chatVoiceWait(true);
    scene.chatTalking("crow", true);
    scene.chatText("Hello there friend. ");
    scene.chatTalking("crow", false);
    scene.chatWord(0, "Hello there friend.");
    assert.equal(calls.filter((call) => call[0] === "start").length, 1, "one line, the same one");
    assert.deepEqual(calls.filter((call) => call[0] === "voice"), [["voice", "chat", 0]]);
});
