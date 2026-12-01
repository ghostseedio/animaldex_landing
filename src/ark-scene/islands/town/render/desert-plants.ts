/**
 * ZOO-GRAPHICS (milestone 8; the owner, 2026-12-01: "texture / graphics on everything from ... cactuses"): the zoo's
 * desert plants, each the species its exhibit's region grows. They were one green 8-sided column with two straight
 * arms, the same in the reptile house, the safari's desert and the tortoise paddock.
 *
 * - The Americas (the reptile house's desert): a saguaro (a ribbed column, its arms bent out and up at an elbow, corky
 *   at its foot), a fishhook barrel (a squat ribbed barrel, red hooked spines, a ring of yellow fruit on its crown) and
 *   an Engelmann prickly pear (a clump of flat pads, purple fruit on their rims).
 * - Africa (the safari's desert and scrub): no cactus grows wild there. A candelabra euphorbia (a short corky trunk, a
 *   crown of four-winged jointed branches rising like a candelabrum, a dark horny margin on each wing) and a bitter aloe
 *   (a rosette of thick toothed leaves on a stem skirted with its dead leaves, orange flower spikes).
 * - The tortoise paddock (Galápagos and Aldabra giants, sulcata, leopard): the Galápagos tree prickly pear (a barked
 *   trunk under a crown of pads, the giants' own food plant) and the African tortoises' aloe.
 *
 * The ribs are geometry (a fluted section along a bent path, smooth normals, a crease in each groove); the skin, the
 * areoles along the ribs' crests and on the pads are the building shader's (`surface-detail.ts` cactus, areoles, pad);
 * spines that show against the sky are thin triangles. Pure in the seed.
 */

import {Geo, type V3} from "@/ark-scene/islands/town/render/kit";
import {hashText, rng} from "@/ark-scene/islands/town/geom";
import {DETAIL_SURFACE} from "@/ark-scene/islands/town/render/surface-detail";
import {BARK_SURFACE, tone} from "@/ark-scene/islands/town/render/kit";
import {roundTimber} from "@/ark-scene/islands/town/render/zoo-habitat";

type RGB = [number, number, number];
export type DesertFlora = "americas" | "africa" | "tortoises";

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * A triangle wound to face the way its normals do (the materials are double-sided: a face seen from behind is lit as its
 * back, so a triangle wound against its own normals draws black).
 */
function outTri(geo: Geo, a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, colour: RGB) {
    const n = cross(sub(b, a), sub(c, a));
    if (dot(n, add(add(na, nb), nc)) >= 0) geo.triShaded(a, b, c, na, nb, nc, colour, colour, colour);
    else geo.triShaded(a, c, b, na, nc, nb, colour, colour, colour);
}

/** A spine: one thin triangle from `root` along `dir`, `length` long (seen edge-on it is nothing, as a spine nearly is). */
function spine(geo: Geo, root: V3, dir: V3, side: V3, length: number, width: number, colour: RGB) {
    const tip = add(root, mul(dir, length));
    geo.tri(add(root, mul(side, width)), add(root, mul(side, -width)), tip, colour);
}

type Stem = {
    /** The axis, base to tip; the last points close the tip (their radius falls to 0). */
    path: V3[];
    radius: number[];
    ribs: number;
    /** How deep the grooves are, a share of the radius. */
    depth: number;
    /** The colour of the band from ring i up (constant over its triangles: the surface tag needs it). */
    body: (i: number) => RGB;
    crest: (i: number) => RGB;
    /** The crest strip's half width, a share of a rib's period. */
    crestW?: number;
    /** The flank samples between groove and crest (0: one facet each side, smooth-shaded; 1 or 2). */
    flank?: 0 | 1 | 2;
    /** Spines along the crests: every `every` m, `length` long, `colour`; spread `spread` either side of square out. */
    spines?: {every: number; length: number; colour: RGB; spread: number; droop: number; pair?: boolean};
    /** The ribs turn round the stem this much a metre (a stem's ribs seldom run quite straight). */
    twist?: number;
};

/**
 * A ribbed stem along a path (parallel-transported frames): each ring a fluted section, its radius falling in a sharp
 * V to each groove and rounding over each crest; a strip along each crest in the areoles' kind, the rest the skin's.
 */
