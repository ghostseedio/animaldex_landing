/**
 * The town's roofs as drawn, for a flyer that lands on one (lane SURFACES, the owner 2026-12-02: "did you check slanted
 * roofs of houses for birds landing"). A cell's flight floor is the plan's top of a building (its ridge) over the whole
 * footprint, so a bird that came down onto a pitched roof stood at the ridge's height everywhere on it: 31 cm over the
 * drawn roof at the ridge (p95 188), 123 cm at mid-slope and 233 cm at the eaves (town v3, 978 points each).
 *
 * Here each building's roof is a grid of the drawn surface's height, `ROOF_STEP` (12.5 cm) apart in the building's own frame (its
 * footprint and `ROOF_OVER` round it, for the eaves' overhang), rasterised from the very triangles the town draws
 * (`roof-perch.ts` buildingSolid): at each grid point the highest drawn surface, or none. Between the points it is
 * bilinear (a roof's pitch is a plane: exact on it; a ridge or a hip line within a few centimetres; a chimney's or a
 * tower's side a step, never a ramp). The page builds a
 * building's grid the first time something asks near it; the server reads them all from the atlas's header (the bake
 * built them with the same function), so both stand a bird at the same height.
 *
 * Pure: no Node, no DOM.
 */

/** The grid's spacing (m) and how far round the footprint it reaches (m): the eaves' overhang. */
export const ROOF_STEP = 0.125;
export const ROOF_OVER = 1;
/** No drawn surface over a grid point (stored). */
const NONE = -32768;

/** A building's footprint (the town plan's box: local x = dx cos + dz sin, local z = −dx sin + dz cos, `geom.ts` inBox). */
export type RoofOutline = {id: string; x: number; z: number; w: number; d: number; rot: number};

/** A building's roof grid (heights in cm, row by row along local z; `NONE` where nothing is drawn). */
export type RoofGrid = {id: string; x: number; z: number; cos: number; sin: number; hx: number; hz: number; ni: number; nj: number; cm: Int16Array};

/** The stored form of a grid (the atlas's header): its heights as base64 of little-endian int16. */
export type StoredRoofGrid = Omit<RoofGrid, "cm"> & {cm: string};

/**
 * A building's grid from its drawn triangles (world positions in threes, y up): each grid point's highest surface. The
 * triangles' own footprints are walked (as `collide/footprint.ts` columnsOf), not every point against every triangle.
 */
export function rasterRoof(outline: RoofOutline, positions: ArrayLike<number>): RoofGrid {
    const cos = Math.round(Math.cos(outline.rot) * 1e6) / 1e6;
    const sin = Math.round(Math.sin(outline.rot) * 1e6) / 1e6;
    const hx = outline.w / 2 + ROOF_OVER;
    const hz = outline.d / 2 + ROOF_OVER;
    const ni = Math.floor((2 * hx) / ROOF_STEP) + 1;
    const nj = Math.floor((2 * hz) / ROOF_STEP) + 1;
    const top = new Float64Array(ni * nj).fill(-Infinity);
    const local = (px: number, pz: number) => {
        const dx = px - outline.x;
        const dz = pz - outline.z;
        return [dx * cos + dz * sin, -dx * sin + dz * cos] as const;
    };
    for (let t = 0; t + 8 < positions.length; t += 9) {
        const [ax, az] = local(positions[t], positions[t + 2]);
        const [bx, bz] = local(positions[t + 3], positions[t + 5]);
        const [cx, cz] = local(positions[t + 6], positions[t + 8]);
        const ay = positions[t + 1];
        const by = positions[t + 4];
        const cy = positions[t + 7];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-9) continue;
        const i0 = Math.max(Math.ceil((Math.min(ax, bx, cx) + hx) / ROOF_STEP - 1e-6), 0);
        const i1 = Math.min(Math.floor((Math.max(ax, bx, cx) + hx) / ROOF_STEP + 1e-6), ni - 1);
        const j0 = Math.max(Math.ceil((Math.min(az, bz, cz) + hz) / ROOF_STEP - 1e-6), 0);
        const j1 = Math.min(Math.floor((Math.max(az, bz, cz) + hz) / ROOF_STEP + 1e-6), nj - 1);
        for (let j = j0; j <= j1; j++) {
            const z = -hz + j * ROOF_STEP;
            for (let i = i0; i <= i1; i++) {
                const x = -hx + i * ROOF_STEP;
                const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
                const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
                const w = 1 - u - v;
                if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
                const y = u * ay + v * by + w * cy;
                const k = j * ni + i;
                if (y > top[k]) top[k] = y;
            }
        }
    }
    const cm = new Int16Array(ni * nj);
    for (let k = 0; k < cm.length; k++) cm[k] = Number.isFinite(top[k]) ? Math.max(-32767, Math.min(32767, Math.round(top[k] * 100))) : NONE;
    return {id: outline.id, x: outline.x, z: outline.z, cos, sin, hx, hz, ni, nj, cm};
}

