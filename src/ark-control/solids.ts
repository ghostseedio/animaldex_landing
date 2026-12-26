/**
 * The islands' solid things as the scene's motion pass sees them (L5, `collide/colliders.ts`): every hard fence, wall,
 * hedge, rail, building and building part, trunk, rock, mound, log, hay bale, trough, raised pool and cliff block, as
 * drawn, so a controlled animal goes round what every scene animal goes round (lane PC-LIVE-TERRAIN, review finding 1).
 *
 * A 1 m cell can't hold a 0.1 m wall, a garden gate's 1.2 m gap, a picket fence a mouse slips through or rails a hen
 * walks under, so the atlas keeps the shapes themselves (its header's `solids`) and both sides check a body against
 * them exactly, by the scene's own rules:
 * - a body is a disc of its radius (`species.ts` Abilities.radius, the scene's `collide/bodies.ts` bodyShape) and its
 *   height span (its feet to its feet plus its height);
 * - a solid meets it unless the body is narrower than the solid's gap (`bodyMeets`: a picket fence's 6 cm, a hedge's
 *   30 cm, a bush's 16 cm) or its height span is wholly above the solid's top or below its foot (`spansCollider`: a hen
 *   under a rail fence's rails from 0.4 m, a bird over a hedge);
 * - it touches when its middle is nearer than its radius to the solid's footprint (`colliderDistance`).
 * Soft solids (the paths' only: `soft`) are left out, as the motion pass leaves them out.
 *
 * Pure: no Node, no DOM, nothing from the scene (the shapes come in as data: `islands.ts` islandSolids, or an atlas's
 * header). The distance is the scene's own, copied (the tests hold it to `colliderDistance`).
 */

import {flareDistance, flareReach, type TrunkFlare} from "@/ark-control/trunk-flare";

export type SolidKind = "fence" | "building" | "trunk" | "rock" | "log" | "hay" | "post" | "shrub" | "pond" | "cliff";

type SolidBase = {
    kind: SolidKind;
    /** The scene's own id (`collide/colliders.ts`), for reports. */
    id: string;
    /** Its foot and its top (m): a body wholly above the top or below the foot is clear of it. */
    y0: number;
    y1: number;
    /** A body narrower than this (m across) slips through (a picket fence's, a hedge's, a bush's), else 0. */
    gap: number;
};

/**
 * A trunk as drawn (lane SURFACES, coordinator 70, 2026-12-03: "the tapered trunk collider"): the circle (x, z, r) is
 * the trunk's foot, at height `y`; up it the axis leans (lx, lz) a metre and the radius changes by `taper` a metre
 * (`tree-climb.ts` placedTrunk, fitted to the asset's own bark). A body meets it where its height span reaches it.
 */
export type TrunkCone = {y: number; lx: number; lz: number; taper: number; /** Its foot as drawn, where it flares past the cone (`trunk-flare.ts`). */ flare?: TrunkFlare};
/**
 * A drawn ball (lane SURFACES 12-04: a shrub's leafy core, `vegetation.ts` shrubCore): its circle's radius is its
 * widest, at height `y`; above and below it narrows as the ball does, to nothing `rv` up or down.
 */
export type SolidBall = {y: number; rv: number};

/** The widest a ball is over heights `lo` to `hi` (m): its full radius where the span holds its middle. */
export function ballRadius(r: number, ball: SolidBall, lo: number, hi: number): number {
    const h = ball.y < lo ? lo - ball.y : ball.y > hi ? ball.y - hi : 0;
    return h >= ball.rv ? 0 : r * Math.sqrt(1 - (h / ball.rv) ** 2);
}
/** The thinnest a drawn trunk's collider gets up its height (m). */
export const CONE_MIN_R = 0.03;

export type Solid =
    | (SolidBase & {shape: "circle"; x: number; z: number; r: number; cone?: TrunkCone; ball?: SolidBall})
    /** An oriented box: local x = dx cos − dz sin, local z = dx sin + dz cos (the scene's `BoxCollider`). */
    | (SolidBase & {shape: "box"; x: number; z: number; cos: number; sin: number; hx0: number; hx1: number; hz0: number; hz1: number})
    /** A thick line: every point within `r` of a–b. */
    | (SolidBase & {shape: "segment"; ax: number; az: number; bx: number; bz: number; r: number});

