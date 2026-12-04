/**
 * SEAHORSE (the owner, 12-05: "check seahorses' locomotion is natural and as realistic as possible; if not give it a
 * signature player control and overall locomotion"). Before this a common seahorse (16 cm) was steered like any
 * fin-driven fish: a 1.67 m/s burst (ten body lengths a second), 0.19 m/s cruising, rising at 0.8 m/s nose up, its body
 * waving side to side, never holding on to anything.
 *
 * What a seahorse does (Hippocampus):
 * - It swims upright, driven by its dorsal fin, which beats about 30-42 times a second (Ashley-Ross 2002, J. Exp. Zool.
 *   293:561, the mechanical properties of the dorsal fin muscle of seahorse and pipefish; the fin's engine, Consi et al. 2001, J. Morphol. 248:80);
 *   its pectoral fins steer. Too fast to see: a shimmer.
 * - It is among the slowest fish there are: the dwarf seahorse's top speed is about 1.5 m an hour; the larger species
 *   cruise at a few centimetres a second (the owner's brief: about 0.01-0.1 m/s). It hunts by ambush, a head strike, not
 *   by speed (Van Wassenbergh et al. 2008, J. R. Soc. Interface 5:285, a syngnathid's head strike in a few
 *   milliseconds, powered by elastic recoil).
 * - It rises and sinks by its swim bladder, upright, slowly.
 * - It spends most of its time holding on with its prehensile tail round seagrass, coral, a sponge or any stem, upright
 *   stems most of all (MarLIN, Hippocampus hippocampus; holdfast choice: vertical, cylindrical holdfasts), and lets go to
 *   drift or swim a little way to the next (Foster & Vincent 2004, J. Fish Biol. 65:1, the life history and ecology of
 *   seahorses: weak swimmers, site-faithful, home ranges of a few to some hundred square metres).
 * - It swims poorly against a current: off its hold it drifts with the water.
 *
 * So here: its paces (`seahorsePaces`), its bladder's rise and sink, a gentle current the same for the page and the server
 * (`seaCurrentAt`, pure in place and time) that carries it when it is not holding on, and its holds: the reef's upright
 * growth near it, else the bed itself (`holdfastTarget`), and the steering onto one (`holdSteer`). Pure: the page, the
 * server and the tests run the same.
 */

/** A seahorse by its slug (Hippocampus: the common, the pot-bellied and the pygmy seahorse). */
export function isSeahorse(slug: string | null | undefined): boolean {
    return Boolean(slug && /(^|-)seahorse$/.test(slug));
}

export type SeahorsePaces = {
    /** What it keeps up, swimming upright on its dorsal fin (m/s). */
    cruise: number;
    /** Its best, a few seconds (m/s): paid from the burst bucket like any swimmer's. */
    dash: number;
    /** Up or down by its swim bladder (m/s). */
    bladder: number;
};

/**
 * Its paces for its length `D` (m): cruising at a third of a body length a second, at most 8 cm/s; a dash of 0.8 lengths a
 * second, at most 15 cm/s; rising or sinking a quarter length a second, at most 4 cm/s (est. within the brief's 0.01-0.1
 * m/s: a 16 cm common seahorse cruises at 5.6 cm/s, a 2 cm pygmy at 7 mm/s).
 */
export function seahorsePaces(D: number): SeahorsePaces {
    const L = Math.max(D, 0.01);
    return {cruise: Math.min(0.08, 0.35 * L), dash: Math.min(0.15, 0.8 * L), bladder: Math.min(0.04, 0.25 * L)};
}

/** The current's strongest (m/s): a gentle tidal flow over a sheltered bed. */
export const CURRENT_MAX = 0.02;
/** How long the tide's turn takes here (s): the current swings round over ten minutes (game time, not a 12.4 h tide). */
export const CURRENT_TURN_S = 600;

/**
 * The water's flow at (x, z) at time `t` (s): a slow swing of direction (a tide's turn, varying a little from place to
 * place), its strength between 0.3 and 1 of `CURRENT_MAX`. The same everywhere it is asked (the page, the server, a test).
 */
