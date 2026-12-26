/**
 * Animal Bond live autopilot (CONTRACT "Live intents and autopilot" item 3; lane bond-live step 3): where an animal
 * walks for a physical-goal intent, and how the room steers it there. **No second movement system**: the planner only
 * chooses a `ControlInput` (the stick a player would hold). The page's own mover (`movement.ts` stepMover, the code the
 * bots run) turns it into a pose, and the room checks that pose with the same codec and `validatePose` as a client's.
 *
 * - **Goals** (`autopilotGoal`), from the terrain the room already has and the animal's home disc:
 *   - rest → its den, the middle of its home disc;
 *   - join_group → its kind's place: the home disc's middle, where its group's slots are laid out (the room has no NPC
 *     world, so this is the honest approximation);
 *   - hide → the nearest cover: under a drawn crown or among climbable trees, else its den;
 *   - go_to_water → the nearest ground at the water's edge;
 *   - build_nest → its kind's nest site (`nestTarget`, step 5), nesting and denning kinds only.
 *   Only for an animal on its feet (mode ground) that walks: a swimmer or flyer gets no autopilot (its intent is still
 *   the engine's to confirm). A goal it cannot stand on is no goal.
 * - **Steering** (`autoInput`): straight at the goal at a walk. A refused or blocked step, or no progress, turns it
 *   through a fixed list of detours (±45°, ±90°, ±135°), each held for `DETOUR_TICKS`. It arrives within the goal's
 *   radius, then settles (stands still) for `AUTOPILOT_SETTLE_S`. With no progress for `AUTOPILOT_STUCK_S`, or past
 *   `AUTOPILOT_MAX_S`, it gives up the same way: it slows, stops and settles where it is.
 *
 * **Deterministic:** a pure function of the terrain, the start, the goal, the abilities and the tick count. No clock,
 * no Math.random. Pure.
 */

