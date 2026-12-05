/**
 * PERF (2026-12-05, WebGPU first view): `gpu/webgpu/core.ts` answers r170's node children from the node's own keys
 * (rather than its generator through the TSL proxy) and keeps a set beside the builder's node lists. Same answers as
 * r170's: the same children in the same order, each node listed once.
 */
import assert from "node:assert/strict";
import test from "node:test";
import "./ark-webgpu-test-globals";
import * as tsl from "three/tsl";
import {NodeBuilder, Texture, WebGPURenderer} from "three/webgpu";
import "@/ark-scene/gpu/webgpu/core";

// r170's getNodeChildren (src/nodes/core/NodeUtils.js), as the reference.
function* r170Children(node: Record<string, unknown>) {
    for (const property in node) {
        if (property.startsWith("_")) continue;
        const object = node[property] as Record<string, unknown> | null;
        if (Array.isArray(object)) {
            for (const child of object) if (child && child.isNode === true) yield child;
        } else if (object && object.isNode === true) {
            yield object;
        } else if (typeof object === "object" && object !== null) {
            for (const key in object) {
                const child = object[key] as {isNode?: boolean} | null;
                if (child && child.isNode === true) yield child;
            }
        }
    }
}

test("a node's children are r170's, asked of the node or of its TSL proxy", () => {
    const a = tsl.uniform(2);
    const made = [
        tsl.add(tsl.float(1), a, tsl.vec3(1, 2, 3).x),
        tsl.mix(tsl.vec3(0), tsl.vec3(1), a.mul(0.5)),
        tsl.vec4(tsl.positionLocal, 1).xyz,
        tsl.uniformArray([1, 2, 3]),
        tsl.Fn(() => tsl.positionLocal.add(1))(),
        tsl.texture(new Texture(), tsl.uv().mul(2)),
    ];
    let compared = 0;
    for (const proxy of made) {
        const node = (proxy as unknown as {getSelf: () => Record<string, unknown> & {getChildren: () => Iterable<unknown>}}).getSelf();
        const expected = Array.from(r170Children(node));
        assert.deepEqual(Array.from((proxy as unknown as {getChildren: () => Iterable<unknown>}).getChildren()), expected);
        assert.deepEqual(Array.from(node.getChildren()), expected);
        assert.ok(Array.isArray(node.getChildren()), "answered by the Ark's list, not r170's generator");
        compared += expected.length;
    }
    assert.ok(compared > 8, "the graphs have children to compare");
});

test("the builder lists each node once, in the order first added, as r170 does", () => {
    const builder = Object.create(NodeBuilder.prototype) as {
        nodes: unknown[];
        sequentialNodes: unknown[];
        hashNodes: Record<string, unknown>;
        addNode: (node: unknown) => void;
        addSequentialNode: (node: unknown) => void;
    };
    builder.nodes = [];
    builder.sequentialNodes = [];
    builder.hashNodes = {};
    const [a, b, c] = [tsl.float(1), tsl.float(2), tsl.uniform(3)].map((n) => (n as unknown as {getSelf: () => unknown}).getSelf());
    for (const node of [a, b, a, c, b, c]) builder.addNode(node);
    assert.deepEqual(builder.nodes, [a, b, c]);
    assert.equal(Object.keys(builder.hashNodes).length, 3);
    builder.nodes.push(tsl.float(9));
    builder.addNode(a);
    assert.equal(builder.nodes.length, 4, "a node pushed by other code is still known");
    builder.nodes = [];
    builder.addNode(a);
    assert.deepEqual(builder.nodes, [a], "a new list starts empty");
    for (const node of [c, c, a]) builder.addSequentialNode(node);
    assert.deepEqual(builder.sequentialNodes, [c, a]);
});

test("a uniform's per-draw value is set on the node itself, as r170 sets it", () => {
    let seen: unknown = null;
    const proxy = tsl.uniform(1).onObjectUpdate(((frame: {n: number}, self: unknown) => {
        seen = self;
        return frame.n * 2;
    }) as never);
    const node = (proxy as unknown as {getSelf: () => {value: number; update: (frame: unknown) => void}}).getSelf();
    node.update({n: 21});
    assert.equal(node.value, 42);
    assert.equal(seen, node, "the callback gets the node itself");
    node.update({n: Number.NaN});
    assert.ok(Number.isNaN(node.value));
    const texture = tsl.texture(new Texture());
    const other = new Texture();
    texture.onObjectUpdate((() => other) as never);
    (texture as unknown as {getSelf: () => {update: (frame: unknown) => void}}).getSelf().update({});
    assert.equal((texture as unknown as {value: unknown}).value, other, "a texture node's value through its own setter");
    const silent = tsl.uniform(5).onObjectUpdate((() => undefined) as never);
    (silent as unknown as {getSelf: () => {update: (frame: unknown) => void}}).getSelf().update({});
    assert.equal((silent as unknown as {value: number}).value, 5, "undefined leaves the value");
});

