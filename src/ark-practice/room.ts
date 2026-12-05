/**
 * Practice mode's room (decision 534): one of the viewer's own animals steered in the browser, on the real snapshot's
 * island, with the player-control core (`src/ark-control`) doing what the live server would: the mover over the terrain
 * (walkability, slopes, water), the pose check at the wire's 10 Hz (a refused step snaps back, as a CORRECTION does),
 * and the meters (stamina, the habitat's fit).
 *
 * Nothing here reaches the network or the shared Ark. The buttons are the kind's own behaviours (`behaviours.ts`, from its
 * data): they play animations and log to the console. Hunt is a practice chase (`hunt.ts`: a catch plays its moment;
 * the prey is dead for this practice only, its body laid where it fell, and the hunter eats it: `eatCatch`) and Court a
 * display its partner answers (lane PC-FEEL); neither sends an outcome, meal or event.
 *
 * Pure: no DOM, no three, no fetch.
 */

import {isDrawnPart} from "@/ark-control/rock-surfaces";
import {abilitiesOf, controllable, type Abilities} from "@/ark-control/species";
import {roundInput} from "@/ark-control/hurdle";
import {restingY, startMover, stepMover, NO_INPUT, type ControlInput, type MoverState} from "@/ark-control/movement";
import {cellAllows, rockStepUp, surfaceY, swimBand, waterModeFor} from "@/ark-control/rules";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import {canStrike, drainKind, freshMeters, payStrike, signals, stepMeters, type Meters} from "@/ark-control/meters";
import {suitability, type AnimalHome} from "@/ark-control/habitat";
import type {AnimalFacts} from "@/ark-control/rules";
import {CELL, penKind, standingCell, standsOnTop, withPen, type PenInfo, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {boundFacts, homePen} from "@/ark-practice/home-pen";
import {behaviourClipsAt, buttonsOf, withEggButton, BUTTONS_MOST, type KindBehaviour, type KindButton} from "@/ark-control/behaviours";
import type {ArkArea, ArkZone} from "@/ark-scene/types";
import {bodyMeets, colliderDistance, ColliderSet, type Collider, type ColliderKind} from "@/ark-scene/collide/colliders";
import type {Solid} from "@/ark-control/solids";
import {bodyRadius, bodyShape} from "@/ark-scene/collide/bodies";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import type {SurfacePoint} from "@/ark-scene/micro";
import {clingAt, clingFrame, clingStart, clingStep, clingTarget, CLING_KINDS, type Cling} from "@/ark-practice/cling";
import {canopyAt, canopyFrame, canopyStep, takeHold, CANOPY_HOLD_ENDS_D, CANOPY_REACH_M, type CanopyHold, type CanopyPoint} from "@/ark-practice/canopy-walk";
import {rangeCrossAt, rangeCrossTo, rangeHoldNear, type CanopyRange, type RangeHop} from "@/ark-scene/positions/canopy-range";
import {airStep, boardJump, hop, jumpOff, rideBasis, rideFrame, rideStep, tiltOnHost, SPOT_END, TURN_RATE, type Ride, type RideHost, type RideSpot} from "@/ark-practice/ride";
import {solidDistance} from "@/ark-control/solids";
import {hopAt, hopReach, hopTo, trunkClear, type BranchHop} from "@/ark-control/branch-hop";
import {CrownDescent, trunkJumpOf} from "@/ark-control/crown-descent";
import {tooFarWord} from "@/ark-scene/control/crossing";
import {hopFlight, hops} from "@/ark-scene/riders";
import {waterLeapAhead} from "@/ark-control/water-leap";
import {ledgeAhead} from "@/ark-control/ledge-jump";
import {keptInside, type KeptPlace} from "@/ark-scene/islands/town/kept-place";
import {WATER_KIND} from "@/ark-control/terrain";
import {actRefusal, courtBehaviour, playableBehaviour, type ActPlace} from "@/ark-practice/act-gate";
import {AUTO_STRIKE_COOLDOWN_MS, catchDistance, huntStep, huntStyleOf, rushDistance, SATED_PROMPT_MS, strikeRange, type Hunt, type HuntTarget} from "@/ark-practice/hunt";
import {REACH_WORDS, swipeReachOf} from "@/ark-control/hunt-reach";
import {raidOutcome, raidStep, type RaidProgress} from "@/ark-practice/egg-raid";
import {hangsWhereItLands} from "@/ark-scene/locomotion/bat-hang";
import {landBelow, NO_LANDING_DRY, NO_LANDING_WATER, PERCH_GIVE_UP_TURN} from "@/ark-control/perch-steer";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {jumpArc, jumpOf} from "@/ark-control/jump";
import huntActs from "@/ark-scene/hunt-acts.json";
import {calmForMoment, nextMoment, MOMENT_START_GRACE_S} from "@/ark-control/moments";
import type {MomentKind} from "@/ark-scene/dung";

/**
 * Clings to a sheer face (a house's wall, a rock's side): its data's clinging surface (`behaviour-profile.ts` surface
 * "any" / "upside": geckos, spiders, beetles, snails). A cat or a binturong climbs trunks (the core's climb), not walls.
 */
export function wallClinger(slug: string): boolean {
    return behaviourProfile(slug).surface !== null;
}

/** `enclosure`: its stored container (`voyage_animals.enclosure`), the pen it falls back to (`home-pen.ts`). */
export type PracticeAnimal = {id: string; slug: string; zone: ArkZone; area: ArkArea | null; enclosure?: string | null};

/** A button: one of the kind's own behaviours (`behaviours.ts`: from its data), or Hunt or Court (shared mode only). */
export type PracticeButton = KindButton;
export type SharedOnly = "hunt" | "court";

/** The wire's pose rate: the check runs on every tenth of a second's pose, as the server would. */
export const POSE_PERIOD_MS = 100;

/** Why steering this kind is not possible at all, or null when it is (swimmers too: on the water, by the core's rules). */
export function practiceRefusal(slug: string): "sessile" | null {
    return controllable(slug) ? null : "sessile";
}

/**
 * The mode it starts in where it stands (the core's `waterModeFor`: on the ground, wading, paddling at the surface,
 * swimming under it), and its height; null when it can't be there (a fish not over water).
 */
export function practiceStart(a: Abilities, cell: TerrainCell | null, ground: number, drawnY?: number): {mode: MoverState["mode"]; y: number} | null {
    if (!cell) return a.land ? {mode: "ground", y: ground} : null;
    let mode = waterModeFor(a, cell);
    if (!mode) return null;
    // PRACTICE-PEN: a swimmer that breathes air but has no paddle (a sea turtle, a dugong: its paddle pace 0) starts
    // swimming: at the surface it could not move at all (the owner's sweep, the aquarium's ocean tank).
    const level = surfaceY(cell);
    // (And one drawn under the surface by more than its height, a kept tank's turtle at its drawn depth, starts swimming
    // there: since non-walking air breathers paddle at their swimming pace (be0a56d31, the owner's grebes and loons on
    // the water), a sea turtle drawn mid-tank was put at the surface.)
    const under = drawnY !== undefined && drawnY < level - Math.max(a.height, 0.1);
    if (mode === "paddle" && a.canSwim && (a.paddle <= 0 || under) && cell.depth > 0.3) mode = "swim";
    if (mode === "swim") {
        // (At its drawn depth (a kept tank's: `drawnY`), held to the band the mover swims in: over its bed by 0.1 m (or its
        // deepest dive), under its top. A koi drawn 4 cm over its pond's bed was lifted to that band in its first step,
        // faster than a swimmer may rise, and refused there for good: lane PC-EDGES's climb rate.)
        const {floor: bed, top} = swimBand(a, level, cell.depth, ground);
        if (drawnY !== undefined) return {mode, y: Math.min(Math.max(drawnY, bed), top)};
        return {mode, y: Math.min(Math.max(level - Math.min(cell.depth * 0.4, Math.max(0.3 * a.D, 0.3)), bed), top)};
    }
    return {mode, y: restingY(a, mode, cell, ground, surfaceY(cell))};
}

export type PracticeFrame = {
    x: number;
    z: number;
    y: number;
    yaw: number;
    speed: number;
    mode: MoverState["mode"];
    pitch: number;
    /** Its roll (rad, the scene's: its left side up positive): on a drawn rock, its body normal to the rock (`rockTiltAt`). */
    roll?: number;
    moving: boolean;
    /** On the ground (or at a wade): the scene puts it on its own ground; otherwise at `y`. */
    grounded: boolean;
    /** A behaviour's clips while it plays, else null. */
    clips: readonly string[] | null;
    /** The behaviour playing (its stable id), or null. */
    behaviour: string | null;
    stamina: number;
    /** The habitat's fit here, 0 (wrong) to 1. */
    habitat: number;
    /** The last refused step's reason (the HUD's notice), or null. */
    notice: MoverState["blocked"];
    /** Steps the pose check refused (snapped back). */
    corrections: number;
    /** In the air (a flyer): the scene draws it at `y` with its flight clips. */
    aloft: boolean;
    /** The HUD's word for its flight now, or null on the ground or in the water. */
    flight: FlightWord | null;
    /** The core mover's clip this frame (`takeoff`, `flap`, `glide`, `soar`, `land`, ...). */
    clip: string;
    /** On a solid thing's face or top (a gecko up a house's wall, `cling.ts`), on its host or in a jump: its body's surface frame; null otherwise. */
    surface: SurfacePoint | null;
    /** On its host (a flea on its cat, `ride.ts`): the host and its spot there (the scene draws it on the host as drawn); null otherwise. */
    ride: {host: string; s: number; phi: number} | null;
    /** PC-FEEL item 4: what the automation is doing or why it can't (the HUD's word): "Too high to jump", "Perched". */
    hint?: string | null;
    /**
     * Resume14 item 5c, practice as live: its dung, urine or marking moment now (`moments.ts`: its id and the world's clock,
     * as a wild one's), control held for it till `until` (epoch s); where it stands (world frame) for its mark. Null: none.
     */
    moment?: PracticeMoment | null;
};

/** A steered animal's moment in practice (`PracticeFrame.moment`): times in epoch seconds on the world's clock. */
export type PracticeMoment = {kind: MomentKind; key: string; start: number; until: number; x: number; z: number; yaw: number};

/** The stick's own tilt (x right, y up, length 0–1), before the camera's heading: steering on a host is in its own frame. */
export type PracticeLook = {tilt: {x: number; y: number}};

export type FlightWord = "Flying" | "Gliding" | "Soaring" | "Diving";

/** The mover's air clip as the HUD's word; a bank keeps the word it had (null: none yet). */
export function flightWord(clip: string, was: FlightWord | null): FlightWord {
    if (clip === "glide") return "Gliding";
    if (clip === "soar") return "Soaring";
    if (clip === "plunge") return "Diving";
    if (clip === "bank_l" || clip === "bank_r") return was ?? "Flying";
    return "Flying";
}

/** A flyer drawn this far over the ground or the water (a perch, a flight in a scene) starts in the air there. */
export const START_ALOFT_M = 0.5;

export type PressResult = {kind: "played"; behaviour: KindBehaviour} | {kind: "shared_only"; button: SharedOnly} | {kind: "refused"; why: string} | {kind: "court"; behaviour: KindBehaviour; partner: string} | {kind: "hunt"; target: HuntTarget; line: string} | {kind: "hunt_off"; line: string} | {kind: "raid"; line: string};

/** PC-FEEL egg raids, practice: a nest drawn near it that it raids (`egg-raid.ts`), and the odds a raid there gets the eggs. */
export type PracticeNest = {broodId: string; name: string; x: number; z: number; odds: number};

/** The raid's words, as live's (`control/hud.ts` HUD_WORDS.nest), practice's note added. */
export const RAID_WORDS = {going: "Going for the eggs: steer to take over", left: "Left the eggs alone", gone: "The eggs are gone", ate: "Ate the eggs (practice: nothing is eaten)", drove: "The parent drove it off", stuck: "Can't reach the eggs from here"} as const;

/** PC-FEEL: why Hunt or Court does nothing in practice, and what would (item 1's words; Hunt plays from item 3). */
export const SHARED_ONLY_WHY: Record<SharedOnly, string> = {
    hunt: "Hunt: nothing it eats within 80 m",
    court: "Court: no partner nearby"
};

/**
 * PC-FEEL catch coherence (the owner via coordinator 70, 12-05: "a caught prey keeps walking about and Hunt offers it
 * again"): practice's catch is its own: the line says so, and live is where a catch is real.
 */
export const CAUGHT_PRACTICE = "Caught (practice): steer live for real catches";

/** Its meal on its practice catch: the engine's feed (`meals.ts` mealPlan: seconds of eating), and Fed as eaten to now. */
export type PracticeMeal = {
    preyId: string;
    seconds: number;
    from: number;
    started: number | null;
    /** Where it stands to eat, facing its kill (the page's, `meal-acts.ts` practiceCarcass); null: where it is. */
    feed: {x: number; z: number; yaw: number} | null;
    /** It has walked up to its kill and faces it (or gave up trying: `MEAL_APPROACH_MS`). */
    ready: boolean;
    /** A key held from the hunt (not a new push) when the walk up began. */
    held: boolean | null;
    /** Its nearest to its spot yet (m) and when it got there (ms): no nearer for `MEAL_STUCK_MS`, it is stuck. */
    best: number;
    bestAt: number;
    /** A raptor's: it mantles over its kill (wings spread, tail fanned) before it tears at it (`subdue.ts` mantle_pin). */
    mantle?: boolean;
    /** A flyer's: when it came down at its kill (ms), its walk up timed from there; null: not down yet. */
    landed?: number | null;
    /** How much of it was eaten before this meal began (0–1): a meal taken up again (`autoEat`) goes on from there. */
    base?: number;
};

/** What is left of a meal to eat (s): its whole feed less what was eaten before it began. */
function mealRest(meal: PracticeMeal): number {
    return meal.seconds * (1 - (meal.base ?? 0));
}

/** Its own kill left part eaten: walked back to, it eats on (`autoEat`). */
export type PracticeLeftover = {preyId: string; seconds: number; feed: {x: number; z: number; yaw: number} | null; share: number};

/** Within this of its kill's spot (m, and a third of its length) and still for `AUTO_EAT_STILL_MS`, it eats on by itself. */
export const AUTO_EAT_M = 0.6;
/** Still this long (ms) by its kill: it eats (the owner 12-05: "when I walk near the catch, can it automatically start eating it"). */
export const AUTO_EAT_STILL_MS = 500;

/** At most this long (ms) walking up to its kill before it eats where it is. */
export const MEAL_APPROACH_MS = 6000;
/** At most this long (ms) coming down at its kill from the air (a buzzard from 20 m at its 2.5 m/s landing sink: 8 s). */
export const MEAL_LAND_MS = 15000;
/**
 * A rig with no eat clip (a buzzard's has none) tears at its kill with its strike, head down and pulling up, else its
 * dig (head down at the ground): without one, its meal ended the moment it began ("ate 0%", the owner 12-05).
 */
const TEAR_CLIPS = ["strike", "dig"] as const;
/** A raptor mantles over its kill this long (s) before it tears at it (Brown & Amadon 1968: wings and tail spread over a fresh kill). */
export const MANTLE_S = 2.5;
/** No nearer its spot for this long (ms; turning round to it takes a big cat about a second): something is in its way. */
const MEAL_STUCK_MS = 2500;
/** What it reaches standing, of its height (its jaws or forepaw up, est.). */
const STAND_REACH = 1.1;
/** How long it may try to get up at a prey over it (ms) before it is out of reach (no trunk at hand, a slip). */
const REACH_TRY_MS = 6000;
/** Under its prey up a tree (m past its catch distance): a trunk can stand in the way of the last step, the branch out from it. */
const UNDER_M = 1.5;
/** Near enough its spot to eat (m). */
const MEAL_STAND_M = 0.12;
/** How fast it turns on the spot to face its kill (rad/s). */
const MEAL_TURN_RAD_S = 2.5;

/** Why Eat eggs does nothing: no nest its kind raids near. */
export const EGGS_WHY = "Eat eggs: no eggs it eats within 80 m";

/** Why Hunt waits while it is spent (meters.ts `canStrike`, the same line live): what would make it work. */
export const SPENT_WHY = "Hunt: too tired to strike, let it rest";

export type PracticeOptions = {
    animal: PracticeAnimal;
    /** Where the scene draws it; `y` its height there (a perched or flying bird starts from it). */
    start: {x: number; z: number; yaw: number; y?: number};
    terrain: Terrain;
    /**
     * The water's own level at a point (the sampler's `waterSurface`): a swimmer floats on it, not on its metre cell's
     * (the owner, 2026-12-01: a duck swimming up the river swam a little, stepped up, swam a little, stepped up).
     */
    waterSurface?: ((x: number, z: number) => number) | null;
    /** ms; the room's clock. */
    now: number;
    /** Resume14 item 5c: the world's clock (epoch ms; the scene's, as the wild ones' moments read it); absent: no moments. */
    clock?: () => number;
    log?: (line: string) => void;
    /** Its rig has this clip (the buttons keep only behaviours it can play); absent: all of its kind's. */
    hasClip?: (name: string) => boolean;
    /**
     * The world's solid things as drawn (`collide/colliders.ts`: rocks, logs, trunks, walls, pools, fences, buildings), the
     * ones the scene's own walkers keep out of. The owner, 2026-12-01, steering the binturong: "i'm able to go into a rock
     * and its water bathing area walls". The core's cells know the ground, the water and the pens, not these.
     */
    colliders?: ColliderSet | null;
    /**
     * What moves or comes and goes, near (x, z) now (the town's parked and moving cars: the owner, 2026-12-01, "i'm able
     * to move through cars as an animal"): solid as the colliders are, asked each step.
     */
    movers?: ((x: number, z: number, reach: number) => Collider[]) | null;
    /** The island's other animals near a point as drawn now, their bodies' capsules (`types.ts` animalBodies): solid to it. */
    bodies?: ((x: number, z: number, reach: number) => Solid[]) | null;
    /**
     * Any animal as a host, by its id (`types.ts` practiceHost: its trunk's surface as the scene draws riders on it, at its
     * pose now): a flyer that comes down onto one's back stands on it, walks over it and rides it (`landOnBack`).
     */
    hostOf?: ((id: string) => RideHost | null) | null;
    /** A tree's leaves, branches and bark near (x, z) (the drawn trees' attach points): a small climber up in a tree walks them (`canopy-walk.ts`). */
    canopy?: ((x: number, z: number, r: number) => CanopyPoint[]) | null;
    /**
     * Lane ARBOREAL: its canopy range (the trees round its home and the crossings its kind makes between them), while the
     * server's switch is on, else null. Up in a tree, Space crosses to the next tree the way it is pushed: a gibbon swings,
     * a langur leaps, a glider glides (`canopy-range.ts` rangeCrossTo; the live validator accepts the same crossings).
     */
    range?: CanopyRange | null;
    /** The drawn top of a solid thing at (x, z) (a house's roof), or null: a clinger walks over it (`cling.ts` topAt). */
    climbTop?: ((x: number, z: number) => number | null) | null;
    /**
     * ZOO-FIX: a raised walkway's top at (x, z) (the dome's boardwalk deck: the sampler's `walkTop`), or null: a walker
     * walks up its ramp and along it (the owner, 2026-12-01: "birds are walking through it"); its deck's colliders are
     * its floor, its balustrade and posts walls.
     */
    walkTop?: ((x: number, z: number) => number | null) | null;
    /**
     * PRACTICE-PEN: where the town keeps it as drawn (its tank's water, its cage's or vivarium's floor, its room's cell, its
     * zoo house's floor: `town/kept-place.ts`), or null. It is in there, on that floor or in that water, and the glass or
     * the walls hold it in (the owner's sweep, 2026-12-01: 70 tank fish "out of the water", indoor pets that could not move).
     */
    kept?: KeptPlace | null;
    /** Its host (a rider's: a flea's cat, `ride.ts`), as the scene has it now; null: none. */
    rideHost?: RideHost | null;
    /** Steered while on its host: its spot there (it starts on it). */
    rideOn?: RideSpot | null;
};

/**
 * Owner 11-30: "sometimes a bug is on a leaf then i click steer and it falls off the leaf onto the ground". A climber
 * steered where it is drawn above the ground (a leaf, a stem, a wall) starts there, holding on (the core's climb), and
 * the spot it was on counts as climbable up to that height, so it stays on, climbs down with the stick's back, and can
 * climb up again. (The core's cells know trunks and walls, not a plant's leaves.)
 */
function perchTerrain(base: Terrain, x: number, z: number, top: number, reach: number): Terrain {
    return Object.assign(Object.create(base) as Terrain, {
        cell(cx: number, cz: number): TerrainCell | null {
            const cell = base.cell(cx, cz);
            if (!cell || Math.hypot(cx - x, cz - z) > reach) return cell;
            const over = top - base.height(cx, cz);
            return over > cell.climbTop ? {...cell, climbTop: over, flags: cell.flags | CELL.CLIMB} : cell;
        }
    });
}

/** A hopper on a floor hops again this long after it lands (s): the scene's fleas rest 0.9–3.2 s between hops; steered, sooner. */
const HOP_REST_S = 0.25;

/** Development: `__arkClingOff` steers as before lane CLIMB (no clinging, no riding), for the before/after strips. */
/** Development: `__arkPracticePenBefore` steers with no pens and nothing bound (PRACTICE-PEN's before). */
export const penBefore = () => process.env.NODE_ENV !== "production" && Boolean((globalThis as {__arkPracticePenBefore?: boolean}).__arkPracticePenBefore);
const climbOff = () => process.env.NODE_ENV !== "production" && Boolean((globalThis as {__arkClingOff?: boolean}).__arkClingOff);

/** ZOO-FIX: a walkway's deck's colliders (`islands/town/dome-boardwalk.ts`): its floor for a walker on it (`walkTop`). */
const isWalkwayDeck = (c: Collider) => c.id.includes("boardwalk:deck-");

/**
 * ZOO-FIX: on a raised walkway (the dome's boardwalk), its deck is the ground: walkable at its top, dry (the lagoon under
 * it is passed over), its slope its ramp's. Off it, the ground as before.
 */
function walkwayTerrain(base: Terrain, top: (x: number, z: number) => number | null): Terrain {
    return Object.assign(Object.create(base) as Terrain, {
        height(x: number, z: number): number {
            return top(x, z) ?? base.height(x, z);
        },
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            const y = top(x, z);
            if (!cell || y === null) return cell;
            const d = 0.5;
            const slope = Math.max(Math.abs((top(x + d, z) ?? y) - (top(x - d, z) ?? y)), Math.abs((top(x, z + d) ?? y) - (top(x, z - d) ?? y))) / (2 * d);
            return {...cell, height: y, surface: y, depth: 0, water: 0, slope, flags: (cell.flags & ~(CELL.BLOCKED | CELL.ROOF | CELL.WATER)) | CELL.WALK, climbTop: 0};
        }
    });
}


