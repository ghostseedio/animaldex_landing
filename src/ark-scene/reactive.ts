/**
 * The local reactive layer (visual only): what an animal near the camera
 * does moment to moment on top of its shared behaviour. It turns its head to
 * look round, to a sound, to another animal, to the camera; it sees or hears
 * a predator, freezes, calls the alarm and runs for cover, the water, a tree
 * or its herd, and the alarm runs through the group; a predator that is not
 * acting out a server meal watches or stalks its prey and never catches
 * anything; parents put themselves between their young and a threat; a
 * dominant animal drinks first; a sentinel keeps watch while the rest feed;
 * curious, sharp animals come to look at the camera; the young play; rain
 * sends animals to shelter; a squirrel buries a nut and comes back to it.
 *
 * Two layers. The shared layer (`behaviour-schedule.ts`) says where each
 * animal is and what it is broadly doing, from the time and its id, the same
 * for every viewer and the livestream. This layer only adds to it, for the
 * animals close to the camera, and may differ a little between viewers. It
 * never contradicts the shared layer:
 *   - an animal the shared layer has asleep stays asleep (no look, no call;
 *     any offset only eases back) unless something wakes it: asleep it
 *     perceives less (its eyes shut: sight to a few body lengths; hearing
 *     dulled; smell as awake), and a threat inside its flight distance, an
 *     alarm call it hears, its group running, or the camera coming at it
 *     close (by its species' flight distance; a still camera never) wake it
 *     with a start (`woke`, `startled`: the scene's quick get-up). Awake
 *     here, it reacts as any awake animal; calm again a while later, it goes
 *     back to sleep. The ones keeping watch (the shared layer's night watch)
 *     are awake, with all their senses;
 *   - an animal acting out a server event (an act, a moment, the visitor) is
 *     left entirely to it;
 *   - an animal in the air is left to its flight;
 *   - every offset stays inside the animal's envelope round its shared
 *     position (`reactiveEnvelope`), and eases back when the reaction ends.
 * Nothing here decides a meal, a birth or a death, and nothing reaches the
 * server: a stalking predator always stops short (`minGap`).
 *
 * Choices are utility scores: needs that rise and fall (energy, thirst,
 * hunger, safety, company, curiosity, comfort) against the hour, the weather
 * and what is around, weighted by the animal's seeded personality
 * (`animalPersonality`), its intelligence (how many kinds of behaviour it
 * has, `intelligence-profile.ts`) and a seeded, individually-timed noise, so
 * no two animals of a herd do the same thing at the same moment.
 *
 * Pure apart from the state it keeps per animal: given the same inputs and
 * the same frames it does the same thing (the tests rely on it).
 */

import {canEat, type ArkIntelProfile} from "@/ark-scene/intelligence-profile";
import {headLimits as headLimitsOf, lookAngles, stepHead, wrapAngle, type HeadLimits} from "@/ark-scene/head-look";
import {animalPersonality, unit, type ArkPersonality} from "@/lib/ark-clock";
import {alarmLevel} from "@/lib/ark-sound";
import {callRepertoire} from "@/ark-scene/call-repertoire";
import {heardLongCall, type HeardCall} from "@/ark-scene/senses";
import {CALL_GAP_S, contextCall, type ArkCallMemory, type ArkCallRepertoire, type ArkCallSituation, type ArkCallType, type ArkContextCall} from "@/lib/ark-call-context";
import {chaseLeaderAt, chasePursuerAt, crossUnit, divePassAt, familiarDogs, flushAt, hasRole, roundAt, type ChasePath, type CrossRuleId} from "@/ark-scene/cross-reactions";
import {GAIT_CADENCE} from "@/ark-scene/behaviour-profile";
import {locoStyle} from "@/ark-scene/locomotion/styles";

export type Vec3 = {x: number; y: number; z: number};

// MARK: Inputs

/** What the shared layer says now (its pose and its doing). */
export type SharedPose = {
    x: number;
    y: number;
    z: number;
    yaw: number;
    moving: boolean;
    aloft: boolean;
    doing: string;
    /** The place (attach point id) its trip goes to, when it has one: a water edge, a flower, a perch. */
    spot?: string | null;
};

export type ReactiveInput = {
    id: string;
    slug: string;
    plan: string;
    /** Drawn length (m). */
    length: number;
    /** The size and dominance stats (0–100). */
    size: number | null;
    dominance: number | null;
    /** The speed stat (0–100): how fast it runs from a threat (`fleeSpeed`). Missing: the middle of the scale. */
    speed?: number | null;
    /** Its rig's fastest ground clip (`behaviours.json` `gait`): it never runs faster than `gait × GAIT_CADENCE` body lengths a second (its feet would slide). */
    gait?: number | null;
    /**
     * Its walk and run clips' own paces (body lengths a second; `behaviours.json` `walkPace`, `runPace`): an unhurried move
     * (a look closer, a step back, a drift home) goes no faster than its walk's pace cap, the schedule's own rule.
     */
    walkPace?: number | null;
    runPace?: number | null;
    social: string;
    diet: string;
    intel: ArkIntelProfile;
    shared: SharedPose;
    /** The shared layer has it asleep. */
    asleep: boolean;
    /** Acting out a server event (an act, a moment, the visitor): the reactive layer leaves it alone. */
    acting: boolean;
    /** A young one's parent (`ark-age.ts` follow), when it keeps to one. */
    parentId?: string | null;
    /** 0–1 how much it plays (`ark-age.ts`), on top of its species'. */
    youngPlay?: number;
    /** Its head's height above its feet (m). */
    headHeight?: number;
    /** Fixed to its spot (a barnacle, a sponge, a limpet: the behaviour profile's move "sessile"): never moved. */
    sessile?: boolean;
    /** The one the viewer has selected or follows: the camera coming to it never wakes it, and it never watches, comes to
     *  look at or backs off from the camera (it goes about its own day, owner 2026-11-16). */
    watched?: boolean;
    /**
     * Running down its prey (a server meal's chase, `acts.ts`): a threat to everything it could eat and a fright to
     * anything smaller close by, awake or not in the shared layer, noticed at once; they scatter (`SCATTER`).
     */
    chasing?: boolean;
    /** 3.3 batch (A): its species' own defence is a move made on the spot (a ball, a shell, a swollen body, wings flashed: `defence-moves.ts`): with a predator close it stays and does it. SIG-DEFENCE: "cornered", only with one very close (a wolf spider rears when cornered; it runs before that). */
    holds?: boolean | "cornered";
    /** SIG-DEFENCE: its species' own move is made running (a gecko's tail dropped as it escapes, a cottontail's flagged tail): it never pulls in for an "armour" its generated defence list may also name. */
    escapes?: boolean;
    /**
     * PC-FEEL (encounters): the animal this viewer steers (practice or live). The others perceive it where it is drawn
     * (a threat to what it eats, prey to what eats it, kin, a rival); it is never stepped itself (`acting` too).
     */
    steered?: boolean;
    /** PC-FEEL: `acting` only for a recipe of its own (a roost, a dabble: local, not a server event): a predator still breaks it off. */
    recipeOnly?: boolean;
    /** PC-FEEL: practice is on (local only): a flight from the steered animal runs its real length, not a few body lengths. */
    roomy?: boolean;
    /** PC-FEEL: its sex and whether it is grown (a rival, a partner). */
    sex?: "male" | "female" | null;
    adult?: boolean;
    /** PC-FEEL: its kind's breeding season is on now (stored months; none stored: all year). */
    inSeason?: boolean;
    /** PC-FEEL: the steered animal displayed to it: it answers (`court_answer`), moves off (`refuse`), or squares up (`rival`). */
    courted?: {by: string; answer: "receptive" | "refuse" | "rival"} | null;
    /** Lane CALLS: its kind's call repertoire (`call-repertoire.ts`); absent: looked up by its slug. */
    calls?: ArkCallRepertoire;
    /** Cross reactions: it is up off the ground (a branch, a trunk, a wall), not flying: a tree squirrel scolds from there. */
    raised?: boolean;
};

export type ReactiveWeather = {rain: number; wind: number; windDirection: number; fog: number; storm: number; lightning?: number};

export type ReactiveWorld = {
    /** Seconds (world time). */
    now: number;
    dt: number;
    /** The island's hour (0–24). */
    hours: number;
    /** 0 day … 1 full night. */
    night: number;
    weather: ReactiveWeather;
    camera: Vec3 | null;
    /**
     * ARK-CONTACT (the owner, 2026-11-21: "zooming in and out on a resting animal makes it get up and lie back down"):
     * the camera moved this frame only along its line to the point the view looks at (a zoom, the view's target still):
     * the viewer looking closer, not anyone walking at the animals. Its move is no approach.
     */
    cameraZooming?: boolean;
    /** 0 blocked … 1 clear: terrain and dense vegetation between two points (eye heights). */
    sight?: (from: Vec3, to: Vec3) => number;
    /** The nearest refuge of a kind within r of a point, or null. */
    refuge?: (x: number, z: number, kind: RefugeKind, r: number) => {x: number; z: number} | null;
    /** SENSES item 4: the long calls of the last minute (`senses.ts` HeardCall): calm, its own kind turn to one they hear. */
    longCalls?: readonly HeardCall[];
    /** Cross reactions: the town's people out of doors near the camera now (a carer is one at work with the animals). */
    people?: ReadonlyArray<CrossPerson>;
    /** Cross reactions: the real meals being eaten now (`live-meals.ts`): where, and who eats. */
    kills?: ReadonlyArray<{x: number; z: number; eater: string}>;
};

/** Cross reactions: a person out of doors (world x, z), walking or not, at work with the animals or not. */
export type CrossPerson = {x: number; z: number; moving: boolean; carer?: boolean};

export type RefugeKind = "cover" | "water" | "tree" | "shade";

// MARK: Outputs

export type ReactiveAction =
    | "off"
    | "asleep"
    | "aloft"
    | "scan"
    | "feed"
    | "drink"
    | "look_kin"
    | "approach_kin"
    | "groom"
    | "doze"
    | "watch_camera"
    | "investigate_camera"
    | "back_off_camera"
    | "play"
    | "shelter"
    | "use_tool"
    | "cache_bury"
    | "cache_return"
    | "follow_mixed"
    | "wait_turn"
    | "sentinel"
    | "alert"
    | "freeze"
    | "flee"
    | "threat_display"
    | "play_dead"
    | "shield_young"
    | "hide_behind_parent"
    | "stalk"
    | "watch_prey"
    | "recover"
    | "startle"
    | "withdraw"
    /** PC-FEEL: steps out of a bigger steered animal's way (other kinds, no food link). */
    | "make_way"
    /** PC-FEEL: answers the steered animal's courtship display (faces it, comes closer, displays back). */
    | "court_answer"
    /** Cross reactions: a run at or after another (a dog at a cat, a play chase, a goose's charge): its run, by the distance. */
    | "chase"
    /** Cross reactions: a short flight off the ground (a flush, a mobbing dive, a territorial chase): its wing beats, lifted (`lift`). */
    | "sally";

export type ReactiveOut = {
    /** The offset from the shared position (m, world x and z). */
    dx: number;
    dz: number;
    /** Extra body yaw on top of the shared yaw (radians). */
    bodyYaw: number;
    /** The head's yaw and pitch relative to the body (radians), and how much of it to draw (0 none … 1). */
    headYaw: number;
    headPitch: number;
    headWeight: number;
    /** 0 standing … 1 low (freezing, sheltering, stalking). */
    crouch: number;
    action: ReactiveAction;
    /** It calls the alarm this frame (the sound scheduler's `alarm` mood starts now). */
    called: boolean;
    /** 0–1 how alarmed it is now (the sound scheduler's alarm mood while > 0.3). */
    alarmed: number;
    /** What it is looking at: an animal's id, "camera", "sound", "spot", or null (scanning). */
    looking: string | null;
    /** The shared layer has it asleep, and something woke it here (it gets up and reacts; later it lies down again). */
    woke?: boolean;
    /** Woken this last moment: a startled get-up (the scene's quick one). */
    startled?: boolean;
    /** 3.3 batch (A): the predator it reacts to is very close (inside 0.4 of its flight distance): a tail-dropper sheds its tail (`defence-moves.ts`). */
    pressed?: boolean;
    /** Lane CALLS: the call it starts this frame (an alarm, a warning, a territorial, courtship or contact call), or none. */
    voice?: ArkContextCall;
    /** Cross reactions: how high above its place it is drawn now (m: a flush, a dive pass, a chase on the wing). */
    lift?: number;
    /** Cross reactions: the reaction it is in (`cross-reactions.ts` CROSS_RULES), for the scene, tests and the debug line. */
    cross?: CrossRuleId;
};

/** Asleep, how much of its sight it keeps (its eyes are shut: movement close by), and of its hearing. Smell is as awake. */
export const SLEEP_SIGHT = 0.12;
export const SLEEP_HEARING = 0.4;
/** How long it stays up once woken (s, plus its own seeded share), while nothing else keeps it up. */
const WOKE_SECONDS = 18;

/** Head limits per plan and species, worked out once (they never change). */
const LIMITS = new Map<string, HeadLimits>();
function headLimits(plan: string, slug: string): HeadLimits {
    const key = `${plan}|${slug}`;
    let hit = LIMITS.get(key);
    if (!hit) {
        hit = headLimitsOf(plan, slug);
        LIMITS.set(key, hit);
    }
    return hit;
}

const ZERO_OUT: ReactiveOut = Object.freeze({dx: 0, dz: 0, bodyYaw: 0, headYaw: 0, headPitch: 0, headWeight: 0, crouch: 0, action: "off", called: false, alarmed: 0, looking: null}) as ReactiveOut;

// MARK: The budget per quality tier

export type ReactiveTier = "high" | "medium" | "low" | "lite";
export type ReactiveBudget = {
    /** Only animals this close to the camera (m) get the layer. */
    radius: number;
    /** At most this many of them (the nearest). */
    agents: number;
    /** Each re-perceives once every this many frames (staggered by id). */
    perceiveEvery: number;
    /** Samples along a line of sight. */
    sightSamples: number;
    /** How far it looks for others (m): the longest sight it may use. */
    reach: number;
};
export const REACTIVE_BUDGET: Record<ReactiveTier, ReactiveBudget> = {
    high: {radius: 70, agents: 90, perceiveEvery: 2, sightSamples: 8, reach: 90},
    medium: {radius: 50, agents: 48, perceiveEvery: 3, sightSamples: 6, reach: 70},
    low: {radius: 32, agents: 20, perceiveEvery: 4, sightSamples: 4, reach: 50},
    lite: {radius: 0, agents: 0, perceiveEvery: 8, sightSamples: 0, reach: 0}
};

// MARK: The envelope

/**
 * How far the reactive layer may move an animal from its shared position (m): a small step for its own business,
 * more to get away from a predator. The behaviour lane owns the number (it can replace this function: the scene
 * passes `envelope` to the layer); it is never more than a few body lengths, and the animal always comes back.
 */
export type EnvelopeFn = (input: ReactiveInput, fleeing: boolean) => number;
export const reactiveEnvelope: EnvelopeFn = (input, fleeing) => {
    if (input.acting || input.shared.aloft || input.sessile) return 0;
    const base = Math.min(Math.max(0.8 * input.length + 0.4, 0.5), 2.5);
    if (!fleeing) return base;
    const flee = Math.min(Math.max(3.5 * input.length + 1.5, 2), 9);
    // PC-FEEL: in practice (local only) a flight runs on past its flight distance, as far again and a little more (a
    // gazelle bolts 20-30 m, then turns to look: Walther 1969), never more than 30 m; it eases back once calm.
    return input.roomy ? Math.max(flee, Math.min(2.5 * Math.max(input.intel.flight, 1) + 2, 30)) : flee;
};

/** PC-FEEL: how close another kind may come before it steps aside (m): about a body length of the bigger plus a little. */
export function personalSpace(me: ReactiveInput, other: ReactiveInput): number {
    return Math.max(me.length, other.length) * 1.2 + 0.4;
}

/** PC-FEEL: a same-sex grown one of its kind it squares up to: territorial kinds (solitary, pairs) always, the rest in season. */
export function rivalOf(me: ReactiveInput, other: ReactiveInput): boolean {
    if (other.slug !== me.slug || !me.adult || !other.adult || !me.sex || me.sex !== other.sex) return false;
    const territorial = me.social === "solitary" || me.social === "pair";
    return territorial || (me.sex === "male" && Boolean(me.inSeason));
}

/**
 * How fast it runs from a threat (m/s): its speed stat in body lengths a second (1.5 for the slowest … 5.5 for the
 * fastest), so a tortoise doesn't dash like a deer; small animals cover more of their own lengths a second than big
 * ones (×1/√length, 0.8–2.2: a mouse bolts, an elephant lumbers). Never more than 8 m/s.
 */
/** The fastest it moves on a reaction that isn't a flight (m/s): its walk's pace cap (1.2), or its run's when hurried. Unknown: no cap. */
export function paceCap(input: ReactiveInput, hurried: boolean): number {
    const walk = input.walkPace ?? null;
    if (!walk || walk <= 0) return Infinity;
    const length = Math.max(input.length, 0.01);
    const run = hurried && input.runPace && input.runPace > walk ? input.runPace : walk;
    return length * run * 1.2;
}

export function fleeSpeed(input: ReactiveInput): number {
    const stat = Math.min(Math.max(input.speed ?? 50, 0), 100);
    const length = Math.max(input.length, 0.3);
    const small = Math.min(Math.max(1 / Math.sqrt(Math.max(input.length, 0.2)), 0.8), 2.2);
    // Capped by its rig's fastest clip (agreed with the behaviour lane: the schedule's own cap, so the feet never slide).
    const rig = input.gait ? length * input.gait * GAIT_CADENCE : Infinity;
    return Math.min(length * (1.5 + 4 * (stat / 100)) * small, rig, 8);
}

/**
 * How alarming this threat is, as a factor on the flight distance: a predator bigger than it, and one coming at it,
 * makes it move off sooner; a still one later. (Flight initiation distance grows with the predator's size and the
 * directness and speed of its approach: Stankowich & Blumstein 2005, Proc. R. Soc. B 272.)
 */
export function threatScale(me: ReactiveInput, threat: ReactiveInput | null | undefined): number {
    if (!threat) return 1;
    const ratio = Math.max(threat.length, 0.05) / Math.max(me.length, 0.05);
    // Its own size: 1; twice its length 1.25; four times or more 1.5; half its length or less 0.75.
    const size = Math.min(Math.max(1 + 0.25 * Math.log2(ratio), 0.75), 1.5);
    // (A predator in full chase is the most alarming of all, wherever it is heading.)
    if (threat.chasing) return Math.max(size, 1) * 1.6;
    if (!threat.shared.moving) return size * 0.85;
    const toMe = Math.atan2(me.shared.x - threat.shared.x, me.shared.z - threat.shared.z);
    const coming = Math.abs(wrapAngle(toMe - threat.shared.yaw)) < 0.7;
    return size * (coming ? 1.3 : 1);
}

/**
 * How much of its reactive offset an animal may take (0–1) without leaving its element. A land animal is never pushed
 * into the water; a water animal (one swimming or walking under the surface, or floating on it) is never pushed onto a
 * shore, nor over a floor that rises above its body (out of its depth band: `schedule-water.ts` on the release has the
 * band; the band's base is passed in as `base`). The offset halves up to three times until the end point is right, else
 * none. Pure: `isWater` and `ground` are the scene's (the sampler's water test, the terrain's height, below 0 is water).
 */
