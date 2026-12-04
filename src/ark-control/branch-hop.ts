/**
 * PC-FEEL tree descent stage 2 (the owner via coordinator 70, 2026-12-05: "the marmoset leaps branch to branch in the
 * same tree, up, down, across, within the kind's leap reach; and to the trunk; 'no tree near enough' only when truly no
 * branch is in reach"). Up in a tree, pushed on where its wood goes no further, a climber with a canopy range crossed
 * only to another tree (`canopy-range.ts` rangeCrossesFrom never links two holds of one tree but by a climb), so at a
 * limb's end with its own tree's next limb a metre off it said "No tree near enough" and stopped.
 *
 * Here: a hop to a drawn place of its own tree (a branch's top or its trunk's bark, `trees.ts`), the way it is pushed,
 * within its kind's reach in a tree: its canopy way's body lengths per gap (`canopy-ways.json` gapPerLength, the way's
 * own cited source: "squirrels ... bound across gaps of 2-5 m, several body lengths", Essner 2002), never past the way's
 * longest gap, and without the floor its crossings between trees have (a marmoset, 0.23 m long and a "run" way of 7 body
 * lengths: 1.6 m; an American red squirrel 1.1 m, an eastern grey squirrel 2.1 m). Up no more than half that, down twice it (a leap goes down: "usually
 * downward, the drop giving the distance", the leap way's source). A low arc at its way's speed. The live mover's
 * crossing (`crossing.ts`) and practice's room set off on it; the validator (`validate.ts` hopVerdict) takes each pose
 * on it as it takes a crossing's: on the arc, no sooner than its time, to a place of the tree it set off from.
 *
 * Pure (no DOM, no three.js): the server reads it too.
 */

import {solidDistance, type Solid} from "@/ark-control/solids";

/** A drawn place of a tree, as `trees.ts` and `canopy-walk.ts` hold them. */
export type HopPlace = {host: string; x: number; y: number; z: number; tag?: string; blade?: boolean};

/** A hop under way: from where it set off to the place it lands on, how long it takes (s), its arc's rise (m). */
export type BranchHop = {host: string; from: number[]; to: number[]; seconds: number; rise: number};

/** Its kind's canopy way and length, as its range has them (`canopy-range.ts` CanopyRange). */
export type HopWay = {mode: string; way: {style: string; gap: number; gapPerLength: number; speed: number}; length: number};

/** Nearer than this (m, across) the wood's own walk takes it there. */
export const HOP_MIN_M = 0.5;
/** It sets off from a place of its tree no further than this (m). */
export const HOP_HOST_M = 0.8;
/** The ways that never leap: a sloth's, a loris's (`slow`), an orangutan's clamber (it sways a trunk over instead). */
const NO_HOP = /^(slow|clamber)$/;

/** How far it hops in a tree (m, across): its way's body lengths per gap, at most its way's longest gap; 0: never. */
export function hopReach(r: HopWay): number {
    if (NO_HOP.test(r.mode) || NO_HOP.test(r.way.style)) return 0;
    return Math.min(r.length * r.way.gapPerLength, r.way.gap);
}

/** The tree it is in: the host of its tree's drawn place nearest it, within `HOP_HOST_M`; null: none. */
export function hopHost(places: readonly HopPlace[], x: number, y: number, z: number): string | null {
    let best: string | null = null;
    let bestD = HOP_HOST_M;
    for (const p of places) {
        const d = Math.hypot(p.x - x, p.y - y, p.z - z);
        if (d < bestD) {
            bestD = d;
            best = p.host;
        }
    }
    return best;
}

const isLeaf = (p: HopPlace) => p.tag === "leaf" || (p.tag === undefined && p.blade === true);

/** Whether `p` is a place of tree `host` it may hop to from (x, y, z): its wood or its bark, within reach up or down. */
export function hopTarget(p: HopPlace, host: string, x: number, y: number, z: number, reach: number): boolean {
    if (p.host !== host || isLeaf(p)) return false;
    const across = Math.hypot(p.x - x, p.z - z);
    const dy = p.y - y;
    return Math.hypot(across, dy) >= HOP_MIN_M && across <= reach && dy <= reach * 0.5 && dy >= -reach * 2;
}

