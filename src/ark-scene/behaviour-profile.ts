/**
 * Each species' behaviour profile (visual only): how it moves, when and where
 * it sleeps, who it keeps company with, what it eats, which behaviours it has
 * (with how much of its waking time each wants) and which places in the world
 * it uses. Generated offline from stored data by
 * `scripts/ark-behaviour-profiles.mts` into `behaviours.json`; the full
 * profiles, with the phrase that decided each field, are in
 * `data/ark/behaviour-profiles.json`.
 *
 * A species the table lacks (a model newer than the profiles) gets its body
 * plan's defaults, flagged `fallback`.
 */

import table from "@/ark-scene/behaviours.json";
import arthropodPaces from "@/ark-control/arthropod-paces.json";
import snakePaces from "@/ark-control/snake-paces.json";
import {isSeahorse, seahorsePaces} from "@/ark-control/seahorse";

export const ARK_BEHAVIOURS = ["rest", "wander", "forage", "graze", "drink", "perch", "soar", "fly", "swim", "dive", "bask", "burrow", "climb", "groom", "hide", "flee", "flock", "visit_flowers", "circle_light", "stalk"] as const;
export type ArkBehaviour = (typeof ARK_BEHAVIOURS)[number];

export const ARK_INTERACTIONS = ["drink_edge", "bask_rock", "graze_grass", "perch_branch", "perch_rock", "dig_soil", "leaf_litter", "flower", "porch_light", "cave_mouth", "cliff_ledge", "sea_dive", "tide_pool", "bark", "wall", "burrow_mouth", "reeds", "water_surface", "reef", "shade", "shore"] as const;
export type ArkInteraction = (typeof ARK_INTERACTIONS)[number];

export type ArkMove = "walk" | "climb" | "perch" | "fly" | "swim" | "burrow" | "crawl" | "slither" | "hop" | "sessile" | "cling";
export type ArkRoost = "tree" | "tree_hole" | "cliff" | "cave" | "crevice" | "rocks" | "burrow" | "den" | "ground_cover" | "reeds" | "water" | "bottom" | "reef" | "leaf" | "bark" | "wall" | "nest" | "attached" | "open" | "shore";
export type ArkSocial = "solitary" | "pair" | "group" | "herd" | "flock" | "school" | "colony" | "pack" | "troop" | "swarm";
export type ArkProfileActivity = "diurnal" | "nocturnal" | "crepuscular" | "any";
/**
 * How it is in the water (lane MA3, from the stored taxonomy: `scripts/ark-behaviour-profiles.mts` waterKindOf): its
 * float line, posture and feeding there (`sea-depth.ts` swimDepth, floatLine).
 */
export type ArkWaterKind = "dabbler" | "diver" | "swan" | "goose" | "grebe" | "cormorant" | "pelican" | "coot" | "wader" | "bird" | "penguin" | "otter" | "seal" | "mammal" | "croc" | "turtle" | "lizard" | "snake" | "amphibian" | "fish" | "skater" | "bed";

