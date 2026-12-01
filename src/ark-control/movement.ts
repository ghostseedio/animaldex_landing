/**
 * The controller's own movement (design §4.1–4.3): from the player's input to the next pose, by the species' abilities
 * and the shared rules (`rules.ts`). The page runs it every frame for its own animal (client prediction); the load
 * test's bots run it too. The server never runs it: it checks the poses that come out of it (`validate.ts`).
 *
 * Deterministic for the same inputs. Pure.
 */

import type {Abilities} from "@/ark-control/species";
import {SPRINT_BURST_S, SPRINT_REFILL_PER_S, ACCEL_TIME_S, BURROW_DEPTH_M} from "@/ark-control/species";
import {angleDelta, wrapAngle, type Clip, type Mode, type StartPose, type WirePose} from "@/ark-control/protocol";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {capFor, cellAllows, canSwitch, paddleLimit, stepLimits, surfaceY, SWITCH_SECONDS, LEAVE_SECONDS, waterModeFor, type AnimalFacts} from "@/ark-control/rules";
import {LEAP_COOLDOWN_S, type Signals} from "@/ark-control/meters";
import {GRAVITY, jumpArc, jumpOf} from "@/ark-control/jump";
import {porpoiseLeap} from "@/ark-scene/locomotion/wing-swim";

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
    /** Why the last step was stopped short (for the HUD's notices), or null. */
    blocked: "cant_swim" | "cant_climb" | "terrain" | "steep" | "pen" | "paddle" | null;
    /** True when the last step went down a slope too steep to come back up (the HUD warns). */
    oneWayDrop: boolean;
    /** In a jump's arc (mode "ground", clip "leap", `vy` its climb), and when the next may start (s). A porpoising
     * swimmer's leap is the same arc out of the water (mode "swim", clip "leap"). */
    leaping?: boolean;
    /** A porpoising run: the distance swum fast at the surface since its last leap (m). */
    porpoiseRun?: number;
    leapReady?: number;
    /** How fast it is turning now (rad/s): a turn builds and eases off rather than snapping (`easedTurn`). */
    yawRate?: number;
};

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
        oneWayDrop: false
    };
}

const approach = (value: number, target: number, step: number) => (value < target ? Math.min(value + step, target) : Math.max(value - step, target));

/** Where it sits in this mode over this cell (the server sets the same for grounded modes). */
export function restingY(a: Abilities, mode: Mode, cell: TerrainCell, ground: number, y: number): number {
    switch (mode) {
        case "ground":
        case "wade":
            return ground;
        case "paddle":
            return surfaceY(cell) - Math.min(0.35 * a.D, Math.max(cell.depth - 0.05, 0));
        case "burrow":
            return Math.max(Math.min(y, ground), ground - BURROW_DEPTH_M);
        default:
            return y;
    }
}

/** The gait it asks for (its target speed's cap). */
function gaitClip(a: Abilities, input: ControlInput, sig: Signals | null, tokens: number): Clip {
    const noRun = sig?.noRun ?? false;
    if (input.stalk) return "stalk";
    if (input.sprint && !noRun && a.sprint > 0 && tokens > 0.1) return "sprint";
    if ((input.run || input.sprint) && !noRun && a.run > 0) return "run";
    return "walk";
}

/** The gait it is actually in at this speed (slowing from a run it is still running): the label the server caps by. */
function gaitAtSpeed(a: Abilities, speed: number, wanted: Clip): Clip {
    if (wanted === "stalk" && speed <= a.walk * 0.5 + 1e-6) return "stalk";
    if (speed <= a.walk + 1e-6) return "walk";
    if (a.run > 0 && speed <= a.run + 1e-6) return "run";
    return a.sprint > 0 ? "sprint" : "run";
}

/** The longest stretch one step may cover (m): the server checks every metre of a step, so the mover never jumps one. */
export const MAX_STEP_M = 0.8;

