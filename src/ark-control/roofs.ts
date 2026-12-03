/**
 * The town's roofs as drawn, for a flyer that lands on one (lane SURFACES, the owner 2026-12-02: "did you check slanted
 * roofs of houses for birds landing"; 2026-12-03: "some roofs, like angled ones, have bad collision; a pigeon can't land
 * on them, or on the slope it's in mid air, like where 2 sloped roofs meet").
 *
 * Each building's roof is its drawn triangles (`roof-perch.ts` buildingSolid, the very ones the town draws: every one
 * that is not upright, over its foot), as float32, and the roof's height at a point is the highest of them there,
 * exactly: on a pitch, along a ridge or a hip, down a valley, out on the eaves' overhang, on a chimney or a tower's top.
 * It was a 12.5 cm grid of heights read bilinearly with rules for its steps and ridges (a landed bird up to 22 cm off a
 * slope, 21 cm off a valley, 31 cm at an eave), and a cell had a roof only where its 1 m middle was by the building, so
 * 10 % of the drawn roofs refused a landing (36 % of the eaves' overhang, 43 % of the rims; town v3, 321,808 points of
 * 191 buildings); practice's town had no roofs at all (82 % refused, the rest at the plan's ridge: up to 1 m in the air
 * over a pitch). The
 * page builds a building's triangles the first time something asks near it; the server reads them all from the atlas's
 * header (the bake built them with the same function), so both stand a bird at the same height, to the bit.
 *
 * Pure: no Node, no DOM.
 */

/** How far round the footprint the roof reaches (m): the eaves' overhang. */
export const ROOF_OVER = 1;

/** A building's footprint (the town plan's box: local x = dx cos + dz sin, local z = −dx sin + dz cos, `geom.ts` inBox). */
export type RoofOutline = {id: string; x: number; z: number; w: number; d: number; rot: number};

/**
 * A building's drawn roof: its footprint's frame (`hx`, `hz`: its half sizes and the overhang) and its triangles (world
 * positions, x y z a vertex, three a triangle, float32), bucketed on a 1 m grid over their bounds (`x0`, `z0`, `ni`).
 */
export type RoofMesh = {id: string; x: number; z: number; cos: number; sin: number; hx: number; hz: number; tris: Float32Array; x0: number; z0: number; ni: number; nj: number; offsets: Uint32Array; items: Uint32Array};

/** The stored form of a mesh (the atlas's header): its triangles as base64 of little-endian float32. */
export type StoredRoofMesh = {id: string; x: number; z: number; cos: number; sin: number; hx: number; hz: number; tris: string};

/** A triangle counts as roof if it rises this far over the building's foot (m): not its floor, its steps, its plinth. */
const OVER_FOOT = 0.5;
/** A triangle steeper than this (the up part of its normal, 84 degrees) is upright: a face, not a surface. */
const UPRIGHT = 0.1;
/** The buckets' size (m). */
const CELL = 1;

/** A building's roof from its drawn triangles (world positions in threes, y up): every one not upright, over its foot. */
export function roofMesh(outline: RoofOutline, positions: ArrayLike<number>): RoofMesh {
    const cos = Math.round(Math.cos(outline.rot) * 1e6) / 1e6;
    const sin = Math.round(Math.sin(outline.rot) * 1e6) / 1e6;
    let foot = Infinity;
    for (let k = 1; k < positions.length; k += 3) foot = Math.min(foot, positions[k]);
    const kept: number[] = [];
    for (let t = 0; t + 8 < positions.length; t += 9) {
        const ux = positions[t + 3] - positions[t];
        const uy = positions[t + 4] - positions[t + 1];
        const uz = positions[t + 5] - positions[t + 2];
        const vx = positions[t + 6] - positions[t];
        const vy = positions[t + 7] - positions[t + 1];
        const vz = positions[t + 8] - positions[t + 2];
        const ny = uz * vx - ux * vz;
        // (Upright, or all but: a wall's face, a barge board, a fascia; nothing stands on it, and its line read as a
        // surface only on its knife edge. A wall's coping and a parapet's top are their own flat triangles.)
        if (Math.abs(ny) < UPRIGHT * Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx)) continue;
        if (Math.max(positions[t + 1], positions[t + 4], positions[t + 7]) < foot + OVER_FOOT) continue;
        for (let k = 0; k < 9; k++) kept.push(positions[t + k]);
    }
    return meshOf({id: outline.id, x: outline.x, z: outline.z, cos, sin, hx: outline.w / 2 + ROOF_OVER, hz: outline.d / 2 + ROOF_OVER}, Float32Array.from(kept));
}

