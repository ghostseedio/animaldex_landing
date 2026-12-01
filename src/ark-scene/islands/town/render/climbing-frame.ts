/**
 * ZOO-GRAPHICS pass 2 (the coordinator, 2026-12-01, on milestone 6: "still square dark posts with thin lines; it reads as
 * the same frame"; the owner: "climbing frames for the lemurs"): the primate house's climbing frames as zoos build them
 * for apes and lemurs.
 *
 * - **Peeled poles**, not barked ones: round, a little crooked (no two alike), pale weathered wood with its grain and
 *   checks (the sawn kind on a round member), the top cut with a chamfer showing end grain, each foot in a galvanised
 *   steel shoe bolted through.
 * - **Beams** of peeled logs, carried at each post in a **steel joint**: a collar band round the post under the beam, flitch
 *   plates either side of the beam's end, nuts on through-bolts.
 * - **Thick laid rope** (three strands twisted: `surface-detail.ts` rope, on a smooth tube swept along its catenary):
 *   swinging ropes with stopper knots, one with a tyre; the rope bridges; the lashings.
 * - **Cargo nets** of knotted cord: a climbing net sloping from each deck's back edge up to the high beam, and on the first
 *   deck one down to the ground in front (staked; a footprint and a collider where it is low).
 * - **Natural branches** lashed in across each span (bark, crooked, a stub or two) instead of a straight diagonal.
 * - A **fire-hose hammock**: strips of hose woven over and under, a rope border, slung by its corners (`hoseHammock`).
 *
 * Unchanged: every post's foot, top and collider; the beams' line (`plot.climbs`, where the residents climb and swing).
 */

import {hashText, rng, type Pt} from "@/ark-scene/islands/town/geom";
import {Geo, SAWN_SURFACE, BARK_SURFACE, tone, woodTag, type Frame, type V3} from "@/ark-scene/islands/town/render/kit";
import {DETAIL_SURFACE} from "@/ark-scene/islands/town/render/surface-detail";
import {deck, HABITAT_HEADROOM, Plot, roundTimber, sagAt} from "@/ark-scene/islands/town/render/zoo-habitat";

type RGB = [number, number, number];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = (a: V3): V3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Peeled poles' woods, weathered: honey to silver-tan (robinia, larch). */
const PEELED = ["#b39572", "#a88b68", "#bb9f7c", "#a4876a", "#ad9475"];
const STEEL: RGB = tone("#8f9597");
const ROPE: RGB = tone("#b39a6c");
const CORD: RGB = tone("#a08a62");
const BARK: RGB = tone("#5a4634");
const END: RGB = tone("#c4a77e");
const TYRE: RGB = tone("#26262a");
/** Old fire hoses: mostly red, some cream and yellow lengths among them. */
const HOSES = ["#b03a26", "#b8462e", "#a83226", "#c9b98f", "#b8462e", "#c4a23c", "#a83a2a"];

/** A triangle wound to face the way its normals do (a face seen from behind is lit as its back). */
function outTri(geo: Geo, a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, colour: RGB) {
    const n = cross(sub(b, a), sub(c, a));
    if (dot(n, add(add(na, nb), nc)) >= 0) geo.triShaded(a, b, c, na, nb, nc, colour, colour, colour);
    else geo.triShaded(a, c, b, na, nc, nb, colour, colour, colour);
}

/** A unit vector square to `u` (level where it can be). */
function across(u: V3): V3 {
    const s: V3 = [-u[2], 0, u[0]];
    return Math.hypot(s[0], s[2]) < 1e-4 ? [1, 0, 0] : norm(s);
}

/**
 * A smooth tube swept along `path` (parallel-transported rings, so it never twists at a bend), its radius at each point
 * `radius(i)`, `sides` faces round, shaded smooth. `surface` per segment: timber kinds get their grain along each segment.
 * Caps: end grain on a cut end.
 */
