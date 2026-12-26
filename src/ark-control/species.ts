/**
 * What a species can do under control, and how fast (design §4.1, §4.3, §4.7), from the data the scene already ships:
 * the behaviour profiles (`behaviours.json`: move, moves, the rig clips' own paces, altitude band), the catalogue's stats
 * and lengths (`species-stats.json`, `stats.ts` arkBody: the drawn length D), the depth bands (`depth-bands.json`), the
 * intelligence profiles (`intelligence.json`: hunters, senses, the rig's body plan) and the map's body classes
 * (`map/body.json`).
 *
 * The speed caps are the scene's own paces for the same body (lane PC-LIVE-TERRAIN), so a controlled animal can do what
 * the scene shows its kind doing and no more:
 * - walk and run: its walk and run clips' own paces (`walkPace`, `runPace`: the clips' ground_speed over their duty),
 *   within the pace cap the scene plays them at (`behaviour-profile.ts` PACE_CAP 1.3);
 * - sprint: L1's top running speed for its size, body plan and speed stat (`locomotion/flee.ts` sprintPace: Hirt et al.
 *   2017), the pace the scene's chases run at (`index.ts` setChasePaces), never under its run; no flat 8 m/s cap;
 * - swim: L2's burst for its swimming style (`locomotion/swim.ts` swimPaces), else the scene's provisional chase burst
 *   for its size (`acts.ts` chasePace, as the scene wires it); its cruise is the schedule's own pace (`swimSpeedOf`);
 * - fly: L2's flight paces for its size and style (`locomotion/flight.ts` flightPaces through flightSpec, the schedule's
 *   continuous flapper where a species has no style, as `behaviour-schedule.ts` airPaces): the cap its burst, the cruise
 *   its cruise; a raptor's or seabird's dive the chase's stoop (`flightSpec(slug, L, plan).dive`, else its provisional);
 * - climb: its measured climbing speed where one was found (`climb-speeds.json`, cited), else the schedule's climbing
 *   legs, 0.6 of its walking pace (a creeper's walk is its own creep);
 * - the bursts' stamina: one 3 s bucket that refills a second every five (the scene's chased prey tires after 3.5 s,
 *   docs/ark/chases.md), paid for every burst over the cruise the scene shows a species keeping (review finding 2): a
 *   sprint over its run, a flight over L2's cruise, a swim over its schedule's swimming pace (`rules.ts` burstBand);
 *   and L1's time to reach top speed (`accelTime`).
 *
 * Per individual (review finding 10): an animal's stored length (`voyage_animals.length_m`) and stats size it as the
 * scene sizes it (`stats.ts` arkBody, arkStats), so its caps are its own body's; a slug alone is the species' table
 * length. (The scene also scales a drawn body by its sex, `behaviour-recipes.ts` sexLook, from the recorded sex the
 * page's read carries; the server has no such record here, so the caps leave that factor out on both sides.)
 *
 * Its body for the solids (`solids.ts`): the scene's own shape at that length (`collide/bodies.ts` bodyShape), its half
 * width as a disc's radius and its height.
 *
 * The same numbers on the server (the validator's caps) and the page (the controller's own caps and its prediction).
 */

import {burstEndurance, burstFlyer} from "@/ark-scene/burst-flyers";
import climbSpeeds from "@/ark-control/climb-speeds.json";
import {catReachOf, CLAMBER_LENGTHS_A_SECOND} from "@/ark-control/cat-reach";
import paddleReaches from "@/ark-control/paddle-reach.json";
import topSpeeds from "@/ark-control/top-speeds.json";
import runCovers from "@/ark-control/run-covers.json";
import {gaitHzMax} from "@/ark-scene/gait-cadence";
import swimSpeeds from "@/ark-control/swim-speeds.json";
import {arthropodGroup, arthropodPace, behaviourProfile, measuredPace, snakePace, bodyLengthsPerSecond, runFactor, swimSpeedOf, PACE_CAP, type ArkBehaviourProfile, type ArkMove, type ArkWaterKind} from "@/ark-scene/behaviour-profile";
/** (PC-FEEL: an arthropod's measured walk and run, `behaviour-profile.ts`: the steered and the wild paces share it.) */
export {arthropodPace, snakePace};
import {arkBody, arkStats, type ArkStatsSource} from "@/ark-scene/stats";
import {bodyShape} from "@/ark-scene/collide/bodies";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {floatLine, floatsOnSurface, speciesDepth, type DepthBand, type WaterKind} from "@/ark-scene/sea-depth";
import {wadeDepth as drawnWadeDepth} from "@/ark-scene/grounding/contact";
import {accelTime, sprintPace} from "@/ark-scene/locomotion/flee";
import {macropodBodyLength, macropodGait, macropodPaces} from "@/ark-scene/locomotion/macropod";
import {tobogganer} from "@/ark-scene/locomotion/toboggan";
import {hurriesAtWalk} from "@/ark-scene/locomotion/sidewind";
import {frogSwims} from "@/ark-scene/locomotion/frog-swim";
import {ledgeJumper} from "@/ark-control/ledge-kinds";
import {flightSpec, flightSpecOf, type FlightSpec} from "@/ark-scene/locomotion/flight";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {canHover} from "@/ark-scene/hunt-flight";
import {airTurnRateOf, insectPathOf, type InsectPath} from "@/ark-scene/locomotion/insect-paths";
import {SWIM, swimPaces} from "@/ark-scene/locomotion/swim";
import {dolphinLeapOf, wingSwimOf, type Porpoise} from "@/ark-scene/locomotion/wing-swim";
import bodyTable from "@/ark-scene/map/body.json";
import {isSeahorse, seahorsePaces, type SeahorsePaces} from "@/ark-control/seahorse";
import type {ArkZone} from "@/ark-scene/types";

