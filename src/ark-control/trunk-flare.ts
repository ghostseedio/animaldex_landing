/**
 * A tree's foot as drawn (lane SURFACES, the owner 12-05 via coordinator 70: "a steered Sumatran tiger walks INTO a big
 * rainforest tree's flared buttress base"). A drawn trunk's solid is a cone fitted to its bark up its height
 * (`solids.ts` TrunkCone); a rainforest emergent's foot flares to 2.3 m from its axis where that cone is 0.6 m, a
 * kapok's to 4.4 m, a mangrove's prop roots to 2.8 m, and a body walked a metre and more into the drawn wood. The foot
 * is now its own: the asset's lod0 wood sliced at heights up its foot, the furthest wood in each of 48 sectors round its
 * origin (`scripts/ark-trunk-flares.mjs`, `trunk-flares.json`), set where the tree is drawn (its root, turn and scale).
 *
 * One model: the page's colliders (`collide/colliders.ts`, the walk grid and every background walker's paths), and the
 * solids practice and the server judge a steered body by (`solids.ts`) carry the same `TrunkFlare` and meet it here.
 * Pure: data in, a distance out.
 */
import flares from "@/ark-scene/trunk-flares.json";

/** A placed tree's foot: its asset (`trunk-flares.json`), its root (x, y, z: the asset's origin), its turn and its scale. */
export type TrunkFlare = {asset: string; x: number; y: number; z: number; rot: number; k: number};

type Profile = {h: number[]; r: number[][]; widest: number};
const BINS = (flares as {bins: number}).bins;
const PROFILES = new Map<string, Profile>(
    Object.entries((flares as unknown as {assets: Record<string, {h: number[]; r: number[][]}>}).assets).map(([id, p]) => [id, {h: p.h, r: p.r, widest: Math.max(...p.r[0])}])
);

/** Whether this asset's foot is kept (it flares well past its trunk). */
export function hasFlare(asset: string | undefined): boolean {
    return !!asset && PROFILES.has(asset);
}

/** The furthest a placed foot reaches from its root (m, world). */
export function flareReach(f: TrunkFlare): number {
    const p = PROFILES.get(f.asset);
    return p ? p.widest * f.k : 0;
}

/** The foot's top (m, world): above it the trunk's cone alone. */
export function flareTop(f: TrunkFlare): number {
    const p = PROFILES.get(f.asset);
    return p ? f.y + p.h[p.h.length - 1] * f.k : -Infinity;
}

/** The foot's widest outline in the world (its lowest slice's corners, `n` of them round it). */
export function flareOutline(f: TrunkFlare): Array<{x: number; z: number}> {
    const p = PROFILES.get(f.asset);
    if (!p) return [];
    const step = (2 * Math.PI) / BINS;
    const c = Math.cos(f.rot);
    const sn = Math.sin(f.rot);
    return p.r[0].map((r, s) => {
        const a = -Math.PI + (s + 0.5) * step;
        const ax = Math.cos(a) * r * f.k;
        const az = Math.sin(a) * r * f.k;
        // (The placement's turn: `tree-climb.ts` placedTrunk's.)
        return {x: f.x + ax * c + az * sn, z: f.z - ax * sn + az * c};
    });
}

const row = new Float64Array(64);

/**
 * The signed distance from (x, z) to the foot's outline at height `lo` (m, negative inside): a body whose span starts
 * there meets the foot's widest (each slice holds no more than the one below it). Below the root, its lowest slice;
 * at or above its top, none (Infinity). Without a known height (`lo` -Infinity), its lowest slice.
 */
