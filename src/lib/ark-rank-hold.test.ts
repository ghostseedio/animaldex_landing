import assert from "node:assert/strict";
import test from "node:test";
import {heldDistance, heldWeight, RANK_HOLD, topHeld} from "@/ark-scene/rank-hold";

test("rank hold: a holder keeps its slot against a newcomer only a little better, and loses it to a clearly better one", () => {
    assert.equal(heldDistance(10, false), 10);
    assert.ok(Math.abs(heldDistance(10, true) - 10 * (1 - RANK_HOLD)) < 1e-9);
    assert.ok(Math.abs(heldWeight(10, true) - 10 * (1 + RANK_HOLD)) < 1e-9);
    type A = {id: string; size: number; held: boolean};
    const opts = {score: (a: A) => a.size, holding: (a: A) => a.held};
    // Cap 1: the holder at 1.0 against a newcomer at 1.1 (10% better): kept.
    assert.deepEqual(topHeld<A>([{id: "new", size: 1.1, held: false}, {id: "old", size: 1, held: true}], 1, opts).map((a) => a.id), ["old"]);
    // Against one 30% better: given up.
    assert.deepEqual(topHeld<A>([{id: "new", size: 1.3, held: false}, {id: "old", size: 1, held: true}], 1, opts).map((a) => a.id), ["new"]);
    // `first` before everything; ties in the given order; cap 0 is empty.
    assert.deepEqual(topHeld<A>([{id: "a", size: 1, held: false}, {id: "b", size: 9, held: true}], 1, {...opts, first: (a) => (a.id === "a" ? 1 : 0)}).map((a) => a.id), ["a"]);
    assert.deepEqual(topHeld<A>([{id: "x", size: 1, held: false}, {id: "y", size: 1, held: false}], 2, opts).map((a) => a.id), ["x", "y"]);
    assert.deepEqual(topHeld<A>([{id: "x", size: 1, held: false}], 0, opts), []);
});

test("rank hold: two animals swapping places at a cap's edge every frame no longer swap the slot", () => {
    // The camera drifts: their sizes cross back and forth by ±5%; without the hold the slot changes hands each frame.
    let holder = "a";
    let changes = 0;
    for (let f = 0; f < 120; f++) {
        const wobble = 1 + 0.05 * Math.sin(f);
        const items = [{id: "a", size: 1 * wobble}, {id: "b", size: 1 / wobble}];
        const [won] = topHeld(items, 1, {score: (i) => i.size, holding: (i) => i.id === holder});
        if (won.id !== holder) changes++;
        holder = won.id;
    }
    assert.equal(changes, 0);
});
