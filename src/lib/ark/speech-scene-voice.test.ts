import assert from "node:assert/strict";
import test, {afterEach} from "node:test";
import {SpeechScene, type SpeechBubblesLike, type SpeechSceneHooks} from "@/ark-scene/speech-scene";
import type {VoiceClip} from "@/lib/ark/overheard-voice";

// SCENE-VOICE: the scene's automatic conversation over the animals' heads, heard when the server voiced it and the page's sound is on.

type Call = [string, ...unknown[]];

class FakeClip implements VoiceClip {
    currentTime = 0;
    ended = false;
    error: unknown = null;
    volume = 0;
    preload = "";
    plays = 0;
    playing = false;
    constructor(readonly url: string, private readonly refuse: boolean) {}
    play() {
        this.plays += 1;
        if (this.refuse) return Promise.reject(new Error("NotAllowedError"));
        this.playing = true;
        return Promise.resolve();
    }
    pause() {
        this.playing = false;
    }
    finish() {
        this.ended = true;
        this.playing = false;
    }
}

const realFetch = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = realFetch;
});

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const WORDS_A = [{text: "Hello", start: 0, end: 0.4}, {text: "there", start: 0.5, end: 0.9}, {text: "friend.", start: 1, end: 1.6}];
const WORDS_B = [{text: "Good", start: 0, end: 0.4}, {text: "morning!", start: 0.5, end: 1.2}];

function body(over: {voiced?: boolean; clips?: boolean} = {}) {
    const voiced = over.voiced ?? true;
    const clips = over.clips ?? voiced;
    return {
        id: "d1",
        voice_state: voiced ? "voiced" : "text_only",
        gap_ms: 250,
        speakers: [{speaker: "a", species: "Red Fox", animal_id: "fox"}, {speaker: "b", species: "Hedgehog", animal_id: "hog"}],
        lines: [
            {n: 1, speaker: "a", species: "Red Fox", text: "Hello there friend.", audio_url: clips ? "https://cdn.example/1.mp3" : null, words: voiced ? WORDS_A : []},
            {n: 2, speaker: "b", species: "Hedgehog", text: "Good morning!", audio_url: clips ? "https://cdn.example/2.mp3" : null, words: voiced ? WORDS_B : []}
        ]
    };
}

function rig(options: {sound?: boolean; refuse?: boolean; voiced?: boolean; clips?: boolean} = {}) {
    const state = {
        t: 100,
        sound: options.sound ?? true,
        calls: [] as Call[],
        under: [] as boolean[],
        clips: [] as FakeClip[],
        fetches: [] as string[],
        jaws: [] as Array<string | null>,
        focus: "fox" as string | null,
        near: true
    };
    const has = new Set<string>();
    const bubbles = {
        start: (key: string) => {
            has.add(key);
            state.calls.push(["start", key]);
        },
        has: (key: string) => has.has(key),
        feed: () => undefined,
        setText: (key: string, text: string) => state.calls.push(["setText", key, text]),
        voice: (key: string, word: number, text: string | null) => state.calls.push(["voice", key, word, text]),
        end: (key: string) => state.calls.push(["end", key]),
        dropAll: (prefix = "") => {
            state.calls.push(["dropAll", prefix]);
            for (const key of [...has]) if (key.startsWith(prefix)) has.delete(key);
        },
        said: () => undefined,
        step: () => undefined,
        setReducedMotion: () => undefined,
        setFoot: () => undefined,
        dispose: () => undefined
    } as unknown as SpeechBubblesLike;
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        state.fetches.push(url);
        const payload = url.includes("/api/ark/dialogues/")
            ? {available: true, data: body(options)}
            : {available: true, data: {dialogues: [{id: "d1", first_line: "Hello there friend.", speakers: ["Red Fox", "Hedgehog"]}]}};
        return {ok: true, json: async () => payload};
    }) as unknown as typeof fetch;
    const hooks: SpeechSceneHooks = {
        anchorOf: () => null,
        focusId: () => state.focus,
        near: () => state.near,
        slugOf: (id) => `slug-${id}`,
        talkAs: (who) => {
            state.jaws.push(who ? who.id : null);
            return true;
        },
        soundOn: () => state.sound,
        soundUnder: (under) => state.under.push(under)
    };
    const scene = new SpeechScene(null as never, false, hooks, {
        dialogues: true,
        locale: "en",
        bubbles,
        clock: () => state.t,
        clip: (url) => {
            const clip = new FakeClip(url, options.refuse ?? false);
            state.clips.push(clip);
            return clip;
        }
    });
    const step = (to: number) => {
        state.t = to;
        scene.step(800, 600);
        // One speaker at a time: never two clips playing together.
        assert.ok(state.clips.filter((clip) => clip.playing).length <= 1, "two clips playing");
    };
    /** The viewer has looked at the fox long enough, and the conversation was fetched. */
    const arrive = async () => {
        step(100);
        step(105);
        await flush();
    };
    const calls = (name: string) => state.calls.filter((call) => call[0] === name);
    return {state, scene, step, arrive, calls};
}

