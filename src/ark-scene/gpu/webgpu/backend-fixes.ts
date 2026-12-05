/**
 * WEBGPU: the fixes three r170's WebGPU backend needs for the scene's buffers and draws (`renderer.ts` puts them on its
 * backend; no `three` here, so the tests load it in Node).
 *
 * r170's attribute upload (`WebGPUAttributeUtils.updateAttribute`):
 * - a part sent (`updateRanges`: the scene's instance lists send only what changed, `streaming/bounds.ts` uploadRange)
 *   was written at the buffer's start, and its offset and length given in bytes where WebGPU reads a typed array's in
 *   elements: the instances drawn in the wrong places;
 * - an array made longer (a list grown, an index replaced by a longer one) was written into the buffer made for the old
 *   one (a draw past the buffer's end throws the frame's whole command buffer away). WebGL's `bufferData` makes it anew;
 *   so does this.
 *
 * r170's batch draw (`WebGPUBackend.draw`, `isBatchedMesh`) calls `drawIndexed` for a batch without an index too: the
 * town's batches (`islands/town/render/batches.ts`, triangles unindexed) read whatever index the draw before had bound,
 * past its end (the frame's command buffer thrown away). Such a batch's draws go to `draw`, its starts being vertices.
 *
 * r170's draw of an object whose pipeline is still being made (`compileAsync` makes them in the background: the scene's
 * shader warming) passed `undefined` to `setPipeline` and threw out of `render`, which then never set its own target
 * back: every frame after drew into its frame buffer, never to the canvas (a blank page). Such an object waits for its
 * pipeline (left out of the frame, as the WebGL build's shader hold does), and a render that throws gives its target back.
 */
import {fixPolygonOffset, type OffsetBackend} from "@/ark-scene/gpu/webgpu/polygon-offset";
import {fixDepthSamplers, fixGlBuilders} from "@/ark-scene/gpu/webgpu/depth-binding";
import {fixBlendStencil, fixGlStencilClear, type BlendStencilBackend, type GlStencilBackend} from "@/ark-scene/gpu/webgpu/blend-stencil";

type Typed = ArrayBufferView & {length: number; BYTES_PER_ELEMENT: number; constructor: unknown};
export type Utils = {
    backend: {device: GPUDevice; get: (o: object) => {buffer?: GPUBuffer}};
    _getBufferAttribute: (a: object) => {array: Typed; updateRanges: Array<{start: number; count: number}>; clearUpdateRanges: () => void};
    createAttribute: (a: object, usage: number) => void;
    updateAttribute: (a: object) => void;
    arkFixed?: boolean;
};

const aligned = (bytes: number) => bytes + ((4 - (bytes % 4)) % 4);

/** Elements [start, end) of `array` into `buffer` at their own place; a tail short of a 4-byte word sent padded. */
function write(device: GPUDevice, buffer: GPUBuffer, array: Typed, start: number, end: number) {
    const per = array.BYTES_PER_ELEMENT;
    const bytes = (end - start) * per;
    if (bytes % 4 === 0) {
        device.queue.writeBuffer(buffer, start * per, array as unknown as BufferSource, start, end - start);
        return;
    }
    const padded = new Uint8Array(aligned(bytes));
    padded.set(new Uint8Array(array.buffer, array.byteOffset + start * per, bytes));
    device.queue.writeBuffer(buffer, start * per, padded);
}

export function fixAttributeUpload(utils: Utils) {
    const proto = Object.getPrototypeOf(utils) as Utils;
    if (proto.arkFixed) return;
    proto.arkFixed = true;
    proto.updateAttribute = function (this: Utils, attribute: object) {
        const bufferAttribute = this._getBufferAttribute(attribute);
        const data = this.backend.get(bufferAttribute);
        const buffer = data.buffer;
        const array = bufferAttribute.array;
        if (!buffer) return;
        // (A 16-bit list is kept as 32-bit by createAttribute (r170: WGSL has no 16-bit attributes): a new 16-bit array
        // put in its place, or one longer than its buffer, gets a new buffer made as the first, as WebGL's bufferData.)
        const sixteen = (array.constructor === Int16Array || array.constructor === Uint16Array) && (attribute as {normalized?: boolean}).normalized === false;
        if (sixteen || aligned(array.byteLength) > buffer.size) {
            const usage = buffer.usage;
            buffer.destroy();
            data.buffer = undefined;
            this.createAttribute(attribute, usage);
            bufferAttribute.clearUpdateRanges();
            return;
        }
        const device = this.backend.device;
        const ranges = bufferAttribute.updateRanges;
        if (ranges.length === 0) {
            write(device, buffer, array, 0, array.length);
            return;
        }
        // (A write starts on a 4-byte word: a narrow list's range widened to whole words.)
        const step = Math.max(1, 4 / array.BYTES_PER_ELEMENT);
        for (const range of ranges) {
            const start = Math.floor(range.start / step) * step;
            const end = Math.min(Math.ceil((range.start + range.count) / step) * step, array.length);
            if (end > start) write(device, buffer, array, start, end);
        }
        bufferAttribute.clearUpdateRanges();
    };
}

