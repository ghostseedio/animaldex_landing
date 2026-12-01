/**
 * Steering an animal on the page, practice and live through one path (lane PC-SCENE-MODULES; read-scene §4.1):
 *
 *   input (`input.ts`) → a driver → the mover (`mover.ts`) → the puppet the scene draws, the chase camera (`camera.ts`)
 *   and the HUD (`hud.ts`).
 *
 * - **`PracticeDriver`** (decision 534): no server. The mover checks its own poses at the wire's 10 Hz and works out its
 *   meters; the behaviour buttons play animations (decision 538's three), Hunt and Court say "shared mode only". It is
 *   practice's room (`src/ark-practice/room.ts`) on these modules: the same clips, timings and back-off step.
 * - **`LiveDriver`**: ark-control (`net.ts`). The mover predicts, the server corrects; meters come from the server; the
 *   act buttons send acts and the line says only what the engine answers (rule book §1.4; decision 544: an outcome
 *   shows whenever it comes, after a `not_now` too). v1's eaten → held path, Talk and the crossing are gone: an engine
 *   meal or mating takes the body through the scene (`hold`, then `reseed` from where the act left it).
 * - **`PlayerControl`**: one session's input, view, camera, HUD and puppet over either driver. While it runs it holds
 *   the view in hand (`holdInteraction("control")`, BRIEF Fix 7, `runtime/input-budget.ts`) and lets go on `stop` and
 *   `dispose`.
 *
 * No three.js and no `index.ts` here: lane PC-SCENE-HOOKS wires this into the scene.
 */

import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {signals} from "@/ark-control/meters";
import type {Abilities} from "@/ark-control/species";
import {CELL} from "@/ark-control/terrain";
import type {EngineMove, HuntResult, MeterMessage, NarrateRecipe, ReleaseReason, ControlDeniedReason, ServerAct, StrikeTarget} from "@/ark-control/protocol";
import type {IslandId} from "@/ark-control/islands";
import {ChaseView, easeCamera, REST_PITCH, thirdPerson, type CameraPose, type CameraWorld} from "@/ark-scene/control/camera";
import {ControlHud, HUD_WORDS, hudButtons, outcomeLine, type ActionState} from "@/ark-scene/control/hud";
import {behavioursOf} from "@/ark-control/behaviours";
import {ACTION_SLOTS, ControlInputs, type ActionSlot, type ControlAction, type InputTargets} from "@/ark-scene/control/input";
import {ControlMover, puppetOf, type ControlAnimal, type ControlPose, type ControlPuppet, type ControlWorld} from "@/ark-scene/control/mover";
import {ControlNet, type NetEvents, type NetOptions, type OwnSession} from "@/ark-scene/control/net";

export {ControlWorld, ControlMover, localSampler, puppetOf, startPoseFor} from "@/ark-scene/control/mover";
export type {ControlAnimal, ControlPose, ControlPuppet} from "@/ark-scene/control/mover";

/** What a driver gives each frame. */
export type DriverFrame = {
    pose: ControlPose;
    stamina: number;
    habitat: number;
    /** A behaviour's clips while it plays (the first the rig has), else null. */
    clips: readonly string[] | null;
};

export interface ControlDriver {
    readonly kind: "practice" | "live";
    readonly animalId: string;
    /** One frame; null before the body is there (live: until `control-ok`). */
    step(input: ControlInput, dt: number, nowMs: number): DriverFrame | null;
    /** An action button or a species move (`moves`: the scene's signature moves for its kind). */
    act(action: ControlAction, nowMs: number): void;
    /** Each action's state for the HUD. */
    actions(): ActionState[];
    /** Its kind's abilities, once the body is there (the camera's size, the HUD's buttons). */
    abilities(): Abilities | null;
    /** An engine act has the body (live; practice never has one). */
    hold(on: boolean): void;
    reseed(at: {x: number; z: number; yaw: number}): void;
    stop(): void;
}

// MARK: Practice

/** The three behaviour acts of decision 538 (animation only in practice), and the two that need the shared Ark. */
export const BEHAVIOURS = ["share", "show_food", "back_off"] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];