/** The fields a scene collider has that a solid keeps (`collide/colliders.ts` Collider, plain data). */
export type ColliderLike = {
    kind: string;
    id: string;
    y0: number;
    y1: number;
    gap: number;
    soft?: boolean;
    shape: "circle" | "box" | "segment";
    cx: number;
    cz: number;
    r?: number;
    cos?: number;
    sin?: number;
    hx0?: number;
    hx1?: number;
    hz0?: number;
    hz1?: number;
    ax?: number;
    az?: number;
    bx?: number;
    bz?: number;
    cone?: TrunkCone;
    ball?: SolidBall;
};

const KINDS = new Set<SolidKind>(["fence", "building", "trunk", "rock", "log", "hay", "post", "shrub", "pond", "cliff"]);
/** To the centimetre (a box's turn to a ten-thousandth): the stored form, the same numbers on the page and the server. */
const cm = (v: number) => Math.round(v * 100) / 100;
const turn = (v: number) => Math.round(v * 10000) / 10000;

/** The scene's colliders as solids (the soft ones left out), each number rounded as the atlas stores it. */
export function solidsFromColliders(list: readonly ColliderLike[]): Solid[] {
    const out: Solid[] = [];
    for (const c of list) {
        if (c.soft || !KINDS.has(c.kind as SolidKind)) continue;
        const base = {kind: c.kind as SolidKind, id: c.id, y0: cm(c.y0), y1: cm(c.y1), gap: c.gap > 0 ? cm(c.gap) : 0};
        if (c.shape === "circle") out.push({...base, shape: "circle", x: cm(c.cx), z: cm(c.cz), r: cm(c.r ?? 0), ...(c.cone ? {cone: {y: cm(c.cone.y), lx: turn(c.cone.lx), lz: turn(c.cone.lz), taper: turn(c.cone.taper), ...(c.cone.flare ? {flare: storedFlare(c.cone.flare)} : {})}} : {}), ...(c.ball ? {ball: {y: cm(c.ball.y), rv: cm(c.ball.rv)}} : {})});
        else if (c.shape === "box") out.push({...base, shape: "box", x: cm(c.cx), z: cm(c.cz), cos: turn(c.cos ?? 1), sin: turn(c.sin ?? 0), hx0: cm(c.hx0 ?? 0), hx1: cm(c.hx1 ?? 0), hz0: cm(c.hz0 ?? 0), hz1: cm(c.hz1 ?? 0)});
        else out.push({...base, shape: "segment", ax: cm(c.ax ?? 0), az: cm(c.az ?? 0), bx: cm(c.bx ?? 0), bz: cm(c.bz ?? 0), r: cm(c.r ?? 0)});
    }
    return out;
}

/**
 * A trunk's foot as stored: its root to the millimetre, its turn and scale to a ten-thousandth. (Not the centimetre: a
 * buttress fin's edge falls to the ground so shallowly that its outline moves some 20 cm for each centimetre up, so a
 * root rounded to the centimetre moved a kapok's fin tips 8 cm, and a steered tiger stood 5.6 cm into one.)
 */
function storedFlare(f: TrunkFlare): TrunkFlare {
    const mm = (v: number) => Math.round(v * 1000) / 1000;
    return {asset: f.asset, x: mm(f.x), y: mm(f.y), z: mm(f.z), rot: turn(f.rot), k: turn(f.k)};
}

/**
 * The signed distance from a point to a trunk's cone (m, negative inside), the nearest over heights `lo` to `hi` (a
 * body's span; the foot's own circle below it): the drawn trunk where the body meets it. The distance up the axis is
 * convex (a norm less a straight line), so a golden-section search finds its least to a millimetre.
 */
