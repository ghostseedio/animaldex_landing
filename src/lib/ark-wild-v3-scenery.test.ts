import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {arkWorld} from "@/ark-scene/world";
import {wildJungle} from "@/ark-scene/islands/wild/jungle";
import {habitatBandOf} from "@/ark-scene/islands/wild/habitat";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {placedTrunkShapes, TRUNK_SHAPES} from "@/ark-scene/trunk-shapes";
import {northOf, snowCover, snowLine, SNOW_LINE_V3} from "@/ark-scene/snow";
import manifest from "@/ark-scene/assets-manifest.json";
import {worldDecor} from "@/ark-scene/decor";

/**
 * WORLD-LAYOUT stage 3 (docs/ark/world-layout/PLAN.md §3.1, §3.3): v3's scenery. The lowland jungle is the whole jungle
 * band, its emergents with plank buttress roots (the kapoks, trees.py `kapok`) over the canopy; their trunks and fins are
 * handed to PRACTICE-PEN as data (`trunk-shapes.ts`); the snow line by aspect (64 m south, 48 m north).
 */

test("v3 jungle: the whole jungle band, with buttressed emergents over the canopy and palms only at its edges", () => {
    assert.equal(arkWorld(), "v3");
    const {trees, gaps} = wildJungle();
    assert.ok(trees.length > 500, `${trees.length} jungle trees`);
    assert.ok(gaps.length >= 3, `${gaps.length} gaps`);
    let inBand = 0;
    for (const t of trees) if (habitatBandOf(sampleWildGround(t.x, t.z), t.x, t.z) === "jungle") inBand++;
    assert.ok(inBand / trees.length > 0.97, `${inBand} of ${trees.length} in the band`);
    // The giants: the canopy's own (the decor's, scenery.ts: v3's giants are kapoks) and the jungle's.
    const kapoks = [...worldDecor(), ...trees].filter((t) => (t as {asset?: string}).asset?.startsWith("kapok-") && habitatBandOf(sampleWildGround(t.x, t.z), t.x, t.z) === "jungle");
    assert.ok(kapoks.length >= 15 && kapoks.length < trees.length * 0.2, `${kapoks.length} kapoks`);
    // Spread over the band, not only round the core: the kapoks' x and z span tens of metres.
    const span = (v: number[]) => Math.max(...v) - Math.min(...v);
    assert.ok(span(kapoks.map((t) => t.x)) > 60 && span(kapoks.map((t) => t.z)) > 60);
});

test("trunk shapes for PRACTICE-PEN: the kapok's trunk and its buttress fins as data, placed in the world", () => {
    const shape = TRUNK_SHAPES["kapok-a"];
    const info = (manifest as unknown as {assets: Record<string, {trunk_radius: number; bounds: {min: number[]; max: number[]}}>}).assets["kapok-a"];
    assert.ok(shape.fins.length >= 6, `${shape.fins.length} fins`);
    // (Measured above the buttresses, lianas and all: about the manifest's foot radius and no more than half again.)
    assert.ok(shape.trunk_radius >= info.trunk_radius && shape.trunk_radius < info.trunk_radius * 1.5, `${shape.trunk_radius} vs ${info.trunk_radius}`);
    const reach = Math.max(...info.bounds.max.map(Math.abs), ...info.bounds.min.map(Math.abs));
    for (const fin of shape.fins) {
        assert.ok(fin.from < fin.to && fin.to <= reach + 1e-6 && fin.width > 0 && fin.height > 0.3, JSON.stringify(fin));
        assert.ok(fin.from <= shape.trunk_radius, "a fin starts inside the trunk");
    }
    const kapoks = [...worldDecor().map((item, i) => ({host: `decor${i}`, item})), ...wildJungle().trees.map((item, j) => ({host: `jungle${j}`, item}))].filter(({item}) => (item as {asset?: string}).asset?.startsWith("kapok-")) as Array<{host: string; item: {asset?: string; x: number; y: number; z: number; scale: number; rotation: number}}>;
    const placed = placedTrunkShapes(kapoks);
    assert.equal(placed.length, kapoks.length);
    for (const p of placed) {
        const item = kapoks.find((k) => k.host === p.host)!.item;
        assert.ok(Math.abs(p.r - TRUNK_SHAPES[item.asset!].trunk_radius * item.scale) < 1e-9);
        for (const fin of p.fins) {
            const out = Math.hypot(fin.cx - p.x, fin.cz - p.z);
            assert.ok(out > p.r * 0.5 && out < reach * item.scale && p.fins.length >= 6, `${p.host}: a fin ${out.toFixed(2)} m out`);
            // The fin's long side points away from the trunk.
            const radial = Math.atan2(fin.cz - p.z, fin.cx - p.x);
            assert.ok(Math.abs(Math.cos(radial - fin.yaw)) > 0.99, `${p.host}: a fin across its root`);
        }
    }
});

test("v3 snow: by aspect, 64 m on a south face and 48 m on a north face; the weather's cover still brings it 12 m down", () => {
    assert.deepEqual(SNOW_LINE_V3, {south: 64, north: 48});
    assert.equal(snowLine(0, 0), 64);
    assert.equal(snowLine(0, 1), 48);
    assert.equal(snowLine(1, 1), 36);
    const north = northOf(0, 0.85, -0.53);
    const south = northOf(0, 0.85, 0.53);
    assert.ok(north > 0.99 && south === 0);
    // At 56 m on a gentle slope: snow on the north face, bare on the south face.
    assert.ok(snowCover(56, 0.15, 0, 0, north).sure > 0.5);
    assert.ok(snowCover(56, 0.15, 0, 0, south).mean === 0);
});
