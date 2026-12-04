/**
 * Lane LOOK item 7 (coordinator 70, 2026-12-04): low mist at dawn in the valleys and over the water, and over the water
 * in the evening, from the weather clock; high and medium only.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ARK_AIR} from "@/ark-scene/air";
import {MIST_TIER, mistAt, mistBaseAround, stepMist} from "@/ark-scene/mist";

const calm = {wind: 0.2, rain: 0, wetness: 0.3};

test("dawn's mist thickest at sunrise and burnt off by mid-morning; the evening's a thinner, shallower one after sunset", () => {
    const sunrise = mistAt({elevation: 0, hours: 6.1}, calm);
    assert.ok(sunrise.strength > 0.6 && sunrise.height === 6);
    assert.ok(mistAt({elevation: 6, hours: 6.6}, calm).strength < sunrise.strength);
    assert.equal(mistAt({elevation: 14, hours: 7.2}, calm).strength, 0);
    assert.equal(mistAt({elevation: 50, hours: 12}, calm).strength, 0);
    assert.equal(mistAt({elevation: 10, hours: 17.3}, calm).strength, 0, "not before sunset");
    const dusk = mistAt({elevation: -5, hours: 18.4}, calm);
    assert.ok(dusk.strength > 0.3 && dusk.strength < sunrise.strength && dusk.height < sunrise.height);
    assert.ok(mistAt({elevation: -40, hours: 22}, calm).strength > 0.1, "lingering into the night");
});

test("wind and an evening's rain clear it; wet ground thickens it", () => {
    const at = {elevation: 0, hours: 6.1};
    assert.ok(mistAt(at, {...calm, wind: 0.9}).strength < 0.01);
    const dusk = {elevation: -5, hours: 18.4};
    assert.ok(mistAt(dusk, {...calm, rain: 0.8}).strength < mistAt(dusk, calm).strength * 0.3);
    assert.ok(mistAt(at, {...calm, wetness: 1}).strength > mistAt(at, {...calm, wetness: 0}).strength);
});

test("into the shared air on the high and medium tiers only, never with the air off; its base the low surface round the view", () => {
    const v = ARK_AIR.value;
    v[3] = 1;
    MIST_TIER.on = true;
    stepMist({strength: 0.7, density: 0.006, height: 6}, 5.5);
    assert.ok(v[27] > 0.69 && v[28] === 5.5 && v[29] === 6);
    MIST_TIER.on = false;
    stepMist({strength: 0.7, density: 0.006, height: 6}, 5.5);
    assert.equal(v[27], 0, "low tier: off");
    MIST_TIER.on = true;
    v[3] = 0;
    stepMist({strength: 0.7, density: 0.006, height: 6}, 5.5);
    assert.equal(v[27], 0, "under water (the air off): off");
    assert.equal(v.length, 32);
    // (A lake at 6 m in a bowl of land at 9-12 m: the lake's top; on a hill above the sea, the sea's.)
    assert.equal(mistBaseAround(0, 0, (x, z) => (Math.hypot(x, z) < 30 ? 6 : 9 + Math.abs(x) * 0.05)), 6);
    assert.equal(mistBaseAround(0, 0, (x) => (x < -30 ? 0 : 20), 45), 0);
});

test("LOOK brief 3: a rainy or foggy morning has a taller, thicker mist that lasts until the sun is well up", () => {
    const sunrise = {elevation: 0, hours: 6.1};
    const rainy = mistAt(sunrise, {...calm, rain: 0.8, wetness: 0.9});
    assert.ok(rainy.strength > 0.45 && rainy.height > mistAt(sunrise, calm).height);
    const foggy = mistAt(sunrise, {...calm, fog: 1});
    assert.ok(foggy.strength > 0.7 && foggy.height >= 15);
    // Past the clear dawn's burning off (14°) a fog morning's is still there; gone by 28°; never in the afternoon.
    assert.equal(mistAt({elevation: 14, hours: 7.2}, calm).strength, 0);
    assert.ok(mistAt({elevation: 14, hours: 7.2}, {...calm, fog: 1}).strength > 0.3);
    assert.equal(mistAt({elevation: 30, hours: 8.3}, {...calm, fog: 1}).strength, 0);
    assert.equal(mistAt({elevation: 20, hours: 16}, {...calm, fog: 1, rain: 0.8}).strength, 0);
    // A gale clears even that.
    assert.ok(mistAt(sunrise, {...calm, fog: 1, wind: 1}).strength < 0.01);
});