export type ArkBehaviourProfile = {
    slug: string;
    move: ArkMove;
    moves: ArkMove[];
    activity: ArkProfileActivity;
    /** Busiest at the day's two ends. */
    twoPeaks: boolean;
    /** Rests through the midday heat. */
    siesta: boolean;
    roost: ArkRoost;
    social: ArkSocial;
    diet: string;
    /** How much of its waking time each behaviour wants (0–1); only the ones it has. */
    weights: Partial<Record<ArkBehaviour, number>>;
    interactions: ArkInteraction[];
    /** A flyer's height band. */
    altitude: "low" | "mid" | "high" | null;
    /** Crawls along any surface ("any"), upside down too ("upside"). */
    surface: "any" | "upside" | null;
    breathes: boolean;
    seabed: boolean;
    /** How it is in the water; null when it neither swims nor wades. */
    water: ArkWaterKind | null;
    /** It swims by its order's rule (the frogs and toads, Anura), not by its own record's words (the row's flag `o`). */
    swimsByOrder?: boolean;
    size: number | null;
    speed: number | null;
    dominance: number | null;
    /** Its rig's fastest passing ground clip at the clip's own pace (body lengths a second); null without a rig. */
    gait: number | null;
    /** Its walk's and its run's own pace (body lengths a second: the clip's ground_speed over its duty); null without. */
    walkPace: number | null;
    runPace: number | null;
    /**
     * REAL-REPRODUCTION (AnimalDex decision 440): a slow creeper's true pace (m/s: centimetres a minute; a sea cucumber, a
     * sea star, a snail, a slug), or null. It rests most of its time and moves only a few centimetres when it does
     * (`behaviour-schedule.ts` creepIntent); it never flees (it withdraws).
     */
    creep?: number | null;
    /** Some field is a body-plan default (data missing). */
    defaulted: boolean;
    /** Not in the table: the body plan's defaults. */
    fallback: boolean;
};

const ACTIVITY: Record<string, ArkProfileActivity> = {d: "diurnal", n: "nocturnal", c: "crepuscular", a: "any"};
const ROWS = (table as {species: Record<string, string>}).species;
const cache = new Map<string, ArkBehaviourProfile>();

export function decodeBehaviourRow(slug: string, row: string): ArkBehaviourProfile {
    const [move, moves, activity, rhythm, roost, social, diet, behaviours, interactions, flags, size, speed, dominance, gait, walkPace, runPace, water = "", fine = ""] = row.split("|");
    const weights: Partial<Record<ArkBehaviour, number>> = {};
    for (let i = 0; i + 1 < behaviours.length; i += 2) {
        const name = ARK_BEHAVIOURS[parseInt(behaviours[i], 36)];
        if (name) weights[name] = Number(behaviours[i + 1]) / 9;
    }
    // (Finer weights where the generator set them, in hundredths: a coot's appetite for flying, 0.03.)
    for (const pair of fine ? fine.split(",") : []) {
        const [index, hundredths] = pair.split(":");
        const name = ARK_BEHAVIOURS[parseInt(index, 36)];
        if (name && name in weights) weights[name] = Number(hundredths) / 100;
    }
    const number = (value: string | undefined) => (value === undefined || value === "" ? null : Number(value));
    return {
        slug,
        move: move as ArkMove,
        moves: moves ? (moves.split(",") as ArkMove[]) : [],
        activity: ACTIVITY[activity] ?? "diurnal",
        twoPeaks: rhythm.includes("t"),
        siesta: rhythm.includes("s"),
        roost: roost as ArkRoost,
        social: social as ArkSocial,
        diet,
        weights,
        interactions: interactions.split("").map((c) => ARK_INTERACTIONS[parseInt(c, 36)]).filter(Boolean),
        altitude: flags.includes("h") ? "high" : flags.includes("m") ? "mid" : flags.includes("l") ? "low" : null,
        surface: flags.includes("u") ? "upside" : flags.includes("a") ? "any" : null,
        breathes: flags.includes("b"),
        seabed: flags.includes("s"),
        water: (water || null) as ArkWaterKind | null,
        ...(flags.includes("o") ? {swimsByOrder: true} : {}),
        size: number(size),
        speed: number(speed),
        dominance: number(dominance),
        gait: number(gait),
        walkPace: number(walkPace),
        runPace: number(runPace),
        defaulted: flags.includes("d"),
        fallback: false,
        ...realMotion(slug, move as ArkMove)
    };
}

