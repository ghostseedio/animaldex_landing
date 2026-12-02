/**
 * WORLD-ART: the cold country's plant and ice kit (the owner, 2026-12-02: "i asked for a whole snow biome"), procedural
 * like the jungle's (`art/jungle-plants.ts`'s builder): each kind one small vertex-coloured geometry, drawn instanced
 * (`art/snow-render.ts`). Sized at scale 1 as the real thing's middle size.
 *
 * - moss: a cushion (Silene, moss campion's kind), a lumpy low dome, olive with rust where it is drying;
 * - lichen: a crust on the ground and stones, a flat ragged rosette, pale grey-green or orange;
 * - shrub: a dwarf willow or birch, knee-high, a tangle of twigs and small leaves turning red;
 * - cotton: cotton grass, a tuft of thin blades with white heads;
 * - krummholz: a conifer the wind keeps down, a dense dark mat a metre high leaning away from the wind (−z, the
 *   north, as the island's cold wind comes from: its trailing flag downwind), a few dead grey spars sticking out;
 * - floe: an ice floe, a ragged flat slab, white on top, its sides glacier blue, most of it under the water line
 *   (drawn from y −0.5 up to 0.12, the water at 0);
 * - snowcap: a snow pillow for a boulder's top (a flattened dome, its edge thinning to nothing).
 *
 * Pure (fixed seeds). Triangles at scale 1: `snowTriangles()`.
 */

import {BufferGeometry, Color} from "three";
import {blade, Builder, hash, tube, type V3} from "@/ark-scene/islands/wild/art/jungle-plants";

export const SNOW_PLANT_KINDS = ["moss", "lichen", "shrub", "cotton", "krummholz", "tussock", "heather"] as const;
export type SnowPlantKind = (typeof SNOW_PLANT_KINDS)[number];

const C = (hex: string) => new Color(hex);

/** A lumpy dome: rings of `rings` × `sides`, radius r, height h, each vertex pushed by a seeded lump. */
function dome(b: Builder, centre: V3, r: number, h: number, sides: number, rings: number, seed: number, colour: (t: number, k: number) => Color, lump = 0.18, bend = 0): void {
    const at = (ring: number, k: number): V3 => {
        const t = ring / rings;
        const a = (k / sides) * Math.PI * 2;
        const bump = 1 + lump * (hash(seed * 17 + ((k % sides) + 1) * 3.1 + ring * 7.7) - 0.5) * 2;
        const rr = r * Math.sin((t * Math.PI) / 2 + Math.PI / 2) * bump;
        return [centre[0] + Math.cos(a) * rr, centre[1] + h * Math.sin((t * Math.PI) / 2) * (ring === rings ? 1 : bump), centre[2] + Math.sin(a) * rr];
    };
    for (let ring = 0; ring < rings; ring++) {
        for (let k = 0; k < sides; k++) {
            const p00 = at(ring, k);
            const p01 = at(ring, k + 1);
            const p10 = ring + 1 === rings ? ([centre[0], centre[1] + h, centre[2]] as V3) : at(ring + 1, k);
            const p11 = ring + 1 === rings ? p10 : at(ring + 1, k + 1);
            const c0 = colour(ring / rings, k);
            const c1 = colour((ring + 1) / rings, k);
            b.tri(p00, p10, p01, c0, c1, c0, bend, bend, bend);
            if (ring + 1 < rings) b.tri(p01, p10, p11, c0, c1, c1, bend, bend, bend);
        }
    }
}

function moss(): BufferGeometry {
    const b = new Builder();
    const olive = C("#5f6b2e");
    const green = C("#73833a");
    const rust = C("#8a4a2a");
    // (Two or three cushions grown together.)
    for (let i = 0; i < 3; i++) {
        const a = i * 2.3;
        const d = i ? 0.16 : 0;
        const r = i ? 0.17 : 0.24;
        dome(b, [Math.cos(a) * d, -0.02, Math.sin(a) * d], r, r * 0.55, 9, 3, i + 1, (t, k) => (hash(i * 40 + k) < 0.22 ? rust : olive.clone().lerp(green, t)), 0.22);
    }
    return b.geometry();
}