/** Each behaviour's clips, the first its rig has (`rig-player.ts` names), and how long it holds (practice's room). */
export const BEHAVIOUR_CLIPS: Readonly<Record<Behaviour, readonly string[]>> = {
    share: ["groom", "graze", "call"],
    show_food: ["graze", "dig", "display"],
    back_off: ["rear", "display", "scan", "call"]
};
export const BEHAVIOUR_SECONDS: Readonly<Record<Behaviour, number>> = {share: 3, show_food: 3, back_off: 2.4};
/** Back off: it first steps back this long (s), slowly, facing the way it was. */
export const BACK_OFF_STEP_S = 0.9;

const isBehaviour = (slot: ActionSlot): slot is Behaviour => (BEHAVIOURS as readonly string[]).includes(slot);

export class PracticeDriver implements ControlDriver {
    readonly kind = "practice" as const;
    readonly animalId: string;
    readonly mover: ControlMover;
    private active: {behaviour: Behaviour; since: number; yaw: number} | null = null;
    private readonly log: (line: string) => void;

    constructor(world: ControlWorld, animal: ControlAnimal, start: {x: number; z: number; yaw: number}, options: {now: () => number; log?: (line: string) => void}) {
        this.animalId = animal.id;
        this.mover = new ControlMover(world, animal, start, {selfCheck: true, localMeters: true, now: options.now});
        this.log = options.log ?? (() => undefined);
    }

    act(action: ControlAction, nowMs: number): void {
        if (action.kind !== "action") return;
        if (!isBehaviour(action.slot)) {
            this.log(`[ark practice] ${action.slot}: shared mode only (nothing decided, nothing recorded)`);
            return;
        }
        this.active = {behaviour: action.slot, since: nowMs, yaw: this.mover.state().yaw};
        this.log(`[ark practice] ${action.slot} (animation only, nothing recorded)`);
    }

    actions(): ActionState[] {
        return ACTION_SLOTS.map((slot) => (isBehaviour(slot) ? {slot, enabled: true, why: null} : {slot, enabled: false, why: HUD_WORDS.sharedOnly}));
    }

    private behaviourAt(nowMs: number, input: ControlInput) {
        const active = this.active;
        if (!active) return null;
        const age = (nowMs - active.since) / 1000;
        if (age >= BEHAVIOUR_SECONDS[active.behaviour] || (input.amount > 0.1 && age > 0.3)) {
            this.active = null;
            return null;
        }
        return active;
    }

    step(input: ControlInput, dt: number, nowMs: number): DriverFrame {
        const behaviour = this.behaviourAt(nowMs, input);
        let pose = this.mover.step(behaviour ? NO_INPUT : input, dt);
        let backing = 0;
        if (behaviour?.behaviour === "back_off" && (nowMs - behaviour.since) / 1000 < BACK_OFF_STEP_S) {
            // Backing away: slowly, the way it came, still facing what it backs from, onto ground it can walk on.
            const step = Math.min(Math.max(dt, 0), 0.1);
            const v = Math.min(this.mover.a.walk * 0.4, 1.5);
            const s = this.mover.state();
            const nx = s.x - Math.sin(behaviour.yaw) * v * step;
            const nz = s.z - Math.cos(behaviour.yaw) * v * step;
            const t = this.mover.terrainNow();
            const cell = t.cell(nx, nz);
            // (The mover's own speed stays at rest: its momentum would carry it forward again.)
            if (cell && cell.flags & CELL.WALK && cell.slope < 1) {
                this.mover.place({x: nx, z: nz, y: t.height(nx, nz), yaw: behaviour.yaw, speed: 0});
                pose = {...this.mover.pose(), moving: true};
                backing = v;
            }
        }
        const meters = this.mover.meters() ?? {stamina: 1, habitat: 1};
        return {pose: backing ? {...pose, speed: backing} : pose, stamina: meters.stamina, habitat: meters.habitat, clips: behaviour ? BEHAVIOUR_CLIPS[behaviour.behaviour] : null};
    }

    abilities(): Abilities {
        return this.mover.a;
    }

    hold(): void {
        // (Practice has no engine acts.)
    }

    reseed(at: {x: number; z: number; yaw: number}): void {
        this.mover.reseed(at);
    }

    stop(): void {
        this.active = null;
    }
}

// MARK: Live

