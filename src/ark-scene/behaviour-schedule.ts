/**
 * The NPC-style behaviour schedule (visual only): what an animal is doing at
 * any moment, and where, as a pure function of the time and its id.
 *
 * - Time is cut into slots of `SLOT_SECONDS` of world time (epoch seconds, the
 *   same for every viewer and the livestream), offset per animal. Each slot is
 *   one goal: the animal travels from where the last slot left it to the
 *   slot's destination (a feeding spot, water, a perch, shelter, its roost, its
 *   group) by a route of its own (legs: walk, pause, fly, swim, slide into the
 *   water and climb out), then spends the rest of the slot there in beats
 *   (bite, chew, step and look up while grazing; peck and scan on the ground;
 *   preen on a perch; shake off after a swim).
 * - Asleep slots (its activity against the hour, the rule the tap card uses)
 *   are spent at its roost; the first is a visible trip there.
 * - An awake slot's goal is the animal's own seeded choice from its profile's
 *   needs (`behaviour-profile.ts`), shaped by the hour and by its personality
 *   (`ark-clock.ts`): never a timeline shared by its species.
 * - A group (herd, troop, flock, school) keeps together around its leader, but
 *   each member chooses its own goal there: some graze while one watches, some
 *   rest while others move; young play near the group. Only flocking species fly
 *   together, and even they don't always.
 * - Predators keep their home ranges a safe distance from their prey's (`spaceHomes`);
 *   they may stalk towards the edge of their range, and never catch anything.
 *
 * No per-viewer randomness: every choice is seeded by the animal's id and the
 * slot. Nothing here decides anything in the Ark (the server does that).
 */

import {BURST_FLYERS, burstFlyer} from "@/ark-scene/burst-flyers";
import {isSeahorse} from "@/ark-control/seahorse";
import {bodyLengthsPerSecond, measuredPace, freeBodyLengthsPerSecond, groundLengthsPerSecond, groundRunFactor, PACE_CAP, runFactor, swimPaceLength, swimSpeedOf, type ArkBehaviour, type ArkBehaviourProfile, type ArkInteraction, type ArkRoost} from "@/ark-scene/behaviour-profile";
import {alongPath, MAX_SLOPE, MOUNTAIN_SLOPE, navCellsPending, navGrid, navGridBuild, pathLength, type NavGrid, type NavPoint} from "@/ark-scene/behaviour-nav";
import {bodyShape} from "@/ark-scene/collide/bodies";
import {hostOf, onSurface, surfaceOf} from "@/ark-scene/collide/attach";
import {colliderDistance, ofHost, type Collider, type ColliderSet} from "@/ark-scene/collide/colliders";
import {boutAt, hopAt, leapOver, porpoiseBouts, porpoiseHops, type Bouts, type Hop, type JumpReach} from "@/ark-scene/wild-hurdles";
import {waterLeapLeg} from "@/ark-control/water-leap";
import {abilitiesOf} from "@/ark-control/species";
import {jumpArc, jumpOf} from "@/ark-control/jump";
import {ledgeJumper} from "@/ark-control/ledge-kinds";
import {ledgeBounds as boundsOf, ledgeHopK, ledgeHops, ledgeLine} from "@/ark-scene/wild-ledges";
import {inKeep, intoKeep, type KeepBox} from "@/ark-scene/collide/resolve";
import {scheduleSamplerPointsPending, worldSampler, worldSamplerBuild, type ArkWorldSampler, type AttachPoint, type AttachTag} from "@/ark-scene/world-sampler";
import {allAttachPoints, type AttachPoint as SceneryPoint} from "@/ark-scene/sampler";
import {waterLevelAt} from "@/ark-scene/water-level";
import {sameFace, STEEP_NY, WALL_DAY_BEHAVIOURS, WALL_DAY_SHARE, WALL_LIGHT_SHARE, WALL_REACH, wallClimb, wallClimbAt, wallDweller, wallPlaceSuits} from "@/ark-scene/wall-climb";
import {descendsHeadFirst, placedTrunk, treeClimb, treeClimbAt, treeHostOf, trunkFromBark, type Trunk} from "@/ark-scene/tree-climb";
import {hitchAlong, hopShare, strideOf, trunkGaitOf} from "@/ark-scene/trunk-hitch";
import {DEN_DRY, SURF_REACH} from "@/ark-scene/map/points";
import {topOf, waterSurfaceOf} from "@/ark-scene/behaviour-water";
import {once, SlicedBuild, type BuildTask} from "@/ark-scene/behaviour-build";
import {isAwake} from "@/lib/ark-daylight";
import {arkAwakeAtHour, newcomerAwake, type NewcomerHours, type Sleep} from "@/ark-scene/sleep-hours";
import {animalPersonality} from "@/lib/ark-clock";
import {arkWildWorld, hashString} from "@/ark-scene/world";
import {craterAt} from "@/ark-scene/islands/wild/crater";
import {boutPhase, rhythmChoice} from "@/ark-scene/sd-rhythm";
import type {ArkCondition, ArkZone, ArkThrive} from "@/ark-scene/types";
import {roostOffset, sleepSpacing, sleepStyle} from "@/ark-scene/sleep";
import {sleepCover} from "@/ark-scene/sleep-sites";
import roostAfloat from "@/ark-scene/roost-afloat.json";
import {airLift, airPacesOf, airProgress, airStage, flightSpec, flightSpecOf, FLIGHT_ACCEL_MAX, G, planAirLeg, takeoffClass, type AirPaces, type AirPlan, type AirStage} from "@/ark-scene/locomotion/flight";
// p3 (shake): shaking off the water at the edge.
import {shakeTotal, waterShakeOf} from "@/ark-scene/water-shake";
import {commuteCentre, flockTightness, groupIntent, pairSide} from "@/ark-scene/behaviour-group";
import {coatOf, drawnRecipe, episodeOfTrip, episodePose, forgetRecipes, marksOf, nestSiteOf, pairEpisode, pairMeetings, recipeRoostTags, sexLook, sitterIntent, type DrawnRecipe, type RecipeCoat, MARK_SECONDS, recipeIntent, type Episode, type RecipeMark, type RecipePose, type ScheduleKit, type TripOwner} from "@/ark-scene/behaviour-recipes";
import {flowParamsFor, flowsOn, flowStillShare, flowSubjectOf, flowTrip, FLOW_STILL_SHARE} from "@/ark-scene/flows/scene-adapter";

export const SLOT_SECONDS = 80;
/** The raised perches a group sleeps along in a row or a cluster (sleep lane). */
const RAISED_TAGS: AttachTag[] = ["branch", "canopy_hang", "cliff_ledge", "post", "rock_top", "tree_hollow"];
/** A night watch stands this many slots (sleep lane: about five minutes). */
export const NIGHT_WATCH_SLOTS = 4;

/** Each animal's slots are shifted by its own offset (from its id), so a thousand animals don't all change plans in the same frame. */
export function slotOffset(id: string): number {
    return (hashString(`${id}#slot`) % 8000) / 100;
}
export function slotStart(animal: ScheduleAnimal, slot: number): number {
    return slot * SLOT_SECONDS - slotOffset(animal.id);
}
function slotOf(animal: ScheduleAnimal, epochSeconds: number): number {
    return Math.floor((epochSeconds + slotOffset(animal.id)) / SLOT_SECONDS);
}

/** What it is doing (one state, which the animation, the tap card and follow all read). */
export type ArkDoing =
    | "sleep"
    | "to_roost"
    | "watch"
    | "rest"
    | "wander"
    | "forage"
    | "graze"
    | "browse"
    | "drink"
    | "perch"
    | "fly"
    | "soar"
    | "swim"
    | "breathe"
    | "dive"
    | "bask"
    | "burrow"
    | "climb"
    | "groom"
    | "hide"
    | "visit_flowers"
    | "circle_light"
    | "crawl"
    | "stalk"
    | "play"
    | "idle";

/** The moment-to-moment part of what it is doing (for the clips: a graze clip on "bite", a scan clip on "scan", a shake on "shake"). */
export type ArkBeat = "walk" | "run" | "fly" | "glide" | "swim" | "enter_water" | "exit_water" | "climb" | "pause" | "shake" | "bite" | "chew" | "step" | "scan" | "peck" | "drink" | "preen" | "rest" | "sleep" | "play" | "stalk";

/** How it travels a leg. */
export type TripMode = "ground" | "air" | "water" | "surface" | "stay";
type LegMode = TripMode | "enter" | "exit" | "pause" | "shadow";

export type Spot = {x: number; y: number; z: number; /** The surface's normal there (up on the ground). */ nx: number; ny: number; nz: number; point: string | null; /** The way it faces when it is left there (a slot's finish), when known. */ yaw?: number; /** A map place's own heading along its surface (a limb's way along it, unit; `map/place.ts`). */ along?: [number, number, number]; /** The way it settles facing there, the place's own (a huddle side by side across its limb), over its arrival's. */ heading?: number};

export type Leg = {
    /** A pause: the way it faces (the way it came; a pause from a point to itself has no direction of its own). */
    yaw?: number;
    mode: LegMode;
    from: Spot;
    to: Spot;
    /** The ground or water path (x, z) for ground and water legs; for air legs, the route's waypoints. */
    path: NavPoint[] | null;
    length: number;
    seconds: number;
    beat: ArkBeat;
    /** Air legs: cruising height above the ground. */
    cruise?: number;
    /** Air legs: the share of the leg it climbs over (0.18 if not set) and comes down over (0.22): less to clear a fence. */
    rise?: number;
    fall?: number;
    /**
     * Air legs (MA1): its flight's plan: its speed through the leg (up at its acceleration out of the take-off, its
     * cruise, down at its braking), where along the route it lifts off after a run and touches down before a ski, and
     * how far it climbs and comes down over (its `rise` and `fall` then count from those, as shares of the route).
     */
    plan?: AirPlan;
    /** A pause that is a turn on the spot before setting off (it turns over the whole pause, at TURN_RATE). */
    turn?: boolean;
    /** Ground and water legs: how far along its way it looks to face (m; 1.5 if not set). */
    look?: number;
    /** A follower's leg: its walking pace (m/s), for the walk to its own finish at the slot's end. */
    pace?: number;
    /** A follower's leg that takes off with its leader (MA1): where it stood from its leader then, eased into its place. */
    lead0?: {x: number; y: number; z: number};
    /** p5 (monkeys): a climb leg of a kind that comes down a trunk head first (`tree-climb.ts` descendsHeadFirst); else tail first. */
    headFirst?: boolean;
    /** PC-FEEL #9: a climb leg of a woodpecker's or a nuthatch's: up or down its trunk in hops (`trunk-hitch.ts` hitchAlong). */
    hitch?: {stride: number; share: number};
    /** Ground legs (lane PC-FEEL): the low logs and rocks it jumps on its way (`wild-hurdles.ts`), along its path. */
    hops?: Hop[];
    /** Water legs (lane PC-FEEL, a dolphin's): its travel bouts, bursts with a porpoising leap between glides (`porpoiseBouts`). */
    bouts?: Bouts;
};

/** One beat of its time at its destination: from `at` seconds after it arrives, it does `beat` at (x, z) facing yaw (a step walks there). */
export type StayBeat = {at: number; beat: ArkBeat; x: number; z: number; yaw: number; /** A step's time (s): its length at its walk's own pace. */ dur?: number};

export type Trip = {
    slot: number;
    doing: ArkDoing;
    /** The main way it travels this slot ("stay" when it doesn't). */
    mode: TripMode;
    /** World seconds: the trip's start, when it arrives, when the slot ends. */
    start: number;
    arrive: number;
    end: number;
    from: Spot;
    /** Where it arrives. */
    to: Spot;
    /** Where it is when the slot ends (after the steps of its stay): where the next slot starts. */
    finish: Spot;
    /** The main ground or water path (x, z). */
    path: NavPoint[] | null;
    legs: Leg[];
    stay: StayBeat[];
    length: number;
    /** Flyers: the height band's cruising height above the ground (m). */
    cruise: number;
    /** Running rather than walking. */
    running: boolean;
    /** A flock member flying with its leader: the leader's trips over this slot, and its place beside it. */
    shadow?: {trips: Trip[]; dx: number; dy: number; dz: number} | null;
    /** A recipe this slot's goal was chosen for (`behaviour-recipes.ts`), and who the trip is (for its episodes). */
    recipe?: string | null;
    owner?: TripOwner | null;
    /** Away from a predator it saw (shared wariness: a watch with its face set, as the slot's own `wary`): a flight from danger, the same for every viewer. */
    wary?: boolean;
};

/** Its group, when it keeps to one: its leader (its schedule animal, profile and activity), its rank (1…), the group's size. */
export type ScheduleGroup = {leader: ScheduleAnimal; profile: ArkBehaviourProfile; activity: ArkBehaviourProfile["activity"] | null | undefined; rank: number; size: number};

/**
 * ZOO-FIX: an enclosure's flight room (world frame): where a kept flyer's middle may be, a body's half length and a hand in
 * from its walls, and the highest its body's base may be over a point (its roof less its height and a hand). Its middle
 * and how far a goal goes from it. Pure: the enclosure's own shape (`islands/town/placement.ts` flightRoomOf).
 */
export type FlightRoom = {
    x: number;
    z: number;
    reach: number;
    inside(x: number, z: number): boolean;
    /** The nearest point inside (the same point when it is inside). */
    into(x: number, z: number): {x: number; z: number};
    ceiling(x: number, z: number): number;
};

export type ScheduleAnimal = {
    id: string;
    zone: ArkZone;
    /** Its home: where the server placed it (or, for a predator, moved a safe distance from its prey: `spaceHomes`). */
    home: {x: number; y: number; z: number};
    /** Drawn length (m). */
    length: number;
    /** Lives in the sea. */
    sea: boolean;
    /** Young (born on the Ark not long ago): it plays near its group. */
    young?: boolean;
    /** The most its home range may reach (predators near prey). */
    range?: number | null;
    /** For a predator: its nearest prey's home, which it may stalk towards (never past its own range). */
    prey?: {x: number; z: number} | null;
    group?: ScheduleGroup | null;
    /** How many are in the group it leads, itself included (a leader has no `group`): set where the groups are wired (`behaviour-group.ts`). */
    led?: number;
    /** The predators aboard that could eat it (top predators only: `wireThreats`); it watches one it can see. */
    threats?: ScheduleThreat[] | null;
    /**
     * How well kept it is (`thrive.ts`): the hook for energy (more active when prime, more resting when ordinary)
     * and for who claims the best places first. Not read yet: every band is scheduled the same.
     */
    thrive?: ArkThrive;
    /** The server's condition (hunger and age): with `thrive`, how far it is off its kind's SD rhythm (`sd-rhythm.ts`). */
    condition?: ArkCondition | null;
    /**
     * Kept in the town (a pet's garden, a farm's paddock, a zoo's enclosure; Part C): its day is its keeper's place's, not
     * its kind's wild rhythm, so its kind's System Dynamics does not shape it (`sd-rhythm.ts`, lane ark-sd-align).
     */
    kept?: boolean;
    /**
     * Lane PENKEEP: a penned one's keep box (its pen, its margin in from the rails: `collide/resolve.ts` KeepBox), the one
     * the collisions and the scene's bound hold it to. Its goals are inside it and clear of what stands in the pen by its
     * reach (a paddock's horses' goals by a trough went to the only strip that fitted them, between the trough and the
     * rails, outside it, three horses on one point; the collisions could push them neither way). Absent: no pen.
     */
    keep?: KeepBox | null;
    /**
     * ZOO-FIX (the owner, 2026-12-01: a palm cockatoo in the dome "was hitting the aviary walls ... and not realising it's
     * an obstacle and changing direction"): a kept flyer's flight room, its aviary's mesh walls and roof or the free-flight
     * dome's drum and shell. Its goals are inside it, its flights are straight lines inside it (no out-and-back round, no
     * wide soaring sweep, both of which went 20 to 180 m out through the mesh, and the scene's bound pinned it to the wall
     * the whole way) and under its roof. Absent: none.
     */
    room?: FlightRoom | null;
    /**
     * Lane ZOOSLEEP: its own bed in its enclosure, handed out with every other resident's (`islands/town/zoo-beds.ts`):
     * where it lies asleep, and the way it faces, over any roost it would pick itself and its group's huddle. Absent or
     * null: it picks its own.
     */
    bed?: {x: number; z: number; heading: number} | null;
    /**
     * Lane ZOOSLEEP: the others kept in its enclosure (each its schedule animal and profile), whose beds its goals keep
     * off: a tapir asleep in its paddock's corner had an elephant's goal beside it, both held to the corner by their keep
     * boxes, inside each other for seven seconds. Absent: no one.
     */
    mates?: () => ReadonlyArray<{animal: ScheduleAnimal; profile: ArkBehaviourProfile; activity?: ArkBehaviourProfile["activity"] | null}>;
    /** A fixed roost the map gives it (its perch, or the roost its text names: `map/place.ts` scheduleRoost); it sleeps there. */
    roost?: Spot | null;
    /** Its own sleep, when it is active at any hour (`sleep-hours.ts` arkSleepOf): it sleeps in bouts of its own. */
    sleep?: Sleep | null;
    /** Its first two hours aboard (`sleep-hours.ts` newcomerHoursOf): up in them whatever its hours say. Its own alone: never its group's. */
    newcomer?: NewcomerHours | null;
};

/** A predator as its prey sees it: its own schedule animal, profile and activity. */
export type ScheduleThreat = {animal: ScheduleAnimal; profile: ArkBehaviourProfile; activity: ArkBehaviourProfile["activity"] | null | undefined};

/** The hour (0–24) at a world time: the island clock, or a pinned hour. */
export type HoursAt = (epochSeconds: number) => number;

export function sunElevationAt(hours: number): number {
    return 58 * Math.sin((2 * Math.PI * (hours - 6)) / 24);
}

/**
 * Awake at an island hour: the sun's rule for its activity; one active at any hour that has a sleep of its own
 * (`ScheduleAnimal.sleep`, `sleep-hours.ts`) is asleep in its own bouts (every animal sleeps, 2026-11-15).
 */
export function awakeAt(profile: ArkBehaviourProfile, activity: ArkBehaviourProfile["activity"] | null | undefined, hours: number, sleep?: Sleep | null): boolean {
    const act = activity ?? profile.activity;
    return act === "any" && sleep ? arkAwakeAtHour(act, hours, sleep) : isAwake(act, sunElevationAt(hours));
}

/**
 * Awake in the slot that starts at `start`: in its first two hours aboard whatever the hour (`ScheduleAnimal.newcomer`; the
 * slot it arrives in too), else by its hours (`awakeAt`). The slot after its two hours is an ordinary one going to its roost.
 */
export function awakeIn(profile: ArkBehaviourProfile, activity: ArkBehaviourProfile["activity"] | null | undefined, animal: Pick<ScheduleAnimal, "sleep" | "newcomer">, start: number, hoursAt: HoursAt): boolean {
    return newcomerAwake(animal.newcomer, start, SLOT_SECONDS) || awakeAt(profile, activity, hoursAt(start), animal.sleep);
}

// MARK: Seeded choices

function rng(seed: number): () => number {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 1_000_003) / 1_000_003;
    };
}

/** The behaviour's pull at this hour, for this animal (the profile's weight shaped by the day and its personality). */
function hourly(profile: ArkBehaviourProfile, behaviour: ArkBehaviour, weight: number, hours: number, bold: number, curious: number): number {
    const dawn = Math.exp(-(((hours - 6.5) / 1.5) ** 2));
    const dusk = Math.exp(-(((hours - 18.5) / 1.5) ** 2));
    const midday = Math.exp(-(((hours - 13) / 2) ** 2));
    const morning = Math.exp(-(((hours - 9) / 1.8) ** 2));
    const night = hours < 5 || hours > 20 ? 1 : 0;
    const busy = profile.activity === "crepuscular" || profile.twoPeaks ? 1 + 1.5 * (dawn + dusk) - (profile.siesta || profile.twoPeaks ? 0.7 * midday : 0) : 1;
    switch (behaviour) {
        case "rest":
        case "groom":
            return weight * (profile.siesta ? 1 + 2.5 * midday : 1) * (busy > 1 ? 0.6 : 1) * (1 - 0.25 * bold);
        case "forage":
        case "graze":
        case "visit_flowers":
            return weight * busy * (0.85 + 0.3 * curious);
        case "stalk":
            return weight * busy * (0.7 + 0.4 * Math.max(bold, 0));
        case "wander":
            return weight * (0.8 + 0.4 * curious + 0.2 * bold);
        case "hide":
            return weight * (1 - 0.6 * bold);
        case "bask":
            return night ? 0 : weight * (0.4 + 2 * morning);
        case "soar":
            return night ? 0 : weight * (0.3 + 1.5 * midday);
        case "circle_light":
            return night ? weight * 3 : 0;
        case "drink":
            return weight * (1 + dawn + dusk);
        case "flee":
        case "flock":
            return 0;
        default:
            return weight;
    }
}

/**
 * Its own leanings (problem 7: every animal of a kind doing the same thing): each behaviour's pull times 0.65-1.35,
 * and its busy hours shifted up to 45 minutes either way, both its own for life (seeded by its id), so two of a kind
 * with the same profile still choose differently, and not all at the same dawn.
 */
function leaning(id: string, behaviour: ArkBehaviour): number {
    return 0.65 + 0.7 * ((hashString(`${id}#lean#${behaviour}`) % 1000) / 1000);
}
function chronotype(id: string): number {
    return (((hashString(`${id}#chrono`) % 1000) / 1000) - 0.5) * 1.5;
}

function pick(profile: ArkBehaviourProfile, id: string, hoursNow: number, roll: number, bold: number, curious: number, avoid?: ArkBehaviour | null, weights: Partial<Record<ArkBehaviour, number>> = profile.weights): ArkBehaviour {
    const hours = (((hoursNow + chronotype(id)) % 24) + 24) % 24;
    const entries = (Object.entries(weights) as Array<[ArkBehaviour, number]>)
        .map(([b, w]) => [b, (b === avoid ? hourly(profile, b, w, hours, bold, curious) * 0.25 : hourly(profile, b, w, hours, bold, curious)) * leaning(id, b)] as const)
        .filter(([, w]) => w > 0);
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    if (!total) return "rest";
    let at = roll * total;
    for (const [b, w] of entries) {
        at -= w;
        if (at <= 0) return b;
    }
    return entries[entries.length - 1][0];
}

/**
 * Its own choice for a slot. Where its kind has System Dynamics (`sd-rhythm.ts`, lane `ark-sd-align`): its behaviours'
 * pull re-shared to its SD modes at its state (thrive band, condition), and one choice held for its tempo's bout (the
 * roll and the hour of the bout's first slot, so a LOW species keeps at one thing for minutes, a HIGH one switches slot by
 * slot). Without SD: today's choice, to the bit.
 */
function rhythmPick(profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, hours: number, roll: number, personality: {boldness: number; curiosity: number}, avoid: ArkBehaviour | null): ArkBehaviour {
    const rhythm = animal.kept ? null : rhythmChoice(profile, animal.thrive, animal.condition);
    if (!rhythm) return pick(profile, animal.id, hours, roll, personality.boldness, personality.curiosity, avoid);
    if (rhythm.bout <= 1) return pick(profile, animal.id, hours, roll, personality.boldness, personality.curiosity, avoid, rhythm.weights);
    const phase = boutPhase(hashString(`${animal.id}#bout`), rhythm.bout);
    const block = Math.floor((slot + phase) / rhythm.bout);
    const first = block * rhythm.bout - phase;
    const held = rng(hashString(`${animal.id}#bout#${block}`))();
    // (The hour's pull still shapes it slot by slot, smoothly: the same roll a few minutes on picks the same, but a
    // siesta's or a dusk's pull still turns it. A group member's turning from its leader only at the bout's start.)
    return pick(profile, animal.id, hours, held, personality.boldness, personality.curiosity, first === slot ? avoid : null, rhythm.weights);
}

// MARK: Places

const ROOST_TAGS: Record<ArkRoost, AttachTag[]> = {
    tree: ["branch"],
    tree_hole: ["tree_hollow", "bark", "branch"],
    cliff: ["cliff_ledge", "rock_top"],
    cave: ["cave_mouth", "rock_face"],
    crevice: ["rock_face", "rock_top"],
    rocks: ["rock_top"],
    burrow: ["burrow_entrance"],
    den: ["burrow_entrance", "cave_mouth"],
    ground_cover: ["shade"],
    reeds: ["reeds"],
    water: [],
    bottom: [],
    reef: [],
    leaf: ["leaf_litter", "branch"],
    bark: ["bark"],
    wall: ["house_wall"],
    nest: ["branch", "shade"],
    attached: [],
    open: [],
    // Hauled out where the water meets the land (seals, sea lions, the walrus, penguins).
    shore: ["water_edge", "rock_top"]
};

const INTERACTION_TAGS: Partial<Record<ArkInteraction, AttachTag[]>> = {
    drink_edge: ["water_edge"],
    bask_rock: ["rock_top", "log_top"],
    graze_grass: ["grass"],
    perch_branch: ["branch"],
    perch_rock: ["rock_top", "post", "log_top"],
    dig_soil: ["worm_hole", "burrow_entrance"],
    leaf_litter: ["leaf_litter"],
    flower: ["flower"],
    porch_light: ["porch_light"],
    cave_mouth: ["cave_mouth"],
    cliff_ledge: ["cliff_ledge"],
    tide_pool: ["tide_pool"],
    bark: ["bark"],
    wall: ["house_wall"],
    burrow_mouth: ["burrow_entrance"],
    reeds: ["reeds"],
    shade: ["shade"],
    water_surface: ["pond_surface"],
    shore: ["water_edge"]
};

/** Which places each behaviour goes to (the first of its interactions that has one near home). */
const BEHAVIOUR_PLACES: Partial<Record<ArkBehaviour, ArkInteraction[]>> = {
    drink: ["drink_edge"],
    bask: ["bask_rock", "shore"],
    graze: ["graze_grass"],
    forage: ["leaf_litter", "dig_soil", "graze_grass", "tide_pool", "flower", "bark", "wall", "water_surface"],
    perch: ["perch_branch", "perch_rock", "cliff_ledge"],
    climb: ["perch_branch", "bark"],
    burrow: ["burrow_mouth", "dig_soil"],
    hide: ["shade", "burrow_mouth", "reeds"],
    visit_flowers: ["flower"],
    circle_light: ["porch_light"],
    rest: ["shore", "shade"]
};

export type ScheduleWorld = {sampler: ArkWorldSampler; nav: NavGrid};
export function scheduleWorld(sampler: ArkWorldSampler): ScheduleWorld {
    return {sampler, nav: navGrid(sampler)};
}

/**
 * The shared schedule world (`worldSampler`'s places, then the walk grid) built a few milliseconds at a time between
 * frames (`behaviour-build.ts`): the same world, to the bit, as `scheduleWorld(worldSampler())` all at once. `step`
 * works for about its budget and returns the world once it is built; `spentMs` is the main-thread time it took.
 */
export class ScheduleWorldBuild {
    /** (Undefined until the first step: PERF 12-05, so points primed by then, `primeScheduleSamplerPoints`, are used.) */
    private sampler: SlicedBuild<ArkWorldSampler> | null | undefined;
    private nav: SlicedBuild<NavGrid> | null = null;
    /** The sampler once built (its walk grid next). */
    private made: ArkWorldSampler | null = null;
    private world: ScheduleWorld | null = null;
    /** Part C: another island's sampler (its own behaviour world in the one world, decision 141); absent: the shared one. */
    private readonly own: ArkWorldSampler | null;

    constructor(own?: ArkWorldSampler | null) {
        this.own = own ?? null;
        this.sampler = this.own ? new SlicedBuild<ArkWorldSampler>([], () => this.own!) : undefined;
    }
    spentMs = 0;
    slices = 0;
    /** The longest single slice (ms): the graphics lane's `allAttachPoints`, one task, sets it unless it was built already. */
    longestMs = 0;

    get done(): boolean {
        return this.world !== null;
    }

    step(budgetMs: number): ScheduleWorld | null {
        if (this.world) return this.world;
        const started = typeof performance !== "undefined" ? performance.now() : Date.now();
        const left = () => budgetMs - ((typeof performance !== "undefined" ? performance.now() : Date.now()) - started);
        if (this.sampler === undefined) {
            // (PERF 12-05: the places worker's points on their way, `prebuild.ts`: nothing to do till they come; `run` builds now.)
            if (budgetMs !== Infinity && scheduleSamplerPointsPending()) return null;
            this.sampler = worldSamplerBuild();
        }
        this.slices++;
        if (this.sampler) {
            const sampler = this.sampler.step(budgetMs);
            if (sampler) {
                this.sampler = null;
                this.made = sampler;
            }
        }
        if (this.made && !this.nav) {
            // (PERF 12-05: the wild walk grid's cells from the places worker on their way, `prebuild.ts`: waited for.)
            if (budgetMs !== Infinity && !this.own && navCellsPending()) return this.spend(started);
            this.nav = navGridBuild(this.made);
        }
        if (this.nav && (left() > 0 || this.nav.done)) {
            const nav = this.nav.step(Math.max(left(), 0));
            if (nav) this.world = {sampler: this.own ?? worldSampler(), nav};
        }
        return this.spend(started);
    }

    private spend(started: number): ScheduleWorld | null {
        const took = (typeof performance !== "undefined" ? performance.now() : Date.now()) - started;
        this.spentMs += took;
        this.longestMs = Math.max(this.longestMs, took);
        return this.world;
    }

    /** Everything left, now. */
    run(): ScheduleWorld {
        for (;;) {
            const world = this.step(Infinity);
            if (world) return world;
        }
    }
}

export {swimPaceLength, swimSpeedOf};

const FLOCKING = new Set(["flock", "school", "swarm"]);

/**
 * Where a flyer lands to perch: its own kinds first (a seabird's rocks, ledges and posts, never a branch). One with no
 * perch of its own: a flyer anywhere; a bird that walks first a post or a rock top (a hen on the fence), never a branch
 * (lane MA3: a mute swan landed 6 m up in a conifer).
 */
function perchTags(profile: ArkBehaviourProfile): AttachTag[] {
    const tags: AttachTag[] = [];
    if (profile.interactions.includes("perch_branch")) tags.push("branch");
    if (profile.interactions.includes("perch_rock")) tags.push("rock_top", "post");
    if (profile.interactions.includes("cliff_ledge")) tags.push("cliff_ledge");
    return tags.length ? tags : profile.move === "fly" ? ["branch", "post", "rock_top", "cliff_ledge"] : ["post", "rock_top"];
}
const flies = (profile: ArkBehaviourProfile) => profile.move === "fly" || profile.moves.includes("fly");
const climbs = (profile: ArkBehaviourProfile) => profile.move === "climb" || profile.moves.includes("climb");
/**
 * PERCH: a nest up a tree is a flyer's or a climber's. One that neither flies nor climbs (a hedgehog: roost "nest", move
 * "walk") nests on the ground, in cover: given a branch it slept 17 m up a town lime, on a limb it never reaches.
 */
export function groundNest(profile: ArkBehaviourProfile, tags: AttachTag[]): AttachTag[] {
    return profile.roost === "nest" && !flies(profile) && !climbs(profile) ? tags.filter((tag) => tag !== "branch") : tags;
}
const swims = (profile: ArkBehaviourProfile) => profile.move === "swim" || profile.moves.includes("swim");
const walks = (profile: ArkBehaviourProfile) => profile.move === "walk" || profile.moves.includes("walk") || profile.moves.includes("hop");

/** Lives in the water: a swimmer, or a seabed walker (crabs, lobsters, stars) whose ground is the sea floor. */
export function aquatic(profile: ArkBehaviourProfile): boolean {
    return profile.move === "swim" || profile.seabed;
}

/** Walks on land and swims (ducks, otters, frogs, crocodiles, penguins, turtles, seals): it crosses at the water's edges. */
export function amphibious(profile: ArkBehaviourProfile): boolean {
    return swims(profile) && (walks(profile) || profile.move !== "swim") && !profile.seabed;
}

/** A swimmer that floats on the surface (a duck, a swan) rather than swimming down in the water. */
export function floats(profile: ArkBehaviourProfile): boolean {
    return profile.move === "swim" ? profile.moves.includes("fly") && !profile.breathes : profile.roost === "water";
}


/** How far it can go in one slot at its own pace (ground, water; a flyer at its cruise). */
export function reachOf(profile: ArkBehaviourProfile, animal: ScheduleAnimal): number {
    // (MA1: a bird or a bat at L2's cruise for its size, `airPaces`: it used to be four times its free pace, which a rig's
    // walk clip capped. A flying insect keeps that reach: its everyday range stays by its plants, its flights' own pace is
    // its true one all the same.)
    if (profile.move === "fly") {
        const paces = airPaces(profile, animal.length);
        if (paces.kind !== "insect") return paces.cruise * SLOT_SECONDS * 0.75;
    }
    if (profile.creep) return profile.creep * SLOT_SECONDS * 0.75;
    const flyer = profile.move === "fly";
    // (On foot at its walk's pace; in the air and the water at its own: the walk clip governs only walking.)
    if (profile.move === "swim") return swimSpeedOf(profile, animal.length) * SLOT_SECONDS * 0.75;
    return (flyer ? freeBodyLengthsPerSecond(profile) : groundLengthsPerSecond(profile)) * Math.max(animal.length, 0.05) * (flyer ? 4 : 1) * SLOT_SECONDS * 0.75;
}

/**
 * A flyer's air paces at its length (MA1, `locomotion/flight.ts` airPacesOf): L2's cruise for its size and family, its
 * take-off and landing accelerations (at most half a g), its climb and glide-in angles, and whether it runs to take off
 * or skis in on the water. Pure; remembered by species and length.
 */
export function airPaces(profile: Pick<ArkBehaviourProfile, "slug">, length: number): AirPaces {
    const L = Math.max(length, 0.02);
    const key = `${profile.slug}#${L.toFixed(3)}`;
    let paces = AIR_PACES.get(key);
    if (!paces) {
        // (A species with no styles row: a continuous flapper's numbers for its size.)
        const spec = flightSpec(profile.slug, L) ?? flightSpecOf({style: "continuous", kind: "bird", factor: 1, insectHz: null, stoops: false}, L)!;
        paces = airPacesOf(spec, takeoffClass(profile.slug));
        // (Lane TURKEY: a burst flyer climbs steeply off the ground, up into its roost tree (`burst-flyers.ts`): its kind's
        // build, a farm's as much as a wild one's; its ways with it, the flush and the short flights, are the wild one's.)
        const burst = BURST_FLYERS[profile.slug];
        if (burst) paces = {...paces, climb: (burst.climbDeg * Math.PI) / 180, descent: (burst.descentDeg * Math.PI) / 180};
        AIR_PACES.set(key, paces);
    }
    return paces;
}
const AIR_PACES = new Map<string, AirPaces>();

/**
 * The distance (m) a flight loses to its take-off and landing against flying all of it at its cruise: its run, its
 * speeding up and its slowing down, and its ski. A flight is worth taking (averaging at least 0.6 of its cruise) once it
 * is half again as long as this.
 */
export function flightLoss(paces: AirPaces, run: number, ski: number): number {
    const V = paces.cruise;
    const lo = Math.min(run, V);
    const td = Math.min(ski, V);
    const time = lo / paces.runAccel + (V - lo) / paces.accel + (V - td) / paces.brake + td / paces.brake;
    const covered = (lo * lo) / (2 * paces.runAccel) + (V * V - lo * lo) / (2 * paces.accel) + V * V / (2 * paces.brake);
    return Math.max(V * time - covered, 0);
}
export const FLIGHT_WORTH = 1.5;
/** The shortest flight worth its take-off and its landing (m): FLIGHT_WORTH times what they lose (`flyAwaySpot`). */
function flightWorth(profile: ArkBehaviourProfile, animal: ScheduleAnimal): number {
    const paces = airPaces(profile, animal.length);
    return FLIGHT_WORTH * flightLoss(paces, paces.runGround, 0);
}

/**
 * Its home range's radius: by how it moves and its size; never more than half what it can cover in a slot (so
 * every trip in it is done in its time at its own pace), nor more than its `range` (a predator near prey).
 */
/**
 * Its range cap as its goals read it (`spaceHomes`). A bird that swims first, a duck, a goose, a swan, a coot, never under
 * ROOM_LEAST m or three of its lengths (lane MA3 water 2: where a predator's ground left no clear home both ranges shrank
 * to half a metre, a group's leader's was halved again, and a duck flock's every goal was inside 0.25 m: it never moved).
 * The spacing keeps its own; only the floater's goals get room. Anything else keeps its own (given room, a bat roosted
 * in a crown, a monitor lizard and a ribbon worm walked into the rocks).
 */
