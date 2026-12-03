/**
 * PC-FEEL (coordinator 70 for the owner, 2026-12-03: "back on the stick in the crown climbs down the trunk"). Up in a
 * tree on its drawn wood (`canopy-walk.ts`), the stick held back against the way it faces, or Down (Q, C or the touch
 * Down button), takes a climber over to its tree's trunk at its climbing pace and down it, stepping off at the foot
 * (`movement.ts` finishClimb). Pushed forward or up on the way, it stops going down and holds on. The live mover and
 * practice's room both step it here; the server sees ordinary climb poses (`rules.ts` cellAllows, `validate.ts`'s climb
 * rate).
 */

import type {ControlInput, MoverState} from "@/ark-control/movement";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {CELL} from "@/ark-control/terrain";

/** Held back this long (s), more than DOWN_BACK_COS off the way it faces: down the trunk (not a nudge on a branch). */
export const DOWN_HOLD_S = 0.3;
/** How far back the stick is (the cosine to its facing) to count as back: over about 135 degrees. */
export const DOWN_BACK_COS = -0.7;
/** The share of its climbing pace it crawls over to the trunk at. */
const CRAWL_SHARE = 0.8;
/** On the bark this long (s) before the stick pushed on stops it going down (its first moment there follows the ask). */
const DOWN_GRACE_S = 0.3;
/** Its trunk is within this of where it is in the crown (m, across). */
export const DOWN_TRUNK_REACH_M = 6;

type Ground = {
    height(x: number, z: number): number;
    cell(x: number, z: number): {climbTop: number; flags: number} | null;
    solids: {near(x: number, z: number, r: number): readonly Solid[]} | null;
    /** What it stands on at (x, z) coming down from y: the ground, or a rock's or a root's top (`terrain.ts` standingCell). */
    floor?(x: number, z: number, y: number): number;
};

/** Whether the input asks down: Down held, or the stick pushed back against the way it faces. */
export function asksDown(input: ControlInput, yaw: number): boolean {
    if (input.vertical < -0.3) return true;
    if (input.amount < 0.5) return false;
    const l = Math.hypot(input.dirX, input.dirZ);
    if (l < 1e-6) return false;
    return (input.dirX * Math.sin(yaw) + input.dirZ * Math.cos(yaw)) / l < DOWN_BACK_COS;
}

type Trunk = Extract<Solid, {shape: "circle"}>;

/** The trunk's axis and radius at height h (its lean and taper, lane SURFACES' cone). */
function axisAt(t: Trunk, h: number): {ax: number; az: number; r: number} {
    const c = t.cone;
    return {ax: c ? t.x + c.lx * (h - c.y) : t.x, az: c ? t.z + c.lz * (h - c.y) : t.z, r: Math.max(c ? t.r + c.taper * (h - c.y) : t.r, 0.02)};
}

/** Its tree's trunk from (x, y, z) in the crown: the nearest drawn trunk at its height (or under it), or null. */
export function trunkNear(g: Ground, x: number, y: number, z: number): Trunk | null {
    if (!g.solids) return null;
    let best: Trunk | null = null;
    let bestD = DOWN_TRUNK_REACH_M;
    for (const s of g.solids.near(x, z, DOWN_TRUNK_REACH_M)) {
        if (s.kind !== "trunk" || s.shape !== "circle") continue;
        const d = solidDistance(s, x, z, Math.min(y, s.y1 - 0.05), 0.02);
        if (d < bestD) {
            bestD = d;
            best = s;
        }
    }
    return best;
}

/** Where on the trunk's bark it holds on at height h, the side (ux, uz) it is on, and the way it faces (into the trunk). */
export function barkAt(t: Trunk, radius: number, h: number, ux: number, uz: number): {x: number; y: number; z: number; yaw: number} {
    const {ax, az, r} = axisAt(t, h);
    const out = r + radius + 0.03;
    return {x: ax + ux * out, y: h, z: az + uz * out, yaw: Math.atan2(-ux, -uz)};
}