export function tube(geo: Geo, path: V3[], radius: (i: number) => number, colour: RGB, surface: number, sides = 8, caps: [boolean, boolean] = [false, false], end: RGB = colour) {
    if (path.length < 2) return;
    const before = geo.surface;
    const tangents = path.map((_, i) => norm(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)])));
    let side = across(tangents[0]);
    const rings: Array<{p: V3[]; n: V3[]}> = [];
    for (let i = 0; i < path.length; i++) {
        const t = tangents[i];
        // (Carry the side round the bend: square to the new tangent, as near the last as it can be.)
        side = norm(sub(side, mul(t, dot(side, t))));
        const up = cross(t, side);
        const r = radius(i);
        const n: V3[] = [];
        const p: V3[] = [];
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const d = add(mul(side, Math.cos(a)), mul(up, Math.sin(a)));
            n.push(d);
            p.push(add(path[i], mul(d, r)));
        }
        rings.push({p, n});
    }
    const wood = surface === SAWN_SURFACE || surface === BARK_SURFACE;
    for (let i = 1; i < path.length; i++) {
        const d = sub(path[i], path[i - 1]);
        geo.surface = wood ? woodTag(surface, d[0], d[1], d[2]) : surface;
        const a = rings[i - 1];
        const b = rings[i];
        for (let k = 0; k < sides; k++) {
            const j = (k + 1) % sides;
            outTri(geo, a.p[k], b.p[j], a.p[j], a.n[k], b.n[j], a.n[j], colour);
            outTri(geo, a.p[k], b.p[k], b.p[j], a.n[k], b.n[k], b.n[j], colour);
        }
    }
    const cap = (ring: V3[], centre: V3, n: V3, along: V3) => {
        geo.surface = wood ? woodTag(surface, along[0], along[1], along[2]) : surface;
        for (let k = 0; k < sides; k++) outTri(geo, centre, ring[k], ring[(k + 1) % sides], n, n, n, end);
    };
    if (caps[0]) cap(rings[0].p, path[0], mul(tangents[0], -1), tangents[0]);
    if (caps[1]) cap(rings[path.length - 1].p, path[path.length - 1], tangents[path.length - 1], tangents[path.length - 1]);
    geo.surface = before;
}

/** Points along a rope hanging from `a` to `b` with a sag (a catenary), about every `step` m. */
function hang(a: V3, b: V3, sag: number, step = 0.22): V3[] {
    const n = Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
    return Array.from({length: n + 1}, (_, i) => {
        const t = i / n;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sagAt(t) * sag, a[2] + (b[2] - a[2]) * t] as V3;
    });
}

/** A laid rope (three strands, `surface-detail.ts` rope) from `a` to `b`, sagging `sag`, `r` its radius. */
export function laidRope(geo: Geo, a: V3, b: V3, sag: number, r = 0.022, colour: RGB = ROPE) {
    tube(geo, hang(a, b, sag), () => r, colour, r < 0.015 ? DETAIL_SURFACE.cord : DETAIL_SURFACE.rope, r < 0.015 ? 5 : 8);
}

/** A rope lashing round a member at `p` (its axis `axis`, its radius there `r`): turns of laid rope, a frapping knot. */
function lashing(geo: Geo, p: V3, axis: V3, r: number) {
    for (const k of [-1.5, -0.5, 0.5, 1.5]) {
        const c = add(p, mul(axis, k * 0.034));
        const h = 0.015;
        roundTimber(geo, sub(c, mul(axis, h)), add(c, mul(axis, h)), r + 0.016, r + 0.016, shade(ROPE, k > 0 ? 1 : 0.9), {sides: 10, surface: DETAIL_SURFACE.rope});
    }
}

/**
 * A peeled pole (`pole()`'s lean and top, so the climbs are where they were): its axis bowed a little in two places, round,
 * tapering, its grain and checks along it, its top cut with a chamfer (end grain), its foot in a steel shoe.
 */