function ribbedStem(geo: Geo, s: Stem) {
    const n = s.path.length;
    const cw = s.crestW ?? 0.08;
    // The samples round one rib: groove, flank, crest strip's two edges, flank, groove (the next rib's groove again).
    const fr: number[] = s.flank === 2 ? [0, 0.2, 0.36, 0.5 - cw, 0.5 + cw, 0.64, 0.8, 1] : s.flank === 0 ? [0, 0.5 - cw, 0.5 + cw, 1] : [0, 0.25, 0.5 - cw, 0.5 + cw, 0.75, 1];
    const crestSeg = fr.indexOf(0.5 - cw);
    const tangents: V3[] = [];
    for (let i = 0; i < n; i++) tangents.push(norm(sub(s.path[Math.min(n - 1, i + 1)], s.path[Math.max(0, i - 1)])));
    // The first frame: any square to the first tangent; then carried up the path without turning about it.
    let N: V3 = Math.abs(tangents[0][1]) < 0.9 ? norm(cross(tangents[0], [0, 1, 0])) : norm(cross(tangents[0], [1, 0, 0]));
    const frames: Array<{N: V3; B: V3}> = [];
    let along = 0;
    const lengths: number[] = [0];
    for (let i = 0; i < n; i++) {
        if (i > 0) {
            along += Math.hypot(...sub(s.path[i], s.path[i - 1]));
            lengths.push(along);
            N = norm(sub(N, mul(tangents[i], dot(N, tangents[i]))));
        }
        frames.push({N, B: cross(tangents[i], N)});
    }
    type Vert = {p: V3; n: V3};
    const ring = (i: number): Vert[][] => {
        const T = tangents[i];
        const {N: Ni, B: Bi} = frames[i];
        const R = s.radius[i];
        const dR = (s.radius[Math.min(n - 1, i + 1)] - s.radius[Math.max(0, i - 1)]) / Math.max(1e-4, lengths[Math.min(n - 1, i + 1)] - lengths[Math.max(0, i - 1)]);
        const turn = (s.twist ?? 0) * lengths[i];
        const out: Vert[][] = [];
        for (let k = 0; k < s.ribs; k++) {
            const rib: Vert[] = [];
            for (let j = 0; j < fr.length; j++) {
                const f = fr[j];
                const th = ((k + f) / s.ribs) * Math.PI * 2 + turn;
                const sv = Math.abs(f - 0.5) * 2;
                const shape = 1 - s.depth * Math.pow(sv, 1.6);
                const r = R * shape;
                const p = add(s.path[i], add(mul(Ni, Math.cos(th) * r), mul(Bi, Math.sin(th) * r)));
                if (R < 1e-4) {
                    rib.push({p, n: T});
                    continue;
                }
                // (The section's slope: one-sided in a groove, so each rib's flank keeps its own normal there: a crease.)
                const sign = f < 0.5 ? -1 : f > 0.5 ? 1 : 0;
                const drdth = -R * s.depth * 1.6 * Math.pow(Math.max(sv, 1e-6), 0.6) * sign * 2 * (s.ribs / (Math.PI * 2));
                const tx = drdth * Math.cos(th) - r * Math.sin(th);
                const ty = drdth * Math.sin(th) + r * Math.cos(th);
                const n2 = norm(add(mul(Ni, ty), mul(Bi, -tx)));
                rib.push({p, n: norm(sub(n2, mul(T, dR * shape)))});
            }
            out.push(rib);
        }
        return out;
    };
    const rings: Vert[][][] = [];
    for (let i = 0; i < n; i++) rings.push(ring(i));
    for (const crestPass of [false, true]) {
        geo.as(crestPass ? DETAIL_SURFACE.areoles : DETAIL_SURFACE.cactus, () => {
            for (let i = 0; i + 1 < n; i++) {
                const colour = crestPass ? s.crest(i) : s.body(i);
                for (let k = 0; k < s.ribs; k++) {
                    const a = rings[i][k];
                    const b = rings[i + 1][k];
                    for (let j = 0; j + 1 < fr.length; j++) {
                        if ((j === crestSeg) !== crestPass) continue;
                        outTri(geo, a[j].p, a[j + 1].p, b[j + 1].p, a[j].n, a[j + 1].n, b[j + 1].n, colour);
                        outTri(geo, a[j].p, b[j + 1].p, b[j].p, a[j].n, b[j + 1].n, b[j].n, colour);
                    }
                }
            }
        });
    }
    // Spines: from the crests, every so far along, a pair spread either side of square out (fewer near the tip).
    if (s.spines) {
        const sp = s.spines;
        for (let i = 0; i + 1 < n; i++) {
            const count = Math.floor((lengths[i + 1] / sp.every)) - Math.floor(lengths[i] / sp.every);
            if (count <= 0 || s.radius[i + 1] < s.radius[0] * 0.3) continue;
            for (let c = 0; c < count; c++) {
                const t = (c + 0.5) / count;
                for (let k = 0; k < s.ribs; k++) {
                    const pa = rings[i][k][crestSeg];
                    const pb = rings[i][k][crestSeg + 1];
                    const qa = rings[i + 1][k][crestSeg];
                    const qb = rings[i + 1][k][crestSeg + 1];
                    const root = mul(add(add(mul(pa.p, 1 - t), mul(qa.p, t)), add(mul(pb.p, 1 - t), mul(qb.p, t))), 0.5);
                    const out = norm(add(pa.n, pb.n));
                    const T = tangents[i];
                    const side = norm(cross(T, out));
                    // (One spine an areole, turned to one side then the other up the crest; a pair where asked.)
                    for (const way of sp.pair ? [-1, 1] : [(i + c + k) % 2 ? 1 : -1]) {
                        const dir = norm(add(add(out, mul(side, way * sp.spread)), mul(T, -sp.droop)));
                        spine(geo, root, dir, T, sp.length, 0.0035, sp.colour);
                    }
                }
            }
        }
    }
}

