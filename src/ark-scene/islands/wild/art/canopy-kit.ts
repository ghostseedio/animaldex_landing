/**
 * WORLD-ART: the jungle's canopy and trunks, the coordinator's second pass (2026-12-02: "from the air there's almost no
 * change … the understorey is still sparse"). What a rainforest looks like from above and at a trunk's foot, drawn over
 * WORLD-WILD's trees (their seeding, their colliders) as art:
 *
 * - crowns: a "cauliflower" of lumpy domes on each broadleaf tree's crown, in the canopy's mixed greens (yellow-green,
 *   blue-green, dark), a few in flower; the kapoks a wide flat umbrella standing over the rest;
 * - fillers: the sub-canopy between the crowns (a thin pole and a crown), so the roof closes and the floor is not seen
 *   from the air, the treefall gaps (`wildJungle().gaps`) and the water left open;
 * - moss sleeves up the trunks, buttress fins at the big trees' feet;
 * - a leafy strip, a metre of vine with its leaves, for the hanging vines.
 *
 * Geometry at scale 1, vertex-coloured (an instance colour multiplies it); placements pure (the jungle's own list and
 * fixed seeds), v3 only.
 */

import {BufferGeometry, Color} from "three";
import manifest from "@/ark-scene/assets-manifest.json";
import {blade, Builder, hash, tube, type V3} from "@/ark-scene/islands/wild/art/jungle-plants";
import {jungleTrees, wildJungle} from "@/ark-scene/islands/wild/jungle";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";
// (REPLAY-FAST: the real ground, the replay page's patch or none (`world-patch.ts`): a replay with jungle in its frame keeps
// the whole jungle, whose art is drawn tree by tree with caps over the whole band, so it reads the whole band's ground.)
import {realWildGround as sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf} from "@/ark-scene/islands/wild/habitat";

type Asset = {height: number; crown_radius?: number; trunk_radius?: number};
const ASSETS = (manifest as unknown as {assets: Record<string, Asset>}).assets;

const C = (hex: string) => new Color(hex);

/**
 * A lumpy dome: `rings` rings of `sides` corners, radius r, height h, each corner pushed by a seeded lump; closed
 * underneath by a darker disc (seen from the floor, a crown's underside).
 */
export function dome(b: Builder, centre: V3, r: number, h: number, sides: number, rings: number, seed: number, colour: (t: number, k: number) => Color, lump = 0.18, bend = 0, under?: Color): void {
    const at = (ring: number, k: number): V3 => {
        const t = ring / rings;
        const a = (k / sides) * Math.PI * 2;
        const bump = 1 + lump * (hash(seed * 17 + ((k % sides) + 1) * 3.1 + ring * 7.7) - 0.5) * 2;
        const rr = r * Math.cos((t * Math.PI) / 2) * bump;
        return [centre[0] + Math.cos(a) * rr, centre[1] + h * Math.sin((t * Math.PI) / 2) * (ring === rings ? 1 : bump), centre[2] + Math.sin(a) * rr];
    };
    const apex: V3 = [centre[0], centre[1] + h, centre[2]];
    for (let ring = 0; ring < rings; ring++) {
        for (let k = 0; k < sides; k++) {
            const p00 = at(ring, k);
            const p01 = at(ring, k + 1);
            const last = ring + 1 === rings;
            const p10 = last ? apex : at(ring + 1, k);
            const p11 = last ? apex : at(ring + 1, k + 1);
            const c0 = colour(ring / rings, k);
            const c1 = colour((ring + 1) / rings, k);
            b.tri(p00, p10, p01, c0, c1, c0, bend, bend, bend);
            if (!last) b.tri(p01, p10, p11, c0, c1, c1, bend, bend, bend);
        }
    }
    if (under) {
        const mid: V3 = [centre[0], centre[1] + h * 0.15, centre[2]];
        for (let k = 0; k < sides; k++) b.tri(mid, at(0, k), at(0, k + 1), under, under, under, bend, bend, bend);
    }
}

/**
 * A broadleaf crown, radius 1 and about 0.75 high at scale 1 (its foot at y 0): a central dome and `lobes` round it,
 * lit on top, darker down its sides, its underside dark. `sides` 9 near, 6 for the far tier.
 */
