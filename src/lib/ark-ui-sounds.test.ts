/**
 * UI CLICK SOUNDS (coordinator 70 for GROWTH, the owner 12-05: "add sounds to button clicks"): soft natural taps, not
 * beeps; quiet and short; on the Ark's own sound only (nothing before it is turned on, nothing when off or hidden).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ArkAudio} from "@/ark-scene/ark-audio";
import {scheduleUiSound, uiSoundLength, UI_LEVEL, UI_SOUND_NAMES, UI_SOUNDS, type UiSoundName} from "@/lib/ark-ui-sounds";
import {addUiSoundPlayer, uiSound} from "@/lib/ark-ui-sound";

const tones = (name: UiSoundName) => UI_SOUNDS[name].filter((l) => l.source === "tone");
const loudest = (name: UiSoundName) => Math.max(...UI_SOUNDS[name].map((l) => l.level));

test("the kit: every sound, short, soft, a contact of noise with a ring (no bare beep)", () => {
    assert.equal(UI_SOUND_NAMES.length, 9);
    for (const name of UI_SOUND_NAMES) {
        const layers = UI_SOUNDS[name];
        assert.ok(layers.length >= 2, name);
        assert.ok(layers.some((l) => l.source === "noise"), `${name}: a noise contact, not a pure tone`);
        assert.ok(layers.every((l) => l.attack <= 0.06 && l.decay <= 0.2 && l.level <= 0.6), name);
        assert.ok(uiSoundLength(name) < (name === "success" ? 1.05 : 0.45), `${name}: ${uiSoundLength(name)} s`);
        assert.ok(loudest(name) * UI_LEVEL < 0.25, `${name}: quiet`);
        // (Each tone glides a little down or holds: a struck bar, never a synth sweep up.)
        for (const t of tones(name)) assert.ok(t.endHz <= t.hz && t.endHz > t.hz * 0.75, `${name} ${t.hz}`);
    }
});

test("each says what it is: on rises, off falls; open brushes up, close down; denied low and dull; success two notes rising; steering up and down", () => {
    const first = (name: UiSoundName) => tones(name)[0].hz;
    const last = (name: UiSoundName) => tones(name).at(-1)!.hz;
    assert.ok(last("toggleOn") > first("toggleOn"));
    assert.ok(last("toggleOff") < first("toggleOff"));
    const brush = (name: "open" | "close") => UI_SOUNDS[name].find((l) => l.source === "noise")!;
    assert.ok(brush("open").endHz > brush("open").hz && brush("close").endHz < brush("close").hz);
    assert.ok(Math.max(...tones("denied").map((t) => t.hz)) < 300, "denied: low");
    assert.ok(UI_SOUNDS.denied.every((l) => l.source === "tone" || l.filter === "lowpass"), "denied: dull, no bright tick");
    const notes = tones("success").filter((t) => t.level > 0.2);
    assert.equal(notes.length, 2);
    assert.ok(notes[1].hz > notes[0].hz && notes[1].delay > notes[0].delay, "rising, one after the other");
    assert.ok(Math.abs(notes[1].hz / notes[0].hz - 4 / 3) < 0.01, "a fourth");
    assert.ok(last("steerStart") > first("steerStart") && last("steerStop") < first("steerStop"));
});

// The player, on a fake AudioContext.
const param = () => ({value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}});
class N {
    connect<T>(next: T): T { return next; }
    disconnect() {}
}
class S extends N {
    buffer: unknown = null;
    onended: (() => void) | null = null;
    start() {}
    stop() {}
}
class Ctx {
    currentTime = 0;
    sampleRate = 8000;
    state = "running";
    destination = new N();
    made = {tone: 0, noise: 0};
    createGain() { return Object.assign(new N(), {gain: param()}); }
    createBiquadFilter() { return Object.assign(new N(), {type: "", frequency: param(), Q: param()}); }
    createStereoPanner() { return Object.assign(new N(), {pan: param()}); }
    createOscillator() { this.made.tone++; return Object.assign(new S(), {type: "", frequency: param()}); }
    createBuffer(_c: number, length: number, rate: number) { const data = new Float32Array(length); return {duration: length / rate, getChannelData: () => data}; }
    createBufferSource() { this.made.noise++; return new S(); }
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
}

test("played on the Ark's sound: nothing before it is on, nothing when off or hidden, a double click once; the page's uiSound finds it", () => {
    const ctx = new Ctx();
    const audio = new ArkAudio({soundBase: null, tier: "high", createContext: () => ctx as unknown as AudioContext});
    const drop = addUiSoundPlayer((name) => audio.ui(name));
    assert.equal(uiSound("tap"), false, "never turned on");
    audio.unlock();
    const before = {...ctx.made};
    assert.equal(uiSound("tap"), true);
    assert.equal(ctx.made.tone - before.tone, 1);
    assert.ok(ctx.made.noise - before.noise >= 1);
    assert.equal(uiSound("tap"), false, "the same click's second event");
    ctx.currentTime = 0.5;
    assert.equal(uiSound("success"), true);
    assert.equal(uiSound("tap"), true, "another sound at once is its own");
    audio.setOn(false);
    ctx.currentTime = 1;
    assert.equal(uiSound("tap"), false, "the Ark's sound off");
    audio.setOn(true);
    audio.setHidden(true);
    assert.equal(uiSound("tap"), false, "the page hidden");
    audio.setHidden(false);
    assert.equal(audio.uiCount, 3);
    drop();
    ctx.currentTime = 2;
    assert.equal(uiSound("tap"), false, "the scene gone");
    // (Any context, an offline one too: every layer made.)
    const off = new Ctx();
    assert.equal(scheduleUiSound(off as unknown as BaseAudioContext, new N() as unknown as AudioNode, "success", 0), UI_SOUNDS.success.length);
});

test("one set of players per page: the scene's bundle and the UI's (separate copies of the module) share it on globalThis", () => {
    const shared = (globalThis as {__arkUiSound?: Set<unknown>}).__arkUiSound;
    let heard = "";
    const drop = addUiSoundPlayer((name) => ((heard = name), true));
    assert.ok((globalThis as {__arkUiSound?: Set<unknown>}).__arkUiSound instanceof Set);
    assert.ok(shared === undefined || shared === (globalThis as {__arkUiSound?: Set<unknown>}).__arkUiSound);
    // Another bundle's copy of `uiSound`: it reads the same global set.
    const other = (name: UiSoundName) => Array.from((globalThis as {__arkUiSound?: Set<(n: UiSoundName) => boolean>}).__arkUiSound ?? []).some((p) => p(name));
    assert.equal(other("open"), true);
    assert.equal(heard, "open");
    drop();
    assert.equal(uiSound("tap"), false);
});