/** A flyer comes down onto an animal's back from at most this far over its body's top (m). */
const BACK_LAND_ABOVE = 0.6;

/** An animal's body (a capsule, `types.ts` animalBodies) as a collider for the room's own capsule check. */
function bodyCollider(b: Solid): Collider {
    const base = {kind: "post" as const, id: b.id, y0: b.y0, y1: b.y1, gap: 0};
    if (b.shape === "segment") return {...base, shape: "segment", cx: (b.ax + b.bx) / 2, cz: (b.az + b.bz) / 2, ax: b.ax, az: b.az, bx: b.bx, bz: b.bz, r: b.r, reach: Math.hypot(b.bx - b.ax, b.bz - b.az) / 2 + b.r} as Collider;
    const r = b.shape === "circle" ? b.r : Math.max(-b.hx0, b.hx1, -b.hz0, b.hz1);
    return {...base, shape: "circle", cx: b.x, cz: b.z, r, reach: r} as Collider;
}

/**
 * Lane CLIMB (the owner, 2026-12-01: "when i try to steer the gecko it doesn't get near to house walls"). The core's
 * cells are a metre: every cell a building or a rock touches is blocked whole, so a steered animal stopped up to a metre
 * short of the wall as drawn (0.45 m at the flats the owner tried). Where the world's colliders are known (the binturong
 * fix, `solid` below, keeps the body out of them exactly), such a cell blocks only inside them.
 * PRACTICE-PEN: and so for every blocked cell, not only a building's or a rock's. The town's walk raster draws a zoo fence
 * or an aviary's net 2.5 m thick (`town/sampler.ts`: its 2 m walk cells have no way through), which filled a small
 * aviary (the owls'), the penguins' beach by its fence and the small cats' plot where their animals are drawn: they
 * could not take a step. Every thing on that raster is a collider as drawn (the buildings and their parts, the farm
 * props, the trunks, the fences and nets, the garden rooms and ponds): inside one, still blocked; the body is kept out of
 * each by `solid` (its capsule), so nothing is passed through.
 */
export function drawnSolidTerrain(base: Terrain, set: ColliderSet): Terrain {
    const both = CELL.BLOCKED | CELL.ROOF;
    return Object.assign(Object.create(base) as Terrain, {
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell || !(cell.flags & CELL.BLOCKED) || cell.water > 0) return cell;
            for (const c of set.near(x, z, 0.01)) if (!c.soft && colliderDistance(c, x, z) < 0) return cell;
            // (A drawn roof over the point, its eaves' overhang: still a roof to land on, `terrain.ts` withRoof.)
            return {...cell, flags: (cell.flags & ~(cell.roof !== undefined ? CELL.BLOCKED : both)) | CELL.WALK};
        }
    });
}

/** A terrain that knows its pens at a point (the town's: `terrain.ts` CentredTerrain). */
type PenTerrain = Terrain & {penAt(x: number, z: number): number; penInfo(pen: number): PenInfo | null; centre: {x: number; z: number}};

/**
 * PRACTICE-PEN round 2 (the pond heron out of its dome, the owner's state: drawn up at 8.3 m, steered on): its pen at the
 * point itself, its polygon's, not its metre cell's middle. A cell on a dome's edge whose middle is inside reached 0.7 m
 * past the dome's outline, over its drum's net and under nothing drawn, and the heron flew out there. With the point's pen
 * (and its dome's ceiling there), the edge is the outline.
 */
export function exactPens(base: Terrain): Terrain {
    const t = base as Partial<PenTerrain>;
    if (typeof t.penAt !== "function" || typeof t.penInfo !== "function" || !t.centre) return base;
    const {centre} = t;
    return Object.assign(Object.create(base) as Terrain, {
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell) return cell;
            const pen = t.penAt!(x, z);
            if (pen === cell.pen) return cell;
            const {penTop: _top, penRoofed: _roofed, penCeiling: _ceiling, ...bare} = cell;
            void _top, _roofed, _ceiling;
            return pen ? withPen({...bare, pen}, t.penInfo!(pen) ?? undefined, x - centre.x, z - centre.z) : {...bare, pen};
        }
    });
}

/** How far in from its place's glass or walls a body keeps (m): its radius, never more than leaves it a little room. */
export function keptMargin(k: KeptPlace, radius: number): number {
    const room = k.round !== null ? k.round : Math.min(k.box.w, k.box.d) / 2;
    return Math.max(0, Math.min(radius, room - 0.03));
}

/**
 * PRACTICE-PEN: its kept place as drawn (`town/kept-place.ts`). Inside (its body's `margin` in from the glass or the walls):
 * the place's floor, and in a tank or a pond its water up to the surface (its kind's; to a crawler on a tank's bed, a sea
 * star, the bed is its floor: `own.wet`), all of it its own pen (`own.pen`: a hall tank stands over plot cells of no pen);
 * outside, a wall: blocked, dry, and too high to fly over. Nothing here passes through anything: the place's own walls
 * are the edge.
 */
export function keptTerrain(base: Terrain, k: KeptPlace, margin: number, own: {pen: number | null; wet: boolean} = {pen: null, wet: true}): Terrain {
    const inside = (x: number, z: number) => keptInside(k, x, z) >= margin;
    const depth = k.water && own.wet ? Math.max(k.top - k.floor, 0) : 0;
    const water = k.water === "salt" ? WATER_KIND.SALT : k.water === "fresh" ? WATER_KIND.FRESH : WATER_KIND.NONE;
    return Object.assign(Object.create(base) as Terrain, {
        exactWater: true,
        // (Its walls and glass are these cells' own; the island's solids as before, none: `practiceTownPens`.)
        solids: null,
        height(x: number, z: number): number {
            return inside(x, z) ? k.floor : base.height(x, z);
        },
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell) return cell;
            if (!inside(x, z)) return {...cell, depth: 0, water: WATER_KIND.NONE, surface: cell.height, floor: k.top + 1000, flags: (cell.flags | CELL.BLOCKED) & ~(CELL.WALK | CELL.WATER | CELL.CLIMB), climbTop: 0};
            const wet = depth > 0;
            return {...cell, height: k.floor, surface: wet ? k.top : k.floor, depth, water: wet ? water : WATER_KIND.NONE, pen: own.pen ?? cell.pen, slope: 0, floor: k.floor, flags: (cell.flags & ~(CELL.BLOCKED | CELL.ROOF | CELL.CLIMB | (wet ? CELL.WALK : CELL.WATER))) | (wet ? CELL.WATER : CELL.WALK), climbTop: 0};
        }
    });
}

/** Where it starts in its place: where it is drawn, or (drawn at the glass) the nearest point its body's margin in. */
export function keptStart(k: KeptPlace, x: number, z: number, margin: number): {x: number; z: number} {
    if (keptInside(k, x, z) >= margin) return {x, z};
    for (let t = 0.9; t > 0; t -= 0.1) {
        const px = k.box.x + (x - k.box.x) * t;
        const pz = k.box.z + (z - k.box.z) * t;
        if (keptInside(k, px, pz) >= margin) return {x: px, z: pz};
    }
    return {x: k.box.x, z: k.box.z};
}

/** The building a point stands inside (its footprint, well in from its walls), or null: an animal kept indoors. */
function indoorContainer(set: ColliderSet, x: number, z: number, y?: number): Collider | null {
    // (Under its roof: one drawn on the roof, over the footprint, is a clinger on it, not indoors.)
    for (const c of set.near(x, z, 0.01)) if (c.kind === "building" && !c.soft && colliderDistance(c, x, z) < -0.05 && (y === undefined || y < c.y1 - 0.3)) return c;
    return null;
}

/**
 * Inside its house: the floor it is on (flat at `floor`), walkable, and the walls hold it in (out of the footprint, or
 * past a tank's reach when it lives above the room's floor, is blocked).
 */
function indoorTerrain(base: Terrain, house: Collider, floor: number, tank: {x: number; z: number; reach: number} | null): Terrain {
    const inside = (x: number, z: number) => colliderDistance(house, x, z) < -0.05 && (!tank || Math.hypot(x - tank.x, z - tank.z) <= tank.reach);
    return Object.assign(Object.create(base) as Terrain, {
        exactWater: true,
        // (Its walls and glass are these cells' own; the island's solids as before, none: `practiceTownPens`.)
        solids: null,
        height(x: number, z: number): number {
            return inside(x, z) ? floor : base.height(x, z);
        },
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell) return cell;
            if (!inside(x, z)) return {...cell, flags: (cell.flags | CELL.BLOCKED) & ~CELL.WALK};
            return {...cell, height: floor, surface: floor, depth: 0, water: 0, flags: (cell.flags & ~(CELL.BLOCKED | CELL.ROOF | CELL.WATER)) | CELL.WALK, climbTop: 0};
        }
    });
}

/**
 * The solid thing it is drawn standing on (a rock's, a log's, a shed's top: its footprint under it, its top within 0.4 m of
 * its feet), or null. The owner, 2026-12-01: an African clawed frog on top of a giant rock could not move (the rock was a
 * wall from the ground up, and every cell in its footprint blocked).
 */
function standingOn(set: ColliderSet, x: number, z: number, y: number): Collider | null {
    let best: Collider | null = null;
    for (const c of set.near(x, z, 0.01)) {
        if (c.soft || !STAND_ON.has(c.kind) || colliderDistance(c, x, z) >= 0 || Math.abs(c.y1 - y) > 0.4) continue;
        if (!best || c.y1 > best.y1) best = c;
    }
    return best;
}
/**
 * The town building whose roof it stands on (`standingCell`'s `onRoof`): its footprint under it, its box's top at its feet
 * or over them by up to `ROOF_RIM` (a flat roof's parapet or ledge: a block of flats' 0.44 m), or null. Its floor, never a
 * wall (PC-FEEL, the owner 12-05: a jackdaw on a block of flats' roof "thinks there's a wall").
 */
const ROOF_RIM = 1.5;
function roofBuilding(set: ColliderSet, x: number, z: number, y: number): Collider | null {
    let best: Collider | null = null;
    for (const c of set.near(x, z, 0.01)) {
        if (c.kind !== "building" || colliderDistance(c, x, z) >= 0 || c.y1 < y - 0.05 || c.y1 - y > ROOF_RIM || c.y0 > y) continue;
        if (!best || c.y1 < best.y1) best = c;
    }
    return best;
}
/** The solid things a hop never lands across (a building's walls, a rock's, a cliff's: `clampHop`). */
const DRAWN_SOLID: ReadonlySet<ColliderKind> = new Set<ColliderKind>(["building", "rock", "cliff"]);
const STAND_ON: ReadonlySet<ColliderKind> = new Set<ColliderKind>(["rock", "log", "building", "hay", "cliff", "trunk"]);

/** On its top: over its footprint the ground is its top (flat at `top`), walkable; off it, the ground below. */
function topTerrain(base: Terrain, under: Collider, top: number): Terrain {
    const on = (x: number, z: number) => colliderDistance(under, x, z) < 0;
    return Object.assign(Object.create(base) as Terrain, {
        height(x: number, z: number): number {
            return on(x, z) ? top : base.height(x, z);
        },
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell || !on(x, z)) return cell;
            return {...cell, height: top, surface: top, depth: 0, water: 0, flags: (cell.flags & ~(CELL.BLOCKED | CELL.ROOF | CELL.WATER)) | CELL.WALK, climbTop: 0};
        }
    });
}

/** Lane ARBOREAL: how near (m) one of its range's holds it must be for Space to cross from it. */
export const CROSS_START_M = 1.5;

export class PracticeRoom {
    readonly a: Abilities;
    /** The terrain it moves over (the island's, with its perch when it started on one). */
    private readonly terrain: Terrain;
    readonly facts: AnimalFacts;
    private readonly home: AnimalHome;
    private mover: MoverState;
    private motion: Motion;
    /** On a wall's face or a roof (a clinger), or null. */
    private cling: Cling | null = null;
    /** Up in a tree on its leaves, branches and bark (`canopy-walk.ts`), or null. */
    private canopy: CanopyHold | null = null;
    /** Lane ARBOREAL: a crossing to the next tree under way (from where it set off, when), or null. */
    private crossing: {hop: RangeHop; from: number[]; since: number} | null = null;
    /** PC-FEEL tree descent stage 2: a hop to another place of its own tree under way (`branch-hop.ts`), or null. */
    private branch: {hop: BranchHop; since: number} | null = null;
    /** PC-FEEL: back (or Down) in the crown: over to the trunk and down it, as live (`crown-descent.ts`). */
    private readonly descent = new CrownDescent();
    /** How long it has been pushed on at the top of a trunk (s). */
    private trunkPushed = 0;
    /** Lane ARBOREAL: landed on a range hold with no drawn place to walk there: it holds on at that node (-1: not). */
    private rangeRest = -1;
    private readonly clinger: boolean;
    /** PRACTICE-PEN: the place it is kept in as drawn (a tank, a cage, a room, a zoo house), or null. */
    private readonly kept: KeptPlace | null;
    /** The solid thing it started on top of (`standingOn`), and the colliders without it, for while it is still up there. */
    private readonly top: {under: Collider; without: ColliderSet} | null = null;
    /**
     * On the wild island, the colliders without the rocks and logs it climbs onto from the ground (`rules.ts`
     * rockStepUp): their tops are its floor (`standingCell`), not walls on its feet; null: every collider is solid.
     */
    private climbSet: ColliderSet | null = null;
    /** Falling off an edge: its speed down (m/s), 0 on the ground. */
    private fallV = 0;
    /** On its host or in a jump (a rider, a hopper: `ride.ts`), or null. */
    private ride: Ride | null = null;
    /** The host it rides or would board: its own (a flea's cat), or the animal whose back it came down onto. */
    private host: RideHost | null = null;
    /** It moves by jumps (a flea: `riders.ts` HOPPERS): Space is its jump. */
    readonly hopper: boolean;
    private meters: Meters = freshMeters();
    private seq = 0;
    private lastCheck: number;
    private corrections = 0;
    /** Seconds the player has pushed on with the animal held where it is (the trap guard, `unstick`). */
    private stuckFor = 0;
    /** `held`: the stick was already pushed when it was pressed (only a new push ends it: PC-FEEL item 1). */
    private active: {behaviour: KindBehaviour; since: number; held: boolean} | null = null;
    /** Its buttons, in order (keys 1–6): its kind's behaviours its rig can play, then Hunt and Court where it has them. */
    buttons: readonly KindButton[];
    /** PC-FEEL: its rig is in (true), still loading (false), or none is listed (null): the buttons say which. */
    rig: boolean | null;
    /** Indoors on a room's floor (not soft ground). */
    private readonly indoors: boolean;
    /** PC-FEEL rule C: its courtship display as its rig plays it (null: none drawn), and whether it may court now (the scene's word). */
    private courtShow: KindBehaviour | null = null;
    private courtNow: {partner: string; name: string} | {why: string} = {why: "Court: no partner nearby"};
    /** PC-FEEL item 3: the nearest prey its kind eats (the scene's word), the hunt on, and where its prey is drawn now. */
    private preyNow: HuntTarget | null = null;
    private hunt: Hunt | null = null;
    private preySeen: {x: number; z: number; at: number} | null = null;
    private preyAt: ((id: string) => {x: number; z: number; up?: number} | null) | null = null;
    /** Coordinator 70, 12-05: why no prey is its Hunt's ("Up a tree, out of reach: the limpkin"), and whether it can still get at one. */
    private preyWhy: string | null = null;
    private preyReach: ((id: string) => string | null) | null = null;
    /** PC-FEEL egg raids: the nearest nest it raids (the scene's word, with no prey near), the raid on, a raid held off to show. */
    private nestNow: PracticeNest | null = null;
    private raid: PracticeNest | null = null;
    private raidProgress: RaidProgress = {best: Infinity, since: 0};
    private droveOff: string | null = null;
    /** An egg eater by the engine's table (the scene's word): with no Hunt, it gets Eat eggs (`withEggButton`). */
    private eatsEggs = false;
    /** The hunt's line for the HUD (its phase, or how it ended), and till when an ending stays up (ms). */
    huntLine: string | null = null;
    /** The owner, 12-05: told of its own catch (the prey's id), for the page's live log. */
    onCaught: ((preyId: string) => void) | null = null;
    /** It could not walk up to its kill: the page lays the kill at its mouth where it stands. */
    onMealStuck: ((preyId: string) => void) | null = null;
    /** Its hunt went on to another prey (its id): the page's prey focus follows (coordinator 70's Hunt focus). */
    onRetarget: ((preyId: string) => void) | null = null;
    private huntLineUntil = 0;
    /** PC-FEEL item 4: why it did not jump what is in its way (the HUD's hint, briefly), and until when (ms). */
    private hint: {text: string; until: number} | null = null;
    /** Up in a tree and pushing with no way on along the wood: for how long (s), for the crossing the arrows make. */
    private canopyPushed = 0;
    /** PC-FEEL item 4: the branch F is taking a flyer down onto. */
    private perchTo: {x: number; y: number; z: number; from?: {x: number; y: number; z: number; at: number}} | null = null;
    /** PC-FEEL (owner 12-03): how far it has turned toward its branch (rad) and its last facing; this landing's branch given up (or none). */
    private perchTurned = 0;
    private perchYaw = 0;
    private perchSkip = false;
    /** A catch moment's clips (its hunt act's, then a strike or a bite its rig has). */
    private catchShow: KindBehaviour | null = null;
    /** Its eating clips (a feed, a bite, a peck its rig has), for the meal on its catch. */
    private feedShow: KindBehaviour | null = null;
    /** A raptor's mantle over its kill (its landing flare's spread wings, held): `MANTLE_S`. */
    private mantleShow: KindBehaviour | null = null;
    private mantleFeed: KindBehaviour | null = null;
    /** Its rig's clips (`setClips`): null before its rig is known. */
    private hasClip: ((name: string) => boolean) | null = null;
    /** In a leap begun at its hunt's prey up a tree (`reachUp`): its leap and swipe till it lands. */
    private swipeLeaping = false;
    /** The meal on its practice catch, after the catch moment; null: none. */
    meal: PracticeMeal | null = null;
    /** Its practice catches (their ids): never offered or hunted again till it stops. */
    readonly caught = new Set<string>();
    /** The most of a catch it has eaten (0…1): Fed as practice shows it. */
    ateShare = 0;
    private lastNow = 0;
    private word: FlightWord | null = null;
    private readonly log: (line: string) => void;
    /** The stick pushed in the last step (an act pressed while it is keeps playing till a new push). */
    private pushed = false;
    /** Resume14 item 5c: its moment now (control held), and when the last it took came (epoch s). */
    private moment: PracticeMoment | null = null;
    private momentTakenAt = -Infinity;
    /** When moments may begin (epoch s): `MOMENT_START_GRACE_S` after its first step. */
    private momentsFrom: number | null = null;