export function offsetShare(
    at: {x: number; z: number; base: number},
    dx: number,
    dz: number,
    element: "land" | "water" | "free" | "perch",
    isWater: (x: number, z: number) => boolean,
    ground: (x: number, z: number) => number
): number {
    // 3.3 fix: held up off the ground on a perch (a branch, a wall top, a roof) it reacts where it stands (turns, crouches,
    // looks): a step off it was drawn at the perch's height past the branch's end, a bird walking on air (the owner,
    // 2026-11-16). Leaving a perch is the shared schedule's flight, never the viewer-local layer's.
    if (element === "perch") return 0;
    if (element === "free" || (!dx && !dz)) return 1;
    const fits = (k: number) => {
        const x = at.x + dx * k;
        const z = at.z + dz * k;
        if (element === "land") return !isWater(x, z);
        // In the water, and the floor there still under its lowest point (a hand's breadth of play for a floor walker).
        return isWater(x, z) && ground(x, z) < 0 && ground(x, z) <= at.base + 0.05;
    };
    let k = 1;
    for (let i = 0; i < 3 && !fits(k); i++) k *= 0.5;
    return fits(k) ? k : 0;
}

/** How close a stalking predator ever gets to its prey (m): never close enough to catch it. */
export function minGap(predator: ReactiveInput, prey: ReactiveInput): number {
    return Math.max(1.6 * (predator.length + prey.length), prey.intel.flight * 0.6, 1.2);
}

// MARK: Perception

export type Perceived = {id: string; how: "sight" | "hearing" | "smell"; distance: number; x: number; z: number; threat: boolean; prey: boolean};

const LOUD_PLANS = new Set(["quadruped", "primate", "walking_bird", "flightless_bird"]);

/**
 * Whether `me` could perceive `other` now (sight in range, in front enough, with a clear line; or hearing; or smell
 * with the wind from it). Night shortens sight by the species' night vision; rain dulls hearing; fog shortens sight.
 */
export function perceive(me: ReactiveInput, other: ReactiveInput, world: ReactiveWorld, sentinelBoost = 1, samples = 6, clearLine?: (eye: Vec3, target: Vec3) => number, allRound = false): Perceived["how"] | null {
    const dx = other.shared.x - me.shared.x;
    const dz = other.shared.z - me.shared.z;
    const d = Math.hypot(dx, dz);
    const p = me.intel;
    const nightFactor = 1 - world.night * (1 - p.night);
    const fog = 1 - 0.6 * world.weather.fog;
    // Moving things stand out; a stalking or still one less; bigger ones more; a bird overhead is a silhouette on the sky.
    const conspicuous = (other.shared.moving ? 1.25 : 0.7) * (0.7 + Math.min(other.length, 3) * 0.15) * (other.shared.aloft ? 1.8 : 1);
    const sightRange = p.sight * nightFactor * fog * conspicuous * sentinelBoost;
    if (d < sightRange) {
        // Prey see nearly all round; a hunter's eyes face forward.
        const hunter = p.hunt.length > 0 && !p.hunt.every((h) => h === "filter" || h === "scavenge");
        const ahead = Math.abs(wrapAngle(Math.atan2(dx, dz) - me.shared.yaw));
        const fov = hunter ? 1.6 : 2.7;
        // (The one on sentinel watch sweeps its head all round: no blind side.)
        if (allRound || ahead <= fov || d < me.length * 2) {
            const eye = {x: me.shared.x, y: me.shared.y + (me.headHeight ?? me.length * 0.5), z: me.shared.z};
            const target = {x: other.shared.x, y: other.shared.y + other.length * 0.4, z: other.shared.z};
            const line = clearLine ?? world.sight;
            const clear = line && samples > 0 ? line(eye, target) : 1;
            if (clear > 0.45) return "sight";
        }
    }
    const loud = other.shared.moving ? (LOUD_PLANS.has(other.plan) ? 1 : 0.6) * (1 + Math.min(other.length, 3) * 0.2) : 0.25;
    const hearingRange = p.hearing * loud * (1 - 0.5 * world.weather.rain) * (1 - 0.3 * world.weather.wind);
    if (d < hearingRange) return "hearing";
    // Scent carries best on a steady breeze; a gale or a storm breaks it up (and rain washes it out).
    const scent = (0.5 + Math.min(world.weather.wind, 0.5)) * (1 - 0.6 * world.weather.storm) * (1 - 0.3 * world.weather.rain);
    if (d < p.smell * scent && d > 0.01) {
        // The wind blows from it to me: its direction (toward which it blows) points from other to me.
        const toMe = {x: -dx / d, z: -dz / d};
        const along = Math.cos(world.weather.windDirection) * toMe.x + Math.sin(world.weather.windDirection) * toMe.z;
        if (along > 0.3) return "smell";
    }
    return null;
}

// MARK: State per animal

type Needs = {energy: number; thirst: number; hunger: number; safety: number; social: number; curiosity: number; comfort: number};
type Memory = {
    /** Predators seen: where, when, how strongly remembered (grows with each sighting, by how fast it learns). */
    predators: Array<{slug: string; x: number; z: number; t: number; strength: number}>;
    /** Where something startled it (the camera too close, a thunderclap). */
    disturbances: Array<{x: number; z: number; t: number}>;
    /** Its good spots: water, food, its roost, and a cache it made. */
    spots: {water?: {x: number; z: number}; food?: {x: number; z: number}; roost?: {x: number; z: number}; cache?: {x: number; z: number; t: number}};
};

type Agent = {
    id: string;
    personality: ArkPersonality;
    offset: {x: number; z: number};
    head: {yaw: number; pitch: number};
    bodyYaw: number;
    crouch: number;
    needs: Needs;
    memory: Memory;
    /** The threat it is reacting to (id, where it was last perceived, when), and when it first noticed it. */
    threat: {id: string; slug: string; x: number; z: number; seen: number; noticed: number} | null;
    /** When it last heard an alarm (and where from), and when it reacts to it. */
    heard: {x: number; z: number; tx: number; tz: number; at: number; reactAt: number; caller: string; threat: string; flight: boolean} | null;
    /** The prey it is watching or stalking. */
    prey: {id: string; x: number; z: number; seen: number} | null;
    /** The last time it reacted (alarm level counts from here) and called. */
    reactedAt: number;
    calledAt: number;
    /** Its current calm choice, until when, and its own look target. */
    choice: ReactiveAction;
    choiceUntil: number;
    lookAt: Vec3 | null;
    lookLabel: string | null;
    scanUntil: number;
    scanIndex: number;
    /** Perception result, kept between its perception frames. */
    perceived: Perceived[];
    nextPerceive: number;
    lastSeenAt: number;
    mode: ReactiveAction;
    /** On sentinel duty now (its group's turn). */
    onWatch: boolean;
    /** 0–1: how used it is to the camera (still near it a few seconds: it goes back to its business), and whether the camera is coming at it now. */
    camHab: number;
    camApproach: boolean;
    /** The camera is within its notice range now (for the moment it first notices it). */
    camNear: boolean;
    /** Asleep in the shared layer and woken here: when, until when (while it stays calm), and by what. */
    woke: {at: number; until: number; why: "threat" | "alarm" | "kin" | "camera"} | null;
    /** Its senses asleep (its profile with sight and hearing cut), made once. */
    dozing: ReactiveInput | null;
    /** Where its body is turning to (radians off the shared heading), and until when it keeps a move's facing after the move eases off. */
    bodyGoal: number;
    moveHold: number;
    /** GLITCH-FIX D: until when a back-off from the camera is still its first step back. */
    backStepUntil: number;
    /** Lane CALLS: when it last started each type of call. */
    calls: ArkCallMemory;
    /** Cross reactions: the one it is in (not a pair's), when it may start another, and its height now (m). */
    cross: CrossState | null;
    crossNext: number;
    lift: number;
};

/** Cross reactions: one animal's reaction to another (or a person, a kill, a call): at what, since when, till when. */
type CrossState = {rule: CrossRuleId; target: string | null; tx: number; tz: number; t0: number; until: number; seed: number; from: {x: number; z: number} | null; to: {x: number; z: number} | null};
/** Cross reactions: two animals in one move (a chase, two dogs circling, a groom): the leader and the other, the path. */
type CrossPair = {rule: CrossRuleId; kind: "flight" | "ground" | "round" | "spiral" | "groom"; leader: string; pursuer: string; t0: number; seconds: number; path: ChasePath | null; cx: number; cz: number; radius: number; angle: number; turn: number; /** Where the pursuer was drawn when it began (it starts from and comes back to there). */ home: {x: number; z: number}};
type CrossMove = {action: ReactiveAction; target: {x: number; z: number}; speed: number; look: Vec3 | null; label: string | null; face: number | null; crouch: number; lift: number; rule: CrossRuleId; voice: ArkContextCall | null; wide: boolean};

function newAgent(id: string, now: number): Agent {
    const u = (k: string) => unit(id, k);
    return {
        id,
        personality: animalPersonality(id),
        offset: {x: 0, z: 0},
        head: {yaw: 0, pitch: 0},
        bodyYaw: 0,
        crouch: 0,
        // Each starts somewhere different on its needs, so a herd is not in step.
        needs: {energy: 0.5 + 0.5 * u("energy"), thirst: 0.5 * u("thirst"), hunger: 0.6 * u("hunger"), safety: 1, social: 0.3 * u("social"), curiosity: 0.6 * u("curious"), comfort: 1},
        memory: {predators: [], disturbances: [], spots: {}},
        threat: null,
        heard: null,
        prey: null,
        reactedAt: -1e9,
        calledAt: -1e9,
        choice: "scan",
        choiceUntil: now + 1 + 4 * u("first"),
        lookAt: null,
        lookLabel: null,
        scanUntil: now,
        scanIndex: Math.floor(u("scan") * 1000),
        perceived: [],
        nextPerceive: 0,
        lastSeenAt: now,
        mode: "scan",
        onWatch: false,
        camHab: 0,
        camApproach: false,
        camNear: false,
        woke: null,
        dozing: null,
        bodyGoal: 0,
        moveHold: -1e9,
        backStepUntil: -1e9,
        calls: {},
        cross: null,
        crossNext: now + 2 * u("cross-first"),
        lift: 0
    };
}

// MARK: The layer

export type ReactiveStats = {agents: number; perceptions: number; sightChecks: number; ms: number; alarms: number};

/** A call: who, where it called from, where the threat it saw was, when. */
export type AlarmCall = {caller: string; slug: string; x: number; z: number; tx: number; tz: number; at: number; threat: string};

export type ReactiveOptions = {tier?: ReactiveTier; envelope?: EnvelopeFn; budget?: Partial<ReactiveBudget>};

/** An alarm call about a ground threat sends a listener running when the threat is within this many of its flight distances (a zebra lets a lion walk past 30 m off, watching). */
const ALARM_FLIGHT = 1.3;
/**
 * The deliberate back-steps: backing off from the camera, giving way at the water. They go backwards (facing what they
 * back away from), and never faster than `BACK_STEP_SPEED`. Every other move faces the way it goes.
 */
const BACK_STEPS = new Set<ReactiveAction>(["back_off_camera", "wait_turn"]);
const BACK_STEP_SPEED = 0.28;
/**
 * GLITCH-FIX D (owner 11-30, "walks backwards"): backing off from the camera is one step back, this long (s), then it
 * turns and walks away facing the way it goes. Before, it went the whole way backwards.
 */
export const BACK_OFF_STEP_SECONDS = 0.8;
/** The actions in which it turns its body to keep what it watches in view (a threat, its prey, the camera it watches); in any other a look is the head's alone. */
const BODY_WATCH = new Set<ReactiveAction>(["alert", "freeze", "threat_display", "shield_young", "hide_behind_parent", "play_dead", "recover", "sentinel", "stalk", "watch_prey", "watch_camera"]);
/** How much further the one on sentinel watch sees: it is looking for exactly this. */
const SENTINEL_SIGHT = 1.6;
const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);
const FEEDING = new Set(["forage", "graze", "visit_flowers", "drink"]);
const RESTING = new Set(["rest", "idle", "groom", "bask", "perch", "hide"]);
/** The actions of an animal reacting to a threat (it counts its alarm from the first of them). */
const REACTING = new Set<ReactiveAction>(["alert", "freeze", "flee", "shield_young", "threat_display", "hide_behind_parent", "play_dead", "withdraw"]);
/** PC-FEEL: the steered animal is this near: it may make way, square up or answer a display. */
const ENCOUNTER_REACH = 12;
/**
 * Prey near a chase scatter (the motion pass's chases): each bolts off at its own seeded angle either side of straight
 * away, up to this far (rad), so a herd splits and fans out instead of running as one block.
 */
export const SCATTER = 0.85;
/** A chase frightens anything at most this many times the chaser's length away, and at least this far (m), that is not much bigger than it. */
const CHASE_FRIGHT_LENGTHS = 7;
const CHASE_FRIGHT_MIN = 8;
/**
 * Lane CALLS: what it is doing when it keeps quiet: a frozen, hiding, withdrawn or dead-playing animal is silent (its
 * stillness is the defence), a fleeing one runs, a stalking hunter is silent, and an alerted one watches before it
 * calls (its alarm, if any, is the reactive layer's own `called`).
 */
/** Cross reactions: a resting predator is let this much closer (of its flight distance) before it moves off (FitzGibbon 1994). */
export const WARY_SHARE = 0.5;
/** Cross reactions: how far it looks for another kind to react to (m), and the least gap between two of its reactions (s). */
export const CROSS_REACH = 25;
const CROSS_REST: [number, number] = [4, 14];
/** Cross reactions: moves that use its flight's room (the flee envelope), not its calm reach. */
const CROSS_WIDE = new Set<ReactiveAction>(["chase", "sally"]);

/** Cross reactions: a corvid or small songbird mobs a hawk or owl that is perched (not flying, not running anything down). */
export function mobs(me: ReactiveInput, other: ReactiveInput): boolean {
    return (hasRole(me.slug, "songbird") || hasRole(me.slug, "corvid")) && hasRole(other.slug, "raptor") && !other.shared.aloft && !other.chasing;
}

/** Cross reactions: the call each makes (`CROSS_RULES` voice), here so the layer needs no more of the table than this. */
const CROSS_VOICE: Record<CrossRuleId, ArkCallType | null> = {
    dog_bark: "warning",
    dog_chase: "warning",
    dog_meet: null,
    dog_birds: null,
    cat_arch: "warning",
    cat_flee: null,
    mob: "warning",
    klepto: "warning",
    waterfowl_guard: "warning",
    primate_snake: "alarm",
    primate_cat_alarm: "alarm",
    herd_bunch: null,
    elephant_charge: "warning",
    equid_kick: null,
    flush: null,
    wary_watch: null,
    head_up: null,
    allogroom: null,
    carrion_gather: null,
    squirrel_scold: "alarm",
    livestock_follow: "contact",
    territorial_chase: "territorial",
    court_chase: "courtship",
    play_chase: null,
    squirrel_spiral: null
};

/** The gap a run at another stops at (m): about half their two lengths and a little. */
function minGapOf(a: number, b: number): number {
    return 0.5 * (a + b) + 0.2;
}

/** Cross reactions that wake the one they are at (a bark, a run at it, a goose's hiss, a mob's scolding). */
const WAKING = new Set<CrossRuleId>(["dog_bark", "dog_chase", "waterfowl_guard", "elephant_charge", "mob"]);

/**
 * A small bird on the ground that flies off when flushed; and a bird perched up a tree up to a heron's size (not a
 * raptor, which a big cat below does not put up), off its limb from something big walking at it under it (PC-FEEL,
 * coordinator 70's tiger reach stage B: a limpkin a stalking tiger walks up to flies, within its flight-initiation
 * distance, `fid` below, Blumstein 2006, Anim. Behav. 71:389: a bird's flight distance grows with its size and the
 * approacher's; a perched one tolerates a ground approacher closer than one on the ground does).
 */
function flushable(me: ReactiveInput): boolean {
    if (me.plan !== "flying_bird" || me.shared.aloft) return false;
    return me.length < 0.5 || (me.shared.doing === "perch" && me.length < 1.2 && !hasRole(me.slug, "raptor"));
}

const QUIET = new Set<ReactiveAction>(["freeze", "play_dead", "withdraw", "flee", "hide_behind_parent", "stalk", "watch_prey", "alert", "doze", "asleep", "aloft", "off", "make_way"]);
/** Lane CALLS: how far it listens for a rival, a mate or its group (m): its hearing, within these. */
const CALL_LISTEN_MIN = 20;
const CALL_LISTEN_MAX = 45;
/** Lane CALLS: an animal calls the alarm at most this often (s); the steered one's too. */
const ALARM_EVERY = 8;
/** In a storm or a downpour a call does not carry: only an alarm at a predator already close is given. */
function stormQuiet(world: ReactiveWorld): boolean {
    return world.weather.storm > 0.5 || world.weather.rain > 0.8;
}

export class ReactiveLayer {
    private agents = new Map<string, Agent>();
    private frame = 0;
    private alarms: AlarmCall[] = [];
    /** Who could eat whom, per species pair (the food links don't change). */
    private eatsCache = new Map<string, Map<string, boolean>>();
    /** Lines of sight per pair, kept half a second (the terrain doesn't move; an animal walks a step). */
    private sightCache = new Map<string, {t: number; v: number; ttl: number}>();
    private around: (x: number, z: number, r: number) => ReactiveInput[] = () => [];
    /** The camera's last place and its velocity (m/s), for "is it coming at me". */
    private camPrev: Vec3 | null = null;
    private camVel = {x: 0, z: 0};
    /** The world time of the frame being stepped. */
    private now = 0;
    budget: ReactiveBudget;
    private envelope: EnvelopeFn;
    /** PC-FEEL: the steered animal among this frame's inputs, or null. */
    private steeredNow: ReactiveInput | null = null;
    /** Lane CALLS: the calls started this frame (wild and steered), and the steered one's call memory (by its id). */
    private voices: Array<{id: string} & ArkContextCall> = [];
    private steeredCalls: {id: string; memory: ArkCallMemory} | null = null;
    /** Cross reactions: the pairs in one move now (each member's id to the pair), and the calls of the last moments (who, where). */
    private pairs = new Map<string, CrossPair>();
    private heardCalls: Array<{id: string; slug: string; x: number; z: number; at: number}> = [];
    /** Cross reactions: who is barked at, run at or mobbed now (it wakes: the din). Rebuilt each step. */
    private crossTargets = new Set<string>();
    stats: ReactiveStats = {agents: 0, perceptions: 0, sightChecks: 0, ms: 0, alarms: 0};

    constructor(options: ReactiveOptions = {}) {
        this.budget = {...REACTIVE_BUDGET[options.tier ?? "high"], ...(options.budget ?? {})};
        this.envelope = options.envelope ?? reactiveEnvelope;
    }

    /** Forget everything carried from earlier frames (the visual CI, when its clock freezes: a shot is then a function of time). */
    resetAll() {
        this.agents = new Map();
        this.frame = 0;
        this.alarms = [];
        this.voices = [];
        this.steeredCalls = null;
        this.sightCache = new Map();
        this.camPrev = null;
        this.camVel = {x: 0, z: 0};
    }

    setTier(tier: ReactiveTier) {
        this.budget = {...REACTIVE_BUDGET[tier]};
    }

    /** The calls made in the last few seconds (for the sound scheduler and tests). */
    recentAlarms(): readonly AlarmCall[] {
        return this.alarms;
    }

    /** Lane CALLS: every call started in the last frame stepped (alarms first), the steered animal's too: the sound player plays them. */
    callsNow(): ReadonlyArray<{id: string} & ArkContextCall> {
        return this.voices;
    }

