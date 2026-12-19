/**
 * The desert's buttes and hoodoos as banded sandstone (lane SURFACES for WORLD-ART, the owner 2026-12-03: "the giant
 * canyon stacks need texture and detail improvements; they look out of place": smooth plastic layer cakes against the
 * island's low-poly, textured land). Monument Valley and the Colorado Plateau in the island's own style:
 * - a butte: a scree skirt, a stepped slope of thin soft and hard beds, one tall sheer cliff of a few massive beds, a
 *   thin soft bed receding under the hard caprock, which overhangs it; a hoodoo: beds of every thickness narrowing to a
 *   neck under its caprock;
 * - vertical joints cut down the cliffs, fluted runnels in the soft beds, a lumpy scree skirt at the foot;
 * - fallen blocks on the talus (`talusOf`: solid, the walkers' rocks), sparse scrub on the ledges and the top (`scrubOf`);
 * - painted flat-shaded (`sandstoneMaterial`): each bed its own tone, broken by noise and fine laminae, desert varnish
 *   streaking the steep faces, sand dust on what faces up.
 * One model (`columnModel`) draws it and is the walkers' surface (`collide/rock-surfaces.ts`, by `columnGeometry`'s
 * finest level), so what is drawn is what is stood on. Pure and seeded; metres, foot at y 0, x east, z south, y up.
 */

import {BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, Quaternion, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector3} from "three";
import {hash} from "@/ark-scene/islands/wild/art/jungle-plants";
import {gpuNodes, gpuPort} from "@/ark-scene/gpu/ports";

export type SandstoneKind = "butte" | "hoodoo";

type Bed = {y0: number; y1: number; hard: boolean; tone: number; base: number; drift: number; /** A hard bed's top, out over its own face (a factor). */ lip: number};
type Joint = {a: number; w: number; depth: number; from: number};
/** A column as built: its beds bottom to top, its joints, its outline at an angle in a bed (a factor on R). */
export type ColumnModel = {
    kind: SandstoneKind;
    H: number;
    R: number;
    beds: Bed[];
    joints: Joint[];
    /** The plan's corners (angles): its walls run straight between them, as a jointed butte's do. */
    corners: number[];
    capAt: number;
    /** The top of the stepped slope (a butte's; a hoodoo's is its foot). */
    slopeTop: number;
    outline: (a: number, bed: Bed, soft: number) => number;
};

const SIZE = {butte: {H: 26, R: 19, N: 28, J: 6, C: 7}, hoodoo: {H: 12, R: 2.6, N: 12, J: 3, C: 5}} as const;

/** The column's beds, joints and outline: the same for its drawing, its far level and its dressing. */
export function columnModel(kind: SandstoneKind, variant: number): ColumnModel {
    const {H, R, J, C} = SIZE[kind];
    const h = (n: number) => hash(variant * 97.1 + n * 1.618 + (kind === "butte" ? 50 : 150));
    const ph2 = h(1) * 6.28;
    const ph3 = h(2) * 6.28;
    const ph5 = h(3) * 6.28;
    // (A hoodoo's outline up the column, as a factor on R: a broad foot narrowing to a neck.)
    const profile = (t: number): number => {
        if (t < 0.12) return 1 - 1.4 * t;
        if (t < 0.76) return 0.83 - 0.46 * ((t - 0.12) / 0.64);
        return 0.36;
    };
    const skirtTop = kind === "butte" ? 0.16 * H : 0.06 * H;
    const slopeTop = kind === "butte" ? 0.4 * H : skirtTop;
    const capAt = kind === "butte" ? H - 2.4 : H * 0.8;
    const beds: Bed[] = [];
    const bed = (y0: number, y1: number, hard: boolean, base: number, lip: number, n: number) =>
        beds.push({y0, y1, hard, tone: h(60 + n), base: base * (1 + 0.04 * (h(80 + n) - 0.5)), drift: 0.3 * Math.sin(n * 1.3 + h(5) * 6), lip});
    let y = skirtTop;
    let n = 0;
    if (kind === "butte") {
        // Monument Valley's: a stepped slope of thin soft and hard beds (the slope-former, stepping in), then one tall
        // sheer cliff of two or three massive beds (the cliff-former), a thin soft bed under the cap, the caprock proud.
        while (y < slopeTop - 0.5) {
            const hard = n % 2 === 0 ? h(20 + n) < 0.35 : h(20 + n) < 0.75;
            const thick = Math.min(0.9 + 1.4 * h(40 + n), slopeTop - y);
            const t = (y + thick / 2 - skirtTop) / (slopeTop - skirtTop);
            bed(y, y + thick, hard, 1.17 - 0.16 * t, 1.02, n++);
            y += thick;
        }
        const soft = capAt - 0.7;
        const k = 1 + Math.floor(h(30) * 2);
        for (let i = 0; i < k; i++) {
            const y1 = i === k - 1 ? soft : y + ((soft - y) / (k - i)) * (0.8 + 0.4 * h(35 + i));
            bed(y, y1, true, 0.975, 1, n++);
            // (One sheer wall however many beds it holds: the beds change colour, not reach, so no seam steps out of it.)
            beds[beds.length - 1].base = 0.975;
            if (i > 0) beds[beds.length - 1].drift = beds[beds.length - 2].drift;
            y = y1;
        }
        bed(y, capAt, false, 0.99, 1, n++);
    } else {
        // A hoodoo: a broad foot narrowing to a neck, in beds of every thickness, the hard ones bulging, the soft pinched.
        while (y < capAt - 0.25) {
            const hard = n % 2 === 0 ? h(20 + n) < 0.7 : h(20 + n) < 0.3;
            const thick = Math.min(0.7 + 1.3 * h(40 + n), capAt - y);
            bed(y, y + thick, hard, profile((y + thick / 2) / H) * (1 + 0.16 * (h(90 + n) - 0.5)), 1, n++);
            y += thick;
        }
        if (beds.length && beds[beds.length - 1].hard) beds[beds.length - 1].hard = false;
    }
    // The caprock: one hard pale bed over the last, standing out over it.
    beds.push({y0: capAt, y1: kind === "butte" ? H : H * 0.94, hard: true, tone: 0.15 + 0.2 * h(99), base: kind === "butte" ? 0.995 : 0.92, drift: 0.2, lip: 1});
    const joints: Joint[] = [];
    for (let j = 0; j < J; j++) {
        joints.push({
            a: ((j + 0.15 + 0.7 * h(200 + j)) / J) * Math.PI * 2,
            w: (kind === "butte" ? 0.03 : 0.11) * (0.7 + 0.6 * h(210 + j)),
            depth: (kind === "butte" ? 0.045 : 0.07) + 0.05 * h(220 + j),
            // (From somewhere in the slope, so each cuts the cliff whole: a joint starting at a bed would leave a ledge.)
            from: skirtTop + (slopeTop - skirtTop) * h(230 + j)
        });
    }
    // (The plan: a few corners, the walls straight between them, as joints break a butte; drawn out a little one way.)
    const corners: number[] = [];
    const cornerR: number[] = [];
    for (let i = 0; i < C; i++) {
        corners.push(((i + 0.55 * (h(300 + i) - 0.5)) / C) * Math.PI * 2);
        cornerR.push(1 + (kind === "butte" ? 0.24 : 0.3) * (h(320 + i) - 0.5));
    }
    const plan = (a: number): number => {
        // (The corner at or before `a`, the next one round, the ray at `a` meeting the straight wall between them.)
        let i = C - 1;
        for (let q = 0; q < C; q++) if (corners[q] <= a) i = q;
        const j = (i + 1) % C;
        const a0 = corners[i];
        const a1 = corners[j] + (corners[j] <= a0 ? Math.PI * 2 : 0);
        const x = a < a0 ? a + Math.PI * 2 : a;
        const r0 = cornerR[i];
        const r1 = cornerR[j];
        return (r0 * r1 * Math.sin(a1 - a0)) / (r0 * Math.sin(x - a0) + r1 * Math.sin(a1 - x));
    };
    // (Wandering a little bed to bed; flutes in the soft beds; a V-cut down each joint.)
    const outline = (a: number, b: Bed, soft: number): number => {
        let r = plan(a) * (1 + 0.1 * Math.sin(2 * a + ph2 + b.drift * 0.3) + 0.03 * Math.sin(3 * a + ph3 - b.drift * 0.7) + 0.015 * Math.sin(5 * a + ph5 + b.drift));
        r += soft * 0.025 * Math.sin(11 * a + ph5 * 2.3 + b.y0 * 0.7);
        for (const jt of joints) {
            if (b.y1 < jt.from) continue;
            let d = Math.abs(a - jt.a);
            d = Math.min(d, Math.PI * 2 - d);
            if (d < jt.w) r -= jt.depth * (b.hard ? 1 : 0.65) * (1 - d / jt.w);
        }
        return r;
    };
    return {kind, H, R, beds, joints, corners, capAt, slopeTop, outline};
}