    constructor(private readonly o: PracticeOptions) {
        this.a = abilitiesOf(o.animal.slug);
        // (PRACTICE-PEN round 2: its pen at the point, not its cell's middle: `exactPens`.)
        if (!penBefore()) {
            o = {...o, terrain: exactPens(o.terrain)};
            (this as unknown as {o: PracticeOptions}).o = o;
        }
        // PRACTICE-PEN: kept in a tank, a cage, a vivarium, a room or a zoo house as the town draws it: that place's floor or
        // water, its glass or walls the edge (`keptTerrain`). What holds the place (its room's, its pond's, its building's
        // footprint) is not a wall it is inside; what stands in it (a hall tank's rockwork) still is.
        const kept = !o.rideOn ? o.kept ?? null : null;
        this.kept = kept;
        const keptR = kept ? keptMargin(kept, Math.max(0.02, Math.min(bodyRadius(o.animal.slug, this.a.D), 1.5))) : 0;
        if (kept) {
            const inner = keptStart(kept, o.start.x, o.start.z, keptR);
            const holds = (c: Collider) => colliderDistance(c, kept.box.x, kept.box.z) < 0 || colliderDistance(c, inner.x, inner.z) < 0;
            o = {...o, start: {...o.start, ...inner}, ...(o.colliders ? {colliders: new ColliderSet(o.colliders.list.filter((c) => !holds(c)) as Collider[], `${o.colliders.version}:kept:${kept.id}`, [...o.colliders.gates])} : {})};
            (this as unknown as {o: PracticeOptions}).o = o;
        }
        // Indoors (a building's footprint is solid to the world): its house is its floor, not a wall it is stuck in.
        // (The owner, 2026-12-01: a crested gecko could not move in its terrarium, nor a green tree frog.)
        const container = !kept && !o.rideOn && o.colliders ? indoorContainer(o.colliders, o.start.x, o.start.z, o.start.y) : null;
        if (container && o.colliders) {
            o = {...o, colliders: new ColliderSet(o.colliders.list.filter((c) => c !== container) as Collider[], `${o.colliders.version}:in:${container.id}`, [...o.colliders.gates])};
            (this as unknown as {o: PracticeOptions}).o = o;
        }
        // ZOO-FIX: a walkway's deck is its floor (`walkwayTerrain`), not a wall in its way.
        if (!kept && o.walkTop && o.colliders && o.colliders.list.some(isWalkwayDeck)) {
            o = {...o, colliders: new ColliderSet(o.colliders.list.filter((c) => !isWalkwayDeck(c)) as Collider[], `${o.colliders.version}:walkway`, [...o.colliders.gates])};
            (this as unknown as {o: PracticeOptions}).o = o;
        }
        // (Development: `__arkClingOff` steers as before lane CLIMB, for the before/after strips.)
        this.clinger = wallClinger(o.animal.slug) && !climbOff();
        this.hopper = hops(o.animal.slug) && !climbOff();
        const stepUp = rockStepUp(this.a);
        // (Only where the core knows the solids, so it stands on their tops: `standingCell`. The wild island's rocks and
        // logs; the town zoo's pool rims, lane SURFACES, coordinator 70, 2026-12-03: "every pool kind must be able to get
        // out", the same as the server's: `terrain.ts` standsOnTop.)
        if (o.colliders && o.terrain.solids && stepUp > 0) {
            // (A rim's from the higher of its two sides, a pool's bed or the ground round it: it stands between them.)
            const under = (c: Collider) => (o.terrain.island === "town" ? Math.max(...[[0, 0], [0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]].map(([u, v]) => o.terrain.height(c.cx + u, c.cz + v))) : o.terrain.height(c.cx, c.cz));
            // (A drawn rock's parts: the core judges them by the rock as drawn, `rock-surfaces.ts`; their one flat top is the
            // highest of what they cover, and a lizard on a boulder's flank was inside them. Lane SURFACES.)
            const drawn = o.terrain.rocks;
            const climbable = (c: Collider) => (standsOnTop(o.terrain, c) && !c.soft && c.y1 - under(c) <= stepUp) || isDrawnPart(drawn, c);
            const kept = o.colliders.list.filter((c) => !climbable(c as Collider)) as Collider[];
            if (kept.length < o.colliders.list.length) this.climbSet = new ColliderSet(kept, `${o.colliders.version}:climb:${stepUp}`, [...o.colliders.gates]);
        }
        this.host = o.rideHost ?? null;
        if (o.rideHost && o.rideOn && !climbOff()) this.ride = {on: "host", s: o.rideOn.s, phi: o.rideOn.phi, ang: 0};
        this.facts = {id: o.animal.id, slug: o.animal.slug, zone: o.animal.zone, area: o.animal.area, enclosure: null, pen: null};
        this.home = {zone: o.animal.zone, area: o.animal.area};
        // The pen it is drawn inside is its own (`home-pen.ts`): its polygon at the drawn point, else the nearest pen cell
        // a few metres round, else its stored enclosure's. Only another pen's cells are refused (the owner, 2026-12-01:
        // a horse in its paddock was in "another pen" wherever it stepped).
        // (Development: `__arkPracticePenBefore` binds nothing, as before, for the before/after sweep.)
        const home = penBefore() ? {pen: null, how: "none" as const} : homePen(o.terrain, o.animal, o.start.x, o.start.z);
        if (!penBefore()) this.facts = boundFacts(this.facts, o.terrain, home, o.animal.enclosure);
        // (ZOO-FIX: on a walkway's deck, the deck is its ground from the start. PRACTICE-PEN: in its kept place, that place's
        // floor or water, all of it its own pen; a tank's water is water to a swimmer, its bed the floor to a crawler.)
        const startTerrain = kept ? keptTerrain(o.terrain, kept, keptR, {pen: this.facts.pen ?? null, wet: Boolean(kept.water) && (this.a.canSwim || this.a.paddles)}) : o.walkTop ? walkwayTerrain(o.terrain, o.walkTop) : o.terrain;
        // (Its water at its point, as the core reads it: `terrain.ts` waterAtPoint.)
        const {cell, ground} = standingCell(startTerrain, o.start.x, o.start.z, "swim");
        (o.log ?? (() => undefined))(`[ark practice] its pen ${home.pen ?? "none"} (${home.how}${home.pen ? `, ${penKind(home.pen)}` : ""}; the cell under it ${cell?.pen ?? "-"}); area ${this.facts.area ?? "-"}, enclosure ${this.facts.enclosure ?? "-"}`);
        if (kept) (o.log ?? (() => undefined))(`[ark practice] kept in its ${kept.form} ${kept.id} (floor ${kept.floor.toFixed(2)}, top ${kept.top.toFixed(2)}${kept.water ? `, ${kept.water} water` : ""}; drawn at y ${o.start.y?.toFixed(2) ?? "-"})`);
        const drawnY = o.start.y;
        const over = cell ? Math.max(ground, surfaceY(cell)) : ground;
        const aloft = this.a.canFly && drawnY !== undefined && drawnY - over > START_ALOFT_M && (!kept || (!kept.water && drawnY < kept.top - 0.1));
        // (Lane CLIMB: a clinger drawn on a house's wall or its roof starts on it, holding on: `cling.ts`.)
        const r = Math.max(0.02, Math.min(bodyRadius(o.animal.slug, this.a.D), 1.5));
        this.cling = !kept && !container && this.clinger && !this.ride && o.colliders && drawnY !== undefined && !aloft ? clingAt({colliders: o.colliders, ground: (x, z) => o.terrain.height(x, z), topAt: o.climbTop ?? null}, o.start.x, drawnY, o.start.z, r, o.start.yaw) : null;
        // (Up in a tree, on one of its leaves, branches or its bark: it walks them, the owner 2026-12-01: "the bugs on leaves are still uncontrollable".)
        const canopyHold = !kept && !container && !this.cling && !aloft && !this.ride && this.a.canClimb && o.canopy && drawnY !== undefined && drawnY - over > 0.15 ? canopyAt(o.canopy(o.start.x, o.start.z, CANOPY_REACH_M + 1), o.start.x, drawnY, o.start.z, o.start.yaw) : null;
        this.canopy = canopyHold;
        // (On a leaf, a stem or a wall: holding on where it is, not dropped to the ground under it.)
        const under = !kept && !canopyHold && !container && !this.cling && !aloft && !this.ride && o.colliders && drawnY !== undefined && drawnY - ground > 0.15 ? standingOn(o.colliders, o.start.x, o.start.z, drawnY) : null;
        if (under && o.colliders) this.top = {under, without: new ColliderSet(o.colliders.list.filter((c) => c !== under) as Collider[], `${o.colliders.version}:on:${under.id}`, [...o.colliders.gates])};
        const perched = !kept && !canopyHold && !under && !container && !this.cling && !aloft && this.a.canClimb && drawnY !== undefined && drawnY - over > Math.max(0.03, this.a.D * 0.3);
        // Indoors it walks the floor it is drawn on (a room's, a shelf's or a terrarium's): within its house's walls, and
        // drawn above the room's floor (a tank on a table), within a tank's reach of where it is.
        const floorY = drawnY ?? ground;
        const raised = floorY - ground > 0.2;
        const baseTerrain = container ? indoorTerrain(o.terrain, container, floorY, raised ? {x: o.start.x, z: o.start.z, reach: Math.max(0.35, this.a.D * 2.5)} : null) : o.terrain;
        const solidWalk = o.colliders ? drawnSolidTerrain(baseTerrain, o.colliders) : baseTerrain;
        // (The wild island's and the town's water is the core's own at each point, `terrain.ts` waterAtPoint and
        // poolAtPoint, as live and the server read it; elsewhere the drawn level over its wet cells.)
        const watered = o.waterSurface && !(solidWalk.island === "wild" && solidWalk.solids) && solidWalk.island !== "town" ? smoothWater(solidWalk, o.waterSurface) : solidWalk;
        const walk = o.walkTop && !container ? walkwayTerrain(watered, o.walkTop) : watered;
        this.terrain = kept ? startTerrain : perched ? perchTerrain(walk, o.start.x, o.start.z, drawnY, Math.max(0.6, this.a.D * 3)) : under && drawnY !== undefined ? topTerrain(walk, under, drawnY) : walk;
        const at = aloft ? {mode: "air" as const, y: Math.min(drawnY, over + this.a.flightCeiling)} : (perched || this.cling || canopyHold) && drawnY !== undefined ? {mode: "climb" as const, y: canopyHold ? canopyHold.y : drawnY} : under && drawnY !== undefined ? {mode: "ground" as const, y: drawnY} : kept ? practiceStart(this.a, this.terrain.cell(o.start.x, o.start.z), kept.floor, drawnY) : container ? practiceStart(this.a, this.terrain.cell(o.start.x, o.start.z), floorY) : practiceStart(this.a, cell, ground);
        if (!at) throw new Error("practice: not where this kind can be (a fish out of the water)");
        this.mover = startMover({x: o.start.x, y: at.y, z: o.start.z, yaw: o.start.yaw, mode: at.mode}, this.ctx());
        this.motion = newMotion(this.mover, o.now);
        this.lastCheck = o.now;
        this.log = o.log ?? (() => undefined);
        this.indoors = Boolean(container);
        this.rig = o.hasClip ? true : false;
        this.buttons = withEggButton(withPracticeHunt(o.animal.slug, buttonsOf(o.animal.slug)), this.eatsEggs);
        if (o.hasClip) this.setClips(o.hasClip);
    }

    /**
     * PC-FEEL item 1: its rig's clips are known (now, or once it has loaded): the buttons are the behaviours it can play,
     * each with only the steps it plays (a step whose clip it lacks played nothing for its seconds). `null`: it has no rig.
     */
    setClips(has: ((name: string) => boolean) | null): void {
        const all = buttonsOf(this.o.animal.slug);
        if (!has) {
            this.rig = null;
            this.buttons = withEggButton(withPracticeHunt(this.o.animal.slug, all), this.eatsEggs);
            return;
        }
        this.rig = true;
        this.hasClip = has;
        const act = (huntActs as {species: Record<string, string>}).species[this.o.animal.slug];
        this.catchShow = playableBehaviour({id: "catch", label: "Catch", about: "the catch", source: "signature", clips: [], steps: [{clips: [act ?? "pounce", "pounce", "attack", "strike", "lunge", "bite", "eat"], seconds: 1.4}], seconds: 1.4}, has);
        this.feedShow = playableBehaviour({id: "feed", label: "Eat", about: "its meal", source: "signature", clips: [], steps: [{clips: ["eat", "feed", "feed_lie", "eat_hold", "bite", "peck", "graze", ...TEAR_CLIPS], seconds: 1}], seconds: 1}, has);
        this.mantleShow = playableBehaviour({id: "mantle", label: "Mantle", about: "over its kill", source: "signature", clips: [], steps: [{clips: ["mantle", "react_mantle", "display", "land"], seconds: MANTLE_S}], seconds: MANTLE_S}, has);
        // (Its mantle posed from its skeleton, `reaction-pose.ts` react_mantle: a raptor stays mantled while it tears.)
        this.mantleFeed = has("react_mantle") ? playableBehaviour({id: "feed", label: "Eat", about: "its meal", source: "signature", clips: [], steps: [{clips: ["react_mantle"], seconds: 1}], seconds: 1}, has) : null;
        const display = courtBehaviour(this.o.animal.slug);
        this.courtShow = display ? playableBehaviour(display, has) : null;
        const out: KindButton[] = [];
        for (const b of buttonsOf(this.o.animal.slug, (x) => playableBehaviour(x, has) !== null)) {
            if (b.kind !== "behaviour") out.push(b);
            else {
                const kept = playableBehaviour(b.behaviour, has);
                if (kept) out.push({kind: "behaviour", behaviour: kept});
            }
        }
        this.buttons = withEggButton(withPracticeHunt(this.o.animal.slug, out), this.eatsEggs);
    }

    /** PC-FEEL item 1: where it is, for the act gate. */
    private place(touch: boolean): ActPlace {
        const m = this.mover;
        const cell = this.terrain.cell(m.x, m.z);
        const held = Boolean(this.cling || this.canopy || this.ride || this.crossing || this.branch || this.rangeRest >= 0);
        const wet = !held && (m.mode === "wade" || m.mode === "paddle" || m.mode === "swim");
        const raised = this.kept || this.indoors ? false : m.y - this.o.terrain.height(m.x, m.z) > 0.2;
        const soft = this.indoors ? false : this.kept ? !this.kept.water : Boolean(cell && cell.flags & CELL.SOIL);
        return {
            mode: held ? "climb" : m.mode,
            wet,
            soft,
            onGround: !held && (m.mode === "ground" || m.mode === "wade") && !raised,
            inMotion: Boolean(this.crossing || this.branch) || this.ride?.on === "air" || Boolean(m.leaping) || this.fallV > 0,
            canFly: this.a.canFly,
            rig: this.rig,
            touch
        };
    }

    /** PC-FEEL item 1: why a button can't play here and now (what would make it work), or null when it plays. */
    refusal(button: PracticeButton, touch = false): string | null {
        if (button.kind === "hunt") {
            if (this.hunt || this.raid) return null;
            if (!this.preyNow && !this.nestNow) return this.preyWhy ?? SHARED_ONLY_WHY.hunt;
            // Hunting costs stamina (meters.ts, as live): spent, it rests first.
            if (!canStrike(this.meters, this.lastCheckS())) return SPENT_WHY;
            const at = this.place(touch);
            if (at.inMotion) return "Hunt: wait till it lands";
            return null;
        }
        if (button.kind === "eggs") {
            if (this.raid) return null;
            if (!this.nestNow) return EGGS_WHY;
            if (!canStrike(this.meters, this.lastCheckS())) return SPENT_WHY;
            if (this.place(touch).inMotion) return "Eat eggs: wait till it lands";
            return null;
        }
        if (button.kind === "court") {
            if ("why" in this.courtNow) return this.courtNow.why;
            if (this.rig === false) return "Court: its moves are still loading";
            if (!this.courtShow) return "Court: no display drawn for it yet";
            return actRefusal(this.courtShow, this.place(touch));
        }
        // (CHALLENGE is a live act: the engine decides it; practice has none.)
        if (button.kind === "challenge") return "Challenge: shared mode only";
        if (button.kind === "bite") return "Bite: shared mode only";
        if (button.kind === "swat") return "Swat: shared mode only";
        return actRefusal(button.behaviour, this.place(touch));
    }