export function crownGeometry(lobes: number, sides: number): BufferGeometry {
    const b = new Builder();
    const top = C("#d8e6c4");
    const side = C("#8fa678");
    const under = C("#3a4a30");
    const shade = (t: number, k: number) => side.clone().lerp(top, Math.min(t * 1.3, 1)).multiplyScalar(0.92 + 0.16 * hash(k * 3.3));
    dome(b, [0, 0.12, 0], 0.62, 0.62, sides, 3, 1, shade, 0.22, 0, under);
    for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * Math.PI * 2 + 0.4 * hash(i + 3);
        const d = 0.5 + 0.12 * hash(i + 11);
        const r = 0.38 + 0.12 * hash(i + 19);
        dome(b, [Math.cos(a) * d, -0.05 + 0.15 * hash(i + 23), Math.sin(a) * d], r, r * 0.95, sides, 2, i + 5, shade, 0.25, 0, under);
    }
    return b.geometry();
}

/** A kapok's crown: a wide flat umbrella of lobes, radius 1 and 0.4 high at scale 1. */
export function umbrellaGeometry(sides: number): BufferGeometry {
    const b = new Builder();
    const top = C("#d4e2bc");
    const side = C("#8a9e70");
    const under = C("#34442c");
    const shade = (t: number, k: number) => side.clone().lerp(top, Math.min(t * 1.4, 1)).multiplyScalar(0.92 + 0.16 * hash(k * 5.1));
    dome(b, [0, 0, 0], 0.7, 0.32, sides, 3, 7, shade, 0.2, 0, under);
    for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3 * hash(i + 31);
        dome(b, [Math.cos(a) * 0.72, -0.06 + 0.08 * hash(i + 37), Math.sin(a) * 0.72], 0.34, 0.24, sides, 2, i + 40, shade, 0.25, 0, under);
    }
    return b.geometry();
}

/**
 * A moss sleeve: an open lumpy tube hugging a trunk, radius 1.07 at its foot to 0.86 at its top (a trunk's taper),
 * 1 high, its top edge ragged; bright moss at the foot going patchy upward.
 */
export function mossSleeveGeometry(): BufferGeometry {
    const b = new Builder();
    const sides = 10;
    const rows = 4;
    const moss = C("#4c6b23");
    const pale = C("#6f8a35");
    const at = (row: number, k: number): V3 => {
        const t = row / rows;
        const a = (k / sides) * Math.PI * 2;
        const ragged = row === rows ? 1 - 0.35 * hash(k * 7.1) : 1;
        const r = (1.07 - 0.21 * t) * (1 + 0.05 * (hash(k * 3.7 + row * 11) - 0.5));
        return [Math.cos(a) * r, t * ragged, Math.sin(a) * r];
    };
    for (let row = 0; row < rows; row++) {
        for (let k = 0; k < sides; k++) {
            // (Patchy higher up: a quad left out by a die, more of them toward the top.)
            if (row > 0 && hash(k * 13 + row * 5) < 0.18 * row) continue;
            const c = moss.clone().lerp(pale, hash(k + row * 9));
            b.tri(at(row, k), at(row + 1, k), at(row, k + 1), c, c, c, 0, 0, 0);
            b.tri(at(row, k + 1), at(row + 1, k), at(row + 1, k + 1), c, c, c, 0, 0, 0);
        }
    }
    return b.geometry();
}

/** How many fins a buttressed foot is drawn with (`jungle-render.ts`), its walkers' surfaces and its colliders. */
export const BUTTRESS_FINS = 5;

/** The buttress fins' shapes (radius-1 trunk, scale 1): each one's way out (dx, dz), how far out along the ground and how high up the trunk it runs, and half its thickness. */
export function buttressFins(fins: number): Array<{dx: number; dz: number; from: number; out: number; up: number; w: number}> {
    return Array.from({length: fins}, (_, f) => {
        const a = (f / fins) * Math.PI * 2 + 0.5 * hash(f + 51);
        return {dx: Math.cos(a), dz: Math.sin(a), from: 0.9, out: 3.2 + 1.6 * hash(f + 53), up: 4.5 + 2.5 * hash(f + 57), w: 0.16};
    });
}

/**
 * Buttress roots: `fins` thin plank fins round a trunk of radius 1 at scale 1, each running 4 out along the ground and
 * 6 up the trunk, its edge a concave sweep; the bark's pale grey. `capped` (the walkers' solid fins, lane SURFACES,
 * `collide/rock-surfaces.ts`; never drawn): each fin's two sides closed along its edge, so it is solid between them.
 */