/** One frame of the controller's animal: split into steps of at most 0.8 m (a slow frame never skips a trunk or a fence). */
export function stepMover(s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const fastest = Math.max(ctx.a.sprint, ctx.a.run, ctx.a.walk, ctx.a.swim, ctx.a.fly * 2, s.speed, 0.1);
    const n = Math.min(Math.ceil((fastest * dt) / MAX_STEP_M), 8);
    if (n <= 1) return stepOnce(s, input, dt, ctx);
    let state = s;
    // (Presses happen once: on the first step.)
    const held = {...input, takeoff: false, land: false, dig: false, climb: false, jump: false};
    for (let i = 0; i < n; i++) state = stepOnce(state, i === 0 ? input : held, dt / n, ctx);
    return state;
}

function stepOnce(s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const t = s.t + dt;
    const next: MoverState = {...s, t, blocked: null, oneWayDrop: false};
    const cellHere = terrain.cell(s.x, s.z);
    if (!cellHere || sig?.held) {
        next.speed = approach(s.speed, 0, (Math.max(a.walk, 0.5) / ACCEL_TIME_S) * dt);
        next.clip = sig?.lying ? "lie" : "idle";
        return next;
    }
    const groundHere = terrain.height(s.x, s.z);
    const switching = t < s.switchUntil;
    // (A porpoising swimmer's leap is its own arc, in `finishSwim`.)
    if (s.leaping && s.mode !== "swim") return finishLeap(next, s, dt, ctx);
    // A jump: on foot, off the ground, when its kind jumps and the last has had its cooldown (exhausted: none).
    if (input.jump && s.mode === "ground" && !switching && t >= (s.leapReady ?? 0) && !sig?.noRun) {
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
            next.vy = arc.vy;
            next.speed = arc.vh;
            next.clip = "leap";
            next.y = groundHere;
            return finishLeap(next, next, dt, ctx);
        }
    }

    // Mode switches the player asks for (their clip plays for its length before it may go fast).
    if (!switching) {
        if (input.takeoff && a.canFly && s.mode !== "air" && canSwitch(a, s.mode, "air", cellHere, s.y, groundHere)) {
            next.mode = "air";
            next.clip = "takeoff";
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
        if (input.climb && a.canClimb && s.mode === "ground" && cellHere.flags & CELL.CLIMB) {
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

/**
 * Whether a jump's arc may be at this point: never through a wall, a trunk or a pen's fence, never under the ground;
 * over water or a steep bank it may be (it lands only where it can stand).
 */
export function leapAllows(a: Abilities, facts: AnimalFacts, cell: TerrainCell | null, y: number, ground: number): "bounds" | "terrain" | "enclosure" | null {
    if (!cell) return "bounds";
    if (cell.flags & CELL.BLOCKED) return "terrain";
    if (y < ground - 0.05) return "terrain";
    const verdict = cellAllows(a, facts, "ground", cell, Math.max(y, ground), ground);
    if (!verdict.ok && (verdict.reason === "enclosure" || verdict.reason === "bounds")) return verdict.reason;
    return null;
}

/** In a jump's arc: forward at its speed, up then down under gravity; stopped by what it hits; down where it can stand. */
function finishLeap(next: MoverState, s: MoverState, dt: number, ctx: MoveContext): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const vy = s.vy - GRAVITY * dt;
    const y = s.y + ((s.vy + vy) / 2) * dt;
    let nx = s.x + Math.sin(next.yaw) * next.speed * dt;
    let nz = s.z + Math.cos(next.yaw) * next.speed * dt;
    let cell = terrain.cell(nx, nz);
    let ground = terrain.height(nx, nz);
    const hit = leapAllows(a, facts, cell, y, ground);
    if (hit) {
        // It hit something: it drops where it is.
        next.blocked = hit === "enclosure" ? "pen" : "terrain";
        next.speed = 0;
        nx = s.x;
        nz = s.z;
        cell = terrain.cell(nx, nz);
        ground = terrain.height(nx, nz);
    }
    next.x = nx;
    next.z = nz;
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
        next.leapReady = next.t + LEAP_COOLDOWN_S;
        next.speed = Math.min(next.speed, capFor(a, mode, "run", sig));
        next.pitch = 0;
        next.clip = next.speed > 0.05 ? (mode === "ground" ? "run" : "walk") : "idle";
        return next;
    }
    next.y = Math.max(y, ground);
    return next;
}

/** On foot, wading, paddling at the surface, or digging along under it: the turn, the gait, and the step. */
function finishSurface(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext, mode: Mode): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const moving = input.amount > 0.05;
    const want = moving ? Math.atan2(input.dirX, input.dirZ) : s.yaw;
    if (ctx.smooth) {
        const eased = easedTurn(a, s, want, dt);
        next.yaw = eased.yaw;
        next.yawRate = eased.rate;
    } else {
        const maxTurn = a.turnRate * dt;
        next.yaw = wrapAngle(s.yaw + Math.max(-maxTurn, Math.min(maxTurn, angleDelta(s.yaw, want))));
    }
    const align = Math.cos(angleDelta(next.yaw, want));
    let clip: Clip = mode === "paddle" ? "paddle" : mode === "burrow" ? "burrow" : gaitClip(a, input, sig, s.sprintTokens);
    if (mode === "wade" && (clip === "run" || clip === "sprint")) clip = "walk";
    const cap = capFor(a, mode, clip, sig);
    const target = moving ? cap * input.amount * Math.max(0.15, align) : 0;
    next.speed = approach(s.speed, target, (Math.max(cap, 0.3) / ACCEL_TIME_S) * dt);
    if (clip === "sprint" && next.speed > a.run) next.sprintTokens = Math.max(0, s.sprintTokens - dt);
    else next.sprintTokens = Math.min(SPRINT_BURST_S, s.sprintTokens + SPRINT_REFILL_PER_S * dt);
    const step = next.speed * dt;
    const nx = s.x + Math.sin(next.yaw) * step;
    const nz = s.z + Math.cos(next.yaw) * step;
    const moved = tryStep(next, s, nx, nz, mode, ctx);
    if (!moved) {
        // Slide along whatever stopped it, one axis at a time.
        if (!tryStep(next, s, nx, s.z, mode, ctx) && !tryStep(next, s, s.x, nz, mode, ctx)) {
            next.speed = 0;
            next.x = s.x;
            next.z = s.z;
            const cell = terrain.cell(s.x, s.z)!;
            next.y = restingY(a, next.mode, cell, terrain.height(s.x, s.z), s.y);
        }
    }
    // The swimmer's dive from the surface.
    if (next.mode === "paddle" && a.canSwim && input.vertical < -0.3) {
        const cell = terrain.cell(next.x, next.z);
        if (cell && cell.depth > Math.max(a.D, 0.6)) {
            next.mode = "swim";
            next.clip = "dive";
            next.vy = -Math.max(a.swim * 0.4, 0.4);
            return next;
        }
    }
    // A porpoiser hurrying at the surface slips just under it to swim fast and leap (`finishSwim`): a penguin is no
    // paddler on top when it hurries.
    if (next.mode === "paddle" && a.porpoise && (input.run || input.sprint) && input.amount > 0.05) {
        const cell = terrain.cell(next.x, next.z);
        if (cell && cell.depth > Math.max(a.D, 0.6)) {
            next.mode = "swim";
            next.clip = "swim";
            next.y = surfaceY(cell) - 0.3 * a.D;
            next.vy = 0;
            return next;
        }
    }
    const gait = next.mode === "ground" && clip !== "paddle" && clip !== "burrow" ? gaitAtSpeed(a, next.speed, clip) : clip;
    next.clip = next.speed < 0.05 ? (next.mode === "paddle" ? "paddle" : next.mode === "burrow" ? "burrow" : "idle") : gait;
    void facts;
    return next;
}