/** The hop from (x, y, z) to place `p`: its time at its way's speed, a low arc (a fifth of the way across, at least 10 cm). */
export function hopOf(r: HopWay, host: string, from: number[], p: HopPlace): BranchHop {
    const d = Math.hypot(p.x - from[0], p.y - from[1], p.z - from[2]);
    const across = Math.hypot(p.x - from[0], p.z - from[2]);
    return {host, from: from.slice(0, 3), to: [p.x, p.y, p.z], seconds: Math.max(0.3, d / r.way.speed), rise: Math.max(0.1, across * 0.2)};
}

/**
 * The hop it makes from (x, y, z) the way (dx, dz), or straight up or down (`vertical`, the stick let go): to its own
 * tree's place most along that way (within 60 degrees), the nearer of two about as well along; null: none in reach.
 * `clear(from, to)`: false where the way is through something (its trunk).
 */
export function hopTo(r: HopWay, places: readonly HopPlace[], x: number, y: number, z: number, dx: number, dz: number, vertical = 0, clear: ((a: number[], b: number[]) => boolean) | null = null): BranchHop | null {
    const reach = hopReach(r);
    if (reach <= 0) return null;
    const host = hopHost(places, x, y, z);
    if (!host) return null;
    const l = Math.hypot(dx, dz);
    let best: HopPlace | null = null;
    let bestScore = -1e9;
    for (const p of places) {
        if (!hopTarget(p, host, x, y, z, reach)) continue;
        const across = Math.hypot(p.x - x, p.z - z);
        const dy = p.y - y;
        let score: number;
        if (l > 1e-6) {
            if (across < 0.2) continue;
            const cos = ((p.x - x) * dx + (p.z - z) * dz) / (across * l);
            if (cos < 0.5) continue;
            score = cos - 0.1 * Math.hypot(across, dy);
        } else if (vertical !== 0) {
            // (Straight up or down: the place most that way, the least across.)
            if (Math.sign(dy) !== Math.sign(vertical) || Math.abs(dy) < 0.3) continue;
            score = Math.abs(dy) / Math.hypot(across, dy) - 0.1 * Math.hypot(across, dy);
        } else continue;
        if (score > bestScore && (!clear || clear([x, y, z], [p.x, p.y, p.z]))) {
            bestScore = score;
            best = p;
        }
    }
    return best ? hopOf(r, host, [x, y, z], best) : null;
}

/** Where hop `h` has it at `u` (0 → 1). */
export function hopAt(h: BranchHop, u: number): number[] {
    const k = Math.min(Math.max(u, 0), 1);
    return [h.from[0] + (h.to[0] - h.from[0]) * k, h.from[1] + (h.to[1] - h.from[1]) * k + 4 * h.rise * k * (1 - k), h.from[2] + (h.to[2] - h.from[2]) * k];
}

/** How far along hop `h` a point is (0 → 1), or -1: further than `slack` (m) from its arc. */
export function hopFit(h: BranchHop, x: number, y: number, z: number, slack: number): number {
    let best = -1;
    let bestD = slack;
    for (let i = 0; i <= 40; i++) {
        const p = hopAt(h, i / 40);
        const d = Math.hypot(p[0] - x, p[1] - y, p[2] - z);
        if (d <= bestD) {
            bestD = d;
            best = i / 40;
        }
    }
    return best;
}

/**
 * Whether the way between two points is clear of the drawn trunks (`solids.ts`) for a body of `radius`: never a hop
 * through its own trunk. The last fifth of the way may touch one: a hop onto the bark lands on it.
 */
export function trunkClear(solids: {near(x: number, z: number, r: number): readonly Solid[]} | null, radius: number): (a: number[], b: number[]) => boolean {
    return (a, b) => {
        if (!solids) return true;
        for (let i = 1; i <= 8; i++) {
            const k = (i / 10) * 1;
            const x = a[0] + (b[0] - a[0]) * k;
            const y = a[1] + (b[1] - a[1]) * k;
            const z = a[2] + (b[2] - a[2]) * k;
            for (const o of solids.near(x, z, radius + 0.5)) {
                if (o.kind === "trunk" && o.y0 <= y && o.y1 >= y && solidDistance(o, x, z, y, 0) < radius * 0.5) return false;
            }
        }
        return true;
    };
}
