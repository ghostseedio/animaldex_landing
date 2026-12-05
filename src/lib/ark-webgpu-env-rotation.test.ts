/**
 * WEBGPU (2026-12-05, LOOK for coordinator 70): the scene's environment turned by `scene.environmentRotation`
 * (`gpu/webgpu/env-rotation.ts`), as WebGL turns it: r170's node renderer read it unturned (the environment light
 * ~0.55× WebGL's scene-wide). Only a lit material's light from the scene's environment is turned.
 */
import assert from "node:assert/strict";
import test from "node:test";

// (three's WebGPU build reads two browser globals as it loads.)
const g = globalThis as Record<string, unknown>;
g.self ??= globalThis;
g.GPUShaderStage ??= {VERTEX: 1, FRAGMENT: 2, COMPUTE: 4};

test("the turn is the scene's rotation after the x mirror between the two cube frames (identity without an environment)", async () => {
    const {Euler, Matrix3, Matrix4, Texture, Vector3} = await import("three/webgpu");
    const {environmentTurn} = await import("@/ark-scene/gpu/webgpu/env-rotation");
    const rotation = new Euler(0, 1.0942, 0);
    const out = new Matrix3();
    assert.deepEqual(environmentTurn({environment: null, environmentRotation: rotation}, out).elements, new Matrix3().elements);
    environmentTurn({environment: new Texture(), environmentRotation: rotation}, out);
    const expected = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(rotation).multiply(new Matrix4().makeScale(-1, 1, 1)));
    out.elements.forEach((v, i) => assert.ok(Math.abs(v - expected.elements[i]) < 1e-9));
    // (A turn about up: up stays up; unturned, only the x mirror.)
    const up = new Vector3(0, 1, 0).applyMatrix3(out);
    assert.ok(up.distanceTo(new Vector3(0, 1, 0)) < 1e-9);
    environmentTurn({environment: new Texture(), environmentRotation: new Euler()}, out);
    assert.ok(new Vector3(1, 0, 0).applyMatrix3(out).distanceTo(new Vector3(-1, 0, 0)) < 1e-9);
});

test("only a lit material's read of the scene's environment is turned", async () => {
    const {turnsWithScene} = await import("@/ark-scene/gpu/webgpu/env-rotation");
    const getUV = () => null;
    const free = {uvNode: null};
    assert.equal(turnsWithScene(free, {material: {lights: true, envMap: null}, context: {getUV}}), true);
    // Its own envMap (WebGL turns that by the material's rotation, zero in the Ark), unlit (the background), an explicit
    // direction, or no environment context: as it was.
    assert.equal(turnsWithScene(free, {material: {lights: true, envMap: {}}, context: {getUV}}), false);
    assert.equal(turnsWithScene(free, {material: {lights: false, envMap: null}, context: {getUV}}), false);
    assert.equal(turnsWithScene({uvNode: {}}, {material: {lights: true, envMap: null}, context: {getUV}}), false);
    assert.equal(turnsWithScene(free, {material: {lights: true, envMap: null}, context: {}}), false);
});
