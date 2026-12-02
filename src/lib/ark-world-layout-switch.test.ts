import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import {arkChooseWorlds, arkWildIslandFor, ARK_LIVE_WILD_ISLAND} from "@/ark-scene/islands/wild-default";
import {arkMeasureWorld} from "@/ark-scene/runtime/measure-world";
import {arkWildWorld, arkWorld, setArkWorld, TERRAIN_HALF, TERRAIN_SEGMENTS, WORLD_RADIUS, ZONE_SITES, LAKE} from "@/ark-scene/world";
import {WILD_CHUNK_COUNT, WILD_CHUNKS, WILD_GRID, WILD_HALF, WILD_SEGMENTS} from "@/ark-scene/islands/wild/frame";
import {ARK_ISLANDS, townWorldOrigin, wildReachNow} from "@/ark-scene/islands/index";
import {wildLayout} from "@/ark-scene/islands/wild/layout";
import {chunkGridFor} from "@/ark-scene/streaming/chunks";
import {seaHalf} from "@/ark-scene/runtime/camera";
import {forWorld} from "@/ark-scene/runtime/prebuild";

/**
 * WORLD-LAYOUT stage 1 (docs/ark/world-layout/PLAN.md §3.6, §3.4): the switch. The server's `voyage_config.world_layout`
 * rides in the snapshot (`world_layout`); the page mounts the wild island it names; with it off (absent, or v2) every
 * answer is today's. `setArkWorld("v3")` gives the v3 world record: 12 × 12 chunks (633.6 m), the town's origin moved
 * out with the bigger island, the strait the same.
 */

test("the switch off: absent or v2 is today's island; v3 once its moment has come; ?wild= and the page's own setting win", () => {
    assert.equal(ARK_LIVE_WILD_ISLAND, "v2");
    assert.equal(arkWildIslandFor(undefined), "v2");
    assert.equal(arkWildIslandFor(null), "v2");
    assert.equal(arkWildIslandFor({layout: "v2", at: 1}), "v2");
    assert.equal(arkWildIslandFor({layout: "v3"}), "v3");
    assert.equal(arkWildIslandFor({layout: "v3", at: 1_000}, undefined, undefined, 2_000), "v3");
    assert.equal(arkWildIslandFor({layout: "v3", at: 3_000}, undefined, undefined, 2_000), "v2", "not before world_layout_at");
    assert.equal(arkWildIslandFor({layout: "v3"}, "v1"), "v1", "the page's setting");
    assert.equal(arkWildIslandFor({layout: "v2"}, undefined, "?wild=v3"), "v3", "review");
    assert.equal(arkWildIslandFor({layout: "v3"}, "v2", "?wild=v1"), "v1");
    // (The server's plain string form, and the town riding on it: only a v3 answer sets the town's layout.)
    assert.equal(arkWildIslandFor("v3"), "v3");
    assert.equal(arkWildIslandFor("v2"), "v2");
    const g = globalThis as {__ARK_TOWN_LAYOUT__?: string};
    const was = g.__ARK_TOWN_LAYOUT__;
    delete g.__ARK_TOWN_LAYOUT__;
    assert.equal(arkChooseWorlds(undefined), "v2");
    assert.equal(g.__ARK_TOWN_LAYOUT__, undefined, "switch off: nothing set");
    assert.equal(arkChooseWorlds("v3"), "v3");
    assert.equal(g.__ARK_TOWN_LAYOUT__, "v3");
    if (was === undefined) delete g.__ARK_TOWN_LAYOUT__;
    else g.__ARK_TOWN_LAYOUT__ = was;
    assert.equal(arkWildIslandFor(undefined, undefined, "?foo=1"), "v2");
});

test("the measure page takes ?world=v3 (the stage gates: scripts/ark-runtime-measure.mjs --world v3)", () => {
    assert.equal(arkMeasureWorld("?islands=1&world=v3&prebuild=1"), "v3");
    assert.equal(arkMeasureWorld("?islands=1"), ARK_LIVE_WILD_ISLAND);
});

test("setArkWorld(v3): the v3 world record, 12 × 12 chunks of Part B's grid; back to v2 exactly", () => {
    assert.equal(arkWorld(), "v2");
    const v2 = {half: TERRAIN_HALF, segments: TERRAIN_SEGMENTS, radius: WORLD_RADIUS, lake: LAKE, sites: ZONE_SITES, wild: ARK_ISLANDS.wild, reach: wildReachNow(), town: townWorldOrigin(), grid: WILD_GRID};
    assert.equal(v2.half, 264);
    setArkWorld("v3");
    try {
        assert.equal(arkWorld(), "v3");
        assert.ok(arkWildWorld());
        assert.equal(wildLayout(), "v3");
        assert.equal(WILD_HALF, 448.8);
        assert.equal(WILD_SEGMENTS, 816);
        assert.equal(WILD_CHUNKS, 17);
        assert.equal(WILD_CHUNK_COUNT, 289);
        assert.deepEqual(WILD_GRID, chunkGridFor(WILD_HALF, WILD_SEGMENTS));
        assert.ok(Math.abs(WILD_GRID.size - 52.8) < 1e-9);
        assert.equal(TERRAIN_HALF, 448.8);
        assert.equal(TERRAIN_SEGMENTS, 816);
        assert.equal(WORLD_RADIUS, 270);
        assert.equal(ARK_ISLANDS.wild.half, 448.8);
        assert.equal(ARK_ISLANDS.wild.chunks, 17);
        assert.ok(ARK_ISLANDS.wild.landHa > 33 && ARK_ISLANDS.wild.landHa < 38);
        assert.notDeepEqual(LAKE, v2.lake);
        assert.equal(seaHalf("v3"), seaHalf("v2"));
        assert.match(forWorld("/ark/ark-prebuild-worker.js"), /world=v3/);
        // The town's origin moves out with the bigger island (its reach toward the town), the strait the same 250 m.
        const reach = wildReachNow();
        assert.ok(reach > v2.reach + 30 && reach < v2.reach + 90, `reach ${reach.toFixed(1)} (v2 ${v2.reach.toFixed(1)})`);
        const town = ARK_ISLANDS.town.archipelago;
        assert.deepEqual(town, townWorldOrigin());
        assert.ok(Math.hypot(town.x, town.z) - Math.hypot(v2.town.x, v2.town.z) > 30, "the town moved out");
    } finally {
        setArkWorld("v2");
    }
    assert.equal(wildLayout(), "v2");
    assert.equal(TERRAIN_HALF, v2.half);
    assert.equal(TERRAIN_SEGMENTS, v2.segments);
    assert.equal(WORLD_RADIUS, v2.radius);
    assert.deepEqual(LAKE, v2.lake);
    assert.deepEqual(ZONE_SITES, v2.sites);
    assert.deepEqual(ARK_ISLANDS.wild, v2.wild);
    assert.deepEqual(WILD_GRID, v2.grid);
    assert.equal(wildReachNow(), v2.reach);
    assert.deepEqual(townWorldOrigin(), v2.town);
});