    /** Its memory, for tests and the tap card's debug line. */
    /**
     * ARK-CONTACT (decision 447, the giraffes that jumped as the camera zoomed): whether it still holds a step or a turn
     * of the layer's own. The scene passes it in past the camera's reach while it does, so it eases back (below) rather
     * than its offset dropping to nothing the frame the camera pulled back past the reach.
     */
    holding(id: string): boolean {
        const agent = this.agents.get(id);
        return Boolean(agent && (Math.hypot(agent.offset.x, agent.offset.z) >= 1e-3 || Math.abs(agent.head.yaw) + Math.abs(agent.head.pitch) >= 1e-3));
    }

    memoryOf(id: string): Memory | null {
        return this.agents.get(id)?.memory ?? null;
    }

    /**
     * One frame. `inputs` are the animals near the camera and the ones that could be seen from there (the scene
     * passes everything within the budget's radius plus its reach); only the nearest `agents` within `radius` of the
     * camera act. Returns an output for every input (the rest get none: zero).
     */
    step(inputs: ReactiveInput[], world: ReactiveWorld): Map<string, ReactiveOut> {
        const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
        this.frame++;
        this.now = world.now;
        const out = new Map<string, ReactiveOut>();
        const stats: ReactiveStats = {agents: 0, perceptions: 0, sightChecks: 0, ms: 0, alarms: 0};
        const cam = world.camera;
        if (cam && this.camPrev && world.dt > 0) {
            // Smoothed a little: a jittery orbit is not an approach. A jump faster than 25 m/s is a cut (a shot change,
            // the camera flying to a tapped animal), not a walk at anything: the velocity starts again from rest.
            const vx = (cam.x - this.camPrev.x) / world.dt;
            const vz = (cam.z - this.camPrev.z) / world.dt;
            if (Math.hypot(vx, vz) > 25) this.camVel = {x: 0, z: 0};
            else if (world.cameraZooming) {
                // (A zoom: the velocity eases back to rest, as for a still camera.)
                const k = Math.min(world.dt * 4, 1);
                this.camVel.x -= this.camVel.x * k;
                this.camVel.z -= this.camVel.z * k;
            } else {
                const k = Math.min(world.dt * 4, 1);
                this.camVel.x += (vx - this.camVel.x) * k;
                this.camVel.z += (vz - this.camVel.z) * k;
            }
        }
        this.camPrev = cam ? {...cam} : null;
        const byId = new Map(inputs.map((i) => [i.id, i]));
        this.steeredNow = inputs.find((i) => i.steered) ?? null;
        this.voices = [];
        const near = cam
            ? inputs
                  .map((i) => ({i, d: Math.hypot(i.shared.x - cam.x, i.shared.z - cam.z)}))
                  .filter((c) => c.d <= this.budget.radius)
                  .sort((a, b) => a.d - b.d || (a.i.id < b.i.id ? -1 : 1))
                  .slice(0, this.budget.agents)
                  .map((c) => c.i)
            : [];
        // A coarse grid of every input (numeric keys), for "who is near me".
        const cell = 8;
        const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
        const grid = new Map<number, ReactiveInput[]>();
        const cells: Array<{cx: number; cz: number; list: ReactiveInput[]}> = [];
        for (const i of inputs) {
            const cx = Math.floor(i.shared.x / cell);
            const cz = Math.floor(i.shared.z / cell);
            const k = key(cx, cz);
            const list = grid.get(k);
            if (list) list.push(i);
            else {
                const fresh = [i];
                grid.set(k, fresh);
                cells.push({cx, cz, list: fresh});
            }
        }
        const around = (x: number, z: number, r: number): ReactiveInput[] => {
            const found: ReactiveInput[] = [];
            const span = Math.ceil(r / cell);
            const cx = Math.floor(x / cell);
            const cz = Math.floor(z / cell);
            const r2 = r * r;
            const take = (list: ReactiveInput[]) => {
                for (const i of list) {
                    const dx = i.shared.x - x;
                    const dz = i.shared.z - z;
                    if (dx * dx + dz * dz <= r2) found.push(i);
                }
            };
            // A wide look (a sentinel, a bird on the sky): walk the occupied cells, not every empty one in the square.
            if ((2 * span + 1) * (2 * span + 1) > cells.length) {
                for (const c of cells) if (Math.abs(c.cx - cx) <= span && Math.abs(c.cz - cz) <= span) take(c.list);
                return found;
            }
            for (let a = -span; a <= span; a++) {
                for (let b = -span; b <= span; b++) {
                    const list = grid.get(key(cx + a, cz + b));
                    if (list) take(list);
                }
            }
            return found;
        };
        this.around = around;
        if (this.frame % 30 === 0) this.sightCache.forEach((v, k) => {
            if (world.now - v.t > 1) this.sightCache.delete(k);
        });
        // Young by parent, for shielding.
        const youngOf = new Map<string, ReactiveInput[]>();
        for (const i of inputs) if (i.parentId) youngOf.set(i.parentId, [...(youngOf.get(i.parentId) ?? []), i]);
        // Forget old calls.
        this.alarms = this.alarms.filter((a) => world.now - a.at < 6);
        const active = new Set(near.map((i) => i.id));
        // Agents that left the active set are dropped after a while (their memory with them).
        this.agents.forEach((agent, id) => {
            if (!active.has(id) && world.now - agent.lastSeenAt > 60) this.agents.delete(id);
        });

        const sight = world.sight
            ? (a: Vec3, b: Vec3) => {
                  stats.sightChecks++;
                  return world.sight!(a, b);
              }
            : undefined;
        const view: ReactiveWorld = {...world, sight};
        this.crossTargets.clear();
        this.agents.forEach((a) => {
            if (a.cross?.target && WAKING.has(a.cross.rule)) this.crossTargets.add(a.cross.target);
        });

        for (const me of near) {
            stats.agents++;
            let agent = this.agents.get(me.id);
            if (!agent) {
                agent = newAgent(me.id, world.now);
                this.agents.set(me.id, agent);
            }
            agent.lastSeenAt = world.now;
            const result = this.stepAgent(me, agent, view, around, byId, youngOf, stats);
            out.set(me.id, result);
        }
        // Ones that just left the active set ease back rather than jump.
        for (const i of inputs) {
            if (active.has(i.id)) continue;
            const agent = this.agents.get(i.id);
            if (!agent || (Math.hypot(agent.offset.x, agent.offset.z) < 1e-3 && Math.abs(agent.head.yaw) + Math.abs(agent.head.pitch) < 1e-3)) continue;
            this.relax(agent, i, Math.min(world.dt, 0.1), headLimits(i.plan, i.slug));
            agent.threat = null;
            out.set(i.id, this.output(agent, i, "off", false, 0, null, false));
        }
        if (this.steeredNow) this.steeredCall(this.steeredNow, world, around, out);
        if (this.voices.length > 1) this.voices.sort((a, b) => (a.type === "alarm" ? 0 : 1) - (b.type === "alarm" ? 0 : 1));
        // Cross reactions: the calls just made, heard for a moment (a grazer lifts its head at one); pairs whose members left go.
        if (this.heardCalls.length) this.heardCalls = this.heardCalls.filter((c) => world.now - c.at < 2);
        for (const v of this.voices) {
            const who = byId.get(v.id);
            if (who) this.heardCalls.push({id: v.id, slug: who.slug, x: who.shared.x, z: who.shared.z, at: world.now});
        }
        if (this.pairs.size) this.pairs.forEach((pair, id) => {
            if (!active.has(pair.leader) || !active.has(pair.pursuer) || world.now > pair.t0 + pair.seconds + 1) this.pairs.delete(id);
        });
        stats.alarms = this.alarms.length;
        stats.ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
        this.stats = stats;
        return out;
    }

