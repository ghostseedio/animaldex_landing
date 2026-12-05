/**
 * The Ark's footsteps and water sounds (PERF 12-04, the owner: "footstep sounds and splashing effects and sounds when
 * animals go from land to water, like wolf running into the water"). Pure: what each sound is; `ark-audio.ts` makes
 * it, after the viewer's tap only, like the calls.
 *
 * Every one is synthesised in the browser (filtered noise, shaped): nothing is downloaded and no recording is used, so
 * there is no third-party licence (the Sounds panel says so: `SYNTH_CREDIT`, docs/ark-credits.md).
 *
 * - A step falls where the footprints' stride falls (`traces.ts`: one each `length * 0.32` m on its feet), so a
 *   galloping horse's steps come as fast as its prints, the same for every viewer.
 * - Its foot by its body: hooves (the ungulates), pads (the other mammals), claws (reptiles, turtles, crabs and
 *   insects on foot), a bird's hop; none for those without feet (snakes, fish, whales).
 * - Its ground by where the foot is: grass, leaf litter, soil, sand, rock, mud, snow, a floor (wood or boards), shallow
 *   water.
 * - Only the nearest few animals' steps (the tier's cap), and always the steered one's, quieter with distance.
 * - In the water: a splash as one goes in (louder and longer with its size and speed), paddling while it swims at the
 *   top, and a shake-off as a furry one comes out.
 * - SWIM STROKES (lane CALLS, coordinator 70, 12-05, for ANIMATIONS' strokes): one slosh at each stroke of a foreleg
 *   (or a foot, a tail beat, a set of rowing legs), on the stroke the rig is drawn making (`index.ts`, the posed
 *   paddle's half cycles), by its weight (`strokeMass`): a tiger's heavy gulping strokes, a dog's quick lighter ones, a
 *   macaque's light ones; a duck's feet a quiet paddle under the surface; a crocodile's sculling tail a soft swirl; an
 *   insect's rowing nothing a person could hear. A walker's going in fast and deep is a plunge (`ENTRY_DEEP`).
 * - SWATTED: the host's blow (`live-bites.ts` swatMove): a person's hand a sharp slap; a cow's tail a soft swish; a
 *   dog's or a bird's snap a small click of the jaws or the bill; a horse's skin twitch nothing.
 */

import type {SurfaceKind} from "@/ark-scene/sampler";
import type {ArkSoundTier} from "@/lib/ark-sound";

export type StepFoot = "hoof" | "pad" | "claw" | "hop";
export type StepGround = "grass" | "leaves" | "soil" | "sand" | "rock" | "mud" | "snow" | "floor" | "shallow";
export type FxKind = "step" | "splash" | "paddle" | "shake" | "stroke" | "swat";
/** A swim stroke's family (`locomotion/paddle-pose.ts` StrokeFamily; "own": a rig's own baked paddle). */
export type FxStroke = "dog" | "bird" | "tucked" | "row" | "own";
/** A host's blow at a mosquito (`live-bites.ts` swatMove's state): its sound; a skin twitch has none. */
export type FxSwat = "slap" | "swish" | "snap";

/** One sound to make: when (shared ms), where, of what. `size` is the animal's length (m), `strength` 0…1. */
export type ArkFxSound = {kind: FxKind; id: string; at: number; x: number; y: number; z: number; size: number; strength: number; foot?: StepFoot; ground?: StepGround; steered?: boolean; /** A stroke's family, and the swimmer's weight (kg). */ stroke?: FxStroke; massKg?: number; /** A swat's sound. */ swat?: FxSwat};

/** The Sounds panel's line for them (no recording, nothing to credit but the making). */
export const SYNTH_CREDIT = {text: "Footsteps, splashes, swim strokes, paddling, swats and shake-offs: synthesised in the browser (no recordings)", page: null, license: "AnimalDex's own (no third-party audio)"} as const;

/** Animals whose steps are heard at once (besides the steered one), and the sounds sounding at once, by tier. */
export const FX_TIERS: Record<ArkSoundTier, {walkers: number; voices: number}> = {
    high: {walkers: 4, voices: 10},
    medium: {walkers: 3, voices: 7},
    low: {walkers: 2, voices: 5}
};