/** Set while a batch without an index is drawn: the pass's `drawIndexed` is a plain `draw` meanwhile. */
let unindexedBatch = false;
let encoderFixed = false;

type DrawBackend = {draw: (renderObject: RenderObjectLike, info: unknown) => unknown; get: (o: object) => {pipeline?: unknown}};

/** The WebGPU backend's draw: a batch without an index drawn unindexed, an object whose pipeline is not made yet left out. */
export function fixUnindexedBatches(backend: DrawBackend) {
    if (!encoderFixed && typeof GPURenderPassEncoder !== "undefined") {
        encoderFixed = true;
        const proto = GPURenderPassEncoder.prototype;
        const drawIndexed = proto.drawIndexed;
        proto.drawIndexed = function (this: GPURenderPassEncoder, count: number, instances?: number, first?: number, base?: number, firstInstance?: number) {
            if (unindexedBatch) return this.draw(count, instances, first, firstInstance);
            return drawIndexed.call(this, count, instances, first, base, firstInstance);
        };
    }
    const draw = backend.draw;
    backend.draw = function (this: DrawBackend, renderObject: RenderObjectLike, info: unknown) {
        if (!this.get(renderObject.pipeline).pipeline) return;
        unindexedBatch = renderObject.object.isBatchedMesh === true && renderObject.getIndex() === null;
        try {
            return draw.call(this, renderObject, info);
        } finally {
            unindexedBatch = false;
        }
    };
}

/** Either backend's draw: an instanced mesh drawing none left out (its build shared, its lists bound: `instance-lists.ts`). */
function fixDraws(backend: DrawBackend) {
    const draw = backend.draw;
    backend.draw = function (this: DrawBackend, renderObject: RenderObjectLike, info: unknown) {
        // (r170 draws one of an instanced mesh's none, `count > 1 ? count : 1`: WebGL draws none.)
        if (renderObject.object.isInstancedMesh && renderObject.object.count === 0) return;
        return draw.call(this, renderObject, info);
    };
}

/**
 * The WebGL2 backend's attribute upload wrote an array grown past its buffer into it (`bufferSubData` past the end: a GL
 * error, nothing written): the buffer made anew with the whole array, as WebGL's bufferData.
 */
type GlUtils = {backend: {gl: WebGL2RenderingContext; get: (o: object) => {bufferGPU?: WebGLBuffer; bufferType?: number; version?: number}}; updateAttribute: (a: object) => void; arkFixed?: boolean};
export function fixGlAttributeUpload(utils: GlUtils) {
    const proto = Object.getPrototypeOf(utils) as GlUtils;
    if (proto.arkFixed) return;
    proto.arkFixed = true;
    const update = proto.updateAttribute;
    proto.updateAttribute = function (this: GlUtils, attribute: object) {
        const a = attribute as {isInterleavedBufferAttribute?: boolean; data?: object; array: ArrayBufferView};
        const bufferAttribute = (a.isInterleavedBufferAttribute ? a.data : a) as {version: number; clearUpdateRanges: () => void};
        const data = this.backend.get(bufferAttribute);
        const gl = this.backend.gl;
        if (data.bufferGPU && data.bufferType !== undefined) {
            gl.bindBuffer(data.bufferType, data.bufferGPU);
            const size = gl.getBufferParameter(data.bufferType, gl.BUFFER_SIZE) as number;
            if (a.array.byteLength > size) {
                gl.bufferData(data.bufferType, a.array, gl.DYNAMIC_DRAW);
                gl.bindBuffer(data.bufferType, null);
                bufferAttribute.clearUpdateRanges();
                data.version = bufferAttribute.version;
                return;
            }
            gl.bindBuffer(data.bufferType, null);
        }
        return update.call(this, attribute);
    };
}

type AnyBackend = DrawBackend & {isWebGPUBackend?: boolean; isWebGLBackend?: boolean; attributeUtils?: unknown; arkFixed?: boolean};

