/**
 * PC-FEEL item 6 (the owner, 2026-12-02: "monkeys automatically swing trees when using arrow keys or something in
 * trees"), live: up in a tree with its canopy range (`ark-control/canopy-live.ts`, the same range the server builds),
 * pushed on where the wood goes no further, it crosses to the next tree the way it is pushed, as its kind does (a gibbon
 * swings, a monkey leaps, a squirrel bounds, a glider glides, a sloth climbs across). The crossing is the range's own arc
 * (`rangeCrossAt`), the one the server's check fits each pose to (`validate.ts` crossVerdict); practice's room does the
 * same (`ark-practice/room.ts` startCrossing). After it: on the next tree's drawn places, else holding on at its hold
 * till the arrows cross on or climb onto the wood.
 *
 * No DOM, no three.js: the mover (`mover.ts`) hands it its state and asks for the next.
 */

import type {ControlInput, MoverState} from "@/ark-control/movement";
import {CROSS_START_M} from "@/ark-control/validate";
import {rangeCrossAt, rangeCrossesFrom, rangeHoldNear, type CanopyRange, type RangeHop} from "@/ark-scene/positions/canopy-range";
import {hopAt, hopReach, hopTo, type BranchHop, type HopPlace} from "@/ark-control/branch-hop";

/** Pushed this long (s) where the wood goes no further, it crosses (a moment: not every nudge at a branch's end). */
export const CROSS_PUSH_S = 0.35;
/**
 * Landed, it holds there this long (s) before it may cross on: the server sees poses at 10 Hz, and a landing of one
 * frame between two of them made the next crossing look like the last one gone off its arc (found live, 2026-12-03).
 */
export const CROSS_LAND_S = 0.25;

/**
 * PC-FEEL (the owner, 12-03: "out of range: it stops at the edge, with a short notice"): the word when it is pushed on at
 * the wood's end and no tree is in its kind's reach that way (`canopy-ways.json`'s gap for its way and size).
 */
export function tooFarWord(style: string): string {
    if (style === "swing") return "No tree near enough to swing to";
    if (style === "glide") return "No tree near enough to glide to";
    if (style === "slow") return "No tree touching to climb across to";
    return "No tree near enough to leap to";
}

export function crossClip(style: string): "hang" | "glide" | "leap" {
    return style === "swing" ? "hang" : style === "glide" ? "glide" : "leap";
}

/** Where a crossing put it: on the next tree's drawn places (the mover's hold), or null (it holds on at the range's hold). */
export type HoldAt = (x: number, y: number, z: number, yaw: number, reach: number) => {x: number; y: number; z: number; yaw: number} | null;

/** Whether there is drawn wood to take within `reach` of (x, y, z) (the mover's places). */
export type LandsAt = (x: number, y: number, z: number, reach: number) => boolean;

/**
 * PC-FEEL tree descent stage 2: its own tree's drawn places near a point (the mover's), and whether the way between two
 * points is clear (no trunk through it); absent: no hops within a tree.
 */
export type HopSource = {places: (x: number, z: number, r: number) => readonly HopPlace[]; clear: ((a: number[], b: number[]) => boolean) | null};

export class LiveCrossing {
    private c: {hop: RangeHop; from: number[]; t0: number} | null = null;
    /** A hop to another place of its own tree under way (`branch-hop.ts`), or null. */
    private b: {hop: BranchHop; t0: number} | null = null;
    /** Holding on at a range hold after a crossing with no drawn place there (its index), else -1. */
    private rest = -1;
    private pushedFor = 0;
    /** When it last landed (the mover's clock, s). */
    private landedAt = -Infinity;
    /** Pushed on at the wood's end with nothing in reach that way (since the mover last asked). */
    private missed = false;

    /** `landsAt` absent: every hold counts as one it can land at. */
    constructor(readonly range: CanopyRange, private readonly landsAt: LandsAt | null = null, private readonly hops: HopSource | null = null) {}

    /** How far from where a crossing ends it takes the drawn wood there (m; no further than the server's landing). */
    private endReach(): number {
        return Math.min(Math.max(1, this.range.reach + 0.5), CROSS_START_M);
    }

    /**
     * Whether a crossing to hold `b` would leave it stranded: no drawn wood to take there and no crossing on from it
     * (found on the page, 2026-12-03: a squirrel's crossing ended at such a hold and it could go nowhere after).
     */
    private strands(b: number): boolean {
        if (!this.landsAt || rangeCrossesFrom(this.range, b).length) return false;
        const r = this.range;
        return !this.landsAt(r.x[b], r.y[b] - (r.style === "swing" ? r.reach : 0), r.z[b], this.endReach());
    }

    /**
     * The crossing from hold `from` the way (dx, dz) (`canopy-range.ts` rangeCrossTo's choice, the same score), leaving
     * out one that would strand it; null: none that way.
     */
    private crossTo(from: number, dx: number, dz: number): RangeHop | null {
        const r = this.range;
        const l = Math.hypot(dx, dz);
        if (l < 1e-6) return null;
        let best: RangeHop | null = null;
        let bestScore = -1e9;
        for (const hop of rangeCrossesFrom(r, from)) {
            const d = Math.hypot(r.x[hop.b] - r.x[from], r.z[hop.b] - r.z[from]);
            if (d < 0.3) continue;
            const cos = ((r.x[hop.b] - r.x[from]) * dx + (r.z[hop.b] - r.z[from]) * dz) / (d * l);
            if (cos < 0.5) continue;
            const score = cos - 0.02 * d;
            if (score > bestScore && !this.strands(hop.b)) {
                bestScore = score;
                best = hop;
            }
        }
        return best;
    }