/** Steps past this (m) are not heard; a splash carries further. */
export const STEP_HEARD = 22;
export const SPLASH_HEARD = 45;
/** A swim stroke is heard to here (m): a slosh carries less than a plunge. A swat's slap: as a step. */
export const STROKE_HEARD = 30;
/** How far each kind of sound is heard (m). */
export const fxHeard = (kind: FxKind) => (kind === "step" || kind === "swat" ? STEP_HEARD : kind === "stroke" ? STROKE_HEARD : SPLASH_HEARD);
/** A walker going in faster than this (m/s) where the water is over its legs: a plunge, not a wade (ENTRY's strength 1). */
export const ENTRY_DEEP = 2.5;

/**
 * A swimmer's weight as its strokes sound (0.05 … 2.2): the cube root of its mass against a 30 kg dog's (a stroke's
 * water moved goes with the limb's size, the cube root of the weight): a 200 kg tiger about 1.9, a 25 kg dog about 0.94,
 * an 8 kg macaque about 0.64, a 1 kg duck about 0.32, a water beetle the least.
 */
export const strokeMass = (massKg: number) => Math.min(Math.max(Math.cbrt(Math.max(massKg, 0) / 30), 0.05), 2.2);
/** Each stroke family's loudness against a mammal's paddle: a duck's feet under the water, a tail's scull, an insect's legs on the film. */
export const STROKE_LOUD: Record<FxStroke, number> = {dog: 1, own: 0.8, tucked: 0.45, bird: 0.3, row: 0.04};

const HOOFED = /(^|-)(horse|pony|zebra|donkey|ass|mule|cow|cattle|ox|bull|calf|bison|buffalo|yak|gaur|banteng|deer|elk|wapiti|moose|reindeer|caribou|muntjac|chital|sambar|antelope|gazelle|impala|springbok|kudu|eland|oryx|gemsbok|addax|nyala|bongo|duiker|dik-dik|klipspringer|wildebeest|gnu|hartebeest|topi|waterbuck|kob|lechwe|reedbuck|sable|roan|okapi|giraffe|camel|dromedary|llama|alpaca|vicuna|guanaco|goat|ibex|markhor|tahr|chamois|sheep|mouflon|bighorn|argali|takin|musk-ox|muskox|pronghorn|saiga|chevrotain|pig|boar|hog|warthog|peccary|babirusa|rhinoceros|rhino|tapir|hippopotamus|hippo)(-|$)/;
const FOOTLESS = new Set(["snake", "legless", "fish", "eel", "ray", "cetacean", "jellyfish", "string", "flying_insect"]);
const CLAWED = new Set(["reptile", "turtle", "arthropod"]);
const BIRDS = new Set(["bird", "walking_bird", "flying_bird"]);

/** Its foot, by its body plan and its kind (its model's slug); null: no steps. */
export function footOf(plan: string, slug: string): StepFoot | null {
    if (FOOTLESS.has(plan)) return null;
    if (BIRDS.has(plan)) return "hop";
    if (CLAWED.has(plan)) return "claw";
    if (plan === "frog") return "pad";
    return HOOFED.test(slug) ? "hoof" : "pad";
}

/** The wild ground's sound (`sampler.ts` surfaceAt): water over it is shallow water. */
export function groundOfSurface(surface: SurfaceKind, waterDepth: number): StepGround {
    if (waterDepth > 0.01) return "shallow";
    switch (surface) {
        case "forest_floor":
            return "leaves";
        case "soil":
        case "tilled":
            return "soil";
        case "sand":
        case "wet_sand":
            return "sand";
        case "rock":
            return "rock";
        case "mud":
            return "mud";
        case "snow":
            return "snow";
        case "seabed":
        case "lakebed":
            return "shallow";
        default:
            return "grass";
    }
}

/** The town's ground's sound (`islands/town/ground.ts` TOWN_SURFACES): its square is paved, its woods leaf litter. */
export function groundOfTown(surface: string): StepGround {
    switch (surface) {
        case "square":
            return "rock";
        case "sand":
        case "shore":
        case "desert":
            return "sand";
        case "mud":
        case "bank":
            return "mud";
        case "water":
        case "sea":
            return "shallow";
        case "wood":
        case "orchard":
            return "leaves";
        case "farmyard":
        case "zoo":
        case "allotment":
        case "field":
        case "savanna":
            return "soil";
        default:
            return "grass";
    }
}

