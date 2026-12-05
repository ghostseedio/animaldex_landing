/**
 * WORLD-ART: the jungle's plant kit, procedural (no textures, no downloads): each kind one small vertex-coloured
 * geometry, drawn instanced (`art/jungle-render.ts`), its leaves bending in the wind by `aBend` (0 at the foot, 1 at a
 * leaf's tip). Sized at scale 1 as the real plant's middle size (an Alocasia clump about 1.1 m tall, a tree fern
 * 3.4 m, a banana 3 m), on the island's scale.
 *
 * - alocasia (elephant ear): arrow-heart blades held up on long stalks, dark glossy green, pale veins;
 * - monstera: round split leaves, the splits cut through the blade's outer half;
 * - fern: a dense ground fern, a dozen arching fronds;
 * - tree-fern: a dark fibrous trunk and a crown of long arching fronds;
 * - banana: a green pseudostem and broad paddle leaves, torn along their veins;
 * - heliconia: paddle leaves on stems and the red and yellow lobster-claw bracts hanging between them;
 * - palmlet: an understorey palm, a thin trunk and pinnate fronds.
 *
 * Every builder is pure (fixed seeds): the same geometry on every device. Triangle counts, scale 1 (each one budgeted
 * to stay under 260): `plantTriangles()`.
 */

import {BufferAttribute, BufferGeometry, Color} from "three";
import type {JunglePlantKind} from "@/ark-scene/islands/wild/art/jungle-recipe";

export type V3 = [number, number, number];

/** The level of detail the builders are making (`plantGeometry`): read by each new `Builder`. */
let buildLod: 0 | 1 = 0;

export class Builder {
    positions: number[] = [];
    colours: number[] = [];
    bends: number[] = [];
    /**
     * LOOK (the owner's "crude low-poly foreground plants", 12-05): which triangles are leaves (`blade`'s), 1 a
     * triangle. Their normals are foliage normals (`geometry`): each corner's the blade's own smoothed over the leaf and
     * turned up, the same whichever face is seen (the material does not flip the back's), so a leaf is never black from
     * below and never faceted; stalks and trunks keep their faces'.
     */
    leafy: number[] = [];
    /** Whether `tri` is drawing a leaf now (`blade` sets it). */
    leaf = false;
    /** Whether `tri` is drawing a round stem now (`tube` sets it): smooth normals round it, not a face's each side. */
    round = false;
    /** 1: the far level (`plantGeometry`): blades with half their segments, tubes three-sided. */
    readonly lod: 0 | 1 = buildLod;
    tri(a: V3, b: V3, c: V3, ca: Color, cb: Color, cc: Color, ba: number, bb: number, bc: number): void {
        this.positions.push(...a, ...b, ...c);
        this.colours.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
        this.bends.push(ba, bb, bc);
        this.leafy.push(this.leaf ? 1 : this.round ? 2 : 0);
    }
    geometry(): BufferGeometry {
        const g = new BufferGeometry();
        g.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
        g.setAttribute("color", new BufferAttribute(new Float32Array(this.colours), 3));
        g.setAttribute("aBend", new BufferAttribute(new Float32Array(this.bends), 1));
        g.computeVertexNormals();
        foliageNormals(this.positions, this.leafy, g.getAttribute("normal").array as Float32Array);
        // (1 on a round stem's corners: the material draws bark on them, `jungle-render.ts` plantMaterial.)
        const stem = new Float32Array(this.leafy.length * 3);
        for (let t = 0; t < this.leafy.length; t++) if (this.leafy[t] === 2) stem.fill(1, t * 3, t * 3 + 3);
        g.setAttribute("aStem", new BufferAttribute(stem, 1));
        g.computeBoundingSphere();
        return g;
    }
}

/**
 * The leaves' corners' normals: the faces' (turned up, weighted by area) summed at each place a corner stands (so a
 * blade's two halves and its segments share one smooth normal), then leaned up and out from the plant's middle. A
 * round stem's (`tube`, 2): its faces' summed the same way, as they face (a smooth trunk, not a prism's flat sides).
 */
