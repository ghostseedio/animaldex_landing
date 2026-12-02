/**
 * WORLD-LAYOUT streaming (d): the chunks in the camera's view (PLAN §3.5: the instanced batches culled by chunk). The
 * trees, rocks, floor and plants are drawn only in the chunks whose box (the ground's span, its headroom, a kapok's
 * crown over it, and a margin round it) meets the view's frustum, and always within `keep` m of the eye: what stands
 * behind the camera still casts its shadow into the picture, and a turn of the head finds its neighbours drawn.
 *
 * A chunk's bit changes only when its box crosses the frustum's edge (with the margin, a turn's few frames ahead), so
 * the owners re-sort on those frames only. Pure of the scene but the camera; v3 only (`index.ts`).
 */

import {Box3, Frustum, Matrix4, Vector3, type Camera} from "three";
import {chunkRect, distanceToChunk, type ChunkGrid, type ChunkSpan} from "@/ark-scene/streaming/chunks";

/** Above a chunk's span (its own 30 m headroom): the jungle's kapoks stand 39 m. */
const EXTRA_TOP = 15;

export class ChunkViewCull {
    readonly view: Uint8Array;
    private readonly frustum = new Frustum();
    private readonly matrix = new Matrix4();
    private readonly box = new Box3();
    private readonly lo = new Vector3();
    private readonly hi = new Vector3();

    constructor(
        private readonly grid: ChunkGrid,
        private readonly spans: readonly ChunkSpan[],
        /** Round each chunk's box (m). */
        private readonly margin = 14,
        /** Every chunk this near the eye is drawn, in view or not (m). */
        private readonly keep = 70
    ) {
        this.view = new Uint8Array(spans.length).fill(1);
    }

    /** Whether a chunk is drawn by the view (1) or culled (0). */
    inView(chunk: number): boolean {
        return this.view[chunk] === 1;
    }

    /** The view now: whether any chunk's bit changed. */
    update(camera: Camera): boolean {
        camera.updateMatrixWorld();
        this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this.frustum.setFromProjectionMatrix(this.matrix);
        const eye = camera.position;
        let changed = false;
        for (let key = 0; key < this.spans.length; key++) {
            const span = this.spans[key];
            let seen = distanceToChunk(this.grid, key, eye.x, eye.y, eye.z, span) < this.keep;
            if (!seen) {
                const [x0, z0, x1, z1] = chunkRect(this.grid, key);
                this.lo.set(x0 - this.margin, span.minY - this.margin, z0 - this.margin);
                this.hi.set(x1 + this.margin, span.maxY + EXTRA_TOP + this.margin, z1 + this.margin);
                seen = this.frustum.intersectsBox(this.box.set(this.lo, this.hi));
            }
            const bit = seen ? 1 : 0;
            if (this.view[key] !== bit) {
                this.view[key] = bit;
                changed = true;
            }
        }
        return changed;
    }
}
