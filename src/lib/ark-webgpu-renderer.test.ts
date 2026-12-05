/**
 * WEBGPU (2026-12-05): the node build's attribute upload (`gpu/webgpu/backend-fixes.ts`, r170's own wrote every part sent at
 * the buffer's start and kept a grown list in its old buffer): parts at their own place in bytes, whole 4-byte words,
 * a longer or 16-bit array a new buffer.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {fixAttributeUpload, fixInstancedKeys} from "@/ark-scene/gpu/webgpu/backend-fixes";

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

test("an instanced mesh's build is keyed on itself and its lists: none shared, new lists a new key; other objects as three keys them", () => {
    class RenderObject {
        constructor(public object: Record<string, unknown>) {}
        getMaterialCacheKey() {
            return 42;
        }
    }
    const matrices = {}, colours = {};
    const mesh = {isInstancedMesh: true, uuid: "m1", instanceMatrix: matrices, instanceColor: null as object | null};
    const other = {isInstancedMesh: true, uuid: "m2", instanceMatrix: {}, instanceColor: null};
    const plain = {uuid: "p"};
    fixInstancedKeys(new RenderObject(mesh));
    const key = (o: Record<string, unknown>) => new RenderObject(o).getMaterialCacheKey() as unknown;
    const first = key(mesh);
    assert.equal(key(mesh), first);
    assert.notEqual(key(other), first);
    assert.equal(key(plain), 42);
    mesh.instanceColor = colours;
    const coloured = key(mesh);
    assert.notEqual(coloured, first);
    mesh.instanceMatrix = {};
    assert.notEqual(key(mesh), coloured);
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