function lichen(): BufferGeometry {
    const b = new Builder();
    const grey = C("#a9b39a");
    const orange = C("#c27a2c");
    const dark = C("#59604d");
    const sides = 14;
    // A flat ragged rosette, lobes by a seeded radius, 2 cm proud of the ground; an orange crust on one in three.
    for (let n = 0; n < 2; n++) {
        const cx = n ? 0.32 : 0;
        const cz = n ? -0.1 : 0;
        const base = n ? orange : grey;
        const centre: V3 = [cx, 0.02, cz];
        for (let k = 0; k < sides; k++) {
            const a0 = (k / sides) * Math.PI * 2;
            const a1 = ((k + 1) / sides) * Math.PI * 2;
            const r0 = (n ? 0.18 : 0.34) * (0.6 + 0.5 * hash(n * 50 + k));
            const r1 = (n ? 0.18 : 0.34) * (0.6 + 0.5 * hash(n * 50 + ((k + 1) % sides)));
            b.tri(centre, [cx + Math.cos(a1) * r1, 0.005, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r0, 0.005, cz + Math.sin(a0) * r0], base, dark, base, 0, 0, 0);
        }
    }
    return b.geometry();
}

function shrub(): BufferGeometry {
    const b = new Builder();
    const bark = C("#4a3426");
    const leafA = C("#7a3b22");
    const leafB = C("#8f7a2e");
    const leafC = C("#4f5f2a");
    for (let s = 0; s < 7; s++) {
        const a = s * 0.9 + hash(s) * 0.6;
        const lean = 0.25 + 0.25 * hash(s + 9);
        const len = 0.38 + 0.18 * hash(s + 19);
        const top: V3 = [Math.cos(a) * len * lean * 1.6, len, Math.sin(a) * len * lean * 1.6];
        tube(b, [0, 0, 0], top, 0.014, 0.006, 3, bark, 0, 0.6);
        // A few small leaves along the twig's top half.
        for (let l = 0; l < 3; l++) {
            const t = 0.5 + 0.22 * l;
            const at: V3 = [top[0] * t, top[1] * t, top[2] * t];
            const c = [leafA, leafB, leafC][Math.floor(hash(s * 5 + l) * 3)];
            blade(b, at, a + (l - 1) * 1.4, 0.3, 0.09, 0.035, 0.01, (u) => Math.sin(Math.PI * Math.min(u + 0.05, 1)), {base: c, tip: c, rib: c}, 2, 0.6);
        }
    }
    return b.geometry();
}

function cotton(): BufferGeometry {
    const b = new Builder();
    const blades = C("#8c8a4a");
    const tipC = C("#b8a86a");
    const white = C("#f4f2ea");
    for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + hash(i) * 0.5;
        blade(b, [0, 0, 0], a, 1.15 + 0.25 * hash(i + 3), 0.32 + 0.1 * hash(i + 5), 0.012, 0.05, (t) => 1 - t, {base: blades, tip: tipC, rib: blades}, 3, 0);
    }
    // Three stalks with white heads: a stalk and a small tuft of four upward triangles.
    for (let h = 0; h < 3; h++) {
        const a = h * 2.1 + 0.4;
        const top: V3 = [Math.cos(a) * 0.06, 0.42 + 0.06 * h, Math.sin(a) * 0.06];
        tube(b, [0, 0, 0], top, 0.004, 0.003, 3, blades, 0, 1);
        for (let k = 0; k < 4; k++) {
            const ak = (k / 4) * Math.PI * 2;
            const r = 0.028;
            b.tri([top[0] + Math.cos(ak) * r, top[1], top[2] + Math.sin(ak) * r], [top[0], top[1] + 0.05, top[2]], [top[0] + Math.cos(ak + 1.6) * r, top[1] + 0.02, top[2] + Math.sin(ak + 1.6) * r], white, white, white, 1, 1, 1);
        }
    }
    return b.geometry();
}

