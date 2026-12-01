/**
 * Practice mode's room (decision 534): one of the viewer's own animals steered in the browser, on the real snapshot's
 * island, with the player-control core (`src/ark-control`) doing what the live server would: the mover over the terrain
 * (walkability, slopes, water), the pose check at the wire's 10 Hz (a refused step snaps back, as a CORRECTION does),
 * and the meters (stamina, the habitat's fit).
 *
 * Nothing here reaches the network or the shared Ark. The buttons are the kind's own behaviours (`behaviours.ts`, from its
 * data): they play animations and log to the console;
 * Hunt and Court answer "shared mode only" with no outcome, meal or event (the BRIEF's owner test path).
 *
 * Pure: no DOM, no three, no fetch.
 */

import {abilitiesOf, controllable, type Abilities} from "@/ark-control/species";
import {restingY, startMover, stepMover, NO_INPUT, type ControlInput, type MoverState} from "@/ark-control/movement";
import {cellAllows, surfaceY, waterModeFor} from "@/ark-control/rules";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import {drainKind, freshMeters, signals, stepMeters, type Meters} from "@/ark-control/meters";
import {suitability, type AnimalHome} from "@/ark-control/habitat";
import type {AnimalFacts} from "@/ark-control/rules";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {behaviourClipsAt, buttonsOf, type KindBehaviour, type KindButton} from "@/ark-control/behaviours";
import type {ArkArea, ArkZone} from "@/ark-scene/types";
import type {ColliderSet} from "@/ark-scene/collide/colliders";
import {bodyShape} from "@/ark-scene/collide/bodies";

export type PracticeAnimal = {id: string; slug: string; zone: ArkZone; area: ArkArea | null};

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
export function practiceStart(a: Abilities, cell: TerrainCell | null, ground: number): {mode: MoverState["mode"]; y: number} | null {
    if (!cell) return a.land ? {mode: "ground", y: ground} : null;
    const mode = waterModeFor(a, cell);
    if (!mode) return null;
    if (mode === "swim") return {mode, y: surfaceY(cell) - Math.min(cell.depth * 0.4, Math.max(0.3 * a.D, 0.3))};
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
};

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

export type PressResult = {kind: "played"; behaviour: KindBehaviour} | {kind: "shared_only"; button: SharedOnly};