/** Rings for a dome closing a stem's tip: the rest of `path`/`radius` after `top` (the tip's centre, its axis `up`). */
function domeTip(path: V3[], radius: number[], top: V3, up: V3, R: number, flat = 0.8, steps = 4) {
    for (let k = 1; k <= steps; k++) {
        const a = (k / steps) * (Math.PI / 2);
        path.push(add(top, mul(up, Math.sin(a) * R * flat)));
        radius.push(k === steps ? 0 : Math.cos(a) * R);
    }
}

/** A saguaro (Carnegiea gigantea), `height` tall at `base`: a ribbed column with a dome, arms bent out and up. */
function saguaro(geo: Geo, base: V3, height: number, seed: number): number {
    const r = rng(seed);
    const R = 0.1 + 0.025 * height;
    const skin = mix(tone("#557a45"), tone("#64844e"), r());
    const crest = mix(skin, tone("#a8a184"), 0.5);
    const cork = tone("#7d705a");
    const lean: V3 = [(r() - 0.5) * 0.08, 1, (r() - 0.5) * 0.08];
    const up = norm(lean);
    const path: V3[] = [];
    const radius: number[] = [];
    const top = height - R * 0.8;
    const rings = Math.max(3, Math.round(top / 0.3));
    for (let i = 0; i <= rings; i++) {
        const y = (i / rings) * top;
        path.push(add(base, mul(up, y)));
        radius.push(R * (1 - 0.06 * Math.max(0, 1 - y / 0.3)));
    }
    domeTip(path, radius, path[path.length - 1], up, R, 0.8, 3);
    const ringY = (i: number) => path[i][1] - base[1];
    // (Old saguaros cork over at the foot: grey-brown, ragged into the green.)
    const body = (i: number): RGB => (ringY(i) < 0.12 ? cork : ringY(i) < 0.28 ? mix(cork, skin, 0.55) : skin);
    ribbedStem(geo, {path, radius, ribs: 11, depth: 0.1, flank: 1, crestW: 0.07, body, crest: (i) => (ringY(i) < 0.12 ? shade(cork, 1.1) : crest), spines: {every: 0.08, length: 0.035, colour: tone("#b9ae92"), spread: 0.7, droop: 0.25}, twist: 0.15});
    // Arms: out from the trunk level, an elbow, then up (a young plant has one or two, or none).
    const arms = height < 1.2 ? (r() < 0.5 ? 1 : 0) : r() < 0.35 ? 1 : 2;
    const a0 = r() * Math.PI * 2;
    for (let k = 0; k < arms; k++) {
        const a = a0 + k * (Math.PI * (0.8 + r() * 0.5));
        const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
        const y0 = height * (0.38 + r() * 0.18);
        const Ra = R * 0.72;
        const reach = R + 0.07 + r() * 0.05;
        const bend = 0.12;
        const rise = Math.min(height * (0.3 + r() * 0.2), top - y0 - 0.1);
        if (rise < 0.15) continue;
        const ap: V3[] = [];
        const ar: number[] = [];
        const start = add(base, [0, y0, 0]);
        ap.push(start, add(start, mul(dir, reach)));
        ar.push(Ra, Ra);
        // The elbow: a quarter turn up about a centre `bend` over the reach's end.
        const centre = add(add(start, mul(dir, reach)), [0, bend, 0]);
        for (let q = 1; q <= 3; q++) {
            const t = (q / 3) * (Math.PI / 2);
            ap.push(add(centre, add(mul(dir, Math.sin(t) * bend), [0, -Math.cos(t) * bend, 0])));
            ar.push(Ra);
        }
        const foot = ap[ap.length - 1];
        const steps = Math.max(1, Math.round(rise / 0.3));
        for (let q = 1; q <= steps; q++) {
            ap.push(add(foot, [0, (q / steps) * rise, 0]));
            ar.push(Ra);
        }
        domeTip(ap, ar, ap[ap.length - 1], [0, 1, 0], Ra, 0.8, 2);
        ribbedStem(geo, {path: ap, radius: ar, ribs: 9, depth: 0.1, flank: 0, crestW: 0.08, body: () => skin, crest: () => crest, spines: {every: 0.1, length: 0.03, colour: tone("#b9ae92"), spread: 0.7, droop: 0.25}});
    }
    return height;
}