const ROOM_LEAST = 1.5;
export function rangeCap(profile: Pick<ArkBehaviourProfile, "move" | "moves" | "breathes">, animal: Pick<ScheduleAnimal, "range" | "length">): number {
    if (animal.range === null || animal.range === undefined) return Infinity;
    // (A bird that swims first: not an otter, whose water roost makes it a floater elsewhere; given room it ran into the
    // rocks of the bigger island's cliffs.)
    const floater = profile.move === "swim" && profile.moves.includes("fly") && !profile.breathes;
    return floater ? Math.max(animal.range, ROOM_LEAST, animal.length * 3) : animal.range;
}

export function homeRadius(profile: ArkBehaviourProfile, animal: ScheduleAnimal): number {
    const flyer = profile.move === "fly";
    const base = flyer ? 18 : profile.move === "swim" ? 14 : 6;
    const wanted = Math.min(Math.max(base + animal.length * 5, 3), flyer ? 40 : 26);
    // A range cap (`spaceHomes`) is the whole reach, water and roost included: its everyday range is two thirds of it.
    // (ARK-CONTACT: a creeper on the bed, a sea star, an urchin, keeps to the few centimetres it creeps in a slot.)
    const creeps = profile.move === "sessile" || (profile.move === "crawl" && profile.seabed);
    return Math.max(Math.min(wanted, reachOf(profile, animal) / 2, rangeCap(profile, animal) / 1.5), creeps ? 0.02 : 0.4);
}

function spotOf(point: AttachPoint): Spot {
    return {x: point.x, y: point.y, z: point.z, nx: point.nx, ny: point.ny, nz: point.nz, point: point.id};
}

/**
 * The water's surface over a point (Part C: the world's own, `ArkWorldSampler.waterSurface`: the bigger wild island's
 * lake and river stand above the sea at their own level). Absent, as on today's island and the town: 0, the sea's,
 * where all their water's surface is; so every test below reads exactly as it did there.
 */
const surfaceY = (world: ScheduleWorld, x: number, z: number) => waterSurfaceOf(world.sampler, x, z);
/** What stands there: the ground, or the water's surface over it. */
const topAt = (world: ScheduleWorld, x: number, z: number) => topOf(world.sampler, x, z);

function groundSpot(world: ScheduleWorld, x: number, z: number): Spot {
    return {x, y: topAt(world, x, z), z, nx: 0, ny: 1, nz: 0, point: null};
}

/**
 * The water's surface where the schedule puts something on it (graphics batch 6, `water-level.ts`): the lake's and the
 * river's fixed level, the sea's mean (0; the scene's depth bands follow the tide). Read when a trip is planned, not
 * every frame (it samples the ground). Where the world has its own surface (`ArkWorldSampler.waterSurface`: the bigger
 * island, the town), that one, the surface `topAt` and `raised` read (lane MA3 water 2: on v2 the two disagreed where
 * the upper river's falls run into the lake, 8.8 m against the lake's 6 a metre off, and a goose's swims there were
 * "raised" and flown, a 1 to 10 m hop at a fifth of its cruise). Never under the ground: where no water was found, a
 * floater's water roost was the sea's 0 on dry land, and a mottled duck slept 1.7 m under its grass.
 */
const surfaceAt = (world: ScheduleWorld, x: number, z: number) => Math.max(world.sampler.waterSurface ? surfaceY(world, x, z) : waterLevelAt(x, z, 0), world.sampler.heightAt(x, z));

const raised = (world: ScheduleWorld, p: Spot) => p.y > topAt(world, p.x, p.z) + 0.4;
const wet = (world: ScheduleWorld, p: {x: number; z: number}) => world.sampler.heightAt(p.x, p.z) < surfaceY(world, p.x, p.z);

/**
 * A body this long (m) or longer is too heavy for a limb that only half suits it (lane MA3: a perch's size against the
 * body's mass, which grows as the length cubed: at 0.6 m a bird is 1-2 kg, a swan's 1.5 m is 10 kg). On a branch it
 * takes only a limb that suits its whole length, never one in a crown.
 */
export const HEAVY_PERCH_LENGTH = 0.6;
/** Whether a place suits a body this long: its size range (half again for a light body on a branch; none in a crown). */
export function perchSuits(point: Pick<AttachPoint, "size" | "hidden" | "tag">, length: number): boolean {
    if (length < point.size[0] * 0.5) return false;
    const branch = point.tag === "branch" || point.tag === "canopy_hang";
    if (branch && length >= HEAVY_PERCH_LENGTH) return !point.hidden && length <= point.size[1];
    return length <= point.size[1] * (point.hidden ? 1.05 : 1.5);
}

/** Near the old volcano's rim (v2's wild island, `islands/wild/crater.ts`): within RIM_REACH m of its crest either side. */
const RIM_REACH = 20;
function onCraterRim(world: ScheduleWorld, centre: {x: number; z: number}): boolean {
    // (The wild island's own frame: the town's sampler is centred across the strait.)
    const middle = world.sampler.centre;
    if (!arkWildWorld() || (middle && (middle.x !== 0 || middle.z !== 0))) return false;
    return Math.abs(craterAt(centre.x, centre.z).rim) < RIM_REACH;
}
/**
 * A flyer cramped on the rim: its range (squeezed by its neighbours on the crest, `spaceHomes`) is shorter than a flight
 * worth its take-off. Its perches there are a rock top or a ledge a few metres from where it stands, and it hopped between
 * them and its patch of ground all day: a bald eagle's 12 m at a third of its cruise, the pair on the same two spots
 * (decision 379). It stays on its patch instead and flies only to fly or soar.
 */
function rimCramped(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, centre: {x: number; z: number}): boolean {
    return profile.move === "fly" && onCraterRim(world, centre) && rangeCap(profile, animal) < flightWorth(profile, animal);
}
/** The places a flyer goes up to perch on. */
const PERCH_PLACES: ReadonlySet<ArkInteraction> = new Set<ArkInteraction>(["perch_branch", "perch_rock", "cliff_ledge"]);

/**
 * A seeded attach point of these tags within reach of a centre (and suiting its size), or null. A penned one (`keep`):
 * only a place over its pen (lane SEAT, 2026-11-27: a children's farm peafowl roosted on a lime's limb 2.75 m past its
 * rails; its bound held it inside the pen at the limb's height, 6.8 m up over nothing).
 */
function placeNear(world: ScheduleWorld, centre: {x: number; z: number}, length: number, tags: AttachTag[], radius: number, roll: number, climber = false, keep: KeepBox | null = null): AttachPoint | null {
    for (const tag of tags) {
        // (3.3 fix (wall): an eave's two places, the roof's for a flyer, the wall's face under it for a climber: `wallPlaceSuits`.)
        const near = world.sampler.attachPoints(tag, {x: centre.x, z: centre.z, r: radius}).filter((p) => wallPlaceSuits(p, climber) && (!keep || inKeep(keep, p.x, p.z)));
        // (A place inside a tree's crown, on the bigger wild island: no body larger than its own small size; a heavy body
        // only on a limb that suits all of it: `perchSuits`.)
        const fits = near.filter((p) => perchSuits(p, length));
        // (Grounding, L3: never a tree perch that does not suit it, a pelican on a twig or a crane in a crown hidden in the
        // leaves; another goal instead.)
        const list = fits.length ? fits : near.filter((p) => p.tag !== "branch" && p.tag !== "canopy_hang");
        if (list.length) {
            // Nearer places a little more likely: by distance (then id), a seeded pick weighted to the front (each animal
            // its own). The pick is the k-th in that order, found without sorting the whole list (`kthNearest`).
            return kthNearest(list, centre, Math.floor(roll ** 1.4 * list.length));
        }
    }
    return null;
}

/**
 * Lane CLIMB: a wall dweller's place on a wall near a centre (a house's face, a lamp-lit wall, a rock's sheer face), or
 * null: the first of these tags with a steep place within `radius` (a climber's: `wallPlaceSuits`), a seeded pick
 * weighted to the nearest. Its heading there is up the wall or down it head first, seeded (`along`): a gecko waits
 * either way round.
 */
function wallPlaceNear(world: ScheduleWorld, centre: {x: number; z: number}, length: number, tags: AttachTag[], radius: number, random: () => number, keep: KeepBox | null): Spot | null {
    for (const tag of tags) {
        const list = world.sampler.attachPoints(tag, {x: centre.x, z: centre.z, r: radius}).filter((p) => Math.abs(p.ny) < STEEP_NY && wallPlaceSuits(p, true) && perchSuits(p, length) && (!keep || inKeep(keep, p.x, p.z)));
        if (!list.length) continue;
        const point = kthNearest(list, centre, Math.floor(random() ** 1.4 * list.length));
        return {...spotOf(point), along: [0, random() < 0.35 ? -1 : 1, 0]};
    }
    return null;
}

/**
 * The k-th of these points by distance from a centre, then by id: what sorting them all and taking the k-th gives (the
 * same distances, `Math.hypot`, and the same tie-break), by selection in linear time. (2026-11-11: a cold schedule's
 * goal searches sorted every leaf in a canopy's 40 m, the main cost of the runtime's resting query at 9,420 animals.)
 */
export function kthNearest<T extends {x: number; z: number; id: string}>(list: readonly T[], centre: {x: number; z: number}, k: number): T {
    const n = list.length;
    const d = new Float64Array(n);
    const order = new Array<number>(n);
    for (let i = 0; i < n; i++) {
        d[i] = Math.hypot(list[i].x - centre.x, list[i].z - centre.z);
        order[i] = i;
    }
    const before = (a: number, b: number) => d[a] - d[b] || list[a].id.localeCompare(list[b].id);
    let lo = 0;
    let hi = n - 1;
    const want = Math.min(Math.max(k, 0), n - 1);
    while (lo < hi) {
        // Median of three as the pivot, then a three-way split round it.
        const mid = (lo + hi) >> 1;
        const a = order[lo];
        const b = order[mid];
        const c = order[hi];
        const pivot = before(a, b) < 0 ? (before(b, c) < 0 ? b : before(a, c) < 0 ? c : a) : before(a, c) < 0 ? a : before(b, c) < 0 ? c : b;
        let lt = lo;
        let gt = hi;
        let i = lo;
        while (i <= gt) {
            const cmp = before(order[i], pivot);
            if (cmp < 0) {
                const t = order[lt];
                order[lt] = order[i];
                order[i] = t;
                lt++;
                i++;
            } else if (cmp > 0) {
                const t = order[gt];
                order[gt] = order[i];
                order[i] = t;
                gt--;
            } else i++;
        }
        if (want < lt) hi = lt - 1;
        else if (want > gt) lo = gt + 1;
        else return list[order[want]];
    }
    return list[order[want]];
}

/** How steep it walks: a mountain animal takes the slopes. */
export function maxSlopeOf(animal: ScheduleAnimal): number {
    return animal.zone === "mountains" ? MOUNTAIN_SLOPE : MAX_SLOPE;
}

/**
 * How wide it is, for its paths (collisions, motion pass L5): half its drawn width (`collide/bodies.ts`, its model's
 * own shape at its length and its sex's scale). Its paths keep this far from every fence, trunk, rock and wall.
 */
const bodies = new WeakMap<ScheduleAnimal, {radius: number; reach: number}>();
function bodyOf(animal: ScheduleAnimal, slug: string): {radius: number; reach: number} {
    let b = bodies.get(animal);
    if (!b) {
        const shape = bodyShape(slug, Math.max(animal.length, 0.05) * sexLook(animal.id, slug).scale);
        bodies.set(animal, (b = {radius: shape.radius, reach: shape.radius + shape.half}));
    }
    return b;
}
export function bodyRadiusOf(animal: ScheduleAnimal, slug: string): number {
    return bodyOf(animal, slug).radius;
}
/** How far its body reaches from its middle whichever way it turns (its capsule's half length): where it stands and turns. */
export function bodyReachOf(animal: ScheduleAnimal, slug: string): number {
    return bodyOf(animal, slug).reach;
}

/**
 * Where a climb up to a raised spot starts (collisions): the nearest ground round it its body fits at whose straight
 * climb to the spot crosses nothing but what it climbs (the spot's own tree or rock: `collide/attach.ts` hostOf),
 * searched outwards; else the nearest walkable ground. The same for the walk check and the trip.
 */
export function climbFoot(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, p: Spot): Spot | null {
    const bodyR = bodyRadiusOf(animal, profile.slug);
    const host = hostOf(p.point);
    const own = (c: Collider) => ofHost(c, host) || colliderDistance(c, p.x, p.z) < 0.4;
    for (let ring = 1; ring <= 8; ring++) {
        const d = 0.25 + ring * 0.4;
        for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            const x = p.x + Math.sin(a) * d;
            const z = p.z + Math.cos(a) * d;
            if (world.nav.fits(x, z, bodyR, maxSlopeOf(animal)) && wadeable(world, profile, x, z) && world.nav.runClear({x, z}, p, bodyR * 0.5, own)) return groundSpot(world, x, z);
        }
    }
    const at = world.nav.nearest(p.x, p.z, "walk", 0.5, 3, maxSlopeOf(animal), bodyR);
    return at ? groundSpot(world, at.x, at.z) : null;
}

/**
 * A clinger's crawl from the ground to the ground round whatever solid stands on its straight line (SPECIES-ANIM-B2,
 * 2026-11-24): the shortest way through a ring of points round each solid thing near the line (just past its reach, on
 * ground its body fits at), joined only where a straight run is clear. The corners in order, ends included; null when
 * there is no way round. It stays a crawl (a climber keeps to its slope), only never through a rock: a common wall
 * gecko's 22 m forage ran 0.52 m into a boulder, rock:decor1205. (Walking it on the ground instead ran it down the
 * slope as a walker, cliffs 33 to 78, and the nav had no way round there.)
 */
const CRAWL_RING = 12;
const CRAWL_REACH_MAX = 12;
// (The same crawl is asked for again and again, a forager going between the same spots all day: kept per collider set
// and ground (neither changes once built), at most CRAWL_KEPT a world before it starts over.)
const CRAWL_KEPT = 4096;
const crawlKept = new WeakMap<ColliderSet, WeakMap<object, Map<string, ReadonlyArray<{x: number; z: number}> | null>>>();
export function crawlRound(world: ScheduleWorld, from: Spot, to: Spot, bodyR: number): ReadonlyArray<{x: number; z: number}> | null {
    const solid = world.nav.colliders;
    if (!solid) return null;
    let bySampler = crawlKept.get(solid);
    if (!bySampler) crawlKept.set(solid, (bySampler = new WeakMap()));
    let kept = bySampler.get(world.sampler);
    if (!kept) bySampler.set(world.sampler, (kept = new Map()));
    const key = `${from.x},${from.z},${to.x},${to.z},${bodyR}`;
    const hit = kept.get(key);
    if (hit !== undefined) return hit;
    // (A search begun in slices, `inSlices`, is taken up where it was left, whoever asks next.)
    let begun = crawlBegun.get(kept);
    if (!begun) crawlBegun.set(kept, (begun = new Map()));
    const job = begun.get(key) ?? crawlSearch(world, solid, from, to, bodyR);
    // (Its share from here, so a trip's own work before it cannot leave it a step a frame.)
    const until = sliceMs === Infinity ? Infinity : performance.now() + sliceMs;
    for (;;) {
        const next = job.next();
        if (next.done) {
            begun.delete(key);
            if (kept.size >= CRAWL_KEPT) kept.clear();
            kept.set(key, next.value);
            return next.value;
        }
        if (until !== Infinity && performance.now() >= until) {
            begun.set(key, job);
            throw SLICE_SPENT;
        }
    }
}

/**
 * ARK-SMOOTH: a clinger's crawl search can take hundreds of milliseconds in a crowd of rocks (a cat flea's: 450 ms), one
 * frozen frame. Work that can wait (the resting rotation's answers) is run here with a time limit: a search that runs
 * over is put by and the work gives up, to be run again in a later frame, going on where it left off. The same answers,
 * only later: nothing else is remembered half done (`remember` keeps a value only once it is made).
 */
let sliceMs = Infinity;
const SLICE_SPENT = Symbol("ark-slice-spent");
const crawlBegun = new WeakMap<Map<string, ReadonlyArray<{x: number; z: number}> | null>, Map<string, Generator<void, Array<{x: number; z: number}> | null>>>();
/** `work`, each long search in it given `ms`: its value, or undefined if a long search in it is not done yet (run it again later). */
export function inSlices<T>(ms: number, work: () => T): T | undefined {
    const outer = sliceMs;
    sliceMs = ms;
    try {
        return work();
    } catch (error) {
        if (error === SLICE_SPENT) return undefined;
        throw error;
    } finally {
        sliceMs = outer;
    }
}

/** The search itself; it yields between its steps (ring points, runs checked) so it can be left and taken up again. */
function* crawlSearch(world: ScheduleWorld, solid: ColliderSet, from: Spot, to: Spot, bodyR: number): Generator<void, Array<{x: number; z: number}> | null> {
    const flat = Math.hypot(to.x - from.x, to.z - from.z);
    const near = solid.near((from.x + to.x) / 2, (from.z + to.z) / 2, flat / 2 + CRAWL_REACH_MAX, []).filter((c) => c.reach <= CRAWL_REACH_MAX);
    const nodes: Array<{x: number; z: number}> = [{x: from.x, z: from.z}, {x: to.x, z: to.z}];
    for (const c of near) {
        const r = c.reach + bodyR + 0.3;
        for (let k = 0; k < CRAWL_RING; k++) {
            const a = (k / CRAWL_RING) * Math.PI * 2;
            const x = c.cx + Math.sin(a) * r;
            const z = c.cz + Math.cos(a) * r;
            if (!solid.blocked(x, z, bodyR) && world.sampler.heightAt(x, z) > 0) nodes.push({x, z});
        }
        yield;
    }
    // (A* over the runs between them, each run's clearance checked only when it is the next one taken (a lazy edge),
    // never for the hundreds of runs a search never reaches: the same shortest way as checking every one first. The
    // straight distance to the end is the estimate; ties go to the earlier-reached corner, then the lower index.)
    const n = nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    // (Each corner's straight distance to the end worked out once, not at every run to it.)
    const leftOf = new Float64Array(n);
    for (let i = 0; i < n; i++) leftOf[i] = Math.hypot(nodes[1].x - nodes[i].x, nodes[1].z - nodes[i].z);
    const left = (i: number) => leftOf[i];
    // (A binary heap of candidate runs u -> v: key f = g + left(v), then the order u was reached, then v.)
    const hf: number[] = [];
    const hg: number[] = [];
    const ho: number[] = [];
    const hu: number[] = [];
    const hv: number[] = [];
    const less = (a: number, b: number) => hf[a] < hf[b] || (hf[a] === hf[b] && (ho[a] < ho[b] || (ho[a] === ho[b] && hv[a] < hv[b])));
    // (PERF audit 12-04: swapped through locals, not array destructuring: that made five arrays a swap.)
    const swap = (a: number, b: number) => {
        let t = hf[a];
        hf[a] = hf[b];
        hf[b] = t;
        t = hg[a];
        hg[a] = hg[b];
        hg[b] = t;
        t = ho[a];
        ho[a] = ho[b];
        ho[b] = t;
        t = hu[a];
        hu[a] = hu[b];
        hu[b] = t;
        t = hv[a];
        hv[a] = hv[b];
        hv[b] = t;
    };
    const push = (f: number, g: number, o: number, u: number, v: number) => {
        let i = hf.length;
        hf.push(f), hg.push(g), ho.push(o), hu.push(u), hv.push(v);
        while (i > 0) {
            const up = (i - 1) >> 1;
            if (!less(i, up)) break;
            swap(i, up);
            i = up;
        }
    };
    const pop = () => {
        const last = hf.length - 1;
        swap(0, last);
        const out = {g: hg.pop()!, u: hu.pop()!, v: hv.pop()!};
        hf.pop(), ho.pop();
        let i = 0;
        for (;;) {
            const l = 2 * i + 1;
            const r = l + 1;
            let m = i;
            if (l < hf.length && less(l, m)) m = l;
            if (r < hf.length && less(r, m)) m = r;
            if (m === i) break;
            swap(i, m);
            i = m;
        }
        return out;
    };
    let order = 0;
    const settle = (u: number, g: number, from: number) => {
        done[u] = 1;
        dist[u] = g;
        prev[u] = from;
        const o = order++;
        for (let v = 0; v < n; v++) {
            if (done[v]) continue;
            const d = g + Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
            push(d + left(v), d, o, u, v);
        }
    };
    settle(0, 0, -1);
    while (hf.length && !done[1]) {
        const {g, u, v} = pop();
        if (done[v]) continue;
        if (!solid.segmentClear(nodes[u].x, nodes[u].z, nodes[v].x, nodes[v].z, bodyR)) {
            yield;
            continue;
        }
        settle(v, g, u);
        yield;
    }
    if (!done[1]) return null;
    const way: Array<{x: number; z: number}> = [];
    for (let i = 1; i >= 0; i = prev[i]) way.unshift(nodes[i]);
    return way;
}

/**
 * A perch up on a surface (a rock's top, a branch, a ledge) its body fits on (collisions): nothing solid but what it is on
 * (its rock and the rocks touching it, its tree) within its reach there. A crocodile on a small rock top beside a taller
 * rock does not; it rests at the rock's foot instead.
 */
function perchFits(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, spot: Spot): boolean {
    const solid = world.nav.colliders;
    if (!solid || !raised(world, spot)) return true;
    const surface = surfaceOf(spot);
    if (!surface) return true;
    const reach = bodyReachOf(animal, profile.slug);
    const height = Math.max(animal.length * 0.5, 0.1);
    // (Up in a tree, the trunks are its tree's: only rocks, walls and fences round a perch count.)
    for (const c of solid.near(spot.x, spot.z, reach + 0.01)) {
        if (c.soft || c.kind === "trunk" || c.y1 - 0.02 <= spot.y || c.y0 >= spot.y + height) continue;
        if ((c.kind === "rock" && ofHost(c, surface.host)) || colliderDistance(c, surface.x, surface.z) < (surface.r ?? 0.15)) continue;
        if (reach - colliderDistance(c, spot.x, spot.z) > Math.max(reach * 0.25, 0.03)) return false;
    }
    return true;
}

/**
 * A goal on the ground it fits at (collisions): a spot whose body would stand in a trunk, a rock, a fence or a wall (a
 * patch of grass by a barn, the shade spot of one tree in another's trunk, a wander spot by a log) moves to the nearest
 * point its body fits at whichever way it turns there (its reach), walkable, within 4 m (searched outwards, the same for
 * every caller). A spot on a surface (a branch, a rock's face, a burrow's mouth) or off the ground (raised, in the
 * water) stays where it is.
 */
function clearOfSolid(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, spot: Spot, still = false, avoid: ReadonlyArray<{x: number; z: number; reach: number}> = []): Spot {
    const nav = world.nav;
    if (!nav.colliders || onSurface(spot.point) || raised(world, spot) || wet(world, spot)) return spot;
    // (Where it lies still, a roost: its width; where it turns, its reach.)
    const r = still ? bodyRadiusOf(animal, profile.slug) : bodyReachOf(animal, profile.slug);
    const slope = maxSlopeOf(animal);
    // (Clear of everything solid, and not on a cliff's face.)
    const keep = animal.keep ?? null;
    // (A goal on its way: off its enclosure-mates' beds by both their reaches, `ScheduleAnimal.mates`.)
    // (Its own roost, when it has no bed handed out: off the beds handed out to the others, a babirusa's den spot by the
    // shed on a fallow deer's bed. Those only: theirs are known without asking their roosts.)
    const own0 = still ? (animal.bed ? null : handedBeds(animal)) : matesBeds(world, animal);
    // (And, a herd's member, off its leader and its herd-mates where they are then: `herdAvoid`.)
    const beds = avoid.length ? [...(own0 ?? []), ...avoid] : own0;
    const own = beds ? bodyReachOf(animal, profile.slug) : 0;
    const offBeds = (x: number, z: number) => !beds || beds.every((b) => Math.hypot(x - b.x, z - b.z) >= own + b.reach);
    if (nav.fits(spot.x, spot.z, r, slope) && (!keep || inKeep(keep, spot.x, spot.z)) && offBeds(spot.x, spot.z)) return spot;
    // (Rings 0.35 m apart, out to 4.2 m, at most 16 points each: the first that fits, in ring order, is the spot; each
    // animal starts its rings at its own bearing and its own offset out, so a group nudged off one trunk or one fence
    // does not line up in a row along it.)
    const seed = hashString(`${animal.id}#clear`);
    const turn = ((seed % 1000) / 1000) * Math.PI * 2;
    const out = ((Math.floor(seed / 1000) % 1000) / 1000) * 0.3;
    // (Lane ELEPHANTS: with others to keep off, out to 8.4 m; none off them all, the one that fits furthest into the
    // clear of them. An elephant's goal in a forest paddock's corner found no ring point fitting both and kept its spot,
    // on another elephant.)
    const rings = beds ? 24 : 12;
    let best: {x: number; z: number; clear: number} | null = null;
    for (let ring = 1; ring <= rings; ring++) {
        const d = ring * 0.35 + out;
        const n = Math.min(Math.max(8, Math.round((Math.PI * 2 * d) / 0.35)), 16);
        for (let k = 0; k < n; k++) {
            const a = turn + (k / n) * Math.PI * 2;
            const x = spot.x + Math.cos(a) * d;
            const z = spot.z + Math.sin(a) * d;
            // (The cheap checks first, the same answer: a point no clearer of the others than the best so far, or outside its
            // keep box, is never asked whether its body fits there. The fit's ground and collider look-ups were most of the
            // safari close-up's schedule time with the rings out to 8.4 m.)
            let clear = 0;
            if (beds) {
                clear = Infinity;
                for (const b of beds) clear = Math.min(clear, Math.hypot(x - b.x, z - b.z) - own - b.reach);
            }
            if (clear < 0 && best && clear <= best.clear) continue;
            // (Penned: inside its keep box, never in the strip behind a trough by the rails.)
            if (keep && !inKeep(keep, x, z)) continue;
            if (!nav.fits(x, z, r, slope)) continue;
            // (The way it came in, from the spot: never past a fence to its far side.)
            if (!nav.runClear({x: spot.x, z: spot.z}, {x, z}, 0.01)) continue;
            if (clear >= 0) return {...spot, x, y: topAt(world, x, z), z};
            best = {x, z, clear};
        }
    }
    if (best && beds && best.clear > Math.min(...beds.map((b) => Math.hypot(spot.x - b.x, spot.z - b.z) - own - b.reach))) return {...spot, x: best.x, y: topAt(world, best.x, best.z), z: best.z};
    return spot;
}

const matesBedsMemo = new WeakMap<ScheduleWorld, WeakMap<ScheduleAnimal, Array<{x: number; z: number; reach: number}>>>();
/** Its enclosure-mates' beds (their roosts on the ground), each with its body's reach: null with none. */
function matesBeds(world: ScheduleWorld, animal: ScheduleAnimal): Array<{x: number; z: number; reach: number}> | null {
    if (!animal.mates) return null;
    let by = matesBedsMemo.get(world);
    if (!by) matesBedsMemo.set(world, (by = new WeakMap()));
    let beds = by.get(animal);
    if (!beds) {
        beds = [];
        for (const m of animal.mates()) {
            if (m.animal.id === animal.id || aquatic(m.profile)) continue;
            const roost = roostOf(world, m.profile, m.animal);
            if (raised(world, roost) || wet(world, roost)) continue;
            beds.push({x: roost.x, z: roost.z, reach: bodyReachOf(m.animal, m.profile.slug)});
        }
        by.set(animal, beds);
    }
    return beds.length ? beds : null;
}

/** The beds handed out to its enclosure-mates (`ScheduleAnimal.bed`), each with its body's reach: null with none. */
function handedBeds(animal: ScheduleAnimal): Array<{x: number; z: number; reach: number}> | null {
    if (!animal.mates) return null;
    const beds: Array<{x: number; z: number; reach: number}> = [];
    for (const m of animal.mates()) if (m.animal.id !== animal.id && m.animal.bed) beds.push({x: m.animal.bed.x, z: m.animal.bed.z, reach: bodyReachOf(m.animal, m.profile.slug)});
    return beds.length ? beds : null;
}

/** A point in the water near a spot, at the depth it swims at. */
function waterSpot(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, x: number, z: number, random: () => number): Spot {
    const water = world.nav.nearest(x, z, "swim", Math.max(animal.length * 0.6, 0.4)) ?? world.nav.nearest(x, z, "swim", 0.2, 20) ?? {x, z};
    const floor = world.sampler.heightAt(water.x, water.z);
    // (On the surface: the lake's and river's fixed level, the sea's mean: the scene's depth bands follow the tide.)
    const level = surfaceAt(world, water.x, water.z);
    // (Its depth under the surface: below the sea's 0 there, under the lake's or the river's own level on the bigger island.)
    const y = floats(profile) || (!aquatic(profile) && !profile.breathes) ? level : profile.seabed ? floor : Math.max(floor + animal.length * 0.6, Math.min(level - animal.length * 0.4 - random() * Math.max(surfaceY(world, water.x, water.z) - floor - animal.length, 0), level - 0.2));
    return {x: water.x, y: Math.min(y, level), z: water.z, nx: 0, ny: 1, nz: 0, point: null};
}

/**
 * A group member's own side of its group: a point on its own bearing from the group's middle, a little over half the
 * group's spread out (bearings a golden angle apart by rank, each turned a little by its id, the same every slot).
 */
function memberSide(centre: {x: number; z: number}, animal: ScheduleAnimal, rank: number, radius: number): {x: number; z: number} {
    const bearing = rank * 2.399963 + ((hashString(`${animal.id}#side`) % 1000) / 1000 - 0.5) * 0.5;
    return {x: centre.x + Math.sin(bearing) * radius * 0.55, z: centre.z + Math.cos(bearing) * radius * 0.55};
}

/** A point to go to within a range of a centre: walkable land (or water for a swimmer). */
function rangeSpot(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, centre: {x: number; z: number}, radius: number, random: () => number): Spot {
    let r = radius * Math.sqrt(random());
    let a = random() * Math.PI * 2;
    let x = centre.x + Math.cos(a) * r;
    let z = centre.z + Math.sin(a) * r;
    if (aquatic(profile)) return waterSpot(world, profile, animal, x, z, random);
    // Lane PENKEEP: a penned one's goal is drawn inside its keep box (again, up to 8 draws, for one past its rails; then
    // the box's nearest point). Put on the box's nearest point at once, every draw past the rails landed on its inset
    // line, and those by a trough on the one strip of it clear of the trough: horses on one point all day.
    const keep = animal.keep ?? null;
    if (keep) {
        for (let k = 0; k < 8 && !inKeep(keep, x, z); k++) {
            r = radius * Math.sqrt(random());
            a = random() * Math.PI * 2;
            x = centre.x + Math.cos(a) * r;
            z = centre.z + Math.sin(a) * r;
        }
        ({x, z} = intoKeep(keep, x, z));
    }
    const land = world.nav.nearest(x, z, "walk", 0.5, 12, maxSlopeOf(animal)) ?? centre;
    if (keep && !inKeep(keep, land.x, land.z)) {
        const kept = intoKeep(keep, land.x, land.z);
        return groundSpot(world, kept.x, kept.z);
    }
    return groundSpot(world, land.x, land.z);
}

/**
 * A flight's goal for its own sake (MA1, and the follow-up of decision 285): about FLY_AWAY_SECONDS of flight at its
 * cruise away (at least what its take-off and its landing lose, `flightLoss`, half again; at most FLY_AWAY_MOST), a
 * bird's or a bat's commute across the island and back, not a hop: at its true speed a hop is a second or two in the air,
 * and birds that flew only hops were hardly ever up. On open ground it can stand on (or the water, for a swimmer), within
 * its range's cap, clear of the predators that eat it; nearer when the island is not that wide that way; null when no
 * such spot is found in eight bearings.
 */
function flyAwaySpot(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, centre: {x: number; z: number}, radius: number, random: () => number, water = false): Spot | null {
    const paces = airPaces(profile, animal.length);
    // (A bird or a bat: a flying insect keeps to its plants, as its range does.)
    if (paces.kind === "insect") return null;
    const worth = flightWorth(profile, animal);
    // (ZOO-FIX: a kept flyer's across its flight room, and down inside it.)
    const room = animal.room ?? null;
    // (Lane TURKEY: a wild burst flyer no further than its kind's longest flight, a quarter mile: `burst-flyers.ts`.)
    const far = Math.min(Math.max(paces.cruise * FLY_AWAY_SECONDS, worth), FLY_AWAY_MOST, room ? room.reach * 1.6 : Infinity, burstFlyer(profile.slug, Boolean(animal.kept))?.most ?? Infinity);
    // (Never past its range's cap: a predator kept clear of its prey's ranges stays clear, `spaceHomes`. And never down by
    // a predator that eats it: clear of each threat's whole range and a safe distance more.)
    const outer = Math.min(far * 1.15, rangeCap(profile, animal));
    // (Nothing worth the flight inside its cap: a round instead (MA1's own rule), never a flight of a few metres that
    // never gets up to its cruise. Lane MA3 water 2: a black-necked swan on its river, its range capped at 13 m, flew 9
    // to 18 m at a quarter of its cruise.)
    if (outer < Math.max(radius, 3, worth)) return null;
    const safe = Math.max(SAFE_METRES, Math.min(animal.length * 6, SAFE_MOST));
    const clear = (x: number, z: number) => !(animal.threats ?? []).some((t) => Math.hypot(x - t.animal.home.x, z - t.animal.home.z) < (t.animal.range ?? rangeReach(t.profile, t.animal)) + Math.max(safe, Math.max(SAFE_METRES, Math.min(t.animal.length * 6, SAFE_MOST))));
    const a0 = random() * Math.PI * 2;
    const r0 = Math.min(far, outer) * (0.8 + 0.2 * random());
    for (const share of [1, 0.7, 0.45]) {
        const r = Math.max(r0 * share, radius);
        if (r < worth) continue;
        for (let k = 0; k < 8; k++) {
            const a = a0 + k * (Math.PI / 4);
            const x = centre.x + Math.cos(a) * r;
            const z = centre.z + Math.sin(a) * r;
            if (!water) {
                const land = world.nav.nearest(x, z, "walk", 0.5, 12, maxSlopeOf(animal));
                // (In the open: not under a tree's crown, where it could not come down through the canopy.)
                if (land && Math.hypot(land.x - centre.x, land.z - centre.z) >= r * 0.8 && !world.sampler.blocked(land.x, land.z, 2.2) && clear(land.x, land.z) && (!room || room.inside(land.x, land.z))) return groundSpot(world, land.x, land.z);
            }
            // (A swimmer, a puffin or a duck, comes down on the water there as well; a waterbird only there.)
            const wet = water || swims(profile) ? world.nav.nearest(x, z, "swim", 0.5, 12) : null;
            if (wet && Math.hypot(wet.x - centre.x, wet.z - centre.z) >= r * 0.8 && clear(wet.x, wet.z) && (!room || room.inside(wet.x, wet.z))) return {x: wet.x, y: surfaceAt(world, wet.x, wet.z), z: wet.z, nx: 0, ny: 1, nz: 0, point: null};
        }
    }
    return null;
}

/** Its roost: the same place every night (seeded by its id), from its profile's roost kind; a group's members by their leader's. */
/**
 * Its roost, as its body can sleep there (collisions): on the ground clear of anything solid and off a cliff's face
 * (`clearOfSolid`), up on a perch only one its body fits on (`perchFits`), else at the perch's foot. The same spot
 * for everyone who asks (the trip there, the stay, `restingAtRoost`), worked out once per world.
 */