test("an empty draw is left out before r170's per-object set-up; one with something to draw goes on to r170", () => {
    const direct = (Object.getPrototypeOf(WebGPURenderer.prototype) as {_renderObjectDirect: (...args: unknown[]) => unknown})._renderObjectDirect;
    const geometry = {index: null, attributes: {position: {count: 3}}, drawRange: {start: 0, count: Infinity}};
    const material = {isNodeMaterial: true};
    // (A renderer with nothing set up: r170's own set-up would throw on it.)
    const bare = {};
    const call = (object: object, group: unknown = null) => direct.call(bare, object, material, null, null, null, group, "p");
    assert.equal(call({isInstancedMesh: true, count: 0, geometry}), undefined, "no instance");
    assert.equal(call({isBatchedMesh: true, _multiDrawCount: 0, geometry}), undefined, "a batch with nothing in view");
    assert.equal(call({geometry: {...geometry, drawRange: {start: 3, count: 5}}}), undefined, "an empty range");
    assert.equal(call({geometry}, {start: 6, count: 3}), undefined, "an empty group");
    assert.throws(() => call({isInstancedMesh: true, count: 2, geometry}), "something to draw: on to r170");
});

test("a uniform array read by several builds keeps one upload array, filled from its first build on", () => {
    const vectors = [1, 2, 3].map((x) => ({x, y: 0, z: 0, w: 0}));
    const node = (tsl.uniformArray(vectors as never, "vec4") as unknown as {getSelf: () => {value: Float32Array; setup: (builder: unknown) => unknown}}).getSelf();
    const builder = {getTypeLength: () => 4, changeComponentType: (type: string) => type, getComponentType: () => "float", getNodeProperties: () => ({})} as unknown;
    const setUp = (b: unknown) => {
        node.setup(b);
        return node.value;
    };
    const first = setUp(builder);
    assert.deepEqual(Array.from(first.slice(0, 12)), [1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0], "filled at once, not zeros until an update");
    const second = setUp(builder);
    assert.equal(second, first, "a second build keeps the array its bindings upload");
    assert.equal(second[4], 2);
});

test("a geometry with nothing in it yet is left out of the draws and the pre-compile; one with data, or a counted range, is not", async () => {
    const {noVertices} = await import("@/ark-scene/gpu/webgpu/core");
    assert.equal(noVertices({attributes: {}, index: null, drawRange: {start: 0, count: Infinity}}), true, "a mesh made before its data");
    assert.equal(noVertices({attributes: {position: {count: 3}}, index: null, drawRange: {start: 0, count: Infinity}}), false);
    assert.equal(noVertices({attributes: {}, index: {count: 3}, drawRange: {start: 0, count: Infinity}}), false);
    assert.equal(noVertices({attributes: {}, index: null, drawRange: {start: 0, count: 6}}), false, "drawn by a count (no attribute read)");
    const direct = (Object.getPrototypeOf(WebGPURenderer.prototype) as {_renderObjectDirect: (...args: unknown[]) => unknown})._renderObjectDirect;
    assert.equal(direct.call({}, {geometry: {attributes: {}, index: null, drawRange: {start: 0, count: Infinity}}}, {isNodeMaterial: true}, null, null, null, null, "p"), undefined, "left out before r170's set-up");
});