    private stepAgent(
        me: ReactiveInput,
        agent: Agent,
        world: ReactiveWorld,
        around: (x: number, z: number, r: number) => ReactiveInput[],
        byId: Map<string, ReactiveInput>,
        youngOf: Map<string, ReactiveInput[]>,
        stats: ReactiveStats
    ): ReactiveOut {
        const dt = Math.min(Math.max(world.dt, 0), 0.1);
        const limits = headLimits(me.plan, me.slug);
        // The shared layer first: acting is left alone (zero), asleep only eases back, aloft is the flight's.
        if (me.acting && !(me.recipeOnly && (this.predatorNear(me) || this.crossThreatNear(me)))) {
            this.reset(agent);
            return ZERO_OUT;
        }
        if (me.shared.aloft || (me.asleep && !this.awakeHere(me, agent, world, around, byId, stats))) {
            agent.threat = null;
            agent.heard = null;
            agent.prey = null;
            agent.woke = null;
            this.relax(agent, me, dt, limits);
            return this.output(agent, me, me.shared.aloft ? "aloft" : "asleep", false, 0, null, false);
        }
        const p = me.intel;
        const person = agent.personality;
        this.updateNeeds(agent, me, world, dt);
        this.updateCamera(me, agent, world, dt);

        // Perception, staggered by id so not everyone looks on the same frame.
        const stagger = Math.floor(unit(me.id, "perceive") * this.budget.perceiveEvery);
        const perceiveFrame = (this.frame + stagger) % this.budget.perceiveEvery === 0 || !agent.perceived.length;
        if (perceiveFrame) {
            stats.perceptions++;
            const sentinelNow = this.onWatch(me, around, world);
            // As far as it could see anything: a big animal moving (1.7x), a bird on the sky (2.6x), the sentinel further.
            const reach = Math.min(this.budget.reach, Math.max(p.sight * 2.6 * (sentinelNow ? SENTINEL_SIGHT : 1), p.hearing * 1.6, p.smell * 1.5));
            agent.onWatch = sentinelNow;
            agent.perceived = [];
            const hunts = p.hunt.some((h) => h !== "filter" && h !== "scavenge");
            for (const other of around(me.shared.x, me.shared.z, reach)) {
                if (other.id === me.id) continue;
                // Only what matters to it is looked for: what could eat it, and (a hunter) what it could eat; and a chase
                // going on near it (`chasing`: a fright to anything smaller close by, whatever the shared layer says).
                const threat = (other.chasing ? this.eats(other, me) || this.frightened(me, other) : !this.sleeping(other) && this.eats(other, me)) && !(other.shared.aloft && !other.intel.hunt.includes("aerial_swoop"));
                const prey = hunts && !other.shared.aloft && this.eats(me, other);
                if (!threat && !prey) continue;
                const pair = `${me.id}|${other.id}`;
                const line = world.sight
                    ? (eye: Vec3, target: Vec3) => {
                          const hit = this.sightCache.get(pair);
                          if (hit && world.now - hit.t < hit.ttl) return hit.v;
                          const v = world.sight!(eye, target);
                          // Each pair keeps its line its own while (0.5–1 s), so they don't all fall due on one frame.
                          this.sightCache.set(pair, {t: world.now, v, ttl: hit?.ttl ?? 0.5 + 0.5 * unit(pair, "sight-ttl")});
                          return v;
                      }
                    : undefined;
                const how = perceive(me, other, world, sentinelNow ? SENTINEL_SIGHT : 1, this.budget.sightSamples, line, sentinelNow);
                if (how) agent.perceived.push({id: other.id, how, distance: Math.hypot(other.shared.x - me.shared.x, other.shared.z - me.shared.z), x: other.shared.x, z: other.shared.z, threat, prey});
            }
        }

        // Threats: the nearest perceived animal that could eat it (awake; a raptor in the air counts).
        let threat: {input: ReactiveInput; seen: Perceived} | null = null;
        let prey: {input: ReactiveInput; seen: Perceived} | null = null;
        let kin: ReactiveInput[] = [];
        for (const seen of agent.perceived) {
            const other = byId.get(seen.id);
            if (!other) continue;
            if (seen.threat && (!this.sleeping(other) || other.chasing)) {
                // (Cross reactions: a perched hawk or owl is mobbed, not fled from, by corvids and small songbirds, until it
                // is right by them: Curio 1978.)
                if (mobs(me, other) && seen.distance > other.length * 2 + 0.5) continue;
                if (!threat || seen.distance < threat.seen.distance) threat = {input: other, seen};
            }
            if (seen.prey && !other.shared.aloft) {
                if (!prey || seen.distance < prey.seen.distance) prey = {input: other, seen};
            }
        }
        kin = around(me.shared.x, me.shared.z, Math.max(12, me.length * 8)).filter((o) => o.id !== me.id && o.slug === me.slug && !this.sleeping(o));

        // Memory: a predator seen is remembered there; the more it learns, the stronger and longer.
        if (threat) {
            const mem = agent.memory.predators.find((m) => m.slug === threat!.input.slug && Math.hypot(m.x - threat!.seen.x, m.z - threat!.seen.z) < 15);
            if (mem) {
                mem.x = threat.seen.x;
                mem.z = threat.seen.z;
                if (world.now - mem.t > 4) mem.strength = Math.min(mem.strength + 0.4 * p.learning + 0.1, 3);
                mem.t = world.now;
            } else agent.memory.predators.push({slug: threat.input.slug, x: threat.seen.x, z: threat.seen.z, t: world.now, strength: 0.4 + 0.4 * p.learning});
            if (agent.memory.predators.length > 6) agent.memory.predators.shift();
        }
        const remember = 25 + 90 * p.learning;
        // (Filtered only when something has expired: no new arrays every frame.)
        if (agent.memory.predators.some((m) => world.now - m.t >= remember * Math.max(m.strength, 0.5))) agent.memory.predators = agent.memory.predators.filter((m) => world.now - m.t < remember * Math.max(m.strength, 0.5));
        if (agent.memory.disturbances.some((d) => world.now - d.t >= remember)) agent.memory.disturbances = agent.memory.disturbances.filter((d) => world.now - d.t < remember);

        // Alarms heard: from its own kind and any group animal (eavesdropping), with a delay that grows with distance.
        for (const call of this.alarms) {
            if (call.caller === me.id || (agent.heard && agent.heard.at >= call.at)) continue;
            const d = Math.hypot(call.x - me.shared.x, call.z - me.shared.z);
            const hears = d < p.hearing * 1.6 * (1 - 0.4 * world.weather.rain);
            if (!hears) continue;
            const own = call.slug === me.slug;
            if (!own && !GROUPED.has(me.social) && !p.mixed && p.alarm === false) continue;
            // Another kind's alarm only matters when what it saw could eat this one too (a lion doesn't run from the zebras' alarm at itself).
            const caused = byId.get(call.threat);
            if (!own && (!caused || caused.id === me.id || !this.eats(caused, me))) continue;
            if (call.threat === me.id) continue;
            const delay = d * 0.09 + 0.08 + unit(me.id, "alarm", Math.floor(call.at * 10)) * 0.22 + (own ? 0 : 0.25) + Math.max(person.fleeDelay - 0.35, 0);
            // Already reacting to an earlier call: the new one carries on at once (no gap while it "hears" it again).
            const reacting = agent.heard && world.now >= agent.heard.reactAt && world.now - agent.heard.reactAt < 10;
            agent.heard = {x: call.x, z: call.z, tx: call.tx, tz: call.tz, at: call.at, reactAt: reacting ? Math.min(call.at + delay, world.now) : call.at + delay, caller: call.caller, threat: call.threat, flight: false};
        }
        // Silent spread: one of its group running from a threat sets it off too (a herd runs together), a moment later.
        if (!agent.heard || world.now - agent.heard.at > 10) {
            for (const k of kin) {
                const other = this.agents.get(k.id);
                if (!other || other.mode !== "flee" || !other.threat) continue;
                const d = Math.hypot(k.shared.x - me.shared.x, k.shared.z - me.shared.z);
                const at = world.now;
                agent.heard = {x: k.shared.x, z: k.shared.z, tx: other.threat.x, tz: other.threat.z, at, reactAt: at + 0.15 + d * 0.06 + unit(me.id, "follow-flight", Math.floor(at)) * 0.25, caller: k.id, threat: other.threat.id, flight: true};
                break;
            }
        }

        // MARK: Danger
        let action: ReactiveAction = agent.choice;
        let called = false;
        let alarmVoice: ArkContextCall | null = null;
        const calls = me.calls ?? callRepertoire(me.slug, p);
        // 3.3 batch (A): defence moves (`defence-moves.ts`).
        let pressed = false;
        let target: {x: number; z: number} = {x: 0, z: 0};
        let speed = 1.2 * Math.max(me.length, 0.3);
        let crouchWant = 0;
        let look: Vec3 | null = null;
        let lookLabel: string | null = null;
        let faceYaw: number | null = null;
        let crossRule: CrossRuleId | null = null;
        let crossVoice: ArkContextCall | null = null;
        let liftWant = 0;
        let wide = false;

        if (threat) {
            if (!agent.threat || agent.threat.id !== threat.input.id) {
                // Sharper (and warier, and already burnt) animals notice sooner.
                const burnt = agent.memory.predators.find((m) => m.slug === threat!.input.slug)?.strength ?? 0;
                // The one on watch is looking for exactly this: it is quickest of all.
                // (Watching already: on sentinel duty, or the shared layer has it watching a predator it saw at its slot's start.)
                const watching = agent.onWatch || me.shared.doing === "watch";
                const calm = Math.max(0.05, person.fleeDelay * (1.2 - p.learning * 0.5) * (watching ? 0.35 : 1) - 0.12 * burnt);
                // (A chase is noticed at once: a moment for the nearest, a little more the further off.)
                const delay = threat.input.chasing ? Math.min(calm, 0.08 + threat.seen.distance * 0.02 + unit(me.id, "chase-notice") * 0.12) : calm;
                agent.threat = {id: threat.input.id, slug: threat.input.slug, x: threat.seen.x, z: threat.seen.z, seen: world.now, noticed: world.now + delay};
            } else {
                agent.threat.x = threat.seen.x;
                agent.threat.z = threat.seen.z;
                agent.threat.seen = world.now;
            }
        } else if (agent.threat && world.now - agent.threat.seen > 3) {
            agent.threat = null;
        }
        const heardNow = agent.heard && world.now >= agent.heard.reactAt && world.now - agent.heard.reactAt < 10 ? agent.heard : null;
        const danger = agent.threat && world.now >= agent.threat.noticed ? agent.threat : null;

        // Parents: a young one near and a threat (or an alarm): between it and the threat.
        const young = (youngOf.get(me.id) ?? []).filter((y) => Math.hypot(y.shared.x - me.shared.x, y.shared.z - me.shared.z) < Math.max(6 * me.length, 4));
        const parent = me.parentId ? byId.get(me.parentId) ?? null : null;
        const parentOut = parent ? this.agents.get(parent.id) : undefined;

        if (danger || heardNow) {
            const from = danger ? {x: danger.x, z: danger.z} : {x: heardNow!.tx, z: heardNow!.tz};
            const dx = me.shared.x - from.x;
            const dz = me.shared.z - from.z;
            const d = Math.hypot(dx, dz) || 1e-3;
            // (Cross reactions, wary watch: a predator lying up, not moving, is let closer before it moves off, watched head up:
            // gazelles near resting cheetahs, FitzGibbon 1994.)
            const dangerInput = danger ? byId.get(danger.id) ?? null : null;
            const resting = Boolean(dangerInput && !dangerInput.chasing && !dangerInput.shared.moving && RESTING.has(dangerInput.shared.doing));
            const flightDistance = p.flight * person.fleeDistance * (1 + 0.25 * Math.min(agent.memory.predators.length, 2)) * threatScale(me, dangerInput) * (resting ? WARY_SHARE : 1);
            if (resting) crossRule = "wary_watch";
            if (!REACTING.has(agent.mode)) agent.reactedAt = world.now;
            // It calls the alarm once at the start (a sentinel, an alarm-caller, a group animal), never more than every 8 s.
            // In a storm or a downpour it keeps low and quiet (a call would not carry): it calls only at a predator already
            // inside its flight distance. Weather itself (thunder, lightning, wind) never sets off an alarm.
            // (Lane CALLS: and any kind whose own text names its alarm call: a deer's bark, a marmot's whistle.)
            const quiet = stormQuiet(world);
            // (Cross reactions: a primate always gives its alarm at a big cat: Seyfarth, Cheney & Marler 1980.)
            const catAlarm = Boolean(dangerInput && hasRole(me.slug, "primate") && hasRole(dangerInput.slug, "bigCat"));
            if (catAlarm) crossRule = "primate_cat_alarm";
            if ((p.alarm || p.sentinel || calls.alarm || catAlarm) && world.now - agent.calledAt > ALARM_EVERY && danger && (!quiet || d < flightDistance)) {
                called = true;
                agent.calledAt = world.now;
                agent.calls.alarm = world.now;
                // More pressing the closer it is (Manser 2001); a raptor in the air gets the short high call (Marler 1955).
                alarmVoice = {type: "alarm", urgency: clamp01(1 - d / Math.max(flightDistance * 2, 1)), aerial: Boolean(byId.get(danger.id)?.shared.aloft)};
                this.alarms.push({caller: me.id, slug: me.slug, x: me.shared.x, z: me.shared.z, tx: danger.x, tz: danger.z, at: world.now, threat: danger.id});
            }
            // It looks at the threat; on an alarm, first toward the caller, then where the caller looked.
            const heardFirst = !danger && heardNow && world.now - heardNow.reactAt < 0.6;
            look = heardFirst ? {x: heardNow!.x, y: me.shared.y + me.length * 0.5, z: heardNow!.z} : {x: from.x, y: me.shared.y + me.length * 0.5, z: from.z};
            lookLabel = danger ? danger.id : "sound";
            const close = d < flightDistance;
            const veryClose = d < flightDistance * 0.4;
            const sinceReact = world.now - agent.reactedAt;
            // 3.3 batch (A): defence moves.
            pressed = Boolean(danger && veryClose);
            if (young.length && danger) {
                // Shield: between the nearest young and the threat, a body length from the young.
                const y = young.sort((a, b) => Math.hypot(a.shared.x - from.x, a.shared.z - from.z) - Math.hypot(b.shared.x - from.x, b.shared.z - from.z))[0];
                const ux = from.x - y.shared.x;
                const uz = from.z - y.shared.z;
                const ul = Math.hypot(ux, uz) || 1;
                target = {x: y.shared.x + (ux / ul) * me.length * 1.1 - me.shared.x, z: y.shared.z + (uz / ul) * me.length * 1.1 - me.shared.z};
                action = p.defence.includes("threat") && veryClose ? "threat_display" : "shield_young";
                speed = 3 * Math.max(me.length, 0.4);
                faceYaw = Math.atan2(from.x - me.shared.x, from.z - me.shared.z);
            } else if (parent && parentOut && (parentOut.mode === "shield_young" || parentOut.mode === "threat_display" || parentOut.mode === "flee")) {
                // A young one: behind its parent, away from the threat.
                const ux = parent.shared.x - from.x;
                const uz = parent.shared.z - from.z;
                const ul = Math.hypot(ux, uz) || 1;
                target = {x: parent.shared.x + parentOut.offset.x + (ux / ul) * parent.length * 0.9 - me.shared.x, z: parent.shared.z + parentOut.offset.z + (uz / ul) * parent.length * 0.9 - me.shared.z};
                action = "hide_behind_parent";
                speed = 3 * Math.max(me.length, 0.3);
                crouchWant = 0.5;
            } else if (sinceReact < 0.35 + 0.4 * (1 - p.learning)) {
                // First it looks.
                action = "alert";
                target = {...agent.offset};
            } else if (danger && me.holds && (me.holds === "cornered" ? veryClose : close)) {
                // 3.3 batch (A): its own text says what it does (it rolls up, pulls in, swells, flashes its wings): it stays put and does it.
                action = "withdraw";
                target = {...agent.offset};
                crouchWant = 1;
            } else if (p.defence.includes("play_dead") && veryClose && danger) {
                action = "play_dead";
                target = {...agent.offset};
                crouchWant = 1;
            } else if (danger && !me.escapes && (me.sessile || (p.defence.includes("armour") && close && (p.defence[0] === "armour" || (me.speed ?? 50) < 25)))) {
                // Its armour is its defence (a tortoise, a pangolin, a snail, a barnacle): it pulls in and stays put.
                action = "withdraw";
                target = {...agent.offset};
                crouchWant = 1;
            } else if (p.defence.includes("freeze") && !me.shared.moving && !veryClose && sinceReact < 2.5 + 2 * unit(me.id, "freeze")) {
                // Cryptic and still: it holds still a while before it runs (or instead, if the threat goes by).
                action = "freeze";
                target = {...agent.offset};
                crouchWant = 0.6;
            } else if (danger && dangerInput && !dangerInput.chasing && hasRole(me.slug, "equid") && (hasRole(dangerInput.slug, "hunter") || hasRole(dangerInput.slug, "dog")) && d < Math.max(me.length * 1.1, 1.5) && Math.sin(me.shared.yaw) * -dx + Math.cos(me.shared.yaw) * -dz < 0) {
                // Cross reactions: a zebra or an ass with a predator right at its heels (behind it, inside its own length;
                // not a meal's chase, which it runs from) turns its rump to it and kicks (Kruuk 1972; Estes 1991): its back
                // to the threat, its head turned to watch it.
                action = "threat_display";
                target = {...agent.offset};
                faceYaw = Math.atan2(dx, dz);
                crossRule = "equid_kick";
            } else if (close || (heardNow && (heardNow.flight || Boolean(byId.get(heardNow.threat)?.shared.aloft) || Math.hypot(me.shared.x - heardNow.tx, me.shared.z - heardNow.tz) < flightDistance * ALARM_FLIGHT))) {
                // It runs from what it sees close, from its group running, from an alarm about a raptor (it comes fast),
                // or from one about a threat not far off; an alarm about one far away on the ground only puts it on
                // alert (head up, looking where the caller looked).
                action = "flee";
                const threatId = danger ? danger.id : heardNow!.threat;
                // From a chase it scatters: each off at its own angle either side of straight away (`SCATTER`).
                const fan = byId.get(threatId)?.chasing ? (unit(me.id, "scatter") * 2 - 1) * SCATTER : 0;
                const away = {x: (dx / d) * Math.cos(fan) + (dz / d) * Math.sin(fan), z: (dz / d) * Math.cos(fan) - (dx / d) * Math.sin(fan)};
                // From a raptor overhead it makes for cover (a burrow, a bush, a tree), not for the open with its group.
                const dir = this.fleeDirection(me, agent, away, world, kin, Boolean(byId.get(threatId)?.shared.aloft));
                const reach = this.envelope(me, true);
                target = {x: dir.x * reach, z: dir.z * reach};
                speed = fleeSpeed(me);
                faceYaw = Math.atan2(dir.x, dir.z);
                crouchWant = p.defence.includes("flee_cover") ? 0.2 : 0;
                // Running, it looks where it runs, with a glance back at the threat now and then (its own rhythm).
                const glance = (world.now - agent.reactedAt + 2.2 * unit(me.id, "glance-back")) % 2.2 < 0.55;
                if (!glance) {
                    look = {x: me.shared.x + agent.offset.x + dir.x * 4, y: me.shared.y + (me.headHeight ?? me.length * 0.5), z: me.shared.z + agent.offset.z + dir.z * 4};
                    lookLabel = "ahead";
                }
            } else if (p.defence.includes("threat") && veryClose) {
                action = "threat_display";
                target = {...agent.offset};
                faceYaw = Math.atan2(from.x - me.shared.x, from.z - me.shared.z);
            } else {
                // Watching it from a safe distance: head up, still. (Cross reactions: a herd animal draws in to its group
                // and faces it: Hamilton 1971; Mech 1970.)
                action = "alert";
                const bunch = this.bunched(me, agent, kin, from);
                target = bunch ?? {...agent.offset};
                if (bunch) {
                    crossRule = "herd_bunch";
                    faceYaw = Math.atan2(from.x - me.shared.x, from.z - me.shared.z);
                    speed = 0.8 * Math.max(me.length, 0.3);
                }
            }
        } else if ((REACTING.has(agent.mode) || agent.mode === "recover") && !agent.cross && !this.pairs.has(me.id)) {
            // It calms down: still watchful a while (the alarm level), then back to its business at a walk.
            const level = alarmLevel((world.now - agent.reactedAt) * 1000, 12000 * (1.4 - p.learning * 0.6));
            if (level > 0.05) {
                action = "recover";
                target = {x: agent.offset.x * 0.995, z: agent.offset.z * 0.995};
                const remembered = agent.memory.predators[agent.memory.predators.length - 1];
                if (remembered) {
                    look = {x: remembered.x, y: me.shared.y + 1, z: remembered.z};
                    lookLabel = "spot";
                }
            } else {
                agent.mode = "scan";
                agent.choice = "scan";
                agent.choiceUntil = world.now;
            }
        }

        // MARK: Hunting (visual only, never a catch)
        const dangerous = REACTING.has(action) || action === "recover";
        if (!dangerous && prey && agent.needs.hunger > 0.25) {
            const other = prey.input;
            const style = p.hunt;
            look = {x: other.shared.x, y: other.shared.y + other.length * 0.4, z: other.shared.z};
            lookLabel = other.id;
            if (style.includes("stalk") || style.includes("pack") || style.includes("pursuit")) {
                action = "stalk";
                crouchWant = style.includes("stalk") ? 0.55 : 0.25;
                const ux = other.shared.x - me.shared.x;
                const uz = other.shared.z - me.shared.z;
                const ul = Math.hypot(ux, uz) || 1;
                // Pack mates fan out, each to its own side.
                const side = style.includes("pack") ? (unit(me.id, "pack-side") - 0.5) * 2 : 0;
                const reach = this.envelope(me, false);
                target = {x: (ux / ul) * reach + (-uz / ul) * side * reach * 0.6, z: (uz / ul) * reach + (ux / ul) * side * reach * 0.6};
                speed = 0.5 * Math.max(me.length, 0.3);
                faceYaw = Math.atan2(ux, uz);
            } else {
                action = "watch_prey";
                target = {...agent.offset};
                crouchWant = style.includes("ambush") ? 0.4 : 0;
            }
        }

        // MARK: The steered animal (PC-FEEL encounters: rules C, D, E; A and B are the danger and hunting above)
        let encounter = false;
        if (!dangerous && action !== "stalk" && action !== "watch_prey" && this.steeredNow && this.steeredNow.id !== me.id) {
            const o = this.steeredNow;
            const ux = o.shared.x - me.shared.x;
            const uz = o.shared.z - me.shared.z;
            const ud = Math.hypot(ux, uz) || 1e-3;
            const toward = Math.atan2(ux, uz);
            const court = me.courted && me.courted.by === o.id ? me.courted.answer : null;
            if (court === "receptive" || court === "rival") {
                // C: it answers the display (faces it, comes to about a body length and a half, displays back), or a
                // rival squares up to it, head on.
                encounter = true;
                action = court === "receptive" ? "court_answer" : "threat_display";
                const keep = (me.length + o.length) * 0.75 + 0.2;
                const k = court === "receptive" ? Math.max(ud - keep, 0) / ud : 0;
                target = {x: agent.offset.x + ux * k, z: agent.offset.z + uz * k};
                speed = 0.8 * Math.max(me.length, 0.3);
                faceYaw = toward;
                look = {x: o.shared.x, y: o.shared.y + o.length * 0.4, z: o.shared.z};
                lookLabel = o.id;
            } else if (court === "refuse" || ud < ENCOUNTER_REACH) {
                const rival = rivalOf(me, o) && ud < Math.max(3 * me.length + 1, 2.5);
                const space = personalSpace(me, o) * (me.intel.mixed && o.intel.mixed ? 0.6 : 1);
                // E: another kind (no food link either way: those are danger or hunting) comes into its space: it steps
                // aside unless it is much the bigger (an elephant walks on, a bird hops aside). Mixed herds stand closer.
                const otherKind = o.slug !== me.slug && me.length < o.length * 1.5 && ud < space;
                if (court === "refuse" || otherKind) {
                    encounter = true;
                    action = "make_way";
                    const reach = this.envelope(me, false);
                    target = {x: agent.offset.x - (ux / ud) * reach, z: agent.offset.z - (uz / ud) * reach};
                    speed = 1.2 * Math.max(me.length, 0.3);
                    look = {x: o.shared.x, y: o.shared.y + o.length * 0.4, z: o.shared.z};
                    lookLabel = o.id;
                } else if (rival) {
                    // D: a territorial one (or a male in season) squares up to a same-sex grown one of its kind.
                    encounter = true;
                    action = "threat_display";
                    target = {...agent.offset};
                    faceYaw = toward;
                    look = {x: o.shared.x, y: o.shared.y + o.length * 0.4, z: o.shared.z};
                    lookLabel = o.id;
                }
            }
        }

        // MARK: Cross reactions (`cross-reactions.ts`): another kind met (or a person, a kill, a call), two in a chase.
        // (A dog's chase of a cat is a cross reaction, not a hunt: it is fed; a cat still stalks a bird and stops short.)
        let crossed = false;
        if (!encounter && !dangerous && (!(action === "stalk" || action === "watch_prey") || hasRole(me.slug, "dog"))) {
            const m = this.crossStep(me, agent, world, around, byId, youngOf, perceiveFrame);
            if (m) {
                crossed = true;
                action = m.action;
                target = m.target;
                speed = m.speed;
                look = m.look;
                lookLabel = m.label;
                faceYaw = m.face;
                crouchWant = m.crouch;
                liftWant = m.lift;
                crossRule = m.rule;
                crossVoice = m.voice;
                wide = m.wide;
            }
        }

        // MARK: Calm choices (utility)
        if (!crossed && !encounter && !dangerous && action !== "stalk" && action !== "watch_prey") {
            if (world.now >= agent.choiceUntil) {
                const choice = this.choose(me, agent, world, kin, byId);
                agent.choice = choice;
                // Each holds its choice for its own time (seeded), so a herd's members change at different moments.
                const hold = 2.5 + 6 * unit(me.id, "hold", Math.floor(world.now / 3));
                agent.choiceUntil = world.now + hold * (choice === "sentinel" ? 3 : 1);
                agent.lookAt = null;
            }
            action = agent.choice;
            const calm = this.calmAction(me, agent, action, world, kin, byId);
            target = calm.target;
            speed = calm.speed;
            crouchWant = calm.crouch;
            look = calm.look;
            lookLabel = calm.label;
            faceYaw = calm.face;
            // SENSES item 4 (owner 12-04): a long call of its own kind (an elephant's rumble, a wolf's howl, a lion's
            // roar: `senses.ts` LONG_CALLS) heard, calm: it stops and turns to where it came from, head up, a few seconds.
            const call = world.longCalls?.length ? heardLongCall({id: me.id, slug: me.slug, x: me.shared.x, z: me.shared.z}, world.longCalls, world.now) : null;
            if (call && !heardNow) {
                target = {x: agent.offset.x, z: agent.offset.z};
                speed = 0;
                look = {x: call.x, y: me.shared.y + me.length * 0.7, z: call.z};
                lookLabel = "a call";
                faceYaw = Math.atan2(call.x - me.shared.x, call.z - me.shared.z);
            }
        }

        // MARK: Keep to the shared layer: inside the envelope, and never onto prey.
        // Reacting or recovering, it keeps the room it fled into (it does not walk back toward a threat still in view);
        // it eases back while it recovers, and is pulled in to its calm reach only once calm.
        const reach = action === "investigate_camera" ? this.investigateReach(me) : this.envelope(me, REACTING.has(action) || action === "recover" || wide || CROSS_WIDE.has(action));
        const tl = Math.hypot(target.x, target.z);
        if (tl > reach) {
            target = {x: (target.x / tl) * reach, z: (target.z / tl) * reach};
        }
        // Away from a remembered predator spot (it avoids where it saw one), within the envelope.
        const fresh = agent.memory.predators.find((m) => world.now - m.t < 20 + 40 * p.learning && Math.hypot(m.x - me.shared.x, m.z - me.shared.z) < 12);
        // (Not while it reacts: an alert, freezing or withdrawn animal holds still; a fleeing one has its own way.)
        // (Nor when the shared layer has it watching a predator from the far side of its range: that is the avoiding, done once.)
        if (fresh && !REACTING.has(action) && !crossed && me.shared.doing !== "watch") {
            const ux = me.shared.x - fresh.x;
            const uz = me.shared.z - fresh.z;
            const ul = Math.hypot(ux, uz) || 1;
            const push = reach * 0.5 * Math.min(fresh.strength, 1);
            target = {x: target.x + (ux / ul) * push, z: target.z + (uz / ul) * push};
            const l2 = Math.hypot(target.x, target.z);
            if (l2 > reach) target = {x: (target.x / l2) * reach, z: (target.z / l2) * reach};
        }
        // It faces the way it goes (a full turn if need be), and turns on the spot before it sets off; only a deliberate
        // back-step goes backwards, slowly. (Before, a play hop or a flee whose way lay behind it ran it backwards.)
        if (action === "back_off_camera" && agent.mode !== "back_off_camera") agent.backStepUntil = world.now + BACK_OFF_STEP_SECONDS;
        // PETS-RIG stage 11 (the ball python in the open): a snake never steps back. Every way it goes on land pushes it
        // head first (Gray 1946; Gray & Lissmann 1950), and its body lies on the head's own trail: a back-step looped its
        // head round on the spot and heaped the body up. It turns and crawls away.
        const backStep = !locoStyle(me.slug, me.plan).legless && (action === "back_off_camera" ? world.now < agent.backStepUntil : BACK_STEPS.has(action));
        if (backStep) speed = Math.min(speed, BACK_STEP_SPEED);
        // (Not past its own clips' pace: an unhurried move at its walk's cap (1.2, as the schedule), a hurried one at
        // its run's. These speeds were in metres from a 0.3 m floor: a 9 cm clawed frog investigated the camera at 1.6
        // times its walk, an alligator whose walk is 0.05 lengths a second at 2.3. A flight keeps `fleeSpeed`.)
        if (action !== "flee" && !CROSS_WIDE.has(action)) speed = Math.min(speed, paceCap(me, speed > 1.5 * Math.max(me.length, 0.3)));
        const wx = target.x - agent.offset.x;
        const wz = target.z - agent.offset.z;
        const wl = Math.hypot(wx, wz);
        let moveFace: number | null = null;
        // A move starts above 0.3 m/s and, once going, carries on down to 0.15 (no flicking between moving and standing);
        // a slow walker's at half its own speed.
        const moveFrom = Math.min(world.now < agent.moveHold ? 0.15 : 0.3, speed * 0.5);
        if (!backStep && wl > 1e-4 && dt > 0 && Math.min(wl / dt, speed) > moveFrom) {
            const dir = Math.atan2(wx, wz);
            moveFace = dir;
            // More than 70 degrees off the way: it turns on the spot first (no step), then goes.
            // (A chase or a flight banks round: no stop to turn.)
            if (!CROSS_WIDE.has(action) && Math.abs(wrapAngle(dir - (me.shared.yaw + agent.bodyYaw))) > 1.2) speed = 0;
        }
        const before = {x: agent.offset.x, z: agent.offset.z};
        this.moveOffset(agent, target, speed, dt, reach);
        if (action === "stalk" && prey) this.keepShort(me, agent, prey.input);
        // Its actual step this frame (the envelope pulling it in, keeping short of prey) decides the facing when it is a move.
        const sx = agent.offset.x - before.x;
        const sz = agent.offset.z - before.z;
        if (!backStep && dt > 0 && Math.hypot(sx, sz) / dt > moveFrom) moveFace = Math.atan2(sx, sz);
        if (moveFace !== null) agent.moveHold = world.now + 0.4;

        agent.mode = action;
        if (look) {
            agent.lookAt = look;
            agent.lookLabel = lookLabel;
        }
        const scan = !look && (action === "scan" || action === "sentinel" || action === "alert");
        this.stepLook(me, agent, look, scan, world, dt, limits, faceYaw, action, moveFace);
        agent.crouch += (crouchWant - agent.crouch) * Math.min(dt * 4, 1);
        const alarmed = agent.threat || heardNow ? 1 : action === "recover" ? alarmLevel((world.now - agent.reactedAt) * 1000) : 0;
        // Woken here: kept up while it reacts or recovers; calm, it goes back to sleep when its time is up.
        if (agent.woke && (REACTING.has(action) || action === "recover" || agent.threat || heardNow)) agent.woke.until = Math.max(agent.woke.until, world.now + 6);
        const result = this.output(agent, me, action, called, alarmed, look ? lookLabel : null, true);
        // 3.3 batch (A): defence moves.
        if (pressed) result.pressed = true;
        // Cross reactions: its height (eased down when a flight is broken off: never a drop) and the reaction's name.
        agent.lift = crossed ? liftWant : Math.max(agent.lift - 3 * dt, 0);
        if (agent.lift > 1e-3) result.lift = agent.lift;
        if (crossRule) result.cross = crossRule;
        // Lane CALLS: its alarm, else (on its perception frames) the call the moment asks for, at its kind's own rate.
        let voice = alarmVoice;
        // (Cross reactions: the reaction's own call, at its type's rate: a bark, a hiss, a scold, a trumpet, a song.)
        if (!voice && crossVoice && !stormQuiet(world)) {
            voice = crossVoice;
            agent.calls[voice.type] = world.now;
            if (voice.type === "alarm") agent.calledAt = world.now;
        }
        if (!voice && perceiveFrame && !QUIET.has(action) && !stormQuiet(world) && (calls.warning || calls.territorial || calls.courtship || calls.contact)) {
            const threat = danger ? {distance: Math.hypot(me.shared.x - danger.x, me.shared.z - danger.z), flightDistance: p.flight * person.fleeDistance, aerial: Boolean(byId.get(danger.id)?.shared.aloft)} : heardNow ? {distance: Infinity, flightDistance: 1, aerial: false} : null;
            const displaying = action === "threat_display" || (action === "shield_young" && pressed);
            voice = contextCall(me.id, calls, this.callSituation(me, calls, world, around, byId, youngOf, threat, displaying), agent.calls);
            if (voice) agent.calls[voice.type] = world.now;
        }
        if (voice) {
            result.voice = voice;
            this.voices.push({id: me.id, ...voice});
        }
        return result;
    }

