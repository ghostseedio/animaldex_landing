import assert from "node:assert/strict";
import test from "node:test";
import {flagOnce, GIVE_UP_FRESH_MS, GIVE_UP_LOOK_S, GIVE_UP_LOOK_YAW, GIVE_UP_S, GIVE_UP_SLOW_S, giveUpPose, intentVoidsFrom} from "@/ark-scene/intent-giveup";
import {readIntentAutopilotFlag} from "@/ark-scene/intent-ack";
import {ArkLive} from "@/ark-scene/live/controller";

const FOX = "00000000-0000-4000-8000-0000000000f0";
const HARE = "00000000-0000-4000-8000-0000000000f1";
const NOW = Date.parse("2026-12-13T03:00:00Z");
const at = (agoMs: number) => new Date(NOW - agoMs).toISOString();

const angle = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test("give-up: starts exactly where it is drawn, coasts to a stop never faster than it went, and never jumps", () => {
    const from = {x: 12, z: -4, yaw: 0.6, speed: 1.4};
    const first = giveUpPose(from, 0, FOX);
    assert.equal(first.x, from.x);
    assert.equal(first.z, from.z);
    assert.ok(angle(first.yaw, from.yaw) < 1e-9);
    const dt = 1 / 60;
    let prev = first;
    let lastSpeed = Infinity;
    for (let t = dt; t <= GIVE_UP_S + 1; t += dt) {
        const p = giveUpPose(from, t, FOX);
        const step = Math.hypot(p.x - prev.x, p.z - prev.z);
        const speed = step / dt;
        assert.ok(speed <= from.speed + 1e-6, `never faster than it went (t ${t.toFixed(2)}: ${speed})`);
        assert.ok(speed <= lastSpeed + 1e-6, "slowing, never speeding up");
        assert.ok(angle(p.yaw, prev.yaw) < 0.05, `no yaw jump at t ${t.toFixed(2)}`);
        assert.ok(Math.abs(p.pitch - prev.pitch) < 0.01, "no pitch jump");
        lastSpeed = speed;
        prev = p;
    }
    // (The coast is v·SLOW_S/2 along its heading, and then it stands.)
    const stopped = giveUpPose(from, GIVE_UP_SLOW_S, FOX);
    const coast = Math.hypot(stopped.x - from.x, stopped.z - from.z);
    assert.ok(Math.abs(coast - (from.speed * GIVE_UP_SLOW_S) / 2) < 1e-9);
    const later = giveUpPose(from, GIVE_UP_S + 5, FOX);
    assert.equal(later.x, stopped.x);
    assert.equal(later.z, stopped.z);
    assert.equal(later.moving, false);
    assert.equal(later.settled, true);
    assert.equal(giveUpPose(from, GIVE_UP_S - 0.01, FOX).settled, false);
});

test("give-up: looks round both ways, back to ahead, then settles head down; a stander does not move; the same each time", () => {
    const from = {x: 0, z: 0, yaw: 0, speed: 0};
    let left = 0;
    let right = 0;
    for (let t = GIVE_UP_SLOW_S; t <= GIVE_UP_SLOW_S + GIVE_UP_LOOK_S; t += 0.02) {
        const p = giveUpPose(from, t, HARE);
        assert.equal(p.x, 0);
        assert.equal(p.z, 0);
        assert.equal(p.moving, false);
        const yaw = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw));
        left = Math.min(left, yaw);
        right = Math.max(right, yaw);
        assert.ok(Math.abs(yaw) <= GIVE_UP_LOOK_YAW + 1e-9);
    }
    assert.ok(left < -0.2 && right > 0.2, `looked both ways (${left}, ${right})`);
    const end = giveUpPose(from, GIVE_UP_S, HARE);
    assert.ok(angle(end.yaw, 0) < 1e-9, "faces ahead again");
    assert.ok(end.pitch < -0.1, "head lowered as it settles");
    assert.deepEqual(giveUpPose(from, 2.3, HARE), giveUpPose(from, 2.3, HARE));
});

