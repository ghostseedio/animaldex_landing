import assert from "node:assert/strict";
import test from "node:test";
import {Vector3} from "three";
import {ArkSunGlowMesh, SUN_GLOW, SUN_GLOW_DISTANCE, sunGlowAt} from "@/ark-scene/sun-glow";
import {gtaoLeavesOut} from "@/ark-scene/post";
import {daylightAt} from "@/lib/ark-daylight";

// Lane LOOK item 3 (coordinator 70, 2026-12-04): the glow round the real sun.

const luma = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("a low sun's glow is wider, brighter and redder than noon's", () => {
    const noon = sunGlowAt(daylightAt(12), 0);
    const low = sunGlowAt(daylightAt(17.9), 0);
    assert.ok(low.reach > noon.reach * 1.5, `reach ${low.reach} vs ${noon.reach}`);
    assert.ok(luma(low.halo) > luma(noon.halo));
    // The halo is the scattered light: redder than the core's own colour.
    assert.ok(low.halo[2] / low.halo[0] < low.colour[2] / low.colour[0]);
    assert.ok(low.bloom > 0.5 && noon.bloom === 0);
});

test("no glow with the sun under the horizon, and cloud takes most of it", () => {
    assert.deepEqual(sunGlowAt(daylightAt(22), 0).colour, [0, 0, 0]);
    assert.equal(sunGlowAt(daylightAt(22), 0).bloom, 0);
    assert.ok(luma(sunGlowAt(daylightAt(17.6), 1).colour) < 0.2 * luma(sunGlowAt(daylightAt(17.6), 0).colour));
});

test("the glow follows the clock smoothly (no pop as the sun sets)", () => {
    let last = sunGlowAt(daylightAt(16), 0);
    for (let h = 16; h <= 19; h += 1 / 60) {
        const g = sunGlowAt(daylightAt(h), 0);
        assert.ok(Math.abs(luma(g.colour) - luma(last.colour)) < 0.03, `at ${h.toFixed(2)}`);
        last = g;
    }
});

test("drawn behind what is nearer, never over it; out of the occlusion pass; off under the sea", () => {
    const glow = new ArkSunGlowMesh();
    const material = glow.mesh.material as unknown as {depthTest: boolean; depthWrite: boolean; fog: boolean};
    assert.ok(material.depthTest && !material.depthWrite && !material.fog);
    assert.ok(SUN_GLOW_DISTANCE > 2000 && SUN_GLOW_DISTANCE < 9000, "past the land, inside the far plane");
    assert.ok(gtaoLeavesOut(glow.mesh));
    glow.set(sunGlowAt(daylightAt(17.9), 0), new Vector3(0, 0.1, -1));
    assert.ok(glow.mesh.visible && SUN_GLOW.bloom > 0);
    glow.set(null, new Vector3(0, 1, 0));
    assert.ok(!glow.mesh.visible);
    assert.equal(SUN_GLOW.bloom, 0);
    glow.dispose();
});