/** A fishhook barrel cactus (Ferocactus wislizeni): squat, many-ribbed, red hooked spines, yellow fruit on its crown. */
function barrel(geo: Geo, base: V3, size: number, seed: number): {top: number; r: number} {
    const r = rng(seed);
    const H = 0.42 + 0.28 * Math.min(1, Math.max(0, (size - 0.9) / 0.9));
    const R = 0.19 + r() * 0.06;
    // (They lean towards the noon sun: the town's south.)
    const up = norm([0.08, 1, 0.1]);
    const skin = mix(tone("#4f7444"), tone("#5d7d48"), r());
    const path: V3[] = [];
    const radius: number[] = [];
    const rings = 4;
    for (let i = 0; i <= rings; i++) {
        const t = i / rings;
        path.push(add(base, mul(up, t * (H - R * 0.45))));
        radius.push(R * (0.86 + 0.14 * Math.sin(Math.PI * (0.25 + 0.7 * t))));
    }
    domeTip(path, radius, path[path.length - 1], up, radius[radius.length - 1], 0.45, 3);
    ribbedStem(geo, {path, radius, ribs: 14, depth: 0.16, flank: 0, crestW: 0.12, body: () => skin, crest: () => tone("#9b7058"), spines: {every: 0.055, length: 0.06, colour: tone("#9a3f2c"), spread: 0.45, droop: -0.1}, twist: 0.4});
    // The crown's ring of yellow fruit.
    const crown = path[path.length - 3];
    for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + r();
        const p = add(crown, [Math.cos(a) * R * 0.42, 0.02, Math.sin(a) * R * 0.42]);
        geo.blob(p[0], p[1], p[2], 0.026, 0.034, 0.026, tone("#e8c23a"), seed + k, 0);
    }
    return {top: H, r: R};
}

/**
 * One pad of a prickly pear: a lens, `len` long and `wide` across (widest above its middle), `thick` at its middle,
 * from `foot` along `u` in the plane of `u` and `v`. Returns the points on its upper rim where pads grow on.
 */