let roosts = new WeakMap<ScheduleWorld, WeakMap<ScheduleAnimal, Spot>>();
export function roostOf(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal): Spot {
    let byAnimal = roosts.get(world);
    if (!byAnimal) roosts.set(world, (byAnimal = new WeakMap()));
    const known = forgotten.has(animal) ? undefined : byAnimal.get(animal);
    if (known) return known;
    let spot = rawRoostOf(world, profile, animal);
    // (SIG3: a huddle's leader on a raised place faces across its limb too, the way its group will.)
    const social = sleepStyle(profile.slug).social;
    if ((social === "huddle" || social === "pile") && spot.heading === undefined && spot.point && raised(world, spot)) {
        const heading = limbFacing(world, spot);
        if (heading !== undefined) spot = {...spot, heading};
    }
    if (world.nav.colliders && !aquatic(profile)) {
        if (!perchFits(world, profile, animal, spot)) {
            const foot = world.nav.nearest(spot.x, spot.z, "walk", 0.5, 3, maxSlopeOf(animal), bodyReachOf(animal, profile.slug));
            if (foot) spot = groundSpot(world, foot.x, foot.z);
        }
        spot = clearOfSolid(world, profile, animal, spot, true);
    }
    // A roost on the ground it could never walk to: off its own stretch of ground (the walk chain kept it where it was,
    // and its sleep, a stay, jumped it there), or further than it walks in a slot (`tooFarOnFoot`). A bed on its home
    // ground instead, the same every night, and the same for everyone who asks: the way there, its sleep, a night watch,
    // `restingAtRoost`, the props lane's den (decision 202: at its natural pace an alligator jumped 21 m into its sleep).
    // (A walker that swims too, a penguin, the same: its roost on land is one it climbs out to on its own ground, by an
    // edge on it. A roost in the water it swims to.) The bed is on dry land, as a den is (`denDry`: never in the sea, its
    // tide or its surf), unless it sleeps on the shore anyway.
    if (walksGoals(profile) && !flies(profile) && !raised(world, spot)) {
        const fits = (to: Spot) => !wet(world, to) && onItsGround(world, profile, animal, {doing: "sleep", to, mode: "ground", stay: []});
        if (!wet(world, spot) && (!fits(spot) || tooFarOnFoot(world, profile, animal, spot))) {
            const dry = (to: Spot) => profile.roost === "shore" || denDry(world, to.x, to.z);
            const bedFits = (to: Spot) => dry(to) && fits(to) && !tooFarOnFoot(world, profile, animal, to);
            // (The first of a few seeded spots round its home that fits, on dry land.)
            const random = rng(hashString(`${animal.id}#bed`));
            const onLand = {...profile, move: "walk" as const, seabed: false};
            const radius = Math.min(homeRadius(profile, animal), 2);
            let bed: Spot | null = null;
            // (Lane ark-sleep: the cover of its kind first, on the ground by it (a rock's foot, under a bush, a burrow), the
            // nearest few that fit; `sleep-sites.ts`.)
            // (Spread, never stacked: neighbours start at different ones of the nearest few, and each lies a seeded step of
            // one to two and a half body lengths off the point, on its own rng so the fallbacks below draw as before.)
            const near = sleepCoverOnGround(world, profile, animal, Math.min(Math.max(homeRadius(profile, animal) * 1.5, 8), BED_REACH)).slice(0, 8);
            const spread = rng(hashString(`${animal.id}#cover-bed`));
            const first = near.length ? Math.floor(spread() * Math.min(near.length, 4)) : 0;
            const angle = spread() * Math.PI * 2;
            const step = Math.max(animal.length, 0.2) * (1 + spread() * 1.5);
            for (let i = 0; i < near.length && !bed; i++) {
                const p = near[(first + i) % near.length];
                for (const off of [step, step * 0.5, 0]) {
                    let at = groundSpot(world, p.x + Math.cos(angle) * off, p.z + Math.sin(angle) * off);
                    if (world.nav.colliders) at = clearOfSolid(world, onLand, animal, at, true);
                    if (bedFits(at)) {
                        // (The place it lies by, named.)
                        bed = {...at, point: off === 0 && at.x === p.x && at.z === p.z ? p.id : at.point};
                        break;
                    }
                }
            }
            for (let k = 0; k < 8 && !bed; k++) {
                let at = rangeSpot(world, onLand, animal, animal.home, radius * (1 + k / 4), random);
                if (world.nav.colliders) at = clearOfSolid(world, onLand, animal, at, true);
                if (bedFits(at)) bed = at;
            }
            // (Else the nearest that fits on its home ground: its home itself, then rings out from it, half a metre apart,
            // to BED_REACH: a newt's home by the river's mouth gets a bed up the bank, never in the surf.)
            for (let ring = 0; ring * 0.5 <= BED_REACH && !bed; ring++) {
                const n = ring === 0 ? 1 : Math.min(Math.max(8, Math.round(Math.PI * 2 * ring)), 24);
                for (let k = 0; k < n && !bed; k++) {
                    const a = (k / n) * Math.PI * 2;
                    const x = animal.home.x + Math.cos(a) * ring * 0.5;
                    const z = animal.home.z + Math.sin(a) * ring * 0.5;
                    if (world.sampler.heightAt(x, z) < 0 || !dry({x, z} as Spot)) continue;
                    let at = groundSpot(world, x, z);
                    if (world.nav.colliders) at = clearOfSolid(world, onLand, animal, at, true);
                    if (bedFits(at)) bed = at;
                }
            }
            // (None: its roost as it was.)
            if (bed) spot = bed;
        }
    }
    byAnimal.set(animal, spot);
    return spot;
}

/** How far from its home a bed is looked for (m), when its roost is out of reach (`roostOf`). */
const BED_REACH = 16;

/**
 * Dry land for a bed, as a den's (`map/points.ts` inSurf, DEN_DRY, SURF_REACH): not in the water, and not on ground
 * lower than DEN_DRY within SURF_REACH of it, the sea's spring tide and its surf. Of any water here, not only the sea's
 * (the map tells the river's mouth from the sea its own way: five amphibians' beds by the mouth were in its surf), and
 * with a margin (a tenth of a metre up, a metre out, sampled every metre) for the walk grid's heights against the map's.
 */
function denDry(world: ScheduleWorld, x: number, z: number): boolean {
    const height = world.sampler.heightAt(x, z);
    if (height < 0) return false;
    if (height >= DEN_DRY + 0.1) return true;
    const reach = SURF_REACH + 1;
    for (let d = 1; d <= reach; d++) {
        for (let k = 0; k < 24; k++) if (world.sampler.heightAt(x + Math.cos((k / 24) * Math.PI * 2) * d, z + Math.sin((k / 24) * Math.PI * 2) * d) < 0) return false;
    }
    return true;
}

/** Lane SIG12: the birds that roost afloat on open water (`roost-afloat.json`, each with its own sentence). */
const ROOSTS_AFLOAT: ReadonlySet<string> = new Set(Object.keys((roostAfloat as {species: Record<string, unknown>}).species));
/** How far it looks for open water to sleep on (nav rings of 2 m: 120 m), and how deep that water is at least (m). */
const AFLOAT_RINGS = 60;
const AFLOAT_DEPTH = 0.6;
function afloatRoost(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal): Spot | null {
    const water = world.nav.nearest(animal.home.x, animal.home.z, "swim", AFLOAT_DEPTH, AFLOAT_RINGS);
    if (!water) return null;
    // (Its own place on that water: a seeded few metres out from the nearest point, on water still.)
    const random = rng(hashString(`${animal.id}#afloat`));
    const a = random() * Math.PI * 2;
    const d = 1 + random() * 5;
    const own = world.nav.nearest(water.x + Math.cos(a) * d, water.z + Math.sin(a) * d, "swim", AFLOAT_DEPTH, 3) ?? water;
    return {x: own.x, y: surfaceAt(world, own.x, own.z), z: own.z, nx: 0, ny: 1, nz: 0, point: null};
}

/** The way a huddle faces on its raised place: the sampler's point's own (across its limb), else across a map limb. */
function limbFacing(world: ScheduleWorld, spot: Spot): number | undefined {
    const at = spot.point ? RAISED_TAGS.map((tag) => world.sampler.attachPoints(tag, {x: spot.x, z: spot.z, r: 0.3}).find((p) => p.id === spot.point)).find(Boolean) : undefined;
    return at ? at.yaw : spot.along ? acrossLimb(spot.along) : undefined;
}

/** Facing across a limb whose way along is `along` (the side its seat is on: one way for every one of a huddle). */
function acrossLimb(along: [number, number, number]): number {
    return Math.atan2(along[0], along[2]) + Math.PI / 2;
}

/** How far round the leader's limb a row's members look for a neighbouring crown's limb (m). */
export const ROW_CROWN = 3.5;
/** How far its own tree's other limbs may be from the leader's (m): a big crown's (town trees: median 2.4, p90 6.7). */
export const ROW_TREE = 8;
/** A limb's tree: its id up to its last ':' or '#' (`town:tree:12:limb2`, `oak-a@3.1,4.2#7`). */
function treeOf(id: string): string {
    return id.slice(0, Math.max(id.lastIndexOf(":"), id.lastIndexOf("#")));
}
/**
 * A row member's own perch (resume18 item 2, coordinator 70 12-04): the limbs that suit its body no more than 2.5 m above
 * or below the leader's, its own tree's (within ROW_TREE) and a neighbouring crown's (within ROW_CROWN), nearest
 * first, ties by id, the leader's own left out; the rank-th of them, round again when there are fewer than the row (two
 * on one limb, never in the air). With none, the leader's own limb.
 */
export function rowPerch(world: ScheduleWorld, lead: AttachPoint, rank: number, length: number): AttachPoint {
    const tree = treeOf(lead.id);
    const limbs = world.sampler
        .attachPoints(lead.tag === "canopy_hang" ? "canopy_hang" : "branch", {x: lead.x, z: lead.z, r: ROW_TREE})
        .filter((p) => p.id !== lead.id && Math.abs(p.y - lead.y) <= 2.5 && perchSuits(p, length))
        .map((p) => ({p, own: treeOf(p.id) === tree, d: Math.hypot(p.x - lead.x, p.y - lead.y, p.z - lead.z)}))
        .filter((c) => c.own || c.d <= ROW_CROWN)
        .sort((a, b) => a.d - b.d || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0));
    return limbs.length ? limbs[(Math.max(rank, 1) - 1) % limbs.length].p : lead;
}

function rawRoostOf(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal): Spot {
    // (Lane ZOOSLEEP: a bed handed out with its enclosure's others is its own. Picked one by one from three shade points
    // by the shed, a mixed paddock's residents lay two on a point.)
    if (animal.bed) return {...groundSpot(world, animal.bed.x, animal.bed.z), heading: animal.bed.heading};
    // (Lane SIG12: a bird whose own text has it roosting afloat on open water, a black-headed gull, sleeps on the nearest
    // open water's surface, each a few body lengths from its colony's others, before its roof or its patch of grass.)
    const afloat = ROOSTS_AFLOAT.has(profile.slug) ? afloatRoost(world, profile, animal) : null;
    if (afloat) return afloat;
    const group = animal.group;
    // (A flock whose text has it sleeping together, huddled or in a row, roosts as a group too: `sleep.ts`.)
    const together = sleepStyle(profile.slug).social !== "apart";
    // (Its own place from the map, a hole or a branch, is where it sleeps alone; a member of a group that sleeps together
    // huddles or piles at its leader's instead (a roost's row or cluster keeps its own perches): five guinea pigs each in a hole of their own were metres apart, not huddled.)
    const huddles = sleepStyle(profile.slug).social === "huddle" || sleepStyle(profile.slug).social === "pile";
    if (animal.roost && !(group && huddles)) return animal.roost;
    if (group && (!FLOCKING.has(profile.social) || together)) {
        // The group sleeps together: round its leader's roost, each a little apart; huddled, piled or a young mammal
        // against the adult, touching (`sleepSpacing`); on a raised perch in a row along it or a bat's cluster.
        const lead = roostOf(world, group.profile, group.leader);
        if (lead.point && raised(world, lead) && together) {
            // (The point's id keeps the tag it was made with, not always the schedule's: a limb is a branch.)
            const at = RAISED_TAGS.map((tag) => world.sampler.attachPoints(tag, {x: lead.x, z: lead.z, r: 0.3}).find((p) => p.id === lead.point)).find(Boolean);
            // (A row on a limb, resume18 item 2: each member on its own drawn limb of the leader's crown, never an offset
            // from the leader's, which left a long row in the air past the limb's end: `rowPerch`.)
            if (sleepStyle(profile.slug).social === "row" && at && (at.tag === "branch" || at.tag === "canopy_hang")) {
                const own = rowPerch(world, at, group.rank, animal.length);
                return {...spotOf(own), heading: own.yaw};
            }
            const off = roostOffset(profile.slug, group.rank, Math.max(animal.length, group.leader.length), at?.yaw ?? 0);
            // (SIG3: a huddle faces the way its leader does, across the limb: arriving each from its own side, they sat facing
            // every way, five long-tailed macaques nose to tail in single file. Its seats stay where they were: put along a
            // map limb's own heading, lemurs past its end were drawn two on one spot.)
            if (off) return {...lead, x: lead.x + off.dx, y: lead.y + off.dy, z: lead.z + off.dz, ...(huddles ? {heading: at ? at.yaw : lead.heading} : {})};
        }
        if (!lead.point || !raised(world, lead)) {
            const angle = group.rank * 2.39996;
            const close = sleepSpacing(profile.slug, Boolean(animal.young));
            const d = Math.max(animal.length, group.leader.length) * (close < 1 ? (animal.young && !together ? 0.5 : 0.55 * Math.sqrt(group.rank)) : 0.9 + 0.35 * Math.sqrt(group.rank));
            const x = lead.x + Math.cos(angle) * d;
            const z = lead.z + Math.sin(angle) * d;
            if (wet(world, lead)) return {...waterSpot(world, profile, animal, x, z, () => 0.5)};
            const land = world.nav.nearest(x, z, "walk", 0.5, 4, maxSlopeOf(animal)) ?? lead;
            return groundSpot(world, land.x, land.z);
        }
    }
    const seed = rng(hashString(`${animal.id}#roost`))();
    // Lane CLIMB: a wall dweller sleeps on its wall (a gecko's crack under the eaves, behind a shutter), not on the ground.
    if (wallDweller(profile)) {
        const bed = wallPlaceNear(world, animal.home, animal.length, ["house_wall", "rock_face"], Math.min(Math.max(homeRadius(profile, animal) * 1.5, WALL_REACH), rangeCap(profile, animal)), rng(hashString(`${animal.id}#wall-roost`)), animal.keep ?? null);
        if (bed) return bed;
    }
    // A water animal (a fish, a crab) never roosts on a land place, whatever its profile says (a seal hauls out: it may).
    // (A hanger, a bat or a sloth, hangs under a limb first: `recipeRoostTags`.)
    const tags = aquatic(profile) && !amphibious(profile) ? [] : groundNest(profile, recipeRoostTags(profile) ?? ROOST_TAGS[profile.roost] ?? []);
    const point = tags.length ? placeNear(world, animal.home, animal.length, tags, Math.min(homeRadius(profile, animal) * 1.5, rangeCap(profile, animal)), seed, false, animal.keep ?? null) : null;
    // (A water-only animal's roost is in the water: a dry rock or a tree is no roost for a fish.)
    if (point && (!aquatic(profile) || amphibious(profile) || (wet(world, point) && point.y < surfaceY(world, point.x, point.z) + 0.02))) return spotOf(point);
    if (aquatic(profile) || profile.roost === "water" || profile.roost === "bottom" || profile.roost === "reef") {
        const swim = world.nav.nearest(animal.home.x, animal.home.z, "swim", 0.4);
        // (No water near a flyer's raised home, a gull's on a roof: its own place, not the floor under it; `homePerch`.)
        const perch = !swim && flies(profile) && !aquatic(profile) ? homePerch(world, animal) : null;
        if (perch) return perch;
        const water = swim ?? animal.home;
        const floor = world.sampler.heightAt(water.x, water.z);
        const top = surfaceY(world, water.x, water.z);
        const y = profile.roost === "water" && floats(profile) ? surfaceAt(world, water.x, water.z) : profile.seabed || profile.roost === "bottom" ? floor : Math.min(floor + Math.max((top - floor) * 0.5, 0.4), top - 0.3);
        return {x: water.x, y, z: water.z, nx: 0, ny: 1, nz: 0, point: null};
    }
    // A flyer whose home is up on something (a roof's ridge, an eave, a ledge, a tower) and no roost of its kind in
    // reach: its own raised place, never the ground under it (lane town birds: under a roof's spot is the building's
    // floor, and ~20 of the town's roof birds slept inside walls the collisions could not push them out of).
    const perch = flies(profile) ? homePerch(world, animal) : null;
    if (perch) return perch;
    // Nothing of its own roost in reach: the cover its kind sleeps in (lane ark-sleep, `sleep-sites.ts`: a monkey up a
    // tree, a fox by a rock or under a bush, a lizard under a log), before the open ground at its home.
    const cover = sleepCoverNear(world, profile, animal, Math.min(homeRadius(profile, animal) * 1.5, rangeCap(profile, animal)), seed);
    if (cover) return BESIDE_COVER.has(cover.tag) ? besideCover(world, animal, cover) : spotOf(cover);
    return {...groundSpot(world, animal.home.x, animal.home.z)};
}

/**
 * The nearer places of the cover its kind sleeps in (`sleep-sites.ts` sleepCover), in its order, within `radius` of its
 * home: a seeded pick weighted to the nearest (`placeNear`), so neighbours of a kind spread over the cover there rather
 * than all on one spot. Null: none in reach.
 */
function sleepCoverNear(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, radius: number, roll: number): AttachPoint | null {
    const tags = sleepCover(profile, animal.length);
    return tags.length && radius > 0 ? placeNear(world, animal.home, animal.length, tags as AttachTag[], radius, roll, false, animal.keep ?? null) : null;
}

/** Ground cover lain beside, not on: the neighbours that pick the same bush or burrow lie round it, never stacked. */
const BESIDE_COVER: ReadonlySet<string> = new Set(["shade", "leaf_litter", "burrow_entrance", "cave_mouth", "log_top", "rock_top"]);

/** Its bed by a ground cover point: a seeded bearing and a step of one to two and a half body lengths (its own rng). */
function besideCover(world: ScheduleWorld, animal: ScheduleAnimal, cover: AttachPoint): Spot {
    const spread = rng(hashString(`${animal.id}#beside`));
    const angle = spread() * Math.PI * 2;
    const step = Math.max(animal.length, 0.2) * (1 + spread() * 1.5);
    const x = cover.x + Math.cos(angle) * step;
    const z = cover.z + Math.sin(angle) * step;
    // (Not into the water: then on the point itself.)
    if (world.sampler.heightAt(x, z) < 0 || surfaceY(world, x, z) > world.sampler.heightAt(x, z) + 0.02) return spotOf(cover);
    return {...groundSpot(world, x, z), point: cover.id};
}

/** The cover of its kind on the ground within `radius` of its home, nearest first (a bed it can walk to: `roostOf`). */
function sleepCoverOnGround(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, radius: number): AttachPoint[] {
    const out: AttachPoint[] = [];
    for (const tag of sleepCover(profile, animal.length)) {
        if (tag === "branch" || tag === "tree_hollow" || tag === "cliff_ledge" || tag === "post" || tag === "rock_face") continue;
        const list = world.sampler.attachPoints(tag, {x: animal.home.x, z: animal.home.z, r: radius}).filter((p) => perchSuits(p, animal.length) || tag === "rock_top");
        list.sort((p, q) => Math.hypot(p.x - animal.home.x, p.z - animal.home.z) - Math.hypot(q.x - animal.home.x, q.z - animal.home.z) || p.id.localeCompare(q.id));
        out.push(...list);
    }
    return out;
}

/** Places a body can be on up off the ground, as a raised home's own place (`homePerch`). */
const HOME_PERCH_TAGS: AttachTag[] = [...RAISED_TAGS, "house_wall", "porch_light"];

/** A raised home's own place (lane town birds): the attach point at it (within 0.3 m, at its height), else the home itself; null on the ground. */
const homePerches = new WeakMap<ScheduleWorld, WeakMap<ScheduleAnimal, Spot | null>>();
function homePerch(world: ScheduleWorld, animal: ScheduleAnimal): Spot | null {
    let byAnimal = homePerches.get(world);
    if (!byAnimal) homePerches.set(world, (byAnimal = new WeakMap()));
    const known = byAnimal.get(animal);
    if (known !== undefined) return known;
    const spot = rawHomePerch(world, animal);
    byAnimal.set(animal, spot);
    return spot;
}
function rawHomePerch(world: ScheduleWorld, animal: ScheduleAnimal): Spot | null {
    const home = animal.home;
    if (!raised(world, {...home, nx: 0, ny: 1, nz: 0, point: null})) return null;
    let best: AttachPoint | null = null;
    let near = Infinity;
    for (const tag of HOME_PERCH_TAGS) {
        for (const p of world.sampler.attachPoints(tag, {x: home.x, z: home.z, r: 0.3})) {
            const d = Math.hypot(p.x - home.x, p.z - home.z) + Math.abs(p.y - home.y);
            if (Math.abs(p.y - home.y) < 0.1 && (d < near || (d === near && best !== null && p.id < best.id))) (best = p), (near = d);
        }
    }
    return best ? spotOf(best) : {x: home.x, y: home.y, z: home.z, nx: 0, ny: 1, nz: 0, point: null};
}

/**
 * Where it is when nothing has taken it anywhere: its home, on the ground there; a flyer whose home is raised, on its
 * own place up there (`homePerch`; lane town birds: a roof pigeon's quiet day was spent on the floor under its ridge).
 */
function homeAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal): Spot {
    return (flies(profile) ? homePerch(world, animal) : null) ?? groundSpot(world, animal.home.x, animal.home.z);
}

// MARK: Groups

/** How far from its home an animal can be seen: its range, half again for water and its roost (`spaceHomes` keeps these apart). */
export function rangeReach(profile: ArkBehaviourProfile, animal: ScheduleAnimal): number {
    return homeRadius(profile, animal) * 1.5;
}

/** How far a group's members keep from their leader: wider for bigger animals and bigger groups. */
export function groupSpread(length: number, size: number): number {
    return 2.5 + 1.6 * Math.max(length, 0.3) * Math.sqrt(Math.max(size, 1));
}

/** Where its group's leader is at a moment (pure: the leader's own schedule). */
function leaderAt(world: ScheduleWorld, group: ScheduleGroup, epoch: number, hoursAt: HoursAt): TripPose {
    return basePoseOnTrip(world, tripAt(world, group.profile, group.leader, epoch, hoursAt, group.activity), epoch);
}

/** What its group's leader is set on at a moment (its intent: no route worked out). */
function leaderIntentAt(world: ScheduleWorld, group: ScheduleGroup, epoch: number, hoursAt: HoursAt): Intent {
    return intent(world, group.profile, group.leader, group.activity, slotOf(group.leader, epoch), hoursAt);
}

/**
 * The group's middle for a member's slot: the place its leader is at halfway through it (its slot's goal), not where
 * the leader's own steps there have walked it by then. (2026-11-11, five lions in a row: each member's slot is offset
 * from the leader's, so each took a different moment of the leader's forage, a line of forward steps, as its middle,
 * and the members near their middles stood along that line.)
 */
function groupCentre(world: ScheduleWorld, animal: ScheduleAnimal, slot: number, hoursAt: HoursAt): {x: number; z: number} | null {
    const group = animal.group;
    if (!group) return null;
    const trip = tripAt(world, group.profile, group.leader, slotStart(animal, slot) + SLOT_SECONDS / 2, hoursAt, group.activity);
    return {x: trip.to.x, z: trip.to.z};
}

// MARK: The slot

/** A slot's goal: what for, where (null: wherever the last slot left it), how it travels, and its time there. */
type Intent = {doing: ArkDoing; to: Spot | null; mode: TripMode; stay: Array<Omit<StayBeat, "x" | "z" | "yaw"> & {dx?: number; dz?: number; turn?: number}>; follow?: boolean; /** Its heading once there (a prey animal faces the predator it watches); else seeded. */ face?: number; recipe?: string; /** A flight round and back down where it took off (`roundRoute`). */ round?: boolean};

const STAY_DOINGS: ReadonlySet<ArkDoing> = new Set<ArkDoing>(["rest", "groom", "idle", "sleep", "watch"]);

/**
 * Its beats at the destination: the grazing loop (head down to bite, chew, a step on, now and then the head up to
 * look round), pecking and scanning on the ground, preening on a perch, drinking, basking, play. Offsets are in
 * its own heading's frame (dx forward, dz to the side, in body lengths); times in seconds after it arrives.
 */
function stayBeats(doing: ArkDoing, random: () => number, after: ArkBeat | null): Intent["stay"] {
    const beats: Intent["stay"] = [];
    let t = 0;
    if (after) {
        beats.push({at: 0, beat: after});
        t = after === "shake" ? 2.6 : 0;
    }
    // About a slot's worth (a short trip leaves most of it); a long trip squeezes them (`tripFor`).
    const add = (beat: ArkBeat, seconds: number, extra: {dx?: number; dz?: number; turn?: number} = {}) => {
        if (t > 66) return;
        beats.push({at: t, beat, ...extra});
        t += seconds;
    };
    switch (doing) {
        case "graze":
        case "browse":
            for (let n = 0; n < 14; n++) {
                // Now and then, head down between bites, it turns a little where it stands (26 degrees at most):
                // the only bigger change of its way, and after a pause.
                add("bite", 3 + random() * 5, random() < 0.08 ? {turn: (random() - 0.5) * 0.9} : {});
                add("chew", 1.5 + random() * 2.5);
                if (random() < 0.28) add("scan", 2 + random() * 2.5, {turn: (random() - 0.5) * 1.6});
                // Steps straight on along the way it faces, a few degrees off at most (a grazer drifts forward along the
                // grass; 2026-11-11: a step to one side and the next to the other read as 2-13 turns a minute of movement).
                if (random() < 0.55) add("step", 1.4, {dx: doing === "browse" ? 0.3 + random() * 0.15 : 0.45 + random() * 0.3, turn: (random() - 0.5) * 0.08});
            }
            break;
        case "forage":
        case "visit_flowers":
            for (let n = 0; n < 16; n++) {
                // (As grazing: straight on, a few degrees off; now and then a turn where it stands, 26 degrees at most.)
                add("peck", 1.5 + random() * 3, random() < 0.08 ? {turn: (random() - 0.5) * 0.9} : {});
                if (random() < 0.3) add("scan", 1.5 + random() * 2, {turn: (random() - 0.5) * 1.4});
                if (random() < 0.6) add("step", 1, {dx: 0.5 + random() * 0.4, turn: (random() - 0.5) * 0.08});
            }
            break;
        case "drink":
            add("drink", 6 + random() * 8);
            add("scan", 2 + random() * 2, {turn: (random() - 0.5)});
            add("drink", 4 + random() * 6);
            add("rest", 30);
            break;
        case "watch":
            for (let n = 0; n < 10; n++) add("scan", 3 + random() * 4, {turn: (random() - 0.5) * 2.2});
            break;
        case "perch":
        case "rest":
        case "groom":
        case "bask":
        case "hide":
            for (let n = 0; n < 8; n++) {
                add(doing === "groom" || (doing === "perch" && random() < 0.4) ? "preen" : "rest", 5 + random() * 8);
                if (random() < 0.35) add("scan", 2 + random() * 2, {turn: (random() - 0.5) * 1.2});
            }
            break;
        case "play":
            // Dashes and dodges, not spins (its turns were up to 70 degrees a second: young went round in circles).
            // Dashes, and now and then a dodge (not a spin).
            for (let n = 0; n < 18; n++) add("play", 0.9 + random() * 0.8, {dx: 0.6 + random() * 0.6, dz: (random() - 0.5) * 0.2, turn: n % 3 === 2 ? (random() - 0.5) * 1 : (random() - 0.5) * 0.25});
            break;
        case "stalk":
            for (let n = 0; n < 6; n++) {
                add("stalk", 3 + random() * 3, {dx: 0.25 + random() * 0.25});
                add("pause", 2 + random() * 4);
            }
            break;
        default:
            break;
    }
    return beats;
}

/**
 * What a slot is for, and where (null: wherever the last slot left it). Pure in (id, slot, the hour). After four
 * slots in a row of staying put, the fifth goes back home (or to its group): so where a slot ends never depends on
 * more than the four slots before it, and every caller works it out the same way.
 */
/**
 * ZOO-FIX: a kept flyer's goal inside its flight room (`ScheduleAnimal.room`): a perch, a spot or a flight's end past its
 * mesh or under the dome's shell's foot is the nearest point inside, on the ground there; never a round out of it.
 */
function intoRoom(world: ScheduleWorld, animal: ScheduleAnimal, worked: Intent): Intent {
    const room = animal.room;
    if (!room || !worked.to) return worked;
    const inside = room.inside(worked.to.x, worked.to.z);
    if (inside && !worked.round) return worked;
    const at = inside ? worked.to : groundSpot(world, room.into(worked.to.x, worked.to.z).x, room.into(worked.to.x, worked.to.z).z);
    return {...worked, to: at, round: false};
}

function intent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    return remember(memoOf(world, hoursAt, animal).intents, slot, () => {
        const worked = keepInDepth(world, profile, animal, intoRoom(world, animal, workIntent(world, profile, animal, activity, slot, hoursAt)));
        // (Behaviour flows, behind their switch: a slot its flow spends mostly still (eating, resting, a catch, a drink) it
        // stays where it is: no route. Its moving steps keep the schedule's own route. `flows/scene-adapter.ts`.)
        if (!flowsOn() || !worked.to || worked.follow || worked.doing === "sleep" || worked.doing === "to_roost") return worked;
        const start = slotStart(animal, slot);
        const still = flowStillShare(flowSubjectFor(profile, animal, activity, hoursAt), start, start + SLOT_SECONDS);
        return still >= FLOW_STILL_SHARE ? {...worked, to: null, stay: []} : worked;
    });
}

/**
 * Whether the water here (if any) is no deeper than this kind wades (`ark-control/species.ts` wadeDepth, the steered
 * rules' own): a step, a herd-mate's place, a climb's foot. The walk grid's `fits` asks only the sea's line.
 */
function wadeable(world: ScheduleWorld, profile: ArkBehaviourProfile, x: number, z: number): boolean {
    const depth = surfaceY(world, x, z) - world.sampler.heightAt(x, z);
    return depth <= 0.02 || depth <= abilitiesOf(profile.slug).wadeDepth;
}

/**
 * SURFACES (owner, 2026-12-05: a white-tailed stag glided across a reedy pool upright on the water): a kind that neither
 * swims nor paddles (`ark-control/species.ts` abilitiesOf, the steered rules' own) never sets out for a spot on the water
 * deeper than it wades (its `wadeDepth`: a heron to half its height, anything else to its belly). Such a goal (a golden
 * eagle foraging and preening on a pond, a heron past its legs) moves to the nearest dry ground it walks; its stay
 * starts there. A swimmer or a paddler keeps it: it wades the shallows on the bed, then swims at its float line (the
 * scene's `grounding/contact.ts` wadeBase, its paddle or swim clip). A kept animal's goal is its keepers'.
 */
function keepInDepth(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, now: Intent): Intent {
    const to = now.to;
    if (!to || animal.keep || animal.room || aquatic(profile)) return now;
    const ground = world.sampler.heightAt(to.x, to.z);
    const depth = surfaceY(world, to.x, to.z) - ground;
    // (Only a goal on the water's surface or the bed under it: a perch over the water is no wading.)
    if (depth <= 0.02 || to.y > surfaceY(world, to.x, to.z) + 0.05 || to.y < ground - 0.05) return now;
    const own = abilitiesOf(profile.slug);
    if (own.canSwim || own.paddles || depth <= own.wadeDepth) return now;
    const dry = world.nav.nearest(to.x, to.z, "walk", 0.5, 12, maxSlopeOf(animal));
    if (!dry) return now;
    return {...now, to: groundSpot(world, dry.x, dry.z)};
}

function workIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    const placed = placedIntent(world, profile, animal, activity, slot, hoursAt);
    // (One that never walks its goals, a flyer or a swimmer that stays in the water, goes as planned: its walk chain
    // would keep every goal, so it is not worked out.)
    if (!placed.to || placed.follow || !walksGoals(profile)) return placed;
    // Which goals it walks to is worked out in order through its slots (where each leaves it decides the next), from a
    // start WALK_LEAD blocks of slots back: never chained back through every slot, and the same for every caller. (The
    // lead is where two chains, a block apart, come to agree where it is.)
    const start = (Math.floor(slot / WALK_BLOCK) - WALK_LEAD) * WALK_BLOCK;
    // (Whether it walks there, as a flag: not by comparing goal objects, which a planned intent worked out again after
    // the memo let it go is not, so the answer turned on the order things were asked in, a school's leader's swim read
    // as a walk and its school no longer following. 2026-11-11.)
    const here = walkChain(world, profile, animal, activity, start, hoursAt)[slot - start];
    // (A prey animal watching a predator it cannot walk off from by a plain way watches it from where it is: still facing it.)
    if (here === null) return placed;
    // (Lane ELEPHANTS: where it stays, as its chain has it (`loosePlacedIntent`: its goals before kept off no one), off the
    // others as its goals are.)
    const stay = keepsApart(profile, animal) ? clearOfSolid(world, profile, animal, here, false, herdAvoid(world, profile, animal, slot, hoursAt)) : here;
    return {...placed, to: stay, mode: "ground", face: placed.doing === "watch" ? placed.face : undefined};
}

/**
 * (Collisions.) Whether its body can stand at a goal on dry ground: a cliff's face with nowhere near to stand
 * (`clearOfSolid` found none) is not gone to, nor started from (2026-11-12: a tenkile climbed to a shade spot on a
 * mountain's face, raised over the walk grid's ground by the slope, and rested there on ground rising 2.1 in 1 for most of
 * an hour). Surface places (a branch, a rock's top) and wet goals are their own.
 */
function standsAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, placed: Intent): boolean {
    const to = placed.to;
    // (A point above the walk grid's ground that is no surface, a shade spot on a steep face, is ground too.)
    // (3.3 fix (wall): a place on a wall, its normal across, is its own surface too: the town's house walls, whose places
    // are on the wall's face, where no body stands as on the ground.)
    if (!to || !world.nav.colliders || !walksGoals(profile) || flies(profile) || placed.mode === "air" || onSurface(to.point) || (raised(world, to) && !to.point) || wet(world, to) || (raised(world, to) && Math.abs(to.ny) < STEEP_NY)) return true;
    return world.nav.fits(to.x, to.z, bodyRadiusOf(animal, profile.slug), maxSlopeOf(animal));
}

/**
 * PC-FEEL (coordinator 70, 2026-12-04): an insect or other arthropod its measured walk slows (`arthropodPace`; lane
 * SURFACES 12-05: or a snake, `snakePace`) goes
 * on foot only to goals within half of what its feet carry it in a slot (1.2 of its held walk, or of its held run when
 * it runs, in all of the slot but 6 s, as `tooFarOnFoot` reckons it) of its home, so every way between two of them is
 * gone at its own paces; a goal further off it does where it is (no route). Fitted into its slot (decision 202's
 * "faster still"), a caterpillar had crossed a 4.5 m way at 0.35 of its length a second, its own 0.06. On the goals
 * themselves, so the walk chains, which start a block apart, agree (judged from where it is, they never did).
 */
function heldNear(profile: ArkBehaviourProfile, animal: ScheduleAnimal, placed: Intent): Intent {
    if (!placed.to || placed.follow || placed.mode !== "ground" || !measuredPace(profile.slug)) return placed;
    // (Only one its measured pace slows: a water strider's runs over its pond were within its paces already, its pond
    // far from its home.)
    if (groundLengthsPerSecond(profile) >= bodyLengthsPerSecond(profile) && groundRunFactor(profile) >= runFactor(profile)) return placed;
    const most = 1.2 * groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05) * Math.max(groundRunFactor(profile), 1) * (SLOT_SECONDS - 6);
    return Math.hypot(placed.to.x - animal.home.x, placed.to.z - animal.home.z) > most / 2 ? {...placed, to: null, stay: []} : placed;
}

/** Slots in a block of the walk chain (`walkChain`), and the blocks it runs before the block it decides. */
const WALK_BLOCK = 6;
const WALK_LEAD = 2;

/**
 * The goals it goes to over WALK_LEAD + 1 blocks of slots from `start`: each slot's planned goal if it walks there from where
 * the slot before left it (`walkable`), else where it already is (it does what it meant to there). It starts where its
 * planned goals before `start` leave it.
 */
function walkChain(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, start: number, hoursAt: HoursAt): Array<Spot | null> {
    // (Each slot's entry: null where it goes as planned; where it does not, the spot it stays at instead.)
    return remember(memoOf(world, hoursAt, animal).chains, start, () => {
        // Where it starts: its last planned goal before the chain, and where its beats there left it.
        let goal: Spot | null = null;
        let at: Spot | null = null;
        for (let back = 1; back <= LOOK_BACK && !goal; back++) {
            const earlier = loosePlacedIntent(world, profile, animal, activity, start - back, hoursAt);
            if (earlier.follow) break;
            // (Only a goal on its own stretch of ground: one it can ever walk to, and one its body can stand at.)
            if (earlier.to && onItsGround(world, profile, animal, earlier) && standsAt(world, profile, animal, earlier)) {
                goal = earlier.to;
                at = endOf(world, profile, animal, start - back, earlier, earlier.to, null);
            }
        }
        const out: Array<Spot | null> = [];
        for (let k = start; k < start + WALK_BLOCK * (WALK_LEAD + 1); k++) {
            const placed = loosePlacedIntent(world, profile, animal, activity, k, hoursAt);
            if (placed.follow) {
                goal = null;
                at = null;
                out.push(null);
                continue;
            }
            if (!placed.to) {
                out.push(null);
                continue;
            }
            const goes = walkable(world, profile, animal, placed, at);
            const to = goes ? placed.to : {...(at ?? homeAt(world, profile, animal)), yaw: undefined};
            out.push(goes ? null : to);
            at = endOf(world, profile, animal, k, placed, to, goal);
            goal = to;
        }
        return out;
    });
}