function foliageNormals(pos: readonly number[], leafy: readonly number[], out: Float32Array): void {
    const sums = new Map<string, [number, number, number]>();
    const keyOf = (i: number, kind: number) => `${kind}:${Math.round(pos[i] * 1e4)},${Math.round(pos[i + 1] * 1e4)},${Math.round(pos[i + 2] * 1e4)}`;
    for (let t = 0; t < leafy.length; t++) {
        const kind = leafy[t];
        if (!kind) continue;
        const o = t * 9;
        const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
        const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        if (kind === 1 && ny < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
        }
        for (let k = 0; k < 3; k++) {
            const key = keyOf(o + k * 3, kind);
            const sum = sums.get(key);
            if (sum) {
                sum[0] += nx;
                sum[1] += ny;
                sum[2] += nz;
            } else sums.set(key, [nx, ny, nz]);
        }
    }
    for (let t = 0; t < leafy.length; t++) {
        const kind = leafy[t];
        if (!kind) continue;
        for (let k = 0; k < 3; k++) {
            const i = t * 9 + k * 3;
            const sum = sums.get(keyOf(i, kind))!;
            const l = Math.hypot(sum[0], sum[1], sum[2]) || 1;
            if (kind === 2) {
                out[i] = sum[0] / l;
                out[i + 1] = sum[1] / l;
                out[i + 2] = sum[2] / l;
                continue;
            }
            const r = Math.hypot(pos[i], pos[i + 2]);
            const rx = r > 1e-3 ? pos[i] / r : 0;
            const rz = r > 1e-3 ? pos[i + 2] / r : 0;
            const x = (sum[0] / l) * 0.7 + rx * 0.15;
            const y = (sum[1] / l) * 0.7 + 0.3;
            const z = (sum[2] / l) * 0.7 + rz * 0.15;
            const m = Math.hypot(x, y, z) || 1;
            out[i] = x / m;
            out[i + 1] = y / m;
            out[i + 2] = z / m;
        }
    }
}

export function hash(n: number): number {
    const s = Math.sin(n * 91.345 + 47.853) * 43758.5453;
    return s - Math.floor(s);
}

/**
 * A blade along an arc: from `base`, out along the heading `a` (rad), lifted by `lift` (rad) and drooping by `droop`
 * (m at its tip), `length` long; its half-width at t (0 base … 1 tip) is `width * shape(t)`; folded a little along its
 * midrib (glossy leaves are never flat). `cut(t, side)` leaves out a triangle; `slit(t, side)` opens a narrow split
 * from the edge to the midrib at the segment boundary t (side -1 the left half, 1 the right: a monstera's splits;
 * LOOK 12-05: cutting whole segments out read as wide black bars over the floor); `jag` tears it.
 */
export function blade(
    b: Builder,
    base: V3,
    a: number,
    lift: number,
    length: number,
    width: number,
    droop: number,
    shape: (t: number) => number,
    colours: {base: Color; tip: Color; rib: Color},
    segments: number,
    bendFrom: number,
    opts: {cut?: (t: number, side: number) => boolean; slit?: (t: number, side: number) => boolean; jag?: number; seed?: number} = {}
): V3 {
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz;
    const pz = dx;
    if (b.lod) segments = Math.max(2, Math.ceil(segments / 2));
    const wasLeaf = b.leaf;
    b.leaf = true;
    const along = (t: number): V3 => {
        const r = length * t * Math.cos(lift);
        return [base[0] + dx * r, base[1] + length * t * Math.sin(lift) - droop * t * t, base[2] + dz * r];
    };
    // (A half's edge at t: side -1 the left, 1 the right, folded down from the midrib.)
    const edgeAt = (t: number, side: number, tear: number): V3 => {
        const m = along(t);
        const w = width * shape(t) * tear;
        return [m[0] - side * px * w, m[1] - 0.18 * w, m[2] - side * pz * w];
    };
    // (A split's half width at the edge, in t: a few centimetres on a monstera's leaf.)
    const gap = 0.022;
    let prev: {m: V3; t: number; tear: number} | null = null;
    const c = new Color();
    const cr = new Color();
    for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const m = along(t);
        const tear = opts.jag ? 1 - opts.jag * hash((opts.seed ?? 0) * 31 + s) : 1;
        if (prev) {
            c.copy(colours.base).lerp(colours.tip, t);
            cr.copy(colours.rib).lerp(colours.tip, t * 0.5);
            const bend0 = bendFrom + (1 - bendFrom) * prev.t;
            const bend1 = bendFrom + (1 - bendFrom) * t;
            for (const side of [-1, 1]) {
                if (opts.cut?.(t, side)) continue;
                // (A split at either end of this segment: its edge drawn short of the boundary, the midrib whole.)
                const open0 = s > 1 && Boolean(opts.slit?.(prev.t, side));
                const open1 = s < segments && Boolean(opts.slit?.(t, side));
                const e0 = edgeAt(open0 ? prev.t + gap : prev.t, side, prev.tear);
                const e1 = edgeAt(open1 ? t - gap : t, side, tear);
                if (side < 0) {
                    b.tri(prev.m, e0, m, cr, c, cr, bend0, bend0, bend1);
                    b.tri(e0, e1, m, c, c, cr, bend0, bend1, bend1);
                } else {
                    b.tri(prev.m, m, e0, cr, cr, c, bend0, bend1, bend0);
                    b.tri(e0, m, e1, c, cr, c, bend0, bend1, bend1);
                }
            }
        }
        prev = {m, t, tear};
    }
    b.leaf = wasLeaf;
    return along(1);
}

