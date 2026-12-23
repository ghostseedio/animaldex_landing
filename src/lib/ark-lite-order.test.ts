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
    for (let i = 1; i <= 8; i++) now = track(order, pose({yaw: Math.atan2(Math.sin(i), Math.cos(i)), y: 1.2}), 1100 + i * 250);
    assert.ok(Math.abs(now.turn - 8) < 1e-9);
    assert.equal(now.gait, "walk");
    assert.ok(Math.abs(now.up - 0.2) < 1e-9);
    assert.equal(track(order, pose({speed: 2}), 4000).gait, "run");
    // A new order starts from nothing.
    const next = track({...order, id: "8"}, pose({yaw: 2, y: 3}), 5000);
    assert.equal(next.turn, 0);
    assert.equal(next.up, 0);
});

test("Lite's standing stage: there already, idling (asleep: asleep), no way in", () => {
    const clips = {idle: {seconds: 4}, sleep: {seconds: 6}};
    const input = {clips, flies: false, swims: false, style: null, metres: 0.5, height: 0.5, out: 3, asleep: false};
    const plan = liteStanding(input);
    assert.deepEqual(plan.pose(2), {left: 0, up: 0, pace: 0, come: 0, plays: [{name: "idle", phase: 0.5, weight: 1}]});
    assert.equal(liteStanding({...input, asleep: true}).pose(0).plays[0].name, "sleep");
});
