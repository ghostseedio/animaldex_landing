/**
 * WEBGPU (LOOK 12-05, the high tier's GTAO): a depth texture read through a sampler. r170 lays every sampler binding
 * out as "filtering" (bar a comparison: the shadow maps), and native WebGPU allows no filtering sampler with a depth
 * texture: a pipeline sampling the scene's depth (three's GTAO node, its normals from depth) was invalid. A depth
 * texture's sampler that filters nothing (nearest, as a DepthTexture's are) is laid out as "non-filtering", as it is.
 */
type Binding = {isSampler?: boolean; texture?: {isDepthTexture?: boolean; compareFunction?: unknown; minFilter?: number; magFilter?: number} | null};
type LayoutEntry = {binding: number; sampler?: {type?: string}};
type Device = {createBindGroupLayout: (descriptor: {entries: LayoutEntry[]}) => unknown};
type BindingUtils = {backend: {device: Device}; createBindingsLayout: (bindGroup: {bindings: Binding[]}) => unknown; arkDepthSamplers?: boolean};

/** NearestFilter in three (1003): a sampler that filters nothing. */
const NEAREST = 1003;

/** Whether `binding` is a sampler of a depth texture that filters nothing and compares nothing. */
export function nonFilteringDepthSampler(binding: Binding): boolean {
    const texture = binding.isSampler ? binding.texture : null;
    return Boolean(texture?.isDepthTexture) && (texture?.compareFunction ?? null) === null && texture?.minFilter === NEAREST && texture?.magFilter === NEAREST;
}

/** The layouts `utils` makes (the WebGPU backend's binding utilities): a depth texture's nearest sampler non-filtering. */
export function fixDepthSamplers(utils: BindingUtils | null | undefined): void {
    if (!utils || utils.arkDepthSamplers) return;
    utils.arkDepthSamplers = true;
    const createBindingsLayout = utils.createBindingsLayout;
    utils.createBindingsLayout = function (this: BindingUtils, bindGroup) {
        const marked = bindGroup.bindings.map(nonFilteringDepthSampler);
        if (!marked.includes(true)) return createBindingsLayout.call(this, bindGroup);
        // (Its entries are made in the bindings' order, `binding` their index: the layout's call seen on its way.)
        const device = this.backend.device;
        const create = device.createBindGroupLayout;
        device.createBindGroupLayout = (descriptor) => {
            for (const entry of descriptor.entries) if (marked[entry.binding] && entry.sampler) entry.sampler.type = "non-filtering";
            return create.call(device, descriptor);
        };
        try {
            return createBindingsLayout.call(this, bindGroup);
        } finally {
            device.createBindGroupLayout = create;
        }
    };
}

/**
 * The WebGL2 backend (LOOK 12-06, RIG-FIX's flip verdict: GL2 high all black since the GTAO): r170's GLSL builder reads a
 * depth texture as a float only through `texture()` (it adds `.x`); its `texelFetch` (a `.load()`) and `textureLod` (a
 * `.level()`) give the whole vec4 where the node, as WGSL, has a float: "cannot convert from 4-component vector to
 * float", every high-tier post program that reads the scene's depth (the GTAO's normals from depth, its denoise) failed
 * to compile and the chain drew nothing. Those two reads of a depth texture that compares nothing take its `.x` here; a
 * comparison sampler's read is a float already.
 */
type DepthTexture = {isDepthTexture?: boolean; compareFunction?: unknown} | null | undefined;
type GlslBuilder = {
    generateTextureLoad: (texture: DepthTexture, ...rest: unknown[]) => string;
    generateTextureLevel: (texture: DepthTexture, ...rest: unknown[]) => string;
    arkDepthReads?: boolean;
};

/** A read of `texture` as the node has it: a plain depth texture's first channel. */
export const depthRead = (texture: DepthTexture, snippet: string): string => (texture?.isDepthTexture && (texture.compareFunction ?? null) === null ? `${snippet}.x` : snippet);

/** Patches a GLSL builder's class (once): its depth texture loads and level reads as floats. */
export function fixGlDepthReads(builder: GlslBuilder): void {
    const proto = Object.getPrototypeOf(builder) as GlslBuilder;
    if (proto.arkDepthReads) return;
    proto.arkDepthReads = true;
    const load = proto.generateTextureLoad;
    const level = proto.generateTextureLevel;
    proto.generateTextureLoad = function (this: GlslBuilder, texture, ...rest) {
        return depthRead(texture, load.call(this, texture, ...rest));
    };
    proto.generateTextureLevel = function (this: GlslBuilder, texture, ...rest) {
        return depthRead(texture, level.call(this, texture, ...rest));
    };
}

/** The WebGL2 backend's builders patched as they are made (`fixGlDepthReads`). */
export function fixGlBuilders(backend: {createNodeBuilder?: (...args: unknown[]) => unknown}): void {
    // (A backend without the call (the tests' stand-ins) is left as it is.)
    if (typeof backend.createNodeBuilder !== "function") return;
    const make = backend.createNodeBuilder.bind(backend);
    backend.createNodeBuilder = (...args: unknown[]) => {
        const builder = make(...args) as GlslBuilder;
        fixGlDepthReads(builder);
        return builder;
    };
}
