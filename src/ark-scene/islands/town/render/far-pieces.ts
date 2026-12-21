/**
 * The town's solids from across the strait (ARK-SLOW-3 12-21; the owner approved "the town drawn in less detail from
 * across the water").
 *
 * The town's walls, roofs and props (`solid` layer, ~0.30 M triangles) and the zoo's (~0.17 M) are drawn whole from any
 * distance, so across the strait most of their triangles are pieces far smaller than a pixel: a sill, a bracket, a
 * bollard, a bench slat, a pebble. Each chunk's solid is made of separate pieces (a box, a prism, a rock), so:
 *
 * - **in the worker** (`orderBySize`): the chunk's triangles are put in order of the size of the piece each belongs to
 *   (its welded, connected set of triangles; size = the longest side of its box), biggest first, in their own order
 *   within a size; and for each of FAR_PIECE_SIZES the number of leading triangles whose piece is at least that big;
 * - **as it is drawn** (`FarPieces`): each chunk at least FAR_PIECES_FROM m from the camera has its draw range end where
 *   its pieces would be under FAR_MIN_PX pixels across at its distance (nearest point of its bounds). Nothing is added
 *   or moved, and the same arrays are drawn (no extra memory): a piece leaves the picture only once it is under a pixel,
 *   so there is no pop. Nearer chunks are drawn whole, as before.
 *
 * The seat pass reads the batch's triangles, all of them, in the new order (its ground sheets renumbered with them).
 */

import {Object3D, Vector3, type BatchedMesh, type Camera, type PerspectiveCamera} from "three";

/** Piece sizes (m) a chunk's draw range can end at: the counts of triangles in pieces at least this big. */
export const FAR_PIECE_SIZES = [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.7, 1, 1.4, 2] as const;
/** A piece under this many pixels across is left out from across the strait. */
export const FAR_MIN_PX = 0.8;
/** Only chunks at least this far from the camera (m) are drawn short: the town from across the water, never close by. */
export const FAR_PIECES_FROM = 300;

/** What a chunk's solid offers (`kit.ts` Geo): its triangles' arrays, its ground sheets, and the counts once ordered. */
export type SizedGeo = {
    pos: ArrayLike<number> & {[i: number]: number; length: number};
    nor: ArrayLike<number> & {[i: number]: number; length: number};
    col: ArrayLike<number> & {[i: number]: number; length: number};
    extra: ArrayLike<number> & {[i: number]: number; length: number};
    sheets?: number[];
    farSizes?: number[];
};

/** Quantised to 2 cm, three 17-bit fields: exact in a double, ±1,310 m from the town's middle. */
function cellKey(x: number, y: number, z: number): number {
    const q = (v: number) => Math.min(Math.max(Math.round(v * 50), -65535), 65535) + 65536;
    return (q(x) * 131072 + q(y)) * 131072 + q(z);
}

/** Each triangle's piece size (m): the longest side of the box round its welded, connected set of triangles. */
export function pieceSizes(pos: ArrayLike<number>): Float32Array {
    const n = Math.floor(pos.length / 9);
    const parent = new Int32Array(n);
    for (let i = 0; i < n; i++) parent[i] = i;
    const find = (i: number): number => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    };
    // (An open-addressed table of welded corners: a Map of 1.2 M numbers was most of the worker's ~0.9 s.)
    let size = 1;
    while (size < n * 6) size <<= 1;
    const keys = new Float64Array(size).fill(-1);
    const owner = new Int32Array(size);
    const mask = size - 1;
    for (let t = 0; t < n; t++) {
        for (let c = 0; c < 3; c++) {
            const o = t * 9 + c * 3;
            const key = cellKey(pos[o], pos[o + 1], pos[o + 2]);
            let slot = (Math.imul((key % 2147483647) | 0, 0x9e3779b1) ^ Math.floor(key / 4294967296)) & mask;
            while (keys[slot] !== -1 && keys[slot] !== key) slot = (slot + 1) & mask;
            if (keys[slot] === -1) {
                keys[slot] = key;
                owner[slot] = t;
            } else {
                const a = find(t);
                const b = find(owner[slot]);
                if (a !== b) parent[a] = b;
            }
        }
    }
    const lo = new Float64Array(n * 3).fill(Infinity);
    const hi = new Float64Array(n * 3).fill(-Infinity);
    for (let t = 0; t < n; t++) {
        const root = find(t) * 3;
        for (let c = 0; c < 3; c++) {
            const o = t * 9 + c * 3;
            for (let a = 0; a < 3; a++) {
                const v = pos[o + a];
                if (v < lo[root + a]) lo[root + a] = v;
                if (v > hi[root + a]) hi[root + a] = v;
            }
        }
    }
    const sizes = new Float32Array(n);
    for (let t = 0; t < n; t++) {
        const r = find(t) * 3;
        sizes[t] = Math.max(hi[r] - lo[r], hi[r + 1] - lo[r + 1], hi[r + 2] - lo[r + 2]);
    }
    return sizes;
}

function reorder(array: SizedGeo["pos"], order: Int32Array, stride: number) {
    const copy = Float64Array.from(array as ArrayLike<number>);
    for (let to = 0; to < order.length; to++) {
        const from = order[to] * stride;
        for (let k = 0; k < stride; k++) array[to * stride + k] = copy[from + k];
    }
}

