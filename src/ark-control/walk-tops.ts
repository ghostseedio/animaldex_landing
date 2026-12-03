/**
 * The drawn walk surfaces over a ground mesh (lane SURFACES, coordinator 70, 2026-12-04: "the town ground: drawn roads,
 * pavements and lawns in the control's town ground, exact"). The town draws its ground as a tile (`GroundMesh`, as the
 * wild island's) and on it every upward-facing triangle of its decals: roads 6 cm up, pavements 16 cm, paths, drives,
 * the square's setts, bridge decks, fields and yards, the zoo's ground cover and its houses' floors
 * (`islands/town/drawn-ground.ts` townDrawnHeight: the highest of them over the tile). The walkers stood on the cells'
 * bilinear ground of the analytic height, under the pavements and over the tile's creases.
 *
 * Here the same triangles, bucketed on a 2 m grid over the mesh's square, answer the highest over a point, as
 * `townDrawnHeight`'s `surfaceAt` does (no stacked-floor choice: the highest, as the town's locomotion ground). Pure; in
 * the atlas as one float32 plane after the ground's vertices.
 */

const CELL = 2;

export class WalkTops {
    private readonly n: number;
    private readonly offsets: Uint32Array;
    private readonly items: Uint32Array;

    /** `tris`: nine numbers a triangle (x, y, z of each corner), upward-facing; `half`: the square they are bucketed over. */
    constructor(readonly tris: Float32Array, readonly half: number) {
        const n = Math.ceil((half * 2) / CELL);
        this.n = n;
        const count = Math.floor(tris.length / 9);
        const cellsOf = (i: number): [number, number, number, number] => {
            const o = i * 9;
            const c = (v: number) => Math.min(Math.max(Math.floor((v + half) / CELL), 0), n - 1);
            return [c(Math.min(tris[o], tris[o + 3], tris[o + 6])), c(Math.max(tris[o], tris[o + 3], tris[o + 6])), c(Math.min(tris[o + 2], tris[o + 5], tris[o + 8])), c(Math.max(tris[o + 2], tris[o + 5], tris[o + 8]))];
        };
        const counts = new Uint32Array(n * n + 1);
        for (let i = 0; i < count; i++) {
            const [i0, i1, j0, j1] = cellsOf(i);
            for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) counts[j * n + k + 1]++;
        }
        for (let c = 1; c <= n * n; c++) counts[c] += counts[c - 1];
        this.offsets = counts;
        this.items = new Uint32Array(counts[n * n]);
        const fill = counts.slice(0, n * n);
        for (let i = 0; i < count; i++) {
            const [i0, i1, j0, j1] = cellsOf(i);
            for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) this.items[fill[j * n + k]++] = i;
        }
    }

    get count(): number {
        return Math.floor(this.tris.length / 9);
    }

    /** The highest walk surface over a point (m), or -Infinity where there is none. */
    top(x: number, z: number): number {
        const half = this.half;
        if (x <= -half || z <= -half || x >= half || z >= half) return -Infinity;
        const cell = Math.floor((z + half) / CELL) * this.n + Math.floor((x + half) / CELL);
        const t = this.tris;
        let best = -Infinity;
        for (let k = this.offsets[cell]; k < this.offsets[cell + 1]; k++) {
            const o = this.items[k] * 9;
            const ax = t[o];
            const az = t[o + 2];
            const bx = t[o + 3];
            const bz = t[o + 5];
            const cx = t[o + 6];
            const cz = t[o + 8];
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(det) < 1e-12) continue;
            const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
            const w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
            const w2 = 1 - w0 - w1;
            // (The same tolerance as the scene's, `drawn-ground.ts` surfaceAt.)
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            const y = w0 * t[o + 1] + w1 * t[o + 4] + w2 * t[o + 7];
            if (y > best) best = y;
        }
        return best;
    }
}
