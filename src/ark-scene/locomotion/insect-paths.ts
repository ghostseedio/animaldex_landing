/**
 * Lane PC-FEEL (owner 12-04): a flying insect's path by its kind, the same for the steered mover (`ark-control/movement.ts`,
 * page and server) and the wild flyers (the scene narrates the engine's air legs with it, seeded by the animal and the
 * shared clock, so every viewer sees the same). Styles from the catalogue's order and family, each with its flight study
 * (`insect-paths.json`, `scripts/ark-insect-paths.mts`):
 *   erratic  mosquitoes, midges: loops and jinks round where it holds, any way at once; steered, the stick moves it any
 *            way without turning first, and held still it keeps jittering on the spot
 *   saccade  house flies, blowflies, bees, wasps: straight segments, turns in quick snaps (saccades) between them
 *   hover    hoverflies, bee flies, hawkmoths: hang still, dart (sideways or back as readily as forwards), turn in snaps
 *   bob      butterflies and weak fliers: a bobbing, wandering path
 *   zigzag   moths: a zigzag, casting from side to side
 *   hawk     dragonflies: fast and straight, hovering, sideways and backwards at will
 *   heavy    beetles: direct, slow to turn, a slow heave (ANIMATIONS 12-05, owner: "The ladybird should be able to fly")
 * Birds and bats keep theirs (no row).
 */
import table from "@/ark-scene/locomotion/insect-paths.json";

export type InsectPath = "erratic" | "saccade" | "hover" | "bob" | "zigzag" | "hawk" | "heavy";
const SPECIES = (table as {species: Record<string, InsectPath>}).species;

export function insectPathOf(slug: string): InsectPath | null {
    return SPECIES[slug] ?? null;
}

/** A saccade's turn rate (rad/s, ~1,400°/s: a blowfly's peak is near 4,000°/s, Schilstra & van Hateren 1999). */
export const SACCADE_RATE = 25;
/** It snaps round once the way it wants is this far off its heading (rad, ~11°); until then it keeps straight. */
export const SACCADE_START = 0.2;

/** The air turn rate (rad/s) the mover turns at and the server allows: a saccading or hovering insect's snap. */
export function airTurnRateOf(path: InsectPath | null, turnRate: number): number {
    return path === "saccade" || path === "hover" ? Math.max(SACCADE_RATE, turnRate * 0.8) : path === "heavy" ? turnRate * 0.5 : turnRate * 0.8;
}

