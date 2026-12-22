import assert from "node:assert/strict";
import test from "node:test";
import {arkLimps, decodeArkInjured, limpBody, limpHitch, limpRate, limpShare, limpWarp, LIMP_HITCH_MOST} from "@/ark-scene/injury-limp";

// INJURIES in the scene (lane INJURIES): `voyage_injured_v1`'s rows decoded, and a hurt leg's, wing's, fin's or tail's limp.

const A = "0b1c2d3e-0000-4000-8000-00000000000a";
const B = "0b1c2d3e-0000-4000-8000-00000000000b";

test("decodes the rows (the function's or the route's), leaving out anything broken", () => {
    const rows = decodeArkInjured([
        {animal_id: A.toUpperCase(), region: "leg", perm: false, pace: 0.3},
        {animal_id: A, region: "leg", perm: true, pace: "0.12"},
        {animal_id: B, region: "wing", perm: false, pace: 1.7},
        {animal_id: B, region: "eye", perm: true, pace: 0},
        {animal_id: "not-an-id", region: "leg", pace: 0.3},
        {animal_id: B, region: "hoof", pace: 0.3},
        {animal_id: B, region: "fin"},
        null
    ]);
    assert.deepEqual(rows, [
        {animalId: A, region: "leg", perm: false, pace: 0.3},
        {animalId: A, region: "leg", perm: true, pace: 0.12},
        {animalId: B, region: "wing", perm: false, pace: 1},
        {animalId: B, region: "eye", perm: true, pace: 0}
    ]);
    assert.deepEqual(decodeArkInjured({injured: [{animalId: A, region: "tail", pace: 0.2}]}), [{animalId: A, region: "tail", perm: false, pace: 0.2}]);
    assert.deepEqual(decodeArkInjured(null), []);
    assert.deepEqual(decodeArkInjured({error: "x"}), []);
});

test("each animal's limp by how it moves: the worst leg, wing, and fin or tail; other places none", () => {
    const limps = arkLimps(decodeArkInjured([
        {animal_id: A, region: "leg", pace: 0.3},
        {animal_id: A, region: "leg", perm: true, pace: 0.12},
        {animal_id: A, region: "tail", pace: 0.1},
        {animal_id: A, region: "fin", pace: 0.25},
        {animal_id: B, region: "eye", perm: true, pace: 0},
        {animal_id: B, region: "back", pace: 0.2}
    ]));
    assert.deepEqual(limps.get(A), {leg: 0.3, wing: 0, swim: 0.25});
    assert.equal(limps.has(B), false);
    assert.equal(limpShare(limps.get(A), "ground"), 0.3);
    assert.equal(limpShare(limps.get(A), "air"), 0);
    assert.equal(limpShare(limps.get(A), "water"), 0.25);
    assert.equal(limpShare(undefined, "ground"), 0);
});

test("unhurt: the gait exactly as before", () => {
    for (const medium of ["ground", "air", "water"] as const) {
        for (const phase of [0, 0.13, 0.5, 0.77, 3.4]) {
            assert.equal(limpRate(phase, 0, medium), 1);
            assert.equal(limpWarp(phase, 0, medium), phase);
            assert.deepEqual(limpBody(phase, 0, medium, 1.2), {dip: 0, roll: 0});
        }
    }
});

test("a hurt leg: the stride's halves uneven, scaled by its pace and capped; the cycle still starts and ends in place", () => {
    assert.ok(Math.abs(limpHitch(0.3) - 0.21) < 1e-9);
    assert.equal(limpHitch(1), LIMP_HITCH_MOST);
    // Hurried at the start of the cycle, held in its second half.
    assert.ok(limpRate(0, 0.3, "ground") > 1.2);
    assert.ok(limpRate(0.5, 0.3, "ground") < 0.8);
    assert.ok(Math.abs(limpRate(0.25, 0.3, "ground") - 1) < 1e-9);
    // A worse injury skews it more.
    assert.ok(limpRate(0, 0.6, "ground") > limpRate(0, 0.3, "ground"));
    // The skewed phase never runs backwards and each cycle's ends are where they were.
    let last = -Infinity;
    for (let i = 0; i <= 200; i++) {
        const p = i / 100;
        const w = limpWarp(p, 1, "ground");
        assert.ok(w >= last - 1e-12, `monotonic at ${p}`);
        last = w;
    }
    assert.ok(Math.abs(limpWarp(1, 1, "ground") - 1) < 1e-9);
    assert.ok(Math.abs(limpWarp(2.5, 1, "air") - 2.5) < 1e-9);
    assert.ok(limpWarp(0.2, 0.5, "air") > 0.2);
});

test("a walker dips onto its sound leg in the held half and leans off the hurt side; subtle (a few cm on a 1 m animal)", () => {
    const quarter = limpBody(0.25, 0.5, "ground", 1);
    const three = limpBody(0.75, 0.5, "ground", 1);
    assert.equal(quarter.dip, 0);
    assert.ok(three.dip > 0 && three.dip < 0.03);
    assert.ok(quarter.roll > 0 && quarter.roll < 0.05);
    assert.ok(Math.abs(three.roll) < quarter.roll);
    // By its size: a 3 m animal dips three times as far.
    assert.ok(Math.abs(limpBody(0.75, 0.5, "ground", 3).dip - 3 * three.dip) < 1e-12);
});

test("a hurt wing lists toward its side and wobbles each beat; a hurt fin or tail beats weaker and lists a little", () => {
    const a = limpBody(0.25, 0.4, "air", 0.5).roll;
    const b = limpBody(0.75, 0.4, "air", 0.5).roll;
    assert.ok(a > b && b > 0);
    assert.ok(Math.abs(limpRate(0.3, 0.4, "water") - (1 - 0.45 * 0.4)) < 1e-9);
    assert.equal(limpRate(0.3, 1, "water"), 1 - 0.45);
    assert.equal(limpWarp(0.3, 0.4, "water"), 0.3);
    assert.ok(limpBody(0.1, 0.4, "water", 2).roll > 0);
    assert.equal(limpBody(0.1, 0.4, "water", 2).dip, 0);
});
