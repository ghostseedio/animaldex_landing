/**
 * The movement rules both sides share (design §4.3–4.5): which modes a species has, how fast it may go in each, where
 * each mode is allowed, and how long the switches between them take. The page's controller (`movement.ts`) moves by
 * them; the server's validator (`validate.ts`) checks every pose against them with a small tolerance, and the path
 * between two poses by one function both run (`pathVerdict`: the cells every metre and the body against the island's
 * solids), so a pose the mover makes is never refused for its path (lane PC-LIVE-TERRAIN, review findings 1 and 11).
 *
 * Pure.
 */

import {IndoorIndex, THRESHOLD_M} from "@/ark-control/indoors";
import {TankIndex} from "@/ark-control/water-tanks";
import {onWallFace, wallFaceNear, wallHold, WALL_SLACK_M} from "@/ark-control/wall-cling";
import {isDrawnPart} from "@/ark-control/rock-surfaces";
import type {Abilities} from "@/ark-control/species";
import {CURRENT_MAX} from "@/ark-control/seahorse";
import {maxSlopeFor, PADDLE_LIMIT_M, BURROW_DEPTH_M} from "@/ark-control/species";
import {TOBOGGAN_MAX_RATIO} from "@/ark-scene/locomotion/toboggan";
import {CELL, penKind, rockStandAt, standingCell, standsOnTop, storedSurfaceOf, surfaceOf, ROCK_STAND_BELOW, SHORE_DRY_M, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {solidDistance, type Solid} from "@/ark-control/solids";
import type {Clip, Mode} from "@/ark-control/protocol";
import type {Signals} from "@/ark-control/meters";
import type {ArkArea, ArkZone} from "@/ark-scene/types";

/** What the server knows about the controlled animal itself (never from the client). */
export type AnimalFacts = {
    id: string;
    slug: string;
    zone: ArkZone;
    area: ArkArea | null;
    /** A zoo animal's enclosure key (Part C: `voyage_animals.enclosure`, `<type>-<n>`), or null. */
    enclosure: string | null;
    /**
     * Its pen in the island's terrain: a zoo animal's is the pen of the enclosure the town draws it in (`zoo-pens.ts`
     * zooPenOf: its safari area, a new home or its type's spread, for the atlas's open set), which is not always its
     * stored `enclosure`'s (null when the terrain doesn't know it: it can't move); a farm animal's own farm's, by its
     * container, when known (else it may go on any farm's land).
     */
    pen?: number | null;
    /** A kept animal acting an order (`kept-orders.ts`): its real walls; no step of its path may leave them. */
    keep?: (x: number, z: number) => boolean;
};

/** The minimum time each switch takes (s): its clip's length (design §4.5 step 5). */
export const SWITCH_SECONDS: Partial<Record<Mode, number>> = {air: 0.6, burrow: 1.0, climb: 0.25};
/** Leaving a mode: a landing, coming up out of the ground. */
export const LEAVE_SECONDS: Partial<Record<Mode, number>> = {air: 0.5, burrow: 1.0};
/** Under the switch, it goes no faster than this share of its walk (or 0.4 m/s). */
export const SWITCH_SPEED_SHARE = 0.6;

export function modesFor(a: Abilities): Set<Mode> {
    const out = new Set<Mode>();
    if (a.sessile) return out;
    if (a.land) {
        out.add("ground");
        out.add("wade");
    }
    if (a.canSwim) {
        out.add("swim");
        if (!a.gills) out.add("paddle");
    }
    if (a.paddles) out.add("paddle");
    if (a.canFly) out.add("air");
    if (a.canClimb) out.add("climb");
    if (a.canBurrow) out.add("burrow");
    return out;
}

/** The speed cap (m/s) for a mode and clip, after the meters' limits. */
export function capFor(a: Abilities, mode: Mode, clip: Clip, sig: Pick<Signals, "walkFactor" | "noRun" | "held"> | null): number {
    if (sig?.held) return 0;
    const wf = sig?.walkFactor ?? 1;
    const noRun = sig?.noRun ?? false;
    switch (mode) {
        case "ground": {
            // The clip claims the gait; the sprint is bounded by its token bucket, the run by the meters.
            if (clip === "sprint" && !noRun && a.sprint > 0) return a.sprint;
            if ((clip === "run" || clip === "sprint") && !noRun && a.run > 0) return a.run;
            // (Lane SURFACES: a penguin on its belly down a snowy slope, faster than it walks: `locomotion/toboggan.ts`.)
            if (clip === "slither" && a.toboggan) return Math.max(a.walk * TOBOGGAN_MAX_RATIO * wf, noRun ? 0 : a.run);
            if (clip === "stalk") return a.walk * 0.5 * wf;
            return a.walk * wf;
        }
        case "wade":
            return a.wade * wf;
        case "paddle":
            return a.paddle * wf;
        case "swim":
            return a.swim * (noRun ? 0.7 : 1);
        case "air":
            // (A raptor's stoop, a seabird's plunge: L2's dive; anyone else's plunge is no faster than its burst.)
            if (clip === "plunge") return a.diver ? Math.max(a.dive, a.fly) : a.fly;
            return a.fly * (noRun ? 0.8 : 1);
        case "climb":
            // (A bird perched on a tree's places hops along them at its walk: lane SURFACES, `perch`.)
            return (a.climb > 0 ? a.climb : a.canFly ? a.walk : 0) * wf;
        case "burrow":
            return a.burrow * wf;
        case "strait":
            return Math.max(a.fly, a.swim);
        default:
            return 0;
    }
}

/**
 * The burst a mode's speed is paid for over (review finding 2): from `base` (what it keeps up as long as it likes: its
 * run, its cruise in the air, its swimming pace) to `top` (its cap), the time over `base` is paid from the one 3 s bucket
 * (`SPRINT_BURST_S`, a second back every five). Null where nothing is (a walk, a wade, a paddle, a climb).
 */
export function burstBand(a: Abilities, mode: Mode, clip: Clip): {base: number; top: number} | null {
    const band = (base: number, top: number) => (top > base + 1e-6 && base > 0 ? {base, top} : null);
    switch (mode) {
        case "ground":
            return band(a.run, a.sprint);
        case "air":
            return band(a.flyCruise, clip === "plunge" && a.diver ? Math.max(a.dive, a.fly) : a.fly);
        case "swim":
            // (SEAHORSE: the current carries it at up to `CURRENT_MAX` over its own swimming, free: the mover pays for
            // its own pace over its cruise only, `movement.ts` finishSwim.)
            return band(a.swimCruise + (a.upright ? CURRENT_MAX : 0), a.swim);
        default:
            return null;
    }
}

/**
 * The bucket's time a step costs (s): the least time over its band's base that covers its distance in `dt` going no
 * faster than its top, `dt × (v − base) / (top − base)` (0 at or under the base, all of `dt` at the top). The mover pays
 * every moment it is over its base (never less than this), so its bucket runs dry first.
 */
export function burstCost(band: {base: number; top: number} | null, speed: number, dt: number): number {
    if (!band || dt <= 0 || speed <= band.base) return 0;
    return dt * Math.min((speed - band.base) / (band.top - band.base), 1);
}

/**
 * How fast it may rise or sink swimming (m/s): half its swimming top, as before; an upright seahorse by its swim bladder
 * (`seahorse.ts`, SEAHORSE 12-05: a common seahorse rose at 0.83 m/s). The mover's and the server's, the same.
 */
export function swimClimbRate(a: Pick<Abilities, "swim" | "upright">): number {
    return a.upright ? a.upright.bladder : a.swim * 0.5;
}

/** The fastest it can go in any mode it has (for the 1 s window and the teleport check). */
export function topSpeed(a: Abilities): number {
    return Math.max(a.sprint, a.run, a.walk, a.swim, a.fly, a.diver ? a.dive : 0, a.climb, a.paddle, 0.3);
}

/** The world surface over a cell (the water's own surface, else the ground; `terrain.ts` surfaceOf). */
export function surfaceY(cell: TerrainCell): number {
    return cell.depth > 0 ? surfaceOf(cell) : cell.height;
}

/** How far over the bed a swimmer's base is kept (m): the scene's own (`sea-depth.ts` FLOOR_CLEAR). */
export const SWIM_FLOOR_CLEAR = 0.05;
/** How far under the surface a fish's back is kept (m): the scene's own (`sea-depth.ts` SURFACE_CLEAR). */
export const SWIM_SURFACE_CLEAR = 0.08;

/** The shallowest water a fish swims in (m): its drawn height, and the bed's clearance under it. */
export function fishWater(a: Abilities): number {
    return a.height + SWIM_FLOOR_CLEAR;
}

/**
 * Where a swimmer's base may be in water `water` deep with its surface at `level` over `ground` (m), as the scene draws a
 * swimmer (`sea-depth.ts` fitInWater, lane SURFACES water): never lower than `SWIM_FLOOR_CLEAR` over the bed (nor than its
 * deepest dive, where its data has one: a penguin's); a fish's whole body under the surface, its back `SWIM_SURFACE_CLEAR`
 * under it where the water is deep enough (less where it is not); an air-breather up to the surface.
 */
export function swimBand(a: Abilities, level: number, water: number, ground: number): {floor: number; top: number} {
    const floor = a.diveDepth !== null ? Math.max(ground + SWIM_FLOOR_CLEAR, level - a.diveDepth) : ground + SWIM_FLOOR_CLEAR;
    const top = a.gills ? level - a.height - Math.min(SWIM_SURFACE_CLEAR, Math.max(water - a.height - SWIM_FLOOR_CLEAR, 0)) : level;
    return {floor, top: Math.max(top, floor)};
}

/** What a flight keeps above over a cell (the ground, a drawn rock's top or a roof), at least the water's surface. */
export function flightFloorY(cell: TerrainCell, ground: number): number {
    return Math.max(ground, surfaceY(cell), cell.floor ?? -Infinity);
}

/**
 * A flyer over another pen than its own clears its barrier this far over its top (m): an open enclosure's fence, an
 * aviary's net, a zoo house's roof, the dome's shell (review finding 8: a wild bird crosses over a roofed pen as over an
 * open one, a metre clear of what closes it).
 */
export const FENCE_CLEAR_M = 1;

export type CellVerdict = {ok: true} | {ok: false; reason: "terrain" | "depth" | "altitude" | "mode" | "enclosure" | "bounds"};

/**
 * Over its ceiling a flyer only comes down, at least this fast (m/s): its ceiling counts from what it flies over (a
 * roof, a rock's top, the ground), so it drops where it flies off a roof or a rock, and a flyer at its ceiling there may
 * fly on, coming down (the validator holds it to this sink; the mover sinks at its own descent).
 */
export const OVER_CEILING_SINK = 0.5;

/** The highest a flyer may be over a cell before it must come down (m): its ceiling over what it flies over, with 0.5 m. */
export function ceilingY(a: Abilities, cell: TerrainCell, ground: number): number {
    return ceilingBase(cell, ground) + a.flightCeiling + 0.5;
}

/**
 * What a flyer's ceiling counts from (m): what it flies over (`flightFloorY`), or over a tree the top of its crown (lane
 * SURFACES: a sparrow's ceiling counted from the ground under a 22 m tree held it under the branches at 18 to 22 m it
 * came down to perch on). It still flies down into the crown (the floor is the ground's).
 */
export function ceilingBase(cell: TerrainCell, ground: number): number {
    const floor = flightFloorY(cell, ground);
    const crown = cell.canopy ?? -Infinity;
    return Number.isFinite(crown) ? Math.max(floor, crown) : floor;
}

/**
 * Whether the animal may be at this cell in this mode at height y (the server checks every cell a step crosses).
 * `ground` is the ground's height at the point. `descending`: a flyer coming down (over its ceiling, it may only).
 */
export function cellAllows(a: Abilities, facts: AnimalFacts, mode: Mode, cell: TerrainCell | null, y: number, ground: number, descending = false): CellVerdict {
    if (!cell) return {ok: false, reason: "bounds"};
    // Pens (D4; DECISIONS #9, #10): a zoo animal only in its enclosure, under its net or roof or no higher than its fence;
    // a farm animal only on its farm's land (its own farm's when its container is known); no one else into a zoo
    // enclosure (a flyer may cross over an open one, clear of its fence). A home's garden bounds no one: pets roam the
    // town (and any animal may cross a farm: a raid's hunter goes in).
    const kind = penKind(cell.pen);
    if (facts.enclosure !== null) {
        if (facts.pen === null || facts.pen === undefined || cell.pen !== facts.pen) return {ok: false, reason: "enclosure"};
        // (Flight under its net, roof or dome, or no higher than its fence: §12.6, flyers fly only in aviaries.)
        if (mode === "air" && cell.penCeiling !== undefined && y > cell.penCeiling - 0.3) return {ok: false, reason: "enclosure"};
    } else if (facts.area === "farm") {
        const own = facts.pen !== null && facts.pen !== undefined && penKind(facts.pen) === "farm" ? facts.pen : null;
        if (own !== null ? cell.pen !== own : kind !== "farm") return {ok: false, reason: "enclosure"};
    } else if (kind === "zoo") {
        const over = mode === "air" && cell.penCeiling !== undefined && y > cell.penCeiling + FENCE_CLEAR_M;
        if (!over) return {ok: false, reason: "enclosure"};
    }
    const water = cell.depth;
    const level = surfaceY(cell);
    switch (mode) {
        case "ground":
            if (!a.land) return {ok: false, reason: "mode"};
            if (cell.flags & CELL.BLOCKED) return {ok: false, reason: "terrain"};
            if (water > 0.05) return {ok: false, reason: "depth"};
            // (On a town roof only a flyer, which came down onto it, and a wall clinger, which came up its wall (`wall-cling.ts`);
            // under its pen's net or roof, as in the air.)
            if (cell.onRoof && !a.canFly && !a.clings) return {ok: false, reason: "terrain"};
            if (cell.onRoof && cell.penCeiling !== undefined && y > cell.penCeiling - 0.3) return {ok: false, reason: "enclosure"};
            return {ok: true};
        case "wade":
            if (!a.land) return {ok: false, reason: "mode"};
            if (cell.flags & CELL.BLOCKED) return {ok: false, reason: "terrain"};
            if (water > a.wadeDepth + 0.05) return {ok: false, reason: "depth"};
            return {ok: true};
        case "paddle":
            if (!(a.canSwim && !a.gills) && !a.paddles) return {ok: false, reason: "mode"};
            if (water <= 0) return {ok: false, reason: "depth"};
            if (y < level - Math.max(0.6 * a.D, 0.3, a.floatSink + 0.1) - 0.1 || y > level + 0.3) return {ok: false, reason: "depth"};
            return {ok: true};
        case "swim": {
            if (!a.canSwim) return {ok: false, reason: "mode"};
            if (water <= 0) return {ok: false, reason: "depth"};
            // Fish are never out of water: deep enough to cover them, and their middle under the surface.
            if (a.gills && water < fishWater(a)) return {ok: false, reason: "depth"};
            const top = a.gills ? swimBand(a, level, water, ground).top : level + 0.2;
            if (y > top + 0.1 || y < ground - 0.15) return {ok: false, reason: "depth"};
            return {ok: true};
        }
        case "air": {
            if (!a.canFly) return {ok: false, reason: "mode"};
            // Over what it flies over: its ceiling counts from a roof or a rock as from the ground, and it never flies
            // into either (the cell's flight floor, `world-sampler.ts` flightFloor).
            const floor = flightFloorY(cell, ground);
            if (y > ceilingBase(cell, ground) + a.flightCeiling + 0.5 && !descending) return {ok: false, reason: "altitude"};
            if (y < ground - 0.1 || y < floor - 0.25) return {ok: false, reason: "altitude"};
            // (PC-FEEL: under a roof's overhang, never up into the roof: `terrain.ts` underEave.)
            if (cell.eaveCeiling !== undefined && y > cell.eaveCeiling + 0.05) return {ok: false, reason: "altitude"};
            return {ok: true};
        }
        case "climb":
            // (A flyer is in this mode only perched where a drawn tree's places are: `TerrainCell.perch`, lane SURFACES.)
            if (!a.canClimb && !(a.canFly && cell.perch !== undefined)) return {ok: false, reason: "mode"};
            if (!(cell.flags & CELL.CLIMB) && !(cell.flags & CELL.WALK)) return {ok: false, reason: "terrain"};
            if (y > ground + Math.min(Math.max(cell.climbTop, 0), a.climbTopM ?? Infinity) + 0.3 || y < ground - 0.2) return {ok: false, reason: "altitude"};
            if (!(cell.flags & CELL.CLIMB) && y > ground + 0.5) return {ok: false, reason: "altitude"};
            // (Review finding 7: a building's roof posts make its cells climbable, but only on the roof, never inside it.)
            if (cell.flags & CELL.BLOCKED && cell.flags & CELL.ROOF && y < (cell.floor ?? ground) - 0.3) return {ok: false, reason: "terrain"};
            return {ok: true};
        case "burrow":
            if (!a.canBurrow) return {ok: false, reason: "mode"};
            if (!(cell.flags & CELL.SOIL)) return {ok: false, reason: "terrain"};
            if (y < ground - BURROW_DEPTH_M - 0.1 || y > ground + 0.2) return {ok: false, reason: "depth"};
            return {ok: true};
        default:
            return {ok: false, reason: "mode"};
    }
}

/** Whether a switch from one mode to another may happen here (design §4.5 step 5: the mode graph). */
export function canSwitch(a: Abilities, from: Mode, to: Mode, cell: TerrainCell | null, y: number, ground: number): boolean {
    if (from === to) return true;
    if (!cell) return false;
    const modes = modesFor(a);
    // (A flyer perches, `climb`, where a drawn tree's places are: lane SURFACES, `TerrainCell.perch`.)
    const perches = to === "climb" && a.canFly && cell.perch !== undefined;
    if (!modes.has(to) && !perches) return false;
    const pair = `${from}>${to}`;
    switch (pair) {
        // Into and out of water happen where the water is (the cell decides which).
        case "ground>wade":
        case "wade>ground":
        case "wade>paddle":
        case "paddle>wade":
        case "ground>paddle":
        case "paddle>ground":
        case "paddle>swim":
        case "swim>paddle":
        case "wade>swim":
        case "swim>wade":
        case "ground>swim":
        case "swim>ground":
            return true;
        // Taking off from the ground, the water's surface or a perch; landing near the ground or the water.
        case "ground>air":
        case "wade>air":
        case "paddle>air":
        case "climb>air":
            return true;
        case "air>ground":
        case "air>wade":
        case "air>climb":
        case "air>paddle":
            // (Never onto what stands over the ground there: a rock's top, the cliff; it lands beside it. A town roof it
            // lands on is its standing cell, `terrain.ts` standingCell with its height: no longer a ROOF there.)
            // (Beside a rock at the ground's height, in the metre its top raises the floor over, it lands on the ground.)
            if (cell.flags & CELL.ROOF && y - ground > 0.5) return false;
            // (Onto a drawn tree's places, up to the highest within reach: perched in the crown, lane SURFACES.)
            if (pair === "air>climb" && cell.perch !== undefined && y <= ground + cell.perch + 0.3) return true;
            return y - Math.max(ground, surfaceY(cell)) < 1.2;
        case "air>swim":
            // A plunge into the sea (seabirds) or a dabbler's landing.
            return cell.depth > 0 && a.canSwim;
        case "ground>climb":
        case "climb>ground":
            return Boolean(cell.flags & (CELL.CLIMB | CELL.WALK));
        case "ground>burrow":
        case "burrow>ground":
            return Boolean(cell.flags & CELL.SOIL);
        default:
            return false;
    }
}

/** How steep a step may climb (rise over run: its own kind's, or its home zone's if more) and drop (m), on foot. */
export function stepLimits(a: Abilities, zone: ArkZone): {up: number; drop: number} {
    return {up: Math.max(maxSlopeFor(zone), a.maxSlope ?? 0), drop: Math.max(1, 1.5 * a.D)};
}

/**
 * How high a rock's or a log's top a body on its feet climbs onto in a step (m). A climber, or a small animal (up to the
 * scene's 0.8 m that climbs onto a log: `world-sampler.ts`), climbs onto a boulder (a crab, a centipede, a lizard, a
 * mouse); a bigger one steps onto one no higher than half its height. Higher than that a rock is a wall to it.
 */
export const SMALL_CLIMBER_D = 0.8;
export const ROCK_CLIMB_M = 1.5;
export function rockStepUp(a: Abilities): number {
    if (!a.land) return 0;
    return a.canClimb || a.D <= SMALL_CLIMBER_D ? ROCK_CLIMB_M : Math.max(0.1, 0.5 * a.height);
}

/**
 * The top of the rock a body on its feet at `y` climbs onto at (x, z) (`rockStepUp`), or null (none, or too high): a
 * drawn rock's surface there as drawn (`terrain.ts` rockStandAt), a landform's or a log's flat top.
 */
export function rockStepOnto(a: Abilities, terrain: Terrain, x: number, z: number, y: number): number | null {
    const up = rockStepUp(a);
    if (up <= 0) return null;
    // (Its reach is from the ground where the ground there is higher than its feet: up a zoo house's plinth onto its
    // floor, the rockwork on the floor is reached from the floor, not from the foot of the plinth, lane SURFACES.)
    const ground = terrain.height(x, z);
    const feet = Math.max(y, ground);
    const rock = rockStandAt(terrain, x, z, ground, feet + up, feet);
    return rock && rock.y > y + ROCK_STAND_BELOW ? rock.y : null;
}

/**
 * Whether a rise onto or along a rock's top is a climb, not a slope (lane SURFACES, the owner 2026-12-03: climbers "stick
 * to all its sides and roundedness"): no more than its step (`rockStepUp`) at a time, and a climber (`canClimb`: a
 * lizard, a gecko, a squirrel) up any of a drawn rock's faces; any other body only up to its step over the ground there
 * (a low rock it steps onto), past that as up the ground, by its slope.
 */
export function rockClimb(a: Abilities, terrain: Terrain, cell: TerrainCell | null | undefined, x: number, z: number, g: number, prevH: number): boolean {
    if (!cell?.onRock) return false;
    const up = rockStepUp(a) + 0.01;
    if (g - prevH > up) return false;
    return a.canClimb || !cell.rockNormal || g - terrain.height(x, z) <= up;
}

/**
 * Up a drawn walk surface's edge in a step (m): a pavement's kerb over the road (10 cm) or over the verge at its back
 * (16 cm), a bridge's footway. The town's server ground is the drawn ground with its walk surfaces (`GroundMesh.tops`),
 * so every kerb was a sheer rise: no steered walker, a fox, a cat or a mouse, could get onto a pavement, live or in
 * practice (lane SURFACES, found on coordinator 70's canal item, 12-05). Only where the higher side is a drawn top (its
 * ground over the bed under it, `Terrain.bedHeight`): the wild island's slopes are as they were.
 */
export const KERB_STEP_M = 0.2;
export function kerbStep(a: Abilities, terrain: Terrain, x: number, z: number, g: number, prevH: number): boolean {
    if (!a.land || !terrain.bedHeight) return false;
    const rise = g - prevH;
    return rise > 0 && rise <= KERB_STEP_M && g > terrain.bedHeight(x, z) + 0.01;
}

/** The paddle limit for a non-swimmer (m of deep water per crossing). */
export function paddleLimit(a: Abilities): number {
    // (PERF 12-04: a wolf's, a tiger's, an elephant's, a white-tailed deer's measured reach, `paddle-reach.json`.)
    return a.canSwim ? Infinity : a.paddles ? a.paddleReach ?? PADDLE_LIMIT_M : 0;
}

/** The mode a point's cell calls for, for a walker coming onto it (ground, wade, or the water's surface). */
export function waterModeFor(a: Abilities, cell: TerrainCell): Mode | null {
    // (On its feet in water up to 5 cm, or its own wading depth if less: a centipede wades 1 cm, never 5.)
    if (cell.depth <= Math.min(0.05, Math.max(a.wadeDepth, SHORE_DRY_M))) return a.land ? "ground" : null;
    if (a.land && cell.depth <= a.wadeDepth) return "wade";
    if (a.canSwim && a.gills) return "swim";
    if ((a.canSwim && !a.gills) || a.paddles) return "paddle";
    return null;
}

/** Where it sits in this mode over this cell (the server sets the same for grounded modes). */
export function restingY(a: Abilities, mode: Mode, cell: TerrainCell, ground: number, y: number): number {
    switch (mode) {
        case "ground":
        case "wade":
            return ground;
        case "paddle": {
            // (At sea its surface is the tide's (`terrain.ts` surfaceOf): the water over the bed is as much deeper or shallower.)
            const top = surfaceY(cell);
            const depth = cell.depth > 0 ? cell.depth + top - storedSurfaceOf(cell) : 0;
            return top - Math.min(a.floatSink, Math.max(depth - 0.05, 0));
        }
        case "burrow":
            return Math.max(Math.min(y, ground), ground - BURROW_DEPTH_M);
        default:
            return y;
    }
}

/**
 * A body that is in a blocked cell may move (the owner, 2026-12-02, practice on the v3 wild island: a mangrove crab drawn
 * on a boulder at the shore, "It can't go there" whichever way it was pushed). A cell is blocked whole where a rock or a
 * building stands over it, a metre at a time; the scene draws a small animal on a rock's top or flank, in a landform's
 * apron, so it can be in one, and every step it took was into a blocked cell. A step that starts in a blocked cell is
 * not refused for the blocked cells it crosses (it climbs down, walks off, never back in from outside); the island's
 * solids are still judged exactly, the body against the shapes (`solids.ts`: it may leave one it starts in).
 */
export function leavesBlocked(terrain: Terrain, from: {x: number; y: number; z: number; mode: Mode}): boolean {
    const cell = standingCell(terrain, from.x, from.z, from.mode, from.y).cell;
    return Boolean(cell && cell.flags & CELL.BLOCKED);
}

/** The cell as a body leaving a blocked one sees it: not blocked, walkable where it is dry. */
export function unblocked(cell: TerrainCell | null): TerrainCell | null {
    if (!cell || !(cell.flags & CELL.BLOCKED)) return cell;
    return {...cell, flags: (cell.flags & ~CELL.BLOCKED) | (cell.depth <= 0 ? CELL.WALK : 0)};
}

/** One end of a path: where it is, at what height, in what mode. */
export type PathEnd = {x: number; y: number; z: number; mode: Mode};

/** Why a path is refused (the validator's correction reasons for it). */
export type PathFail = "terrain" | "depth" | "altitude" | "mode" | "enclosure" | "bounds";

const GROUNDED = new Set<Mode>(["ground", "wade", "paddle", "burrow"]);
/** The modes a body is in a tank's water in (`terrain.ts` standingCell). */
const TANK_PATH = new Set<Mode>(["swim", "paddle"]);

/** Its feet's height at a point of a path in this mode (the server's own for grounded modes). */
function baseAt(a: Abilities, terrain: Terrain, mode: Mode, x: number, z: number, y: number): number {
    if (!GROUNDED.has(mode)) return y;
    const {cell, ground} = standingCell(terrain, x, z, mode, y);
    return cell ? restingY(a, mode, cell, ground, y) : y;
}

/**
 * The path from one pose to the next (design §4.5 step 3), the one check the server and the mover share: every metre of
 * the straight line between them must allow its mode (no walking through blocked cells or up a ridge, no fish out of the
 * water, no non-flyer in the air, pens and enclosures as walls; a switch's first half in the mode it leaves), and the
 * body (its radius and height, `species.ts`) swept along it must touch none of the island's solids (`solids.ts`: walls,
 * hedges, rails, trunks, rocks, buildings, raised pools' rims, the cliff), its feet where each mode keeps them. A solid
 * the body already touches where it starts doesn't stop it moving (it may walk out of a hedge it was placed in). On a
 * deck (`CELL.DECK`) a body on its feet is on the deck (`standingCell`); a swimmer under it. A rise is checked over runs
 * longer than `minRun` (m). The validator's clamp at an edge passes 0, so every rise counts: a prefix of a few
 * centimetres can't step up a cliff one clamp at a time (lane PC-EDGES).
 */
export function pathVerdict(a: Abilities, facts: AnimalFacts, terrain: Terrain, from: PathEnd, to: PathEnd, pad = 0, minRun = 0.05): PathFail | null {
    const switching = from.mode !== to.mode;
    // (Where it starts in a blocked cell, the cells it crosses are not walls to it: `leavesBlocked`.)
    const free = leavesBlocked(terrain, from);
    const descending = to.y < from.y - 1e-6;
    const limits = stepLimits(a, facts.zone);
    const modeAt = (f: number): Mode => (f < 0.5 && switching ? from.mode : to.mode);
    let fail: PathFail | null = null;
    // (From the air, a rise counts from its height: a landing comes down onto a roof, it never steps up to it.)
    let prevH = from.mode === "air" ? from.y : standingCell(terrain, from.x, from.z, from.mode, from.y).ground;
    let prevX = from.x;
    let prevZ = from.z;
    let prevIndoor = from.mode === "ground" ? standingCell(terrain, from.x, from.z, "ground", from.y).cell?.indoor !== undefined : false;
    walkLine(from.x, from.z, to.x, to.z, (x, z, f) => {
        if (facts.keep && !facts.keep(x, z)) {
            fail = "enclosure";
            return false;
        }
        const mode = modeAt(f);
        const y = from.y + (to.y - from.y) * f;
        const stand = standingCell(terrain, x, z, mode, y);
        const g = stand.ground;
        const c = free ? unblocked(stand.cell) : stand.cell;
        const yHere = GROUNDED.has(mode) && mode !== "burrow" && c ? restingY(a, mode, c, g, y) : y;
        const verdict = cellAllows(a, facts, mode, c, yHere, g, descending);
        if (!verdict.ok) {
            // (The switch's other end may be the one the cell allows: at a shore, either.)
            let other: CellVerdict = verdict;
            if (switching) {
                const om = mode === to.mode ? from.mode : to.mode;
                const o = standingCell(terrain, x, z, om, y);
                const oc = free ? unblocked(o.cell) : o.cell;
                other = cellAllows(a, facts, om, oc, GROUNDED.has(om) && om !== "burrow" && oc ? restingY(a, om, oc, o.ground, y) : y, o.ground, descending);
            }
            if (!other.ok) {
                fail = verdict.reason;
                return false;
            }
        }
        if (mode === "ground" || mode === "wade") {
            const run = Math.hypot(x - prevX, z - prevZ);
            // (Up onto a rock's top: a climb, by `rockStepUp`, not a slope: `rockClimb`.)
            // (PC-FEEL: over a room's threshold, in or out of its door: a step, `indoors.ts`.)
            // (Up a kerb onto a pavement: a step, `kerbStep`.)
            const climb = rockClimb(a, terrain, c, x, z, g, prevH) || overThreshold(c?.indoor !== undefined, prevIndoor, g, prevH) || kerbStep(a, terrain, x, z, g, prevH);
            if (!climb && run > minRun && (g - prevH) / run > limits.up * 1.1 + 0.05) {
                fail = "terrain";
                return false;
            }
        }
        prevIndoor = c?.indoor !== undefined;
        prevH = mode === "air" ? y : g;
        prevX = x;
        prevZ = z;
        return true;
    });
    if (fail) return fail;
    // (PC-FEEL: from under a roof's overhang up over it, or down from over it to under it, the roof between: refused,
    // where the walk's samples stand on either side of it. `terrain.ts` underEave.)
    if (from.mode === "air" && to.mode === "air" && terrain.roofs) {
        const cf = standingCell(terrain, from.x, from.z, "air", from.y).cell?.eaveCeiling;
        const ct = standingCell(terrain, to.x, to.z, "air", to.y).cell?.eaveCeiling;
        if ((cf === undefined) !== (ct === undefined)) {
            const other = cf !== undefined ? to : from;
            const ceiling = (cf ?? ct)!;
            if (other.y > ceiling + 0.05 && terrain.roofs.top(other.x, other.z) !== null) return "altitude";
        }
    }
    // (PC-FEEL: in a tank, its glass is its wall, whole: never out of it nor into it; what it stands in (a building, a
    // garden room, its display, the hall) is no wall to it there. `water-tanks.ts`.)
    const tanks = terrain.tanks;
    if (tanks) {
        const tf = TANK_PATH.has(from.mode) ? tanks.tankAt(from.x, from.z, from.y) : null;
        const tt = TANK_PATH.has(to.mode) ? tanks.tankAt(to.x, to.z, to.y) : null;
        if (tf || tt) {
            if (tf !== tt || !tt || !tf) return "terrain";
            const rr = Math.min(a.radius + pad, tt.hw * 0.5, tt.hd * 0.5);
            if (!TankIndex.inside(tt, to.x, to.z, rr) && TankIndex.inside(tf, from.x, from.z, rr)) return "terrain";
            return null;
        }
    }
    const solids = terrain.solids;
    if (!solids || a.radius <= 0) return null;
    // (`pad`: the mover keeps this much further off every solid than the server asks, so its poses pass after the
    // wire's centimetre rounding.)
    const body = {radius: a.radius + pad, height: a.height};
    const inside = new Set<Solid>(solids.touching(from.x, from.z, baseAt(a, terrain, from.mode, from.x, from.z, from.y), body));
    // (On its feet, the rocks and logs whose tops are under its feet at either end are its floor, not walls: it is on
    // one, steps onto one or off one, `standingCell`.)
    // (On its feet it also climbs onto one no higher than `rockStepUp`: against its side, it is not stopped.)
    const onFeet = (m: Mode) => m === "ground" || m === "wade";
    const feet = GROUNDED.has(from.mode) && GROUNDED.has(to.mode) ? Math.max(from.y, to.y) + Math.max(ROCK_STAND_BELOW, onFeet(from.mode) && onFeet(to.mode) ? rockStepUp(a) : 0) : -Infinity;
    // (Lane SURFACES: holding on in a crown, on a drawn tree's places (`TerrainCell.perch`), its trunk is what it holds,
    // not a wall: the trunk's solid is a cylinder at its foot's radius all the way up, wider there than the drawn trunk,
    // and a cat on a branch by it was refused 208 times in 15 climbs.)
    const crown = from.mode === "climb" && to.mode === "climb" && terrain.cell(to.x, to.z)?.perch !== undefined;
    // (A drawn rock's parts are left to the rock as drawn, `drawnRockWall`.)
    const drawn = drawnRocksOf(terrain);
    // (On a town roof at both ends, the building under it is its floor: from the eave, where a wall clinger comes up onto
    // it, it starts just outside the building's box, PC-FEEL #10.)
    const roofed = from.mode === "ground" && to.mode === "ground" && Boolean(standingCell(terrain, from.x, from.z, "ground", from.y).cell?.onRoof) && Boolean(standingCell(terrain, to.x, to.z, "ground", to.y).cell?.onRoof);
    // (PC-FEEL: indoors, a room's walls are its own, whole but for its doors; its building is no wall to it there. On its
    // feet or in the air (#10: a bird indoors flies in its room, out of its door, never up through a storey).)
    const rooms = terrain.indoors;
    let roomSkip: ReadonlySet<string> | null = null;
    if (rooms && ROOM_MODES.has(from.mode) && ROOM_MODES.has(to.mode)) {
        const rf = rooms.roomAt(from.x, from.z, from.y);
        const rt = rooms.roomAt(to.x, to.z, to.y);
        // (In front of a doorway, outside it: its body reaches into the doorway, not the wall.)
        const ahead = rf || rt ? null : rooms.doorAhead(from.x, from.z, from.y, a.radius + pad) ?? rooms.doorAhead(to.x, to.z, to.y, a.radius + pad);
        if (ahead) roomSkip = rooms.ignoredOf(ahead, (x, z, r) => solids.near(x, z, r));
        if (rf || rt) {
            if (rf && rt && rf !== rt) return "terrain";
            const room = (rt ?? rf)!;
            if (rt && !IndoorIndex.clear(rt, to.x, to.z, a.radius + pad) && (!rf || IndoorIndex.clear(rf, from.x, from.z, a.radius + pad))) return "terrain";
            if ((!rf || !rt) && !IndoorIndex.throughDoor(room, from, to, a.radius + pad)) return "terrain";
            roomSkip = rooms.ignoredOf(room, (x, z, r) => solids.near(x, z, r));
        }
    }
    const skip = (s: Solid) => inside.has(s) || (standsOnTop(terrain, s) && s.y1 <= feet) || (crown && s.kind === "trunk") || isDrawnPart(drawn, s) || (roofed && s.kind === "building") || (roomSkip !== null && roomSkip.has(s.id));
    const baseAtF = (f: number) => baseAt(a, terrain, modeAt(f), from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f, from.y + (to.y - from.y) * f);
    const hit = solids.sweep(from.x, from.z, to.x, to.z, baseAtF, inside.size || feet > -Infinity || crown || drawn || roofed || roomSkip ? {...body, skip} : body);
    if (hit) return "terrain";
    // (Padded, the mover checks the drawn rock at its own radius too, the server's: the rock check lets a rim point that
    // starts in a rock leave it, so 2 cm further out its rim started in a face the server's did not, and a frog walking
    // along a boulder's face on its top slid 1-2 cm into it and was put back, PC-FEEL 12-05. SURFACES.)
    if (drawnRockWall(terrain, from, to, baseAtF, a.height, feet, body.radius)) return "terrain";
    return pad > 0 && !drawn?.lookEvery && drawnRockWall(terrain, from, to, baseAtF, a.height, feet, a.radius) ? "terrain" : null;
}

/** The modes a room's walls hold (`pathVerdict`): on its feet and in the air. */
const ROOM_MODES: ReadonlySet<string> = new Set(["ground", "air"]);

/** The terrain's drawn rocks, walls as drawn (the wild island's; the town zoo's, lane SURFACES 2026-12-04), else null. */
function drawnRocksOf(terrain: Terrain) {
    return terrain.rocks ?? null;
}

/** How far apart a path is checked against the drawn rocks (m). */
const ROCK_WALL_STEP = 0.02;

/**
 * Whether a body going straight from one pose to the next meets a drawn rock (lane SURFACES, the owner 2026-12-03:
 * "rocks need better collision"): at every 2 cm of the way, its middle and the rim of its body ahead and to its sides
 * (`radius`: straight ahead, 45° and 90° either side; CI 2026-12-04: by its middle alone a roe deer stood with a quarter
 * of a metre of itself in a boulder) against the rocks as drawn over each point (`rock-surfaces.ts` spans: each stretch
 * of rock the vertical line is inside), its feet at `baseAt(f)` and its height. Going up from its feet, a stretch rising
 * from under them whose top is no higher than `feet` is a step it stands on (on its feet it steps onto it,
 * `standingCell`); one over its feet it reaches into (an overhang it does not fit under), or one higher than its step, is
 * a wall; one a point of it is already in where it starts it may leave. The colliders' circles reached past the drawn
 * rock or fell short of a crag's face, and their one top was the highest they covered.
 */
export function drawnRockWall(terrain: Terrain, from: {x: number; z: number}, to: {x: number; z: number}, baseAt: (f: number) => number, height: number, feet: number, radius = 0): boolean {
    const rocks = drawnRocksOf(terrain);
    if (!rocks) return false;
    // (No rock's bounds anywhere on its way, its rim included: nothing to meet. Most ways are such.)
    const wide = radius + 1e-6;
    const about = rocks.within(Math.min(from.x, to.x) - wide, Math.min(from.z, to.z) - wide, Math.max(from.x, to.x) + wide, Math.max(from.z, to.z) + wide);
    if (!about) return false;
    const under = (x: number, z: number) => {
        for (const r of about) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true;
        return false;
    };
    const h = Math.max(height, 0.02);
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    const base0 = baseAt(0);
    // (The points of the body checked: its middle, and its rim where it goes, by the way it goes.)
    const offsets: Array<[number, number]> = [[0, 0]];
    if (radius > 0 && len > 1e-9) {
        const dx = (to.x - from.x) / len;
        const dz = (to.z - from.z) / len;
        for (const t of RIM_TURNS) {
            const c = Math.cos(t);
            const sn = Math.sin(t);
            offsets.push([(dx * c - dz * sn) * radius, (dx * sn + dz * c) * radius]);
        }
    }
    const n = Math.max(1, Math.ceil(len / (rocks.lookEvery ?? ROCK_WALL_STEP)));
    const here: Array<{id: string; lo: number; hi: number}> = [];
    for (const [ox, oz] of offsets) {
        // (What it starts in, it may leave: that stretch of the rock, not an overhang over it, each rock's by its top there.)
        const inside = new Map<string, number>();
        if (under(from.x + ox, from.z + oz)) {
            rocks.spans(from.x + ox, from.z + oz, (id, lo, hi) => {
                if (base0 < hi - 0.02 && base0 + h > lo + 0.02) inside.set(id, Math.max(inside.get(id) ?? -Infinity, hi));
            }, terrain.height(from.x + ox, from.z + oz));
        }
        for (let i = 1; i <= n; i++) {
            const f = i / n;
            here.length = 0;
            const px = from.x + (to.x - from.x) * f + ox;
            const pz = from.z + (to.z - from.z) * f + oz;
            if (!under(px, pz)) continue;
            rocks.spans(px, pz, (id, lo, hi) => here.push({id, lo, hi}), terrain.height(px, pz));
            if (!here.length) continue;
            here.sort((u, v) => u.lo - v.lo);
            let b = baseAt(f);
            for (const s of here) {
                if (s.hi <= b + 0.02) continue;
                if (s.lo >= b + h - 0.02) break;
                const was = inside.get(s.id);
                if (was !== undefined && s.lo < was + 0.05) continue;
                if (s.lo <= b + 0.02 && s.hi <= feet) {
                    b = s.hi;
                    continue;
                }
                return true;
            }
        }
    }
    return false;
}

/** The turns (rad) from the way a body goes to the points of its rim checked against the drawn rocks. */
const RIM_TURNS = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];