/**
 * REAL-REPRODUCTION movement audit (AnimalDex decision 440, owner 2026-11-20: "animals that stay motionless 99% of time
 * like coral, black sea cucumber (currently moves a lot)"). The generated table had some fixed animals swimming or
 * crawling about: a glass sponge and a clam swimming, a tube worm and a bivalve crawling, a sea pig swimming. Fixed ones
 * are `sessile` (never moved); slow creepers keep their move with `creep`, their pace in m/s. Paces are estimates of the
 * usual cruising pace from the literature's orders of magnitude (garden snails about 1 mm/s; sea stars 5 to 15 cm a
 * minute; Holothuria atra a few centimetres a minute; sea urchins and sand dollars a few centimetres a minute or less;
 * limpets graze at under a centimetre a minute), not stored per kind.
 */
const SESSILE_SLUGS = new Set(["christmas-tree-worm", "bivalve", "venus-flower-basket", "ocean-quahog", "common-hydra", "giant-tube-worm", "freshwater-pearl-mussel"]);
const CREEPERS: Array<[RegExp, number]> = [
    [/sea-cucumber|sea-pig/, 0.0008],
    [/brittle-star|basket-star/, 0.004],
    [/sea-star|starfish|linckia/, 0.002],
    [/urchin|sand-dollar/, 0.0005],
    [/limpet/, 0.00015],
    [/snail|slug|nudibranch|elysia|sea-bunny|leaf-sheep|nerite|periwinkle/, 0.001]
];

function realMotion(slug: string, move: ArkMove): Partial<ArkBehaviourProfile> {
    if (SESSILE_SLUGS.has(slug)) return {move: "sessile", moves: [], creep: null};
    // (Not a goose, a fish, a bird with a borrowed name: only crawlers, sessile limpets and the swimming sea pig.)
    if (move !== "crawl" && move !== "sessile" && slug !== "sea-pig" && slug !== "northern-basket-star") return {};
    for (const [pattern, pace] of CREEPERS) if (pattern.test(slug)) return {move: "crawl", moves: [], creep: pace, ...(slug === "sea-pig" || slug === "northern-basket-star" ? {seabed: true} : {})};
    return {};
}

/** The body plan's defaults, for a species the table lacks. */
type Defaults = Pick<ArkBehaviourProfile, "move" | "moves" | "activity" | "roost" | "social" | "diet" | "weights" | "interactions" | "altitude" | "surface">;
const GROUND: Defaults = {move: "walk", moves: [], activity: "diurnal", roost: "ground_cover", social: "solitary", diet: "omnivore", weights: {rest: 0.25, wander: 0.3, forage: 0.5, drink: 0.15}, interactions: ["drink_edge"], altitude: null, surface: null};
const PLAN_DEFAULTS: Record<string, Partial<Defaults>> = {
    flying_bird: {move: "fly", moves: ["perch", "walk"], roost: "tree", diet: "insects", weights: {rest: 0.25, wander: 0.15, forage: 0.5, fly: 0.5, perch: 0.45, drink: 0.15}, interactions: ["perch_branch", "drink_edge"], altitude: "mid"},
    bat: {move: "fly", moves: ["perch"], activity: "nocturnal", roost: "cave", social: "group", diet: "insects", weights: {rest: 0.25, forage: 0.5, fly: 0.5, perch: 0.3}, interactions: ["cave_mouth"], altitude: "mid"},
    flying_insect: {move: "fly", moves: ["cling"], roost: "leaf", diet: "nectar", weights: {rest: 0.25, forage: 0.5, fly: 0.6, visit_flowers: 0.4}, interactions: ["flower"], altitude: "low"},
    fish: {move: "swim", roost: "water", social: "school", weights: {rest: 0.25, wander: 0.3, forage: 0.5, swim: 0.9}, interactions: []},
    cephalopod_jelly: {move: "swim", roost: "water", diet: "meat", weights: {rest: 0.25, forage: 0.5, swim: 0.9}, interactions: []},
    primate: {move: "climb", moves: ["walk"], roost: "tree", social: "troop", diet: "fruit", weights: {rest: 0.25, wander: 0.3, forage: 0.5, climb: 0.7, groom: 0.3}, interactions: ["perch_branch"]},
    insect: {move: "walk", roost: "leaf", diet: "insects", weights: {rest: 0.25, wander: 0.3, forage: 0.5, hide: 0.15}, interactions: ["leaf_litter"], surface: "any"},
    arachnid: {move: "walk", roost: "crevice", diet: "insects", weights: {rest: 0.4, forage: 0.4, stalk: 0.25}, interactions: ["leaf_litter"], surface: "upside"},
    other: {move: "crawl", roost: "attached", diet: "detritus", weights: {rest: 0.6, forage: 0.3}, interactions: [], surface: "any"}
};

