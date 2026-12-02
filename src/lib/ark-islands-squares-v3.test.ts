import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {ARCHIPELAGO_STRAIT, ARK_ISLANDS, squaresTouchAt, TOWN_HALF_M, TOWN_REACH, townWorldOrigin, wildReachNow} from "@/ark-scene/islands/index";
import {WILD_ISLAND} from "@/ark-scene/islands/wild/index";
import {arkWorld} from "@/ark-scene/world";

/**
 * WORLD-LAYOUT v3 + WORLD-TOWN (agreed 2026-12-02): the wild island's terrain square and the town's at most touch (where
 * they overlap the wild island's deep water is drawn over the town's shelf). The town's origin is the farther of the
 * strait's rule (reach + 250 m + reach) and the squares' touching distance. Re-run on WORLD-LAYOUT's final v3 island
 * (6271528c: 448.8 m half, elongated NW–SE) with the v3 town's 448.8 m square: 972 m, (898, −372), a 509.25 m strait.
 */
test("v3: the wild island's square and the town's at most touch; the town's origin is the agreed rule", () => {
    assert.equal(arkWorld(), "v3");
    const o = townWorldOrigin();
    assert.deepEqual(ARK_ISLANDS.town.archipelago, o);
    const wild = WILD_ISLAND.half;
    assert.equal(wild, 448.8);
    // Axis-aligned squares: apart along x or along z (0.1 m for the origin's rounding).
    const apart = Math.max(Math.abs(o.x) - (wild + TOWN_HALF_M), Math.abs(o.z) - (wild + TOWN_HALF_M));
    assert.ok(apart >= -0.1, `the squares overlap by ${(-apart).toFixed(1)} m`);
    const distance = Math.max(wildReachNow() + ARCHIPELAGO_STRAIT + TOWN_REACH, Math.ceil(squaresTouchAt(wild, TOWN_HALF_M)));
    assert.ok(Math.abs(Math.hypot(o.x, o.z) - distance) < 0.1);
    // The strait never narrows below 250 m.
    assert.ok(distance - wildReachNow() - TOWN_REACH >= ARCHIPELAGO_STRAIT);
    // The squares touch at 972 m: the town at (898, −372).
    assert.equal(Math.ceil(squaresTouchAt(wild, TOWN_HALF_M)), 972);
    assert.deepEqual(o, {x: 898, z: -372});
    assert.deepEqual(townWorldOrigin(wildReachNow(), TOWN_REACH, ARCHIPELAGO_STRAIT), o);
});
