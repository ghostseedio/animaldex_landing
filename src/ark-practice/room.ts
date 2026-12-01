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
import {surfaceY, waterModeFor} from "@/ark-control/rules";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import {drainKind, freshMeters, signals, stepMeters, type Meters} from "@/ark-control/meters";
import {suitability, type AnimalHome} from "@/ark-control/habitat";
import type {AnimalFacts} from "@/ark-control/rules";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {behaviourClipsAt, buttonsOf, type KindBehaviour, type KindButton} from "@/ark-control/behaviours";
import type {ArkArea, ArkZone} from "@/ark-scene/types";
import {colliderDistance, type ColliderKind, type ColliderSet} from "@/ark-scene/collide/colliders";
import {bodyRadius} from "@/ark-scene/collide/bodies";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import type {SurfacePoint} from "@/ark-scene/micro";
import {clingAt, clingFrame, clingStart, clingStep, clingTarget, type Cling} from "@/ark-practice/cling";

/**
 * Clings to a sheer face (a house's wall, a rock's side): its data's clinging surface (`behaviour-profile.ts` surface
 * "any" / "upside": geckos, spiders, beetles, snails). A cat or a binturong climbs trunks (the core's climb), not walls.
 */
export function wallClinger(slug: string): boolean {
    return behaviourProfile(slug).surface !== null;
}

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
    /** On a solid thing's face or top (a gecko up a house's wall, `cling.ts`): its body's surface frame; null otherwise. */
    surface: SurfacePoint | null;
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
    /** The drawn top of a solid thing at (x, z) (a house's roof), or null: a clinger walks over it (`cling.ts` topAt). */
    climbTop?: ((x: number, z: number) => number | null) | null;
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

/** The solid things whose cells the core blocks whole (a building's, a rock's: `CELL.ROOF`). */
const DRAWN_SOLID: ReadonlySet<ColliderKind> = new Set<ColliderKind>(["building", "rock", "cliff"]);

/**
 * Lane CLIMB (the owner, 2026-12-01: "when i try to steer the gecko it doesn't get near to house walls"). The core's
 * cells are a metre: every cell a building or a rock touches is blocked whole, so a steered animal stopped up to a metre
 * short of the wall as drawn (0.45 m at the flats the owner tried). Where the world's colliders are known (the binturong
 * fix, `solid` below, keeps the body out of them exactly), such a cell blocks only inside them.
 */