function peeledPole(geo: Geo, plot: Plot, lx: number, lz: number, height: number, radius: number, seed: number): {top: V3; foot: V3; at: (y: number) => V3; r: (y: number) => number} {
    const r = rng(seed);
    const foot = plot.p(lx, lz, -0.1);
    const lean = 0.1 + r() * 0.15;
    const a = r() * 6.28;
    const top: V3 = [foot[0] + Math.cos(a) * lean, foot[1] + height, foot[2] + Math.sin(a) * lean];
    // (The bow: two gentle bends, each a few cm off the straight line; nothing at the foot or the top.)
    const b1 = (r() - 0.5) * 0.09;
    const b2 = (r() - 0.5) * 0.07;
    const bowA = r() * 6.28;
    const dir: V3 = [Math.cos(bowA), 0, Math.sin(bowA)];
    const dir2: V3 = [-dir[2], 0, dir[0]];
    const at = (y: number): V3 => {
        const t = Math.min(Math.max((y - foot[1]) / height, 0), 1);
        const base = lerp(foot, top, t);
        const bow = Math.sin(Math.PI * t) * b1;
        const bow2 = Math.sin(Math.PI * 2 * t) * b2;
        return add(base, add(mul(dir, bow), mul(dir2, bow2)));
    };
    const r0 = radius * 1.1;
    const r1 = radius * 0.82;
    const rad = (y: number) => r0 + (r1 - r0) * Math.min(Math.max((y - foot[1]) / height, 0), 1);
    const steps = 8;
    const path = Array.from({length: steps + 1}, (_, i) => at(foot[1] + ((height - 0.03) * i) / steps));
    const colour = tone(PEELED[hashText(`${seed}:wood`) % PEELED.length]);
    tube(geo, path, (i) => rad(foot[1] + ((height - 0.03) * i) / steps), colour, SAWN_SURFACE, 12);
    // The chamfered top: a ring 3 cm under the top, the cut face's rim inset, end grain across it.
    const below = path[path.length - 1];
    tube(geo, [below, top], (i) => (i ? r1 * 0.78 : r1), shade(colour, 1.05), SAWN_SURFACE, 12, [false, true], END);
    // The steel shoe: two plates either side of the foot, a through-bolt's nut on each.
    const g = plot.floorAt(lx, lz);
    const sideA = r() * Math.PI;
    const fr: Frame = {x: foot[0], y: g - 0.04, z: foot[2], rot: sideA};
    geo.as(DETAIL_SURFACE.steel, () => {
        for (const s of [-1, 1]) {
            fr.y = g - 0.04;
            geo.box(fr, s * (r0 + 0.007), 0, 0, 0.012, 0.5, 0.13, STEEL);
            for (const y of [0.14, 0.34]) {
                const c = [foot[0] + Math.cos(sideA) * s * (r0 + 0.013), g - 0.04 + y, foot[2] + Math.sin(sideA) * s * (r0 + 0.013)] as V3;
                const n: V3 = [Math.cos(sideA) * s, 0, Math.sin(sideA) * s];
                roundTimber(geo, c, add(c, mul(n, 0.014)), 0.017, 0.017, shade(STEEL, 0.9), {sides: 6, surface: DETAIL_SURFACE.steel, caps: [false, true]});
            }
        }
    });
    return {top, foot, at, r: rad};
}

/**
 * The steel joint where a beam's end meets a post (`p`: the beam's axis at the post's axis, `along`: level, out along the
 * beam): a collar band round the post under the beam, two flitch plates either side of the beam's end, a nut on each
 * through-bolt.
 */
function steelJoint(geo: Geo, p: V3, along: V3, postR: number, beamR: number) {
    const rot = Math.atan2(-along[0], along[2]);
    const fr: Frame = {x: p[0], y: p[1], z: p[2], rot};
    const side: V3 = [along[2], 0, -along[0]];
    geo.as(DETAIL_SURFACE.steel, () => {
        geo.cylinder({x: p[0], y: p[1] - beamR - 0.11, z: p[2], rot: 0}, 0, 0, 0, postR + 0.014, postR + 0.014, 0.1, STEEL, 12, true);
        for (const s of [-1, 1]) {
            geo.box(fr, s * (beamR + 0.007), -beamR * 0.92, postR + 0.1, 0.012, beamR * 1.84, 0.36, STEEL);
            for (const z of [postR + 0.02, postR + 0.2]) {
                const c = add(add(p, mul(along, z)), mul(side, -s * (beamR + 0.013)));
                const out = mul(side, -s);
                roundTimber(geo, c, add(c, mul(out, 0.015)), 0.018, 0.018, shade(STEEL, 0.88), {sides: 6, surface: DETAIL_SURFACE.steel, caps: [false, true]});
            }
        }
    });
}

/**
 * A natural branch lashed in from `a` to `b`: barked, crooked (three bends), tapering, a broken-off stub or two, the
 * lashings at both ends.
 */