/** An act's answer for the page: what the HUD says and what the scene plays (only from the engine). */
export type ControlEvent =
    | {kind: "started"; session: OwnSession}
    | {kind: "denied"; reason: ControlDeniedReason}
    | {kind: "released"; reason: ReleaseReason}
    /** A controlled hunter locked on to this player's animal. */
    | {kind: "hunted"; hunterIdx: number}
    /** The engine's outcome (to the actor and every watcher): the scene plays it (`addMeals`, `addEscapes`, `addMatings`). */
    | {kind: "outcome"; act: Extract<ServerAct, {act: "outcome"}>; mine: boolean}
    | {kind: "refused"; seq: number; line: string}
    | {kind: "void"; actId: string; line: string}
    | {kind: "offer"; offerId: string; fromIdx: number; expiresIn: number}
    | {kind: "narrate"; idx: number; recipe: NarrateRecipe}
    /** A controlled animal near by plays one of its kind's own behaviours (decision 550; the scene looks it up by slug). */
    | {kind: "behaviour"; idx: number; behaviour: string};

/** What a live act button sends: the scene picks the target (PC-SCENE-ACTS: engine discs, food links). */
export type LiveTargets = {
    strike?: () => StrikeTarget | null;
    court?: () => string | null;
    /** The species' moves by slot (6–9): an engine move or a narration recipe. */
    moves?: readonly ({kind: "move"; move: EngineMove} | {kind: "narrate"; recipe: NarrateRecipe})[];
};

export class LiveDriver implements ControlDriver {
    readonly kind = "live" as const;
    readonly animalId: string;
    readonly net: ControlNet;
    private mover: ControlMover | null = null;
    private meter: MeterMessage | null = null;
    private readonly pending = new Map<number, ActionSlot | "move">();
    private lastInput: ControlInput | null = null;
    private readonly island: IslandId;

    constructor(
        private readonly world: ControlWorld,
        private readonly animal: ControlAnimal,
        ticket: string,
        start: {x: number; z: number; yaw: number; y: number; mode: import("@/ark-control/protocol").Mode},
        net: NetOptions,
        private readonly targets: LiveTargets,
        private readonly emit: (event: ControlEvent) => void,
        events: Pick<NetEvents, "onStatus" | "onClock" | "onControlled"> = {}
    ) {
        this.animalId = animal.id;
        const island = world.islandAt(start.x, start.z);
        if (!island || island !== net.island) throw new Error("control: the room is for another island");
        this.island = island;
        const local = world.toLocal(island, start.x, start.z);
        this.net = new ControlNet(net, {
            ...events,
            onControl: (session) => this.started(session),
            onDenied: (reason) => emit({kind: "denied", reason}),
            onReleased: (reason) => {
                this.mover = null;
                emit({kind: "released", reason});
            },
            onCorrection: (c) => this.mover?.correct(c),
            onMeter: (m) => {
                this.meter = m;
                this.mover?.setSignals(signals({stamina: m.stamina, exposure: m.exposure, lyingUntil: 0}, this.net.serverNow() / 1000));
            },
            onAct: (act) => this.onAct(act)
        });
        this.net.startControl(ticket, {x: local.x, y: start.y, z: local.z, yaw: start.yaw, mode: start.mode});
    }

    private started(session: OwnSession): void {
        if (session.animalId !== this.animal.id) return;
        const at = this.world.toWorld(this.island, session.start.x, session.start.z);
        // (A resume keeps the mover it had: the server's next correction puts it right.)
        this.mover ??= new ControlMover(this.world, this.animal, {x: at.x, z: at.z, yaw: session.start.yaw, y: session.start.y, mode: session.start.mode});
        this.emit({kind: "started", session});
    }

    private onAct(act: ServerAct): void {
        switch (act.act) {
            case "threat":
                this.emit({kind: "hunted", hunterIdx: act.hunterIdx});
                return;
            case "outcome":
                // (Decision 544: shown whenever it comes, after a not_now refusal for its seq too.)
                if (act.seq !== undefined) this.pending.delete(act.seq);
                this.emit({kind: "outcome", act, mine: act.seq !== undefined});
                return;
            case "refusal":
                this.emit({kind: "refused", seq: act.seq, line: outcomeLine({kind: "refusal", code: act.code})});
                return;
            case "void":
                this.emit({kind: "void", actId: act.actId, line: outcomeLine({kind: "void", reason: act.reason})});
                return;
            case "court":
                this.emit({kind: "offer", offerId: act.offerId, fromIdx: act.fromIdx, expiresIn: act.expiresIn});
                return;
            case "narrate":
                this.emit({kind: "narrate", idx: act.idx, recipe: act.recipe});
                return;
            case "behaviour":
                this.emit({kind: "behaviour", idx: act.idx, behaviour: act.behaviour});
                return;
        }
    }

