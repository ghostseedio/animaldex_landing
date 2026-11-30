/**
 * Practice mode's room (decision 534): one of the viewer's own animals steered in the browser, on the real snapshot's
 * island, with the player-control core (`src/ark-control`) doing what the live server would: the mover over the terrain
 * (walkability, slopes, water), the pose check at the wire's 10 Hz (a refused step snaps back, as a CORRECTION does),
 * and the meters (stamina, the habitat's fit).
 *
 * Nothing here reaches the network or the shared Ark. The behaviour buttons play animations and log to the console;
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
import type {ArkArea, ArkZone} from "@/ark-scene/types";

export type PracticeAnimal = {id: string; slug: string; zone: ArkZone; area: ArkArea | null};

/** The three behaviour acts of decision 538 (animation only here), and the two that need the shared Ark. */
export const BEHAVIOURS = ["share", "show_food", "back_off"] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];
export const SHARED_ONLY = ["hunt", "court"] as const;
export type SharedOnly = (typeof SHARED_ONLY)[number];
export type PracticeButton = Behaviour | SharedOnly;

/** Each behaviour's clips, the first its rig has (`rig-player.ts` names), and how long it holds. */
export const BEHAVIOUR_CLIPS: Readonly<Record<Behaviour, readonly string[]>> = {
    share: ["groom", "graze", "call"],
    show_food: ["graze", "dig", "display"],
    back_off: ["rear", "display", "scan", "call"]
};
export const BEHAVIOUR_SECONDS: Readonly<Record<Behaviour, number>> = {share: 3, show_food: 3, back_off: 2.4};
/** Back off: it first steps back this long (s), slowly, facing the way it was. */
export const BACK_OFF_STEP_S = 0.9;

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
    behaviour: Behaviour | null;
    stamina: number;
    /** The habitat's fit here, 0 (wrong) to 1. */
    habitat: number;
    /** The last refused step's reason (the HUD's notice), or null. */
    notice: MoverState["blocked"];
    /** Steps the pose check refused (snapped back). */
    corrections: number;
};

export type PressResult = {kind: "played"; behaviour: Behaviour; clips: readonly string[]} | {kind: "shared_only"; button: SharedOnly};

export type PracticeOptions = {
    animal: PracticeAnimal;
    start: {x: number; z: number; yaw: number};
    terrain: Terrain;
    /** ms; the room's clock. */
    now: number;
    log?: (line: string) => void;
};

export class PracticeRoom {
    readonly a: Abilities;
    readonly facts: AnimalFacts;
    private readonly home: AnimalHome;
    private mover: MoverState;
    private readonly motion: Motion;
    private meters: Meters = freshMeters();
    private seq = 0;
    private lastCheck: number;
    private corrections = 0;
    private active: {behaviour: Behaviour; since: number; yaw: number} | null = null;
    private readonly log: (line: string) => void;

    constructor(private readonly o: PracticeOptions) {
        this.a = abilitiesOf(o.animal.slug);
        this.facts = {id: o.animal.id, slug: o.animal.slug, zone: o.animal.zone, area: o.animal.area, enclosure: null, pen: null};
        this.home = {zone: o.animal.zone, area: o.animal.area};
        const ground = o.terrain.height(o.start.x, o.start.z);
        const at = practiceStart(this.a, o.terrain.cell(o.start.x, o.start.z), ground);
        if (!at) throw new Error("practice: not where this kind can be (a fish out of the water)");
        this.mover = startMover({x: o.start.x, y: at.y, z: o.start.z, yaw: o.start.yaw, mode: at.mode}, this.ctx());
        this.motion = newMotion(this.mover, o.now);
        this.lastCheck = o.now;
        this.log = o.log ?? (() => undefined);
    }

    private ctx() {
        return {a: this.a, facts: this.facts, terrain: this.o.terrain, sig: signals(this.meters, this.lastCheckS())};
    }

    private lastCheckS(): number {
        return (this.lastCheck ?? this.o.now) / 1000;
    }

    /** A button: a behaviour plays (animation only); Hunt and Court need the shared Ark. */
    press(button: PracticeButton, now: number): PressResult {
        if (button === "hunt" || button === "court") {
            this.log(`[ark practice] ${button}: shared mode only (nothing decided, nothing recorded)`);
            return {kind: "shared_only", button};
        }
        this.active = {behaviour: button, since: now, yaw: this.mover.yaw};
        this.log(`[ark practice] ${button} (animation only, nothing recorded)`);
        return {kind: "played", behaviour: button, clips: BEHAVIOUR_CLIPS[button]};
    }

    /** One frame: the player's input (world-space direction), `dt` in seconds, `now` in ms. */
    step(input: ControlInput, dt: number, now: number): PracticeFrame {
        const behaviour = this.behaviourAt(now, input);
        const ctx = this.ctx();
        const step = Math.min(dt, 0.1);
        let next = stepMover(this.mover, behaviour ? NO_INPUT : input, step, ctx);
        let backing = 0;
        if (behaviour?.behaviour === "back_off" && (now - behaviour.since) / 1000 < BACK_OFF_STEP_S) {
            // Backing away: slowly, the way it came, still facing what it backs from, onto ground it can walk on.
            const v = Math.min(this.a.walk * 0.4, 1.5);
            const nx = next.x - Math.sin(behaviour.yaw) * v * step;
            const nz = next.z - Math.cos(behaviour.yaw) * v * step;
            const cell = this.o.terrain.cell(nx, nz);
            // (The mover's own speed stays at rest: its momentum would carry it forward again.)
            if (cell && cell.flags & CELL.WALK && cell.slope < 1) {
                next = {...next, x: nx, z: nz, y: this.o.terrain.height(nx, nz), yaw: behaviour.yaw, speed: 0};
                backing = v;
            }
        }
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
        const cell = this.o.terrain.cell(next.x, next.z);
        const suit = suitability(this.a, this.home, cell);
        const kind = next.speed < 0.05 && next.mode !== "air" ? "idle" : drainKind(next.mode, next.clip, next.speed, this.a);
        this.meters = stepMeters(this.meters, {kind, s: suit.s, dt: Math.min(dt, 0.1), nowS: now / 1000});
        return {
            x: next.x,
            z: next.z,
            y: next.y,
            yaw: next.yaw,
            speed: Math.max(next.speed, backing),
            mode: next.mode,
            pitch: next.pitch,
            moving: next.speed > 0.05 || backing > 0,
            grounded: next.mode === "ground" || next.mode === "wade",
            clips: behaviour ? BEHAVIOUR_CLIPS[behaviour.behaviour] : null,
            behaviour: behaviour?.behaviour ?? null,
            stamina: this.meters.stamina,
            habitat: suit.s,
            notice: next.blocked,
            corrections: this.corrections
        };
    }

    /** The behaviour playing now: it ends on its own, or when the player steers. */
    private behaviourAt(now: number, input: ControlInput) {
        const active = this.active;
        if (!active) return null;
        const age = (now - active.since) / 1000;
        if (age >= BEHAVIOUR_SECONDS[active.behaviour] || (input.amount > 0.1 && age > 0.3)) {
            this.active = null;
            return null;
        }
        return active;
    }
}