/**
 * Every fix the live backend needs, once (`renderer.ts`: at its making and at each frame's render; r170 swaps in its
 * WebGL2 backend at `init` where the browser has no WebGPU, or from the start on `?gpu=webgl2`).
 */
export function fixBackend(backend: AnyBackend) {
    if (backend.arkFixed) return;
    // (The WebGL2 backend makes its utilities at init: on `?gpu=webgl2` it exists from the renderer's making, and fixed
    // then, before them, its fixes were never made. RIG-FIX 12-05.)
    if (backend.isWebGLBackend && !backend.attributeUtils) return;
    backend.arkFixed = true;
    if (backend.isWebGPUBackend) {
        if (backend.attributeUtils) fixAttributeUpload(backend.attributeUtils as Utils);
        fixUnindexedBatches(backend);
        // (CALLS: polygon offset as the pipeline's depth bias; the WebGL2 backend sets it per draw itself.)
        fixPolygonOffset(backend as unknown as OffsetBackend);
        // (RIG-FIX: blending and the stencil (both sides, its reference) as WebGL's, `blend-stencil.ts`.)
        fixBlendStencil(backend as unknown as BlendStencilBackend);
        // (LOOK: a depth texture's nearest sampler laid out non-filtering, `depth-binding.ts`: the GTAO reads the depth.)
        fixDepthSamplers((backend as unknown as {bindingUtils?: Parameters<typeof fixDepthSamplers>[0]}).bindingUtils);
    } else if (backend.isWebGLBackend && backend.attributeUtils) {
        fixGlAttributeUpload(backend.attributeUtils as GlUtils);
        fixGlStencilClear(backend as unknown as GlStencilBackend);
        // (LOOK: a depth texture's loads and level reads as floats, as WGSL's, `depth-binding.ts`: the GTAO reads the depth.)
        fixGlBuilders(backend as unknown as Parameters<typeof fixGlBuilders>[0]);
    }
    fixDraws(backend);
}

export type RenderObjectLike = {object: {isBatchedMesh?: boolean; isInstancedMesh?: boolean; count?: number}; pipeline: object; getIndex: () => unknown};

/**
 * r170 (`Geometries`): an attribute is uploaded once a draw call number (`info.render.calls`, counted afresh each frame),
 * so an attribute let go since (its geometry disposed, or another geometry sharing its index disposed: the ground's
 * tiles) and drawn at the same number as the frame before was never made again: no buffer, `setIndexBuffer` threw and
 * the frame was lost (LOOK 12-05, `ark-ground-71` going home from the tundra: a blank canvas). Made again whenever its
 * buffer is gone; and a disposed geometry is set up afresh when drawn again (r170 kept it as set up, its dispose
 * listener spent: its buffers never let go a second time).
 */
type GeometriesLike = {
    attributes: {has: (attribute: object) => boolean};
    attributeCall: WeakMap<object, number>;
    delete: (geometry: object) => unknown;
    updateAttribute: (attribute: object, type: unknown) => unknown;
    initGeometry: (renderObject: {geometry: {addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void}}) => unknown;
    arkFixed?: boolean;
};
export function fixGeometries(geometries: GeometriesLike) {
    const proto = Object.getPrototypeOf(geometries) as GeometriesLike;
    if (proto.arkFixed) return;
    proto.arkFixed = true;
    const update = proto.updateAttribute;
    proto.updateAttribute = function (this: GeometriesLike, attribute: object, type: unknown) {
        if (!this.attributes.has(attribute)) {
            this.attributeCall.delete(attribute);
            const data = (attribute as {isInterleavedBufferAttribute?: boolean; data?: object}).data;
            if (data) this.attributeCall.delete(data);
        }
        return update.call(this, attribute, type);
    };
    const init = proto.initGeometry;
    proto.initGeometry = function (this: GeometriesLike, renderObject) {
        const out = init.call(this, renderObject);
        const geometry = renderObject.geometry;
        const disposed = () => {
            geometry.removeEventListener("dispose", disposed);
            this.delete(geometry);
        };
        geometry.addEventListener("dispose", disposed);
        return out;
    };
}

/**
 * r170 (`RenderObjects.get`): a render object keeps the geometry its mesh had when it was made. A mesh given another
 * geometry (the ground's tiles between their levels, a released tile's stand-in) went on drawing the old one, and once
 * that was disposed, with its buffers gone, its draw threw (`setIndexBuffer(undefined)`, LOOK 12-05: `ark-ground-71`
 * going home from the tundra, a blank canvas). Now a render object follows its mesh's geometry: the same layout taken
 * over in place, another layout made afresh. A geometry disposed and drawn again (`arkGen`, counted by `core.ts`) has its
 * buffers made again. Either way the next draw refreshes the object (r170 refreshes only what its observer saw change).
 */