/** Where its beats at a goal leave it, placed as `settle` places them (facing from the goal before). */
function endOf(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, placed: Intent, to: Spot, before: Spot | null): Spot {
    return placeStay(world, profile, animal, to, arrivalYaw(animal, slot, {...placed, to}, before), placed.stay, Infinity).finish;
}

/** How many slots back its last goal is looked for (where it is now, as `finishOf` finds it). */
const LOOK_BACK = 6;

/** Its intent before the walk check: planned, and kept in the water if it lives there. */
function placedIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    return remember(memoOf(world, hoursAt, animal).placed, slot, () => heldNear(profile, animal, placeIntent(world, profile, animal, activity, slot, hoursAt, true)));
}

/**
 * Its intent placed as `placedIntent` places it, but keeping off no one (`herdAvoid`): what its walk chain judges its
 * goals by (`walkChain`), whether each is walked to from where the one before left it. Lane ELEPHANTS: judged by the
 * goals kept off the others, each slot of the chain asked for its earlier mates' places in that slot, and theirs their
 * chains', so an enclosure's last-placed animal's chain reached back through every mate's eighteen slots before it:
 * the safari close-up's schedule at two to three times its cost. The goal it then goes to keeps off them as before.
 */
function loosePlacedIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    if (!keepsApart(profile, animal)) return placedIntent(world, profile, animal, activity, slot, hoursAt);
    return remember(memoOf(world, hoursAt, animal).loose, slot, () => heldNear(profile, animal, placeIntent(world, profile, animal, activity, slot, hoursAt, false)));
}

/** Whether its goals keep off others (`herdAvoid`): a herd's member or one kept with others, on the ground. */
function keepsApart(profile: ArkBehaviourProfile, animal: ScheduleAnimal): boolean {
    return Boolean(animal.group || animal.mates) && !flies(profile) && !aquatic(profile);
}

function placeIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt, apart: boolean): Intent {
    {
        const planned = keepInWater(world, profile, animal, plannedIntent(world, profile, animal, activity, slot, hoursAt));
        // (Collisions: a ground goal its body fits at; a perch up on a rock or a tree its body fits on.)
        if (!planned.to || planned.follow || aquatic(profile)) return planned;
        // (Its roost is made clear once, by `roostOf`, the same for everyone who asks: not moved again here.)
        // (A wary watch's spot off a predator is a goal like any other: made clear too.)
        if (planned.doing === "sleep" || planned.doing === "to_roost" || (planned.doing === "watch" && planned.mode === "stay")) return planned;
        if (!perchFits(world, profile, animal, planned.to)) {
            const foot = world.nav.nearest(planned.to.x, planned.to.z, "walk", 0.5, 3, maxSlopeOf(animal), bodyReachOf(animal, profile.slug));
            if (foot) return {...planned, to: groundSpot(world, foot.x, foot.z), mode: planned.mode === "air" ? "air" : "ground"};
        }
        const to = clearOfSolid(world, profile, animal, planned.to, false, apart ? herdAvoid(world, profile, animal, slot, hoursAt) : []);
        return to === planned.to ? planned : {...planned, to};
    }
}

/**
 * A walk it would not take (the map lane, 2026-11-11: a lion hemmed in among rocks turned full circles; the home-growth
 * lane: a polar bear's route stepped 8.7 m up a cliff). A goal on foot that its walk grid cannot reach from where it is,
 * or only by going well round (a path over 1.3 times the straight way and 2 m more: round a rock to a spot just behind
 * it), or by turning more than 2.2 rad on the way (a slalom through a rock field), is not gone to: it settles where it
 * is (what it meant to do, there; its next goal is another). Long ways keep their detours (to
 * water, to its roost, round a lake): only short ones are checked.
 */
function walkable(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, placed: Intent, before: Spot | null): boolean {
    const to = placed.to;
    // (Off from a predator it has seen it goes by a plain way, or watches it from where it is: `workIntent`.)
    if (!to || placed.follow || !walksGoals(profile)) return true;
    // (A sitter goes to its eggs, the props lane's nest, whatever the way: it never sits beside it. On the merged scenery
    // a boulder by the test's nest made the way a detour, and the duck settled at home: L7, 2026-11-12.)
    if (placed.recipe === "incubate_sit") return true;
    // (Collisions.) A climb up: it walks to the climb's foot first, so that walk is checked as any other: a foot it can
    // reach, by no long way round (2026-11-12: a komodo walked 91 m round to a rock's far side, at 1.6 times its pace).
    // Not a climb home to its roost (going home to sleep may wind, as below: the chains of goals agree on its roost).
    const from0 = before ?? homeAt(world, profile, animal);
    const homeward = placed.doing === "sleep" || placed.doing === "to_roost";
    if (!homeward && placed.mode !== "stay" && !standsAt(world, profile, animal, placed)) return false;
    if (world.nav.colliders && !homeward && !flies(profile) && raised(world, to) && !raised(world, from0)) {
        const foot = climbFoot(world, profile, animal, to);
        if (!foot) return false;
        return walkable(world, profile, animal, {...placed, to: foot, mode: wet(world, foot) ? "water" : "ground"}, from0);
    }
    // A stay (asleep at its roost, a night watch) is where it already is: after a way there it did not take (a roost out
    // of reach), it stays where that left it, never a jump to the roost (decision 202: at its natural pace an alligator's
    // roost moved out of reach, and it jumped 21 m from where it had stayed into its sleep).
    if (placed.mode === "stay") return !before || Math.hypot(before.x - to.x, before.z - to.z) < Math.max(animal.length * 2, 1.5);
    if (placed.mode !== "ground" && placed.mode !== "water") return true;
    // (Going home to sleep may wind: only a roost it cannot reach at all is not gone to.)
    const home = placed.doing === "sleep" || placed.doing === "to_roost";
    let from = before ?? homeAt(world, profile, animal);
    let goal = to;
    if (raised(world, from) || raised(world, to)) return true;
    const fromWet = wet(world, from);
    const toWet = wet(world, to);
    // (Lane MA3: a bird that walks or swims first keeps off the roads the cars drive, the town's: no walk or swim of its
    // ends on one, a duck under the Harbour Road bridge; it does what it came to do where it is. The walk-first rule had
    // the town's pigeons walk their forage out across the high street among the moving cars: the town-cars check.)
    if (flies(profile) && !home && world.sampler.roadway?.(to.x, to.z)) return false;
    if (fromWet && toWet) return true;
    if (fromWet !== toWet) {
        // Out of the water or into it (a seal, a polar bear): the walk is the part on land, from or to the edge it
        // crosses at, as its trip takes it (the home-growth lane's polar bear climbed out at a cliff's foot and walked
        // straight up it to a goal on top).
        if (!amphibious(profile)) return true;
        const edge = waterEdgeNear(world, profile, animal, toWet ? from : to) ?? waterEdgeNear(world, profile, animal, toWet ? to : from);
        if (!edge) return true;
        if (toWet) goal = edge;
        else from = edge;
    }
    // (Lane MA3: nor does it walk across one on the way, a pigeon foraging, a duck out to its bank: the land part.)
    if (flies(profile) && !home && walksOntoRoad(world, from, goal)) return false;
    // A prey animal going off from a predator it watches (the shared wariness) goes, unless its way there would turn it
    // a full circle (the default view's zebra, 47 turns a minute on 3 m): then it watches from where it is.
    const retreat = placed.face !== undefined;
    // Never off its own stretch of ground (pure in the goal: so wherever it is, it can walk to any goal it takes). A
    // retreat too, where the colliders are known: off its ground its way would end straight through a fence (2026-11-12,
    // an elephant watching a predator walked through a paddock's rails); it watches from where it is.
    if ((!retreat || world.nav.colliders) && !onItsGround(world, profile, animal, placed)) return false;
    const straight = Math.hypot(goal.x - from.x, goal.z - from.z);
    if (straight < 0.5 || home) return true;
    if (straight > 25) {
        // A long way is its own (no test of its shape). But its trip ends a path that stops short with a straight run
        // to the goal, and that run must not go through anything solid for its body (2026-11-16, round 351's fence
        // crossing: an elephant 33 m from its resting place, with no way round for its width, walked straight
        // through a smallholding's paddock rails). Only that: any other long way is taken as before (refusing every
        // way the search gave up on, or every run that touches a trunk or a rock, left hunters standing: the behaviour
        // audit's prey that flee a hunter fell from 74% to 52–59%).
        if (!world.nav.colliders) return true;
        const slope = maxSlopeOf(animal);
        const bodyR = bodyRadiusOf(animal, profile.slug);
        const onto = onSurface(goal.point);
        const stopsAt = (nodes: number) => {
            const way = world.nav.path(from, goal, "walk", 0.5, nodes, slope, bodyR, onto);
            return way[way.length - 1] ?? from;
        };
        const arrived = (p: {x: number; z: number}) => Math.hypot(p.x - goal.x, p.z - goal.z) < 0.01;
        let end = stopsAt(900);
        if (arrived(end)) return true;
        // (Further on its own ground, as its trip searches.)
        const region = world.nav.region(from.x, from.z, slope, bodyR);
        if (region >= 0 && region === world.nav.region(goal.x, goal.z, slope, bodyR)) {
            end = stopsAt(12000);
            if (arrived(end)) return true;
        }
        // (A fence only: a trunk or a rock on that run it is eased round by the collisions' layer, as always; a fence's
        // rails it would simply walk through.)
        return world.nav.runClear(end, goal, bodyR, (c) => c.kind !== "fence");
    }
    // (The search its trip makes: `tripFor`'s ground.)
    const path = world.nav.path(from, goal, "walk", 0.5, 900, maxSlopeOf(animal), bodyRadiusOf(animal, profile.slug), onSurface(goal.point));
    const end = path[path.length - 1];
    const reached = Math.hypot(end.x - goal.x, end.z - goal.z) < 0.01;
    if (!reached) return retreat;
    // Its turns on the way (the corners' headings, summed): a slalom through a rock field turns it round as surely as a
    // loop does.
    const turnsOn = (least: number) => {
        let turning = 0;
        let heading: number | null = null;
        for (let k = 1; k < path.length; k++) {
            if (Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z) < least) continue;
            const h = Math.atan2(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
            if (heading !== null) turning += Math.abs(Math.atan2(Math.sin(h - heading), Math.cos(h - heading)));
            heading = h;
        }
        return turning;
    };
    if (retreat) return turnsOn(0.05) < Math.PI * 2;
    return pathLength(path) <= straight * 1.3 + 2 && turnsOn(0.3) <= 2.2;
}

/**
 * Whether a walk from `from` to `to` goes onto a road's carriageway (`ArkWorldSampler.roadway`, the town's): its goal on
 * one, or its way stepping onto one once it is off the one it starts on (one that landed on a road walks off it). Its
 * straight way, every half metre. False where the world has no roads.
 */
function walksOntoRoad(world: ScheduleWorld, from: {x: number; z: number}, to: {x: number; z: number}): boolean {
    const roadway = world.sampler.roadway;
    if (!roadway) return false;
    if (roadway(to.x, to.z)) return true;
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.5);
    let off = !roadway(from.x, from.z);
    for (let k = 1; k < steps; k++) {
        const on = roadway(from.x + ((to.x - from.x) * k) / steps, from.z + ((to.z - from.z) * k) / steps);
        if (on && off) return true;
        if (!on) off = true;
    }
    return false;
}

/** Whether it walks to its goals (a flyer flies there; a swimmer that never leaves the water swims). */
function walksGoals(profile: ArkBehaviourProfile): boolean {
    return profile.move !== "fly" && !profile.seabed && (profile.move !== "swim" || amphibious(profile));
}

/**
 * Whether a goal is on its own stretch of walkable ground (`NavGrid.region`): the one its home is on (or, one that lives
 * in the water, the ground nearest its home). On foot it goes only there; a dry goal anywhere else (over a cliff, up
 * a mountain lake's ledge) is not gone to, nor one whose nearest edge (where it would climb out) is elsewhere. A goal
 * in the water it swims to.
 */
function onItsGround(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, placed: Intent): boolean {
    const to = placed.to;
    if (!to || placed.follow || placed.face !== undefined || raised(world, to)) return true;
    const walker = profile.move !== "fly" && !profile.seabed && (profile.move !== "swim" || amphibious(profile));
    if (!walker || (placed.mode !== "ground" && placed.mode !== "water")) return true;
    const slope = maxSlopeOf(animal);
    // (Its stretch of ground for its body: cells joined only by steps it fits through: collisions.)
    const r = bodyRadiusOf(animal, profile.slug);
    const homeSpot = groundSpot(world, animal.home.x, animal.home.z);
    let mine = wet(world, homeSpot) ? -1 : world.nav.region(homeSpot.x, homeSpot.z, slope, r);
    if (mine < 0) {
        // (A home in the water, the sea ice say, or on a blocked cell: the ground nearest it, up to 80 m off.)
        const land = world.nav.nearest(homeSpot.x, homeSpot.z, "walk", 0.5, 40, slope, r);
        if (land) mine = world.nav.region(land.x, land.z, slope, r);
    }
    // (A goal in the water it swims to, wherever it is; one that walks in, from an edge on its own ground (WORLD-TOWN, v3:
    // a goose in a terrace's fenced back gardens set off for the canal through the terrace).)
    if (mine < 0) return true;
    if (wet(world, to)) {
        if (!amphibious(profile)) return true;
        const into = waterEdgeNear(world, profile, animal, to);
        return !into || world.nav.region(into.x, into.z, slope, r) === mine;
    }
    if (world.nav.region(to.x, to.z, slope, r) !== mine) return false;
    // (And its path can end there: a cell round the goal its body fits in, by a clear run.)
    if (!world.nav.attachable(to.x, to.z, r, slope, onSurface(to.point))) return false;
    if (!amphibious(profile)) return true;
    // Out of the water onto it, it climbs out at the edge nearest it: that edge on its ground too.
    const edge = waterEdgeNear(world, profile, animal, to);
    return !edge || world.nav.region(edge.x, edge.z, slope, r) === mine;
}

/** In the water and under its surface: where a water-only animal may be sent. */
const underSurface = (world: ScheduleWorld, spot: Spot) => wet(world, spot) && spot.y < surfaceY(world, spot.x, spot.z) + 0.02;

/**
 * A water-only animal (a fish, a seabed walker: `aquatic`, not `amphibious`) is never sent onto land, nor onto a rock
 * above the surface (release integration, 2026-11-11: a reef fish slept on a shore rock, a pacu in a tree, from their
 * roost and rest tags). The scene draws it in its sea-depth band only while it is in the water. Such a goal goes to the
 * water nearest it instead (seeded by the goal, so the same goal always gives the same spot), else by its home.
 */
function keepInWater(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, planned: Intent): Intent {
    const to = planned.to;
    if (!to || !aquatic(profile) || amphibious(profile) || underSurface(world, to)) return planned;
    const random = rng(hashString(`${animal.id}#water#${Math.round(to.x * 2)}#${Math.round(to.z * 2)}`));
    const near = waterSpot(world, profile, animal, to.x, to.z, random);
    const spot = underSurface(world, near) ? near : waterSpot(world, profile, animal, animal.home.x, animal.home.z, random);
    return {...planned, to: spot, mode: planned.mode === "stay" ? "stay" : "water"};
}

function plannedIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    // A sitter with eggs in its nest (the props lane's nests: `behaviour-recipes.ts` sitterIntent) sits on it, awake or asleep.
    const start = slotStart(animal, slot);
    const sitting = sitterIntent({world, profile, animal, start, awake: awakeIn(profile, activity, animal, start, hoursAt), kit: KIT});
    if (sitting) return {doing: sitting.doing as ArkDoing, to: sitting.to, mode: sitting.mode, stay: [], recipe: sitting.recipe};
    const raw = rawIntent(world, profile, animal, activity, slot, hoursAt);
    // (Decision 202: a goal on foot further than it can walk in a slot, at the most its pace cap allows, isn't taken: a
    // goat's drink round its paddock's fence, a komodo's far basking rock. It goes about its home ground instead.)
    // (Its roost is never out of reach: `roostOf`.)
    const sleepy = raw.doing === "sleep" || raw.doing === "to_roost" || raw.doing === "watch";
    if (raw.to && !raw.follow && !sleepy && (raw.mode === "ground" || raw.mode === "surface") && tooFarOnFoot(world, profile, animal, raw.to)) {
        const centre = groupCentre(world, animal, slot, hoursAt) ?? animal.home;
        const random = rng(hashString(`${animal.id}#near#${slot}`));
        const near = rangeSpot(world, profile, animal, centre, Math.min(homeRadius(profile, animal), 2), random);
        // (Anything tied to its place, a drink, a bask, it can't do here: it wanders its home ground.)
        return {doing: "wander", to: near, mode: "ground", stay: stayBeats("wander", random, null)};
    }
    if (raw.to || raw.follow) return raw;
    for (let back = 1; back <= 4; back++) {
        const earlier = rawIntent(world, profile, animal, activity, slot - back, hoursAt);
        if (earlier.to || earlier.follow) return raw;
    }
    const centre = groupCentre(world, animal, slot, hoursAt) ?? animal.home;
    const home = rangeSpot(world, profile, animal, centre, Math.min(homeRadius(profile, animal), 2), rng(hashString(`${animal.id}#home#${slot}`)));
    return {doing: STAY_DOINGS.has(raw.doing) && raw.doing !== "sleep" ? "wander" : raw.doing, to: home, mode: aquatic(profile) ? "water" : profile.move === "fly" ? "air" : "ground", stay: raw.stay};
}

/**
 * Whether a goal on foot is further than it can walk in a slot (decision 202): its way from its home ground, at the
 * fastest its feet allow (1.2 of its walk's pace, or its run's when it runs), in all of the slot but 6 s, with room for
 * starting anywhere in its home range. Straight-line first; a way round (a fence, a lake) only when it is close.
 */
function tooFarOnFoot(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, to: Spot): boolean {
    if (profile.move === "fly" || profile.move === "swim") return false;
    const pace = groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05);
    const most = 1.2 * pace * Math.max(groundRunFactor(profile), 1) * (SLOT_SECONDS - 6) - homeRadius(profile, animal);
    const straight = Math.hypot(to.x - animal.home.x, to.z - animal.home.z);
    if (straight > most) return true;
    if (straight < most / 1.6) return false;
    const path = world.nav.path(groundSpot(world, animal.home.x, animal.home.z), to, "walk", 0.5, 900, maxSlopeOf(animal), bodyRadiusOf(animal, profile.slug), onSurface(to.point));
    const end = path[path.length - 1];
    if (!end || Math.hypot(end.x - to.x, end.z - to.z) > 0.5) return false;
    return pathLength(path) > most;
}

function rawIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    return remember(memoOf(world, hoursAt, animal).raw, slot, () => {
        const planned = workRawIntent(world, profile, animal, activity, slot, hoursAt);
        if (profile.creep) return creepIntent(profile, animal, slot, planned);
        // (SEAHORSE, owner 12-05: mostly holding on by its tail; between holds a slow drift a little way.)
        if (isSeahorse(profile.slug) && profile.move === "swim") return holdfastIntent(profile, animal, slot, planned);
        return planned;
    });
}

/** SEAHORSE: of its waking slots, the share in which it lets go and swims to another hold (est.: "mostly anchored"). */
export const SEAHORSE_MOVES = 0.3;

/**
 * A wild seahorse's slot (`seahorse.ts`): in most it holds on where it is (resting, its fin still); in about three in ten
 * it lets go and swims slowly a short way toward where its day would have sent it (its home range is a few square
 * metres: Foster & Vincent 2004), at its slow pace (`swimSpeedOf`).
 */
function holdfastIntent(profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, planned: Intent): Intent {
    const random = rng(hashString(`${animal.id}#${slot}#hold`));
    const awake = planned.doing !== "sleep" && planned.doing !== "to_roost";
    if (!awake || !planned.to || random() >= SEAHORSE_MOVES) return {doing: awake ? "rest" : "sleep", to: null, mode: "stay", stay: []};
    const reach = swimSpeedOf(profile, animal.length) * SLOT_SECONDS * 0.5;
    const home = animal.home;
    const dx = planned.to.x - home.x;
    const dz = planned.to.z - home.z;
    const d = Math.hypot(dx, dz);
    const k = d > reach ? reach / d : 1;
    return {...planned, to: {...planned.to, x: home.x + dx * k, z: home.z + dz * k, point: null}, stay: []};
}

/** REAL-REPRODUCTION: of a creeper's waking slots, the share in which it moves at all (it rests through the rest). */
export const CREEP_MOVES = 0.2;

/**
 * A slow creeper's slot (a sea cucumber, a sea star, a snail: `profile.creep`, decision 440): mostly it stays where it
 * is; in about one waking slot in five it creeps a few centimetres toward where its day would have sent it, never
 * further from home than it creeps in a slot (so every way fits its slot at its true centimetres a minute).
 */
function creepIntent(profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, planned: Intent): Intent {
    const random = rng(hashString(`${animal.id}#${slot}#creep`));
    const awake = planned.doing !== "sleep" && planned.doing !== "to_roost";
    if (!awake || !planned.to || random() >= CREEP_MOVES) return {doing: awake ? "rest" : "sleep", to: null, mode: "stay", stay: []};
    const home = animal.home;
    const reach = profile.creep! * SLOT_SECONDS * 0.4;
    const dx = planned.to.x - home.x;
    const dz = planned.to.z - home.z;
    const d = Math.hypot(dx, dz);
    const k = d > reach ? reach / d : 1;
    return {...planned, to: {...planned.to, x: home.x + dx * k, z: home.z + dz * k, y: planned.to.y, point: null}, stay: []};
}

