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

import {BufferGeometry, Color, Float32BufferAttribute, Matrix4, MeshStandardMaterial, Quaternion, Vector3} from "three";
import {hash} from "@/ark-scene/islands/wild/art/jungle-plants";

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
export type Scrub = {x: number; y: number; z: number; s: number; tint: number};

/** The sparse scrub on a column's ledges (where a hard bed's lip stands out over a soft one) and on its top. */
export function scrubOf(kind: SandstoneKind, variant: number, p: ColumnPlace): Scrub[] {
    const model = columnModel(kind, variant);
    const m = columnMatrix(p);
    const v = new Vector3();
    const out: Scrub[] = [];
    const seed = p.x * 0.71 + p.z * 0.29 + 11;
    const put = (lx: number, ly: number, lz: number, size: number, k: number) => {
        v.set(lx, ly, lz).applyMatrix4(m);
        out.push({x: v.x, y: v.y, z: v.z, s: size, tint: hash(seed + k * 1.9)});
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
        put(Math.cos(a) * r, cap.y1 + 0.1, Math.sin(a) * r, kind === "butte" ? 0.6 + 0.7 * hash(seed + k) : 0.35 + 0.25 * hash(seed + k), k);
    }
    return out;
}

/** A scrub bush: a low lumpy dome of twelve faces, foot at y 0, about 1 m across. */
export function scrubGeometry(): BufferGeometry {
    const positions = [0, 0.5, 0];
    const ring = 6;
    for (let k = 0; k < ring; k++) {
        const a = (k / ring) * Math.PI * 2;
        const r = 0.5 * (0.8 + 0.4 * hash(k * 1.7 + 3));
        positions.push(Math.cos(a) * r, 0.24 + 0.1 * hash(k + 5), Math.sin(a) * r);
    }
    for (let k = 0; k < ring; k++) {
        const a = ((k + 0.5) / ring) * Math.PI * 2;
        positions.push(Math.cos(a) * 0.42, -0.05, Math.sin(a) * 0.42);
    }
    const indices: number[] = [];
    for (let k = 0; k < ring; k++) {
        const a = 1 + k;
        const b = 1 + ((k + 1) % ring);
        const f = 1 + ring + k;
        indices.push(0, b, a, a, b, f);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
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
            .replace("#include <common>", `#include <common>\nuniform float uMade, uFootH;\nuniform vec3 uBody, uBand, uCap, uDust, uVarnish;\nvarying vec4 vFoot;\nvarying float vH;\nvarying vec3 vRockW;\n${NOISE}`)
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
                    normal = normalize(abs(det) * normal - grad);
                }`
            );
    };
    material.customProgramCacheKey = () => "ark-sandstone-v2";
    return material;
}
