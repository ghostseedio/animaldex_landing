import assert from "node:assert/strict";
import test from "node:test";
import {BufferAttribute} from "three";
import {firstChangedSlot} from "@/ark-scene/streaming/slot-lists";
import {uploadRange} from "@/ark-scene/streaming/bounds";

const list = (...ids: number[]) => Int32Array.from(ids);

test("nothing before: written from the first slot", () => {
    assert.equal(firstChangedSlot(null, -1, list(3, 4), 2), 0);
    assert.equal(firstChangedSlot(list(0, 0), -1, list(3, 4), 2), 0);
});

test("the same list: nothing to write", () => {
    assert.equal(firstChangedSlot(list(1, 2, 3), 3, list(1, 2, 3), 3), 3);
});

test("a change part way: from that slot", () => {
    assert.equal(firstChangedSlot(list(1, 2, 3, 4), 4, list(1, 2, 9, 4), 4), 2);
    assert.equal(firstChangedSlot(list(1, 2, 3, 4), 4, list(5, 2, 3, 4), 4), 0);
});

test("grown: from the old end; shrunk with the same start: nothing", () => {
    assert.equal(firstChangedSlot(list(1, 2, 0, 0), 2, list(1, 2, 7, 8), 4), 2);
    assert.equal(firstChangedSlot(list(1, 2, 3, 4), 4, list(1, 2), 2), 2);
    assert.equal(firstChangedSlot(list(1, 2, 3), 3, list(), 0), 0);
});

test("a slot posed anew is written whatever it held", () => {
    assert.equal(firstChangedSlot(list(1, 2, 3, 4), 4, list(1, 2, 3, 4), 4, 1), 1);
    assert.equal(firstChangedSlot(list(1, 2, 3, 4), 4, list(1, 9, 3, 4), 4, 3), 1);
});

/**
 * The trees' re-sort as `asset-trees.ts` writes it, against a stand-in GPU copy that takes only what is uploaded: after
 * any run of re-sorts (instances moving between levels, lists growing and shrinking, the same list again) the drawn
 * slots on the "GPU" are exactly what writing every slot every time leaves.
 */
test("written from the first change and uploaded by range: the drawn slots match a whole write, every re-sort", () => {
    const instances = 64;
    const itemSize = 4;
    // Each instance's own data (its matrix, say): a function of its id alone.
    const dataOf = (id: number, k: number) => id * 10 + k + 0.5;
    const attribute = new BufferAttribute(new Float32Array(instances * itemSize), itemSize);
    const gpu = new Float32Array(instances * itemSize);
    // three's upload: the whole array with no ranges, else each range; the ranges cleared after.
    const upload = () => {
        if (!attribute.needsUpdate && attribute.updateRanges.length === 0) return;
        if (attribute.updateRanges.length === 0) gpu.set(attribute.array as Float32Array);
        for (const r of attribute.updateRanges) gpu.set((attribute.array as Float32Array).subarray(r.start, r.start + r.count), r.start);
        attribute.clearUpdateRanges();
    };
    let was = {slots: new Int32Array(instances), n: -1};
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let drawn = Array.from({length: 20}, (_, i) => i);
    for (let step = 0; step < 400; step++) {
        // Some re-sorts change nothing (the camera at rest); others move a few instances in or out, or reorder.
        const roll = random();
        if (roll > 0.4) {
            const next = new Set(drawn);
            for (let k = 0; k < 1 + Math.floor(random() * 4); k++) {
                const id = Math.floor(random() * instances);
                if (next.has(id)) next.delete(id);
                else next.add(id);
            }
            drawn = Array.from(next).sort((a, b) => a - b);
        }
        const n = drawn.length;
        const next = Int32Array.from(drawn);
        // One in ten re-sorts poses a drawn instance anew (a tree mid-fall): its slot onwards is dirty.
        const dirty = n && random() < 0.1 ? Math.floor(random() * n) : n;
        const first = firstChangedSlot(was.slots, was.n, next, n, dirty);
        for (let k = first; k < n; k++) for (let c = 0; c < itemSize; c++) (attribute.array as Float32Array)[k * itemSize + c] = dataOf(next[k], c);
        if (first < n) uploadRange(attribute, first * itemSize, (n - first) * itemSize);
        was.slots.set(next.subarray(0, n));
        was.n = n;
        // The renderer uploads only some frames' worth (a hidden level is not drawn): ranges wait and merge meanwhile.
        if (random() < 0.7) {
            upload();
            for (let k = 0; k < n; k++) for (let c = 0; c < itemSize; c++) assert.equal(gpu[k * itemSize + c], dataOf(drawn[k], c), `step ${step} slot ${k}`);
        }
    }
    was = {slots: new Int32Array(0), n: -1};
    assert.equal(firstChangedSlot(was.slots, was.n, Int32Array.from([1]), 1), 0);
});