    // MARK: Cross reactions

    /** Herd bunching: toward its group's middle (most of the way), facing the threat; null when it is no herd animal or alone. */
    private bunched(me: ReactiveInput, agent: Agent, kin: ReactiveInput[], from: {x: number; z: number}): {x: number; z: number} | null {
        if (kin.length < 2 || !hasRole(me.slug, "herd")) return null;
        let x = 0;
        let z = 0;
        for (const k of kin) {
            const o = this.agents.get(k.id)?.offset;
            x += k.shared.x + (o?.x ?? 0);
            z += k.shared.z + (o?.z ?? 0);
        }
        x = x / kin.length - me.shared.x;
        z = z / kin.length - me.shared.z;
        // (Never toward the threat: it closes up sideways or back, it doesn't walk out to it; a few steps, its calm reach.)
        const fx = from.x - me.shared.x;
        const fz = from.z - me.shared.z;
        const fl = Math.hypot(fx, fz) || 1;
        const toward = (fx * x + fz * z) / fl;
        if (toward > 0) {
            x -= (fx / fl) * toward;
            z -= (fz / fl) * toward;
        }
        const l = Math.hypot(x, z) * 0.7;
        if (l < 0.2) return null;
        const reach = Math.min(l, 0.5 * this.envelope(me, false), 0.75);
        void agent;
        return {x: (x / (l / 0.7)) * reach, z: (z / (l / 0.7)) * reach};
    }

    /** A cross call now, if its type's gap has run (the gaps of `ark-call-context.ts`; a scold or an alarm every 4–6 s). */
    private crossCall(me: ReactiveInput, agent: Agent, type: ArkCallType | null, urgency: number, now: number): ArkContextCall | null {
        if (!type) return null;
        const last = agent.calls[type];
        const base = type === "alarm" ? 4 : CALL_GAP_S[type].short;
        const spread = type === "alarm" ? 2 : CALL_GAP_S[type].spread;
        if (last !== undefined && now - last < base + spread * unit(me.id, `${type}-cross`, Math.floor(last * 10))) return null;
        return {type, urgency: clamp01(urgency)};
    }

    /** Where another is drawn now (its own offset included). */
    private drawnAt(o: ReactiveInput): {x: number; z: number} {
        const a = this.agents.get(o.id);
        return {x: o.shared.x + (a?.offset.x ?? 0), z: o.shared.z + (a?.offset.z ?? 0)};
    }

    private crossStep(me: ReactiveInput, agent: Agent, world: ReactiveWorld, around: (x: number, z: number, r: number) => ReactiveInput[], byId: Map<string, ReactiveInput>, youngOf: Map<string, ReactiveInput[]>, perceiveFrame: boolean): CrossMove | null {
        const now = world.now;
        const pair = this.pairs.get(me.id);
        if (pair) {
            const m = this.pairMove(pair, me, agent, world, byId);
            if (m) return m;
            this.endPair(pair, world, byId);
        }
        let st = agent.cross;
        if (st) {
            const gone = st.target !== null && st.target !== "person" && st.target !== "kill" && st.target !== "sound" && (!byId.has(st.target) || (this.sleeping(byId.get(st.target)!) && !WAKING.has(st.rule) && st.rule !== "primate_snake"));
            if (now >= st.until || gone) {
                agent.cross = null;
                agent.crossNext = now + CROSS_REST[0] + (CROSS_REST[1] - CROSS_REST[0]) * unit(me.id, "cross-rest", Math.floor(now));
                st = null;
            }
        }
        if (!st && perceiveFrame && now >= agent.crossNext && !this.pairs.has(me.id)) {
            st = agent.cross = this.crossPick(me, agent, world, around, byId, youngOf);
            if (!st && this.pairs.has(me.id)) return this.pairMove(this.pairs.get(me.id)!, me, agent, world, byId);
        }
        return st ? this.crossMove(st, me, agent, world, byId) : null;
    }

    /** What it reacts to now, if anything (on its perception frames), in order of what matters most to it. */
    private crossPick(me: ReactiveInput, agent: Agent, world: ReactiveWorld, around: (x: number, z: number, r: number) => ReactiveInput[], byId: Map<string, ReactiveInput>, youngOf: Map<string, ReactiveInput[]>): CrossState | null {
        const now = world.now;
        const roll = (k: string) => unit(me.id, `cross-${k}`, Math.floor(now / 3));
        const state = (rule: CrossRuleId, target: string | null, at: {x: number; z: number}, seconds: [number, number]): CrossState => ({rule, target, tx: at.x, tz: at.z, t0: now, until: now + seconds[0] + (seconds[1] - seconds[0]) * roll(`${rule}-hold`), seed: roll(`${rule}-seed`), from: null, to: null});
        const dog = hasRole(me.slug, "dog");
        const cat = hasRole(me.slug, "cat");
        const mobber = hasRole(me.slug, "songbird") || hasRole(me.slug, "corvid");
        const flush = flushable(me);
        const roles = dog || cat || mobber || flush || hasRole(me.slug, "waterfowl") || hasRole(me.slug, "primate") || hasRole(me.slug, "elephant") || hasRole(me.slug, "carrion") || hasRole(me.slug, "treeSquirrel") || hasRole(me.slug, "livestock") || hasRole(me.slug, "territorial") || hasRole(me.slug, "courtChase") || hasRole(me.slug, "klepto") || hasRole(me.slug, "herd") || me.adult === false;
        if (!roles) return null;
        const near = around(me.shared.x, me.shared.z, CROSS_REACH);
        const dist = (o: {x: number; z: number}) => Math.hypot(o.x - me.shared.x, o.z - me.shared.z);
        const nearest = (test: (o: ReactiveInput) => boolean, r: number): ReactiveInput | null => {
            let best: ReactiveInput | null = null;
            let bd = r;
            for (const o of near) {
                if (o.id === me.id || o.steered || !test(o)) continue;
                const d = dist(o.shared);
                if (d < bd) {
                    bd = d;
                    best = o;
                }
            }
            // (It has to notice it: its own senses, as for a threat.)
            return best && perceive(me, best, world, 1, 2) ? best : null;
        };
        const person = (r: number, min = 0, moving = true): CrossPerson | null => {
            let best: CrossPerson | null = null;
            let bd = r;
            for (const p of world.people ?? []) {
                if (moving && !p.moving) continue;
                const d = dist(p);
                if (d >= min && d < bd) {
                    bd = d;
                    best = p;
                }
            }
            return best;
        };
        const awake = (o: ReactiveInput) => !this.sleeping(o) && !o.acting;
        const mine = this.envelope(me, true);
        const young = (youngOf.get(me.id) ?? []).some((y) => dist(y.shared) < Math.max(6 * me.length, 4));

        // A small bird on the ground: something big walking at it, a dog's dash, a person walking by: it flushes.
        if (flush) {
            const fid = (o: ReactiveInput) => Math.min(2 + 4 * o.length, 8);
            const big = nearest((o) => !o.shared.aloft && o.length > me.length * 3 && (o.shared.moving || this.agents.get(o.id)?.mode === "chase") && dist(o.shared) < fid(o) && !hasRole(o.slug, "raptor"), 8);
            const p = big ? null : person(5);
            if (big || p) {
                const at = big ? big.shared : p!;
                return state("flush", big ? big.id : "person", at, [5, 8]);
            }
        }
        // A cat: a dog near.
        if (cat) {
            const d = nearest((o) => hasRole(o.slug, "dog") && awake(o), 9);
            if (d) {
                const coming = this.agents.get(d.id)?.cross?.target === me.id || dist(d.shared) < 3;
                if (coming) agent.reactedAt = now;
                return state(coming ? "cat_flee" : "cat_arch", d.id, d.shared, coming ? [3, 4] : [3, 6]);
            }
        }
        // A goose or swan with young (a farm goose any time): a dog, a fox, a hunter or a person close.
        if (hasRole(me.slug, "waterfowl") && (young || me.slug === "domestic-goose")) {
            const o = nearest((o) => (hasRole(o.slug, "dog") || hasRole(o.slug, "fox") || hasRole(o.slug, "hunter")) && awake(o), 10);
            const p = o ? null : person(8, 0, false);
            if (o || p) return state("waterfowl_guard", o ? o.id : "person", o ? o.shared : p!, [4, 7]);
        }
        // An elephant: a hunter (or a person) near, more so with its young by it.
        if (hasRole(me.slug, "elephant")) {
            const o = nearest((o) => hasRole(o.slug, "hunter") && awake(o), 22);
            const p = o ? null : person(12);
            if ((o || p) && roll("elephant") < (young ? 0.85 : 0.4)) return state("elephant_charge", o ? o.id : "person", o ? o.shared : p!, [5, 8]);
        }
        // A primate: a snake.
        if (hasRole(me.slug, "primate")) {
            const o = nearest((o) => hasRole(o.slug, "snake"), 9);
            if (o) return state("primate_snake", o.id, o.shared, [6, 12]);
            // (Its troop's alarm at one: it comes to look too.)
            for (const k of near) {
                if (k.slug !== me.slug || k.id === me.id) continue;
                const s = this.agents.get(k.id)?.cross;
                const snake = s?.rule === "primate_snake" && s.target ? byId.get(s.target) : null;
                if (snake && dist(snake.shared) < 14) return state("primate_snake", snake.id, snake.shared, [5, 9]);
            }
        }
        // A tree squirrel up off the ground: a predator below: it stays and scolds.
        if (hasRole(me.slug, "treeSquirrel") && me.raised) {
            const o = nearest((o) => (hasRole(o.slug, "cat") || hasRole(o.slug, "dog") || hasRole(o.slug, "fox") || hasRole(o.slug, "raptor") || hasRole(o.slug, "snake") || this.eats(o, me)) && awake(o), 16);
            if (o) return state("squirrel_scold", o.id, o.shared, [6, 10]);
        }
        // Corvids and small songbirds: a perched hawk or owl (asleep or not: owls are mobbed at their day roost), or
        // one of theirs already mobbing it (the calls recruit: Hurd 1996).
        if (mobber) {
            const o = nearest((o) => mobs(me, o), hasRole(me.slug, "corvid") ? 25 : 18);
            if (o) return state("mob", o.id, o.shared, [10, 20]);
            for (const k of near) {
                if (k.id === me.id || !(hasRole(k.slug, "songbird") || hasRole(k.slug, "corvid")) || dist(k.shared) > 20) continue;
                const s = this.agents.get(k.id)?.cross;
                const raptor = s?.rule === "mob" && s.target ? byId.get(s.target) : null;
                if (raptor && dist(raptor.shared) < 25) return state("mob", raptor.id, raptor.shared, [8, 15]);
            }
        }
        // Gulls, the skua, frigatebirds: a bird eating a real meal; corvids: a raptor at its kill.
        if ((hasRole(me.slug, "klepto") || hasRole(me.slug, "corvid")) && world.kills?.length) {
            for (const k of world.kills) {
                const eater = byId.get(k.eater);
                if (!eater || eater.id === me.id || dist(k) > 20) continue;
                const bird = eater.plan === "flying_bird" || eater.plan === "walking_bird";
                if ((hasRole(me.slug, "klepto") && bird && eater.length < me.length * 1.6) || (hasRole(me.slug, "corvid") && hasRole(eater.slug, "raptor"))) return state("klepto", eater.id, k, [8, 14]);
            }
        }
        // A dog.
        if (dog) {
            // A cat, a tree squirrel, a fox: it barks, or runs at it.
            // (Asleep too: a cat curled up in the open is still a cat to it; the bark wakes it.)
            const o = nearest((o) => (hasRole(o.slug, "cat") || hasRole(o.slug, "treeSquirrel") || hasRole(o.slug, "fox")) && (awake(o) || (hasRole(o.slug, "cat") && !o.acting)) && !o.shared.aloft, 15);
            if (o) return state(roll("chase") < 0.5 ? "dog_chase" : "dog_bark", o.id, o.shared, [3, 6]);
            // Another dog: they meet (nose to tail, round each other).
            const other = nearest((o) => hasRole(o.slug, "dog") && awake(o) && !this.pairs.has(o.id) && dist(o.shared) < (mine + this.envelope(o, true)) * 0.85, 9);
            if (other && roll("meet") < 0.7) {
                this.startPair("dog_meet", "round", other, me, world, byId);
                return null;
            }
            // Birds on the ground: a dash at them.
            const b = nearest((o) => flushable(o) && dist(o.shared) < 10, 10);
            if (b && roll("birds") < 0.4) return state("dog_birds", b.id, b.shared, [2, 3]);
            // A person going by (not one right by it: its walker).
            const p = person(14, 3);
            if (p && roll("person") < 0.5) return state("dog_bark", "person", p, [2, 4]);
        }
        // Carrion birds: a fresh kill.
        if (hasRole(me.slug, "carrion") && world.kills?.length) {
            const k = world.kills.find((k) => k.eater !== me.id && dist(k) < 45);
            if (k) return state("carrion_gather", "kill", k, [15, 30]);
        }
        // Farm animals: a carer walking near.
        if (hasRole(me.slug, "livestock")) {
            const p = (world.people ?? []).find((p) => p.carer && p.moving && dist(p) < 15);
            if (p) return state("livestock_follow", "person", p, [6, 10]);
        }
        // Chases: a same-kind intruder (territorial), a female in season (courtship), young at play, squirrels round a trunk.
        const flyer = me.plan === "flying_bird" || me.plan === "insect" || me.plan === "flying_insect";
        if (hasRole(me.slug, "territorial") && me.adult !== false) {
            const o = nearest((o) => o.slug === me.slug && o.adult !== false && awake(o) && !this.pairs.has(o.id) && (me.sex == null || o.sex == null || me.sex === o.sex) && !o.shared.aloft && dist(o.shared) < mine + this.envelope(o, true), 12);
            if (o && roll("territory") < 0.6) {
                this.startPair("territorial_chase", flyer ? "flight" : "ground", o, me, world, byId);
                return null;
            }
        }
        if (hasRole(me.slug, "courtChase") && me.inSeason && me.sex === "male" && me.adult !== false) {
            const o = nearest((o) => o.slug === me.slug && o.sex === "female" && o.adult !== false && awake(o) && !this.pairs.has(o.id) && !o.shared.aloft && dist(o.shared) < mine + this.envelope(o, true), 12);
            if (o && roll("court") < 0.5) {
                this.startPair("court_chase", flyer ? "flight" : "ground", o, me, world, byId);
                return null;
            }
        }
        if (hasRole(me.slug, "treeSquirrel") && !me.raised && world.refuge) {
            const o = nearest((o) => o.slug === me.slug && awake(o) && !this.pairs.has(o.id) && !o.raised && dist(o.shared) < 4, 4);
            const tree = o ? world.refuge(me.shared.x, me.shared.z, "tree", Math.min(mine, 3)) : null;
            if (o && tree && roll("spiral") < 0.5 && (me.inSeason || roll("spiral-play") < 0.4)) {
                this.startPair("squirrel_spiral", "spiral", o, me, world, byId, tree);
                return null;
            }
        }
        if (me.adult === false && (me.plan === "quadruped" || me.plan === "primate")) {
            const o = nearest((o) => o.slug === me.slug && o.adult === false && awake(o) && !this.pairs.has(o.id) && dist(o.shared) < 4, 4);
            if (o && roll("play") < 0.45) {
                this.startPair("play_chase", "ground", o, me, world, byId);
                return null;
            }
        }
        if (hasRole(me.slug, "primate") && RESTING.has(me.shared.doing) && !me.shared.moving) {
            const o = nearest((o) => o.slug === me.slug && awake(o) && !this.pairs.has(o.id) && RESTING.has(o.shared.doing) && !o.shared.moving && dist(o.shared) < Math.max(3, me.length * 4), 6);
            // (Now and then: a bout, then a long while before the next: grooming fills a tenth to a fifth of a monkey's day, Dunbar 1991.)
            if (o && roll("groom") < 0.06) {
                this.startPair("allogroom", "groom", o, me, world, byId);
                return null;
            }
        }
        // A grazer (a herd animal feeding): another kind's call just now, in its hearing: it lifts its head to it.
        if (hasRole(me.slug, "herd") && FEEDING.has(me.shared.doing)) {
            const c = this.heardCalls.find((c) => c.slug !== me.slug && now - c.at < 1.5 && dist(c) < me.intel.hearing * 0.8);
            if (c) return state("head_up", "sound", c, [2, 4]);
        }
        return null;
    }