/** Pushed (within 60 degrees) at its trunk's bark from no more than half a metre out. */
function intoTrunk(t: Trunk, s: {x: number; y: number; z: number}, input: ControlInput, radius: number): boolean {
    const l = Math.hypot(input.dirX, input.dirZ);
    if (input.amount < 0.5 || l < 1e-6) return false;
    const {ax, az, r} = axisAt(t, Math.min(s.y, t.y1 - 0.05));
    const dx = ax - s.x;
    const dz = az - s.z;
    const d = Math.hypot(dx, dz);
    if (d - r - radius > 0.5) return false;
    return d < 1e-6 || (dx * input.dirX + dz * input.dirZ) / (d * l) > 0.5;
}

/** A climber's way down from the crown: over to the trunk at its pace, then down the trunk's bark, off at its foot. */
export class CrownDescent {
    private backFor = 0;
    private trunk: Trunk | null = null;
    private ux = 1;
    private uz = 0;
    private phase: "crawl" | "down" | null = null;
    /** The stick's way when it stepped off at the foot: held on that way, it stands (no walk-in climb straight back up). */
    private offDir: [number, number] | null = null;
    /** The stick's way that asked it down: held that way it keeps going down, whatever way it now faces. */
    private askDir: [number, number] | null = null;
    /** When it got onto the bark (the mover's clock, s): pushed on only after DOWN_GRACE_S counts as holding on. */
    private downSince = 0;

    /** The input after a step-off: still till the stick is let go or turned. */
    hold(input: ControlInput): ControlInput {
        const o = this.offDir;
        if (!o) return input;
        const l = Math.hypot(input.dirX, input.dirZ);
        if (input.amount > 0.3 && l > 1e-6 && (input.dirX * o[0] + input.dirZ * o[1]) / l > 0.7) return {...input, amount: 0, dirX: 0, dirZ: 0};
        this.offDir = null;
        return input;
    }

    reset(): void {
        this.backFor = 0;
        this.trunk = null;
        this.phase = null;
    }

    /** Over to the trunk or down it: the mover steps here, not on the wood or the core's climb. */
    busy(): boolean {
        return this.phase !== null;
    }

    /** On the wood this step: whether it leaves it for the trunk now (asked down long enough, a trunk near). */
    fromWood(s: MoverState, input: ControlInput, dt: number, g: Ground, radius = 0): boolean {
        // (Back against the way it faces, or on into its own trunk at the wood's foot: down it.)
        const t = input.amount > 0.5 || input.vertical < -0.3 ? trunkNear(g, s.x, s.y, s.z) : null;
        const asked = asksDown(input, s.yaw) || (t !== null && intoTrunk(t, s, input, radius));
        this.backFor = asked ? this.backFor + dt : 0;
        if (!t || !(input.vertical < -0.3 || this.backFor >= DOWN_HOLD_S)) return false;
        const {ax, az} = axisAt(t, Math.min(s.y, t.y1 - 0.05));
        const l = Math.hypot(s.x - ax, s.z - az);
        this.ux = l > 1e-6 ? (s.x - ax) / l : 1;
        this.uz = l > 1e-6 ? (s.z - az) / l : 0;
        this.backFor = 0;
        this.trunk = t;
        this.phase = "crawl";
        const il = Math.hypot(input.dirX, input.dirZ);
        this.askDir = input.amount > 0.3 && il > 1e-6 ? [input.dirX / il, input.dirZ / il] : null;
        return true;
    }