test("give-up: voids read from the event rows (either animal field, nested or flat payload), physical goals only, fresh only", () => {
    const rows = [
        {id: 1, kind: "intent_void", at: at(5_000), animal_id: FOX, payload: {intent: "go_to_water", intent_id: "i1", reason: "no_path"}},
        {id: 2, kind: "intent_void", at: at(5_000), animal: {id: HARE}, intent: "hide", intent_id: "i2"},
        {id: 3, kind: "intent_void", at: at(5_000), animal_id: FOX, payload: {intent: "hunt"}},
        {id: 4, kind: "intent_void", at: at(5_000), animal_id: "not-a-uuid", payload: {intent: "rest"}},
        {id: 5, kind: "intent_followed", at: at(5_000), animal_id: FOX, payload: {intent: "rest"}},
        {id: 6, kind: "intent_void", at: at(GIVE_UP_FRESH_MS + 1_000), animal_id: HARE, payload: {intent: "rest"}},
        {id: 7, kind: "intent_void", animal_id: HARE, payload: {intent: "rest"}},
        null,
        "junk"
    ];
    assert.deepEqual(intentVoidsFrom(rows, NOW), [
        {id: "1", animalId: FOX, intent: "go_to_water"},
        {id: "2", animalId: HARE, intent: "hide"}
    ]);
    // (No clock: every void, old or undated.)
    assert.deepEqual(intentVoidsFrom(rows).map((v) => v.id), ["1", "2", "6", "7"]);
});

test("give-up: the switch is read only when asked, once; a failed read is off", async () => {
    let reads = 0;
    const gate = flagOnce(async () => {
        reads++;
        return true;
    });
    assert.equal(reads, 0, "nothing read until a void arrives");
    assert.equal(await gate(), true);
    assert.equal(await gate(), true);
    assert.equal(reads, 1);
    const broken = flagOnce(() => Promise.reject(new Error("offline")));
    assert.equal(await broken(), false);

    const answer = (body: unknown, ok = true) => (async () => ({ok, json: async () => body})) as unknown as typeof fetch;
    assert.equal(await readIntentAutopilotFlag(answer({flags: {ark_intent_autopilot: true}})), true);
    assert.equal(await readIntentAutopilotFlag(answer({flags: {ark_intent_autopilot: false}})), false);
    assert.equal(await readIntentAutopilotFlag(answer({flags: {}})), false);
    assert.equal(await readIntentAutopilotFlag(answer(null, false)), false);
    assert.equal(await readIntentAutopilotFlag((async () => Promise.reject(new Error("down"))) as unknown as typeof fetch), false);
});

/** The log's row keeper alone (no DOM): its `keepRows` with the page's options. */
function keeper(options: Record<string, unknown>) {
    const proto = ArkLive.prototype as unknown as Record<string, (...args: unknown[]) => void>;
    const self = {recentRows: [] as unknown[], said: new Set<string>(), options: {seenClock: {epochMs: () => NOW}, ...options}, intentVoids: proto.intentVoids};
    return {self, keep: (raw: unknown) => proto.keepRows.call(self, raw)};
}

test("give-up: the log hands each fresh void on once; without the page's hook the rows are not looked at", () => {
    const seen: string[][] = [];
    const {self, keep} = keeper({onIntentVoids: (voids: Array<{id: string; animalId: string}>) => seen.push(voids.map((v) => `${v.id}:${v.animalId}`))});
    const page = {events: [{id: 9, kind: "intent_void", at: at(1_000), animal_id: FOX, payload: {intent: "rest"}}, {id: 10, kind: "meal", at: at(1_000)}]};
    keep(page);
    keep(page);
    keep({events: [{id: 11, kind: "intent_void", at: at(500), animal_id: HARE, payload: {intent: "join_group"}}]});
    assert.deepEqual(seen, [[`9:${FOX}`], [`11:${HARE}`]]);
    assert.equal(self.recentRows.length, 5, "the rows are kept as before (the page read twice, then one more)");

    // (Switch-off identity: no hook, so `said` gains nothing and the kept rows are as before.)
    const plain = keeper({});
    plain.keep(page);
    assert.equal(plain.self.said.size, 0);
    assert.equal(plain.self.recentRows.length, 2);
});