import type {AutopilotIntent} from "@/ark-control/autopilot-intents";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import type {Mode} from "@/ark-control/protocol";
import {cellAllows, type AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {nestProfile, type NestSite} from "@/ark-scene/props/nest-kinds";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";

/** A session's longest run (s): a few minutes at most (CONTRACT). */
export const AUTOPILOT_MAX_S = 180;
/** No nearer to the goal for this long (s): it gives up. */
export const AUTOPILOT_STUCK_S = 12;
/** Standing still at the end (s) before the session is released. */
export const AUTOPILOT_SETTLE_S = 3;
/** At most this many autopilot sessions at once in a room (investigation §2). */
export const AUTOPILOT_MAX_PER_ROOM = 20;
/** Autopilot never takes a room's last 20 % of controller slots: humans first. */
export const AUTOPILOT_ROOM_SHARE = 0.8;
/** How often a room asks the store for new claims (ms). */
export const AUTOPILOT_POLL_MS = 5_000;
/** Claims asked for at once. */
export const AUTOPILOT_CLAIM_LIMIT = 5;
/** The room's tick (s): the planner's fixed step. */
export const AUTO_DT = 0.1;
/** Ticks a detour is held before going straight at the goal again. */
export const DETOUR_TICKS = 15;
const DETOURS = [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];
/** Progress counted only past this (m). */
const PROGRESS_M = 0.3;
/** How far a goal is looked for (m). */
export const GOAL_SEARCH_M = 120;
/** Stick held at a walk: the mover's walk gait, not a run. */
const WALK_AMOUNT = 0.8;

export type AutoGoal = {/** The intent it walks for, or "order" (an Orders walk: `order-plans.ts`). */ intent: AutopilotIntent | "order"; x: number; z: number; /** Arrived within (m). */ r: number};
export type AutoOutcome = "arrived" | "stuck" | "timeout" | "void";
export type AutoPlan = {
    goal: AutoGoal;
    tick: number;
    /** The detour in force (rad off the goal's bearing), until `detourUntil` (tick); its index in the list for the next. */
    detour: number;
    detourUntil: number;
    detourNext: number;
    /** The nearest it has been (m) and the tick it got there. */
    bestD: number;
    bestAt: number;
    phase: "walk" | "settle" | "done";
    settleFrom: number;
    outcome: AutoOutcome | null;
    /** Its pace on this walk (m/s), where the caller knows it: a slow kind's progress is measured by it (absent: as for a brisk walker). */
    pace?: number;
    /** A spot on its way, not the end of it: it doesn't slow down for it. */
    by?: true;
};

export function newPlan(goal: AutoGoal, from: {x: number; z: number}, pace?: number, by = false): AutoPlan {
    return {goal, tick: 0, detour: 0, detourUntil: 0, detourNext: 0, bestD: Math.hypot(goal.x - from.x, goal.z - from.z), bestAt: 0, phase: "walk", settleFrom: 0, outcome: null, ...(pace !== undefined ? {pace} : {}), ...(by ? {by: true as const} : {})};
}

/** A walking animal may stand here (on dry ground its rules allow). */
export function standable(a: Abilities, facts: AnimalFacts, cell: TerrainCell | null): cell is TerrainCell {
    if (!cell || cell.depth > 0 || cell.flags & CELL.BLOCKED || cell.flags & CELL.WATER) return false;
    return cellAllows(a, facts, "ground", cell, cell.height, cell.height).ok;
}

/** Rings out from a point (1 m apart, about a metre between samples), in a fixed order: the first that `want` takes. */
export function ringSearch(from: {x: number; z: number}, maxR: number, want: (x: number, z: number) => boolean): {x: number; z: number} | null {
    if (want(from.x, from.z)) return {x: from.x, z: from.z};
    for (let r = 1; r <= maxR; r++) {
        const n = Math.max(8, Math.ceil(2 * Math.PI * r));
        for (let k = 0; k < n; k++) {
            const ang = (k * 2 * Math.PI) / n;
            const x = from.x + Math.sin(ang) * r;
            const z = from.z + Math.cos(ang) * r;
            if (want(x, z)) return {x, z};
        }
    }
    return null;
}

export type GoalContext = {
    terrain: Terrain;
    a: Abilities;
    facts: AnimalFacts;
    /** Where it is; its height and what it is doing there (on its feet, afloat, on the wing) where the caller knows them. */
    from: {x: number; z: number; y?: number; mode?: Mode};
    home: {x: number; z: number; r: number};
    /** build_nest's site when the caller knows it better; absent: `nestTarget` from its kind's data (step 5). */
    nest?: {x: number; z: number} | null;
    /** It is in the water where it starts (a duck on its pond, a fish): it goes from there by swimming. */
    wet?: boolean;
    /** The farthest a place is any use to it (m: past it, it is not there in time); absent: as far as each is looked for. */
    far?: number;
};

/** Covered: under a drawn crown at least a metre over the ground, or among climbable trees. */
function covered(cell: TerrainCell): boolean {
    return (cell.canopy !== undefined && Number.isFinite(cell.canopy) && cell.canopy > cell.height + 1) || (cell.flags & CELL.CLIMB) !== 0;
}

/** Does its kind nest or den (species data), or neither: then build_nest starts no session (the engine still settles it). */
export function nestKindOf(a: Abilities, facts: AnimalFacts): {kind: "nest"; site: NestSite} | {kind: "den"} | null {
    // (A bird's nest by the scene's species nest data, `props/nest-kinds.ts`: the site its kind builds at; "none" keeps
    // no nest at all, a guillemot's egg on bare rock.)
    if (a.plan.includes("bird")) {
        const site = nestProfile({model_slug: a.slug, name: "", zone: facts.zone}).site;
        return site === "none" ? null : {kind: "nest", site};
    }
    // (Any other kind dens where its behaviour profile roosts in a den or a burrow: a fox's earth, a rabbit's warren.)
    const roost = behaviourProfile(a.slug).roost;
    return roost === "den" || roost === "burrow" ? {kind: "den"} : null;
}

/** How far from its home a nest site is looked for (m): the engine's egg-site rule keeps a nest within reach of its home. */
export const NEST_SEARCH_M = 40;

/**
 * Where a build_nest walk goes (bond-live step 5), the island's own terrain read the way the engine's egg-site rule reads
 * the atlas (bond-engine `nestSpot`: the nearest site of its kind in reach of its home, else its home). Tree sites: the
 * nearest covered ground (a crown over it, or climbable trees) near its home, where it can stand at the foot. Shore, water
 * margin, bank: the nearest standable ground beside water near its home. Ground, ledge, eaves, barn, and dens: its home.
 * Null for a kind that neither nests nor dens. The engine's `nest_built` names the real spot; this is only the walk's goal.
 */
export function nestTarget(g: GoalContext): {x: number; z: number} | null {
    const kind = nestKindOf(g.a, g.facts);
    if (!kind) return null;
    const stand = (x: number, z: number) => standable(g.a, g.facts, g.terrain.cell(x, z));
    const home = () => ringSearch(g.home, 10, stand);
    if (kind.kind === "den") return home();
    switch (kind.site) {
        case "tree_fork":
        case "tree_top":
        case "branch_tip":
        case "trunk_hole":
            return ringSearch(g.home, NEST_SEARCH_M, (x, z) => {
                const c = g.terrain.cell(x, z);
                return standable(g.a, g.facts, c) && covered(c);
            }) ?? home();
        case "shore":
        case "water_margin":
        case "bank":
            return ringSearch(g.home, NEST_SEARCH_M, (x, z) => stand(x, z) && besideWater(g.terrain, x, z)) ?? home();
        default:
            return home();
    }
}

function besideWater(terrain: Terrain, x: number, z: number): boolean {
    if (terrain.depthAt) return terrain.depthAt(x + 1.5, z) > 0 || terrain.depthAt(x - 1.5, z) > 0 || terrain.depthAt(x, z + 1.5) > 0 || terrain.depthAt(x, z - 1.5) > 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = terrain.cell(x + dx * 1.5, z + dz * 1.5);
        if (c && c.depth > 0) return true;
    }
    return false;
}

