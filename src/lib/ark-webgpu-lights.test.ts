/**
 * WEBGPU (2026-12-05, LOOK for coordinator 70): the scene's shared lighting hook (`gpu/webgpu/lights.ts`). A material
 * names its extra lights and key-light terms in `userData` (its clones keep them: the town's batched and sided copies);
 * a material's build gets a lights node with its extra lights, and its render objects a key of their own (a shared
 * build lit otherwise is another).
 */
import assert from "node:assert/strict";
import test from "node:test";

// (three's WebGPU build reads two browser globals as it loads.)
const g = globalThis as Record<string, unknown>;
g.self ??= globalThis;
g.GPUShaderStage ??= {VERTEX: 1, FRAGMENT: 2, COMPUTE: 4};

test("extra lights and key-light terms by name: kept by clones, in the build's lights and the render objects' key", async () => {
    const {LightingNode, MeshStandardNodeMaterial, NodeMaterial} = await import("three/webgpu");
    const {arkLightsKey, keyLitBy, litBy, registerArkLight} = await import("@/ark-scene/gpu/webgpu/lights");
    const Lighting = LightingNode as unknown as new () => InstanceType<typeof LightingNode>;
    const lamp = new Lighting();
    registerArkLight("test:lamp", () => lamp);
    const material = new MeshStandardNodeMaterial();
    assert.equal(arkLightsKey(material), "");
    litBy(material, "test:lamp");
    litBy(material, "test:lamp");
    keyLitBy(material, "test:key");
    assert.deepEqual(material.userData.arkLights, ["test:lamp"], "named once");
    assert.equal(arkLightsKey(material), "|Ltest:lamp|Ktest:key");
    assert.equal(arkLightsKey(material.clone()), "|Ltest:lamp|Ktest:key", "a clone lit as its source");

    // (The build's lights: the scene's, then the material's own extra lights, in a lights node of its own.)
    const {withArkLights} = await import("@/ark-scene/gpu/webgpu/lights");
    const scene = [new Lighting()];
    const sceneLights = {getLights: () => scene};
    const made: unknown[][] = [];
    const builder = {renderer: {lighting: {createNode: (lights: unknown[]) => (made.push(lights), {lights})}}};
    assert.ok(Object.prototype.hasOwnProperty.call(NodeMaterial.prototype, "setupLights"));
    assert.equal(withArkLights(new MeshStandardNodeMaterial(), sceneLights, builder as never), sceneLights, "a material naming none keeps the scene's lights node");
    assert.equal(made.length, 0);
    withArkLights(material, sceneLights, builder as never);
    assert.deepEqual(made, [[scene[0], lamp]]);
});
