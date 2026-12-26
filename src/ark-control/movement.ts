/**
 * The controller's own movement (design §4.1–4.3): from the player's input to the next pose, by the species' abilities
 * and the shared rules (`rules.ts`). The page runs it every frame for its own animal (client prediction); the load
 * test's bots run it too. The server never runs it: it checks the poses that come out of it (`validate.ts`).
 *
 * A real client is never corrected for moving as the rules allow (lane PC-LIVE-TERRAIN, review findings 2, 6 and 11):
 * - braking takes at most `ACCEL_TIME_S` from its fastest (M1), as the server's deceleration allows;
 * - every moment over a mode's cruise (a sprint over its run, a flight over its cruise, a swim over its pace) is paid
 *   from the one bucket, and a burst stops with `BURST_RESERVE_S` left, enough to brake: the server pays at most what
 *   the mover pays (`rules.ts` burstCost);
 * - its gait's label holds for `GAIT_HOLD_S` (a pose taken at a dead stop still says the run it covered ground at: M2);
 * - it remembers its own poses of the last `TRAIL_S` (`trail`) and takes no step whose straight path from any of them
 *   the server would refuse (`rules.ts` pathVerdict, the server's own check): the server checks the poses it is sent,
 *   ten a second, by the straight line between them, where the mover slid round a corner at 60 (M3);
 * - in the air it keeps over the rules' flight floor (a roof's, a rock's top, a deck, as well as the ground and the
 *   water), never lands on what stands there, and is lifted over a rise only a little a step (M4);
 * - on a deck (a bridge, a breakwater: `CELL.DECK`) a walker walks at the deck's height, a swimmer under it.
 *
 * Deterministic for the same inputs. Pure.
 */