/** Try one step on the surface; on success fill `next` and return true. */
function tryStep(next: MoverState, s: MoverState, nx: number, nz: number, mode: Mode, ctx: MoveContext): boolean {
    const {a, facts, terrain} = ctx;
    const cell = terrain.cell(nx, nz);
    if (!cell) {
        next.blocked = "terrain";
        return false;
    }
    const ground = terrain.height(nx, nz);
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
        const here = terrain.height(s.x, s.z);
        const run = Math.hypot(nx - s.x, nz - s.z);
        const limits = stepLimits(a, facts.zone);
        if (run > 1e-4 && (ground - here) / run > limits.up) {
            next.blocked = "steep";
            return false;
        }
        if (run > 1e-4 && (here - ground) / run > limits.up) next.oneWayDrop = true;
    }
    // A non-swimmer's paddle across deep water: only so far, then only back toward the shallows.
    let paddled = s.paddled;
    if (nextMode === "paddle" && !a.canSwim) {
        const here = terrain.cell(s.x, s.z);
        paddled += Math.hypot(nx - s.x, nz - s.z);
        if (paddled > paddleLimit(a) && here && cell.depth > here.depth) {
            next.blocked = "paddle";
            return false;
        }
    } else if (nextMode === "ground" || nextMode === "wade") {
        paddled = 0;
    }
    next.x = nx;
    next.z = nz;
    next.y = y;
    next.mode = nextMode;
    next.paddled = paddled;
    next.pitch = 0;
    next.roll = 0;
    return true;
}

