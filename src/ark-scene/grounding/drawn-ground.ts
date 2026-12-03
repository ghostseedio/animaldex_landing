/**
 * The ground as it is drawn (motion 100x pass, lane L3: "animals float or sink").
 *
 * The terrain is drawn as one mesh (`terrain.ts` groundArrays): a 240 × 240 grid of 1.1 m cells over the
 * 264 m square, each vertex at `sampleGround`'s height, each cell cut into two triangles along the diagonal
 * from its (x, z + 1) corner to its (x + 1, z) corner. Between vertices the drawn ground is those flat
 * triangles, not the analytic ground the schedule and placement read (`world-sampler.ts` reads the analytic
 * height on a 0.5 m lattice, bilinearly): on a ridge the triangles cut under it and an animal stood on the
 * analytic height floats; in a hollow they bridge over it and it sinks. Here is the drawn triangle's height
 * at any point, exactly as the mesh has it (float32 vertex positions and heights, the same triangle split),
 * its normal, and how far the drawn ground is from the analytic one.
 *
 * Pure and shared: every viewer's drawn ground is the same mesh. Vertex heights are worked out the first
 * time a cell is asked for (`sampleGround`, the same call `groundArrays` makes) and kept.
 * `src/lib/ark-grounding.test.ts` holds this against `groundArrays()` itself, so a change to the terrain's
 * grid fails there first.
 */

import {onArkWorld, sampleGround, TERRAIN_HALF, TERRAIN_SEGMENTS} from "@/ark-scene/world";

/** `terrain.ts` SEGMENTS: the drawn ground's cells along a side (240 today; the v2 world's 480: world.ts TERRAIN_SEGMENTS). */
export let DRAWN_GROUND_SEGMENTS = TERRAIN_SEGMENTS;
let SIZE = DRAWN_GROUND_SEGMENTS + 1;
let SEGMENT = (TERRAIN_HALF * 2) / DRAWN_GROUND_SEGMENTS;

let heights: Float32Array | null = null;

// The world's switch (docs/ark/wild-island.md §Integration): the grid follows it, and what was kept is let go.
onArkWorld(() => {
    DRAWN_GROUND_SEGMENTS = TERRAIN_SEGMENTS;
    SIZE = DRAWN_GROUND_SEGMENTS + 1;
    SEGMENT = (TERRAIN_HALF * 2) / DRAWN_GROUND_SEGMENTS;
    heights = null;
});

/** A vertex's height, as the mesh stores it (its x and z rounded to float32 as `groundArrays` stores them, then sampled). */
function vertex(column: number, row: number): number {
    heights ??= new Float32Array(SIZE * SIZE).fill(Number.NaN);
    const k = row * SIZE + column;
    let h = heights[k];
    if (Number.isNaN(h)) {
        const x = Math.fround(column * SEGMENT - TERRAIN_HALF);
        const z = Math.fround(row * SEGMENT - TERRAIN_HALF);
        heights[k] = sampleGround(x, z).height;
        // (As stored, float32: the first ask and every later one the same, `terrain.ts` GroundMesh's agreement.)
        h = heights[k];
    }
    return h;
}

/**
 * The drawn ground as a mesh for the walkers' terrain (lane SURFACES: `ark-control/terrain.ts` GroundMesh, the wild v3
 * island's atlas and practice's lazy view): its square, its cells and this module's own vertex heights, so the ground a
 * body stands on is these triangles, the ones drawn.
 */
export function drawnGroundMesh(): {half: number; segments: number; vertex(column: number, row: number): number} {
    return {half: TERRAIN_HALF, segments: DRAWN_GROUND_SEGMENTS, vertex};
}

/**
 * Prime the vertex heights from the drawn mesh's own positions (`GroundArrays.positions`, x y z per vertex in
 * the grid's order) so nothing is sampled twice. Optional: without it the heights are sampled on demand and
 * come out the same.
 */
export function primeDrawnGround(positions: ArrayLike<number> | null): void {
    if (!positions || positions.length !== SIZE * SIZE * 3) return;
    heights = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) heights[i] = positions[i * 3 + 1];
}

export type DrawnGround = {height: number; nx: number; ny: number; nz: number};

/**
 * ARK-CONTACT (decision 447: safari animals sinking): the stride the ground is drawn at under a point (`GroundTiles
 * .strideAt`: 1, or every 4th vertex where its tile is drawn as the map), set by the scene; none (every vertex) in
 * the audits and the tests. A coarse tile's vertices are every `stride`th of the full grid's (a chunk's 48 segments
 * and the ground's 240 or 480 are multiples of 4), its cells cut along the same diagonal, so its height is the same
 * sum over those corners.
 */