    /**
     * PC-FEEL item 3: the scene's nearest prey its kind eats now (null: none near), and where a prey is drawn (by id).
     */
    setPrey(prey: HuntTarget | null, at: (id: string) => {x: number; z: number; up?: number} | null, why: string | null = null, reach: ((id: string) => string | null) | null = null): void {
        // (Its practice catch is dead for this practice: never its prey again.)
        this.preyNow = prey && this.caught.has(prey.id) ? null : prey;
        this.preyAt = at;
        this.preyWhy = why;
        this.preyReach = reach;
    }

    /** PC-FEEL egg raids: the nearest nest it raids now (null: none near), for Hunt with no prey near. */
    setNest(nest: PracticeNest | null): void {
        this.nestNow = nest;
    }

    /** Whether its kind eats eggs (the egg-eaters table, the scene's word); true when its buttons changed. */
    setEatsEggs(on: boolean): boolean {
        if (on === this.eatsEggs) return false;
        this.eatsEggs = on;
        const next = on ? withEggButton(this.buttons, true) : this.buttons.filter((b) => b.kind !== "eggs");
        const changed = next.length !== this.buttons.length || next.some((b, i) => b !== this.buttons[i]);
        this.buttons = next;
        return changed;
    }

    /** A raid the parent held off just now (its brood id), once, for the scene to play the guard's defence. */
    takeDroveOff(): string | null {
        const id = this.droveOff;
        this.droveOff = null;
        return id;
    }

    /** In a hunt's rush (the scene's prey scatter from it as from a chase). */
    get chasing(): boolean {
        return this.hunt?.phase === "rush";
    }

    /** The hunt on now (its prey's id), or null. */
    get hunting(): string | null {
        return this.hunt?.target.id ?? null;
    }

    private startHunt(target: HuntTarget, now: number): string {
        const intel = intelProfile(this.o.animal.slug);
        const length = Math.max(this.a.D, 0.03);
        const style = huntStyleOf(intel.hunt, {length, canFly: this.a.canFly, plan: intel.plan});
        this.preySeen = null;
        this.hunt = {target, style, phase: "approach", since: now / 1000, rushAt: null, rushFrom: rushDistance(style, length, target), takenOver: false, jumped: false};
        this.active = null;
        this.log(`[ark practice] hunt (${style}): the ${target.name}, rush from ${this.hunt.rushFrom.toFixed(1)} m (practice: nothing is recorded)`);
        return `Hunting the ${target.name}: steer to take over`;
    }

    /** PC-FEEL rule C: the scene's word on courting now (a partner in range, or why not). */
    setCourt(court: {partner: string; name: string} | {why: string}): void {
        this.courtNow = court;
    }

    private ctx() {
        // (No wire here: its x and z stay floats.)
        return {a: this.a, facts: this.facts, terrain: this.terrain, sig: signals(this.meters, this.lastCheckS()), smooth: true, wire: false as const, range: this.o.range ?? null, bodies: this.o.bodies ?? null};
    }

    private lastCheckS(): number {
        return (this.lastCheck ?? this.o.now) / 1000;
    }

    /** A button: a behaviour plays (animation only), or says why not; Hunt and Court need the shared Ark. */
    press(button: PracticeButton, now: number, touch = false): PressResult {
        if (button.kind === "hunt") {
            if (this.hunt) {
                const name = this.hunt.target.name;
                this.hunt = null;
                this.log("[ark practice] hunt called off");
                return {kind: "hunt_off", line: `Left the ${name} alone`};
            }
            if (this.raid) {
                this.raid = null;
                return {kind: "hunt_off", line: RAID_WORDS.left};
            }
            const why = this.refusal(button, touch);
            if (why || (!this.preyNow && !this.nestNow)) return {kind: "refused", why: why ?? this.preyWhy ?? SHARED_ONLY_WHY.hunt};
            // (Prey first, as live ranks it; with none near, the eggs.)
            if (this.preyNow) return {kind: "hunt", target: this.preyNow, line: this.startHunt(this.preyNow, now)};
            return this.startRaid(this.nestNow!, now);
        }
        if (button.kind === "eggs") {
            if (this.raid) {
                this.raid = null;
                return {kind: "hunt_off", line: RAID_WORDS.left};
            }
            const why = this.refusal(button, touch);
            if (why || !this.nestNow) return {kind: "refused", why: why ?? EGGS_WHY};
            return this.startRaid(this.nestNow, now);
        }
        if (button.kind === "court") {
            const why = this.refusal(button, touch);
            if (why || !this.courtShow || "why" in this.courtNow) return {kind: "refused", why: why ?? "Court: no partner nearby"};
            this.active = {behaviour: this.courtShow, since: now, held: this.pushed};
            this.log(`[ark practice] court: displays to ${this.courtNow.name} (practice: nothing recorded)`);
            return {kind: "court", behaviour: this.courtShow, partner: this.courtNow.partner};
        }
        if (button.kind === "challenge") return {kind: "refused", why: "Challenge: shared mode only"};
        if (button.kind === "bite") return {kind: "refused", why: "Bite: shared mode only"};
        if (button.kind === "swat") return {kind: "refused", why: "Swat: shared mode only"};
        const why = this.refusal(button, touch);
        if (why) {
            this.log(`[ark practice] ${button.behaviour.id}: ${why}`);
            return {kind: "refused", why};
        }
        this.active = {behaviour: button.behaviour, since: now, held: this.pushed};
        this.log(`[ark practice] ${button.behaviour.id} (animation only, nothing recorded)`);
        return {kind: "played", behaviour: button.behaviour};
    }

    private startRaid(nest: PracticeNest, now: number): PressResult {
        this.raid = nest;
        this.raidProgress = {best: Infinity, since: now / 1000};
        this.active = null;
        this.huntLine = RAID_WORDS.going;
        this.huntLineUntil = Infinity;
        this.log(`[ark practice] raid: the ${nest.name}'s nest, odds ${nest.odds.toFixed(2)} (practice: nothing is eaten or recorded)`);
        return {kind: "raid", line: RAID_WORDS.going};
    }

    /** One frame: the player's input (world-space direction), `dt` in seconds, `now` in ms. */
    step(input: ControlInput, dt: number, now: number, look?: PracticeLook | null): PracticeFrame {
        this.lastNow = now;
        // (Resume14 item 5c, as live: its moment, held for it: the stick ignored till it is over.)
        if (this.stepMoment()) input = NO_INPUT;
        if (this.hunt) input = this.huntInput(input, now);
        else if (this.raid) input = this.raidInput(input, now);
        else if (this.meal && !this.meal.ready && now >= this.meal.from) input = this.mealApproach(input, now, dt);
        else if (!this.meal) {
            this.autoEat(input, now);
            if (!this.meal) input = this.autoStrike(input, now);
        }
        else if (this.huntLine && now > this.huntLineUntil) this.huntLine = null;
        // (PC-FEEL item 4: F in the air flies it to the nearest branch in reach and down onto it; SURFACES' `takeBranch`
        // perches it there.)
        if (this.perchTo?.from) {
            const frame = this.flareFrame(input, now);
            if (frame) return frame;
        }
        if (this.a.canFly && this.mover.mode === "air" && !this.ride && !this.canopy) input = this.perchInput(input, now);
        else this.perchTo = null;
        if (this.perchTo?.from) {
            const frame = this.flareFrame(input, now);
            if (frame) return frame;
        }
        // (PC-FEEL item 4: a hurdle it can clear, a log, a low rock, a fence, is jumped without Space.)
        if (!this.ride && !this.cling && !this.canopy && !this.crossing && !this.branch && this.rangeRest < 0 && !this.hopper) input = this.hurdle(input, now);
        // (Lane SURFACES, resume14 item 2.3: a frog or toad on the bank pushed at the water leaps in, as live: `water-leap.ts`.)
        if (!this.ride && !this.cling && !this.canopy && !this.crossing && !this.branch && !this.hopper && !this.kept) {
            const leap = waterLeapAhead(this.mover, input, this.ctx());
            if (leap.say) {
                if (this.hint?.text !== leap.say) this.log(`[ark practice] ${leap.say}`);
                this.hint = {text: leap.say, until: now + 900};
            }
            input = leap.input;
            // (Lane SURFACES, resume14 item 2.6: a goat or an ibex at a face too steep to walk jumps ledge to ledge, as live: `ledge-jump.ts`.)
            const ledge = ledgeAhead(this.mover, input, this.ctx());
            if (ledge.say) {
                if (this.hint?.text !== ledge.say) this.log(`[ark practice] ${ledge.say}`);
                this.hint = {text: ledge.say, until: now + 900};
            }
            input = ledge.input;
        }
        const behaviour = this.behaviourAt(now, input);
        const ctx = this.ctx();
        const step = Math.min(dt, 0.1);
        // (A rider on its host or in a jump; a hopper's jump from the ground: `ride.ts`.)
        if (!this.ride && !this.cling && this.hopper && input.jump && !behaviour && this.mover.mode === "ground") this.startHop();
        if (this.ride) {
            const frame = this.rideFrameStep(behaviour ? NO_INPUT : input, step, now, behaviour, look ?? null);
            if (frame) return frame;
        }
        // (Kept in its place, the walls it could take hold of are outside it (a zoo house's fence): it keeps to its floor.)
        if (this.cling || (!behaviour && !this.kept && this.startCling(input))) {
            const frame = this.clingFrameStep(behaviour ? NO_INPUT : input, step, now, behaviour);
            if (frame) return frame;
        }
        // (Lane ARBOREAL: up in a tree on its range, Space crosses to the next tree the way it is pushed.)
        // (PC-FEEL item 4: holding on at a range node, the arrows alone cross on the way pushed; none that way, it climbs down.)
        if (!this.crossing && !this.branch && !behaviour && (input.jump || (this.rangeRest >= 0 && input.amount > 0.5))) this.startCrossing(input, now);
        if (this.crossing || this.branch || this.rangeRest >= 0) return this.crossFrameStep(behaviour ? NO_INPUT : input, step, now, behaviour);
        if (this.canopy) {
            const frame = this.canopyFrameStep(behaviour ? NO_INPUT : input, step, now, behaviour);
            if (frame) return frame;
        }
        if (!behaviour) input = this.descent.hold(input);
        let next = this.descent.busy() ? this.descent.step(this.mover, behaviour ? NO_INPUT : input, step, this.descentGround(), this.bodyR(), this.climbPace(), Math.max(this.a.climb, 0.2), trunkJumpOf(this.a)) : stepMover(this.mover, behaviour ? NO_INPUT : input, step, ctx);
        // (A flyer coming down onto another animal's back: it stands there, `landOnBack`.)
        const onBack = !behaviour && next.mode === "air" ? this.landOnBack(next, input, now, behaviour) : null;
        if (onBack) return onBack;
        // (Lane SURFACES: a flyer coming down onto a drawn branch perches on it; a climber up a trunk reaching a branch
        // takes it: both then walk the tree's places, `canopy-walk.ts`.)
        const onTree = !behaviour && !this.descent.busy() ? this.takeBranch(next, input, now) : null;
        if (onTree) return onTree;
        // (PC-FEEL, owner 12-03: up a trunk as high as it goes, pushed on a moment: across to the next tree, as live.)
        const topped = !behaviour && this.o.range && !this.descent.busy() && this.mover.mode === "climb" && next.mode === "climb" && input.amount > 0.5 && Math.abs(next.y - this.mover.y) < 1e-3;
        this.trunkPushed = topped ? this.trunkPushed + step : 0;
        if (this.trunkPushed > 0.35) {
            this.trunkPushed = 0;
            this.startCrossing(input, now);
            if (this.crossing || this.branch) return this.crossFrameStep(input, step, now);
        }
        next = this.solid(this.mover, next);
        if (!behaviour) next = this.unstick(this.mover, next, input, step);
        // Off an edge (a rock's top, a ledge: more than a slope's 25 cm in a frame), it falls under gravity, never appearing
        // on the ground below in one frame; down a slope it walks as before.
        // (Held where it was mid-fall, against a wall, `solid`: it falls on to the ground under it, never hanging in the air
        // there. Lane SURFACES: a bear off a zoo pool's rim hung 0.68 m over the ground at the pen's fence.)
        if (next.mode === "ground" && this.mover.mode === "ground" && !next.leaping && this.fallV > 0) {
            const under = standingCell(this.terrain, next.x, next.z, "ground", next.y);
            if (under.cell && !under.cell.onRoof && !under.cell.onRock && next.y - under.ground > 0.01) next = {...next, y: under.ground};
        }
        if (next.mode === "ground" && this.mover.mode === "ground" && (this.fallV > 0 || this.mover.y - next.y > 0.25)) {
            this.fallV = Math.min(this.fallV + 9.81 * step, 30);
            const y = Math.max(next.y, this.mover.y - this.fallV * step);
            if (y <= next.y + 1e-3) this.fallV = 0;
            next = {...next, y};
        }
        // The wire's check, ten times a second: a refused pose goes back to the last accepted one (a CORRECTION).
        if (now - this.lastCheck >= POSE_PERIOD_MS) {
            this.lastCheck = now;
            this.seq = (this.seq + 1) & 0xffff || 1;
            const verdict = validatePose(this.motion, {...next, seq: this.seq, t: now, flags: 0}, now, ctx);
            if (verdict.kind === "reject") {
                this.corrections++;
                this.log(`[ark practice] refused (${verdict.reason})`);
                const back = this.motion.last;
                next = {...next, x: back.x, y: back.y, z: back.z, yaw: back.yaw, mode: back.mode, speed: 0};
                this.descent.reset();
            }
        }
        // (Kept in a cage, a vivarium or a room: never up through its lid or its ceiling.)
        if (this.kept && !this.kept.water && next.y > this.kept.top - 0.05) next = {...next, y: this.kept.top - 0.05};
        this.mover = next;
        const cell = this.terrain.cell(next.x, next.z);
        const suit = suitability(this.a, this.home, cell);
        const kind = next.speed < 0.05 && next.mode !== "air" ? "idle" : drainKind(next.mode, next.clip, next.speed, this.a);
        this.word = next.mode === "air" ? flightWord(next.clip, this.word) : null;
        this.meters = stepMeters(this.meters, {kind, s: suit.s, dt: Math.min(dt, 0.1), nowS: now / 1000});
        // (Its leap and swipe carries its own rise, its hips up 1.6 hip heights: drawn on the ground under the mover's arc,
        // not lifted twice. The mover's arc still decides the catch, `reachUp`.)
        // (Started at its prey, it is that leap till it is down, the catch or not on the way.)
        this.swipeLeaping = next.mode === "ground" && next.clip === "leap" && (this.swipeLeaping || this.reaching !== null);
        const swipeLeap = this.swipeLeaping && Boolean(this.hasClip?.("leap_swipe"));
        return {
            x: next.x,
            z: next.z,
            y: swipeLeap ? Math.min(next.y, this.o.terrain.height(next.x, next.z)) : next.y,
            yaw: next.yaw,
            speed: next.speed,
            mode: next.mode,
            pitch: swipeLeap ? 0 : next.pitch,
            roll: next.roll,
            moving: next.speed > 0.05,
            // (ZOO-FIX: up on a walkway's deck or a solid's top, at its height: the scene's own ground is the one under it.)
            // (Lane SURFACES: on a drawn rock however low, at its height and turned onto it, never put on the ground under it.)
            grounded: (next.mode === "ground" || next.mode === "wade") && next.y - this.o.terrain.height(next.x, next.z) < 0.15 && !(next.mode === "ground" && this.o.terrain.rocks && standingCell(this.terrain, next.x, next.z, "ground", next.y).cell?.rockNormal),
            // (A porpoising penguin's leap: its rig's own `porpoise`, the flippers held out in the air; PETS-RIG stage 15.)
            // (Stage B of coordinator 70's tiger reach: a big cat leaping at its prey up a tree, its leap and swipe; a
            // scrambler up a trunk, its clamber. Both posed from its skeleton where its rig bakes neither, `big-cat-pose.ts`;
            // the scene plays the first its rig has, else the mover's own.)
            // (The swipe leap before its catch moment: it is in the air till it lands, its catch show after.)
            clips: this.swipeLeaping ? ["leap_swipe", "leap"] : behaviour ? behaviourClipsAt(behaviour.behaviour, (now - behaviour.since) / 1000) : next.mode === "swim" && next.clip === "leap" ? ["porpoise", "swim"] : next.mode === "climb" && this.a.climbTopM !== undefined ? ["clamber", "climb"] : null,
            behaviour: behaviour?.behaviour.id ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: next.blocked,
            corrections: this.corrections,
            aloft: next.mode === "air",
            flight: this.word,
            clip: next.clip,
            surface: null,
            ride: null,
            hint: this.hint?.text ?? null,
            moment: this.moment
        };
    }

    /**
     * Resume14 item 5c (live's `LiveDriver.stepMoment`, by the same rule): over at its end; a new one only when one has
     * come and it is calm: on the ground, no faster than a walk, not leaping, and not hunting, raiding, in an act, riding,
     * clinging, up a tree or crossing to one. Pure in its id and the world's clock.
     */
    private stepMoment(): PracticeMoment | null {
        // (No clock, no moments: the sweeps and tests steer on their own time.)
        if (!this.o.clock) return null;
        const epochS = this.o.clock() / 1000;
        if (this.moment && epochS >= this.moment.until) this.moment = null;
        if (this.moment) return this.moment;
        // (None in its first seconds: `MOMENT_START_GRACE_S`.)
        this.momentsFrom ??= epochS + MOMENT_START_GRACE_S;
        if (epochS < this.momentsFrom) return null;
        const busy = Boolean(this.hunt || this.raid || this.active || this.ride || this.cling || this.canopy || this.crossing || this.branch || this.perchTo) || this.rangeRest >= 0 || this.descent.busy();
        if (busy || !calmForMoment(this.mover, this.a.walk, false)) return null;
        const next = nextMoment(this.o.animal.id, this.o.animal.slug, this.a.D, epochS, this.momentTakenAt);
        if (!next) return null;
        this.moment = {kind: next.kind, key: next.key, start: epochS, until: epochS + next.seconds, x: this.mover.x, z: this.mover.z, yaw: this.mover.yaw};
        this.momentTakenAt = next.at;
        this.log(`[ark practice] ${next.kind}: control held ${next.seconds} s (nothing recorded)`);
        return this.moment;
    }

