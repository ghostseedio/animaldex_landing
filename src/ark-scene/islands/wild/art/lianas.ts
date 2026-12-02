/**
 * WORLD-ART: the jungle's lianas, as data (the owner: lianas and vines looped between the crowns; lane ARBOREAL takes
 * them as travel links, agreed 2026-12-02).
 *
 * A liana is a woody vine slung from one crown to the next: it leaves a hold on one jungle tree (`jungle.ts` holds: a
 * limb's top, a hang point, a branch), sags between and arrives on a hold of a neighbour. ARBOREAL's rules, kept here:
 * both ends 12–25 m over the ground (the canopy band), the span at most 12 m (a clamberer's bridge) and no steeper than
 * 35° end to end, the sag at most 30 % of the span, a girth (diameter) of 6 cm or more, and the whole curve 0.35 m plus
 * the trunk's radius clear of every trunk it does not end on. ARBOREAL reads `lianaLinks()` itself (no new tag in the
 * shared attach list); the scene draws the same curves (`art/jungle-render.ts`), so what a gibbon swings along is the
 * vine you see.
 *
 * `vineCurtains()`: the hanging vines, straight strands from limbs down toward the floor. Look only, not links.
 *
 * v3 only (empty on v2), pure (the jungle's own list and fixed seeds), built once.
 */

import manifest from "@/ark-scene/assets-manifest.json";
import {jungleTrees, type JungleHold} from "@/ark-scene/islands/wild/jungle";
import {treeAttachPoints} from "@/ark-scene/tree-assets";
import type {DecorItem} from "@/ark-scene/decor";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";
import {BAND_RECIPES} from "@/ark-scene/islands/wild/art/jungle-recipe";
import {hostName, hostNames} from "@/ark-scene/host-ids";

type Asset = {height: number; trunk_radius?: number};
const ASSETS = (manifest as unknown as {assets: Record<string, Asset>}).assets;

export type LianaEnd = {treeId: string; holdId: string; x: number; y: number; z: number};
export type LianaLink = {
    id: string;
    from: LianaEnd;
    to: LianaEnd;
    /** The ends' hold ids (ARBOREAL ties the liana to the holds its graph already has). */
    fromId: string;
    toId: string;
    /** The straight distance between its ends (m) and its sag at mid-span (m, under the chord). */
    span: number;
    sag: number;
    /** Its diameter (m). */
    girth: number;
    /** The drawn curve, every ~0.5 m along it, ends included. */
    points: Array<{x: number; y: number; z: number}>;
};

/** ARBOREAL's limits (2026-12-02). */
export const LIANA_RULES = {lowEnd: 7, highEnd: 25, maxSpan: 12, minSpan: 3.5, maxSlopeDeg: 35, maxSagShare: 0.3, minGirth: 0.06, clear: 0.35} as const;

const frac = (v: number) => v - Math.floor(v);
const unit = (a: number, b: number, salt: number) => frac(Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453);

type Trunk = {x: number; z: number; r: number; top: number; host: string};

let cached: LianaLink[] | null = null;
let curtains: Array<{x: number; y: number; z: number; length: number; girth: number; host: string}> | null = null;