/** A stalk or trunk: an n-sided tube from `a` to `b`, radius r0 at a to r1 at b. */
export function tube(b: Builder, a: V3, top: V3, r0: number, r1: number, sides: number, colour: Color, bendA: number, bendB: number, dark = 0.75): void {
    if (b.lod) sides = Math.min(sides, 3);
    // LOOK (12-05, the coordinator: "pitch-black tree trunks by day"): round, its normals smooth round it, its bark's
    // shade varying side to side between `dark` and full and darker at its foot; every other side was `dark` (a striped
    // prism, the tree ferns' near black).
    const wasRound = b.round;
    b.round = true;
    const foot = new Color();
    const head = new Color();
    for (let k = 0; k < sides; k++) {
        const a0 = (k / sides) * Math.PI * 2;
        const a1 = ((k + 1) / sides) * Math.PI * 2;
        const p = (o: V3, r: number, ang: number): V3 => [o[0] + Math.cos(ang) * r, o[1], o[2] + Math.sin(ang) * r];
        const shade = dark + (1 - dark) * hash(k * 7.31 + r0 * 113 + sides);
        head.copy(colour).multiplyScalar(shade);
        foot.copy(colour).multiplyScalar(shade * 0.8);
        b.tri(p(a, r0, a0), p(top, r1, a0), p(a, r0, a1), foot, head, foot, bendA, bendB, bendA);
        b.tri(p(a, r0, a1), p(top, r1, a0), p(top, r1, a1), foot, head, head, bendA, bendB, bendB);
    }
    b.round = wasRound;
}

const heart = (t: number) => (t < 0.18 ? 0.55 + 2.2 * t : Math.pow(Math.max(1 - (t - 0.18) / 0.82, 0), 0.75)) * 0.95;
const paddle = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(Math.max(t, 0.02), 0.98)), 0.45);
const frond = (t: number) => Math.sin(Math.PI * Math.min(t + 0.1, 1)) * 0.9 + 0.08;
/** A pinnate frond: wide where a pinna stands, narrow between (its leaflets read at a distance). */
const pinnate = (n: number) => (t: number) => frond(t) * (0.25 + 0.75 * Math.pow(Math.abs(Math.sin(t * Math.PI * n)), 0.6));

const C = (hex: string) => new Color(hex);

function alocasia(): BufferGeometry {
    const b = new Builder();
    const leaves = 6;
    for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * Math.PI * 2 + hash(i) * 0.6;
        const h = 0.45 + 0.4 * hash(i + 3);
        const reach = 0.15 + 0.12 * hash(i + 5);
        const top: V3 = [Math.cos(a) * reach, h, Math.sin(a) * reach];
        tube(b, [0, 0, 0], top, 0.025, 0.014, 3, C("#3d6b2a"), 0, 0.5);
        // (The blade hangs from the stalk's top, tip down and out: the elephant's ear.)
        blade(b, top, a, -0.35 - 0.3 * hash(i + 7), 0.62 + 0.18 * hash(i + 9), 0.3, 0.12, heart, {base: C("#1d4a1f"), tip: C("#2b6326"), rib: C("#8fb36b")}, 6, 0.5);
    }
    return b.geometry();
}