export function coneDistance(x0: number, z0: number, r: number, cone: TrunkCone, x: number, z: number, lo: number, hi: number): number {
    const at = (h: number) => Math.hypot(x - x0 - cone.lx * h, z - z0 - cone.lz * h) - Math.max(r + cone.taper * h, CONE_MIN_R);
    // (Its foot as drawn, where it flares past the cone: met at the span's lowest, where it is widest.)
    const foot = cone.flare ? flareDistance(cone.flare, x, z, lo) : Infinity;
    let a = Math.max(lo - cone.y, 0);
    let b = Math.max(hi - cone.y, 0);
    if (!(b > a + 1e-3)) return Math.min(at(a), foot);
    const k = 0.381966;
    for (let i = 0; i < 24 && b - a > 1e-3; i++) {
        const m1 = a + (b - a) * k;
        const m2 = b - (b - a) * k;
        if (at(m1) <= at(m2)) b = m2;
        else a = m1;
    }
    return Math.min(at((a + b) / 2), at(Math.max(lo - cone.y, 0)), at(Math.max(hi - cone.y, 0)), foot);
}

/**
 * The signed distance from a point to a solid's footprint (m, negative inside): `collide/colliders.ts` colliderDistance.
 * A drawn trunk (`cone`) is met over a body's height span, `base` to `base + height`; with no base, at its foot.
 */
export function solidDistance(s: Solid, x: number, z: number, base = -Infinity, height = 0): number {
    switch (s.shape) {
        case "circle":
            if (s.cone && Number.isFinite(base)) return coneDistance(s.x, s.z, s.r, s.cone, x, z, Math.max(base, s.y0), Math.min(base + Math.max(height, 0), s.y1));
            if (s.ball && Number.isFinite(base)) return Math.hypot(x - s.x, z - s.z) - ballRadius(s.r, s.ball, base, base + Math.max(height, 0));
            if (s.cone?.flare) return Math.min(Math.hypot(x - s.x, z - s.z) - s.r, flareDistance(s.cone.flare, x, z));
            return Math.hypot(x - s.x, z - s.z) - s.r;
        case "box": {
            const dx = x - s.x;
            const dz = z - s.z;
            const lx = dx * s.cos - dz * s.sin;
            const lz = dx * s.sin + dz * s.cos;
            const qx = Math.max(s.hx0 - lx, lx - s.hx1);
            const qz = Math.max(s.hz0 - lz, lz - s.hz1);
            return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
        }
        case "segment": {
            const vx = s.bx - s.ax;
            const vz = s.bz - s.az;
            const length = vx * vx + vz * vz;
            const t = length > 0 ? Math.min(Math.max(((x - s.ax) * vx + (z - s.az) * vz) / length, 0), 1) : 0;
            return Math.hypot(x - (s.ax + vx * t), z - (s.az + vz * t)) - s.r;
        }
    }
}

/**
 * Whether a point is within `r` of a solid's footprint (`solidDistance(s, x, z) <= r`), a tree's drawn roots (`trunk-flare.ts`)
 * measured only where they decide it: not at its bole, and not past the farthest they reach.
 */
export function solidWithin(s: Solid, x: number, z: number, r: number): boolean {
    const flare = s.shape === "circle" ? s.cone?.flare : undefined;
    if (flare && s.shape === "circle") {
        if (Math.hypot(x - s.x, z - s.z) - s.r <= r) return true;
        if (Math.hypot(x - flare.x, z - flare.z) - flareReach(flare) > r + 1e-6) return false;
    }
    return solidDistance(s, x, z) <= r;
}

/** Its middle and how far any part of it reaches from there (m), for the index. */
function extentOf(s: Solid): {x: number; z: number; reach: number} {
    switch (s.shape) {
        case "circle":
            // (A leaning trunk reaches out over its height; a flared foot as far as its widest.)
            return {x: s.x, z: s.z, reach: Math.max(s.r + (s.cone ? Math.hypot(s.cone.lx, s.cone.lz) * Math.max(s.y1 - s.cone.y, 0) + Math.max(s.cone.taper, 0) * Math.max(s.y1 - s.cone.y, 0) : 0), s.cone?.flare ? Math.hypot(s.cone.flare.x - s.x, s.cone.flare.z - s.z) + flareReach(s.cone.flare) : 0)};
        case "box":
            return {x: s.x, z: s.z, reach: Math.hypot(Math.max(-s.hx0, s.hx1), Math.max(-s.hz0, s.hz1))};
        case "segment":
            return {x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2, reach: Math.hypot(s.bx - s.ax, s.bz - s.az) / 2 + s.r};
    }
}

