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
});