function finishAir(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const moving = input.amount > 0.05;
    const want = moving ? Math.atan2(input.dirX, input.dirZ) : next.yaw;
    let dyaw: number;
    if (ctx.smooth) {
        const eased = easedTurn(a, {...s, yaw: next.yaw}, want, dt, 0.8);
        dyaw = eased.dyaw;
        next.yaw = eased.yaw;
        next.yawRate = eased.rate;
    } else {
        const maxTurn = a.turnRate * 0.8 * dt;
        dyaw = Math.max(-maxTurn, Math.min(maxTurn, angleDelta(next.yaw, want)));
        next.yaw = wrapAngle(next.yaw + dyaw);
    }
    const diving = input.dive && a.diver;
    const climbing = input.vertical > 0.2;
    const flapping = input.flap || climbing || next.t < next.switchUntil;
    const cap = capFor(a, "air", diving ? "plunge" : "flap", sig);
    const cruise = a.fly * (flapping ? 1 : 0.85);
    let target = moving ? Math.min(cruise * Math.max(input.amount, 0.35), cap) : a.hover ? 0 : a.fly * 0.45;
    if (diving) target = cap;
    if (next.t < next.switchUntil) target = Math.min(target, a.fly * 0.5);
    if (ctx.smooth && input.land) target = Math.min(target, a.fly * 0.5 * Math.min(Math.max(above0(s, terrain) / 3, 0.3), 1));
    next.speed = approach(s.speed, target, (Math.max(a.fly, 1) / 1.2) * dt);
    // Vertical: flaps climb (at most half its flight speed), a glide sinks, a stoop drops.
    let vy: number;
    // (Landing, asked: it comes down in a glide that flattens as the ground comes up, not a dive at its sink speed;
    // a take-off's climb builds over a quarter of a second. The owner, 2026-12-01.)
    const below = terrain.height(s.x, s.z);
    const cellBelow = terrain.cell(s.x, s.z);
    const above = s.y - Math.max(below, cellBelow ? surfaceY(cellBelow) : below);
    const smooth = Boolean(ctx.smooth);
    const landing = smooth && input.land && !(next.t < next.switchUntil);
    if (!smooth && next.t < next.switchUntil && next.clip === "takeoff") vy = Math.max(a.fly * 0.35, 0.8);
    else if (next.t < next.switchUntil && next.clip === "takeoff") vy = approach(s.vy, Math.min(Math.max(a.fly * 0.35, 0.8), 3), (Math.min(Math.max(a.fly * 0.35, 0.8), 3) / 0.25) * dt);
    else if (landing) vy = -Math.min(Math.max(0.4, above * 0.8), 2.5, Math.max(a.fly * 0.4, 0.5));
    else if (diving) vy = -Math.min(a.fly * 1.2, 20);
    else if (climbing) vy = a.fly * 0.5 * Math.min(input.vertical, 1);
    else if (input.vertical < -0.2) vy = -a.fly * 0.6 * Math.min(-input.vertical, 1);
    else vy = flapping ? 0 : -0.15 * next.speed;
    // (Steered: its climb and sink build at most 12 m/s each second and ease off at 30, so no frame jolts it up or down; a stoop is a stoop.)
    if (smooth && !diving) vy = approach(s.vy, vy, (Math.abs(vy) < Math.abs(s.vy) || Math.sign(vy) !== Math.sign(s.vy) ? 30 : 12) * dt);
    next.vy = vy;
    const step = next.speed * dt;
    const nx = s.x + Math.sin(next.yaw) * step;
    const nz = s.z + Math.cos(next.yaw) * step;
    const cell = terrain.cell(nx, nz);
    if (!cell || !cellAllows(a, facts, "air", cell, Math.max(s.y, terrain.height(nx, nz) + 0.4), terrain.height(nx, nz)).ok) {
        next.speed = 0;
        next.blocked = "terrain";
        next.clip = "hover";
        return next;
    }
    const ground = terrain.height(nx, nz);
    const base = Math.max(ground, surfaceY(cell));
    let y = s.y + vy * dt;
    y = Math.min(y, base + a.flightCeiling);
    next.x = nx;
    next.z = nz;
    // Touching down: near the ground (or the water) and coming down, or asked to land.
    const low = y - base < 0.35;
    if (smooth ? (landing ? y - base < 0.012 : low && vy < 0) : (low && (vy < 0 || input.land)) || (input.land && y - base < 1.2)) {
        const mode = diving && cell.depth > 0.5 && a.canSwim ? "swim" : waterModeFor(a, cell) ?? (a.canSwim && cell.depth > 0 ? "paddle" : null);
        if (mode && canSwitch(a, "air", mode, cell, y, ground)) {
            next.mode = mode;
            next.clip = mode === "swim" ? "plunge" : "land";
            next.switchUntil = next.t + (LEAVE_SECONDS.air ?? 0.5);
            next.speed = Math.min(next.speed, capFor(a, mode, "walk", sig));
            next.vy = 0;
            next.y = restingY(a, mode, cell, ground, Math.min(y, surfaceY(cell)));
            next.pitch = 0;
            next.roll = 0;
            return next;
        }
    }
    // In flight it keeps 0.3 m over what is below: eased up to it, never popped (a take-off rises from the ground through
    // it; a landing comes down through it).
    const floor = base + 0.3;
    next.y = !smooth ? Math.max(y, floor) : landing || y >= floor ? Math.max(y, base) : Math.max(y, Math.min(floor, Math.max(s.y, base) + 1.5 * dt));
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

function finishSwim(next: MoverState, s: MoverState, input: ControlInput, dt: number, ctx: MoveContext): MoverState {
    const {a, facts, terrain, sig} = ctx;
    const moving = input.amount > 0.05;
    const want = moving ? Math.atan2(input.dirX, input.dirZ) : next.yaw;
    const turn = angleDelta(next.yaw, want);
    const maxTurn = a.turnRate * dt;
    next.yaw = wrapAngle(next.yaw + Math.max(-maxTurn, Math.min(maxTurn, turn)));
    const dash = input.sprint && !(sig?.noRun ?? false) && s.sprintTokens > 0.1;
    const cap = capFor(a, "swim", "swim", sig) * (dash ? 1 : 0.8);
    const target = moving ? cap * input.amount * Math.max(0.2, Math.cos(angleDelta(next.yaw, want))) : 0;
    next.speed = approach(s.speed, target, (Math.max(cap, 0.3) / ACCEL_TIME_S) * dt);
    if (dash && moving) next.sprintTokens = Math.max(0, s.sprintTokens - dt);
    else next.sprintTokens = Math.min(SPRINT_BURST_S, s.sprintTokens + SPRINT_REFILL_PER_S * dt);
    let vy = input.vertical * a.swim * 0.5;
    const step = next.speed * dt;
    const nx = s.x + Math.sin(next.yaw) * step;
    const nz = s.z + Math.cos(next.yaw) * step;
    const cell = terrain.cell(nx, nz);
    if (!cell) {
        next.speed = 0;
        next.blocked = "terrain";
        return next;
    }
    const ground = terrain.height(nx, nz);
    const level = surfaceY(cell);
    // Porpoising (a penguin's, where its data says so: `locomotion/wing-swim.ts`): hurrying along just under the
    // surface near its top speed, it leaps clear once every so many metres (the leap 3.8% of a porpoising cycle at the
    // speed it goes), a ballistic arc at the measured angle, and dives back in.
    if (a.porpoise && cell.depth > Math.max(a.D, 0.6)) {
        if (s.leaping) {
            vy = s.vy - GRAVITY * dt;
            const y = s.y + vy * dt;
            next.x = nx;
            next.z = nz;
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
        const fast = (input.run || input.sprint) && moving && next.speed >= 0.9 * cap && input.vertical >= 0;
        const leap = porpoiseLeap(next.speed);
        next.porpoiseRun = near && fast ? (s.porpoiseRun ?? 0) + step : 0;
        if (near && fast && next.porpoiseRun >= leap.every - leap.length) {
            // Out from the surface at the angle: its upward speed the arc's, its height (v sin a)^2 / 2g above it.
            next.leaping = true;
            next.porpoiseRun = 0;
            next.vy = leap.vy;
            next.x = nx;
            next.z = nz;
            next.y = Math.max(s.y, level) + next.vy * dt;
            next.clip = "leap";
            next.pitch = leap.angle * 0.8;
            return next;
        }
    }
    // (Its deepest dive, where its data has one: a penguin's.)
    const floor = a.diveDepth !== null ? Math.max(ground + 0.1, level - a.diveDepth) : ground + 0.1;
    const top = a.gills ? level - Math.min(0.3 * a.D, cell.depth * 0.5) : level;
    let y = Math.min(Math.max(s.y + vy * dt, floor), top);
    if (cell.depth <= 0 || (a.gills && cell.depth < 0.3 * a.D)) {
        // The shore: a fish turns back; an air-breather comes out at the surface.
        if (a.gills || !a.land) {
            next.speed = 0;
            next.blocked = "terrain";
            next.clip = "swim";
            return next;
        }
        const mode = waterModeFor(a, cell);
        if (!mode) {
            next.speed = 0;
            next.blocked = "terrain";
            return next;
        }
        next.mode = mode;
        next.x = nx;
        next.z = nz;
        next.y = restingY(a, mode, cell, ground, y);
        next.clip = "exit_water";
        return next;
    }
    if (!cellAllows(a, facts, "swim", cell, y, ground).ok) {
        next.speed = 0;
        next.blocked = "terrain";
        next.clip = "swim";
        return next;
    }
    next.x = nx;
    next.z = nz;
    // An air-breather at the surface and rising: paddling on top.
    if (!a.gills && y >= level - 0.05 && input.vertical >= 0) {
        next.mode = "paddle";
        next.y = restingY(a, "paddle", cell, ground, y);
        next.clip = "surface";
        next.vy = 0;
        return next;
    }
    next.y = y;
    next.vy = vy;
    next.pitch = Math.atan2(vy, Math.max(next.speed, 0.3)) * 0.8;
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
    const top = ground + Math.max(cell.climbTop, 0);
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
    if (input.takeoff && a.canFly) {
        next.mode = "air";
        next.clip = "takeoff";
        next.switchUntil = next.t + (SWITCH_SECONDS.air ?? 0.6);
    }
    return next;
}

/** How high it is over what is below it (the ground or the water), m. */
function above0(s: MoverState, terrain: Terrain): number {
    const cell = terrain.cell(s.x, s.z);
    const ground = terrain.height(s.x, s.z);
    return s.y - Math.max(ground, cell ? surfaceY(cell) : ground);
}