type GeometryLike = {arkGen?: number};
type RenderObjectShape = {
    geometry: GeometryLike;
    attributes: unknown;
    vertexBuffers: unknown;
    drawParams: unknown;
    arkGen?: number;
    arkRefresh?: boolean;
    getGeometryCacheKey: () => string;
    getMonitor: () => object;
    dispose: () => void;
};
type RenderObjectsLike = {get: (object: {geometry: GeometryLike}, ...rest: unknown[]) => RenderObjectShape; arkFixed?: boolean};
type MonitorLike = {needsRefresh: (renderObject: RenderObjectShape, frame: unknown) => boolean; arkFixed?: boolean};

function refreshMonitor(renderObject: RenderObjectShape) {
    const proto = Object.getPrototypeOf(renderObject.getMonitor()) as MonitorLike;
    if (proto.arkFixed) return;
    proto.arkFixed = true;
    const needsRefresh = proto.needsRefresh;
    proto.needsRefresh = function (this: MonitorLike, object: RenderObjectShape, frame: unknown) {
        const asked = needsRefresh.call(this, object, frame);
        if (object.arkRefresh) {
            object.arkRefresh = false;
            return true;
        }
        return asked;
    };
}

function anew(renderObject: RenderObjectShape) {
    renderObject.attributes = null;
    renderObject.vertexBuffers = null;
    renderObject.drawParams = null;
    renderObject.arkRefresh = true;
    refreshMonitor(renderObject);
}

export function fixRenderObjects(objects: RenderObjectsLike) {
    const proto = Object.getPrototypeOf(objects) as RenderObjectsLike;
    if (proto.arkFixed) return;
    proto.arkFixed = true;
    const get = proto.get;
    proto.get = function (this: RenderObjectsLike, object, ...rest) {
        let renderObject = get.call(this, object, ...rest);
        const geometry = object.geometry;
        if (!geometry) return renderObject;
        const gen = geometry.arkGen ?? 0;
        if (renderObject.geometry !== geometry) {
            const layout = renderObject.getGeometryCacheKey();
            renderObject.geometry = geometry;
            if (renderObject.getGeometryCacheKey() !== layout) {
                renderObject.dispose();
                renderObject = get.call(this, object, ...rest);
                refreshMonitor(renderObject);
            } else anew(renderObject);
        } else if ((renderObject.arkGen ?? 0) !== gen) anew(renderObject);
        renderObject.arkGen = gen;
        return renderObject;
    };
}

/**
 * r170 (`Bindings._update`, its own TODO at Bindings.js:162): a sampled texture whose GPU texture was released while a
 * bind group still held it (disposed, then drawn again: the near model's skin after a town select, RIG-FIX's item 4)
 * logged "Bindings._update: binding should be available" on WebGPU each time, then made it again and rebuilt the group.
 * Made again here first, the group rebuilt as r170 does (its generation forgotten): the same recovery, without the error.
 */
type SampledBinding = {isSampledTexture?: boolean; isStorageTexture?: boolean; texture: {version: number; isStorageTexture?: boolean}; textureNode?: {value: unknown}; version: number; generation: unknown};
type BindingsLike = {
    backend: {isWebGPUBackend?: boolean; get: (o: object) => {texture?: unknown; externalTexture?: unknown}};
    textures: {updateTexture: (texture: object) => void};
    _update: (bindGroup: {bindings: SampledBinding[]}, bindings: unknown) => unknown;
    arkFixed?: boolean;
};
export function fixBindings(bindings: BindingsLike) {
    const proto = Object.getPrototypeOf(bindings) as BindingsLike;
    if (proto.arkFixed) return;
    proto.arkFixed = true;
    const update = proto._update;
    proto._update = function (this: BindingsLike, bindGroup, list) {
        if (this.backend.isWebGPUBackend === true) {
            for (const binding of bindGroup.bindings) {
                if (!binding.isSampledTexture) continue;
                const texture = binding.texture;
                // (Only the case r170 does not see coming: the same texture at the same version, nothing on the GPU.)
                if (!texture || texture.isStorageTexture || (binding.textureNode && binding.textureNode.value !== texture) || binding.version !== texture.version) continue;
                const data = this.backend.get(texture);
                if (data.texture !== undefined || data.externalTexture !== undefined) continue;
                this.textures.updateTexture(texture);
                binding.generation = null;
            }
        }
        return update.call(this, bindGroup, list);
    };
}