export type PracticeOptions = {
    animal: PracticeAnimal;
    /** Where the scene draws it; `y` its height there (a perched or flying bird starts from it). */
    start: {x: number; z: number; yaw: number; y?: number};
    terrain: Terrain;
    /** ms; the room's clock. */
    now: number;
    log?: (line: string) => void;
    /** Its rig has this clip (the buttons keep only behaviours it can play); absent: all of its kind's. */
    hasClip?: (name: string) => boolean;
    /**
     * The world's solid things as drawn (`collide/colliders.ts`: rocks, logs, trunks, walls, pools, fences, buildings), the
     * ones the scene's own walkers keep out of. The owner, 2026-12-01, steering the binturong: "i'm able to go into a rock
     * and its water bathing area walls". The core's cells know the ground, the water and the pens, not these.
     */
    colliders?: ColliderSet | null;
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

export class PracticeRoom {
    readonly a: Abilities;
    /** The terrain it moves over (the island's, with its perch when it started on one). */
    private readonly terrain: Terrain;
    readonly facts: AnimalFacts;
    private readonly home: AnimalHome;
    private mover: MoverState;
    private readonly motion: Motion;
    private meters: Meters = freshMeters();
    private seq = 0;
    private lastCheck: number;
    private corrections = 0;
    /** Seconds the player has pushed on with the animal held where it is (the trap guard, `unstick`). */
    private stuckFor = 0;
    private active: {behaviour: KindBehaviour; since: number} | null = null;
    /** Its buttons, in order (keys 1–6): its kind's behaviours its rig can play, then Hunt and Court where it has them. */
    readonly buttons: readonly KindButton[];
    private word: FlightWord | null = null;
    private readonly log: (line: string) => void;

    constructor(private readonly o: PracticeOptions) {
        this.a = abilitiesOf(o.animal.slug);
        this.facts = {id: o.animal.id, slug: o.animal.slug, zone: o.animal.zone, area: o.animal.area, enclosure: null, pen: null};
        this.home = {zone: o.animal.zone, area: o.animal.area};
        const ground = o.terrain.height(o.start.x, o.start.z);
        const cell = o.terrain.cell(o.start.x, o.start.z);
        const drawnY = o.start.y;
        const over = cell ? Math.max(ground, surfaceY(cell)) : ground;
        const aloft = this.a.canFly && drawnY !== undefined && drawnY - over > START_ALOFT_M;
        // (On a leaf, a stem or a wall: holding on where it is, not dropped to the ground under it.)
        const perched = !aloft && this.a.canClimb && drawnY !== undefined && drawnY - over > Math.max(0.03, this.a.D * 0.3);
        this.terrain = perched ? perchTerrain(o.terrain, o.start.x, o.start.z, drawnY, Math.max(0.6, this.a.D * 3)) : o.terrain;
        const at = aloft ? {mode: "air" as const, y: Math.min(drawnY, over + this.a.flightCeiling)} : perched ? {mode: "climb" as const, y: drawnY} : practiceStart(this.a, cell, ground);
        if (!at) throw new Error("practice: not where this kind can be (a fish out of the water)");
        this.mover = startMover({x: o.start.x, y: at.y, z: o.start.z, yaw: o.start.yaw, mode: at.mode}, this.ctx());
        this.motion = newMotion(this.mover, o.now);
        this.lastCheck = o.now;
        this.log = o.log ?? (() => undefined);
        const has = o.hasClip;
        this.buttons = buttonsOf(o.animal.slug, has ? (b) => b.steps.some((step) => step.clips.some(has)) : undefined);
    }

    private ctx() {
        return {a: this.a, facts: this.facts, terrain: this.terrain, sig: signals(this.meters, this.lastCheckS())};
    }

    private lastCheckS(): number {
        return (this.lastCheck ?? this.o.now) / 1000;
    }

    /** A button: a behaviour plays (animation only); Hunt and Court need the shared Ark. */
    press(button: PracticeButton, now: number): PressResult {
        if (button.kind !== "behaviour") {
            this.log(`[ark practice] ${button.kind}: shared mode only (nothing decided, nothing recorded)`);
            return {kind: "shared_only", button: button.kind};
        }
        this.active = {behaviour: button.behaviour, since: now};
        this.log(`[ark practice] ${button.behaviour.id} (animation only, nothing recorded)`);
        return {kind: "played", behaviour: button.behaviour};
    }

    /** One frame: the player's input (world-space direction), `dt` in seconds, `now` in ms. */
    step(input: ControlInput, dt: number, now: number): PracticeFrame {
        const behaviour = this.behaviourAt(now, input);
        const ctx = this.ctx();
        const step = Math.min(dt, 0.1);
        let next = stepMover(this.mover, behaviour ? NO_INPUT : input, step, ctx);
        next = this.solid(this.mover, next);
        if (!behaviour) next = this.unstick(this.mover, next, input, step);
        // The wire's check, ten times a second: a refused pose goes back to the last accepted one (a CORRECTION).
        if (now - this.lastCheck >= POSE_PERIOD_MS) {
            this.lastCheck = now;
            this.seq = (this.seq + 1) & 0xffff || 1;
            const verdict = validatePose(this.motion, {...next, seq: this.seq, t: now, flags: 0}, now, ctx);
            if (verdict.kind === "reject") {
                this.corrections++;
                const back = this.motion.last;
                next = {...next, x: back.x, y: back.y, z: back.z, yaw: back.yaw, mode: back.mode, speed: 0};
            }
        }
        this.mover = next;
        const cell = this.terrain.cell(next.x, next.z);
        const suit = suitability(this.a, this.home, cell);
        const kind = next.speed < 0.05 && next.mode !== "air" ? "idle" : drainKind(next.mode, next.clip, next.speed, this.a);
        this.word = next.mode === "air" ? flightWord(next.clip, this.word) : null;
        this.meters = stepMeters(this.meters, {kind, s: suit.s, dt: Math.min(dt, 0.1), nowS: now / 1000});
        return {
            x: next.x,
            z: next.z,
            y: next.y,
            yaw: next.yaw,
            speed: next.speed,
            mode: next.mode,
            pitch: next.pitch,
            moving: next.speed > 0.05,
            grounded: next.mode === "ground" || next.mode === "wade",
            clips: behaviour ? behaviourClipsAt(behaviour.behaviour, (now - behaviour.since) / 1000) : null,
            behaviour: behaviour?.behaviour.id ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: next.blocked,
            corrections: this.corrections,
            aloft: next.mode === "air",
            flight: this.word,
            clip: next.clip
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
        const cell = this.terrain.cell(from.x, from.z);
        const ground = this.terrain.height(from.x, from.z);
        if (next.mode === "climb" && cell && (!(cell.flags & CELL.CLIMB) || cell.climbTop <= 0.3)) {
            this.log(`[ark practice] unstuck: climbing with nothing to climb (y ${from.y.toFixed(2)} over ground ${ground.toFixed(2)}); back on its feet`);
            return {...next, mode: "ground", y: ground, clip: "idle", speed: 0, blocked: null};
        }
        if (next.mode !== "ground" && next.mode !== "wade") return next;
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

    /**
     * On the ground or wading: never into a solid thing. The body swept along the step stops where it would touch, and
     * slides along it (the step's part along each axis that is clear), as the scene's walkers do. In the air or climbing
     * (a trunk, a wall, a leaf): the core's own. Starting inside one (drawn there before steering): it may walk out.
     */
    private solid(from: MoverState, next: MoverState): MoverState {
        const set = this.o.colliders;
        if (!set || (next.mode !== "ground" && next.mode !== "wade")) return next;
        if (next.x === from.x && next.z === from.z && next.yaw === from.yaw) return next;
        // (The owner, 2026-12-01: a leopard tortoise turned its back end into a house wall, a lemur walked half into a
        // fallen log, and neither could go on. The body is its capsule (`bodies.ts`), checked at its head end, middle and
        // tail end, for a turn as for a step; one circle round its middle let both ends through.)
        const shape = bodyShape(this.o.animal.slug, this.a.D);
        const r = Math.max(0.02, Math.min(shape.radius, 1.5));
        const half = Math.min(shape.half, 3);
        const points = (s: {x: number; z: number; yaw: number}) => [-1, 0, 1].map((k) => ({x: s.x + Math.sin(s.yaw) * half * k, z: s.z + Math.cos(s.yaw) * half * k}));
        const depth = (s: {x: number; z: number; yaw: number}) => points(s).reduce((sum, p) => sum + Math.max(0, -set.clearance(p.x, p.z, r, 1)), 0);
        const was = points(from);
        const startDepth = depth(from);
        const fits = (s: {x: number; z: number; yaw: number}) => {
            // Partly inside something already (drawn there, or before this): anything that goes no deeper, so it can
            // always turn or walk its way out; from the open, no part of it may touch.
            if (startDepth > 1e-3) return depth(s) <= startDepth + 1e-4;
            const now = points(s);
            // (A point moving away from what it touches is free: the sweep, blind to the way it goes, refused a tail resting
            // against a log the step away from it, and an animal backed up to a wall stood stuck there.)
            return now.every((p, i) => set.sweep(was[i].x, was[i].z, p.x, p.z, r) >= 1 || set.clearance(p.x, p.z, r, 1) > Math.max(set.clearance(was[i].x, was[i].z, r, 1), 0) + 1e-5);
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
        if (next.yaw !== from.yaw && fits({x: from.x, z: from.z, yaw: next.yaw})) return {...next, x: from.x, z: from.z, y: from.y, speed: 0, blocked: "terrain"};
        if (moved > 0 && fits({x: next.x, z: next.z, yaw: from.yaw})) return {...next, yaw: from.yaw};
        return {...next, x: from.x, z: from.z, y: from.y, yaw: from.yaw, speed: 0, blocked: "terrain"};
    }

    /** The behaviour playing now: it ends on its own, or when the player steers. */
    private behaviourAt(now: number, input: ControlInput) {
        const active = this.active;
        if (!active) return null;
        const age = (now - active.since) / 1000;
        if (age >= active.behaviour.seconds || ((input.amount > 0.1 || input.jump) && age > 0.3)) {
            this.active = null;
            return null;
        }
        return active;
    }
}
