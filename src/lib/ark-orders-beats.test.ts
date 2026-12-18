/**
 * Orders, lane orders-scene (`src/ark-scene/order-beats.ts`): the herd's bunch after an alarm, and the hunter that gives
 * up. Scene only; pure functions of their inputs and a key, so every viewer draws the same.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {ABANDON_GLANCE_S, ABANDON_LOOK_S, ABANDON_LOOK_TURN_S, ABANDON_PACE, ABANDON_S, ABANDON_STOP_S, ABANDON_AWAY_TURN_S, ABANDON_WALK1_S, abandonClips, abandonPose, BUNCH_FREEZE_S, bunchRing, BUNCH_RELAX_S, BUNCH_S, bunchClips, bunchPlan, bunchPose, ringRadius, walkPace} from "@/ark-scene/order-beats";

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
    const {x: cx, z: cz} = bunchRing(ALARM, HERD, "order:812");
    const ring = ringRadius(HERD.length + 1, 2.1);
    assert.ok(Math.abs(Math.hypot(ALARM.x - cx, ALARM.z - cz) - ring) < 1e-9, "the caller holds its place on the ring: they gather to it");
    assert.ok(ring < 2.5, `tight: rumps in, heads out (${ring.toFixed(2)} m for six zebras)`);
    for (const m of a) {
        const r = Math.hypot(m.to.x - cx, m.to.z - cz);
        assert.ok(r > ring * 0.9 && r < ring * 1.1, `${m.id} on the ring (${r.toFixed(2)} m)`);
    }
    // (Neighbours 1.2-1.6 body lengths apart, give or take the jitter; none on top of another.)
    for (let i = 0; i < a.length; i++)
        for (let j = i + 1; j < a.length; j++) assert.ok(Math.hypot(a[i].to.x - a[j].to.x, a[i].to.z - a[j].to.z) > 1.5, `${a[i].id} and ${a[j].id} apart`);
    assert.deepEqual(bunchPlan(ALARM, [], "k"), []);
});

test("bunch: they walk in with no jump at 30 fps, then all stand facing OUT from the middle; done at BUNCH_S", () => {
    const plan = bunchPlan(ALARM, HERD, "order:812");
    const {x: cx, z: cz} = bunchRing(ALARM, HERD, "order:812");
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
        assert.deepEqual(bunchClips(m, m.moveS + 2), ["alert", "idle"], "frozen alert");
        const go = m.reactS + BUNCH_FREEZE_S;
        assert.equal(bunchClips(m, go + m.moveS / 2), null, "its gait while it trots in");
        assert.deepEqual(bunchClips(m, BUNCH_S - 1), ["idle"], "relaxing");
        assert.ok(hold.head && hold.head.pitch > 0.2 && hold.head.weight === 1, "head up while it stands");
        assert.ok(Math.abs(wrap(bunchPose(m, m.moveS + 2.7).yaw - hold.yaw)) < 1e-9, "the body still; its head sweeps");
        assert.ok(bunchPose(m, BUNCH_S - 0.05).head!.weight < 0.05, "head down again by the end");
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

test("bunch: each hears it a seeded moment apart, head snaps up and freezes, then trots in; the young in the middle", () => {
    const herd = [...HERD, {id: "foal1", x: 6, z: 9, yaw: 0, length: 1.1, young: true}, {id: "foal2", x: -3, z: 2, yaw: 2, length: 1.0, young: true}];
    const plan = bunchPlan(ALARM, herd, "order:812");
    assert.deepEqual(plan, bunchPlan(ALARM, herd, "order:812"), "deterministic");
    const reacts = plan.map((m) => m.reactS);
    assert.ok(new Set(reacts.map((r) => r.toFixed(3))).size > 3 && Math.max(...reacts) <= 0.6, "a ripple through the herd, within 0.6 s");
    const {x: cx, z: cz} = bunchRing(ALARM, herd, "order:812");
    const ringR = Math.min(...plan.filter((m) => !m.young).map((m) => Math.hypot(m.to.x - cx, m.to.z - cz)));
    for (const m of plan.filter((m) => m.young)) assert.ok(Math.hypot(m.to.x - cx, m.to.z - cz) < ringR * 0.5, `${m.id} inside the ring`);
    for (const m of plan) {
        const p0 = bunchPose(m, m.reactS + 0.2);
        assert.ok(Math.hypot(p0.x - m.from.x, p0.z - m.from.z) < 1e-9, "frozen where it stood");
        assert.ok(p0.head && p0.head.pitch >= 0.2, "head snapped up");
        if (m.reactS > 0.01) assert.equal(bunchPose(m, m.reactS - 0.01).head ?? null, null, "not before it hears");
        // (A brisk trot in: faster than its walk.)
        const d = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
        if (d > 6) assert.ok(d / m.moveS > walkPace(2.1) * 1.5, `${m.id} trots in`);
    }
});

test("bunch: with a known danger a kind that faces it faces it; any other faces out", () => {
    const threat = {x: 30, z: -10};
    const out = bunchPlan(ALARM, HERD, "order:9", 0, {threat, facesThreat: false});
    const face = bunchPlan(ALARM, HERD, "order:9", 0, {threat, facesThreat: true});
    const {x: cx, z: cz} = bunchRing(ALARM, HERD, "order:812");
    for (const m of out) assert.ok(Math.abs(wrap(m.faceYaw - Math.atan2(m.to.x - cx, m.to.z - cz))) < 1e-9, "out from the middle");
    for (const m of face) assert.ok(Math.abs(wrap(m.faceYaw - Math.atan2(threat.x - m.to.x, threat.z - m.to.z))) < 1e-9, "at the danger");
    assert.deepEqual(out.map((m) => m.to), face.map((m) => m.to), "the same places");
    assert.ok(BUNCH_RELAX_S < BUNCH_S);
});

test("abandon: the hunter stops, stares at the group, turns away and walks off unhurried, glancing back once", () => {
    const from = {x: 10, z: 0, yaw: Math.PI, speed: 6};
    const group = {x: -20, z: 4};
    const walk = walkPace(2.05);
    const a = (t: number) => abandonPose(from, group, t, "hunt_abandoned:77", walk);
    // (Deterministic.)
    for (const t of [0, 0.5, 2, 4, 6, 12, 20]) assert.deepEqual(a(t), abandonPose(from, group, t, "hunt_abandoned:77", walk));
    const stop = a(ABANDON_STOP_S);
    const t2 = ABANDON_STOP_S + ABANDON_LOOK_TURN_S;
    assert.ok(ABANDON_LOOK_S >= 2.5, "a long stare");
    for (const tLook of [t2 + 0.1, t2 + ABANDON_LOOK_S / 2, t2 + ABANDON_LOOK_S - 0.1]) {
        const look = a(tLook);
        assert.ok(Math.abs(wrap(look.yaw - Math.atan2(group.x - stop.x, group.z - stop.z))) < 1e-6, "it faces the group");
        assert.ok(Math.hypot(look.x - stop.x, look.z - stop.z) < 1e-9, "standing still while it stares");
        assert.ok(look.head && look.head.weight > 0.9 && Math.abs(look.head.yaw) < 1e-9, "a fixed stare");
        assert.deepEqual(abandonClips(tLook), ["idle"]);
    }
    // (Its glance back: it stops, comes a little round toward the group, its head the rest; then walks on.)
    const t5 = t2 + ABANDON_LOOK_S + ABANDON_AWAY_TURN_S + ABANDON_WALK1_S;
    const g0 = a(t5 + 0.7);
    const g1 = a(t5 + 1.2);
    assert.ok(Math.hypot(g1.x - g0.x, g1.z - g0.z) < 1e-9 && !g1.moving, "stopped to look back");
    assert.ok(g1.head && g1.head.weight > 0.5 && Math.abs(g1.head.yaw) > 0.5, "its head round toward the group");
    assert.deepEqual(abandonClips(t5 + 1.2), ["idle"]);
    assert.ok(a(t5 + ABANDON_GLANCE_S + 2).moving, "then walks on");
    const end = a(ABANDON_S);
    assert.equal(end.done, true);
    assert.ok(Math.hypot(end.x - group.x, end.z - group.z) > Math.hypot(stop.x - group.x, stop.z - group.z) + 6, "walked away from the group");
    let last = a(0);
    for (let t = 1 / 30; t <= ABANDON_S; t += 1 / 30) {
        const p = a(t);
        const v = Math.hypot(p.x - last.x, p.z - last.z) * 30;
        if (t > ABANDON_STOP_S + 1 / 30) assert.ok(v <= walk * ABANDON_PACE + 1e-6, `unhurried after the stop (${v.toFixed(2)} at ${t.toFixed(2)})`);
        else assert.ok(v <= from.speed + 1e-6, "coasting, never faster than it was");
        assert.ok(Math.abs(wrap(p.yaw - last.yaw)) < 0.25, `no snap turn at ${t.toFixed(2)}`);
        last = p;
    }
    // (No group known: it stops, looks ahead, turns round and walks off; no glance.)
    const alone = abandonPose({x: 0, z: 0, yaw: 0, speed: 0}, null, ABANDON_S, "k", 1);
    assert.ok(Math.hypot(alone.x, alone.z) > 5 && alone.z < 0, "away, behind where it faced");
    assert.ok(ABANDON_AWAY_TURN_S > 0);
});
