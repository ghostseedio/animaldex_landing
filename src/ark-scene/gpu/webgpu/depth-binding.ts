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