import {isDrawnPart} from "@/ark-control/rock-surfaces";
import type {Abilities} from "@/ark-control/species";
import {stepsRound, SPRINT_BURST_S, SPRINT_REFILL_PER_S, ACCEL_TIME_S, BURST_RESERVE_S} from "@/ark-control/species";
import {angleDelta, wrapAngle, type Clip, type Mode, type StartPose, type WirePose} from "@/ark-control/protocol";
import {slopeDeg, snowUnder, tobogganRatio, toboggans} from "@/ark-scene/locomotion/toboggan";
import {CELL, FACE_OVER, rockFaceAt, rockTiltAt, roofPitchAt, roomAir, standingCell, standsOnTop, underEave, ROCK_PROUD, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {insectSteer, SACCADE_START} from "@/ark-scene/locomotion/insect-paths";
import {arcVerdict, burstBand, kerbStep, capFor, swimClimbRate, ceilingBase, ceilingY, cellAllows, canSwitch, fishWater, flightFloorY, leavesBlocked, overThreshold, paddleLimit, pathVerdict, restingY, rockClimb, rockStepOnto, rockStepUp, stepLimits, surfaceY, swimBand, unblocked, OVER_CEILING_SINK, SWITCH_SECONDS, LEAVE_SECONDS, waterModeFor, type AnimalFacts, type PathEnd, type PathFail} from "@/ark-control/rules";
import {restClip, type Signals} from "@/ark-control/meters";
import {leapCooldownOf} from "@/ark-control/ledge-kinds";
import {solidDistance, spansSolid, type Solid} from "@/ark-control/solids";
import {GRAVITY, exitJumpOf, jumpArc, jumpBounds, jumpOf} from "@/ark-control/jump";
import {porpoiseLaunchVy, porpoiseLeap} from "@/ark-scene/locomotion/wing-swim";
import {ISLANDS} from "@/ark-control/islands";
import {onRoomFace, onWallFace, wallStep} from "@/ark-control/wall-cling";
import {silkStart, silkStep, SILK_PITCH, SILK_PLUMB_M, type SilkLine} from "@/ark-control/silk-drop";
import {seaCurrentAt, withCurrent} from "@/ark-control/seahorse";

export {leapAllows, restingY} from "@/ark-control/rules";

export type ControlInput = {
    /** The way the player wants to go, in world space (a unit vector, or zero), and how hard (0–1). */
    dirX: number;
    dirZ: number;
    amount: number;
    run: boolean;
    sprint: boolean;
    stalk: boolean;
    /** −1…1: down or up (a swimmer's depth, a flyer's climb, a climber's way along the trunk). */
    vertical: number;
    /** Edges (pressed this frame). */
    takeoff: boolean;
    land: boolean;
    dig: boolean;
    climb: boolean;
    /** Held: flap (a flyer) rather than glide; dive (a raptor's stoop, a seabird's plunge). */
    flap: boolean;
    dive: boolean;
    /** Edge: a jump (on foot: a ballistic arc by its kind, `jump.ts`). */
    jump?: boolean;
    /**
     * With `jump`: it rises in place until its feet are this high (m), then goes on: a ledge jumper at a face's foot
     * springing up onto the ledge over it (`ledge-jump.ts`). Its arc is its standing jump's, inside the server's bounds.
     */
    ledgeUp?: number;
    /**
     * It turns where it stands: an animal on its feet steps round to `dirX`, `dirZ` and goes nowhere (its gait's label while
     * it turns). One without legs, or in the water, turns as it moves (`amount`), as before. An order's spin and its turns:
     * no player's stick asks for it.
     */
    pivot?: boolean;
    /** An order's walk: it keeps to its feet, going round a trunk it comes to, never up it by walking into it. */
    feet?: boolean;
};

export const NO_INPUT: ControlInput = {dirX: 0, dirZ: 0, amount: 0, run: false, sprint: false, stalk: false, vertical: 0, takeoff: false, land: false, dig: false, climb: false, flap: false, dive: false};

export type MoverState = WirePose & {
    /** Seconds since control began (the mover's own clock). */
    t: number;
    /** Vertical speed (m/s). */
    vy: number;
    /** A switch of mode is under way until this time (s). */
    switchUntil: number;
    sprintTokens: number;
    /** Deep water paddled since it last stood (a non-swimmer's limit). */
    paddled: number;
    /**
     * PC-FEEL #10: how often its body has turned over an edge onto or off a room's ceiling (`wall-cling.ts` roomWallStep,
     * its yaw turned by π). The page's view turns over with each, so the stick held as it was goes on the way it was
     * going: up a wall and on across the ceiling away from it, over the far edge and on down head first.
     */
    turnOvers?: number;
    /** PC-FEEL #10: a spider on its dragline (`silk-drop.ts`): where it is made fast and the floor under it. */
    silk?: SilkLine;
    /** Why the last step was stopped short (for the HUD's notices), or null. */
    blocked: "cant_swim" | "cant_climb" | "terrain" | "steep" | "pen" | "paddle" | null;
    /** True when the last step went down a slope too steep to come back up (the HUD warns). */
    oneWayDrop: boolean;
    /** Its own poses of the last `TRAIL_S` (each frame's end), oldest first: the server's straight lines start there. */
    trail?: Array<PathEnd & {t: number}>;
    /** The fastest gait it was in over the last `GAIT_HOLD_S`, and until when it holds (its label covers it). */
    gaitHold?: {clip: Clip; until: number} | null;
    /** In a jump's arc (mode "ground", clip "leap", `vy` its climb), and when the next may start (s). A porpoising
     * swimmer's leap is the same arc out of the water (mode "swim", clip "leap"). */
    leaping?: boolean;
    /** A flying insect in the middle of a saccade (a snap of heading, `insect-paths.ts`). */
    saccade?: boolean;
    /** Out of the water in a leap (`hopOut`): the highest top of a rock, a log or a pool's rim it scrambles onto (m). */
    scramble?: number | null;
    /** A porpoising run: the distance swum fast at the surface since its last leap (m). */
    porpoiseRun?: number;
    leapReady?: number;
    /** Lane TURKEY: when its flight began (its take-off), and the earliest it may take off again after a burst flyer's
     *  flight (`Abilities.airMost`). */
    airSince?: number;
    airRest?: number;
    /** In a leap that rises in place to this height before it goes on (`ControlInput.ledgeUp`), or null. */
    ledgeUp?: number | null;
    /** How fast it is turning now (rad/s): a turn builds and eases off rather than snapping (`easedTurn`). */
    yawRate?: number;
    /**
     * Its x and z are on the wire's grid (the pose the server is sent is exactly the mover's: lane PC-EDGES); what a
     * step moved past the grid point it was put on is carried into its next step (a slow animal moves less than a
     * centimetre a frame), or null.
     */
    carry?: {x: number; z: number} | null;
    /**
     * SEAHORSE (the owner, 12-05): an upright swimmer holding on with its tail (`seahorse.ts`; the page's F, or idle by a
     * stem): where it holds. Held, it stays there (clip `perch`, mode `swim`) until it is moved; off its hold it drifts.
     */
    hold?: {x: number; y: number; z: number; on: "stem" | "bed"; /** On a stem: the heading it turns to, its back to the stem. */ face?: number | null} | null;
};

/** How long the mover remembers its own poses (s): longer than the gap between two poses the page sends (0.1 s). */
export const TRAIL_S = 0.25;
const TRAIL_MAX = 48;
/** How long a gait's label holds after it slows (s): longer than one pose's 0.1 s. */
export const GAIT_HOLD_S = 0.12;
/** The mover keeps this much further off every solid than the server asks (m): the wire rounds to the centimetre. */
export const SOLID_PAD_M = 0.02;
/** A burst starts only with this much in the bucket (s), and stops at `BURST_RESERVE_S`: no flicker at the edge. */
const BURST_START_S = 0.6;
/** Under water a rising bottom may lift it at most a quarter of its swimming speed, or this (m/s); else the step is refused. */
const SWIM_LIFT_M_S = 0.3;
/** In the air it may be lifted at most this much a step over a rise (m), or the step is refused. */
const AIR_LIFT_M = 0.02;


/**
 * The owner, 2026-12-01: "they make too sharp turns". A turn toward where it is steered, as an animal makes one: its rate
 * builds and eases off as it comes round (no snap to full rate, no stop dead), and at a run it turns wider than at a
 * walk. Never faster than its kind's turn rate (the validator's bound).
 */
function easedTurn(a: Abilities, s: MoverState, want: number, dt: number, share = 1): {yaw: number; rate: number; dyaw: number} {
    const turn = angleDelta(s.yaw, want);
    const run = Math.min(Math.max((s.speed - a.walk) / Math.max(a.run - a.walk, 0.1), 0), 1);
    const cap = a.turnRate * share * (1 - 0.4 * run);
    const desired = Math.max(-cap, Math.min(cap, turn * 4));
    const rate = approach(s.yawRate ?? 0, desired, a.turnRate * share * 6 * dt);
    let dyaw = rate * dt;
    if (Math.abs(dyaw) > Math.abs(turn) && Math.sign(dyaw) === Math.sign(turn)) dyaw = turn;
    return {yaw: wrapAngle(s.yaw + dyaw), rate: dyaw / Math.max(dt, 1e-3), dyaw};
}

export type MoveContext = {
    a: Abilities;
    facts: AnimalFacts;
    terrain: Terrain;
    sig: Signals | null;
    /** Eased turns, take-offs and landings (the practice room's steering, the owner 2026-12-01); the live mover as before without. */
    smooth?: boolean;
    /**
     * The other animals' bodies near a point now, as the page draws them (lane SURFACES, the owner 2026-12-02: "animals
     * are able to walk through each other e.g. bird through elephant"): each its capsule (`collide/bodies.ts` bodyShape:
     * a segment along its spine, its half width round it) from its feet to its height, in this terrain's frame. A step
     * that takes its body deeper into one is refused (`intoBody`); one that walked into it may always walk out. The
     * page's alone: the server does not run the scene's schedules, so it never knows where the island's other animals
     * are drawn, and this only ever shortens a step, so the server never corrects a pose for it. Absent: none.
     */
    bodies?: ((x: number, z: number, reach: number) => readonly Solid[]) | null;
    /**
     * False: no wire (practice's room, which nothing checks over a wire): its x and z stay floats. By default they are on
     * the island's wire grid, as the server reads them (lane PC-EDGES).
     */
    wire?: false;
};

export function startMover(start: StartPose, ctx: MoveContext): MoverState {
    return {
        x: start.x,
        y: start.y,
        z: start.z,
        yaw: start.yaw,
        pitch: 0,
        roll: 0,
        mode: start.mode,
        clip: "idle",
        speed: 0,
        t: 0,
        vy: 0,
        switchUntil: 0,
        sprintTokens: SPRINT_BURST_S,
        paddled: 0,
        blocked: null,
        oneWayDrop: false,
        trail: [{x: start.x, y: start.y, z: start.z, mode: start.mode, t: 0}],
        gaitHold: null
    };
}

const approach = (value: number, target: number, step: number) => (value < target ? Math.min(value + step, target) : Math.max(value - step, target));

/** How fast it may brake in a mode (m/s²): from its fastest to a stop in `ACCEL_TIME_S`, the server's deceleration. */
function brakeRate(a: Abilities, mode: Mode): number {
    return Math.max(capFor(a, mode, "sprint", null), capFor(a, mode, "run", null), 0.3) / ACCEL_TIME_S;
}

/** Whether there is enough in the bucket for a burst: to start one, or to keep one going. */
function canBurst(tokens: number, going: boolean): boolean {
    return tokens > (going ? BURST_RESERVE_S : BURST_START_S);
}

/** The gait it asks for (its target speed's cap). */
function gaitClip(a: Abilities, input: ControlInput, sig: Signals | null, tokens: number, speed: number): Clip {
    const noRun = sig?.noRun ?? false;
    if (input.stalk) return "stalk";
    if (input.sprint && !noRun && a.sprint > 0 && canBurst(tokens, speed > a.run + 1e-6)) return "sprint";
    if ((input.run || input.sprint) && !noRun && a.run > 0) return "run";
    // (Lane SURFACES, resume14 item 2.5: a snake with no run of its own hurries at its walk: its gait on sand, `sidewind.ts`.)
    if ((input.run || input.sprint) && !noRun && a.hurries) return "run";
    return "walk";
}

const GAIT_RANK: Partial<Record<Clip, number>> = {idle: 0, stalk: 1, walk: 2, run: 3, sprint: 4};

/** Its gait's label: the one at its speed, or the faster one it held in the last `GAIT_HOLD_S` (M2). */
function heldGait(next: MoverState, gait: Clip): Clip {
    const hold = next.gaitHold && next.t < next.gaitHold.until ? next.gaitHold : null;
    if (!hold || (GAIT_RANK[gait] ?? 0) >= (GAIT_RANK[hold.clip] ?? 0)) {
        if ((GAIT_RANK[gait] ?? 0) > 0) next.gaitHold = {clip: gait, until: next.t + GAIT_HOLD_S};
        else if (!hold) next.gaitHold = null;
        return gait;
    }
    return hold.clip;
}

/**
 * Whether it may be at `to`: the path there from where it is and from every pose of its trail (the server's straight
 * lines from the poses it was sent) passes the server's own check, a little further off every solid.
 */
function pathClear(s: MoverState, to: PathEnd, ctx: MoveContext): PathFail | null {
    const {a, facts, terrain} = ctx;
    const unit = gridOf(ctx);
    // (Both ends as the server reads them: the wire's grid. At a shore the mover creeps up to a cell's edge; a millimetre
    // short of it is a centimetre past it on the wire: lane PC-EDGES.)
    const end = onWire(to, unit);
    const here = onWire({x: s.x, y: s.y, z: s.z, mode: s.mode}, unit);
    const first = pathVerdict(a, facts, terrain, here, end, SOLID_PAD_M);
    if (first) return first;
    for (const p of s.trail ?? []) {
        const w = onWire(p, unit);
        if (w.x === here.x && w.z === here.z && w.y === here.y && w.mode === here.mode) continue;
        const v = pathVerdict(a, facts, terrain, w, end, SOLID_PAD_M);
        if (v) return v;
    }
    return null;
}

/** A coordinate on the wire's grid (as `decodeBinary` gives it back). */
export function onGrid(v: number, unit: number): number {
    return unit > 0 ? Math.round(v / unit) * unit : v;
}

/** Where a step from `s` going (dx, dz) ends, as a float, with what the grid carried from its last step. */
function stepEnd(s: MoverState, dx: number, dz: number): {x: number; z: number} {
    return {x: s.x + (s.carry?.x ?? 0) + dx, z: s.z + (s.carry?.z ?? 0) + dz};
}

/** Put `next` at a step's end on the grid, carrying what the grid left over. */
function placeOnGrid(next: MoverState, x: number, z: number, unit: number): void {
    next.x = onGrid(x, unit);
    next.z = onGrid(z, unit);
    next.carry = {x: x - next.x, z: z - next.z};
}

/** The wire's grid for x and z on this island (m: `islands.ts`); y's is always 1 cm. */
export function wireUnit(terrain: Pick<Terrain, "island">): number {
    return ISLANDS[terrain.island]?.unit ?? 0.01;
}

/** The mover's grid: the wire's, or none (0: floats) where nothing is sent over one. */
function gridOf(ctx: MoveContext): number {
    return ctx.wire === false ? 0 : wireUnit(ctx.terrain);
}

/**
 * A pose as the server decodes it (`protocol.ts` encodePose / decodeBinary): x and z on the island's grid, y to the
 * centimetre. The mover keeps its own pose in floats (a slow animal moves less than a centimetre a frame) and checks
 * every path by these ends, the server's (lane PC-EDGES).
 */
export function onWire<T extends {x: number; y: number; z: number}>(p: T, unit: number): T {
    if (unit <= 0) return p;
    return {...p, x: Math.round(p.x / unit) * unit, z: Math.round(p.z / unit) * unit, y: Math.round(p.y * 100) / 100};
}

const blockedBy = (fail: PathFail): MoverState["blocked"] => (fail === "enclosure" ? "pen" : fail === "depth" ? "cant_swim" : "terrain");

/** The gait it is actually in at this speed (slowing from a run it is still running): the label the server caps by. */
export function gaitAtSpeed(a: Abilities, speed: number, wanted: Clip): Clip {
    if (wanted === "run" && a.hurries) return "run";
    if (wanted === "stalk" && speed <= a.walk * 0.5 + 1e-6) return "stalk";
    if (speed <= a.walk + 1e-6) return "walk";
    if (a.run > 0 && speed <= a.run + 1e-6) return "run";
    return a.sprint > 0 ? "sprint" : "run";
}

/** A jump starts from its feet on what it stands on, within this (m): not in a fall off an edge. */
export const JUMP_FEET_M = 0.05;

/** The longest stretch one step may cover (m): the server checks every metre of a step, so the mover never jumps one. */
export const MAX_STEP_M = 0.8;

/**
 * One frame of the controller's animal: split into steps of at most 0.8 m (a slow frame never skips a trunk or a
 * fence). Its trail gains the frame's end; moved by its caller since its last frame (a correction), it starts again.
 */
export function stepMover(s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const last = s.trail?.[s.trail.length - 1];
    const moved = !last || last.x !== s.x || last.z !== s.z || last.y !== s.y || last.mode !== s.mode;
    const trail = moved ? [{x: s.x, y: s.y, z: s.z, mode: s.mode, t: s.t}] : s.trail!.filter((p) => s.t + dt - p.t <= TRAIL_S);
    // (Put somewhere by its caller, a correction: nothing carries over from before.)
    if (moved) s = {...s, carry: null};
    const fastest = Math.max(ctx.a.sprint, ctx.a.run, ctx.a.walk, ctx.a.swim, ctx.a.fly * 2, ctx.a.diver ? ctx.a.dive : 0, s.speed, 0.1);
    const n = Math.min(Math.ceil((fastest * dt) / MAX_STEP_M), 8);
    let state: MoverState = {...s, trail};
    // (Presses happen once: on the first step.)
    // (An eased landing is held, not pressed: let go after the first, a quick bird's slow frames only glided, and never came down.)
    const held = {...input, takeoff: false, land: Boolean(ctx.smooth && input.land), dig: false, climb: false, jump: false};
    for (let i = 0; i < Math.max(n, 1); i++) state = stepOnce(state, i === 0 ? input : held, dt / Math.max(n, 1), ctx);
    const kept = trail.slice(Math.max(0, trail.length + 1 - TRAIL_MAX));
    kept.push({x: state.x, y: state.y, z: state.z, mode: state.mode, t: state.t});
    return {...state, trail: kept};
}

function stepOnce(s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const {a, sig} = ctx;
    const t = s.t + dt;
    const next: MoverState = {...s, t, blocked: null, oneWayDrop: false, carry: null};
    const {cell: cellHere, ground: groundHere} = standingCell(ctx.terrain, s.x, s.z, s.mode, s.y);
    if (!cellHere || sig?.held) {
        next.speed = approach(s.speed, 0, brakeRate(a, s.mode) * dt);
        // (PC-FEEL: worn out in the water it rests at the surface, floating, never a land animal's lie: `restClip`.)
        next.clip = sig?.lying ? restClip(s.mode) : "idle";
        return next;
    }
    // (PC-FEEL #10: a spider on its dragline: down it, up it, or hanging; put elsewhere by a correction, off it.)
    if (s.silk) {
        if (s.mode === "ground" && Math.hypot(s.x - s.silk.x, s.z - s.silk.z) <= SILK_PLUMB_M) return finishSilk(next, s, s.silk, input, dt, ctx);
        delete next.silk;
    }
    const switching = t < s.switchUntil;
    // (A porpoising swimmer's leap is its own arc, in `finishSwim`.)
    if (s.leaping && s.mode !== "swim") return finishLeap(next, s, dt, ctx);
    // A jump: on foot, off the ground, when its kind jumps and the last has had its cooldown (exhausted: none).
    // (Not from a roof: it takes off from there, `standingCell`.)
    // (On its feet only, never falling off an edge: a frog off a boulder's top with Space pressed was set down on the ground
    // under it in one step and leapt from there, the server's leap from the last pose's ground refused, PC-FEEL 12-05.)
    if (input.jump && s.mode === "ground" && s.y - groundHere <= JUMP_FEET_M && !cellHere.onRoof && !switching && t >= (s.leapReady ?? 0) && !sig?.noRun && !onWallFace(ctx.terrain, a, s.x, s.z, s.y) && !onRoomFace(ctx.terrain, a, s.x, s.z, s.y)) {
        const j = jumpOf(a);
        if (j) {
            const arc = jumpArc(j, s.speed, Math.max(a.run, a.walk));
            const moving = input.amount > 0.05;
            next.yaw = moving ? Math.atan2(input.dirX, input.dirZ) : s.yaw;
            // (Facing a long way off where it was going: it turns as far as its turn rate allows in the take-off.)
            const turn = angleDelta(s.yaw, next.yaw);
            const most = a.turnRate * 0.1;
            next.yaw = wrapAngle(s.yaw + Math.max(-most, Math.min(most, turn)));
            next.leaping = true;
            next.scramble = null;
            next.vy = arc.vy;
            next.speed = arc.vh;
            next.clip = "leap";
            next.y = groundHere;
            next.ledgeUp = input.ledgeUp ?? null;
            return finishLeap(next, next, dt, ctx);
        }
    }

    // Mode switches the player asks for (their clip plays for its length before it may go fast).
    if (!switching) {
        // (Not from under a rock's raised flight floor beside it: it would pop onto the top, `airStep`.)
        if (input.takeoff && a.canFly && s.mode !== "air" && t >= (s.airRest ?? 0) && canSwitch(a, s.mode, "air", cellHere, s.y, groundHere) && flightFloorY(cellHere, groundHere) <= s.y + 0.3) {
            next.mode = "air";
            next.clip = "takeoff";
            next.airSince = t;
            next.switchUntil = t + (SWITCH_SECONDS.air ?? 0.6);
            // (From standing: its climb builds over the take-off, not a leap into the air: the owner, 2026-12-01.)
            if (!ctx.smooth) {
                next.vy = Math.max(a.fly * 0.4, 1);
                return finishAir(next, s, input, dt, ctx);
            }
            next.vy = 0;
            return finishAir(next, {...s, vy: 0}, input, dt, ctx);
        }
        if (input.dig && a.canBurrow && s.mode === "ground" && cellHere.flags & CELL.SOIL) {
            next.mode = "burrow";
            next.clip = "burrow";
            next.switchUntil = t + (SWITCH_SECONDS.burrow ?? 1);
            next.speed = 0;
            next.y = groundHere - 0.6;
            return next;
        }
        if (input.dig && s.mode === "burrow" && canSwitch(a, "burrow", "ground", cellHere, s.y, groundHere)) {
            next.mode = "ground";
            next.clip = "emerge";
            next.switchUntil = t + (LEAVE_SECONDS.burrow ?? 1);
            next.speed = 0;
            next.y = groundHere;
            return next;
        }
        // (The owner, 2026-12-03: "make it climb automatically when walking into a tree": a climber pushed on into what it
        // holds on to (a trunk, a rock's or a cliff's face, a post) takes hold and climbs, no button: `holdAhead`. Forward
        // goes up, back comes down and steps off at the foot: `finishClimb`. A big cat that only scrambles (`climbTopM`) goes
        // up when it means to (Hunt's scramble at a prey up a tree, or the climb key), never by running into a trunk.)
        if (a.canClimb && s.mode === "ground" && cellHere.flags & CELL.CLIMB && (input.climb ? holdAt(ctx, s.x, s.z) : !input.feet && a.climbTopM === undefined && input.amount > AUTO_CLIMB_PUSH && holdAhead(ctx, s.x, s.z, s.y, input.dirX, input.dirZ))) {
            next.mode = "climb";
            next.clip = "climb";
            next.switchUntil = t + (SWITCH_SECONDS.climb ?? 0.25);
            next.speed = 0;
            return next;
        }
        if (input.climb && s.mode === "climb" && s.y - groundHere < 0.4) {
            next.mode = "ground";
            next.clip = "idle";
            next.y = groundHere;
            return next;
        }
    }

    switch (s.mode) {
        case "air":
        case "strait":
            return finishAir(next, s, input, dt, ctx);
        case "swim":
            return finishSwim(next, s, input, dt, ctx);
        case "climb":
            return finishClimb(next, s, input, dt, ctx, groundHere, cellHere);
        case "burrow":
            if (switching) return next;
            return finishSurface(next, s, input, dt, ctx, "burrow");
        default:
            if (switching && s.clip === "emerge") return next;
            return finishSurface(next, s, input, dt, ctx, s.mode);
    }
}

/** In a jump's arc: forward at its speed, up then down under gravity; stopped by what it hits; down where it can stand. */
function finishLeap(next: MoverState, s: MoverState, dt: number, ctx: MoveContext): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const vy = s.vy - GRAVITY * dt;
    const y = s.y + ((s.vy + vy) / 2) * dt;
    const unit = gridOf(ctx);
    // (Rising in place at a face's foot until its feet clear the ledge, `ledgeUp`; then on over it.)
    const rising = s.ledgeUp !== undefined && s.ledgeUp !== null && y < s.ledgeUp;
    next.ledgeUp = rising ? s.ledgeUp : null;
    const on = rising ? 0 : next.speed;
    const end = stepEnd(s, Math.sin(next.yaw) * on * dt, Math.cos(next.yaw) * on * dt);
    let nx = onGrid(end.x, unit);
    let nz = onGrid(end.z, unit);
    // (Where it comes down, a deck holds it up.)
    // (Where it comes down, a deck holds it up, and a rock's or a log's top under its feet: `standingCell`.)
    let {cell, ground} = standingCell(terrain, nx, nz, "ground", y);
    // (Rising in place under its ledge it goes through nothing it was not in: no verdict, so its run on over the ledge is
    // kept. Lane SURFACES for PC-FEEL, 12-06: hopping out from the water at a bank's face, the column it rose in read
    // the bank's top as its ground, the rise was a "terrain" hit and its speed was zeroed: it came down in the water.)
    const hit = rising ? null : arcVerdict(a, facts, terrain, onWire({x: s.x, y: s.y, z: s.z, mode: "ground"}, unit), onWire({x: nx, y, z: nz, mode: "ground"}, unit), SOLID_PAD_M, s.scramble);
    if (hit) {
        // It hit something: it drops where it is.
        next.blocked = hit === "enclosure" ? "pen" : "terrain";
        next.speed = 0;
        nx = s.x;
        nz = s.z;
        ({cell, ground} = standingCell(terrain, nx, nz, "ground", y));
    }
    if (hit) {
        next.x = nx;
        next.z = nz;
    } else placeOnGrid(next, end.x, end.z, unit);
    next.vy = vy;
    next.pitch = -Math.atan2(vy, Math.max(next.speed, 0.5)) * 0.4;
    next.roll = 0;
    next.clip = "leap";
    if (vy < 0 && cell && y <= Math.max(ground, surfaceY(cell))) {
        // Down: on its feet, wading or in the water, as the cell has it (a non-swimmer that can't be there lands back).
        const mode = waterModeFor(a, cell) ?? "ground";
        next.mode = mode;
        next.y = restingY(a, mode, cell, ground, Math.min(y, surfaceY(cell)));
        next.vy = 0;
        next.leaping = false;
        next.scramble = null;
        next.leapReady = next.t + leapCooldownOf(a.slug);
        next.speed = Math.min(next.speed, capFor(a, mode, "run", sig));
        next.pitch = 0;
        next.clip = next.speed > 0.05 ? (mode === "ground" ? "run" : "walk") : "idle";
        return next;
    }
    // (Still in the air: over the ground or a deck, never lifted onto a top it was checked under: the arc's own height.)
    const floor = standingCell(terrain, next.x, next.z, "ground").ground;
    if (floor > y && vy > 0) {
        // (Lifted onto the ground under it while still rising, its arc's top stays where it was: what it has left to rise
        // less the lift. Lane SURFACES for PC-FEEL, 12-06: a fox paddling at high water hopped out against the bank's face,
        // stopped there, was lifted onto the bank's top 0.55 m up at its full rise, and rose to 1.1 m: over the exit leap's
        // reach from the water's surface (`validate.ts`), refused three times.)
        next.vy = Math.sqrt(Math.max(vy * vy - 2 * GRAVITY * (floor - y), 0));
    }
    next.y = Math.max(y, floor);
    return next;
}

