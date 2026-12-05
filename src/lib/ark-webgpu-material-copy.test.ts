import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

import "./ark-webgpu-test-globals";
import {Color, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, PointsNodeMaterial, Texture} from "three/webgpu";
import {fixMaterialCopy, NODE_STOCK_PAIRS} from "@/ark-scene/gpu/webgpu/material-copy";

// WEBGPU core (RIG-FIX for PERF, 12-05): r170's NodeMaterial.copy dropped the stock fields, so a clone came back white
// and rough, and every GLTF model (GLTFLoader clones each material) loaded without its skin in the node build.

fixMaterialCopy();

test("a node material's clone keeps its map, colour, roughness and the rest, as the stock material's", () => {
    const map = new Texture();
    const normalMap = new Texture();
    const source = new MeshStandardNodeMaterial({map, normalMap, color: new Color(0.2, 0.4, 0.6), roughness: 0.3, metalness: 0.1, emissive: new Color(0.5, 0, 0), transparent: true, opacity: 0.5});
    const clone = source.clone() as MeshStandardNodeMaterial;
    assert.equal(clone.map, map);
    assert.equal(clone.normalMap, normalMap);
    assert.deepEqual(clone.color.toArray(), [0.2, 0.4, 0.6]);
    assert.notEqual(clone.color, source.color);
    assert.equal(clone.roughness, 0.3);
    assert.equal(clone.metalness, 0.1);
    assert.deepEqual(clone.emissive.toArray(), [0.5, 0, 0]);
    assert.equal(clone.transparent, true);
    assert.equal(clone.opacity, 0.5);
    // The node material's own defines, kept as they were.
    assert.deepEqual(clone.defines, source.defines);
    const physical = new MeshPhysicalNodeMaterial({map, clearcoat: 0.7, roughness: 0.2});
    const copied = physical.clone() as MeshPhysicalNodeMaterial;
    assert.equal(copied.map, map);
    assert.equal(copied.clearcoat, 0.7);
    assert.equal(copied.roughness, 0.2);
    assert.equal((new MeshBasicNodeMaterial({map, color: 0xff0000}).clone() as MeshBasicNodeMaterial).map, map);
    assert.equal((new PointsNodeMaterial({size: 7}).clone() as PointsNodeMaterial).size, 7);
});

test("every node class the shim names after a stock one is fixed, and the shim loads the fix", () => {
    const shim = readFileSync(path.join(process.cwd(), "src/ark-scene/gpu/webgpu/three-shim.ts"), "utf8");
    assert.match(shim, /import "@\/ark-scene\/gpu\/webgpu\/material-copy";/);
    const aliased = Array.from(shim.matchAll(/(\w+NodeMaterial) as (\w+Material)/g)).length;
    assert.equal(NODE_STOCK_PAIRS.length, aliased);
});

test("the shim gives the shader library before the renderer, whose imports come back round to it (webpack order)", () => {
    const shim = readFileSync(path.join(process.cwd(), "src/ark-scene/gpu/webgpu/three-shim.ts"), "utf8");
    const lines = shim.split("\n").filter((l) => /^(export|import) /.test(l) || /^} from /.test(l));
    const at = (pattern: RegExp) => lines.findIndex((l) => pattern.test(l));
    const renderer = at(/ArkWebGPURenderer as WebGLRenderer/);
    assert.equal(renderer, lines.length - 1, "the renderer's re-export is the shim's last import");
    for (const name of ["ShaderChunk", "ShaderLib", "UniformsLib", "UniformsUtils"]) assert.ok(at(new RegExp(`export \\{${name}\\}`)) < renderer, name);
});
