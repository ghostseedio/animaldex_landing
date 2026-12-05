/**
 * WEBGPU (2026-12-06, LOOK for coordinator 70): a depth texture's sampler laid out "non-filtering"
 * (`gpu/webgpu/depth-binding.ts`). r170 lays out every sampler as "filtering", and native WebGPU allows none on a depth
 * texture: the high tier's GTAO (three's GTAO node on the scene pass's depth) was an invalid pipeline. Only a nearest,
 * non-comparing depth sampler is changed; the shadow maps' comparison samplers and every other binding are left as r170
 * lays them out.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {depthRead, fixDepthSamplers, fixGlBuilders, nonFilteringDepthSampler} from "@/ark-scene/gpu/webgpu/depth-binding";

const NEAREST = 1003, LINEAR = 1006;
const depth = (over: Record<string, unknown> = {}) => ({isSampler: true, texture: {isDepthTexture: true, compareFunction: null, minFilter: NEAREST, magFilter: NEAREST, ...over}});

test("which samplers are a depth texture's that filter nothing", () => {
    assert.equal(nonFilteringDepthSampler(depth()), true);
    assert.equal(nonFilteringDepthSampler(depth({compareFunction: 515})), false, "a shadow map's comparison");
    assert.equal(nonFilteringDepthSampler(depth({magFilter: LINEAR})), false, "a filtering one");
    assert.equal(nonFilteringDepthSampler(depth({isDepthTexture: false})), false, "a colour texture");
    assert.equal(nonFilteringDepthSampler({isSampler: false, texture: depth().texture}), false, "the texture binding itself");
});

test("the layout made for a group with one: that sampler non-filtering, the others and the device untouched", () => {
    const made: Array<{binding: number; sampler?: {type?: string}}[]> = [];
    const device = {createBindGroupLayout: (descriptor: {entries: {binding: number; sampler?: {type?: string}}[]}) => made.push(descriptor.entries)};
    const create = device.createBindGroupLayout;
    const utils = {
        backend: {device},
        createBindingsLayout(group: {bindings: object[]}) {
            return this.backend.device.createBindGroupLayout({entries: group.bindings.map((_, binding) => ({binding, sampler: {type: "filtering"}}))});
        }
    };
    fixDepthSamplers(utils as never);
    fixDepthSamplers(utils as never);
    utils.createBindingsLayout({bindings: [{isSampler: true, texture: {}}, depth()]});
    utils.createBindingsLayout({bindings: [{isSampler: true, texture: {}}]});
    assert.deepEqual(made.map((entries) => entries.map((e) => e.sampler?.type)), [["filtering", "non-filtering"], ["filtering"]]);
    assert.equal(device.createBindGroupLayout, create, "the device's own call back in place");
});

test("the WebGL2 backend reads a depth texture's loads and levels as a float, as WGSL", () => {
    assert.equal(depthRead({isDepthTexture: true, compareFunction: null}, "texelFetch( t, p, 0 )"), "texelFetch( t, p, 0 ).x");
    assert.equal(depthRead({isDepthTexture: true, compareFunction: 515}, "textureLod( t, p, 0.0 )"), "textureLod( t, p, 0.0 )", "a comparison's read is a float");
    assert.equal(depthRead({isDepthTexture: false}, "texelFetch( t, p, 0 )"), "texelFetch( t, p, 0 )", "a colour texture");
    assert.equal(depthRead(null, "texelFetch( t, p, 0 )"), "texelFetch( t, p, 0 )", "a storage array's load");
    class Builder {
        generateTextureLoad(_t: unknown, name: string) {
            return `texelFetch( ${name} )`;
        }
        generateTextureLevel(_t: unknown, name: string) {
            return `textureLod( ${name} )`;
        }
    }
    assert.doesNotThrow(() => fixGlBuilders({} as never), "a backend without the call: left as it is");
    const backend = {createNodeBuilder: () => new Builder()};
    fixGlBuilders(backend as never);
    const builder = backend.createNodeBuilder() as Builder;
    backend.createNodeBuilder();
    const depth = {isDepthTexture: true, compareFunction: null};
    assert.equal(builder.generateTextureLoad(depth, "d"), "texelFetch( d ).x");
    assert.equal(builder.generateTextureLevel(depth, "d"), "textureLod( d ).x");
    assert.equal(builder.generateTextureLoad({}, "c"), "texelFetch( c )", "patched once: no second .x");
});