/**
 * Whether a jump's arc may be at this point (`jump.ts`): never through a blocked cell or a pen's fence, never under the
 * ground; over water or a steep bank it may be (it lands only where it can stand).
 */
export function leapAllows(a: Abilities, facts: AnimalFacts, cell: TerrainCell | null, y: number, ground: number): "bounds" | "terrain" | "enclosure" | null {
    if (!cell) return "bounds";
    if (cell.flags & CELL.BLOCKED) return "terrain";
    if (y < ground - 0.05) return "terrain";
    const verdict = cellAllows(a, facts, "ground", cell, Math.max(y, ground), ground);
    if (!verdict.ok && (verdict.reason === "enclosure" || verdict.reason === "bounds")) return verdict.reason;
    return null;
}

/**
 * A jump's step from one point of its arc to the next, the one check the mover and the server share: every metre allowed
 * by `leapAllows`, and the body, its feet at the arc's height, touching none of the island's solids (it clears a hedge
 * only by jumping higher than it). `scramble`: out of the water, the highest top it gets onto (`movement.ts` hopOut).
 */
export function arcVerdict(a: Abilities, facts: AnimalFacts, terrain: Terrain, from: PathEnd, to: PathEnd, pad = 0, scramble?: number | null): PathFail | null {
    let fail: PathFail | null = null;
    // (Out of the water in a leap, `scramble`: the top of a rock, a log or a pool's rim it can get onto is a lip it
    // scrambles up, not a wall in its arc; it lands on the top, `standingCell`. Coordinator 70, 2026-12-03.)
    const lip = scramble !== undefined && scramble !== null ? (s: Solid) => standsOnTop(terrain, s) && s.y1 <= scramble : null;
    walkLine(from.x, from.z, to.x, to.z, (x, z, f) => {
        let cell = terrain.cell(x, z);
        // (A point blocked only by such lips, `cellAtPoint`: the body against the solids decides, below.)
        if (lip && cell && cell.flags & CELL.BLOCKED && terrain.solids) {
            const over = terrain.solids.near(x, z, 0.01).filter((s) => solidDistance(s, x, z) < 0);
            if (over.length && over.every(lip)) cell = {...cell, flags: (cell.flags & ~CELL.BLOCKED) | CELL.WALK};
        }
        const hit = leapAllows(a, facts, cell, from.y + (to.y - from.y) * f, terrain.height(x, z));
        if (hit) {
            fail = hit;
            return false;
        }
        return true;
    });
    if (fail) return fail;
    // (PC-FEEL: from under a roof's overhang up over it, or down from over it to under it, the roof between: refused,
    // where the walk's samples stand on either side of it. `terrain.ts` underEave.)
    if (from.mode === "air" && to.mode === "air" && terrain.roofs) {
        const cf = standingCell(terrain, from.x, from.z, "air", from.y).cell?.eaveCeiling;
        const ct = standingCell(terrain, to.x, to.z, "air", to.y).cell?.eaveCeiling;
        if ((cf === undefined) !== (ct === undefined)) {
            const other = cf !== undefined ? to : from;
            const ceiling = (cf ?? ct)!;
            if (other.y > ceiling + 0.05 && terrain.roofs.top(other.x, other.z) !== null) return "altitude";
        }
    }
    // (PC-FEEL: in a tank, its glass is its wall, whole: never out of it nor into it; what it stands in (a building, a
    // garden room, its display, the hall) is no wall to it there. `water-tanks.ts`.)
    const tanks = terrain.tanks;
    if (tanks) {
        const tf = TANK_PATH.has(from.mode) ? tanks.tankAt(from.x, from.z, from.y) : null;
        const tt = TANK_PATH.has(to.mode) ? tanks.tankAt(to.x, to.z, to.y) : null;
        if (tf || tt) {
            if (tf !== tt || !tt || !tf) return "terrain";
            const rr = Math.min(a.radius + pad, tt.hw * 0.5, tt.hd * 0.5);
            if (!TankIndex.inside(tt, to.x, to.z, rr) && TankIndex.inside(tf, from.x, from.z, rr)) return "terrain";
            return null;
        }
    }
    const solids = terrain.solids;
    if (!solids || a.radius <= 0) return null;
    const body = {radius: a.radius + pad, height: a.height};
    const inside = new Set<Solid>(solids.touching(from.x, from.z, from.y, body));
    const drawn = drawnRocksOf(terrain);
    const skip = inside.size || lip || drawn ? (s: Solid) => inside.has(s) || Boolean(lip?.(s)) || isDrawnPart(drawn, s) : null;
    const hit = solids.sweep(from.x, from.z, to.x, to.z, (f) => from.y + (to.y - from.y) * f, skip ? {...body, skip} : body);
    if (hit) return "terrain";
    // (The drawn rocks as drawn, `drawnRockWall`: a lip it scrambles onto is its floor.)
    return drawnRockWall(terrain, from, to, (f) => from.y + (to.y - from.y) * f, a.height, scramble ?? -Infinity, body.radius) ? "terrain" : null;
}