/** The map's body classes: bird, bat, mammal, reptile, amphibian, fish, invertebrate; `?` unknown. */
export type BodyClass = "b" | "t" | "m" | "r" | "a" | "f" | "i" | "?";

const BODY = new Map<string, BodyClass>();
for (const [key, list] of Object.entries(bodyTable as Record<string, unknown>)) {
    if (key.length !== 1 || !Array.isArray(list)) continue;
    for (const slug of list) if (typeof slug === "string") BODY.set(slug, key as BodyClass);
}

export function bodyClassOf(slug: string): BodyClass {
    return BODY.get(slug) ?? "?";
}

/** A sprint burst (s), and the token bucket's refill (1 s of sprint per 5 s). */
export const SPRINT_BURST_S = 3;
export const SPRINT_REFILL_PER_S = 1 / 5;
/**
 * The mover stops a burst with this much left (s): enough to brake from its top to its cruise (`movement.ts` brakes in
 * at most `ACCEL_TIME_S`), so it never spends more than it has and the validator's bucket never runs dry first.
 */
export const BURST_RESERVE_S = 0.3;
/** At least this long to reach the cap from a standstill (s): the shared floor (each body's own is `Abilities.accel`). */
export const ACCEL_TIME_S = 0.3;
/** Non-swimming quadruped mammals may paddle this far across deep water per crossing (m). */
export const PADDLE_LIMIT_M = 15;
/** Burrowing depth (m). */
export const BURROW_DEPTH_M = 1.5;
/** Flight ceilings by cruise band (design §4.4): max(3 × cruise, 6 m), absolute 60 m. */
const CRUISE: Record<"low" | "mid" | "high", number> = {low: 1.6, mid: 6, high: 14};
export const FLIGHT_ABSOLUTE_CAP = 60;
/** The scene's walk slope limits (`behaviour-nav.ts`). */
export const MAX_SLOPE = 0.9;
export const MOUNTAIN_SLOPE = 2.4;
/** A clinger walks up any drawn face short of sheer (rise over run: 85 degrees); a climber scrambles up 56 degrees. */
export const CLING_SLOPE = 11.4;
export const CLIMBER_SLOPE = 1.5;

const OWL = /(?:^|-)owl(?:et)?(?:-|$)/;
const SEABIRD = /(?:^|-)(?:gull|tern|gannet|booby|pelican|puffin|cormorant|shag|shearwater|petrel|albatross|frigatebird|skua|osprey|fish-eagle|kingfisher|noddy|tropicbird|murre|guillemot|razorbill|auk|prion|fulmar)(?:-|$)/;
/**
 * The seabirds that sit on the sea (PC-FEEL, coordinator 70 2026-12-05: "test duck, mallard, gull and pelican landing on
 * the sea"): webbed feet and waterproof plumage, at rest afloat between flights (Audubon, "Webbed Feet Are an
 * Evolutionary Hit": the gulls among the web-footed swimmers). Their records' moves leave swimming out, so a steered gull
 * could not land on the sea at all. Not a frigatebird (its feathers are not waterproof: it never lands on the water,
 * Audubon "Why frigatebirds can't float"), a tern, an osprey, a fish eagle, a kingfisher: they plunge and fly off.
 */
const SEA_RESTER = /(?:^|-)(?:gull|kittiwake|gannet|booby|puffin|shearwater|petrel|albatross|fulmar|prion|murre|guillemot|razorbill|auk|skua)(?:-|$)/;
const RAPTOR = /(?:^|-)(?:eagle|hawk|falcon|kestrel|kite|buzzard|harrier|osprey|goshawk|sparrowhawk|merlin|hobby|caracara|condor|vulture)(?:-|$)/;
/**
 * Digging along under the ground is for the true burrowers (design §4.1's list): the data's secondary `burrow` mostly
 * means "lives in a burrow" (a wallaby, a babirusa, the elephant's quirk), so under control it needs the primary move or
 * one of these (DECISIONS.md #63).
 */
