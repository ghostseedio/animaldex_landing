/**
 * The movement rules both sides share (design §4.3–4.5): which modes a species has, how fast it may go in each, where
 * each mode is allowed, and how long the switches between them take. The page's controller (`movement.ts`) moves by
 * them; the server's validator (`validate.ts`) checks every pose against them with a small tolerance.
 *
 * Pure.
 */

import type {Abilities} from "@/ark-control/species";
import {maxSlopeFor, PADDLE_LIMIT_M, BURROW_DEPTH_M} from "@/ark-control/species";
import {CELL, penKind, type Terrain, type TerrainCell} from "@/ark-control/terrain";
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
     * Its pen in the island's terrain (`Terrain.penOf`): a zoo animal's enclosure's (null when the terrain doesn't know
     * it: it can't move); a farm animal's own farm's, by its container, when known (else it may go on any farm's land).
     */
    pen?: number | null;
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
            return a.climb * wf;
        case "burrow":
            return a.burrow * wf;
        case "strait":
            return Math.max(a.fly, a.swim);
        default:
            return 0;
    }
}

/** The fastest it can go in any mode it has (for the 1 s window and the teleport check). */
export function topSpeed(a: Abilities): number {
    return Math.max(a.sprint, a.run, a.walk, a.swim, a.fly, a.diver ? a.dive : 0, a.climb, a.paddle, 0.3);
}

/** The world surface over a cell (the water's own surface, else the ground). */
export function surfaceY(cell: TerrainCell): number {
    return cell.depth > 0 ? cell.surface ?? cell.height + cell.depth : cell.height;
}

/** What a flight keeps above over a cell (the ground, a drawn rock's top or a roof), at least the water's surface. */
export function flightFloorY(cell: TerrainCell, ground: number): number {
    return Math.max(ground, surfaceY(cell), cell.floor ?? -Infinity);
}

/** A flyer over another pen than its own clears a fence this far over its top (m): over a net or a roof, never. */
export const FENCE_CLEAR_M = 1;

export type CellVerdict = {ok: true} | {ok: false; reason: "terrain" | "depth" | "altitude" | "mode" | "enclosure" | "bounds"};

/**
 * Whether the animal may be at this cell in this mode at height y (the server checks every cell a step crosses).
 * `ground` is the ground's height at the point.
 */
export function cellAllows(a: Abilities, facts: AnimalFacts, mode: Mode, cell: TerrainCell | null, y: number, ground: number): CellVerdict {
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
        const over = mode === "air" && !cell.penRoofed && cell.penCeiling !== undefined && y > cell.penCeiling + FENCE_CLEAR_M;
        if (!over) return {ok: false, reason: "enclosure"};
    }
    const water = cell.depth;
    const level = surfaceY(cell);
    switch (mode) {
        case "ground":
            if (!a.land) return {ok: false, reason: "mode"};
            if (cell.flags & CELL.BLOCKED) return {ok: false, reason: "terrain"};
            if (water > 0.05) return {ok: false, reason: "depth"};
            return {ok: true};
        case "wade":
            if (!a.land) return {ok: false, reason: "mode"};
            if (cell.flags & CELL.BLOCKED) return {ok: false, reason: "terrain"};
            if (water > a.wadeDepth + 0.05) return {ok: false, reason: "depth"};
            return {ok: true};
        case "paddle":
            if (!(a.canSwim && !a.gills) && !a.paddles) return {ok: false, reason: "mode"};
            if (water <= 0) return {ok: false, reason: "depth"};
            if (y < level - Math.max(0.6 * a.D, 0.3) - 0.1 || y > level + 0.3) return {ok: false, reason: "depth"};
            return {ok: true};
        case "swim": {
            if (!a.canSwim) return {ok: false, reason: "mode"};
            if (water <= 0) return {ok: false, reason: "depth"};
            // Fish are never out of water: deep enough to cover them, and their middle under the surface.
            if (a.gills && water < 0.6 * a.D * 0.5) return {ok: false, reason: "depth"};
            const top = a.gills ? level - Math.min(0.3 * a.D, water * 0.5) : level + 0.2;
            if (y > top + 0.1 || y < ground - 0.15) return {ok: false, reason: "depth"};
            return {ok: true};
        }
        case "air": {
            if (!a.canFly) return {ok: false, reason: "mode"};
            // Over what it flies over: its ceiling counts from a roof or a rock as from the ground, and it never flies
            // into either (the cell's flight floor, `world-sampler.ts` flightFloor).
            const floor = flightFloorY(cell, ground);
            if (y > floor + a.flightCeiling + 0.5) return {ok: false, reason: "altitude"};
            if (y < ground - 0.1 || y < floor - 0.25) return {ok: false, reason: "altitude"};
            return {ok: true};
        }
        case "climb":
            if (!a.canClimb) return {ok: false, reason: "mode"};
            if (!(cell.flags & CELL.CLIMB) && !(cell.flags & CELL.WALK)) return {ok: false, reason: "terrain"};
            if (y > ground + Math.max(cell.climbTop, 0) + 0.3 || y < ground - 0.2) return {ok: false, reason: "altitude"};
            if (!(cell.flags & CELL.CLIMB) && y > ground + 0.5) return {ok: false, reason: "altitude"};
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
    if (!modes.has(to)) return false;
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

/** How steep a step may climb (rise over run) and drop (m), on foot. */
export function stepLimits(a: Abilities, zone: ArkZone): {up: number; drop: number} {
    return {up: maxSlopeFor(zone), drop: Math.max(1, 1.5 * a.D)};
}

/** The paddle limit for a non-swimmer (m of deep water per crossing). */
export function paddleLimit(a: Abilities): number {
    return a.canSwim ? Infinity : a.paddles ? PADDLE_LIMIT_M : 0;
}

/** The mode a point's cell calls for, for a walker coming onto it (ground, wade, or the water's surface). */
export function waterModeFor(a: Abilities, cell: TerrainCell): Mode | null {
    if (cell.depth <= 0.05) return a.land ? "ground" : null;
    if (a.land && cell.depth <= a.wadeDepth) return "wade";
    if (a.canSwim && a.gills) return "swim";
    if ((a.canSwim && !a.gills) || a.paddles) return "paddle";
    return null;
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