function lashedBranch(geo: Geo, a: V3, b: V3, r0: number, r: () => number) {
    const u = norm(sub(b, a));
    const s = across(u);
    const v = cross(u, s);
    const n = 6;
    const wob = [0, (r() - 0.5) * 0.3, (r() - 0.5) * 0.4, (r() - 0.5) * 0.34, (r() - 0.5) * 0.2, (r() - 0.5) * 0.08, 0];
    const wob2 = [0, (r() - 0.5) * 0.2, (r() - 0.5) * 0.24, (r() - 0.5) * 0.2, (r() - 0.5) * 0.08, 0, 0];
    const path = Array.from({length: n + 1}, (_, i) => add(lerp(a, b, i / n), add(mul(s, wob[i]), mul(v, wob2[i]))));
    tube(geo, path, (i) => r0 * (1 - 0.35 * (i / n)), BARK, BARK_SURFACE, 9, [true, true], tone("#9a7c56"));
    // Stubs: a side branch sawn off short.
    for (let k = 0; k < 2; k++) {
        const i = 2 + k * 2;
        const dirS = norm(add(mul(s, r() < 0.5 ? -1 : 1), add(mul(u, 0.6), mul(v, (r() - 0.5) * 0.8))));
        roundTimber(geo, path[i], add(path[i], mul(dirS, 0.18 + r() * 0.16)), r0 * 0.45, r0 * 0.36, BARK, {sides: 7, caps: [false, true], end: tone("#9a7c56")});
    }
    lashing(geo, lerp(path[0], path[1], 0.35), u, r0);
    lashing(geo, lerp(path[n - 1], path[n], 0.65), u, r0 * 0.68);
}

/** A stopper knot on a hanging rope at `p` (the rope's axis `axis`, its radius `r`): a fat round lump. */
function knot(geo: Geo, p: V3, axis: V3, r: number, big = 1) {
    const h = 0.05 * big;
    const path = [-1, -0.6, 0, 0.6, 1].map((k) => add(p, mul(axis, k * h)));
    const rs = [r, r * 1.9 * big, r * 2.3 * big, r * 1.9 * big, r];
    tube(geo, path, (i) => rs[i], shade(ROPE, 0.94), DETAIL_SURFACE.rope, 8);
}

/**
 * A swinging rope from `top` down `length` m, caught mid-swing (its line curving out a little), stopper knots every 45 cm
 * from its end up; a tyre on its end if asked.
 */
function swingRope(geo: Geo, top: V3, length: number, r: () => number, tyre = false) {
    const a = r() * Math.PI * 2;
    const swing = 0.12 + r() * 0.22;
    const off: V3 = [Math.cos(a) * swing, 0, Math.sin(a) * swing];
    const n = Math.max(5, Math.ceil(length / 0.25));
    const path = Array.from({length: n + 1}, (_, i) => {
        const t = i / n;
        return add([top[0], top[1] - length * t, top[2]], mul(off, t * t));
    });
    tube(geo, path, () => 0.023, ROPE, DETAIL_SURFACE.rope, 8);
    const bottom = path[n];
    const axis = norm(sub(path[n - 1], bottom));
    if (tyre) {
        // A tyre hung on its edge from a rope's end, slack the other way (a tyre swing as keepers hang them).
        const c = sub(bottom, [0, 0.36, 0]);
        const u = norm([Math.cos(a + 1.3), 0, Math.sin(a + 1.3)]);
        const ring = Array.from({length: 17}, (_, i) => {
            const t = (i / 16) * Math.PI * 2;
            return add(c, add(mul(u, Math.cos(t) * 0.32), [0, Math.sin(t) * 0.32, 0]));
        });
        tube(geo, ring, () => 0.085, TYRE, 0, 9);
        return;
    }
    for (let k = 0; k < 3; k++) {
        const t = 1 - (k * 0.45) / length;
        if (t < 0.3) break;
        const i = t * n;
        const p = lerp(path[Math.floor(i)], path[Math.min(Math.floor(i) + 1, n)], i - Math.floor(i));
        knot(geo, p, axis, 0.023, k === 0 ? 1.25 : 1);
    }
}

/**
 * A cargo net of knotted cord over the quad (`p00` → `p10` its top edge, `p01` → `p11` its bottom), cells about `cell` m,
 * hanging slack (`slack`: m it bellies out along `belly` in its middle), a thicker rope round its edge, a knot at each
 * crossing.
 */