function monstera(): BufferGeometry {
    const b = new Builder();
    const leaves = 5;
    for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * Math.PI * 2 + hash(i + 20) * 0.7;
        const h = 0.35 + 0.35 * hash(i + 21);
        const top: V3 = [Math.cos(a) * 0.2, h, Math.sin(a) * 0.2];
        tube(b, [0, 0, 0], top, 0.02, 0.014, 3, C("#2f5a22"), 0, 0.45);
        const seed = i;
        blade(b, top, a, -0.1 - 0.25 * hash(i + 22), 0.72, 0.36, 0.18, (t) => Math.pow(Math.sin(Math.PI * Math.min(t * 0.92 + 0.08, 1)), 0.6), {base: C("#18421b"), tip: C("#24561f"), rib: C("#3f7a33")}, 9, 0.45, {
            // The splits: every other segment's outer triangles gone over the blade's outer part.
            slit: (t, side) => t > 0.3 && t < 0.95 && hash(seed * 7 + Math.round(t * 9) + side) > 0.55
        });
    }
    return b.geometry();
}

function fern(scale = 1, fronds = 9, colours = {base: C("#20421a"), tip: C("#4d7d2c"), rib: C("#2d531f")}): BufferGeometry {
    const b = new Builder();
    for (let f = 0; f < fronds; f++) {
        const a = (f / fronds) * Math.PI * 2 + hash(f + 40) * 0.5;
        blade(b, [0, 0.02, 0], a, 0.75 + 0.45 * hash(f + 41), (0.62 + 0.3 * hash(f + 42)) * scale, 0.12 * scale, 0.55 * scale, pinnate(5), colours, 4, 0.1);
    }
    return b.geometry();
}

function treeFern(): BufferGeometry {
    const b = new Builder();
    const h = 2.8;
    // (A slight lean, the fibrous trunk thickening to its foot.)
    tube(b, [0, 0, 0], [0.12, h, 0.05], 0.16, 0.11, 8, C("#7d6046"), 0, 0.25, 0.75);
    const crown: V3 = [0.12, h, 0.05];
    const fronds = 9;
    for (let f = 0; f < fronds; f++) {
        const a = (f / fronds) * Math.PI * 2 + hash(f + 60) * 0.4;
        blade(b, crown, a, 0.55 + 0.35 * hash(f + 61), 1.7 + 0.4 * hash(f + 62), 0.26, 1.1, pinnate(6), {base: C("#2a5220"), tip: C("#5b8f33"), rib: C("#3b3020")}, 5, 0.3);
    }
    // The curled fiddleheads unrolling in the crown's middle.
    for (let k = 0; k < 3; k++) blade(b, crown, k * 2.1, 1.25, 0.35, 0.05, 0.25, frond, {base: C("#6b7f3a"), tip: C("#7d8f45"), rib: C("#4b3a22")}, 3, 0.3);
    return b.geometry();
}

function banana(): BufferGeometry {
    const b = new Builder();
    const h = 1.9;
    tube(b, [0, 0, 0], [0, h, 0], 0.13, 0.09, 6, C("#5e7a33"), 0, 0.2, 0.7);
    const leaves = 7;
    for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * Math.PI * 2 + hash(i + 80) * 0.5;
        const at: V3 = [0, h - 0.15 * (i % 3), 0];
        blade(b, at, a, 0.55 + 0.4 * hash(i + 81), 1.45 + 0.35 * hash(i + 82), 0.3, 0.75, paddle, {base: C("#3f7d2a"), tip: C("#6aa63e"), rib: C("#a8c46b")}, 5, 0.25, {jag: 0.45, seed: i});
    }
    return b.geometry();
}

