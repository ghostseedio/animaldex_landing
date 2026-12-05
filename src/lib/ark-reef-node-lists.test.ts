/**
 * WEBGPU (2026-12-06, LOOK for coordinator 70: reef_underwater): the reef's four per-vertex floats in one buffer in the
 * node build (`reef-render.ts` nodeLists). Separate, a shape's seven lists plus its instances' matrices and colours were
 * nine vertex buffers, and WebGPU allows eight: every reef pipeline was invalid. The WebGL build keeps its lists.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {BufferAttribute, BufferGeometry} from "three";
import {nodeLists} from "@/ark-scene/reef-render";

const NAMES = ["arkOwn", "arkShade", "arkSway", "arkPattern"];
const shape = () => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(9), 3));
    g.setAttribute("arkColour", new BufferAttribute(new Float32Array(9), 3));
    NAMES.forEach((name, k) => g.setAttribute(name, new BufferAttribute(new Float32Array([k, k + 0.25, k + 0.5]), 1)));
    return g;
};
const buffers = (g: BufferGeometry) => new Set(Object.values(g.attributes).map((a) => ("data" in a ? a.data : a))).size;

test("the node build: one buffer for the four floats, each read as it was", () => {
    const was = process.env.ARK_GPU;
    process.env.ARK_GPU = "webgpu";
    try {
        const g = nodeLists(shape());
        assert.equal(buffers(g), 4, "position, normal, colour and the four floats: with the instances' two, six of eight");
        NAMES.forEach((name, k) => assert.deepEqual([0, 1, 2].map((i) => g.getAttribute(name).getX(i)), [k, k + 0.25, k + 0.5], name));
    } finally {
        if (was === undefined) delete process.env.ARK_GPU;
        else process.env.ARK_GPU = was;
    }
});

test("the WebGL build: the lists as they are", () => {
    assert.equal(buffers(nodeLists(shape())), 7);
});