test("a PointsMaterial cloud is drawn by sized quads over its arrays, made again when its map or attenuation change", async () => {
    const {sizedPointsFor, isPlainCloud} = await import("@/ark-scene/gpu/webgpu/sized-points");
    const {BufferAttribute, BufferGeometry, Points, PointsNodeMaterial, Texture} = await import("three/webgpu");
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(9), 3));
    geometry.setDrawRange(0, 2);
    const material = new PointsNodeMaterial({size: 0.3, vertexColors: true, transparent: true, depthWrite: false});
    const points = new Points(geometry, material);
    points.matrixWorld.makeTranslation(1, 2, 3);
    const first = sizedPointsFor(points, material)!;
    assert.ok(first, "a plain cloud");
    assert.equal((first.geometry.getAttribute("color") as unknown as {array: unknown}).array, geometry.getAttribute("color").array, "its colours' own array");
    assert.equal((first.geometry as unknown as {instanceCount: number}).instanceCount, 2, "its draw range");
    assert.equal(first.matrixWorld.elements[12], 1, "its world matrix");
    const standIn = first.material as unknown as {positionNode: unknown; colorNode: unknown; transparent: boolean; depthWrite: boolean};
    assert.ok(standIn.positionNode && standIn.colorNode && standIn.transparent && !standIn.depthWrite);
    assert.equal(sizedPointsFor(points, material), first, "kept while nothing changes");
    material.map = new Texture();
    assert.notEqual(sizedPointsFor(points, material), first, "a map: made again");
    const ported = new PointsNodeMaterial();
    (ported as unknown as {colorNode: unknown}).colorNode = material.colorNode ?? {};
    assert.equal(isPlainCloud(ported), false, "a port's own point nodes are left to it");
});

test("r170's compileAsync call of the transparents (old signature) is read as the frame's; a throw in a warm-up leaves the renderer drawing", async () => {
    const {restoreAfterCompile} = await import("@/ark-scene/gpu/webgpu/core");
    const proto = Object.getPrototypeOf(WebGPURenderer.prototype) as {_renderTransparents: (...args: unknown[]) => unknown};
    const calls: unknown[][] = [];
    const list = [{}], pairs: unknown[] = [];
    const camera = {isCamera: true}, scene = {isScene: true}, lightsNode = {isNode: true};
    const fake = {_renderObjects: (...args: unknown[]) => calls.push(args), _renderLists: {get: (s: unknown, c: unknown) => (s === scene && c === camera ? {transparent: list, transparentDoublePass: pairs} : {transparent: [], transparentDoublePass: []})}};
    // (compileAsync: (list, camera, scene, lightsNode).)
    proto._renderTransparents.call(fake, list, camera, scene, lightsNode);
    assert.deepEqual(calls, [[list, camera, scene, lightsNode]]);
    calls.length = 0;
    // (The frame's: (list, doubles, camera, scene, lightsNode), as r170.)
    proto._renderTransparents.call(fake, list, [], camera, scene, lightsNode);
    assert.deepEqual(calls, [[list, camera, scene, lightsNode]]);
    const direct = () => {}, pipeline = () => {};
    const r = {_renderObjectDirect: direct, _createObjectPipeline: pipeline, _handleObjectFunction: pipeline as unknown, _currentRenderContext: "warm", _currentRenderObjectFunction: "warm", _compilationPromises: [] as unknown};
    restoreAfterCompile(r, {context: "frame", objectFunction: "frame", promises: null});
    assert.equal(r._handleObjectFunction, direct, "drawing again");
    assert.deepEqual([r._currentRenderContext, r._currentRenderObjectFunction, r._compilationPromises], ["frame", "frame", null]);
});

test("a texture released under a bind group is made again and its group rebuilt, before r170's TODO branch logs it", async () => {
    const {fixBindings} = await import("@/ark-scene/gpu/webgpu/backend-fixes");
    const made: object[] = [];
    const seen: Array<unknown> = [];
    class Bindings {
        backend = {isWebGPUBackend: true, get: (t: object) => (made.includes(t) ? {texture: {}} : {})};
        textures = {updateTexture: (t: object) => made.push(t)};
        _update(group: {bindings: Array<{generation: unknown}>}) {
            seen.push(group.bindings.map((b) => b.generation));
        }
    }
    const bindings = new Bindings();
    fixBindings(bindings as never);
    const skin = {version: 2};
    const other = {version: 1};
    const group = {bindings: [
        {isSampledTexture: true, texture: skin, textureNode: {value: skin}, version: 2, generation: 2},
        // (Swapped to another texture by its node: r170's own update makes it, left alone.)
        {isSampledTexture: true, texture: skin, textureNode: {value: other}, version: 2, generation: 2},
        {isUniformBuffer: true, generation: 7}
    ]};
    bindings._update(group as never);
    assert.deepEqual(made, [skin], "the released texture, once");
    assert.deepEqual(seen, [[null, 2, 7]], "its group rebuilt (generation forgotten)");
    bindings._update(group as never);
    assert.deepEqual(made, [skin], "on the GPU again: left alone");
});