export function seaCurrentAt(x: number, z: number, t: number): {x: number; z: number} {
    const turn = (2 * Math.PI * t) / CURRENT_TURN_S;
    const heading = 1.1 * Math.sin(turn + 0.013 * x) + 0.4 * Math.sin(0.37 * turn + 0.011 * z) + 0.7;
    const strength = CURRENT_MAX * (0.65 + 0.35 * Math.sin(turn * 2.3 + 0.017 * (x - z)));
    return {x: Math.sin(heading) * strength, z: Math.cos(heading) * strength};
}

/**
 * Its velocity over the ground (m/s): its own swimming plus the current, held to `cap` (the server's: what it may cover
 * in a step whatever carries it). Holding on, none.
 */
export function withCurrent(own: {x: number; z: number}, current: {x: number; z: number}, cap: number): {x: number; z: number} {
    const vx = own.x + current.x;
    const vz = own.z + current.z;
    const v = Math.hypot(vx, vz);
    if (v <= cap || v === 0) return {x: vx, z: vz};
    return {x: (vx * cap) / v, z: (vz * cap) / v};
}

/** Its holds by kind: what grows upright and narrow enough for its tail to wrap (not a table coral, a brain, a boulder). */
export const HOLDFAST_KINDS: ReadonlySet<string> = new Set(["seagrass", "kelp", "fan", "branching", "tube_sponge", "anemone"]);

/** Something it could hold on to: a reef item's foot and how tall it stands (m). */
export type Holdfast = {kind: string; x: number; y: number; z: number; height: number};

export type HoldTarget = {
    /** Where its body is held: beside the stem, at a height on it (or just over the bed). */
    x: number;
    y: number;
    z: number;
    /** What it holds: a stem, or the bed (no stem near). */
    on: "stem" | "bed";
    kind: string;
    /** On a stem: the heading with its back to the stem (its tail curls round it behind it); null on the bed. */
    face: number | null;
    /** On a stem: the stem's foot (x, z). */
    stem: {x: number; z: number} | null;
};

/** How far round it looks for a hold when F is pressed (m): it swims there at its pace. */
export const HOLD_LOOK_M = 1.2;
/** Idle this long (s) with a hold in `AUTO_HOLD_M`, it takes hold by itself. */
export const AUTO_HOLD_S = 2;
export const AUTO_HOLD_M = 0.35;

/**
 * The hold F would take from `at` (its base): the nearest upright stem in `HOLD_LOOK_M` (across, and up or down to where it
 * grips), gripped at its own height where
 * the stem reaches (between a sixth and four fifths of the stem up), its body a little to the side of the stem; else the
 * bed under it (it grips the bottom: rubble, a shell, the sand's grass), its base just over it. Null with neither (no bed
 * in reach of a short dive: deeper than `HOLD_LOOK_M` under it).
 */
export function holdfastTarget(near: readonly Holdfast[], at: {x: number; y: number; z: number}, D: number, bed: number): HoldTarget | null {
    let best: HoldTarget | null = null;
    let bd = Infinity;
    const side = Math.max(D * 0.25, 0.01);
    for (const h of near) {
        if (!HOLDFAST_KINDS.has(h.kind) || h.height <= 0) continue;
        const across = Math.hypot(h.x - at.x, h.z - at.z);
        if (across > HOLD_LOOK_M) continue;
        const lo = h.y + h.height / 6;
        const hi = h.y + Math.max(h.height * 0.8, h.height / 6);
        const y = Math.min(Math.max(at.y, lo), hi);
        // (No further up or down than across: a stem far below is a long sink by its bladder.)
        if (Math.abs(y - at.y) > HOLD_LOOK_M) continue;
        const d = Math.hypot(across, (y - at.y) * 1.5);
        if (d < bd) {
            bd = d;
            // (Beside it on the side it comes from; straight over it, to its east.)
            const ux = across > 1e-6 ? (at.x - h.x) / across : 1;
            const uz = across > 1e-6 ? (at.z - h.z) / across : 0;
            best = {x: h.x + ux * side, y, z: h.z + uz * side, on: "stem", kind: h.kind, face: Math.atan2(ux, uz), stem: {x: h.x, z: h.z}};
        }
    }
    if (best) return best;
    if (at.y - bed > HOLD_LOOK_M) return null;
    return {x: at.x, y: bed + Math.max(BED_HOLD_M, D * 0.1), z: at.z, on: "bed", kind: "bed", face: null, stem: null};
}

