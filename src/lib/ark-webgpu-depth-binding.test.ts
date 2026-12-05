/**
 * WEBGPU (2026-12-06, LOOK for coordinator 70): a depth texture's sampler laid out "non-filtering"
 * (`gpu/webgpu/depth-binding.ts`). r170 lays out every sampler as "filtering", and native WebGPU allows none on a depth
 * texture: the high tier's GTAO (three's GTAO node on the scene pass's depth) was an invalid pipeline. Only a nearest,
 * non-comparing depth sampler is changed; the shadow maps' comparison samplers and every other binding are left as r170
 * lays them out.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {fixDepthSamplers, nonFilteringDepthSampler} from "@/ark-scene/gpu/webgpu/depth-binding";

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