    /** The move a reaction asks for now (one animal's). */
    private crossMove(st: CrossState, me: ReactiveInput, agent: Agent, world: ReactiveWorld, byId: Map<string, ReactiveInput>): CrossMove | null {
        const now = world.now;
        const t = now - st.t0;
        const other = st.target && byId.get(st.target);
        if (other) {
            const at = this.drawnAt(other);
            st.tx = at.x;
            st.tz = at.z;
        }
        const len = Math.max(me.length, 0.3);
        const tLen = other ? other.length : st.target === "person" ? 0.5 : 1;
        const ux = st.tx - me.shared.x;
        const uz = st.tz - me.shared.z;
        const ud = Math.hypot(ux, uz) || 1e-3;
        const toward = Math.atan2(ux, uz);
        const lookY = other ? other.shared.y + other.length * 0.4 : st.target === "person" ? me.shared.y + 1.4 : me.shared.y + len * 0.6;
        const look = {x: st.tx, y: lookY, z: st.tz};
        const label = st.target ?? null;
        const wide = this.envelope(me, true);
        const rule = CROSS_VOICE[st.rule];
        const call = (urgency: number) => this.crossCall(me, agent, rule, urgency, now);
        const stay = {x: agent.offset.x, z: agent.offset.z};
        /** A point on the line to it, `gap` short of it, never past its room. */
        const short = (gap: number, share = 1) => {
            const k = Math.max(ud - gap, 0) / ud;
            let x = ux * k;
            let z = uz * k;
            const l = Math.hypot(x, z);
            if (l > wide * share) {
                x *= (wide * share) / l;
                z *= (wide * share) / l;
            }
            return {x, z};
        };
        const base = {look, label, crouch: 0, lift: 0, rule: st.rule, wide: false, voice: null as ArkContextCall | null};
        switch (st.rule) {
            case "dog_bark":
                return {...base, action: "threat_display", target: stay, speed: 0, face: toward, voice: call(0.7)};
            case "dog_meet":
                // A play bow to its friend (front down, rump up: drawn as the crouch), facing it.
                return {...base, action: "play", target: stay, speed: 0, face: toward, crouch: 0.7};
            case "dog_chase":
            case "dog_birds":
            case "waterfowl_guard":
            case "elephant_charge": {
                // A run at it (to its room's edge, short of it), then it stands and displays.
                const run = st.rule === "elephant_charge" ? 1.8 : st.rule === "waterfowl_guard" ? 1.2 : 2;
                const share = st.rule === "elephant_charge" ? 0.7 : st.rule === "waterfowl_guard" ? 0.5 : 1;
                const crouch = st.rule === "waterfowl_guard" ? 0.35 : 0;
                const gap = minGapOf(len, tLen);
                if (t < run) return {...base, action: "chase", target: short(gap, share), speed: fleeSpeed(me) * (st.rule === "elephant_charge" ? 0.8 : 1), face: toward, crouch, wide: true, voice: st.rule === "dog_birds" ? null : call(0.9)};
                if (st.rule === "dog_birds") return {...base, action: "scan", target: stay, speed: 0, face: null, wide: true};
                return {...base, action: "threat_display", target: stay, speed: 0, face: toward, crouch, wide: true, voice: call(0.8)};
            }
            case "cat_arch":
                // Side-on to the dog (the arch is shown broadside: Leyhausen 1979), head on it.
                return {...base, action: "threat_display", target: stay, speed: 0, face: toward + (st.seed < 0.5 ? 1 : -1) * Math.PI * 0.45, voice: call(0.8)};
            case "cat_flee": {
                const away = {x: -ux / ud, z: -uz / ud};
                const dir = this.fleeDirection(me, agent, away, world, [], false);
                return {...base, action: "flee", target: {x: dir.x * wide, z: dir.z * wide}, speed: fleeSpeed(me), face: Math.atan2(dir.x, dir.z), wide: true};
            }
            case "mob":
            case "klepto": {
                // A ring about it (a few of its lengths off), hopping about; every few seconds a dive pass at its head.
                const gap = Math.min(Math.max(tLen * (st.rule === "klepto" ? 1.5 : 2) + 0.8, 1.2), 6);
                const every = st.rule === "klepto" ? 2.5 : 3.5;
                const n = Math.floor(t / every);
                const into = t - n * every;
                const dive = 1.1;
                const ring = short(gap);
                const hop = (unit(me.id, "mob-hop", Math.floor(t / 1.4)) - 0.5) * Math.min(len * 3, 0.8);
                const home = {x: ring.x + (-uz / ud) * hop, z: ring.z + (ux / ud) * hop};
                if (n > 0 && into < dive && unit(me.id, "mob-dive", n) < 0.75) {
                    const reach = short(Math.max(tLen * 0.6, 0.4));
                    const p = divePassAt(home, reach, into, dive, Math.min(Math.max(tLen * 1.2 + 0.4, 0.6), 2.5));
                    return {...base, action: "sally", target: {x: p.x, z: p.z}, speed: 40, face: toward, lift: p.y, wide: true, voice: call(0.8)};
                }
                return {...base, action: "alert", target: home, speed: 1.2 * len, face: toward, wide: true, voice: call(0.6)};
            }
            case "primate_snake": {
                // Closer, to a safe gap (2.5 m), staring at it; the alarm now and then.
                const gap = 2.5;
                return {...base, action: "alert", target: ud > gap ? short(gap, 0.6) : stay, speed: 0.8 * len, face: toward, look: {x: st.tx, y: me.shared.y + 0.1, z: st.tz}, voice: call(0.5)};
            }
            case "squirrel_scold":
                return {...base, action: "alert", target: stay, speed: 0, face: toward, voice: call(0.6)};
            case "carrion_gather":
                return {...base, action: "approach_kin", target: short(Math.max(3, len * 3), 0.8), speed: 0.8 * len, face: null, look: {x: st.tx, y: me.shared.y, z: st.tz}, wide: true};
            case "livestock_follow":
                return {...base, action: "approach_kin", target: short(2, 0.8), speed: 0.8 * len, face: null, wide: true, voice: call(0.5)};
            case "flush": {
                // Off the other way (a little to one side), lifted, landing at its room's edge; then it watches from there.
                if (!st.from) {
                    const a = Math.atan2(-ux, -uz) + (st.seed - 0.5) * 1.2;
                    st.from = {x: agent.offset.x, z: agent.offset.z};
                    st.to = {x: Math.sin(a) * wide * 0.9, z: Math.cos(a) * wide * 0.9};
                }
                const seconds = Math.min(0.8 + me.length * 2.5, 1.6);
                if (t < seconds) {
                    const p = flushAt(st.from, st.to!, t, seconds, Math.min(Math.max(0.5 + me.length * 3, 0.6), 2));
                    return {...base, action: "sally", target: {x: p.x, z: p.z}, speed: 40, face: Math.atan2(st.to!.x - st.from.x, st.to!.z - st.from.z), lift: p.y, wide: true};
                }
                return {...base, action: "alert", target: {...st.to!}, speed: 0, face: null, wide: true};
            }
            case "head_up":
                return {...base, action: "alert", target: stay, speed: 0, face: null, look: {x: st.tx, y: me.shared.y + len, z: st.tz}};
            default:
                return null;
        }
    }

    /** Two in one move: the leader (chased, met, groomed) and the pursuer (the one that started it). */
    private startPair(rule: CrossRuleId, kind: CrossPair["kind"], leader: ReactiveInput, pursuer: ReactiveInput, world: ReactiveWorld, byId: Map<string, ReactiveInput>, centre?: {x: number; z: number}) {
        const now = world.now;
        const seed = crossUnit(leader.id, pursuer.id, Math.floor(now));
        // (From where each is drawn now: the path starts where it is, never a jump.)
        const drawnL = this.drawnAt(leader);
        const drawnP = this.drawnAt(pursuer);
        const lx = drawnL.x;
        const lz = drawnL.z;
        const reach = Math.min(this.envelope(leader, true), kind === "flight" ? 6 : 4);
        const seconds = kind === "flight" ? 1.6 + 1.4 * seed : kind === "groom" ? 12 + 13 * seed : kind === "round" ? 4 + 2 * seed : 3 + 2 * seed;
        const path: ChasePath | null =
            kind === "flight" || kind === "ground"
                ? {ox: lx, oz: lz, heading: Math.atan2(lx - drawnP.x, lz - drawnP.z), reach, lift: kind === "flight" ? Math.min(Math.max(0.8 + reach * 0.4, 0.8), 3) : 0, seconds, lag: 0.3 + 0.2 * seed, turn: Math.min(Math.max(3 / Math.max(reach, 0.5), 1.2), 4) * (kind === "ground" ? 0.7 : 1), seed}
                : null;
        const cx = centre ? centre.x : (lx + drawnP.x) / 2;
        const cz = centre ? centre.z : (lz + drawnP.z) / 2;
        const radius = kind === "spiral" ? 0.45 : 0.3 * (leader.length + pursuer.length) + 0.15;
        const pair: CrossPair = {rule, kind, leader: leader.id, pursuer: pursuer.id, t0: now, seconds, path, cx, cz, radius, angle: Math.atan2(lx - cx, lz - cz), turn: kind === "spiral" ? 3.5 : 0.5, home: drawnP};
        this.pairs.set(leader.id, pair);
        this.pairs.set(pursuer.id, pair);
        for (const id of [leader.id, pursuer.id]) {
            const a = this.agents.get(id);
            if (a) a.cross = null;
        }
        void byId;
    }

    private endPair(pair: CrossPair, world: ReactiveWorld, byId: Map<string, ReactiveInput>) {
        this.pairs.delete(pair.leader);
        this.pairs.delete(pair.pursuer);
        const now = world.now;
        const a = byId.get(pair.leader);
        const b = byId.get(pair.pursuer);
        for (const id of [pair.leader, pair.pursuer]) {
            const agent = this.agents.get(id);
            if (agent) agent.crossNext = now + (pair.rule === "allogroom" ? 40 + 40 * unit(id, "groom-rest", Math.floor(now)) : CROSS_REST[0] + (CROSS_REST[1] - CROSS_REST[0]) * unit(id, "cross-rest", Math.floor(now)));
        }
        // Two dogs that have met: friends play-bow to each other (pups chase about after it), strangers stiffen and bark.
        // (Grown dogs don't race round here: the owner saw "a dog racing round its spot"; play stays short dashes.)
        if (pair.rule === "dog_meet" && a && b && world.now >= pair.t0 + pair.seconds - 0.2) {
            const friends = familiarDogs(a.id, b.id);
            if (friends && a.adult === false && b.adult === false) this.startPair("play_chase", "ground", a, b, world, byId);
            else
                for (const [me, them] of [
                    [a, b],
                    [b, a]
                ] as const) {
                    const agent = this.agents.get(me.id);
                    if (agent) agent.cross = {rule: friends ? "dog_meet" : "dog_bark", target: them.id, tx: them.shared.x, tz: them.shared.z, t0: now, until: now + 2.5 + 1.5 * unit(me.id, "stranger"), seed: 0, from: null, to: null};
                }
        }
    }

    /** A pair's move for one of its two now, or null when it is over (or one of them is busy elsewhere). */
    private pairMove(pair: CrossPair, me: ReactiveInput, agent: Agent, world: ReactiveWorld, byId: Map<string, ReactiveInput>): CrossMove | null {
        const t = world.now - pair.t0;
        if (t > pair.seconds) return null;
        const leading = pair.leader === me.id;
        const other = byId.get(leading ? pair.pursuer : pair.leader);
        if (!other || other.acting || this.sleeping(other)) return null;
        const otherMode = this.agents.get(other.id)?.mode;
        if (otherMode === "flee" || otherMode === "recover") return null;
        const len = Math.max(me.length, 0.3);
        const rel = (p: {x: number; z: number}) => ({x: p.x - me.shared.x, z: p.z - me.shared.z});
        const lookAt = {x: other.shared.x, y: other.shared.y + other.length * 0.4, z: other.shared.z};
        const base = {label: other.id, crouch: 0, lift: 0, rule: pair.rule, wide: true, voice: null as ArkContextCall | null};
        if (pair.path) {
            const at = (s: number) => (leading ? chaseLeaderAt(pair.path!, s) : chasePursuerAt(pair.path!, s, pair.home));
            const p = at(t);
            const q = at(t + 0.05);
            const moving = Math.hypot(q.x - p.x, q.z - p.z) > 1e-4;
            const face = moving ? Math.atan2(q.x - p.x, q.z - p.z) : null;
            // The pursuer calls as it goes (a territorial rattle, a courtship call); the leader looks back now and then.
            const type = leading ? null : CROSS_VOICE[pair.rule];
            const voice = type ? this.crossCall(me, agent, type, 0.8, world.now) : null;
            const air = pair.kind === "flight";
            return {...base, action: air ? "sally" : "chase", target: rel(p), speed: 40, look: leading ? null : lookAt, label: leading ? null : other.id, face, lift: air ? p.y : 0, voice};
        }
        if (pair.kind === "round" || pair.kind === "spiral") {
            // Round the centre, the two half a turn apart (the dogs nose to tail; the squirrels one after the other).
            const dir = crossUnit(pair.leader, pair.pursuer, "round-dir") < 0.5 ? 1 : -1;
            const gapAngle = pair.kind === "spiral" ? 2.4 : Math.PI;
            const angle = pair.angle + dir * pair.turn * t - (leading ? 0 : gapAngle);
            const ramp = Math.min(t / 0.8, 1);
            const p = roundAt(pair.cx, pair.cz, pair.radius, angle);
            const target = {x: agent.offset.x + (rel(p).x - agent.offset.x) * ramp, z: agent.offset.z + (rel(p).z - agent.offset.z) * ramp};
            const face = angle + dir * Math.PI * 0.5;
            if (pair.kind === "round") {
                // Head low to the other's flank and tail.
                const tail = {x: other.shared.x - Math.sin(other.shared.yaw) * other.length * 0.45, y: other.shared.y + other.length * 0.2, z: other.shared.z - Math.cos(other.shared.yaw) * other.length * 0.45};
                return {...base, action: "approach_kin", target, speed: 2 * len, look: tail, face, crouch: 0.15};
            }
            // (REACTION POSES, lane CALLS: the squirrels go up the trunk and back down as they go round it (Thompson 1977: chases
            // spiral up and down trunks), each on the bark facing it, its posed climb playing by the distance it covers.
            // The climb an ESTIMATE: up to about four of its lengths, never over 2.5 m, the pursuer a moment behind.)
            const lag = leading ? 0 : 0.25;
            const u = Math.min(Math.max((t - lag) / (pair.seconds - lag), 0), 1);
            const lift = Math.min(len * 4, 2.5) * Math.sin(Math.PI * u) ** 0.7;
            const climbing = lift > 0.05;
            const onBark = climbing ? Math.atan2(pair.cx - p.x, pair.cz - p.z) : face;
            return {...base, action: "chase", target, speed: 40, look: null, label: null, face: onBark, lift};
        }
        // A groom: the one who started sits by the other's side, facing it, its head working along its back; the other dozes.
        if (!leading) {
            const side = crossUnit(pair.pursuer, "groom-side") < 0.5 ? 1 : -1;
            const sx = Math.cos(other.shared.yaw) * side;
            const sz = -Math.sin(other.shared.yaw) * side;
            const gap = other.length * 0.45 + len * 0.35;
            const spot = {x: other.shared.x + sx * gap, z: other.shared.z + sz * gap};
            const sway = Math.sin(world.now * 0.9 + crossUnit(pair.pursuer, "sway") * 6) * other.length * 0.3;
            const back = {x: other.shared.x + Math.sin(other.shared.yaw) * sway, y: other.shared.y + other.length * 0.35, z: other.shared.z + Math.cos(other.shared.yaw) * sway};
            return {...base, action: "groom", target: rel(spot), speed: 0.8 * len, look: back, face: Math.atan2(other.shared.x - spot.x, other.shared.z - spot.z), wide: false};
        }
        return {...base, action: "doze", target: {x: agent.offset.x, z: agent.offset.z}, speed: 0, look: null, label: null, face: null, crouch: 0.3, wide: false};
    }

    /**
     * Lane CALLS: what it knows for its calls: the threat (if any), its display, the nearest rival and (in season) mate
     * of its kind, its nearest group mate, and its young or its parent.
     */
    private callSituation(
        me: ReactiveInput,
        calls: ArkCallRepertoire,
        world: ReactiveWorld,
        around: (x: number, z: number, r: number) => ReactiveInput[],
        byId: Map<string, ReactiveInput>,
        youngOf: Map<string, ReactiveInput[]>,
        threat: ArkCallSituation["threat"],
        displaying: boolean
    ): ArkCallSituation {
        const s: ArkCallSituation = {now: world.now, length: me.length, hearing: me.intel.hearing, adult: me.adult, sex: me.sex ?? null, threat, displaying};
        const dist = (o: ReactiveInput) => Math.hypot(o.shared.x - me.shared.x, o.shared.z - me.shared.z);
        if (calls.territorial || calls.courtship || calls.contact) {
            const listen = Math.min(Math.max(me.intel.hearing * 1.5, CALL_LISTEN_MIN), CALL_LISTEN_MAX);
            let rival = Infinity;
            let mate = Infinity;
            let kin = Infinity;
            for (const o of around(me.shared.x, me.shared.z, listen)) {
                if (o.id === me.id || o.slug !== me.slug || this.sleeping(o) || o.id === me.parentId || o.parentId === me.id) continue;
                const d = dist(o);
                kin = Math.min(kin, d);
                if (calls.territorial && rivalOf(me, o)) rival = Math.min(rival, d);
                if (calls.courtship && me.inSeason && me.adult && o.adult && me.sex && o.sex && me.sex !== o.sex) mate = Math.min(mate, d);
            }
            s.rival = Number.isFinite(rival) ? rival : null;
            s.mate = Number.isFinite(mate) ? mate : null;
            s.kinGap = Number.isFinite(kin) ? kin : null;
        }
        if (calls.contact) {
            const parent = me.parentId ? byId.get(me.parentId) : null;
            if (parent && !this.sleeping(parent)) {
                s.youngGap = dist(parent);
                s.young = true;
            } else {
                const young = youngOf.get(me.id);
                if (young?.length) s.youngGap = Math.max(...young.map(dist));
            }
        }
        return s;
    }

    /**
     * Lane CALLS: the steered animal calls too, when it meets others: its alarm at a predator coming close (its kind
     * hears it as any alarm), a warning at one squaring up to it, a territorial call at a rival, a courtship call at a
     * mate in season, a contact call when its group is out of touch. It is never stepped itself; this is its voice.
     */
    private steeredCall(me: ReactiveInput, world: ReactiveWorld, around: (x: number, z: number, r: number) => ReactiveInput[], out: Map<string, ReactiveOut>) {
        const calls = me.calls ?? callRepertoire(me.slug, me.intel);
        if (!(calls.alarm || calls.warning || calls.territorial || calls.courtship || calls.contact)) return;
        if (!this.steeredCalls || this.steeredCalls.id !== me.id) this.steeredCalls = {id: me.id, memory: {}};
        const memory = this.steeredCalls.memory;
        const listen = Math.min(Math.max(me.intel.hearing * 1.5, CALL_LISTEN_MIN), CALL_LISTEN_MAX);
        let threat: {o: ReactiveInput; d: number; flight: number} | null = null;
        let squared = false;
        for (const o of around(me.shared.x, me.shared.z, listen)) {
            if (o.id === me.id || this.sleeping(o)) continue;
            const d = Math.hypot(o.shared.x - me.shared.x, o.shared.z - me.shared.z);
            if (this.eats(o, me) && !(o.shared.aloft && !o.intel.hunt.includes("aerial_swoop"))) {
                const flight = Math.max(me.intel.flight * threatScale(me, o), 2);
                if (d < flight * 1.5 && (!threat || d < threat.d)) threat = {o, d, flight};
            }
            const r = out.get(o.id);
            if (r && r.looking === me.id && r.action === "threat_display" && d < Math.max(4 * me.length, 3)) squared = true;
        }
        let voice: ArkContextCall | null = null;
        if (threat && calls.alarm && world.now - (memory.alarm ?? -1e9) > ALARM_EVERY && (!stormQuiet(world) || threat.d < threat.flight)) {
            voice = {type: "alarm", urgency: clamp01(1 - threat.d / Math.max(threat.flight * 2, 1)), aerial: Boolean(threat.o.shared.aloft)};
            this.alarms.push({caller: me.id, slug: me.slug, x: me.shared.x, z: me.shared.z, tx: threat.o.shared.x, tz: threat.o.shared.z, at: world.now, threat: threat.o.id});
        } else if (!stormQuiet(world) && (this.frame + Math.floor(unit(me.id, "perceive") * this.budget.perceiveEvery)) % this.budget.perceiveEvery === 0) {
            const situation = this.callSituation(me, calls, world, around, new Map(), new Map(), threat ? {distance: threat.d, flightDistance: threat.flight, aerial: Boolean(threat.o.shared.aloft)} : null, squared);
            voice = contextCall(me.id, calls, situation, memory);
        }
        if (!voice) return;
        memory[voice.type] = world.now;
        this.voices.push({id: me.id, ...voice});
    }