/** Whose steps are heard: the steered one's always, then the nearest `walkers` others (by distance, then id). */
export function heardWalkers(walkers: ReadonlyArray<{id: string; distance: number; steered?: boolean}>, tier: ArkSoundTier): Set<string> {
    const out = new Set<string>();
    for (const w of walkers) if (w.steered && w.distance <= STEP_HEARD) out.add(w.id);
    const near = walkers.filter((w) => !w.steered && w.distance <= STEP_HEARD).sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const w of near.slice(0, FX_TIERS[tier].walkers)) out.add(w.id);
    return out;
}

/** A small deterministic number 0…1 from a sound's id and moment (the step's own variation, the same every time). */
export function fxJitter(id: string, at: number): number {
    let h = 2166136261 ^ Math.round(at);
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * How one sound is made from noise: a filter (its type, centre and Q, the centre gliding to `endHz`), an attack and a
 * decay (s), a level (before distance), a tremolo (Hz, a shake's rattle; 0 none), and a low thump under it (a hoof's
 * weight; Hz, 0 none). Bigger animals are lower and louder; faster ones louder; a step on hard ground short and bright,
 * on soft ground dull and longer; in water a hiss that falls.
 */
export type FxTone = {filter: "bandpass" | "lowpass" | "highpass"; hz: number; endHz: number; q: number; attack: number; decay: number; level: number; tremolo: number; thumpHz: number};

const GROUND_TONE: Record<StepGround, {hz: number; q: number; decay: number; level: number; filter: FxTone["filter"]}> = {
    grass: {hz: 2600, q: 0.7, decay: 0.07, level: 0.32, filter: "bandpass"},
    leaves: {hz: 3200, q: 0.6, decay: 0.1, level: 0.38, filter: "bandpass"},
    soil: {hz: 900, q: 0.8, decay: 0.06, level: 0.4, filter: "bandpass"},
    sand: {hz: 1800, q: 0.5, decay: 0.09, level: 0.3, filter: "bandpass"},
    rock: {hz: 2200, q: 2.2, decay: 0.035, level: 0.5, filter: "bandpass"},
    mud: {hz: 420, q: 1.4, decay: 0.12, level: 0.42, filter: "lowpass"},
    snow: {hz: 1300, q: 1.1, decay: 0.11, level: 0.36, filter: "bandpass"},
    floor: {hz: 380, q: 3.5, decay: 0.05, level: 0.5, filter: "bandpass"},
    shallow: {hz: 1500, q: 0.6, decay: 0.16, level: 0.42, filter: "highpass"}
};

const FOOT_TONE: Record<StepFoot, {pitch: number; level: number; decay: number; thump: boolean}> = {
    hoof: {pitch: 1.25, level: 1.25, decay: 0.75, thump: true},
    pad: {pitch: 0.7, level: 0.7, decay: 1, thump: false},
    claw: {pitch: 2, level: 0.55, decay: 0.6, thump: false},
    hop: {pitch: 1.6, level: 0.4, decay: 0.7, thump: false}
};

/** A body's size factor: 0.2 (a mouse) … 1.6 (an elephant), by length. */
const sizeOf = (length: number) => Math.min(Math.max(Math.sqrt(Math.max(length, 0.02) / 1.4), 0.2), 1.6);

export function fxTone(sound: Pick<ArkFxSound, "kind" | "size" | "strength" | "foot" | "ground" | "stroke" | "massKg" | "swat">, jitter = 0.5): FxTone {
    const size = sizeOf(sound.size);
    const vary = 0.9 + jitter * 0.2;
    if (sound.kind === "splash") {
        // A plunge: a broad hiss falling from bright to dull, longer and louder with its size and speed.
        const s = Math.min(Math.max(sound.strength, 0), 1);
        if (sound.massKg !== undefined) {
            // (A plunge by its weight: a tiger's is deep and long, a macaque's a light slap of water.)
            const m = strokeMass(sound.massKg);
            return {filter: "lowpass", hz: (5600 - Math.min(m, 2) * 1300) * vary, endHz: 420 + 300 * (1 - s), q: 0.8, attack: 0.006, decay: 0.2 + 0.4 * s * Math.min(m, 2), level: Math.min(0.3 + 0.55 * s * Math.min(m, 1.8), 1.1), tremolo: 0, thumpHz: m > 0.9 && s > 0.5 ? 80 / m : 0};
        }
        return {filter: "lowpass", hz: (5200 - size * 1400) * vary, endHz: 500 + 300 * (1 - s), q: 0.8, attack: 0.008, decay: 0.25 + 0.45 * s * Math.min(size, 1.2), level: Math.min(0.35 + 0.55 * s * size, 1.1), tremolo: 0, thumpHz: size > 0.8 ? 70 / size : 0};
    }
    if (sound.kind === "stroke") {
        // A slosh: water pushed back by a limb, bright and falling to dull ("a gulp" in a heavy one, a low thump under it),
        // longer and lower with its weight; quick and light in a small one.
        const m = strokeMass(sound.massKg ?? 30 * Math.pow(Math.max(sound.size, 0.02) / 1.1, 3));
        const loud = STROKE_LOUD[sound.stroke ?? "dog"];
        const level = Math.min(0.5 * Math.pow(m, 1.2) * loud * (0.85 + 0.3 * Math.min(Math.max(sound.strength, 0), 1)), 0.95);
        const hz = (1750 / Math.sqrt(m)) * vary;
        return {filter: "bandpass", hz: Math.min(hz, 5200), endHz: Math.max(hz * 0.4, 260), q: sound.stroke === "bird" ? 1.4 : 0.9, attack: 0.012 + 0.02 * Math.min(m, 2), decay: 0.08 + 0.17 * Math.min(m, 2), level, tremolo: 0, thumpHz: m > 1.2 ? 85 / m : 0};
    }
    if (sound.kind === "swat") {
        if (sound.swat === "slap") return {filter: "bandpass", hz: 2600 * vary, endHz: 1400, q: 0.8, attack: 0.0015, decay: 0.035, level: 0.85, tremolo: 0, thumpHz: 190};
        // (A tail's swish: air through hair, rising and falling over a third of a second.)
        if (sound.swat === "swish") return {filter: "bandpass", hz: 700 * vary, endHz: 2400, q: 1.2, attack: 0.12, decay: 0.1, level: 0.22, tremolo: 0, thumpHz: 0};
        return {filter: "highpass", hz: 3400 * vary, endHz: 3000, q: 1.5, attack: 0.001, decay: 0.015, level: 0.18, tremolo: 0, thumpHz: 0};
    }
    if (sound.kind === "paddle") {
        return {filter: "bandpass", hz: (1400 - size * 300) * vary, endHz: 700, q: 0.9, attack: 0.02, decay: 0.16 + 0.08 * size, level: 0.22 + 0.12 * Math.min(size, 1.2), tremolo: 0, thumpHz: 0};
    }
    if (sound.kind === "shake") {
        // Drops flung off: a rattle of bright spray for most of a second.
        return {filter: "highpass", hz: 2400 * vary, endHz: 1800, q: 0.7, attack: 0.05, decay: 0.65, level: 0.3 + 0.1 * Math.min(size, 1.2), tremolo: 11 + jitter * 3, thumpHz: 0};
    }
    const ground = GROUND_TONE[sound.ground ?? "grass"];
    const foot = FOOT_TONE[sound.foot ?? "pad"];
    // (A hoof on a soft ground is a dull thud; on rock or a floor a clop.)
    const hard = sound.ground === "rock" || sound.ground === "floor";
    const hz = Math.min(Math.max((ground.hz * foot.pitch * vary) / Math.sqrt(size), 120), 9000);
    const run = Math.min(Math.max(sound.strength, 0), 1);
    return {
        filter: ground.filter,
        hz,
        endHz: hz * (sound.ground === "shallow" ? 0.6 : 0.85),
        q: ground.q * (foot.thump && hard ? 1.6 : 1),
        attack: 0.003,
        decay: ground.decay * foot.decay * (0.8 + 0.4 * Math.min(size, 1.4)),
        level: Math.min(ground.level * foot.level * size * (0.75 + 0.5 * run), 1),
        tremolo: 0,
        thumpHz: foot.thump ? (hard ? 160 : 95) / Math.sqrt(size) : 0
    };
}