function pad(geo: Geo, foot: V3, u: V3, v: V3, len: number, wide: number, thick: number, colour: RGB): V3[] {
    const w = norm(cross(u, v));
    const centre = add(foot, mul(u, len / 2));
    const N = 10;
    const rim: V3[] = [];
    const rimN: V3[] = [];
    const mid: V3[] = [];
    for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2;
        const cu = Math.sin(a);
        const cv = Math.cos(a) * (1 + 0.12 * cu);
        const radial = norm(add(mul(u, cu / (len / 2)), mul(v, cv / (wide / 2))));
        rim.push(add(centre, add(mul(u, (cu * len) / 2), mul(v, (cv * wide) / 2))));
        rimN.push(radial);
        mid.push(add(centre, add(mul(u, (cu * len) / 2 * 0.6), mul(v, (cv * wide) / 2 * 0.6))));
    }
    geo.as(DETAIL_SURFACE.pad, () => {
        for (const side of [1, -1]) {
            const ws = mul(w, side);
            const top = add(centre, mul(ws, thick / 2));
            for (let k = 0; k < N; k++) {
                const j = (k + 1) % N;
                const m0 = add(mid[k], mul(ws, thick * 0.45));
                const m1 = add(mid[j], mul(ws, thick * 0.45));
                // (A pad is flat across most of its face and rounds over only at its rim.)
                const nm0 = norm(add(ws, mul(rimN[k], 0.12)));
                const nm1 = norm(add(ws, mul(rimN[j], 0.12)));
                const nr0 = norm(add(mul(ws, 0.6), rimN[k]));
                const nr1 = norm(add(mul(ws, 0.6), rimN[j]));
                outTri(geo, top, m0, m1, ws, nm0, nm1, colour);
                outTri(geo, m0, rim[k], rim[j], nm0, nr0, nr1, colour);
                outTri(geo, m0, rim[j], m1, nm0, nr1, nm1, colour);
            }
        }
    });
    // The upper rim (from a quarter turn either side of the top).
    return [rim[1], rim[2], rim[4]];
}

/** A prickly pear: pads on pads from `roots` (each a foot and an up-ish direction), `levels` deep. Returns its top. */
function pricklyPear(geo: Geo, roots: Array<{foot: V3; up: V3}>, levels: number, size: number, r: () => number, colours: RGB[], fruit: RGB, fruitShape: [number, number], maxPads = 12): number {
    let top = 0;
    let pads = 0;
    // (Level by level, so a cap on the pads thins the crown evenly rather than leaving the later branches bare.)
    let wave: Array<{foot: V3; up: V3; face: number}> = roots.map((root) => ({foot: root.foot, up: root.up, face: r() * Math.PI * 2}));
    for (let level = 0; level < levels && wave.length; level++) {
        const next: typeof wave = [];
        const last = level + 1 >= levels;
        for (const {foot, up, face} of wave) {
            if (pads >= maxPads) break;
            pads++;
            const len = size * (0.28 + r() * 0.08) * (1 - level * 0.06);
            const wide = len * (0.6 + r() * 0.1);
            // The pad's own plane: turned about its long axis, so the pads face every way.
            const across = norm(cross(up, [Math.cos(face), 0, Math.sin(face)]));
            const u = norm(up);
            const v = Math.hypot(...across) > 0.1 ? norm(sub(across, mul(u, dot(across, u)))) : norm(cross(u, [1, 0, 0]));
            const rim = pad(geo, foot, u, v, len, wide, len * 0.065, colours[Math.min(colours.length - 1, level)]);
            top = Math.max(top, ...rim.map((p) => p[1]));
            const kids = last ? 0 : r() < 0.25 ? 1 : 2;
            if (!kids) {
                // Fruit along the outer pads' upper rims.
                const n = Math.floor(r() * 3.2);
                for (let k = 0; k < n; k++) {
                    const p = rim[k % rim.length];
                    geo.blob(p[0], p[1] + fruitShape[1] * 0.6, p[2], fruitShape[0], fruitShape[1], fruitShape[0], fruit, Math.floor(r() * 1e6), 0);
                }
            }
            for (let k = 0; k < kids; k++) {
                const at = rim[kids === 1 ? 1 : k * 2];
                const tilt = kids === 1 ? (r() - 0.5) * 0.6 : (k ? 1 : -1) * (0.3 + r() * 0.35);
                const nu = norm(add(add(u, mul(v, tilt)), [0, 0.25, 0]));
                next.push({foot: sub(at, mul(nu, len * 0.06)), up: nu, face: face + 0.6 + r() * 1.4});
            }
        }
        wave = next;
    }
    return top;
}