function workRawIntent(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Intent {
    const start = slotStart(animal, slot);
    const hours = hoursAt(start);
    const awake = awakeIn(profile, activity, animal, start, hoursAt);
    const wasAwake = awakeIn(profile, activity, animal, start - SLOT_SECONDS, hoursAt);
    const flyer = flies(profile);
    const random = rng(hashString(`${animal.id}#${slot}`));
    const group = animal.group;
    if (profile.move === "sessile") return {doing: awake ? "idle" : "sleep", to: {...animal.home, nx: 0, ny: 1, nz: 0, point: null}, mode: "stay", stay: []};

    // A group's watch: one member at a time (in turn, seeded by the group) keeps watch while the others do their own things,
    // by day and (for herds and troops) through the night.
    const size = group ? group.size : 0;
    const watchTurn = size >= 3 ? (slot + hashString(group!.leader.id)) % size === group!.rank : false;
    if (!awake) {
        const roost = roostOf(world, profile, animal);
        // The night watch (sleep lane): always one of the members (never the leader's turn with nobody up), standing about
        // five minutes at a time on the shared clock (each member's slots are offset, so the turn is read at the middle of
        // its slot from one window for the whole group), so the herd is never all asleep and the guard changes now and then.
        const watchWindow = Math.floor((start + SLOT_SECONDS / 2) / (SLOT_SECONDS * NIGHT_WATCH_SLOTS));
        const nightWatch = size >= 3 ? ((watchWindow + hashString(group!.leader.id)) % (size - 1)) + 1 === group!.rank : false;
        if (nightWatch && !FLOCKING.has(profile.social) && !wasAwake) return {doing: "watch", to: roost, mode: "stay", stay: stayBeats("watch", random, null)};
        const travel: TripMode = aquatic(profile) ? "water" : flyer && raised(world, roost) ? "air" : profile.surface && roost.ny < 0.7 ? "surface" : "ground";
        return {doing: wasAwake ? "to_roost" : "sleep", to: roost, mode: wasAwake ? travel : "stay", stay: []};
    }
    // Air-breathers come up to breathe every few slots, then go back down.
    if (profile.breathes && profile.move === "swim" && (slot + hashString(animal.id)) % 3 === 0) {
        // (About a breath's swim away at its own pace, any way round: at true size a 14 m humpback reached a breath ±4 m
        // away in a second and floated through it. Motion pass §3.)
        // (2026-11-12, motion pass: a breath's swim and its set-off, about 16 s, so the 15 s breath is taken on the move,
        // and out in open water: a penguin on the polar shelf was sent to a "swim" cell it could walk to over the ice,
        // and came up for air standing on it; another to the cell it was in. The first of eight bearings round from its
        // own that gives open water at least most of the way out.)
        const pace = swimSpeedOf(profile, animal.length) / 1.4;
        const bearing = random() * Math.PI * 2;
        const away = Math.max(4, pace * 16 * (0.9 + 0.3 * random()));
        // (And one its body can swim to from its home water: at true size a 1.15 m emperor penguin no longer fitted the
        // polar cove's narrow leads, its swim path stopped short, and the trip turned into a walk over the shelf.)
        const bodyR = bodyRadiusOf(animal, profile.slug);
        const homeWater = world.nav.nearest(animal.home.x, animal.home.z, "swim", 0.3);
        const swimsTo = (cell: NavPoint) => {
            if (!homeWater) return true;
            const path = world.nav.path(homeWater, cell, "swim", 0.3, 600, MAX_SLOPE, bodyR);
            const end = path[path.length - 1];
            return Boolean(end) && Math.hypot(end.x - cell.x, end.z - cell.z) < 0.01;
        };
        let near: NavPoint | null = null;
        let fallback: NavPoint | null = null;
        for (let k = 0; k < 8 && !near; k++) {
            const b = bearing + (k * Math.PI) / 4;
            const cell = world.nav.nearest(animal.home.x + Math.cos(b) * away, animal.home.z + Math.sin(b) * away, "swim", 0.6);
            if (!cell) continue;
            // (The fallback too only in its home's own water: 2026-11-24, an Amazon river dolphin homed in the upper river's
            // pool at the falls' lip found no open water a breath away there, took the first cell found, in the river below
            // the falls, and swam to it straight down through the cliff. `NavGrid.waterRegion`: water no swim joins.)
            if (!homeWater || world.nav.waterRegion(cell.x, cell.z, 0.3) === world.nav.waterRegion(homeWater.x, homeWater.z, 0.3)) fallback ??= cell;
            if (!world.nav.walkable(cell.x, cell.z) && Math.hypot(cell.x - animal.home.x, cell.z - animal.home.z) >= 0.6 * away && swimsTo(cell)) near = cell;
        }
        const spot = near ?? fallback ?? homeWater ?? animal.home;
        return {doing: "breathe", to: {x: spot.x, y: surfaceAt(world, spot.x, spot.z), z: spot.z, nx: 0, ny: 1, nz: 0, point: null}, mode: "water", stay: []};
    }
    const personality = animalPersonality(animal.id);
    // (A flock that commutes spends its day at a feeding patch: its leader's centre is the patch from after dawn to dusk, `behaviour-group.ts`.)
    const centre = groupCentre(world, animal, slot, hoursAt) ?? commuteCentre(world, animal, profile.slug, hours, (x, z) => world.nav.region(x, z, maxSlopeOf(animal), bodyRadiusOf(animal, profile.slug)) === world.nav.region(animal.home.x, animal.home.z, maxSlopeOf(animal), bodyRadiusOf(animal, profile.slug))) ?? animal.home;
    // A group member keeps within its group's spread of its leader (both capped where predator and prey were kept apart).
    const radius = group ? Math.min(homeRadius(profile, animal), groupSpread(animal.length, size), rangeCap(group.profile, group.leader) / 2) : homeRadius(profile, animal);
    const groupAnimal: ScheduleAnimal = group ? {...animal, home: {x: centre.x, y: animal.home.y, z: centre.z}} : animal;
    // Its own side of the group (a member's goals are looked for close round a point on its own bearing from the
    // leader's place, not anywhere round the place itself): four members picking spots at random round one point stood
    // in an even row once in about 650 moments (the capybaras' and lions' rows); round their own sides, a third of the
    // spread across, about once in 200,000.
    const own = group ? memberSide(centre, animal, group.rank, radius) : centre;
    // Shared wariness (visual only; flee-envelope.md §6.3.3): a predator it can see at its slot's start, awake, from the
    // predator's own schedule (the same for every viewer), sends it to the far side of its range to watch it. Near the
    // camera the local layer (`reactive.ts`) adds the look, the alarm and any dash on top. (Its own seeded stream: an
    // animal with no predator in sight chooses exactly as before.)
    const threat = threatAt(world, profile, animal, start, hoursAt, centre, radius);
    if (threat) {
        const wary = rng(hashString(`${animal.id}#wary#${slot}`));
        const away = {x: centre.x + ((centre.x - threat.x) / threat.d) * radius * 0.7, z: centre.z + ((centre.z - threat.z) / threat.d) * radius * 0.7};
        // (A member a little to its own side of the line off the predator: not all of a group's watchers on that line.)
        const spot = rangeSpot(world, profile, groupAnimal, group ? memberSide(away, animal, group.rank, radius * 0.6) : away, Math.max(radius * 0.25, 0.5), wary);
        return {doing: "watch", to: spot, mode: aquatic(profile) ? "water" : profile.move === "fly" ? "air" : "ground", stay: stayBeats("watch", wary, null), face: Math.atan2(threat.x - spot.x, threat.z - spot.z)};
    }
    // Group life (`behaviour-group.ts`): a huddle, a sentinel's post, the roost's dusk gathering, a clay lick, of the animals aboard together.
    const grouped = groupIntent({world, profile, animal, slug: profile.slug, start, hours, centre, radius, kit: KIT});
    if (grouped) return {doing: grouped.doing as ArkDoing, to: grouped.to, mode: grouped.mode, stay: [], recipe: grouped.recipe, ...(grouped.face !== undefined ? {face: grouped.face} : {})};
    if (watchTurn) {
        // At the group's edge, facing out.
        const spot = rangeSpot(world, profile, groupAnimal, own, radius * (group ? 0.3 : 0.9), random);
        return {doing: "watch", to: spot, mode: aquatic(profile) ? "water" : "ground", stay: stayBeats("watch", random, null)};
    }
    // A flocking species' member flies with its leader when its leader is in the air (most of the time, not always).
    // A school keeps together nearly always (a loose cluster round its leader).
    if (group && FLOCKING.has(profile.social) && (flyer || aquatic(profile)) && random() < (aquatic(profile) ? 0.9 : 0.75)) {
        const lead = leaderIntentAt(world, group, start + 1, hoursAt);
        // Its place is by its leader; what it does there is its own (a school's fish feed or cruise, a flock's birds fly),
        // so a school is one shape but not one state (problem 7).
        if ((lead.mode === "air" || (aquatic(profile) && lead.mode === "water")) && lead.to) {
            const own: ArkDoing = lead.mode === "air" ? "fly" : random() < 0.45 ? "forage" : "swim";
            return {doing: own, to: null, mode: lead.mode, stay: [], follow: true};
        }
    }
    // Young play near their group.
    if (animal.young && group && random() < 0.45) {
        return {doing: "play", to: rangeSpot(world, profile, groupAnimal, own, Math.max(radius * (group ? 0.3 : 0.5), 1), random), mode: aquatic(profile) ? "water" : "ground", stay: stayBeats("play", random, null)};
    }
    // Its own choice; a group member is a little less likely to do just what its leader does now.
    const leaderDoing = group ? leaderIntentAt(world, group, start + 1, hoursAt).doing : null;
    let behaviour = rhythmPick(profile, animal, slot, hours, random(), personality, leaderDoing as ArkBehaviour | null);
    // A browser's grazing is at bushes and trees.
    let doing: ArkDoing = behaviour as ArkDoing;
    if ((behaviour === "graze" || behaviour === "forage") && (profile.diet === "browser" || profile.diet === "fruit") && walks(profile) && !flyer) doing = "browse";
    else if (behaviour === "graze" || (behaviour === "forage" && profile.diet === "grazer")) doing = "graze";
    // Lane CLIMB (the owner, 2026-12-01: "common wall geckos should often be on walls not the ground"): a wall dweller
    // (`wall-climb.ts`, from its data) spends most of its waking slots on a wall near it, a house's face or a rock's, and
    // at night most of those at a lit wall where the moths come; the ground only to cross to it. Its own seeded stream:
    // every other animal chooses exactly as before.
    if (wallDweller(profile) && WALL_DAY_BEHAVIOURS.has(behaviour) && !flyer) {
        const wallRandom = rng(hashString(`${animal.id}#wall#${slot}`));
        if (wallRandom() < WALL_DAY_SHARE) {
            const dark = hours < 6.5 || hours > 19;
            const reach = Math.min(Math.max(radius * 1.4, WALL_REACH), rangeCap(profile, animal));
            const lit = dark && wallRandom() < WALL_LIGHT_SHARE ? wallPlaceNear(world, centre, animal.length, ["porch_light"], Math.min(reach * 1.5, 30), wallRandom, animal.keep ?? null) : null;
            const spot = lit ?? wallPlaceNear(world, own, animal.length, ["house_wall", "rock_face"], reach, wallRandom, animal.keep ?? null);
            if (spot) return {doing: behaviour === "wander" ? "forage" : (behaviour as ArkDoing), to: spot, mode: "surface", stay: stayBeats((behaviour === "wander" ? "forage" : behaviour) as ArkDoing, wallRandom, null)};
        }
    }
    // A recipe from its stored behaviours may take this slot (a perch by the water to fish from, its nest, bare ground).
    const planned = recipeIntent({world, profile, animal, slug: profile.slug, slot, start, hours, behaviour, doing, centre, radius, kit: KIT, socialPull: animal.kept ? undefined : rhythmChoice(profile, animal.thrive, animal.condition)?.socialPull});
    // (Lane MA3: one that walks or swims first takes a recipe up by air, a nest in a tree, only as often as it flies.)
    if (planned && !(planned.mode === "air" && !airAllowed(profile, animal, slot))) return {doing: planned.doing as ArkDoing, to: planned.to, mode: planned.mode, stay: [], recipe: planned.recipe};
    // A wading bird (a heron, an egret, a stork, an ibis) stands in the shallows to fish and to rest, its legs in the
    // water (lane MA3: the audit's herons were never in the water but for a minute's spear). Its own seeded stream.
    if (profile.water === "wader" && WADING.has(behaviour) && rng(hashString(`${animal.id}#wade#${slot}`))() < WADE_SHARE) {
        const shallows = shallowsNear(world, animal, centre, Math.min(Math.max(radius * 1.6, 8), 40), slot);
        if (shallows) {
            const wadeRandom = rng(hashString(`${animal.id}#wade-beats#${slot}`));
            // (One that walks first, a rail, a gallinule, walks to its shallows within its walk's reach, and flies further
            // only as often as it flies: lane MA3, a water rail hopped 4-10 m to the shallows 36 times a day.)
            const way = Math.hypot(shallows.x - centre.x, shallows.z - centre.z);
            const far = profile.move === "fly" ? way > Math.max(3, animal.length * 6) : way > walkReach(profile, animal) && airAllowed(profile, animal, slot);
            return {doing: behaviour === "wander" ? "forage" : (behaviour as ArkDoing), to: shallows, mode: flyer && far ? "air" : "ground", stay: stayBeats(behaviour === "forage" || behaviour === "wander" ? "watch" : "rest", wadeRandom, null)};
        }
    }
    if (behaviour === "stalk" && !animal.prey) behaviour = "wander";
    if (behaviour === "stalk") {
        // Towards the edge of its own range on its prey's side, slowly, with pauses; never past its range.
        const dx = animal.prey!.x - animal.home.x;
        const dz = animal.prey!.z - animal.home.z;
        const d = Math.hypot(dx, dz) || 1;
        const reach = homeRadius(profile, animal) * (0.6 + 0.3 * random());
        const at = world.nav.nearest(animal.home.x + (dx / d) * reach, animal.home.z + (dz / d) * reach, "walk", 0.5, 6, maxSlopeOf(animal));
        if (at) return {doing: "stalk", to: groundSpot(world, at.x, at.z), mode: "ground", stay: stayBeats("stalk", random, null)};
        behaviour = "wander";
    }
    const placeKinds = doing === "browse" ? (["shade", "perch_branch"] as ArkInteraction[]) : BEHAVIOUR_PLACES[behaviour];
    if (placeKinds) {
        for (const place of placeKinds) {
            // Anyone may rest in the shade; every other place is the animal's own (a seal's shore, a lizard's rock).
            if (!profile.interactions.includes(place) && !(behaviour === "rest" && place === "shade") && doing !== "browse") continue;
            if (flyer && PERCH_PLACES.has(place) && rimCramped(world, profile, animal, own)) continue;
            const tags = INTERACTION_TAGS[place] ?? [];
            const far = place === "drink_edge" || place === "porch_light";
            const cap = Math.min(rangeCap(profile, animal), group ? rangeCap(group.profile, group.leader) / 2 : Infinity);
            // Water and lights may be a little beyond its usual ground: never more than half again its range (`rangeReach`).
            // (Lane MA3: a duck, a goose or a swan out on its water looks for its bank to rest on up to 20 m off, a slot's
            // swim at a duck's 0.3 m/s: a flock's member searched only its small share of the flock's spread, and its swim
            // reach is its walk clip's, and it never came ashore.)
            const bank = place === "shore" && aquatic(profile) && amphibious(profile) ? 20 : 0;
            const point = placeNear(world, far ? centre : own, animal.length, tags, Math.min(Math.max(far ? Math.min(45, reachOf(profile, animal) / 2, homeRadius(profile, animal) * 1.5) : radius * (group ? 0.5 : 1.4), bank), cap), random(), !flyer, animal.keep ?? null);
            if (point) {
                const up = point.y > topAt(world, point.x, point.z) + 0.5;
                // (Lane MA3: a bird that walks or swims first flies up to a perch, a branch, a ledge only as often as it flies:
                // otherwise it does what it came to do on the ground, the next of its places.)
                if (up && flyer && !airAllowed(profile, animal, slot)) continue;
                // (ARK-CANOPY: a browser that neither climbs nor flies browses what it reaches from the ground: a limb's top
                // 8 m up a tree is no place for a deer. The owner's report of climbers in empty air; the town's roe deer and
                // white-tailed deer stood chewing in the air at their paddock tree's limbs, its trip a walk up to them.)
                if (up && doing === "browse" && !flyer && profile.move !== "climb" && !profile.moves.includes("climb") && point.y > topAt(world, point.x, point.z) + Math.max(animal.length * 1.2, 0.5)) continue;
                // A patch of ground (grass, shade, the water's edge, the litter, a cliff's ledge): each animal stands its own
                // place in it, so a herd spreads over the grass and a colony over its ledges instead of stacking on one
                // point or standing in the ledges' even row.
                const spread = point.tag === "grass" ? 3.2 : point.tag === "shade" || point.tag === "leaf_litter" ? 1.4 : point.tag === "cliff_ledge" ? 1.8 : point.tag === "rock_top" ? 1 : point.tag === "water_edge" ? 0.9 : 0;
                if (spread && !up) {
                    const a = random() * Math.PI * 2;
                    const r = spread * (0.25 + 0.75 * Math.sqrt(random())) * Math.max(Math.min(animal.length, 2), 0.3);
                    const x = point.x + Math.cos(a) * r;
                    const z = point.z + Math.sin(a) * r;
                    // (A bird flies to its spot on a ledge: dry ground is enough, it need not be walkable.)
                    const stands = flyer && (point.tag === "cliff_ledge" || point.tag === "rock_top") ? world.sampler.heightAt(x, z) > surfaceY(world, x, z) + 0.05 : world.nav.walkable(x, z, maxSlopeOf(animal));
                    if (stands && (point.tag !== "water_edge" || world.sampler.heightAt(x, z) > surfaceY(world, x, z) + 0.02)) {
                        return {doing, to: {...groundSpot(world, x, z), point: point.id}, mode: aquatic(profile) ? "water" : profile.surface && point.ny < 0.7 ? "surface" : flyer && (doing === "visit_flowers" || doing === "circle_light") ? "air" : "ground", stay: stayBeats(doing, random, null)};
                    }
                }
                const mode: TripMode = profile.surface && point.ny < 0.7 ? "surface" : flyer && (up || doing === "visit_flowers" || doing === "circle_light") ? "air" : aquatic(profile) ? "water" : "ground";
                return {doing, to: spotOf(point), mode, stay: stayBeats(doing, random, null)};
            }
        }
    }
    switch (behaviour) {
        case "fly":
        case "soar": {
            // A goal: a perch, a feeding spot on the ground, or (a floater) the water.
            const roll = random();
            // A waterbird's flights go from water to water (lane MA3: a coot or a swan never flies off its lake to a
            // tree or a field; it swims to the bank and walks out). Further across its water than its swims go.
            if (aquatic(profile) && flies(profile)) {
                // (MA1 follow-up: a flight for its own sake across its water, a swan's or a goose's commute, about
                // FLY_AWAY_SECONDS at its cruise when the water is that wide and its predators' ranges allow: `flyAwaySpot`.)
                const across = !group && behaviour === "fly" ? flyAwaySpot(world, profile, animal, own, radius, random, true) : null;
                if (across) return {doing: behaviour, to: across, mode: "air", stay: stayBeats("rest", random, null)};
                const water = waterSpot(world, profile, animal, centre.x + (random() - 0.5) * radius * 2.4, centre.z + (random() - 0.5) * radius * 2.4, random);
                // (Where its water is too small for that, or its range too tight (a predator's ground all round), a
                // round: out over the island and back down on its own water, a duck's circuit of its pond. Before,
                // it hopped a metre or two across its pond, up and down like a helicopter, and at its true take-off a
                // hop is swum instead: it never flew at all. `roundRoute`.)
                // (One that swims first with room for a hop inside its range's cap but not for a flight worth its take-off
                // flies MA1's round, at its cruise, only as often as it flies (MA3's `airAllowed`), and else swims there, as
                // its hops across mostly were (`tripFor`): as rounds every time a coot flew off its water 20 times a day.
                // With no room at all, MA1's round, as before.)
                // (Its own range, before a floater's room (`rangeCap`): with none of its own, MA1's round as before.)
                const ownRange = animal.range ?? Infinity;
                if (!group && behaviour === "fly" && profile.move !== "fly" && ownRange >= Math.max(radius, 3) && ownRange < flightWorth(profile, animal) && !airAllowed(profile, animal, slot)) return {doing: "swim", to: water, mode: "water", stay: stayBeats("rest", random, null)};
                if (!group && behaviour === "fly") return {doing: behaviour, to: water, mode: "air", stay: stayBeats("rest", random, null), round: true};
                return {doing: behaviour, to: water, mode: "air", stay: stayBeats("rest", random, null)};
            }
            // (Lane MA3: one that walks first flies across its ground and comes down on it, never up to a perch: else it
            // would fly twice, up and down again.)
            const perch = roll < 0.5 && profile.move === "fly" && !rimCramped(world, profile, animal, own) ? placeNear(world, own, animal.length, perchTags(profile), radius * (group ? 0.5 : 1), random(), false, animal.keep ?? null) : null;
            if (perch) return {doing: behaviour, to: spotOf(perch), mode: "air", stay: stayBeats("perch", random, null)};
            if (roll > 0.88 && floats(profile)) {
                // (Down on water only where there is water: with none near, `waterSpot` is the ground there, a roof gull's
                // the floor of the house under it; lane town birds.)
                const water = waterSpot(world, profile, animal, centre.x + (random() - 0.5) * radius, centre.z + (random() - 0.5) * radius, random);
                if (wet(world, water)) return {doing: behaviour, to: water, mode: "air", stay: stayBeats("rest", random, null)};
            }
            // (MA1: a flight for its own sake goes somewhere worth flying to, about FLY_AWAY_SECONDS at its cruise away
            // (`flyAwaySpot`), out past its everyday range if need be. A group member keeps by its group; a soar sweeps.)
            const away = !group && behaviour === "fly" ? flyAwaySpot(world, profile, animal, own, radius, random) : null;
            if (away) return {doing: behaviour, to: away, mode: "air", stay: stayBeats("forage", random, null)};
            // (Nowhere worth flying to within its range's cap (a predator's ground all round): a round out and back down
            // by where it was, as a waterbird on a small pond flies, not a hop it would walk. A flying insect keeps to its
            // plants.)
            // (Lane TURKEY: a wild burst flyer flies short bursts only, never a round out and back: it flies across its range.)
            const round = !group && behaviour === "fly" && airPaces(profile, animal.length).kind !== "insect" && !burstFlyer(profile.slug, Boolean(animal.kept));
            return {doing: behaviour, to: rangeSpot(world, {...profile, move: "walk", seabed: false}, groupAnimal, own, radius * (group ? 0.3 : 1), random), mode: "air", stay: stayBeats("forage", random, null), ...(round ? {round} : {})};
        }
        case "swim":
        case "dive":
            if (swims(profile)) {
                const water = waterSpot(world, profile, animal, centre.x + (random() - 0.5) * radius * 2, centre.z + (random() - 0.5) * radius * 2, random);
                return {doing: profile.move === "swim" ? "swim" : behaviour, to: water, mode: "water", stay: stayBeats("rest", random, null)};
            }
            return {doing: "rest", to: null, mode: "stay", stay: stayBeats("rest", random, null)};
        case "wander":
        case "forage":
        case "graze":
            return {
                // (A swimmer feeding is foraging, cruising is swimming: its states stay its own, not all "swim".)
                doing: profile.move === "swim" ? (behaviour === "wander" ? "swim" : doing) : behaviour === "wander" && profile.surface ? "crawl" : doing,
                // (Lane MA3: one that walks first keeps its wanders within a walk, never a flight across its range.)
                to: rangeSpot(world, profile, groupAnimal, own, flyer && profile.move === "walk" ? Math.min(radius * (group ? 0.3 : 1), walkReach(profile, animal) * 0.8) : radius * (group ? 0.3 : 1), random),
                mode: aquatic(profile) ? "water" : flyer && profile.move === "fly" ? "air" : profile.surface ? "surface" : "ground",
                stay: stayBeats(doing, random, null)
            };
        default: {
            const stayDoing: ArkDoing = STAY_DOINGS.has(doing) ? doing : "rest";
            // A group member that rests keeps near its group (it walks to it first if it has drifted away).
            if (group) return {doing: stayDoing, to: rangeSpot(world, profile, groupAnimal, centre, radius * 0.6, random), mode: aquatic(profile) ? "water" : "ground", stay: stayBeats(stayDoing, random, null)};
            // A den, burrow, cave, hole or crevice animal mostly rests in it, out of sight (`restingAtRoost`: the runtime's
            // rotation hides the ones resting at home, so one out of sight is plausibly there). Its own seeded stream.
            if (stayDoing === "rest" && ENCLOSED_ROOSTS.has(profile.roost) && rng(hashString(`${animal.id}#den#${slot}`))() < 0.6) {
                const roost = roostOf(world, profile, animal);
                const travel: TripMode = aquatic(profile) ? "water" : flyer && raised(world, roost) ? "air" : profile.surface && roost.ny < 0.7 ? "surface" : "ground";
                return {doing: "rest", to: roost, mode: travel, stay: stayBeats("rest", random, null)};
            }
            return {doing: stayDoing, to: null, mode: "stay", stay: stayBeats(stayDoing, random, null)};
        }
    }
}

const CRUISE: Record<"low" | "mid" | "high", number> = {low: 1.6, mid: 6, high: 14};

/** Whether a stay's steps (a stalk's creep, play's dashes, a step aside) move it at a spot: only on the ground, not raised, not in the water. */
function stepsMove(world: ScheduleWorld, at: Spot): boolean {
    return !raised(world, at) && !wet(world, at);
}

/** Its stay's beats placed in the world from where it arrives (steps and play move it; turns turn it). */
function placeStay(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, at: Spot, yaw0: number, beats: Intent["stay"], seconds: number): {beats: StayBeat[]; finish: Spot} {
    const out: StayBeat[] = [];
    let x = at.x;
    let z = at.z;
    let yaw = yaw0;
    const onGround = stepsMove(world, at);
    for (const beat of beats) {
        if (beat.at > seconds) break;
        // A scan is a look round with the head (its clip and the look chain: `head-look.ts`); the body stays as it stands.
        // (2026-11-11: the body's small glance with each scan, and the arrival turn, added up to over a turn a minute in
        // a grey heron's watch.)
        const glance = 0;
        if (beat.beat !== "scan") yaw += beat.turn ?? 0;
        let dur: number | undefined;
        if ((beat.dx || beat.dz) && onGround) {
            const l = Math.max(animal.length, 0.05);
            // Never further than its walk's pace covers in the step's time: a slow walker takes small steps.
            const stepTime = beat.beat === "play" ? 0.8 : beat.beat === "stalk" ? 2.5 : 1.2;
            const most = (groundLengthsPerSecond(profile) * stepTime) / Math.max(Math.hypot(beat.dx ?? 0, beat.dz ?? 0), 1e-6);
            const k = Math.min(most, 1);
            const nx = x + (Math.sin(yaw) * (beat.dx ?? 0) + Math.cos(yaw) * (beat.dz ?? 0)) * l * k;
            const nz = z + (Math.cos(yaw) * (beat.dx ?? 0) - Math.sin(yaw) * (beat.dz ?? 0)) * l * k;
            // Only onto ground it can walk, and never out of its range (a stalker stops at the edge).
            // (Lane PENKEEP: and a penned one's never out of its keep box: a grazer's steps took it past the inset by the rails.
            // ZOO-FIX: nor an aviary resident's out of its flight room: the dome's circle is inside its keep box.)
            const within = Math.hypot(nx - animal.home.x, nz - animal.home.z) <= Math.max(homeRadius(profile, animal) * 1.6, 2) && (!animal.keep || inKeep(animal.keep, nx, nz)) && (!animal.room || animal.room.inside(nx, nz));
            // (And the step itself clear of everything solid for its body, and where it ends: collisions.)
            const r = bodyRadiusOf(animal, profile.slug);
            // (SURFACES, 2026-12-05: nor into water deeper than it wades: the walk grid's `fits` reads the sea only, so a
            // golden eagle's forage steps took it out onto a v3 pond, and it pecked and preened standing on the water.)
            if (world.nav.fits(nx, nz, bodyReachOf(animal, profile.slug), maxSlopeOf(animal)) && wadeable(world, profile, nx, nz) && within && world.nav.runClear({x, z}, {x: nx, z: nz}, r)) {
                // A step (a stalk is a creep, slow by intent) takes as long as its walk's own pace says, not a fixed
                // 1.2 s: a grazer's step at a fifth of its clip's pace played the walk in slow motion.
                if (beat.beat !== "stalk" && beat.beat !== "play") dur = Math.min(Math.max(Math.hypot(nx - x, nz - z) / (groundLengthsPerSecond(profile) * l), 0.1), stepTime);
                x = nx;
                z = nz;
            }
        }
        out.push(dur === undefined ? {at: beat.at, beat: beat.beat, x, z, yaw: yaw + glance} : {at: beat.at, beat: beat.beat, x, z, yaw: yaw + glance, dur});
    }
    const y = onGround ? topAt(world, x, z) + (at.y - topAt(world, at.x, at.z)) : at.y;
    return {beats: out, finish: {...at, x, y: onGround ? y : at.y, z, yaw}};
}

/** A flock member's place beside its leader this slot, and its leader's trips over the slot. */
/**
 * Lane ELEPHANTS (2026-11-24, the owner: "elephant enclosure glitching when I get close"): where an animal's goal, or a
 * herd member's place by its leader, keeps off on the ground. A herd member keeps off its leader, where the slot starts
 * and ends. One kept with others (`ScheduleAnimal.mates`) keeps off those placed before it (`placeOrder`), where each is
 * at the slot's end. Each spot comes with its body's reach. Before, a forest paddock's elephants were placed a metre or two
 * from their leader and from each other, and its cassowaries' goals went onto a standing elephant. Nothing was checked,
 * and they were drawn inside each other for up to two minutes while the collisions held them between the trees.
 */
function herdAvoid(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, hoursAt: HoursAt): Array<{x: number; z: number; reach: number}> {
    // (Remembered per slot: its goal, its stay and its place by its leader all ask for it.)
    return remember(memoOf(world, hoursAt, animal).apart, slot, () => findApart(world, profile, animal, slot, hoursAt));
}

function findApart(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, hoursAt: HoursAt): Array<{x: number; z: number; reach: number}> {
    const group = animal.group;
    if (flies(profile) || aquatic(profile)) return [];
    const start = slotStart(animal, slot);
    const end = start + SLOT_SECONDS - 0.001;
    const out: Array<{x: number; z: number; reach: number}> = [];
    if (group && !flies(group.profile) && !aquatic(group.profile)) {
        const reach = bodyReachOf(group.leader, group.profile.slug);
        for (const t of [start, end]) {
            const trip = tripAt(world, group.profile, group.leader, t, hoursAt, group.activity);
            for (const at of [basePoseOnTrip(world, trip, t), trip.to, trip.finish]) if (!("aloft" in at && at.aloft) && !raised(world, at as Spot) && !wet(world, at as Spot)) out.push({x: at.x, z: at.z, reach});
        }
    }
    if (animal.mates) {
        const mine = placeOrder(animal);
        for (const m of animal.mates()) {
            if (m.animal.id === animal.id || placeOrder(m.animal) >= mine || flies(m.profile) || aquatic(m.profile)) continue;
            // (Where it goes and where it ends, in each of its slots this one overlaps: its stay's steps can take a
            // grazer some metres from its goal.)
            const reach = bodyReachOf(m.animal, m.profile.slug);
            const first = slotOf(m.animal, start);
            for (let k = first; k <= slotOf(m.animal, end); k++) {
                const to = intent(world, m.profile, m.animal, m.activity, k, hoursAt).to;
                for (const f of [to, mateFinish(world, m.profile, m.animal, m.activity, k, hoursAt)]) {
                    if (f && !raised(world, f) && !wet(world, f)) out.push({x: f.x, z: f.z, reach});
                }
            }
        }
    }
    return out;
}

/**
 * Where a mate's slot ends, for the others keeping off it (`herdAvoid`): as `finishOf` has it, but turned the way it
 * comes in from its goal before as its walk chain has that goal (`looseGoal`), not as kept off its own mates. Lane
 * ELEPHANTS: its finish asked for its goals in the slots before, each kept off its earlier mates, theirs asked for
 * theirs, a slot further back for each animal placed before it. The goal it ends at is its own as placed; only the
 * heading it settles to there may differ, by the nudge its goal before was given.
 */
function mateFinish(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Spot {
    if (!keepsApart(profile, animal)) return finishOf(world, profile, animal, activity, slot, hoursAt);
    return remember(memoOf(world, hoursAt, animal).mateFinishes, slot, () => {
        for (let depth = 0; depth <= (flowsOn() ? 48 : 6); depth++) {
            const k = slot - depth;
            const i = intent(world, profile, animal, activity, k, hoursAt);
            if (i.follow && animal.group) return shadowOf(world, animal, k, hoursAt).finish;
            if (i.to) {
                let before: Spot | null = null;
                for (let back = 1; back <= LOOK_BACK; back++) {
                    const earlier = looseGoal(world, profile, animal, activity, k - back, hoursAt);
                    if (earlier.follow) break;
                    if (earlier.to) {
                        before = earlier.to;
                        break;
                    }
                }
                return placeStay(world, profile, animal, i.to, arrivalYaw(animal, k, i, before), i.stay, Infinity).finish;
            }
        }
        return homeAt(world, profile, animal);
    });
}

/** Its goal in a slot as its walk chain has it (`walkChain`, its goals before kept off no one): what `intent` gives, but loose. */
function looseGoal(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): {to: Spot | null; follow: boolean} {
    const placed = loosePlacedIntent(world, profile, animal, activity, slot, hoursAt);
    if (!placed.to || placed.follow) return {to: placed.to, follow: Boolean(placed.follow)};
    if (flowsOn() && placed.doing !== "sleep" && placed.doing !== "to_roost") {
        const start = slotStart(animal, slot);
        if (flowStillShare(flowSubjectFor(profile, animal, activity, hoursAt), start, start + SLOT_SECONDS) >= FLOW_STILL_SHARE) return {to: null, follow: false};
    }
    if (!walksGoals(profile)) return {to: placed.to, follow: false};
    const start = (Math.floor(slot / WALK_BLOCK) - WALK_LEAD) * WALK_BLOCK;
    return {to: walkChain(world, profile, animal, activity, start, hoursAt)[slot - start] ?? placed.to, follow: false};
}

/**
 * The order its enclosure's animals are placed in, each keeping off those before it (`herdAvoid`): a group together,
 * its leader first, then its members, by id. Whatever an animal's place asks for (its leader's trip, an earlier mate's
 * place, and that mate's leader's) comes before it in this order, so nothing asks round in a circle.
 */
function placeOrder(animal: ScheduleAnimal): string {
    return `${animal.group?.leader.id ?? animal.id}|${animal.group ? 1 : 0}|${animal.id}`;
}

type Shadow = {trips: Trip[]; dx: number; dy: number; dz: number; finish: Spot};
/**
 * A herd member's place by its leader in a slot, remembered (pure in its id and slot). Its place keeps off the mates
 * placed before it (`herdAvoid`), whose own finishes ask for their places in turn: unremembered, a paddock of sixteen
 * asked round that chain every frame (the safari close-up's schedule went from 4 to 46 ms a frame).
 */
function shadowOf(world: ScheduleWorld, animal: ScheduleAnimal, slot: number, hoursAt: HoursAt): Shadow {
    return remember(memoOf(world, hoursAt, animal).shadows, slot, () => placeShadow(world, animal, slot, hoursAt));
}

function placeShadow(world: ScheduleWorld, animal: ScheduleAnimal, slot: number, hoursAt: HoursAt): Shadow {
    const group = animal.group!;
    const start = slotStart(animal, slot);
    const end = start + SLOT_SECONDS;
    const random = rng(hashString(`${animal.id}#flock#${slot}`));
    const first = tripAt(world, group.profile, group.leader, start, hoursAt, group.activity);
    const trips = [first];
    if (first.end < end) trips.push(tripAt(world, group.profile, group.leader, first.end, hoursAt, group.activity, first));
    // A loose cluster, never a row: some ahead, some behind, above or below, each its own distance.
    const at = basePoseOnTrip(world, trips[trips.length - 1], end);
    let dx = 0;
    let dz = 0;
    // (Wing to wing: a pairing species' pairs (ranks 2k+1 and 2k+2, `behaviour-group.ts`) share one place in the flock, from
    // their leader's id and a twenty-minute period, and fly a wingspan apart there.)
    const pair = pairSide(group.profile.slug, group.rank);
    const pairRandom = pair ? rng(hashString(`${group.leader.id}#pair#${pair.pair}#${Math.floor(start / 1200)}`)) : null;
    const dy = ((pairRandom ? pairRandom() : random()) - 0.5) * Math.max(animal.length, 0.3) * (aquatic(group.profile) ? 2.4 : 1.6);
    const spread = Math.max(animal.length, 0.3) * (1 + 0.35 * Math.sqrt(group.rank)) * flockTightness(group.profile.slug);
    // (On the ground, a place by its leader it can stand at the slot's end: else it slid to the nearest open cell over
    // the slot's last seconds, sideways or backwards, the default view's sparrow. A few seeded tries, then that.)
    // (On its own bearing from its leader, as a herd member's own side (`memberSide`), each slot a little off it, wider
    // a try at a time: a school's members at random bearings stood in an even row now and then, like the herds.)
    const bearing = group.rank * 2.399963 + ((hashString(`${animal.id}#side`) % 1000) / 1000 - 0.5) * 0.5;
    // (Lane ELEPHANTS: on the ground, a place its body fits at by its reach, inside its keep box, off its leader and the
    // herd-mates placed before it (`herdAvoid`); tried wider a step at a time, and failing that the first walkable try.)
    const ground = !at.aloft && !(at.y < surfaceY(world, at.x, at.z)) && !flies(group.profile);
    const avoid = ground && world.nav.colliders ? herdAvoid(world, group.profile, animal, slot, hoursAt) : [];
    const reach = avoid.length ? bodyReachOf(animal, group.profile.slug) : 0;
    const fitsHere = (x: number, z: number) =>
        avoid.every((b) => Math.hypot(x - b.x, z - b.z) >= reach + b.reach) && (!animal.keep || inKeep(animal.keep, x, z)) && (!animal.room || animal.room.inside(x, z)) && world.nav.fits(x, z, reach, maxSlopeOf(animal)) && wadeable(world, group.profile, x, z);
    let fallback: {dx: number; dz: number} | null = null;
    const tries = avoid.length ? 12 : 6;
    for (let attempt = 0; attempt < tries; attempt++) {
        const a = pair ? (pair.pair + 1) * 2.399963 + (pairRandom!() - 0.5) * 0.5 : bearing + (random() - 0.5) * (0.7 + attempt * 0.6);
        const d = pair ? (0.8 + pairRandom!() * 2.2) * Math.max(animal.length, 0.3) * (1 + 0.35 * Math.sqrt(2 * pair.pair + 1)) : (0.8 + random() * 2.2) * spread;
        dx = Math.cos(a) * d;
        dz = Math.sin(a) * d;
        if (pair) {
            dx += pair.side * Math.cos(a + Math.PI / 2) * Math.max(animal.length, 0.3) * 0.55;
            dz += pair.side * Math.sin(a + Math.PI / 2) * Math.max(animal.length, 0.3) * 0.55;
        }
        if (avoid.length) {
            // (Wider each try past the sixth: an elephant by its leader needs four metres or so.)
            if (attempt >= 6) {
                dx *= 1 + 0.3 * (attempt - 5);
                dz *= 1 + 0.3 * (attempt - 5);
            }
            if (fitsHere(at.x + dx, at.z + dz)) {
                fallback = null;
                break;
            }
            if (!fallback && world.nav.walkable(at.x + dx, at.z + dz)) fallback = {dx, dz};
            if (attempt === tries - 1 && fallback) ({dx, dz} = fallback);
            continue;
        }
        if (at.aloft || at.y < surfaceY(world, at.x, at.z) || world.nav.walkable(at.x + dx, at.z + dz)) break;
    }
    const fx = at.x + dx;
    const fz = at.z + dz;
    let finish: Spot;
    if (at.aloft) finish = {x: fx, y: at.y + dy, z: fz, nx: 0, ny: 1, nz: 0, point: null};
    else if (at.y < surfaceY(world, at.x, at.z) || wet(world, {x: fx, z: fz})) {
        const top = surfaceY(world, fx, fz);
        finish = {x: fx, y: Math.min(Math.max(at.y + dy, world.sampler.heightAt(fx, fz) + 0.2), at.y >= surfaceY(world, at.x, at.z) - 0.01 ? top : top - 0.15), z: fz, nx: 0, ny: 1, nz: 0, point: null};
    }
    else {
        const landed = world.nav.nearest(fx, fz, "walk", 0.5, 4) ?? {x: fx, z: fz};
        finish = groundSpot(world, landed.x, landed.z);
    }
    return {trips, dx, dy, dz, finish};
}

/**
 * Its time at its destination, placed in the world: the beats from where it arrives, turned to a seeded heading
 * (so where it ends never depends on the way it came), and where it is when they are done.
 */
function settle(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number, now: Intent, activity: ArkBehaviourProfile["activity"] | null | undefined, hoursAt: HoursAt): {beats: StayBeat[]; finish: Spot} | null {
    if (!now.to) return null;
    // It arrives facing the way it came: from its last goal to this one (within about 10 degrees, seeded), so it doesn't
    // turn round on arriving. (Its last goal, not where its last slot ended, which would chain back through every slot;
    // with no goal in the last six slots, roughly its way out from home. Where its route came in some other way, a
    // landing after a wide soar say, it keeps the way it came in and turns to this at TURN_RATE: poseOnTrip.)
    return placeStay(world, profile, animal, now.to, arrivalYaw(animal, slot, now, lastGoal(world, profile, animal, activity, slot, hoursAt)), now.stay, Infinity);
}

/** The heading it settles to at a goal: from the goal before (within about 10 degrees, seeded), else from home. */
function arrivalYaw(animal: ScheduleAnimal, slot: number, now: Intent, before: Spot | null): number {
    const to = now.to!;
    // (Still where its last goal was, asleep at its roost slot after slot: the same heading as long as it stays, seeded by
    // the place, not the slot. 2026-11-12: a sleeping zebra turned to a new heading every slot, and its foal at heel,
    // whose place turns with hers, swung round her and slid backwards.)
    const still = before !== null && Math.hypot(to.x - before.x, to.z - before.z) <= 0.5;
    const roll = rng(hashString(still ? `${animal.id}#yaw#at#${Math.round(to.x * 2)},${Math.round(to.z * 2)}` : `${animal.id}#yaw#${slot}`))();
    const from = before && !still ? before : animal.home;
    const away = Math.hypot(to.x - from.x, to.z - from.z);
    return now.face ?? to.heading ?? (away > 0.5 ? Math.atan2(to.x - from.x, to.z - from.z) + (roll - 0.5) * (from === before ? 0.3 : 1.2) : roll * Math.PI * 2);
}

/** Where its last slots were going (the nearest of the four before with a goal), or null. Pure in (id, slot). */
function lastGoal(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt): Spot | null {
    for (let back = 1; back <= LOOK_BACK; back++) {
        const earlier = intent(world, profile, animal, activity, slot - back, hoursAt);
        if (earlier.follow) return null;
        if (earlier.to) return earlier.to;
    }
    return null;
}

/** Where a slot ends, worked out the same way by every caller (from its intent alone: never from the route there). */
function finishOf(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt, depth = 0): Spot {
    // (Remembered for the first ask (pure in its id and slot): a mate's finish is asked for by each animal placed after it.)
    if (depth === 0) return remember(memoOf(world, hoursAt, animal).finishes, slot, () => findFinish(world, profile, animal, activity, slot, hoursAt, 0));
    return findFinish(world, profile, animal, activity, slot, hoursAt, depth);
}

function findFinish(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt, depth: number): Spot {
    const i = intent(world, profile, animal, activity, slot, hoursAt);
    if (i.follow && animal.group) return shadowOf(world, animal, slot, hoursAt).finish;
    const settled = settle(world, profile, animal, slot, i, activity, hoursAt);
    if (settled) return settled.finish;
    // (With behaviour flows a still stretch is goal-less slots in a row, a long graze: looked back further.)
    if (depth < (flowsOn() ? 48 : 6)) return finishOf(world, profile, animal, activity, slot - 1, hoursAt, depth + 1);
    return homeAt(world, profile, animal);
}

/** The trip an animal is on at a world time (pure: the same for every viewer). */
/**
 * Its behaviour flow's subject (pilot, `flows/scene-adapter.ts`): a flock's member wakes by its leader's hours and sleep, and
 * is up through its own first two hours aboard (never through its leader's: one just arrived wakes nobody else).
 */
function flowSubjectFor(profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, hoursAt: HoursAt) {
    const flock = animal.group && flowParamsFor(profile.slug)?.flock ? animal.group : null;
    const awake = flock ? (e: number) => newcomerAwake(animal.newcomer, e, SLOT_SECONDS) || awakeAt(flock.profile, flock.activity, hoursAt(e), flock.leader.sleep) : (e: number) => awakeIn(profile, activity, animal, e, hoursAt);
    return flowSubjectOf(animal, profile.slug, hoursAt, awake);
}

export function tripAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null, previous?: Trip | null): Trip {
    const slot = slotOf(animal, epochSeconds);
    return remember(memoOf(world, hoursAt, animal).trips, slot, () => {
        const now = intent(world, profile, animal, activity, slot, hoursAt);
        const trip = tripFor(world, profile, animal, activity, slot, hoursAt, now, previous && previous.slot === slot - 1 ? previous.finish : null);
        // (Behaviour flows, pilot, behind their switch: what it does where it stands, from its flow. `flows/scene-adapter.ts`.)
        return flowsOn() ? flowTrip(trip, flowSubjectFor(profile, animal, activity, hoursAt)) : trip;
    });
}

/**
 * What it sets out to do in the slot at a world time: the slot's goal (its doing and recipe, as its trip will have
 * them), not the route there, so it costs no path. The tap card's "Now" and "Next", its own log and the live log's
 * moments read this (`animal-status.ts`). Pure, the same for every viewer; remembered with the trips.
 */
export type SlotPlan = {
    slot: number;
    start: number;
    end: number;
    doing: ArkDoing;
    recipe: string | null;
    mode: TripMode;
    follow: boolean;
    /** Watching a predator it saw (the shared wariness). */
    wary: boolean;
    /**
     * Its stay's steps cannot move it where it goes (in the water, or up off the ground: `stepsMove`), so it holds still
     * there: a stalk there is a wait (an eel or a pike lying in wait), not a creep.
     */
    still: boolean;
};
/**
 * PERF 12-18 (perf audit 12-17, B4): whether its slot's plan at a moment is worked out already (`slotPlanAt` then costs
 * next to nothing), and working it out ahead: the plan `slotPlanAt` reads, remembered as it remembers it. The live log's
 * moments ask every subject's plan at once (`pickMoment`); cold, that was one task of 0.3 to 0.95 s.
 */
export function slotPlanKnown(world: ScheduleWorld, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt): boolean {
    return memoOf(world, hoursAt, animal).placed.has(slotOf(animal, epochSeconds));
}
export function warmSlotPlan(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): void {
    placedIntent(world, profile, animal, activity, slotOf(animal, epochSeconds), hoursAt);
}

export function slotPlanAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): SlotPlan {
    const slot = slotOf(animal, epochSeconds);
    const plan = placedIntent(world, profile, animal, activity, slot, hoursAt);
    const start = slotStart(animal, slot);
    return {slot, start, end: start + SLOT_SECONDS, doing: plan.doing, recipe: plan.recipe ?? null, mode: plan.mode, follow: Boolean(plan.follow), wary: plan.doing === "watch" && plan.face !== undefined, still: plan.to ? !stepsMove(world, plan.to) : true};
}

// MARK: Memo

/**
 * Intents and trips, remembered per world, clock and animal for the last few dozen slots: a group's members, its
 * leader's flock and a predator's spacing all ask for the same leader's slot many times. Pure results, so this
 * changes nothing but the time taken. `forgetSchedules` after an animal's home, group or range changes.
 */
type Memo = {intents: Slots<Intent>; raw: Slots<Intent>; placed: Slots<Intent>; chains: Slots<Array<Spot | null>>; trips: Slots<Trip>; shadows: Slots<Shadow>; finishes: Slots<Spot>; loose: Slots<Intent>; apart: Slots<Array<{x: number; z: number; reach: number}>>; mateFinishes: Slots<Spot>};
let memos = new WeakMap<ScheduleWorld, WeakMap<HoursAt, WeakMap<ScheduleAnimal, Memo>>>();
function memoOf(world: ScheduleWorld, hoursAt: HoursAt, animal: ScheduleAnimal): Memo {
    let byClock = memos.get(world);
    if (!byClock) memos.set(world, (byClock = new WeakMap()));
    let byAnimal = byClock.get(hoursAt);
    if (!byAnimal) byClock.set(hoursAt, (byAnimal = new WeakMap()));
    let memo = byAnimal.get(animal);
    // (DRAG-1: one forgotten on its own since: its plans start again, the others' stay.)
    if (memo && forgotten.has(animal)) {
        forgotten.delete(animal);
        memo = undefined;
    }
    if (!memo) byAnimal.set(animal, (memo = {intents: new Map(), raw: new Map(), placed: new Map(), chains: new Map(), trips: new Map(), shadows: new Map(), finishes: new Map(), loose: new Map(), apart: new Map(), mateFinishes: new Map()}));
    return memo;
}
/** A memo's slots, each with when it was last asked for (`remember`). */
type Slots<T> = Map<number, {v: T; t: number}>;
let asked = 0;
function remember<T>(map: Slots<T>, slot: number, make: () => T): T {
    const hit = map.get(slot);
    if (hit !== undefined) {
        // (Asked for again: stamped, the last to go. A stamp, not the Map's order: a delete and set on every hit, the
        // trips asked for many times a frame, was most of a zoo's steady schedule time.)
        hit.t = ++asked;
        return hit.v;
    }
    const value = make();
    map.set(slot, {v: value, t: ++asked});
    if (map.size > 64) {
        // Drop the slots asked for least lately. (Lane ELEPHANTS: not the slots furthest from this one. A look back
        // through a long graze (`finishOf`, up to 48 slots) or a herd-mate's place several slots back (`herdAvoid`) then
        // dropped the slots being drawn, worked out again on the next frame: the safari close-up's schedule at 20 to
        // 46 ms a frame.)
        Array.from(map.entries()).sort((x, y) => x[1].t - y[1].t).slice(0, map.size - 48).forEach(([key]) => map.delete(key));
    }
    return value;
}
/** How many times the schedules have been forgotten (`forgetSchedules`): a cache of plans made before a change is stale. */
let generation = 0;
export function scheduleGeneration(): number {
    return generation;
}
/**
 * DRAG-1: animals whose home, group or range changed in a re-layout forget their plans; the rest keep theirs (a
 * re-layout that changed nothing for them no longer makes every schedule work its day out again in one frame).
 */
let forgotten = new WeakSet<ScheduleAnimal>();
export function forgetSchedulesOf(animals: readonly ScheduleAnimal[]) {
    generation++;
    for (const animal of animals) forgotten.add(animal);
    forgetRecipes();
}
export function forgetSchedules() {
    forgotten = new WeakSet();
    generation++;
    memos = new WeakMap();
    roosts = new WeakMap();
    forgetRecipes();
}