/** PC-FEEL #10: one step on its dragline (`silk-drop.ts` silkStep), straight under where it let go, head down on it. */
function finishSilk(next: MoverState, s: MoverState, line: SilkLine, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const r = silkStep(line, ctx.a, s.y, s.clip === "hang" ? s.speed : 0, input.vertical, dt);
    next.x = line.x;
    next.z = line.z;
    next.y = r.y;
    next.mode = "ground";
    next.yaw = s.yaw;
    next.roll = 0;
    if (r.end) {
        // (At the floor it stands on it; back up, it is on its face where it let go.)
        delete next.silk;
        next.speed = 0;
        next.pitch = 0;
        next.clip = r.end === "floor" ? "idle" : "climb";
        return next;
    }
    next.speed = Math.abs(r.vy);
    next.pitch = SILK_PITCH;
    next.clip = "hang";
    return next;
}

/** On foot, wading, paddling at the surface, or digging along under it: the turn, the gait, and the step. */
function finishSurface(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext, mode: Mode): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const moving = input.amount > 0.05;
    const want = moving ? Math.atan2(input.dirX, input.dirZ) : s.yaw;
    const pivoting = moving && input.pivot === true && (mode === "ground" || mode === "wade") && stepsRound(a);
    if (ctx.smooth) {
        const eased = easedTurn(a, s, want, dt);
        next.yaw = eased.yaw;
        next.yawRate = eased.rate;
    } else {
        const maxTurn = a.turnRate * dt;
        next.yaw = wrapAngle(s.yaw + Math.max(-maxTurn, Math.min(maxTurn, angleDelta(s.yaw, want))));
    }
    // (PC-FEEL #10: a clinger at a house's wall goes up it, along it, over the eave onto the roof and back down: `wall-cling.ts`.)
    // (PC-FEEL #10: a spider on a face pressed down lets itself down on its dragline: `silk-drop.ts`.)
    if (mode === "ground" && a.silk) {
        const line = silkStart(terrain, a, s, input.vertical);
        if (line) {
            next.silk = line;
            return finishSilk(next, s, line, input, dt, ctx);
        }
    }
    if (mode === "ground" && a.clings) {
        // (From where it is with what the grid left over: a slow clinger's step is under the grid's centimetre.)
        const here = stepEnd(s, 0, 0);
        const wall = wallStep(terrain, a, {...s, x: here.x, z: here.z}, next.yaw, moving ? input.amount : 0, dt);
        if (wall) {
            placeOnGrid(next, wall.x, wall.z, gridOf(ctx));
            next.y = wall.y;
            next.mode = "ground";
            next.speed = Math.min(wall.speed, Math.max(a.climb, a.walk));
            next.clip = wall.clip;
            next.pitch = 0;
            next.roll = 0;
            // (Over the edge onto or off the ceiling its body turns over with it: up a wall's top it faces into the room on
            // the ceiling, off the ceiling's edge it faces down the wall, head first. The view behind it turns over too
            // (`turnOvers`), so the stick held as it was goes on the way it was going.)
            if (wall.flip) {
                next.yaw = wrapAngle(next.yaw + Math.PI);
                next.turnOvers = (s.turnOvers ?? 0) + 1;
            }
            return next;
        }
    }
    const align = Math.cos(angleDelta(next.yaw, want));
    let clip: Clip = mode === "paddle" ? "paddle" : mode === "burrow" ? "burrow" : gaitClip(a, input, sig, s.sprintTokens, s.speed);
    if (mode === "wade" && (clip === "run" || clip === "sprint")) clip = "walk";
    // (Lane SURFACES, resume14 item 2.4: a penguin pushed down a snowy or icy slope lies on its belly and slides, faster
    // than it walks, as fast as it runs at least: `locomotion/toboggan.ts`, its label `slither`, `rules.ts` capFor.)
    const slide = mode === "ground" && a.toboggan && moving && input.amount >= 0.5 && !input.stalk ? slideSlope(terrain, s, want, s.clip === "slither") : null;
    if (slide !== null) clip = "slither";
    const cap = slide !== null ? Math.max(a.walk * tobogganRatio(slide) * (sig?.walkFactor ?? 1), (input.run || input.sprint) && !sig?.noRun ? a.run : 0) : capFor(a, mode, clip, sig);
    const target = moving && !pivoting ? cap * input.amount * Math.max(0.15, align) : 0;
    // Speeding up takes its gait's cap / ACCEL_TIME_S; slowing down no longer than ACCEL_TIME_S from its fastest (M1). In
    // the shallows and at the surface a walker brakes at least as hard as on land: a run into the water stops in a
    // splash, it doesn't skate on across it (lane PC-EDGES; the server allows the softer of the two modes' braking).
    const brake = (mode === "wade" || mode === "paddle") && a.land ? Math.max(brakeRate(a, mode), brakeRate(a, "ground")) : brakeRate(a, mode);
    next.speed = approach(s.speed, target, (target < s.speed ? brake : Math.max(cap, 0.3) / ACCEL_TIME_S) * dt);
    // The bucket pays for every moment over its run, whatever its gait (a sprint let go is still paid for as it brakes).
    const band = mode === "ground" ? burstBand(a, "ground", clip) : null;
    if (band && next.speed > band.base + 1e-6) next.sprintTokens = Math.max(0, s.sprintTokens - dt);
    else next.sprintTokens = Math.min(SPRINT_BURST_S, s.sprintTokens + SPRINT_REFILL_PER_S * dt);
    // (On a drawn rock its pace is along the rock's surface, not across the map: up a steep face it goes over the ground
    // as much less as the face is steep. Lane SURFACES.)
    const step = next.speed * dt * (mode === "ground" ? alongRock(terrain, s, next.yaw) : 1);
    const {x: nx, z: nz} = stepEnd(s, Math.sin(next.yaw) * step, Math.cos(next.yaw) * step);
    const moved = tryStep(next, s, nx, nz, mode, ctx, next.speed * dt);
    if (!moved) {
        // (Paddling into a bank too steep to walk up, a rock or an ice edge: out in a leap, `hopOut`.)
        if ((mode === "paddle" || mode === "wade" || mode === "ground") && (next.blocked === "steep" || next.blocked === "terrain")) {
            const hop = hopOut(next, s, input, dt, ctx);
            if (hop) return hop;
        }
        // Slide along whatever stopped it, one axis at a time.
        if (!tryStep(next, s, nx, s.z, mode, ctx, next.speed * dt) && !tryStep(next, s, s.x, nz, mode, ctx, next.speed * dt)) {
            next.speed = 0;
            next.x = s.x;
            next.z = s.z;
            const here = standingCell(terrain, s.x, s.z, next.mode, s.y);
            next.y = restingY(a, next.mode, here.cell!, here.ground, s.y);
        }
    }
    // (Off a roof's edge, in the air: its take-off's label.)
    if (next.mode === "air") return next;
    // (On a drawn town roof: pitched as the roof is under it, along its heading. On a drawn rock: its body normal to the
    // rock's surface under it, `rockTiltAt`, lane SURFACES.)
    if (next.mode === "ground") {
        const tilt = rockTiltAt(terrain, next.x, next.z, next.y, next.yaw);
        if (tilt) {
            next.pitch = tilt.pitch;
            next.roll = tilt.roll;
        } else {
            const pitch = roofPitchAt(terrain, next.x, next.z, next.y, next.yaw, a.D);
            if (pitch !== null) next.pitch = pitch;
        }
    }
    // The swimmer's dive from the surface: where its body has room under the surface, its drawn height over the bed's
    // clearance (`rules.ts` fishWater, as the scene fits a swimmer: `sea-depth.ts` fitInWater), never more than its
    // length as before. (Lane SURFACES, coordinator 70, 2026-12-03: "a paddling sea lion dives on vertical -1"; its 2 m
    // length was deeper than the penguins' 1.6 m pool, so it never dived there, live or in practice.)
    if (next.mode === "paddle" && a.canSwim && input.vertical < -0.3) {
        const cell = standingCell(terrain, next.x, next.z, "swim", next.y).cell;
        if (cell && cell.depth > Math.max(Math.min(a.D, fishWater(a)), 0.6)) {
            next.mode = "swim";
            next.clip = "dive";
            next.vy = -Math.max(a.swim * 0.4, 0.4);
            return next;
        }
    }
    // A porpoiser hurrying at the surface slips just under it to swim fast and leap (`finishSwim`): a penguin is no
    // paddler on top when it hurries.
    if (next.mode === "paddle" && a.porpoise && (input.run || input.sprint) && input.amount > 0.05) {
        const cell = standingCell(terrain, next.x, next.z, "swim", next.y).cell;
        if (cell && cell.depth > Math.max(a.D, 0.6)) {
            next.mode = "swim";
            next.clip = "swim";
            next.y = surfaceY(cell) - 0.3 * a.D;
            next.vy = 0;
            return next;
        }
    }
    const gait = next.mode === "ground" && clip !== "paddle" && clip !== "burrow" && clip !== "slither" ? gaitAtSpeed(a, next.speed, clip) : clip;
    const label: Clip = next.speed < 0.05 ? (next.mode === "paddle" ? "paddle" : next.mode === "burrow" ? "burrow" : "idle") : gait;
    next.clip = next.mode === "ground" && label !== "slither" ? heldGait(next, label) : label;
    // (Turning where it stands: its feet are stepping, whatever its speed over the ground. Asked, not measured: a
    // tick's first part may finish its turn.)
    if (pivoting && next.clip === "idle") next.clip = "walk";
    void facts;
    return next;
}

