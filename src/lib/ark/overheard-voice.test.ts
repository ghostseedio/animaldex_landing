import assert from "node:assert/strict";
import test from "node:test";
import {decodeArkDialogue, type ArkDialogue} from "@/lib/ark-dialogue";
import {OVERHEARD_START_WAIT, OverheardVoice, type VoiceClip} from "@/lib/ark/overheard-voice";

type Mode = "plays" | "refused" | "slow";

class FakeClip implements VoiceClip {
    currentTime = 0;
    ended = false;
    error: unknown = null;
    volume = 0;
    preload = "";
    plays = 0;
    pauses = 0;
    playing = false;
    constructor(readonly url: string, private readonly mode: Mode = "plays") {}
    play() {
        this.plays += 1;
        if (this.mode === "refused") return Promise.reject(new Error("NotAllowedError"));
        if (this.mode === "slow") return new Promise<void>(() => undefined);
        this.playing = true;
        return Promise.resolve();
    }
    pause() {
        this.pauses += 1;
        this.playing = false;
    }
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function dialogue(over: Record<string, unknown> = {}, lineOver: Record<string, unknown>[] = []): ArkDialogue {
    const decoded = decodeArkDialogue({
        id: "d1",
        voice_state: "voiced",
        gap_ms: 250,
        lines: [
            {n: 1, speaker: "a", species: "Red Fox", text: "Hello there friend.", audio_url: "https://cdn.example/1.mp3", provider: "google_tts", words: [{text: "Hello", start: 0, end: 0.4}, {text: "there", start: 0.5, end: 0.9}, {text: "friend.", start: 1, end: 1.6}], ...lineOver[0]},
            {n: 2, speaker: "b", species: "Hedgehog", text: "Good morning!", audio_url: "https://cdn.example/2.mp3", provider: "google_tts", words: [{text: "Good", start: 0, end: 0.4}, {text: "morning!", start: 0.5, end: 1.2}], ...lineOver[1]}
        ],
        ...over
    });
    assert.ok(decoded);
    return decoded;
}

function rig(options: {allowed?: boolean; mode?: Mode} = {}) {
    const state = {allowed: options.allowed ?? true, under: [] as boolean[], clips: [] as FakeClip[]};
    const voice = new OverheardVoice({
        allowed: () => state.allowed,
        under: (under) => state.under.push(under),
        clip: (url) => {
            const clip = new FakeClip(url, options.mode);
            state.clips.push(clip);
            return clip;
        }
    });
    return {state, voice};
}

test("only a conversation the server voiced, with a clip on every line, can be heard", () => {
    assert.equal(OverheardVoice.playable(dialogue()), true);
    assert.equal(OverheardVoice.playable(dialogue({voice_state: "text_only"})), false);
    assert.equal(OverheardVoice.playable(dialogue({voice_state: "scripted"})), false);
    assert.equal(OverheardVoice.playable(dialogue({}, [{}, {audio_url: null}])), false);
    // (An address that is not secure is no clip.)
    assert.equal(OverheardVoice.playable(dialogue({}, [{audio_url: "http://insecure.example/1.mp3"}])), false);
});

test("with the page's sound off nothing is made, not even a clip to load", async () => {
    const {state, voice} = rig({allowed: false});
    const d = dialogue();
    assert.equal(voice.begin(d.lines[0], d.lines[1], 10), false);
    assert.equal(state.clips.length, 0);
    assert.deepEqual(voice.poll(10.1), {state: "idle"});
    assert.deepEqual(state.under, []);
});

test("a line plays, its word follows the clip, the scene is lowered once and comes back on stop", async () => {
    const {state, voice} = rig();
    const d = dialogue();
    assert.equal(voice.begin(d.lines[0], d.lines[1], 10), true);
    // The next line's clip loads meanwhile, but only the first plays.
    assert.deepEqual(state.clips.map((clip) => [clip.url, clip.plays]), [["https://cdn.example/1.mp3", 1], ["https://cdn.example/2.mp3", 0]]);
    assert.equal(state.clips[0].volume, 1);
    assert.equal(state.clips[0].preload, "auto");
    // Nothing is heard (or shown) until the clip has begun.
    assert.deepEqual(voice.poll(10.1), {state: "loading"});
    assert.deepEqual(state.under, []);
    await flush();
    assert.deepEqual(voice.poll(10.2), {state: "playing", word: 0, first: true});
    state.clips[0].currentTime = 0.6;
    assert.deepEqual(voice.poll(10.3), {state: "playing", word: 1, first: false});
    state.clips[0].currentTime = 1.4;
    assert.deepEqual(voice.poll(10.4), {state: "playing", word: 2, first: false});
    assert.deepEqual(state.under, [true]);
    state.clips[0].ended = true;
    assert.deepEqual(voice.poll(11), {state: "ended"});
    // (Between two lines the Ark's sound stays low.)
    assert.deepEqual(state.under, [true]);
    assert.equal(voice.busy, false);
    voice.stop();
    assert.deepEqual(state.under, [true, false]);
    assert.ok(state.clips.every((clip) => clip.pauses > 0));
});

test("a line with no word times plays with no word to light", async () => {
    const {voice} = rig();
    const d = dialogue({}, [{words: []}]);
    assert.equal(voice.begin(d.lines[0], undefined, 5), true);
    await flush();
    assert.deepEqual(voice.poll(5.1), {state: "playing", word: null, first: true});
});

test("a browser that refuses the clip (autoplay rules): the line is read, and so is the rest", async () => {
    const {state, voice} = rig({mode: "refused"});
    const d = dialogue();
    assert.equal(voice.begin(d.lines[0], d.lines[1], 10), true);
    await flush();
    assert.deepEqual(voice.poll(10.1), {state: "silent", lasting: true});
    assert.deepEqual(state.under, []);
    // (Nothing else is tried in this conversation.)
    const plays = state.clips.reduce((sum, clip) => sum + clip.plays, 0);
    assert.equal(voice.begin(d.lines[1], undefined, 11), false);
    assert.equal(state.clips.reduce((sum, clip) => sum + clip.plays, 0), plays);
});

test("a clip that never begins is given up on after a few seconds", async () => {
    const {state, voice} = rig({mode: "slow"});
    const d = dialogue();
    voice.begin(d.lines[0], undefined, 10);
    await flush();
    assert.deepEqual(voice.poll(10 + OVERHEARD_START_WAIT - 0.5), {state: "loading"});
    assert.deepEqual(voice.poll(10 + OVERHEARD_START_WAIT + 0.5), {state: "silent", lasting: true});
    assert.ok(state.clips[0].pauses > 0);
    assert.equal(voice.begin(d.lines[1], undefined, 20), false);
});

test("a clip that fails to load: the line is read, the rest too", async () => {
    const {state, voice} = rig();
    const d = dialogue();
    voice.begin(d.lines[0], undefined, 10);
    await flush();
    voice.poll(10.1);
    state.clips[0].error = new Error("decode");
    assert.deepEqual(voice.poll(10.2), {state: "silent", lasting: true});
    assert.deepEqual(state.under, [true, false]);
});

test("the sound turned off mid-line: the clip stops at once, the scene's sound comes back, and later lines are heard when it is on again", async () => {
    const {state, voice} = rig();
    const d = dialogue();
    voice.begin(d.lines[0], d.lines[1], 10);
    await flush();
    voice.poll(10.1);
    assert.deepEqual(state.under, [true]);
    state.allowed = false;
    assert.deepEqual(voice.poll(10.2), {state: "silent", lasting: false});
    assert.equal(state.clips[0].playing, false);
    assert.deepEqual(state.under, [true, false]);
    // Still off: the next line is read.
    assert.equal(voice.begin(d.lines[1], undefined, 12), false);
    // On again: it is heard.
    state.allowed = true;
    assert.equal(voice.begin(d.lines[1], undefined, 13), true);
    await flush();
    assert.equal(voice.poll(13.1).state, "playing");
});

test("stop with nothing playing does nothing", () => {
    const {state, voice} = rig();
    voice.stop();
    assert.deepEqual(state.under, []);
});
