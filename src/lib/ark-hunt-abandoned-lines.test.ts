/**
 * Orders, lane orders-scene (`src/ark-scene/live/hunt-abandoned-lines.ts`): the engine's `hunt_abandoned` rows said in the
 * live log and handed to the scene, behind `ark_orders`, read only when such a row comes.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {HUNT_ABANDONED_FRESH_MS, hasHuntAbandoned, huntAbandonedActs, huntAbandonedGate, huntAbandonedItems, huntAbandonedText} from "@/ark-scene/live/hunt-abandoned-lines";
import {arkLiveTextOf} from "@/ark-scene/live/controller";

const LION = "00000000-0000-4000-8000-0000000000b1";
const ZEBRA = "00000000-0000-4000-8000-0000000000b2";
const AT = Date.parse("2026-12-18T08:00:00Z");
const row = (over: Record<string, unknown> = {}) => ({id: 501, kind: "hunt_abandoned", at: new Date(AT).toISOString(), animal: {id: LION, name: "African Lion", model_slug: "african-lion", zone: "grassland"}, other: {id: ZEBRA, name: "Plains Zebra", model_slug: "plains-zebra", zone: "grassland"}, ...over});

test("hunt abandoned: a row becomes a log line (said once) and a scene act", () => {
    const said = new Set<string>();
    const items = huntAbandonedItems([row()], -Infinity, (k) => said.has(k));
    assert.equal(items.length, 1);
    assert.equal(items[0].say, "huntAbandoned");
    assert.equal(items[0].animal, "African Lion");
    assert.equal(items[0].other, "Plains Zebra");
    assert.equal(items[0].focus.animalId, LION, "the tap flies to the hunter");
    said.add(items[0].id);
    assert.equal(huntAbandonedItems([row()], -Infinity, (k) => said.has(k)).length, 0);
    const words = arkLiveTextOf({});
    assert.equal(huntAbandonedText(items[0], words), "An African Lion gave up on a Plains Zebra: its herd saw it coming");
    assert.equal(huntAbandonedText({...items[0], other: null}, words), "An African Lion gave up its hunt: the herd saw it coming");
    assert.equal(huntAbandonedText({...items[0], say: "escaped"}, words), null);
    const acts = huntAbandonedActs({events: [row()]}, -Infinity, AT + 5_000);
    assert.deepEqual(acts, [{key: "hunt_abandoned:501", hunter: LION, group: ZEBRA, atMs: AT}]);
    // (No `other`: the payload's `by`.)
    assert.deepEqual(huntAbandonedActs([row({other: null, payload: {by: ZEBRA, reason: "herd_alert"}})], -Infinity, AT)[0].group, ZEBRA);
    assert.equal(huntAbandonedActs([row({other: null})], -Infinity, AT)[0].group, null);
});

test("hunt abandoned: stale rows are said but not acted; bad rows are dropped", () => {
    assert.equal(huntAbandonedActs([row()], -Infinity, AT + HUNT_ABANDONED_FRESH_MS + 1).length, 0, "too old to act");
    assert.equal(huntAbandonedActs([row()], AT + 1, AT).length, 0, "older than from");
    for (const bad of [row({kind: "escaped"}), row({animal: null}), row({animal: {id: "lion", name: "x"}}), row({at: "never"}), null, 7]) {
        assert.equal(huntAbandonedActs([bad], -Infinity, AT).length, 0);
    }
    assert.equal(huntAbandonedItems([row({animal: {id: LION}})], -Infinity, () => false).length, 0, "no name, no line");
    assert.equal(huntAbandonedItems("nope", -Infinity, () => false).length, 0);
});

test("hunt abandoned: the ark_orders flag is read only when such a row comes, once; off plays nothing", async () => {
    let reads = 0;
    let on = false;
    const gate = huntAbandonedGate(async () => {
        reads++;
        return on;
    });
    let played = 0;
    gate([{id: 1, kind: "escaped"}], () => played++);
    gate([], () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(reads, 0, "no row: no request");
    assert.equal(hasHuntAbandoned([row()]), true);
    gate([row()], () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(reads, 1);
    assert.equal(played, 0, "off: nothing said or acted");
    on = true;
    gate([row()], () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(reads, 1, "read once, kept");
    assert.equal(played, 0);
    const failing = huntAbandonedGate(async () => {
        throw new Error("down");
    });
    failing([row()], () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(played, 0, "a failed read is off");
    const yes = huntAbandonedGate(async () => true);
    yes([row()], () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(played, 1);
});