/** A candelabra euphorbia (Euphorbia candelabrum): a corky trunk, a crown of jointed four-winged branches. */
function euphorbia(geo: Geo, base: V3, height: number, seed: number): number {
    const r = rng(seed);
    const trunkH = height * (0.22 + r() * 0.1);
    roundTimber(geo, add(base, [0, -0.02, 0]), add(base, [0, trunkH, 0]), 0.09, 0.075, tone("#6e6c58"), {sides: 9, surface: BARK_SURFACE, caps: [false, false]});
    const skin = mix(tone("#4a7440"), tone("#587a42"), r());
    const margin = tone("#4c4434");
    const n = 5 + Math.floor(r() * 3);
    const from = add(base, [0, trunkH - 0.04, 0]);
    let top = 0;
    for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + r() * 0.6;
        const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
        const reach = 0.12 + r() * 0.22;
        const end = height * (0.7 + r() * 0.3);
        const R = 0.065 + r() * 0.02;
        const path: V3[] = [];
        const radius: number[] = [];
        // Out and up on a curve (a quarter of an ellipse), then straight up, in joints with a waist between each.
        const curve = 4;
        for (let q = 0; q <= curve; q++) {
            const t = (q / curve) * (Math.PI / 2);
            path.push(add(from, add(mul(dir, Math.sin(t) * reach), [0, (1 - Math.cos(t)) * reach * 0.9, 0])));
        }
        const foot = path[path.length - 1];
        const rise = Math.max(0.2, end - (foot[1] - base[1]) - R * 0.5);
        const joint = 0.2 + r() * 0.06;
        const steps = Math.max(3, Math.round(rise / (joint / 2)));
        for (let q = 1; q <= steps; q++) path.push(add(foot, [0, (q / steps) * rise, 0]));
        let along = 0;
        for (let i = 0; i < path.length; i++) {
            if (i) along += Math.hypot(...sub(path[i], path[i - 1]));
            const phase = (along / joint) % 1;
            radius.push(R * (i === 0 ? 0.7 : 1 - 0.2 * Math.pow(Math.cos(phase * Math.PI), 8)));
        }
        domeTip(path, radius, path[path.length - 1], [0, 1, 0], R * 0.5, 1, 2);
        top = Math.max(top, path[path.length - 1][1] - base[1]);
        ribbedStem(geo, {path, radius, ribs: 4, depth: 0.55, flank: 0, crestW: 0.05, body: () => skin, crest: () => margin, twist: 0.3 + r() * 0.4});
    }
    return top;
}

