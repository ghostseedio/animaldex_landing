/**
 * WEBGPU core (RIG-FIX for PERF, coordinator 70, 12-05): blending and the stencil as WebGL draws them, on both node
 * backends (`gpu/webgpu/blend-stencil.ts`). Pictures: the animals' planar and contact shadows in the rig harness, 0.000/255
 * against WebGL on WebGPU and on the WebGL2 backend (ports/rig/README.md).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {CustomBlending, NoBlending, NormalBlending, AdditiveBlending} from "three";
import {bothStencilSides, fixBlendStencil, fixGlStencilClear, webglBlends, type BlendStencilBackend, type GlStencilBackend} from "@/ark-scene/gpu/webgpu/blend-stencil";
import {fixBackend} from "@/ark-scene/gpu/webgpu/backend-fixes";

test("blending as WebGL's: every material but an opaque NormalBlending one, and never NoBlending", () => {
    assert.equal(webglBlends({transparent: false, blending: NormalBlending}), false);
    assert.equal(webglBlends({transparent: true, blending: NormalBlending}), true);
    assert.equal(webglBlends({transparent: false, blending: CustomBlending}), true);
    assert.equal(webglBlends({transparent: false, blending: AdditiveBlending}), true);
    assert.equal(webglBlends({transparent: true, blending: NoBlending}), false);
});

test("a pipeline's back-face stencil is its front's; a pipeline without a stencil is left as it is", () => {
    const front = {compare: "not-equal", failOp: "keep", depthFailOp: "keep", passOp: "replace"};
    assert.deepEqual(bothStencilSides({depthStencil: {stencilFront: front, stencilBack: {}}}).depthStencil?.stencilBack, front);
    assert.deepEqual(bothStencilSides({depthStencil: {stencilFront: {}, stencilBack: {}}}).depthStencil?.stencilBack, {});
    assert.deepEqual(bothStencilSides({}), {});
});

test("WebGPU: an opaque multiply's pipeline made with its blending, the material given back; the stencil reference set per draw; the stencil cleared to the renderer's value", () => {
    const seen: Array<{transparent: boolean; front?: unknown; back?: unknown}> = [];
    const references: number[] = [];
    const pass = {setStencilReference: (ref: number) => references.push(ref)};
    const device = {
        createRenderPipeline: (d: {depthStencil?: {stencilFront?: unknown; stencilBack?: unknown}}) => seen.push({transparent: false, front: d.depthStencil?.stencilFront, back: d.depthStencil?.stencilBack}),
        createRenderPipelineAsync: async () => null
    };
    const backend = {
        device,
        renderer: {getClearStencil: () => 0},
        pipelineUtils: {
            createRenderPipeline(renderObject: {material: {transparent: boolean}}) {
                seen.push({transparent: renderObject.material.transparent});
                device.createRenderPipeline({depthStencil: {stencilFront: {compare: "not-equal"}, stencilBack: {}}});
            }
        },
        draw: (_renderObject: unknown, _info: unknown): unknown => undefined,
        beginRender: (context: {clearStencilValue?: number}) => context.clearStencilValue,
        get: () => ({currentPass: pass})
    };
    fixBlendStencil(backend as unknown as BlendStencilBackend);
    const planar = {transparent: false, blending: CustomBlending, stencilWrite: true, stencilRef: 1};
    backend.pipelineUtils.createRenderPipeline({material: planar});
    assert.equal(seen[0].transparent, true, "made as a blending one");
    assert.deepEqual(seen[1].back, {compare: "not-equal"}, "both sides");
    assert.equal(planar.transparent, false, "the material as it was");
    const ground = {transparent: false, blending: NormalBlending, stencilWrite: false, stencilRef: 0};
    backend.pipelineUtils.createRenderPipeline({material: ground});
    assert.equal(seen[2].transparent, false, "an opaque normal one is not blended");
    backend.draw({material: planar, context: {}} as never, null);
    backend.draw({material: ground, context: {}} as never, null);
    backend.draw({material: {...planar, stencilRef: 2}, context: {}} as never, null);
    assert.deepEqual(references, [1, 2]);
    // (r170's RenderContext starts at 1.)
    assert.equal(backend.beginRender({clearStencilValue: 1}), 0);
});

test("WebGL2: the stencil cleared with every bit writable (the last draw's mask left the planar shadow's bit set)", () => {
    const calls: string[] = [];
    const backend = {
        clear: (_c: boolean, _d: boolean, stencil: boolean) => calls.push(`clear ${stencil}`),
        state: {setStencilMask: (mask: number) => calls.push(`mask ${mask >>> 0}`)}
    };
    fixGlStencilClear(backend as unknown as GlStencilBackend);
    backend.clear(true, true, true);
    backend.clear(true, true, false);
    assert.deepEqual(calls, [`mask ${0xffffffff}`, "clear true", "clear false"]);
});

test("a WebGL2 backend made before its init is fixed once it has its utilities (?gpu=webgl2)", () => {
    const backend = {isWebGLBackend: true, draw: () => undefined, clear: () => undefined} as Record<string, unknown>;
    fixBackend(backend as never);
    assert.equal(backend.arkFixed, undefined, "not yet: no utilities");
    backend.attributeUtils = {};
    backend.state = {setStencilMask: () => undefined};
    fixBackend(backend as never);
    assert.equal(backend.arkFixed, true);
    assert.equal(backend.arkStencilClearFixed, true);
});
