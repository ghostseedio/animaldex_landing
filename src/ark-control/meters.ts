/**
 * Stamina and exposure (design §5.2): computed on the server only, sent to the controller at 2 Hz.
 *
 * Stamina E (0–1) drains by `base(mode) × (1 + 2 (1 − S))` a second and comes back at rest (1 %/s at S = 1, 0.3 %/s at
 * S = 0.3, none at S ≤ 0.15). Exposure X (0–1) rises by `(0.6 − S) / 600` a second while S < 0.6 and falls by 1/600 a
 * second in suitable habitat.
 *
 *   E < 60 %   breathing faster, head lower (body language only)
 *   E < 35 %   exhausted: no running, the walk cap × 0.6
 *   E < 15 %   distressed: it stops for 3 s in every 10 s
 *   E = 0      it lies down for 20 s (in the water it rests where it floats: `restClip)
 *   X > 0.3    uncomfortable (shivering, panting, a fish gasping)
 *   X > 0.6    distressed: stamina drains twice as fast
 *   X > 0.9    in danger: control ends, it heads home as an NPC (no death during control, D6)
 *
 * Pure.
 */

import {CURRENT_MAX} from "@/ark-control/seahorse";
import type {Clip, Mode} from "@/ark-control/protocol";

export const DRAIN_PER_S = {
    idle: 0,
    glide: 0.0005,
    walk: 0.001,
    /**
     * PC-FEEL (coordinator 70: "a harbor seal paddling at the surface runs out of stamina in about 27 s"): a swimmer
     * (`canSwim`: a seal, an otter, a penguin, a duck) at its own cruise, at the surface or under it. Swimming is the
     * cheap way for them to travel (a seal's cost of transport at its routine 1-1.5 m/s is about a walking mammal's of
     * its size, and seals and sea otters cruise for hours at sea): about two hours from full at home, one in poor water.
     */
    cruise: 0.00015,
    swim: 0.0015,
    climb: 0.004,
    burrow: 0.005,
    run: 0.006,
    flap: 0.008,
    paddle: 0.015,
    sprint: 0.02,
    /** A jump's arc: about a sprint's second and a half for each half second in the air. */
    leap: 0.06
} as const;
/** After a jump lands, the next may start this long after (s): the same on the page and the server. */
export const LEAP_COOLDOWN_S = 0.8;
/**
 * A ledge jumper's (the goats and ibex, `ledge-kinds.ts`) after it lands (s): it bounds on from ledge to ledge as the
 * real ones do, a foot down between bounds, not a pause (coordinator 70, 2026-12-04: "count it from LANDING ... so a
 * goat can chain ledge hops"). Counted from landing, as every jump's is. Every other kind keeps LEAP_COOLDOWN_S.
 */
export const LEDGE_COOLDOWN_S = 0.25;
export type DrainKind = keyof typeof DRAIN_PER_S;

export const EXPOSURE_WINDOW_S = 600;
export const LIE_DOWN_S = 20;
export const DISTRESS_PERIOD_S = 10;
export const DISTRESS_STOP_S = 3;
export const WAKE_STAMINA = 0.5;

export type Meters = {
    stamina: number;
    exposure: number;
    /** Server seconds until which it lies exhausted (E reached 0), or 0. */
    lyingUntil: number;
};

export function freshMeters(asleep = false): Meters {
    return {stamina: asleep ? WAKE_STAMINA : 1, exposure: 0, lyingUntil: 0};
}

/**
 * What the animal is spending energy on now. In the water a swimmer (`canSwim`) up to its cruise (its schedule's own
 * pace, or 0.6 of its burst where that is faster) is cruising; past it, swimming hard. Paddling is a non-swimmer's (a
 * deer's, a dog's) costly way across.
 */
export function drainKind(mode: Mode, clip: Clip, speed: number, caps: {walk: number; run: number; canSwim?: boolean; swim?: number; swimCruise?: number; upright?: unknown}): DrainKind {
    if (speed < 0.05 && clip !== "flap" && clip !== "hover") return mode === "air" ? (clip === "glide" || clip === "soar" ? "glide" : "flap") : "idle";
    switch (mode) {
        case "air":
        case "strait":
            return clip === "glide" || clip === "soar" || clip === "plunge" ? "glide" : "flap";
        case "swim":
        case "paddle":
            // (SEAHORSE: the current's carry over its cruise is no work of its own, `rules.ts` burstBand.)
            if (caps.canSwim) return speed <= Math.max((caps.swimCruise ?? 0) * 1.15 + (caps.upright ? CURRENT_MAX : 0), (caps.swim ?? 0) * 0.6) ? "cruise" : "swim";
            return mode === "swim" ? "swim" : "paddle";
        case "climb":
            return "climb";
        case "burrow":
            return "burrow";
        default:
            if (clip === "leap") return "leap";
            if (clip === "sprint") return "sprint";
            if (clip === "run" || (caps.run > 0 && speed > caps.walk * 1.15)) return "run";
            return "walk";
    }
}