    /**
     * PC-FEEL item 3: the hunt's autopilot (its input toward its prey, by its kind's style), till the player steers; then
     * the player's input, the chase still on. A catch plays its catch moment and ends it.
     */
    private huntInput(player: ControlInput, now: number): ControlInput {
        const h = this.hunt!;
        const m = this.mover;
        // (Where it was last seen, for up to 2 s: a prey drawn one frame and not the next is not lost.)
        const seen = this.preyAt?.(h.target.id) ?? null;
        if (seen) this.preySeen = {x: seen.x, z: seen.z, at: now};
        const prey = seen ?? (this.preySeen && now - this.preySeen.at < 2000 ? this.preySeen : null);
        // (Coordinator 70, 12-05: "Hunt never gets stuck". Out of its reach now (up a tree, under the water, in the air):
        // it goes for the next prey in reach, or stops and says why.)
        const beyond = this.preyReach?.(h.target.id) ?? null;
        if (beyond) return this.huntElsewhere(`${beyond}: the ${h.target.name}`, player, now);
        // (Where its body is up and down: a flyer's catch is down on it.)
        const preyY = prey ? Math.max(this.terrain.height(prey.x, prey.z), 0) + (seen?.up ?? 0) : 0;
        let res = huntStep(h, {x: m.x, z: m.z, y: m.y, length: Math.max(this.a.D, 0.03), mode: m.mode, canJump: jumpOf(this.a) !== null, stamina: this.meters.stamina}, prey && {x: prey.x, z: prey.z, y: preyY}, player, now / 1000);
        if (res.outcome === "lost" && this.preyNow && this.preyNow.id !== h.target.id && !this.caught.has(this.preyNow.id)) return this.huntElsewhere(res.line ?? "", player, now);
        // (Coordinator 70's tiger reach, stage B: a prey over what it reaches standing is got at with its leap and swipe, or
        // from up the trunk it scrambles: the catch counts only from there.)
        // (It starts at it from under it (a trunk in the way of the last step, the branch out from it), and once at it keeps
        // at it till it is there, wherever the hunt's reckoning on the ground has got to.)
        const under = seen ? Math.hypot(seen.x - m.x, seen.z - m.z) <= catchDistance(this.a.D, h.target.length) + UNDER_M : false;
        const reachingIt = this.reaching?.id === h.target.id;
        if ((res.outcome === "caught" || reachingIt || under) && seen?.up !== undefined && seen.up > this.a.height * STAND_REACH) {
            const lift = this.reachUp(h, seen.up, {x: seen.x, z: seen.z}, player, now);
            if (lift) return lift;
            if (res.outcome !== "caught") res = {input: NO_INPUT, hunt: null, outcome: "caught", line: `Caught the ${h.target.name} (practice): steer live for real catches`};
            this.reaching = null;
        } else if (res.outcome !== null) this.reaching = null;
        this.hunt = res.hunt;
        this.huntLine = res.line;
        // Its strike, caught or not (the rush's lunge), costs stamina as live's does (meters.ts `payStrike`).
        if (res.outcome && h.phase === "rush") this.meters = payStrike(this.meters, suitability(this.a, this.home, this.terrain.cell(m.x, m.z)).s);
        if (res.outcome) {
            this.huntLineUntil = now + 3500;
            this.log(`[ark practice] hunt: ${res.outcome}`);
            // (Its catch moment on the ground or the water; a flyer's strike was its stoop: it comes down at its kill, `mealApproach`.)
            if (res.outcome === "caught" && this.catchShow && m.mode !== "air") this.active = {behaviour: this.catchShow, since: now, held: true};
            if (res.outcome === "caught") {
                // (Catch coherence, 12-05: killed for this practice: the page lays it down where it fell, never offers it
                // again, and the hunter eats (`eatCatch`); the line says it is practice's.)
                this.caught.add(h.target.id);
                this.log(`[ark practice] ${CAUGHT_PRACTICE}`);
                // (The owner, 12-05: its own catch in the page's live log, "Your … caught …", as live's is.)
                this.onCaught?.(h.target.id);
            }
        }
        return res.input;
    }

    /** Since when it has been getting up at its hunt's prey (ms), and the prey: `reachUp`. */
    private reaching: {id: string; since: number} | null = null;

    /**
     * Its prey over what it reaches standing (stage B of coordinator 70's tiger reach): within its leap and swipe
     * (`hunt-reach.ts` swipeReachOf: a tiger 3.5 m), it leaps at it, and the catch is in the leap; within its climb
     * (a scrambler's `climbTopM` and its own height over it, a full climber any height), it takes hold of the trunk
     * under it and goes up, and the catch is from there; else (or not up there within `REACH_TRY_MS`: no trunk at hand)
     * it is out of reach and the hunt goes to the next prey. Null: the catch counts now; else its input this frame.
     */
    private reachUp(h: Hunt, up: number, at: {x: number; z: number}, player: ControlInput, now: number): ControlInput | null {
        const m = this.mover;
        const name = h.target.name;
        if (this.reaching?.id !== h.target.id) this.reaching = {id: h.target.id, since: now};
        const ground = this.terrain.height(m.x, m.z);
        const swipe = swipeReachOf(this.o.animal.slug, this.a);
        const leaping = m.clip === "leap" && m.mode === "ground";
        // (At it: the paw or the jaw on it, out along the branch from the trunk it is up.)
        const close = Math.hypot(at.x - m.x, at.z - m.z) <= catchDistance(this.a.D, h.target.length) + UNDER_M;
        if (close && leaping && up <= swipe) return null;
        if (close && m.mode === "climb" && m.y - ground + this.a.height * STAND_REACH >= up) return null;
        const keep = (input: ControlInput, line: string): ControlInput => {
            this.hunt = {...h, phase: "rush", rushAt: h.rushAt ?? now / 1000};
            this.huntLine = line;
            return input;
        };
        if (now - this.reaching.since > REACH_TRY_MS) return this.huntElsewhere(`${REACH_WORDS.up}: the ${name}`, player, now);
        const dx = at.x - m.x;
        const dz = at.z - m.z;
        const d = Math.hypot(dx, dz) || 1;
        if (up <= swipe && jumpOf(this.a) && m.mode === "ground") return keep({...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 0.4, jump: true}, `Leaping at the ${name}`);
        const climbTo = (this.a.climbTopM ?? Infinity) + this.a.height * STAND_REACH;
        if (this.a.canClimb && up <= climbTo) {
            if (m.mode === "climb") return keep({...NO_INPUT, vertical: 1}, `Scrambling up at the ${name}`);
            if (m.mode === "ground") return keep({...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1, climb: true}, `Scrambling up at the ${name}`);
        }
        return this.huntElsewhere(`${REACH_WORDS.up}: the ${name}`, player, now);
    }

    /** Its hunt's prey out of reach or lost: on to the next prey in reach (its line says so), else the hunt ends with why. */
    private huntElsewhere(why: string, player: ControlInput, now: number): ControlInput {
        const old = this.hunt!.target.id;
        const next = this.preyNow && this.preyNow.id !== old && !this.caught.has(this.preyNow.id) ? this.preyNow : null;
        this.hunt = null;
        this.huntLineUntil = now + 3500;
        if (next) {
            const line = this.startHunt(next, now);
            this.huntLine = why ? `${why} · ${line}` : line;
            this.onRetarget?.(next.id);
            return player;
        }
        this.huntLine = why;
        this.log(`[ark practice] hunt: ${why}`);
        return player;
    }

    /**
     * PC-FEEL egg raids, practice: the walk to the nest (live's, `egg-raid.ts` raidStep) till the player steers; there,
     * the engine's odds (a parent on it holds it), a strike's stamina, and the outcome. The nest gone: it stops.
     */
    private raidInput(player: ControlInput, now: number): ControlInput {
        const nest = this.raid!;
        const end = (line: string) => {
            this.raid = null;
            this.huntLine = line;
            this.huntLineUntil = now + 3500;
            this.log(`[ark practice] raid: ${line}`);
        };
        if (this.nestNow?.broodId === nest.broodId) Object.assign(nest, {x: this.nestNow.x, z: this.nestNow.z, odds: this.nestNow.odds});
        const m = this.mover;
        const res = raidStep({x: m.x, z: m.z, D: this.a.D}, nest, player, this.raidProgress, now / 1000);
        if (res.left) {
            end(RAID_WORDS.left);
            return player;
        }
        if (res.stuck) {
            end(RAID_WORDS.stuck);
            return NO_INPUT;
        }
        if (!res.at) return res.input;
        if (!canStrike(this.meters, this.lastCheckS())) {
            end(SPENT_WHY);
            return NO_INPUT;
        }
        this.meters = payStrike(this.meters, suitability(this.a, this.home, this.terrain.cell(m.x, m.z)).s);
        const outcome = raidOutcome(nest.odds, nest.broodId, now / 1000);
        if (outcome === "caught") {
            end(RAID_WORDS.ate);
            if (this.catchShow) this.active = {behaviour: this.catchShow, since: now, held: true};
        } else {
            end(RAID_WORDS.drove);
            this.droveOff = nest.broodId;
        }
        return NO_INPUT;
    }

    /**
     * Lane SURFACES, branches and leaves. A flyer coming down (or asked to land) with a drawn branch's top under its feet
     * (within its body's reach across, up to 1 m under it: a branch inside the trunk's solid, a cylinder at its foot's
     * radius all the way up, is reached from over the cylinder's top) perches on it; an insect-sized one on a leaf too. A climber
     * up a trunk (the core's climb) pushed on with a branch within its reach takes hold of it. Either then walks the
     * tree's leaves, branches and bark as a bug does (`canopy-walk.ts`: along a branch, over to the next, off its end).
     */
    private takeBranch(next: MoverState, input: ControlInput, now: number): PracticeFrame | null {
        if (!this.o.canopy || this.canopy) return null;
        const took = takeHold(this.o.canopy, this.a, this.mover, next, input, this.terrain.height(next.x, next.z));
        if (!took) return null;
        const {hold, perched: flyer, on: p} = took;
        this.canopy = hold;
        this.mover = {...this.mover, x: hold.x, y: hold.y, z: hold.z, mode: "climb", vy: 0, speed: 0};
        this.motion = newMotion(this.mover, now);
        this.lastCheck = now;
        this.log(`[ark practice] ${flyer ? "perches on" : "takes hold of"} ${p.id}`);
        return this.canopyFrameStep(NO_INPUT, 1 / 60, now, null);
    }

    /**
     * The owner, 2026-12-02: "a bird should be able to land on an elephant". A flyer coming down (or asked to land) over
     * another animal's drawn body, within `BACK_LAND_ABOVE` over its top, stands on its back: it boards it as a rider
     * (`ride.ts`: the spot on its trunk's surface under it, the way the scene draws riders on a coat), walks over it, goes
     * with it as it walks, and takes off from it (Takeoff) or jumps down. Null: not here.
     */
    private landOnBack(next: MoverState, input: ControlInput, now: number, behaviour: {behaviour: KindBehaviour; since: number} | null): PracticeFrame | null {
        if (!this.o.bodies || !this.o.hostOf || !(input.land || next.vy < 0 || input.vertical < -0.3)) return null;
        for (const b of this.o.bodies(next.x, next.z, this.a.radius)) {
            if (solidDistance(b, next.x, next.z) > 0 || next.y > b.y1 + BACK_LAND_ABOVE || next.y < b.y1 - 0.3) continue;
            // (Never its own kill: it comes down astride it on the ground and mantles over it, `mealApproach`.)
            const hostId = b.id.replace(/^animal:/, "");
            if (this.meal?.preyId === hostId) continue;
            const host = this.o.hostOf(hostId);
            if (!host) continue;
            // (The spot on its back nearest under it: across its trunk's top half, `s` along, `phi` round from the spine.)
            let best: {s: number; phi: number; d: number} | null = null;
            for (let s = -SPOT_END; s <= SPOT_END + 1e-9; s += 0.05) {
                for (let phi = -1.2; phi <= 1.2 + 1e-9; phi += 0.1) {
                    const p = host.drawn?.({s, phi}) ?? host.at({s, phi});
                    if (!p) continue;
                    const d = Math.hypot(p.x - next.x, p.z - next.z) + Math.max(0, p.y - next.y - 0.3);
                    if (!best || d < best.d) best = {s, phi, d};
                }
            }
            if (!best || best.d > Math.max(this.a.radius, 0.1) + 0.25) continue;
            const basis = rideBasis(host, best);
            const way = {x: Math.sin(next.yaw), y: 0, z: Math.cos(next.yaw)};
            const ang = basis ? Math.atan2(way.x * basis.ePhi.x + way.z * basis.ePhi.z, way.x * basis.eS.x + way.z * basis.eS.z) : 0;
            this.host = host;
            this.ride = {on: "host", s: best.s, phi: best.phi, ang};
            const f = rideFrame(host, this.ride);
            if (!f) {
                this.ride = null;
                this.host = this.o.rideHost ?? null;
                continue;
            }
            this.log(`[ark practice] lands on ${host.id}'s back`);
            return this.surfaceFrame(f, {x: this.mover.x, y: this.mover.y, z: this.mover.z}, 1 / 60, now, behaviour, {host: host.id, s: best.s, phi: best.phi}, "climb", "land");
        }
        return null;
    }

    /**
     * PC-FEEL item 4: a hurdle ahead. Walking into a log, a low rock, a fence or a hay bale it can clear (its kind's own
     * jump, `jump.ts`, at its speed now: over the top with its legs tucked, long enough to land beyond and clear there),
     * it jumps without Space: the same jump Space makes, the one the server's validator knows. One it can't clear it does
     * not try: it slides along it as before (round it), and the HUD says why. Ditches are the terrain's slopes, not here.
     */
    private hurdle(input: ControlInput, now: number): ControlInput {
        const m = this.mover;
        // (What it walks into on the ground: not the rocks and logs it steps up onto (`climbSet`), as `solid` has it.)
        const set = this.climbSet ?? this.o.colliders;
        if (this.hint && now > this.hint.until) this.hint = null;
        if (!set || input.jump || m.mode !== "ground" || m.leaping || input.amount < 0.3 || this.kept) return input;
        const len = Math.hypot(input.dirX, input.dirZ);
        if (len < 1e-6) return input;
        const ux = input.dirX / len;
        const uz = input.dirZ / len;
        const shape = bodyShape(this.o.animal.slug, this.a.D);
        const r = Math.max(0.02, Math.min(shape.radius, 1.5));
        const half = Math.min(shape.half, 3);
        // (The ground under it is what it stands on, `standingCell`: a roof's, a rock's top, a deck; not the street under a
        // tower, where a part of its ground floor 84 m below a jackdaw on its roof was a "hurdle" in front of it.)
        const standing = standingCell(this.terrain, m.x, m.z, "ground", m.y);
        const ground = standing.ground;
        const j = jumpOf(this.a);
        const arc = j ? jumpArc(j, m.speed, Math.max(this.a.run, this.a.walk)) : null;
        // (Near: what it is about to walk into; for a jump it looks as far as the best take-off, half its leap ahead.)
        const near = Math.max(0.12, m.speed * 0.3) + r * 0.5;
        const look = near + (arc ? arc.length * 0.5 : 0);
        const stride = Math.max(r * 0.5, 0.02);
        // (PC-FEEL, the owner 12-05: on a town roof, the building under its feet is its floor, never a wall to go round: a
        // jackdaw on a block of flats' flat roof, whose box stands 0.29 m over the drawn roof to the parapet's top, was
        // steered "round the wall" on one heading whichever way it was pushed. As `solid` has it.)
        const under = standing.cell?.onRoof ? roofBuilding(set, m.x, m.z, m.y) : null;
        // The first solid thing in its way just ahead of its nose, standing proud of the ground under it.
        let hit: Collider | null = null;
        let at = 0;
        for (let t = 0; t <= look && !hit; t += stride) {
            const px = m.x + ux * (half + t);
            const pz = m.z + uz * (half + t);
            for (const c of set.near(px, pz, r)) {
                // (A fence's gaps it slips through, a bush it goes into, a pond it wades: not hurdles.)
                if (c === under || c.soft || c.kind === "pond" || !bodyMeets(c, r) || colliderDistance(c, px, pz) >= r || c.y1 - ground < 0.04 || c.y0 > ground + shape.height) continue;
                hit = c;
                at = half + t;
                break;
            }
        }
        if (!hit) return input;
        const name = hit.kind === "log" ? "log" : hit.kind === "fence" ? "fence" : hit.kind === "rock" ? "rock" : hit.kind === "trunk" ? "tree" : hit.kind === "building" ? "wall" : hit.kind === "shrub" ? "bush" : hit.kind === "hay" ? "hay bale" : hit.kind === "post" ? "post" : hit.kind === "cliff" ? "cliff" : "obstacle";
        const top = hit.y1 - ground;
        const say = (text: string) => {
            if (at - half > near) return input;
            if (this.hint?.text !== text) this.log(`[ark practice] ${text} (${hit!.id}, ${top.toFixed(2)} m)`);
            this.hint = {text, until: now + 1500};
            // (Steering item 5: at it, steered along it the shorter way round, as live, `hurdle.ts` roundInput.)
            return roundInput(m, input, (x, z) => colliderDistance(hit!, x, z), ux, uz, r) ?? input;
        };
        // (A climber walks into a tree and up it, the core's walk-in climb (owner 12-03): no word of going round.)
        if (hit.kind === "trunk" && this.a.canClimb) return input;
        // (A wall clinger walks into what it clings to and up it, `cling.ts` (lane CLIMB): a gecko at a house's wall is never
        // steered round it.)
        if (this.clinger && CLING_KINDS.has(hit.kind)) return input;
        if (hit.kind === "building" || hit.kind === "trunk" || hit.kind === "cliff") return say(`Going round the ${name}`);
        if (!arc) return say(`It can't jump: going round the ${name}`);
        if (now / 1000 < (m.leapReady ?? 0)) return input;
        // Where its footprint starts and ends the way it goes (from its middle now, m).
        let e0 = -1;
        let e1 = -1;
        for (let t = 0; t < half + look + r + arc.length + 1; t += Math.min(stride, 0.05)) {
            const inside = colliderDistance(hit, m.x + ux * t, m.z + uz * t) < 0;
            if (inside && e0 < 0) e0 = t;
            if (inside) e1 = t;
            else if (e0 >= 0) break;
        }
        // (It passes by the side of it, only grazing it: the slide's.)
        if (e0 < 0) return input;
        if (top > arc.height + shape.height / 3 + 0.05) return say(`Too high to jump: going round the ${name}`);
        // The jump itself, tried ahead: the mover's own leap from here, through the room's own body check (`solid`), as
        // Space would make it now. Only one that comes down beyond it, its whole body clear, is taken.
        const tried = this.tryLeap(input, ux, uz, e1 + r + half * 0.5);
        if (tried === "clears") {
            this.hint = {text: `Over the ${name}`, until: now + 900};
            this.log(`[ark practice] auto-jump over ${hit.id} (${top.toFixed(2)} m high, ${(e1 - e0).toFixed(2)} m deep, ${Math.max(e0 - half - r, 0).toFixed(2)} m off; its jump ${arc.height.toFixed(2)} m by ${arc.length.toFixed(2)} m)`);
            return {...input, jump: true};
        }
        // (Not from here: nearer it may (a jump's best take-off is close in); at it, it can't.)
        if (e0 - half - r > 0.08 && !m.blocked) return input;
        return say(tried === "short" ? `Too wide to jump: going round the ${name}` : `Too high to jump: going round the ${name}`);
    }

    /**
     * The leap Space would start now, stepped ahead through the mover and the room's body check (nothing is changed):
     * "clears" when it comes down with its middle `past` m on along (ux, uz); "short" when it comes down before that;
     * "stopped" when its body was held in the air by what it was jumping.
     */
    private tryLeap(input: ControlInput, ux: number, uz: number, past: number): "clears" | "short" | "stopped" {
        const ctx = this.ctx();
        const from = this.mover;
        let s = from;
        const dt = 1 / 60;
        for (let i = 0; i < 240; i++) {
            let next = stepMover(s, i === 0 ? {...input, jump: true} : input, dt, ctx);
            next = this.solid(s, next);
            if (i === 0 && !next.leaping) return "stopped";
            if (next.blocked && next.leaping) return "stopped";
            s = next;
            if (!s.leaping && i > 0) break;
        }
        return (s.x - from.x) * ux + (s.z - from.z) * uz >= past ? "clears" : "short";
    }