    /** Whether it was pushed on with no tree in reach that way since last asked (the HUD's `tooFarWord`). */
    takeMiss(): boolean {
        const m = this.missed;
        this.missed = false;
        return m;
    }

    /** Put back by the server (a correction, a reseed): no crossing. */
    reset(): void {
        this.c = null;
        this.b = null;
        this.rest = -1;
        this.pushedFor = 0;
        this.landedAt = -Infinity;
    }

    /** Crossing, or holding on at a hold after one: the mover steps here, not on the wood. */
    busy(): boolean {
        return this.c !== null || this.b !== null || this.rest >= 0;
    }

    /** The hop within its tree it is on (tests), or null. */
    branchHop(): BranchHop | null {
        return this.b?.hop ?? null;
    }

    /** The hop it is on (tests, the HUD), or null. */
    hop(): RangeHop | null {
        return this.c?.hop ?? null;
    }

    /**
     * On the wood this step: whether it crosses now. Space, or the arrows pushed for `CROSS_PUSH_S` where it hardly
     * moved (the wood goes no further that way), or pushed off its end.
     */
    fromWood(s: MoverState, input: ControlInput, moved: number, off: boolean, dt: number, pace: number): boolean {
        const pushed = input.amount > 0.5;
        const stalled = off || moved < pace * dt * 0.25;
        this.pushedFor = pushed && stalled ? this.pushedFor + dt : 0;
        if (!input.jump && !(pushed && (off || this.pushedFor > CROSS_PUSH_S))) return false;
        if (s.t - this.landedAt < CROSS_LAND_S) return false;
        this.pushedFor = 0;
        const at = rangeHoldNear(this.range, s.x, s.y, s.z, CROSS_START_M);
        // (No tree that way: a branch of its own, or its trunk, in its reach that way.)
        return this.start(s, input, at, true);
    }

    /** The crossing from hold `at` the way it is pushed (else the way it faces); false: none that way. */
    private start(s: MoverState, input: ControlInput, at: number, inTree = false): boolean {
        const pushed = input.amount > 0.05 && Math.hypot(input.dirX, input.dirZ) > 1e-6;
        const dx = pushed ? input.dirX : Math.sin(s.yaw);
        const dz = pushed ? input.dirZ : Math.cos(s.yaw);
        const hop = at >= 0 ? this.crossTo(at, dx, dz) : null;
        if (!hop) {
            const reach = this.hops ? hopReach(this.range) : 0;
            const branch = inTree && reach > 0 ? hopTo(this.range, this.hops!.places(s.x, s.z, reach + 1), s.x, s.y, s.z, dx, dz, 0, this.hops!.clear) : null;
            if (branch) {
                this.b = {hop: branch, t0: s.t};
                this.rest = -1;
                return true;
            }
            this.missed = pushed;
            return false;
        }
        this.c = {hop, from: [s.x, s.y, s.z], t0: s.t};
        this.rest = -1;
        return true;
    }

    /**
     * A step while busy: along the crossing's arc (its time the range's), or still at its hold. `onWood` is the hold on
     * the drawn places it took at the end (else null): the mover holds on there from now.
     */
    step(s: MoverState, input: ControlInput, dt: number, holdAt: HoldAt): {next: MoverState; onWood: boolean} {
        const range = this.range;
        const t = s.t + dt;
        let p: number[];
        let clip: MoverState["clip"];
        let yaw = s.yaw;
        let onWood = false;
        const c = this.c;
        const b = this.b;
        if (b) {
            const u = Math.min((t - b.t0) / b.hop.seconds, 1);
            p = hopAt(b.hop, u);
            clip = "leap";
            yaw = Math.atan2(b.hop.to[0] - b.hop.from[0], b.hop.to[2] - b.hop.from[2]);
            if (u >= 1) {
                this.b = null;
                this.landedAt = t;
                const hold = holdAt(p[0], p[1], p[2], yaw, 0.5);
                if (hold) {
                    p = [hold.x, hold.y, hold.z];
                    onWood = true;
                }
                clip = "idle";
            }
        } else if (c) {
            const u = Math.min((t - c.t0) / Math.max(c.hop.seconds, 0.2), 1);
            p = rangeCrossAt(range, c.hop, u, c.from);
            clip = crossClip(c.hop.style);
            yaw = Math.atan2(range.x[c.hop.b] - range.x[c.hop.a], range.z[c.hop.b] - range.z[c.hop.a]);
            if (u >= 1) {
                this.c = null;
                this.landedAt = t;
                const hold = holdAt(p[0], p[1], p[2], yaw, this.endReach());
                if (hold) {
                    p = [hold.x, hold.y, hold.z];
                    onWood = true;
                } else this.rest = c.hop.b;
                clip = "idle";
            }
        } else {
            // (At a hold with no drawn wood in reach (none was where it landed): still till the arrows cross on, after its
            // landing's moment. A crossing ending here always has one on: `strands`.)
            const n = this.rest;
            const dip = range.style === "swing" ? range.reach : 0;
            p = [range.x[n], range.y[n] - dip, range.z[n]];
            clip = range.style === "swing" ? "hang" : "idle";
            if (input.amount > 0.5 && t - this.landedAt >= CROSS_LAND_S && this.start({...s, x: p[0], y: p[1], z: p[2]}, input, n)) return this.step(s, input, dt, holdAt);
        }
        const speed = Math.hypot(p[0] - s.x, p[1] - s.y, p[2] - s.z) / Math.max(dt, 1e-6);
        return {next: {...s, x: p[0], y: p[1], z: p[2], yaw, speed, mode: "climb", clip, vy: 0, t, blocked: null}, onWood};
    }
}
