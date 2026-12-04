/**
 * PERF 12-04 r3 (the owner: "splashing effects ... when animals go from land to water, like wolf running into the
 * water"): an animal on its feet going from dry ground into water makes a splash sized by its body and its speed, swims
 * on with a wake, and coming out leaves drips; a furry quadruped shakes itself off a moment later.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {SHAKE_AFTER, signRings, splashPuff, trackSurface, type SignEvent, type SurfaceSample} from "@/ark-scene/surface-signs";

const T = 1_000_000;
// A wolf 1.2 m long, 0.8 m tall: on the bank (ground 0.1 over the water at 0), then in the water to its chest.
const bank = (x: number): SurfaceSample => ({x, z: 0, yaw: Math.PI / 2, top: 0.9, bottom: 0.1, surface: 0.1, length: 1.2, breathes: false, dry: true, walker: true, shakes: true});
const water = (x: number): SurfaceSample => ({x, z: 0, yaw: Math.PI / 2, top: 0.35, bottom: -0.45, surface: 0, length: 1.2, breathes: false, dry: false, walker: true, shakes: true});

function run(samples: SurfaceSample[], dt: number) {
    let track = null as ReturnType<typeof trackSurface>["track"] | null;
    const events: SignEvent[] = [];
    const wakes: number[] = [];
    samples.forEach((sample, i) => {
        const step = trackSurface(track, sample, T + i * dt);
        track = step.track;
        if (step.event) events.push(step.event);
        wakes.push(step.wake);
    });
    return {events, wakes};
}

test("into the water on its feet: one splash, bigger at a run than at a walk; a wake as it swims on", () => {
    const walkIn = run([...Array.from({length: 10}, (_, i) => bank(i * 0.05)), ...Array.from({length: 20}, (_, i) => water(0.5 + i * 0.05))], 1 / 30);
    const runIn = run([...Array.from({length: 10}, (_, i) => bank(i * 0.25)), ...Array.from({length: 20}, (_, i) => water(2.5 + i * 0.25))], 1 / 30);
    for (const {events} of [walkIn, runIn]) assert.deepEqual(events.map((e) => e.kind), ["enter"]);
    const walk = walkIn.events[0];
    const fast = runIn.events[0];
    assert.ok(fast.strength! > walk.strength! + 0.3, `a run in splashes harder: ${walk.strength} -> ${fast.strength}`);
    const puff = (e: SignEvent) => splashPuff(e, 0.3)!;
    assert.ok(puff(fast).size > puff(walk).size && puff(fast).rise > puff(walk).rise);
    assert.equal(signRings(fast, 0.5).length, 2);
    // (Swimming on at the top: a wake; walking on the bank: none.)
    assert.ok(runIn.wakes.at(-1)! > 0.5);
    assert.equal(runIn.wakes[5], 0);
});

test("out onto dry ground: drips, and a furry quadruped's shake-off a moment later; none for one that does not shake", () => {
    const out = run([...Array.from({length: 10}, (_, i) => water(i * 0.05)), ...Array.from({length: 10}, (_, i) => bank(0.5 + i * 0.05))], 1 / 30);
    assert.deepEqual(out.events.map((e) => e.kind), ["leave"]);
    assert.equal(out.events[0].shakes, true);
    assert.equal(signRings(out.events[0], 0.4).length, 1);
    assert.equal(splashPuff(out.events[0], 0.4), null, "the drips are rings, not a spray");
    const shake: SignEvent = {kind: "shake", x: 0, z: 0, surface: 0.5, size: 1.2, start: T + SHAKE_AFTER, blow: false};
    assert.equal(splashPuff(shake, -0.1), null);
    assert.ok(splashPuff(shake, 0.2)!.alpha > 0.1);
    const elephant = run([...Array.from({length: 10}, (_, i) => ({...water(i * 0.05), shakes: false})), ...Array.from({length: 10}, (_, i) => ({...bank(0.5 + i * 0.05), shakes: false}))], 1 / 30);
    assert.equal(elephant.events[0].shakes, undefined);
});

test("walking along the bank, or a flyer over the water: no splash", () => {
    assert.deepEqual(run(Array.from({length: 40}, (_, i) => bank(i * 0.1)), 1 / 30).events, []);
    const flyer = run([...Array.from({length: 10}, (_, i) => ({...bank(i * 0.1), walker: false})), ...Array.from({length: 10}, (_, i) => ({...water(1 + i * 0.1), walker: false}))], 1 / 30);
    assert.ok(!flyer.events.some((e) => e.kind === "enter" || e.kind === "leave"));
});
