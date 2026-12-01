/**
 * SHADOWS lane (2026-12-01): the sun's shadow box is aimed where the camera looks. 102e2fb6 dropped the line that moves
 * the sun's target with the box, and the shadow camera looked at the world's origin: no animal, tree or house cast a
 * shadow on what the view shows anywhere else on the island.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";

const lighting = readFileSync(path.join(process.cwd(), "src/ark-scene/lighting.ts"), "utf8");

test("fitShadow moves the sun's target with the shadow box", () => {
    const from = lighting.indexOf("    fitShadow(");
    const body = lighting.slice(from, lighting.indexOf("\n    }\n", from));
    assert.ok(from > 0 && body.length > 100);
    assert.match(body, /this\.sun\.target\.position\.set\(cx, 0, cz\)/);
    assert.match(body, /this\.sun\.position\.set\(cx, 0, cz\)\.addScaledVector\(this\.direction/);
});

test("three's soft shadow chunk is patched once: contact-hardening above radius 1.5, the box's edge faded", async () => {
    const {patchShadowChunk, sunSpread} = await import("@/ark-scene/shadow-soft");
    const {ShaderChunk} = await import("three");
    // (Patched on the module's import; tsx may load another copy of three than this test's, so patch its chunk here.)
    const chunk = patchShadowChunk(ShaderChunk.shadowmap_pars_fragment);
    assert.match(chunk, /float arkSoftShadow\(/, "three r170's chunk is as the patch expects");
    assert.match(chunk, /if \( shadowRadius > 1\.5 \) shadow = arkSoftShadow/);
    assert.match(chunk, /smoothstep\( 0\.0, 0\.06, min\( arkEdge\.x, arkEdge\.y \) \)/);
    assert.equal(patchShadowChunk(chunk), chunk, "a second patch changes nothing");
    assert.equal(patchShadowChunk("float getShadow() {}"), "float getShadow() {}", "a chunk not as expected is left alone");
    // The sun's disc, 0.93 cm a metre: a 2048 map over a 28 m box and 899 m of depth.
    assert.ok(Math.abs(sunSpread(899, 2048, 28) - 611.5) < 0.1);
});

test("where the sun's map draws them, animals lose the oval; tiny ones keep one sized to them", async () => {
    const {shadowsKept} = await import("@/ark-scene/marks");
    const at = (width: number, length: number) => ({x: 0, y: 0, z: 0, width, length, yaw: 0, strength: 1});
    const all = [at(0.6, 1.4), at(0.02, 0.05), at(2, 4), at(0.08, 0.13)];
    assert.equal(shadowsKept(all, Infinity).length, 4, "no map (the low tier): every animal keeps its contact shadow");
    assert.deepEqual(shadowsKept(all, 0.12), [all[1]], "only the beetle-sized one is left");
});

test("contact darkening is per foot from the model's own footprint: four for a horse, two for a bird, none for a snake", async () => {
    const {footContacts} = await import("@/ark-scene/marks");
    const horse = {footprint: {x0: -0.093, x1: 0.098, z0: -0.392, z1: 0.206}, clear: true, plan: "mammal"};
    const feet = footContacts(horse, 2.4);
    assert.equal(feet.length, 4);
    for (const f of feet) assert.ok(f.size > 0.1 && f.size < 0.3, `a hoof's spot, not a body's: ${f.size}`);
    assert.ok(Math.abs(feet[0].z - feet[1].z) > 1, "front and hind feet a body apart");
    assert.equal(footContacts({...horse, plan: "bird"}, 0.5).length, 2);
    assert.deepEqual(footContacts({...horse, plan: "snake"}, 1), []);
    assert.deepEqual(footContacts({...horse, clear: false}, 1), []);
    assert.deepEqual(footContacts(null, 1), []);
});
