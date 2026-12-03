/**
 * Lane SURFACES (coordinator 70, 2026-12-03: "point water on TOWN too (the zoo pools: penguins, sea lions, otters, ducks,
 * flamingos)"): the town zoo's pools as drawn, kept in the island's source and in the atlas's header so the server and
 * the page read the same water at a point, not a metre cell's middle. A cell is a pool's or not by its middle, so a pool's
 * water ran up to half a metre past its rim, or stopped half a metre short of it (641 of 4,834 points in the raised pools'
 * water read dry); the penguins' basin was a flat 0.35 m box 0.93 m over the drawn water (`islands.ts` townMasonry).
 *
 * A pool is a box in its own frame (`geom.ts` local: x along (cos rot, sin rot)), its water's level, and its bed: corner
 * heights over a grid across the box, each grid cell's two triangles split as the scene draws its bed
 * (`render/penguin-pool.ts`: corners (x0, z1), (x1, z0)), so the bed read here is the drawn one. Pure.
 */

/** A pool as stored (the town's frame, m; heights world y). */
export type StoredPool = {
    /** Its frame's middle and turn. */
    x: number;
    z: number;
    rot: number;
    /** Its water's box in that frame. */
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    /** Its water's level. */
    level: number;
    /** Its bed: `(nx + 1) × (nz + 1)` corner heights, row by row along z (to the millimetre). */
    nx: number;
    nz: number;
    bed: number[];
};

/** A pool's water at a point: its level and its bed there. */
export type PoolWater = {level: number; bed: number};

/** The pools of an island, read at a point (`origin`: the frame's middle where a terrain is not round (0, 0)). */
export class PoolIndex {
    /** Each pool's turn and the radius round its frame's middle that holds its box (a quick miss). */
    private readonly frames: Array<{c: number; s: number; reach: number}>;

    constructor(
        readonly list: readonly StoredPool[],
        readonly origin: {x: number; z: number} = {x: 0, z: 0}
    ) {
        this.frames = list.map((p) => ({c: Math.cos(p.rot), s: Math.sin(p.rot), reach: Math.hypot(Math.max(-p.x0, p.x1), Math.max(-p.z0, p.z1))}));
    }

    /** The pool water over a point, or null (outside every pool's box). */
    at(x: number, z: number): PoolWater | null {
        const wx = x - this.origin.x;
        const wz = z - this.origin.z;
        for (let k = 0; k < this.list.length; k++) {
            const p = this.list[k];
            const {c, s, reach} = this.frames[k];
            if (Math.abs(wx - p.x) > reach || Math.abs(wz - p.z) > reach) continue;
            const dx = wx - p.x;
            const dz = wz - p.z;
            const lx = dx * c + dz * s;
            const lz = -dx * s + dz * c;
            if (lx < p.x0 || lx > p.x1 || lz < p.z0 || lz > p.z1) continue;
            return {level: p.level, bed: bedAt(p, lx, lz)};
        }
        return null;
    }

    /** The same pools read in another frame (practice's town, round its middle across the strait). */
    centred(origin: {x: number; z: number}): PoolIndex {
        return new PoolIndex(this.list, origin);
    }

    stored(): StoredPool[] {
        return this.list.slice();
    }
}

/** The bed's height at a point of a pool's frame: its grid cell's triangle, as drawn. */
export function bedAt(p: StoredPool, lx: number, lz: number): number {
    const fx = Math.min(Math.max(((lx - p.x0) / (p.x1 - p.x0)) * p.nx, 0), p.nx);
    const fz = Math.min(Math.max(((lz - p.z0) / (p.z1 - p.z0)) * p.nz, 0), p.nz);
    const i = Math.min(Math.floor(fx), p.nx - 1);
    const k = Math.min(Math.floor(fz), p.nz - 1);
    const u = fx - i;
    const v = fz - k;
    const at = (a: number, b: number) => p.bed[b * (p.nx + 1) + a];
    // (The drawn cell's corners: a (x0, z1), b (x1, z1), c (x1, z0), d (x0, z0); its triangles a-b-c and a-c-d.)
    const ha = at(i, k + 1);
    const hb = at(i + 1, k + 1);
    const hc = at(i + 1, k);
    const hd = at(i, k);
    return u + v >= 1 ? hb + (ha - hb) * (1 - u) + (hc - hb) * (1 - v) : hd + (hc - hd) * u + (ha - hd) * v;
}

/** A pool from its frame, box, level and its bed's height at a point of the frame (sampled on an `nx` × `nz` grid). */
export function poolOf(frame: {x: number; z: number; rot: number}, box: {x0: number; x1: number; z0: number; z1: number}, level: number, nx: number, nz: number, bed: (lx: number, lz: number) => number): StoredPool {
    const out: number[] = [];
    for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) out.push(Math.round(bed(box.x0 + ((box.x1 - box.x0) * i) / nx, box.z0 + ((box.z1 - box.z0) * k) / nz) * 1000) / 1000);
    return {x: frame.x, z: frame.z, rot: frame.rot, ...box, level, nx, nz, bed: out};
}