/** Its base over the bed holding on to the bottom (m): just over a swimmer's floor (`rules.ts` SWIM_FLOOR_CLEAR, 5 cm). */
export const BED_HOLD_M = 0.06;

/** Within this of its hold (m, and its body's size), it takes it. */
export function holdReach(D: number): number {
    return Math.max(0.04, D * 0.25);
}

/** The steering onto a hold: toward it, slowing as it comes, up or down by its bladder; null once there (it holds on). */
export type HoldInput = {dirX: number; dirZ: number; amount: number; vertical: number};
export function holdSteer(s: {x: number; y: number; z: number}, to: HoldTarget, D: number): HoldInput | null {
    const hd = Math.hypot(to.x - s.x, to.z - s.z);
    const dy = to.y - s.y;
    if (hd <= holdReach(D) && Math.abs(dy) <= holdReach(D)) return null;
    return {
        dirX: hd > 1e-6 ? (to.x - s.x) / hd : 0,
        dirZ: hd > 1e-6 ? (to.z - s.z) / hd : 0,
        amount: hd <= holdReach(D) * 0.5 ? 0 : Math.min(1, 0.25 + hd / Math.max(D, 0.05)),
        vertical: Math.max(-1, Math.min(1, dy / Math.max(D * 0.5, 0.03)))
    };
}

/** The HUD's words. */
export const HOLD_WORDS = {aim: "Swimming to a hold", holding: "Holding on: move to let go", hint: "F: hold on", none: "Nothing to hold on to here"} as const;

/**
 * A wild seahorse drawn on its water loop (not on a schedule: an aquarium's, the reef's fallback): it holds on for
 * `WILD_HOLD_S`, then lets go and drifts on round its small loop for `WILD_DRIFT_S` (three quarters of its time held:
 * "mostly anchored"), each on its own phase (`seed` 0..1).
 */
export const WILD_HOLD_S = 90;
export const WILD_DRIFT_S = 30;
const WILD_CYCLE_S = WILD_HOLD_S + WILD_DRIFT_S;
/** Letting go and taking hold ease over this long (s). */
const WILD_EASE_S = 3;

function cycleAt(t: number, seed: number): {n: number; u: number} {
    const s = t + seed * WILD_CYCLE_S;
    const n = Math.floor(s / WILD_CYCLE_S);
    return {n, u: s - n * WILD_CYCLE_S};
}

/** How far it is drifting now (0 held, 1 drifting), eased at either end. */
export function wildDrifting(t: number, seed: number): number {
    const {u} = cycleAt(t, seed);
    if (u < WILD_HOLD_S) return 0;
    const into = u - WILD_HOLD_S;
    return Math.min(1, into / WILD_EASE_S, (WILD_DRIFT_S - into) / WILD_EASE_S);
}

/**
 * The seconds it has spent drifting by `t` (s): its loop's angle and its depth's slow cycle run on this clock, so held
 * it stays where it is, up and down too. Continuous and never decreasing; ignores the eases (a few centimetres).
 */
export function wildDriftClock(t: number, seed: number): number {
    const {n, u} = cycleAt(t, seed);
    return n * WILD_DRIFT_S + Math.max(0, u - WILD_HOLD_S);
}

/** Its small loop's radius (m, drawn): its home range is a few square metres (Foster & Vincent 2004). */
export function wildLoopRadius(seed: number, length: number): number {
    return 0.25 + seed * 0.4 + length * 2;
}

/**
 * How long it may take to swim to a hold before it gives up (s): half as long again as its cruise and its bladder need
 * for the way there, and five seconds more, at most a minute.
 */
export function holdTrySeconds(from: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}, D: number): number {
    const p = seahorsePaces(D);
    const need = Math.max(Math.hypot(to.x - from.x, to.z - from.z) / p.cruise, Math.abs(to.y - from.y) / p.bladder);
    return Math.min(60, 5 + 1.5 * need);
}

/** Where a steered seahorse starts (m over the bed): down among the seagrass, where the wild ones are drawn (`sea-depth.ts` reef band). */
export const START_OVER_BED_M = 0.15;

/** The heading with its back to a stem from where it holds (its target's own where it is on the stem's axis). */
export function faceFrom(at: {x: number; z: number}, to: HoldTarget): number | null {
    if (!to.stem) return null;
    const dx = at.x - to.stem.x;
    const dz = at.z - to.stem.z;
    return Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : to.face;
}