let strideAt: ((x: number, z: number) => number) | null = null;
export function setDrawnGroundStride(at: ((x: number, z: number) => number) | null): void {
    strideAt = at;
}

/** The cell (columns c0 to c1, rows r0 to r1 of the full grid) a point is in at a stride, and where in it. */
function cellAt(fx: number, fz: number, stride: number): {c0: number; c1: number; r0: number; r1: number; u: number; v: number} {
    const c0 = Math.min(Math.floor(fx / stride) * stride, DRAWN_GROUND_SEGMENTS - 1);
    const r0 = Math.min(Math.floor(fz / stride) * stride, DRAWN_GROUND_SEGMENTS - 1);
    const c1 = Math.min(c0 + stride, DRAWN_GROUND_SEGMENTS);
    const r1 = Math.min(r0 + stride, DRAWN_GROUND_SEGMENTS);
    return {c0, c1, r0, r1, u: Math.min(Math.max((fx - c0) / (c1 - c0), 0), 1), v: Math.min(Math.max((fz - r0) / (r1 - r0), 0), 1)};
}

/** Off the mesh (out at sea past the terrain square) the analytic ground stands in. */
function outside(x: number, z: number): boolean {
    return x <= -TERRAIN_HALF || z <= -TERRAIN_HALF || x >= TERRAIN_HALF || z >= TERRAIN_HALF;
}

/**
 * The drawn ground's height at a point (m). `stride` (BURROWS): the stride to read it at whatever the tile is drawn at
 * now; 1 is the full ground, as it is drawn wherever the camera is near (a prop only seen close up is seated on that).
 */
export function drawnGroundHeight(x: number, z: number, stride?: number): number {
    if (outside(x, z)) return sampleGround(x, z).height;
    const fx = (x + TERRAIN_HALF) / SEGMENT;
    const fz = (z + TERRAIN_HALF) / SEGMENT;
    const {c0, c1, r0, r1, u, v} = cellAt(fx, fz, stride ?? (strideAt ? strideAt(x, z) : 1));
    // a (c0, r0), b (c0, r1), c (c1, r1), d (c1, r0); triangles a-b-d (u + v ≤ 1) and b-c-d.
    if (u + v <= 1) {
        const a = vertex(c0, r0);
        return a + (vertex(c1, r0) - a) * u + (vertex(c0, r1) - a) * v;
    }
    const c = vertex(c1, r1);
    return c + (vertex(c0, r1) - c) * (1 - u) + (vertex(c1, r0) - c) * (1 - v);
}

/** The drawn ground's height and its (flat-shaded) triangle's normal at a point (`stride`: as `drawnGroundHeight`). */
export function drawnGround(x: number, z: number, stride?: number): DrawnGround {
    if (outside(x, z)) {
        const e = 0.25;
        const h = sampleGround(x, z).height;
        const dx = (sampleGround(x + e, z).height - sampleGround(x - e, z).height) / (2 * e);
        const dz = (sampleGround(x, z + e).height - sampleGround(x, z - e).height) / (2 * e);
        const l = Math.hypot(dx, 1, dz);
        return {height: h, nx: -dx / l, ny: 1 / l, nz: -dz / l};
    }
    const fx = (x + TERRAIN_HALF) / SEGMENT;
    const fz = (z + TERRAIN_HALF) / SEGMENT;
    const {c0, c1, r0, r1, u, v} = cellAt(fx, fz, stride ?? (strideAt ? strideAt(x, z) : 1));
    const spanX = (c1 - c0) * SEGMENT;
    const spanZ = (r1 - r0) * SEGMENT;
    let dx: number;
    let dz: number;
    let height: number;
    if (u + v <= 1) {
        const a = vertex(c0, r0);
        dx = (vertex(c1, r0) - a) / spanX;
        dz = (vertex(c0, r1) - a) / spanZ;
        height = a + dx * spanX * u + dz * spanZ * v;
    } else {
        const c = vertex(c1, r1);
        dx = (c - vertex(c0, r1)) / spanX;
        dz = (c - vertex(c1, r0)) / spanZ;
        height = c - dx * spanX * (1 - u) - dz * spanZ * (1 - v);
    }
    const l = Math.hypot(dx, 1, dz);
    return {height, nx: -dx / l, ny: 1 / l, nz: -dz / l};
}