/** A mesh with its buckets, from its frame and its triangles. */
function meshOf(frame: Omit<RoofMesh, "tris" | "x0" | "z0" | "ni" | "nj" | "offsets" | "items">, tris: Float32Array): RoofMesh {
    const count = Math.floor(tris.length / 9);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < count * 3; k++) {
        x0 = Math.min(x0, tris[k * 3]);
        x1 = Math.max(x1, tris[k * 3]);
        z0 = Math.min(z0, tris[k * 3 + 2]);
        z1 = Math.max(z1, tris[k * 3 + 2]);
    }
    if (!count) x0 = x1 = z0 = z1 = 0;
    x0 = Math.floor(x0);
    z0 = Math.floor(z0);
    const ni = Math.max(1, Math.ceil((x1 - x0) / CELL) + 1);
    const nj = Math.max(1, Math.ceil((z1 - z0) / CELL) + 1);
    const span = (t: number): [number, number, number, number] => {
        const o = t * 9;
        const c = (v: number, from: number, n: number) => Math.min(Math.max(Math.floor((v - from) / CELL), 0), n - 1);
        return [c(Math.min(tris[o], tris[o + 3], tris[o + 6]), x0, ni), c(Math.max(tris[o], tris[o + 3], tris[o + 6]), x0, ni), c(Math.min(tris[o + 2], tris[o + 5], tris[o + 8]), z0, nj), c(Math.max(tris[o + 2], tris[o + 5], tris[o + 8]), z0, nj)];
    };
    const offsets = new Uint32Array(ni * nj + 1);
    for (let t = 0; t < count; t++) {
        const [i0, i1, j0, j1] = span(t);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) offsets[j * ni + i + 1]++;
    }
    for (let k = 1; k <= ni * nj; k++) offsets[k] += offsets[k - 1];
    const items = new Uint32Array(offsets[ni * nj]);
    const fill = offsets.slice(0, ni * nj);
    for (let t = 0; t < count; t++) {
        const [i0, i1, j0, j1] = span(t);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) items[fill[j * ni + i]++] = t;
    }
    return {...frame, tris, x0, z0, ni, nj, offsets, items};
}