/** Whether a body of this radius meets the solid at all (`collide/colliders.ts` bodyMeets: narrower than its gap slips through). */
export function bodyMeetsSolid(s: Solid, radius: number): boolean {
    return !(s.gap > 0 && radius * 2 < s.gap);
}

/** Whether a body's height span (base to base + height) reaches into the solid's (`spansCollider`, 2 cm spare at its top). */
export function spansSolid(s: Solid, base: number, height: number, top = s.y1): boolean {
    if (!Number.isFinite(base)) return true;
    return base + height > s.y0 && base < top - 0.02;
}

/**
 * A body: its radius (m), its height (m), and which solids it is exempt from (those it starts a path inside; given the
 * solid's top where the body is, `SolidIndex.topAt`).
 */
export type SolidBody = {radius: number; height: number; skip?: (s: Solid, top: number) => boolean};

const BUCKET = 4;
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

/** The solids, indexed by 4 m bucket (each listed in every bucket its reach covers). */
export class SolidIndex {
    readonly list: readonly Solid[];
    /** Each bucket's solids by their place in `list`. */
    private readonly buckets = new Map<number, number[]>();
    /** The ask each solid was last given in (`near`: one that stands in several buckets is given once). */
    private readonly given: Uint32Array;
    private asks = 0;
    private readonly scratch: Solid[] = [];
    /**
     * A solid's top at a point where it is not flat (lane SURFACES: a town building's pitched roof as drawn, `roofs.ts`,
     * under a bird standing on it or flying low over its eaves; a wild rock's drawn surface, `rock-surfaces.ts`, -Infinity
     * past its drawn outline); null: every solid's `y1`.
     */
    topAt: ((s: Solid, x: number, z: number) => number) | null = null;
    /** Lane SURFACES, logging (`forest.ts`): the felled trees' trunks left out, the saplings' trunks as drawn now. */
    private forestOut: ReadonlySet<string> | null = null;
    private forestIn: SolidIndex | null = null;
    private readonly forestScratch: Solid[] = [];
    private homesIn: SolidIndex | null = null;
    private readonly homesScratch: Solid[] = [];

    constructor(list: readonly Solid[]) {
        this.list = list;
        this.given = new Uint32Array(list.length);
        for (let n = 0; n < list.length; n++) {
            const e = extentOf(list[n]);
            for (let i = Math.floor((e.x - e.reach) / BUCKET); i <= Math.floor((e.x + e.reach) / BUCKET); i++) {
                for (let j = Math.floor((e.z - e.reach) / BUCKET); j <= Math.floor((e.z + e.reach) / BUCKET); j++) {
                    const k = key(i, j);
                    const at = this.buckets.get(k);
                    if (at) at.push(n);
                    else this.buckets.set(k, [n]);
                }
            }
        }
    }

    /** Every solid whose reach comes within `r` of a point (each once). */
    near(x: number, z: number, r: number, out: Solid[] = []): Solid[] {
        out.length = 0;
        const i0 = Math.floor((x - r) / BUCKET);
        const i1 = Math.floor((x + r) / BUCKET);
        const j0 = Math.floor((z - r) / BUCKET);
        const j1 = Math.floor((z + r) / BUCKET);
        const {given, list} = this;
        if (++this.asks > 0xfffffff0) {
            this.asks = 1;
            given.fill(0);
        }
        const ask = this.asks;
        for (let i = i0; i <= i1; i++) {
            for (let j = j0; j <= j1; j++) {
                const at = this.buckets.get(key(i, j));
                if (!at) continue;
                for (let k = 0; k < at.length; k++) {
                    const n = at[k];
                    if (given[n] === ask) continue;
                    given[n] = ask;
                    if (!this.forestOut?.has(list[n].id)) out.push(list[n]);
                }
            }
        }
        if (this.forestIn) for (const s of this.forestIn.near(x, z, r, this.forestScratch)) out.push(s);
        if (this.homesIn) for (const s of this.homesIn.near(x, z, r, this.homesScratch)) out.push(s);
        return out;
    }