/** The drawn roof's height at a point of a grid (m), or null off it (bilinear; a missing corner from the plane of the rest). */
export function gridTop(g: RoofGrid, x: number, z: number): number | null {
    const dx = x - g.x;
    const dz = z - g.z;
    const lx = dx * g.cos + dz * g.sin + g.hx;
    const lz = -dx * g.sin + dz * g.cos + g.hz;
    const fi = lx / ROOF_STEP;
    const fj = lz / ROOF_STEP;
    if (fi < 0 || fj < 0 || fi > g.ni - 1 || fj > g.nj - 1) return null;
    const i = Math.min(Math.floor(fi), g.ni - 2);
    const j = Math.min(Math.floor(fj), g.nj - 2);
    const u = fi - i;
    const v = fj - j;
    const at = (a: number, b: number) => g.cm[(j + b) * g.ni + i + a];
    let h00 = at(0, 0), h10 = at(1, 0), h01 = at(0, 1), h11 = at(1, 1);
    const missing = (h00 === NONE ? 1 : 0) + (h10 === NONE ? 1 : 0) + (h01 === NONE ? 1 : 0) + (h11 === NONE ? 1 : 0);
    if (missing === 4) return null;
    if (missing) {
        // (At the drawn roof's rim: the nearest corner must be on it, and a missing one is the plane through the others.)
        const near = (u < 0.5 ? (v < 0.5 ? h00 : h01) : v < 0.5 ? h10 : h11);
        if (near === NONE) return null;
        if (missing > 1 || Math.max(...[h00, h10, h01, h11].filter((h) => h !== NONE)) - Math.min(...[h00, h10, h01, h11].filter((h) => h !== NONE)) > STEP_CM) return near / 100;
        if (h00 === NONE) h00 = h10 + h01 - h11;
        else if (h10 === NONE) h10 = h00 + h11 - h01;
        else if (h01 === NONE) h01 = h00 + h11 - h10;
        else h11 = h10 + h01 - h00;
    }
    // (A drawn step inside the cell, a chimney's or a tower's side: the nearest corner's height, not a ramp up it.)
    if (Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11) > STEP_CM) return (u < 0.5 ? (v < 0.5 ? h00 : h01) : v < 0.5 ? h10 : h11) / 100;
    const flat = h00 + (h10 - h00) * u + (h01 - h00) * v + (h00 - h10 - h01 + h11) * u * v;
    if (missing) return flat / 100;
    // (A ridge or a hip line between the grid's points: the bilinear cuts its top off. Each side is a plane, so the
    // neighbouring cells' planes carried on into this one meet at the ridge: the highest of them, never more than
    // `RIDGE_LIFT` over the bilinear and only from a roof's pitch, not a chimney's side.)
    let best = flat;
    for (const [di, dj] of RIDGE_NEIGHBOURS) {
        const a = i + di;
        const b = j + dj;
        if (a < 0 || b < 0 || a + 1 >= g.ni || b + 1 >= g.nj) continue;
        const p00 = g.cm[b * g.ni + a], p10 = g.cm[b * g.ni + a + 1], p01 = g.cm[(b + 1) * g.ni + a], p11 = g.cm[(b + 1) * g.ni + a + 1];
        if (p00 === NONE || p10 === NONE || p01 === NONE || p11 === NONE) continue;
        // (A plane only: its two diagonals agree.)
        if (Math.abs(p00 + p11 - p10 - p01) > 2) continue;
        const gx = (p10 - p00) / (ROOF_STEP * 100);
        const gz = (p01 - p00) / (ROOF_STEP * 100);
        if (Math.hypot(gx, gz) > RIDGE_PITCH) continue;
        const h = p00 + (p10 - p00) * (u - di) + (p01 - p00) * (v - dj);
        if (h > best && h <= flat + RIDGE_LIFT * 100) best = h;
    }
    return best / 100;
}