    /**
     * PC-FEEL item 4 (the owner: "birds can automatically land on branches when player presses f near a branch, if no
     * branch then just floor as normal"). F in the air: the nearest branch top in reach (the drawn trees' wood facing up,
     * within 6 m round, no higher than 1.5 m over it, thick enough for its feet, not a leaf unless it is insect-sized) is
     * where it lands: it flies over it and comes down onto it, where SURFACES' `takeBranch` perches it. None: the landing
     * goes on as before (a roof, a rock's top, an animal's back, the ground).
     */
    private perchInput(input: ControlInput, now: number): ControlInput {
        const m = this.mover;
        if (!input.land) {
            this.perchTo = null;
            this.perchSkip = false;
            return input;
        }
        if (!this.perchTo && !this.perchSkip) {
            const points = this.o.canopy ? this.o.canopy(m.x, m.z, 6) : [];
            const size = Math.max(this.a.D, 0.01);
            let best: CanopyPoint | null = null;
            let bd = Infinity;
            for (const p of points) {
                if (p.tag === "bark" || (p.blade && size >= 0.06) || p.ny < 0.55 || p.y > m.y + 1.5 || p.y - this.terrain.height(p.x, p.z) < 0.6) continue;
                // (Wood thick enough for its feet: a sparrow on a twig, a heron on a limb.)
                if (!p.blade && p.r < Math.min(size * 0.06, 0.2)) continue;
                const d = Math.hypot(p.x - m.x, (p.y - m.y) * 0.6, p.z - m.z);
                if (d < bd) {
                    bd = d;
                    best = p;
                }
            }
            if (best) {
                this.perchTo = {x: best.x, y: best.y, z: best.z};
                this.perchTurned = 0;
                this.perchYaw = m.yaw;
                this.log(`[ark practice] landing on a branch ${bd.toFixed(1)} m off (${best.id})`);
            } else this.perchSkip = true;
        }
        // (PC-FEEL, the owner 12-03: "it sometimes spins in circles". A big bird's turn is wider than the flare's 1.5 m, so it
        // flew round the branch for as long as F held the landing. Turned past PERCH_GIVE_UP_TURN, it lands below instead.)
        if (this.perchTo) {
            this.perchTurned += Math.abs(Math.atan2(Math.sin(m.yaw - this.perchYaw), Math.cos(m.yaw - this.perchYaw)));
            this.perchYaw = m.yaw;
            if (this.perchTurned > PERCH_GIVE_UP_TURN) {
                this.perchTo = null;
                this.perchSkip = true;
                this.log("[ark practice] the branch was behind it: landing below");
            }
        }
        if (!this.perchTo) {
            // (No branch: down onto what is below as before; a swimmer settles on water; over water it can't land on, it
            // says so and flies on level till it is over land.)
            const below = landBelow(this.a.canSwim, this.terrain.cell(m.x, m.z), this.a.land);
            if (below !== "water" && below !== "dry") return input;
            this.hint = {text: below === "dry" ? NO_LANDING_DRY : NO_LANDING_WATER, until: now + 600};
            return {...input, land: false, flap: true, dive: false, vertical: Math.max(input.vertical, 0)};
        }
        const t = this.perchTo;
        const hd = Math.hypot(t.x - m.x, t.z - m.z);
        // (Near it: the flare, a short braking glide onto it, `flareFrame`.)
        if (hd < Math.max(1.5, m.speed * 0.35) && t.y - m.y < 0.5 && m.y - t.y < 2) {
            t.from = {x: m.x, y: m.y, z: m.z, at: now};
            return input;
        }
        // (Not yet: to just over it, slowing as it comes.)
        const dy = t.y + 0.35 - m.y;
        return {...input, land: false, dirX: (t.x - m.x) / (hd || 1), dirZ: (t.z - m.z) / (hd || 1), amount: Math.min(1, 0.15 + hd / 4), vertical: Math.max(-1, Math.min(1, dy / 1.2)), flap: dy > 0.1, dive: false};
    }

    /**
     * The flare onto the branch: a braking glide of at most 0.45 s from where it was to its feet on the wood, then
     * SURFACES' `takeBranch` perches it (the tree's places, its take-off). Null: a push or a climb called it off, or the
     * branch did not take it (then it flies on as before).
     */
    private flareFrame(input: ControlInput, now: number): PracticeFrame | null {
        const t = this.perchTo!;
        const f = t.from!;
        if (input.takeoff || input.vertical > 0.3) {
            this.perchTo = null;
            return null;
        }
        const dist = Math.hypot(t.x - f.x, t.y - f.y, t.z - f.z);
        const u = Math.min((now - f.at) / Math.min(450, 150 + dist * 150), 1);
        const e = u * (2 - u);
        const x = f.x + (t.x - f.x) * e;
        const y = f.y + (t.y + 0.01 - f.y) * e;
        const z = f.z + (t.z - f.z) * e;
        const yaw = Math.hypot(t.x - f.x, t.z - f.z) > 0.05 ? Math.atan2(t.x - f.x, t.z - f.z) : this.mover.yaw;
        const was = this.mover;
        const speed = Math.hypot(x - was.x, y - was.y, z - was.z) / (1 / 60);
        this.mover = {...was, x, y, z, yaw, speed, vy: -0.3, mode: "air", clip: "land", blocked: null};
        if (u >= 1) {
            this.perchTo = null;
            const on = this.takeBranch(this.mover, {...NO_INPUT, land: true}, now);
            if (!on) this.log("[ark practice] the branch did not take it: flying on");
            return on;
        }
        return {x, z, y, yaw, speed, mode: "air", pitch: 0, moving: true, grounded: false, clips: null, behaviour: null, stamina: this.meters.stamina, habitat: 1, notice: null, corrections: this.corrections, aloft: true, flight: "Gliding", clip: "land", surface: null, ride: null, hint: "Landing on a branch"};
    }

    /** A hopper's jump from the ground: onto its host if it is within a jump (`mayBoard`: Space, not the stick), else a hop ahead. */
    private startHop(from?: {x: number; y: number; z: number}, way?: {x: number; z: number}, mayBoard = true): void {
        const m = this.mover;
        const at = from ?? {x: m.x, y: m.y, z: m.z};
        const host = this.host;
        const board = host && mayBoard ? boardJump(host, at) : null;
        this.ride = board ?? this.clampHop(hop(at, way ?? {x: Math.sin(m.yaw), z: Math.cos(m.yaw)}, this.a.D, this.floorAt(at.y)));
        this.log(board ? "[ark practice] jump onto its host" : "[ark practice] hop");
    }

    /** The floor a jump lands on: the island's ground there, or (a room's floor indoors, a deck) the flat at `y`. */
    private floorAt(y: number): (x: number, z: number) => number {
        return (x, z) => {
            const ground = this.terrain.height(x, z);
            return Math.abs(ground - y) < 0.12 ? ground : y;
        };
    }

    /**
     * A jump never goes through a wall: it lands short of the first solid thing it would cross (into a building from
     * outside, out of it from a room inside), where its way over the ground meets it.
     */
    private clampHop<T extends Extract<Ride, {on: "air"}>>(air: T): T {
        const set = this.o.colliders;
        const to = air.to;
        if (!set || !to) return air;
        const inside = (x: number, z: number) => set.near(x, z, 0.01).some((c) => !c.soft && DRAWN_SOLID.has(c.kind) && colliderDistance(c, x, z) < 0.002);
        const start = inside(air.from.x, air.from.z);
        const N = 24;
        let keep = 1;
        for (let i = 1; i <= N; i++) {
            const u = i / N;
            if (inside(air.from.x + (to.x - air.from.x) * u, air.from.z + (to.z - air.from.z) * u) !== start) {
                keep = Math.max((i - 1.5) / N, 0);
                break;
            }
        }
        if (keep >= 1) return air;
        const x = air.from.x + (to.x - air.from.x) * keep;
        const z = air.from.z + (to.z - air.from.z) * keep;
        const y = this.floorAt(to.y)(x, z);
        return {...air, to: {x, y, z}, flight: hopFlight(Math.hypot(x - air.from.x, z - air.from.z), y - air.from.y)};
    }

    /** On the island's ground there and walkable for it (its cells, out of the colliders): not a room's floor indoors. */
    private walkable(at: {x: number; y: number; z: number}): boolean {
        const cell = this.terrain.cell(at.x, at.z);
        if (!cell || !(cell.flags & CELL.WALK) || cell.flags & CELL.BLOCKED) return false;
        if (Math.abs(this.terrain.height(at.x, at.z) - at.y) > 0.05) return false;
        return !this.o.colliders?.blocked(at.x, at.z, Math.max(this.a.D * 0.5, 0.001));
    }

    /** Back on the ground at (x, y, z), heading `yaw`: the mover takes over there, its pose check afresh. */
    private toGround(at: {x: number; y: number; z: number}, yaw: number, now: number): void {
        this.ride = null;
        this.mover = startMover({x: at.x, y: this.terrain.height(at.x, at.z), z: at.z, yaw, mode: "ground"}, this.ctx());
        this.motion = newMotion(this.mover, now);
        this.lastCheck = now;
    }

    /**
     * A step on its host or in a jump (`ride.ts`); null when it is on the ground again (the mover's step follows). On the
     * host the stick (`look`: its own tilt, in the rider's frame; else the input's way in the world) walks it over the host's
     * surface; Space jumps off.
     */
    private rideFrameStep(input: ControlInput, dt: number, now: number, behaviour: {behaviour: KindBehaviour; since: number} | null, look: PracticeLook | null): PracticeFrame | null {
        const host = this.host;
        let ride = this.ride!;
        const was = {x: this.mover.x, y: this.mover.y, z: this.mover.z};
        if (ride.on === "host") {
            if (!host) {
                this.toGround(was, this.mover.yaw, now);
                return null;
            }
            // (A flyer on another animal's back takes off from it.)
            if (input.takeoff && this.a.canFly) {
                const from = host.drawn?.(ride) ?? host.at(ride) ?? was;
                this.ride = null;
                this.host = this.o.rideHost ?? null;
                this.mover = {...startMover({x: from.x, y: from.y + 0.02, z: from.z, yaw: this.mover.yaw, mode: "air"}, this.ctx()), clip: "takeoff", vy: 1.5, switchUntil: now / 1000};
                this.motion = newMotion(this.mover, now);
                this.lastCheck = now;
                this.log("[ark practice] takes off from its host's back");
                return null;
            }
            if (input.jump) {
                const from = host.drawn?.(ride) ?? host.at(ride) ?? was;
                const off = jumpOff(host, ride, from, this.a.D, this.floorAt(host.floor?.() ?? this.terrain.height(from.x, from.z)));
                if (off) {
                    ride = this.ride = this.clampHop(off);
                    this.log("[ark practice] jump off its host");
                }
            }
        }
        if (ride.on === "host") {
            // (Steered in its own frame on the host: the stick's up ahead, its right a turn right. Without the stick's tilt, the
            // input's way in the world as seen from its heading.)
            let tilt = look && input.amount > 0.05 ? {x: look.tilt.x, y: look.tilt.y} : null;
            if (!tilt) {
                const now0 = rideFrame(host!, ride);
                tilt = now0 && input.amount > 0.05 ? tiltOnHost({x: input.dirX, z: input.dirZ}, input.amount, {x: now0.tx, y: now0.ty, z: now0.tz}, {x: now0.nx, y: now0.ny, z: now0.nz}) : {x: 0, y: 0};
            }
            const pace = input.run ? Math.max(this.a.run, this.a.walk) : this.a.walk;
            const next = rideStep(host!, ride, tilt, pace, dt);
            const f = next ? rideFrame(host!, next) : null;
            if (!next || !f) {
                this.toGround(was, this.mover.yaw, now);
                return null;
            }
            this.ride = next;
            return this.surfaceFrame(f, was, dt, now, behaviour, {host: host!.id, s: next.s, phi: next.phi}, "climb");
        }
        if (ride.on === "floor") {
            // On a floor the island's cells don't walk (a room indoors): it turns with the stick's sides, and hops ahead with
            // its up (or Space: onto its host if it is within a jump), a moment after it lands.
            const turn = look && input.amount > 0.05 ? look.tilt.x : 0;
            const yaw = Math.atan2(ride.hx, ride.hz) + turn * TURN_RATE * dt;
            const turned = {...ride, hx: Math.sin(yaw), hz: Math.cos(yaw)};
            this.ride = turned;
            const ahead = look && input.amount > 0.05 ? look.tilt.y > 0.5 : input.amount > 0.5;
            if ((input.jump || ahead) && now / 1000 - ride.since > HOP_REST_S) {
                this.startHop({x: ride.x, y: ride.y, z: ride.z}, {x: turned.hx, z: turned.hz}, Boolean(input.jump));
                return this.rideFrameStep(NO_INPUT, dt, now, behaviour, null);
            }
            return this.surfaceFrame({x: ride.x, y: ride.y, z: ride.z, nx: 0, ny: 1, nz: 0, tx: turned.hx, ty: 0, tz: turned.hz}, was, dt, now, behaviour, null, "ground", "idle");
        }
        // In a jump.
        const step = airStep(host, ride, dt);
        if (step.landed === "ground") {
            const at = step.at;
            this.log("[ark practice] landed");
            // (Where the island's cells walk, on the ground as any steered animal; else (a room's floor) it hops on.)
            if (this.walkable(at)) {
                this.toGround(at, Math.atan2(ride.hx, ride.hz), now);
                return null;
            }
            this.ride = {on: "floor", x: at.x, y: at.y, z: at.z, hx: ride.hx, hz: ride.hz, since: now / 1000};
            return this.surfaceFrame({x: at.x, y: at.y, z: at.z, nx: 0, ny: 1, nz: 0, tx: ride.hx, ty: 0, tz: ride.hz}, was, dt, now, behaviour, null, "ground", "idle");
        }
        if (step.landed === "host" && step.air.spot) {
            this.ride = {on: "host", s: step.air.spot.s, phi: step.air.spot.phi, ang: 0};
            this.log("[ark practice] on its host");
            const f = rideFrame(host!, this.ride);
            if (f) return this.surfaceFrame(f, was, dt, now, behaviour, {host: host!.id, s: this.ride.s, phi: this.ride.phi}, "climb");
        }
        this.ride = step.air;
        const at = step.at;
        return this.surfaceFrame({x: at.x, y: at.y, z: at.z, nx: 0, ny: 1, nz: 0, tx: ride.hx, ty: 0, tz: ride.hz}, was, dt, now, behaviour, null, "ground", "leap");
    }

    /** The frame for a body drawn on a surface (on its host, in a jump): the mover keeps up with it, the meters run. */
    private surfaceFrame(f: SurfacePoint, was: {x: number; y: number; z: number}, dt: number, now: number, behaviour: {behaviour: KindBehaviour; since: number} | null, ride: PracticeFrame["ride"], mode: MoverState["mode"], clip?: MoverState["clip"]): PracticeFrame {
        const speed = Math.hypot(f.x - was.x, f.y - was.y, f.z - was.z) / Math.max(dt, 1e-6);
        const yaw = Math.atan2(f.tx, f.tz);
        this.mover = {...this.mover, x: f.x, y: f.y, z: f.z, yaw, speed, mode, blocked: null};
        const cell = this.terrain.cell(f.x, f.z);
        const suit = suitability(this.a, this.home, cell);
        this.meters = stepMeters(this.meters, {kind: speed < 0.01 ? "idle" : drainKind(mode, clip ?? "walk", speed, this.a), s: suit.s, dt, nowS: now / 1000});
        return {
            x: f.x,
            z: f.z,
            y: f.y,
            yaw,
            speed,
            mode,
            pitch: 0,
            moving: speed > 0.01,
            grounded: false,
            clips: behaviour ? behaviourClipsAt(behaviour.behaviour, (now - behaviour.since) / 1000) : null,
            behaviour: behaviour?.behaviour.id ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: null,
            corrections: this.corrections,
            aloft: false,
            flight: null,
            clip: clip ?? (speed > 0.01 ? "walk" : "idle"),
            surface: f,
            ride
        };
    }

    /** The crossing's clip: a swinger hangs, a glider glides, the rest leap (or bound). */
    static crossClip(style: string): "hang" | "glide" | "leap" {
        return style === "swing" ? "hang" : style === "glide" ? "glide" : "leap";
    }

    /**
     * Space up in a tree with a range: the crossing its kind makes from its nearest hold toward the way it is pushed (else
     * the way it faces). None that way: Space does what it did (lets go).
     */
    private startCrossing(input: ControlInput, now: number): void {
        const range = this.o.range;
        const m = this.mover;
        if (!range || (!this.canopy && this.rangeRest < 0 && m.mode !== "climb")) return;
        const at = this.rangeRest >= 0 ? this.rangeRest : rangeHoldNear(range, m.x, m.y, m.z, CROSS_START_M);
        const pushed = input.amount > 0.05 && Math.hypot(input.dirX, input.dirZ) > 1e-6;
        const dx = pushed ? input.dirX : Math.sin(m.yaw);
        const dz = pushed ? input.dirZ : Math.cos(m.yaw);
        // (No range hold near it: no crossing to another tree, but its own tree's next branch may still be in reach, as live.)
        const hop = at >= 0 ? rangeCrossTo(range, at, dx, dz) : null;
        // (No tree that way: a branch of its own tree, or its trunk, in its reach that way: `branch-hop.ts`.)
        const reach = !hop && this.rangeRest < 0 && this.o.canopy ? hopReach(range) : 0;
        const branch = reach > 0 ? hopTo(range, this.o.canopy!(m.x, m.z, reach + 1), m.x, m.y, m.z, dx, dz, 0, trunkClear(this.terrain.solids ?? null, this.bodyR())) : null;
        if (branch) {
            this.branch = {hop: branch, since: now};
            this.mover = {...m, mode: "climb"};
            this.motion = newMotion(this.mover, now);
            this.lastCheck = now;
            this.canopy = null;
            this.log(`[ark practice] hop to its tree's next branch (${branch.seconds.toFixed(1)} s)`);
            return;
        }
        if (!hop) {
            // (PC-FEEL, owner 12-03: out of its reach that way, it stops at the edge and says so.)
            if (pushed) this.hint = {text: tooFarWord(range.style), until: now + 1500};
            return;
        }
        this.crossing = {hop, from: [m.x, m.y, m.z], since: now};
        // (The wire's record starts here, up in the tree: the walk on its drawn places is not sent pose by pose.)
        this.mover = {...m, mode: "climb"};
        this.motion = newMotion(this.mover, now);
        this.lastCheck = now;
        this.canopy = null;
        this.rangeRest = -1;
        this.log(`[ark practice] ${hop.style === "swing" ? "swing" : hop.style === "glide" ? "glide" : "leap"} to the next tree (${hop.seconds.toFixed(1)} s)`);
    }