    /**
     * A step: over to the bark at its pace across (first down where it is, at its climbing rate, wherever the next step
     * would be over the climbable top there: `rules.ts` cellAllows), then down the bark, following the trunk's lean, and
     * off at the foot. Pushed on (forward) or up on the trunk: it stops going down and holds on there (the core's climb).
     */
    step(s: MoverState, input: ControlInput, dt: number, g: Ground, radius: number, pace: number, rise: number): MoverState {
        const t = this.trunk!;
        const now = s.t + dt;
        const ground = (x: number, z: number) => g.height(x, z);
        // (The highest a climb pose may be there, as the server's check has it: `rules.ts` cellAllows "climb".)
        const topAt = (x: number, z: number) => {
            const c = g.cell(x, z);
            if (!c) return -Infinity;
            if (c.flags & CELL.CLIMB) return ground(x, z) + Math.max(c.climbTop, 0) + 0.2;
            return c.flags & CELL.WALK ? ground(x, z) + 0.4 : -Infinity;
        };
        // (Something other than its trunk where its body would be at h (the roots, a rock round the trunk's foot): its top.)
        const inSolid = (x: number, z: number, h: number): number | null => {
            if (!g.solids) return null;
            let top: number | null = null;
            for (const o of g.solids.near(x, z, radius + 0.5)) {
                if (o === t || o.kind === "trunk" || o.kind === "shrub" || o.kind === "pond") continue;
                if (o.y1 > h && o.y0 < h + 0.3 && solidDistance(o, x, z, h, 0.3) < radius - 0.02) top = Math.max(top ?? -Infinity, o.y1);
            }
            return top;
        };
        if (this.phase === "crawl") {
            const h = Math.min(s.y, t.y1 - 0.05);
            const to = barkAt(t, radius, h, this.ux, this.uz);
            const dx = to.x - s.x;
            const dz = to.z - s.z;
            const across = Math.hypot(dx, dz);
            // (A little under its pace: the server's window counts the walk on the wood just before it too.)
            const k = Math.min(1, (pace * CRAWL_SHARE * dt) / Math.max(across, 1e-6));
            const nx = s.x + dx * k;
            const nz = s.z + dz * k;
            // (Over a lower climbable top there, or the trunk's top under it: down where it is first.)
            // (A cell that holds no climb there at all (a trunk's own blocked cell): the bark is the trunk's, it goes on.)
            const top = topAt(nx, nz);
            const want = Math.min(top, t.y1 - 0.05);
            if (s.y > want && Number.isFinite(top) && across > 0.1) {
                const y = Math.max(s.y - rise * dt, want, ground(s.x, s.z));
                return {...s, y, mode: "climb", clip: "climb", speed: 0, vy: (y - s.y) / dt, t: now, blocked: null};
            }
            if (k >= 1 || across <= 0.1) this.phase = "down";
            if (this.phase === "down") this.downSince = now;
            // (Facing its trunk as it goes over to it: on it, "forward" is up the trunk.)
            return {...s, x: nx, z: nz, yaw: to.yaw, mode: "climb", clip: "climb", speed: (across * k) / dt, vy: 0, t: now, blocked: null};
        }
        const l = Math.hypot(input.dirX, input.dirZ);
        const yaw = Math.atan2(-this.ux, -this.uz);
        const asked = this.askDir;
        const same = asked !== null && input.amount > 0.3 && l > 1e-6 && (input.dirX * asked[0] + input.dirZ * asked[1]) / l > 0.7;
        if (!same) this.askDir = null;
        const forward = !same && input.amount > 0.3 && l > 1e-6 && (input.dirX * Math.sin(yaw) + input.dirZ * Math.cos(yaw)) / l > 0.5;
        if ((forward && now - this.downSince > DOWN_GRACE_S) || input.vertical > 0.3) {
            this.reset();
            return {...s, yaw, clip: "hang", speed: 0, vy: 0, t: now, blocked: null};
        }
        const h = s.y - rise * dt;
        const bark = barkAt(t, radius, Math.max(h, ground(s.x, s.z)), this.ux, this.uz);
        // (Onto the bark no faster than it crawls: never a snap across, the server's speed check.)
        const off = Math.hypot(bark.x - s.x, bark.z - s.z);
        const most = pace * CRAWL_SHARE * dt;
        const at = off > most ? {...bark, x: s.x + ((bark.x - s.x) * most) / off, z: s.z + ((bark.z - s.z) * most) / off} : bark;
        // (A rock or the roots round the trunk's foot under it: it steps off onto their top.)
        const under = inSolid(at.x, at.z, Math.max(h, ground(s.x, s.z)));
        const foot = under !== null ? Math.max(under, ground(at.x, at.z)) : g.floor ? g.floor(at.x, at.z, s.y) : ground(at.x, at.z);
        if (h <= foot + 0.02) {
            this.reset();
            if (input.amount > 0.3 && l > 1e-6) this.offDir = [input.dirX / l, input.dirZ / l];
            return {...s, x: at.x, y: foot, z: at.z, yaw: at.yaw + Math.PI, mode: "ground", clip: "idle", speed: 0, vy: 0, t: now, blocked: null};
        }
        return {...s, x: at.x, y: h, z: at.z, yaw: at.yaw, mode: "climb", clip: "climb", speed: rise, vy: -rise, t: now, blocked: null};
    }
}