const FOSSORIAL = /(?:^|-)(?:mole|mole-rat|wombat|armadillo|gopher|caecilian|worm-lizard|amphisbaena|blind-snake|aardvark|badger|prairie-dog|marmot|ground-squirrel|meerkat|jerboa|kangaroo-rat|tuco-tuco|pangolin|echidna|bilby|ferret|naked-mole-rat|sand-boa|skink)(?:-|$)/;
/** Species whose data lists a move they must not have under control (design §4.1, "data quirks"). */
const MOVE_QUIRKS: Record<string, ArkMove[]> = {"african-bush-elephant": ["burrow"]};
/** Measured top climbing speeds (m/s) with their sources (`climb-speeds.json`); the rest climb at `CLIMB_SHARE`. */
const CLIMB_SPEEDS = (climbSpeeds as unknown as {species: Record<string, [number, string]>}).species;
/** PC-FEEL: a swimmer's cruise under control from measurements, cited per row (`swim-speeds.json`); else the schedule's pace. */
const SWIM_SPEEDS = (swimSpeeds as unknown as {species: Record<string, [number, string]>}).species;
/** SURFACES 12-04 (resume8 item 0): the top running speeds the catalogue states (km/h), with its words (`top-speeds.json`). */
const TOP_SPEEDS = (topSpeeds as unknown as {species: Record<string, [number, string]>}).species;
/**
 * SURFACES 12-04 (owner: "increase the ostrich's speed; it should be relative to the stats we keep for each animal"):
 * its run, the pace it keeps up, is this share of its top speed by its speed stat: 0.45 at 0, 0.75 at 100 (an ostrich,
 * 88: 0.71 of its stated 70 km/h, the 50 km/h it is reported to keep up).
 */
export function cruiseShare(speedStat: number | null | undefined): number {
    const s = typeof speedStat === "number" && Number.isFinite(speedStat) ? Math.min(Math.max(speedStat, 0), 100) : 50;
    return 0.45 + 0.3 * (s / 100);
}
/** The most a run clip is played over its own pace and its feet still keep the ground (the scene's `runCovers`: 3.5 times). */
export const RUN_CLIP_MOST = 3.5;
/** Each kind's run and gallop clips as the scene plays them, [body lengths a second, seconds a cycle] (`run-covers.json`, generated). */
const RUN_COVERS = (runCovers as unknown as {species: Record<string, [[number, number] | null, [number, number] | null]>}).species;
/**
 * The fastest (m/s) its run or gallop clip carries a body `D` long (`metres` its true length) with its feet keeping the
 * ground, as the scene plays it (`index.ts` runCovers: by distance, at most 3.5 times the clip's pace and `gaitHzMax`
 * cycles a second); null for a kind with neither clip (its feet are drawn as they go).
 */
export function runCover(slug: string, D: number, metres: number | null | undefined): number | null {
    const row = RUN_COVERS[slug];
    if (!row) return null;
    const hz = gaitHzMax(metres);
    let best = 0;
    for (const clip of row) if (clip) best = Math.max(best, clip[0] * Math.min(RUN_CLIP_MOST, clip[1] * hz) * D);
    return best > 0 ? best : null;
}
/** PERF 12-04: how far a paddler swims across open water by measurement (m), cited per row (`paddle-reach.json`). */
const PADDLE_REACH = (paddleReaches as unknown as {species: Record<string, [number, string]>}).species;
/** Kinds that live on the water's surface, standing on it (Hu, Chan & Bush 2003, Nature 424:663), and how far they go over it (m). */
const SKATES: ReadonlySet<string> = new Set(["water-strider"]);
const SKATES_M = 1000;
/** Climbers the behaviour data has no climb move for, each with its source and a measured speed or null (the rule). */
const CLIMBS = (climbSpeeds as unknown as {climbs: Record<string, [number | null, string]>}).climbs;
/** The schedule's climbing legs go at this share of its walking pace (`behaviour-schedule.ts` surface legs). */
export const CLIMB_SHARE = 0.6;
/** Wading and digging along, est. (design §4.3): no scene data drives them. */
const WADE_SHARE = 0.5;
const BURROW_SHARE = 0.25;

export type FovClass = "hunter" | "owl" | "prey" | "insect";