    /** Asleep in the shared layer and not woken here (a woken one counts as awake: a woken lion is a threat again). */
    private sleeping(other: ReactiveInput): boolean {
        return other.asleep && !this.agents.get(other.id)?.woke;
    }

    /**
     * Whether an animal the shared layer has asleep is awake here: woken before and still up, or woken now. Asleep, it
     * perceives with its eyes shut and its hearing dulled (`SLEEP_SIGHT`, `SLEEP_HEARING`; smell as awake), on its
     * own perception frames. It wakes at a threat it perceives inside its flight distance, an alarm call it hears
     * (its own kind's, or another's about something that eats it too), its group running close by, or the camera
     * coming at it (closing at 0.6–6 m/s: a walk, not a cut) inside half its flight distance (a quarter for a hunter,
     * which sleeps deeper). A still camera never
     * wakes it, nor the camera coming to the animal the viewer selected or follows (`watched`).
     */
    private awakeHere(me: ReactiveInput, agent: Agent, world: ReactiveWorld, around: (x: number, z: number, r: number) => ReactiveInput[], byId: Map<string, ReactiveInput>, stats: ReactiveStats): boolean {
        if (agent.woke && world.now < agent.woke.until) return true;
        const p = me.intel;
        const stagger = Math.floor(unit(me.id, "perceive") * this.budget.perceiveEvery);
        if ((this.frame + stagger) % this.budget.perceiveEvery !== 0) return false;
        stats.perceptions++;
        const flight = p.flight * agent.personality.fleeDistance;
        const wake = (why: "threat" | "alarm" | "kin" | "camera") => {
            agent.woke = {at: world.now, until: world.now + WOKE_SECONDS + 14 * unit(me.id, "woke", Math.floor(world.now)), why};
            // Woken by a threat: it already knows where it is (no second wait to notice it).
            agent.choice = "scan";
            agent.choiceUntil = world.now;
            return true;
        };
        // (Cross reactions: a dog barking at it or running at it, a mob scolding it: the din wakes it.)
        if (this.crossTargets.has(me.id)) return wake("threat");
        // Its senses asleep.
        const dozing = (agent.dozing ??= {...me, intel: {...p, sight: Math.min(p.sight * SLEEP_SIGHT, Math.max(me.length * 4, 2)), hearing: p.hearing * SLEEP_HEARING}});
        dozing.shared = me.shared;
        const reach = Math.min(this.budget.reach, Math.max(flight * 1.5, p.smell * 1.5, 4));
        for (const other of around(me.shared.x, me.shared.z, reach)) {
            if (other.id === me.id || (other.shared.aloft && !other.intel.hunt.includes("aerial_swoop"))) continue;
            // (A chase going on close by wakes it: the noise of it; anything else only if it could eat it.)
            if (other.chasing ? !this.eats(other, me) && !this.frightened(me, other) : this.sleeping(other) || !this.eats(other, me)) continue;
            const d = Math.hypot(other.shared.x - me.shared.x, other.shared.z - me.shared.z);
            if (d > flight * 1.2 * (other.chasing ? 1.5 : 1)) continue;
            const how = perceive(dozing, other, world, 1, this.budget.sightSamples, world.sight);
            // (PC-FEEL, coordinator 12-02: a predator this close wakes it whatever its dulled senses: its footfalls, its
            // smell at a few metres; at 0.4 of its flight distance, the middle of the 0.3-0.5 a sleeper keeps.)
            if (how || d < flight * 0.4) {
                const seen = {x: other.shared.x, z: other.shared.z};
                agent.threat = {id: other.id, slug: other.slug, x: seen.x, z: seen.z, seen: world.now, noticed: world.now};
                return wake("threat");
            }
        }
        // An alarm call it hears through its sleep (a call is loud: its dulled hearing, a call's carry).
        for (const call of this.alarms) {
            if (call.caller === me.id || call.threat === me.id) continue;
            const d = Math.hypot(call.x - me.shared.x, call.z - me.shared.z);
            if (d > p.hearing * SLEEP_HEARING * 1.6 * (1 - 0.4 * world.weather.rain)) continue;
            const own = call.slug === me.slug;
            const caused = byId.get(call.threat);
            if (!own && (!caused || !this.eats(caused, me) || (!GROUPED.has(me.social) && !p.mixed && p.alarm === false))) continue;
            return wake("alarm");
        }
        // Its group running past it.
        for (const k of around(me.shared.x, me.shared.z, Math.max(me.length * 6, 6))) {
            if (k.id === me.id || k.slug !== me.slug) continue;
            if (this.agents.get(k.id)?.mode === "flee") return wake("kin");
        }
        // The camera coming at it, close, at a walk or a run (a still or passing camera never wakes it, nor a cut or the
        // camera flying to an animal the viewer tapped, nor the one the viewer is looking at or following).
        const cam = world.camera;
        if (cam && !me.watched) {
            const d = Math.hypot(cam.x - me.shared.x, cam.z - me.shared.z);
            const closing = d > 1e-3 ? ((me.shared.x - cam.x) * this.camVel.x + (me.shared.z - cam.z) * this.camVel.z) / d : 0;
            // (A hunter sleeps deeper than its prey: a lion wakes for the camera only at a quarter of its flight distance.)
            const hunter = p.hunt.some((h) => h !== "filter" && h !== "scavenge");
            if (closing > 0.6 && closing < 6 && d < Math.min(flight * (hunter ? 0.25 : 0.5), 14)) return wake("camera");
        }
        return false;
    }

    /** How far a curious animal comes to look at the camera: two and a half times its calm reach, within its flee reach. */
    private investigateReach(me: ReactiveInput): number {
        return Math.min(this.envelope(me, false) * 2.5, this.envelope(me, true));
    }

    /**
     * PC-FEEL: a predator that could eat it, awake and on the ground (or a swooper), within three times its flight distance:
     * one busy with a recipe of its own breaks off for it (the layer's own perception then decides what it does).
     */
    private predatorNear(me: ReactiveInput): boolean {
        if (!this.around) return false;
        const r = Math.max(me.intel.flight * 3, 6);
        return this.around(me.shared.x, me.shared.z, r).some((o) => o.id !== me.id && !o.asleep && this.eats(o, me) && !(o.shared.aloft && !o.intel.hunt.includes("aerial_swoop")));
    }

    /**
     * Cross reactions: busy with a recipe of its own, it still breaks off for what it reacts to across kinds, as for a
     * predator: a cat for a dog close, a small bird on the ground for a big animal walking at it, a goose or swan for a
     * dog or fox near its young, a tree squirrel up off the ground for a predator below.
     */
    private crossThreatNear(me: ReactiveInput): boolean {
        const cat = hasRole(me.slug, "cat");
        const bird = flushable(me);
        const guard = hasRole(me.slug, "waterfowl");
        const squirrel = hasRole(me.slug, "treeSquirrel") && me.raised;
        if (!cat && !bird && !guard && !squirrel) return false;
        return this.around(me.shared.x, me.shared.z, 8).some((o) => {
            if (o.id === me.id || o.asleep) return false;
            if (cat) return hasRole(o.slug, "dog");
            if (bird) return o.shared.moving && o.length > me.length * 3 && Math.hypot(o.shared.x - me.shared.x, o.shared.z - me.shared.z) < 4;
            if (guard) return hasRole(o.slug, "dog") || hasRole(o.slug, "fox");
            return hasRole(o.slug, "cat") || hasRole(o.slug, "dog") || hasRole(o.slug, "fox");
        });
    }

    /** A chase close by frightens an animal not much bigger than the chaser (it bolts though it is not the prey). */
    private frightened(me: ReactiveInput, chaser: ReactiveInput): boolean {
        if (!chaser.chasing || me.length > chaser.length * 1.5) return false;
        const d = Math.hypot(chaser.shared.x - me.shared.x, chaser.shared.z - me.shared.z);
        return d < Math.max(chaser.length * CHASE_FRIGHT_LENGTHS, CHASE_FRIGHT_MIN);
    }

    /** Whether `a` could eat `b` (cached per species pair). */
    private eats(a: ReactiveInput, b: ReactiveInput): boolean {
        let row = this.eatsCache.get(a.slug);
        if (!row) {
            row = new Map();
            this.eatsCache.set(a.slug, row);
        }
        let v = row.get(b.slug);
        if (v === undefined) {
            v = canEat(a.intel, b.intel, a.size, b.size);
            row.set(b.slug, v);
        }
        return v;
    }

    /** A sentinel species' group has one on watch at a time, the duty rotating every 40 s (seeded by the ids and the time). */
    private onWatch(me: ReactiveInput, around: (x: number, z: number, r: number) => ReactiveInput[], world: ReactiveWorld): boolean {
        if (!me.intel.sentinel) return false;
        const group = around(me.shared.x, me.shared.z, 15).filter((o) => o.slug === me.slug && !o.asleep);
        if (group.length < 2) return false;
        const shift = Math.floor(world.now / 40);
        let best = me;
        let bestScore = unit(me.id, "watch", shift);
        for (const o of group) {
            const s = unit(o.id, "watch", shift);
            if (s < bestScore || (s === bestScore && o.id < best.id)) {
                best = o;
                bestScore = s;
            }
        }
        return best.id === me.id;
    }

    private fleeDirection(me: ReactiveInput, agent: Agent, away: {x: number; z: number}, world: ReactiveWorld, kin: ReactiveInput[], aerial = false): {x: number; z: number} {
        const p = me.intel;
        const reach = this.envelope(me, true) * 3;
        const pick = (kind: RefugeKind) => (world.refuge ? world.refuge(me.shared.x, me.shared.z, kind, reach) : null);
        let goal: {x: number; z: number} | null = null;
        // Overhead danger: any cover first, its group only if there is none.
        const order = aerial ? [...p.defence.filter((d) => d !== "group"), ...p.defence.filter((d) => d === "group")] : p.defence;
        if (aerial && !p.defence.some((d) => d === "flee_cover" || d === "burrow" || d === "flee_tree")) {
            goal = pick("cover") ?? pick("tree");
        }
        for (const d of goal ? [] : order) {
            if (d === "flee_water") goal = pick("water");
            else if (d === "flee_tree") goal = pick("tree");
            else if (d === "flee_cover" || d === "burrow") goal = pick("cover") ?? (agent.memory.spots.roost ? agent.memory.spots.roost : null);
            else if (d === "group" && kin.length) {
                const cx = kin.reduce((s, k) => s + k.shared.x, 0) / kin.length;
                const cz = kin.reduce((s, k) => s + k.shared.z, 0) / kin.length;
                goal = {x: cx, z: cz};
            }
            if (goal) break;
        }
        if (!goal) return away;
        const gx = goal.x - me.shared.x;
        const gz = goal.z - me.shared.z;
        const gl = Math.hypot(gx, gz);
        if (gl < 0.2) return away;
        // Toward the refuge, unless that means running at the threat: then away, bent toward it.
        const toward = {x: gx / gl, z: gz / gl};
        const dot = toward.x * away.x + toward.z * away.z;
        const mix = dot < -0.2 ? 0.25 : 0.7;
        const x = away.x * (1 - mix) + toward.x * mix;
        const z = away.z * (1 - mix) + toward.z * mix;
        const l = Math.hypot(x, z) || 1;
        return {x: x / l, z: z / l};
    }

    private updateNeeds(agent: Agent, me: ReactiveInput, world: ReactiveWorld, dt: number) {
        const n = agent.needs;
        const doing = me.shared.doing;
        const resting = RESTING.has(doing);
        n.energy = clamp01(n.energy + dt * (resting ? 0.01 : me.shared.moving ? -0.006 : -0.002));
        n.thirst = doing === "drink" ? clamp01(n.thirst - dt * 0.08) : clamp01(n.thirst + dt * 0.003);
        n.hunger = FEEDING.has(doing) && doing !== "drink" ? clamp01(n.hunger - dt * 0.03) : clamp01(n.hunger + dt * 0.004);
        // Comfort: rain, a storm, the midday heat in the open.
        const heat = Math.max(0, Math.exp(-(((world.hours - 13.5) / 2.2) ** 2)) - 0.3) * (1 - world.weather.rain) * (world.night < 0.2 ? 1 : 0);
        const wet = world.weather.rain * 0.7 + world.weather.storm * 0.6;
        n.comfort = clamp01(1 - wet - heat * 0.6);
        n.curiosity = clamp01(n.curiosity + dt * 0.02 * (0.5 + me.intel.curiosity) * (agent.choice === "investigate_camera" || agent.choice === "watch_camera" ? -4 : 1));
        n.safety = agent.threat ? 0 : clamp01(n.safety + dt * 0.05);
    }

    /**
     * Getting used to the camera. Near it and the camera not coming at it, an animal habituates in its own few seconds
     * (3–7 s, half as long again for a shy one, longer for a very curious species) and goes back to its business; a camera walking at it (closing faster
     * than 0.3 m/s) renews its attention; away from it, it forgets slowly (a minute).
     */
    private updateCamera(me: ReactiveInput, agent: Agent, world: ReactiveWorld, dt: number) {
        const cam = world.camera;
        if (!cam) return;
        const d = Math.hypot(cam.x - me.shared.x, cam.z - me.shared.z);
        const closing = d > 1e-3 ? ((me.shared.x - cam.x) * this.camVel.x + (me.shared.z - cam.z) * this.camVel.z) / d : 0;
        agent.camApproach = closing > 0.3;
        const within = Math.min(me.intel.sight * 0.5, 14);
        // (A very curious species takes longer over it: a chimpanzee up to 2.5x as long as a deer.)
        const habTime = (3 + 4 * unit(me.id, "cam-hab")) * (agent.personality.boldness < -0.3 ? 1.5 : 1) * (1 + 3 * Math.max(me.intel.curiosity - 0.5, 0));
        const near = d < within;
        // The moment it first notices the camera (or the camera starts coming at it): head up and a look at it for a
        // second or two (one that pays a still camera no attention just carries on), then it decides again.
        const noticed = (near && !agent.camNear) || (near && agent.camApproach && agent.camHab > 0.5);
        // (The one the viewer has selected or follows pays the camera no attention: it goes about its own business, the
        // thing the viewer came to watch. Owner, 2026-11-16: "it distracts the animal from going about its event".)
        if (noticed && !me.watched && !REACTING.has(agent.mode) && (agent.camApproach || !ignoresCamera(me))) {
            agent.choice = "watch_camera";
            agent.choiceUntil = world.now + 1 + 1.5 * unit(me.id, "cam-glance", Math.floor(world.now));
            agent.lookAt = null;
        }
        agent.camNear = near;
        // Watching it is how it gets used to it; going about its business it gets used to it more slowly.
        const attending = agent.choice === "watch_camera" || agent.choice === "investigate_camera" || agent.choice === "back_off_camera";
        if (!near) agent.camHab = Math.max(agent.camHab - dt / 60, 0);
        else if (agent.camApproach) agent.camHab = Math.max(agent.camHab - dt * 0.5, 0);
        else agent.camHab = Math.min(agent.camHab + dt / (attending ? habTime : habTime * 1.5), 1);
    }

    /** The calm choice with the best score now: needs × what it is doing × who it is, plus its own seeded noise. */
    private choose(me: ReactiveInput, agent: Agent, world: ReactiveWorld, kin: ReactiveInput[], byId: Map<string, ReactiveInput>): ReactiveAction {
        const p = me.intel;
        const n = agent.needs;
        const person = agent.personality;
        const doing = me.shared.doing;
        const scores: Array<[ReactiveAction, number]> = [];
        const noise = (k: string) => 0.35 * unit(me.id, k, Math.floor((world.now + 7 * unit(me.id, "noise-offset")) / 5));
        const add = (a: ReactiveAction, s: number, minRepertoire = 0) => {
            if (p.repertoire >= minRepertoire && s > 0) scores.push([a, s + noise(a) + (a === agent.choice ? 0.12 : 0)]);
        };
        const groupSize = kin.length + 1;
        // Vigilance: alone it looks up a lot; in a herd less ("many eyes"); a sentinel group leaves it to the sentinel.
        const sentinelGroup = p.sentinel && groupSize > 1;
        const vigilance = (0.55 + 0.4 * (1 - n.safety) + (agent.memory.predators.length ? 0.3 : 0)) / Math.sqrt(p.manyEyes ? groupSize : 1) * (sentinelGroup ? 0.5 : 1) * (1 - person.boldness * 0.2);
        // On watch in the shared layer (a predator in sight at its slot's start, or its turn to keep watch): it looks round.
        add("scan", vigilance + (doing === "watch" ? 0.9 : 0));
        if (sentinelGroup && this.isSentinel(me, kin, world)) add("sentinel", 2);
        if (FEEDING.has(doing)) add(doing === "drink" ? "drink" : "feed", 0.6 + (doing === "drink" ? n.thirst : n.hunger));
        if (RESTING.has(doing) && n.energy < 0.6) add("doze", 0.5 + (0.6 - n.energy));
        if (kin.length) {
            add("look_kin", 0.25 + 0.3 * n.social);
            const nearest = Math.min(...kin.map((k) => Math.hypot(k.shared.x - me.shared.x, k.shared.z - me.shared.z)));
            if (nearest > me.length * 4 * person.personalSpace) add("approach_kin", 0.3 + 0.5 * n.social, 5);
        }
        if (["quadruped", "primate", "flying_bird", "walking_bird", "bat", "flightless_bird"].includes(me.plan) && RESTING.has(doing)) add("groom", 0.25 + 0.2 * (1 - n.comfort), 5);
        if (n.comfort < 0.6) add("shelter", 0.5 + (0.6 - n.comfort) * 1.6);
        const cam = world.camera;
        if (cam) {
            const d = Math.hypot(cam.x - me.shared.x, cam.z - me.shared.z);
            const within = Math.min(p.sight * 0.5, 14);
            // Some pay a still camera no attention at all (more of them the less curious the species); a camera walking
            // at it gets everyone's attention.
            const ignores = ignoresCamera(me);
            const fresh = 1 - agent.camHab;
            if (d < within && !me.watched && (!ignores || agent.camApproach) && fresh > 0.05) {
                const interest = n.curiosity * (0.3 + p.curiosity) * (0.6 + person.curiosity) * person.glanceRate;
                add("watch_camera", (0.2 + interest * 0.6) * fresh, 4);
                // Only a curious species' bold ones come closer to look; the rest watch from where they are.
                if (person.boldness > -0.1 && p.curiosity >= 0.6) add("investigate_camera", (0.1 + interest * 1.3 + 0.5 * p.curiosity * (p.repertoire >= 9 ? 1 : 0.5)) * (0.3 + 0.7 * fresh), 7);
                // A shy one moves off from a camera coming at it, or one too close, until it is used to it.
                if (person.boldness < -0.3 && (agent.camApproach || d < p.flight * 0.6)) add("back_off_camera", (1 + (0.6 - person.boldness)) * (agent.camApproach ? 1 : fresh), 0);
            }
        }
        // The young play a lot; an adult only in its own bouts (a seeded 45 s window, more of them the more playful it is).
        const adultBout = unit(me.id, "play-bout", Math.floor(world.now / 45)) < p.play * 0.45;
        const play = Math.max(adultBout ? p.play * (p.repertoire >= 9 ? 1 : 0.4) : 0, me.youngPlay ?? 0);
        if (play > 0.2 && n.energy > 0.5 && (kin.length || me.youngPlay)) add("play", play * 0.9, 0);
        if (p.tools && FEEDING.has(doing) && doing !== "drink") add("use_tool", 0.7 + 0.3 * n.hunger, 7);
        if (p.forage.includes("cache") && FEEDING.has(doing) && doing !== "drink") {
            const cache = agent.memory.spots.cache;
            if (!cache) add("cache_bury", 0.9 + 0.3 * (1 - n.hunger), 0);
            else if (world.now - cache.t > 20 && Math.hypot(cache.x - me.shared.x, cache.z - me.shared.z) < this.envelope(me, false) + 2) add("cache_return", 1.1 + n.hunger, 0);
            else add("cache_bury", 0.4, 0);
        }
        if (p.mixed && FEEDING.has(doing)) add("follow_mixed", 0.7, 0);
        // A more dominant one at the same water or food spot: wait its turn (a grazing herd spread over the grass does not queue).
        if ((doing === "drink" || me.shared.spot) && this.dominantAt(me, byId)) add("wait_turn", 2.2);
        if (!scores.length) return "scan";
        scores.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
        return scores[0][0];
    }