export function behaviourProfile(slug: string, plan?: string | null): ArkBehaviourProfile {
    const hit = cache.get(slug);
    if (hit) return hit;
    const row = ROWS[slug];
    const profile: ArkBehaviourProfile = row
        ? decodeBehaviourRow(slug, row)
        : {slug, ...GROUND, ...PLAN_DEFAULTS[plan ?? ""], twoPeaks: false, siesta: false, breathes: false, seabed: false, water: null, size: null, speed: null, dominance: null, gait: null, walkPace: null, runPace: null, defaulted: true, fallback: true};
    cache.set(slug, profile);
    return profile;
}

export function hasBehaviourProfile(slug: string): boolean {
    return slug in ROWS;
}

/** How much faster than its clip's own pace its feet may be played (the rig player's cap) before they slide. */
export const GAIT_CADENCE = 2.5;
/**
 * How far off its walk clip's own pace (`walkPace`) its walking may be, either way: within this its feet keep planted
 * without the clip playing in slow motion or racing (the integrator's default-view check: a pace ratio of 0.8-1.3).
 */
export const PACE_CAP = 1.3;
export const PACE_FLOOR = 0.8;

/**
 * Ground speed in body lengths a second (visual only). With a walk clip: its clip's own pace (the rig set the scene
 * reads, v2 where it lists the species: `walkPace`), so the walk plays at its own rate (each trip then goes 0.85-1.2
 * of it). Without one: the speed stat's gentle curve (docs/ark-next.md stats §2), held to what its fastest ground clip
 * carries. The same for every viewer, rig drawn or not.
 */
export function bodyLengthsPerSecond(profile: ArkBehaviourProfile): number {
    // (ARK-CONTACT, decision 447: a sea star, an urchin, a sea cucumber creeps on its tube feet, 15 cm a minute for a 25 cm
    // star; a sessile animal barely shifts. The stat curve's floor, 0.4 lengths a second, walked a crown-of-thorns at
    // 16 cm/s, "not on the seafloor motionless". `grounding/contact.ts` benthicCreep.)
    if (profile.move === "sessile") return 0.002;
    if (profile.move === "crawl" && profile.seabed) return 0.01;
    const speed = profile.speed ?? 40;
    const stat = Math.min(Math.max(0.6 + (speed / 100) * 1.4, 0.4), 2.2);
    // (2026-11-11: held under 1.5 times a v1 walk's pace, then the v2 set's walks went up 4-15 times as fast: walkers
    // walked at 0.4 of their clips, in slow motion. The clip's pace is now the walk.)
    if (profile.walkPace) return Math.max(profile.walkPace, 0.04);
    return profile.gait ? Math.max(Math.min(stat, profile.gait * GAIT_CADENCE), 0.08) : stat;
}

/**
 * Its pace in the water (body lengths a second): the walk clip governs only walking. Not a bird's or a bat's flight (MA1,
 * movement audit problem 1): that runs at L2's cruise for its size, up to it and down from it at half a g
 * (`behaviour-schedule.ts` airPaces); capped by a walk clip's pace, this flew a coot at 0.4 m/s. A flying insect's range
 * is still reckoned from it (`reachOf`).
 */