test("a voiced conversation is heard line by line, the bubble following the words, the Ark's sound lowered under it", async () => {
    const {state, step, arrive, calls} = rig();
    await arrive();
    assert.equal(state.clips.length, 0, "nothing plays before the first line");
    step(105.1);
    // The first line plays (the second loads meanwhile); the bubble is made but shows nothing until the clip has begun.
    assert.deepEqual(state.clips.map((clip) => [clip.url, clip.plays]), [["https://cdn.example/1.mp3", 1], ["https://cdn.example/2.mp3", 0]]);
    assert.equal(calls("voice").length, 0);
    assert.equal(calls("setText").length, 0, "no reading pace for a heard line");
    await flush();
    step(105.2);
    assert.deepEqual(state.under, [true]);
    assert.deepEqual(calls("voice").at(-1), ["voice", "heard:d1:a", 0, "Hello there friend."]);
    assert.deepEqual(state.jaws, ["fox"]);
    state.clips[0].currentTime = 0.6;
    step(105.8);
    assert.deepEqual(calls("voice").at(-1), ["voice", "heard:d1:a", 1, "Hello there friend."]);
    // The clip ends: every word counts as said, the bubble ends and holds, the mouth closes.
    state.clips[0].finish();
    step(107);
    assert.deepEqual(calls("voice").slice(-2), [["voice", "heard:d1:a", 2, "Hello there friend."], ["voice", "heard:d1:a", -1, "Hello there friend."]]);
    assert.deepEqual(calls("end").at(-1), ["end", "heard:d1:a"]);
    assert.equal(state.jaws.at(-1), null);
    // The other animal answers after the server's gap, and the ducking holds between.
    step(107.1);
    assert.equal(state.clips[1].plays, 0);
    step(107.3);
    assert.equal(state.clips[1].plays, 1);
    assert.deepEqual(state.under, [true]);
    await flush();
    step(107.4);
    assert.deepEqual(calls("voice").at(-1), ["voice", "heard:d1:b", 0, "Good morning!"]);
    state.clips[1].finish();
    step(109);
    // The last line over: the Ark's sound comes back.
    assert.deepEqual(state.under, [true, false]);
    assert.equal(state.jaws.at(-1), null);
});

test("with the page's sound off (muted, or never tapped on) the conversation is read, no clip is made, nothing is lowered", async () => {
    const {state, step, arrive, calls} = rig({sound: false});
    await arrive();
    step(105.1);
    assert.equal(state.clips.length, 0);
    assert.deepEqual(calls("setText").at(0), ["setText", "heard:d1:a", "Hello there friend."]);
    assert.equal(calls("voice").length, 0);
    assert.deepEqual(state.under, []);
    // (The readable pace of the silent branch: the second line waits for the first to be read.)
    step(106);
    assert.equal(calls("setText").length, 1);
    step(112);
    assert.equal(calls("setText").length, 2);
    assert.equal(state.clips.length, 0);
});

test("a conversation with no clips is read, whatever the sound", async () => {
    for (const options of [{voiced: false}, {voiced: true, clips: false}]) {
        const {state, step, arrive, calls} = rig(options);
        await arrive();
        step(105.1);
        assert.equal(state.clips.length, 0);
        assert.equal(calls("setText").length, 1);
        assert.deepEqual(state.under, []);
    }
});

test("the page's sound switched off while a line is heard: it stops at once and is read instead", async () => {
    const {state, step, arrive, calls} = rig();
    await arrive();
    step(105.1);
    await flush();
    step(105.2);
    assert.deepEqual(state.under, [true]);
    state.sound = false;
    step(105.3);
    assert.equal(state.clips[0].playing, false);
    assert.deepEqual(state.under, [true, false]);
    assert.deepEqual(calls("setText").at(-1), ["setText", "heard:d1:a", "Hello there friend."]);
    assert.deepEqual(calls("end").at(-1), ["end", "heard:d1:a"]);
});

