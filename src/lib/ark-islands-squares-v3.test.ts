import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {ARCHIPELAGO_STRAIT, ARK_ISLANDS, squaresTouchAt, TOWN_HALF_M, TOWN_REACH, townWorldOrigin, wildReachNow} from "@/ark-scene/islands/index";
import {WILD_ISLAND} from "@/ark-scene/islands/wild/index";
import {arkWorld} from "@/ark-scene/world";

/**
 * WORLD-LAYOUT v3 + WORLD-TOWN (agreed 2026-12-02): the wild island's terrain square and the town's at most touch (where
 * they overlap the wild island's deep water is drawn over the town's shelf). The town's origin is the farther of the
 * strait's rule (reach + 250 m + reach) and the squares' touching distance. With the v3 town (369.6 m) that is
 * (686.4, −284.3), a 283.25 m strait: WORLD-TOWN pins that pair beside this test.
 */
test("v3: the wild island's square and the town's at most touch; the town's origin is the agreed rule", () => {
    assert.equal(arkWorld(), "v3");
    const o = townWorldOrigin();
    assert.deepEqual(ARK_ISLANDS.town.archipelago, o);
    const wild = WILD_ISLAND.half;
    assert.equal(wild, 316.8);
    // Axis-aligned squares: apart along x or along z (0.1 m for the origin's rounding).
    const apart = Math.max(Math.abs(o.x) - (wild + TOWN_HALF_M), Math.abs(o.z) - (wild + TOWN_HALF_M));
    assert.ok(apart >= -0.1, `the squares overlap by ${(-apart).toFixed(1)} m`);
    const distance = Math.max(wildReachNow() + ARCHIPELAGO_STRAIT + TOWN_REACH, Math.ceil(squaresTouchAt(wild, TOWN_HALF_M)));
    assert.ok(Math.abs(Math.hypot(o.x, o.z) - distance) < 0.1);
    // The strait never narrows below 250 m.
    assert.ok(distance - wildReachNow() - TOWN_REACH >= ARCHIPELAGO_STRAIT);
    // With WORLD-TOWN's v3 town (369.6 m): 743 m, (686.4, −284.3).
    assert.equal(Math.ceil(squaresTouchAt(wild, 369.6)), 743);
    assert.deepEqual(townWorldOrigin(wildReachNow(), TOWN_REACH, ARCHIPELAGO_STRAIT), o);
});
