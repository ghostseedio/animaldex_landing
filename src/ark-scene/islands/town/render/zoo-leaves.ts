/**
 * The zoo's broad-leaved plants' leaves (LOOK, coordinator 70 for the owner, 12-05: "crude low-poly foreground plants:
 * big flat-shaded dark polygon leaves near the camera", the proboscis monkeys' hall, the tigers', the rainforest's).
 * A leaf was two flat triangles a side (a kite), lit by its face, so its underside went black; now each is a real leaf:
 *
 * - **A paddle** (a ginger, a canna, a young banana): a stalk, then a blade widest below its middle and pointed at its
 *   tip, folded along its midrib, rolled a little, arching out and down; a big one torn to its midrib here and there, as
 *   a banana's leaves are by the wind.
 * - **A frond** (a fern): a rachis arching out with leaflets down both sides, longest low on it, drooping at their tips.
 * - **A strap** (a lily, an iris, the insect garden's flowers' leaves): a narrow blade without a stalk.
 *
 * Every corner carries a foliage normal (the blade's own, turned up and away from the plant's heart), the same on both
 * faces: the leaf material (`nature.ts` leafMaterial) draws both faces and does not flip the back's, so a leaf seen from
 * below is lit as the plant is, and backlit leaves glow with the sun through them. Each corner's `extra` is its sway
 * weight (its distance along the leaf), plus `EDGE` on the blade's margin (the material draws the midrib and veins by
 * it). Each leaf is drawn twice: in full (`near`, 8 to 22 triangles) and as one two-triangle card (`far`, the old
 * kite's size and colour) for a level of detail past `LEAF_NEAR` metres.
 */
import {rng} from "@/ark-scene/islands/town/geom";
import type {Geo, V3} from "@/ark-scene/islands/town/render/kit";

type RGB = [number, number, number];

/** Where the plants' leaves go: their full detail and their far cards. */
export type LeafSink = {near: Geo; far: Geo};

/** The leaf kinds (by the plant's size and seed). */
export type LeafKind = "paddle" | "frond" | "strap";

/**
 * Added to an edge corner's sway weight (a blade's margin, a leaflet's tip): the leaf material splits it off again, so
 * the weight is the distance along the leaf (under 8 m) and the flag, across the blade, its midrib, margin and veins.
 */
export const EDGE = 8;

/** How far (m) from the camera the full leaves are drawn, per tier (the far cards beyond). */
export const LEAF_NEAR = {high: 42, medium: 32, low: 22} as const;