export type Abilities = {
    slug: string;
    /** Drawn body length (m), the world's scale for this animal. */
    D: number;
    /** Its body for the solids (`collide/bodies.ts` bodyShape at D): half its width (m) and its height (m). */
    radius: number;
    height: number;
    /** PC-FEEL #10: clings to a sheer face, a house's wall too (its behaviour surface "any" / "upside": `wall-cling.ts`). */
    clings?: boolean;
    /** PC-FEEL #10: walks upside down, across a room's ceiling (its behaviour surface "upside": the geckos, the spiders). */
    ceilings?: boolean;
    /**
     * PC-FEEL #10: lets itself down on its dragline from a face it clings to (a true spider: its arthropod group "spider";
     * not a tarantula, whose bulk the line is not drawn under): `silk-drop.ts`.
     */
    silk?: boolean;
    body: BodyClass;
    /** The rig's body plan (`intelligence.json`: quadruped, flying_bird, fish...), which L1's and L2's paces read. */
    plan: string;
    move: ArkMove;
    moves: ArkMove[];
    sessile: boolean;
    /** Caps in m/s (0: it can't). */
    walk: number;
    run: number;
    /** L1's top running speed (`sprintPace`), at least its run; 0 for a body with no run. */
    sprint: number;
    /** The fastest it swims under water: L2's burst for its style, else the scene's chase burst. */
    swim: number;
    /** Its cruise swimming (the schedule's own pace, `swimSpeedOf`, within the pace cap). */
    swimCruise: number;
    /** The deepest it dives under control (m below the surface), where its data has one (a penguin's); else null. */
    diveDepth: number | null;
    /** Its porpoising leap at the surface, where its data says it porpoises (`locomotion/wing-swim.ts`); else null. */
    porpoise: Porpoise | null;
    /**
     * SEAHORSE (the owner, 12-05): an upright swimmer on its dorsal fin (`seahorse.ts`): its cruise, dash and swim
     * bladder's rate; it rises and sinks upright at `bladder`, drifts with the current off its hold, holds on (F).
     * Absent for any other swimmer.
     */
    upright?: SeahorsePaces | null;
    /** Lane SURFACES: it toboggans down snowy or icy slopes, a penguin (`locomotion/toboggan.ts`). */
    toboggan: boolean;
    /** Lane SURFACES: a snake that undulates and has no run of its own hurries at its walk (Shift: the label `run`, `locomotion/sidewind.ts`). */
    hurries: boolean;
    /** The fastest flapping flight (L2's burst), its cruise (L2's cruise) and a stooper's or plunger's dive. */
    fly: number;
    flyCruise: number;
    dive: number;
    climb: number;
    burrow: number;
    wade: number;
    paddle: number;
    /** How long it takes to reach its top speed from a standstill (s): L1's `accelTime` for its length. */
    accel: number;
    /** Can it stand and walk on land at all. */
    land: boolean;
    canFly: boolean;
    /**
     * Lane TURKEY: a burst flyer's longest time in the air (s), steered (`burst-flyers.ts` burstEndurance: a quarter mile
     * at 40 mph, 22 s for a wild turkey), then it comes down, and it rests as long before it can take off again; absent
     * or null: no limit but its stamina.
     */
    airMost?: number | null;
    /** A swimmer: it swims under water under its own power. */
    canSwim: boolean;
    /** Must stay under water (fish, rays, jellies): never on land, not even in the shallows. */
    gills: boolean;
    /** Breathes air: must surface (design §4.1, `breathAt`). */
    breathes: boolean;
    canClimb: boolean;
    /**
     * How high it climbs over the ground at its foot (m); absent: as high as what it climbs goes. A big cat that only
     * scrambles (a tiger, a lion, a cheetah: `cat-reach.ts`) gets up a trunk to its scramble's height less half its
     * length (its forepaws reach the rest).
     */
    climbTopM?: number;
    /**
     * The steepest drawn ground it walks up on its own feet (rise over run), from its data (lane SURFACES, the owner
     * 2026-12-02: banks "refused only where the drawn slope is too steep for that species"): a clinger (its surface "any"
     * or "upside": a gecko, a spider, a snail) or any invertebrate on foot (a centipede, a crab, a beetle) any face short of sheer, `CLING_SLOPE`; a climber (its moves'
     * climb) and a goat or an ibex (`ledge-kinds.ts`, lane SURFACES item 2.6) a scramble, `CLIMBER_SLOPE`; any other the scene's walk limit, `MAX_SLOPE`. Its home's zone may allow more
     * (`rules.ts` stepLimits: a mountain animal's `MOUNTAIN_SLOPE`).
     */
    maxSlope: number;
    canBurrow: boolean;
    /** A raptor's stoop, a seabird's plunge: steep dives allowed. */
    diver: boolean;
    /** A seabird: at home over the open sea (design §12.5). */
    seabird: boolean;
    hover: boolean;
    /** Non-swimmers that may paddle a short way (quadruped mammals). */
    paddles: boolean;
    /** How far a paddler may paddle across deep water per crossing (m): `PADDLE_LIMIT_M`, or its measured reach. */
    paddleReach: number;
    /**
     * The deepest it may wade (m): the scene's own (`grounding/contact.ts` wadeDepth, lane SURFACES water): a wader (a
     * heron, a flamingo) to half its drawn height, its legs; anything else to its belly, 0.28 of it.
     */
    wadeDepth: number;
    /**
     * How far under the surface its base rides when it is on the water (m, paddling): its kind's float line times its
     * drawn height, as the scene floats it (`sea-depth.ts` floatLine, `contact.ts` wadeBase: a duck 0.36, a swan 0.24,
     * an otter 0.72; a bird or a mammal with no water kind as either).
     */
    floatSink: number;
    altitude: "low" | "mid" | "high" | null;
    /** Flight floor above the ground and ceiling above the ground (m). */
    flightFloor: number;
    flightCeiling: number;
    /** Its depth band and water kind where it has one (`sea-depth.ts`). */
    band: DepthBand | null;
    water: WaterKind | null;
    /** Turn rate cap (rad/s). */
    turnRate: number;
    /** A flying insect's path style (`locomotion/insect-paths.ts`), and its turn rate cap in the air (rad/s): a fly's saccade. */
    insectPath: InsectPath | null;
    airTurnRate: number;
    /** First person's horizontal field of view (deg), and its class. */
    fov: number;
    fovClass: FovClass;
    /** Sight range (scene metres) for the peripheral cues and the search planner. */
    sight: number;
    /** How far it can find its way home after release (m), design §3.3. */
    homingRange: number;
};