function krummholz(): BufferGeometry {
    const b = new Builder();
    const dark = C("#1f3326");
    const mid = C("#2c4630");
    const snowy = C("#c9d3d6");
    const spar = C("#8e8b83");
    // The mat: a few flattened lumpy domes along the wind (+z, downwind), lower toward its tail.
    for (let i = 0; i < 4; i++) {
        const z = i * 0.45;
        const r = 0.8 - 0.12 * i;
        dome(b, [0.15 * (hash(i + 70) - 0.5), 0, z], r, (0.95 - 0.18 * i) * 0.9, 10, 3, i + 20, (t, k) => (t > 0.66 && hash(i * 13 + k) < 0.4 ? snowy : dark.clone().lerp(mid, hash(k + i * 7))), 0.3, 0.2);
    }
    // The flag: one taller stem at the windward end, its few branches all downwind.
    tube(b, [0, 0, -0.1], [0, 1.6, 0.15], 0.06, 0.02, 4, spar, 0, 0.5);
    for (let k = 0; k < 3; k++) {
        const y = 1.05 + 0.18 * k;
        blade(b, [0, y, 0.05 + 0.03 * k], Math.PI / 2 + (hash(k + 90) - 0.5) * 0.6, -0.1, 0.55 - 0.1 * k, 0.12, 0.05, (t) => 1 - t * 0.8, {base: dark, tip: mid, rib: dark}, 3, 0.5);
    }
    // Dead spars, bleached, poking out of the mat.
    for (let k = 0; k < 2; k++) tube(b, [0.3 - 0.6 * k, 0.4, 0.3 + 0.4 * k], [0.55 - 1.1 * k, 1.05, 0.15 + 0.6 * k], 0.025, 0.01, 3, spar, 0, 0.3, 0.85);
    return b.geometry();
}

/** A tussock: a dense clump of fine arching grass, straw and olive, a hand's span to knee-high. */
function tussock(): BufferGeometry {
    const b = new Builder();
    const straw = C("#a99a5e");
    const olive = C("#6f7136");
    const pale = C("#cdbf8a");
    for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + hash(i + 400) * 0.4;
        const c = hash(i + 410) < 0.5 ? straw : olive;
        blade(b, [Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], a, 0.9 + 0.35 * hash(i + 420), 0.38 + 0.12 * hash(i + 430), 0.02, 0.12, (t) => 1 - t, {base: olive, tip: pale, rib: c}, 3, 0);
    }
    dome(b, [0, -0.02, 0], 0.13, 0.12, 7, 2, 401, () => olive, 0.2);
    return b.geometry();
}

/** Heather and crowberry: a low lumpy mat, purple-brown with dark green, a little bloom. */
function heather(): BufferGeometry {
    const b = new Builder();
    const purple = C("#6e3f5a");
    const brown = C("#5a4430");
    const green = C("#3c4a2a");
    const bloom = C("#a46b9a");
    for (let i = 0; i < 4; i++) {
        const a = i * 1.9;
        const d = i ? 0.22 : 0;
        dome(b, [Math.cos(a) * d, -0.02, Math.sin(a) * d], i ? 0.2 : 0.28, i ? 0.13 : 0.17, 9, 2, i + 500, (t, k) => {
            const u = hash(i * 31 + k * 1.7 + t * 5);
            return u < 0.15 ? bloom : u < 0.5 ? purple : u < 0.75 ? brown : green;
        }, 0.35);
    }
    return b.geometry();
}

export function snowPlantGeometry(kind: SnowPlantKind): BufferGeometry {
    switch (kind) {
        case "tussock":
            return tussock();
        case "heather":
            return heather();
        case "moss":
            return moss();
        case "lichen":
            return lichen();
        case "shrub":
            return shrub();
        case "cotton":
            return cotton();
        case "krummholz":
            return krummholz();
    }
}

/** How many floe shapes there are (`floeGeometry(variant)`). */
export const FLOE_VARIANTS = 6;

/**
 * An ice floe, radius about 1 at scale 1: a rounded-angular outline (corners seeded, some edges broken straight, some
 * rounded), a snow top lying unevenly on it with a band of bare blue-white ice at its edge, and a pale blue skirt
 * going down under the water to y −0.6 (the water at 0, the top at 0.1–0.16). Variant 0 and 1 are pancakes: round,
 * their rims pushed up by bumping into each other.
 */