function norm(v: V3): V3 {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

function cross(a: V3, b: V3): V3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function mix3(a: V3, b: V3, k: number): V3 {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function scale(c: RGB, k: number): RGB {
    return [c[0] * k, c[1] * k, c[2] * k];
}

/** The plant's kind for its size: tall plants mostly paddles, low ones mostly fronds, the smallest straps. */
export function leafKindOf(size: number, seed: number): LeafKind {
    const r = rng(seed * 7 + 3)();
    if (size < 0.6) return r < 0.7 ? "strap" : "frond";
    if (size >= 1.0) return r < 0.6 ? "paddle" : "frond";
    return r < 0.6 ? "frond" : "paddle";
}

/**
 * A crown of `leaves` leaves at `base` (the top of the stem), each about `size` long, in `colour`; `kind` from
 * `leafKindOf` unless given. Its triangles in `sink`; the count drawn near (for the measure).
 */
export function broadLeaves(sink: LeafSink, base: V3, size: number, colour: RGB, seed: number, leaves: number, kind: LeafKind = leafKindOf(size, seed)): number {
    const r = rng(seed);
    const from = sink.near.triangles;
    const torn = kind === "paddle" && size >= 1.4 && r() < 0.45;
    for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * Math.PI * 2 + r() * 0.5;
        const len = size * (0.7 + r() * 0.5);
        // (The inner leaves stand up, the outer arch out and down: by a draw, not by the index, so no ring is regular.)
        const young = r();
        const k = 0.72 + r() * 0.3;
        let c = scale(colour, k);
        // An old leaf now and then, yellowing.
        if (r() < 0.1) c = mix3(c, [c[0] * 1.6 + 0.05, c[1] * 1.15 + 0.03, c[2] * 0.6], 0.55) as RGB;
        leaf(sink, base, a, len, young, c, kind, torn && r() < 0.5, r);
    }
    return sink.near.triangles - from;
}

/**
 * One leaf: its spine a curve from the crown out along azimuth `a` (`young`: 1 upright, 0 arching low), the blade
 * across it in its kind's outline. Drawn in full and as its far card.
 */
function leaf(sink: LeafSink, base: V3, a: number, len: number, young: number, colour: RGB, kind: LeafKind, torn: boolean, r: () => number) {
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    const out: V3 = [ux, 0, uz];
    const up: V3 = [0, 1, 0];
    const rise = kind === "frond" ? 0.32 + young * 0.3 : 0.42 + young * 0.35;
    const reach = kind === "strap" ? 0.55 + (1 - young) * 0.35 : 0.72 + (1 - young) * 0.25;
    const end = kind === "frond" ? -0.05 + young * 0.35 : 0.0 + young * 0.45;
    // The spine: a quadratic curve (crown, its shoulder, its tip), and its tangent.
    const p0: V3 = [base[0] + ux * 0.03, base[1] + 0.03, base[2] + uz * 0.03];
    const p1: V3 = [base[0] + ux * len * reach * 0.42, base[1] + len * rise, base[2] + uz * len * reach * 0.42];
    const p2: V3 = [base[0] + ux * len * reach, base[1] + len * end, base[2] + uz * len * reach];
    const spine = (t: number): V3 => {
        const s = 1 - t;
        return [s * s * p0[0] + 2 * s * t * p1[0] + t * t * p2[0], s * s * p0[1] + 2 * s * t * p1[1] + t * t * p2[1], s * s * p0[2] + 2 * s * t * p1[2] + t * t * p2[2]];
    };
    const tangent = (t: number): V3 => norm([2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), 2 * (1 - t) * (p1[2] - p0[2]) + 2 * t * (p2[2] - p1[2])]);
    // The blade's across direction: level, rolled a little about the spine (a leaf is never quite flat to the sky).
    const roll = (r() - 0.5) * 0.7;
    const side: V3 = norm([-uz * Math.cos(roll), Math.sin(roll), ux * Math.cos(roll)]);
    // The blade's face at t (up), and a foliage normal: the face turned up and out from the plant's heart.
    const faceAt = (t: number): V3 => {
        const n = norm(cross(side, tangent(t)));
        return n[1] < 0 ? [-n[0], -n[1], -n[2]] : n;
    };
    const foliage = (n: V3, across: number): V3 => {
        // (`across`: -1..1 over the blade; a folded half's face leans away from the midrib.)
        const tilt: V3 = [n[0] - side[0] * across * 0.35, n[1] - side[1] * across * 0.35, n[2] - side[2] * across * 0.35];
        return norm([tilt[0] * 0.75 + out[0] * 0.2, tilt[1] * 0.75 + up[1] * 0.3, tilt[2] * 0.75 + out[2] * 0.2]);
    };
    // Colour along the leaf: dark at its foot (in the crown's shade), its midrib paler, its edges a little darker.
    const shadeAt = (t: number, across: number): RGB => {
        const foot = 0.5 + 0.5 * Math.min(1, t / 0.5);
        const rib = across === 0 ? 1.05 : 0.93;
        return scale(colour, foot * rib);
    };
    const near = sink.near;
    const sway = (t: number) => Math.min(t * len, 7.5);
    const tri = (pa: V3, pb: V3, pc: V3, na: V3, nb: V3, nc: V3, ca: RGB, cb: RGB, cc: RGB, ta: number, tb: number, tc: number) => near.triTagged(pa, pb, pc, na, nb, nc, ca, cb, cc, ta, tb, tc);

    if (kind === "frond") {
        // Leaflets down both sides: each one triangle, its foot on the rachis, its tip out, forward and drooping.
        const pairs = 8;
        const width = len * 0.17;
        for (let k = 0; k < pairs; k++) {
            const s = (k + 0.5) / pairs;
            const t = 0.12 + s * 0.86;
            const dt = (0.86 / pairs) * 0.5;
            const pl = width * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * s)), 0.8) * (1 - 0.45 * s) * (0.85 + r() * 0.3);
            const n = faceAt(t);
            for (const sgn of [-1, 1]) {
                const a0 = spine(t - dt);
                const a1 = spine(t + dt * 0.9);
                const ta = spine(Math.min(1, t + dt * 1.6));
                const tip: V3 = [ta[0] + side[0] * sgn * pl - n[0] * pl * 0.22, ta[1] + side[1] * sgn * pl - n[1] * pl * 0.22 - pl * 0.12, ta[2] + side[2] * sgn * pl - n[2] * pl * 0.22];
                const nf = foliage(n, sgn * 0.6);
                const ct = shadeAt(t, sgn);
                // (Wound so the face's up side is the front: the back is drawn too, its normal not flipped.)
                if (sgn > 0) tri(a0, a1, tip, nf, nf, nf, shadeAt(t, 0), shadeAt(t, 0), ct, sway(t - dt), sway(t + dt), sway(t + dt) + pl + EDGE);
                else tri(a0, tip, a1, nf, nf, nf, shadeAt(t, 0), ct, shadeAt(t, 0), sway(t - dt), sway(t + dt) + pl + EDGE, sway(t + dt));
            }
        }
        far(sink, spine, faceAt, foliage, shadeAt, sway, side, width * 0.55);
        return;
    }

    // A paddle or a strap: the blade's outline over its length (u: 0 at the blade's foot, 1 at its tip).
    const stalk = kind === "paddle" ? 0.22 + r() * 0.12 : 0;
    const width = kind === "paddle" ? len * (0.13 + r() * 0.09) : len * (0.06 + r() * 0.03);
    const fold = kind === "paddle" ? 0.12 : 0.22;
    const outline = (u: number) => (kind === "strap" ? Math.pow(Math.sin(Math.PI * u), 0.5) * (1 - 0.3 * u) : Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.75));
    const us = kind === "strap" ? [0, 0.3, 0.62, 1] : [0, 0.15, 0.33, 0.52, 0.7, 0.86, 1];
    const ts = us.map((u) => stalk + (1 - stalk) * u);
    if (stalk > 0) {
        // The stalk: a thin strip up to the blade.
        const n = faceAt(stalk * 0.5);
        const w = Math.max(0.008, width * 0.07);
        const a0 = spine(0);
        const a1 = spine(stalk);
        const nf = foliage(n, 0);
        const cs = shadeAt(0.1, 0);
        const l0: V3 = [a0[0] - side[0] * w, a0[1] - side[1] * w, a0[2] - side[2] * w];
        const r0: V3 = [a0[0] + side[0] * w, a0[1] + side[1] * w, a0[2] + side[2] * w];
        const l1: V3 = [a1[0] - side[0] * w, a1[1] - side[1] * w, a1[2] - side[2] * w];
        const r1: V3 = [a1[0] + side[0] * w, a1[1] + side[1] * w, a1[2] + side[2] * w];
        tri(l0, r1, r0, nf, nf, nf, cs, cs, cs, 0, sway(stalk), 0);
        tri(l0, l1, r1, nf, nf, nf, cs, cs, cs, 0, sway(stalk), sway(stalk));
    }
    // The blade's edge points at t on one side (sgn), folded up off the midrib, a torn one pulled apart at its tears.
    const edge = (t: number, u: number, sgn: number, shift = 0): V3 => {
        const tt = Math.min(1, Math.max(stalk, t + shift));
        const m = spine(tt);
        const n = faceAt(tt);
        const w = width * outline(Math.min(1, Math.max(0, u + shift / Math.max(1e-3, 1 - stalk))));
        const droop = shift !== 0 ? w * 0.12 : 0;
        return [m[0] + side[0] * sgn * w + n[0] * w * fold, m[1] + side[1] * sgn * w + n[1] * w * fold - droop, m[2] + side[2] * sgn * w + n[2] * w * fold];
    };
    const tornSide = torn ? (r() < 0.5 ? -1 : 1) : 0;
    for (let i = 0; i + 1 < ts.length; i++) {
        const t0 = ts[i];
        const t1 = ts[i + 1];
        const m0 = spine(t0);
        const m1 = spine(t1);
        const n0 = faceAt(t0);
        const n1 = faceAt(t1);
        for (const sgn of [-1, 1]) {
            // (A tear: this side's segment ends drawn short of each inner boundary, so a wedge opens to the midrib.)
            const tear = sgn === tornSide ? 0.018 : 0;
            const e0 = edge(t0, us[i], sgn, i > 0 ? tear : 0);
            const e1 = edge(t1, us[i + 1], sgn, i + 2 < ts.length ? -tear : 0);
            const nm0 = foliage(n0, 0);
            const nm1 = foliage(n1, 0);
            const ne0 = foliage(n0, sgn);
            const ne1 = foliage(n1, sgn);
            const cm0 = shadeAt(t0, 0);
            const cm1 = shadeAt(t1, 0);
            const ce0 = shadeAt(t0, sgn);
            const ce1 = shadeAt(t1, sgn);
            const first = i === 0;
            const last = i + 2 === ts.length;
            // (The blade's foot and tip come to a point: one triangle there; never a degenerate one.)
            if (sgn > 0) {
                if (!first) tri(m0, m1, e0, nm0, nm1, ne0, cm0, cm1, ce0, sway(t0), sway(t1), sway(t0) + EDGE);
                if (!first && !last) tri(e0, m1, e1, ne0, nm1, ne1, ce0, cm1, ce1, sway(t0) + EDGE, sway(t1), sway(t1) + EDGE);
                if (first && !last) tri(m0, m1, e1, nm0, nm1, ne1, cm0, cm1, ce1, sway(t0), sway(t1), sway(t1) + EDGE);
            } else {
                if (!first) tri(m0, e0, m1, nm0, ne0, nm1, cm0, ce0, cm1, sway(t0), sway(t0) + EDGE, sway(t1));
                if (!first && !last) tri(e0, e1, m1, ne0, ne1, nm1, ce0, ce1, cm1, sway(t0) + EDGE, sway(t1) + EDGE, sway(t1));
                if (first && !last) tri(m0, e1, m1, nm0, ne1, nm1, cm0, ce1, cm1, sway(t0), sway(t1) + EDGE, sway(t1));
            }
        }
    }
    far(sink, spine, faceAt, foliage, shadeAt, sway, side, width * 0.75, stalk);
}

/** A leaf's far card: two triangles from its foot to its tip, as wide as its blade at the shoulder. */
function far(sink: LeafSink, spine: (t: number) => V3, faceAt: (t: number) => V3, foliage: (n: V3, across: number) => V3, shadeAt: (t: number, across: number) => RGB, sway: (t: number) => number, side: V3, w: number, from = 0) {
    const t = from + (1 - from) * 0.45;
    const a = spine(from);
    const m = spine(t);
    const b = spine(1);
    const n = foliage(faceAt(t), 0);
    const left: V3 = [m[0] - side[0] * w, m[1] - side[1] * w, m[2] - side[2] * w];
    const right: V3 = [m[0] + side[0] * w, m[1] + side[1] * w, m[2] + side[2] * w];
    const c0 = shadeAt(from + 0.1, 0);
    const c1 = shadeAt(t, 1);
    const c2 = shadeAt(1, 0);
    sink.far.triTagged(a, right, left, n, n, n, c0, c1, c1, sway(from), sway(t) + EDGE, sway(t) + EDGE);
    sink.far.triTagged(left, right, b, n, n, n, c1, c1, c2, sway(t) + EDGE, sway(t) + EDGE, sway(1));
}