/**
 * Lane SURFACES (resume14 item 2.4): the slope (°, negative downhill) a penguin toboggans down going `yaw` from where it
 * is, or null where it walks: on the wild island's ice or snow (`snowUnder`), the ground falling at least `START_DEG`
 * (held to `STOP_DEG` once sliding: `toboggans`) over a metre either side along its way.
 */
function slideSlope(terrain: Terrain, s: MoverState, yaw: number, was: boolean): number | null {
    if (terrain.island !== "wild") return null;
    const here = terrain.cell(s.x, s.z);
    if (!here || here.depth > 0 || !snowUnder(here.zone, here.height)) return null;
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const ahead = terrain.cell(s.x + ux, s.z + uz);
    const behind = terrain.cell(s.x - ux, s.z - uz);
    if (!ahead || !behind || ahead.depth > 0) return null;
    const deg = slopeDeg(behind.height - ahead.height, 2);
    return toboggans(deg, was) ? deg : null;
}

/**
 * How much of its pace a body on its feet on a drawn rock makes over the map going `yaw` (1 off a rock): the cosine of
 * the rock's slope that way under it, so its pace is along the surface (a lizard up a boulder's steep side climbs it at
 * its walk, not leaping up it at the walk's pace across the map).
 */
function alongRock(terrain: Terrain, s: MoverState, yaw: number): number {
    if (!terrain.rocks) return 1;
    const n = standingCell(terrain, s.x, s.z, "ground", s.y).cell?.rockNormal;
    if (!n) return 1;
    const g = -(n.x * Math.sin(yaw) + n.z * Math.cos(yaw)) / Math.max(n.y, 0.05);
    return 1 / Math.sqrt(1 + g * g);
}