    private isSentinel(me: ReactiveInput, kin: ReactiveInput[], world: ReactiveWorld): boolean {
        const shift = Math.floor(world.now / 40);
        const mine = unit(me.id, "watch", shift);
        return kin.every((k) => unit(k.id, "watch", shift) > mine || (unit(k.id, "watch", shift) === mine && k.id > me.id));
    }

    /** A more dominant animal (any species) doing the same thing within reach: the dominance stat, then size, then id. */
    private dominantAt(me: ReactiveInput, byId: Map<string, ReactiveInput>): ReactiveInput | null {
        let found: ReactiveInput | null = null;
        void byId;
        for (const other of this.around(me.shared.x, me.shared.z, Math.max(me.length * 2.2 + 3, 5))) {
            if (other.id === me.id || other.asleep || other.shared.doing !== me.shared.doing) continue;
            const d = Math.hypot(other.shared.x - me.shared.x, other.shared.z - me.shared.z);
            const sameSpot = me.shared.spot ? other.shared.spot === me.shared.spot : me.shared.doing === "drink";
            if (!sameSpot || d > Math.max(me.length, other.length) * 2.2) continue;
            const a = [other.dominance ?? 0, other.size ?? 0];
            const b = [me.dominance ?? 0, me.size ?? 0];
            const higher = a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : other.id < me.id;
            if (higher && (!found || d < Math.hypot(found.shared.x - me.shared.x, found.shared.z - me.shared.z))) found = other;
        }
        return found;
    }

    private calmAction(me: ReactiveInput, agent: Agent, action: ReactiveAction, world: ReactiveWorld, kin: ReactiveInput[], byId: Map<string, ReactiveInput>) {
        const reach = this.envelope(me, false);
        const walk = 0.8 * Math.max(me.length, 0.3);
        const res = {target: {x: agent.offset.x * 0.98, z: agent.offset.z * 0.98}, speed: walk, crouch: 0, look: null as Vec3 | null, label: null as string | null, face: null as number | null};
        const ahead = (dist: number, down: number) => ({x: me.shared.x + Math.sin(me.shared.yaw) * dist, y: me.shared.y + down, z: me.shared.z + Math.cos(me.shared.yaw) * dist});
        switch (action) {
            case "feed":
            case "drink":
                // Head down to the food or the water, a little to one side now and then.
                res.look = ahead(me.length * 0.9, 0);
                res.label = "spot";
                agent.memory.spots[action === "drink" ? "water" : "food"] = {x: me.shared.x, z: me.shared.z};
                break;
            case "doze":
                res.look = ahead(me.length * 2, me.length * 0.1);
                res.crouch = 0.3;
                break;
            case "look_kin":
            case "approach_kin": {
                const k = kin.slice().sort((a, b) => unit(me.id, a.id) - unit(me.id, b.id))[0];
                if (k) {
                    res.look = {x: k.shared.x, y: k.shared.y + k.length * 0.5, z: k.shared.z};
                    res.label = k.id;
                    if (action === "approach_kin") {
                        const ux = k.shared.x - me.shared.x;
                        const uz = k.shared.z - me.shared.z;
                        const ul = Math.hypot(ux, uz) || 1;
                        res.target = {x: (ux / ul) * reach, z: (uz / ul) * reach};
                    }
                }
                break;
            }
            case "groom":
                // A turn of the head to its flank and back.
                res.look = {x: me.shared.x - Math.sin(me.shared.yaw) * me.length * 0.4 + Math.cos(me.shared.yaw) * me.length * 0.3 * Math.sin(world.now * 1.3 + unit(me.id, "groom") * 6), y: me.shared.y + me.length * 0.25, z: me.shared.z - Math.cos(me.shared.yaw) * me.length * 0.4};
                break;
            case "watch_camera":
            case "investigate_camera":
            case "back_off_camera": {
                const cam = world.camera;
                if (!cam) break;
                res.look = {x: cam.x, y: cam.y, z: cam.z};
                res.label = "camera";
                const ux = cam.x - me.shared.x;
                const uz = cam.z - me.shared.z;
                const ul = Math.hypot(ux, uz) || 1;
                if (action === "investigate_camera") {
                    // A few careful steps closer (up to a few body lengths: `investigateReach`), never right up to it.
                    const stop = Math.max(ul - Math.max(me.length * 2.5, 1.5), 0);
                    const step = Math.min(stop, this.investigateReach(me));
                    res.target = {x: (ux / ul) * step, z: (uz / ul) * step};
                    res.speed = walk * 0.6;
                    res.face = Math.atan2(ux, uz);
                } else if (action === "back_off_camera") {
                    res.target = {x: (-ux / ul) * reach, z: (-uz / ul) * reach};
                    res.speed = walk * 1.6;
                    if (!agent.memory.disturbances.some((d) => world.now - d.t < 5)) agent.memory.disturbances.push({x: cam.x, z: cam.z, t: world.now});
                }
                break;
            }
            case "play": {
                // Play in bursts, its own rhythm (seeded beats of 0.9–1.4 s): a short dash to a new spot near its own,
                // a pause, a play-bow (down at the front: drawn as a crouch) facing its playmate. It faces the way it dashes.
                const beat = 0.9 + 0.5 * unit(me.id, "play-beat");
                const n = Math.floor((world.now + 10 * unit(me.id, "play-phase")) / beat);
                const kind = unit(me.id, "play-kind", n);
                const k = kin[0];
                if (kind < 0.45) {
                    const a = unit(me.id, "play-dir", n) * Math.PI * 2;
                    const r = reach * (0.25 + 0.35 * unit(me.id, "play-r", n));
                    res.target = {x: Math.sin(a) * r, z: Math.cos(a) * r};
                    res.speed = walk * 2.5;
                } else if (kind > 0.8 && k) {
                    res.crouch = 0.7;
                    res.face = Math.atan2(k.shared.x - me.shared.x - agent.offset.x, k.shared.z - me.shared.z - agent.offset.z);
                }
                if (k) {
                    res.look = {x: k.shared.x, y: k.shared.y + k.length * 0.4, z: k.shared.z};
                    res.label = k.id;
                }
                break;
            }
            case "shelter": {
                const spot = world.refuge?.(me.shared.x, me.shared.z, "shade", reach * 4) ?? world.refuge?.(me.shared.x, me.shared.z, "cover", reach * 4) ?? null;
                if (spot) res.target = {x: spot.x - me.shared.x, z: spot.z - me.shared.z};
                res.crouch = 0.45;
                res.look = ahead(me.length * 1.5, -me.length * 0.1);
                // Back to the wind and rain.
                res.face = world.weather.windDirection + Math.PI / 2;
                break;
            }
            case "use_tool":
                // Head down and working: the strikes of a stone or a stick (its own beat).
                res.look = ahead(me.length * 0.7, me.length * 0.1 * Math.sin(world.now * 6 + unit(me.id, "tool") * 6));
                res.label = "spot";
                break;
            case "cache_bury": {
                // Off a step to a spot of its own, head down to dig; the spot is remembered.
                const a = unit(me.id, "cache-dir", Math.floor(world.now / 30)) * Math.PI * 2;
                res.target = {x: Math.sin(a) * reach * 0.8, z: Math.cos(a) * reach * 0.8};
                res.look = {x: me.shared.x + res.target.x + Math.sin(a) * me.length * 0.6, y: me.shared.y, z: me.shared.z + res.target.z + Math.cos(a) * me.length * 0.6};
                res.label = "spot";
                const there = Math.hypot(agent.offset.x - res.target.x, agent.offset.z - res.target.z) < me.length * 0.5;
                if (there && !agent.memory.spots.cache) agent.memory.spots.cache = {x: me.shared.x + agent.offset.x, z: me.shared.z + agent.offset.z, t: world.now};
                break;
            }
            case "cache_return": {
                const c = agent.memory.spots.cache;
                if (!c) {
                    agent.choiceUntil = world.now;
                    break;
                }
                res.target = {x: c.x - me.shared.x, z: c.z - me.shared.z};
                res.look = {x: c.x, y: me.shared.y, z: c.z};
                res.label = "spot";
                if (Math.hypot(me.shared.x + agent.offset.x - c.x, me.shared.z + agent.offset.z - c.z) < me.length * 0.6) {
                    // Found and eaten: the next one is buried somewhere else.
                    agent.needs.hunger = Math.max(agent.needs.hunger - 0.4, 0);
                    if (world.now - c.t > 26) agent.memory.spots.cache = undefined;
                }
                break;
            }
            case "follow_mixed": {
                // Behind a grazer of another species, picking at what it stirs up.
                let host: ReactiveInput | null = null;
                for (const o of this.around(me.shared.x, me.shared.z, 10)) {
                    if (o.slug === me.slug || o.asleep || !(o.diet === "grazer" || o.diet === "browser")) continue;
                    const d = Math.hypot(o.shared.x - me.shared.x, o.shared.z - me.shared.z);
                    if (d < 10 && (!host || d < Math.hypot(host.shared.x - me.shared.x, host.shared.z - me.shared.z))) host = o;
                }
                if (host) {
                    const bx = host.shared.x - Math.sin(host.shared.yaw) * host.length * 1.2 - me.shared.x;
                    const bz = host.shared.z - Math.cos(host.shared.yaw) * host.length * 1.2 - me.shared.z;
                    res.target = {x: bx, z: bz};
                    res.look = {x: host.shared.x, y: me.shared.y, z: host.shared.z};
                    res.label = host.id;
                }
                break;
            }
            case "wait_turn": {
                const top = this.dominantAt(me, byId);
                if (top) {
                    const ux = me.shared.x - top.shared.x;
                    const uz = me.shared.z - top.shared.z;
                    const ul = Math.hypot(ux, uz) || 1;
                    res.target = {x: (ux / ul) * reach, z: (uz / ul) * reach};
                    res.look = {x: top.shared.x, y: top.shared.y + top.length * 0.5, z: top.shared.z};
                    res.label = top.id;
                } else agent.choiceUntil = world.now;
                break;
            }
            case "sentinel":
                // Up and still, scanning wide (the scan in stepLook), a little higher than usual.
                res.crouch = -0.2;
                break;
            default:
                break;
        }
        return res;
    }

    private moveOffset(agent: Agent, target: {x: number; z: number}, speed: number, dt: number, reach: number) {
        const dx = target.x - agent.offset.x;
        const dz = target.z - agent.offset.z;
        const d = Math.hypot(dx, dz);
        const step = Math.min(d, speed * dt);
        if (d > 1e-6) {
            agent.offset.x += (dx / d) * step;
            agent.offset.z += (dz / d) * step;
        }
        const l = Math.hypot(agent.offset.x, agent.offset.z);
        if (l > reach && l > 0) {
            // Over the edge (the envelope narrowed as the flight ended): back in at the animal's walk, never a jump.
            const back = Math.max(l - Math.max(speed, 0.25) * dt, reach);
            agent.offset.x *= back / l;
            agent.offset.z *= back / l;
        }
    }

    /** A stalking predator stops short of its prey (where the prey is drawn, its own offset included). */
    private keepShort(me: ReactiveInput, agent: Agent, prey: ReactiveInput) {
        const preyOffset = this.agents.get(prey.id)?.offset ?? {x: 0, z: 0};
        const px = prey.shared.x + preyOffset.x;
        const pz = prey.shared.z + preyOffset.z;
        const mx = me.shared.x + agent.offset.x;
        const mz = me.shared.z + agent.offset.z;
        const gap = minGap(me, prey);
        const d = Math.hypot(mx - px, mz - pz);
        if (d >= gap) return;
        // Back along the line from the prey to the gap (or, if the shared layer itself has them closer, no nearer than that).
        const sharedD = Math.hypot(me.shared.x - px, me.shared.z - pz);
        const want = Math.min(gap, sharedD);
        if (d >= want) return;
        const ux = d > 1e-6 ? (mx - px) / d : 1;
        const uz = d > 1e-6 ? (mz - pz) / d : 0;
        agent.offset.x = px + ux * want - me.shared.x;
        agent.offset.z = pz + uz * want - me.shared.z;
    }

    private stepLook(me: ReactiveInput, agent: Agent, look: Vec3 | null, scan: boolean, world: ReactiveWorld, dt: number, limits: HeadLimits, faceYaw: number | null, action: ReactiveAction, moveDir: number | null = null) {
        const head = {x: me.shared.x + agent.offset.x, y: me.shared.y + (me.headHeight ?? me.length * 0.5), z: me.shared.z + agent.offset.z};
        const bodyNow = me.shared.yaw + agent.bodyYaw;
        let want: {yaw: number; pitch: number};
        if (look) want = lookAngles(head, bodyNow, look);
        else if (scan) {
            // Idle scanning: a seeded sweep of looks, each held its own time; a sentinel looks wider and higher.
            if (world.now >= agent.scanUntil) {
                agent.scanIndex++;
                agent.scanUntil = world.now + 0.8 + 2.4 * unit(me.id, "scan-hold", agent.scanIndex);
            }
            const wide = action === "sentinel" ? 1 : action === "alert" ? 0.9 : 0.7;
            want = {yaw: (unit(me.id, "scan-yaw", agent.scanIndex) * 2 - 1) * limits.yaw * wide, pitch: (unit(me.id, "scan-pitch", agent.scanIndex) - 0.35) * 0.3 + (action === "sentinel" ? 0.12 : 0)};
        } else want = {yaw: 0, pitch: action === "feed" || action === "drink" ? -limits.down : 0};
        // The body (radians off the shared heading). Moving, it faces the way it goes. A deliberate facing (a display at a
        // threat, investigating the camera) turns it there. Watching something, the head goes first and the body turns only
        // when the head can't follow (past its limit), squaring up to it, and then holds: a dead zone, so it does not hunt
        // back and forth (before, the body's share of the look was set back to nothing as soon as the head could reach,
        // so a watcher swung to and fro). A calm look (a herd mate, its own flank, a spot) is the head's alone. With
        // nothing to watch it comes back to the shared heading, and while the shared layer walks it, it keeps to it.
        const moving = moveDir !== null;
        if (moving) agent.bodyGoal = wrapAngle(moveDir! - me.shared.yaw);
        else if (world.now < agent.moveHold) {
            // A move easing off: it keeps the move's facing a moment (no flick).
        } else if (faceYaw !== null) agent.bodyGoal = wrapAngle(faceYaw - me.shared.yaw);
        else if (me.shared.moving) agent.bodyGoal = 0;
        else if (look && BODY_WATCH.has(action)) {
            if (limits.bodyAfter > 0 && Math.abs(want.yaw) > limits.yaw) agent.bodyGoal = wrapAngle(agent.bodyYaw + want.yaw);
        } else agent.bodyGoal = 0;
        // At its own pace: big animals turn slower (the behaviour lane's turn rate, 1.8 / length^0.4 rad/s, 0.7–3.5), moving twice that.
        // (Cross reactions: a chase runs as a flight does; a bird on the wing banks round three times as fast again.)
        const rate = Math.min(Math.max(1.8 / Math.pow(Math.max(me.length, 0.1), 0.4), 0.7), 3.5) * (moving || action === "flee" || action === "chase" ? 2 : 1) * (action === "sally" ? 3 : 1);
        const d = wrapAngle(agent.bodyGoal - agent.bodyYaw);
        agent.bodyYaw = wrapAngle(agent.bodyYaw + Math.sign(d) * Math.min(Math.abs(d), rate * dt, Math.abs(d) * Math.min(dt * 8, 1) + rate * dt * 0.15));
        const relative = look ? lookAngles(head, me.shared.yaw + agent.bodyYaw, look) : want;
        agent.head = stepHead(agent.head, relative, dt, limits);
    }

    /** Asleep or aloft: no reaction; the offset, the head and the body turn ease back (never a jump). */
    private relax(agent: Agent, me: ReactiveInput, dt: number, limits: HeadLimits) {
        agent.mode = me.asleep ? "asleep" : "aloft";
        const walk = Math.max(me.length, 0.3) * 0.8;
        this.moveOffset(agent, {x: 0, z: 0}, walk, dt, this.envelope(me, false));
        agent.head = stepHead(agent.head, {yaw: 0, pitch: 0}, dt, limits);
        agent.bodyYaw += -agent.bodyYaw * Math.min(dt * 2, 1);
        agent.crouch += -agent.crouch * Math.min(dt * 3, 1);
    }

    private reset(agent: Agent) {
        agent.offset = {x: 0, z: 0};
        agent.head = {yaw: 0, pitch: 0};
        agent.bodyYaw = 0;
        agent.crouch = 0;
        agent.mode = "off";
        agent.threat = null;
        agent.heard = null;
        agent.prey = null;
    }

    private output(agent: Agent, me: ReactiveInput, action: ReactiveAction, called: boolean, alarmed: number, looking: string | null, awake: boolean): ReactiveOut {
        const limits = headLimits(me.plan, me.slug);
        const weight = limits.yaw > 0 ? 1 : 0;
        return {
            dx: agent.offset.x,
            dz: agent.offset.z,
            bodyYaw: agent.bodyYaw,
            headYaw: agent.head.yaw,
            headPitch: agent.head.pitch,
            headWeight: awake ? weight : weight * Math.min(Math.hypot(agent.head.yaw, agent.head.pitch) * 4, 1),
            crouch: Math.max(agent.crouch, 0),
            action,
            called,
            alarmed,
            looking,
            woke: Boolean(me.asleep && agent.woke),
            startled: Boolean(me.asleep && agent.woke && this.now - agent.woke.at < 0.6)
        };
    }
}

/** It pays a still camera no attention at all (seeded per animal; more of them the less curious the species). */
function ignoresCamera(me: ReactiveInput): boolean {
    return unit(me.id, "ignores-camera") < 0.25 + 0.5 * (1 - me.intel.curiosity);
}

function clamp01(v: number): number {
    return Math.min(Math.max(v, 0), 1);
}