const LEGLESS_PLANS: ReadonlySet<string> = new Set(["legless", "fish", "cephalopod_jelly"]);
/** Whether it turns on the spot by stepping round: it goes on land on legs (not a snake, a slug, a sea star, a fish). */
export function stepsRound(a: Pick<Abilities, "plan" | "land" | "move">): boolean {
    return a.land && a.move !== "slither" && a.move !== "crawl" && !LEGLESS_PLANS.has(a.plan);
}

function hasMove(p: ArkBehaviourProfile, move: ArkMove): boolean {
    if (MOVE_QUIRKS[p.slug]?.includes(move)) return false;
    return p.move === move || p.moves.includes(move);
}

const cache = new Map<string, Abilities>();

/** The birds the scene floats on the surface (`sea-depth.ts` floatsOnSurface, floatLine): each of them swims. */
const floatsOn = floatsOnSurface;

/**
 * An animal's abilities (cached): from its species alone (a slug: the table's length and stats), or from its own row
 * (`{model_slug, length_m, stats}`, `voyage_animals`: its stored length and speed stat, as the scene draws and chases it).
 */
export function abilitiesOf(animal: string | ArkStatsSource): Abilities {
    const source: ArkStatsSource = typeof animal === "string" ? {model_slug: animal} : animal;
    const slug = source.model_slug;
    const intel = intelProfile(slug);
    const plan = intel.plan;
    const D = arkBody(source, plan).display;
    // (The scene's chases pass the catalogue's speed stat, `arkStats`, and the rig manifest's plan: the same here.)
    const speedStat = arkStats(source).speed;
    const key = `${slug}|${D}|${speedStat}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const profile = behaviourProfile(slug);
    const body = bodyClassOf(slug);
    // (Its own row, or a diver's; never the sea zones' fallback, which would give a kestrel a depth band.)
    const depth = speciesDepth(slug, "");

    const sessile = profile.move === "sessile";
    const walks = !sessile && (hasMove(profile, "walk") || hasMove(profile, "crawl") || hasMove(profile, "slither") || hasMove(profile, "hop") || hasMove(profile, "climb"));
    const canFly = !sessile && hasMove(profile, "fly");
    // (Lane SURFACES, resume14 item 2.3: every frog and toad swims, `locomotion/frog-swim.ts`.)
    // (PC-FEEL, owner 2026-12-04: "landing on water must put a swimmer (ducks, grebes, coots, swans, pelicans) AT the
    // surface, floating". A bird the scene floats on the water by its kind (`sea-depth.ts` floatLine: a pelican, a
    // cormorant) swims though its record's moves leave it out: a pelican flew down to a lake and could not land on it.)
    const canSwim = !sessile && (hasMove(profile, "swim") || (Boolean(depth) && profile.move === "swim") || frogSwims(slug) || (canFly && (floatsOn(profile.water) || SEA_RESTER.test(slug))));
    const gills = canSwim && !walks && !canFly && (body === "f" || (Boolean(depth) && !(depth?.breathes ?? false) && !profile.breathes));
    const breathes = canSwim && !gills;
    // (Lane SURFACES: a climber the behaviour data leaves without its climb move, a cat, a raccoon: `climb-speeds.json` climbs.)
    const climbs = hasMove(profile, "climb") || slug in CLIMBS;
    // (PC-FEEL tiger reach stage B, coordinator 70: a tiger, a lion, a cheetah scrambles up a trunk so far: `cat-reach.ts`.)
    const cat = catReachOf(slug);
    const scramble = cat?.climb === "scramble" && cat.scrambleM !== undefined ? cat.scrambleM : null;
    const canClimb = !sessile && (climbs || profile.surface !== null || scramble !== null);
    const canBurrow = !sessile && (profile.move === "burrow" || (hasMove(profile, "burrow") && FOSSORIAL.test(slug)));

    // Walking and running: the clips' own paces (body lengths a second), within the pace cap the scene plays them at.
    // (The schedule's own pace, `behaviour-schedule.ts` legs: a creeper's creep, else its clip's lengths a second.)
    const pace = (profile.creep ?? bodyLengthsPerSecond(profile) * Math.max(D, 0.05)) * PACE_CAP;
    // (PC-FEEL: an arthropod's walk, run and sprint held to its measured lengths a second, `arthropodPace`; lane SURFACES
    // 12-05: a snake's too, `snakePace`: its slither clip's pace walked a ball python at 3.4 km/h, about three times its
    // 1-1.6.)
    const real = measuredPace(slug);
    const walkOwn = walks ? (real ? Math.min(pace, real.walk * D) : pace) : 0;
    const rf = runFactor(profile);
    // (A snake has no run clip, its slither played by the distance it covers: it hurries at its measured hurried crawl,
    // where it hurried at its walk, `hurriesAtWalk`: a black mamba at 5.4 km/h, under half its measured 11.)
    const runOwn = walks && real?.snake ? Math.max(real.run * D, walkOwn) : walks && rf > 1 ? (real ? Math.min(walkOwn * rf, real.run * D) : walkOwn * rf) : 0;
    // (Lane SURFACES, resume14 item 2.2: a kangaroo or wallaby walks on five legs under its hop's switch speed and hops
    // over it, `locomotion/macropod.ts`; a rig whose only travelling clip is its bound has no run of its own.)
    const macropod = walks ? macropodGait(slug) : null;
    // (Its head and body, the figures' length: not the drawn length with its tail, `macropodBodyLength`.)
    const paces = macropod ? macropodPaces(macropod, walkOwn, runOwn, macropodBodyLength(D, arkBody(source, plan))) : null;
    const walk = paces?.walk ?? walkOwn;
    // Its top speed: the figure the catalogue states for its kind (`top-speeds.json`: an ostrich's 70 km/h), else L1's
    // for its size, body plan and speed stat (the scene's chases).
    const top = TOP_SPEEDS[slug] ? TOP_SPEEDS[slug][0] / 3.6 : sprintPace({plan, slug, length: D, speedStat});
    // (SURFACES 12-04, resume8 item 0: its run is its stat's share of its top speed, `cruiseShare`: never under its run
    // clip's own pace, never past what its rig's run or gallop covers (`runCover`: its feet would slide), never over its top. An
    // arthropod, a creeper and a kangaroo keep their own measured or switch paces.)
    const ranks = walks && runOwn > 0 && !real && !macropod && profile.creep == null;
    const cover = ranks ? runCover(slug, D, arkBody(source, plan).metres) ?? (runOwn / PACE_CAP) * RUN_CLIP_MOST : 0;
    const run = paces?.run ?? (ranks ? Math.min(top, Math.max(runOwn, Math.min(top * cruiseShare(speedStat), cover))) : runOwn);
    // The sprint: its top speed, never under its run. (PC-FEEL: an arthropod's never over its measured top run; a
    // creeper's is its run: L1's 2.3 m/s had a giant African land snail sprinting.)
    const sprint = run > 0 ? (profile.creep != null ? run : Math.max(run, real ? (real.snake ? real.top * D : Math.min(top, real.run * D)) : top)) : 0;
    // Swimming: L2's burst for a body-wave swimmer (a soft body's style is drawn only: the scene's chase keeps its own
    // burst for it, as for the air-breathers with no swimming style); the cruise the schedule's own pace.
    const swimStyle = canSwim ? locoStyle(slug, plan).swim : null;
    const l2Swim = swimStyle && !SWIM[swimStyle].body ? swimPaces(D, swimStyle) : null;
    // (A wing-propelled swimmer, a penguin: its measured cruise and burst, `locomotion/wing-swim.json`.)
    const wing = canSwim ? wingSwimOf(slug) : null;
    // (PC-FEEL: its measured cruise where one was found, `swim-speeds.json`: a seal's schedule pace came from its land
    // clips, 0.19 m/s for a harbor seal that cruises at about 1.1; a walrus's was 4.8 for its 1.9.)
    // (SEAHORSE, the owner 12-05: upright on its dorsal fin, a few centimetres a second, `seahorse.ts`: a common seahorse
    // was steered at 1.67 m/s, ten body lengths a second.)
    const upright = canSwim && isSeahorse(slug) ? seahorsePaces(D) : null;
    const swimCruise = upright ? upright.cruise : wing ? wing.cruise : canSwim ? SWIM_SPEEDS[slug]?.[0] ?? swimSpeedOf(profile, D) * PACE_CAP : 0;
    const swimBurst = upright ? upright.dash : wing ? wing.burst : l2Swim ? l2Swim.burst : provisionalBurst(D, speedStat);
    const swim = canSwim ? Math.max(swimBurst, swimCruise) : 0;
    // Flight: L2's paces as the schedule flies it (a species with no styles row: a continuous flapper for its size).
    const flight = canFly ? schedulesFlight(slug, D) : null;
    const flyCruise = flight ? flight.cruise : 0;
    const fly = flight ? Math.max(flight.burst, flight.cruise) : 0;
    const diver = canFly && (RAPTOR.test(slug) || SEABIRD.test(slug));
    // (A diver's stoop or plunge: the chase's, its plan's spec where its styles row is missing, as `index.ts` wires the
    // dive, else the provisional stoop; anyone else's steepest descent is its burst.)
    const dive = flight ? (diver ? Math.max(flightSpec(slug, D, plan)?.dive ?? provisionalDive(D), fly) : fly) : 0;
    // (Its measured climbing speed where one was found, `climb-speeds.json`, cited per row; else the schedule's share.)
    // (A scrambler with none measured: its clamber clip's pace, `CLAMBER_LENGTHS_A_SECOND`.)
    const climb = canClimb ? CLIMB_SPEEDS[slug]?.[0] ?? CLIMBS[slug]?.[0] ?? (scramble !== null ? CLAMBER_LENGTHS_A_SECOND * D : CLIMB_SHARE * walk) : 0;
    const burrow = canBurrow ? walk * BURROW_SHARE : 0;
    const wade = walks ? walk * WADE_SHARE : 0;
    // (Most land mammals swim short distances, est.: quadruped mammals without a swim of their own paddle 15 m.)
    // (And one that stands on the water where it lives, a water strider: no way across was found for it before.)
    const skates = SKATES.has(slug);
    const paddles = (walks && !canSwim && body === "m") || skates;
    // At the surface a swimmer goes at its own swimming pace; a paddler at half its walk (est., design §4.3).
    // (PC-FEEL: a swimmer with a measured cruise paddles at it: half a swan's walk had it paddling at 1.03 m/s, its
    // typical 0.7.)
    // (PC-FEEL, owner 2026-12-04: a swimmer that does not walk, a grebe, a loon, paddles at its swimming pace: its paddle
    // was 0, so on the water forward did nothing, only turning.)
    const paddle = canSwim && walks ? (wing || !SWIM_SPEEDS[slug] ? Math.max(swimCruise, walk * WADE_SHARE) : swimCruise) : canSwim && !gills ? swimCruise : paddles ? walk * WADE_SHARE : 0;

    const altitude = canFly ? profile.altitude ?? "mid" : null;
    const cruise = altitude ? CRUISE[altitude] : 0;
    const flightCeiling = canFly ? Math.min(Math.max(3 * cruise, 6), FLIGHT_ABSOLUTE_CAP) : 0;

    const hunter = intel.hunt.some((h) => h !== "filter" && h !== "scavenge");
    const owl = (body === "b" || body === "?") && OWL.test(slug);
    const fovClass: FovClass = owl ? "owl" : body === "i" ? "insect" : hunter ? "hunter" : "prey";
    const fov = fovClass === "owl" ? 70 : fovClass === "hunter" ? 80 : 115;

    // Turning: 4.8 rad/s under 0.5 m, falling to 1.6 rad/s at 3 m and over (est.).
    const turnRate = D <= 0.5 ? 4.8 : D >= 3 ? 1.6 : 4.8 - ((D - 0.5) / 2.5) * 3.2;

    const homeRadius = Math.min(6 + 5 * D, 26);
    const homingRange =
        canFly && (body === "b" || body === "t") ? 200 :
        body === "m" ? Math.max(60, 6 * homeRadius) :
        body === "r" || body === "a" ? 4 * homeRadius :
        body === "i" ? Math.max(10, 2 * homeRadius) :
        gills ? 400 :
        Math.max(40, 4 * homeRadius);

    const shape = bodyShape(slug, D);
    const abilities: Abilities = {
        slug,
        D,
        radius: shape.radius,
        height: shape.height,
        body,
        plan,
        move: profile.move,
        moves: profile.moves,
        sessile,
        walk,
        run,
        sprint,
        swim,
        swimCruise,
        diveDepth: wing?.diveDepth ?? null,
        // (A penguin's from its wing-swim row; an oceanic dolphin's at its top swim, PC-FEEL signature movement 14.)
        porpoise: wing?.porpoise ?? (canSwim ? dolphinLeapOf(slug, swim) : null),
        upright,
        toboggan: walks && tobogganer(slug),
        hurries: walks && hurriesAtWalk(locoStyle(slug, plan).legless, run),
        fly,
        flyCruise,
        dive,
        climb,
        burrow,
        wade,
        paddle,
        accel: accelTime(D),
        land: walks,
        canFly,
        canSwim,
        gills,
        breathes,
        canClimb,
        ...(scramble !== null ? {climbTopM: Math.max(scramble - 0.5 * D, 1)} : {}),
        clings: !sessile && walks && profile.surface !== null,
        ceilings: !sessile && walks && profile.surface === "upside",
        silk: !sessile && walks && profile.surface !== null && arthropodGroup(slug) === "spider",
        maxSlope: sessile ? 0 : profile.surface !== null || body === "i" ? CLING_SLOPE : climbs || ledgeJumper(slug) ? CLIMBER_SLOPE : MAX_SLOPE,
        canBurrow,
        diver,
        seabird: canFly && SEABIRD.test(slug),
        // (PC-FEEL #8, coordinator 70: "hummingbirds, kestrels and other hoverers hold position in the air with no
        // forward input": the wild's own rule (`hunt-flight.ts` canHover: the hummingbirds, the insects that hang, the
        // kestrels, buzzards, kites and barn owls that hang in the wind, the kingfishers, terns and the osprey over water),
        // and the sunbirds, which hover at a flower a moment (as before).)
        hover: canFly && (canHover(slug, plan) || /sunbird/.test(slug) || body === "i"),
        paddles,
        paddleReach: skates ? SKATES_M : paddles ? PADDLE_REACH[slug]?.[0] ?? PADDLE_LIMIT_M : 0,
        wadeDepth: drawnWadeDepth(shape.height, profile.water),
        floatSink: skates ? 0 : floatLine(profile.water ?? (body === "b" ? "bird" : "mammal")) * shape.height,
        altitude,
        flightFloor: 0.3,
        flightCeiling,
        airMost: canFly && burstFlyer(slug) ? burstEndurance(burstFlyer(slug)!) : null,
        band: depth?.band ?? null,
        water: depth?.water ?? null,
        turnRate,
        insectPath: canFly ? insectPathOf(slug) : null,
        airTurnRate: airTurnRateOf(canFly ? insectPathOf(slug) : null, turnRate),
        fov,
        fovClass,
        sight: intel.sight,
        homingRange
    };
    cache.set(key, abilities);
    return abilities;
}

/**
 * The scene's provisional chase burst and stoop (`acts.ts` chasePace "burst" and "dive", the paces a chase keeps where
 * the locomotion lanes answer nothing): copied, not called, because the page wires the lanes' paces into chasePace and
 * the server doesn't (the tests hold the copies to the scene's own function).
 */
export function provisionalBurst(length: number, speedStat: number | null): number {
    const L = Math.max(length, 0.05);
    const stat = speedStat !== null && Number.isFinite(speedStat) ? Math.min(Math.max(speedStat, 0), 100) : 50;
    return Math.max(Math.min(L * (1.2 + 2.2 * (stat / 100)), 9), 0.3);
}

export function provisionalDive(length: number): number {
    return Math.min(Math.max(Math.max(length, 0.05) * 9, 8), 26);
}

/** The continuous flapper the schedule flies a species with no styles row as (`behaviour-schedule.ts` airPaces). */
const CONTINUOUS = {style: "continuous", kind: "bird", factor: 1, insectHz: null, stoops: false} as const;

/** A flyer's spec as the schedule flies it (`airPaces`): its styles row's, else a continuous flapper's for its size. */
export function schedulesFlight(slug: string, length: number): FlightSpec {
    return flightSpec(slug, length) ?? flightSpecOf(CONTINUOUS, length)!;
}

/** The steepest ground it walks up (rise over run): mountain animals take the slopes. */
export function maxSlopeFor(zone: ArkZone | string | null | undefined): number {
    return zone === "mountains" ? MOUNTAIN_SLOPE : MAX_SLOPE;
}

/** Whether a species can be controlled at all (D16: sessile animals are "watch as" only). */
export function controllable(slug: string): boolean {
    const a = abilitiesOf(slug);
    return !a.sessile && (a.land || a.canSwim || a.canFly);
}