/** Try one step on the surface; on success fill `next` and return true. */
function tryStep(next: MoverState, s: MoverState, fx: number, fz: number, mode: Mode, ctx: MoveContext, pace?: number): boolean {
    const {a, facts, terrain} = ctx;
    // (Checked where the server will see it: on the wire's grid.)
    const unit = gridOf(ctx);
    const nx = onGrid(fx, unit);
    const nz = onGrid(fz, unit);
    if (unit > 0 && nx === s.x && nz === s.z) {
        // Not yet a centimetre: nothing the server would see moves (it is where it was), and the way it went is carried
        // on to its next step. (Refused, a slow start next to an edge would never get its first centimetre.)
        next.x = s.x;
        next.z = s.z;
        next.carry = {x: fx - s.x, z: fz - s.z};
        return true;
    }
    // (On its feet a deck holds it up, and a roof a flyer stands on at its height; a paddler keeps to the water under it.)
    // (Up onto a rock's top it climbs: `rules.ts` rockStepUp; on it, it stands at its height, `standingCell`.)
    const onto = mode === "ground" || mode === "wade" ? rockStepOnto(a, terrain, nx, nz, s.y) : null;
    const stand = standingCell(terrain, nx, nz, mode === "paddle" ? "paddle" : mode === "burrow" ? "burrow" : "ground", onto ?? s.y);
    const ground = stand.ground;
    // (A climber up or down a drawn rock's face too steep to step: a pace at a time, held beside it, `faceStep`.)
    if (pace !== undefined && mode === "ground" && a.canClimb && terrain.rocks) {
        const held = faceStep(next, s, nx, nz, ground, pace, ctx);
        if (held !== null) return held;
    }
    // (From a blocked cell (a crab drawn on a boulder), the cells it crosses are not walls to it: `rules.ts` leavesBlocked.)
    const cell = leavesBlocked(terrain, s) ? unblocked(stand.cell) : stand.cell;
    if (!cell) {
        next.blocked = "terrain";
        return false;
    }
    // Off a roof's edge (onto the street, a roof far lower, a wall it can't step up), a flyer flies off it.
    if (mode === "ground" && a.canFly && !cell.onRoof && standingCell(terrain, s.x, s.z, "ground", s.y).cell?.onRoof) return flyOff(next, s, fx, fz, ctx);
    // What the new cell asks for: on foot, wading, or at the water's surface (a burrower stays under).
    let nextMode: Mode | null = mode === "burrow" ? "burrow" : waterModeFor(a, cell);
    if (!nextMode) {
        next.blocked = a.gills ? "terrain" : "cant_swim";
        return false;
    }
    if (mode !== "burrow" && nextMode !== mode && !canSwitch(a, mode, nextMode, cell, s.y, ground)) {
        next.blocked = "cant_swim";
        return false;
    }
    const y = restingY(a, nextMode, cell, ground, s.y);
    const verdict = cellAllows(a, facts, nextMode, cell, y, ground);
    if (!verdict.ok) {
        next.blocked = verdict.reason === "enclosure" ? "pen" : verdict.reason === "depth" ? "cant_swim" : "terrain";
        return false;
    }
    if (nextMode === "ground" || nextMode === "wade") {
        // (Held on a rock's face, from its height there: `faceStep`.)
        const under = standingCell(terrain, s.x, s.z, s.mode, s.y).ground;
        const here = s.mode === "ground" && a.canClimb && s.y > under + FACE_OVER && rockFaceAt(terrain, s.x, s.z, s.y) ? s.y : under;
        const run = Math.hypot(nx - s.x, nz - s.z);
        const limits = stepLimits(a, facts.zone);
        // (Up a kerb onto a pavement: a step, `rules.ts` kerbStep.)
        const climb = rockClimb(a, terrain, cell, nx, nz, ground, here) || overThreshold(cell.indoor !== undefined, standingCell(terrain, s.x, s.z, s.mode, s.y).cell?.indoor !== undefined, ground, here) || kerbStep(a, terrain, nx, nz, ground, here);
        if (!climb && run > 1e-4 && (ground - here) / run > limits.up) {
            next.blocked = "steep";
            return false;
        }
        if (run > 1e-4 && (here - ground) / run > limits.up) next.oneWayDrop = true;
    }
    // A non-swimmer's paddle across deep water: only so far, then only back toward the shallows.
    let paddled = s.paddled;
    if (nextMode === "paddle" && !a.canSwim) {
        const here = standingCell(terrain, s.x, s.z, "paddle").cell;
        paddled += Math.hypot(nx - s.x, nz - s.z);
        if (paddled > paddleLimit(a) && here && cell.depth > here.depth) {
            next.blocked = "paddle";
            return false;
        }
    } else if (nextMode === "ground" || nextMode === "wade") {
        paddled = 0;
    }
    // The path there: from here and from its recent poses, by the server's own check (cells and solids).
    const path = pathClear(s, {x: nx, y, z: nz, mode: nextMode}, ctx);
    if (path) {
        next.blocked = blockedBy(path);
        return false;
    }
    // (Into another animal's drawn body: the page's own check, `MoveContext.bodies`.)
    if (intoBody(ctx, s, nx, nz, y)) {
        next.blocked = "terrain";
        return false;
    }
    placeOnGrid(next, fx, fz, unit);
    next.y = y;
    next.mode = nextMode;
    next.paddled = paddled;
    next.pitch = 0;
    next.roll = 0;
    return true;
}

/** A rise or a drop over a step this much or more (m) is a face a climber goes up or down a pace at a time. */
export const FACE_STEP = 0.06;

/**
 * A climber's step at a drawn rock's face too steep to step up or down (lane SURFACES, the owner 2026-12-03: climbers
 * "stick to all its sides"): what it goes onto there (the rock's top rising from under its feet, however high, or the
 * ground) more than `FACE_STEP` over or under it, it goes up or down by its pace, held at its height beside the face
 * (`terrain.ts` rockFaceAt), never a jump up the face in one step. Fills `next` and returns true; false where it is
 * stopped; null where this is no such step (an ordinary one, `tryStep`).
 */
function faceStep(next: MoverState, s: MoverState, nx: number, nz: number, ground: number, pace: number, ctx: MoveContext): boolean | null {
    const {a, terrain} = ctx;
    const top = terrain.rocks!.reach(nx, nz, s.y, Infinity, terrain.height(nx, nz) + ROCK_PROUD, terrain.height(nx, nz));
    const there = top && top.y > ground ? top.y : ground;
    const dy = there - s.y;
    if (Math.abs(dy) <= FACE_STEP || pace <= 0) return null;
    const along = standingCell(terrain, s.x, s.z, "ground", s.y).ground;
    const held = s.y > along + FACE_OVER && rockFaceAt(terrain, s.x, s.z, s.y) !== null;
    // (Nothing of a rock where its body goes: a face climbed under an overhang stops under it.)
    const clear = (x: number, z: number, y: number): boolean => {
        let into = false;
        terrain.rocks!.spans(x, z, (_id, lo, hi) => (into ||= lo < y + a.height && hi > y + 0.01), terrain.height(x, z));
        return !into && !(x !== s.x || z !== s.z ? pathClear(s, {x, y, z, mode: "ground"}, ctx) : null);
    };
    const hold = (x: number, z: number, y: number): boolean => {
        if (!clear(x, z, y)) {
            next.blocked = "terrain";
            return false;
        }
        next.x = x;
        next.z = z;
        next.carry = s.carry;
        next.y = y;
        next.mode = "ground";
        next.paddled = 0;
        next.pitch = 0;
        next.roll = 0;
        return true;
    };
    // Along the face, at its height.
    if (held && rockFaceAt(terrain, nx, nz, s.y) && clear(nx, nz, s.y)) return hold(nx, nz, s.y);
    if (dy > 0) {
        const y = s.y + Math.min(pace, dy);
        return rockFaceAt(terrain, s.x, s.z, y) ? hold(s.x, s.z, y) : null;
    }
    const y = s.y - Math.min(pace, -dy);
    if (held && rockFaceAt(terrain, s.x, s.z, y)) return hold(s.x, s.z, y);
    return rockFaceAt(terrain, nx, nz, y) ? hold(nx, nz, y) : null;
}

/**
 * Walked off a roof's edge: a flyer goes on in the air from the roof's height (its take-off, then a glide down), as it
 * would take off there; on success fill `next` and return true.
 */
function flyOff(next: MoverState, s: MoverState, fx: number, fz: number, ctx: MoveContext): boolean {
    const {a, facts, terrain} = ctx;
    const unit = gridOf(ctx);
    const x = onGrid(fx, unit);
    const z = onGrid(fz, unit);
    const cell = terrain.cell(x, z);
    const ground = terrain.height(x, z);
    if (!cell || !canSwitch(a, "ground", "air", cell, s.y, ground)) return false;
    // (Over its ceiling off this roof it takes off with its take-off instead: it stops at the edge.)
    if (s.y > ceilingY(a, cell, ground) || !cellAllows(a, facts, "air", cell, s.y, ground).ok || pathClear(s, {x, y: s.y, z, mode: "air"}, ctx)) {
        next.blocked = "terrain";
        return false;
    }
    placeOnGrid(next, fx, fz, unit);
    next.y = s.y;
    next.mode = "air";
    next.clip = "takeoff";
    next.airSince = next.t;
    next.switchUntil = next.t + (SWITCH_SECONDS.air ?? 0.6);
    next.vy = 0;
    next.pitch = 0;
    next.roll = 0;
    return true;
}