/**
 * A chunk's solid put in order of piece size, biggest first (stable), with `farSizes` (the leading triangles in pieces at
 * least FAR_PIECE_SIZES[i] big) and its ground sheets renumbered. Once (a geo with `farSizes` is left as it is).
 */
export function orderBySize(geo: SizedGeo): void {
    if (geo.farSizes) return;
    const n = Math.floor(geo.pos.length / 9);
    const sizes = pieceSizes(geo.pos);
    const order = new Int32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => sizes[b] - sizes[a] || a - b);
    let moved = false;
    for (let i = 0; i < n && !moved; i++) moved = order[i] !== i;
    if (moved) {
        reorder(geo.pos, order, 9);
        reorder(geo.nor, order, 9);
        reorder(geo.col, order, 9);
        reorder(geo.extra, order, 3);
        if (geo.sheets?.length) {
            const at = new Int32Array(n);
            for (let to = 0; to < n; to++) at[order[to]] = to;
            const marked = new Uint8Array(n);
            for (let i = 0; i + 1 < geo.sheets.length; i += 2) for (let t = geo.sheets[i]; t < geo.sheets[i + 1] && t < n; t++) marked[at[t]] = 1;
            const ranges: number[] = [];
            for (let t = 0; t < n; t++) {
                if (!marked[t]) continue;
                if (ranges.length && ranges[ranges.length - 1] === t) ranges[ranges.length - 1] = t + 1;
                else ranges.push(t, t + 1);
            }
            geo.sheets.length = 0;
            geo.sheets.push(...ranges);
        }
    }
    geo.farSizes = FAR_PIECE_SIZES.map((size) => {
        // (Biggest first: the count is where the sizes drop under this one.)
        let lo = 0;
        let hi = n;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (sizes[order[mid]] >= size) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    });
}

/**
 * The triangles a chunk draws with `farSizes` at `distance` m, `pxPerMetreAt1m` being the view's pixels per metre one
 * metre away (its drawing height over 2·tan(fov/2)): those in pieces at least FAR_MIN_PX pixels across there.
 */
export function farTriangles(farSizes: ArrayLike<number>, total: number, distance: number, pxPerMetreAt1m: number): number {
    if (!(distance > 0) || !(pxPerMetreAt1m > 0)) return total;
    const smallest = (FAR_MIN_PX * distance) / pxPerMetreAt1m;
    let count = total;
    for (let i = 0; i < FAR_PIECE_SIZES.length && FAR_PIECE_SIZES[i] <= smallest; i++) count = farSizes[i];
    return count;
}

type GeometryInfo = {start: number; count: number; vertexCount: number; indexCount: number; boundingSphere: {center: Vector3; radius: number} | null};
const eye = new Vector3();
const centre = new Vector3();

/** A batch whose chunks' draw ranges can end early (`TownBatch` of a solid layer): the batch and each geometry's counts. */
export type FarPiecesBatch = {mesh: BatchedMesh; farSizes: ReadonlyArray<ArrayLike<number> | null>};

/**
 * Set as three projects the scene (an LOD to it, as `far-switch.ts`: first among the batches' siblings, after the
 * town's far switch it reads), so the shadow pass and the frame draw the same ranges.
 */
export class FarPieces extends Object3D {
    readonly isLOD = true;
    autoUpdate = true;
    /** Chunks drawn short now (for probes). */
    short = 0;
    private wasOn = false;

    constructor(private readonly batches: () => readonly FarPiecesBatch[], private readonly on: () => boolean, private readonly bufferHeight: () => number, name = "far-pieces") {
        super();
        this.name = name;
        this.matrixAutoUpdate = false;
    }

    update(camera: Camera): void {
        const on = this.on();
        if (!on && !this.wasOn) return;
        this.wasOn = on;
        const perspective = camera as PerspectiveCamera;
        const k = perspective.isPerspectiveCamera ? (this.bufferHeight() * (perspective.zoom || 1)) / (2 * Math.tan((perspective.fov * Math.PI) / 360)) : 0;
        camera.getWorldPosition(eye);
        let short = 0;
        for (const batch of this.batches()) {
            const infos = (batch.mesh as unknown as {_geometryInfo?: GeometryInfo[]})._geometryInfo;
            if (!infos) continue;
            let changed = false;
            const world = batch.mesh.matrixWorld;
            for (let i = 0; i < infos.length; i++) {
                const info = infos[i];
                const sizes = batch.farSizes[i];
                if (!sizes || !info || info.indexCount > 0) continue;
                const full = info.vertexCount;
                let count = full;
                if (on && k > 0 && info.boundingSphere) {
                    centre.copy(info.boundingSphere.center).applyMatrix4(world);
                    const distance = Math.max(centre.distanceTo(eye) - info.boundingSphere.radius, 0);
                    if (distance >= FAR_PIECES_FROM) count = farTriangles(sizes, full / 3, distance, k) * 3;
                }
                if (count !== info.count) {
                    info.count = count;
                    changed = true;
                }
                if (count < full) short++;
            }
            if (changed) (batch.mesh as unknown as {_visibilityChanged: boolean})._visibilityChanged = true;
        }
        this.short = short;
    }

    /** (three asks an LOD for its levels in a few places; this has none.) */
    get levels(): never[] {
        return [];
    }
}
