/**
 * WEBGPU (2026-12-05): the node build's attribute upload (`gpu/webgpu/backend-fixes.ts`, r170's own wrote every part sent at
 * the buffer's start and kept a grown list in its old buffer): parts at their own place in bytes, whole 4-byte words,
 * a longer or 16-bit array a new buffer.
 */
import assert from "node:assert/strict";
import test from "node:test";
import "./ark-webgpu-test-globals";
import {fixAttributeUpload} from "@/ark-scene/gpu/webgpu/backend-fixes";

type Write = {offset: number; bytes: number[]};
function fakeUtils() {
    const writes: Write[] = [];
    const made: Array<{size: number; usage: number}> = [];
    const destroyed: number[] = [];
    const store = new Map<object, {buffer?: {size: number; usage: number; destroy: () => void}}>();
    const buffer = (size: number, usage: number) => {
        const b = {size, usage, destroy: () => destroyed.push(size)};
        made.push({size, usage});
        return b;
    };
    const device = {queue: {writeBuffer: (_b: unknown, offset: number, data: ArrayBufferView & {BYTES_PER_ELEMENT?: number}, dataOffset = 0, size?: number) => {
        const per = data.BYTES_PER_ELEMENT ?? 1;
        const bytes = new Uint8Array(data.buffer, data.byteOffset + dataOffset * per, size === undefined ? data.byteLength - dataOffset * per : size * per);
        writes.push({offset, bytes: Array.from(bytes)});
    }}};
    class Utils {
        backend = {device, get: (o: object) => store.get(o) ?? (store.set(o, {}), store.get(o)!)};
        _getBufferAttribute(a: object) {
            return a;
        }
        createAttribute(a: {array: ArrayBufferView}, usage: number) {
            const data = this.backend.get(a);
            if (!data.buffer) data.buffer = buffer(a.array.byteLength + ((4 - (a.array.byteLength % 4)) % 4), usage);
        }
        updateAttribute(_a: object) {
            throw new Error("r170's own");
        }
    }
    const utils = new Utils();
    fixAttributeUpload(utils as never);
    return {utils, writes, made, destroyed};
}
function attribute<A extends ArrayBufferView & {length: number}>(array: A, normalized = false) {
    const ranges: Array<{start: number; count: number}> = [];
    return {array, normalized, updateRanges: ranges, clearUpdateRanges: () => (ranges.length = 0), addUpdateRange: (start: number, count: number) => ranges.push({start, count})};
}

test("a part sent is written at its own place in the buffer (bytes), the rest untouched", () => {
    const {utils, writes} = fakeUtils();
    const a = attribute(new Float32Array(16));
    utils.createAttribute(a as never, 7);
    a.array[9] = 1;
    a.addUpdateRange(8, 4);
    utils.updateAttribute(a as never);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].offset, 32);
    assert.equal(writes[0].bytes.length, 16);
    assert.deepEqual(writes[0].bytes.slice(4, 8), Array.from(new Uint8Array(new Float32Array([1]).buffer)));
    assert.equal(a.updateRanges.length, 0);
});

test("a narrow list's part is widened to whole 4-byte words, a short tail padded", () => {
    const {utils, writes} = fakeUtils();
    const a = attribute(new Uint8Array(10), true);
    utils.createAttribute(a as never, 7);
    a.addUpdateRange(5, 2);
    a.addUpdateRange(9, 1);
    utils.updateAttribute(a as never);
    assert.deepEqual(writes.map((w) => [w.offset, w.bytes.length]), [[4, 4], [8, 4]]);
});

test("a list grown past its buffer gets a new one, made with the same use, the old destroyed", () => {
    const {utils, writes, made, destroyed} = fakeUtils();
    const a = attribute(new Float32Array(4));
    utils.createAttribute(a as never, 9);
    a.array = new Float32Array(8);
    utils.updateAttribute(a as never);
    assert.deepEqual(made, [{size: 16, usage: 9}, {size: 32, usage: 9}]);
    assert.deepEqual(destroyed, [16]);
    assert.equal(writes.length, 0);
});

test("a 16-bit list put in place of the 32-bit copy is made anew (r170 keeps them 32-bit); a normalized one written", () => {
    const {utils, made, writes} = fakeUtils();
    const index = attribute(new Uint32Array(6));
    utils.createAttribute(index as never, 3);
    index.array = new Uint16Array(6) as never;
    utils.updateAttribute(index as never);
    assert.equal(made.length, 2);
    const colours = attribute(new Uint16Array(6), true);
    utils.createAttribute(colours as never, 3);
    utils.updateAttribute(colours as never);
    assert.equal(made.length, 3);
    assert.deepEqual(writes.map((w) => [w.offset, w.bytes.length]), [[0, 12]]);
});