function finishAir(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const {a, terrain, sig} = ctx;
    // Lane TURKEY: a burst flyer past its time in the air comes down whatever it is asked: no climb, no burst, a glide to
    // the ground (`Abilities.airMost`: "Turkeys rarely fly more than a quarter mile at a time", NWTF).
    if (a.airMost && s.airSince !== undefined && next.t - s.airSince > a.airMost) input = {...input, land: true, flap: false, sprint: false, dive: false, takeoff: false, vertical: Math.min(input.vertical, -0.5)};
    const moving = input.amount > 0.05;
    const stick = moving ? Math.atan2(input.dirX, input.dirZ) : next.yaw;
    // (Lane PC-FEEL: a flying insect flies its kind's path, `insect-paths.ts`: a mosquito any way at once in jinks, a fly
    // straight with its turns in snaps, a hoverfly sideways as readily as forwards, a moth zigzagging, a butterfly bobbing.)
    const insect = a.insectPath && next.t >= next.switchUntil ? insectSteer(a.insectPath, stick, next.yaw, moving, next.t, a.D) : null;
    const want = insect ? insect.wantYaw : stick;
    let dyaw: number;
    if (insect && insect.turn === "saccade") {
        // Straight until the way it wants is more than SACCADE_START off, then a snap round at its saccade rate.
        const off = angleDelta(next.yaw, want);
        const snapping = Math.abs(off) > (s.saccade ? 0.03 : SACCADE_START);
        const most = a.airTurnRate * dt;
        dyaw = snapping ? Math.max(-most, Math.min(most, off)) : 0;
        next.saccade = snapping && Math.abs(off - dyaw) > 0.03;
        next.yaw = wrapAngle(next.yaw + dyaw);
        next.yawRate = dyaw / Math.max(dt, 1e-3);
    } else if (ctx.smooth) {
        const eased = easedTurn(a, {...s, yaw: next.yaw}, want, dt, insect?.turn === "slow" ? 0.3 : 0.8);
        dyaw = eased.dyaw;
        next.yaw = eased.yaw;
        next.yawRate = eased.rate;
    } else {
        const maxTurn = a.turnRate * (insect?.turn === "slow" ? 0.3 : 0.8) * dt;
        dyaw = Math.max(-maxTurn, Math.min(maxTurn, angleDelta(next.yaw, want)));
        next.yaw = wrapAngle(next.yaw + dyaw);
    }
    // Its cruise is what it keeps up (L2's cruise); a burst (sprint held) or a stoop (a diver's dive) is paid from the
    // bucket, as a sprint is on the ground (review finding 2).
    const noRun = sig?.noRun ?? false;
    const fresh = canBurst(s.sprintTokens, s.speed > a.flyCruise + 1e-6);
    const diving = input.dive && a.diver && fresh && !noRun;
    const bursting = !diving && input.sprint && fresh && !noRun && a.fly > a.flyCruise;
    const climbing = input.vertical > 0.2;
    const flapping = input.flap || climbing || bursting || next.t < next.switchUntil;
    const cap = capFor(a, "air", diving ? "plunge" : "flap", sig);
    const cruise = Math.min(a.flyCruise, cap);
    let target = moving ? Math.min((bursting ? cap : cruise * (flapping ? 1 : 0.85)) * Math.max(input.amount, 0.35), cap) : insect && insect.idle > 0 ? cruise * insect.idle : a.hover ? 0 : cruise * 0.45;
    if (diving) target = cap;
    if (next.t < next.switchUntil) target = Math.min(target, a.fly * 0.5);
    if (ctx.smooth && input.land) target = Math.min(target, a.fly * 0.5 * Math.min(Math.max(above0(s, terrain) / 3, 0.3), 1));
    // (Over a rock's top, low, and not steered on: it flares and stops over the top, as a raptor drops onto a pinnacle;
    // its glide-in carried it 5 to 8 m on, off a sea stack's or a hoodoo's top. Lane SURFACES, the owner 2026-12-04.)
    if (ctx.smooth && input.land && !moving) {
        const rock = rockUnder(terrain, s.x, s.z, s.y);
        if (s.y - rock < 3) target = Math.min(target, a.fly * 0.08 * Math.max(s.y - rock, 0));
    }
    const brake = Math.max(a.fly, a.diver ? a.dive : 0, 1) / ACCEL_TIME_S;
    next.speed = approach(s.speed, target, (target < s.speed ? brake : Math.max(a.fly, 1) / 1.2) * dt);
    if (next.speed > a.flyCruise + 1e-6) next.sprintTokens = Math.max(0, s.sprintTokens - dt);
    else next.sprintTokens = Math.min(SPRINT_BURST_S, s.sprintTokens + SPRINT_REFILL_PER_S * dt);
    // Vertical: flaps climb (at most half its flight speed), a glide sinks, a stoop drops.
    let vy: number;
    // (Landing, asked: it comes down in a glide that flattens as the ground comes up, not a dive at its sink speed;
    // a take-off's climb builds over a quarter of a second. The owner, 2026-12-01.)
    const below = terrain.height(s.x, s.z);
    const cellBelow = terrain.cell(s.x, s.z);
    const above = s.y - Math.max(below, cellBelow ? surfaceY(cellBelow) : below, rockUnder(terrain, s.x, s.z, s.y));
    const smooth = Boolean(ctx.smooth);
    const landing = smooth && input.land && !(next.t < next.switchUntil);
    if (!smooth && next.t < next.switchUntil && next.clip === "takeoff") vy = Math.max(a.fly * 0.35, 0.8);
    else if (next.t < next.switchUntil && next.clip === "takeoff") vy = approach(s.vy, Math.min(Math.max(a.fly * 0.35, 0.8), 3), (Math.min(Math.max(a.fly * 0.35, 0.8), 3) / 0.25) * dt);
    // (Live, a hoverer asked to land where it hangs comes down as a steered one does: held at a hover it had no sink, so a
    // buzzard over a sea stack's top waited 1.5 m over it for good once buzzards hovered, 3a30bcb7c. SURFACES 12-05.)
    else if (landing || (!smooth && input.land && a.hover && next.speed < 0.4 && !(next.t < next.switchUntil))) vy = -Math.min(Math.max(0.4, above * 0.8), 2.5, Math.max(a.fly * 0.4, 0.5));
    else if (diving) vy = -Math.min(a.fly * 1.2, 20);
    else if (climbing) vy = a.fly * 0.5 * Math.min(input.vertical, 1);
    else if (input.vertical < -0.2) vy = -a.fly * 0.6 * Math.min(-input.vertical, 1);
    else vy = flapping ? 0 : -0.15 * next.speed;
    // (Steered: its climb and sink build at most 12 m/s each second and ease off at 30, so no frame jolts it up or down; a stoop is a stoop.)
    if (smooth && !diving) vy = approach(s.vy, vy, (Math.abs(vy) < Math.abs(s.vy) || Math.sign(vy) !== Math.sign(s.vy) ? 30 : 12) * dt);
    if (insect && !landing && !diving) vy += insect.vy;
    next.vy = vy;
    const step = next.speed * dt;
    const travel = insect ? insect.travel : next.yaw;
    const {x: nx, z: nz} = stepEnd(s, Math.sin(travel) * step, Math.cos(travel) * step);
    const landed = airStep(next, s, nx, nz, vy, dt, input, diving, landing, ctx);
    if (landed === "landed") return next;
    if (landed === "blocked" || landed === "ceiling") {
        // Held where it is: only its height changes (under a lower ceiling ahead, it comes down to it).
        next.speed = 0;
        next.blocked = "terrain";
        const sink = landed === "ceiling" ? -Math.max(a.fly * 0.6, 1) : vy;
        next.vy = sink;
        if (airStep(next, s, s.x, s.z, sink, dt, input, diving, landing, ctx) === "landed") return next;
        next.clip = "hover";
        return next;
    }
    next.pitch = Math.atan2(vy, Math.max(next.speed, 0.5)) * 0.6;
    next.roll = -Math.max(-0.45, Math.min(0.45, (dyaw / Math.max(dt, 1e-3)) * 0.25));
    const turning = Math.abs(dyaw / Math.max(dt, 1e-3)) > 0.6;
    next.clip =
        next.t < next.switchUntil ? "takeoff" :
        diving ? "plunge" :
        a.hover && next.speed < 0.4 ? "hover" :
        turning ? (dyaw > 0 ? "bank_r" : "bank_l") :
        flapping ? "flap" :
        a.altitude === "high" ? "soar" : "glide";
    return next;
}

/**
 * One step of a flight to (x, z), its height moved by `vy`: over the rules' flight floor there (the ground, the water, a
 * roof, a rock's top, a deck: M4) and under its ceiling, or touching down near what it flies over (never onto a roof or
 * a rock: `canSwitch`). Fills `next` and says how it went: "moved", "landed", or "blocked" (nothing changed).
 */
function airStep(next: MoverState, s: MoverState, fx: number, fz: number, vy: number, dt: number, input: ControlInput, diving: boolean, landing: boolean, ctx: MoveContext): "moved" | "landed" | "blocked" | "ceiling" {
    const {a, facts, terrain, sig} = ctx;
    // (Checked where the server will see it: on the wire's grid.)
    const unit = gridOf(ctx);
    const x = onGrid(fx, unit);
    const z = onGrid(fz, unit);
    const raw = terrain.cell(x, z);
    if (!raw) return "blocked";
    // (PC-FEEL: in a room indoors, its air between its floor and its ceiling (`roomAir`), or under a roof's overhang at
    // its height (`underEave`): never up through a storey or the roof.)
    const indoor = roomAir(terrain, raw, x, z, s.y);
    const eave = indoor?.cell ?? underEave(terrain, raw, x, z, s.y);
    const cell = eave ?? raw;
    const ground = indoor ? indoor.ground : terrain.height(x, z);
    const floor = flightFloorY(cell, ground);
    let y = s.y + vy * dt;
    if (eave && y > eave.eaveCeiling!) y = eave.eaveCeiling!;
    const ceiling = ceilingBase(cell, ground) + a.flightCeiling;
    if (y > ceiling) {
        // Over its ceiling here (off a roof or a rock it flew over): it comes down, at its own descent, never faster.
        y = Math.max(ceiling, Math.min(y, s.y - Math.max(a.fly * 0.6, 1) * dt));
        // (Still over it: the server wants it coming down from every pose it may have been sent, at the sink.)
        if (y > ceiling + 0.5 && (x !== s.x || z !== s.z) && !(s.trail ?? []).every((p) => y <= p.y - OVER_CEILING_SINK * (next.t - p.t))) return "ceiling";
    }
    // Touching down: near what it flies over and coming down, or asked to land (steered, `smooth`: an asked landing glides
    // all the way down to it first).
    // (Over a rock's top under it, a butte's or a stack's or a boulder's, it comes down onto the top: the wild island's
    // cells judge their rocks exactly, so their flight floor is the ground's, 44 m under a butte's top. Lane SURFACES,
    // the owner 2026-12-04: a steered buzzard "can't land" on a mesa's top, "It can't go there". `rockUnder`.)
    const lands = indoor || eave ? floor : Math.max(floor, rockUnder(terrain, x, z, y));
    const low = y - lands < 0.35;
    if (ctx.smooth ? (landing ? y - lands < 0.012 : low && vy < 0) : (low && (vy < 0 || input.land)) || (input.land && y - lands < 1.2)) {
        // (Onto a town roof under it, at its height: `standingCell`.)
        const stand = standingCell(terrain, x, z, "ground", y);
        const mode = diving && cell.depth > 0.5 && a.canSwim ? "swim" : (stand.cell && waterModeFor(a, stand.cell)) ?? (a.canSwim && cell.depth > 0 ? "paddle" : null);
        const at = mode === "swim" || mode === "paddle" ? standingCell(terrain, x, z, mode) : stand;
        if (mode && at.cell && canSwitch(a, "air", mode, at.cell, y, at.ground)) {
            const ly = restingY(a, mode, at.cell, at.ground, Math.min(y, surfaceY(at.cell)));
            if (cellAllows(a, facts, mode, at.cell, ly, at.ground).ok && !pathClear(s, {x, y: ly, z, mode}, ctx)) {
                placeOnGrid(next, fx, fz, unit);
                next.mode = mode;
                next.clip = mode === "swim" ? "plunge" : "land";
                next.switchUntil = next.t + (LEAVE_SECONDS.air ?? 0.5);
                // (Lane TURKEY: a burst flyer rests as long as it flew at most before it takes off again.)
                if (a.airMost && s.airSince !== undefined) next.airRest = next.t + Math.min(next.t - s.airSince, a.airMost);
                next.airSince = undefined;
                next.speed = Math.min(next.speed, capFor(a, mode, "walk", sig));
                next.vy = 0;
                next.y = ly;
                next.pitch = 0;
                next.roll = 0;
                return "landed";
            }
        }
    }
    // Never under its floor there: lifted over a rise only a little a step (a take-off's first step may rise to it).
    // Steered (`smooth`) it keeps 0.3 m over what is below eased up to, never popped: a take-off rises through it, a
    // landing comes down through it; a rise ahead higher than it is still stops it.
    const moved = x !== s.x || z !== s.z;
    // (A take-off's first step rises to its own floor, never up onto a rock beside it: with the walk grid's margins gone
    // from the wild island's cells (`terrain.ts` cellAt) a flyer may stand at a boulder's foot, and its take-off popped it
    // onto the top, 5 m in a frame.)
    const wasAir = s.mode === "air" || floor > flightFloorY(terrain.cell(s.x, s.z) ?? cell, terrain.height(s.x, s.z)) + AIR_LIFT_M;
    const top = floor + 0.3;
    let lifted: number;
    if (!ctx.smooth) {
        lifted = Math.max(y, top);
        if (lifted > Math.max(s.y, y) + AIR_LIFT_M && wasAir && moved) return "blocked";
    } else {
        if (floor > Math.max(s.y, y) + AIR_LIFT_M && wasAir && moved) return "blocked";
        lifted = landing || y >= top ? Math.max(y, floor) : Math.max(y, Math.min(top, Math.max(s.y, floor) + 1.5 * dt));
    }
    y = lifted;
    if (!cellAllows(a, facts, "air", cell, y, ground, y < s.y).ok) return "blocked";
    if (pathClear(s, {x, y, z, mode: "air"}, ctx)) return "blocked";
    if (intoBody(ctx, s, x, z, y)) return "blocked";
    placeOnGrid(next, fx, fz, unit);
    next.y = y;
    return "moved";
}