export function buttressGeometry(fins: number, capped = false): BufferGeometry {
    const b = new Builder();
    const bark = C("#a39b8b");
    const dark = C("#6f685c");
    const steps = 6;
    for (const {dx, dz, out, up, w} of buttressFins(fins)) {
        const px = -dz * w;
        const pz = dx * w;
        // The edge: from (out, 0) along the ground to (0.9, up) on the trunk, sagging inward (concave).
        const edge = (t: number): [number, number] => {
            const r = 0.9 + (out - 0.9) * (1 - t);
            const y = up * t * t * 0.55 + up * 0.45 * t;
            return [r, Math.min(y, up)];
        };
        for (let s = 0; s < steps; s++) {
            const [r0, y0] = edge(s / steps);
            const [r1, y1] = edge((s + 1) / steps);
            const c = s % 2 ? bark : bark.clone().lerp(dark, 0.25);
            // Each side of the fin: the strip from the trunk (r 0.9) out to the edge, ground to the edge's height.
            for (const side of [1, -1]) {
                const o0: V3 = [0.9 * dx + side * px, y0, 0.9 * dz + side * pz];
                const o1: V3 = [0.9 * dx + side * px, y1, 0.9 * dz + side * pz];
                const e0: V3 = [r0 * dx + side * px * (1 - s / steps), y0, r0 * dz + side * pz * (1 - s / steps)];
                const e1: V3 = [r1 * dx + side * px * (1 - (s + 1) / steps), y1, r1 * dz + side * pz * (1 - (s + 1) / steps)];
                const g0: V3 = [r0 * dx + side * px, -0.3, r0 * dz + side * pz];
                if (capped && side > 0) {
                    // (The edge's two sides, from this step to the next, closed by a strip facing up.)
                    const f0: V3 = [r0 * dx - px * (1 - s / steps), y0, r0 * dz - pz * (1 - s / steps)];
                    const f1: V3 = [r1 * dx - px * (1 - (s + 1) / steps), y1, r1 * dz - pz * (1 - (s + 1) / steps)];
                    const up = (a: V3, b2: V3, c2: V3) => (b2[2] - a[2]) * (c2[0] - a[0]) - (b2[0] - a[0]) * (c2[2] - a[2]) > 0;
                    if (up(e0, e1, f1)) b.tri(e0, e1, f1, c, c, c, 0, 0, 0);
                    else b.tri(e0, f1, e1, c, c, c, 0, 0, 0);
                    if (up(e0, f1, f0)) b.tri(e0, f1, f0, c, c, c, 0, 0, 0);
                    else b.tri(e0, f0, f1, c, c, c, 0, 0, 0);
                }
                if (s === 0) b.tri([0.9 * dx + side * px, -0.3, 0.9 * dz + side * pz], g0, o0, dark, dark, c, 0, 0, 0);
                if (side > 0) {
                    b.tri(o0, e0, o1, c, c, c, 0, 0, 0);
                    b.tri(o1, e0, e1, c, c, c, 0, 0, 0);
                    if (s === 0) b.tri(o0, g0, e0, c, dark, c, 0, 0, 0);
                } else {
                    b.tri(o0, o1, e0, c, c, c, 0, 0, 0);
                    b.tri(o1, e1, e0, c, c, c, 0, 0, 0);
                    if (s === 0) b.tri(o0, e0, g0, c, c, dark, 0, 0, 0);
                }
            }
        }
    }
    return b.geometry();
}

/** A metre of hanging vine with its leaves (along −y from 0 to −1): the curtains' strands are drawn as these, stacked. */
export function vineLeavesGeometry(): BufferGeometry {
    const b = new Builder();
    const stem = C("#5a5432");
    // LOOK (12-05, the coordinator: "retone the lime vine triangles"): heart-shaped leaves (a philodendron's, a
    // pothos's) on short stalks, alternate down the vine, in a forest green with a paler midrib; four a metre, three
    // segments each (the same triangles as the six two-segment lime diamonds they were, at this mesh's 7000 instances).
    const base = C("#24491f");
    const tip = C("#3b6a2c");
    const rib = C("#6a8f48");
    const heart = (t: number) => (t < 0.22 ? 0.6 + 1.8 * t : Math.pow(Math.max(1 - (t - 0.22) / 0.78, 0), 0.8)) * 0.95;
    tube(b, [0, 0, 0], [0.02, -1, 0], 0.03, 0.028, 3, stem, 0.6, 1);
    for (let i = 0; i < 4; i++) {
        const y = -0.08 - 0.24 * i;
        blade(b, [0, y, 0], i * Math.PI + 0.6 * hash(i + 61), -0.55 - 0.2 * hash(i + 63), 0.34 + 0.12 * hash(i + 67), 0.14, 0.1, heart, {base, tip, rib}, 3, 0.7);
    }
    return b.geometry();
}