    /**
     * What logging changes (`forest.ts` applyForest): the solids of these ids are left out (a felled tree's trunk), and
     * these are added (a sapling's trunk, scaled as drawn). Null: the island's solids as built.
     */
    setForest(out: ReadonlySet<string> | null, added: readonly Solid[] | null): void {
        this.forestOut = out && out.size ? out : null;
        this.forestIn = added && added.length ? new SolidIndex(added) : null;
    }

    /**
     * The page's drawn garden rooms and raised garden ponds (lane SURFACES 12-04, `town/drawn-homes.ts`): drawn only for
     * the households that keep pets in them, which the page alone knows, so they are not the island's (the server has
     * none: the page's walkers are kept out of what it draws, the server never stricter). Null: none.
     */
    setHomes(added: readonly Solid[] | null): void {
        this.homesIn = added && added.length ? new SolidIndex(added) : null;
    }

    /** The solid a body standing at (x, z) with its feet at `base` touches (the deepest), or null. */
    hit(x: number, z: number, base: number, body: SolidBody): Solid | null {
        let best: Solid | null = null;
        let depth = 0;
        for (const s of this.near(x, z, body.radius + 0.01, this.scratch)) {
            if (!bodyMeetsSolid(s, body.radius)) continue;
            const top = this.topAt ? this.topAt(s, x, z) : s.y1;
            if (!spansSolid(s, base, body.height, top) || body.skip?.(s, top)) continue;
            const d = body.radius - solidDistance(s, x, z, base, body.height);
            if (d > depth) {
                depth = d;
                best = s;
            }
        }
        return best;
    }

    /** Every solid a body standing at (x, z) with its feet at `base` touches (a new list). */
    touching(x: number, z: number, base: number, body: SolidBody): Solid[] {
        const out: Solid[] = [];
        for (const s of this.near(x, z, body.radius + 0.01, this.scratch)) {
            if (!bodyMeetsSolid(s, body.radius)) continue;
            const top = this.topAt ? this.topAt(s, x, z) : s.y1;
            if (!spansSolid(s, base, body.height, top) || body.skip?.(s, top)) continue;
            if (solidDistance(s, x, z, base, body.height) < body.radius) out.push(s);
        }
        return out;
    }

    /** How far a body at (x, z) with its feet at `base` is from the nearest solid it meets (m, negative inside one), up to `cap`. */
    clearance(x: number, z: number, base: number, body: SolidBody, cap: number): number {
        let best = cap;
        for (const s of this.near(x, z, cap + body.radius, this.scratch)) {
            if (!bodyMeetsSolid(s, body.radius)) continue;
            const top = this.topAt ? this.topAt(s, x, z) : s.y1;
            if (!spansSolid(s, base, body.height, top) || body.skip?.(s, top)) continue;
            const d = solidDistance(s, x, z, base, body.height) - body.radius;
            if (d < best) best = d;
        }
        return best;
    }

    /**
     * The first solid a body touches going straight from a to b (its feet at `baseAt(f)`, f from 0 to 1 along it), or
     * null. Marched by its clearance, never more than 0.25 m a step (its feet's height changes along the way), so no
     * fence is ever stepped over.
     */
    sweep(ax: number, az: number, bx: number, bz: number, baseAt: (f: number) => number, body: SolidBody): Solid | null {
        const length = Math.hypot(bx - ax, bz - az);
        let s = 0;
        for (let guard = 0; guard < 4000; guard++) {
            const f = length > 0 ? s / length : 1;
            const x = ax + (bx - ax) * f;
            const z = az + (bz - az) * f;
            const base = baseAt(f);
            const free = this.clearance(x, z, base, body, 2);
            if (free < 0) return this.hit(x, z, base, body);
            if (s >= length) return null;
            s = Math.min(s + Math.min(Math.max(free, 0.02), 0.25), length);
        }
        return null;
    }
}
