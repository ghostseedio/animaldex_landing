/**
 * PERF (2026-12-05, high-tier CPU): an animal mesh's instance texture (`ports/rig/instance-data.ts`) is sent whole each
 * frame its lists move. A mesh that fits one row gets a row as wide as its capacity (rounded up to a power of two), not
 * the full 4,090 texels; the shader's texel (row = texel / INSTANCE_TEXTURE_WIDTH) is the same within one row.
 */
import assert from "node:assert/strict";
import test from "node:test";
import "./ark-webgpu-test-globals";
import {InstancedBufferAttribute, InstancedBufferGeometry} from "three/webgpu";
import {instanceTextureSize, syncInstanceData} from "@/ark-scene/gpu/webgpu/ports/rig/instance-data";
import {INSTANCE_LISTS, INSTANCE_SLOTS, INSTANCE_TEXTURE_WIDTH, instanceTexel} from "@/ark-scene/gpu/webgpu/ports/rig/instance-layout";

const slots = INSTANCE_SLOTS.length;

test("one row as wide as the mesh needs; past one row, full rows", () => {
    assert.deepEqual(instanceTextureSize(0), {capacity: 1, width: slots, rows: 1});
    assert.deepEqual(instanceTextureSize(3), {capacity: 4, width: 4 * slots, rows: 1});
    assert.deepEqual(instanceTextureSize(256), {capacity: 256, width: 256 * slots, rows: 1});
    const most = Math.floor(INSTANCE_TEXTURE_WIDTH / slots);
    const past = instanceTextureSize(most + 1);
    assert.equal(past.width, INSTANCE_TEXTURE_WIDTH);
    assert.equal(past.rows, Math.ceil(((most + 1) * slots) / INSTANCE_TEXTURE_WIDTH));
    assert.ok(past.capacity >= most + 1);
    for (const capacity of [1, 5, 300, 409, 410, 2000]) {
        const size = instanceTextureSize(capacity);
        assert.ok(size.capacity >= capacity && size.width * size.rows >= size.capacity * slots, `room for ${capacity}`);
        // (Where the shader reads the last slot of the last instance: inside the texture.)
        const texel = instanceTexel(capacity - 1, (slots - 1) as never);
        const row = Math.floor(texel / INSTANCE_TEXTURE_WIDTH);
        assert.ok(row < size.rows && texel - row * INSTANCE_TEXTURE_WIDTH < size.width);
    }
});

test("a few instances: a narrow texture, each list at its texel; grown past it, made anew", () => {
    const geometry = new InstancedBufferGeometry();
    const list = new InstancedBufferAttribute(new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), 4);
    geometry.setAttribute(INSTANCE_LISTS[0], list);
    const matrix = new InstancedBufferAttribute(new Float32Array(16 * 3).map((_, i) => 100 + i), 16);
    const mesh = {geometry, instanceMatrix: matrix};
    const texture = syncInstanceData(mesh);
    const image = texture.image as unknown as {width: number; height: number; data: Float32Array};
    assert.deepEqual([image.width, image.height], [4 * slots, 1]);
    assert.deepEqual(Array.from(image.data.slice(instanceTexel(2, 0) * 4, instanceTexel(2, 0) * 4 + 4)), [9, 10, 11, 12]);
    const firstColumn = INSTANCE_LISTS.length as never;
    assert.deepEqual(Array.from(image.data.slice(instanceTexel(1, firstColumn) * 4, instanceTexel(1, firstColumn) * 4 + 4)), [116, 117, 118, 119]);
    assert.equal(syncInstanceData(mesh), texture, "the same lists: the same texture");
    mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(16 * 9), 16);
    const grown = syncInstanceData(mesh);
    assert.notEqual(grown, texture);
    assert.equal((grown.image as {width: number}).width, 16 * slots);
});