test("instanced meshes share one build (keyed instanced, with colours or not) and each binds its own lists as drawn", async () => {
    const {fixInstanceSlots, instanceColumn, instanceColour} = await import("@/ark-scene/gpu/webgpu/instance-lists");
    const {InstancedBufferAttribute} = await import("three/webgpu");
    type Attr = {isInterleavedBufferAttribute?: boolean; data?: {array: unknown; version: number}; offset?: number};
    const stock: Record<string, unknown> = {id: 1, isNodeMaterial: true, colorNode: null};
    const column = (k: 0 | 1 | 2 | 3) => ({name: `nodeAttribute${k}`, node: instanceColumn(k) as unknown as object});
    const nodeAttributes = [{name: "position", node: null}, column(0), column(1), column(2), column(3), {name: "colour", node: instanceColour() as unknown as object}];
    class RenderObject {
        attributes: Attr[] | null = null;
        vertexBuffers: unknown[] | null = null;
        initialCacheKey: unknown;
        geometry = {getAttribute: (name: string) => (name === "position" ? ({name} as Attr) : undefined)};
        constructor(
            public object: Record<string, unknown>,
            public material: Record<string, unknown> = stock
        ) {
            this.initialCacheKey = this.getCacheKey();
        }
        getMaterialCacheKey(): unknown {
            // (As r170: a batch keyed on its textures, an instanced mesh past one instance on its uuid.)
            const o = this.object as {isBatchedMesh?: boolean; _matricesTexture?: {uuid: string}; _colorsTexture?: {uuid: string} | null; count?: number; uuid?: string};
            if (o.isBatchedMesh) return `m${o._matricesTexture?.uuid}${o._colorsTexture ? o._colorsTexture.uuid : ""}`;
            return `m${(o.count as number) > 1 ? o.uuid : ""}`;
        }
        getCacheKey() {
            return String(this.getMaterialCacheKey());
        }
        getNodeBuilderState() {
            return {nodeAttributes};
        }
        getAttributes(): Attr[] {
            throw new Error("replaced");
        }
    }
    class RenderObjects {
        createRenderObject(object: Record<string, unknown>, material?: Record<string, unknown>) {
            return new RenderObject(object, material);
        }
    }
    const objects = new RenderObjects();
    fixInstanceSlots(objects);
    const list = (n: number) => new InstancedBufferAttribute(new Float32Array(16 * n), 16);
    const a = {isInstancedMesh: true, uuid: "a", count: 40, instanceMatrix: list(40), instanceColor: null as object | null};
    const b = {isInstancedMesh: true, uuid: "b", count: 900, instanceMatrix: list(900), instanceColor: null};
    const plain = {uuid: "p", count: 1};
    const ra = objects.createRenderObject(a), rb = objects.createRenderObject(b), rp = objects.createRenderObject(plain);
    assert.equal(ra.initialCacheKey, rb.initialCacheKey, "one build for both");
    assert.notEqual(ra.initialCacheKey, rp.initialCacheKey, "instanced or not: two builds");
    assert.equal(ra.getMaterialCacheKey(), "m|i");
    assert.equal(a.count, 40, "its count kept");
    // A material with nodes or a key of its own (a port's graph may hold its own values): its build is its own.
    const portedA = {id: 7, isNodeMaterial: true, colorNode: {}}, portedB = {id: 8, isNodeMaterial: true, customProgramCacheKey: () => "ark-x"};
    const keyOf = (o: Record<string, unknown>, m: Record<string, unknown>) => objects.createRenderObject(o, m).initialCacheKey;
    assert.notEqual(keyOf(a, portedA), keyOf(b, {...portedA, id: 9}), "two ported materials: two builds");
    assert.equal(keyOf(a, portedA), keyOf(b, portedA), "one ported material on two meshes: one build");
    assert.equal(keyOf(plain, portedB), "m|m8");
    // Batches: r170's key takes each batch's textures (stand-ins for the call): one build, the batch's own textures kept.
    const batchA = {isBatchedMesh: true, uuid: "ba", count: 1, _matricesTexture: {uuid: "t1"}, _colorsTexture: null};
    const batchB = {isBatchedMesh: true, uuid: "bb", count: 1, _matricesTexture: {uuid: "t2"}, _colorsTexture: {uuid: "c2"}};
    assert.equal(objects.createRenderObject(batchA).getMaterialCacheKey(), "mbatch|b");
    assert.equal(objects.createRenderObject({...batchA, _matricesTexture: {uuid: "t9"}}).getMaterialCacheKey(), "mbatch|b", "another batch: the same build");
    assert.equal(objects.createRenderObject(batchB).getMaterialCacheKey(), "mbatchbatch|bc", "with colours: another");
    assert.equal(batchB._matricesTexture.uuid, "t2", "its textures kept");
    const sharing = (id: number) => ({id, isNodeMaterial: true, colorNode: {}, userData: {arkSharedBuild: true}});
    assert.equal(keyOf(a, sharing(10)), keyOf(b, sharing(11)), "a port that reads each material per draw: shared");
    a.instanceColor = new InstancedBufferAttribute(new Float32Array(120), 3);
    assert.equal(ra.getMaterialCacheKey(), "m|ic", "with colours: another build");
    // Each binds its own matrices (four per-instance views of one buffer) and colours.
    const got = ra.getAttributes();
    assert.equal(got.length, 6);
    assert.deepEqual(got.slice(1, 5).map((v) => [v.data?.array === a.instanceMatrix.array, v.offset]), [[true, 0], [true, 4], [true, 8], [true, 12]]);
    assert.equal(got[5], a.instanceColor);
    assert.equal(ra.vertexBuffers?.length, 3, "position, the matrices' buffer, the colours");
    assert.equal(rb.getAttributes()[1].data?.array, b.instanceMatrix.array);
    // Moved: the views' buffer follows the list's version; new lists: bound anew.
    a.instanceMatrix.needsUpdate = true;
    assert.equal(ra.getAttributes()[1].data?.version, a.instanceMatrix.version);
    assert.equal(ra.getAttributes(), got, "the same lists: the same attributes");
    a.instanceMatrix = list(80);
    const regrown = ra.getAttributes();
    assert.notEqual(regrown, got);
    assert.equal(regrown[1].data?.array, a.instanceMatrix.array);
});

