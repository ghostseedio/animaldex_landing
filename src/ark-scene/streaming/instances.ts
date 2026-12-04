/**
 * A static instanced mesh (the decor's plants, the forest fill, the grass) drawn by chunk (Part B,
 * docs/ark/streaming.md): its instances' matrices and per-instance attributes are kept as built, and the GPU buffer
 * holds only the instances in chunks drawn now, in their original order. A tier's share stays what it was: the
 * first `limit` instances (`setLimit`, the grass count and the forest fill's share are prefixes of the built list).
 *
 * When every chunk holding one of the first `limit` is drawn, the buffer is the built list's prefix, byte for byte:
 * the mesh is exactly what it was before chunking.
 */

import type {InstancedBufferAttribute, InstancedMesh} from "three";
import {chunkOf, type ChunkGrid} from "@/ark-scene/streaming/chunks";
import {BoundsFold, instanceSpheres, uploadRange} from "@/ark-scene/streaming/bounds";

type Kept = {attribute: InstancedBufferAttribute; source: Float32Array; size: number};

export class ChunkedInstances {
    /** Each instance's chunk, in the built order. */
    private readonly chunks: Uint16Array;
    private readonly matrices: Float32Array;
    private readonly kept: Kept[] = [];
    private limit: number;
    private drawn: ((chunk: number) => boolean) | null = null;
    /** The buffer holds the built prefix now (nothing compacted). */
    private identity = true;
    /** Called before the buffer is rewritten (the scene's folded trees put their matrices back first). */
    beforeWrite: ((mesh: InstancedMesh) => void) | null = null;
    /** Instances drawn after the last write. */
    shown: number;
    // (PERF audit 12-04: a turn of the camera that changed the chunks in view rewrote every vegetation mesh whole, its
    // GPU upload whole and its bounds over every instance: ~15% of a frame in a storm's orbit. Now the drawn test is
    // asked once a chunk, the buffer is written and uploaded from the first slot that changed (the packing keeps the
    // built order, so the slots before it hold the same instances), nothing when none did, and the bounds are three's
    // own fold (`InstancedMesh.computeBoundingSphere`) over precomputed instance spheres, resumed from a kept step:
    // the same sphere to the bit, `ark-chunked-instances.test.ts`.)
    /** Which built instance each buffer slot holds after the last write (the built prefix: slot k holds k). */
    private readonly slots: Int32Array;
    private slotCount = 0;
    private readonly next: Int32Array;
    private readonly chunkDrawn: Uint8Array;
    private chunkList: Uint16Array | null = null;
    private chunkListFor = -1;
    /** Each built instance's sphere (centre, radius), as three works it out. */
    private spheres: Float64Array | null = null;
    private readonly bounds: BoundsFold;

    constructor(readonly mesh: InstancedMesh, grid: ChunkGrid, total: number, limit = total, attributeNames: string[] = []) {
        this.matrices = (mesh.instanceMatrix.array as Float32Array).slice(0, total * 16);
        this.chunks = new Uint16Array(total);
        for (let i = 0; i < total; i++) this.chunks[i] = chunkOf(grid, this.matrices[i * 16 + 12], this.matrices[i * 16 + 14]);
        const colour = mesh.instanceColor as InstancedBufferAttribute | null;
        if (colour) this.kept.push({attribute: colour, source: (colour.array as Float32Array).slice(0, total * 3), size: 3});
        for (const name of attributeNames) {
            const attribute = mesh.geometry.getAttribute(name) as InstancedBufferAttribute | undefined;
            if (!attribute) continue;
            this.kept.push({attribute, source: (attribute.array as Float32Array).slice(0, total * attribute.itemSize), size: attribute.itemSize});
        }
        this.limit = Math.min(limit, total);
        this.shown = this.limit;
        this.slots = new Int32Array(total);
        this.next = new Int32Array(total);
        this.bounds = new BoundsFold(total);
        let top = 0;
        for (let i = 0; i < total; i++) if (this.chunks[i] > top) top = this.chunks[i];
        this.chunkDrawn = new Uint8Array(top + 1);
    }

    /**
     * A per-instance attribute added after building (grazed grass, `grass-grazed.ts`): `source` holds its values in the
     * built order; the buffer is laid out as the others are now.
     */
    keep(attribute: InstancedBufferAttribute, source: Float32Array) {
        const kept = {attribute, source, size: attribute.itemSize};
        this.kept.push(kept);
        if (this.identity) {
            (attribute.array as Float32Array).set(source);
            attribute.needsUpdate = true;
            return;
        }
        this.slotCount = -1;
        this.write();
    }

