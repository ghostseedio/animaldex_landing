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

export type Porpoise = {speed: number; angle: number; time: number; length: number; height: number; vy: number; every: number};

const rows = (table as unknown as {species: Record<string, [number, number | null, number, number]>}).species;
const ratio = (table as {burst_over_cruise: number}).burst_over_cruise;
const leap = (table as {leap: {angle_deg: number; share_of_distance: number}}).leap;

/** The leap's arc at this speed (m/s). */
export function porpoiseLeap(speed: number): Porpoise {
    const angle = (leap.angle_deg * Math.PI) / 180;
    const vy = speed * Math.sin(angle);
    const time = (2 * vy) / G;
    const length = speed * Math.cos(angle) * time;
    return {speed, angle, time, length, height: (vy * vy) / (2 * G), vy, every: length / leap.share_of_distance};
}

export function wingSwimOf(slug: string): WingSwim | null {
    const row = rows[slug];
    if (!row) return null;
    const [cruise, diveDepth, porpoises, strokeHz] = row;
    const burst = cruise * ratio;
    return {cruise, burst, diveDepth, strokeHz, porpoise: porpoises ? porpoiseLeap(burst) : null};
}