/** Where it walks for this intent, or null (no goal it can stand on, or no autopilot for this animal or intent). */
export function autopilotGoal(intent: AutopilotIntent, g: GoalContext): AutoGoal | null {
    const {terrain, a, facts} = g;
    if (a.canFly && !a.walk) return null;
    if (!(a.walk > 0)) return null;
    const stand = (x: number, z: number) => standable(a, facts, terrain.cell(x, z));
    const den = () => ringSearch(g.home, 10, stand);
    let at: {x: number; z: number} | null = null;
    let r = 1.5;
    switch (intent) {
        case "rest":
        case "join_group":
            at = den();
            r = intent === "rest" ? 1.5 : Math.max(2, Math.min(g.home.r * 0.25, 6));
            break;
        case "hide":
            at = ringSearch(g.from, Math.min(GOAL_SEARCH_M, 60, g.far ?? 60), (x, z) => {
                const c = terrain.cell(x, z);
                return standable(a, facts, c) && covered(c);
            }) ?? (g.far !== undefined && g.far < 60 ? null : den());
            r = 1;
            break;
        case "go_to_water":
            // (The water first: hardly any spot has it, and it is the cheaper of the two to ask.)
            at = ringSearch(g.from, Math.min(GOAL_SEARCH_M, g.far ?? GOAL_SEARCH_M), (x, z) => besideWater(terrain, x, z) && stand(x, z));
            r = 1;
            break;
        case "build_nest": {
            const nest = g.nest ?? nestTarget(g);
            at = nest ? ringSearch(nest, 6, stand) : null;
            r = 1;
            break;
        }
    }
    return at ? {intent, x: at.x, z: at.z, r} : null;
}

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