function drawnSolidTerrain(base: Terrain, set: ColliderSet): Terrain {
    const both = CELL.BLOCKED | CELL.ROOF;
    return Object.assign(Object.create(base) as Terrain, {
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell || (cell.flags & both) !== both || cell.water > 0) return cell;
            for (const c of set.near(x, z, 0.01)) if (DRAWN_SOLID.has(c.kind) && !c.soft && colliderDistance(c, x, z) < 0) return cell;
            return {...cell, flags: (cell.flags & ~both) | CELL.WALK};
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
    private motion: Motion;
    /** On a wall's face or a roof (a clinger), or null. */
    private cling: Cling | null = null;
    private readonly clinger: boolean;
    private meters: Meters = freshMeters();
    private seq = 0;
    private lastCheck: number;
    private corrections = 0;
    private active: {behaviour: KindBehaviour; since: number} | null = null;
    /** Its buttons, in order (keys 1–6): its kind's behaviours its rig can play, then Hunt and Court where it has them. */
    readonly buttons: readonly KindButton[];
    private word: FlightWord | null = null;
    private readonly log: (line: string) => void;

    constructor(private readonly o: PracticeOptions) {
        this.a = abilitiesOf(o.animal.slug);
        // (Development: `__arkClingOff` steers as before lane CLIMB, for the before/after strips.)
        this.clinger = wallClinger(o.animal.slug) && !(process.env.NODE_ENV !== "production" && (globalThis as {__arkClingOff?: boolean}).__arkClingOff);
        this.facts = {id: o.animal.id, slug: o.animal.slug, zone: o.animal.zone, area: o.animal.area, enclosure: null, pen: null};
        this.home = {zone: o.animal.zone, area: o.animal.area};
        const ground = o.terrain.height(o.start.x, o.start.z);
        const cell = o.terrain.cell(o.start.x, o.start.z);
        const drawnY = o.start.y;
        const over = cell ? Math.max(ground, surfaceY(cell)) : ground;
        const aloft = this.a.canFly && drawnY !== undefined && drawnY - over > START_ALOFT_M;
        // (Lane CLIMB: a clinger drawn on a house's wall or its roof starts on it, holding on: `cling.ts`.)
        const r = Math.max(0.02, Math.min(bodyRadius(o.animal.slug, this.a.D), 1.5));
        this.cling = this.clinger && o.colliders && drawnY !== undefined && !aloft ? clingAt({colliders: o.colliders, ground: (x, z) => o.terrain.height(x, z), topAt: o.climbTop ?? null}, o.start.x, drawnY, o.start.z, r, o.start.yaw) : null;
        // (On a leaf, a stem or a wall: holding on where it is, not dropped to the ground under it.)
        const perched = !this.cling && !aloft && this.a.canClimb && drawnY !== undefined && drawnY - over > Math.max(0.03, this.a.D * 0.3);
        const walk = o.colliders ? drawnSolidTerrain(o.terrain, o.colliders) : o.terrain;
        this.terrain = perched ? perchTerrain(walk, o.start.x, o.start.z, drawnY, Math.max(0.6, this.a.D * 3)) : walk;
        const at = aloft ? {mode: "air" as const, y: Math.min(drawnY, over + this.a.flightCeiling)} : (perched || this.cling) && drawnY !== undefined ? {mode: "climb" as const, y: drawnY} : practiceStart(this.a, cell, ground);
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
        if (this.cling || (!behaviour && this.startCling(input))) {
            const frame = this.clingFrameStep(behaviour ? NO_INPUT : input, step, now, behaviour);
            if (frame) return frame;
        }
        let next = stepMover(this.mover, behaviour ? NO_INPUT : input, step, ctx);
        next = this.solid(this.mover, next);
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
            clip: next.clip,
            surface: null
        };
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
            surface: f
        };
    }

    /**
     * On the ground or wading: never into a solid thing. The body swept along the step stops where it would touch, and
     * slides along it (the step's part along each axis that is clear), as the scene's walkers do. In the air or climbing
     * (a trunk, a wall, a leaf): the core's own. Starting inside one (drawn there before steering): it may walk out.
     */
    private solid(from: MoverState, next: MoverState): MoverState {
        const set = this.o.colliders;
        if (!set || (next.mode !== "ground" && next.mode !== "wade") || (next.x === from.x && next.z === from.z)) return next;
        const r = Math.max(0.02, Math.min(bodyRadius(this.o.animal.slug, this.a.D), 1.5));
        if (set.blocked(from.x, from.z, r * 0.9)) return set.blocked(next.x, next.z, r * 0.9) && set.clearance(next.x, next.z, r, r + 2) < set.clearance(from.x, from.z, r, r + 2) ? {...next, x: from.x, z: from.z, speed: 0, blocked: "terrain"} : next;
        if (set.sweep(from.x, from.z, next.x, next.z, r) >= 1) return next;
        // Slide: the larger clear part of the step along x or z.
        const alongX = set.sweep(from.x, from.z, next.x, from.z, r) >= 1 ? Math.abs(next.x - from.x) : 0;
        const alongZ = set.sweep(from.x, from.z, from.x, next.z, r) >= 1 ? Math.abs(next.z - from.z) : 0;
        const moved = Math.hypot(next.x - from.x, next.z - from.z);
        if (alongX === 0 && alongZ === 0) return {...next, x: from.x, z: from.z, speed: 0, blocked: "terrain"};
        const slide = alongX >= alongZ ? {x: next.x, z: from.z} : {x: from.x, z: next.z};
        const kept = Math.max(alongX, alongZ) / Math.max(moved, 1e-6);
        return {...next, ...slide, y: next.mode === "ground" ? this.terrain.height(slide.x, slide.z) + (next.y - this.terrain.height(next.x, next.z)) : next.y, speed: next.speed * kept};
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
