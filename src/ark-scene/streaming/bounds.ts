/**
 * An instanced mesh's bounds, exactly as `InstancedMesh.computeBoundingSphere` folds them (an empty sphere, then
 * `union` with each slot's instance sphere in slot order), from precomputed instance spheres and resumed from a kept
 * step (PERF audit 12-04: the vegetation's and the rocks' rewrites folded every instance again at every turn of the
 * camera). The same sphere to the bit: `ark-chunked-instances.test.ts`.
 */
import {Matrix4, Sphere, type BufferGeometry, type InstancedMesh} from "three";

/** The fold is kept every this many slots, so a rewrite resumes it at the first slot that changed. */
const STEP = 32;
const at = new Sphere();
const one = new Sphere();
const matrix = new Matrix4();

/** Each instance's sphere (centre, radius) as three works it out: the geometry's, through the matrix the buffer holds. */
export function instanceSpheres(geometry: BufferGeometry, matrices: Float32Array, count: number): Float64Array {
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const out = new Float64Array(count * 4);
    for (let i = 0; i < count; i++) {
        matrix.fromArray(matrices, i * 16);
        one.copy(geometry.boundingSphere!).applyMatrix4(matrix);
        out[i * 4] = one.center.x;
        out[i * 4 + 1] = one.center.y;
        out[i * 4 + 2] = one.center.z;
        out[i * 4 + 3] = one.radius;
    }
    return out;
}

export class BoundsFold {
    private readonly steps: Float64Array;
    /** The steps hold the fold for the slots written last, up to this slot. */
    private folded = 0;

    constructor(capacity: number) {
        this.steps = new Float64Array((Math.floor(capacity / STEP) + 1) * 4);
    }

    /** The slots' instances changed (all of them, or new spheres): fold from the start next time. */
    reset() {
        this.folded = 0;
    }

    /**
     * `mesh.boundingSphere` over slots 0 to `count` (slot k holds instance `slots[k]`), the slots before `from` the same
     * instances as at the last fold. An instance sphere well inside the fold so far is passed over: `union` would leave
     * the fold as it is (a micrometre to spare, far above the rounding of its sums).
     */
    fold(mesh: InstancedMesh, spheres: Float64Array, slots: ArrayLike<number>, from: number, count: number) {
        const steps = this.steps;
        const step = Math.floor(Math.min(from, count, this.folded) / STEP);
        let k = step * STEP;
        if (k === 0) at.makeEmpty();
        else {
            at.center.set(steps[step * 4], steps[step * 4 + 1], steps[step * 4 + 2]);
            at.radius = steps[step * 4 + 3];
        }
        for (; k < count; k++) {
            if (k % STEP === 0) this.keep(k);
            const j = slots[k] * 4;
            const r = spheres[j + 3];
            const room = at.radius - r - 1e-6;
            if (room > 0 && r >= 0) {
                const dx = spheres[j] - at.center.x;
                const dy = spheres[j + 1] - at.center.y;
                const dz = spheres[j + 2] - at.center.z;
                if (dx * dx + dy * dy + dz * dz <= room * room) continue;
            }
            one.center.set(spheres[j], spheres[j + 1], spheres[j + 2]);
            one.radius = r;
            at.union(one);
        }
        if (count % STEP === 0) this.keep(count);
        this.folded = count;
        if (mesh.boundingSphere === null) mesh.boundingSphere = new Sphere();
        mesh.boundingSphere.copy(at);
    }

    private keep(k: number) {
        const i = (k / STEP) * 4;
        this.steps[i] = at.center.x;
        this.steps[i + 1] = at.center.y;
        this.steps[i + 2] = at.center.z;
        this.steps[i + 3] = at.radius;
    }
}

/** Adds a range to upload; a few waiting (a mesh not drawn for a while) become the one span that covers them. */
export function uploadRange(attribute: {updateRanges: Array<{start: number; count: number}>; clearUpdateRanges(): void; addUpdateRange(start: number, count: number): void; needsUpdate: boolean}, start: number, count: number) {
    const waiting = attribute.updateRanges;
    if (waiting.length >= 4) {
        let lo = start;
        let hi = start + count;
        for (const r of waiting) {
            lo = Math.min(lo, r.start);
            hi = Math.max(hi, r.start + r.count);
        }
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(lo, hi - lo);
    } else attribute.addUpdateRange(start, count);
    attribute.needsUpdate = true;
}

/**
 * Lane perf-ark-frame (12-18): a species mesh's instance attribute uploaded for its drawn instances only, the first
 * `items` (each `itemSize` long), instead of its whole capacity. A range from 0 already waiting (the mesh not drawn since,
 * held back for its shader) is widened rather than another added, so the list never grows. What the GPU holds for the
 * drawn instances is then what the array holds, as a whole upload left it: each drawn frame sends [0, count) from the
 * array, and an instance past the count is never drawn (`ark-instance-uploads.test.ts`). Also the broods' pools
 * (`brood-draw.ts`) and the logging's pieces (`forestry/`), whose lists are written from 0 each frame.
 */
export function uploadDrawn(attribute: {itemSize: number; count: number; updateRanges: Array<{start: number; count: number}>; clearUpdateRanges(): void; addUpdateRange(start: number, count: number): void; needsUpdate: boolean}, items: number) {
    // (Never past the array's end: a range past it is refused by WebGL, and nothing would be sent. None drawn: nothing to
    // send, and no empty range, which WebGL's bufferSubData reads as "to the end".)
    const count = Math.min(items, attribute.count) * attribute.itemSize;
    if (!(count > 0)) return;
    const waiting = attribute.updateRanges;
    for (let i = 0; i < waiting.length; i++) {
        if (waiting[i].start !== 0) continue;
        if (waiting[i].count < count) waiting[i].count = count;
        attribute.needsUpdate = true;
        return;
    }
    uploadRange(attribute, 0, count);
}