/** A leaf of an aloe: from `foot` along `dir` (curving down by `droop` to its tip), keeled below, channelled above. */
function aloeLeaf(geo: Geo, foot: V3, dir: V3, len: number, wide: number, thick: number, droop: number, colour: RGB, teeth: RGB | null, S = 4) {
    const side = norm(cross([0, 1, 0], dir));
    const upish = norm(cross(dir, side));
    const stations: Array<{l: V3; m: V3; rr: V3; k: V3; up: V3; side: V3}> = [];
    for (let i = 0; i <= S; i++) {
        const t = i / S;
        const centre = add(add(foot, mul(dir, t * len)), mul(upish, -droop * t * t * len));
        const w = (wide / 2) * Math.pow(1 - t, 0.75) + 0.002;
        const h = thick * Math.pow(1 - t, 0.9) + 0.001;
        const slope = norm(add(dir, mul(upish, -2 * droop * t)));
        const up = norm(cross(slope, side));
        stations.push({l: add(centre, mul(side, -w)), rr: add(centre, mul(side, w)), m: add(centre, mul(up, -h * 0.15)), k: add(centre, mul(up, -h)), up, side});
    }
    geo.as(DETAIL_SURFACE.cactus, () => {
        for (let i = 0; i < S; i++) {
            const a = stations[i];
            const b = stations[i + 1];
            const upA = a.up;
            const upB = b.up;
            // The channel above (two faces down to its middle), the keel below (two faces down to the keel).
            const nl = (s: typeof a) => norm(add(s.up, mul(s.side, -0.25)));
            const nr = (s: typeof a) => norm(add(s.up, mul(s.side, 0.25)));
            outTri(geo, a.l, a.m, b.m, nl(a), upA, upB, colour);
            outTri(geo, a.l, b.m, b.l, nl(a), upB, nl(b), colour);
            outTri(geo, a.m, a.rr, b.rr, upA, nr(a), nr(b), colour);
            outTri(geo, a.m, b.rr, b.m, upA, nr(b), upB, colour);
            const under = shade(colour, 0.9);
            const dl = (s: typeof a) => norm(add(mul(s.up, -0.6), mul(s.side, -0.8)));
            const dr = (s: typeof a) => norm(add(mul(s.up, -0.6), mul(s.side, 0.8)));
            outTri(geo, a.l, b.k, a.k, dl(a), dl(b), dl(a), under);
            outTri(geo, a.l, b.l, b.k, dl(a), dl(b), dl(b), under);
            outTri(geo, a.k, b.k, a.rr, dr(a), dr(b), dr(a), under);
            outTri(geo, a.rr, b.k, b.rr, dr(a), dr(b), dr(b), under);
        }
    });
    if (!teeth) return;
    // Teeth along both margins, pointing out and forward.
    for (let i = 0; i < S; i++) {
        const a = stations[i];
        const b = stations[i + 1];
        for (const t of [0.5]) {
            for (const [p, q, way] of [[a.l, b.l, -1], [a.rr, b.rr, 1]] as Array<[V3, V3, number]>) {
                const root = add(mul(p, 1 - t), mul(q, t));
                const out = norm(add(mul(a.side, way), mul(dir, 0.6)));
                geo.tri(add(root, mul(dir, -0.006)), add(root, mul(dir, 0.006)), add(root, mul(out, 0.012)), teeth);
            }
        }
    }
}

/** A bitter aloe (Aloe ferox): a stem in a skirt of its dead leaves, a rosette, and (in flower) orange spikes. */
function aloe(geo: Geo, base: V3, height: number, seed: number, stemmed: boolean): number {
    const r = rng(seed);
    const leafLen = 0.32 + r() * 0.12;
    const stemH = stemmed ? Math.max(0.12, (height - 0.9) * 0.6) : 0.05;
    const head = add(base, [0, stemH, 0]);
    if (stemmed) {
        roundTimber(geo, add(base, [0, -0.02, 0]), head, 0.07, 0.06, tone("#5f5444"), {sides: 7, surface: BARK_SURFACE, caps: [false, false]});
        // The skirt: dead leaves hanging down the stem, brown and dry.
        const dead = tone("#7a6449");
        const rows = Math.max(1, Math.round(stemH / 0.22));
        for (let row = 0; row < rows; row++) {
            const y = stemH - row * 0.2;
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2 + row * 0.5 + r() * 0.3;
                const out: V3 = [Math.cos(a), 0, Math.sin(a)];
                const dir = norm(add(mul(out, 0.35), [0, -1, 0]));
                aloeLeaf(geo, add(base, add(mul(out, 0.05), [0, y, 0])), dir, 0.24 + r() * 0.06, 0.07, 0.008, 0.05, mix(dead, tone("#8f7a58"), r()), null, 2);
            }
        }
    }
    const leaf = mix(tone("#6c8662"), tone("#7a8a66"), r());
    const teeth = tone("#8a3a26");
    const n = 14 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
        const golden = k * 2.39996 + r() * 0.2;
        const inner = 1 - k / n;
        // (The outer leaves spread low and droop; the inner rise steep.)
        const rise = 0.35 + inner * 0.9;
        const out: V3 = [Math.cos(golden), 0, Math.sin(golden)];
        const dir = norm(add(mul(out, Math.cos(rise)), [0, Math.sin(rise), 0]));
        aloeLeaf(geo, add(head, mul(out, 0.03)), dir, leafLen * (0.75 + 0.35 * (1 - inner)), 0.15, 0.04, 0.18 * (1 - inner) + 0.04, shade(leaf, 0.92 + 0.12 * r()), teeth);
    }
    let top = stemH + leafLen * 0.95;
    // In flower: a stalk from the rosette's heart branching into upright spikes of orange-red tubes.
    if (r() < 0.65) {
        const stalkTop = add(head, [0, leafLen * 0.7 + 0.15 + r() * 0.1, 0]);
        roundTimber(geo, head, stalkTop, 0.016, 0.012, tone("#5d6a48"), {sides: 5, caps: [false, false]});
        const spikes = 3 + Math.floor(r() * 3);
        for (let k = 0; k < spikes; k++) {
            const a = (k / spikes) * Math.PI * 2 + r();
            const foot = add(stalkTop, [Math.cos(a) * 0.09, 0.04, Math.sin(a) * 0.09]);
            roundTimber(geo, stalkTop, foot, 0.01, 0.009, tone("#5d6a48"), {sides: 4, caps: [false, false]});
            const L = 0.22 + r() * 0.1;
            geo.cylinder({x: foot[0], y: foot[1], z: foot[2], rot: 0}, 0, 0, 0, 0.046, 0.024, L, tone("#d44a1c"), 8);
            geo.cylinder({x: foot[0], y: foot[1] + L, z: foot[2], rot: 0}, 0, 0, 0, 0.024, 0.006, 0.04, tone("#e8a038"), 8);
            top = Math.max(top, foot[1] + L + 0.05 - base[1]);
        }
    }
    return top;
}