/** Every jungle tree's trunk (its radius by the manifest, scaled) and how high it stands, by 8 m cell. */
function trunkGrid(): {near: (x: number, z: number) => Trunk[]; all: Trunk[]} {
    const hosts = hostNames("jungle", jungleTrees());
    const all: Trunk[] = jungleTrees().map((t, j) => {
        const a = ASSETS[t.asset ?? ""] ?? {height: 20};
        return {x: t.x, z: t.z, r: (a.trunk_radius ?? 0.4) * t.scale, top: t.y + a.height * t.scale, host: hosts[j]};
    });
    const cells = new Map<string, Trunk[]>();
    for (const t of all) {
        const key = `${Math.floor(t.x / 8)},${Math.floor(t.z / 8)}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(t);
    }
    return {
        all,
        near: (x, z) => {
            const out: Trunk[] = [];
            for (let i = Math.floor(x / 8) - 1; i <= Math.floor(x / 8) + 1; i++) for (let k = Math.floor(z / 8) - 1; k <= Math.floor(z / 8) + 1; k++) out.push(...(cells.get(`${i},${k}`) ?? []));
            return out;
        }
    };
}

/**
 * One jungle tree's holds, as `jungle.ts` lists them (`jungleHolds`: the same tags, caps, order and ids; a test holds
 * the two equal), read from its own attach points: asking `jungleHoldsNear` tree by tree rebuilt each tree's whole
 * neighbourhood and took 10 s over the jungle.
 */
const HOLD_CAP: Partial<Record<string, number>> = {limb: 10, canopy_hang: 6, branch: 8};
export function treeHolds(j: number): JungleHold[] {
    const item = jungleTrees()[j];
    const host = hostName("jungle", jungleTrees(), j);
    const kept: Record<string, number> = {};
    const out: JungleHold[] = [];
    for (const point of treeAttachPoints(item as DecorItem)) {
        const cap = HOLD_CAP[point.tag];
        if (!cap || (kept[point.tag] = (kept[point.tag] ?? 0) + 1) > cap) continue;
        out.push({...point, id: `${point.tag}:${host}:${point.n}`, host});
    }
    return out;
}

/** A tree's holds in the canopy band (12–25 m over its foot). */
function canopyHolds(j: number, foot: number): JungleHold[] {
    return treeHolds(j).filter((h) => h.position.y - foot >= LIANA_RULES.lowEnd && h.position.y - foot <= LIANA_RULES.highEnd);
}

/** The curve from a to b sagging `sag` at its middle (a parabola, a catenary's shape at these sags), every ~0.5 m. */
function curve(a: {x: number; y: number; z: number}, b: {x: number; y: number; z: number}, sag: number): Array<{x: number; y: number; z: number}> {
    // (Steps no longer than 0.5 m where the curve is steepest, at its ends: the run, and the rise there.)
    const steepest = Math.hypot(Math.hypot(b.x - a.x, b.z - a.z), Math.abs(b.y - a.y) + 4 * sag);
    const n = Math.max(4, Math.ceil(steepest / 0.5));
    const out: Array<{x: number; y: number; z: number}> = [];
    for (let k = 0; k <= n; k++) {
        const t = k / n;
        out.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), z: a.z + (b.z - a.z) * t});
    }
    return out;
}

/** The lianas (v3's jungle; none on v2). */
export function lianaLinks(): LianaLink[] {
    if (cached) return cached;
    if (!wildV3()) return [];
    const trees = jungleTrees();
    const grid = trunkGrid();
    const recipe = BAND_RECIPES.jungle!;
    // (At most the recipe's count a hectare, over the stand's area: each tree is 1/230 of a hectare's canopy.)
    const budget = Math.round((trees.length / recipe.trees.canopy.perHa) * recipe.lianasPerHa);
    const out: LianaLink[] = [];
    const ends = new Map<string, number>();
    const holdsOf = new Map<number, JungleHold[]>();
    const holds = (j: number) => {
        let list = holdsOf.get(j);
        if (!list) holdsOf.set(j, (list = canopyHolds(j, trees[j].y)));
        return list;
    };
    const index = new Map(grid.all.map((t, j) => [t.host, j]));
    for (let i = 0; i < trees.length && out.length < budget; i++) {
        // (About two trees in five carry a liana; each tree ends at most three.)
        if (unit(trees[i].x, trees[i].z, 1) > 0.42 || (ends.get(grid.all[i].host) ?? 0) >= 3) continue;
        const a = holds(i);
        if (!a.length) continue;
        // Its neighbours, nearest first, past i in the list (each pair tried once).
        const next = grid.near(trees[i].x, trees[i].z)
            .map((t) => ({t, j: index.get(t.host)!, d: Math.hypot(t.x - trees[i].x, t.z - trees[i].z)}))
            .filter((n) => n.j > i && n.d > 4 && n.d < LIANA_RULES.maxSpan + 6 && (ends.get(n.t.host) ?? 0) < 3)
            .sort((p, q) => p.d - q.d);
        for (const n of next.slice(0, 3)) {
            const b = holds(n.j);
            let best: {p: JungleHold; q: JungleHold; span: number; score: number} | null = null;
            for (const p of a) {
                for (const q of b) {
                    const dx = q.position.x - p.position.x;
                    const dz = q.position.z - p.position.z;
                    const run = Math.hypot(dx, dz);
                    const span = Math.hypot(run, q.position.y - p.position.y);
                    if (span < LIANA_RULES.minSpan || span > LIANA_RULES.maxSpan) continue;
                    if ((Math.atan2(Math.abs(q.position.y - p.position.y), run) * 180) / Math.PI > LIANA_RULES.maxSlopeDeg) continue;
                    // (Ends that face each other across the gap, the span near 8 m.)
                    const score = Math.abs(span - 8) - 2 * ((p.normal.x * dx + p.normal.z * dz) / (run || 1)) + 2 * ((q.normal.x * dx + q.normal.z * dz) / (run || 1));
                    if (!best || score < best.score) best = {p, q, span, score};
                }
            }
            if (!best) continue;
            const sag = best.span * (0.12 + 0.14 * unit(i, n.j, 2));
            const points = curve(best.p.position, best.q.position, sag);
            // Clear of every trunk it does not end on, below that tree's top.
            const clear = points.every((pt) => grid.near(pt.x, pt.z).every((t) => t.host === best!.p.host || t.host === best!.q.host || pt.y > t.top || Math.hypot(pt.x - t.x, pt.z - t.z) >= t.r + LIANA_RULES.clear));
            if (!clear) continue;
            const end = (h: JungleHold): LianaEnd => ({treeId: h.host, holdId: h.id, x: h.position.x, y: h.position.y, z: h.position.z});
            out.push({id: `liana:${best.p.host}:${best.q.host}`, from: end(best.p), to: end(best.q), fromId: best.p.id, toId: best.q.id, span: best.span, sag, girth: 0.07 + 0.05 * unit(n.j, i, 3), points});
            ends.set(best.p.host, (ends.get(best.p.host) ?? 0) + 1);
            ends.set(best.q.host, (ends.get(best.q.host) ?? 0) + 1);
            if (out.length >= budget || (ends.get(grid.all[i].host) ?? 0) >= 2) break;
        }
    }
    return (cached = out);
}

/**
 * The hanging vines: from one broadleaf tree in two, on its holds higher than 5 m, single strands and curtains (a
 * row of three to six strands a few tens of centimetres apart along one branch), most of the way to the floor.
 */
export function vineCurtains(): Array<{x: number; y: number; z: number; length: number; girth: number; host: string}> {
    if (curtains) return curtains;
    if (!wildV3()) return [];
    const out: Array<{x: number; y: number; z: number; length: number; girth: number; host: string}> = [];
    jungleTrees().forEach((t, j) => {
        if (t.kind === "palm" || unit(t.x, t.z, 7) > 0.5) return;
        const list = treeHolds(j).filter((h) => (h.tag === "canopy_hang" || h.tag === "branch" || h.tag === "limb") && h.position.y - t.y > 5);
        if (!list.length) return;
        const n = Math.min(list.length, 2 + Math.floor(unit(t.z, t.x, 8) * 4));
        for (let k = 0; k < n; k++) {
            const h = list[Math.floor(unit(j, k, 9) * list.length)];
            const over = h.position.y - t.y;
            // (One hold in three a curtain: strands in a row across the branch's run, each its own length.)
            const strands = unit(j, k, 12) < 0.34 ? 3 + Math.floor(unit(k, j, 13) * 4) : 1;
            const ax = Math.cos(unit(j, k, 14) * Math.PI * 2);
            const az = Math.sin(unit(j, k, 14) * Math.PI * 2);
            for (let s = 0; s < strands; s++) {
                const off = (s - (strands - 1) / 2) * (0.25 + 0.2 * unit(j, s, 15));
                const drop = over * (0.7 + 0.27 * unit(j * 7 + s, k, 10));
                out.push({x: h.position.x + ax * off, y: h.position.y, z: h.position.z + az * off, length: drop, girth: 0.025 + 0.02 * unit(k + s, j, 11), host: h.host});
            }
        }
    });
    return (curtains = out);
}

onWildLayout(() => {
    cached = null;
    curtains = null;
});
