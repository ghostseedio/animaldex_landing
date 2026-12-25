import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {MeshStandardMaterial, Vector3, type Color, type Vector4} from "three";
import {wearOwnCoat} from "@/ark-scene/lite/own-coat";
import {drawnColour} from "@/ark-scene/pet-coat-colour";

const box = {min: new Vector3(-0.1, -0.3, -0.5), max: new Vector3(0.1, 0.3, 0.5)};
/** The parts of three's own shaders it hangs on. */
const blank = () => ({
    uniforms: {} as Record<string, {value: unknown}>,
    vertexShader: "#include <common>\nvoid main() {\n#include <begin_vertex>\n}",
    fragmentShader: "#include <common>\nvoid main() {\n#include <map_fragment>\n}"
});
const worn = (material: MeshStandardMaterial) => {
    const shader = blank();
    material.onBeforeCompile(shader as never, null as never);
    return shader;
};

test("Ark Lite draws a plain cat and dog in their own coat, in the colours of the 3D Ark", () => {
    for (const slug of ["domestic-dog", "domestic-cat"]) {
        const material = new MeshStandardMaterial();
        assert.equal(wearOwnCoat(material, slug, {base: "#181211", second: "#6c3d27", white: 0.3}, box), true);
        const shader = worn(material);
        const fur = shader.uniforms.arkFur.value as Color;
        const [r, g, b] = drawnColour("#181211");
        assert.equal(fur.getHexString(), [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""));
        const skin = shader.uniforms.arkFurSkin.value as Vector4;
        assert.equal(skin.z, 0.3);
        assert.equal(skin.w, 0, "not a ginger: its kind's skin is recoloured");
        assert.deepEqual((shader.uniforms.arkFurBox.value as Vector4).toArray().map((v) => Math.round(v * 100) / 100), [-0.3, -0.5, 0.6, 1]);
        // Hung on both shaders, once each, and every name that crosses over is in both.
        assert.equal(shader.vertexShader.split("vArkFurAt =").length, 2);
        assert.equal(shader.fragmentShader.split("diffuseColor.rgb = mix(").length, 2);
        for (const text of [shader.vertexShader, shader.fragmentShader]) assert.match(text, /varying vec2 vArkFurAt;/);
    }
});

test("a ginger keeps its kind's skin, and only its white is laid over it", () => {
    const material = new MeshStandardMaterial();
    assert.equal(wearOwnCoat(material, "domestic-cat", {base: "#a47041", second: null, white: 0.53}, box), true);
    const skin = worn(material).uniforms.arkFurSkin.value as Vector4;
    assert.equal(skin.w, 1);
    assert.equal(skin.z, 0.53);
});

test("no coat read, or another kind: three's own shader, untouched", () => {
    const plain = new MeshStandardMaterial();
    const hook = plain.onBeforeCompile;
    assert.equal(wearOwnCoat(plain, "domestic-dog", null, box), false);
    assert.equal(wearOwnCoat(plain, "domestic-cat-black", {base: "#181211", second: null, white: 0}, box), false);
    assert.equal(wearOwnCoat(plain, "bengal-tiger", {base: "#181211", second: null, white: 0}, box), false);
    assert.equal(plain.onBeforeCompile, hook);
});

test("the stage lets the animal wear it, asleep as its card says, and goes on while somebody reads", () => {
    const stage = readFileSync(new URL("../ark-scene/lite/arrival-stage.ts", import.meta.url), "utf8");
    assert.match(stage, /wearOwnCoat\(material, slug, animal\.coat, box\);/);
    assert.match(stage, /awakeAt\(profile, animal\.activity as never, islandHours\(arkNowMs\(\)\), arkSleepOf\(animal\)\)/);
    const alive = Number(/const LITE_STAGE_ALIVE = (\d+);/.exec(stage)?.[1]);
    assert.ok(alive >= 600, `it holds still after ${alive} s`);
});