export function floeGeometry(variant: number): BufferGeometry {
    const b = new Builder();
    const pancake = variant < 2;
    const n = pancake ? 14 : 11 + (variant % 3);
    const snow = C("#f3f6f8");
    const crust = C("#dfe9ef");
    const edgeIce = C("#bcd7e3");
    const deep = C("#5fa7c2");
    const skirtTop = C("#a9d6e4");
    const radius: number[] = [];
    for (let k = 0; k < n; k++) {
        const r = pancake ? 0.92 + 0.1 * hash(variant * 13 + k) : 0.55 + 0.5 * hash(variant * 17 + k * 1.3);
        radius.push(r);
    }
    // (Smoothed once round the ring: rounded-angular, not a star.)
    const rr = radius.map((r, k) => (pancake ? r : 0.5 * r + 0.25 * (radius[(k + n - 1) % n] + radius[(k + 1) % n])));
    const at = (k: number, scale: number, y: number): V3 => {
        const a = (k / n) * Math.PI * 2 + (pancake ? 0 : (hash(variant * 5 + k) - 0.5) * 0.35);
        const r = rr[k % n] * scale;
        return [Math.cos(a) * r, y, Math.sin(a) * r * (pancake ? 1 : 0.75 + 0.25 * hash(variant + 9))];
    };
    const top = pancake ? 0.1 : 0.12 + 0.04 * hash(variant + 3);
    const centre: V3 = [0, top + 0.05, 0];
    for (let k = 0; k < n; k++) {
        const j = k + 1;
        // The snow top (its edge uneven: each corner's snow line at its own share of the radius).
        const sk = 0.72 + 0.18 * hash(variant * 7 + k);
        const sj = 0.72 + 0.18 * hash(variant * 7 + (j % n));
        b.tri(centre, at(j, sj, top + 0.04), at(k, sk, top + 0.04), snow, crust, crust, 0, 0, 0);
        // The bare ice band (a pancake's rim raised).
        const rim = pancake ? top + 0.06 : top;
        b.tri(at(k, sk, top + 0.04), at(j, sj, top + 0.04), at(j, 1, rim), crust, crust, edgeIce, 0, 0, 0);
        b.tri(at(k, sk, top + 0.04), at(j, 1, rim), at(k, 1, rim), crust, edgeIce, edgeIce, 0, 0, 0);
        // The skirt, a little wider under the water.
        b.tri(at(k, 1, rim), at(j, 1, rim), at(j, 1.06, -0.6), skirtTop, skirtTop, deep, 0, 0, 0);
        b.tri(at(k, 1, rim), at(j, 1.06, -0.6), at(k, 1.06, -0.6), skirtTop, deep, deep, 0, 0, 0);
    }
    return b.geometry();
}

/**
 * A wind drift: a long mound of snow, 1 long (+z, downwind) at scale 1, 0.4 wide and 0.18 high, its head blunt into the
 * wind, its tail thinning away; white on its windward back, blue in the lee.
 */
export function driftGeometry(): BufferGeometry {
    const b = new Builder();
    const white = C("#f4f7f9");
    const lee = C("#dde7f0");
    const ROWS = 8;
    const SIDES = 8;
    const at = (row: number, k: number): V3 => {
        const t = row / ROWS;
        // (Blunt head at t 0, long tail to t 1.)
        const w = 0.2 * Math.sin(Math.PI * Math.min(Math.pow(t, 0.55) * 1.0, 1)) + 0.0001;
        const h = 0.18 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 0.8);
        const a = (k / SIDES) * Math.PI;
        return [Math.cos(a) * w, Math.sin(a) * h - 0.04, t - 0.3];
    };
    for (let row = 0; row < ROWS; row++) {
        for (let k = 0; k < SIDES; k++) {
            const t = row / ROWS;
            const c0 = white.clone().lerp(lee, Math.min(t * 1.2, 1) * 0.7);
            const c1 = white.clone().lerp(lee, Math.min((t + 1 / ROWS) * 1.2, 1) * 0.7);
            b.tri(at(row, k), at(row + 1, k), at(row, k + 1), c0, c1, c0, 0, 0, 0);
            b.tri(at(row, k + 1), at(row + 1, k), at(row + 1, k + 1), c0, c1, c1, 0, 0, 0);
        }
    }
    return b.geometry();
}

