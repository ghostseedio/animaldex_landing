import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {arkWorld} from "@/ark-scene/world";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {WILD_ISLAND} from "@/ark-scene/islands/wild/index";
import {ARK_ISLANDS, ARCHIPELAGO_TOWN_ANGLE, squaresTouchAt, TOWN_HALF_M, townWorldOrigin} from "@/ark-scene/islands/index";

/**
 * WORLD-TOWN × WORLD-WILD (agreed 2026-12-02): on the v3 world the town is v3 too (the world's ask switches it), and
 * the town's origin is where the two terrain squares only touch, (686.4, −284.3), 743 m along the strait's angle. Where
 * the squares overlap, the wild island's deep water draws over the town's shelf.
 */
test("v3 world: the town is v3 and its origin is the agreed (686.4, −284.3)", () => {
    assert.equal(arkWorld(), "v3");
    assert.equal(TOWN_V3, true, "the v3 world asks for the v3 town");
    assert.equal(TOWN_HALF_M, 369.6);
    assert.deepEqual(townWorldOrigin(), {x: 686.4, z: -284.3});
    assert.deepEqual(ARK_ISLANDS.town.archipelago, {x: 686.4, z: -284.3});
    assert.equal(ARK_ISLANDS.town.chunks, 14);
});

test("v3 world: the two terrain squares touch and do not overlap", () => {
    const {x, z} = townWorldOrigin();
    const gap = Math.max(Math.abs(x), Math.abs(z)) - (WILD_ISLAND.half + TOWN_HALF_M);
    assert.ok(gap >= -0.1 && gap < 1, `the squares' gap along the dominant axis is ${gap.toFixed(2)} m`);
    assert.equal(Math.ceil(squaresTouchAt(WILD_ISLAND.half, TOWN_HALF_M)), 743);
    assert.ok(Math.abs(Math.atan2(z, x) - ARCHIPELAGO_TOWN_ANGLE) < 1e-3);
});
