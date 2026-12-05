/**
 * WEBGPU (lane CALLS, 12-05): a material's polygon offset drawn as WebGL draws it (`gpu/webgpu/polygon-offset.ts`): the
 * pipeline's depth bias (whole units, the factor as the slope scale) on triangles only; part of the pipeline's key, the
 * keys without an offset unchanged; a render object's pipeline made again when its offset changes at run time.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {depthBiasOf, fixPolygonOffset, offsetKey, withDepthBias, type OffsetBackend} from "@/ark-scene/gpu/webgpu/polygon-offset";

test("the bias: units rounded to a whole number, the factor as the slope scale; none when off or both 0; triangles only", () => {
    assert.deepEqual(depthBiasOf({polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5}, "triangle-list"), {depthBias: -2, depthBiasSlopeScale: -2.5});
    assert.equal(depthBiasOf({polygonOffset: false, polygonOffsetFactor: -2, polygonOffsetUnits: -2}, "triangle-list"), null);
    assert.equal(depthBiasOf({polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 0}, "triangle-list"), null);
    assert.equal(depthBiasOf({polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}, "line-list"), null);
    assert.equal(depthBiasOf({polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}, "point-list"), null);
    assert.equal(offsetKey({polygonOffset: false}), "");
    assert.equal(offsetKey({polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 0}), "");
    assert.equal(offsetKey({polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4}), ",po-4/-4");
    // (Only where the pipeline tests depth.)
    const plain = {primitive: {topology: "triangle-list"}};
    assert.equal(withDepthBias(plain, {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), plain);
    const deep = withDepthBias({primitive: {topology: "triangle-list"}, depthStencil: {depthBias: 0}}, {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
    assert.deepEqual(deep.depthStencil, {depthBias: -2, depthBiasSlopeScale: -2});
});

function fakeBackend() {
    const made: Array<Record<string, unknown> | undefined> = [];
    const device = {
        createRenderPipeline: (d: {depthStencil?: Record<string, unknown>}) => made.push(d.depthStencil && {...d.depthStencil}),
        createRenderPipelineAsync: async (d: {depthStencil?: Record<string, unknown>}) => made.push(d.depthStencil && {...d.depthStencil})
    };
    const backend: OffsetBackend = {
        device,
        getRenderCacheKey: () => "base",
        // (r170's own: true when the material is new to the render object, false after.)
        needsRenderUpdate: (() => {
            const seen = new WeakSet<object>();
            return (ro: {material: object}) => (seen.has(ro.material) ? false : (seen.add(ro.material), true));
        })(),
        pipelineUtils: {
            createRenderPipeline(renderObject: {material: object}, promises: unknown) {
                const descriptor = {primitive: {topology: "triangle-list"}, depthStencil: {depthWriteEnabled: false}};
                if (promises === null) device.createRenderPipeline(descriptor);
                else void device.createRenderPipelineAsync(descriptor);
                return renderObject;
            }
        }
    };
    fixPolygonOffset(backend);
    return {backend, made, device};
}

test("the pipeline is made with the bias (sync and async), the device's makers given back after; the key carries it", () => {
    const {backend, made, device} = fakeBackend();
    const create = device.createRenderPipeline;
    const decal = {material: {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}};
    const plain = {material: {polygonOffset: false}};
    backend.pipelineUtils!.createRenderPipeline(decal, null);
    backend.pipelineUtils!.createRenderPipeline(decal, []);
    backend.pipelineUtils!.createRenderPipeline(plain, null);
    assert.deepEqual(made, [{depthWriteEnabled: false, depthBias: -2, depthBiasSlopeScale: -2}, {depthWriteEnabled: false, depthBias: -2, depthBiasSlopeScale: -2}, {depthWriteEnabled: false}]);
    assert.equal(device.createRenderPipeline, create);
    assert.equal(backend.getRenderCacheKey(decal), "base,po-2/-2");
    assert.equal(backend.getRenderCacheKey(plain), "base");
});

test("an offset changed at run time: the render object's pipeline looked at again (once); unchanged: not", () => {
    const {backend} = fakeBackend();
    const material = {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2};
    const ro = {material};
    assert.equal(backend.needsRenderUpdate(ro), true);
    assert.equal(backend.needsRenderUpdate(ro), false);
    material.polygonOffsetUnits = -6;
    assert.equal(backend.needsRenderUpdate(ro), true);
    assert.equal(backend.needsRenderUpdate(ro), false);
    material.polygonOffset = false;
    assert.equal(backend.needsRenderUpdate(ro), true);
    assert.equal(backend.needsRenderUpdate(ro), false);
});
