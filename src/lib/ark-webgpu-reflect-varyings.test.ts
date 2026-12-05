/**
 * WEBGPU (2026-12-06, LOOK for coordinator 70): an animal's vertex outputs within Metal's limit. A render pipeline may
 * pass at most 16 interstage values (vertex outputs, `maxInterStageShaderVariables`, Metal's and most GPUs'); one more
 * is an invalid pipeline, and on high the far animals' reflections (`water-reflect-render.ts`: the rig's instanced
 * animal, the look, the reflection, B20) had 17: the frame froze on a stale picture. RIG-FIX's packing (941781082)
 * and the reflection's (one varying) leave 14. Each animal the scene mirrors is built here as the WebGPU build makes it
 * (its ports registered, the sun's shadow and the fog on it) and its WGSL vertex outputs counted.
 */
import "@/lib/ark-webgpu-test-globals";
import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three/webgpu";
import "@/ark-scene/gpu/webgpu/register";
import {animalMaterial} from "@/ark-scene/animal-material";
import {reflectUniforms} from "@/ark-scene/water-reflect-shader";
import {speciesLook} from "@/ark-scene/animal-look";
import {createRequire} from "node:module";
import {bindArkFogScene} from "@/ark-scene/gpu/webgpu/fog";

// (The WebGPU build reads `three` through its shim (`three-shim.ts`): the scene's MeshStandardMaterial is the node one.)
const three = createRequire(import.meta.url)("three") as Record<string, unknown>;

const LIMIT = 16;

/** The vertex outputs of `material` drawn on `mesh`: the `@location`s of its WGSL varyings struct. */
function vertexOutputs(build: () => {mesh: object; material: object}): number {
    const {mesh, material} = build();
    const renderer = new T.WebGPURenderer({canvas: {style: {}, addEventListener() {}, removeEventListener() {}, width: 1, height: 1} as never});
    // (As the scene draws it: the sun's shadow on it, the air's fog.)
    renderer.shadowMap.enabled = true;
    const scene = new T.Scene();
    scene.fog = new T.Fog(0xffffff, 1, 1000);
    bindArkFogScene(scene);
    const sun = new T.DirectionalLight();
    sun.castShadow = true;
    scene.add(sun, sun.target);
    (mesh as {receiveShadow: boolean}).receiveShadow = true;
    scene.add(mesh as never);
    const camera = new T.PerspectiveCamera();
    type Builder = {scene: unknown; material: unknown; camera: unknown; fogNode: unknown; context: {material?: unknown}; lightsNode: unknown; build: () => void; vertexShader: string};
    const builder = (renderer.backend as unknown as {createNodeBuilder: (o: unknown, r: unknown) => Builder}).createNodeBuilder(mesh, renderer);
    builder.scene = scene;
    builder.material = material;
    builder.camera = camera;
    builder.context.material = material;
    builder.lightsNode = renderer.lighting.getNode(scene, camera);
    builder.fogNode = (scene as {fogNode?: unknown}).fogNode ?? null;
    builder.build();
    const varyings = builder.vertexShader.match(/struct VaryingsStruct\s*\{([\s\S]*?)\}/)?.[1] ?? "";
    return (varyings.match(/@location\(/g) ?? []).length;
}

type Kind = {name: string; animated: boolean; level: "near" | "far"; rig: boolean};
/** The scene's animals that mirror (`index.ts` reflectSources: near, far, rigged, far rigged). */
const KINDS: Kind[] = [
    {name: "far", animated: false, level: "far", rig: false},
    {name: "near", animated: true, level: "near", rig: false},
    {name: "rigged", animated: true, level: "near", rig: true},
    {name: "far rigged", animated: false, level: "far", rig: true}
];

/** The scene's instanced animal of `kind` (a species look), its reflection on or off. */
function animal(kind: Kind, reflect: boolean) {
    three.MeshStandardMaterial = T.MeshStandardNodeMaterial;
    const geometry = new T.BoxGeometry();
    const n = 4;
    for (const [name, size] of [["arkInstance", 4], ["arkLook", 4], ["arkCoat", 2], ["arkVary", 4], ["arkPlane", 4]] as const) {
        geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(n * size), size));
    }
    for (const name of ["arkJoints", "arkWeights", "arkRigA", "arkRigB"]) geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 4), 4));
    const map = new T.DataTexture(new Uint8Array(4), 1, 1);
    const look = speciesLook("red-fox", null, 0, geometry);
    const material = animalMaterial({map, behaviour: null, minY: 0, maxY: 1, animated: kind.animated, level: kind.level, rig: kind.rig ? new T.DataTexture(new Float32Array(4), 1, 1) : null, look, reflect: reflect ? reflectUniforms({value: 0}) : null} as never);
    const mesh = new T.InstancedMesh(geometry, material as never, n);
    return {mesh, material};
}

for (const kind of KINDS) {
    test(`the ${kind.name} animal's reflection (instanced, look, sun shadow, fog) passes at most ${LIMIT} vertex outputs`, () => {
        const plain = vertexOutputs(() => animal(kind, false));
        const reflected = vertexOutputs(() => animal(kind, true));
        assert.ok(plain > 0, "the varyings struct is read");
        assert.ok(plain <= LIMIT, `the animal's pipeline: ${plain} vertex outputs (limit ${LIMIT})`);
        assert.ok(reflected <= LIMIT, `the reflection's pipeline: ${reflected} vertex outputs (limit ${LIMIT})`);
    });
}