    /**
     * A species button (decision 550): one of its kind's own behaviours, by id (`buttonsOf`/`behavioursOf`, the list
     * practice's buttons come from). The actor plays it at once; the server relays it to the area and records it. An id
     * its kind does not have sends nothing.
     */
    behaviour(id: string): number | null {
        if (!this.mover || !behavioursOf(this.animal.slug).some((b) => b.id === id)) return null;
        return this.net.behaviour(id);
    }

    act(action: ControlAction): void {
        if (!this.mover) return;
        if (action.kind === "move") {
            const m = this.targets.moves?.[action.index];
            if (!m) return;
            const seq = m.kind === "move" ? this.net.move(m.move) : this.net.narrate(m.recipe);
            if (seq !== null && m.kind === "move") this.pending.set(seq, "move");
            return;
        }
        if (action.slot === "hunt") {
            const target = this.targets.strike?.() ?? null;
            const seq = target ? this.net.strike(target) : null;
            if (seq !== null) this.pending.set(seq, "hunt");
        } else if (action.slot === "court") {
            const partner = this.targets.court?.() ?? null;
            const seq = partner ? this.net.court(partner) : null;
            if (seq !== null) this.pending.set(seq, "court");
        }
        // (The fixed Share / Show food / Back off slots are 538's, replaced by decision 550: a species button goes through
        // `behaviour(id)`. The HUD's slots become practice's `buttonsOf` panel in PC-SCENE-HOOKS: one path.)
    }

    actions(): ActionState[] {
        const waiting = this.pending.size > 0;
        return ACTION_SLOTS.map((slot) => {
            if (slot === "hunt") return {slot, enabled: !waiting && Boolean(this.targets.strike?.()), why: waiting ? HUD_WORDS.refusal.not_now : null};
            if (slot === "court") return {slot, enabled: !waiting && Boolean(this.targets.court?.()), why: waiting ? HUD_WORDS.refusal.not_now : null};
            return {slot, enabled: true, why: null};
        });
    }

    abilities(): Abilities | null {
        return this.mover?.a ?? null;
    }

    step(input: ControlInput, dt: number): DriverFrame | null {
        const mover = this.mover;
        if (!mover) return null;
        this.lastInput = input;
        const pose = mover.step(input, dt);
        this.net.sendOwn(mover.state(), this.lastInput);
        return {pose, stamina: this.meter?.stamina ?? 1, habitat: this.meter?.habitat ?? 1, clips: null};
    }

    /** The line for an outcome the actor gets (`HUD_WORDS`): only the engine's result. */
    static outcomeText(act: Extract<ServerAct, {act: "outcome"}>): string {
        return act.kind === "hunt" ? outcomeLine({kind: "hunt", result: act.result as HuntResult}) : act.kind === "bond" ? outcomeLine({kind: "bond"}) : outcomeLine({kind: "move"});
    }

    hold(on: boolean): void {
        this.mover?.hold(on);
    }

    reseed(at: {x: number; z: number; yaw: number}): void {
        this.mover?.reseed(at);
    }

    stop(): void {
        this.net.release();
        this.mover = null;
        this.net.dispose();
    }
}

// MARK: One session

export type PlayerControlOptions = {
    /** The scene's element (drags) and the window (keys). */
    targets: InputTargets;
    /** The camera's world (ground, water, the runtime's cast). */
    camera: CameraWorld;
    /** The HUD's host (null: the page draws its own from `hud()`). */
    hudHost?: HTMLElement | null;
    name: string;
    touch: boolean;
    /** Drags look round through the chase view (live: OrbitControls is off); false keeps the page's own camera. */
    look: boolean;
    /** The view in hand while steering (`runtime.input.holdInteraction`, BRIEF Fix 7). */
    holdInteraction?: (reason: string) => () => void;
    /** The clock (ms). */
    now?: () => number;
    /** Stop pressed, or Esc. */
    onStop?: () => void;
};

/** One session's input, view, camera, HUD and puppet over a driver. */
export class PlayerControl {
    readonly input: ControlInputs;
    readonly view = new ChaseView();
    private hudView: ControlHud | null = null;
    private frame: DriverFrame | null = null;
    private cameraPose: CameraPose | null = null;
    private release: (() => void) | null;
    private line: {text: string; until: number} | null = null;
    private hudAt = -Infinity;
    private readonly now: () => number;
    private stopped = false;
    readonly puppet: ControlPuppet;