export function regenPerS(s: number): number {
    if (s <= 0.15) return 0;
    if (s < 0.3) return ((s - 0.15) / 0.15) * 0.003;
    return 0.003 + ((Math.min(s, 1) - 0.3) / 0.7) * 0.007;
}

/** One step of the meters (`nowS`: server seconds). */
export function stepMeters(m: Meters, input: {kind: DrainKind; s: number; dt: number; nowS: number; talking?: boolean}): Meters {
    const {kind, s, dt, nowS} = input;
    let stamina = m.stamina;
    if (input.talking || kind === "idle") {
        stamina += regenPerS(s) * dt;
    } else {
        const exposureFactor = m.exposure > 0.6 ? 2 : 1;
        stamina -= DRAIN_PER_S[kind] * (1 + 2 * (1 - s)) * exposureFactor * dt;
    }
    stamina = Math.min(Math.max(stamina, 0), 1);
    let exposure = m.exposure;
    exposure += s < 0.6 ? ((0.6 - s) * dt) / EXPOSURE_WINDOW_S : -dt / EXPOSURE_WINDOW_S;
    exposure = Math.min(Math.max(exposure, 0), 1);
    let lyingUntil = m.lyingUntil;
    if (stamina <= 0 && lyingUntil <= nowS) lyingUntil = nowS + LIE_DOWN_S;
    if (lyingUntil > nowS) stamina = Math.max(stamina, 0);
    // Lying down restores a little, so it can get up.
    if (lyingUntil > nowS) stamina = Math.min(1, stamina + regenPerS(Math.max(s, 0.3)) * dt);
    return {stamina, exposure, lyingUntil: lyingUntil > nowS ? lyingUntil : 0};
}

/**
 * PC-FEEL item 2 (owner, 2026-12-04: "hunting costs stamina"; the same rule as ARK-FOOD's engine strike gate, coordinator
 * 70): a strike, hit or miss, is a burst like a jump's take-off, so each costs a leap's drain (`DRAIN_PER_S.leap`) on the
 * same terms as every other drain (× (1 + 2 (1 − S)), twice in a distressing place). The chase before it already costs a
 * run's or a sprint's. Below the exhausted line (`STRIKE_MIN_STAMINA`, where it can no longer run) or lying spent, it
 * can't strike: it rests (`regenPerS`) and tries again. The page and ark-control both use these two.
 */
export const STRIKE_MIN_STAMINA = 0.35;

/** Whether it has the breath to strike now (`nowS`: server seconds). */
export function canStrike(m: Meters, nowS: number): boolean {
    return m.stamina >= STRIKE_MIN_STAMINA && m.lyingUntil <= nowS;
}

/** The meters after one strike (`s`: the place's habitat fit, 0..1). */
export function payStrike(m: Meters, s: number): Meters {
    const exposureFactor = m.exposure > 0.6 ? 2 : 1;
    const cost = DRAIN_PER_S.leap * (1 + 2 * (1 - Math.min(Math.max(s, 0), 1))) * exposureFactor;
    return {...m, stamina: Math.max(m.stamina - cost, 0)};
}

/**
 * CHALLENGE (ARK-FOOD, app DECISIONS 614): a lost contest's cost, a quarter of its stamina (a beaten stag is spent: rut
 * fights are the costliest thing a stag does, Clutton-Brock et al. 1982). No wound: a ritual contest, never a death.
 */
export const CONTEST_LOSS = 0.25;

export function payContestLoss(m: Meters): Meters {
    return {...m, stamina: Math.max(m.stamina - CONTEST_LOSS, 0)};
}

export type Signals = {
    breathless: boolean;
    exhausted: boolean;
    distressed: boolean;
    /** Held still now: lying exhausted, or a distressed stop. */
    held: boolean;
    lying: boolean;
    uncomfortable: boolean;
    distressedByPlace: boolean;
    inDanger: boolean;
    noRun: boolean;
    /** A factor on its walk cap. */
    walkFactor: number;
};

/** What the meters mean now (`nowS`: server seconds; the distress stops run on the server's clock). */
export function signals(m: Meters, nowS: number): Signals {
    const lying = m.lyingUntil > nowS;
    const distressed = m.stamina < 0.15;
    const stop = distressed && ((nowS % DISTRESS_PERIOD_S) + DISTRESS_PERIOD_S) % DISTRESS_PERIOD_S < DISTRESS_STOP_S;
    const exhausted = m.stamina < 0.35;
    return {
        breathless: m.stamina < 0.6,
        exhausted,
        distressed,
        held: lying || stop,
        lying,
        uncomfortable: m.exposure > 0.3,
        distressedByPlace: m.exposure > 0.6,
        inDanger: m.exposure > 0.9,
        noRun: exhausted,
        walkFactor: exhausted ? 0.6 : 1
    };
}

/**
 * PC-FEEL (coordinator 70: "a tired swimmer floats or bottles; it never plays a land lie in water"): the clip of one
 * lying exhausted (E = 0): on land, down on the ground; in the water (paddling, swimming), resting where
 * it floats (a seal bottling, an otter on its back, a duck sitting on the water).
 */
export function restClip(mode: Mode): Clip {
    return mode === "paddle" || mode === "swim" ? "rest" : "lie";
}