function tripFor(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, activity: ArkBehaviourProfile["activity"] | null | undefined, slot: number, hoursAt: HoursAt, now: Intent, knownFrom: Spot | null): Trip {
    const start = slotStart(animal, slot);
    const end = start + SLOT_SECONDS;
    const from = knownFrom ?? finishOf(world, profile, animal, activity, slot - 1, hoursAt);
    const random = rng(hashString(`${animal.id}#route#${slot}`));
    const cruise = profile.altitude ? CRUISE[profile.altitude] : 0;
    const base = {slot, doing: now.doing, start, end, from, cruise, shadow: null as Trip["shadow"], recipe: now.recipe ?? null, owner: {animal, profile, slug: profile.slug, activity, hoursAt} as TripOwner, ...(now.doing === "watch" && now.face !== undefined ? {wary: true} : {})};

    // A flock member with its leader in the air: catch up, then fly at its side (its own place in the flock, new each slot).
    if (now.follow && animal.group) {
        const shadow = shadowOf(world, animal, slot, hoursAt);
        const finish = shadow.finish;
        const pace = groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05);
        const leaderAt = (t: number) => basePoseOnTrip(world, shadow.trips.find((trip) => t >= trip.start && t < trip.end) ?? shadow.trips[shadow.trips.length - 1], t);
        // (MA1) A flock takes off together: when its leader's flight is still to come in the slot, it waits where it is
        // and goes up with its leader, the leader's own run, climb and speed, easing from where it stood into its place
        // by its leader (`lead0`). Its leader already up, it flies up to its place at its own paces.
        let off: number | null = null;
        if (now.mode !== "water") {
            for (const trip of shadow.trips) {
                let at = trip.start;
                for (const leg of trip.legs) {
                    if (leg.mode === "air" && at + leg.seconds > start) {
                        off = at;
                        break;
                    }
                    at += leg.seconds;
                }
                if (off !== null) break;
            }
        }
        if (off !== null && off >= start && off < end - 3) {
            const wait = off - start;
            const lead = leaderAt(off);
            const legs: Leg[] = [];
            if (wait > 0.05) legs.push({mode: "pause", from, to: from, path: null, length: 0, seconds: wait, beat: "pause", yaw: from.yaw ?? lead.yaw});
            legs.push({mode: "shadow", from, to: finish, path: null, length: 0, seconds: SLOT_SECONDS - wait, beat: "fly", pace, lead0: {x: from.x - lead.x, y: from.y - lead.y, z: from.z - lead.z}});
            return {...base, mode: "air", arrive: end, to: finish, finish, path: null, legs, stay: [], length: 0, running: false, shadow: {trips: shadow.trips, dx: shadow.dx, dy: shadow.dy, dz: shadow.dz}};
        }
        let catchUp = 6;
        const joinAt = (t: number): Spot => {
            const joined = shadowPoint(world, leaderAt(start + t), shadow, start + t, 0);
            return {x: joined.x, y: joined.y, z: joined.z, nx: 0, ny: 1, nz: 0, point: null};
        };
        let join = joinAt(catchUp);
        const paces = airPaces(profile, animal.length);
        if (now.mode !== "water") {
            // (MA1: its leader already up, it meets it where its leader will be once it is at speed itself: the first
            // moment, every half second from 2 s to 16 s, it can get there at its take-off's acceleration averaging at
            // least 0.6 of its cruise; else as soon as its acceleration lets it.)
            let found = false;
            for (let t = 2; t <= 16 && !found; t += 0.5) {
                const at = joinAt(t);
                const d = Math.hypot(at.x - from.x, at.z - from.z);
                if (d / t >= 0.6 * paces.cruise && t >= Math.sqrt((2 * d) / paces.accel)) {
                    catchUp = t;
                    join = at;
                    found = true;
                }
            }
            if (!found) {
                catchUp = Math.min(Math.max(Math.sqrt((2 * Math.hypot(join.x - from.x, join.z - from.z)) / paces.accel), 1.5), 16);
                join = joinAt(catchUp);
            }
        }
        const flat = Math.hypot(join.x - from.x, join.z - from.z);
        // (MA1: its leader not up in the air where it joins it (down already, or not off yet): it walks or swims there.)
        const afoot = now.mode !== "water" && !leaderAt(start + catchUp).aloft;
        const joinWet = wet(world, join);
        // (SPECIES-ANIM-B2, 2026-11-24: its walk to its leader goes the nav's way round, as every other walk does: a
        // greater flamingo's straight 120 m catch-up from its wetland ran through the hamlet, over two garden pickets.)
        const swimsUp = now.mode === "water" || (afoot && joinWet && wet(world, from));
        const footWay = afoot && !swimsUp ? world.nav.path(from, join, "walk", 0.5, 900, maxSlopeOf(animal), bodyRadiusOf(animal, profile.slug)) : null;
        if (footWay && footWay.length && Math.hypot(footWay[footWay.length - 1].x - join.x, footWay[footWay.length - 1].z - join.z) > 0.01) footWay.push({x: join.x, z: join.z});
        const footLength = footWay && footWay.length >= 2 ? pathLength(footWay) : flat;
        const legs: Leg[] = [
            swimsUp
                ? {mode: "water", from, to: join, path: [from, join], length: flat, seconds: catchUp, beat: "swim"}
                : afoot
                  ? {mode: "ground", from, to: join, path: footWay && footWay.length >= 2 ? footWay : [from, join], length: footLength, seconds: Math.max(catchUp, footLength / Math.max(pace, 0.05)), beat: "walk"}
                  : {mode: "air", from, to: join, path: [from, join], length: flat, seconds: catchUp, beat: "fly", cruise: Math.max(cruise * 0.5, 1), plan: catchUpPlan(paces, flat, catchUp, Math.max(cruise * 0.5, 1))},
        ];
        legs[0].seconds = Math.min(legs[0].seconds, SLOT_SECONDS - 4);
        legs.push({mode: "shadow", from: join, to: finish, path: null, length: 0, seconds: SLOT_SECONDS - legs[0].seconds, beat: "fly", pace});
        return {...base, mode: now.mode === "water" ? "water" : "air", arrive: end, to: finish, finish, path: null, legs, stay: [], length: 0, running: false, shadow: {trips: shadow.trips, dx: shadow.dx, dy: shadow.dy, dz: shadow.dz}};
    }

    // (ZOO-FIX: a kept flyer's goal is inside its flight room already, `intoRoom`; its flights are planned in it.)
    const flightRoom = animal.room ?? null;
    const to = now.to ?? from;
    let mode = now.mode;
    if (!now.to || (Math.hypot(to.x - from.x, to.z - from.z) < 0.05 && Math.abs(to.y - from.y) < 0.05)) mode = "stay";
    // Up off the ground at either end (a branch, a wall, a rock top): a flyer flies it, anything else climbs it.
    if ((mode === "ground" || mode === "water") && (raised(world, from) || raised(world, to))) mode = flies(profile) ? "air" : "surface";
    const pace = profile.creep ?? groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05);
    // A bird walks a few steps; further than that it flies, once the flight is worth it (MA1: a way so short its flight
    // would average under about 0.4 of its cruise, `WALK_SHARE` of what its take-off and landing lose at half a g, is
    // walked, waded or swum when it gets there that way in under WALK_INSTEAD s). A flyer's own way to a spot nearby
    // is walked or swum the same, one for its own sake too (not a soar, nor up to or down from a raised spot): a goose
    // "flew" 1 m hops across its pond, a heron 5 m hops along its shallows at a fifth of its cruise.
    const wetFrom = wet(world, from);
    const wetTo = wet(world, to);
    const shallow = (p: Spot) => !wet(world, p) || surfaceY(world, p.x, p.z) - world.sampler.heightAt(p.x, p.z) < Math.max(animal.length, 0.05) * 0.5;
    const swimsThere = swims(profile) && (wetFrom || wetTo) && (amphibious(profile) || (wetFrom && wetTo));
    const wadesThere = walks(profile) && shallow(from) && shallow(to);
    // (MA1 follow-up, decision 285: a light bird that flies first, under a kilo (it speeds up at more than half a g,
    // `flightAccelOf`), a sparrow, a fruit dove, a parrot, hop-flies its short ways as before: a few steps walked
    // (`HOP_LENGTHS` of its lengths, a metre at least) and anything further flown, below its cruise if need be, never
    // walking a way it meant to fly: walking them cost those species most of their time in the air. A flying insect
    // keeps to its plants on the wing. A heavy one, a heron, a pelican, an eagle, walks its short ways as a bird that
    // walks or swims first does: at half a g its 6 to 40 m flights averaged a fifth to a third of its cruise.)
    const insectFlyer = flies(profile) && airPaces(profile, animal.length).kind === "insect";
    const firstFlyer = flies(profile) && (insectFlyer || (profile.move === "fly" && airPaces(profile, animal.length).accel > FLIGHT_ACCEL_MAX));
    // (A round is flown: it is all flight, `roundRoute`.)
    const round = Boolean(now.round && mode === "air" && !flightRoom);
    if (flies(profile) && (mode === "ground" || (!insectFlyer && !round && mode === "air" && now.doing !== "soar" && !raised(world, from) && !raised(world, to) && (swimsThere || wadesThere)))) {
        const flatWay = Math.hypot(to.x - from.x, to.z - from.z);
        const paces = airPaces(profile, animal.length);
        const swimming = wetFrom && wetTo && swimsThere && !(wadesThere && !swims(profile));
        // (Swimming at its own swimming pace, `swimSpeedOf`, lane MA3 water 2: at its walk clip's, a coot's 0.15 m/s,
        // anything over 3 m was flown, a teal hopping 6 m across its stream.)
        const own = swimming ? swimSpeedOf(profile, animal.length) : pace;
        const walkMost = firstFlyer ? Math.max(1, animal.length * HOP_LENGTHS) : Math.max(3, animal.length * HOP_LENGTHS, Math.min(WALK_SHARE * flightLoss(paces, wetFrom ? paces.runWater : paces.runGround, wetTo ? paces.skiWater : 0), own * WALK_INSTEAD));
        // A bird walks a few steps; further than that it flies. One that walks or swims first (a pigeon, a peafowl, a coot
        // on the bank) walks wherever its feet take it in the slot, and flies only further, and only as often as it flies
        // (lane MA3: the audit's peafowl took off 34 times an hour). A ground way becomes a flight only when both MA1's
        // rule (worth the flight) and MA3's (beyond its walk reach, a flight allowed this slot) hold.
        const ma3Flies = flatWay > (profile.move === "fly" ? Math.max(3, animal.length * 6) : walkReach(profile, animal)) && airAllowed(profile, animal, slot);
        const meant = mode;
        mode = flatWay > walkMost && (mode !== "ground" || ma3Flies) ? "air" : swimming ? "water" : "ground";
        // (A short way is walked only where its feet get there by about that way, in its time; else it flies it, if it
        // meant to or may fly this slot (MA3's `airAllowed`): a fish eagle's 9 m and 14 m across an inlet were 197 m and
        // 177 m walks round it, past a mallard's water.)
        // (A hop under six of its lengths, MA1's floor, decision 285, is walked the long way round, not flown: a fish
        // eagle's 3.4 m stalk round a pool's edge, 2026-11-17.)
        if (mode === "ground" && flatWay > 3 && (meant === "air" || airAllowed(profile, animal, slot))) {
            const onFoot = world.nav.path(from, to, "walk", 0.5, 900, maxSlopeOf(animal), bodyRadiusOf(animal, profile.slug), onSurface(to.point));
            const end = onFoot[onFoot.length - 1];
            const way = pathLength(onFoot);
            // (Its feet cannot get there: it flies. They can, the long way round: it flies only past six of its lengths.)
            if (!end || Math.hypot(end.x - to.x, end.z - to.z) > 0.5 || (flatWay > Math.max(3, animal.length * 6) && (way > Math.max(flatWay * 1.6, 3) || way > own * WALK_INSTEAD))) mode = "air";
        }
    }

    // (0.85-1.2 of its walk's own pace: its clip plays at 0.85-1.2 its rate.)
    const speed = pace * (0.85 + 0.35 * random());
    // In the air and the water at its own pace (the walk clip's cap is for its feet).
    // (A swimmer over a metre long at true size: counted in √L, not L, or a 14 m humpback cruised at 16 m/s. Motion pass §3.)
    const freeSpeed = freeBodyLengthsPerSecond(profile) * (profile.move === "swim" ? swimPaceLength(animal.length) : Math.max(animal.length, 0.05)) * (speed / pace);
    // (In the water at its own swimming pace, not its walk clip's: `swimSpeedOf`, lane MA3 water 2.)
    const swimSpeed = swimSpeedOf(profile, animal.length) * (speed / pace);
    const legs: Leg[] = [];
    /** A walk's path; one its search gave up on (a long way round) on the same stretch of ground is searched further. */
    // (Its body's width: every run of its paths keeps clear of everything solid for it: collisions.)
    const bodyR = bodyRadiusOf(animal, profile.slug);
    // (Lane ELEPHANTS: penned, its way inside its keep box. The walk grid knows only the fence, so a giraffe's way along
    // its paddock's side ran a metre outside the box. The bound held its body at the box's edge, against a solid there,
    // and the collisions' way out of the solid swapped sides as it turned: 3.3 m in a frame.)
    const box = animal.keep ?? null;
    // (Only a way that starts and ends in the box: one that leaves it on purpose, an alligator's into its river, is its own.)
    // (WORLD-TOWN: and a kept flyer's walk inside its flight room, as its flights are: a palm cockatoo's way round a
    // trunk by the dome's drum ran 0.6 m past its room, and the dome's bound pinned it there.)
    const walkRoom = animal.room ?? null;
    const kept = (path: NavPoint[]): NavPoint[] => {
        if (path.length < 2) return path;
        const first = path[0];
        const last = path[path.length - 1];
        let out = path;
        if (box && inKeep(box, first.x, first.z) && inKeep(box, last.x, last.z)) out = out.map((p) => (inKeep(box, p.x, p.z) ? p : {...p, ...intoKeep(box, p.x, p.z)}));
        if (walkRoom && walkRoom.inside(first.x, first.z) && walkRoom.inside(last.x, last.z)) out = out.map((p) => (walkRoom.inside(p.x, p.z) ? p : {...p, ...walkRoom.into(p.x, p.z)}));
        return out;
    };
    const walkPath = (a: Spot, b: Spot, nodes: number): NavPoint[] => {
        const slope = maxSlopeOf(animal);
        const onto = onSurface(b.point);
        const path = world.nav.path(a, b, "walk", 0.5, nodes, slope, bodyR, onto);
        const end = path[path.length - 1];
        if (Math.hypot(end.x - b.x, end.z - b.z) < 0.01) return kept(path);
        const region = world.nav.region(a.x, a.z, slope, bodyR);
        return kept(region >= 0 && region === world.nav.region(b.x, b.z, slope, bodyR) ? world.nav.path(a, b, "walk", 0.5, 12000, slope, bodyR, onto) : path);
    };
    // (Lane PC-FEEL: the low logs and rocks its kind can jump it jumps, as a steered one does, not always round them.)
    const jump = jumpOf(abilitiesOf(profile.slug));
    // (PC-FEEL signature movement 14: a porpoiser's leaps on a fast water leg, the steered mover's rule: `wild-hurdles.ts`.)
    const porpoise = abilitiesOf(profile.slug).porpoise;
    const leaps = (path: NavPoint[]) => leapOver(world.nav, (x, z) => world.sampler.heightAt(x, z), path, jump, bodyR, maxSlopeOf(animal));
    // (Lane SURFACES, resume14 item 2.6: a goat or an ibex takes the steep rock its walk can't, ledge to ledge, each face one
    // jump within its reach, as a steered one does: `wild-ledges.ts`. Kept only when it saves walking or is the only way.)
    const ledgeReach = jump && ledgeJumper(profile.slug) ? jumpArc(jump, 1, 1) : null;
    // (Goat item b: and between the ground and a raised place on a rock, its cliff roost, bound by bound on its feet, as a
    // steered one springs up a face's foot (`ark-control/ledge-jump.ts`): never a climb belly to the rock nor a ramp
    // through the air. Not into a tree, nor to a place on a steep face.)
    const ledgeBounds = (a: Spot, b: Spot, reach: JumpReach) => {
        if (!(raised(world, a) || raised(world, b)) || Math.abs(a.ny) < STEEP_NY || Math.abs(b.ny) < STEEP_NY || trunkOfSpot(world, a) || trunkOfSpot(world, b)) return null;
        return boundsOf(a, b, reach);
    };
    const ledgeWay = (a: Spot, b: Spot, walked: NavPoint[], reached: boolean): {path: NavPoint[]; hops: Hop[]} | null => {
        if (!ledgeReach) return null;
        const slope = maxSlopeOf(animal);
        const path = world.nav.path(a, b, "walk", 0.5, 900, slope * 2, bodyR, onSurface(b.point));
        const end = path[path.length - 1];
        if (path.length < 2 || Math.hypot(end.x - b.x, end.z - b.z) > 0.01) return null;
        if (reached && pathLength(path) + 0.8 >= pathLength(walked)) return null;
        const hops = ledgeHops((x, z) => world.sampler.heightAt(x, z), path, {height: ledgeReach.height, length: ledgeReach.length}, slope);
        return hops ? {path, hops} : null;
    };
    const ground = (a: Spot, b: Spot, beat: ArkBeat = "walk") => {
        const path0 = walkPath(a, b, 900);
        const last = path0[path0.length - 1];
        const reached = Math.hypot(last.x - b.x, last.z - b.z) <= 0.01;
        if (!reached) path0.push({x: b.x, z: b.z});
        const ledge = ledgeWay(a, b, path0, reached);
        if (ledge) {
            const l = Math.max(pathLength(ledge.path), Math.abs(b.y - a.y));
            legs.push({mode: "ground", from: a, to: b, path: ledge.path, length: l, seconds: l / speed, beat, hops: ledge.hops});
            return;
        }
        const {path, hops} = leaps(path0);
        // A varied route: now and then a pause on the way.
        const length = Math.max(pathLength(path), Math.abs(b.y - a.y));
        if (length > 3 && random() < 0.3 && path.length >= 2) {
            const mid = alongPath(path, 0.4 + random() * 0.2);
            const midSpot = groundSpot(world, mid.x, mid.z);
            const firstPath = walkPath(a, midSpot, 400);
            // Each half ends where it is going even when the grid can't reach it (from the water, say): it used to stop
            // short and take no time at all, and the animal jumped to the pause.
            if (Math.hypot(firstPath[firstPath.length - 1].x - midSpot.x, firstPath[firstPath.length - 1].z - midSpot.z) > 0.01) firstPath.push({x: midSpot.x, z: midSpot.z});
            const secondPath = walkPath(midSpot, b, 400);
            if (Math.hypot(secondPath[secondPath.length - 1].x - b.x, secondPath[secondPath.length - 1].z - b.z) > 0.01) secondPath.push({x: b.x, z: b.z});
            const first = leaps(firstPath);
            const second = leaps(secondPath);
            const l1 = pathLength(first.path);
            const l2 = Math.max(pathLength(second.path), 0.01);
            legs.push({mode: "ground", from: a, to: midSpot, path: first.path, length: l1, seconds: l1 / speed, beat, ...(first.hops ? {hops: first.hops} : {})});
            legs.push({mode: "pause", from: midSpot, to: midSpot, path: null, length: 0, seconds: 2 + random() * 4, beat: random() < 0.6 ? "scan" : "pause", yaw: alongPath(first.path, 1).yaw});
            legs.push({mode: "ground", from: midSpot, to: b, path: second.path, length: l2, seconds: l2 / speed, beat, ...(second.hops ? {hops: second.hops} : {})});
        } else {
            const l = hops ? Math.max(pathLength(path), Math.abs(b.y - a.y)) : length;
            legs.push({mode: "ground", from: a, to: b, path, length: l, seconds: l / speed, beat, ...(hops ? {hops} : {})});
        }
    };
    const water = (a: Spot, b: Spot) => {
        const path = world.nav.path(a, b, "swim", 0.3, 900, MAX_SLOPE, bodyR);
        const last = path[path.length - 1];
        // (Two waters no water joins, for one that walks too: it walks between them, round the fences, never swims over land.)
        if (Math.hypot(last.x - b.x, last.z - b.z) > 0.01 && world.nav.colliders && (amphibious(profile) || (walks(profile) && !aquatic(profile)))) {
            ground(a, b, "walk");
            return;
        }
        if (Math.hypot(last.x - b.x, last.z - b.z) > 0.01) path.push({x: b.x, z: b.z});
        const length = pathLength(path) + Math.abs(b.y - a.y);
        // (A dolphin's travelling leg in bouts, bursts with a leap between glides, the leg's own time; a penguin's leaps on a fast leg.)
        const bouts = porpoise ? porpoiseBouts(porpoise, pathLength(path), length / swimSpeed, animal.length, random) : null;
        const hops = porpoise && !bouts ? porpoiseHops(porpoise, pathLength(path), length / swimSpeed, Math.max(surfaceY(world, a.x, a.z) - a.y, 0)) : null;
        legs.push({mode: "water", from: a, to: b, path, length, seconds: length / swimSpeed, beat: "swim", ...(hops ? {hops} : {}), ...(bouts ? {bouts} : {})});
    };
    /** The water's edge to cross at: the drinking and shore points nearest a spot. */
    const edgeNear = (p: Spot): Spot | null => waterEdgeNear(world, profile, animal, p);
    let after: ArkBeat | null = null;
    switch (mode) {
        case "ground":
        case "water": {
            const fromWet = wet(world, from);
            const toWet = wet(world, to);
            if (amphibious(profile) && fromWet !== toWet) {
                // Into the water at an edge, or out of it at one: walk to the edge, slide in (or swim to it, climb out).
                const edge = edgeNear(toWet ? from : to) ?? edgeNear(toWet ? to : from);
                if (edge) {
                    const out = {x: edge.x + Math.sin(edgeYaw(world, edge)) * Math.max(animal.length, 0.6), z: edge.z + Math.cos(edgeYaw(world, edge)) * Math.max(animal.length, 0.6)};
                    const offshore = waterSpot(world, profile, animal, out.x, out.z, () => 0.3);
                    // (A slide in or a climb out is a few body lengths, never a straight run over land to water deep enough
                    // somewhere else: 2026-11-12, a true-size crocodile "slid in" 45 m across a garden's pickets to the
                    // nearest water deep enough for it. Then it walks and swims its way instead, below.)
                    const slideReach = Math.max(4, animal.length * 3);
                    if (Math.hypot(offshore.x - edge.x, offshore.z - edge.z) > slideReach) {
                        if (toWet) {
                            ground(from, edge);
                            water(edge, to);
                        } else {
                            water(from, edge);
                            ground(edge, to);
                        }
                        break;
                    }
                    if (toWet) {
                        ground(from, edge);
                        const slide = Math.hypot(offshore.x - edge.x, offshore.z - edge.z);
                        // (Lane SURFACES, resume14 item 2.3: a frog or toad leaps in, on its own jump's arc and in its time, as a
                        // steered one does at the bank: `water-leap.ts`.)
                        const leap = waterLeapLeg(abilitiesOf(profile.slug), slide);
                        legs.push({mode: "enter", from: edge, to: offshore, path: [edge, offshore], length: slide, seconds: leap ? leap.seconds : Math.min(Math.max(2.2, slide / pace), SLIDE_MOST), beat: "enter_water", ...(leap ? {hops: [{a: 0, b: slide, h: leap.height}]} : {})});
                        water(offshore, to);
                    } else {
                        water(from, offshore);
                        const climb = Math.hypot(offshore.x - edge.x, offshore.z - edge.z);
                        legs.push({mode: "exit", from: offshore, to: edge, path: [offshore, edge], length: climb, seconds: Math.min(Math.max(2.4, climb / pace), SLIDE_MOST), beat: "exit_water"});
                        // p3 (shake): a species that shakes off the water does it on the first spot of land (`water-shake.ts`); where
                        // the edge is still in the water (a canal's wall), on the spot it walks to, as it arrives.
                        const shaker = waterShakeOf(profile.slug);
                        if (shaker && !wet(world, edge)) legs.push({mode: "pause", from: edge, to: edge, path: null, length: 0, seconds: shakeTotal(shaker, Math.max(animal.length, 0.05)), beat: "shake", yaw: Math.atan2(edge.x - offshore.x, edge.z - offshore.z)});
                        ground(edge, to);
                        after = "shake";
                    }
                    break;
                }
            }
            // Over land it walks, in the water it swims: one that does both (a seal, a penguin) goes by the ground under it.
            if ((mode === "water" && !amphibious(profile)) || (fromWet && toWet)) water(from, to);
            else ground(from, to);
            break;
        }
        case "air": {
            // (MA1, movement audit problems 1 and 3: at its cruise for its size (L2), not four times a walk clip's pace;
            // up to it at its take-off's acceleration and down from it at its braking, never more than half a g; off
            // the water by a run across it (a coot, a swan), off the ground by a run when heavy (a crane, a goose), else
            // springing straight off; onto the water skiing in on its feet; climbing and gliding in at its angles.)
            const paces = airPaces(profile, animal.length);
            // (A flying insect keeps its own flutter about its plants at its free pace, as before: its range is reckoned
            // from it, and arriving sooner it sat longer where the town's cars wait. MA1 is the birds' and the bats'.)
            const insect = paces.kind === "insect" ? freeSpeed * 4 : undefined;
            const flat = Math.hypot(to.x - from.x, to.z - from.z);
            const fromWater = wet(world, from) && !raised(world, from);
            const run = fromWater ? paces.runWater : raised(world, from) ? 0 : paces.runGround;
            const ski = wet(world, to) && !raised(world, to) ? paces.skiWater : 0;
            // (ZOO-FIX: in a flight room, its cruise under the roof all the way, and never a round or a sweep out of it.)
            const high = flightRoom ? roomCruise(world, flightRoom, from, to, cruise) : cruise;
            if (now.round && !insect && !flightRoom) {
                legs.push(airLeg(world, paces, from, to, roundRoute(from, to, paces, random), cruise, "fly", {run, ski}, bodyR));
            } else if (now.doing === "soar" && !flightRoom) {
                // A long, gentle sweep high over its range towards where it is going, bowed out to one side (a raptor
                // riding the air), not loops round seeded points (the audit's "circling", problem 2). A trip that ends
                // where it began runs out along a seeded heading and back.
                // (2026-11-11: it glides at about half its flapping cruise, so a soar over a near goal sweeps out far
                // enough to fill its time aloft; before, every soar crawled along a few metres at under 1 m/s.)
                // (MA1: at its glide, 0.8 of its true cruise, out as far as fills about half the slot.)
                const r = Math.max(homeRadius(profile, animal) * 0.8, 6);
                const glideReach = Math.min(SOAR_REACH, (paces.glide * SLOT_SECONDS * 0.55) / 2.2);
                const route = sweepRoute(from, to, Math.max(flat, r, glideReach), random);
                legs.push(airLeg(world, paces, from, to, route, cruise * 1.2, "glide", {pace: insect ?? paces.glide, run, ski}, bodyR));
            } else {
                // Its own line: bowed a little to one side by a seeded amount (a straight flight to where it is going, not
                // a weaving one: problem 2's turns). (MA1: a twentieth of its length either way at most, 23° of turn in
                // all: at its true speed its flights are short in time, so a bow's turn counted three times over.)
                const side = (random() - 0.5) * 0.1 * flat;
                const mid = {x: (from.x + to.x) / 2 + ((to.z - from.z) / (flat || 1)) * side, z: (from.z + to.z) / 2 - ((to.x - from.x) / (flat || 1)) * side};
                legs.push(airLeg(world, paces, from, to, flightRoom ? [from, mid, to] : (stepOut(world, from, to) ?? [from, mid, to]), high, "fly", {pace: insect, run, ski}, bodyR));
            }
            break;
        }
        case "surface": {
            const climb = (a: Spot, b: Spot) => {
                const bounding = ledgeReach ? ledgeBounds(a, b, ledgeReach) : null;
                if (bounding) {
                    legs.push({mode: "ground", from: a, to: b, path: [a, b], length: bounding.length, seconds: bounding.seconds, beat: "walk", hops: bounding.hops});
                    return;
                }
                const length = Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.y - a.y);
                const stride = trunkGaitOf(profile.slug) ? strideOf(animal.length) : 0;
                legs.push({mode: "surface", from: a, to: b, path: [a, b], length, seconds: length / (speed * 0.6), beat: "climb", ...(profile.surface || descendsHeadFirst(profile.slug, null) ? {headFirst: true} : {}), ...(stride ? {hitch: {stride, share: hopShare(speed * 0.6, stride)}} : {})});
            };
            // (Collisions: up onto a rock or a tree from the ground it first walks to its foot, round whatever is in the
            // way, and climbs from there; down, the same the other way: never a straight line through a trunk, a fence or
            // the rock itself from wherever it was.)
            const footOf = (p: Spot): Spot | null => climbFoot(world, profile, animal, p);
            const fromUp = raised(world, from);
            const toUp = raised(world, to);
            const footA = fromUp ? footOf(from) : from;
            const footB = toUp ? footOf(to) : to;
            // (Lane CLIMB: from one place to another on the same flat wall face, straight across the face, as a gecko goes;
            // not down to the ground and up again.)
            if (fromUp && toUp && sameFace(from, to)) climb(from, to);
            else if (world.nav.colliders && !flies(profile) && (fromUp || toUp) && footA && footB) {
                if (fromUp) climb(from, footA);
                if (Math.hypot(footB.x - footA.x, footB.z - footA.z) > 0.05) ground(footA, footB);
                if (toUp) climb(footB, to);
            } else {
                // (SPECIES-ANIM-B2, 2026-11-24: from the ground to the ground with something solid on the straight line, it
                // crawls round it, corner to corner (`crawlRound`); clear, the straight line as before.)
                const round = world.nav.colliders && !fromUp && !toUp && !world.nav.colliders.segmentClear(from.x, from.z, to.x, to.z, bodyR) ? crawlRound(world, from, to, bodyR) : null;
                if (round && round.length > 2) {
                    let at = from;
                    for (let i = 1; i < round.length; i++) {
                        const next = i === round.length - 1 ? to : groundSpot(world, round[i].x, round[i].z);
                        climb(at, next);
                        at = next;
                    }
                } else climb(from, to);
            }
            break;
        }
        default:
            break;
    }
    // (No further than it goes in a second and a bit, nor than a few of its lengths: a slow walker faces the way it is
    // going until it is at a corner, not round it while it still walks the other way.)
    const lookAhead = Math.min(Math.max(Math.min(animal.length * 2.5, speed * 1.2), 0.15), 1.5);
    // A walk, a swim or a flight that sets off well away from the way it faces turns on the spot first, at TURN_RATE
    // (never a spin in 0.8 s while already on its way, and never moving against the way it faces: the release's orca
    // swam backwards as it set off). Under a radian it turns into its way as it goes, never more than that off it.
    const first = legs[0];
    if (first && (first.mode === "ground" || first.mode === "water" || first.mode === "air") && first.path && from.yaw !== undefined && !now.follow) {
        const ahead = alongPath(first.path, Math.min(lookAhead / Math.max(pathLength(first.path), 0.01), 1));
        if (Math.hypot(ahead.x - from.x, ahead.z - from.z) > 0.2) {
            const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(ahead.x - from.x, ahead.z - from.z) - from.yaw), Math.cos(Math.atan2(ahead.x - from.x, ahead.z - from.z) - from.yaw)));
            if (turn > 1) legs.unshift({mode: "pause", from, to: from, path: null, length: 0, seconds: turn / TURN_RATE, beat: "pause", yaw: Math.atan2(ahead.x - from.x, ahead.z - from.z), turn: true});
        }
    }
    // How far along its way it looks to face: a sparrow a few of its lengths, not 1.5 m (a path that doubled back
    // within that had it walking backwards to the corner, the default view's sparrow), a big walker 1.5 m.
    for (const leg of legs) if (leg.mode === "ground" || leg.mode === "water") leg.look = lookAhead;
    // Fitted into the slot: a long way is a run; never more than four fifths of the slot on the way.
    let travel = legs.reduce((sum, leg) => sum + leg.seconds, 0);
    // A long way is a run, at its run's own pace at most (one with no run clip walks it: slowed, never sped up).
    const runs = groundRunFactor(profile);
    // (A way onto a rock or a wall goes on foot first: that part runs too when it is long. Decision 202: a komodo's
    // 40 m round the rocks to its basking ledge walked at twice its pace.)
    const running = (mode === "ground" || mode === "surface") && travel > SLOT_SECONDS * 0.45 && runs > 1.3;
    if (running) for (const leg of legs) if (leg.mode === "ground") {
        leg.seconds /= runs;
        leg.beat = "run";
    }
    travel = legs.reduce((sum, leg) => sum + leg.seconds, 0);
    // Too long for four fifths of the slot: quicker, but on foot never past its clip's pace cap (PACE_CAP: faster, its
    // feet slide; a clawed frog with no run walked at 1.37 of its walk); past that the way takes more of the slot
    // (its stay beats are fitted into what is left), and only a way longer than all but 6 s of it goes faster still.
    if (travel > SLOT_SECONDS * 0.8) {
        let k = (SLOT_SECONDS * 0.8) / travel;
        const onFoot = legs.some((leg) => leg.mode === "ground");
        // (To 1.2 of its pace at most, a margin under the cap: the walk's own pace already varies 0.85-1.2.)
        if (onFoot) k = Math.max(k, speed / pace / Math.min(PACE_CAP, 1.2));
        if (travel * k > SLOT_SECONDS - 6) k = (SLOT_SECONDS - 6) / travel;
        for (const leg of legs) leg.seconds *= k;
        travel *= k;
    }
    // A flight sets off at its own moment in its slot (MA1 follow-up, decision 285): after a seeded share of the time the
    // slot has to spare, facing its way, not always at the slot's first second. (At its true speed a small bird's hop is
    // a second or two in the air; every one at the same point of every slot was either always or never on the behaviour
    // audit's 30 s grid: a great tit 2% of its day aloft and never once seen flying.) Not on a recipe's way out: its
    // episode keeps its own time from its arrival (a swallow's hawking on the wing lost what it waited).
    const flight = legs.find((leg) => leg.mode === "air");
    if (mode === "air" && flight && !now.follow && !now.recipe) {
        const spare = SLOT_SECONDS - 10 - travel;
        if (spare > 1) {
            const wait = spare * rng(hashString(`${animal.id}#depart#${slot}`))();
            const turned = legs[0]?.turn ? legs[0] : null;
            const next = flight.path && flight.path.length > 1 ? flight.path[1] : flight.to;
            const yaw = turned?.yaw ?? (Math.hypot(next.x - from.x, next.z - from.z) > 0.05 ? Math.atan2(next.x - from.x, next.z - from.z) : from.yaw ?? 0);
            legs.splice(turned ? 1 : 0, 0, {mode: "pause", from, to: from, path: null, length: 0, seconds: wait, beat: "pause", yaw});
            travel += wait;
        }
    }
    const settled = settle(world, profile, animal, slot, {...now, to}, activity, hoursAt) ?? {beats: [], finish: to};
    // Its beats fitted into the time left (all of them, so it ends where `finishOf` says); a shake first after a swim.
    const left = SLOT_SECONDS - travel;
    // The last beat starts at least 3 s before the slot ends, so a last step is finished by then.
    const room = Math.max(left - (after ? 2.6 : 0) - 3, 0);
    const lastAt = settled.beats.length ? settled.beats[settled.beats.length - 1].at : 0;
    const squeeze = lastAt > room && lastAt > 0 ? room / lastAt : 1;
    let beats = settled.beats.map((b) => ({...b, at: b.at * squeeze + (after ? 2.6 : 0)}));
    const finish = now.to ? settled.finish : from;
    // (With no beats after it, a shake faces the way it settles: 2026-11-12, a penguin out of the sea shook facing north
    // and snapped round at the next slot.)
    if (after) beats = [{at: 0, beat: after, x: to.x, z: to.z, yaw: settled.beats[0]?.yaw ?? finish.yaw ?? 0}, ...beats];
    const stay = {beats, finish};
    const mainLeg = legs.find((leg) => leg.mode === "ground" || leg.mode === "water") ?? null;
    return {
        ...base,
        mode: legs.length ? (mode === "stay" ? "ground" : mode) : "stay",
        arrive: start + travel,
        to,
        finish: stay.finish,
        path: mainLeg ? mainLeg.path : null,
        legs,
        stay: stay.beats,
        length: legs.reduce((sum, leg) => sum + leg.length, 0),
        running
    };
}

/**
 * The longest a slide into the water or a climb out takes (s): its clip, not its walk (the walk's capped pace had a
 * harbour seal sliding in for 52 s).
 */
const SLIDE_MOST = 5;

/**
 * How much of what a flyer does by air a bird that walks or swims first does by air (lane MA3): its appetite for flying
 * against a flyer's 0.5, squared (a flight up to a perch is two take-offs, up and down again, and each is a choice to
 * fly), so a pigeon (0.08) one in forty, a hen (0.01) none to speak of. 1 for a flyer, and for one that does not fly.
 */
export function airShare(profile: ArkBehaviourProfile): number {
    if (profile.move === "fly" || !flies(profile)) return 1;
    return Math.min((profile.weights.fly ?? 0) / 0.5, 1) ** 2;
}
/** Whether this slot may take it up by air (a perch, a raised place, a recipe in a tree): its own seeded roll against `airShare`. */
function airAllowed(profile: ArkBehaviourProfile, animal: ScheduleAnimal, slot: number): boolean {
    const share = airShare(profile);
    return share >= 1 || rng(hashString(`${animal.id}#air#${slot}`))() < share;
}

