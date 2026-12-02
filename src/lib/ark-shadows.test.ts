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

test("no oval on any tier (round 2): only round 1's marks for a before still, and tiny ones only under keepUnder", async () => {
    const {shadowsKept, ContactShadows} = await import("@/ark-scene/marks");
    const at = (width: number, length: number, extra = {}) => ({x: 0, y: 0, z: 0, width, length, yaw: 0, strength: 1, ...extra});
    const all = [at(0.6, 1.4), at(0.02, 0.05), at(2, 4), at(0.08, 0.13), at(0.3, 0.3, {contact: true, retired: true})];
    assert.deepEqual(shadowsKept(all, 0), [], "every tier now: no oval at all, not even a beetle's");
    assert.deepEqual(shadowsKept(all, 0.12), [all[1]], "the before still of a map tier: the beetle-sized one");
    assert.deepEqual(shadowsKept(all, 0.12, true), [all[1], all[4]], "and round 1's foot spots and streaks with it");
    assert.equal(shadowsKept(all, Infinity, true).length, 5);
    const source = readFileSync(path.join(process.cwd(), "src/ark-scene/marks.ts"), "utf8");
    assert.match(source, /\n    keepUnder = 0;/, "ContactShadows starts with no oval");
    assert.ok(ContactShadows);
    const index = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.doesNotMatch(index, /keepUnder = [^;]*Infinity/, "no tier gives the ovals back (round 1 kept them all on the low tier)");
    assert.match(index, /planarConfig\(settings\.shadows === 0,/, "the low tier draws every animal's posed shadow");
    assert.match(index, /new WebGLRenderer\(\{[^}]*stencil: true/, "the planar shadow is laid once by the stencil");
});

test("planar shadows: per-instance planes, the tier's rule, zeroed each frame", async () => {
    const {packStrengths, planarAttribute, planarConfig, setPlanar, beginPlanarFrame, planarDrawn, ARK_PLANAR, PLANAR_UNDER} = await import("@/ark-scene/planar-shadows");
    const {InstancedMesh, BufferGeometry, MeshBasicMaterial} = await import("three");
    assert.equal(PLANAR_UNDER, 0.12);
    const w = packStrengths(0.5, 0.25);
    assert.equal(Math.floor(w), 128);
    assert.ok(Math.abs(w - Math.floor(w) - 0.25) < 1e-6);
    assert.equal(packStrengths(2, 2), 255.999, "clamped, the contact's under a whole one");
    const mesh = new InstancedMesh(new BufferGeometry(), new MeshBasicMaterial(), 4);
    const plane = planarAttribute(mesh);
    assert.equal(plane.count, 4);
    ARK_PLANAR.arkPlanarShade.value = 0.5;
    // The low tier: every animal, a giraffe's too.
    planarConfig(true, null);
    beginPlanarFrame();
    setPlanar(mesh, 1, 0, 2, 0, 3, 1.5, 4, 0.8, 4.5, false);
    assert.deepEqual(Array.from(plane.array.slice(4, 7)), [0, 0, 1.5], "the unit normal's x and z, and the plane's offset");
    assert.equal(Math.floor(plane.getW(1)) / 255, Math.round(0.8 * 255) / 255);
    assert.ok(planarDrawn(mesh) && !planarDrawn(mesh, true), "a shadow this frame, no contact (a far one)");
    // A map tier: inside the map's box a big one casts there, a beetle here; past the box, faded in as the map fades.
    planarConfig(false, (x) => (x < 100 ? 1 : 0));
    beginPlanarFrame();
    assert.deepEqual(Array.from(plane.array.slice(4, 8)), [0, 0, 0, 0], "last frame's plane is gone");
    assert.ok(!planarDrawn(mesh));
    setPlanar(mesh, 0, 0, 1, 0, 0, 0, 0, 1, 4.5, true);
    assert.equal(Math.floor(plane.getW(0)), 0, "a giraffe in the map's box: no planar shadow");
    assert.ok(plane.getW(0) > 0.99, "but its contact");
    assert.ok(planarDrawn(mesh, true) && !planarDrawn(mesh));
    setPlanar(mesh, 2, 0, 1, 0, 0, 0, 0, 1, 0.05, false);
    assert.equal(Math.floor(plane.getW(2)), 255, "a beetle: its posed shadow, the map's texels are too coarse");
    setPlanar(mesh, 3, 0, 1, 0, 200, 0, 0, 1, 4.5, false);
    assert.equal(Math.floor(plane.getW(3)), 255, "past the box: its posed shadow, never a streak");
    // Night or overcast: nothing drawn.
    ARK_PLANAR.arkPlanarShade.value = 0;
    assert.ok(!planarDrawn(mesh));
    planarConfig(true, null);
});

test("the planar shader is the animal's own pose, flattened along the sun, laid once", () => {
    const material = readFileSync(path.join(process.cwd(), "src/ark-scene/animal-material.ts"), "utf8");
    const from = material.indexOf("export function animalPlanarMaterial(");
    const body = material.slice(from, material.indexOf("\nfunction attachPlanarShadow(", from));
    assert.ok(from > 0);
    for (const chunk of ["RIG_SKIN", "${IDLE}", "DEFENCE_VERTEX", "SHAKE_VERTEX"]) assert.ok(body.includes(chunk), `the pose's ${chunk}`);
    assert.match(body, /arkWorld\.xyz - arkSun \* \(arkOver \/ max\(dot\(arkPlaneN, arkSun\), 0\.16\)\)/);
    assert.match(body, /planar\.stencilFunc = NotEqualStencilFunc/);
    assert.match(body, /planar\.blendDst = SrcColorFactor/, "multiplied into the ground, never painted over it");
});

test("round 1's foot spots (now only for a before still): four for a horse, two for a bird, none for a snake", async () => {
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