/**
 * A strangler fig's roots round a host trunk of radius 1 and height 1 at scale (r, h, r): six roots spiralling down
 * from its crown to the ground, crossing and fusing (a lattice), thickening and flaring out at the foot.
 */
export function stranglerGeometry(): BufferGeometry {
    const b = new Builder();
    const root = C("#7b725f");
    const dark = C("#5a5244");
    const ROOTS = 6;
    const STEPS = 14;
    for (let n = 0; n < ROOTS; n++) {
        const a0 = (n / ROOTS) * Math.PI * 2;
        const turn = (n % 2 ? 1 : -1) * (0.9 + 0.4 * hash(n + 81));
        let prev: V3 | null = null;
        for (let s = 0; s <= STEPS; s++) {
            const t = s / STEPS;
            const y = 1 - t;
            const a = a0 + turn * t * Math.PI;
            // (Out from the bark a little, flaring at the foot.)
            const r = 1.06 + 0.9 * Math.pow(Math.max(t - 0.82, 0) / 0.18, 2);
            const p: V3 = [Math.cos(a) * r, y - (s === STEPS ? 0.02 : 0), Math.sin(a) * r];
            if (prev) tube(b, prev, p, 0.07 + 0.08 * t, 0.07 + 0.08 * t, 4, s % 2 ? root : dark, 0, 0, 0.8);
            prev = p;
        }
    }
    // Cross ties where the roots fuse: short hoops round the trunk at a few heights.
    for (let k = 1; k <= 3; k++) {
        const y = 0.2 + 0.22 * k;
        let prev: V3 | null = null;
        for (let s = 0; s <= 12; s++) {
            const a = (s / 12) * Math.PI * 2 + k;
            const p: V3 = [Math.cos(a) * 1.05, y + 0.03 * Math.sin(a * 3), Math.sin(a) * 1.05];
            if (prev) tube(b, prev, p, 0.05, 0.05, 3, root, 0, 0, 0.8);
            prev = p;
        }
    }
    return b.geometry();
}

// MARK: - Placements

export type CrownPlacement = {x: number; y: number; z: number; rx: number; ry: number; yaw: number; colour: number; umbrella: boolean};
export type TrunkFoot = {x: number; y: number; z: number; r: number; moss: number; buttress: boolean; yaw: number};
export type FillerPlacement = {x: number; y: number; z: number; foot: number; r: number; colour: number; yaw: number};

/** The canopy's greens (sRGB hex), most of them, and the flowering crowns' colours, few. */
export const CANOPY_GREENS = [0x3f6b24, 0x335f22, 0x4f7a26, 0x5e8a2a, 0x2c5a3c, 0x2f6446, 0x24481c, 0x46702e, 0x6b8d33] as const;
export const CANOPY_FLOWERS = [0xd6a92c, 0xc0507e, 0x9466b8, 0xe07a3a] as const;

const pick = (seed: number): number => {
    const u = hash(seed * 1.37 + 4.1);
    if (u < 0.035) return CANOPY_FLOWERS[Math.floor(hash(seed + 9.9) * CANOPY_FLOWERS.length)];
    return CANOPY_GREENS[Math.floor(hash(seed * 2.11 + 3.3) * CANOPY_GREENS.length)];
};

let crowns: CrownPlacement[] | null = null;
let feet: TrunkFoot[] | null = null;
let fillers: FillerPlacement[] | null = null;

/** The crowns over the broadleaf jungle trees (not the palms), v3 only. */
export function jungleCrowns(): CrownPlacement[] {
    if (crowns) return crowns;
    if (!wildV3()) return [];
    const out: CrownPlacement[] = [];
    jungleTrees().forEach((t, j) => {
        if (t.kind === "palm") return;
        const a = ASSETS[t.asset ?? ""];
        if (!a) return;
        const top = t.y + a.height * t.scale;
        const cr = (a.crown_radius ?? 8) * t.scale;
        const umbrella = (t.asset ?? "").startsWith("kapok");
        // (The crown's mass sits a little under the tree's top; a kapok's umbrella on its top, over the canopy.)
        out.push(umbrella
            ? {x: t.x, y: top - 0.15 * cr, z: t.z, rx: cr * 1.0, ry: cr * 0.75, yaw: t.rotation ?? 0, colour: pick(j), umbrella}
            : {x: t.x, y: top - 0.6 * cr, z: t.z, rx: cr * 0.95, ry: cr * 0.78, yaw: (t.rotation ?? 0) + j, colour: pick(j), umbrella});
    });
    return (crowns = out);
}

