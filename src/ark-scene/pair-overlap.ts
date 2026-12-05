/**
 * MATING ACTS (coordinator 70, 2026-12-05): the pair-overlap gate. Two bodies as drawn (world-space vertices and
 * triangles, `drawnBody`): how much of each lies inside the other. A pair in contact touches (a few per cent of one
 * inside the other where they press); one hidden in the other, or deep through it, is a wrong placement.
 *
 * Inside by ray parity: a point is inside a closed mesh when a vertical ray from it, up and down, crosses the mesh an
 * odd number of times each way (both, so an open seam does not count a point in). Pure; development and tests only.
 */

export type Body = {xyz: ArrayLike<number>; index: ArrayLike<number> | null};

/** Counts of the mesh's triangles crossed by the vertical line through (x, z), above and below `y`. */
function crossings(b: Body, x: number, y: number, z: number): {up: number; down: number} {
    const p = b.xyz;
    const tris = b.index ? b.index.length / 3 : p.length / 9;
    let up = 0;
    let down = 0;
    for (let t = 0; t < tris; t++) {
        const i0 = (b.index ? b.index[t * 3] : t * 3) * 3;
        const i1 = (b.index ? b.index[t * 3 + 1] : t * 3 + 1) * 3;
        const i2 = (b.index ? b.index[t * 3 + 2] : t * 3 + 2) * 3;
        const ax = p[i0], az = p[i0 + 2], bx = p[i1], bz = p[i1 + 2], cx = p[i2], cz = p[i2 + 2];
        // (Quick reject on the triangle's x-z box.)
        if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue;
        // Barycentric in x-z (half-open edges, so a shared edge is counted once).
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-14) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const w = 1 - u - v;
        if (u < 0 || v < 0 || w <= 0) continue;
        const hy = u * p[i0 + 1] + v * p[i1 + 1] + w * p[i2 + 1];
        if (hy > y) up++;
        else down++;
    }
    return {up, down};
}

/** The share (0..1) of `a`'s vertices (every `step`th) inside `b`. */
export function insideShare(a: Body, b: Body, step = 1): number {
    const p = a.xyz;
    // (Only those in b's box can be in it.)
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < b.xyz.length; i += 3) {
        x0 = Math.min(x0, b.xyz[i]); x1 = Math.max(x1, b.xyz[i]);
        y0 = Math.min(y0, b.xyz[i + 1]); y1 = Math.max(y1, b.xyz[i + 1]);
        z0 = Math.min(z0, b.xyz[i + 2]); z1 = Math.max(z1, b.xyz[i + 2]);
    }
    let n = 0;
    let inside = 0;
    for (let i = 0; i < p.length; i += 3 * step) {
        n++;
        const x = p[i], y = p[i + 1], z = p[i + 2];
        if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue;
        // (Nudged off the mesh's edges by a hair, so a ray down a shared edge is not counted twice or never.)
        const c = crossings(b, x + 1.37e-6, y, z + 2.91e-6);
        if (c.up % 2 === 1 && c.down % 2 === 1) inside++;
    }
    return n ? inside / n : 0;
}

/** The pair's overlap both ways, and its verdict: neither more than `most` inside the other (default 12%). */
export function pairOverlap(a: Body, b: Body, step = 1, most = 0.12): {aInB: number; bInA: number; ok: boolean} {
    const aInB = insideShare(a, b, step);
    const bInA = insideShare(b, a, step);
    return {aInB, bInA, ok: aInB <= most && bInA <= most};
}