/**
 * Out of the water in a leap (lane SURFACES water, coordinator 70 for the owner, 2026-12-03: "getting out onto banks,
 * rocks and ice edges at the drawn edge (a penguin hopping out onto a floe or rock)"). Stopped at the water's edge by a
 * bank too steep to walk up, a rock or an ice edge, a swimmer or a paddler at the surface heading out leaps onto the
 * first place it can stand ahead (dry ground, a rock's or a log's top) that is within its exit leap (`jump.ts`
 * exitJumpOf: an Adélie 2 m over the water, an emperor 45 cm, a duck 17 cm), on a ballistic arc over the edge. The
 * server checks the arc as any jump's (`validate.ts`: from the water's surface, within the exit leap's bounds). Null:
 * nowhere to leap to, so it stays stopped.
 */
function hopOut(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState | null {
    const {a, facts, terrain, sig} = ctx;
    if (input.amount <= 0.05 || sig?.noRun || next.t < (s.leapReady ?? 0)) return null;
    const j = exitJumpOf(a);
    if (!j) return null;
    const water = standingCell(terrain, s.x, s.z, "swim", s.y).cell;
    if (!water || water.depth <= 0) return null;
    const level = surfaceY(water);
    // (At the surface: paddling, or swimming just under it. Wading, or on its feet on a pool's bed: from its feet, as a
    // jump on land; a zoo pool's rim over the water, coordinator 70, 2026-12-03: "every pool kind must be able to get out".)
    const afloat = s.mode === "swim" || s.mode === "paddle";
    if (afloat && s.y < level - Math.max(a.floatSink, 0.1) - 0.1) return null;
    const from = afloat ? level : s.y;
    const yaw = Math.atan2(input.dirX, input.dirZ);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const bounds = jumpBounds(j);
    const up = stepLimits(a, facts.zone).up;
    const solids = terrain.solids;
    const body = {radius: a.radius, height: a.height};
    const inside = solids ? new Set<Solid>(solids.touching(s.x, s.z, s.y, body)) : null;
    // (A rock's, a log's or a pool rim's top within its leap is a lip it scrambles up: `rules.ts` arcVerdict's `scramble`.)
    const scramble = from + j.height;
    const clearOf = (x: number, z: number, y: number, lips = false) => !solids || solids.touching(x, z, y, body).every((o) => inside!.has(o) || (lips && standsOnTop(terrain, o) && o.y1 <= scramble));
    const groundAt = (d: number) => standingCell(terrain, s.x + sin * d, s.z + cos * d, "ground", from + j.height);
    for (let d = 0.05; d <= j.length + 1e-9; d += 0.05) {
        const at = groundAt(d);
        if (!at.cell) return null;
        if (waterModeFor(a, at.cell) !== "ground") continue;
        const rise = at.ground - from;
        // (Its edge stands higher than it can leap: no way out here.)
        if (rise > j.height - 0.05) return null;
        // (Onto the bank's top, where it can walk on: not half way up a face too steep for it.)
        if ((groundAt(d + 0.1).ground - at.ground) / 0.1 > up) continue;
        // Onto it far enough for its body (its half width past the edge, within the leap), and clear of every solid
        // thing there (past a pool's rim, not on it).
        let far = Math.min(d + Math.min(a.radius, 0.2), j.length);
        let land = standingCell(terrain, s.x + sin * far, s.z + cos * far, "ground", from + j.height);
        while (land.cell && !clearOf(s.x + sin * far, s.z + cos * far, land.ground + 0.02) && far + 0.05 <= j.length + 1e-9) {
            far += 0.05;
            land = standingCell(terrain, s.x + sin * far, s.z + cos * far, "ground", from + j.height);
        }
        if (!land.cell || waterModeFor(a, land.cell) !== "ground" || land.ground - from > j.height - 0.05 || !cellAllows(a, facts, "ground", land.cell, land.ground, land.ground).ok) return null;
        if (!clearOf(s.x + sin * far, s.z + cos * far, land.ground + 0.02)) return null;
        // The arc: up from where it is to clear the edge by a little, and over whatever stands between (a rim), within
        // its leap over where it starts; down onto it.
        const low = Math.max(land.ground, Math.min(level, from));
        const arcAt = (apex: number) => {
            const vy = Math.sqrt(2 * GRAVITY * Math.max(apex - s.y, 0.01));
            const time = vy / GRAVITY + Math.sqrt((2 * Math.max(apex - low, 0)) / GRAVITY);
            return {vy, time, vh: far / Math.max(time, 1e-3)};
        };
        const clears = (apex: number) => {
            const {vy, time} = arcAt(apex);
            for (let k = 1; k < 24; k++) {
                const t = (time * k) / 24;
                const y = s.y + vy * t - 0.5 * GRAVITY * t * t;
                if (!clearOf(s.x + sin * ((far * k) / 24), s.z + cos * ((far * k) / 24), y, true)) return false;
            }
            return true;
        };
        let apex = from + Math.min(j.height, Math.max(rise, land.ground - from, 0) + 0.12);
        while (!clears(apex) && apex + 0.03 <= from + j.height + 1e-9) apex += 0.03;
        if (!clears(apex)) return null;
        // (Too far for its run-up at that height: a higher arc, longer in the air, within its leap.)
        while (arcAt(apex).vh > bounds.vh && apex + 0.03 <= from + j.height + 1e-9) apex += 0.03;
        const {vy, vh} = arcAt(apex);
        if (vh > bounds.vh) return null;
        next.yaw = yaw;
        next.leaping = true;
        next.scramble = scramble;
        next.vy = vy;
        next.speed = vh;
        next.mode = "ground";
        next.clip = "leap";
        next.blocked = null;
        next.y = s.y;
        next.x = s.x;
        next.z = s.z;
        // (At the bank's very face, the ground of its own place already the bank's top over it: up in place until its feet
        // clear it, then on over it (`finishLeap`'s `ledgeUp`). On at once, its first step went into the face and stopped
        // it there, and it came down in the water where it rose. Lane SURFACES for PC-FEEL, 12-06: a fox paddling at high
        // water at a bank 0.55 m up. Out in open water its arc is as it was.)
        const under = standingCell(terrain, s.x, s.z, "ground", from + j.height).ground;
        next.ledgeUp = under > s.y + 0.05 && s.y < land.ground ? land.ground + 0.02 : null;
        return finishLeap(next, next, dt, ctx);
    }
    return null;
}

function finishSwim(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const {a, facts, terrain, sig} = ctx;
    // SEAHORSE (`seahorse.ts`): held by its tail it stays where it holds, upright, resting its fin, until it is moved.
    const up = a.upright ?? null;
    if (up && s.hold) {
        if (input.amount <= 0.05 && Math.abs(input.vertical) <= 0.05) {
            // (On a stem it turns slowly, its back to the stem, its tail round it: at half its turn rate, as the server allows.)
            const face = s.hold.face;
            if (face != null) {
                const most = a.turnRate * 0.5 * dt;
                next.yaw = wrapAngle(s.yaw + Math.max(-most, Math.min(most, angleDelta(s.yaw, face))));
            }
            next.speed = 0;
            next.vy = 0;
            next.pitch = 0;
            next.clip = "perch";
            next.sprintTokens = Math.min(SPRINT_BURST_S, s.sprintTokens + SPRINT_REFILL_PER_S * dt);
            return next;
        }
        next.hold = null;
    }
    const moving = input.amount > 0.05;
    const want = moving ? Math.atan2(input.dirX, input.dirZ) : next.yaw;
    const turn = angleDelta(next.yaw, want);
    const maxTurn = a.turnRate * dt;
    next.yaw = wrapAngle(next.yaw + Math.max(-maxTurn, Math.min(maxTurn, turn)));
    // Its pace is the schedule's own (what it keeps up); a dash (sprint held) to its burst is paid from the bucket.
    const burst = capFor(a, "swim", "swim", sig);
    const dash = input.sprint && !(sig?.noRun ?? false) && a.swim > a.swimCruise && canBurst(s.sprintTokens, s.speed > a.swimCruise + 1e-6);
    const cap = dash ? burst : Math.min(a.swimCruise, burst);
    const target = moving ? cap * input.amount * Math.max(0.2, Math.cos(angleDelta(next.yaw, want))) : 0;
    next.speed = approach(s.speed, target, (target < s.speed ? Math.max(a.swim, 0.3) : Math.max(cap, 0.3)) / ACCEL_TIME_S * dt);
    if (next.speed > a.swimCruise + 1e-6) next.sprintTokens = Math.max(0, s.sprintTokens - dt);
    else next.sprintTokens = Math.min(SPRINT_BURST_S, s.sprintTokens + SPRINT_REFILL_PER_S * dt);
    // (A seahorse rises and sinks by its swim bladder, `swimClimbRate`.)
    let vy = input.vertical * swimClimbRate(a);
    let step = next.speed * dt;
    let dx = Math.sin(next.yaw) * step;
    let dz = Math.cos(next.yaw) * step;
    if (up) {
        // Off its hold the current carries it, with its own swimming, never past its cap (the server's): it faces its way
        // and drifts across it (`seaCurrentAt`, the same flow for every page).
        const v = withCurrent({x: dx / Math.max(dt, 1e-9), z: dz / Math.max(dt, 1e-9)}, seaCurrentAt(s.x, s.z, next.t), cap);
        dx = v.x * dt;
        dz = v.z * dt;
        next.speed = Math.hypot(v.x, v.z);
        step = next.speed * dt;
    }
    // (Checked where the server will see it: on the wire's grid; `place` puts it there with what the grid carries.)
    const unit = gridOf(ctx);
    const end = stepEnd(s, dx, dz);
    const nx = onGrid(end.x, unit);
    const nz = onGrid(end.z, unit);
    const place = () => placeOnGrid(next, end.x, end.z, unit);
    // (The water at its point, as drawn: its surface and its depth there, `terrain.ts` waterAtPoint.)
    // (At its height: in a tank, the tank's water, `water-tanks.ts`.)
    const {cell, ground} = standingCell(terrain, nx, nz, "swim", s.y);
    if (!cell) {
        next.speed = 0;
        next.blocked = "terrain";
        return next;
    }
    const level = surfaceY(cell);
    // Porpoising (a penguin's, where its data says so: `locomotion/wing-swim.ts`): hurrying along just under the
    // surface near its top speed, it leaps clear once every so many metres (the leap 3.8% of a porpoising cycle at the
    // speed it goes), a ballistic arc at the measured angle, and dives back in.
    if (a.porpoise && cell.depth > Math.max(a.D, 0.6)) {
        if (s.leaping) {
            // (In the air its burst is not spent: leaping costs less than swimming at that speed, Au & Weihs 1980.)
            next.sprintTokens = s.sprintTokens;
            vy = s.vy - GRAVITY * dt;
            const y = s.y + vy * dt;
            place();
            if (y <= level - 0.25 * a.D && vy < 0) {
                next.leaping = false;
                next.porpoiseRun = 0;
                next.y = y;
                next.vy = vy;
                next.clip = "swim";
            } else {
                next.leaping = true;
                next.y = y;
                next.vy = vy;
                next.clip = "leap";
            }
            next.pitch = Math.atan2(vy, Math.max(next.speed, 0.3)) * 0.8;
            return next;
        }
        const near = s.y >= level - 0.6 * a.D;
        // (A dolphin only at its crossover speed or over: Au & Weihs 1980.)
        const fast = (input.run || input.sprint) && moving && next.speed >= Math.max(0.9 * cap, a.porpoise.from) && input.vertical >= 0;
        const leap = porpoiseLeap(next.speed, a.porpoise);
        next.porpoiseRun = near && fast ? (s.porpoiseRun ?? 0) + step : 0;
        if (near && fast && next.porpoiseRun >= leap.every - leap.length) {
            // Out from where it swims at the angle, its height (v sin a)^2 / 2g above the surface: from under it (a dolphin
            // swims a third of its body down), its upward speed enough to clear the surface by that (`porpoiseLaunchVy`).
            next.leaping = true;
            next.porpoiseRun = 0;
            next.vy = porpoiseLaunchVy(leap, level - s.y);
            place();
            next.y = s.y + next.vy * dt;
            next.clip = "leap";
            next.pitch = leap.angle * 0.8;
            return next;
        }
    }
    // (Over the bed, down to its deepest dive where its data has one, a penguin's; a fish under the surface: `swimBand`.)
    const {floor, top} = swimBand(a, level, cell.depth, ground);
    let y = Math.min(Math.max(s.y + vy * dt, floor), top);
    // A bottom rising ahead faster than it may climb (a bank inside one deep cell, its ground bilinear up to the shore):
    // it is stopped there as at the shore, not lifted up it (the server holds a swimmer to its climb rate: lane PC-EDGES).
    if (y - s.y > (Math.max(vy, 0) + Math.max(a.swim * 0.25, SWIM_LIFT_M_S)) * dt + 1e-6) {
        const hop = hopOut(next, s, input, dt, ctx);
        if (hop) return hop;
        next.speed = 0;
        next.blocked = "terrain";
        next.clip = "swim";
        return next;
    }
    if (cell.depth <= 0 || (a.gills && cell.depth < fishWater(a))) {
        // The shore: a fish turns back; an air-breather comes out at the surface.
        if (a.gills || !a.land) {
            next.speed = 0;
            next.blocked = "terrain";
            next.clip = "swim";
            return next;
        }
        const stand = standingCell(terrain, nx, nz, "ground");
        const mode = stand.cell ? waterModeFor(a, stand.cell) : null;
        const ly = mode && stand.cell ? restingY(a, mode, stand.cell, stand.ground, y) : y;
        if (!mode || !stand.cell || !cellAllows(a, facts, mode, stand.cell, ly, stand.ground).ok || pathClear(s, {x: nx, y: ly, z: nz, mode}, ctx)) {
            const hop = hopOut(next, s, input, dt, ctx);
            if (hop) return hop;
            next.speed = 0;
            next.blocked = "terrain";
            return next;
        }
        next.mode = mode;
        place();
        next.y = ly;
        next.clip = "exit_water";
        return next;
    }
    const fail = cellAllows(a, facts, "swim", cell, y, ground).ok ? pathClear(s, {x: nx, y, z: nz, mode: "swim"}, ctx) : "depth";
    if (fail) {
        const hop = fail === "terrain" ? hopOut(next, s, input, dt, ctx) : null;
        if (hop) return hop;
        next.speed = 0;
        next.blocked = fail === "enclosure" ? "pen" : "terrain";
        next.clip = "swim";
        return next;
    }
    place();
    // An air-breather at the surface and rising: paddling on top.
    if (!a.gills && y >= level - 0.05 && input.vertical >= 0) {
        const py = restingY(a, "paddle", cell, ground, y);
        if (!pathClear(s, {x: nx, y: py, z: nz, mode: "paddle"}, ctx)) {
            next.mode = "paddle";
            next.y = py;
            next.clip = "surface";
            next.vy = 0;
            return next;
        }
    }
    next.y = y;
    next.vy = vy;
    // (Upright, a seahorse rises and sinks without tipping.)
    next.pitch = up ? 0 : Math.atan2(vy, Math.max(next.speed, 0.3)) * 0.8;
    next.clip = "swim";
    return next;
}

function finishClimb(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext, ground: number, cell: TerrainCell): MoverState {
    const {a, sig} = ctx;
    const cap = capFor(a, "climb", "climb", sig);
    // Up and down the trunk with the stick's forward and back (or the vertical keys).
    const along = input.vertical !== 0 ? input.vertical : input.amount > 0.05 ? Math.cos(angleDelta(s.yaw, Math.atan2(input.dirX, input.dirZ))) * input.amount : 0;
    const vy = along * cap;
    let y = s.y + vy * dt;
    // (A scrambler, a tiger, a lion, gets only so high: `species.ts` climbTopM.)
    const top = ground + Math.min(Math.max(cell.climbTop, 0), a.climbTopM ?? Infinity);
    y = Math.min(Math.max(y, ground), top);
    next.y = y;
    next.vy = vy;
    next.speed = Math.abs(vy);
    next.clip = Math.abs(vy) > 0.02 ? "climb" : "hang";
    if (y <= ground + 0.02 && along < -0.2) {
        next.mode = "ground";
        next.clip = "idle";
        next.y = ground;
    }
    if (input.takeoff && a.canFly && next.t >= (s.airRest ?? 0)) {
        next.mode = "air";
        next.clip = "takeoff";
        next.switchUntil = next.t + (SWITCH_SECONDS.air ?? 0.6);
        next.airSince = next.t;
    }
    return next;
}

/**
 * Lane SURFACES: a climb from the ground starts at something drawn to hold on to, at its body (a trunk, a rock's or a
 * cliff's face, a post, a log, a shrub), not under a branch with nothing there: 1,317 of 3,000 climbable cells on the
 * wild island have nothing solid within 1 m (the cells take the branches and hanging places overhead). No solids known
 * (a fixture's grid): the cell alone.
 */
function holdAt(ctx: MoveContext, x: number, z: number): boolean {
    const solids = ctx.terrain.solids;
    if (!solids) return true;
    const reach = ctx.a.radius + CLIMB_HOLD_SLACK;
    for (const s of solids.near(x, z, reach)) {
        if (holdsOn(ctx, s) && solidDistance(s, x, z) <= reach) return true;
    }
    return false;
}
const CLIMB_HOLDS: ReadonlySet<string> = new Set(["trunk", "rock", "cliff", "post", "log", "shrub"]);
/**
 * A solid a climber takes hold of and climbs in climb mode. Not a drawn wild rock's part (lane SURFACES): it walks on the
 * rock's own triangles and clings to its faces on its feet (`faceStep`), where the part's circle reaches past the rock.
 */
function holdsOn(ctx: MoveContext, s: Solid): boolean {
    return CLIMB_HOLDS.has(s.kind) && !isDrawnPart(ctx.terrain.rocks, s);
}

/**
 * PC-FEEL (the owner, 2026-12-03): whether a climber at (x, y, z) pushed the way (dirX, dirZ) walks into something it holds on
 * to: one at its body (`AUTO_CLIMB_TOUCH`) that a step that way brings it nearer, at most 60° off its push (a trunk it
 * brushes past is not one it walks into). Without solids known (a fixture's grid): nothing to walk into (F's `holdAt`
 * takes the cell alone there).
 */
export function holdAhead(ctx: MoveContext, x: number, z: number, y: number, dirX: number, dirZ: number): boolean {
    const solids = ctx.terrain.solids;
    if (!solids) return false;
    const len = Math.hypot(dirX, dirZ);
    if (len < 1e-6) return false;
    const ux = (dirX / len) * AUTO_CLIMB_PROBE;
    const uz = (dirZ / len) * AUTO_CLIMB_PROBE;
    // (At the bark: as near as the walk stops it (its half width and SOLID_PAD_M) and a little, not just in its hold's reach.)
    const reach = ctx.a.radius + AUTO_CLIMB_TOUCH;
    const h = Math.max(ctx.a.height, 0.02);
    for (const s of solids.near(x, z, reach)) {
        if (!holdsOn(ctx, s)) continue;
        // (Where its body's height reaches it: a leaning trunk is nearer there than at its foot, lane SURFACES' cone.)
        const d = solidDistance(s, x, z, y, h);
        // (A step of AUTO_CLIMB_PROBE straight at it brings it that much nearer; at 60° off, half that.)
        if (d <= reach && d - solidDistance(s, x + ux, z + uz, y, h) >= AUTO_CLIMB_PROBE * 0.5) return true;
    }
    return false;
}
/** How hard the stick pushes (0..1) before walking into a hold climbs it: more than a nudge. */
export const AUTO_CLIMB_PUSH = 0.3;
/** How near its bark a climber's side is to walk into it (m): the walk's stop (SOLID_PAD_M) and a few cm of slack. */
const AUTO_CLIMB_TOUCH = 0.06;
/** The probe step that finds which way a hold is (m). */
const AUTO_CLIMB_PROBE = 0.05;
/** A climber's middle within this much more than its half width of what it holds (m): the pad and a little more. */
const CLIMB_HOLD_SLACK = 0.15;

/**
 * Whether a body moving from its pose to (x, y, z) goes deeper into another animal's body than it was (`MoveContext.bodies`):
 * its disc of its radius against each capsule its height span reaches into, the deepest overlap before and after.
 */
function intoBody(ctx: MoveContext, s: MoverState, x: number, z: number, y: number): boolean {
    if (!ctx.bodies) return false;
    const {a} = ctx;
    const list = ctx.bodies(x, z, a.radius + 4);
    if (!list.length) return false;
    // (On its feet, an animal's body reaches down to the ground under it, its legs: a capsule is level at its feet's height
    // in its middle, so on ground falling away under its end a mouse ran under it, 4 in 96 on the wild island.)
    const walking = s.mode !== "air" && s.mode !== "swim";
    const depth = (px: number, pz: number, base: number) => {
        let deepest = 0;
        for (const b of list) if (spansSolid(b, walking ? Math.max(base, b.y0) : base, Math.max(a.height, 0.02))) deepest = Math.max(deepest, a.radius - solidDistance(b, px, pz));
        return deepest;
    };
    const after = depth(x, z, y);
    return after > 1e-4 && after > depth(s.x, s.z, s.y) + 1e-4;
}

/** How high it is over what is below it (the ground or the water), m. */
function above0(s: MoverState, terrain: Terrain): number {
    const cell = terrain.cell(s.x, s.z);
    const ground = terrain.height(s.x, s.z);
    return s.y - Math.max(ground, cell ? surfaceY(cell) : ground, s.mode === "air" ? rockUnder(terrain, s.x, s.z, s.y) : -Infinity);
}

/**
 * The top of a rock a flyer at (x, y, z) is over, where it would stand on it (a landform's, a boulder's, a log's:
 * `terrain.ts` standingCell, as the validator reads a pose on its feet there); -Infinity over none. Lane SURFACES.
 */
function rockUnder(terrain: Terrain, x: number, z: number, y: number): number {
    if (!terrain.solids && !terrain.rocks) return -Infinity;
    const stand = standingCell(terrain, x, z, "ground", y);
    return stand.cell?.onRock ? stand.ground : -Infinity;
}