    /** A crossing's step (the shared arc), or holding on at a range node after one; then on the tree's drawn places again. */
    private crossFrameStep(input: ControlInput, dt: number, now: number, behaviour: {behaviour: KindBehaviour; since: number} | null = null): PracticeFrame {
        const range = this.o.range!;
        const c = this.crossing;
        const b = this.branch;
        let p: number[];
        let clip: MoverState["clip"];
        let yaw = this.mover.yaw;
        if (b) {
            const u = Math.min((now - b.since) / 1000 / b.hop.seconds, 1);
            p = hopAt(b.hop, u);
            clip = "leap";
            yaw = Math.atan2(b.hop.to[0] - b.hop.from[0], b.hop.to[2] - b.hop.from[2]);
            if (u >= 1) {
                this.branch = null;
                const points = this.o.canopy ? this.o.canopy(p[0], p[2], CANOPY_REACH_M + 1) : [];
                const hold = canopyAt(points, p[0], p[1], p[2], yaw, 0.5);
                this.canopy = hold;
                if (hold) {
                    const f = canopyFrame(hold);
                    p = [f.x, f.y, f.z];
                }
                clip = "idle";
            }
        } else if (c) {
            const u = Math.min((now - c.since) / 1000 / Math.max(c.hop.seconds, 0.2), 1);
            p = rangeCrossAt(range, c.hop, u, c.from);
            clip = PracticeRoom.crossClip(c.hop.style);
            yaw = Math.atan2(range.x[c.hop.b] - range.x[c.hop.a], range.z[c.hop.b] - range.z[c.hop.a]);
            if (u >= 1) {
                this.crossing = null;
                // (On the tree's drawn places when there is one at the hold; else holding on at the hold till the next Space.)
                const points = this.o.canopy ? this.o.canopy(p[0], p[2], CANOPY_REACH_M + 1) : [];
                const hold = canopyAt(points, p[0], p[1], p[2], yaw, Math.max(1, range.reach + 0.5));
                this.canopy = hold;
                this.rangeRest = hold ? -1 : c.hop.b;
                if (hold) {
                    const f = canopyFrame(hold);
                    p = [f.x, f.y, f.z];
                }
                clip = "idle";
            }
        } else {
            // (Holding on at a node: still, till Space crosses on; pushing with no crossing there lets it climb down.)
            const n = this.rangeRest;
            const dip = range.style === "swing" ? range.reach : 0;
            p = [range.x[n], range.y[n] - dip, range.z[n]];
            clip = range.style === "swing" ? "hang" : "idle";
            if (input.amount > 0.05 && !input.jump) {
                const points = this.o.canopy ? this.o.canopy(p[0], p[2], CANOPY_REACH_M + 1) : [];
                const hold = canopyAt(points, p[0], p[1], p[2], yaw, Math.max(1.5, range.reach + 1));
                if (hold) {
                    this.rangeRest = -1;
                    this.canopy = hold;
                }
            }
        }
        const was = this.mover;
        const speed = Math.hypot(p[0] - was.x, p[1] - was.y, p[2] - was.z) / Math.max(dt, 1e-6);
        this.mover = {...was, x: p[0], y: p[1], z: p[2], yaw, speed, mode: "climb", clip, blocked: null};
        // (The wire's check, as on the ground: the validator knows the same crossings from the same range.)
        if (now - this.lastCheck >= POSE_PERIOD_MS) {
            this.lastCheck = now;
            this.seq = (this.seq + 1) & 0xffff || 1;
            const verdict = validatePose(this.motion, {...this.mover, seq: this.seq, t: now, flags: 0}, now, this.ctx());
            if (verdict.kind === "reject") {
                this.corrections++;
                this.log(`[ark practice] refused (${verdict.reason})`);
            }
        }
        const cell = this.terrain.cell(p[0], p[2]);
        const suit = suitability(this.a, this.home, cell);
        this.meters = stepMeters(this.meters, {kind: speed < 0.01 ? "idle" : drainKind("climb", "climb", speed, this.a), s: suit.s, dt, nowS: now / 1000});
        const moving = speed > 0.01;
        return {
            x: p[0],
            z: p[2],
            y: p[1],
            yaw,
            speed,
            mode: "climb",
            pitch: 0,
            moving,
            grounded: false,
            clips: c || b ? [clip] : behaviour ? behaviourClipsAt(behaviour.behaviour, (now - behaviour.since) / 1000) : null,
            behaviour: c || b ? null : behaviour?.behaviour.id ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: null,
            corrections: this.corrections,
            aloft: c?.hop.style === "glide",
            flight: null,
            clip,
            surface: null,
            ride: null
        };
    }

    /**
     * A step up in a tree (`canopy-walk.ts`); null when it got off (onto the ground, or it fell: the mover takes over, the
     * room's fall bringing it down under gravity).
     */
    private canopyFrameStep(input: ControlInput, dt: number, now: number, behaviour: {behaviour: KindBehaviour; since: number} | null): PracticeFrame | null {
        const was = this.canopy!;
        // (A bird on a branch takes off from it; a bat hanging under it lets go and flies when pushed: `bat-hang.ts`.)
        if ((input.takeoff || (hangsWhereItLands(this.o.animal.slug, this.a.canFly) && input.amount > 0.2 && !behaviour)) && this.a.canFly) {
            this.canopy = null;
            this.mover = {...startMover({x: was.x, y: was.y + 0.02, z: was.z, yaw: Math.atan2(was.tx, was.tz), mode: "air"}, this.ctx()), clip: "takeoff", vy: 1.5, switchUntil: now / 1000};
            this.motion = newMotion(this.mover, now);
            this.lastCheck = now;
            this.log("[ark practice] takes off from the branch");
            return null;
        }
        // (PC-FEEL, owner 12-03: back or Down in the crown: over to its trunk and down it, as live.)
        if (!behaviour && !this.o.kept && this.descent.fromWood({...this.mover, x: was.x, y: was.y, z: was.z, yaw: Math.atan2(was.tx, was.tz)}, input, dt, this.descentGround(), this.bodyR(), was.under || was.on.blade ? null : was.on)) {
            this.canopy = null;
            this.mover = {...this.mover, x: was.x, y: was.y, z: was.z, yaw: Math.atan2(was.tx, was.tz), mode: "climb", speed: 0};
            // (The wire's record starts here, as a crossing's: the walk on its drawn places is not sent pose by pose.)
            this.motion = newMotion(this.mover, now);
            this.lastCheck = now;
            this.log("[ark practice] down the trunk");
            return null;
        }
        const pace = Math.max(input.run ? Math.max(this.a.run, this.a.walk) : this.a.walk, 0.02);
        const points = this.o.canopy ? this.o.canopy(was.x, was.z, CANOPY_REACH_M + 0.5) : [];
        // (A bug lets go at a branch's end, as the owner asked for bugs, 2026-11-30; a bigger climber holds on there.)
        const res = canopyStep(points, was, input, pace, dt, (x, z) => this.terrain.height(x, z), this.a.D >= CANOPY_HOLD_ENDS_D);
        // (PC-FEEL item 4: pushed on past the wood's end, or held a moment where the wood goes no further that way: it
        // crosses to the next tree the way it is pushed, as its kind does (a gibbon swings, a monkey leaps, a squirrel
        // runs and jumps, a glider glides). No Space needed; no crossing that way, it climbs off as before.)
        const pushed = input.amount > 0.5 && !input.jump && !behaviour;
        const stalled = res.hold ? Math.hypot(res.hold.x - was.x, res.hold.z - was.z) < pace * dt * 0.25 : true;
        this.canopyPushed = pushed && stalled ? this.canopyPushed + dt : 0;
        if (pushed && this.o.range && (!res.hold || this.canopyPushed > 0.35)) {
            this.canopyPushed = 0;
            this.startCrossing(input, now);
            if (this.crossing || this.branch) return this.crossFrameStep(input, dt, now);
        }
        if (res.note) this.log(`[ark practice] ${res.note}`);
        if (!res.hold) {
            const off = res.off ?? {x: was.x, y: was.y, z: was.z, fall: true};
            this.canopy = null;
            this.fallV = 0;
            this.mover = startMover({x: off.x, y: off.y, z: off.z, yaw: Math.atan2(was.tx, was.tz), mode: "ground"}, this.ctx());
            this.motion = newMotion(this.mover, now);
            this.lastCheck = now;
            return null;
        }
        this.canopy = res.hold;
        const f = canopyFrame(res.hold);
        const speed = Math.hypot(f.x - was.x, f.y - was.y, f.z - was.z) / Math.max(dt, 1e-6);
        const yaw = Math.atan2(f.tx, f.tz);
        this.mover = {...this.mover, x: f.x, y: f.y, z: f.z, yaw, speed, mode: "climb", blocked: null};
        const cell = this.terrain.cell(f.x, f.z);
        const suit = suitability(this.a, this.home, cell);
        this.meters = stepMeters(this.meters, {kind: speed < 0.01 ? "idle" : drainKind("climb", "climb", speed, this.a), s: suit.s, dt, nowS: now / 1000});
        const moving = speed > 0.01;
        return {
            x: f.x,
            z: f.z,
            y: f.y,
            yaw,
            speed,
            mode: "climb",
            pitch: 0,
            moving,
            grounded: false,
            clips: behaviour ? behaviourClipsAt(behaviour.behaviour, (now - behaviour.since) / 1000) : null,
            behaviour: behaviour?.behaviour.id ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: null,
            corrections: this.corrections,
            aloft: false,
            flight: null,
            clip: moving ? "walk" : "idle",
            surface: f,
            ride: null
        };
    }

    /** The terrain as the crown descent reads it (`crown-descent.ts`). */
    private descentGround() {
        const t = this.terrain;
        return {height: (x: number, z: number) => t.height(x, z), cell: (x: number, z: number) => t.cell(x, z), solids: t.solids ?? null, floor: (x: number, z: number, y: number) => standingCell(t, x, z, "ground", y).ground};
    }

    private bodyR(): number {
        return Math.max(0.02, Math.min(bodyRadius(this.o.animal.slug, this.a.D), 1.5));
    }

    /** Its pace up in a tree: its climbing pace, no faster than it walks. */
    private climbPace(): number {
        return Math.max(Math.min(this.a.walk, this.a.climb > 0 ? this.a.climb : this.a.walk), 0.02);
    }

    /** The surfaces a clinger goes onto: the colliders, the ground, the drawn tops. */
    private clingSurfaces() {
        return {colliders: this.o.colliders!, ground: (x: number, z: number) => this.terrain.height(x, z), topAt: this.o.climbTop ?? null};
    }

    /** On the ground, walking into a climbable thing's side (a clinger): onto its face. */
    private startCling(input: ControlInput): boolean {
        const set = this.o.colliders;
        const m = this.mover;
        if (!this.clinger || !set || m.mode !== "ground") return false;
        const r = Math.max(0.02, Math.min(bodyRadius(this.o.animal.slug, this.a.D), 1.5));
        const c = clingTarget(set, m.x, m.z, r, input, this.terrain.height(m.x, m.z));
        if (!c) return false;
        this.cling = clingStart(this.clingSurfaces(), c, m.x, m.z);
        this.log(`[ark practice] onto ${c.id}'s face`);
        return true;
    }

    /**
     * A step on the face or the top (`cling.ts`); null when it got off onto the ground (the mover takes over there, its
     * pose check starting afresh from where it stepped off).
     */
    private clingFrameStep(input: ControlInput, dt: number, now: number, behaviour: {behaviour: KindBehaviour; since: number} | null): PracticeFrame | null {
        // (Clinging, as quick as on the floor: its walk, its run at full tilt. The core's climb pace is a trunk climber's.)
        const pace = Math.max(input.run ? Math.max(this.a.run, this.a.walk) : this.a.walk, 0.02);
        const res = clingStep(this.clingSurfaces(), this.cling!, input, pace, dt);
        if (!res.cling) {
            const off = res.off ?? {x: this.mover.x, z: this.mover.z, y: this.terrain.height(this.mover.x, this.mover.z)};
            const yaw = this.cling ? Math.atan2(this.cling.nx, this.cling.nz) : this.mover.yaw;
            this.cling = null;
            this.mover = startMover({x: off.x, y: off.y, z: off.z, yaw, mode: "ground"}, this.ctx());
            this.motion = newMotion(this.mover, now);
            this.lastCheck = now;
            this.log("[ark practice] off onto the ground");
            return null;
        }
        const was = this.cling!;
        this.cling = res.cling;
        const f = clingFrame(res.cling);
        const moved = Math.hypot(f.x - was.x, f.y - was.y, f.z - was.z);
        const speed = moved / Math.max(dt, 1e-6);
        // Its yaw: on a face, into it (the chase camera stands out from the wall); on a top, its heading.
        const yaw = res.cling.on === "face" ? Math.atan2(-res.cling.nx, -res.cling.nz) : Math.atan2(f.tx, f.tz);
        // The mover keeps up (its position, for the meters, the cell, and stepping off).
        this.mover = {...this.mover, x: f.x, y: f.y, z: f.z, yaw, speed, mode: "climb", blocked: null};
        const cell = this.terrain.cell(f.x, f.z);
        const suit = suitability(this.a, this.home, cell);
        this.meters = stepMeters(this.meters, {kind: speed < 0.02 ? "idle" : drainKind("climb", "climb", speed, this.a), s: suit.s, dt, nowS: now / 1000});
        return {
            x: f.x,
            z: f.z,
            y: f.y,
            yaw,
            speed,
            mode: "climb",
            pitch: 0,
            moving: speed > 0.02,
            grounded: false,
            clips: behaviour ? behaviourClipsAt(behaviour.behaviour, (now - behaviour.since) / 1000) : null,
            behaviour: behaviour?.behaviour.id ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: null,
            corrections: this.corrections,
            aloft: false,
            flight: null,
            clip: speed > 0.02 ? "climb" : "idle",
            surface: f,
            ride: null
        };
    }

    /**
     * The trap guard (the owner, 2026-12-01, steering a pine marten down a mountain: "it prevented me from going
     * anywhere with the pine marten except turning"). Pushed on for 0.8 s with the animal held in place, either it is in
     * climbing mode with nothing to climb (forward there is "up", the trunk's top the ground, and only pulling back got it
     * out), or it stands where its own rules no longer allow it (a cell it may not be on, or inside a collider), so that
     * every step out is refused too. The first goes back on its feet; the second may step on, out of it. Each is logged.
     */
    private unstick(from: MoverState, next: MoverState, input: ControlInput, dt: number): MoverState {
        const pushing = input.amount > 0.3 && Math.hypot(next.x - from.x, next.z - from.z) < 1e-4 && next.mode !== "air" && next.mode !== "swim";
        this.stuckFor = pushing ? this.stuckFor + dt : 0;
        if (this.stuckFor < 0.8) return next;
        this.stuckFor = 0;
        // (Where it stands as the core has it, `standingCell`: a rock's top, the dry edge of a wet cell.)
        const {cell, ground} = standingCell(this.terrain, from.x, from.z, next.mode === "climb" ? "ground" : next.mode, from.y);
        if (next.mode === "climb" && cell && (!(cell.flags & CELL.CLIMB) || cell.climbTop <= 0.3)) {
            this.log(`[ark practice] unstuck: climbing with nothing to climb (y ${from.y.toFixed(2)} over ground ${ground.toFixed(2)}); back on its feet`);
            return {...next, mode: "ground", y: ground, clip: "idle", speed: 0, blocked: null};
        }
        if (next.mode !== "ground" && next.mode !== "wade") return next;
        // (On a town roof: held at its edge, left there; it flies off or takes off.)
        // (On a rock's top, `standingCell`: its own floor, not a collider it is inside; held at its edge, left there.)
        const standing = next.mode === "ground" ? standingCell(this.terrain, from.x, from.z, "ground", from.y).cell : null;
        if (standing?.onRoof || standing?.onRock) return next;
        const here = cellAllows(this.a, this.facts, next.mode, cell, from.y, ground);
        const inside = this.o.colliders ? this.o.colliders.blocked(from.x, from.z, 0.02) : false;
        if (here.ok && !inside) {
            this.log(`[ark practice] held by "${next.blocked ?? "nothing"}" on an allowed cell (flags ${cell?.flags ?? "none"}, y ${from.y.toFixed(2)} ground ${ground.toFixed(2)}): left as it is`);
            return next;
        }
        // (Out of a place it may not be: a short step the way it is pushed, onto the ground there.)
        const len = Math.hypot(input.dirX, input.dirZ) || 1;
        const x = from.x + (input.dirX / len) * 0.5;
        const z = from.z + (input.dirZ / len) * 0.5;
        this.log(`[ark practice] unstuck: ${inside ? "inside a collider" : `on a cell it may not be on (${here.ok ? "" : here.reason})`}; stepped out`);
        return {...next, x, z, y: this.terrain.height(x, z), mode: "ground", speed: 0, blocked: null};
    }

    /** The colliders without the lips a leap out of the water scrambles up (`solid`): kept for the last one asked. */
    private lips: {of: ColliderSet; top: number; set: ColliderSet} | null = null;
    private lipless(of: ColliderSet, top: number): ColliderSet {
        if (this.lips && this.lips.of === of && Math.abs(this.lips.top - top) < 1e-6) return this.lips.set;
        const kept = of.list.filter((c) => !(standsOnTop(this.terrain, c) && !c.soft && c.y1 <= top)) as Collider[];
        const set = kept.length < of.list.length ? new ColliderSet(kept, `${of.version}:lips:${top.toFixed(3)}`, [...of.gates]) : of;
        this.lips = {of, top, set};
        return set;
    }

    /**
     * On the ground or wading: never into a solid thing. The body swept along the step stops where it would touch, and
     * slides along it (the step's part along each axis that is clear), as the scene's walkers do. In the air or climbing
     * (a trunk, a wall, a leaf): the core's own. Starting inside one (drawn there before steering): it may walk out.
     */
    /** A collider set without one of its colliders (a roof's building under it), made once a set and a collider. */
    private readonly withouts = new Map<string, ColliderSet>();
    private withoutCollider(set: ColliderSet, c: Collider): ColliderSet {
        const key = `${set.version}:on:${c.id}`;
        let hit = this.withouts.get(key);
        if (!hit) {
            if (this.withouts.size > 32) this.withouts.clear();
            hit = new ColliderSet(set.list.filter((o) => o !== c) as Collider[], key, [...set.gates]);
            this.withouts.set(key, hit);
        }
        return hit;
    }