const TAU = Math.PI * 2;
const frac = (v: number) => v - Math.floor(v);
/** A seeded number in [0, 1) (the same for every viewer). */
function hash(seed: number, n: number): number {
    const x = Math.sin(seed * 12.9898 * 1000 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
}
/** A smooth wobble in −1…1: two incommensurate sines with seeded phases. */
function wobble(seed: number, k: number, hz: number, t: number): number {
    return 0.62 * Math.sin(TAU * (hz * t + hash(seed, k))) + 0.38 * Math.sin(TAU * (hz * 2.37 * t + hash(seed, k + 50)));
}
/** A triangle wave in −1…1 (straight runs, sharp corners). */
function tri(v: number): number {
    const f = frac(v);
    return f < 0.5 ? 4 * f - 1 : 3 - 4 * f;
}
const smooth = (v: number) => {
    const c = Math.min(Math.max(v, 0), 1);
    return c * c * (3 - 2 * c);
};

// MARK: Steered

export type InsectSteer = {
    /** The heading it turns towards (rad). */
    wantYaw: number;
    /** The way it travels (rad): its heading, or the stick's at once (erratic, hover, hawk). */
    travel: number;
    /** Its target speed when the stick is idle, as a share of its cruise (erratic: it keeps jittering on the spot). */
    idle: number;
    /** How it turns: in snaps (saccade), eased, or slowly (an erratic flyer does not face its way). */
    turn: "saccade" | "ease" | "slow";
    /** Extra climb (m/s): a butterfly's bob, a mosquito's jinks up and down. */
    vy: number;
};

/**
 * One steered step's path for an insect (`movement.ts` finishAir): `want` the stick's way (rad), `yaw` its heading,
 * `t` the mover's clock (s), `length` its body (m).
 */
export function insectSteer(path: InsectPath, want: number, yaw: number, moving: boolean, t: number, length: number): InsectSteer {
    const L = Math.max(length, 0.005);
    switch (path) {
        case "erratic": {
            // Loops round its way: the travel swings up to ~70° either side and back several times a second.
            const jink = 1.2 * wobble(7, 1, 1.6, t);
            const drift = moving ? want : TAU * frac(t * 0.35);
            return {wantYaw: moving ? want : yaw, travel: drift + jink, idle: 0.3, turn: "slow", vy: Math.min(8 * L, 0.5) * wobble(7, 2, 1.3, t)};
        }
        case "saccade":
            return {wantYaw: want, travel: yaw, idle: 0, turn: "saccade", vy: 0};
        case "hover":
            return {wantYaw: want, travel: moving ? want : yaw, idle: 0, turn: "saccade", vy: 0};
        case "hawk":
            return {wantYaw: want, travel: moving ? want : yaw, idle: 0, turn: "ease", vy: 0};
        case "zigzag":
            return {wantYaw: moving ? want + 0.5 * tri(t / 0.9) : yaw, travel: yaw, idle: 0, turn: "ease", vy: 0};
        case "heavy": {
            // Straight at its way, turning slowly (`airTurnRateOf`), the body heaving a little about once a second.
            const amp = Math.min(0.2 * L, 0.02);
            return {wantYaw: want, travel: yaw, idle: 0, turn: "ease", vy: amp * TAU * 1.1 * Math.cos(TAU * 1.1 * t)};
        }
        case "bob": {
            // The body rises and falls about twice a second; the way wanders a little.
            const amp = Math.min(0.5 * L, 0.08);
            return {wantYaw: moving ? want + 0.3 * wobble(11, 1, 0.35, t) : yaw, travel: yaw, idle: 0, turn: "ease", vy: amp * TAU * 2.2 * Math.cos(TAU * 2.2 * t)};
        }
    }
}

// MARK: Wild

/**
 * A wild flyer's path about its engine route at `t` (the shared clock, s), seeded by the animal: offsets in its heading's
 * frame (`side` to its right, `up`, `along` ahead, m) and a yaw offset (rad). Visual only (the route is the engine's);
 * the caller fades it in and out with take-off and landing. `speed` its route speed (m/s).
 */
export function insectPathOffset(path: InsectPath, seed: number, t: number, length: number, speed: number): {side: number; up: number; along: number; yaw: number} {
    const L = Math.max(length, 0.005);
    switch (path) {
        case "erratic": {
            const r = 1.6 * L;
            return {side: r * wobble(seed, 1, 1.7, t), up: 0.9 * L * wobble(seed, 2, 1.1, t), along: r * wobble(seed, 3, 1.3, t), yaw: 0.9 * wobble(seed, 4, 0.6, t)};
        }
        case "saccade": {
            // Straight segments between seeded waypoints to either side, a snap of heading at each corner.
            const T = 0.35;
            const k = t / T + hash(seed, 9);
            const n = Math.floor(k);
            const w0 = 2.5 * L * (2 * hash(seed, n) - 1);
            const w1 = 2.5 * L * (2 * hash(seed, n + 1) - 1);
            const u0 = 0.6 * L * (2 * hash(seed + 1, n) - 1);
            const u1 = 0.6 * L * (2 * hash(seed + 1, n + 1) - 1);
            const f = k - n;
            const lateral = (w1 - w0) / T;
            return {side: w0 + (w1 - w0) * f, up: u0 + (u1 - u0) * f, along: 0, yaw: Math.max(-1.2, Math.min(1.2, Math.atan2(lateral, Math.max(speed, 6 * L))))};
        }
        case "hover":
        case "hawk": {
            // Holds a spot (a hover's small station-keeping), then darts to the next in a tenth of a second or so.
            const T = path === "hover" ? 1.4 : 2.4;
            const k = t / T + hash(seed, 9);
            const n = Math.floor(k);
            const go = smooth((k - n - 0.88) / 0.12);
            const r = (path === "hover" ? 3 : 2) * L;
            const at = (m: number, j: number) => r * (2 * hash(seed + j, m) - 1);
            const jitter = path === "hover" ? 0.25 * L : 0.1 * L;
            return {
                side: at(n, 0) + (at(n + 1, 0) - at(n, 0)) * go + jitter * wobble(seed, 1, 2.1, t),
                up: 0.4 * (at(n, 2) + (at(n + 1, 2) - at(n, 2)) * go) + jitter * wobble(seed, 2, 1.7, t),
                along: path === "hover" ? at(n, 3) + (at(n + 1, 3) - at(n, 3)) * go : 0,
                yaw: 0
            };
        }
        case "zigzag": {
            const P = 0.9;
            const ph = t / P + hash(seed, 9);
            const side = 2 * L * tri(ph);
            const slope = (frac(ph) < 0.5 ? 4 : -4) * 2 * L / P;
            return {side, up: 0.3 * L * wobble(seed, 2, 0.8, t), along: 0, yaw: Math.max(-0.6, Math.min(0.6, Math.atan2(slope, Math.max(speed, 4 * L))))};
        }
        case "heavy":
            return {side: 0.4 * L * wobble(seed, 1, 0.25, t), up: Math.min(0.2 * L, 0.02) * Math.sin(TAU * (1.1 * t + hash(seed, 2))), along: 0, yaw: 0.06 * wobble(seed, 3, 0.25, t)};
        case "bob":
            return {side: 1.2 * L * wobble(seed, 1, 0.4, t), up: Math.min(0.5 * L, 0.08) * Math.sin(TAU * (2.2 * t + hash(seed, 2))), along: 0, yaw: 0.15 * wobble(seed, 3, 0.4, t)};
    }
}