/** The angles round a column: an even ring and each joint's cut (its two edges and its floor). */
function anglesOf(model: ColumnModel, N: number, joints: boolean): number[] {
    const out: number[] = [];
    for (let k = 0; k < N; k++) out.push((k / N) * Math.PI * 2);
    for (const c of model.corners) out.push((c + Math.PI * 2) % (Math.PI * 2));
    if (joints) {
        for (const j of model.joints) for (const a of [j.a - j.w, j.a, j.a + j.w]) out.push(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    }
    out.sort((u, v) => u - v);
    return out.filter((a, i) => i === 0 || a - out[i - 1] > 0.004);
}

/**
 * A butte's or a hoodoo's geometry: `lod` 0 its finest (drawn near, and the walkers' surface), 1 its far level (half
 * the round, one ring a bed fewer). Vertex colour: r the bed's tone, g 1 on a hard bed, b its part (0 the face, 0.5 the
 * skirt, 1 the cap's top) for `sandstoneMaterial`. Open at its buried foot, closed on top.
 */
export function sandstoneColumnGeometry(kind: SandstoneKind, variant: number, lod: 0 | 1 = 0): BufferGeometry {
    const model = columnModel(kind, variant);
    const {R} = model;
    const angles = anglesOf(model, lod ? Math.round(SIZE[kind].N / 2) : SIZE[kind].N, true);
    const N = angles.length;
    type Ring = {y: number; r: number; bed: Bed; soft: number; rough?: number; part: number};
    // (The slope's beds weathered unevenly: their ledges come and go round the column, never a clean ring.)
    // (By where a bed ends: the cliff's first bed may start in the slope, and a rough ring there would step out of it.)
    const slopeRough = (y1: number) => (kind === "hoodoo" || y1 <= model.slopeTop + 1e-6 ? 0.03 : 0);
    const rings: Ring[] = [];
    const first = model.beds[0];
    // The scree skirt: buried a little below its foot, concave up to the first bed, lumpy all round.
    const skirtTop = first.y0;
    const skirt = kind === "butte" ? [[-3, 1.52], [0, 1.3], [0.3, 1.19], [0.6, 1.1], [1, 1.04]] : [[-1.2, 1.22], [0, 1.08], [0.5, 1.02], [1, 0.99]];
    skirt.forEach(([t, r], i) => {
        if (lod && i % 2 === 1 && i < skirt.length - 1) return;
        rings.push({y: t < 0 ? t : t * skirtTop, r: r * first.base, bed: first, soft: 0, rough: i < skirt.length - 1 ? (kind === "butte" ? 0.035 : 0.02) : 0, part: 0.5});
    });
    model.beds.forEach((bed, i) => {
        const cap = i === model.beds.length - 1;
        const t = bed.y1 - bed.y0;
        if (kind === "hoodoo" && !cap) {
            // (A hoodoo's beds: the hard ones bulge, the soft ones pinch in, rounded both.)
            const [foot, mid, top] = bed.hard ? [0.95, 1.05, 0.97] : [0.92, 0.82, 0.9];
            rings.push({y: bed.y0 + Math.min(0.04, t * 0.1), r: bed.base * foot, bed, soft: bed.hard ? 0 : 1, rough: slopeRough(bed.y1), part: 0});
            if (!lod) rings.push({y: bed.y0 + t * 0.5, r: bed.base * mid, bed, soft: bed.hard ? 0 : 1, rough: slopeRough(bed.y1), part: 0});
            rings.push({y: bed.y1 - Math.min(0.04, t * 0.1), r: bed.base * top, bed, soft: bed.hard ? 0 : 1, rough: slopeRough(bed.y1), part: 0});
        } else if (bed.hard) {
            // (A cliff-former: straight up, its top a lip standing a touch proud: the ledge the next bed recedes from.)
            const rough = slopeRough(bed.y1);
            rings.push({y: bed.y0 + Math.min(0.04, t * 0.1), r: bed.base, bed, soft: 0, rough, part: 0});
            if (!lod) rings.push({y: bed.y1 - Math.min(0.15, t * 0.2), r: bed.base * (bed.lip > 1 ? 1.004 : 1), bed, soft: 0, rough, part: 0});
            rings.push({y: bed.y1, r: bed.base * (cap ? 1.0 : bed.lip), bed, soft: 0, rough, part: 0});
        } else {
            // (A slope-former: in from the bed under it, hollowed at its middle, out again under the next.)
            const rough = slopeRough(bed.y1);
            rings.push({y: bed.y0 + Math.min(0.04, t * 0.1), r: bed.base * 0.975, bed, soft: 1, rough, part: 0});
            if (!lod) rings.push({y: bed.y0 + t * 0.5, r: bed.base * 0.94, bed, soft: 1, rough, part: 0});
            rings.push({y: bed.y1 - Math.min(0.04, t * 0.1), r: bed.base * 0.96, bed, soft: 1, rough, part: 0});
        }
    });
    // The top: flat with a little rise, then a fan to the middle.
    const cap = model.beds[model.beds.length - 1];
    const topY = cap.y1;
    rings.push({y: topY + (kind === "butte" ? 0.12 : 0.05), r: cap.base * (kind === "butte" ? 0.82 : 0.7), bed: cap, soft: 0, part: 1});
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    rings.forEach((ring, j) => {
        for (let k = 0; k < N; k++) {
            const a = angles[k];
            const rough = ring.rough ? 1 + ring.rough * (2 * hash(variant * 13.7 + k * 3.1 + j * 7.9) - 1) : 1;
            const r = R * ring.r * model.outline(a, ring.bed, ring.soft) * rough;
            positions.push(Math.cos(a) * r, ring.y + (ring.rough && ring.part === 0.5 ? 0.12 * ring.rough * R * (hash(k * 5.3 + j * 1.7 + variant) - 0.5) : 0), Math.sin(a) * r);
            colors.push(ring.bed.tone, ring.bed.hard ? 1 : 0, ring.part);
        }
    });
    for (let j = 0; j < rings.length - 1; j++) {
        for (let k = 0; k < N; k++) {
            const a = j * N + k;
            const b = j * N + ((k + 1) % N);
            indices.push(a, b + N, b, a, a + N, b + N);
        }
    }
    const centre = positions.length / 3;
    positions.push(0, topY + (kind === "butte" ? 0.18 : 0.07), 0);
    colors.push(cap.tone, 1, 1);
    for (let k = 0; k < N; k++) indices.push((rings.length - 1) * N + k, centre, (rings.length - 1) * N + ((k + 1) % N));
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** Where a piece stands, as `landforms.ts` draws it: its place, its yaw, its scale and its stretch up. */
export type ColumnPlace = {x: number; y: number; z: number; yaw: number; scale: number; stretch: number};

/** A piece's matrix as drawn. */
export function columnMatrix(p: ColumnPlace, out = new Matrix4()): Matrix4 {
    return out.compose(new Vector3(p.x, p.y, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.yaw), new Vector3(p.scale, p.scale * p.stretch, p.scale));
}

/** A fallen block: where (world), its yaw and its size (m), its shape's variant. */
export type TalusBlock = {x: number; z: number; y: number; yaw: number; sx: number; sy: number; sz: number; variant: number};
export const TALUS_VARIANTS = 3;

/** Where the scree skirt meets the ground at its seat, as a factor on the first bed's outline (a little out for its roughness). */
const SKIRT_TOE = {butte: 1.36, hoodoo: 1.11} as const;

/**
 * How far a point (world x, z) stands out past a column's scree skirt, in metres (below 0: on or under the skirt). The
 * fallen blocks lie only past every column's skirt, so none is buried under one.
 */
export function skirtClearance(kind: SandstoneKind, variant: number, p: ColumnPlace): (x: number, z: number) => number {
    const model = columnModel(kind, variant);
    const inv = columnMatrix(p).invert();
    const v = new Vector3();
    const first = model.beds[0];
    return (x, z) => {
        v.set(x, p.y, z).applyMatrix4(inv);
        const toe = model.R * first.base * model.outline(Math.atan2(v.z, v.x) < 0 ? Math.atan2(v.z, v.x) + Math.PI * 2 : Math.atan2(v.z, v.x), first, 0) * SKIRT_TOE[kind];
        return (Math.hypot(v.x, v.z) - toe) * p.scale;
    };
}

/**
 * The blocks fallen from a column onto the toe of its talus (`ground(x, z)` the ground's height there): a butte's two
 * dozen, a hoodoo's few, bigger near the cliff, sunk a third into the ground, their whole top clear of it; a block the
 * ground is too steep for is left out. Pure: by the piece's place.
 */
export function talusOf(kind: SandstoneKind, variant: number, p: ColumnPlace, ground: (x: number, z: number) => number): TalusBlock[] {
    const model = columnModel(kind, variant);
    const count = kind === "butte" ? 32 : 5;
    const out: TalusBlock[] = [];
    const seed = p.x * 0.37 + p.z * 1.13;
    const m = columnMatrix(p);
    const v = new Vector3();
    const first = model.beds[0];
    for (let k = 0; k < count; k++) {
        // (Out from the cliff's foot at its own outline there, onto the skirt and a little past it, the biggest nearest.)
        const a = hash(seed + k * 3.7) * Math.PI * 2;
        const out01 = hash(seed + k * 5.1 + 1);
        const r = model.R * first.base * model.outline(a, first, 0) * (SKIRT_TOE[kind] + (kind === "butte" ? 0.05 + 0.4 * out01 : 0.1 + 0.5 * out01));
        v.set(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(m);
        const x = v.x;
        const z = v.z;
        const big = (kind === "butte" ? 0.7 + 2.3 * (1 - out01) * hash(seed + k * 7.3 + 2) : 0.35 + 0.6 * hash(seed + k * 7.3 + 2)) * Math.max(0.7, p.scale);
        const sx = big * (0.8 + 0.5 * hash(seed + k + 3));
        const sy = big * (0.45 + 0.35 * hash(seed + k + 4));
        const sz = big * (0.7 + 0.5 * hash(seed + k + 5));
        // (Sunk a third into the lowest of the ground round its footprint, never floating; its top, at least 0.76 of it
        // as drawn (`talusGeometry`'s lowest corner), a hand clear of the highest; if the ground falls away too steeply for
        // both, no block.)
        let low = Infinity;
        let high = ground(x, z);
        const reach = Math.hypot(sx, sz) * 0.5;
        for (let q = 0; q < 8; q++) {
            const g = ground(x + Math.cos(q * 0.785) * reach, z + Math.sin(q * 0.785) * reach);
            low = Math.min(low, g);
            high = Math.max(high, g);
        }
        const y = Math.max(low - sy * 0.3, high + 0.12 - sy * 0.76);
        if (y > low - 0.05) continue;
        out.push({x, z, y, yaw: hash(seed + k + 6) * Math.PI * 2, sx, sy, sz, variant: Math.floor(hash(seed + k + 7) * TALUS_VARIANTS)});
    }
    return out;
}

/** A fallen block's matrix as drawn (its shape is a unit block, foot at y 0). */
export function talusMatrix(b: TalusBlock, out = new Matrix4()): Matrix4 {
    return out.compose(new Vector3(b.x, b.y, b.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), b.yaw), new Vector3(b.sx, b.sy, b.sz));
}

/**
 * A fallen block's shape: a unit block (x, z −0.5…0.5, y 0…1), its corners knocked about, its top tilted: twelve
 * triangles, closed (the walkers' rock as well as its drawing). Vertex colour as the columns' (a hard bed's skirt).
 */
export function talusGeometry(variant: number): BufferGeometry {
    const j = (n: number) => 0.16 * (hash(variant * 31.7 + n * 2.9) - 0.5);
    const c: number[][] = [];
    for (let i = 0; i < 8; i++) {
        const x = i & 1 ? 0.5 : -0.5;
        const y = i & 2 ? 1 : 0;
        const z = i & 4 ? 0.5 : -0.5;
        c.push([x + j(i * 3), y === 0 ? 0 : 1 + 2 * j(i * 3 + 1) + 0.25 * x * (hash(variant + 9) - 0.5), z + j(i * 3 + 2)]);
    }
    // (Each face's corners counter-clockwise seen from outside.)
    const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
    const positions = c.flat();
    const indices: number[] = [];
    for (const [a, b, cc, d] of faces) indices.push(a, b, cc, a, cc, d);
    const tone = 0.3 + 0.4 * hash(variant + 17);
    const colors: number[] = [];
    for (let i = 0; i < 8; i++) colors.push(tone, 1, 0.5);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** A scrub bush on a ledge or the top: where (world) and its size (m). */
export type Scrub = {x: number; y: number; z: number; s: number; tint: number; /** On the top (SURFACES 12-04): sagebrush grey-green, not the ledges' olive. */ top?: boolean};

/** The sparse scrub on a column's ledges (where a hard bed's lip stands out over a soft one) and on its top. */
export function scrubOf(kind: SandstoneKind, variant: number, p: ColumnPlace): Scrub[] {
    const model = columnModel(kind, variant);
    const m = columnMatrix(p);
    const v = new Vector3();
    const out: Scrub[] = [];
    const seed = p.x * 0.71 + p.z * 0.29 + 11;
    const put = (lx: number, ly: number, lz: number, size: number, k: number, top = false) => {
        v.set(lx, ly, lz).applyMatrix4(m);
        out.push({x: v.x, y: v.y, z: v.z, s: size, tint: hash(seed + k * 1.9), ...(top ? {top} : {})});
    };
    let k = 0;
    model.beds.forEach((bed, i) => {
        const next = model.beds[i + 1];
        if (!bed.hard || !next || next.hard) return;
        // (A few on each ledge: on the lip's flat, between its edge and the soft bed's foot.)
        const n = kind === "butte" ? 2 + Math.floor(hash(seed + i) * 3) : hash(seed + i) < 0.4 ? 1 : 0;
        for (let q = 0; q < n; q++, k++) {
            const a = hash(seed + i * 7.1 + q * 3.3) * Math.PI * 2;
            const r = model.R * bed.base * 0.995 * model.outline(a, bed, 0);
            put(Math.cos(a) * r, bed.y1, Math.sin(a) * r, kind === "butte" ? 0.5 + 0.5 * hash(seed + k) : 0.3 + 0.2 * hash(seed + k), k);
        }
    });
    const cap = model.beds[model.beds.length - 1];
    const tops = kind === "butte" ? 16 : 2;
    for (let q = 0; q < tops; q++, k++) {
        const a = hash(seed + 300 + q) * Math.PI * 2;
        const r = Math.sqrt(hash(seed + 310 + q)) * model.R * cap.base * 0.78;
        // (On the drawn top: its low rise, `topHeightOf`, a few cm sunk.)
        const lx = Math.cos(a) * r, lz = Math.sin(a) * r;
        put(lx, topHeightOf(model, lx, lz) - 0.04, lz, kind === "butte" ? 0.6 + 0.7 * hash(seed + k) : 0.35 + 0.25 * hash(seed + k), k, true);
    }
    return out;
}

/**
 * SURFACES 12-04 (owner: "the tops look far less detailed than other places: flat plain sand with a few low-poly green
 * cone shrubs"): what grows and lies on a dry butte's top, as on the Colorado Plateau's mesas: bunch grasses (galleta,
 * Indian ricegrass), grey-green shrubs (sagebrush, blackbrush) in `scrubOf`, a barrel cactus or a yucca here and there,
 * caprock slabs broken off at the rim, small stones and gravel, a dead juniper snag, and on some a raven's or an
 * eagle's stick nest near the edge. Drawn only, all of it low (the slabs under 0.35 m: a step), the ground's own detail
 * in the sandstone's paint (`sandstoneMaterial`: bare caprock, gravel, crusted sand, cracks).
 */
export type TopKind = "grass" | "cactus" | "yucca" | "stone" | "slab" | "snag" | "nest";
export type TopItem = {kind: TopKind; x: number; y: number; z: number; yaw: number; s: number; sy: number; tint: number; tilt: number};

/** The top's surface height (local, before the piece's matrix) at a local point: its rim, the low rise, its middle. */
export function topHeightOf(model: ColumnModel, lx: number, lz: number): number {
    const cap = model.beds[model.beds.length - 1];
    const a = (Math.atan2(lz, lx) + Math.PI * 2) % (Math.PI * 2);
    const rim = model.R * cap.base * model.outline(a, cap, 0);
    const rf = Math.min(Math.hypot(lx, lz) / Math.max(rim, 1e-6), 1);
    const rise = model.kind === "butte" ? 0.12 : 0.05;
    const middle = model.kind === "butte" ? 0.18 : 0.07;
    return rf >= 0.82 ? cap.y1 + (rise * (1 - rf)) / 0.18 : cap.y1 + rise + (middle - rise) * (1 - rf / 0.82);
}

export function topDressingOf(kind: SandstoneKind, variant: number, p: ColumnPlace): TopItem[] {
    const model = columnModel(kind, variant);
    const m = columnMatrix(p);
    const v = new Vector3();
    const cap = model.beds[model.beds.length - 1];
    const seed = p.x * 0.53 + p.z * 0.37 + 23;
    const out: TopItem[] = [];
    let k = 0;
    // (At a local angle and a share of the rim's reach, its height on the top as drawn; sunk by `sink` m.)
    const put = (kindOf: TopKind, a: number, rf: number, s: number, sy: number, sink = 0, tilt = 0) => {
        const rim = model.R * cap.base * model.outline(a, cap, 0);
        const lx = Math.cos(a) * rim * rf, lz = Math.sin(a) * rim * rf;
        v.set(lx, topHeightOf(model, lx, lz), lz).applyMatrix4(m);
        out.push({kind: kindOf, x: v.x, y: v.y - sink, z: v.z, yaw: hash(seed + k * 4.1) * Math.PI * 2 + p.yaw, s, sy, tint: hash(seed + k * 2.3 + 1), tilt});
        k++;
    };
    const rnd = (n: number) => hash(seed + n * 1.731);
    const big = kind === "butte";
    // Bunch grasses, in clumps (where a little soil gathers), and single ones between.
    const clumps = big ? 7 : 1;
    for (let c = 0; c < clumps; c++) {
        const a0 = rnd(10 + c) * Math.PI * 2, r0 = 0.15 + 0.7 * Math.sqrt(rnd(20 + c));
        const n = big ? 5 + Math.floor(rnd(30 + c) * 6) : 3;
        for (let q = 0; q < n; q++) {
            const da = (rnd(40 + c * 9 + q) - 0.5) * (big ? 0.18 : 0.6), dr = (rnd(50 + c * 9 + q) - 0.5) * 0.12;
            put("grass", a0 + da, Math.min(0.95, Math.max(0.05, r0 + dr)), (big ? 0.5 : 0.35) + 0.4 * rnd(60 + c * 9 + q), 0.7 + 0.6 * rnd(70 + c * 9 + q));
        }
    }
    for (let q = 0; q < (big ? 14 : 2); q++) put("grass", rnd(80 + q) * Math.PI * 2, Math.sqrt(rnd(90 + q)) * 0.93, 0.35 + 0.35 * rnd(100 + q), 0.6 + 0.5 * rnd(110 + q));
    // A barrel cactus or two and a yucca or two (a butte's).
    if (big) {
        for (let q = 0; q < 2 + Math.floor(rnd(120) * 2); q++) put("cactus", rnd(130 + q) * Math.PI * 2, 0.2 + 0.7 * Math.sqrt(rnd(140 + q)), 0.35 + 0.25 * rnd(150 + q), 0.8 + 0.6 * rnd(160 + q));
        for (let q = 0; q < 1 + Math.floor(rnd(170) * 3); q++) put("yucca", rnd(180 + q) * Math.PI * 2, 0.15 + 0.75 * Math.sqrt(rnd(190 + q)), 0.7 + 0.4 * rnd(200 + q), 0.8 + 0.5 * rnd(210 + q));
    }
    // Small stones over the top, more toward the rim (where the caprock breaks up).
    for (let q = 0; q < (big ? 40 : 4); q++) {
        const rf = Math.min(0.97, Math.pow(rnd(220 + q), 0.45));
        const s = (big ? 0.12 : 0.08) + 0.22 * rnd(230 + q) * rnd(231 + q);
        put("stone", rnd(240 + q) * Math.PI * 2, rf, s, 0.45 + 0.35 * rnd(250 + q), s * 0.25);
    }
    // Caprock slabs broken at the rim, some tipped up a little; in runs where the rim breaks.
    if (big) {
        for (let run = 0; run < 5; run++) {
            const a0 = rnd(260 + run) * Math.PI * 2;
            const n = 2 + Math.floor(rnd(270 + run) * 4);
            for (let q = 0; q < n; q++) {
                const s = 0.5 + 0.9 * rnd(280 + run * 7 + q);
                put("slab", a0 + q * (0.05 + 0.03 * rnd(290 + run * 7 + q)), 0.9 + 0.07 * rnd(300 + run * 7 + q), s, 0.12 + 0.2 * rnd(310 + run * 7 + q), 0.05, (rnd(320 + run * 7 + q) - 0.5) * 0.35);
            }
        }
        // A dead juniper snag (a perch), and on some a stick nest near the edge.
        put("snag", rnd(330) * Math.PI * 2, 0.35 + 0.45 * rnd(331), 1, 1.6 + 1.2 * rnd(332));
        if (rnd(340) < 0.6) put("nest", rnd(341) * Math.PI * 2, 0.86 + 0.06 * rnd(342), 0.55 + 0.3 * rnd(343), 1, 0.04);
    }
    return out;
}

/** A bunch grass: thin blades fanned up from a tuft, foot at y 0, about 1 m across and 0.5 m tall. */
export function grassTuftGeometry(): BufferGeometry {
    const positions: number[] = [];
    const blades = 9;
    for (let b = 0; b < blades; b++) {
        const a = (b / blades) * Math.PI * 2 + hash(b * 3.1) * 0.5;
        const lean = 0.22 + 0.25 * hash(b * 5.7 + 1);
        const tall = 0.35 + 0.2 * hash(b * 7.3 + 2);
        const w = 0.035;
        const bx = Math.cos(a) * 0.06, bz = Math.sin(a) * 0.06;
        const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
        const tx = Math.cos(a) * lean, tz = Math.sin(a) * lean;
        positions.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, tall, tz);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
}

/** A barrel cactus: a ribbed squat drum, a little crown, foot at y 0, about 1 m across and 1 m tall (scaled down). */
export function barrelCactusGeometry(): BufferGeometry {
    const ribs = 12;
    const rows = [[0, 0.42], [0.25, 0.5], [0.6, 0.48], [0.85, 0.38], [1, 0.16], [1.04, 0]] as const;
    const positions: number[] = [];
    const indices: number[] = [];
    rows.forEach(([y, r]) => {
        for (let k = 0; k < ribs; k++) {
            const a = (k / ribs) * Math.PI * 2;
            const rr = r * (k % 2 === 0 ? 1 : 0.86);
            positions.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
        }
    });
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < ribs; k++) {
        const a = j * ribs + k, b = j * ribs + ((k + 1) % ribs);
        indices.push(a, b + ribs, b, a, a + ribs, b + ribs);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** A yucca: a rosette of stiff narrow leaves, foot at y 0, about 1 m across and 0.8 m tall. */
export function yuccaGeometry(): BufferGeometry {
    const positions: number[] = [];
    const leaves = 16;
    for (let b = 0; b < leaves; b++) {
        const a = (b / leaves) * Math.PI * 2 + hash(b * 2.9) * 0.3;
        const up = 0.45 + 0.4 * hash(b * 4.3 + 7);
        const out = 0.5 * (1 - up) + 0.12;
        const w = 0.05;
        const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
        const tx = Math.cos(a) * out, tz = Math.sin(a) * out;
        positions.push(-px, 0.05, -pz, px, 0.05, pz, tx, 0.2 + up * 0.65, tz);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
}

/** A dead juniper snag: a twisted grey trunk, three bare limbs, foot at y 0, 1 m tall (scaled up). */
export function snagGeometry(): BufferGeometry {
    const positions: number[] = [];
    const indices: number[] = [];
    const limb = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number) => {
        const sides = 5;
        const base = positions.length / 3;
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
        const len = Math.hypot(dx, dy, dz) || 1;
        // (Two axes square to the limb.)
        const ux = dy / len, uy = -dx / len;
        const ul = Math.hypot(ux, uy) || 1;
        const ax = [ux / ul, uy / ul, 0];
        const bx = [(dy * ax[2] - dz * ax[1]) / len, (dz * ax[0] - dx * ax[2]) / len, (dx * ax[1] - dy * ax[0]) / len];
        for (const [cx, cy, cz, r] of [[x0, y0, z0, r0], [x1, y1, z1, r1]]) {
            for (let k = 0; k < sides; k++) {
                const t = (k / sides) * Math.PI * 2;
                positions.push(cx + r * (Math.cos(t) * ax[0] + Math.sin(t) * bx[0]), cy + r * (Math.cos(t) * ax[1] + Math.sin(t) * bx[1]), cz + r * (Math.cos(t) * ax[2] + Math.sin(t) * bx[2]));
            }
        }
        for (let k = 0; k < sides; k++) {
            const a = base + k, b = base + ((k + 1) % sides);
            indices.push(a, b, b + sides, a, b + sides, a + sides);
        }
    };
    limb(0, -0.05, 0, 0.05, 0.55, 0.03, 0.07, 0.05);
    limb(0.05, 0.55, 0.03, -0.08, 1, 0.06, 0.05, 0.015);
    limb(0.04, 0.45, 0.02, 0.38, 0.78, -0.05, 0.035, 0.01);
    limb(0.03, 0.62, 0.03, -0.3, 0.82, -0.22, 0.03, 0.01);
    limb(0.06, 0.3, 0.02, 0.25, 0.42, 0.28, 0.03, 0.01);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** A stick nest: a low rough ring of sticks round a shallow cup, foot at y 0, 1 m across. */
export function nestGeometry(): BufferGeometry {
    const ring = 14;
    const rows = [[0.5, 0], [0.52, 0.12], [0.44, 0.24], [0.3, 0.2], [0.2, 0.12], [0, 0.1]] as const;
    const positions: number[] = [];
    const indices: number[] = [];
    rows.forEach(([r, y], j) => {
        for (let k = 0; k < ring; k++) {
            const a = (k / ring) * Math.PI * 2;
            const rr = r * (1 + 0.12 * (hash(k * 3.7 + j * 1.3) - 0.5));
            positions.push(Math.cos(a) * rr, y + 0.04 * (hash(k * 1.9 + j * 5.1) - 0.5), Math.sin(a) * rr);
        }
    });
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < ring; k++) {
        const a = j * ring + k, b = j * ring + ((k + 1) % ring);
        indices.push(a, b + ring, b, a, a + ring, b + ring);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** A scrub bush: a low lumpy dome of twelve faces, foot at y 0, about 1 m across. */
/**
 * LOOK (coordinator 70, 12-05: "the dark low-poly mounds look crude"): a dry-country shrub as sagebrush and blackbrush
 * grow on the Colorado Plateau, 1 m across at scale 1: a rounded, uneven crown of several leafy clumps held up on a few
 * grey, twisted stems from a short trunk (Artemisia tridentata: "a coarse, many-branched shrub ... the crown rounded or
 * irregular", its bark "grey and shredding"), the clumps darker inside and down under, paler and silvery at their tips.
 * Its normals are a foliage's (out from the crown, softened), not a solid's, so it lights as a mass of small leaves; its
 * colour (vertex colour × the instance's tint) carries the shade inside the crown. Nothing overhangs the ground. ~540
 * triangles: drawn on every tier (184 on the island).
 */
/**
 * The canyon scrub's crown. `lod` 1 (LOOK 12-05, coordinator 70: the full crown's ~580 triangles a bush on a phone): the
 * far crown drawn past about 25 m, two clumps of the same shade and size, about 72 triangles, no stems.
 */
export function scrubGeometry(lod: 0 | 1 = 0): BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    // (The node build's near crown only: each vertex's place in `sageLeafTexture`, the bark at its opaque corner.)
    const uvs: number[] = [];
    const crown = new Vector3(0, 0.3, 0);
    const v = new Vector3();
    const n = new Vector3();
    // (The node build's near crown: open and twiggy, `twiggyCrown`; WebGL's stays as it was, its path frozen.)
    const twiggy = lod === 0 && gpuNodes();
    // (A clump: a lumpy, bottom-flattened ball of `seg` × `rings`, its vertices pushed in and out by a hash.)
    const clump = (cx: number, cy: number, cz: number, r: number, k: number, seg = 7, rings = 4) => {
        const base = positions.length / 3;
        const top = base;
        positions.push(cx, cy + r * 0.92, cz);
        n.set(0, 1, 0).add(v.set(cx, cy + r, cz).sub(crown).normalize()).normalize();
        normals.push(n.x, n.y, n.z);
        colors.push(1, 1, 0.97);
        for (let i = 1; i <= rings; i++) {
            const phi = (i / (rings + 1)) * Math.PI;
            for (let j = 0; j < seg; j++) {
                const theta = ((j + (i % 2) * 0.5) / seg) * Math.PI * 2 + k;
                const lump = 0.82 + 0.36 * hash(k * 13.1 + i * 3.7 + j * 1.3);
                const dx = Math.sin(phi) * Math.cos(theta);
                const dy = Math.cos(phi);
                const dz = Math.sin(phi) * Math.sin(theta);
                // (The underside flattened: a shrub's foliage hangs, it is not a ball.)
                const y = cy + dy * r * lump * (dy < 0 ? 0.55 : 1);
                positions.push(cx + dx * r * lump, Math.max(y, 0.07), cz + dz * r * lump);
                // A foliage normal: half the clump's own, half out from the crown's middle.
                n.set(dx, dy, dz).add(v.set(cx + dx * r, y, cz + dz * r).sub(crown).normalize()).normalize();
                normals.push(n.x, n.y, n.z);
                // Its shade: dark at the clump's underside and toward the crown's heart; the tips pale; speckled leaf to leaf.
                const up = 0.5 + 0.5 * dy;
                const out = Math.min(Math.hypot(cx + dx * r, cz + dz * r) / 0.5, 1);
                const shade = (0.42 + 0.5 * up * (0.55 + 0.45 * out)) * (0.9 + 0.2 * hash(k * 7.7 + i * 5.1 + j * 2.9));
                const silver = 0.05 * up;
                colors.push(shade + silver, shade + silver, shade * 0.97 + silver);
            }
        }
        const bottom = positions.length / 3;
        positions.push(cx, Math.max(cy - r * 0.5, 0.07), cz);
        normals.push(0, -1, 0);
        colors.push(0.3, 0.3, 0.28);
        const ring = (i: number, j: number) => base + 1 + (i - 1) * seg + (((j % seg) + seg) % seg);
        for (let j = 0; j < seg; j++) indices.push(top, ring(1, j + 1), ring(1, j));
        for (let i = 1; i < rings; i++) {
            // (Rings are offset by half a step in turn: each band's quads lean, as a staggered mesh.)
            for (let j = 0; j < seg; j++) {
                const a = ring(i, j), b = ring(i, j + 1);
                const c = i % 2 ? ring(i + 1, j + 1) : ring(i + 1, j), d = i % 2 ? ring(i + 1, j) : ring(i + 1, j - 1);
                indices.push(a, b, c, a, c, d);
            }
        }
        for (let j = 0; j < seg; j++) indices.push(bottom, ring(rings, j), ring(rings, j + 1));
    };
    if (lod === 1) {
        clump(0.02, 0.4, -0.02, 0.36, 0.3, 6, 3);
        clump(0.2, 0.3, 0.12, 0.26, 1.1, 6, 3);
    }
    // (A stick: two crossed quads, both faces, grey bark, from one point to another.)
    const stick = (fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, w: number) => {
        const a = Math.atan2(tz - fz, tx - fx);
        for (const [wx, wz] of [[w, 0], [0, w]]) {
            const b0 = positions.length / 3;
            positions.push(fx - wx, fy, fz - wz, fx + wx, fy, fz + wz, tx + wx * 0.5, ty, tz + wz * 0.5, tx - wx * 0.5, ty, tz - wz * 0.5);
            for (let i = 0; i < 4; i++) {
                n.set(Math.cos(a), 0.3, Math.sin(a)).normalize();
                normals.push(n.x, n.y, n.z);
                if (twiggy) colors.push(0.62, 0.57, 0.5);
                else colors.push(0.38, 0.35, 0.31);
                if (twiggy) uvs.push(SAGE_BARK_UV, SAGE_BARK_UV);
            }
            indices.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3, b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2);
        }
    };
    // (A leaf card: one quad of `sageLeafTexture` from `at` out along `dir`, `size` long, turned `roll` about its own
    // line; lit as foliage, out from the crown's heart and up; darker low and inside, paler and silver out at the top.)
    const card = (ax: number, ay: number, az: number, dx: number, dy: number, dz: number, size: number, roll: number) => {
        const d = v.set(dx, dy, dz).normalize().clone();
        const side = new Vector3(-d.z, 0, d.x);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize().applyAxisAngle(d, roll).multiplyScalar(size * 0.5);
        const b0 = positions.length / 3;
        const tip = [ax + d.x * size, ay + d.y * size, az + d.z * size];
        for (const [p, u, w] of [[[ax, ay, az], 0, 0], [[ax, ay, az], 1, 0], [tip, 1, 1], [tip, 0, 1]] as const) {
            const sx = (u - 0.5) * 2;
            const x = p[0] + side.x * sx, y = Math.max(p[1] + side.y * sx, 0.06), z = p[2] + side.z * sx;
            positions.push(x, y, z);
            n.set(x, y, z).sub(crown).normalize().add(v.set(0, 0.6, 0)).normalize();
            normals.push(n.x, n.y, n.z);
            const out = Math.min(Math.hypot(x, z) / 0.45, 1);
            const shade = (0.5 + 0.35 * Math.min(y / 0.6, 1) + 0.2 * out * w) * (0.92 + 0.16 * hash(b0 * 0.37 + u * 1.3));
            colors.push(shade + 0.06 * w, shade + 0.06 * w, shade * 0.97 + 0.06 * w);
            uvs.push(u, w);
        }
        indices.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    };
    if (twiggy) {
        // (LOOK 12-05/06, coordinator 70: "real sagebrush is more open and twiggy than these puffy cloud clumps"; then
        // "still big faceted green balls on sticks ... many SMALL, fine, silver-grey leaf clusters (feathery, wedge-shaped
        // 3-lobed leaves) dense along gnarled grey-brown twigs, a soft, fuzzy outline". Three gnarled stems from one foot,
        // each forking into three crooked twigs with side twiglets; the leaves alpha-cut cards of small three-toothed
        // wedges (`sageLeafTexture`): crossed at every twig's end, along the twigs and low on the stems. No balls.)
        let tip = 0;
        for (let q = 0; q < 3; q++) {
            const a = (q / 3) * Math.PI * 2 + 0.5 + 0.4 * hash(q * 1.9 + 3);
            const fx = Math.cos(a) * 0.03, fz = Math.sin(a) * 0.03;
            const mx = Math.cos(a) * 0.12, my = 0.16 + 0.08 * hash(q * 2.7 + 5), mz = Math.sin(a) * 0.12;
            // (The stem, kinked half way: gnarled.)
            const kx = (fx + mx) / 2 + Math.cos(a + 1.6) * 0.025, ky = (my - 0.04) / 2, kz = (fz + mz) / 2 + Math.sin(a + 1.6) * 0.025;
            stick(fx, -0.04, fz, kx, ky, kz, 0.026);
            stick(kx, ky, kz, mx, my, mz, 0.022);
            // (Leafy low on the stem: sagebrush is leafy down to the ground.)
            for (let s2 = 0; s2 < 2; s2++) {
                const side = a + (s2 ? -1.2 : 1.2);
                card(kx, ky + 0.02, kz, Math.cos(side), 0.5, Math.sin(side), 0.15 + 0.03 * hash(q * 5.3 + s2 * 1.7 + 29), q * 1.3 + s2 * 2.1);
            }
            for (let k = 0; k < 3; k++) {
                const b = a + (k - 1) * (0.7 + 0.3 * hash(tip * 3.1 + 7));
                // (The tips on a dome: the outer ones lower, the inner higher.)
                const reach = 0.18 + 0.24 * hash(tip * 4.3 + 11);
                const ty = 0.5 - 0.9 * (reach - 0.18) + 0.06 * hash(tip * 5.7 + 13);
                const tx = Math.cos(b) * reach, tz = Math.sin(b) * reach;
                // (Crooked: a bend a third of the way out.)
                const bx = mx + (tx - mx) * 0.4 + Math.cos(b + 1.5) * 0.03 * (hash(tip * 2.2 + 5) - 0.5) * 2;
                const by = my + (ty - my) * 0.45;
                const bz = mz + (tz - mz) * 0.4 + Math.sin(b + 1.5) * 0.03 * (hash(tip * 2.2 + 5) - 0.5) * 2;
                stick(mx, my, mz, bx, by, bz, 0.012);
                stick(bx, by, bz, tx, ty - 0.05, tz, 0.009);
                // (A side twiglet off the bend, with its own leaves.)
                const w = b + (tip % 2 ? 0.9 : -0.9);
                const sx = bx + Math.cos(w) * 0.1, sy = by + 0.08, sz = bz + Math.sin(w) * 0.1;
                stick(bx, by, bz, sx, sy, sz, 0.006);
                card(sx, sy - 0.03, sz, Math.cos(w), 0.9, Math.sin(w), 0.13 + 0.03 * hash(tip * 8.3 + 19), tip * 0.9);
                card(sx, sy - 0.03, sz, Math.cos(w), 0.9, Math.sin(w), 0.12, tip * 0.9 + 1.6);
                // (Along the twig.)
                card(bx, by, bz, Math.cos(b), 0.7, Math.sin(b), 0.14, tip * 1.7 + 0.4);
                // (The twig's end: a crossed spray, out and up.)
                for (let c = 0; c < 3; c++) card(tx, ty - 0.07, tz, Math.cos(b) * 0.6, 1, Math.sin(b) * 0.6, 0.17 + 0.04 * hash(tip * 6.1 + c * 2.3 + 17), (c / 3) * Math.PI + tip * 0.5);
                tip++;
            }
        }
        // (The rounded crown's mass: sprays over a dome round the twigs, out and up from its heart, thinner low down;
        // dense enough for the soft, fuzzy outline, open enough for the twigs to show through.)
        for (let f = 0; f < 54; f++) {
            const up = 0.15 + 0.85 * ((f + 0.5) / 54);
            const around = f * 2.39996 + 0.3;
            const r = 0.3 + 0.12 * hash(f * 3.7 + 41);
            const ring = Math.sqrt(1 - up * up);
            const x = Math.cos(around) * ring * r * 1.15, z = Math.sin(around) * ring * r * 1.15, y = 0.2 + up * 0.32 * (0.85 + 0.3 * hash(f * 1.9 + 43));
            card(x * 0.7, y - 0.06, z * 0.7, x, 0.25 + up, z, 0.2 + 0.07 * hash(f * 5.1 + 47), f * 1.1);
        }
    }
    const legacy = lod === 0 && !twiggy;
    // The crown: a middle clump and four round it, at their own heights and sizes.
    if (legacy) clump(0.02, 0.42, -0.02, 0.27, 0.3);
    for (let q = 0; q < (legacy ? 4 : 0); q++) {
        const a = (q / 4) * Math.PI * 2 + 0.6 * hash(q * 2.3 + 1);
        const d = 0.2 + 0.08 * hash(q * 3.1 + 2);
        clump(Math.cos(a) * d, 0.26 + 0.1 * hash(q * 4.7 + 3), Math.sin(a) * d, 0.19 + 0.06 * hash(q * 5.9 + 4), q * 1.7 + 1.1);
    }
    // Small leafy tufts standing out of the crown (its edge broken against the sky and the sand, not a smooth lump).
    for (let q = 0; q < (legacy ? 9 : 0); q++) {
        const a = hash(q * 6.1 + 11) * Math.PI * 2;
        const up = 0.25 + 0.7 * hash(q * 2.9 + 13);
        const reach = 0.4 + 0.06 * hash(q * 1.3 + 17);
        clump(Math.cos(a) * reach * Math.sqrt(1 - up * up) * 1.1, 0.34 + reach * up * 0.75, Math.sin(a) * reach * Math.sqrt(1 - up * up) * 1.1, 0.07 + 0.04 * hash(q * 3.3 + 19), q * 2.1 + 9, 5, 3);
    }
    // The stems: a few grey, leaning, from the ground into the crown (two crossed quads each; dark, as bark in shade).
    for (let q = 0; q < (legacy ? 4 : 0); q++) {
        const a = (q / 4) * Math.PI * 2 + 0.4;
        const fx = Math.cos(a) * 0.05, fz = Math.sin(a) * 0.05;
        const tx = Math.cos(a) * 0.2, tz = Math.sin(a) * 0.2;
        for (const [wx, wz] of [[0.022, 0], [0, 0.022]]) {
            const b0 = positions.length / 3;
            positions.push(fx - wx, -0.04, fz - wz, fx + wx, -0.04, fz + wz, tx + wx * 0.5, 0.3, tz + wz * 0.5, tx - wx * 0.5, 0.3, tz - wz * 0.5);
            for (let i = 0; i < 4; i++) {
                n.set(Math.cos(a), 0.3, Math.sin(a)).normalize();
                normals.push(n.x, n.y, n.z);
                colors.push(0.36, 0.33, 0.3);
            }
            indices.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3, b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    if (twiggy) geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
}

/** Where the near sagebrush's bark samples `sageLeafTexture`: its opaque white corner. */
const SAGE_BARK_UV = 0.02;
const SAGE = 128;
let sageTexture: DataTexture | null = null;

/**
 * LOOK 12-06 (coordinator 70): the near sagebrush's leaves (the node build), painted in code: from the card's foot, a
 * few fine twiglets fanning up and out, each set with small wedge-shaped leaves notched into three teeth at their ends
 * (Artemisia tridentata's), pale silver-grey with a little green, the gaps clear (alpha 0: cut). A white opaque corner
 * for the bark (`SAGE_BARK_UV`). Deterministic; the instance's tint and the vertex shade colour it.
 */
export function sageLeafTexture(): DataTexture {
    if (sageTexture) return sageTexture;
    const data = new Uint8Array(SAGE * SAGE * 4);
    const cover = new Float32Array(SAGE * SAGE);
    const tone = new Float32Array(SAGE * SAGE);
    // A wedge leaf: from (x, y) along angle `a`, `l` long, widening to `w` at its end, three teeth there.
    const leaf = (x: number, y: number, a: number, l: number, w: number, t: number) => {
        const c = Math.cos(a), s = Math.sin(a);
        const r = l + w;
        for (let py = Math.max(0, Math.floor(y - r)); py <= Math.min(SAGE - 1, Math.ceil(y + r)); py++) {
            for (let px = Math.max(0, Math.floor(x - r)); px <= Math.min(SAGE - 1, Math.ceil(x + r)); px++) {
                let hit = 0;
                for (let k = 0; k < 4; k++) {
                    const dx = px + (k & 1 ? 0.75 : 0.25) - x, dy = py + (k & 2 ? 0.75 : 0.25) - y;
                    const u = (dx * c + dy * s) / l;
                    const v = (-dx * s + dy * c) / w;
                    if (u < 0 || u > 1) continue;
                    const half = 0.15 + 0.85 * Math.pow(u, 0.7);
                    if (Math.abs(v) > half) continue;
                    // (The three teeth: the end cut back between them.)
                    if (u > 1 - 0.22 * Math.abs(Math.sin(Math.PI * 1.5 * (v / half + 1)))) continue;
                    hit++;
                }
                const i = py * SAGE + px;
                if (hit && hit / 4 >= cover[i] * 0.5) {
                    cover[i] = Math.max(cover[i], hit / 4);
                    tone[i] = t;
                }
            }
        }
    };
    const twig = (x0: number, y0: number, a: number, len: number, seed: number) => {
        const steps = 14;
        for (let j = 0; j <= steps; j++) {
            const f = j / steps;
            const x = x0 + Math.cos(a) * len * f, y = y0 + Math.sin(a) * len * f;
            const i = Math.round(y) * SAGE + Math.round(x);
            if (i >= 0 && i < cover.length) {
                cover[i] = 1;
                tone[i] = 0.55;
            }
            if (j >= 2) {
                const side = (j % 2 ? 1 : -1) * (0.6 + 0.5 * hash(seed + j * 1.7));
                const size = 7 + 5 * f;
                leaf(x, y, a + side, size, size * 0.34, 0.85 + 0.3 * hash(seed * 3.1 + j));
            }
        }
        leaf(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, a, 11, 4, 1.05);
    };
    // (Upward on the card is +v: the texture's rows from the bottom, `flipY` off.)
    for (let k = 0; k < 9; k++) {
        const a = Math.PI / 2 + (k - 4) * 0.27 + 0.12 * (hash(k * 4.1 + 1) - 0.5);
        twig(64 + (k - 4) * 3, 4, a, 80 + 34 * hash(k * 2.7 + 3) - Math.abs(k - 4) * 8, k * 11 + 5);
    }
    for (let i = 0; i < cover.length; i++) {
        const t = tone[i];
        // Silver-grey with a little green; the tips paler.
        data[i * 4] = Math.min(255, Math.round(212 * t));
        data[i * 4 + 1] = Math.min(255, Math.round(218 * t));
        data[i * 4 + 2] = Math.min(255, Math.round(200 * t));
        data[i * 4 + 3] = Math.round(255 * Math.min(cover[i], 1));
    }
    // The bark's corner: opaque white.
    for (let py = 0; py < 6; py++) for (let px = 0; px < 6; px++) data.set([255, 255, 255, 255], (py * SAGE + px) * 4);
    sageTexture = new DataTexture(data, SAGE, SAGE, RGBAFormat, UnsignedByteType);
    sageTexture.colorSpace = SRGBColorSpace;
    sageTexture.magFilter = LinearFilter;
    sageTexture.minFilter = LinearMipmapLinearFilter;
    sageTexture.generateMipmaps = true;
    sageTexture.flipY = false;
    sageTexture.needsUpdate = true;
    return sageTexture;
}

const NOISE = `
float sh3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float snoise3(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sh3(i), sh3(i + vec3(1, 0, 0)), f.x), mix(sh3(i + vec3(0, 1, 0)), sh3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(sh3(i + vec3(0, 0, 1)), sh3(i + vec3(1, 0, 1)), f.x), mix(sh3(i + vec3(0, 1, 1)), sh3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/**
 * The sandstone: flat-shaded like the island's land, each bed its tone (vertex colour r; g a hard bed, b the part),
 * the fill broken by world-space noise and fine laminae, runnels bumped into the faces, desert varnish streaking the
 * steep faces, sand dust on whatever faces up, the cap paler. Fine detail fades with distance before it can alias. Its
 * foot takes the ground's colour (`aFoot`, per instance, as the other landforms'). `made`: the column's height as made
 * (m), for the foot's blend.
 */
export function sandstoneMaterial(colours: {body: string; band: string; cap: string}, made: number, foot: number): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true});
    const uniforms = {
        uMade: {value: made}, uFootH: {value: foot},
        uBody: {value: new Color(colours.body)}, uBand: {value: new Color(colours.band)}, uCap: {value: new Color(colours.cap)},
        uDust: {value: new Color("#d9b27c")}, uVarnish: {value: new Color("#3b261a")}
    };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute vec4 aFoot;\nuniform float uMade;\nvarying vec4 vFoot;\nvarying float vH;\nvarying vec3 vRockW;")
            .replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nvFoot = aFoot;\nvH = position.y / uMade;\n#ifdef USE_INSTANCING\nvRockW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvRockW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif"
            );
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>\nuniform float uMade, uFootH;\nuniform vec3 uBody, uBand, uCap, uDust, uVarnish;\nvarying vec4 vFoot;\nvarying float vH;\nvarying vec3 vRockW;\n${NOISE}\nfloat arkStoneT(vec2 d, float h1, float h2, float h3, float rad) { float a = h3 * 6.2832; float ca = cos(a); float sa = sin(a); vec2 e = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y) * vec2(1.0, 1.15 + 0.55 * h2); return mix(length(e), max(abs(e.x), abs(e.y)) * 1.1, 0.5 * fract(h1 * 13.7)) / rad; }`)
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
                {
                    vec3 wp = vRockW;
                    vec3 fn = normalize(cross(dFdx(wp), dFdy(wp)));
                    if (dot(fn, cameraPosition - wp) < 0.0) fn = -fn;
                    float tone = vColor.r, hardBed = vColor.g, part = vColor.b;
                    // (The bed's own colour: rust to ochre by its tone, the hard beds a touch buffer.)
                    vec3 c = mix(uBody, uBand, smoothstep(0.3, 0.9, tone));
                    c = mix(c, mix(uCap, uBody, 0.55), 0.22 * hardBed);
                    // (Fine detail fades out with distance before it can alias.)
                    float aa = clamp(1.6 - 6.0 * length(fwidth(wp)), 0.0, 1.0);
                    float lam = sin(wp.y * 4.2 + 3.0 * snoise3(wp * vec3(0.25, 0.0, 0.25)));
                    c *= 1.0 - 0.05 * aa * smoothstep(0.55, 1.0, lam);
                    // (The flat fill broken: two scales of noise.)
                    float n1 = snoise3(wp * 0.3);
                    float n2 = snoise3(wp * 0.95);
                    c *= 0.76 + 0.34 * n1 + 0.2 * (n2 - 0.5) * aa;
                    // (Desert varnish: dark streaks down the steep faces.)
                    float steep = 1.0 - smoothstep(0.3, 0.65, abs(fn.y));
                    float streak = snoise3(vec3(wp.x * 0.3, wp.y * 0.04, wp.z * 0.3)) * 0.85 + 0.15 * n1;
                    float varnish = steep * smoothstep(0.52, 0.8, streak) * (0.45 + 0.55 * hardBed) * (1.0 - step(0.75, part));
                    c = mix(c, uVarnish, 0.62 * varnish);
                    // (Sand on the ledges and the top; the scree skirt sandier; the cap paler.)
                    float up = smoothstep(0.55, 0.85, fn.y);
                    c = mix(c, uDust * (0.9 + 0.2 * n2), 0.6 * up);
                    c = mix(c, uDust * (0.7 + 0.45 * n1), 0.3 * step(0.25, part) * (1.0 - step(0.75, part)));
                    c = mix(c, uCap * (0.9 + 0.2 * n1), 0.45 * step(0.75, part));
                    // (SURFACES 12-04: the top's own ground, not a plain: bare caprock in sheets with its joints, gravel
                    // spreads, crusted sand broken into polygons by its cracks, as a dry mesa's top is.)
                    float onTop = step(0.75, part) * smoothstep(0.82, 0.95, fn.y);
                    if (onTop > 0.0) {
                        vec2 q = wp.xz;
                        float sheet = smoothstep(0.56, 0.68, snoise3(vec3(q * 0.075, 3.7)) * 0.8 + 0.2 * n1);
                        float spread = smoothstep(0.54, 0.66, snoise3(vec3(q * 0.19, 9.1))) * (1.0 - sheet);
                        vec3 g = uDust * vec3(0.99, 0.92, 0.82) * (0.88 + 0.16 * n2);
                        g = mix(g, uCap * vec3(0.9, 0.8, 0.7) * (0.8 + 0.26 * n1), sheet);
                        // (Gravel as a desert's lag gravel lies, LOOK 12-05 for the owner: "large flat polka-dot circles read as
                        // cartoon decals". Sub-angular stones 1 to 6 cm, each its own shade of the ground's tone, a few
                        // varnished dark and a few pale; packed in the spreads, a scatter elsewhere; grit between. Their shape
                        // shows by the sun's light on it and its shadow on the sand, and a crease at the foot, not by paint.
                        // Each layer fades out to its average tone before its stones are a pixel or two.)
                        float fwq = length(fwidth(q));
                        float pebOn = 1.0 - smoothstep(0.012, 0.03, fwq);
                        float gritOn = 1.0 - smoothstep(0.004, 0.009, fwq);
                        // (Clusters and bare patches, more and bigger stones where the top tips: gravel lags gather so.)
                        float clump = smoothstep(0.32, 0.72, snoise3(vec3(q * 1.7, 11.0)));
                        float tipped = 1.0 - smoothstep(0.9, 1.0, fn.y);
                        float fill = clamp((0.05 + 0.85 * spread) * (0.2 + clump) + 0.3 * tipped, 0.0, 0.92);
                        float body = 0.0;
                        // (The crust's own mottling under it all: a hand's width to a stride, darker and redder where it
                        // is crusted, paler where loose sand lies.)
                        float mot = snoise3(vec3(q * 0.9, 2.0)) * 0.45 + snoise3(vec3(q * 2.6, 4.0)) * 0.35 + snoise3(vec3(q * 8.0, 6.0)) * 0.2;
                        g *= mix(vec3(1.0), mix(vec3(0.8, 0.75, 0.72), vec3(1.08, 1.06, 1.03), smoothstep(0.2, 0.8, mot)), aa);
                        g *= 1.0 - 0.06 * fill * (1.0 - pebOn);
                        if (pebOn > 0.0) {
                            // (Each stone lit by the sun itself: its sun side pale, its far side in shade, its shadow cast
                            // on the sand away from the sun, longer as the sun gets low; a dark crease at its foot.)
                            vec3 sunW = normalize(vec3(0.45, 0.75, 0.35));
                            #if NUM_DIR_LIGHTS > 0
                            sunW = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
                            #endif
                            float sunUp = clamp(sunW.y, 0.05, 1.0);
                            float lit = smoothstep(0.0, 0.12, sunW.y);
                            vec2 sp = mat2(0.8, -0.6, 0.6, 0.8) * normalize(sunW.xz + vec2(1e-4, 0.0));
                            float reach = clamp(0.5 * sqrt(1.0 - sunUp * sunUp) / sunUp, 0.2, 1.5);
                            vec2 pq = mat2(0.8, -0.6, 0.6, 0.8) * q * 14.0; vec2 pi = floor(pq); vec2 pf = fract(pq);
                            float ring = 0.0; float tone = 0.5; float facing = 0.0; float shadow = 0.0; float rim = 0.0;
                            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                                vec2 o = vec2(float(i), float(j));
                                float h1 = sh3(vec3(pi + o, 4.1));
                                if (h1 > fill) continue;
                                float h2 = sh3(vec3(pi + o, 5.3)); float h3 = sh3(vec3(pi + o, 6.7));
                                vec2 d = pf - (o + 0.25 + 0.5 * vec2(h2, h3));
                                float rad = 0.07 + 0.26 * h2 * h2 * h2 + 0.06 * spread + 0.04 * tipped;
                                float t = arkStoneT(d, h1, h2, h3, rad);
                                float b = 1.0 - smoothstep(0.8, 1.0, t);
                                if (b > body) { body = b; tone = fract(h1 * 7.31 + h3); facing = dot(d / max(length(d), 1e-4), sp) * smoothstep(0.15, 0.95, t); rim = smoothstep(0.55, 1.0, t); }
                                ring = max(ring, smoothstep(1.12, 0.98, t));
                                float s1 = arkStoneT(d + sp * rad * reach * 0.35, h1, h2, h3, rad);
                                float s2 = arkStoneT(d + sp * rad * reach * 0.7, h1, h2, h3, rad);
                                float s3 = arkStoneT(d + sp * rad * reach, h1, h2, h3, rad);
                                shadow = max(shadow, 1.0 - smoothstep(0.75, 1.05, min(min(s1, s2), s3)));
                            }
                            vec3 stone = g * mix(0.78, 1.1, tone) * mix(vec3(1.0), vec3(1.04, 0.96, 0.9), fract(tone * 5.3));
                            stone = mix(stone, mix(uVarnish, g, 0.5), 0.7 * step(0.82, tone));
                            stone = mix(stone, vec3(dot(g, vec3(0.3333)) * 1.15) * vec3(1.02, 1.0, 0.95), 0.6 * step(tone, 0.08));
                            float side = 0.22 + 0.3 * (1.0 - sunUp);
                            stone *= (1.0 + lit * (side * facing + 0.08)) * (1.0 - 0.16 * rim);
                            vec3 sand = g * (1.0 - 0.32 * ring) * (1.0 - 0.42 * shadow * lit);
                            vec3 laid = mix(sand, stone, body);
                            g = mix(g, laid, pebOn);
                        }
                        if (gritOn > 0.0) {
                            vec2 gq = q * 34.0 + 7.7; vec2 gi = floor(gq); vec2 gf = fract(gq);
                            float k1 = sh3(vec3(gi, 8.3)); float k2 = sh3(vec3(gi, 2.9));
                            float r = 0.14 + 0.2 * k2;
                            vec2 d = gf - 0.5 - (vec2(k1, k2) - 0.5) * (1.0 - 2.0 * r);
                            float gb = (1.0 - smoothstep(r * 0.7, r, length(d * vec2(1.0, 1.3)))) * step(k1, 0.35 + 0.45 * spread);
                            g = mix(g, g * mix(0.72, 1.2, fract(k1 * 9.1)), gb * gritOn * (1.0 - body) * 0.85);
                        }
                        vec2 cq = q * 0.85; vec2 ci = floor(cq); vec2 cf = fract(cq);
                        float d1 = 8.0, d2 = 8.0;
                        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                            vec2 o = vec2(float(i), float(j));
                            vec2 r = o + vec2(sh3(vec3(ci + o, 1.3)), sh3(vec3(ci + o, 7.9))) - cf;
                            float d = dot(r, r);
                            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
                        }
                        float crack = 1.0 - smoothstep(0.0, 0.07, sqrt(d2) - sqrt(d1));
                        // (The crust in patches, where the sand lies in hollows: not one net over the whole top.)
                        float crust = smoothstep(0.4, 0.62, snoise3(vec3(q * 0.11, 5.5)) * 0.85 + 0.15 * n2);
                        g *= 1.0 - 0.28 * crack * crust * aa * (1.0 - sheet) * (1.0 - spread);
                        float joint = 1.0 - smoothstep(0.0, 0.06, abs(sin(dot(q, vec2(0.11, 0.045)) * 6.2832 + 1.8 * snoise3(vec3(q * 0.05, 1.0)))));
                        g *= 1.0 - 0.45 * joint * sheet * aa;
                        c = mix(c, g, onTop);
                    }
                    float f = (1.0 - smoothstep(0.0, max(uFootH, 0.001), vH)) * step(0.0005, uFootH) * vFoot.a;
                    diffuseColor.rgb = mix(c, vFoot.rgb, f * 0.85);
                }`
            )
            .replace(
                "#include <normal_fragment_maps>",
                `#include <normal_fragment_maps>
                {
                    // (Runnels: a height of vertically drawn-out noise, bumped as three's bump map does it.)
                    vec3 wp = vRockW;
                    float aa = clamp(1.6 - 6.0 * length(fwidth(wp)), 0.0, 1.0);
                    float bh = 0.35 * snoise3(vec3(wp.x * 0.55, wp.y * 0.18, wp.z * 0.55)) * aa;
                    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
                    float dhx = dFdx(bh) * 0.3, dhy = dFdy(bh) * 0.3;
                    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
                    float det = dot(dpx, r1);
                    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
                    // (GPU-BLACK: zero screen derivatives leave the normal as it was: normalize(0) is an NVIDIA NaN.)
                    vec3 ssBent = abs(det) * normal - grad;
                    normal = dot(ssBent, ssBent) > 0.0 ? normalize(ssBent) : normal;
                }`
            );
    };
    material.customProgramCacheKey = () => "ark-sandstone-v6";
    return gpuPort("look:sandstone", material, {uniforms});
}

/** The fallen blocks' paint: weathered buff and rust-brown (the butte's own bands, aged), pale dust, dark varnish, grey-green lichen. */
export const RUBBLE = {body: "#ac8b69", band: "#8f6042", dust: "#cdb994", varnish: "#4a372b", lichen: "#8f9677"} as const;

/**
 * The blocks fallen from a butte or a hoodoo, drawn as weathered rock (SMALL-FIXES 2026-12-19: the headless Ark's snaps and
 * the live /ark drew them as large smooth peach slabs: `sandstoneMaterial`'s bed paint at a few metres is one flat tone
 * per face, so a 3 m block read as a flat, untextured, pink-tan box beside the grass and gravel of the ground). Same
 * flat shading and world-space noise as the sandstone, but made for a block seen close: bedding lines, grain at the size
 * of a fist and of a grit, pits, iron stains streaking down the steep faces, pale dust and lichen on what faces up, a
 * dark foot where it meets the ground, and a bump of the same grain. Each variant keeps its own tone (vertex colour r).
 * The fine layers fade out with distance before they can alias. The foot is dark, not the ground's colour: a block lies
 * on the scree, it does not grow from it.
 */
export function rubbleMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true});
    const uniforms = {
        uBody: {value: new Color(RUBBLE.body)}, uBand: {value: new Color(RUBBLE.band)}, uDust: {value: new Color(RUBBLE.dust)},
        uVarnish: {value: new Color(RUBBLE.varnish)}, uLichen: {value: new Color(RUBBLE.lichen)}
    };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vBlockY;\nvarying vec3 vRockW;")
            .replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nvBlockY = position.y;\n#ifdef USE_INSTANCING\nvRockW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvRockW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif"
            );
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>\nuniform vec3 uBody, uBand, uDust, uVarnish, uLichen;\nvarying float vBlockY;\nvarying vec3 vRockW;\n${NOISE}`)
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
                {
                    vec3 wp = vRockW;
                    vec3 cr = cross(dFdx(wp), dFdy(wp));
                    // (A face seen edge on has no derivatives: normalize(0) is a NaN on some GPUs, as in the sandstone.)
                    vec3 fn = dot(cr, cr) > 1e-20 ? normalize(cr) : vec3(0.0, 1.0, 0.0);
                    if (dot(fn, cameraPosition - wp) < 0.0) fn = -fn;
                    float tone = vColor.r;
                    // (Fine detail fades out with distance before it can alias.)
                    float aa = clamp(1.6 - 6.0 * length(fwidth(wp)), 0.0, 1.0);
                    float n0 = snoise3(wp * 0.45);
                    float n1 = snoise3(wp * 1.7);
                    float n2 = snoise3(wp * 6.5);
                    float n3 = snoise3(wp * 22.0);
                    // (Weathered buff to rust-brown, each variant and each patch its own.)
                    vec3 c = mix(uBody, uBand, smoothstep(0.2, 0.8, tone + 0.55 * (n0 - 0.5)));
                    c *= 0.86 + 0.28 * n1 + aa * (0.1 * (n2 - 0.5) + 0.06 * (n3 - 0.5));
                    // (Thin bedding, a little bent by the noise.)
                    float lam = sin(wp.y * 9.0 + 2.5 * n0 + 1.2 * n1);
                    c *= 1.0 - 0.07 * aa * smoothstep(0.35, 1.0, lam);
                    // (Pits, where a softer grain weathered out.)
                    c *= 1.0 - 0.18 * aa * smoothstep(0.7, 0.8, snoise3(wp * 9.0 + 3.1));
                    // (Iron and manganese stains streaking down the steep faces.)
                    float steep = 1.0 - smoothstep(0.3, 0.65, abs(fn.y));
                    float streak = snoise3(vec3(wp.x * 0.8, wp.y * 0.08, wp.z * 0.8));
                    c = mix(c, uVarnish, 0.3 * steep * smoothstep(0.55, 0.8, streak));
                    // (Pale dust and lichen where it faces up.)
                    float up = smoothstep(0.5, 0.85, fn.y);
                    c = mix(c, uDust * (0.94 + 0.12 * n2), 0.42 * up);
                    float lichen = smoothstep(0.58, 0.72, snoise3(wp * 2.3 + 7.7)) * up;
                    c = mix(c, uLichen * (0.9 + 0.2 * n3), 0.4 * lichen);
                    // (Dark where it meets the ground.)
                    c *= mix(0.74, 1.0, smoothstep(0.0, 0.3, vBlockY));
                    diffuseColor.rgb = c;
                }`
            )
            .replace(
                "#include <normal_fragment_maps>",
                `#include <normal_fragment_maps>
                {
                    // (The grain bumped into the flat normal, as three's bump map does it; zero derivatives leave it as it was.)
                    vec3 wp = vRockW;
                    float aa = clamp(1.6 - 6.0 * length(fwidth(wp)), 0.0, 1.0);
                    float bh = (0.05 * snoise3(wp * 6.0) + 0.02 * snoise3(wp * 19.0)) * aa;
                    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
                    float dhx = dFdx(bh) * 0.3, dhy = dFdy(bh) * 0.3;
                    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
                    float det = dot(dpx, r1);
                    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
                    vec3 ssBent = abs(det) * normal - grad;
                    normal = dot(ssBent, ssBent) > 0.0 ? normalize(ssBent) : normal;
                }`
            );
    };
    material.customProgramCacheKey = () => "ark-rubble-v1";
    return gpuPort("look:rubble", material, {uniforms});
}