    private solid(from: MoverState, next: MoverState): MoverState {
        // (Still up on what it started on: that one is its floor, not a wall; once down off it, solid again: `standingOn`.)
        const up = this.top && from.y > this.o.terrain.height(from.x, from.z) + 0.15 && colliderDistance(this.top.under, from.x, from.z) < 0.5;
        const air = next.mode === "air";
        const base0 = up ? this.top!.without : !air && this.climbSet ? this.climbSet : this.o.colliders;
        // (Out of the water in a leap: a rock's, a log's or a pool rim's top within it is a lip it scrambles up, not a wall
        // in its arc, as the core has it: `rules.ts` arcVerdict's `scramble`.)
        const lipped = base0 && next.leaping && typeof next.scramble === "number" ? this.lipless(base0, next.scramble) : base0;
        if (!lipped || (next.mode !== "ground" && next.mode !== "wade" && !air)) return next;
        if (next.x === from.x && next.z === from.z && next.yaw === from.yaw) return next;
        // (On a town roof, as in the air: the building under it is its floor, not a wall: `standingCell`.)
        // (And on a rock's top: what it stands on is under its feet, `standingCell`.)
        const onTop = next.mode === "ground" ? standingCell(this.terrain, next.x, next.z, "ground", next.y).cell : null;
        // (PC-FEEL, the owner 12-05: a jackdaw down on a block of flats' flat roof could neither walk nor turn, "it thinks
        // there's a wall". The collider of a building is its box up to its plan's top, the parapet's; the drawn flat roof
        // inside it is 0.44 m under that (flats-1: roof 12.21 m, box 12.65 m; the 15 blocks of flats, the 3 towers), so a body
        // standing on it was inside its own building at every step and turn. On a roof, its building is under its feet:
        // left out (`roofBuilding`), as the one it started on is; live reads the drawn roof's top there, `roofedTops`.)
        const roofUnder = onTop?.onRoof ? roofBuilding(lipped, next.x, next.z, next.y) : null;
        const set = roofUnder ? this.withoutCollider(lipped, roofUnder) : lipped;
        // (The owner, 2026-12-01: a leopard tortoise turned its back end into a house wall, a lemur walked half into a
        // fallen log, and neither could go on. The body is its capsule (`bodies.ts`), checked at its head end, middle and
        // tail end, for a turn as for a step; one circle round its middle let both ends through.)
        const shape = bodyShape(this.o.animal.slug, this.a.D);
        const r = Math.max(0.02, Math.min(shape.radius, 1.5));
        const half = Math.min(shape.half, 3);
        const points = (s: {x: number; z: number; yaw: number}) => [-1, 0, 1].map((k) => ({x: s.x + Math.sin(s.yaw) * half * k, z: s.z + Math.cos(s.yaw) * half * k}));
        // In the air, and in a jump's arc, only what its height span reaches into counts (over a garden wall or a fallen
        // log, not through it: the owner, 2026-12-01, flew through back-yard walls, and a chimpanzee's jump stopped dead
        // in the air at a log it was clearing).
        const aloft = air || Boolean(next.leaping) || Boolean(onTop?.onRoof || onTop?.onRock);
        // (A jump tucks its legs over what it clears: the lower third of its height may pass over the top.)
        const base = aloft ? next.y + (next.leaping && !air ? shape.height / 3 : 0) : -Infinity;
        const height = aloft ? Math.max(shape.height, 0.05) : Infinity;
        // (Its height span where it meets a drawn trunk, leaning and tapering: `colliderDistance`; on its feet, its feet to its top.)
        const span = aloft ? {lo: base, hi: base + height} : {lo: next.y, hi: next.y + Math.max(shape.height, 0.05)};
        // How far each end and its middle are into something (m): a disc of radius r overlaps what is nearer than r.
        // (The owner, 2026-12-01, again: a dog's tail end 1-2 cm into a hedge or a plinth, counted as "not inside" when
        // depth was read as a negative clearance, could then do nothing: the sweep of a point already touching is 0.)
        const SLACK = 0.01;
        // (The cars near it now, with the fixed things: `movers`.)
        // (And the other animals as drawn now, their capsules: the owner, 2026-12-02, "bird through elephant".)
        const moving = [...(this.o.movers?.(next.x, next.z, half + r + 8) ?? []), ...(this.o.bodies?.(next.x, next.z, half + r + 4) ?? []).map(bodyCollider)];
        const cars = moving.length ? new ColliderSet(moving, "movers") : null;
        const clearance = (x: number, z: number) => Math.min(set.clearance(x, z, r, r + 1, base, height, span), cars ? cars.clearance(x, z, r, r + 1, base, height) : Infinity);
        const overlap = (p: {x: number; z: number}) => Math.max(0, r - SLACK - clearance(p.x, p.z));
        const clearPath = (a: {x: number; z: number}, b: {x: number; z: number}) => {
            if (!aloft) return set.sweep(a.x, a.z, b.x, b.z, r, SLACK, span) >= 1 && (!cars || cars.sweep(a.x, a.z, b.x, b.z, r, SLACK) >= 1);
            const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / Math.max(r * 0.5, 0.02)));
            for (let i = 1; i <= n; i++) if (overlap({x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n}) > 0) return false;
            return true;
        };
        const was = points(from);
        const wasIn = was.map(overlap);
        const wasTotal = wasIn.reduce((sum, d) => sum + d, 0);
        const fits = (s: {x: number; z: number; yaw: number}) => {
            // A part in the open may not touch anything on the way; the parts already touching may go anywhere that
            // takes them, together, no deeper (so it always turns or walks its way out, even from inside a hedge).
            const now = points(s);
            let total = 0;
            for (let i = 0; i < 3; i++) {
                if (wasIn[i] > 0) total += overlap(now[i]);
                else if (!clearPath(was[i], now[i])) return false;
            }
            return total <= wasTotal + 1e-4;
        };
        const ground = (x: number, z: number) => (next.mode === "ground" ? this.terrain.height(x, z) + (next.y - this.terrain.height(next.x, next.z)) : next.y);
        if (fits(next)) return next;
        // Slide: the larger clear part of the step along x or z (with its turn), then the turn alone, then the step alone.
        const moved = Math.hypot(next.x - from.x, next.z - from.z);
        const byX = {x: next.x, z: from.z, yaw: next.yaw};
        const byZ = {x: from.x, z: next.z, yaw: next.yaw};
        const slides = Math.abs(next.x - from.x) >= Math.abs(next.z - from.z) ? [byX, byZ] : [byZ, byX];
        for (const slide of slides) {
            if ((slide.x === from.x && slide.z === from.z) || !fits(slide)) continue;
            const kept = Math.hypot(slide.x - from.x, slide.z - from.z) / Math.max(moved, 1e-6);
            return {...next, ...slide, y: ground(slide.x, slide.z), speed: next.speed * kept};
        }
        if (next.yaw !== from.yaw) {
            // The turn on the spot, then about its head end, then about its tail end (nose in a corner or a flower bed
            // too narrow for it: its back end swings round and it walks out, as a dog backs and turns; the owner,
            // 2026-12-01: "the dog is still getting stuck after going into a wall").
            const turns = [
                {x: from.x, z: from.z, yaw: next.yaw},
                {x: was[2].x - Math.sin(next.yaw) * half, z: was[2].z - Math.cos(next.yaw) * half, yaw: next.yaw},
                {x: was[0].x + Math.sin(next.yaw) * half, z: was[0].z + Math.cos(next.yaw) * half, yaw: next.yaw},
            ];
            for (const turn of turns) if (fits(turn)) return {...next, ...turn, y: turn.x === from.x && turn.z === from.z ? from.y : ground(turn.x, turn.z), speed: 0, blocked: "terrain"};
            // No room to turn (a passage narrower than it is long), steered behind it: it backs out slowly, still facing.
            const behind = Math.abs(Math.atan2(Math.sin(next.yaw - from.yaw), Math.cos(next.yaw - from.yaw))) > Math.PI / 2;
            const back = {x: from.x - Math.sin(from.yaw) * 0.012, z: from.z - Math.cos(from.yaw) * 0.012, yaw: from.yaw};
            if (behind && fits(back)) return {...next, ...back, y: ground(back.x, back.z), speed: 0, blocked: "terrain"};
        }
        if (moved > 0 && fits({x: next.x, z: next.z, yaw: from.yaw})) return {...next, yaw: from.yaw};
        return {...next, x: from.x, z: from.z, y: from.y, yaw: from.yaw, speed: 0, blocked: "terrain"};
    }

    /**
     * The behaviour playing now: it ends on its own, or when the player steers. (PC-FEEL item 1: a key held when it was
     * pressed does not end it; it stops to do it, as an animal does, and walks on after. A new push or a jump ends it.)
     */
    private behaviourAt(now: number, input: ControlInput) {
        const pushing = input.amount > 0.1;
        // (Its meal: after the catch moment, eating till the engine's feed is over or it is steered away.)
        const meal = this.meal;
        if (meal && meal.started === null && meal.ready && !this.active && now >= meal.from) {
            meal.started = now;
            if (this.feedShow) {
                // (A raptor mantles over it first, then tears at it with its bill, head down, pulling up. Taken up again,
                // what is left of it.)
                const rest = mealRest(meal);
                const cloak = meal.mantle ? this.mantleFeed : null;
                const mantle = !cloak && meal.mantle && this.mantleShow && rest > MANTLE_S * 2 ? this.mantleShow.steps.map((st) => ({...st, seconds: MANTLE_S})) : [];
                const steps = cloak ? cloak.steps.map((st) => ({...st, seconds: rest})) : [...mantle, ...this.feedShow.steps.map((st) => ({...st, seconds: rest - mantle.length * MANTLE_S}))];
                this.active = {behaviour: {...this.feedShow, steps, clips: Array.from(new Set(steps.flatMap((st) => st.clips))), seconds: rest}, since: now, held: pushing};
            }
        }
        const active = this.active;
        this.pushed = pushing;
        if (meal && meal.started !== null && (!active || active.behaviour.id !== "feed" || now - meal.started >= mealRest(meal) * 1000)) this.endMeal(now);
        if (!active) return null;
        if (!pushing) active.held = false;
        const age = (now - active.since) / 1000;
        if (age >= active.behaviour.seconds || (((pushing && !active.held) || input.jump || input.takeoff) && age > 0.3)) {
            this.active = null;
            if (this.meal?.started != null) this.endMeal(now);
            return null;
        }
        return active;
    }

    /**
     * Catch coherence: the meal on its practice catch, the engine's feed (`meals.ts` mealPlan: its seconds of eating) from
     * the page, which lays the carcass down. It eats once the catch moment is over; any new push or a jump ends it.
     */
    eatCatch(preyId: string, seconds: number, now: number, feed: {x: number; z: number; yaw: number} | null = null, o: {mantle?: boolean; from?: number} = {}): void {
        if (!this.caught.has(preyId) || !(seconds > 0)) return;
        this.leftover = null;
        const after = this.active?.behaviour === this.catchShow ? (this.active!.since + this.catchShow!.seconds * 1000) : now;
        // (A flyer in the air comes down at it first, even with no spot given: where it is under it.)
        const down = feed ?? (this.mover.mode === "air" ? {x: this.mover.x, z: this.mover.z, yaw: this.mover.yaw} : null);
        this.meal = {preyId, seconds, from: Math.max(after, now), started: null, feed: down, ready: down === null, held: null, best: Infinity, bestAt: now, mantle: o.mantle === true, landed: null, base: Math.min(Math.max(o.from ?? 0, 0), 1)};
    }

    /** Its last strike by itself (ms): a miss waits `AUTO_STRIKE_COOLDOWN_MS` before the next. */
    private struckAt = -Infinity;
    /**
     * The owner, 12-05: "when in control of an animal and its prey is very near, it should automatically attack / snap /
     * try to catch it". A prey it eats and can reach (the scene's `practicePrey`: its food, in reach) within its kind's
     * strike (`strikeRange`): it strikes by itself, its hunt from the rush (the same catch as Hunt's), with "Strike!".
     * Not while it eats or has just eaten (`sated`), flies, or is steered away from it; a miss waits a few seconds.
     */
    private autoStrike(input: ControlInput, now: number): ControlInput {
        const prey = this.preyNow;
        const m = this.mover;
        if (!prey || this.hunt || this.raid || this.active || this.sated(now) || now - this.struckAt < AUTO_STRIKE_COOLDOWN_MS) return input;
        if (m.mode !== "ground" && m.mode !== "swim" && m.mode !== "paddle") return input;
        const at = this.preyAt?.(prey.id) ?? null;
        if (!at) return input;
        const dx = at.x - m.x;
        const dz = at.z - m.z;
        const d = Math.hypot(dx, dz);
        const intel = intelProfile(this.o.animal.slug);
        const length = Math.max(this.a.D, 0.03);
        const style = huntStyleOf(intel.hunt, {length, canFly: this.a.canFly, plan: intel.plan});
        const range = strikeRange(style, this.o.animal.slug, length);
        if (d > range || (at.up ?? 0) > this.a.height * STAND_REACH) return input;
        // (Steered away from it: not a strike.)
        if (input.amount > 0.3 && (input.dirX * dx + input.dirZ * dz) / (d || 1) < -0.2) return input;
        this.struckAt = now;
        this.startHunt(prey, now);
        // (Its reach is the strike's: off beyond it, it is a miss, not a chase.)
        this.hunt = {...this.hunt!, phase: "rush", rushAt: now / 1000, rushFrom: range, strike: true};
        this.huntLine = "Strike!";
        this.huntLineUntil = now + 1500;
        this.log(`[ark practice] strikes by itself at the ${prey.name}, ${d.toFixed(2)} m (practice: nothing is recorded)`);
        return input;
    }

    /** Its own kill, left part eaten (null: none, or eaten to the end). */
    leftover: PracticeLeftover | null = null;
    /** Since when (ms) it has stood without a push (the auto-eat's stillness); null: pushing now. */
    private stillSince: number | null = null;

    /**
     * The owner, 12-05: "when I walk near the catch, can it automatically start eating it". Back by its own kill (left
     * part eaten), within `AUTO_EAT_M` of where it eats and still for `AUTO_EAT_STILL_MS`, it eats on from where it left
     * off: no button, the line says so. Not once it has eaten it all; moving off ends it as any meal.
     */
    private autoEat(input: ControlInput, now: number): void {
        const left = this.leftover;
        const m = this.mover;
        if (input.amount > 0.1 || input.takeoff || input.jump) {
            this.stillSince = null;
            return;
        }
        this.stillSince ??= now;
        if (!left || this.hunt || this.raid || this.active || m.mode !== "ground" || left.share >= 0.98) return;
        const at = left.feed ?? null;
        if (!at || Math.hypot(at.x - m.x, at.z - m.z) > AUTO_EAT_M + this.a.D / 3) return;
        if (now - this.stillSince < AUTO_EAT_STILL_MS) return;
        this.eatCatch(left.preyId, left.seconds, now, at, {from: left.share});
        this.huntLine = "Eating";
        this.huntLineUntil = now + 2500;
        this.log(`[ark practice] eats on at its kill from ${Math.round(left.share * 100)}% (practice: nothing is recorded)`);
    }

    /**
     * Coordinator 70, 12-05: "move the HUNTER to the carcass". After the catch moment it walks up to where it eats (its
     * muzzle over the body's middle) and turns to face it; then it eats. A new push takes it off (no meal); a key still held
     * from the hunt does not.
     */
    private mealApproach(player: ControlInput, now: number, dt: number): ControlInput {
        const meal = this.meal!;
        const pushing = player.amount > 0.1 || player.takeoff;
        meal.held ??= pushing;
        if (!pushing) meal.held = false;
        if (pushing && !meal.held) {
            this.meal = null;
            return player;
        }
        const feed = meal.feed;
        const m = this.mover;
        // (The owner, 12-05: a buzzard's kill and "it just keeps on flying". A flyer comes down at its kill, gliding in to
        // it and landing (the mover's asked landing), then walks the rest; its stuck timer starts on the ground.)
        if (feed && m.mode === "air") {
            if (now - meal.from > MEAL_LAND_MS) {
                meal.ready = true;
                return NO_INPUT;
            }
            const ax = feed.x - m.x;
            const az = feed.z - m.z;
            const ad = Math.hypot(ax, az);
            return {...NO_INPUT, dirX: ad > 0.05 ? ax / ad : 0, dirZ: ad > 0.05 ? az / ad : 0, amount: ad > 0.3 ? Math.min(ad / 3, 1) : 0, land: true};
        }
        if (feed && m.mode === "ground" && meal.landed === null) {
            meal.landed = now;
            meal.best = Infinity;
            meal.bestAt = now;
        }
        if (!feed || m.mode !== "ground") {
            meal.ready = true;
            return NO_INPUT;
        }
        const dx = feed.x - m.x;
        const dz = feed.z - m.z;
        const d = Math.hypot(dx, dz);
        if (d < meal.best - 0.05) {
            meal.best = d;
            meal.bestAt = now;
        }
        // (Something in its way, or too long at it: it eats where it stands, and the page lays its kill at its mouth.)
        if (d > MEAL_STAND_M && (now - meal.bestAt > MEAL_STUCK_MS || now - (meal.landed ?? meal.from) > MEAL_APPROACH_MS)) {
            meal.ready = true;
            this.onMealStuck?.(meal.preyId);
            return NO_INPUT;
        }
        if (d > MEAL_STAND_M) return {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: d < 0.8 ? 0.3 : 0.6};
        // (There: it turns on the spot to face its kill, at its turning rate's pace, then eats.)
        const off = Math.atan2(Math.sin(feed.yaw - m.yaw), Math.cos(feed.yaw - m.yaw));
        const turn = Math.sign(off) * Math.min(Math.abs(off), MEAL_TURN_RAD_S * Math.min(dt, 0.1));
        this.mover = {...m, yaw: m.yaw + turn, speed: 0};
        if (Math.abs(off) < 0.12) meal.ready = true;
        return NO_INPUT;
    }

    /** How far through its meal it is (0…1), eating now; null: not eating. */
    get eating(): number | null {
        const meal = this.meal;
        if (!meal || meal.started === null) return null;
        return Math.min(Math.max((meal.base ?? 0) + (this.lastNow - meal.started) / (meal.seconds * 1000), 0), 1);
    }

    /** Eating its catch, walking up to it, or done eating it within `SATED_PROMPT_MS`. */
    sated(now: number): boolean {
        return this.meal !== null || now - this.mealEndedAt < SATED_PROMPT_MS;
    }

    private mealEndedAt = -Infinity;

    private endMeal(now: number): void {
        const meal = this.meal;
        if (!meal) return;
        this.meal = null;
        this.mealEndedAt = now;
        const share = meal.started === null ? (meal.base ?? 0) : Math.min((meal.base ?? 0) + (now - meal.started) / (meal.seconds * 1000), 1);
        this.ateShare = Math.max(this.ateShare, share);
        // (Left part eaten: walked back to, it eats on, `autoEat`.)
        this.leftover = share < 0.98 ? {preyId: meal.preyId, seconds: meal.seconds, feed: meal.feed, share} : null;
        this.log(`[ark practice] ate ${Math.round(share * 100)}% of its catch (practice: nothing is recorded)`);
    }
}

/**
 * The terrain with each wet cell's surface the water's own level at the point asked (a river's slope, not a stair of
 * metre cells). Everything else as the terrain has it.
 */
function smoothWater(terrain: Terrain, level: (x: number, z: number) => number): Terrain {
    const out = Object.create(terrain) as Terrain;
    out.cell = (x: number, z: number) => {
        const cell = terrain.cell(x, z);
        if (!cell || !(cell.depth > 0)) return cell;
        const at = level(x, z);
        return Number.isFinite(at) && at > cell.height ? {...cell, surface: at} : cell;
    };
    return out;
}

/**
 * PC-FEEL (coordinator, 2026-12-02): in practice, Hunt for every kind whose own data has it hunt (an ambush, a strike, a
 * stalk: a toad, a frog, a lizard, a shrew, an insect-eating bird), not only the server's list (`huntsOf`: hunt acts and
 * food links), which stays as it is till live hunting stage 2. Its prey is still only what it eats (canEat). Hunt goes
 * before Court; at most `BUTTONS_MOST` buttons, the last behaviour making room.
 */
export function withPracticeHunt(slug: string, buttons: readonly KindButton[]): KindButton[] {
    if (buttons.some((b) => b.kind === "hunt")) return [...buttons];
    // (It eats animals (its food links: `canEat`'s groups and species), and does not only strain or scavenge them.)
    const p = intelProfile(slug);
    const onlyNot = p.hunt.length > 0 && p.hunt.every((h) => h === "filter" || h === "scavenge");
    if (onlyNot || (p.eats.size === 0 && p.eatsSpecies.size === 0 && !p.hunt.some((h) => h !== "filter" && h !== "scavenge"))) return [...buttons];
    const court = buttons.filter((b) => b.kind === "court");
    const rest = buttons.filter((b) => b.kind !== "court").slice(0, BUTTONS_MOST - 1 - court.length);
    return [...rest, {kind: "hunt"}, ...court];
}
