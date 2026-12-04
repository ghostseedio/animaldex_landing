import assert from "node:assert/strict";
import test from "node:test";
import {mealStage, preyFleeStyle, type ActBody} from "@/ark-scene/acts";
import {airPaces} from "@/ark-scene/behaviour-schedule";
import {BURST_FLYERS, burstEndurance, burstFlyer} from "@/ark-scene/burst-flyers";
import {escapePose, escapeScript, flushFlight, type EscapeChase} from "@/ark-scene/live-escapes";
import {flightSpec} from "@/ark-scene/locomotion/flight";
import {roostFlightClip} from "@/ark-scene/rig-player";
import {abilitiesOf} from "@/ark-control/species";

// Lane TURKEY (coordinator 70, 2026-12-04): a wild turkey runs first and bursts up only when the hunter closes, flies
// short flights at 40 mph, climbs steeply into its roost and glides down off it; a farm's keeps its field.

const turkey = BURST_FLYERS["wild-turkey"];
const body = (x: number, z: number, length: number, speedStat: number): ActBody => ({x, z, base: 0, yaw: 0, length, height: length * 0.6, speedStat});

test("a wild turkey flushes; a kept one, and every other kind, flees as before", () => {
    assert.ok(burstFlyer("wild-turkey"));
    assert.equal(burstFlyer("wild-turkey", true), null);
    assert.equal(burstFlyer("domestic-turkey"), null);
    assert.equal(preyFleeStyle({preySlug: "wild-turkey", preyPlan: "walking_bird", preyWater: false, preyFlies: false, flush: true}), "flush");
    assert.equal(preyFleeStyle({preySlug: "wild-turkey", preyPlan: "walking_bird", preyWater: false, preyFlies: false}), "run");
    assert.equal(preyFleeStyle({preySlug: "wild-turkey", preyPlan: "walking_bird", preyWater: true, preyFlies: false, flush: true}), "swim");
});

test("its flush: off at 2.32 m/s, up steeply, to its 40 mph burst, down again about a hundred metres on", () => {
    assert.equal(flushFlight(turkey, 0.1).state, "takeoff");
    assert.ok(flushFlight(turkey, 0.1).speed < 3);
    assert.ok(flushFlight(turkey, 1).rise > 2, "a steep climb");
    assert.equal(flushFlight(turkey, 5).speed, 17.9);
    assert.equal(flushFlight(turkey, 9.5).state, "scan");
    let along = 0;
    for (let t = 0; t < 9; t += 0.01) along += flushFlight(turkey, t).speed * 0.01;
    assert.ok(along > 91 && along < 402, `${along.toFixed(0)} m: 100 yards to a quarter mile`);
});

test("a coyote's miss on a wild turkey: it runs, flies up at the lunge, and comes down far off", () => {
    const coyote = body(0, 0, 1.1, 70);
    const prey = body(0, 16, 1.1, 54);
    const script = escapeScript({kind: "glide", flee: "flush", predator: coyote, prey, seed: "turkey#1", ground: () => 0, exact: true, burst: turkey} satisfies EscapeChase);
    assert.equal(script.flushed, true);
    assert.ok(script.closest >= script.gap);
    const states: string[] = [];
    let top = 0;
    for (let s = 0; s < script.seconds; s += 1 / 30) {
        const q = escapePose(script, "prey", s);
        top = Math.max(top, q.base);
        if (states[states.length - 1] !== q.state) states.push(q.state!);
    }
    assert.ok(states.indexOf("run") >= 0 && states.indexOf("run") < states.indexOf("takeoff"), states.join(" "));
    assert.ok(states.includes("fly") && states.includes("land"), states.join(" "));
    assert.ok(top > 4, `up to ${top.toFixed(1)} m`);
    const end = escapePose(script, "prey", script.seconds);
    assert.ok(end.base < 0.05, "down on the ground at the end");
    assert.ok(Math.hypot(end.x - prey.x, end.z - prey.z) > 80, "well away");
    // (As a plain runner it stays on the ground.)
    const ran = escapeScript({kind: "glide", flee: "run", predator: coyote, prey, seed: "turkey#1", ground: () => 0, exact: true});
    for (let s = 0; s < ran.seconds; s += 0.25) assert.equal(escapePose(ran, "prey", s).base, 0);
});

test("its climb off the ground is steep (55°) and its glide down off the roost 30°", () => {
    const p = airPaces({slug: "wild-turkey"}, 1.125);
    assert.equal(Math.round((p.climb * 180) / Math.PI), 55);
    assert.equal(Math.round((p.descent * 180) / Math.PI), 30);
    // (Another galliform keeps its family's.)
    assert.ok(airPaces({slug: "common-pheasant"}, 0.7).climb < (50 * Math.PI) / 180);
});

test("it flap-glides at about 5 Hz, so its take-off (x1.35) beats near the measured 7.6 Hz", () => {
    const spec = flightSpec("wild-turkey", 1.125)!;
    assert.equal(spec.style, "flap_glide");
    assert.ok(spec.trueHz > 4.8 && spec.trueHz < 5.2, `${spec.trueHz}`);
    assert.ok(spec.trueHz * 1.35 > 6.5 && spec.trueHz * 1.35 < 7.7);
    assert.ok(spec.glideShare > 0.3);
});

test("the roost clips play on a steep leg up or down that lasts about the clip; a long flight keeps its flap", () => {
    const has = (name: string) => (name === "fly_up" ? {seconds: 3.2} : name === "fly_down" ? {seconds: 4} : null);
    assert.equal(roostFlightClip(0, 10, 3.5, has), "fly_up");
    assert.equal(roostFlightClip(12, 0.2, 4.6, has), "fly_down");
    assert.equal(roostFlightClip(12, 0.2, 30, has), null);
    assert.equal(roostFlightClip(0, 1, 2, has), null);
    assert.equal(roostFlightClip(0, 10, 3.5, () => null), null);
});

test("steered, it flies a quarter mile at most (22 s at 40 mph)", () => {
    assert.ok(Math.abs(burstEndurance(turkey) - 402 / 17.9) < 1e-9);
    assert.equal(abilitiesOf("wild-turkey").airMost, burstEndurance(turkey));
    assert.equal(abilitiesOf("golden-eagle").airMost ?? null, null);
});

test("a meal of a wild turkey: it runs, and the hunter takes it as it lifts off", () => {
    const stage = mealStage("glide", body(0, 0, 1.1, 70), body(0, 14, 1.1, 54), {seed: "turkey-meal", flee: "flush"});
    const states: string[] = [];
    let lifted = 0;
    let ran = -Infinity;
    for (let t = 0; t < stage.seconds; t += 1 / 30) {
        const q = stage.prey(t);
        if (!q) continue;
        // (Over the island's own ground where it ran: its lift off it at the take-off.)
        if (q.state === "run") ran = q.base;
        if (q.state === "takeoff") lifted = Math.max(lifted, q.base - ran);
        if (q.state && states[states.length - 1] !== q.state) states.push(q.state);
    }
    assert.ok(states.includes("run") && states.includes("takeoff"), states.join(" "));
    assert.ok(states.indexOf("run") < states.indexOf("takeoff"));
    assert.ok(lifted > 0.2 && lifted < 1.2, `lifted ${lifted.toFixed(2)} m`);
});