/**
 * One tick's stick for the session (`AUTO_DT` s), and the plan after it. `pose` is the server's last accepted pose (the
 * motion's, after any correction). `refused`: the last pose it sent was refused or the mover stopped it short.
 */
export function autoInput(plan: AutoPlan, pose: {x: number; z: number}, refused: boolean): {input: ControlInput; plan: AutoPlan} {
    const p: AutoPlan = {...plan, tick: plan.tick + 1};
    const d = Math.hypot(p.goal.x - pose.x, p.goal.z - pose.z);
    // (A cricket's 5 cm a second is progress too: measured against 30 cm in two seconds it was "stuck" on open ground, and
    // zigzagged through its detours without ever getting anywhere. With its pace known, its own steps are the measure; the
    // wire's centimetre is the least a pose can show.)
    const progress = p.pace === undefined ? PROGRESS_M : Math.min(PROGRESS_M, p.pace * 0.6);
    const idle = p.pace === undefined ? 20 : Math.max(20, Math.ceil(0.03 / Math.max(p.pace * AUTO_DT, 1e-6)));
    const stuckS = Math.max(AUTOPILOT_STUCK_S, idle * AUTO_DT * 3);
    if (p.phase === "walk") {
        if (d <= p.goal.r) {
            p.phase = "settle";
            p.settleFrom = p.tick;
            p.outcome = "arrived";
        } else if (p.tick * AUTO_DT >= AUTOPILOT_MAX_S) {
            p.phase = "settle";
            p.settleFrom = p.tick;
            p.outcome = "timeout";
        } else {
            if (d < p.bestD - progress) {
                p.bestD = d;
                p.bestAt = p.tick;
            } else if ((p.tick - p.bestAt) * AUTO_DT >= stuckS) {
                p.phase = "settle";
                p.settleFrom = p.tick;
                p.outcome = "stuck";
            }
            // (A refused step, or two seconds with no progress: the next detour, held a while.)
            const slow = p.tick - p.bestAt >= idle && p.tick >= p.detourUntil;
            if (p.phase === "walk" && (refused || slow) && p.tick >= p.detourUntil - DETOUR_TICKS + 3) {
                p.detour = DETOURS[p.detourNext % DETOURS.length];
                p.detourNext++;
                p.detourUntil = p.tick + DETOUR_TICKS;
            } else if (p.tick >= p.detourUntil) p.detour = 0;
        }
    }
    if (p.phase === "settle") {
        if ((p.tick - p.settleFrom) * AUTO_DT >= AUTOPILOT_SETTLE_S) p.phase = "done";
        return {input: NO_INPUT, plan: p};
    }
    if (p.phase === "done") return {input: NO_INPUT, plan: p};
    const bearing = Math.atan2(p.goal.x - pose.x, p.goal.z - pose.z) + p.detour;
    // (Slowing over its last two metres, so it walks up to the goal rather than overshooting it; a slow kind over its last two seconds.)
    const amount = p.by ? WALK_AMOUNT : Math.min(WALK_AMOUNT, Math.max(0.35, d / Math.min(2, (p.pace ?? 1) * 2)));
    return {input: {...NO_INPUT, dirX: Math.sin(bearing), dirZ: Math.cos(bearing), amount}, plan: p};
}

/** A void from the engine (or the store's word that the intent is no longer pending): it gives up where it is. */
export function voidPlan(plan: AutoPlan): AutoPlan {
    if (plan.phase !== "walk") return plan;
    return {...plan, phase: "settle", settleFrom: plan.tick, outcome: "void", detour: 0};
}

export const facingGoal = (from: {x: number; z: number}, goal: {x: number; z: number}): number => wrap(Math.atan2(goal.x - from.x, goal.z - from.z));
