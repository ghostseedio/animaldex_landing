import assert from "node:assert/strict";
import {test} from "node:test";
import {liteStanding} from "@/ark-scene/lite/arrival-plan";
import {liteOrderTrack} from "@/ark-scene/lite/order-watch";

const pose = (over: Partial<Parameters<ReturnType<typeof liteOrderTrack>>[1]> = {}) => ({x: 0, y: 1, z: 0, yaw: 0, speed: 0, ...over});

test("Lite's order: its act's clips; its legs go while it turns or walks; its turn and rise from where it began", () => {
    const track = liteOrderTrack("domestic-cat", 0.5);
    const order = {id: "7", beat: "acts" as const, act: "stretch_yawn", at: 1000};
    const first = track(order, pose(), 1100);
    assert.equal(first.gait, null);
    assert.equal(first.clips?.[0], "stretch");
    // Turned past the wrap, a little at a time: counted all the way round, and it steps.
    let now = first;
    for (let i = 1; i <= 8; i++) now = track(order, pose({yaw: Math.atan2(Math.sin(i), Math.cos(i)), y: 1.2, mode: "ground", clip: "leap"}), 1100 + i * 250);
    assert.ok(Math.abs(now.turn - 8) < 1e-9);
    assert.equal(now.gait, "walk");
    assert.ok(Math.abs(now.up - 0.2) < 1e-9);
    assert.equal(track(order, pose({speed: 2}), 4000).gait, "run");
    // A new order starts from nothing.
    const next = track({...order, id: "8"}, pose({yaw: 2, y: 3}), 5000);
    assert.equal(next.turn, 0);
    assert.equal(next.up, 0);
});

test("Lite's order: a walk down a hill never sinks into the stage; a jump rises from where it took off", () => {
    const track = liteOrderTrack("red-fox", 0.7);
    const order = {id: "187", beat: "walk" as const, act: "explore", at: 0};
    const walk = {mode: "ground", clip: "walk", speed: 0.6};
    track(order, pose({...walk, y: 40}), 0);
    // Four metres down a slope, then standing at its foot: its feet stay on the stage's ground.
    for (let i = 1; i <= 40; i++) assert.equal(track(order, pose({...walk, y: 40 - i / 10}), i * 250).up, 0);
    assert.equal(track(order, pose({mode: "ground", clip: "idle", y: 36}), 11_000).up, 0);
    // A jump from there, landing 0.3 m higher: up with it, then down onto the ground, no snap.
    assert.ok(Math.abs(track(order, pose({mode: "ground", clip: "leap", y: 36.5}), 11_100).up - 0.5) < 1e-9);
    const landed = track(order, pose({mode: "ground", clip: "idle", y: 36.3}), 11_116).up;
    assert.ok(landed > 0.35 && landed < 0.5);
    assert.equal(track(order, pose({mode: "ground", clip: "idle", y: 36.3}), 11_300).up, 0);
    // A bird taking off rises; a swimmer going down goes down.
    assert.ok(Math.abs(track({...order, id: "188"}, pose({mode: "ground", y: 5}), 12_000).up) < 1e-9);
    assert.ok(Math.abs(track({...order, id: "188"}, pose({mode: "air", clip: "flap", y: 7}), 12_250).up - 2) < 1e-9);
    track({...order, id: "189"}, pose({mode: "swim", clip: "swim", y: -2}), 13_000);
    // (Its depth when the order began is where it is drawn.)
    assert.equal(track({...order, id: "190"}, pose({mode: "swim", clip: "swim", y: -2}), 13_000).up, 0);
    assert.equal(track({...order, id: "190"}, pose({mode: "swim", clip: "dive", y: -3}), 13_250).up, -1);
});

test("Lite's standing stage: there already, idling (asleep: asleep), no way in", () => {
    const clips = {idle: {seconds: 4}, sleep: {seconds: 6}};
    const input = {clips, flies: false, swims: false, style: null, metres: 0.5, height: 0.5, out: 3, asleep: false};
    const plan = liteStanding(input);
    assert.deepEqual(plan.pose(2), {left: 0, up: 0, pace: 0, come: 0, plays: [{name: "idle", phase: 0.5, weight: 1}]});
    assert.equal(liteStanding({...input, asleep: true}).pose(0).plays[0].name, "sleep");
});