/**
 * A cornice: the lip of snow the wind builds out over a lee edge, 1 long (x) at scale 1, curling 0.7 out over +z from
 * its foot on the crest, 0.35 thick; white on top, blue-shadowed under its curl.
 */
export function corniceGeometry(): BufferGeometry {
    const b = new Builder();
    const white = C("#f5f8fa");
    const under = C("#9fb9d3");
    const STEPS = 6;
    const SEG = 6;
    // The profile (z, y) from the windward foot over the crest and out to the curled tip, and back under.
    const top: Array<[number, number]> = [];
    for (let s = 0; s <= STEPS; s++) {
        const t = s / STEPS;
        top.push([-0.4 + 1.1 * t, 0.05 + 0.3 * Math.sin(Math.PI * Math.min(t * 0.8, 1)) - 0.25 * Math.pow(Math.max(t - 0.7, 0) / 0.3, 2)]);
    }
    const bottom = top.map(([z, y], s) => [Math.min(z, 0.05 + 0.5 * (s / STEPS)), y - 0.12 - 0.25 * (s / STEPS) * (1 - s / STEPS)] as [number, number]);
    for (let g = 0; g < SEG; g++) {
        const x0 = -0.5 + g / SEG;
        const x1 = x0 + 1 / SEG;
        const wob = (x: number) => 0.06 * Math.sin(x * 9 + 1.3);
        for (let s = 0; s < STEPS; s++) {
            const [za, ya] = top[s];
            const [zb, yb] = top[s + 1];
            b.tri([x0, ya, za + wob(x0)], [x1, ya, za + wob(x1)], [x0, yb, zb + wob(x0)], white, white, white, 0, 0, 0);
            b.tri([x1, ya, za + wob(x1)], [x1, yb, zb + wob(x1)], [x0, yb, zb + wob(x0)], white, white, white, 0, 0, 0);
            const [ua, va] = bottom[s];
            const [ub, vb] = bottom[s + 1];
            b.tri([x0, va, ua + wob(x0)], [x0, vb, ub + wob(x0)], [x1, va, ua + wob(x1)], under, under, under, 0, 0, 0);
            b.tri([x1, va, ua + wob(x1)], [x0, vb, ub + wob(x0)], [x1, vb, ub + wob(x1)], under, under, under, 0, 0, 0);
        }
        // The tip's face, joining the curl's top and underside.
        const [zt, yt] = top[STEPS];
        const [zu, yu] = bottom[STEPS];
        b.tri([x0, yt, zt + wob(x0)], [x1, yt, zt + wob(x1)], [x0, yu, zu + wob(x0)], white, white, under, 0, 0, 0);
        b.tri([x1, yt, zt + wob(x1)], [x1, yu, zu + wob(x1)], [x0, yu, zu + wob(x0)], white, under, under, 0, 0, 0);
    }
    return b.geometry();
}

/** A snow pillow for a boulder's top: radius 1 at scale 1, 0.28 high, its rim thinning to nothing. */
export function snowcapGeometry(): BufferGeometry {
    const b = new Builder();
    const snow = C("#f1f5f8");
    const blue = C("#cfdce6");
    dome(b, [0, 0, 0], 1, 0.28, 12, 3, 99, (t) => blue.clone().lerp(snow, t), 0.12);
    return b.geometry();
}

/** Triangles a kind draws at scale 1. */
export function snowTriangles(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const kind of SNOW_PLANT_KINDS) out[kind] = snowPlantGeometry(kind).getAttribute("position").count / 3;
    out.floe = floeGeometry(2).getAttribute("position").count / 3;
    out.snowcap = snowcapGeometry().getAttribute("position").count / 3;
    return out;
}
