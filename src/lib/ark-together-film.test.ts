import assert from "node:assert/strict";
import test from "node:test";
import {planTogetherFilm, togetherBeatAt, type TogetherBody} from "@/ark-scene/together-film";

// Friends together on film (FRIENDS-TOGETHER capture): the plan follows the chain's facts and never stages a catch.
const body = (x: number, z: number, length: number, extra: Partial<TogetherBody> = {}): TogetherBody => ({x, z, y: length * 0.4, ground: 0, yaw: 0, length, height: length * 0.8, ...extra});
const heron = body(0, 0, 0.9, {flies: true});
const deer = body(12, 4, 1.6);
const wolf = body(60, 30, 1.4);
const dist = (a: {x: number; z: number}, b: {x: number; z: number}) => Math.hypot(a.x - b.x, a.z - b.z);

test("a lookout from the air: three beats, the warning a third of the way in, the hunter never reaches the helped one", () => {
    const plan = planTogetherFilm({type: "warned", how: "lookout", vantage: "air", signal: "call", outcome: "abandoned"}, heron, deer, wolf, 9);
    assert.deepEqual(plan.beats.map((b) => b.name), ["notice", "react", "together"]);
    assert.ok(plan.warnAt >= 2.2 && plan.warnAt <= 3.2);
    assert.equal(togetherBeatAt(plan, 0.1).from_side, "helper");
    for (let t = 0; t <= plan.seconds; t += 0.1) {
        const p = plan.pose("hunter", t)!;
        const d = plan.pose("helped", t)!;
        assert.ok(dist(p, d) > 2.5, `the hunter is never on it (${t.toFixed(1)} s: ${dist(p, d).toFixed(2)} m)`);
    }
    // Aloft while it watches, high over the ground; down beside its friend at the end (they live within 30 m).
    const watching = plan.pose("helper", 1)!;
    assert.equal(watching.aloft, true);
    assert.ok((watching.lift ?? 0) >= 5);
    const end = plan.pose("helper", plan.seconds)!;
    assert.equal(end.aloft, false);
    assert.ok(dist(end, plan.pose("helped", plan.seconds)!) < 4);
    // The hunter gave up: it walks off, further from the helped one at the end than at the warning.
    assert.ok(dist(plan.pose("hunter", plan.seconds)!, deer) > dist(plan.pose("hunter", plan.warnAt)!, deer));
    assert.deepEqual(plan.clips("helper", plan.warnAt + 0.2)?.[0], plan.pose("helper", plan.warnAt + 0.2)!.moving ? undefined : "call");
});

test("an escape: the helped one runs away from the hunter's side, the hunter's rush stops short", () => {
    const plan = planTogetherFilm({type: "warned", how: "lookout", vantage: "ground", signal: "call", outcome: "escaped"}, body(-5, 0, 0.5), deer, wolf, 9);
    const before = plan.pose("helped", plan.warnAt)!;
    const after = plan.pose("helped", plan.warnAt + 3)!;
    assert.ok(dist(after, wolf) > dist(before, wolf), "it ran away from the hunter");
    for (let t = plan.warnAt; t <= plan.seconds; t += 0.1) assert.ok(dist(plan.pose("hunter", t)!, plan.pose("helped", t)!) > 2.5);
});

test("each signal is its own motion: a flight cue takes off away from the hunter; presence steps toward it; burrow runs to the friend", () => {
    const perched = body(0, 0, 0.4, {flies: true, y: 6.2, ground: 0});
    const flight = planTogetherFilm({type: "warned", how: "lookout", vantage: "high", signal: "flight", outcome: "abandoned"}, perched, deer, wolf, 9);
    assert.equal(flight.pose("helper", 0.5)!.aloft, false);
    assert.equal(flight.pose("helper", flight.warnAt + 1)!.aloft, true);
    const guard = planTogetherFilm({type: "warned", how: "guard", signal: "presence", outcome: "abandoned"}, body(-4, 0, 2.2), deer, wolf, 9);
    assert.ok(dist(guard.pose("helper", guard.warnAt + 2)!, wolf) < dist(body(-4, 0, 2.2), wolf));
    const burrow = planTogetherFilm({type: "warned", how: "cover", signal: "burrow", outcome: "escaped"}, body(14, 6, 0.6), deer, wolf, 9);
    assert.ok(dist(burrow.pose("helped", burrow.seconds)!, body(14, 6, 0.6)) < dist(deer, body(14, 6, 0.6)));
});

test("journeys: fled together runs both the same way; settling walks to the friend and stops short of it", () => {
    const fled = planTogetherFilm({type: "fled_together"}, heron, deer, wolf, 8);
    assert.deepEqual(fled.beats.map((b) => b.name), ["together"]);
    assert.ok(dist(fled.pose("helped", 6)!, wolf) > dist(deer, wolf));
    assert.ok(dist(fled.pose("helper", 6)!, wolf) > dist(heron, wolf));
    assert.equal(fled.pose("hunter", 2), null);
    const settle = planTogetherFilm({type: "settled"}, body(0, 0, 1), body(20, 0, 1), null, 8);
    const end = settle.pose("helped", 8)!;
    assert.ok(end.x < 20 && end.x > 0 && dist(end, {x: 0, z: 0}) >= 1.9);
});