function cargoNet(geo: Geo, p00: V3, p10: V3, p01: V3, p11: V3, cell: number, belly: V3, slack: number) {
    const w = Math.hypot(...sub(p10, p00));
    const h = Math.hypot(...sub(p01, p00));
    const nu = Math.max(3, Math.round(w / cell));
    const nv = Math.max(3, Math.round(h / cell));
    const P = (s: number, t: number): V3 => {
        const base = lerp(lerp(p00, p10, s), lerp(p01, p11, s), t);
        const b = Math.sin(Math.PI * s) * Math.sin(Math.PI * t) * slack;
        // (And each row droops a little between its edges: cord under its own weight.)
        return add(add(base, mul(belly, b)), [0, -Math.sin(Math.PI * s) * 0.04, 0]);
    };
    for (let j = 0; j <= nv; j++) {
        const edge = j === 0 || j === nv;
        tube(geo, Array.from({length: nu + 1}, (_, i) => P(i / nu, j / nv)), () => (edge ? 0.02 : 0.011), edge ? ROPE : CORD, edge ? DETAIL_SURFACE.rope : DETAIL_SURFACE.cord, edge ? 7 : 4);
    }
    for (let i = 0; i <= nu; i++) {
        const edge = i === 0 || i === nu;
        tube(geo, Array.from({length: nv + 1}, (_, j) => P(i / nu, j / nv)), () => (edge ? 0.02 : 0.011), edge ? ROPE : CORD, edge ? DETAIL_SURFACE.rope : DETAIL_SURFACE.cord, edge ? 7 : 4);
    }
    // The knots at the inner crossings: a short fat lump along the row.
    for (let j = 1; j < nv; j++) {
        for (let i = 1; i < nu; i++) {
            const p = P(i / nu, j / nv);
            const ax = norm(sub(P((i + 0.5) / nu, j / nv), P((i - 0.5) / nu, j / nv)));
            tube(geo, [sub(p, mul(ax, 0.022)), p, add(p, mul(ax, 0.022))], (k) => (k === 1 ? 0.021 : 0.012), shade(CORD, 0.92), DETAIL_SURFACE.cord, 4);
        }
    }
}

/**
 * A fire-hose hammock (zoos weave them from retired hoses): strips of flat hose woven over and under each other, a rope
 * border, hanging from its four corners to `hangs` (the hammock's corners in order round it), its middle `sag` m low.
 * `centre` its middle before the sag; `u` along its length, `w` × `d`; `rise`: how much higher its far end (along `u`) hangs.
 */
export function hoseHammock(geo: Geo, centre: V3, u: V3, w: number, d: number, sag: number, hangs: [V3, V3, V3, V3], seed: number, rise = 0) {
    const r = rng(seed);
    const v: V3 = [-u[2], 0, u[0]];
    const S = (s: number, t: number, lift = 0): V3 => {
        const drop = sag * (0.55 * sagAt(s) + 0.45 * sagAt(t));
        return add(add(centre, add(mul(u, (s - 0.5) * w), mul(v, (t - 0.5) * d))), [0, lift - drop + (s - 0.5) * rise, 0]);
    };
    const strip = 0.12;
    const nu = Math.max(4, Math.round(w / strip));
    const nv = Math.max(4, Math.round(d / strip));
    const colours = (k: number) => tone(HOSES[(hashText(`${seed}:${k}`) >>> 3) % HOSES.length], 0.92 + r() * 0.14);
    geo.as(DETAIL_SURFACE.hose, () => {
        // Strips along u (one per row across v), then along v; each goes over at one crossing and under at the next.
        const weave = (along: boolean, k: number, n: number, m: number, colour: RGB) => {
            const half = (along ? d / n : w / n) * 0.44;
            const pts: Array<{a: V3; b: V3}> = [];
            for (let i = 0; i <= m * 2; i++) {
                const q = i / (m * 2);
                const c = (k + 0.5) / n;
                // (A row and a column at one crossing go opposite ways: one over, one under.)
                const lift = ((Math.floor(i / 2) + k) % 2 ? 1 : -1) * (along ? 1 : -1) * 0.011 * (i % 2 ? 1 : 0.4);
                const s = along ? q : c;
                const t = along ? c : q;
                const dl = along ? half / d : half / w;
                const a = along ? S(s, t - dl, lift) : S(s - dl, t, lift);
                const b = along ? S(s, t + dl, lift) : S(s + dl, t, lift);
                pts.push({a, b});
            }
            for (let i = 1; i < pts.length; i++) {
                const p = pts[i - 1];
                const q = pts[i];
                const n0 = norm(cross(sub(q.a, p.a), sub(p.b, p.a)));
                const up: V3 = n0[1] < 0 ? mul(n0, -1) : n0;
                outTri(geo, p.a, q.a, q.b, up, up, up, colour);
                outTri(geo, p.a, q.b, p.b, up, up, up, colour);
            }
        };
        for (let k = 0; k < nv; k++) weave(true, k, nv, nu, colours(k));
        for (let k = 0; k < nu; k++) weave(false, k, nu, nv, colours(100 + k));
    });
    // The border rope round it, and a rope from each corner up to its hanging point.
    const rim: V3[] = [];
    const edge = (s0: number, t0: number, s1: number, t1: number) => {
        for (let i = 0; i < 6; i++) rim.push(S(s0 + ((s1 - s0) * i) / 6, t0 + ((t1 - t0) * i) / 6, 0.004));
    };
    edge(0, 0, 1, 0);
    edge(1, 0, 1, 1);
    edge(1, 1, 0, 1);
    edge(0, 1, 0, 0);
    rim.push(rim[0]);
    tube(geo, rim, () => 0.02, ROPE, DETAIL_SURFACE.rope, 7);
    const corners = [S(0, 0), S(1, 0), S(1, 1), S(0, 1)];
    corners.forEach((c, i) => laidRope(geo, c, hangs[i], 0.05, 0.018));
    // Each pair of ropes tied round its post: a lashing where they meet it (the posts stand upright enough).
    for (const [i, j] of [[0, 3], [1, 2]]) lashing(geo, lerp(hangs[i], hangs[j], 0.5), [0, 1, 0], 0.12);
}