function heliconia(): BufferGeometry {
    const b = new Builder();
    const stems = 3;
    for (let s = 0; s < stems; s++) {
        const a0 = (s / stems) * Math.PI * 2;
        const foot: V3 = [Math.cos(a0) * 0.18, 0, Math.sin(a0) * 0.18];
        const h = 1.1 + 0.35 * hash(s + 100);
        const top: V3 = [foot[0] * 1.3, h, foot[2] * 1.3];
        tube(b, foot, top, 0.025, 0.018, 3, C("#3c6a27"), 0, 0.4);
        for (let i = 0; i < 2; i++) blade(b, [top[0], h * (0.7 + 0.25 * i), top[2]], a0 + (i ? 2.2 : -1.6) + hash(s * 3 + i) * 0.5, 0.7, 0.95, 0.17, 0.45, paddle, {base: C("#2f6a24"), tip: C("#4e8a32"), rib: C("#7fa356")}, 6, 0.35, {jag: 0.25, seed: s * 5 + i});
        // The bracts: boat-shaped, red with yellow lips, alternating down a hanging zig-zag stalk.
        const red = C("#c8321c");
        const lip = C("#f0c53a");
        let p: V3 = [top[0], h + 0.05, top[2]];
        for (let k = 0; k < 6; k++) {
            const side = k % 2 ? 1 : -1;
            const q: V3 = [p[0] + side * 0.07, p[1] - 0.09, p[2] + 0.02];
            const tip: V3 = [q[0] + side * 0.16, q[1] + 0.04, q[2] + 0.04];
            const under: V3 = [q[0] + side * 0.05, q[1] - 0.06, q[2] - 0.03];
            b.tri(p, tip, q, red, lip, red, 0.6, 0.8, 0.65);
            b.tri(q, tip, under, red, lip, red, 0.65, 0.8, 0.65);
            p = q;
        }
    }
    return b.geometry();
}

function palmlet(): BufferGeometry {
    const b = new Builder();
    const h = 1.7;
    tube(b, [0, 0, 0], [0.06, h, 0], 0.05, 0.04, 5, C("#857660"), 0, 0.3, 0.8);
    const crown: V3 = [0.06, h, 0];
    const fronds = 8;
    for (let f = 0; f < fronds; f++) {
        const a = (f / fronds) * Math.PI * 2 + hash(f + 120) * 0.4;
        blade(b, crown, a, 0.6 + 0.35 * hash(f + 121), 1.05 + 0.25 * hash(f + 122), 0.2, 0.65, pinnate(5), {base: C("#24521f"), tip: C("#4c8530"), rib: C("#3c3a20")}, 5, 0.3);
    }
    return b.geometry();
}

/** A bromeliad rosette (an epiphyte on a limb): strap leaves round a red heart, about 0.5 m across at scale 1. */
export function epiphyteGeometry(): BufferGeometry {
    const b = new Builder();
    const leaves = 10;
    for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * Math.PI * 2 + hash(i + 140) * 0.3;
        const inner = i % 2 === 0;
        blade(b, [0, 0.03, 0], a, inner ? 1.0 : 0.6, inner ? 0.3 : 0.38, 0.05, 0.12, (t) => 1 - 0.7 * t, {base: inner ? C("#b3341f") : C("#3d6a2a"), tip: inner ? C("#d9502c") : C("#7a9a42"), rib: C("#567a33")}, 3, 0.3);
    }
    return b.geometry();
}

const BUILDERS: Record<JunglePlantKind, () => BufferGeometry> = {alocasia, monstera, fern: () => fern(), "tree-fern": treeFern, banana, heliconia, palmlet};

/** A kind's geometry (built once and shared); `lod` 1: its far level (half the blades' segments, three-sided stems). */
const built = new Map<string, BufferGeometry>();
export function plantGeometry(kind: JunglePlantKind, lod: 0 | 1 = 0): BufferGeometry {
    const key = `${kind}:${lod}`;
    let g = built.get(key);
    if (!g) {
        buildLod = lod;
        try {
            built.set(key, (g = BUILDERS[kind]()));
        } finally {
            buildLod = 0;
        }
    }
    return g;
}

/** Triangles per kind at scale 1 (the budget's measure), at a level of detail. */
export function plantTriangles(lod: 0 | 1 = 0): Record<JunglePlantKind, number> {
    const out = {} as Record<JunglePlantKind, number>;
    for (const kind of Object.keys(BUILDERS) as JunglePlantKind[]) out[kind] = plantGeometry(kind, lod).getAttribute("position").count / 3;
    return out;
}