/** The drawn roof's height at a point (m): the highest of its triangles over it, or null where none is. */
export function meshTop(m: RoofMesh, x: number, z: number): number | null {
    const i = Math.floor((x - m.x0) / CELL);
    const j = Math.floor((z - m.z0) / CELL);
    if (i < 0 || j < 0 || i >= m.ni || j >= m.nj) return null;
    const t = m.tris;
    let best: number | null = null;
    for (let k = m.offsets[j * m.ni + i]; k < m.offsets[j * m.ni + i + 1]; k++) {
        const o = m.items[k] * 9;
        const ax = t[o], az = t[o + 2], bx = t[o + 3], bz = t[o + 5], cx = t[o + 6], cz = t[o + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const w = 1 - u - v;
        // (On a shared edge, a ridge's, a hip's or a valley's: both of its triangles answer, the same.)
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        const y = u * t[o + 1] + v * t[o + 4] + w * t[o + 7];
        if (best === null || y > best) best = y;
    }
    return best;
}

/** Whether a point is over a mesh's footprint and its overhang. */
function over(m: Pick<RoofMesh, "x" | "z" | "cos" | "sin" | "hx" | "hz">, x: number, z: number): boolean {
    const dx = x - m.x;
    const dz = z - m.z;
    return Math.abs(dx * m.cos + dz * m.sin) <= m.hx && Math.abs(-dx * m.sin + dz * m.cos) <= m.hz;
}

/** The nearest point of a mesh's footprint (its building's box, not the overhang) to a point, in the world. */
function intoFootprint(g: Pick<RoofMesh, "x" | "z" | "cos" | "sin" | "hx" | "hz">, x: number, z: number): {x: number; z: number} {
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
const ORIGIN = {x: 0, z: 0};

/**
 * An island's roofs: their outlines, indexed, and each mesh when first asked (or all at once, from an atlas). `origin`:
 * the frame it is read in sits there in the roofs' own (practice's town, round its middle across the strait: `centred`).
 */
export class RoofIndex {
    private readonly meshes: Map<string, RoofMesh | null>;
    private readonly buckets = new Map<number, Array<{o: RoofOutline; frame: Pick<RoofMesh, "x" | "z" | "cos" | "sin" | "hx" | "hz">}>>();
    private readonly byId = new Map<string, RoofOutline>();

    constructor(readonly outlines: readonly RoofOutline[], private readonly build: ((outline: RoofOutline) => RoofMesh | null) | null, meshes: readonly RoofMesh[] = [], private readonly origin: {x: number; z: number} = ORIGIN, shared?: Map<string, RoofMesh | null>) {
        this.meshes = shared ?? new Map();
        for (const g of meshes) this.meshes.set(g.id, g);
        for (const o of outlines) {
            this.byId.set(o.id, o);
            const given = this.meshes.get(o.id);
            const frame = given ? {x: given.x, z: given.z, cos: given.cos, sin: given.sin, hx: given.hx, hz: given.hz} : {x: o.x, z: o.z, cos: Math.round(Math.cos(o.rot) * 1e6) / 1e6, sin: Math.round(Math.sin(o.rot) * 1e6) / 1e6, hx: o.w / 2 + ROOF_OVER, hz: o.d / 2 + ROOF_OVER};
            const r = Math.hypot(o.w, o.d) / 2 + ROOF_OVER;
            for (let i = Math.floor((o.x - r) / BUCKET); i <= Math.floor((o.x + r) / BUCKET); i++) {
                for (let j = Math.floor((o.z - r) / BUCKET); j <= Math.floor((o.z + r) / BUCKET); j++) {
                    const k = key(i, j);
                    const at = this.buckets.get(k);
                    if (at) at.push({o, frame});
                    else this.buckets.set(k, [{o, frame}]);
                }
            }
        }
    }

    /** The same roofs read in another frame (practice's town: its points are the roofs' own plus `origin`). */
    centred(origin: {x: number; z: number}): RoofIndex {
        return new RoofIndex(this.outlines, this.build, [], origin, this.meshes);
    }

    /** A building's mesh (built now if not yet), or null. */
    grid(id: string): RoofMesh | null {
        const hit = this.meshes.get(id);
        if (hit !== undefined) return hit;
        const o = this.byId.get(id);
        const g = o && this.build ? this.build(o) : null;
        this.meshes.set(id, g);
        return g;
    }

    /** Every mesh (each built if not yet), in outline order. */
    all(): RoofMesh[] {
        return this.outlines.map((o) => this.grid(o.id)).filter((g): g is RoofMesh => g !== null);
    }

    /** The highest drawn roof over a point (m), or null where no building's roof is drawn. */
    top(x: number, z: number): number | null {
        x -= this.origin.x;
        z -= this.origin.z;
        let best: number | null = null;
        for (const {o, frame} of this.buckets.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET))) ?? []) {
            // (Only a building whose footprint and overhang the point is over: its mesh is built when first needed.)
            if (!over(frame, x, z)) continue;
            const g = this.grid(o.id);
            const h = g ? meshTop(g, x, z) : null;
            if (h !== null && (best === null || h > best)) best = h;
        }
        return best;
    }

    /** A building's drawn roof over the nearest point of its footprint to (x, z) (m), or null (no mesh, nothing drawn there). */
    topOf(id: string, x: number, z: number): number | null {
        const g = this.grid(id);
        if (!g) return null;
        const p = intoFootprint(g, x - this.origin.x, z - this.origin.z);
        return meshTop(g, p.x, p.z);
    }

    /** The meshes as the atlas stores them. */
    stored(): StoredRoofMesh[] {
        return this.all().map((g) => ({id: g.id, x: g.x, z: g.z, cos: g.cos, sin: g.sin, hx: g.hx, hz: g.hz, tris: toBase64(g.tris)}));
    }
}

/** Meshes from the atlas's header (an older atlas's grids, `cm`, are none: bake it again). */
export function roofMeshesOf(stored: readonly StoredRoofMesh[]): RoofMesh[] {
    return stored.filter((g) => typeof (g as {tris?: unknown}).tris === "string").map((g) => meshOf({id: g.id, x: g.x, z: g.z, cos: g.cos, sin: g.sin, hx: g.hx, hz: g.hz}, fromBase64(g.tris)));
}

function toBase64(a: Float32Array): string {
    const bytes = new Uint8Array(a.length * 4);
    const view = new DataView(bytes.buffer);
    for (let k = 0; k < a.length; k++) view.setFloat32(k * 4, a[k], true);
    let s = "";
    for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(k, k + 0x8000)));
    return btoa(s);
}

function fromBase64(text: string): Float32Array {
    const s = atob(text);
    const view = new DataView(new ArrayBuffer(s.length));
    for (let k = 0; k < s.length; k++) view.setUint8(k, s.charCodeAt(k));
    const out = new Float32Array(s.length / 4);
    for (let k = 0; k < out.length; k++) out[k] = view.getFloat32(k * 4, true);
    return out;
}