    get total(): number {
        return this.chunks.length;
    }

    /** The tier's share: the first `count` of the built list. */
    setLimit(count: number) {
        const next = Math.min(Math.max(Math.round(count), 0), this.total);
        if (next === this.limit) return;
        this.limit = next;
        this.write();
    }

    /** Which chunks are drawn (null: all). */
    setDrawn(drawn: ((chunk: number) => boolean) | null) {
        this.drawn = drawn;
        this.write();
    }

    /** The distinct chunks among the first `limit`, each asked once whether it is drawn now. */
    private askChunks(drawn: (chunk: number) => boolean): {all: boolean; flags: Uint8Array} {
        if (!this.chunkList || this.chunkList.length === 0 || this.chunkListFor !== this.limit) {
            const seen = new Set<number>();
            for (let i = 0; i < this.limit; i++) seen.add(this.chunks[i]);
            this.chunkList = Uint16Array.from(seen);
            this.chunkListFor = this.limit;
        }
        const flags = this.chunkDrawn;
        let all = true;
        const list = this.chunkList;
        for (let c = 0; c < list.length; c++) {
            const chunk = list[c];
            const on = drawn(chunk);
            flags[chunk] = on ? 1 : 0;
            if (!on) all = false;
        }
        return {all, flags};
    }

    private write() {
        const mesh = this.mesh;
        const asked = this.drawn ? this.askChunks(this.drawn) : null;
        if (!asked || asked.all) {
            if (!this.identity) {
                this.beforeWrite?.(mesh);
                (mesh.instanceMatrix.array as Float32Array).set(this.matrices);
                for (const kept of this.kept) (kept.attribute.array as Float32Array).set(kept.source);
                this.flag(0, this.total);
                this.identity = true;
                // The bounds as built (over every instance), so culling is what it was.
                this.show(this.total);
                for (let k = 0; k < this.total; k++) this.slots[k] = k;
                this.slotCount = this.total;
                this.bound(0, this.total);
            }
            this.show(this.limit);
            return;
        }
        const flags = asked.flags;
        const next = this.next;
        let n = 0;
        for (let i = 0; i < this.limit; i++) if (flags[this.chunks[i]]) next[n++] = i;
        // The buffer as the last write left it: the built list while whole (slot k holds instance k), else its slots
        // (-1: not known, all rewritten: an attribute kept since).
        const had = this.identity ? this.total : this.slotCount;
        let first = 0;
        if (had >= 0) {
            const same = Math.min(n, had);
            if (this.identity) while (first < same && next[first] === first) first++;
            else while (first < same && next[first] === this.slots[first]) first++;
        }
        if (first === n && n === had && !this.identity) {
            this.show(n);
            return;
        }
        this.beforeWrite?.(mesh);
        const matrix = mesh.instanceMatrix.array as Float32Array;
        for (let k = first; k < n; k++) {
            const i = next[k];
            matrix.set(this.matrices.subarray(i * 16, i * 16 + 16), k * 16);
            for (const kept of this.kept) (kept.attribute.array as Float32Array).set(kept.source.subarray(i * kept.size, i * kept.size + kept.size), k * kept.size);
        }
        this.identity = false;
        this.slots.set(next.subarray(0, n));
        this.slotCount = n;
        this.flag(first, n);
        this.show(n);
        // (The fold resumes at the kept step at or before the first slot that changed.)
        if (n > 0) this.bound(first, n);
    }

    /** The bounds over slots 0 to `count`, those before `from` unchanged since the last fold (`streaming/bounds.ts`). */
    private bound(from: number, count: number) {
        if (!this.spheres) {
            this.spheres = instanceSpheres(this.mesh.geometry, this.matrices, this.total);
            this.bounds.reset();
        }
        this.bounds.fold(this.mesh, this.spheres, this.slots, from, count);
    }

    private show(count: number) {
        this.shown = count;
        this.mesh.count = count;
    }

    /** Slots `from` to `count` changed: uploaded with whatever is still waiting (three merges the ranges). */
    private flag(from: number, count: number) {
        const mesh = this.mesh;
        const start = Math.min(from, Math.max(count - 1, 0));
        const length = Math.max(count - start, 1);
        uploadRange(mesh.instanceMatrix, start * 16, length * 16);
        for (const kept of this.kept) uploadRange(kept.attribute, start * kept.size, length * kept.size);
    }

    /** How many of the first `limit` stand in each chunk (for the streamer's content map). */
    perChunk(into: Uint32Array) {
        for (let i = 0; i < this.limit; i++) into[this.chunks[i]]++;
    }
}
