/**
 * Wing-propelled swimmers (penguins) under water: their measured cruise, a burst, the deepest they dive and their
 * porpoising leap, from `wing-swim.json` (every number cited there; null where nothing was found, and the scene's own
 * rule stands). PETS-RIG stage 15, owner 2026-12-01: "i should be able to swim with a penguin".
 *
 * The porpoising leap is ballistic: out of the water at its burst speed and the measured mean angle (32 deg, Hui 1987),
 * so its time in the air is 2 v sin a / g, its length v cos a times that and its height (v sin a)^2 / 2g; a leap comes
 * once every leap length / 0.038 metres of a porpoising run (leaps are 3.8% of the distance, Yoda et al. 1999).
 */

import table from "@/ark-scene/locomotion/wing-swim.json";
import dolphins from "@/ark-scene/locomotion/dolphin-leap.json";

const G = 9.81;

export type WingSwim = {
    /** Cruising swim (m/s, measured or the measured penguins' mean). */
    cruise: number;
    /** A burst (m/s): the cruise times the porpoising Adelies' speed over their cruise. */
    burst: number;
    /** The deepest it dives (m), or null where no measurement was found. */
    diveDepth: number | null;
    /** Its stroke (Hz): the rig's own swim clip beats at this. */
    strokeHz: number;
    /** Its porpoising leap, where it is seen porpoising; else null. */
    porpoise: Porpoise | null;
};

export type Porpoise = {
    speed: number;
    angle: number;
    time: number;
    length: number;
    height: number;
    vy: number;
    every: number;
    /** A leap's share of a porpoising run's distance (penguins 0.038, Yoda 1999; dolphins 1/3, Weihs 2002). */
    share: number;
    /** It leaps only at this speed or faster (m/s): a dolphin's crossover (Au & Weihs 1980); a penguin's 0. */
    from: number;
};

const rows = (table as unknown as {species: Record<string, [number, number | null, number, number]>}).species;
const ratio = (table as {burst_over_cruise: number}).burst_over_cruise;
const leap = (table as {leap: {angle_deg: number; share_of_distance: number}}).leap;

/** The leap's arc at this speed (m/s): a penguin's by default (32 deg, 3.8% of the run); `kind` another's angle and share. */
export function porpoiseLeap(speed: number, kind?: Pick<Porpoise, "angle" | "share" | "from">): Porpoise {
    const angle = kind?.angle ?? (leap.angle_deg * Math.PI) / 180;
    const share = kind?.share ?? leap.share_of_distance;
    const vy = speed * Math.sin(angle);
    const time = (2 * vy) / G;
    const length = speed * Math.cos(angle) * time;
    return {speed, angle, time, length, height: (vy * vy) / (2 * G), vy, every: length / share, share, from: kind?.from ?? 0};
}

/** Its climb out of the water (m/s) from `under` metres under the surface, to top its arc `leap.height` over it. */
export function porpoiseLaunchVy(leap: Pick<Porpoise, "vy" | "height">, under: number): number {
    return Math.sqrt(leap.vy * leap.vy + 2 * G * Math.max(under, 0));
}

/** The fastest climb or fall (m/s) a porpoiser's leap reaches: from a body length under its arc's top (the server's depth-rate check). */
export function porpoiseVyMax(p: Pick<Porpoise, "vy" | "height">, D: number): number {
    return porpoiseLaunchVy(p, Math.max(D, 0.6));
}

const DOLPHIN = dolphins as {crossover_m_s: number; angle_deg: number; share_of_distance: number; species: string[]};
const DOLPHINS: ReadonlySet<string> = new Set(DOLPHIN.species);

/**
 * PC-FEEL (signature movement 14): a dolphin's porpoising leap at its top swim (m/s), from `dolphin-leap.json` (oceanic
 * dolphins by family, the leap cited there); null for any other kind, or one whose top swim never reaches the crossover.
 */
export function dolphinLeapOf(slug: string, topSwim: number): Porpoise | null {
    if (!DOLPHINS.has(slug) || !(topSwim >= DOLPHIN.crossover_m_s)) return null;
    return porpoiseLeap(topSwim, {angle: (DOLPHIN.angle_deg * Math.PI) / 180, share: DOLPHIN.share_of_distance, from: DOLPHIN.crossover_m_s});
}

export function wingSwimOf(slug: string): WingSwim | null {
    const row = rows[slug];
    if (!row) return null;
    const [cruise, diveDepth, porpoises, strokeHz] = row;
    const burst = cruise * ratio;
    return {cruise, burst, diveDepth, strokeHz, porpoise: porpoises ? porpoiseLeap(burst) : null};
}
