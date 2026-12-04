/**
 * Frogs leap into the water (lane SURFACES, resume14 item 2.3; PC-FEEL resume8 item 3, owner 12-03: "Frogs and toads:
 * hop as their gait, and leap into water automatically at the edge when pushed toward it"). A frog or toad on the bank,
 * pushed at water it can swim in, jumps in: the same jump Space makes (`movement.ts` input.jump, its kind's own arc from
 * `jump.ts`: `amphibian_leap`, `amphibian_hop`), so the server's check (`validate.ts`, `jumpBounds`) is the one it always
 * was, and it comes down on the water as any jump does (`waterModeFor`: at the surface). Tried ahead first through the
 * core's own step and taken only when it comes down in the water; else it walks in as before. One rule for the page
 * (practice and live) and, for the wild ones, the schedule's way into the water (`behaviour-schedule.ts` enter legs:
 * `waterLeapLeg`), so a wild frog leaps in on the same arc.
 *
 * Which kinds: the frogs and toads (Anura, by family from the stored taxonomy: `land-gaits.json`), the leapers and the
 * walker-hoppers alike (a toad hops in too); and they all swim (`frogSwims`: frogs swim by kicking both hind legs
 * together: `locomotion/frog-swim.ts`).
 *
 * Pure: the core's terrain and mover only (no scene, no DOM).
 */

import {jumpArc, jumpOf, type Jump} from "@/ark-control/jump";
import {stepMover, type ControlInput, type MoveContext, type MoverState} from "@/ark-control/movement";
import {standingCell} from "@/ark-control/terrain";
import {frogSwims} from "@/ark-scene/locomotion/frog-swim";
import type {Abilities} from "@/ark-control/species";

export {frogSwims};

/** Its leap into the water: a frog's or toad's jump; null for anyone else. */
export function waterLeaper(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land" | "canSwim">): Jump | null {
    if (!a.canSwim || !frogSwims(a.slug)) return null;
    const j = jumpOf(a);
    return j && (j.kind === "amphibian_leap" || j.kind === "amphibian_hop") ? j : null;
}

/** The longest a tried leap is stepped (s at 60 Hz: 2 s). */
const TRY_STEPS = 120;
/** Water it lands in: deeper than this (m) under it, where it swims. */
const WATER_M = 0.05;

export type WaterLeapCall = {input: ControlInput; say: string | null};

/**
 * On the bank, pushed at the water: whether it leaps in now (`input.jump` set). It looks along its stick as far as its
 * leap goes; water there, and a leap that comes down in it (stepped through the core), and it goes. Anything else (Space
 * already pressed, not on its feet, a leap's cooldown, no water ahead, a leap that would land short): the input as it was.
 */
export function waterLeapAhead(s: MoverState, input: ControlInput, ctx: MoveContext): WaterLeapCall {
    const none: WaterLeapCall = {input, say: null};
    const a = ctx.a;
    const j = waterLeaper(a);
    if (!j || input.jump || s.mode !== "ground" || s.leaping || input.amount < 0.3 || s.t < (s.leapReady ?? 0)) return none;
    const len = Math.hypot(input.dirX, input.dirZ);
    if (len < 1e-6) return none;
    const ux = input.dirX / len;
    const uz = input.dirZ / len;
    // (Facing the water: not sideways along the bank.)
    if (Math.cos(Math.atan2(ux, uz) - s.yaw) < 0.7) return none;
    const arc = jumpArc(j, s.speed, Math.max(a.run, a.walk));
    const here = standingCell(ctx.terrain, s.x, s.z, "ground").cell;
    if (!here || here.depth > WATER_M) return none;
    // Water within its leap ahead (the near edge of it within half the leap: it leaps from the bank, not from afar).
    let wet = -1;
    for (let t = 0.02; t <= arc.length; t += 0.02) {
        const cell = standingCell(ctx.terrain, s.x + ux * t, s.z + uz * t, "ground").cell;
        if (cell && cell.depth > WATER_M) {
            wet = t;
            break;
        }
    }
    if (wet < 0 || wet > Math.max(arc.length * 0.5, 0.1)) return none;
    // Stepped ahead: it comes down in the water.
    let t = s;
    const dt = 1 / 60;
    for (let i = 0; i < TRY_STEPS; i++) {
        const next = stepMover(t, i === 0 ? {...input, jump: true} : input, dt, ctx);
        if (i === 0 && !next.leaping) return none;
        if (next.blocked && next.leaping) return none;
        t = next;
        if (!t.leaping && i > 0) break;
    }
    if (t.leaping || (t.mode !== "paddle" && t.mode !== "swim")) return none;
    return {input: {...input, jump: true}, say: "Into the water"};
}

/**
 * A wild frog's way into the water (the schedule's enter leg, `slide` m from the bank into the water): a leap, its arc's
 * height and its time (s) for that reach, as its own jump goes (`jumpArc` at its run); null for anyone else, who slides in.
 */
export function waterLeapLeg(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land" | "canSwim" | "walk" | "run">, slide: number): {height: number; seconds: number} | null {
    const j = waterLeaper(a);
    if (!j || !(slide > 0)) return null;
    const arc = jumpArc(j, Math.max(a.run, a.walk), Math.max(a.run, a.walk));
    const share = Math.min(Math.max(slide / Math.max(arc.length, 1e-3), 0.3), 1.5);
    return {height: arc.height * Math.min(share, 1), seconds: Math.max(arc.time * Math.sqrt(share), 0.15)};
}
