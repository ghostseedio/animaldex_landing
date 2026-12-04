/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.6; PC-FEEL resume8 item 6; item 17: wild ones too): a wild goat
 * or ibex takes the steep rock its walk can't, ledge to ledge, as a steered one does (`ark-control/ledge-jump.ts`): its
 * way over ground twice as steep as it walks (the walk grid's own prebuilt slope) is kept when every stretch of it too
 * steep to walk is one jump within its reach (`jump.ts`: up no higher than its jump, down no further, across no longer)
 * and it saves walking (or it is the only way there). Each such stretch is a hop on its leg (`wild-hurdles.ts` Hop:
 * crossed in the arc's own time, `hopAt`), from the ledge's lip below to the one above, on a line between the two plus
 * its arc (`ledgeLine`). Pure: the ground only, no randomness, so every viewer sees the same.
 */

import type {NavPoint} from "@/ark-scene/behaviour-nav";
import type {Hop, JumpReach} from "@/ark-scene/wild-hurdles";

/** A hop up or down a face: the ground it leaves (y0) and lands on (y1), m. */
export type LedgeHop = Hop & {y0: number; y1: number};

/** The path is read every this many metres. */
const STEP = 0.05;
/** It takes off this far before the face's foot (or lip) and lands this far past its lip (or foot), m. */
const PAD = 0.15;
/** Its arc clears the higher lip by this much (m). */
const CLEAR = 0.1;

/** The point `d` m along a path, and the path's length. */
function walker(path: NavPoint[]): {total: number; at: (d: number) => NavPoint} {
    const cum: number[] = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const total = cum[cum.length - 1];
    return {
        total,
        at: (d) => {
            const t = Math.min(Math.max(d, 0), total);
            let i = 1;
            while (i < path.length - 1 && cum[i] < t) i++;
            const span = cum[i] - cum[i - 1];
            const f = span > 1e-9 ? (t - cum[i - 1]) / span : 0;
            return {x: path[i - 1].x + (path[i].x - path[i - 1].x) * f, z: path[i - 1].z + (path[i].z - path[i - 1].z) * f};
        }
    };
}

/**
 * The hops up and down the faces on its path steeper than `slope` (rise over run), or null: none, or one it can't jump
 * (higher or lower than `jump.height`, or longer than `jump.length` from take-off to landing).
 */
export function ledgeHops(heightAt: (x: number, z: number) => number, path: NavPoint[], jump: JumpReach, slope: number): LedgeHop[] | null {
    if (path.length < 2 || !(jump.height > 0.1)) return null;
    const w = walker(path);
    const h = (d: number) => {
        const p = w.at(d);
        return heightAt(p.x, p.z);
    };
    // The stretches too steep to walk (a gap of a step or two inside one is the same face).
    const runs: Array<[number, number]> = [];
    let prev = h(0);
    for (let d = STEP; d <= w.total + 1e-9; d += STEP) {
        const y = h(d);
        if (Math.abs(y - prev) / STEP > slope) {
            const last = runs[runs.length - 1];
            if (last && d - STEP - last[1] <= 2 * STEP + 1e-9) last[1] = d;
            else runs.push([d - STEP, d]);
        }
        prev = y;
    }
    if (!runs.length) return null;
    const hops: LedgeHop[] = [];
    let after = 0;
    for (const [p, q] of runs) {
        const a = Math.max(p - PAD, after);
        const b = Math.min(q + PAD, w.total);
        const y0 = h(a);
        const y1 = h(b);
        if (b - a > jump.length || Math.abs(y1 - y0) > jump.height || a < 0) return null;
        hops.push({a, b, h: Math.abs(y1 - y0) / 2 + CLEAR, y0, y1});
        after = b;
    }
    return hops;
}

/** In a ledge hop at `d` m along its leg: the line from where it left to where it lands (m), else null. */
export function ledgeLine(hops: readonly Hop[], d: number): number | null {
    for (const hop of hops) {
        if (d < hop.a || d > hop.b || !("y0" in hop)) continue;
        const l = hop as LedgeHop;
        return l.y0 + ((l.y1 - l.y0) * (d - l.a)) / Math.max(l.b - l.a, 1e-9);
    }
    return null;
}