test("geometries: an attribute let go since is made again at the same draw number; a disposed geometry set up afresh", async () => {
    const {fixGeometries} = await import("@/ark-scene/gpu/webgpu/backend-fixes");
    const made: string[] = [];
    class Geometries {
        attributes = new Map<object, {version?: number}>();
        attributeCall = new WeakMap<object, number>();
        data = new Map<object, {initialized?: boolean}>();
        calls = 7;
        delete(geometry: object) {
            this.data.delete(geometry);
        }
        updateAttribute(attribute: {name: string}) {
            // (r170's: once a draw number.)
            if (this.attributeCall.get(attribute) !== this.calls) {
                if (!this.attributes.has(attribute)) {
                    this.attributes.set(attribute, {version: 0});
                    made.push(attribute.name);
                }
                this.attributeCall.set(attribute, this.calls);
            }
        }
        initGeometry(renderObject: {geometry: object}) {
            this.data.set(renderObject.geometry, {initialized: true});
        }
    }
    const geometries = new Geometries();
    fixGeometries(geometries as never);
    const index = {name: "index"};
    geometries.updateAttribute(index);
    // (Its sibling tile disposed: the shared index let go. The next frame draws this tile at the same number.)
    geometries.attributes.delete(index);
    geometries.updateAttribute(index);
    assert.deepEqual(made, ["index", "index"]);
    geometries.updateAttribute(index);
    assert.deepEqual(made, ["index", "index"], "kept, once made");
    const listeners: Array<() => void> = [];
    const geometry = {addEventListener: (_t: string, f: () => void) => listeners.push(f), removeEventListener: (_t: string, f: () => void) => listeners.splice(listeners.indexOf(f), 1)};
    geometries.initGeometry({geometry} as never);
    assert.equal(geometries.data.has(geometry), true);
    for (const f of [...listeners]) f();
    assert.equal(geometries.data.has(geometry), false, "set up afresh when drawn again");
    assert.equal(listeners.length, 0);
});

