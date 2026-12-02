import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {arkWorld} from "@/ark-scene/world";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {WILD_ISLAND} from "@/ark-scene/islands/wild/index";
import {ARK_ISLANDS, ARCHIPELAGO_TOWN_ANGLE, squaresTouchAt, TOWN_HALF_M, townWorldOrigin} from "@/ark-scene/islands/index";

/**
 * WORLD-TOWN × WORLD-WILD (agreed 2026-12-02, again for the town's +50 %): on the v3 world the town is v3 too (the
 * world's ask switches it), and the town's origin is where the two terrain squares only touch: the clamp of the halves
 * in use (`townWorldOrigin`), pinned as the rule, not a number, so the wild island's own growth moves the town with it.
 * Where the squares overlap, the wild island's deep water draws over the town's shelf.
 */
const touch = () => Math.ceil(squaresTouchAt(WILD_ISLAND.half, TOWN_HALF_M));
const along = (d: number) => ({x: Math.round(Math.cos(ARCHIPELAGO_TOWN_ANGLE) * d * 10) / 10, z: Math.round(Math.sin(ARCHIPELAGO_TOWN_ANGLE) * d * 10) / 10});

test("v3 world: the town is v3, 17 chunks, and its origin is where the squares touch", () => {
    assert.equal(arkWorld(), "v3");
    assert.equal(TOWN_V3, true, "the v3 world asks for the v3 town");
    assert.equal(TOWN_HALF_M, 448.8);
    assert.equal(ARK_ISLANDS.town.chunks, 17);
    assert.deepEqual(townWorldOrigin(), along(touch()));
    assert.deepEqual(ARK_ISLANDS.town.archipelago, along(touch()));
});

test("v3 world: the two terrain squares touch and do not overlap", () => {
    const {x, z} = townWorldOrigin();
    const gap = Math.max(Math.abs(x), Math.abs(z)) - (WILD_ISLAND.half + TOWN_HALF_M);
    assert.ok(gap >= -0.1 && gap < 1, `the squares' gap along the dominant axis is ${gap.toFixed(2)} m`);
    assert.ok(Math.abs(Math.atan2(z, x) - ARCHIPELAGO_TOWN_ANGLE) < 1e-3);
});
