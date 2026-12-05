/**
 * LOOK (12-05, the owner's dark low-poly jungle leaves): the jungle kit's leaves carry smooth foliage normals that face
 * up (stalks keep their faces'), each kind has a lighter far level, and the plants' material keeps the back face's
 * normal and lets the sun through.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {Builder, blade, plantGeometry, plantTriangles, tube} from "@/ark-scene/islands/wild/art/jungle-plants";
import {JUNGLE_PLANT_KINDS} from "@/ark-scene/islands/wild/art/jungle-recipe";
import {Color} from "three";

test("a blade's corners: foliage normals, up whichever face is seen, one normal where its corners meet; a stalk's: its faces'", () => {
    const b = new Builder();
    const c = new Color("#2b6326");
    tube(b, [0, 0, 0], [0, 1, 0], 0.03, 0.02, 4, c, 0, 0.5);
    const stalk = b.positions.length / 9;
    blade(b, [0, 1, 0], 0.4, -0.3, 0.8, 0.25, 0.2, (t) => Math.sin(Math.PI * t), {base: c, tip: c, rib: c}, 6, 0.5);
    const g = b.geometry();
    const n = g.getAttribute("normal").array as Float32Array;
    const p = g.getAttribute("position").array as Float32Array;
    // (The stalk's sides stand: their normals level.)
    for (let i = 0; i < stalk * 3; i++) assert.ok(Math.abs(n[i * 3 + 1]) < 0.2, "a stalk's faces stand");
    const at = new Map<string, string>();
    for (let i = stalk * 3; i < p.length / 3; i++) {
        assert.ok(n[i * 3 + 1] > 0.3, `leaf corner ${i} faces up (${n[i * 3 + 1].toFixed(2)})`);
        const key = `${p[i * 3].toFixed(4)},${p[i * 3 + 1].toFixed(4)},${p[i * 3 + 2].toFixed(4)}`;
        const normal = `${n[i * 3].toFixed(4)},${n[i * 3 + 1].toFixed(4)},${n[i * 3 + 2].toFixed(4)}`;
        if (at.has(key)) assert.equal(at.get(key), normal, "one normal where corners meet (smooth, not faceted)");
        at.set(key, normal);
    }
});

test("each kind's far level: fewer triangles, the same kind of plant", () => {
    const near = plantTriangles(0);
    const far = plantTriangles(1);
    for (const kind of JUNGLE_PLANT_KINDS) {
        assert.ok(far[kind] < near[kind] * 0.8, `${kind}: ${near[kind]} → ${far[kind]}`);
        assert.ok(near[kind] <= 260, `${kind}: under the budget`);
        plantGeometry(kind, 1).computeBoundingBox();
        plantGeometry(kind, 0).computeBoundingBox();
        const a = plantGeometry(kind, 0).boundingBox!;
        const b = plantGeometry(kind, 1).boundingBox!;
        assert.ok(Math.abs(a.max.y - b.max.y) < 0.35, `${kind}: as tall`);
    }
});

test("the plants' material: the back face's normal kept, the sun through the leaf", async () => {
    const {plantMaterial} = await import("@/ark-scene/islands/wild/art/jungle-render");
    const {ShaderLib} = await import("three");
    const shader = {uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader};
    plantMaterial().onBeforeCompile(shader as never, null as never);
    assert.match(shader.fragmentShader, /#include <normal_fragment_begin>\s*#ifdef DOUBLE_SIDED\s*normal \*= faceDirection;/);
    assert.match(shader.fragmentShader, /directionalLights\[0\]\.color \* \(0\.03 \+ 0\.35 \* pow\(back, 4\.0\)\)/);
    // (The sky's fill and a rim: a stem is never a void.)
    assert.match(shader.fragmentShader, /uDaylight \* \(0\.1 \+ 0\.2 \* rim \* rim\)/);
});

test("round stems: smooth normals round them, no side painted dark (the tree ferns' trunks were near black)", () => {
    const b = new Builder();
    const c = new Color("#7d6046");
    tube(b, [0, 0, 0], [0, 2, 0], 0.16, 0.11, 8, c, 0, 0.25, 0.75);
    const g = b.geometry();
    const n = g.getAttribute("normal").array as Float32Array;
    const p = g.getAttribute("position").array as Float32Array;
    const col = g.getAttribute("color").array as Float32Array;
    for (let i = 0; i < p.length / 3; i++) {
        // (Each corner's normal points out from the axis, as the corner does.)
        const r = Math.hypot(p[i * 3], p[i * 3 + 2]);
        const dot = (n[i * 3] * p[i * 3] + n[i * 3 + 2] * p[i * 3 + 2]) / r;
        assert.ok(dot > 0.97, `corner ${i}: round (${dot.toFixed(3)})`);
        assert.ok(col[i * 3] >= c.r * 0.75 * 0.8 - 1e-6, "never darker than the foot's darkest shade");
    }
});

test("a slit opens a narrow split at the boundary, never a missing segment (the monstera's black bars)", () => {
    const leaf = (slit?: (t: number, side: number) => boolean) => {
        const b = new Builder();
        const c = new Color("#2b6326");
        blade(b, [0, 0, 0], 0, 0, 1, 0.4, 0, () => 1, {base: c, tip: c, rib: c}, 6, 0.5, {slit});
        return b.geometry().getAttribute("position").array as Float32Array;
    };
    const whole = leaf();
    const split = leaf((t, side) => side > 0 && Math.abs(t - 0.5) < 1e-6);
    assert.equal(split.length, whole.length, "the same triangles");
    // (Along the leaf's length, x: the right half's edge corners near t 0.5 pulled back from it by the gap, both sides.)
    const near = Array.from(split).filter((_, i) => i % 3 === 0).filter((x) => Math.abs(x - 0.5) < 0.05);
    assert.ok(near.some((x) => Math.abs(x - 0.478) < 1e-3) && near.some((x) => Math.abs(x - 0.522) < 1e-3), "the split's two lips");
});

test("the stems' bark: the stem corners marked, fissures, lichen and a darker foot in the plants' material", async () => {
    const stem = plantGeometry("tree-fern", 0).getAttribute("aStem").array as Float32Array;
    assert.ok(stem.some((v) => v > 0.5) && stem.some((v) => v < 0.5), "stems marked, leaves not");
    const {plantMaterial} = await import("@/ark-scene/islands/wild/art/jungle-render");
    const {ShaderLib} = await import("three");
    const shader = {uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader};
    plantMaterial().onBeforeCompile(shader as never, null as never);
    assert.match(shader.vertexShader, /vBark = vec4\(position\.x, barkW\.y \+ barkSeed, position\.z/);
    assert.match(shader.fragmentShader, /float crack = abs\(arkNoise/);
    assert.match(shader.fragmentShader, /float lichen = /);
    assert.match(shader.fragmentShader, /mix\(0\.5, 1\.0, smoothstep\(0\.0, 0\.7, vBark\.w\)\)/);
});
