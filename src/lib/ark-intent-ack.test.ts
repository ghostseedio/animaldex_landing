import assert from "node:assert/strict";
import test from "node:test";
import {ACK_KEEP_MS, ACK_LOOK_S, ACK_S, ACK_TURN_S, ackGate, ackGoal, ackPlan, ackPose, listenIntentAcks, publishIntentAck, type AckEnv, type IntentAck} from "@/ark-scene/intent-ack";

const FOX = "00000000-0000-4000-8000-0000000000f0";
const HARE = "00000000-0000-4000-8000-0000000000f1";

/** One browser: its storage and the tabs listening. */
function browser(start = 1_800_000_000_000) {
    let now = start;
    let stored: string | null = null;
    const ears = new Set<(raw: unknown) => void>();
    const env: AckEnv = {
        now: () => now,
        read: () => stored,
        write: (v) => {
            stored = v;
        },
        post: (ack) => ears.forEach((on) => on(ack)),
        subscribe: (on) => {
            ears.add(on);
            return () => ears.delete(on);
        }
    };
    return {env, advance: (ms: number) => (now += ms), stored: () => stored, ears};
}

test("intent ack: a published ack plays once in an open Ark tab, and once more in a tab opened within ACK_KEEP_MS", () => {
    const b = browser();
    const heard: IntentAck[] = [];
    const stop = listenIntentAcks((a) => heard.push(a), b.env);
    publishIntentAck({animalId: FOX, intent: "go_to_water", at: b.env.now()}, b.env);
    publishIntentAck({animalId: FOX, intent: "go_to_water", at: b.env.now()}, b.env);
    assert.deepEqual(heard.map((a) => a.intent), ["go_to_water"]);
    stop();
    assert.equal(b.ears.size, 0);
    // (Coming to the Ark a few minutes later: the kept one plays there.)
    b.advance(5 * 60_000);
    const later: IntentAck[] = [];
    listenIntentAcks((a) => later.push(a), b.env);
    assert.equal(later.length, 1);
    // (Past the keep: nothing.)
    b.advance(ACK_KEEP_MS);
    const late: IntentAck[] = [];
    listenIntentAcks((a) => late.push(a), b.env);
    assert.equal(late.length, 0);
});

test("intent ack: only physical-goal intents for a real animal id are published or heard", () => {
    const b = browser();
    const heard: IntentAck[] = [];
    listenIntentAcks((a) => heard.push(a), b.env);
    publishIntentAck({animalId: FOX, intent: "seek_mate" as never, at: b.env.now()}, b.env);
    publishIntentAck({animalId: "not-a-uuid", intent: "rest", at: b.env.now()}, b.env);
    b.env.post({animalId: HARE, intent: "hunt", at: b.env.now()} as never);
    assert.equal(heard.length, 0);
    assert.equal(b.stored(), null);
    publishIntentAck({animalId: HARE, intent: "hide", at: b.env.now()}, b.env);
    assert.deepEqual(heard, [{animalId: HARE, intent: "hide", at: b.env.now()}]);
});

test("intent ack: the switch is read only when an ack arrives, once, and off plays nothing", async () => {
    let reads = 0;
    const offGate = ackGate(async () => {
        reads++;
        return false;
    });
    assert.equal(reads, 0, "never asked while no ack has come (switch off: no request, nothing new)");
    const played: string[] = [];
    offGate({animalId: FOX, intent: "rest", at: 1}, (a) => played.push(a.intent));
    offGate({animalId: FOX, intent: "hide", at: 2}, (a) => played.push(a.intent));
    await new Promise((r) => setImmediate(r));
    assert.equal(reads, 1);
    assert.equal(played.length, 0);
    const onGate = ackGate(async () => true);
    onGate({animalId: FOX, intent: "rest", at: 1}, (a) => played.push(a.intent));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(played, ["rest"]);
    const failing = ackGate(async () => {
        throw new Error("down");
    });
    failing({animalId: FOX, intent: "rest", at: 1}, (a) => played.push(a.intent));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(played, ["rest"], "a failed read is off");
});

test("intent ack: looks up, turns to the goal, then walks toward it, and never jumps", () => {
    const from = {x: 0, z: 0, yaw: 0, length: 0.8};
    const goal = {x: 10, z: 0};
    const plan = ackPlan(from, goal, FOX);
    assert.ok(Math.abs(plan.goalYaw - Math.PI / 2) < 1e-9);
    const start = ackPose(plan, 0);
    assert.deepEqual([start.x, start.z, start.yaw, start.moving], [0, 0, 0, false]);
    const looking = ackPose(plan, ACK_LOOK_S * 0.9);
    assert.ok(looking.pitch > 0.1, "head up");
    assert.equal(looking.x, 0);
    const turned = ackPose(plan, ACK_LOOK_S + ACK_TURN_S);
    assert.ok(Math.abs(turned.yaw - Math.PI / 2) < 1e-9);
    assert.equal(turned.x, 0, "no step before it has turned");
    const walking = ackPose(plan, ACK_LOOK_S + ACK_TURN_S + 2);
    assert.ok(walking.moving && walking.x > 0.3 && Math.abs(walking.z) < 1e-9);
    const end = ackPose(plan, ACK_S);
    assert.ok(end.done && !end.moving);
    assert.ok(end.x <= plan.walkM + 1e-9 && end.x < 10);
    let prev = start;
    for (let t = 1 / 60; t <= ACK_S + 0.5; t += 1 / 60) {
        const p = ackPose(plan, t);
        assert.ok(Math.hypot(p.x - prev.x, p.z - prev.z) <= plan.speed / 60 + 1e-9, `no jump at ${t}`);
        assert.ok(Math.abs(Math.atan2(Math.sin(p.yaw - prev.yaw), Math.cos(p.yaw - prev.yaw))) < 0.06, `no snap of heading at ${t}`);
        prev = p;
    }
});

test("intent ack: a goal already reached stops short; no goal turns a quarter and walks a little; the same each time", () => {
    const near = ackPlan({x: 0, z: 0, yaw: 0, length: 1}, {x: 0, z: 0.6}, FOX);
    assert.ok(near.walkM <= 0.1 + 1e-9);
    const none = ackPlan({x: 0, z: 0, yaw: 0, length: 1}, null, FOX);
    assert.ok(Math.abs(Math.abs(none.goalYaw) - Math.PI / 2) < 1e-9);
    assert.ok(none.walkM > 0);
    assert.deepEqual(ackPlan({x: 0, z: 0, yaw: 0, length: 1}, null, FOX), none);
});

test("intent ack: the scene's goal guess (water by a ring search, else its home)", () => {
    const water = ackGoal("go_to_water", {x: 0, z: 0}, {home: {x: 5, z: 5}, water: (x) => x > 7.5});
    assert.ok(water && water.x > 7.5);
    assert.equal(ackGoal("go_to_water", {x: 0, z: 0}, {home: null, water: () => false}), null);
    assert.deepEqual(ackGoal("rest", {x: 0, z: 0}, {home: {x: 5, z: 5}, water: () => true}), {x: 5, z: 5});
    assert.equal(ackGoal("hide", {x: 0, z: 0}, {home: {x: 0.5, z: 0}, water: () => false}), null);
});