/** Every broadleaf jungle tree's foot: its trunk's radius, how high its moss climbs, whether it stands on buttresses. */
export function jungleFeet(): TrunkFoot[] {
    if (feet) return feet;
    if (!wildV3()) return [];
    const out: TrunkFoot[] = [];
    jungleTrees().forEach((t, j) => {
        if (t.kind === "palm") return;
        const a = ASSETS[t.asset ?? ""];
        if (!a) return;
        const r = (a.trunk_radius ?? 0.5) * t.scale;
        const big = (t.asset ?? "").startsWith("kapok") || (t.asset === "emergent-a") || t.scale > 0.52;
        out.push({x: t.x, y: t.y, z: t.z, r, moss: 2 + 5 * hash(j * 0.7 + 1.9), buttress: big && hash(j + 0.31) < 0.85, yaw: hash(j + 4.4) * Math.PI * 2});
    });
    return (feet = out);
}

/**
 * The sub-canopy between the crowns: on a 6 m lattice over the jungle band, wherever no crown covers the point, no
 * treefall gap or water is there and the ground is not steep, a pole and a crown 10–14 m up (its top near the
 * canopy's own), jittered off the lattice.
 */
export function jungleFillers(): FillerPlacement[] {
    if (fillers) return fillers;
    if (!wildV3()) return [];
    const out: FillerPlacement[] = [];
    const list = jungleCrowns();
    const cells = new Map<string, CrownPlacement[]>();
    for (const c of list) {
        const key = `${Math.floor(c.x / 16)},${Math.floor(c.z / 16)}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(c);
    }
    const gaps = wildJungle().gaps;
    const trees = jungleTrees();
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const t of trees) {
        x0 = Math.min(x0, t.x);
        x1 = Math.max(x1, t.x);
        z0 = Math.min(z0, t.z);
        z1 = Math.max(z1, t.z);
    }
    const STEP = 6;
    for (let i = Math.floor(x0 / STEP); i <= Math.ceil(x1 / STEP); i++) {
        for (let k = Math.floor(z0 / STEP); k <= Math.ceil(z1 / STEP); k++) {
            const x = (i + 0.2 + 0.6 * hash(i * 13.1 + k * 7.3)) * STEP;
            const z = (k + 0.2 + 0.6 * hash(i * 5.7 + k * 11.9)) * STEP;
            let covered = false;
            for (let a = Math.floor(x / 16) - 1; a <= Math.floor(x / 16) + 1 && !covered; a++) {
                for (let c = Math.floor(z / 16) - 1; c <= Math.floor(z / 16) + 1 && !covered; c++) {
                    for (const crown of cells.get(`${a},${c}`) ?? []) if (Math.hypot(x - crown.x, z - crown.z) < crown.rx * 0.85 + 1.5) covered = true;
                }
            }
            if (covered) continue;
            if (gaps.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 4)) continue;
            const s = sampleWildGround(x, z);
            if (habitatBandOf(s, x, z) !== "jungle" || s.height < 0.6 || s.fresh > 0.2 || s.riverHit.d < s.riverHit.width + 3) continue;
            // (Not on steep ground: the pole would stand off the slope's low side.)
            const e = 1.5;
            const slope = Math.max(Math.abs(sampleWildGround(x + e, z).height - sampleWildGround(x - e, z).height), Math.abs(sampleWildGround(x, z + e).height - sampleWildGround(x, z - e).height)) / (2 * e);
            if (slope > 0.6) continue;
            const r = 3.8 + 1.6 * hash(i * 3.3 + k * 1.7);
            out.push({x, y: s.height + 10 + 4 * hash(i * 1.9 + k * 4.1), z, foot: s.height, r, colour: pick(i * 977 + k * 31), yaw: hash(i + k * 0.37) * Math.PI * 2});
        }
    }
    return (fillers = out);
}

onWildLayout(() => {
    crowns = null;
    feet = null;
    fillers = null;
});
