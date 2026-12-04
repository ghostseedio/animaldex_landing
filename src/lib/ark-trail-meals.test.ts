/**
 * SENSES item 2 (owner 12-04; engine dc767273b, app DECISIONS 602): a meal the engine says was found by a trail
 * (`payload.encounter.trail`) is played with the tracker nose down from where it picked the trail up to where the chase
 * starts (`live-meals.ts` trackPose), then the usual hunt.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {decodeArkMealEncounter} from "@/lib/ark-life";
import {mealEncounter, type ActPose} from "@/ark-scene/acts";
import {TRACK_PACE, TRACK_PITCH, TRACK_SECONDS, trackPose, trackSeconds} from "@/ark-scene/live-meals";

const base = {predator: {x: 1, z: 2}, prey: {x: 5, z: 6, r: 3}};

test("the record's trail: kept when whole, dropped when not; the scene's encounter carries where it was picked up", () => {
    assert.deepEqual(decodeArkMealEncounter({...base, trail: {x: -40, z: 12, fresh: 0.62, age: 18}})?.trail, {x: -40, z: 12, fresh: 0.62, age: 18});
    for (const bad of [{x: 1, z: 2}, {x: 1, z: 2, fresh: 1.4, age: 3}, {x: "a", z: 2, fresh: 0.5, age: 3}, {x: 1, z: 2, fresh: 0.5, age: -1}, null, 7])
        assert.equal(decodeArkMealEncounter({...base, trail: bad})?.trail, undefined, JSON.stringify(bad));
    assert.deepEqual(decodeArkMealEncounter(base), {predator: base.predator, prey: base.prey}, "no trail: as before");
    assert.deepEqual(mealEncounter({encounter: {...base, trail: {x: -40, z: 12, fresh: 0.62, age: 18}}})?.trail, {x: -40, z: 12});
    assert.equal("trail" in (mealEncounter({encounter: base}) ?? {}), false);
});

test("tracking: from the trail's point to the chase's start at a steady walk, nose down, its head up and turned as it gets there", () => {
    const start: ActPose = {x: 30, z: 0, base: 0, yaw: 2.0, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false};
    const from = {x: 0, z: 0};
    const flat = () => 0.4;
    const T = trackSeconds(from, start, 1.5);
    assert.equal(T, Math.min(Math.max(30 / (1.5 * TRACK_PACE), TRACK_SECONDS[0]), TRACK_SECONDS[1]));
    assert.equal(trackSeconds(from, {x: 1, z: 0}, 1.5), TRACK_SECONDS[0], "a short trail still shows");
    assert.equal(trackSeconds(from, {x: 900, z: 0}, 1.5), TRACK_SECONDS[1], "a long one is cut to its most");
    const first = trackPose(from, start, 0, T, flat);
    const middle = trackPose(from, start, 0.5, T, flat);
    const last = trackPose(from, start, 1, T, flat);
    assert.deepEqual([first.x, first.z], [0, 0], "it starts where it picked the trail up");
    assert.equal(first.pitch, TRACK_PITCH, "nose down");
    assert.ok(Math.abs(first.yaw - Math.PI / 2) < 1e-9, "along the trail");
    assert.ok(Math.abs(middle.x - 15) < 1e-9 && Math.abs(middle.z) <= 0.5, "on its line, weaving a little either side");
    assert.equal(middle.state, "walk");
    assert.ok(Math.abs((middle.speed ?? 0) - 30 / T) < 1e-9);
    assert.equal(middle.base, 0.4, "on the ground");
    assert.ok(Math.abs(last.x - 30) < 1e-9 && Math.abs(last.z) < 1e-9 && Math.abs(last.yaw - 2.0) < 1e-9, "ends where and as the chase starts it");
    assert.equal(last.pitch, 0, "its head up: it has found its prey");
    let weaves = 0;
    for (let i = 1; i < 20; i++) if (Math.abs(trackPose(from, start, i / 20, T, flat).z) > 0.05) weaves++;
    assert.ok(weaves > 5, "its nose casts either side of the scent");
});