const RIDGE_NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];
/** Corners further apart than this (cm, over one `ROOF_STEP`: steeper than 73 degrees) straddle a drawn step. */
const STEP_CM = 40;
/** The steepest roof pitch carried over a ridge (rise over run), and the most it lifts the bilinear (m). */
const RIDGE_PITCH = 2;
const RIDGE_LIFT = 0.15;

/** The nearest point of a grid's footprint (its building's box, not the overhang) to a point, in the world. */
function intoFootprint(g: RoofGrid, x: number, z: number): {x: number; z: number} {
    const dx = x - g.x;
    const dz = z - g.z;
    const bx = g.hx - ROOF_OVER;
    const bz = g.hz - ROOF_OVER;
    const lx = Math.max(-bx, Math.min(bx, dx * g.cos + dz * g.sin));
    const lz = Math.max(-bz, Math.min(bz, -dx * g.sin + dz * g.cos));
    return {x: g.x + lx * g.cos - lz * g.sin, z: g.z + lx * g.sin + lz * g.cos};
}

const BUCKET = 8;
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

/** An island's roofs: their outlines, indexed, and each grid when first asked (or all at once, from an atlas). */
export class RoofIndex {
    private readonly grids = new Map<string, RoofGrid | null>();
    private readonly buckets = new Map<number, RoofOutline[]>();
    private readonly byId = new Map<string, RoofOutline>();

    constructor(readonly outlines: readonly RoofOutline[], private readonly build: ((outline: RoofOutline) => RoofGrid | null) | null, grids: readonly RoofGrid[] = []) {
        for (const g of grids) this.grids.set(g.id, g);
        for (const o of outlines) {
            this.byId.set(o.id, o);
            const r = Math.hypot(o.w, o.d) / 2 + ROOF_OVER;
            for (let i = Math.floor((o.x - r) / BUCKET); i <= Math.floor((o.x + r) / BUCKET); i++) {
                for (let j = Math.floor((o.z - r) / BUCKET); j <= Math.floor((o.z + r) / BUCKET); j++) {
                    const k = key(i, j);
                    const at = this.buckets.get(k);
                    if (at) at.push(o);
                    else this.buckets.set(k, [o]);
                }
            }
        }
    }

    /** A building's grid (built now if not yet), or null. */
    grid(id: string): RoofGrid | null {
        const hit = this.grids.get(id);
        if (hit !== undefined) return hit;
        const o = this.byId.get(id);
        const g = o && this.build ? this.build(o) : null;
        this.grids.set(id, g);
        return g;
    }

    /** Every grid (each built if not yet), in outline order. */
    all(): RoofGrid[] {
        return this.outlines.map((o) => this.grid(o.id)).filter((g): g is RoofGrid => g !== null);
    }

    /** The highest drawn roof over a point (m), or null where no building's roof is drawn. */
    top(x: number, z: number): number | null {
        let best: number | null = null;
        for (const o of this.buckets.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET))) ?? []) {
            const g = this.grid(o.id);
            const h = g ? gridTop(g, x, z) : null;
            if (h !== null && (best === null || h > best)) best = h;
        }
        return best;
    }

    /** A building's drawn roof over the nearest point of its footprint to (x, z) (m), or null (no grid, nothing drawn there). */
    topOf(id: string, x: number, z: number): number | null {
        const g = this.grid(id);
        if (!g) return null;
        const p = intoFootprint(g, x, z);
        return gridTop(g, p.x, p.z);
    }

    /** The grids as the atlas stores them. */
    stored(): StoredRoofGrid[] {
        return this.all().map((g) => ({...g, cm: toBase64(g.cm)}));
    }
}

/** Grids from the atlas's header. */
export function roofGridsOf(stored: readonly StoredRoofGrid[]): RoofGrid[] {
    return stored.map((g) => ({...g, cm: fromBase64(g.cm)}));
}

function toBase64(a: Int16Array): string {
    const bytes = new Uint8Array(a.length * 2);
    for (let k = 0; k < a.length; k++) {
        bytes[2 * k] = a[k] & 0xff;
        bytes[2 * k + 1] = (a[k] >> 8) & 0xff;
    }
    let s = "";
    for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(k, k + 0x8000)));
    return btoa(s);
}

function fromBase64(text: string): Int16Array {
    const s = atob(text);
    const out = new Int16Array(s.length / 2);
    for (let k = 0; k < out.length; k++) {
        const v = s.charCodeAt(2 * k) | (s.charCodeAt(2 * k + 1) << 8);
        out[k] = v > 0x7fff ? v - 0x10000 : v;
    }
    return out;
}
