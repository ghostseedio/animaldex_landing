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
    /**
     * A waterhole (`render/zoo-habitat.ts` pool): its lobed outline's spokes round the frame's middle (spoke `i` at `i / n`
     * of a turn from its +x, m), the bed's lift over the floor out along a spoke (pairs: fraction of the spoke, lift; m),
     * the water's lift over the floor (m), and its drawn disc (its spokes this much longer: a fan from its middle, each
     * corner `lift` over the floor there). Then `bed` is the floor, and `level` is unused.
     */
    edges?: number[];
    profile?: number[];
    lift?: number;
    disc?: number;
    /** Its bank out of the water (pairs: m past its outline, lift over the floor), the floor at the last. */
    bank?: number[];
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

    /**
     * The ground at a point of a waterhole's bank, out of its water (its drawn rings: `render/zoo-habitat.ts` pool), or
     * null (in its water, or off every bank).
     */
    groundAt(x: number, z: number): number | null {
        const wx = x - this.origin.x;
        const wz = z - this.origin.z;
        let best: number | null = null;
        for (let k = 0; k < this.list.length; k++) {
            const p = this.list[k];
            if (!p.edges || !p.bank) continue;
            const {c, s, reach} = this.frames[k];
            if (Math.abs(wx - p.x) > reach || Math.abs(wz - p.z) > reach) continue;
            const dx = wx - p.x;
            const dz = wz - p.z;
            const lx = dx * c + dz * s;
            const lz = -dx * s + dz * c;
            if (lx < p.x0 || lx > p.x1 || lz < p.z0 || lz > p.z1) continue;
            const g = pondGround(p, lx, lz);
            if (g !== null && (best === null || g > best)) best = g;
        }
        return best;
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
            if (p.edges) {
                const wet = pondAt(p, lx, lz);
                if (wet) return wet;
                continue;
            }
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


/** Where a point of a waterhole's frame is along its spoke: the outline's straight edge between the spokes either side, out along the ray from the middle (the bank's rings are that outline scaled, or offset). */
function spokeAt(p: StoredPool, lx: number, lz: number): {d: number; t: number; f: number; i: number; j: number; along: number} {
    const edges = p.edges!;
    const n = edges.length;
    const d = Math.hypot(lx, lz);
    if (d <= 1e-9) return {d: 0, t: edges[0], f: 0, i: 0, j: 1 % n, along: 0};
    const turn = Math.PI * 2;
    const a = ((Math.atan2(lz, lx) % turn) + turn) % turn;
    const i = Math.min(Math.floor((a / turn) * n), n - 1);
    const j = (i + 1) % n;
    const ex = Math.cos((i / n) * turn) * edges[i];
    const ez = Math.sin((i / n) * turn) * edges[i];
    const sx = Math.cos((j / n) * turn) * edges[j] - ex;
    const sz = Math.sin((j / n) * turn) * edges[j] - ez;
    const ux = lx / d;
    const uz = lz / d;
    const den = ux * sz - uz * sx;
    const t = Math.abs(den) > 1e-12 ? (ex * sz - ez * sx) / den : edges[i];
    const along = Math.abs(den) > 1e-12 ? Math.min(Math.max((ex * uz - ez * ux) / den, 0), 1) : 0;
    return {d, t, f: d / Math.max(t, 1e-6), i, j, along};
}

/** A piecewise-linear profile (pairs: x, y) at `x`, held at its ends. */
function profileAt(pairs: readonly number[], x: number): number {
    if (x <= pairs[0]) return pairs[1];
    for (let k = 2; k < pairs.length; k += 2) {
        if (x <= pairs[k]) return pairs[k - 1] + ((pairs[k + 1] - pairs[k - 1]) * (x - pairs[k - 2])) / (pairs[k] - pairs[k - 2]);
    }
    return pairs[pairs.length - 1];
}

/**
 * A waterhole's water at a point of its frame, as drawn (lane SURFACES, coordinator 70, 2026-12-03: "the wetland
 * waterholes and the waders' aviary water become real water"): its surface the drawn disc's fan (its middle and the two
 * corners either side, each `lift` over the floor there), its bed the profile's lift over the floor at the point's
 * fraction of its spoke; wet where the bed is under the surface. Null where the bank is out of it.
 */
export function pondAt(p: StoredPool, lx: number, lz: number): PoolWater | null {
    const {f, i, j, along} = spokeAt(p, lx, lz);
    const profile = p.profile!;
    if (f >= profile[profile.length - 2]) return null;
    const lift = p.lift!;
    const edges = p.edges!;
    const n = edges.length;
    const turn = Math.PI * 2;
    const disc = p.disc ?? 1;
    const corner = (k: number) => bedAt(p, Math.cos((k / n) * turn) * edges[k] * disc, Math.sin((k / n) * turn) * edges[k] * disc) + lift;
    const w = Math.min(f / disc, 1);
    const level = (bedAt(p, 0, 0) + lift) * (1 - w) + (corner(i) * (1 - along) + corner(j) * along) * w;
    const bed = bedAt(p, lx, lz) + profileAt(profile, f);
    return level > bed ? {level, bed} : null;
}

/** A waterhole's bank's ground at a point of its frame (out of its water, within its rings), or null. */
export function pondGround(p: StoredPool, lx: number, lz: number): number | null {
    if (pondAt(p, lx, lz)) return null;
    const {d, t, f} = spokeAt(p, lx, lz);
    const bank = p.bank!;
    const past = d - t;
    if (past > bank[bank.length - 2]) return null;
    const lift = f <= 1 ? profileAt(p.profile!, f) : profileAt(bank, past);
    return bedAt(p, lx, lz) + lift;
}

/**
 * A waterhole from its frame (its middle and its plot's turn), its outline's spokes, its bed's profile, its water's lift
 * and drawn disc, its bank, and the floor (sampled about every 0.5 m over the bank's reach).
 */
export function pondOf(frame: {x: number; z: number; rot: number}, edges: readonly number[], profile: ReadonlyArray<readonly [number, number]>, lift: number, disc: number, bank: ReadonlyArray<readonly [number, number]>, floor: (lx: number, lz: number) => number): StoredPool {
    const r = Math.max(...edges) * disc + bank[bank.length - 1][0];
    const n = Math.max(2, Math.ceil((2 * r) / 0.5));
    const pool = poolOf(frame, {x0: -r, x1: r, z0: -r, z1: r}, 0, n, n, floor);
    return {...pool, edges: edges.map((e) => Math.round(e * 1000) / 1000), profile: profile.flat(), lift, disc, bank: bank.flat()};
}
