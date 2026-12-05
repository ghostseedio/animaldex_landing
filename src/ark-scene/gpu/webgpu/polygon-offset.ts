/**
 * WEBGPU (lane CALLS, 12-05): a material's polygon offset as WebGL draws it. r170's WebGPU backend never reads
 * `polygonOffset` (its pipelines have no depth bias, and the render cache key leaves the offset out), so every decal
 * the scene lays on the ground or a surface with an offset (marks, contact shadows, meal traces, prints, stains, the
 * selection rings) fought the ground under it. Here the pipeline gets WebGPU's depth bias, which is GL's polygon offset
 * in the same terms (`depthBias` = units of the depth format's least step, `depthBiasSlopeScale` = factor × the slope),
 * on triangles only (WebGPU rejects a bias on lines and points), and the offset is part of the cache key.
 *
 * No `three` here (the tests load it in Node): `renderer.ts` installs it on the backend.
 */
type OffsetMaterial = {polygonOffset?: boolean; polygonOffsetFactor?: number; polygonOffsetUnits?: number};
type Descriptor = {primitive?: {topology?: string}; depthStencil?: {depthBias?: number; depthBiasSlopeScale?: number; [field: string]: unknown}};
type Device = {createRenderPipeline: (d: Descriptor) => unknown; createRenderPipelineAsync: (d: Descriptor) => Promise<unknown>};
type RenderObject = {material: OffsetMaterial};
export type OffsetBackend = {
    device?: Device | null;
    getRenderCacheKey: (renderObject: RenderObject) => string;
    needsRenderUpdate: (renderObject: RenderObject) => boolean;
    pipelineUtils?: {createRenderPipeline: (renderObject: RenderObject, promises: unknown) => unknown; arkOffset?: boolean} | null;
};

/** The depth bias for a material on a topology, or null (none, or not triangles). */
export function depthBiasOf(material: OffsetMaterial, topology: string | undefined): {depthBias: number; depthBiasSlopeScale: number} | null {
    if (!material.polygonOffset) return null;
    if (topology !== undefined && topology !== "triangle-list" && topology !== "triangle-strip") return null;
    const depthBias = Math.round(material.polygonOffsetUnits ?? 0);
    const depthBiasSlopeScale = material.polygonOffsetFactor ?? 0;
    return depthBias || depthBiasSlopeScale ? {depthBias, depthBiasSlopeScale} : null;
}

/** The offset's part of a pipeline's key ("" for none: the keys of the pipelines without one are as before). */
export function offsetKey(material: OffsetMaterial): string {
    const bias = depthBiasOf(material, undefined);
    return bias ? `,po${bias.depthBiasSlopeScale}/${bias.depthBias}` : "";
}

/** The descriptor with the material's bias (when it has one and the descriptor tests depth). */
export function withDepthBias<D extends Descriptor>(descriptor: D, material: OffsetMaterial): D {
    const bias = descriptor.depthStencil ? depthBiasOf(material, descriptor.primitive?.topology) : null;
    if (!bias) return descriptor;
    return {...descriptor, depthStencil: {...descriptor.depthStencil, ...bias}};
}

export function fixPolygonOffset(backend: OffsetBackend) {
    const utils = backend.pipelineUtils;
    if (!utils || utils.arkOffset) return;
    utils.arkOffset = true;
    const cacheKey = backend.getRenderCacheKey.bind(backend);
    backend.getRenderCacheKey = (renderObject) => cacheKey(renderObject) + offsetKey(renderObject.material);
    // (A render object's pipeline is looked at again only when one of the material's listed fields changes: an offset
    // changed at run time (on or off, or its values) is one of them here.)
    const drawnWith = new WeakMap<RenderObject, string>();
    const needs = backend.needsRenderUpdate.bind(backend);
    backend.needsRenderUpdate = (renderObject) => {
        const key = offsetKey(renderObject.material);
        const was = drawnWith.get(renderObject);
        drawnWith.set(renderObject, key);
        return needs(renderObject) || (was !== undefined && was !== key);
    };
    const create = utils.createRenderPipeline.bind(utils);
    utils.createRenderPipeline = (renderObject, promises) => {
        const device = backend.device;
        const material = renderObject.material;
        if (!device || !depthBiasOf(material, undefined)) return create(renderObject, promises);
        // (The descriptor is made and handed to the device inside the call, the async one in its promise's executor:
        // the device's two makers carry the bias for just this call.)
        const sync = device.createRenderPipeline;
        const async = device.createRenderPipelineAsync;
        device.createRenderPipeline = (d) => sync.call(device, withDepthBias(d, material));
        device.createRenderPipelineAsync = (d) => async.call(device, withDepthBias(d, material));
        try {
            return create(renderObject, promises);
        } finally {
            device.createRenderPipeline = sync;
            device.createRenderPipelineAsync = async;
        }
    };
}