export function freeBodyLengthsPerSecond(profile: ArkBehaviourProfile): number {
    // (ARK-CONTACT: on the bed in the water too, a sea star creeps: `bodyLengthsPerSecond`.)
    if (profile.move === "sessile") return 0.002;
    if (profile.move === "crawl" && profile.seabed) return 0.01;
    const speed = profile.speed ?? 40;
    const stat = Math.min(Math.max(0.6 + (speed / 100) * 1.4, 0.4), 2.2);
    return profile.gait ? Math.max(Math.min(stat, profile.gait * GAIT_CADENCE), 0.08) : stat;
}

/**
 * Its pace swimming (body lengths a second), from its own speed stat, never its walk clip's (lane MA3 water 2: held to the
 * walk clip's cadence, as `freeBodyLengthsPerSecond` is, a coot paddled at 0.14 m/s and a harbour seal at the same). The
 * schedule keeps it to a swimmer's cruise for its size (`behaviour-schedule.ts` swimSpeedOf).
 */
export function swimBodyLengthsPerSecond(profile: ArkBehaviourProfile): number {
    const speed = profile.speed ?? 40;
    return Math.min(Math.max(0.6 + (speed / 100) * 1.4, 0.4), 2.2);
}

/**
 * The length (m) a swimmer's pace is counted in, at true size: its own up to 2 m (a seal, a dolphin), then growing as
 * √L (cruising speed grows far slower than length: a 14 m humpback cruises at about 6 m/s, not 16). Motion pass §3.
 */
export function swimPaceLength(length: number): number {
    const L = Math.max(length, 0.05);
    return L <= 2 ? L : 2 * Math.sqrt(L / 2);
}

/** A wild seahorse's pace between holds, of its steered cruise (est.: it drifts and swims a little, `seahorse.ts`). */
export const WILD_SEAHORSE_PACE = 0.7;

/** A bird that swims first and floats on the surface, a duck, a goose, a swan, a coot (not an otter: its pace as before). */
function floatsOnWater(profile: ArkBehaviourProfile): boolean {
    return profile.move === "swim" && profile.moves.includes("fly") && !profile.breathes;
}

/**
 * Its pace swimming (m/s, the water legs' 1.4 of its free pace before the trip's own 0.85-1.2). A bird that swims
 * first, a duck, a goose, a swan, a coot: from its own speed stat (`swimBodyLengthsPerSecond`), no longer its walk clip's cadence (lane
 * MA3 water 2: a coot paddled at 0.15 m/s), at most a paddler's √L m/s (a coot 0.57, a mallard 0.75, a goose 0.9, a swan
 * 1.1: a swan swam at 1.9 m/s). Anything else (a fish, a seal, a penguin) as before: its free pace.
 */
export function swimSpeedOf(profile: ArkBehaviourProfile, length: number): number {
    if (profile.creep) return profile.creep;
    // (SEAHORSE, owner 12-05: a wild one drifts between its holds at most its steered cruise, `seahorse.ts`; a common
    // seahorse swam at 0.15 m/s, near a body length a second.)
    if (isSeahorse(profile.slug)) return seahorsePaces(length).cruise * WILD_SEAHORSE_PACE;
    const L = profile.move === "swim" ? swimPaceLength(length) : Math.max(length, 0.05);
    if (!floatsOnWater(profile)) return freeBodyLengthsPerSecond(profile) * L * 1.4;
    return Math.min(swimBodyLengthsPerSecond(profile) * L * 1.4, Math.sqrt(Math.max(length, 0.05)));
}

const ARTHROPOD = arthropodPaces as unknown as {groups: Record<string, [number, number, string]>; species: Record<string, string>};
/**
 * PC-FEEL: an insect's or other arthropod's measured walk and top run in its own body lengths a second, cited per group
 * (`ark-control/arthropod-paces.json`, `scripts/ark-arthropod-paces.mjs`), or null. Neither the steered paces
 * (`ark-control/species.ts`) nor the wild ones (`groundLengthsPerSecond`, `groundRunFactor`) go over them: the clips'
 * pace on a body held to 5 cm walked a 1.8 cm jewel beetle at 8.6 lengths a second and ran it at 34, where a beetle walks
 * at about 4 (Smolka et al. 2013).
 */
