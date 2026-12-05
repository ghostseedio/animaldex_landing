/**
 * WEBGPU core (lane RIG-FIX for PERF, coordinator 70, 12-05): blending and the stencil on r170's WebGPU backend as WebGL
 * draws them (the animals' planar and contact shadows, `ports/rig/planar.ts`, are the first to need both).
 *
 * - Blending. r170's pipeline blends only a `transparent` material (WebGPUPipelineUtils: `transparent === true &&
 *   blending !== NoBlending`); WebGL blends every material but an opaque NormalBlending one (WebGLState.setMaterial).
 *   An opaque material with another blending (the planar shadow: CustomBlending Zero/SrcColor, a multiply, opaque so as
 *   to be drawn last of the opaque list) wrote its colour over the picture. Its pipeline is now made with its blending.
 * - The stencil's two sides. r170 gives a pipeline the material's stencil for front faces only (`stencilBack = {}`:
 *   WebGPU's always/keep); WebGL's stencilFunc/stencilOp are both sides'. Back faces now test and write as the front.
 * - The stencil reference. WebGPU sets it on the pass (`setStencilReference`), and r170 never does: every stencil draw
 *   ran at reference 0. Set before each draw of a material that writes the stencil.
 * - The stencil's clear. r170's RenderContext clears it to 1 (`clearStencilValue`, never set from the renderer's
 *   `getClearStencil()`, 0); WebGL clears to 0. With both, the planar shadow (ref 1, not-equal) never passed.
 */
import {NoBlending, NormalBlending} from "three";

type Mat = {transparent: boolean; blending: number; stencilWrite: boolean; stencilRef: number};
type Descriptor = {depthStencil?: {stencilFront?: Record<string, unknown>; stencilBack?: Record<string, unknown>}};
type Device = {createRenderPipeline: (d: Descriptor) => unknown; createRenderPipelineAsync: (d: Descriptor) => Promise<unknown>; arkStencilSides?: boolean};
type PipelineUtils = {createRenderPipeline: (renderObject: {material: Mat}, promises: unknown) => unknown; arkBlendFixed?: boolean};
export type BlendStencilBackend = {
    device?: Device | null;
    pipelineUtils?: PipelineUtils;
    draw: (renderObject: {material: Mat; context: object}, info: unknown) => unknown;
    beginRender: (renderContext: {clearStencilValue?: number}) => unknown;
    renderer?: {getClearStencil?: () => number};
    get: (key: object) => {currentPass?: {setStencilReference?: (ref: number) => void}};
};

/** Whether WebGL blends this material (all but an opaque NormalBlending one, and NoBlending). */
export function webglBlends(material: Pick<Mat, "transparent" | "blending">): boolean {
    if (material.blending === NoBlending) return false;
    return material.transparent || material.blending !== NormalBlending;
}

/** A pipeline descriptor's back-face stencil as its front's (r170 leaves it empty). */
export function bothStencilSides<D extends Descriptor>(descriptor: D): D {
    const stencil = descriptor.depthStencil;
    if (stencil?.stencilFront && Object.keys(stencil.stencilFront).length && !(stencil.stencilBack && Object.keys(stencil.stencilBack).length)) {
        stencil.stencilBack = {...stencil.stencilFront};
    }
    return descriptor;
}

function fixDevice(device: Device) {
    if (device.arkStencilSides) return;
    device.arkStencilSides = true;
    const make = device.createRenderPipeline;
    const makeAsync = device.createRenderPipelineAsync;
    device.createRenderPipeline = function (this: Device, descriptor: Descriptor) {
        return make.call(this, bothStencilSides(descriptor));
    };
    device.createRenderPipelineAsync = function (this: Device, descriptor: Descriptor) {
        return makeAsync.call(this, bothStencilSides(descriptor));
    };
}

/** The WebGPU backend's blending and stencil, as WebGL's (once a backend: `backend-fixes.ts` fixBackend). */
export function fixBlendStencil(backend: BlendStencilBackend) {
    const utils = backend.pipelineUtils;
    if (utils && !utils.arkBlendFixed) {
        utils.arkBlendFixed = true;
        const create = utils.createRenderPipeline;
        utils.createRenderPipeline = function (this: PipelineUtils, renderObject, promises) {
            if (backend.device) fixDevice(backend.device);
            const material = renderObject.material;
            // (Made as a transparent one's for the call only: the pipeline's key has the blending, not `transparent`.)
            const lift = !material.transparent && webglBlends(material);
            if (lift) material.transparent = true;
            try {
                return create.call(this, renderObject, promises);
            } finally {
                if (lift) material.transparent = false;
            }
        };
    }
    // (The clear's value: r170's RenderContext starts at 1 and nothing sets it from the renderer's, 0 as WebGL's.)
    const begin = backend.beginRender;
    backend.beginRender = function (this: BlendStencilBackend, renderContext) {
        renderContext.clearStencilValue = this.renderer?.getClearStencil?.() ?? 0;
        return begin.call(this, renderContext);
    };
    const draw = backend.draw;
    backend.draw = function (this: BlendStencilBackend, renderObject, info) {
        const material = renderObject.material;
        if (material.stencilWrite) this.get(renderObject.context).currentPass?.setStencilReference?.(material.stencilRef);
        return draw.call(this, renderObject, info);
    };
}

export type GlStencilBackend = {
    clear: (color: boolean, depth: boolean, stencil: boolean, ...rest: unknown[]) => unknown;
    state: {setStencilMask: (mask: number) => void};
    arkStencilClearFixed?: boolean;
};

/**
 * The WebGL2 backend's stencil clear: gl.clear writes only the bits the stencil write mask lets through, and r170 left
 * the last draw's mask (the contact shadow's, 2): bit 1 (the planar shadow's) was never cleared, and from the second
 * frame on the planar shadow failed everywhere it had drawn. All bits, as WebGL's renderer clears them.
 */
export function fixGlStencilClear(backend: GlStencilBackend) {
    if (backend.arkStencilClearFixed) return;
    backend.arkStencilClearFixed = true;
    const clear = backend.clear;
    backend.clear = function (this: GlStencilBackend, color, depth, stencil, ...rest) {
        if (stencil) this.state.setStencilMask(0xffffffff);
        return clear.call(this, color, depth, stencil, ...rest);
    };
}