test("a browser that refuses the clip: the conversation is read, the readable pace as ever", async () => {
    const {state, step, arrive, calls} = rig({refuse: true});
    await arrive();
    step(105.1);
    await flush();
    step(105.2);
    assert.deepEqual(calls("setText").at(0), ["setText", "heard:d1:a", "Hello there friend."]);
    assert.deepEqual(state.under, []);
    // The second line is read too, with no further clip played.
    step(112);
    assert.deepEqual(calls("setText").at(-1), ["setText", "heard:d1:b", "Good morning!"]);
    assert.equal(state.clips.filter((clip) => clip.plays > 1).length, 0);
    assert.equal(state.clips.filter((clip) => clip.playing).length, 0);
});

test("the person presses Hear it: the heard conversation stops at once, and the ambient one waits its turn", async () => {
    const {state, scene, step, arrive, calls} = rig();
    await arrive();
    step(105.1);
    await flush();
    step(105.2);
    assert.deepEqual(state.under, [true]);
    scene.yieldSpeech();
    assert.equal(state.clips[0].playing, false);
    assert.deepEqual(state.under, [true, false]);
    assert.deepEqual(calls("dropAll").at(-1), ["dropAll", "heard:"]);
    // The player speaks (its lines come through `line`, a word at a time): nothing else starts while it has the floor, even another
    // animal looked at for long enough.
    scene.line({key: "x", speakerId: "fox", text: "Hi there", colour: 0, word: 0});
    state.focus = "hog";
    const asked = state.fetches.length;
    step(106);
    state.t = 110.5;
    scene.line({key: "x", speakerId: "fox", text: "Hi there", colour: 0, word: 1});
    step(111);
    assert.equal(state.fetches.length, asked, "no ambient conversation is fetched while the player speaks");
    assert.equal(state.clips.filter((clip) => clip.playing).length, 0);
    // The player's line is over (and a moment after), the ambient one may ask again.
    state.t = 112;
    scene.line({key: "x", speakerId: "fox", text: "Hi there", colour: 0, word: 1, final: true});
    step(112.5);
    assert.equal(state.fetches.length, asked);
    step(113.5);
    assert.equal(state.fetches.length, asked + 1);
    assert.equal(calls("setText").length, 0);
});

test("a page's own player starting a line stops the heard conversation (one speaker at a time)", async () => {
    const {state, scene, step, arrive} = rig();
    await arrive();
    step(105.1);
    await flush();
    step(105.2);
    scene.line({key: "other", speakerId: "fox", text: "Hello", colour: 0, word: 0});
    assert.equal(state.clips[0].playing, false);
    assert.deepEqual(state.under, [true, false]);
});

test("the chat's animal starting to answer stops the heard conversation", async () => {
    const {state, scene, step, arrive} = rig();
    await arrive();
    step(105.1);
    await flush();
    step(105.2);
    scene.chatTalking("fox", true);
    assert.equal(state.clips[0].playing, false);
    assert.deepEqual(state.under, [true, false]);
});

test("the Speech bubbles setting off stops it, and a voice is never asked for", async () => {
    const {state, scene, step, arrive} = rig();
    await arrive();
    step(105.1);
    await flush();
    step(105.2);
    scene.set({enabled: false});
    assert.equal(state.clips[0].playing, false);
    assert.deepEqual(state.under, [true, false]);
    // Only reads: the list and the conversation, no unlock, no voicing.
    assert.ok(state.fetches.every((url) => /^\/api\/ark\/dialogues(\/[^/]+)?(\?|$)/.test(url) && !/unlock|voice/.test(url)), state.fetches.join(" "));
});

test("the viewer moving off the speakers, or the scene closing, stops the clip and brings the Ark's sound back", async () => {
    for (const how of ["away", "dispose"] as const) {
        const {state, scene, step, arrive} = rig();
        await arrive();
        step(105.1);
        await flush();
        step(105.2);
        assert.deepEqual(state.under, [true]);
        if (how === "away") {
            state.near = false;
            step(105.3);
        } else scene.dispose();
        assert.equal(state.clips[0].playing, false, how);
        assert.deepEqual(state.under, [true, false], how);
    }
});