export function arthropodPace(slug: string | null | undefined): {walk: number; run: number} | null {
    const row = slug ? ARTHROPOD.groups[ARTHROPOD.species[slug] ?? ""] : undefined;
    return row ? {walk: row[0], run: row[1]} : null;
}

const SNAKE = snakePaces as unknown as {species: Record<string, [number, number, number, string]>};
/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-05: "the ball python slithers too fast"): a snake's measured crawl,
 * hurried crawl and top burst in body lengths a second of its adult drawn length (`ark-control/snake-paces.json`, cited
 * per group, `scripts/ark-snake-paces.mts`), or null. Its slither clip's own pace walked a ball python at 3.4 km/h, about
 * three times its 1-1.6; and with no run clip it could not hurry at all (a black mamba hurried at its walk).
 */
export function snakePace(slug: string | null | undefined): {walk: number; run: number; top: number; group: string} | null {
    const row = slug ? SNAKE.species[slug] : undefined;
    return row ? {walk: row[0], run: row[1], top: row[2], group: row[3]} : null;
}

/** An arthropod's or a snake's measured walk and run (body lengths a second): what neither the steered nor the wild paces go over. */
export function measuredPace(slug: string | null | undefined): {walk: number; run: number; top: number; snake: boolean} | null {
    const bug = arthropodPace(slug);
    if (bug) return {...bug, top: bug.run, snake: false};
    const snake = snakePace(slug);
    return snake ? {walk: snake.walk, run: snake.run, top: snake.top, snake: true} : null;
}

/** PC-FEEL #10: its arthropod group (`ark-control/arthropod-paces.json`: "spider", "tarantula", "beetle"...), or null. */
export function arthropodGroup(slug: string | null | undefined): string | null {
    return (slug && ARTHROPOD.species[slug]) || null;
}

/**
 * Its walk on the ground in the wild (body lengths a second): its clip's pace (`bodyLengthsPerSecond`), and for an insect
 * or other arthropod never over its measured walk (PC-FEEL, coordinator 70 2026-12-04: "the wild pace: the same table").
 * Its walk clip then plays slower with it, so its feet keep their hold.
 */
export function groundLengthsPerSecond(profile: ArkBehaviourProfile): number {
    const own = bodyLengthsPerSecond(profile);
    // (Lane SURFACES 12-05: a snake's too, `snakePace`.)
    const real = measuredPace(profile.slug);
    return real ? Math.min(own, real.walk) : own;
}

/** Its run over its walk in the wild (`runFactor`), and for an arthropod never past its measured top run (`arthropodPace`); a snake's its measured hurried crawl's (`snakePace`). */
export function groundRunFactor(profile: ArkBehaviourProfile): number {
    const runs = runFactor(profile);
    const real = measuredPace(profile.slug);
    // (Lane SURFACES 12-05: a snake has no run clip, its slither played by the distance it covers: it hurries at its
    // measured hurried crawl, `snakePace`; it hurried at its walk.)
    if (real?.snake) return Math.max(real.run / groundLengthsPerSecond(profile), 1);
    return real ? Math.max(Math.min(runs, real.run / groundLengthsPerSecond(profile)), 1) : runs;
}

/** How many times its walking pace it runs (its run clip's pace over its walk's, so the run plays at its own rate; 1: it never runs). */
export function runFactor(profile: ArkBehaviourProfile): number {
    if (!profile.walkPace) return 2.2;
    if (!profile.runPace) return 1;
    return Math.min(Math.max(profile.runPace / bodyLengthsPerSecond(profile), 1), 4);
}