/**
 * One desert plant of `flora` at `base` (the ground), about `height` tall, chosen by `seed`. Returns what stands as a
 * post: its top over `base` and its radius at the foot.
 */
export function desertPlant(geo: Geo, base: V3, height: number, seed: number, flora: DesertFlora): {top: number; r: number} {
    // (The species from a hash of the seed: the first draw of neighbouring seeds ran alike, five aloes in a row.)
    const pick = hashText(`${seed}:plant`) / 4294967296;
    if (flora === "americas") {
        if (pick < 0.42) return {top: saguaro(geo, base, height, seed), r: 0.2};
        if (pick < 0.7) return barrel(geo, base, height, seed);
        const q = rng(seed + 7);
        const roots = [0, 1, 2].slice(0, 2 + (q() < 0.5 ? 1 : 0)).map((k) => {
            const a = k * 2.2 + q();
            const foot = add(base, [Math.cos(a) * 0.08, 0.02, Math.sin(a) * 0.08]);
            return {foot, up: norm([Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5])};
        });
        const top = pricklyPear(geo, roots, 3, Math.max(0.9, height * 0.8), q, [tone("#62804a"), tone("#5c8548"), tone("#5a8a4a")], tone("#7a2048"), [0.022, 0.032], 10);
        return {top: top - base[1], r: 0.2};
    }
    if (flora === "africa") {
        if (pick < 0.6) return {top: euphorbia(geo, base, height, seed), r: 0.2};
        return {top: aloe(geo, base, height, seed, true), r: 0.2};
    }
    // The tortoise paddock: the Galápagos tree prickly pear, or an aloe for the African tortoises.
    if (pick < 0.3) return {top: aloe(geo, base, height * 0.8, seed, false), r: 0.2};
    const q = rng(seed + 11);
    const trunkH = height * (0.42 + q() * 0.1);
    const lean: V3 = [(q() - 0.5) * 0.15, 1, (q() - 0.5) * 0.15];
    const head = add(base, mul(norm(lean), trunkH));
    roundTimber(geo, add(base, [0, -0.03, 0]), head, 0.075, 0.055, tone("#7a5c4a"), {sides: 8, surface: BARK_SURFACE, caps: [false, true]});
    const roots = [0, 1, 2, 3].map((k) => {
        const a = k * 1.57 + q() * 0.8;
        return {foot: add(head, [0, -0.02, 0]), up: norm([Math.cos(a) * 0.8, 1, Math.sin(a) * 0.8])};
    });
    const top = pricklyPear(geo, roots, 3, Math.max(0.9, height * 0.72), q, [tone("#6a8650"), tone("#64894c"), tone("#5f8c4c")], tone("#c2b84a"), [0.02, 0.03], 18);
    return {top: top - base[1], r: 0.2};
}
