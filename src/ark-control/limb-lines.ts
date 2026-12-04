/**
 * PC-FEEL (the owner, 2026-12-05: a climber up in a tree, S or Down: "walk back along the branch to the trunk, then
 * down"). A tree's drawn places (`trees.ts`: its leaves', branches' and bark's attach points) are where a climber may be
 * up in it, each within `PLACE_REACH` of it; between a limb's places and its trunk the cells knew only the trunk's own
 * climb, under the crown. On the v3 wild island, of the 6,117 drawn branch places a metre or more out from their trunk,
 * 2,773 (45 %) have their limb's way in to the trunk over that ceiling somewhere (3.5 m over it, median; p90 17.6 m):
 * the server refused a climber along the limb there, and the way down from the branch dropped it straight down through
 * the air to the ceiling first.
 *
 * Here: each branch place's limb in to its trunk, the line from the place to where the limb leaves the bark, down by the
 * limb's rise (`limb-rise.ts`, the wild's climbs' own rule), and the highest such line within `LIMB_REACH_M` of a point
 * across: the cells' climb ceiling there (`terrain.ts` cellAtPoint), page and server alike. Built once per pair of the
 * island's places and solids, lazily. A felled tree's limbs go with its places (`TreeIndex.standing`).
 */

import type {SolidIndex, Solid} from "@/ark-control/solids";
import type {TreeIndex} from "@/ark-control/trees";
import {limbRise} from "@/ark-control/limb-rise";

/** A body along a limb is within this of its line across (m): a limb's half-width and a climber's reach round it. */
export const LIMB_REACH_M = 0.35;
/** Limbs this short or shorter (m, from the place to the bark) are within the place's own reach of the trunk. */
const MIN_OUT_M = 0.5;
/** The bark it comes in to is this far under its trunk's drawn top at most (m: `crown-descent.ts`'s hold on it there). */
const TOP_UNDER_M = 0.05;
const BUCKET = 2;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

type Trunk = Extract<Solid, {shape: "circle"}>;
/** A limb's line: from its place (a) in to the bark (b), each end's height. */
type Limb = {host: string; ax: number; az: number; ay: number; bx: number; bz: number; by: number; dx: number; dz: number; l2: number};

/** A trunk's axis and radius at height h (its lean and taper, lane SURFACES' cone: `crown-descent.ts` axisAt). */
function axisAt(t: Trunk, h: number): {x: number; z: number; r: number} {
    const c = t.cone;
    return {x: c ? t.x + c.lx * (h - c.y) : t.x, z: c ? t.z + c.lz * (h - c.y) : t.z, r: Math.max(c ? t.r + c.taper * (h - c.y) : t.r, 0.02)};
}

export class LimbLines {
    private readonly buckets = new Map<number, Limb[]>();
    readonly count: number;

    constructor(trees: TreeIndex, solids: SolidIndex) {
        const trunks = new Map<string, Trunk>();
        for (const s of solids.list) if (s.kind === "trunk" && s.shape === "circle") trunks.set(s.id, s);
        let count = 0;
        for (const p of trees.list) {
            if (p.tag !== "branch") continue;
            const t = trunks.get(`trunk:${p.host}`);
            if (!t) continue;
            const a = axisAt(t, Math.min(p.y, t.y1));
            const l = Math.hypot(p.x - a.x, p.z - a.z);
            const out = l - a.r;
            if (out <= MIN_OUT_M) continue;
            const ox = (p.x - a.x) / l;
            const oz = (p.z - a.z) / l;
            // (In to the bark no higher than the trunk's drawn top: a limb leaving it in the crown over that, in to its top.)
            const by = Math.min(Math.max(p.y - limbRise(p, ox, oz) * out, t.y0 + 0.4), t.y1 - TOP_UNDER_M, p.y);
            const b = axisAt(t, by);
            const limb = {host: p.host, ax: p.x, az: p.z, ay: p.y, bx: b.x + ox * b.r, bz: b.z + oz * b.r, by, dx: 0, dz: 0, l2: 0};
            limb.dx = limb.bx - limb.ax;
            limb.dz = limb.bz - limb.az;
            limb.l2 = limb.dx * limb.dx + limb.dz * limb.dz;
            count++;
            const r = LIMB_REACH_M;
            for (let i = Math.floor((Math.min(limb.ax, limb.bx) - r) / BUCKET); i <= Math.floor((Math.max(limb.ax, limb.bx) + r) / BUCKET); i++) {
                for (let j = Math.floor((Math.min(limb.az, limb.bz) - r) / BUCKET); j <= Math.floor((Math.max(limb.az, limb.bz) + r) / BUCKET); j++) {
                    const k = key(i, j);
                    const at = this.buckets.get(k);
                    if (at) at.push(limb);
                    else this.buckets.set(k, [limb]);
                }
            }
        }
        this.count = count;
    }

    /** The highest limb's line within `LIMB_REACH_M` of (x, z) across (m), or -Infinity: none. */
    top(x: number, z: number, trees: TreeIndex): number {
        const at = this.buckets.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET)));
        if (!at) return -Infinity;
        let top = -Infinity;
        for (const s of at) {
            const k = s.l2 > 1e-9 ? Math.min(Math.max(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2, 0), 1) : 0;
            const px = s.ax + s.dx * k - x;
            const pz = s.az + s.dz * k - z;
            if (px * px + pz * pz > LIMB_REACH_M * LIMB_REACH_M) continue;
            const y = s.ay + (s.by - s.ay) * k;
            if (y > top && trees.standing(s.host)) top = y;
        }
        return top;
    }
}

const built = new WeakMap<TreeIndex, WeakMap<SolidIndex, LimbLines>>();

/** The island's limb lines for its places and solids (built on first ask). */
export function limbLinesOf(trees: TreeIndex, solids: SolidIndex): LimbLines {
    let bySolids = built.get(trees);
    if (!bySolids) built.set(trees, (bySolids = new WeakMap()));
    let lines = bySolids.get(solids);
    if (!lines) bySolids.set(solids, (lines = new LimbLines(trees, solids)));
    return lines;
}