test("render objects follow their mesh's geometry: same layout in place, another made afresh, a disposed one refreshed", async () => {
    const {fixRenderObjects} = await import("@/ark-scene/gpu/webgpu/backend-fixes");
    type Geo = {attributes: string[]; arkGen?: number};
    class Monitor {
        needsRefresh(_renderObject?: unknown, _frame?: unknown) {
            return false;
        }
    }
    class RO {
        attributes: unknown = "cached";
        vertexBuffers: unknown = "cached";
        drawParams: unknown = "cached";
        arkRefresh?: boolean;
        arkGen?: number;
        disposed = false;
        monitor = new Monitor();
        constructor(public geometry: Geo, private owner: Objects, private object: object) {}
        getGeometryCacheKey() {
            return this.geometry.attributes.join(",");
        }
        getMonitor() {
            return this.monitor;
        }
        dispose() {
            this.disposed = true;
            this.owner.map.delete(this.object);
        }
    }
    class Objects {
        map = new Map<object, RO>();
        get(object: {geometry: Geo}): RO {
            let ro = this.map.get(object);
            if (!ro) this.map.set(object, (ro = new RO(object.geometry, this, object)));
            return ro;
        }
    }
    const objects = new Objects();
    fixRenderObjects(objects as never);
    const mesh = {geometry: {attributes: ["position", "normal"]} as Geo};
    const first = objects.get(mesh);
    // (Its level swapped: the same layout.)
    mesh.geometry = {attributes: ["position", "normal"]};
    const same = objects.get(mesh);
    assert.equal(same, first);
    assert.equal(same.geometry, mesh.geometry);
    assert.equal(same.attributes, null);
    assert.equal(same.monitor.needsRefresh(same as never), true, "refreshed once");
    assert.equal(same.monitor.needsRefresh(same as never), false);
    // (Another layout: made afresh.)
    mesh.geometry = {attributes: ["position", "normal", "uv"]};
    const fresh = objects.get(mesh);
    assert.notEqual(fresh, first);
    assert.equal(first.disposed, true);
    assert.equal(fresh.geometry, mesh.geometry);
    // (Disposed and drawn again: its buffers made again.)
    fresh.attributes = "cached";
    mesh.geometry.arkGen = 1;
    const again = objects.get(mesh);
    assert.equal(again, fresh);
    assert.equal(again.attributes, null);
    assert.equal(objects.get(mesh).arkRefresh, true);
});

test("the shadow pass shares the build of a material that shares its own, keyed by that material's key", async () => {
    const {fixInstanceSlots} = await import("@/ark-scene/gpu/webgpu/instance-lists");
    type M = Record<string, unknown> & {customProgramCacheKey: () => string};
    // (As r170: the override's key is its type and its nodes' identity, `getCacheKey(material)`.)
    const nodeKey = (m: M) => `ov:${["positionNode", "depthNode", "fragmentNode"].map((k) => (m[k] as {id?: number} | null)?.id ?? "-").join(",")}`;
    const override = {id: 99, isNodeMaterial: true, isShadowNodeMaterial: true, positionNode: null, depthNode: null, fragmentNode: {id: 1}} as unknown as M;
    override.customProgramCacheKey = function (this: M) {
        return nodeKey(this);
    };
    class RenderObject {
        initialCacheKey: string;
        constructor(
            public object: {material: unknown},
            public material: M
        ) {
            this.initialCacheKey = this.getMaterialCacheKey();
        }
        getMaterialCacheKey(): string {
            return this.material.customProgramCacheKey();
        }
        getCacheKey() {
            return this.getMaterialCacheKey();
        }
    }
    class RenderObjects {
        createRenderObject(object: {material: unknown}, material: M) {
            return new RenderObject(object, material);
        }
    }
    const objects = new RenderObjects();
    fixInstanceSlots(objects);
    const animal = (id: number, shared: boolean, shadowNode: unknown = null) => ({
        material: {id, isNodeMaterial: true, positionNode: {id: 100 + id}, depthNode: null, shadowNode, customProgramCacheKey: () => "animal-rig", userData: {arkSharedBuild: shared}},
    });
    // (r170 gives the override the mesh material's nodes for the draw, then puts its own back.)
    const shadowKey = (mesh: ReturnType<typeof animal>) => {
        const own = {positionNode: override.positionNode, fragmentNode: override.fragmentNode};
        override.positionNode = mesh.material.positionNode;
        if (mesh.material.shadowNode) override.fragmentNode = mesh.material.shadowNode;
        try {
            return objects.createRenderObject(mesh, override).initialCacheKey;
        } finally {
            Object.assign(override, own);
        }
    };
    const a = shadowKey(animal(1, true)), b = shadowKey(animal(2, true));
    assert.equal(a, b, "two sharing materials, their own positionNodes: one shadow build");
    assert.equal(a, "ov:-,-,1|shadow-of:animal-rig|p|m99", "the override's own key without the given nodes, then the material's");
    assert.notEqual(shadowKey(animal(3, false)), shadowKey(animal(4, false)), "materials with builds of their own: their own shadow builds");
    assert.notEqual(shadowKey(animal(5, true, {id: 7})), a, "given the material's shadowNode: another");
    assert.equal(override.positionNode, null, "the override's nodes put back");
    assert.equal(Object.prototype.hasOwnProperty.call(override, "customProgramCacheKey"), true);
    assert.equal(override.customProgramCacheKey(), "ov:-,-,1", "and its key");
});
