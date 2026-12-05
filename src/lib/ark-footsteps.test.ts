/**
 * PERF 12-04 (the owner: "footstep sounds and splashing effects and sounds when animals go from land to water"): the
 * steps and water sounds, synthesised after the tap only, the nearest few and the steered one, capped, credited.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ArkAudio, type ArkAudioFrame} from "@/ark-scene/ark-audio";
import {ENTRY_DEEP, FX_TIERS, STEP_HEARD, STROKE_HEARD, SYNTH_CREDIT, footOf, fxHeard, fxTone, groundOfSurface, groundOfTown, heardWalkers, strokeMass, type ArkFxSound} from "@/lib/ark-footsteps";
import {ENTRY_FULL_SPEED, entryStrength} from "@/ark-scene/surface-signs";
import {swatSound} from "@/ark-scene/live-bites";

test("feet: hooves for the ungulates, pads for the other mammals, claws, a bird's hop; none without feet", () => {
    assert.equal(footOf("quadruped", "gray-wolf"), "pad");
    assert.equal(footOf("quadruped", "domestic-dog"), "pad");
    assert.equal(footOf("quadruped", "bengal-tiger"), "pad");
    assert.equal(footOf("quadruped", "horse"), "hoof");
    assert.equal(footOf("quadruped", "white-tailed-deer"), "hoof");
    assert.equal(footOf("quadruped", "hog-deer"), "hoof");
    assert.equal(footOf("quadruped", "asian-elephant"), "pad");
    assert.equal(footOf("reptile", "komodo-dragon"), "claw");
    assert.equal(footOf("arthropod", "coconut-crab"), "claw");
    assert.equal(footOf("bird", "mallard"), "hop");
    for (const plan of ["snake", "fish", "cetacean", "eel", "flying_insect"]) assert.equal(footOf(plan, "x"), null, plan);
});

test("ground: the wild island's surfaces and the town's, water over it shallow", () => {
    assert.equal(groundOfSurface("grass", 0), "grass");
    assert.equal(groundOfSurface("forest_floor", 0), "leaves");
    assert.equal(groundOfSurface("wet_sand", 0), "sand");
    assert.equal(groundOfSurface("rock", 0), "rock");
    assert.equal(groundOfSurface("snow", 0), "snow");
    assert.equal(groundOfSurface("mud", 0), "mud");
    assert.equal(groundOfSurface("grass", 0.2), "shallow");
    assert.equal(groundOfTown("square"), "rock");
    assert.equal(groundOfTown("farmyard"), "soil");
    assert.equal(groundOfTown("shore"), "sand");
    assert.equal(groundOfTown("lawn"), "grass");
});

test("whose steps: the steered one's always, then the nearest few by the tier, none past hearing", () => {
    const walkers = Array.from({length: 9}, (_, i) => ({id: `a${i}`, distance: 2 + i * 2}));
    const steered = {id: "me", distance: 6, steered: true};
    for (const tier of ["high", "medium", "low"] as const) {
        const heard = heardWalkers([...walkers, steered], tier);
        assert.ok(heard.has("me"));
        assert.equal(heard.size, FX_TIERS[tier].walkers + 1);
        assert.ok(heard.has("a0") && !heard.has("a8"));
    }
    assert.equal(heardWalkers([{id: "far", distance: STEP_HEARD + 1}], "high").size, 0);
});

test("tone: bigger is lower and louder; a hoof thumps, harder on rock; a bigger, faster plunge is louder and longer", () => {
    const step = (size: number, foot: ArkFxSound["foot"], ground: ArkFxSound["ground"], strength = 0.5) => fxTone({kind: "step", size, strength, foot, ground});
    const mouse = step(0.1, "pad", "grass");
    const wolf = step(1.4, "pad", "grass");
    assert.ok(wolf.hz < mouse.hz && wolf.level > mouse.level);
    assert.equal(wolf.thumpHz, 0);
    const soft = step(2.4, "hoof", "grass");
    const rock = step(2.4, "hoof", "rock");
    assert.ok(soft.thumpHz > 0 && rock.thumpHz > soft.thumpHz && rock.decay < soft.decay);
    assert.ok(step(1.4, "pad", "grass", 1).level > step(1.4, "pad", "grass", 0).level, "a run is louder");
    const plunge = (size: number, strength: number) => fxTone({kind: "splash", size, strength});
    assert.ok(plunge(1.4, 1).level > plunge(1.4, 0.25).level && plunge(1.4, 1).decay > plunge(1.4, 0.25).decay);
    assert.ok(plunge(3, 1).level >= plunge(0.3, 1).level);
    assert.ok(fxTone({kind: "shake", size: 1.4, strength: 1}).tremolo > 8);
});

// MARK: The player, on a fake AudioContext that can make noise

const param = (value: number) => ({value, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}});
class Node {
    connect<T>(next: T): T { return next; }
    disconnect() {}
}
class Source extends Node {
    buffer: unknown = null;
    started = 0;
    onended: (() => void) | null = null;
    start() { this.started++; }
    stop() { this.onended?.(); }
}
class Context {
    currentTime = 0;
    sampleRate = 8000;
    destination = new Node();
    sources: Source[] = [];
    oscillators = 0;
    createGain() { return Object.assign(new Node(), {gain: param(1)}); }
    createBiquadFilter() { return Object.assign(new Node(), {type: "", frequency: param(1000), Q: param(1)}); }
    createStereoPanner() { return Object.assign(new Node(), {pan: param(0)}); }
    createOscillator() { this.oscillators++; return Object.assign(new Source(), {type: "", frequency: param(100)}); }
    createBuffer(_c: number, length: number, rate: number) { const data = new Float32Array(length); return {duration: length / rate, getChannelData: () => data}; }
    createBufferSource() { const s = new Source(); this.sources.push(s); return s; }
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
}

const LISTENER = {x: 0, y: 2, z: 0, rightX: 1, rightZ: 0};
const frame = (nowMs: number, fx: ArkFxSound[]): ArkAudioFrame => ({nowMs, listener: LISTENER, animals: [], alarms: [], beds: [], fx});
const steps = (n: number, at: number, extra: Partial<ArkFxSound> = {}): ArkFxSound[] =>
    Array.from({length: n}, (_, i) => ({kind: "step", id: `a${i}`, at, x: 1 + i, y: 0, z: 2, size: 1.4, strength: 0.5, foot: "pad", ground: "grass", ...extra}));

test("player: no step before the tap; after it, made from noise (nothing fetched), within the cap, credited as synthesised", () => {
    const ctx = new Context();
    let fetched = 0;
    const audio = new ArkAudio({soundBase: "https://store.example", tier: "low", fetch: async () => { fetched++; throw new Error("no"); }, createContext: () => ctx as unknown as AudioContext});
    audio.step(frame(1000, steps(3, 1000)));
    assert.equal(ctx.sources.length, 0);
    assert.equal(audio.counts.fx, 0);
    assert.equal(audio.unlock(), true);
    const before = ctx.sources.length;
    audio.step(frame(1100, steps(20, 1100)));
    assert.equal(audio.counts.fx, FX_TIERS.low.voices, "the tier's cap");
    assert.equal(ctx.sources.length - before, FX_TIERS.low.voices);
    assert.equal(fetched, 0, "nothing downloaded");
    assert.deepEqual(audio.credits().at(-1), {...SYNTH_CREDIT});
    // (The steered one's own step still sounds with the cap full.)
    audio.step(frame(1110, steps(1, 1110, {id: "me", x: 14, steered: true, size: 0.3})));
    assert.equal(audio.counts.fx, FX_TIERS.low.voices + 1);
    // (Past hearing: nothing.)
    audio.step(frame(1120, steps(1, 1120, {id: "far", x: STEP_HEARD + 5})));
    assert.equal(audio.counts.fx, FX_TIERS.low.voices + 1);
    // A wolf's plunge, its paddling and its shake: a hoof-less thump-less plunge of its size, the shake's rattle.
    const oscillators = ctx.oscillators;
    audio.step(frame(1130, [{kind: "shake", id: "w", at: 1600, x: 2, y: 0.5, z: 0, size: 1.4, strength: 1}]));
    assert.ok(ctx.oscillators > oscillators, "the shake's rattle");
    audio.setOn(false);
    const off = audio.counts.fx;
    audio.step(frame(1200, steps(2, 1200)));
    assert.equal(audio.counts.fx, off, "sound off: none");
});

test("SWIM STROKES (lane CALLS, 12-05): a slosh a stroke by its weight; a duck's quiet, an insect's not heard; a deep plunge at speed; the swat's slap and swish", () => {
    const stroke = (massKg: number, family: ArkFxSound["stroke"] = "dog") => fxTone({kind: "stroke", size: 1, strength: 0.7, stroke: family, massKg});
    const tiger = stroke(200);
    const dog = stroke(25);
    const macaque = stroke(8);
    const duck = stroke(1.1, "bird");
    const beetle = stroke(0.002, "row");
    // Heavier: louder, lower, longer, a gulp under it; lighter: quick and bright.
    assert.ok(tiger.level > dog.level && dog.level > macaque.level && macaque.level > duck.level, `${tiger.level} ${dog.level} ${macaque.level} ${duck.level}`);
    assert.ok(tiger.hz < dog.hz && dog.hz < macaque.hz);
    assert.ok(tiger.decay > dog.decay && dog.decay > macaque.decay);
    assert.ok(tiger.thumpHz > 0 && dog.thumpHz === 0);
    assert.ok(duck.level < 0.06, `a duck's paddle is quiet: ${duck.level}`);
    assert.ok(beetle.level < 0.01, `an insect's rowing is not heard: ${beetle.level}`);
    assert.ok(stroke(400, "tucked").level < stroke(400, "dog").level, "a crocodile's scull is softer than a paddle of its weight");
    assert.ok(strokeMass(200) > 1.8 && strokeMass(200) < 2 && Math.abs(strokeMass(30) - 1) < 1e-9);
    assert.equal(fxHeard("stroke"), STROKE_HEARD);
    // A plunge by weight and strength: a tiger running in is deeper and longer than a macaque.
    const plunge = (massKg: number, strength: number) => fxTone({kind: "splash", size: 1, strength, massKg});
    assert.ok(plunge(200, 1).decay > plunge(8, 1).decay && plunge(200, 1).level > plunge(8, 1).level);
    assert.ok(plunge(200, 1).thumpHz > 0 && plunge(200, 0.3).thumpHz === 0);
    assert.equal(entryStrength(ENTRY_DEEP / ENTRY_FULL_SPEED, true), 1, "in deep at speed: a full plunge");
    assert.equal(entryStrength(0.3, true), 0.3);
    assert.ok(Math.abs(entryStrength(0.5, false) - 0.3) < 1e-9, "a wade in, softer");
    // The swat: a hand's sharp slap (a fast attack, a short ring, a thump of the palm), a tail's soft rising swish.
    const slap = fxTone({kind: "swat", size: 0.5, strength: 1, swat: "slap" as const});
    const swish = fxTone({kind: "swat", size: 0.5, strength: 1, swat: "swish" as const});
    assert.ok(slap.attack < 0.005 && slap.decay < 0.05 && slap.thumpHz > 0 && slap.level > 0.7);
    assert.ok(swish.attack > 0.08 && swish.endHz > swish.hz && swish.level < 0.3);
    assert.equal(swatSound("swipe"), "slap");
    assert.equal(swatSound("tail_wave"), "swish");
    assert.equal(swatSound("strike"), "snap");
    assert.equal(swatSound("shake"), null, "a skin twitch: nothing");
    // The player makes them: a tiger's stroke and a slap within hearing, the beetle's never.
    const ctx = new Context();
    const audio = new ArkAudio({soundBase: null, tier: "high", createContext: () => ctx as unknown as AudioContext});
    audio.unlock();
    const before = audio.counts.fx;
    audio.step(frame(2000, [{kind: "stroke", id: "t", at: 2000, x: 3, y: 0, z: 0, size: 2.2, strength: 0.7, stroke: "dog", massKg: 200}, {kind: "swat", id: "s", at: 2000, x: 1, y: 1, z: 0, size: 0.5, strength: 1, swat: "slap"}, {kind: "stroke", id: "b", at: 2000, x: 1, y: 0, z: 0, size: 0.01, strength: 1, stroke: "row", massKg: 0.002}]));
    assert.equal(audio.counts.fx - before, 2);
});