/** What a wading bird does standing in the shallows, and how often a slot of it is spent there (lane MA3). */
const WADING: ReadonlySet<ArkBehaviour> = new Set<ArkBehaviour>(["forage", "rest", "wander", "groom"]);
const WADE_SHARE = 0.55;

/**
 * Shallow water near a centre where a wading bird stands (lane MA3): out from its nearest water's edges, the first
 * point at least 5 cm and at most a third of its length deep (half a metre at most: its legs), seeded per slot. Null
 * where no water's edge is near. The scene keeps it standing on the bed there (`index.ts`, no band: never on the
 * surface).
 */
function shallowsNear(world: ScheduleWorld, animal: ScheduleAnimal, centre: {x: number; z: number}, reach: number, slot: number): Spot | null {
    const edges = world.sampler.attachPoints("water_edge", {x: centre.x, z: centre.z, r: reach});
    if (!edges.length) return null;
    const deepest = Math.min(Math.max(animal.length * 0.33, 0.12), 0.5);
    const random = rng(hashString(`${animal.id}#shallows#${slot}`));
    const sorted = [...edges].sort((m, n) => Math.hypot(m.x - centre.x, m.z - centre.z) - Math.hypot(n.x - centre.x, n.z - centre.z) || m.id.localeCompare(n.id));
    const first = Math.floor(random() ** 1.4 * Math.min(sorted.length, 12));
    for (let k = 0; k < Math.min(sorted.length, 12); k++) {
        const edge = spotOf(sorted[(first + k) % Math.min(sorted.length, 12)]);
        const yaw = edgeYaw(world, edge) + (random() - 0.5) * 0.8;
        for (let d = 0.4; d <= 4; d += 0.3) {
            const x = edge.x + Math.sin(yaw) * d;
            const z = edge.z + Math.cos(yaw) * d;
            const depth = surfaceY(world, x, z) - world.sampler.heightAt(x, z);
            if (depth > deepest) break;
            if (depth >= 0.05) return {x, y: world.sampler.heightAt(x, z), z, nx: 0, ny: 1, nz: 0, point: null, yaw};
        }
    }
    return null;
}

/**
 * How far a bird that walks first walks rather than flies (m, lane MA3): as far as its walk (at most its run, never
 * past its pace cap) takes it in half a slot, the rest of the slot for what it came to do.
 */
function walkReach(profile: ArkBehaviourProfile, animal: ScheduleAnimal): number {
    const pace = groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05);
    return Math.max(3, animal.length * 6, pace * Math.min(Math.max(groundRunFactor(profile), 1), PACE_CAP) * SLOT_SECONDS * 0.5);
}

/**
 * Where it is on its way into or out of the water now (lane MA3): the slide in ("enter") or the climb out ("exit") and
 * how far along it (0-1), from its trip's legs at a world time; null on any other leg. The rig player plays the
 * entry and exit clips by it, and the pose eases the body from standing to its float line over it.
 */
export function waterEdgeAt(trip: Trip, epochSeconds: number): {mode: "enter" | "exit"; u: number; seconds: number} | null {
    let t = trip.start;
    for (const leg of trip.legs) {
        const end = t + leg.seconds;
        if (epochSeconds < end) {
            if (epochSeconds < t || (leg.mode !== "enter" && leg.mode !== "exit")) return null;
            return {mode: leg.mode, u: leg.seconds > 0 ? Math.min(Math.max((epochSeconds - t) / leg.seconds, 0), 1) : 1, seconds: leg.seconds};
        }
        t = end;
    }
    return null;
}

/** The water's edge to cross at: the drinking and shore points nearest a spot. */
function waterEdgeNear(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, p: Spot): Spot | null {
    const near = world.sampler.attachPoints("water_edge", {x: p.x, z: p.z, r: Math.max(homeRadius(profile, animal) * 2, 12)});
    if (!near.length) return null;
    const best = [...near].sort((m, n) => Math.hypot(m.x - p.x, m.z - p.z) - Math.hypot(n.x - p.x, n.z - p.z) || m.id.localeCompare(n.id))[0];
    return spotOf(best);
}

/** Which way the water is from an edge point (its own heading faces the water). */
function edgeYaw(world: ScheduleWorld, edge: Spot): number {
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const px = edge.x + Math.sin(a) * 1.5;
        const pz = edge.z + Math.cos(a) * 1.5;
        if (world.sampler.heightAt(px, pz) < surfaceY(world, px, pz)) return a;
    }
    return 0;
}

export type TripPose = {
    x: number;
    y: number;
    z: number;
    yaw: number;
    /** Moving now (walking, flying, swimming, a grazing step). */
    moving: boolean;
    /** In the air now. */
    aloft: boolean;
    nx: number;
    ny: number;
    nz: number;
    /** The beat now (bite, chew, scan, walk, swim, enter_water…). */
    beat: ArkBeat;
    /** 3.3 fix (wall): climbing down a wall or a trunk: it heads down it, head first (`wall-climb.ts`). */
    down?: boolean;
    /** p5 (monkeys): coming down a trunk tail first (its body still heads up it: `tree-climb.ts`). */
    backing?: boolean;
    /** p5 (monkeys): on a climb through a tree, its body's heading along the surface (up the trunk, along the limb). */
    forward?: {x: number; y: number; z: number};
    /** PETS-RIG stage 11: up a trunk, its bark's radius there (m): a snake's body wraps round it. */
    trunkR?: number;
    /** Lane ANIMATIONS: in a ledge hop's flight (`wild-ledges.ts`), how far through it (0…1): the rig's `leap` plays by it. */
    ledgeLeap?: number;
    /**
     * On an air leg (MA1): its stage (a run to take off, the climb, level flight, the glide-in, a ski to a stop on the
     * water), its speed over the ground (m/s), and the heights of the surfaces it took off from and lands on (a perch,
     * a rock's top, the lake's level), for the rig's height over its landing.
     */
    air?: {stage: AirStage; speed: number; from: number; to: number; /** Lane TURKEY: the leg's time share (0…1) and its length (s), for a roost clip's phase (`roostFlightClip`). */ u?: number; seconds?: number};
};

/** A point along a polyline route (x, z), smoothed through its middle points (a bowed line, an arc). */
/** What a low flyer climbs over rather than through (the colliders' kinds: never a trunk, under its crown). */
const FLOWN_OVER: ReadonlySet<string> = new Set(["fence", "building", "post", "hay", "log", "rock"]);

/** A flock member taking off with its leader eases into its place by it over this long (s). */
const JOIN_SECONDS = 5;
/** A flight for its own sake: about this long at its cruise (s), and never further than FLY_AWAY_MOST (m). */
const FLY_AWAY_SECONDS = 15;
const FLY_AWAY_MOST = 220;
/** A bird walks this many of its lengths (and three metres) rather than fly them; one that flies first, a metre. */
const HOP_LENGTHS = 6;
/** A round's flight at its cruise, out and back (s). */
const ROUND_SECONDS = 36;
/** A round's bank at its far end, at most (rad: 35°, a pull of 0.7 g). */
const ROUND_BANK = (35 * Math.PI) / 180;
/**
 * A flight this high over its line (its plan's height, m) or more keeps it over the woods' crowns (decision 287): the
 * mid and high flyers' cruise (6 and 14 m), a soar's. A low one (1.6 m, a ground bird's) and a short hop fly under the
 * leaves. Under means its height there under the crowns' lowest leaves by CANOPY_UNDER (m) or more.
 */
const CANOPY_FLIGHT = 3;
const CANOPY_UNDER = 1;
/** A flight's floor is sampled along its route about this often (m), at most FLOOR_SAMPLES times (`overFloor`). */
const FLOOR_STEP = 1;
const FLOOR_SAMPLES = 320;
/** How far out a soar sweeps at most (m; MA1: at a true glide, 60 m filled a soar's time at a crawl). */
const SOAR_REACH = 140;
/** A short way a flyer walks, wades or swims rather than flies, if it gets there that way in no longer than this (s). */
const WALK_INSTEAD = 45;
/**
 * Shorter than this share of its flight's loss (`flightLoss`), a flight would average under about 0.4 of its cruise: at
 * half a g it never comes near its speed between its take-off and its landing (for a springer, a flight of length L that
 * never reaches its cruise averages √(aL)/2; 0.4 of the cruise at L = 0.64 of the loss).
 */
const WALK_SHARE = 0.65;

/**
 * A soar's sweep out over its range towards a goal: bowed out to one side through to the goal when the goal is far
 * enough, else out along a heading (towards the goal, bent a little; or seeded),
 * round in one wide U at the far end and back in to the goal: half a turn, not a loop. Towards the island's middle if
 * the far end would be off it. About 2.2 times `span` long as a U.
 */
function sweepRoute(from: Spot, to: Spot, span: number, random: () => number): NavPoint[] {
    const flat = Math.hypot(to.x - from.x, to.z - from.z);
    const side = random() < 0.5 ? -1 : 1;
    const bow = side * (0.18 + random() * 0.14) * span;
    if (flat >= span * 0.8) {
        const dir = Math.atan2(to.x - from.x, to.z - from.z);
        const ux = Math.sin(dir);
        const uz = Math.cos(dir);
        return [from, {x: from.x + ux * (flat / 3) + uz * bow, z: from.z + uz * (flat / 3) - ux * bow}, {x: from.x + ux * ((2 * flat) / 3) + uz * bow * 0.9, z: from.z + uz * ((2 * flat) / 3) - ux * bow * 0.9}, to];
    }
    let dir = flat > 0.5 ? Math.atan2(to.x - from.x, to.z - from.z) + (random() - 0.5) * 0.8 : random() * Math.PI * 2;
    if (Math.hypot(from.x + Math.sin(dir) * span, from.z + Math.cos(dir) * span) > Math.max(Math.hypot(from.x, from.z), 60)) dir = Math.atan2(-from.x, -from.z) + (random() - 0.5) * 0.8;
    const ux = Math.sin(dir);
    const uz = Math.cos(dir);
    const at = (along: number, across: number): NavPoint => ({x: from.x + ux * along + uz * across, z: from.z + uz * along - ux * across});
    return [from, at(span * 0.5, bow * 0.15), at(span * 0.9, bow * 0.45), at(span * 0.85, bow * 0.85), at(span * 0.45, bow * 0.8), to];
}

/**
 * A round (the follow-up of decision 285): out along a heading for half of ROUND_SECONDS at its cruise (FLY_AWAY_MOST at
 * most), round one wide U at the far end (banked at most ROUND_BANK at its cruise, `G·tan` of it its pull) and back in to
 * its goal by where it took off: half a turn and a little, never a loop (the audit's circling), and long enough that its
 * half turn is spread over most of a minute (at 13 s out the audit's turns a minute doubled). Towards the island's
 * middle if the far end would be off it, as a soar's sweep is.
 */
function roundRoute(from: Spot, to: Spot, paces: AirPaces, random: () => number): NavPoint[] {
    const out = Math.min(Math.max(paces.cruise * ROUND_SECONDS * 0.5, 20), FLY_AWAY_MOST);
    const r = Math.min(Math.max((paces.cruise * paces.cruise) / (G * Math.tan(ROUND_BANK)), 4), out * 0.4);
    const side = random() < 0.5 ? -1 : 1;
    let dir = random() * Math.PI * 2;
    if (Math.hypot(from.x + Math.sin(dir) * (out + r), from.z + Math.cos(dir) * (out + r)) > Math.max(Math.hypot(from.x, from.z), 60)) dir = Math.atan2(-from.x, -from.z) + (random() - 0.5) * 0.8;
    const ux = Math.sin(dir);
    const uz = Math.cos(dir);
    const at = (along: number, across: number): NavPoint => ({x: from.x + ux * along + uz * across * side, z: from.z + uz * along - ux * across * side});
    const c = Math.SQRT1_2;
    return [from, at(out * 0.5, 0), at(out, 0), at(out + r * c, r * (1 - c)), at(out + r, r), at(out + r * c, r * (1 + c)), at(out, 2 * r), at(out * 0.5, 1.8 * r), to];
}

/**
 * ZOO-FIX: a flight's cruise (its height over its line from `from` to `to`) kept under its flight room's roof along the
 * way: the lowest the roof leaves over the line, never under nothing (a flight inside the room, at its line's height).
 */
function roomCruise(world: ScheduleWorld, room: FlightRoom, from: Spot, to: Spot, cruise: number): number {
    let most = cruise;
    for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const x = from.x + (to.x - from.x) * t;
        const z = from.z + (to.z - from.z) * t;
        // (Its line: from its start's height to its goal's, never under the ground there.)
        const line = Math.max(from.y + (to.y - from.y) * t, world.sampler.heightAt(x, z));
        most = Math.min(most, room.ceiling(x, z) - line);
    }
    return Math.max(most, 0);
}

/**
 * An air leg along a route (MA1): planned at its paces (`planAirLeg`), its run dropped when the run would cross something
 * solid or leave the surface it starts on (it springs off instead), then cleared over what it would cross low.
 */
/**
 * WORLD-TOWN (v3, 2026-12-02): a flight up to a high roof from the foot of its wall (or down from one to it) steeper than
 * a bird climbs (`overFloor`'s 50°) whose straight line runs through what stands between (a kestrel off the verge
 * 2.4 m from a 57 m tower, up to its roost on the roof): out from the wall first, as far as the climb is high, and in
 * over the top. Null for any other flight (its route as before), and on the wild islands (no roofs: a puffin up its cliff
 * keeps its line).
 */
function stepOut(world: ScheduleWorld, from: Spot, to: Spot): NavPoint[] | null {
    const floorAt = world.sampler.roofTop;
    if (!floorAt) return null;
    const rise = Math.abs(to.y - from.y);
    const flat = Math.hypot(to.x - from.x, to.z - from.z);
    if (rise < 6 || flat >= rise * 0.8) return null;
    // (Is the straight line in something? Its floor over its line anywhere between its ends.)
    let blocked = false;
    for (let i = 1; i < 12 && !blocked; i++) {
        const u = i / 12;
        const x = from.x + (to.x - from.x) * u;
        const z = from.z + (to.z - from.z) * u;
        if (Math.max(topAt(world, x, z), floorAt(x, z)) > from.y + (to.y - from.y) * u + 0.3) blocked = true;
    }
    if (!blocked) return null;
    const up = to.y > from.y;
    const high = up ? to : from;
    const low = up ? from : to;
    const away = flat > 0.05 ? {x: (low.x - high.x) / flat, z: (low.z - high.z) / flat} : {x: 1, z: 0};
    const out = {x: high.x + away.x * rise, z: high.z + away.z * rise};
    return [from, out, to];
}

export function airLeg(world: ScheduleWorld, paces: AirPaces, from: Spot, to: Spot, route: NavPoint[], height: number, beat: ArkBeat, opts: {pace?: number; run: number; ski: number}, bodyR: number): Leg {
    const flat = Math.max(routeLength(route), 0.01);
    let run = opts.run;
    if (run > 0) {
        const metres = (run * run) / (2 * paces.runAccel);
        const onWater = wet(world, from);
        const scratch: Collider[] = [];
        for (let d = 0.5; d <= metres + 0.5 && run > 0; d += 0.5) {
            const at = alongRouteBy(route, Math.min(d / flat, 1));
            if (wet(world, at) !== onWater) run = 0;
            else if (world.nav.colliders) for (const c of world.nav.colliders.near(at.x, at.z, bodyR + 0.01, scratch)) if (!c.soft && colliderDistance(c, at.x, at.z) < bodyR) run = 0;
        }
    }
    // (Its speed along its way up or down as well: a hop up to a perch 3 m over it is 3 m of flight, not half a metre.)
    const plan = planAirLeg(paces, Math.hypot(flat, to.y - from.y), height, {pace: opts.pace, run, ski: opts.ski});
    return overSolids(world, {mode: "air", from, to, path: route, length: flat + Math.abs(to.y - from.y), seconds: plan.seconds, beat, cruise: plan.height, plan}, bodyR);
}

/**
 * How far a planned flight's line must rise along its route to keep its height over what is under it (MA1 follow-up,
 * decision 287), worked out once a leg; its height over that (`plan.height`) rides on top as before:
 * - over the ground, and the drawn rocks' tops where they stand (`flightFloor`);
 * - over the woods' crowns (`canopyTop`) wherever its line at its height would be in their leaves or over them, for a
 *   flight at CANOPY_FLIGHT or more over its line that soars, or that crosses a wood from open ground or water to open
 *   ground or water: a raptor soaring at 17 m over 25 m trees flew through their leaves. A lower one (a ground bird's,
 *   a hop), and one within a wood (from a perch in its crowns or from under them, or to one), keep to their height
 *   through it as before: a forest bird's way from tree to tree is through the trees;
 * - eased: towards a higher floor it rises at no more than its climb's slope and after one comes down at no more than
 *   its glide-in's (its plan's own angles, 50° at most), and never more than it can climb since its lift-off or come
 *   down before its touch-down. Before, the rise was the floor's own, times the take-off's and the landing's smoothsteps:
 *   a soar's height jumped where a rock's top began and fell 50 m in the last second of a glide off a ridge (80 m/s).
 * Sampled every FLOOR_STEP m (FLOOR_SAMPLES at most: 1.3 kB a leg) and read between samples.
 */
const OVER_FLOOR = new WeakMap<Leg, Float32Array>();
/**
 * SURFACES (owner, 2026-12-05: "a grey crowned crane ... sometimes underneath the ground"): an air leg's line from where
 * it leaves the ground to where it touches down. A take-off run (or a ski in) is on the surface under it, so its line
 * starts at that surface where the run ends, not at where the run began: a crane's run up a bank climbed 2.9 m with the
 * slope and its climb then started from the run's first step, 2.7 m under the bank, and rose out of it. (The landing's
 * run, the same at its end.) With no run, from where it left and to where it lands, as before.
 */
const AIR_ENDS = new WeakMap<Leg, readonly [number, number]>();
function airEnds(world: ScheduleWorld, leg: Leg, route: NavPoint[], plan: AirPlan): readonly [number, number] {
    let ends = AIR_ENDS.get(leg);
    if (!ends) {
        const lift = plan.liftoff > 0 && !plan.joins ? alongRouteBy(route, plan.liftoff) : null;
        const land = plan.touchdown < 1 && !plan.joins ? alongRouteBy(route, plan.touchdown) : null;
        ends = [lift ? topAt(world, lift.x, lift.z) : leg.from.y, land ? topAt(world, land.x, land.z) : leg.to.y];
        AIR_ENDS.set(leg, ends);
    }
    return ends;
}
/** An air leg's line under its hump a share along its route (`airEnds`): `poseOnTrip`'s and `overFloor`'s alike. */
function airBase(world: ScheduleWorld, leg: Leg, route: NavPoint[], plan: AirPlan, share: number): number {
    const [a, b] = airEnds(world, leg, route, plan);
    return a + (b - a) * Math.min(Math.max((share - plan.liftoff) / Math.max(plan.touchdown - plan.liftoff, 1e-6), 0), 1);
}
function overFloor(world: ScheduleWorld, leg: Leg): Float32Array {
    const known = OVER_FLOOR.get(leg);
    if (known) return known;
    const route = leg.path ?? [leg.from, leg.to];
    const plan = leg.plan!;
    const L = Math.max(routeLength(route), 0.01);
    const n = Math.min(Math.max(Math.ceil(L / FLOOR_STEP), 8), FLOOR_SAMPLES);
    const over = new Float32Array(n + 1);
    const sampler = world.sampler;
    const top = sampler.canopyTop;
    const under = (p: Spot) => (top ? top(p.x, p.z) > p.y + 0.5 : false);
    const crosses = plan.height >= CANOPY_FLIGHT && (leg.beat === "glide" || (!under(leg.from) && !under(leg.to)));
    const woods = crosses && top && sampler.canopyBase ? {top, base: sampler.canopyBase} : null;
    for (let i = 0; i <= n; i++) {
        const share = i / n;
        const at = alongRouteBy(route, share);
        // (Its line there, as `poseOnTrip` draws it.)
        const base = airBase(world, leg, route, plan, share);
        let floor = sampler.flightFloor ? Math.max(topAt(world, at.x, at.z), sampler.flightFloor(at.x, at.z)) : topAt(world, at.x, at.z);
        const crown = woods ? woods.top(at.x, at.z) : -Infinity;
        // (In the leaves or over them at its height there: over the crowns.)
        if (crown > floor && base + plan.height + Math.max(floor - base, 0) > woods!.base(at.x, at.z) - CANOPY_UNDER) floor = crown;
        over[i] = Math.max(floor - base, 0);
    }
    // (Its climb's slope from its plan: it climbs its height over `rise` of the route, the steepest part 1.5 times the
    // mean, at its climb angle (`planAirLeg`); its glide-in's the same over `fall`.)
    const steepest = Math.tan((50 * Math.PI) / 180);
    const climb = plan.height > 0.05 ? Math.min((1.5 * plan.height) / Math.max(plan.rise * L, 1e-3), steepest) : Math.tan((35 * Math.PI) / 180);
    const descent = plan.height > 0.05 ? Math.min((1.5 * plan.height) / Math.max(plan.fall * L, 1e-3), steepest) : climb;
    const ds = L / n;
    for (let i = 1; i <= n; i++) over[i] = Math.max(over[i], over[i - 1] - descent * ds);
    for (let i = n - 1; i >= 0; i--) over[i] = Math.max(over[i], over[i + 1] - climb * ds);
    for (let i = 0; i <= n; i++) {
        const share = i / n;
        over[i] = Math.min(over[i], climb * Math.max(share - plan.liftoff, 0) * L, descent * Math.max(plan.touchdown - share, 0) * L);
    }
    OVER_FLOOR.set(leg, over);
    return over;
}

/** A leg's rise over its line (`overFloor`) a share of its route along. */
function overAt(over: Float32Array, share: number): number {
    const f = Math.min(Math.max(share, 0), 1) * (over.length - 1);
    const i = Math.min(Math.floor(f), over.length - 2);
    return over[i] + (over[i + 1] - over[i]) * (f - i);
}

/**
 * A flock member's catch-up to its leader in the air (MA1): `seconds` fixed (it joins where its leader will be), up to
 * its speed at its take-off's acceleration where that is enough (else quicker), and on at it; up over a hump of `height`
 * and into its place beside its leader, never stopping.
 */
function catchUpPlan(paces: AirPaces, length: number, seconds: number, height: number): AirPlan {
    let share = 0.5;
    for (let k = 0; k < 4; k++) {
        const top = length / Math.max(seconds * (1 - share / 2), 1e-6);
        share = Math.min(Math.max(top / (paces.accel * seconds), 0.15), 1);
    }
    const peak = length / Math.max(seconds * (1 - share / 2), 1e-6);
    return {seconds, knots: [0, 0, share, 1, 1, 1], liftoff: 0, touchdown: 1, rise: 0.5, fall: 0.5, height, peak, joins: true};
}

/**
 * A flight that clears what it takes off beside or comes down behind (collisions): where its climb or its descent would
 * cross a fence, a wall, a hay bale or a rock below its top, it climbs (or comes down) over a shorter share of the leg,
 * steeply enough to pass 0.15 m over it (2026-11-12: a masked owl took off low through a garden's pickets). Its route
 * and its pace are as they were. (MA1: in its plan's shares, from its lift-off and to its touch-down.)
 */
function overSolids(world: ScheduleWorld, leg: Leg, bodyR: number): Leg {
    const solid = world.nav.colliders;
    const route = leg.path;
    const plan = leg.plan;
    if (!solid || !route || leg.mode !== "air" || !plan) return leg;
    const height = plan.height;
    if (height <= 0.2) return leg;
    const lo = plan.liftoff;
    const td = plan.touchdown;
    let rise = plan.rise;
    let fall = plan.fall;
    const n = Math.min(Math.max(Math.ceil(leg.length / 0.5), 8), 120);
    const inverse = (need: number) => {
        // (The share of the climb (0-1) that lifts it `need` of its height: smoothstep's inverse.)
        let a = 0;
        let b = 1;
        for (let k = 0; k < 14; k++) {
            const m = (a + b) / 2;
            if (m * m * (3 - 2 * m) < need) a = m;
            else b = m;
        }
        return b;
    };
    const scratch: Collider[] = [];
    for (let j = 1; j < n; j++) {
        const q = j / n;
        // (Only its climb and its descent: in between it is at its height; on its run and its ski it is on the surface.)
        if (q <= lo || q >= td || (q - lo > rise && td - q > fall)) continue;
        const at = alongRouteBy(route, q);
        let top = -Infinity;
        for (const c of solid.near(at.x, at.z, bodyR + 0.01, scratch)) {
            if (!FLOWN_OVER.has(c.kind) || c.soft || colliderDistance(c, at.x, at.z) >= bodyR) continue;
            top = Math.max(top, c.y1);
        }
        if (top === -Infinity) continue;
        const base = leg.from.y + (leg.to.y - leg.from.y) * Math.min(Math.max((q - lo) / Math.max(td - lo, 1e-6), 0), 1);
        const ground = Math.max(world.sampler.heightAt(at.x, at.z), 0);
        const need = (top + 0.15 - base) / (height + Math.max(ground - base, 0));
        if (need <= 0 || need >= 0.98) continue;
        const k = inverse(need);
        if (q <= (lo + td) / 2) rise = Math.max(Math.min(rise, (q - lo) / k), 0.01);
        else fall = Math.max(Math.min(fall, (td - q) / k), 0.01);
    }
    return rise === plan.rise && fall === plan.fall ? leg : {...leg, plan: {...plan, rise, fall}};
}

function alongRoute(route: NavPoint[], u: number): {x: number; z: number; yaw: number} {
    if (route.length === 3) {
        // A quadratic curve through the middle point.
        const [a, m, b] = route;
        const cx = 2 * m.x - (a.x + b.x) / 2;
        const cz = 2 * m.z - (a.z + b.z) / 2;
        const v = 1 - u;
        const x = v * v * a.x + 2 * v * u * cx + u * u * b.x;
        const z = v * v * a.z + 2 * v * u * cz + u * u * b.z;
        const dx = 2 * v * (cx - a.x) + 2 * u * (b.x - cx);
        const dz = 2 * v * (cz - a.z) + 2 * u * (b.z - cz);
        return {x, z, yaw: Math.atan2(dx, dz)};
    }
    if (route.length > 3) {
        // Catmull-Rom through every point.
        const n = route.length - 1;
        const f = Math.min(u * n, n - 1e-6);
        const i = Math.floor(f);
        const t = f - i;
        const p0 = route[Math.max(i - 1, 0)];
        const p1 = route[i];
        const p2 = route[i + 1];
        const p3 = route[Math.min(i + 2, n)];
        const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
        const dcr = (a: number, b: number, c: number, d: number) => 0.5 * (-a + c + 2 * (2 * a - 5 * b + 4 * c - d) * t + 3 * (-a + 3 * b - 3 * c + d) * t * t);
        return {x: cr(p0.x, p1.x, p2.x, p3.x), z: cr(p0.z, p1.z, p2.z, p3.z), yaw: Math.atan2(dcr(p0.x, p1.x, p2.x, p3.x), dcr(p0.z, p1.z, p2.z, p3.z))};
    }
    const at = alongPath(route, u);
    return at;
}

/**
 * A route's curve sampled by length (MA1): the cumulative length at even steps of its parameter, so a share of its
 * length finds its point (`alongRouteBy`) and a flight's planned speed is its speed over the ground, not the curve's
 * parameter's (a sweep's Catmull-Rom spans differ in length). Remembered per route.
 */
const ROUTE_TABLES = new WeakMap<NavPoint[], Float64Array>();
function routeTable(route: NavPoint[]): Float64Array {
    let table = ROUTE_TABLES.get(route);
    if (table) return table;
    // (A step every 10 cm or so, 64 to 4096: a coarser table's straight pieces showed as small jolts in its speed.)
    const steps = Math.min(Math.max(Math.ceil(pathLength(route) / 0.1), 64), 4096);
    table = new Float64Array(steps + 1);
    let prev = alongRoute(route, 0);
    for (let i = 1; i <= steps; i++) {
        const p = alongRoute(route, i / steps);
        table[i] = table[i - 1] + Math.hypot(p.x - prev.x, p.z - prev.z);
        prev = p;
    }
    ROUTE_TABLES.set(route, table);
    return table;
}
/** A route's length along its curve (m). */
function routeLength(route: NavPoint[]): number {
    const table = routeTable(route);
    return table[table.length - 1];
}
/** The point a share of a route's length along it. */
function alongRouteBy(route: NavPoint[], share: number): {x: number; z: number; yaw: number} {
    const table = routeTable(route);
    const steps = table.length - 1;
    const total = table[steps];
    if (total <= 1e-9) return alongRoute(route, Math.min(Math.max(share, 0), 1));
    const want = Math.min(Math.max(share, 0), 1) * total;
    let a = 0;
    let b = steps;
    while (b - a > 1) {
        const m = (a + b) >> 1;
        if (table[m] <= want) a = m;
        else b = m;
    }
    const span = table[b] - table[a];
    return alongRoute(route, (a + (span > 1e-12 ? (want - table[a]) / span : 0)) / steps);
}

/**
 * A flock or school member's point beside its leader's pose: its own offset, which breathes (the cluster loosens and
 * tightens, each member on its own rhythm; `ease` 0 holds it still, for the moment it joins), above or below in the
 * water and the air, and its own small difference of heading.
 */
function shadowPoint(world: ScheduleWorld, at: TripPose, shadow: NonNullable<Trip["shadow"]>, epochSeconds: number, ease: number): {x: number; y: number; z: number; yaw: number} {
    const phase = (shadow.dx * 7.3 + shadow.dz * 3.1) % (Math.PI * 2);
    // (Slowly and a little: a quick in-and-out round a resting leader read as swimming in circles.)
    const breathe = 1 + ease * 0.08 * Math.sin(epochSeconds * 0.11 + phase);
    const inWater = at.y < surfaceY(world, at.x, at.z) - 0.01;
    const y = at.aloft || inWater ? at.y + shadow.dy * (1 + ease * 0.15 * Math.sin(epochSeconds * 0.15 + phase)) : at.y;
    const x = at.x + shadow.dx * breathe;
    const z = at.z + shadow.dz * breathe;
    const floor = world.sampler.heightAt(x, z);
    const top = surfaceY(world, x, z);
    const ground = at.aloft ? -Infinity : inWater ? floor + 0.2 : Math.max(floor, top);
    const ceiling = inWater ? top - 0.1 : Infinity;
    return {x, y: Math.min(Math.max(y, ground), ceiling), z, yaw: at.yaw + ease * 0.08 * Math.sin(epochSeconds * 0.15 + phase)};
}

/** The places in a tree (its trunk climbed to reach them): `tree-climb.ts`. */
const TREE_TAGS: ReadonlySet<string> = new Set(["limb", "branch", "bark", "canopy_hang", "leaf", "tree_hollow", "canopy_perch", "canopy_climb"]);
const trunks = new WeakMap<ArkWorldSampler, Map<string, Trunk | null>>();
/** The scenery's tree places by id (they know their drawn tree: its asset and placement), built when first asked. */
let sceneryById: Map<string, SceneryPoint> | null = null;
let sceneryOf: SceneryPoint[] | null = null;

/**
 * p5 (monkeys): the trunk of the tree a spot is up in (its place's tree, by the place's id), or null on the ground, a
 * rock, a wall. The drawn asset tree's trunk where the scenery's place knows its tree (`placedTrunk`); else (the
 * town's trees) one upright behind the tree's bark place. Kept per tree.
 */
export function trunkOfSpot(world: ScheduleWorld, spot: Spot): Trunk | null {
    const id = spot.point;
    const host = treeHostOf(id);
    if (!id || !host) return null;
    const bare = id.startsWith("map:") ? id.slice(4) : id;
    const town = bare.startsWith("town:");
    if (!town && !TREE_TAGS.has(bare.split(":")[0])) return null;
    let own = trunks.get(world.sampler);
    if (!own) trunks.set(world.sampler, (own = new Map()));
    if (own.has(host)) return own.get(host) ?? null;
    let trunk: Trunk | null = null;
    // (ARK-CANOPY: the town's trees too, by their drawn asset: `ArkWorldSampler.treeTrunk`.)
    if (town && world.sampler.treeTrunk) trunk = world.sampler.treeTrunk(host);
    if (!town) {
        // (The scenery's places are rebuilt on a world or islands switch: a new list, a new index.)
        const all = allAttachPoints();
        if (sceneryOf !== all) {
            sceneryOf = all;
            sceneryById = new Map(all.map((p) => [p.id, p]));
        }
        const point = sceneryById!.get(bare);
        if (point?.asset && point.wind) trunk = placedTrunk(point.asset, point.wind);
    }
    if (!trunk) {
        const bark = world.sampler.attachPoints("bark", {x: spot.x, z: spot.z, r: 24}).find((p) => treeHostOf(p.id) === host);
        if (bark) {
            const foot = world.sampler.heightAt(bark.x, bark.z);
            trunk = trunkFromBark(bark, 0.22, foot, Math.max(spot.y - foot, 1) + 1);
        }
    }
    own.set(host, trunk);
    return trunk;
}