/**
 * A climbing frame along a line of posts (local points): each post a peeled pole in a steel shoe, peeled-log beams at
 * two heights between neighbours on steel joints, a lashed branch across each span; on every other span a deck on the
 * low beams with a cargo net up from its back edge to the high beam and swinging ropes (one with a tyre), on the rest a
 * rope bridge under the high beam. Posts that would stand on a resident's spot are dropped; the beams run only between
 * posts that stand. Returns the posts that stand.
 */
export function climbingFrame(geo: Geo, plot: Plot, posts: Pt[], height: number, seed: number): Array<{at: Pt; at3: (y: number) => V3}> {
    const r = rng(seed);
    const R = 0.14;
    const stood = posts.map((q, i) => (plot.take(q.x, q.z, 0.3, "post") ? {at: q, pole: peeledPole(geo, plot, q.x, q.z, height, R, hashText(`${seed}p${i}`))} : null));
    for (const s of stood) if (s) plot.solids.push({kind: "post", shape: "circle", x: s.pole.foot[0], z: s.pole.foot[2], r: R + 0.04, base: s.pole.foot[1], top: s.pole.foot[1] + height});
    const lower = height * 0.55;
    let groundNet = false;
    let tyre = false;
    for (let i = 1; i < stood.length; i++) {
        const a = stood[i - 1];
        const b = stood[i];
        if (!a || !b) continue;
        const ta = a.pole.top;
        const tb = b.pole.top;
        const a1 = a.pole.at(plot.floorAt(a.at.x, a.at.z) + lower);
        const b1 = b.pole.at(plot.floorAt(b.at.x, b.at.z) + lower);
        const a2: V3 = [ta[0], ta[1] - 0.3, ta[2]];
        const b2: V3 = [tb[0], tb[1] - 0.3, tb[2]];
        plot.climbs.push({a: [ta[0], ta[1] - 0.3 - 0.18, ta[2]], b: [tb[0], tb[1] - 0.3 - 0.18, tb[2]], posts: [ta, tb], feet: [plot.p(a.at.x, a.at.z, 0), plot.p(b.at.x, b.at.z, 0)]});
        // The beams: peeled logs, each end in a steel joint.
        const beams: Array<[V3, V3, number]> = [[a1, b1, 0.1], [a2, b2, 0.09]];
        for (const [p, q, br] of beams) {
            const c = tone(PEELED[hashText(`${seed}:${i}:${br}`) % PEELED.length], 0.97);
            roundTimber(geo, p, q, br, br * 0.95, c, {sides: 10, surface: SAWN_SURFACE});
            const along = norm([q[0] - p[0], 0, q[2] - p[2]]);
            steelJoint(geo, p, along, a.pole.r(p[1]), br);
            steelJoint(geo, q, mul(along, -1), b.pole.r(q[1]), br * 0.95);
        }
        // A branch lashed across the span, rising one way or the other.
        if (i % 2) lashedBranch(geo, add(a1, [0, 0.25, 0]), sub(b2, [0, 0.25, 0]), 0.075, r);
        else lashedBranch(geo, add(b1, [0, 0.25, 0]), sub(a2, [0, 0.25, 0]), 0.075, r);
        if (i % 2 === 0) {
            ropeBridge(geo, a2, b2, height, r);
            continue;
        }
        // A deck on the low beams, a hand deep across them.
        const mx = (a.at.x + b.at.x) / 2;
        const mz = (a.at.z + b.at.z) / 2;
        const span = Math.hypot(b.at.x - a.at.x, b.at.z - a.at.z);
        const turn = Math.atan2(-(b.at.z - a.at.z), b.at.x - a.at.x);
        deck(geo, plot, mx, mz, span * 0.9, 1.6, lower + 0.1, turn);
        // Which way across is the hall's open middle (local): the nets lean that way.
        const ux = (b.at.x - a.at.x) / span;
        const uz = (b.at.z - a.at.z) / span;
        let cx = -uz;
        let cz = ux;
        if (cx * -mx + cz * -mz < 0) {
            cx = -cx;
            cz = -cz;
        }
        const out = (lx: number, lz: number, y: number) => plot.p(lx, lz, y);
        const deckY = lower + 0.1 + 0.05;
        // The climbing net: from the high beam down to the deck's back edge.
        const back = -0.72;
        const inset = span * 0.38;
        const e0 = out(mx - ux * inset + cx * back, mz - uz * inset + cz * back, deckY);
        const e1 = out(mx + ux * inset + cx * back, mz + uz * inset + cz * back, deckY);
        const h0 = lerp(a2, b2, 0.5 - inset / span);
        const h1 = lerp(a2, b2, 0.5 + inset / span);
        const lowerTop = (p: V3): V3 => [p[0], p[1] - 0.1, p[2]];
        const bellyW = plot.p(mx + cx * -1, mz + cz * -1, 0);
        const bellyC = plot.p(mx, mz, 0);
        cargoNet(geo, lowerTop(h0), lowerTop(h1), e0, e1, 0.26, norm([bellyW[0] - bellyC[0], 0, bellyW[2] - bellyC[2]]), 0.14);
        // Swinging ropes tied round the deck's front bearer, near each post (clear of the ground net's middle): down to a
        // metre off the floor where no resident's spot is under them, else no lower than the residents' headroom; one (on
        // each frame's first deck) ends in a tyre.
        for (const k of [0.1, 0.9]) {
            const lx = mx + ux * (k - 0.5) * span * 0.9 + cx * 0.86;
            const lz = mz + uz * (k - 0.5) * span * 0.9 + cz * 0.86;
            const top = plot.p(lx, lz, lower + 0.04);
            const floor = top[1] - lower - 0.04;
            const withTyre = !tyre && k > 0.5;
            const clear = plot.free(lx, lz, 0.15, 0);
            const end = floor + (clear ? (withTyre ? 1.25 : 0.7 + r() * 0.5) : HABITAT_HEADROOM - 0.2 + r() * 0.4);
            if (top[1] - end < 0.5) continue;
            knot(geo, [top[0], top[1] + 0.04, top[2]], [ux, 0, uz], 0.02, 1.2);
            swingRope(geo, top, top[1] - end, r, withTyre);
            if (withTyre) tyre = true;
        }
        // On the first deck with room in front, a cargo net down from its front edge to the ground, staked (tried at a few
        // reaches: the hall's spots are close together).
        for (const reach of groundNet ? [] : [2.2, 1.8, 1.4]) {
            const half = span * 0.24;
            const gx = mx + cx * (0.8 + reach);
            const gz = mz + cz * (0.8 + reach);
            const lowX = mx + cx * (0.8 + reach * 0.82);
            const lowZ = mz + cz * (0.8 + reach * 0.82);
            if (!plot.take(lowX, lowZ, half * 0.9, "net")) continue;
            groundNet = true;
            const f0 = out(mx - ux * half + cx * 0.8, mz - uz * half + cz * 0.8, deckY - 0.02);
            const f1 = out(mx + ux * half + cx * 0.8, mz + uz * half + cz * 0.8, deckY - 0.02);
            const g0 = out(gx - ux * half, gz - uz * half, 0.04);
            const g1 = out(gx + ux * half, gz + uz * half, 0.04);
            cargoNet(geo, f0, f1, g0, g1, 0.28, [0, -1, 0], 0.18);
            // Its stakes: steel pins, the bottom rope through them.
            for (const g of [g0, g1, lerp(g0, g1, 0.5)]) roundTimber(geo, [g[0], g[1] - 0.06, g[2]], [g[0], g[1] + 0.07, g[2]], 0.02, 0.016, STEEL, {sides: 6, surface: DETAIL_SURFACE.steel, caps: [false, true]});
            // (Its collider where it is low enough to walk into: the band from the stakes in to about 1 m up.)
            const band = reach * 0.33;
            const s0 = out(gx - cx * band * 0.5 - ux * half, gz - cz * band * 0.5 - uz * half, 0);
            const s1 = out(gx - cx * band * 0.5 + ux * half, gz - cz * band * 0.5 + uz * half, 0);
            plot.solids.push({kind: "post", shape: "segment", ax: s0[0], az: s0[2], bx: s1[0], bz: s1[2], r: band * 0.5 + 0.08, base: Math.min(s0[1], s1[1]), top: Math.max(s0[1], s1[1]) + 1.0});
            break;
        }
    }
    // The posts that stand (local foot, and the pole's axis at a height over the floor's datum, world).
    return stood.flatMap((q) => (q ? [{at: q.at, at3: q.pole.at}] : []));
}

