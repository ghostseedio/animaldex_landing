/**
 * Orders, lane orders-scene (`src/ark-scene/order-beats.ts`): the herd's bunch after an alarm, and the hunter that gives
 * up. Scene only; pure functions of their inputs and a key, so every viewer draws the same.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {ABANDON_LOOK_S, ABANDON_LOOK_TURN_S, ABANDON_S, ABANDON_STOP_S, ABANDON_AWAY_TURN_S, abandonClips, abandonPose, BUNCH_S, bunchClips, bunchPlan, bunchPose, walkPace} from "@/ark-scene/order-beats";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ALARM = {x: 0, z: 0, yaw: 0.3};
const HERD = [
    {id: "z1", x: 8, z: 3, yaw: 1, length: 2.1},
    {id: "z2", x: -12, z: 5, yaw: -2, length: 2.1},
    {id: "z3", x: 4, z: -15, yaw: 0, length: 2.2},
    {id: "z4", x: 20, z: 20, yaw: 3, length: 2.0},
    {id: "z5", x: -6, z: -6, yaw: 0.5, length: 2.1}
];

test("bunch: deterministic, one slot each, a tight ring round the group's middle", () => {
    const a = bunchPlan(ALARM, HERD, "order:812");
    assert.deepEqual(a, bunchPlan(ALARM, HERD, "order:812"));
    assert.notDeepEqual(a.map((m) => m.to), bunchPlan(ALARM, HERD, "order:813").map((m) => m.to), "another key, its own jitter");
    assert.deepEqual(a.map((m) => m.id).sort(), HERD.map((m) => m.id).sort());
    const all = [ALARM, ...HERD];
    const cx = all.reduce((s, p) => s + p.x, 0) / all.length;
    const cz = all.reduce((s, p) => s + p.z, 0) / all.length;
    for (const m of a) {
        const r = Math.hypot(m.to.x - cx, m.to.z - cz);
        assert.ok(r > 2 && r < 4.5, `${m.id} on the ring (${r.toFixed(2)} m)`);
    }
    // (Neighbours 1.2-1.6 body lengths apart, give or take the jitter; none on top of another.)
    for (let i = 0; i < a.length; i++)
        for (let j = i + 1; j < a.length; j++) assert.ok(Math.hypot(a[i].to.x - a[j].to.x, a[i].to.z - a[j].to.z) > 1.5, `${a[i].id} and ${a[j].id} apart`);
    assert.deepEqual(bunchPlan(ALARM, [], "k"), []);
});

test("bunch: they walk in with no jump at 30 fps, then all stand facing OUT from the middle; done at BUNCH_S", () => {
    const plan = bunchPlan(ALARM, HERD, "order:812");
    const all = [ALARM, ...HERD];
    const cx = all.reduce((s, p) => s + p.x, 0) / all.length;
    const cz = all.reduce((s, p) => s + p.z, 0) / all.length;
    for (const m of plan) {
        let last = bunchPose(m, 0);
        assert.ok(Math.hypot(last.x - m.from.x, last.z - m.from.z) < 1e-9, "starts where it is drawn");
        assert.ok(Math.abs(wrap(last.yaw - m.from.yaw)) < 1e-9, "and as it faces");
        const top = (1.5 * Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z)) / m.moveS;
        for (let t = 1 / 30; t <= BUNCH_S + 0.5; t += 1 / 30) {
            const p = bunchPose(m, t);
            assert.ok(Math.hypot(p.x - last.x, p.z - last.z) <= top / 30 + 1e-6, `${m.id}: no jump at ${t.toFixed(2)} s`);
            assert.ok(Math.abs(wrap(p.yaw - last.yaw)) < 0.25, `${m.id}: no snap turn at ${t.toFixed(2)} s`);
            last = p;
        }
        const hold = bunchPose(m, m.moveS + 2);
        const out = Math.atan2(hold.x - cx, hold.z - cz);
        assert.ok(Math.abs(wrap(hold.yaw - out)) < 0.4, `${m.id} faces out (${wrap(hold.yaw - out).toFixed(2)})`);
        assert.equal(hold.moving, false);
        assert.deepEqual(bunchClips(m, m.moveS + 2), ["alert", "scan", "look"]);
        assert.equal(bunchClips(m, 0.5), null, "its gait while it walks in");
        assert.equal(bunchPose(m, BUNCH_S - 0.01).done, false);
        assert.equal(bunchPose(m, BUNCH_S).done, true);
    }
});

test("bunch: a page that comes late starts the walk where it draws them, and ends at the same moment", () => {
    const late = bunchPlan(ALARM, HERD, "order:812", 5);
    for (const m of late) {
        assert.equal(m.startS, 5);
        const p = bunchPose(m, 5);
        assert.ok(Math.hypot(p.x - m.from.x, p.z - m.from.z) < 1e-9, "no jump on arrival");
        assert.equal(bunchPose(m, BUNCH_S).done, true);
    }
});

test("abandon: the hunter stops, looks at the group, turns away from it and walks off, never faster than a walk", () => {
    const from = {x: 10, z: 0, yaw: Math.PI, speed: 6};
    const group = {x: -20, z: 4};
    const walk = walkPace(2.05);
    const a = (t: number) => abandonPose(from, group, t, "hunt_abandoned:77", walk);
    // (Deterministic.)
    for (const t of [0, 0.5, 2, 4, 6, 12, 20]) assert.deepEqual(a(t), abandonPose(from, group, t, "hunt_abandoned:77", walk));
    const stop = a(ABANDON_STOP_S);
    const tLook = ABANDON_STOP_S + ABANDON_LOOK_TURN_S + ABANDON_LOOK_S / 2;
    const look = a(tLook);
    assert.ok(Math.abs(wrap(look.yaw - Math.atan2(group.x - stop.x, group.z - stop.z))) < 1e-6, "it looks at the group");
    assert.ok(Math.hypot(look.x - stop.x, look.z - stop.z) < 1e-9, "standing while it looks");
    assert.deepEqual(abandonClips(tLook), ["scan", "alert", "look"]);
    const end = a(ABANDON_S);
    assert.equal(end.done, true);
    assert.ok(Math.hypot(end.x - group.x, end.z - group.z) > Math.hypot(stop.x - group.x, stop.z - group.z) + 6, "walked away from the group");
    let last = a(0);
    for (let t = 1 / 30; t <= ABANDON_S; t += 1 / 30) {
        const p = a(t);
        const v = Math.hypot(p.x - last.x, p.z - last.z) * 30;
        if (t > ABANDON_STOP_S + 1 / 30) assert.ok(v <= walk + 1e-6, `at most a walk after the stop (${v.toFixed(2)} at ${t.toFixed(2)})`);
        else assert.ok(v <= from.speed + 1e-6, "coasting, never faster than it was");
        assert.ok(Math.abs(wrap(p.yaw - last.yaw)) < 0.25, `no snap turn at ${t.toFixed(2)}`);
        last = p;
    }
    // (No group known: it stops, looks ahead, turns round and walks off.)
    const alone = abandonPose({x: 0, z: 0, yaw: 0, speed: 0}, null, ABANDON_S, "k", 1);
    assert.ok(Math.hypot(alone.x, alone.z) > 5 && alone.z < 0, "away, behind where it faced");
    assert.ok(ABANDON_AWAY_TURN_S > 0);
});