/** Sample a straight step every metre (and its end), calling `visit` with each point; false stops. */
export function walkLine(x0: number, z0: number, x1: number, z1: number, visit: (x: number, z: number, f: number) => boolean): boolean {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(d / 0.9));
    for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        if (!visit(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, f)) return false;
    }
    return true;
}

export function terrainGround(t: Terrain, x: number, z: number): number {
    return t.height(x, z);
}

/**
 * Whether a rise between two points is a room's threshold (PC-FEEL, `indoors.ts`): one indoors and the other not, or
 * both indoors, the floor no more than `THRESHOLD_M` over or under the ground at its door. Stepped over, as a kerb.
 */
export function overThreshold(hereIndoor: boolean, thereIndoor: boolean, here: number, there: number): boolean {
    return (hereIndoor || thereIndoor) && Math.abs(here - there) <= THRESHOLD_M;
}

/**
 * Where a body drawn at (x, y, z) stands to start on its feet there (PC-FEEL, coordinator 70, 2026-12-04: "a start at its
 * real spot indoors"): on its room's floor indoors (`indoors.ts`), on a roof, or (a clinger) held on a building's face
 * (`wall-cling.ts`), where its kind may be; null where it stands on none of them (the ordinary start rule). `indoor`:
 * the first: a body drawn indoors starts there whatever its mode was (never flying about inside the walls).
 */