/**
 * A rope bridge under a frame's high beam (`a`, `b`: the beam's ends): two hand ropes and two foot ropes sagging as ropes
 * do (laid rope), sawn slats across the foot ropes following their sag, a cord down from the hand rope every 0.5 m,
 * lashed to the beam at each end. Above the residents' headroom (its lowest slat 1.6 m under the beam on the tallest frame).
 */
function ropeBridge(geo: Geo, a: V3, b: V3, height: number, r: () => number) {
    const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (span < 1.5) return;
    const along: V3 = [(b[0] - a[0]) / span, 0, (b[2] - a[2]) / span];
    const acrossV: V3 = [-along[2], 0, along[0]];
    const handSag = 0.25 + span * 0.04;
    const footSag = 0.35 + span * 0.06;
    const footDrop = Math.min(1.0, height * 0.17);
    const off = (p: V3, side: number, w: number, dy: number): V3 => [p[0] + acrossV[0] * side * w, p[1] + dy, p[2] + acrossV[2] * side * w];
    const point = (t: number, side: number, w: number, dy: number, sag: number): V3 => {
        const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sagAt(t) * sag, a[2] + (b[2] - a[2]) * t];
        return off(p, side, w, dy);
    };
    for (const side of [-1, 1]) {
        laidRope(geo, off(a, side, 0.32, -0.05), off(b, side, 0.32, -0.05), handSag, 0.02);
        laidRope(geo, off(a, side, 0.22, -footDrop), off(b, side, 0.22, -footDrop), footSag, 0.024);
    }
    const slats = Math.floor(span / 0.28);
    const sawn = (t: number) => {
        const c = point(t, 0, 0, -footDrop + 0.03, footSag);
        const fr: Frame = {x: c[0], y: c[1], z: c[2], rot: Math.atan2(-along[2], along[0])};
        geo.as(SAWN_SURFACE, () => geo.box(fr, 0, 0, 0, 0.11, 0.03, 0.56 + (r() - 0.5) * 0.04, tone("#8a6c4c", 0.85 + 0.25 * r()), (r() - 0.5) * 0.08));
    };
    for (let k = 1; k < slats; k++) sawn(k / slats);
    const cords = Math.max(2, Math.floor(span / 0.5));
    for (let k = 1; k < cords; k++) {
        const t = k / cords;
        for (const side of [-1, 1]) tube(geo, [point(t, side, 0.32, -0.05, handSag), point(t, side, 0.22, -footDrop, footSag)], () => 0.009, CORD, DETAIL_SURFACE.cord, 5);
    }
}