function legPose(world: ScheduleWorld, leg: Leg, u: number, trip: Trip, epochSeconds: number): TripPose {
    const {from, to} = leg;
    const moving = u < 1;
    const up = {nx: 0, ny: 1, nz: 0};
    switch (leg.mode) {
        case "ground":
        case "water": {
            const route = leg.path ?? [from, to];
            const total = pathLength(route);
            // (Lane PC-FEEL: over a hurdle it jumps, on its arc, in the arc's own time: `wild-hurdles.ts`.)
            const bout = leg.bouts && total > 0 ? boutAt(leg.bouts, leg.seconds, u) : null;
            const hop = bout ?? (leg.hops && total > 0 ? hopAt(leg.hops, total, leg.seconds, u) : null);
            if (hop) u = Math.min(hop.d / total, 1);
            const at = alongPath(route, u);
            // It faces a point a metre and a half on along its way: a corner is turned through, not snapped.
            if (total > 0.01 && u < 1) {
                const ahead = alongPath(route, Math.min(u + (leg.look ?? 1.5) / total, 1), total);
                if (Math.hypot(ahead.x - at.x, ahead.z - at.z) > 0.05) at.yaw = Math.atan2(ahead.x - at.x, ahead.z - at.z);
            }
            const ground = world.sampler.heightAt(at.x, at.z);
            // (Its height over the ground, or in the water at its depth under the surface: the sea's 0, or on the bigger
            // island the lake's and the river's own level.)
            const level = (p: Spot) => {
                const h = world.sampler.heightAt(p.x, p.z);
                return h > surfaceY(world, p.x, p.z) ? p.y - h : 0;
            };
            const top = surfaceY(world, at.x, at.z);
            const base = ground > top ? ground : Math.max(Math.min(from.y + (to.y - from.y) * u, top), ground);
            const swum = base + level(from) * (1 - u) + level(to) * u;
            // (In a dolphin's burst it rides just under the surface, `ride` down, and leaps from there.)
            // (Lane SURFACES: a goat's jump up or down a face, from the ledge it left to the one it lands on: `wild-ledges.ts`.)
            const line = hop && !bout && leg.hops ? ledgeLine(leg.hops, hop.d) : null;
            const y = line !== null ? Math.max(line + (hop?.lift ?? 0), ground) : (bout && leg.bouts ? swum + (top - leg.bouts.ride - swum) * bout.rise : swum) + (hop?.lift ?? 0);
            // (Lane ANIMATIONS: in a ledge hop's flight, how far through it, for the rig's `leap`; absent otherwise.)
            const hopK = line !== null && hop && leg.hops ? ledgeHopK(leg.hops, hop.d) : null;
            const leaping = hopK !== null && hopK > 0 && hopK < 1 ? {ledgeLeap: hopK} : null;
            return {x: at.x, y, z: at.z, yaw: at.yaw, moving, aloft: false, ...up, beat: leg.beat, ...leaping};
        }
        case "enter":
        case "exit": {
            // Down the bank into the water, or up out of it.
            const x = from.x + (to.x - from.x) * u;
            const z = from.z + (to.z - from.z) * u;
            const ground = Math.max(world.sampler.heightAt(x, z), Math.min(from.y, to.y));
            // (Lane SURFACES: a frog's leap in, over the line on its arc: `water-leap.ts` waterLeapLeg.)
            const lift = leg.mode === "enter" && leg.hops?.length ? 4 * leg.hops[0].h * u * (1 - u) : 0;
            const y = Math.max(from.y + (to.y - from.y) * u, ground) + lift;
            return {x, y, z, yaw: Math.atan2(to.x - from.x, to.z - from.z), moving, aloft: false, ...up, beat: leg.beat};
        }
        case "air": {
            const route = leg.path ?? [from, to];
            const plan = leg.plan;
            if (!plan) {
                const at = alongRoute(route, u);
                const base = from.y + (to.y - from.y) * u;
                const ground = world.sampler.flightFloor ? Math.max(topAt(world, at.x, at.z), world.sampler.flightFloor(at.x, at.z)) : topAt(world, at.x, at.z);
                const k = Math.min(Math.min(u / (leg.rise ?? 0.18), 1), Math.min((1 - u) / (leg.fall ?? 0.22), 1));
                const lift = k * k * (3 - 2 * k);
                const y = Math.max(base + ((leg.cruise ?? trip.cruise) + Math.max(ground - base, 0)) * lift, Math.min(ground, base) + 0.05 * lift);
                return {x: at.x, y, z: at.z, yaw: at.yaw, moving, aloft: moving && lift > 0.05, ...up, beat: lift > 0.9 && leg.beat === "glide" ? "glide" : "fly"};
            }
            // (MA1) Along its route by its plan's speed (speeding up out of the take-off, slowing into the landing), not
            // at one speed from its first frame to its last.
            const {share, rate} = airProgress(plan.knots, u);
            const at = alongRouteBy(route, share);
            const stage = airStage(plan, share);
            const speed = moving ? (rate * routeLength(route)) / Math.max(leg.seconds, 1e-6) : 0;
            const air = {stage, speed, from: from.y, to: to.y, u, seconds: leg.seconds};
            // On its run or its ski: on the surface under it (the water's, or the ground's).
            if (stage === "run" || stage === "ski") return {x: at.x, y: topAt(world, at.x, at.z), z: at.z, yaw: at.yaw, moving, aloft: false, ...up, beat: "fly", air};
            // Its line from where it lifts off to where it touches down, a hump over it to its height (smoothsteps at its
            // climb's and its glide-in's angles), and over the ground and the rocks' tops where they stand higher.
            const base = airBase(world, leg, route, plan, share);
            // (v2: over the drawn rocks' tops too, `flightFloor`: the bigger island's mountain is rock-strewn. Its line rises
            // over the floor along its route as eased once for the leg, the woods it flies over in it: `overFloor`.)
            const ground = world.sampler.flightFloor ? Math.max(topAt(world, at.x, at.z), world.sampler.flightFloor(at.x, at.z)) : topAt(world, at.x, at.z);
            const lift = airLift(plan, share);
            // (SURFACES 12-05: and never under the ground it flies over: the climb's cap since lift-off (`overFloor`) held a
            // crane 10 to 20 cm into a bank rising faster than its climb just after it left the ground. Not at its cruise: there
            // its eased line is over the floor already, and the bare floor's steps would be its own, decision 287.)
            const y = Math.max(base + plan.height * lift + overAt(overFloor(world, leg), share), Math.min(ground, base) + 0.05 * lift, stage === "cruise" ? -Infinity : ground);
            // (Joining its leader it is up as soon as it is off the ground: its hump comes back to its line in the air.)
            const aloft = moving && (plan.joins ? y > ground + 0.05 : lift > 0.05);
            return {x: at.x, y, z: at.z, yaw: at.yaw, moving, aloft, ...up, beat: lift > 0.9 && leg.beat === "glide" ? "glide" : "fly", air};
        }
        case "surface": {
            // p5 (monkeys): up into a tree or down out of one: through its trunk, belly to the bark, its body along the
            // trunk and then along the limb (`tree-climb.ts`), not a level body on a straight ramp through the air.
            const fromTrunk = trunkOfSpot(world, from);
            const toTrunk = trunkOfSpot(world, to);
            if (fromTrunk || toTrunk) {
                const climb = treeClimb(from, to, fromTrunk, toTrunk, (x, z) => world.sampler.heightAt(x, z), Boolean(leg.headFirst));
                if (climb) {
                    // (PC-FEEL #9: a woodpecker or a nuthatch goes along it in hops, still between: `trunk-hitch.ts`.)
                    const along = leg.hitch && moving ? hitchAlong(u * climb.total, climb.total, leg.hitch.stride, leg.hitch.share) / Math.max(climb.total, 1e-6) : u;
                    const c = treeClimbAt(climb, along, (x, z) => world.sampler.heightAt(x, z));
                    return {x: c.x, y: c.y, z: c.z, yaw: c.yaw, moving, aloft: false, nx: c.nx, ny: c.ny, nz: c.nz, beat: c.onTree ? "climb" : "walk", forward: {x: c.fx, y: c.fy, z: c.fz}, ...(c.trunkR > 0 ? {trunkR: c.trunkR} : {}), ...(c.down ? {down: true} : {}), ...(c.backing ? {backing: true} : {})};
                }
            }
            // 3.3 fix (wall): between the ground and a wall, a trunk or a rock face: along the ground to the wall's foot,
            // then up it belly to it (`wall-climb.ts`), not a straight ramp through the air with the body half tilted.
            if (wallClimb(from, to)) {
                const steep = Math.abs(from.ny) < STEEP_NY ? from : to;
                const c = wallClimbAt(from, to, u, topAt(world, steep.x, steep.z));
                return {x: c.x, y: c.y, z: c.z, yaw: c.yaw, moving, aloft: false, nx: c.nx, ny: c.ny, nz: c.nz, beat: c.onWall || c.ny < 0.95 ? "climb" : "walk", ...(c.down ? {down: true} : {})};
            }
            // Lane CLIMB: across one wall face, its body on the face heading the way it goes (up, down head first, sideways).
            if (sameFace(from, to)) {
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const dz = to.z - from.z;
                const l = Math.hypot(dx, dy, dz) || 1;
                return {x: from.x + dx * u, y: from.y + dy * u, z: from.z + dz * u, yaw: Math.atan2(dx, dz), moving, aloft: false, nx: from.nx, ny: from.ny, nz: from.nz, beat: "climb", forward: {x: dx / l, y: dy / l, z: dz / l}, ...(dy < -0.3 * l ? {down: true} : {})};
            }
            const x = from.x + (to.x - from.x) * u;
            const z = from.z + (to.z - from.z) * u;
            const y = from.y + (to.y - from.y) * u;
            const nx = from.nx + (to.nx - from.nx) * u;
            const ny = from.ny + (to.ny - from.ny) * u;
            const nz = from.nz + (to.nz - from.nz) * u;
            const n = Math.hypot(nx, ny, nz) || 1;
            return {x, y, z, yaw: Math.atan2(to.x - from.x, to.z - from.z), moving, aloft: false, nx: nx / n, ny: ny / n, nz: nz / n, beat: "climb"};
        }
        case "shadow": {
            const shadow = trip.shadow!;
            const lead = shadow.trips.find((t) => epochSeconds >= t.start && epochSeconds < t.end) ?? shadow.trips[shadow.trips.length - 1];
            const at = basePoseOnTrip(world, lead, Math.min(epochSeconds, lead.end - 0.001));
            // Blend into its own finish over the last seconds, so the next slot starts where this one ends. On the ground
            // a blend that goes anywhere is a walk there, facing its way (turned into it over its first quarter): never
            // sliding sideways or backwards (the default view's sparrow).
            // (The walk takes as long as its walking pace says, within the last 8% of the leg: at a slower blend its
            // walk clip played in slow motion.)
            const lastPart = 1 - 0.08;
            let settleAt = lastPart;
            let walkYaw: number | null = null;
            if (u >= lastPart) {
                const blendStart = epochSeconds - (u - lastPart) * leg.seconds;
                const lead0 = shadow.trips.find((t) => blendStart >= t.start && blendStart < t.end) ?? lead;
                const p0 = shadowPoint(world, basePoseOnTrip(world, lead0, Math.min(blendStart, lead0.end - 0.001)), shadow, blendStart, 1);
                const walkDist = Math.hypot(to.x - p0.x, to.z - p0.z);
                if (!at.aloft && walkDist > 0.3) {
                    if (leg.pace) settleAt = Math.max(1 - walkDist / leg.pace / leg.seconds, lastPart);
                    if (u >= settleAt) walkYaw = Math.atan2(to.x - p0.x, to.z - p0.z);
                }
            }
            // (MA1: its leader's stage and speed in the air, landing on its own finish.)
            const air = at.air ? {...at.air, to: to.y} : undefined;
            if (u >= 1) return {x: to.x, y: to.y, z: to.z, yaw: walkYaw ?? at.yaw, moving: false, aloft: at.aloft, ...up, beat: at.beat};
            const p = shadowPoint(world, at, shadow, epochSeconds, Math.min(u / 0.08, 1));
            if (leg.lead0) {
                // (Taking off with its leader: from where it stood by it into its place, over its first JOIN_SECONDS.)
                const k0 = Math.min(Math.max((u * leg.seconds) / JOIN_SECONDS, 0), 1);
                const k = k0 * k0 * (3 - 2 * k0);
                p.x = at.x + leg.lead0.x + (p.x - at.x - leg.lead0.x) * k;
                p.z = at.z + leg.lead0.z + (p.z - at.z - leg.lead0.z) * k;
                p.y = (at.aloft ? at.y + leg.lead0.y : at.y) + (p.y - (at.aloft ? at.y + leg.lead0.y : at.y)) * k;
            }

            const blend = Math.max((u - settleAt) / (1 - settleAt), 0);
            let yaw = p.yaw;
            if (walkYaw !== null) {
                const turn = Math.atan2(Math.sin(walkYaw - p.yaw), Math.cos(walkYaw - p.yaw));
                yaw = p.yaw + turn * Math.min(blend * 4, 1);
            }
            return {x: p.x + (to.x - p.x) * blend, y: p.y + (to.y - p.y) * blend, z: p.z + (to.z - p.z) * blend, yaw, moving: walkYaw !== null ? blend > 0 : at.moving, aloft: at.aloft, ...up, beat: walkYaw !== null && blend > 0 ? "walk" : at.beat, ...(air && at.moving && walkYaw === null ? {air} : {})};
        }
        case "pause":
        default:
            return {x: from.x, y: from.y, z: from.z, yaw: leg.yaw ?? (Math.atan2(to.x - from.x, to.z - from.z) || 0), moving: false, aloft: false, ...up, beat: leg.beat};
    }
}

/** How fast an animal turns where it stands (rad/s, about 90 degrees a second). */
export const TURN_RATE = 1.6;

/**
 * Where an animal on a trip is at a world time (its foot point), which way it faces, and its beat, with its recipe's
 * episode laid over (`behaviour-recipes.ts`: a fishing dive, a contest, a dust bath; `act` says which).
 */
export function poseOnTrip(world: ScheduleWorld, trip: Trip, epochSeconds: number): RecipePose {
    return episodePose(world, trip, basePoseOnTrip(world, trip, epochSeconds), epochSeconds, KIT);
}

/** The marks (holes, mounds, hollows) an animal's recent recipe episodes left, still there now (pure: its last slots' trips). */
export function recipeMarks(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): RecipeMark[] {
    const trips: Trip[] = [];
    for (let back = 0; back < Math.ceil(MARK_SECONDS / SLOT_SECONDS) + 1; back++) trips.push(tripAt(world, profile, animal, epochSeconds - back * SLOT_SECONDS, hoursAt, activity));
    return marksOf(world, trips, epochSeconds, KIT);
}

/** Its coat from its recent recipe acts (wet after a bathe or dive, muddy after a wallow, dusty after a dust bath): pure. */
export function recipeCoat(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): RecipeCoat {
    const trips: Trip[] = [];
    for (let back = 0; back < Math.ceil(1200 / SLOT_SECONDS) + 1; back++) trips.push(tripAt(world, profile, animal, epochSeconds - back * SLOT_SECONDS, hoursAt, activity));
    return coatOf(world, trips, epochSeconds, KIT);
}

/** An animal's nest site this season (for a builder, until the props lane's nests are wired), or null. */
export function recipeNest(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number): Spot | null {
    return nestSiteOf(world, profile, animal, profile.slug, KIT, epochSeconds);
}

/** The recipe episode its pose plays at a world time on a trip (a pair's meeting, its stay's episode, a murmuration), or null. */
export function drawnRecipeAt(world: ScheduleWorld, trip: Trip, epochSeconds: number): DrawnRecipe | null {
    return drawnRecipe(world, trip, epochSeconds, KIT);
}

/** The pair meetings it has that start between two world times, as its pose plays them (`behaviour-recipes.ts` pairMeetings). */
export function pairMeetingsAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, from: number, to: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): DrawnRecipe[] {
    return pairMeetings(world, {animal, profile, slug: profile.slug, activity, hoursAt}, KIT, from, to, (t) => !awakeIn(profile, activity, animal, slotStart(animal, slotOf(animal, t)), hoursAt));
}

/** Lane SIG5 (the behaviours harness): the pair meeting's episode it plays at a world time, with its keys, or null. */
export function pairEpisodeAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epoch: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): Episode | null {
    return pairEpisode(world, {animal, profile, slug: profile.slug, activity, hoursAt}, KIT, epoch);
}

/**
 * When a trip has it in the air (world seconds): from its first flying leg's start to its last one's end (a flight's
 * leg, a flock follower's leader-led legs), or null for a trip on foot or in the water. A flight slot mostly isn't
 * flight: it waits where it is, flies a few seconds to tens of seconds, and spends the rest of its slot where it came
 * down (a kingfisher: about 30 s waiting, 2 to 15 s in the air, the rest on its perch). The card and the logs say
 * "flying" only for this span (lane ark-activities, 2026-11-14).
 */
export function flightSpan(trip: Trip): {from: number; to: number} | null {
    let t = trip.start;
    let from = Infinity;
    let to = -Infinity;
    for (const leg of trip.legs) {
        const end = t + leg.seconds;
        if (leg.mode === "air") {
            from = Math.min(from, t);
            to = Math.max(to, end);
        } else if (leg.mode === "shadow") {
            // (A flock follower is where its leader is: in the air while its leader's trips have it there.)
            for (const lead of trip.shadow?.trips ?? []) {
                const span = flightSpan(lead);
                if (!span || span.to <= t || span.from >= end) continue;
                from = Math.min(from, Math.max(span.from, t));
                to = Math.max(to, Math.min(span.to, end));
            }
        }
        t = end;
    }
    return Number.isFinite(from) && to > from ? {from, to} : null;
}

/** What its stay at a flight's end is, as the card says it: pecking about for food, or settled (resting, preening). */
export function stayIsFeeding(trip: Trip): boolean {
    return trip.stay.some((beat) => beat.beat === "peck" || beat.beat === "bite" || beat.beat === "chew");
}

/** A trip's recipe episode at its destination, if it has one (for the tests and the review sample). */
export function tripEpisode(world: ScheduleWorld, trip: Trip): Episode | null {
    return episodeOfTrip(world, trip, KIT);
}

/** Where an animal on a trip is at a world time without its recipe's episode (the schedule's own pose). */
export function basePoseOnTrip(world: ScheduleWorld, trip: Trip, epochSeconds: number): TripPose {
    const into = epochSeconds - trip.start;
    if (into < trip.arrive - trip.start) {
        let t = Math.max(into, 0);
        for (const leg of trip.legs) {
            if (t < leg.seconds || leg === trip.legs[trip.legs.length - 1]) {
                const pose = legPose(world, leg, leg.seconds > 0 ? Math.min(t / leg.seconds, 1) : 1, trip, epochSeconds);
                // Setting off it turns from the way it was facing to its way over 0.8 s, not in an instant; a big turn is
                // made on the spot first (a turn leg, at TURN_RATE) before it walks.
                const since = Math.max(into, 0);
                const easing = trip.legs[0]?.turn ? trip.legs[0].seconds : 0.8;
                if (since < easing && trip.from.yaw !== undefined && !trip.shadow) {
                    let turn = pose.yaw - trip.from.yaw;
                    while (turn > Math.PI) turn -= Math.PI * 2;
                    while (turn < -Math.PI) turn += Math.PI * 2;
                    return {...pose, yaw: trip.from.yaw + turn * (since / easing)};
                }
                return pose;
            }
            t -= leg.seconds;
        }
    }
    if (trip.shadow) {
        const leg = trip.legs[trip.legs.length - 1];
        return legPose(world, leg, 1, trip, epochSeconds);
    }
    // At its destination: its beats (a step walks it on).
    const since = epochSeconds - trip.arrive;
    const to = trip.to;
    const stay = trip.stay;
    const last = trip.legs[trip.legs.length - 1];
    const lastPose = last ? legPose(world, last, 1, trip, epochSeconds) : null;
    const startYaw = lastPose ? lastPose.yaw : trip.from.yaw ?? stay[0]?.yaw ?? 0;
    const up = {nx: to.nx, ny: to.ny, nz: to.nz};
    if (!stay.length) {
        // (No beats, asleep say: it turns where it lies to the heading it settles to, at TURN_RATE, so its slot ends facing
        // the way the next one starts from. 2026-11-12: it kept the way it came in all slot and snapped round at the next.)
        // (Not under a recipe, whose own steps start from the way it came in.)
        const settleYaw = trip.recipe ? startYaw : trip.finish.yaw ?? startYaw;
        let turn = settleYaw - startYaw;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        const turned = Math.min(Math.max(since / Math.max(Math.abs(turn) / TURN_RATE, 0.8), 0), 1);
        return {x: to.x, y: to.y, z: to.z, yaw: startYaw + turn * turned, moving: false, aloft: false, ...up, beat: trip.doing === "sleep" || trip.doing === "to_roost" ? "sleep" : "rest"};
    }
    let i = 0;
    while (i + 1 < stay.length && stay[i + 1].at <= since) i++;
    const beat = stay[i];
    const before = i > 0 ? stay[i - 1] : {x: to.x, z: to.z, yaw: startYaw};
    const stepSeconds = beat.dur ?? (beat.beat === "play" ? 0.8 : beat.beat === "stalk" ? 2.5 : 1.2);
    const u = Math.min(Math.max((since - beat.at) / stepSeconds, 0), 1);
    const x = before.x + (beat.x - before.x) * u;
    const z = before.z + (beat.z - before.z) * u;
    const onGround = Math.abs(to.y - topAt(world, to.x, to.z)) < 0.05 && !(to.y < surfaceY(world, to.x, to.z));
    const y = onGround && (x !== to.x || z !== to.z) ? topAt(world, x, z) : to.y;
    const wrapTurn = (a: number) => {
        let v = a;
        while (v > Math.PI) v -= Math.PI * 2;
        while (v < -Math.PI) v += Math.PI * 2;
        return v;
    };
    const stepped = beat.x !== before.x || beat.z !== before.z;
    const moving = u < 1 && stepped;
    let yaw: number;
    if (stepped) {
        // A step faces where it goes (it turned into it over its first quarter), and only once it has stopped does it
        // turn to the heading it settles to (over 0.6 s): never walking sideways or backwards.
        const way = Math.atan2(beat.x - before.x, beat.z - before.z);
        const into = before.yaw + wrapTurn(way - before.yaw) * Math.min(u * 4, 1);
        // (Done before the next beat begins, so nothing snaps there.)
        const room = (stay[i + 1]?.at ?? Infinity) - beat.at - stepSeconds;
        const after = Math.min(Math.max((since - beat.at - stepSeconds) / Math.min(Math.max(room, 0.15), 0.6), 0), 1);
        yaw = u < 1 ? into : way + wrapTurn(beat.yaw - way) * after;
    } else {
        // Turning where it stands (on arriving: from the way it came in, a landing kept on its line) at TURN_RATE, in
        // no less than 0.8 s, and done before the next beat begins (the recipes lane saw a 149 degree landing snap).
        const turn = wrapTurn(beat.yaw - before.yaw);
        const room = (stay[i + 1]?.at ?? Infinity) - beat.at;
        const time = Math.min(Math.max(Math.abs(turn) / TURN_RATE, 0.8), Math.max(room, 0.15));
        yaw = before.yaw + turn * Math.min(Math.max((since - beat.at) / time, 0), 1);
    }
    return {x, y: i === stay.length - 1 && u >= 1 ? trip.finish.y : y, z, yaw, moving, aloft: false, ...up, beat: beat.beat};
}

/** In the air for the whole of a behaviour, not just its trip (none now: flights are goals, they land). */
export function airborneDoing(doing: ArkDoing): boolean {
    return doing === "fly" || doing === "soar";
}

// MARK: Predators and prey

/** Roosts an animal resting in is out of sight: a den, a burrow, a cave, a tree hole, a crevice. */
const ENCLOSED_ROOSTS: ReadonlySet<ArkRoost> = new Set<ArkRoost>(["den", "burrow", "cave", "tree_hole", "crevice"]);

/**
 * Whether its schedule has it settled at its roost now (asleep there, or resting there), and whether that roost hides
 * it (`enclosed`: a den, a burrow, a cave, a tree hole, a crevice). Pure and shared: the runtime lane's `arkOutside`
 * rotation (live-budget.ts) can hide these first, so an animal out of sight is plausibly at home, the same for every
 * viewer (it never depends on a viewer's budget).
 */
export function restingAtRoost(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, activity?: ArkBehaviourProfile["activity"] | null): {resting: boolean; enclosed: boolean} {
    const trip = tripAt(world, profile, animal, epochSeconds, hoursAt, activity);
    if (epochSeconds < trip.arrive) return {resting: false, enclosed: false};
    const settled = trip.doing === "sleep" || trip.doing === "to_roost" || trip.doing === "rest";
    if (!settled) return {resting: false, enclosed: false};
    const roost = roostOf(world, profile, animal);
    const at = poseOnTrip(world, trip, epochSeconds);
    const home = Math.hypot(at.x - roost.x, at.z - roost.z) < Math.max(animal.length * 2, 1.5) && !at.moving;
    return {resting: home, enclosed: home && ENCLOSED_ROOSTS.has(profile.roost)};
}

/** The farthest any prey animal notices a predator in the shared layer (open ground, a big prey, a big hunter on the move). */
export const WARY_METRES = 55;

/** How far one can see across each zone, against open grassland (trees, reeds and undergrowth hide a hunter). */
const OPENNESS: Partial<Record<ArkZone, number>> = {grassland: 1.15, desert: 1.15, polar: 1.15, mountains: 1, seashore: 1, open_ocean: 1, coral_reef: 0.9, river_lake: 0.9, farm_garden: 0.9, wetland: 0.8, woodland: 0.65, rainforest: 0.5};

/**
 * How far a prey animal notices a predator (scene metres), on the reactive layer's sight model
 * (flee-envelope.md §2): its own sight by how it moves (a bird's best, a fish's short) and its size, how easy the
 * hunter is to see (bigger, and moving, more), and how open its zone is. A zebra sees a lion walking across the
 * grassland about 43 m off, one lying still about 24 m; a forest hides both at half that.
 */
export function waryRange(prey: ArkBehaviourProfile, zone: ArkZone, hunterLength: number, hunterMoving: boolean): number {
    const sight = prey.move === "fly" || prey.moves.includes("fly") ? 40 : aquatic(prey) ? 12 : 30;
    const size = 0.7 + (prey.size ?? 40) / 160;
    const seen = (hunterMoving ? 1.25 : 0.7) * (0.7 + 0.15 * Math.min(Math.max(hunterLength, 0.2), 3));
    return Math.min(Math.max(sight * size * seen * (OPENNESS[zone] ?? 0.8), 4), WARY_METRES);
}

/**
 * The nearest of its predators it can see at a moment (awake, within its `waryRange` of anywhere in its range: `near`
 * and `radius`, where it is about), or null. Pure: the predator's own schedule, which never depends on its prey's
 * (and never the prey's own earlier slots: measuring from where the last slot left it would chain back through every
 * slot before it). `d` is the distance from `near`.
 */
export function threatAt(world: ScheduleWorld, profile: ArkBehaviourProfile, animal: ScheduleAnimal, epochSeconds: number, hoursAt: HoursAt, near: {x: number; z: number} = animal.home, radius = 0): {x: number; z: number; d: number} | null {
    if (!animal.threats?.length) return null;
    let best: {x: number; z: number; d: number} | null = null;
    for (const threat of animal.threats) {
        const trip = tripAt(world, threat.profile, threat.animal, epochSeconds, hoursAt, threat.activity);
        if (trip.doing === "sleep" || trip.doing === "to_roost") continue;
        const at = poseOnTrip(world, trip, epochSeconds);
        const d = Math.hypot(at.x - near.x, at.z - near.z);
        if (d - radius < waryRange(profile, animal.zone, threat.animal.length, at.moving) && d > 0.01 && (!best || d < best.d)) best = {x: at.x, z: at.z, d};
    }
    return best;
}

/**
 * Each animal's predators (`ScheduleAnimal.threats`), from the food links: only top predators (ones nothing aboard
 * eats), so no schedule ever waits on one that waits on it. Call after the homes are spaced; then `forgetSchedules`.
 */
export function wireThreats(list: Array<{slug: string; animal: ScheduleAnimal; profile: ArkBehaviourProfile; activity: ArkBehaviourProfile["activity"] | null | undefined}>, eats: (predator: string, prey: string) => boolean) {
    const slugs = Array.from(new Set(list.map((i) => i.slug)));
    const hunters = slugs.filter((p) => slugs.some((q) => q !== p && eats(p, q)));
    const top = new Set(hunters.filter((p) => !slugs.some((q) => q !== p && eats(q, p))));
    const tops = list.filter((i) => top.has(i.slug));
    // (Worked out once a kind, not once an animal: who threatens an animal depends only on its kind. The same lists.)
    const ofKind = new Map<string, ScheduleThreat[] | null>();
    for (const i of list) {
        let threats = ofKind.get(i.slug);
        if (threats === undefined) {
            const found = tops.filter((p) => p.slug !== i.slug && eats(p.slug, i.slug)).map((p) => ({animal: p.animal, profile: p.profile, activity: p.activity}));
            ofKind.set(i.slug, (threats = found.length ? found : null));
        }
        i.animal.threats = threats;
    }
}

/**
 * Its fixed roost (the map's: `scheduleRoost`) worked out the first time anything asks for it, not when its schedule is
 * made: the same spot, the cost (a den's search among the rocks) moved out of the mount to its first step, which the
 * scene spreads over frames. (Runtime's phone profile, 2026-11-11: 0.87 s of the mount at 3,137 animals.)
 */
export function withLazyRoost(animal: Omit<ScheduleAnimal, "roost">, find: () => Spot | null): ScheduleAnimal {
    let roost: Spot | null | undefined;
    Object.defineProperty(animal, "roost", {
        get: () => (roost === undefined ? (roost = find()) : roost),
        set: (value: Spot | null | undefined) => {
            roost = value;
        },
        enumerable: true,
        configurable: true
    });
    return animal as ScheduleAnimal;
}

/** The least a predator is kept from an animal it eats (or that eats it), beyond both their reaches: 20 m (owner's problem 6). */
export const SAFE_METRES = 20;
/**
 * The most the body-length part of a safe distance asks (m): six body lengths was for the old drawn sizes (a 3.5 m
 * whale, 21 m); at true size a 14 m humpback would need 84 m, more sea than the island has. Motion pass §3.
 */
export const SAFE_MOST = 40;

export type HomeInput = {id: string; slug: string; home: {x: number; z: number}; length: number; walkable: (x: number, z: number) => boolean};
export type SpacedHome = {home: {x: number; z: number}; range: number | null; prey: {x: number; z: number} | null};

/**
 * Predators' home ranges kept a safe distance from their prey's (visual only; the server decides every meal).
 * `reachOf(id)` is how far an animal (a leader with its group round it) can get from its home. A predator whose reach
 * comes within the safe distance (6 body lengths, at most `SAFE_MOST` and at least `SAFE_METRES`) of the reach of an animal it eats (or of one that
 * eats it) is moved to the nearest clear walkable spot, searching outward to 120 m; where none is clear, it goes to
 * the clearest spot found and both ranges shrink until they keep the distance. Biggest predators first. Returns the
 * moved homes and range caps (prey whose range shrank are in it too, with their own home).
 */
export function spaceHomes(animals: HomeInput[], eats: (predator: string, prey: string) => boolean, reachOf: (id: string) => number): Map<string, SpacedHome> {
    const job = spaceHomesTasks(animals, eats, reachOf);
    return new SlicedBuild(job.tasks, job.finish).run();
}

/**
 * `spaceHomes` as tasks, one predator each, biggest first (`behaviour-build.ts`: about 6 ms a frame), with the same
 * result to the last digit as the loop it replaced (2026-11-11, the backfill scale: 3,140 animals took 3.4 s on a
 * phone). The same rule, worked out more cheaply:
 * - who eats whom once per pair of kinds, and each animal's prey and enemies from an index by kind (was every pair
 *   of animals, for every animal: 5 million `eats` calls at 3,140 animals);
 * - a spot's clearance (its distance to the nearest enemy's reach) from a grid of the enemies' homes, nearest cells
 *   first, stopping where no further enemy can be nearer: the same minimum;
 * - a candidate spot's walkable test (the map's habitat, a ground sample each) only when the spot could change
 *   anything: better than the best so far, or clear.
 */
export function spaceHomesTasks(animals: HomeInput[], eats: (predator: string, prey: string) => boolean, reachOf: (id: string) => number): {tasks: BuildTask[]; finish: () => Map<string, SpacedHome>} {
    const out = new Map<string, SpacedHome>();
    const home = new Map(animals.map((a) => [a.id, {...a.home}]));
    const reach = new Map(animals.map((a) => [a.id, reachOf(a.id)]));
    const sorted = [...animals].sort((a, b) => b.length - a.length || a.id.localeCompare(b.id));
    // Each kind's animals in their given order (the order the old filters kept), and who eats whom by kind.
    const order = new Map(animals.map((a, i) => [a.id, i]));
    const byKind = new Map<string, HomeInput[]>();
    for (const a of animals) {
        const list = byKind.get(a.slug);
        if (list) list.push(a);
        else byKind.set(a.slug, [a]);
    }
    const kinds = Array.from(byKind.keys());
    // Each kind's prey kinds and enemy kinds (it eats them, or they eat it), worked out once per kind.
    const preyKindsOf = new Map<string, string[]>();
    const enemyKindsOf = new Map<string, string[]>();
    const preyKinds = (p: string) => {
        let list = preyKindsOf.get(p);
        if (!list) preyKindsOf.set(p, (list = kinds.filter((k) => eats(p, k))));
        return list;
    };
    const enemyKinds = (p: string) => {
        let list = enemyKindsOf.get(p);
        if (!list) {
            const prey = new Set(preyKinds(p));
            enemyKindsOf.set(p, (list = kinds.filter((k) => prey.has(k) || eats(k, p))));
        }
        return list;
    };
    const ofKinds = (list: string[], not: HomeInput) => {
        const found: HomeInput[] = [];
        for (const kind of list) for (const a of byKind.get(kind)!) if (a.id !== not.id) found.push(a);
        return found.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    };
    const GRID = 12;
    // Each predator a task that resumes (2026-11-11: a predator's whole search, 40 rings of 24 spots, each a habitat
    // test, was one 0.44 s task on the phone): its setup, then one ring of its search a call, then its ending. The same
    // steps in the same order as all at once.
    const tasks: BuildTask[] = sorted.map((predator) => {
        let resume: (() => boolean) | null = null;
        return () => {
            if (!resume) resume = predatorSearch(predator);
            return resume();
        };
    });
    function predatorSearch(predator: HomeInput): () => boolean {
        const itsPrey = preyKinds(predator.slug);
        if (!itsPrey.length) return () => true;
        const prey = ofKinds(itsPrey, predator);
        if (!prey.length) return () => true;
        const enemies = ofKinds(enemyKinds(predator.slug), predator);
        const safeTo = (other: HomeInput) => Math.max(SAFE_METRES, Math.min(Math.max(predator.length, other.length) * 6, SAFE_MOST));
        const need = (other: HomeInput) => safeTo(other) + reach.get(predator.id)! + reach.get(other.id)!;
        // The enemies' homes in a grid (as they are now: earlier predators may have moved), and the most any needs.
        // (Each enemy as numbers: its home and what it needs do not change during this predator's search.)
        const cells = new Map<number, number[]>();
        const cellKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
        let needMax = 0;
        let minI = Infinity;
        let maxI = -Infinity;
        let minJ = Infinity;
        let maxJ = -Infinity;
        for (const o of enemies) {
            const at = home.get(o.id)!;
            const i = Math.floor(at.x / GRID);
            const j = Math.floor(at.z / GRID);
            const key = cellKey(i, j);
            const needs = need(o);
            const list = cells.get(key);
            if (list) list.push(at.x, at.z, needs);
            else cells.set(key, [at.x, at.z, needs]);
            needMax = Math.max(needMax, needs);
            minI = Math.min(minI, i);
            maxI = Math.max(maxI, i);
            minJ = Math.min(minJ, j);
            maxJ = Math.max(maxJ, j);
        }
        /**
         * min over enemies of (distance to its home − what it needs), exactly: rings of cells outward till none can be
         * less. With `above`, it may stop at the first value at or below it (returning that value): the search only asks
         * whether a spot beats the best so far.
         */
        const clearance = (x: number, z: number, above = -Infinity) => {
            let least = Infinity;
            if (!enemies.length) return least;
            const ci = Math.floor(x / GRID);
            const cj = Math.floor(z / GRID);
            const last = Math.max(ci - minI, maxI - ci, cj - minJ, maxJ - cj);
            for (let r = 0; r <= last; r++) {
                if ((r === 0 ? 0 : (r - 1) * GRID) - needMax >= least) break;
                for (let di = -r; di <= r; di++) {
                    const ring = Math.abs(di) === r;
                    for (let dj = -r; dj <= r; dj += ring ? 1 : 2 * r) {
                        const list = cells.get(cellKey(ci + di, cj + dj));
                        if (!list) continue;
                        for (let n = 0; n < list.length; n += 3) {
                            const v = Math.hypot(list[n] - x, list[n + 1] - z) - list[n + 2];
                            if (v < least) {
                                least = v;
                                if (least <= above) return least;
                            }
                        }
                    }
                }
            }
            return least;
        };
        const start = home.get(predator.id)!;
        let best = {x: start.x, z: start.z, c: clearance(start.x, start.z)};
        let found = false;
        let d = 3;
        const mx = best.c < 0 ? prey.reduce((sum, p) => sum + home.get(p.id)!.x, 0) / prey.length : 0;
        const mz = best.c < 0 ? prey.reduce((sum, p) => sum + home.get(p.id)!.z, 0) / prey.length : 0;
        const away = Math.atan2(start.x - mx, start.z - mz);
        /** One ring of its search; true once the search is over. */
        const ring = (): boolean => {
            if (d > 120 || found) return true;
            for (let k = 0; k < 24 && !found; k++) {
                const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.27;
                const x = start.x + Math.sin(a) * d;
                const z = start.z + Math.cos(a) * d;
                // (Its walkable test only where it could matter: a spot no better than the best and not clear
                // changes nothing, walkable or not.)
                const c = clearance(x, z, best.c);
                if (c <= best.c && c < 0) continue;
                if (!predator.walkable(x, z)) continue;
                if (c > best.c) best = {x, z, c};
                if (c >= 0) found = true;
            }
            d += 3;
            return d > 120 || found;
        };
        const searched = best.c < 0;
        /** After the search (if it needed one): its home, the shrinking where nowhere was clear, and its result. */
        const ending = () => {
        if (searched) {
            home.set(predator.id, {x: best.x, z: best.z});
            if (!found) {
                // Nowhere clear: both ranges shrink until they keep the distance (half a metre at least).
                for (const other of enemies) {
                    const at = home.get(other.id)!;
                    const d = Math.hypot(at.x - best.x, at.z - best.z);
                    const free = d - safeTo(other);
                    const total = reach.get(predator.id)! + reach.get(other.id)!;
                    if (free >= total) continue;
                    const k = Math.max(free, 1) / total;
                    reach.set(predator.id, Math.max(reach.get(predator.id)! * k, 0.5));
                    reach.set(other.id, Math.max(reach.get(other.id)! * k, 0.5));
                    const prior = out.get(other.id);
                    out.set(other.id, {home: prior?.home ?? {...at}, range: reach.get(other.id)!, prey: prior?.prey ?? null});
                }
            }
        }
        const at = home.get(predator.id)!;
        const nearest = [...prey].sort((a, b) => Math.hypot(home.get(a.id)!.x - at.x, home.get(a.id)!.z - at.z) - Math.hypot(home.get(b.id)!.x - at.x, home.get(b.id)!.z - at.z))[0];
        const shrunk = reach.get(predator.id)! < reachOf(predator.id) - 1e-9;
        out.set(predator.id, {home: {...at}, range: shrunk ? reach.get(predator.id)! : out.get(predator.id)?.range ?? null, prey: {...home.get(nearest.id)!}});
        };
        return () => {
            if (searched && !ring()) return false;
            ending();
            return true;
        };
    }
    return {tasks, finish: () => out};
}

/** What the recipe engine may use of the schedule (passed in, so it imports no schedule code). */
const KIT: ScheduleKit = {
    placeNear,
    spotOf,
    groundSpot,
    rangeSpot,
    waterSpot,
    roostOf,
    tripAt: (world, profile, animal, epochSeconds, hoursAt, activity) => tripAt(world, profile, animal, epochSeconds, hoursAt, activity),
    basePose: basePoseOnTrip,
    flies,
    aquatic,
    floats,
    amphibious
};
