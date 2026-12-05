/**
 * WEBGPU (2026-12-05, LOOK for coordinator 70: the darkness): a PMREM asked for before the node renderer is up is drawn
 * later (`gpu/webgpu/core.ts`), but of the scene as it was asked for. The lighting's day sky shows its dome, makes its
 * light and hides the dome at once; drawn as the scene was by then, the day's light was black (the sky's light is most
 * of the scene's: WebGPU's forest floor 3/255 against WebGL's 57).
 */
import assert from "node:assert/strict";
import test from "node:test";

// (three's WebGPU build reads two browser globals as it loads.)
const g = globalThis as Record<string, unknown>;
g.self ??= globalThis;
g.GPUShaderStage ??= {VERTEX: 1, FRAGMENT: 2, COMPUTE: 4};

test("a PMREM made before the renderer is up is drawn of the scene as it was asked for, once, then the scene is put back", async () => {
    const {Mesh, MeshBasicNodeMaterial, Scene, Vector3} = await import("three/webgpu");
    const {arkPmremFromScene} = await import("@/ark-scene/gpu/webgpu/core");
    let start: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (start = resolve));
    const scene = new Scene();
    const dome = new Mesh(undefined, new MeshBasicNodeMaterial());
    const sun = new Vector3(1, 2, 3);
    type V = InstanceType<typeof Vector3>;
    const uniforms = {weight: {value: 0}, gain: {value: 1.3}, sun: {value: sun}};
    (dome.material as unknown as {uniforms: typeof uniforms}).uniforms = uniforms;
    dome.visible = false;
    scene.add(dome);
    const drawn: Array<{visible: boolean; weight: unknown; gain: unknown; sun: number[]; y: number}> = [];
    const fake = {
        _renderer: {_initialized: false, init: () => ready, getRenderTarget: () => null, setRenderTarget: () => undefined},
        _setSize: () => undefined,
        _allocateTargets: () => ({depthBuffer: false, texture: {addEventListener: () => undefined}}),
        _sceneToCubeUV: () => drawn.push({visible: dome.visible, weight: uniforms.weight.value, gain: uniforms.gain.value, sun: (uniforms.sun.value as V).toArray(), y: dome.position.y}),
        _blur: () => undefined,
        _applyPMREM: () => undefined,
        _cleanup: () => undefined
    };
    const fromScene = arkPmremFromScene as unknown as (this: unknown, scene: unknown, sigma: number, near: number, far: number) => unknown;

    // (lighting.ts loadDaySky: the dome shown at full weight, the light made, the dome hidden again at once.)
    dome.visible = true;
    dome.position.y = 5;
    uniforms.weight.value = 1;
    uniforms.gain.value = 1;
    fromScene.call(fake, scene, 0, 0.1, 6000);
    dome.visible = false;
    dome.position.y = 0;
    uniforms.gain.value = 1.3;
    sun.set(7, 8, 9);
    assert.equal(drawn.length, 0, "nothing drawn before the renderer is up");

    fake._renderer._initialized = true;
    start();
    await ready;
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(drawn, [{visible: true, weight: 1, gain: 1, sun: [1, 2, 3], y: 5}], "drawn as it was asked for");
    // (The renderer's next render draws what is still pending first (renderer.ts): nothing left, nothing drawn twice.)
    const {drawPendingPmrem} = await import("@/ark-scene/gpu/webgpu/core");
    drawPendingPmrem(fake._renderer);
    assert.equal(drawn.length, 1);
    assert.equal(dome.visible, false);
    assert.equal(dome.position.y, 0);
    assert.equal(uniforms.gain.value, 1.3);
    assert.equal(uniforms.sun.value, sun, "the scene's own vector put back, not a copy");
    assert.deepEqual(sun.toArray(), [7, 8, 9]);
});