    constructor(readonly driver: ControlDriver, private readonly o: PlayerControlOptions) {
        this.now = o.now ?? (() => performance.now());
        this.input = new ControlInputs(o.targets, {view: o.look ? this.view : null, onAction: (action) => this.act(action), onRelease: () => this.requestStop()});
        this.release = o.holdInteraction ? o.holdInteraction("control") : null;
        if (o.hudHost) {
            this.hudView = new ControlHud(o.hudHost, {
                kind: driver.kind,
                name: o.name,
                touch: o.touch,
                onStop: () => this.requestStop(),
                onAction: (slot) => this.act({kind: "action", slot}),
                onButton: (button, down) => (down ? this.input.press(button) : button === "takeoff" || button === "land" || button === "dig" || button === "climb" ? undefined : this.input.releaseButton(button)),
                onStick: (tilt) => this.input.setStick(tilt)
            });
        }
        this.puppet = puppetOf(driver.animalId, () => this.frame?.pose ?? null, () => this.frame?.clips ?? null);
        if (o.touch) this.view.pitch = REST_PITCH.phone;
    }

    private requestStop(): void {
        this.o.onStop?.();
        this.stop();
    }

    act(action: ControlAction): void {
        if (this.stopped) return;
        if (this.driver.kind === "practice" && action.kind === "action" && (action.slot === "hunt" || action.slot === "court")) this.say(`${HUD_WORDS.actions[action.slot]}: ${HUD_WORDS.sharedOnly}`);
        this.driver.act(action, this.now());
    }

    /** A line on the HUD for a few seconds (an answer, a refusal). */
    say(text: string, seconds = 3): void {
        this.line = {text, until: this.now() + seconds * 1000};
    }

    /** A live event the page passes back (the driver's `emit`): the HUD's line for the actor's answers. */
    heard(event: ControlEvent): void {
        if (event.kind === "outcome" && event.mine) this.say(LiveDriver.outcomeText(event.act));
        else if (event.kind === "refused" || event.kind === "void") this.say(event.line);
    }

    /** One frame (`dt` s): the input, the driver, the view and the camera. The camera pose is the scene's to apply. */
    step(dt: number): {frame: DriverFrame | null; camera: CameraPose | null} {
        if (this.stopped) return {frame: null, camera: null};
        const now = this.now();
        const input = this.input.sample(this.view.yaw, dt);
        const frame = this.driver.step(input, dt, now);
        this.frame = frame;
        const a = this.driver.abilities();
        if (frame && a) {
            this.view.follow(frame.pose.yaw, frame.pose.moving, dt, now / 1000, this.o.touch ? REST_PITCH.phone : REST_PITCH.desktop);
            const wanted = thirdPerson(frame.pose, a, this.view, this.o.camera);
            this.cameraPose = easeCamera(this.cameraPose, wanted, dt);
        }
        if (this.hudView && now - this.hudAt > 250) {
            this.hudAt = now;
            const line = this.line && this.line.until > now ? this.line.text : null;
            const blocked = frame?.pose.blocked ? HUD_WORDS.blocked[frame.pose.blocked] : null;
            this.hudView.update({stamina: frame?.stamina ?? 1, habitat: frame?.habitat ?? 1, notice: blocked, line, buttons: frame && a ? hudButtons(a, frame.pose.mode) : [], actions: this.driver.actions()});
        }
        return {frame, camera: this.cameraPose};
    }

    /** The camera's heading (the input steers relative to it). */
    cameraYaw(): number {
        return this.view.yaw;
    }

    hold(on: boolean): void {
        this.driver.hold(on);
    }

    reseed(at: {x: number; z: number; yaw: number}): void {
        this.driver.reseed(at);
    }

    stopping(): boolean {
        return this.stopped;
    }

    /** Ends the session: the driver lets go, the input and the HUD go, the view in hand is let go. */
    stop(): void {
        if (this.stopped) return;
        this.stopped = true;
        this.driver.stop();
        this.input.dispose();
        this.hudView?.dispose();
        this.hudView = null;
        const release = this.release;
        this.release = null;
        release?.();
    }

    dispose(): void {
        this.stop();
    }
}