export function flareDistance(f: TrunkFlare, x: number, z: number, lo = -Infinity): number {
    const p = PROFILES.get(f.asset);
    if (!p) return Infinity;
    const h = Number.isFinite(lo) ? (lo - f.y) / f.k : 0;
    const n = p.h.length;
    if (h >= p.h[n - 1]) return Infinity;
    // The slice at h: between the two rows round it.
    let i = 0;
    while (i < n - 2 && p.h[i + 1] <= h) i++;
    const t = h <= p.h[i] ? 0 : Math.min((h - p.h[i]) / (p.h[i + 1] - p.h[i]), 1);
    let widest = 0;
    for (let s = 0; s < BINS; s++) {
        const v = p.r[i][s] + (p.r[i + 1][s] - p.r[i][s]) * t;
        row[s] = v;
        if (v > widest) widest = v;
    }
    // Into the asset's own frame (the placement's turn undone, `tree-climb.ts` placedTrunk's), in its metres.
    const c = Math.cos(f.rot);
    const sn = Math.sin(f.rot);
    const dx = x - f.x;
    const dz = z - f.z;
    const ax = (dx * c - dz * sn) / f.k;
    const az = (dx * sn + dz * c) / f.k;
    const rho = Math.hypot(ax, az);
    // (Far off: no nearer than its widest; never more than the true distance.)
    if (rho - widest > 3 / f.k) return (rho - widest) * f.k;
    // The outline: a vertex in the middle of each sector at its reach.
    const step = (2 * Math.PI) / BINS;
    const vx = (s: number) => Math.cos(-Math.PI + (s + 0.5) * step) * row[s];
    const vz = (s: number) => Math.sin(-Math.PI + (s + 0.5) * step) * row[s];
    // Inside: nearer the origin than the edge the ray to the point crosses.
    const u = (Math.atan2(az, ax) + Math.PI) / step - 0.5;
    const a = ((Math.floor(u) % BINS) + BINS) % BINS;
    const b = (a + 1) % BINS;
    const ex = vx(b) - vx(a);
    const ez = vz(b) - vz(a);
    // (The ray from the origin through (ax, az) meets a–b where a + s(b − a) is along it.)
    const den = ax * ez - az * ex;
    const cross = Math.abs(den) > 1e-12 ? (vx(a) * ez - vz(a) * ex) / den : 1;
    const inside = rho < 1e-9 || cross > 1;
    let best = Infinity;
    for (let s = 0; s < BINS; s++) {
        const e = (s + 1) % BINS;
        // (No nearer than the gap to its farther end's circle: skip the edges that cannot beat the best.)
        if (rho - Math.max(row[s], row[e]) > best) continue;
        const d = segment(ax, az, vx(s), vz(s), vx(e), vz(e));
        if (d < best) best = d;
    }
    return (inside ? -best : best) * f.k;
}

function segment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax;
    const dz = bz - az;
    const l = dx * dx + dz * dz;
    const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/**
 * How far the foot reaches from its root along a way out (dx, dz: unit, world) at height `y` (m, world): where a climber
 * meets its bark there (`tree-climb.ts` trunkFrame); 0 at or above its top.
 */
export function flareRadiusAlong(f: TrunkFlare, y: number, dx: number, dz: number): number {
    const p = PROFILES.get(f.asset);
    if (!p) return 0;
    const h = (y - f.y) / f.k;
    const n = p.h.length;
    if (h >= p.h[n - 1]) return 0;
    let i = 0;
    while (i < n - 2 && p.h[i + 1] <= h) i++;
    const t = h <= p.h[i] ? 0 : Math.min((h - p.h[i]) / (p.h[i + 1] - p.h[i]), 1);
    const c = Math.cos(f.rot);
    const sn = Math.sin(f.rot);
    const ax = dx * c - dz * sn;
    const az = dx * sn + dz * c;
    const step = (2 * Math.PI) / BINS;
    const u = (Math.atan2(az, ax) + Math.PI) / step - 0.5;
    const a = ((Math.floor(u) % BINS) + BINS) % BINS;
    const b = (a + 1) % BINS;
    const ra = p.r[i][a] + (p.r[i + 1][a] - p.r[i][a]) * t;
    const rb = p.r[i][b] + (p.r[i + 1][b] - p.r[i][b]) * t;
    // (Where the ray meets the outline's edge between the two sectors' corners, as `flareDistance` draws it.)
    const angA = -Math.PI + (a + 0.5) * step;
    const angB = -Math.PI + (b + 0.5) * step;
    const vax = Math.cos(angA) * ra;
    const vaz = Math.sin(angA) * ra;
    const ex = Math.cos(angB) * rb - vax;
    const ez = Math.sin(angB) * rb - vaz;
    const den = ax * ez - az * ex;
    const reach = Math.abs(den) > 1e-12 ? (vax * ez - vaz * ex) / den : Math.max(ra, rb);
    return Math.max(reach, 0) * f.k;
}