export function standingStart(a: Abilities, facts: AnimalFacts, terrain: Terrain, x: number, z: number, y: number | undefined): {mode: "ground"; x: number; y: number; z: number; indoor: boolean} | null {
    if (y === undefined || !Number.isFinite(y)) return null;
    const stand = standingCell(terrain, x, z, "ground", y);
    const c = stand.cell;
    if (c && (c.indoor !== undefined || c.onRoof) && cellAllows(a, facts, "ground", c, stand.ground, stand.ground).ok) return {mode: "ground", x, y: stand.ground, z, indoor: c.indoor !== undefined};
    if (a.clings) {
        // (Drawn on a wall by its middle, a hand off the face: held on the face there, `wallHold` out from it.)
        const hold = wallHold(a);
        const face = wallFaceNear(terrain, x, z, y, hold + START_FACE_M);
        if (face && face.d >= hold - WALL_SLACK_M) {
            const hx = x - face.nx * (face.d - hold);
            const hz = z - face.nz * (face.d - hold);
            const cell = terrain.cell(hx, hz);
            const ground = terrain.height(hx, hz);
            if (cell && onWallFace(terrain, a, hx, hz, y) && cellAllows(a, facts, "ground", {...cell, flags: cell.flags & ~CELL.BLOCKED}, ground, ground).ok) return {mode: "ground", x: hx, y, z: hz, indoor: false};
        }
    }
    return null;
}

/** A clinger drawn this far (m) past its hold off a building's face starts held on it (its middle drawn out from its feet). */
export const START_FACE_M = 0.3;
