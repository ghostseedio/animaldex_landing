/**
 * The player's input while steering an animal, practice's and live's alike (lane PC-SCENE-MODULES; design §4.1–4.2),
 * as the core's `ControlInput`, relative to the camera (up on the stick, or W, goes away from it).
 *
 * Desktop: WASD or the arrows move; Shift runs; Ctrl (or W tapped twice) sprints; Z stalks; E or Space up and Q or C
 * down (a swimmer's depth, a flyer's climb, a climber on the trunk); Space also takes off and, held, flaps; X dives (a
 * raptor's stoop, a seabird's plunge); L lands; B digs in or comes up; F climbs on or off; 1–6 the kind's own buttons
 * (decision 550: `buttonsOf`, its behaviours from its own data, then Hunt and Court where it has them, never a fixed
 * list) and 7–9 its engine moves; Esc lets go. A drag looks round. A gamepad works
 * too (left stick moves, right stick looks, A takes off, B lands).
 *
 * Phones and the apps: the HUD's stick (`hud.ts` sets it here: walking below `RUN_TILT`, running past it), a drag
 * elsewhere looks round, and the HUD's buttons (`press` / `releaseButton`).
 *
 * Practice's keys (decision 534: WASD, Shift, E/Space up, Q/C down, 1–6 its buttons, Esc) are a subset, unchanged. The pure parts
 * (`stickTilt`, `keysTilt`, `keysVertical`, `tiltInput`) are practice's `src/ark-practice/input.ts`, moved here.
 */

import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {BUTTONS_MOST} from "@/ark-control/behaviours";
import type {ChaseView} from "@/ark-scene/control/camera";

/** How far the stick goes from its middle before it is at full tilt (px), and its dead zone (a fraction of that). */
export const STICK_RADIUS_PX = 56;
export const STICK_DEAD = 0.12;
/** Past this tilt the animal trots or runs (its run cap); below it, it walks. */
export const RUN_TILT = 0.92;
/** Two presses of W this close (ms) sprint. */
export const DOUBLE_TAP_MS = 300;
/** A drag's turn (rad a pixel). */
export const LOOK_PER_PX = 0.0035;

/** A stick (or the keys) as a tilt: x right, y up (away from the camera), each −1…1, length at most 1. */
export type Tilt = {x: number; y: number};

/** The stick's tilt from its touch's offset (px, screen y down) from where it started. */
export function stickTilt(dx: number, dy: number, radius = STICK_RADIUS_PX): Tilt {
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return {x: 0, y: 0};
    const k = Math.min(len, radius) / len / radius;
    return {x: dx * k, y: -dy * k};
}

/** The keys held (WASD or the arrows) as a tilt. */
export function keysTilt(keys: ReadonlySet<string>): Tilt {
    const has = (...codes: string[]) => codes.some((code) => keys.has(code));
    const x = (has("KeyD", "ArrowRight") ? 1 : 0) - (has("KeyA", "ArrowLeft") ? 1 : 0);
    const y = (has("KeyW", "ArrowUp") ? 1 : 0) - (has("KeyS", "ArrowDown") ? 1 : 0);
    const len = Math.hypot(x, y);
    return len > 1 ? {x: x / len, y: y / len} : {x, y};
}

/** Up or down (a swimmer's depth, a flyer's climb): E or Space up, Q or C down; −1…1. */
export function keysVertical(keys: ReadonlySet<string>): number {
    const has = (...codes: string[]) => codes.some((code) => keys.has(code));
    return (has("KeyE", "Space") ? 1 : 0) - (has("KeyQ", "KeyC") ? 1 : 0);
}

/**
 * The tilt as the core's input: in world space from the camera's heading (`cameraYaw`, the scene's convention: forward
 * is (sin yaw, cos yaw)), walking below `RUN_TILT` and running at full tilt or with `run` held.
 */
export function tiltInput(tilt: Tilt, cameraYaw: number, run: boolean): ControlInput {
    const amount = Math.min(Math.hypot(tilt.x, tilt.y), 1);
    if (amount < STICK_DEAD) return NO_INPUT;
    const fx = Math.sin(cameraYaw);
    const fz = Math.cos(cameraYaw);
    // Right of the camera's heading (y up): (−cos yaw, sin yaw).
    const dirX = fx * tilt.y - fz * tilt.x;
    const dirZ = fz * tilt.y + fx * tilt.x;
    const len = Math.hypot(dirX, dirZ) || 1;
    return {...NO_INPUT, dirX: dirX / len, dirZ: dirZ / len, amount, run: run || amount >= RUN_TILT};
}

// MARK: Actions

/**
 * The kind's own buttons (decision 550: `buttonsOf(slug)`, the list practice's panel shows) are keys 1–6 in its order:
 * its behaviours, then Hunt and Court where its data has them. No fixed slots: a kind with fewer has fewer keys.
 */
export const BUTTON_KEYS = BUTTONS_MOST;
/** The species' engine moves (signature moves the engine decides), by their number keys after the buttons (7–9). */
export const MOVE_SLOTS = 9 - BUTTON_KEYS;

/** A button by its place in the kind's `buttonsOf` list, or an engine move by its slot. */
export type ControlAction = {kind: "button"; index: number} | {kind: "move"; index: number};

/** The action a key press asks for (`event.key`), or null. */
export function actionForKey(key: string): ControlAction | null {
    if (!/^[1-9]$/.test(key)) return null;
    const n = Number(key);
    return n <= BUTTON_KEYS ? {kind: "button", index: n - 1} : {kind: "move", index: n - BUTTON_KEYS - 1};
}

/** The key that presses a button (its place in the list), or null past the keys. */
export function keyForButton(index: number): string | null {
    return Number.isInteger(index) && index >= 0 && index < BUTTON_KEYS ? String(index + 1) : null;
}

/** Every key code the input takes (the page's own handlers leave these alone while steering). */
export const CONTROL_KEYS: ReadonlySet<string> = new Set([
    "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
    "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
    "Space", "KeyQ", "KeyE", "KeyC", "KeyZ", "KeyX", "KeyL", "KeyB", "KeyF", "Escape"
]);

/** The HUD's held buttons. */
export type HeldButton = "run" | "up" | "down" | "fly" | "dive";
/** The HUD's one-press buttons. */
export type PressButton = "takeoff" | "land" | "dig" | "climb" | "jump";

/** What the input reads in a frame: keys held and newly pressed, the HUD's buttons, a stick, a gamepad. */
export type InputFrame = {
    keys: ReadonlySet<string>;
    /** Pressed since the last frame. */
    edges: ReadonlySet<string>;
    held: ReadonlySet<HeldButton>;
    pressed: ReadonlySet<PressButton>;
    stick: Tilt | null;
    pad: GamepadFrame | null;
    /** W tapped twice and still held. */
    sprintLatch: boolean;
};

export type GamepadFrame = {move: Tilt; look: Tilt; a: boolean; b: boolean; run: boolean};

/** One frame's input from what was read (pure: the class below reads the page). */
export function frameInput(f: InputFrame, cameraYaw: number): ControlInput {
    const k = (code: string) => f.keys.has(code);
    let tilt = keysTilt(f.keys);
    let run = k("ShiftLeft") || k("ShiftRight") || f.held.has("run");
    if (f.pad && Math.hypot(f.pad.move.x, f.pad.move.y) > 0) {
        tilt = f.pad.move;
        run = run || f.pad.run;
    }
    if (f.stick && Math.hypot(f.stick.x, f.stick.y) >= STICK_DEAD) tilt = f.stick;
    const moved = tiltInput(tilt, cameraYaw, run);
    const vertical = Math.max(-1, Math.min(1, keysVertical(f.keys) + (f.held.has("up") ? 1 : 0) - (f.held.has("down") ? 1 : 0)));
    const edge = (code: string) => f.edges.has(code);
    return {
        ...moved,
        sprint: moved.run && (k("ControlLeft") || k("ControlRight") || f.sprintLatch),
        stalk: k("KeyZ"),
        vertical,
        takeoff: edge("Space") || f.pressed.has("takeoff") || Boolean(f.pad?.a),
        // (PC-FEEL item 5: the touch Jump button; Space on land jumps a jumper by its kind, `jump.ts` landSpace.)
        ...(f.pressed.has("jump") ? {jump: true} : {}),
        land: edge("KeyL") || f.pressed.has("land") || Boolean(f.pad?.b),
        dig: edge("KeyB") || f.pressed.has("dig"),
        climb: edge("KeyF") || f.pressed.has("climb"),
        flap: k("Space") || f.held.has("fly"),
        dive: k("KeyX") || f.held.has("dive")
    };
}

// MARK: The page

/** Where the input listens: the keys on the window, the pointer on the scene's element. */
export type InputTargets = {keys: EventTarget; pointer: EventTarget; now?: () => number};

export type ControlInputsOptions = {
    /** Drags look round through this view (live: OrbitControls is off). Absent: the page's own camera takes drags (practice today). */
    view?: ChaseView | null;
    /** A button (1–6) or an engine move (7–9) by its key. */
    onAction?: (action: ControlAction) => void;
    /** Esc: let go. */
    onRelease?: () => void;
};

const typing = (target: EventTarget | null) => {
    const el = target as {tagName?: string; isContentEditable?: boolean} | null;
    return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable));
};

/** The keys, a drag, the HUD's stick and buttons, and a gamepad, read into one `ControlInput` a frame. */
export class ControlInputs {
    private readonly keys = new Set<string>();
    private readonly edges = new Set<string>();
    private readonly held = new Set<HeldButton>();
    private readonly pressed = new Set<PressButton>();
    private stick: Tilt | null = null;
    private lastW = -Infinity;
    private sprintLatch = false;
    private padA = false;
    private drag: {id: number; x: number; y: number} | null = null;
    private readonly cleanup: Array<() => void> = [];
    private readonly now: () => number;

    constructor(targets: InputTargets, private readonly options: ControlInputsOptions = {}) {
        this.now = targets.now ?? (() => performance.now());
        const on = (target: EventTarget, type: string, fn: (event: Event) => void) => {
            target.addEventListener(type, fn);
            this.cleanup.push(() => target.removeEventListener(type, fn));
        };
        on(targets.keys, "keydown", (e) => this.onKey(e as KeyboardEvent, true));
        on(targets.keys, "keyup", (e) => this.onKey(e as KeyboardEvent, false));
        on(targets.keys, "blur", () => this.clear());
        on(targets.pointer, "pointerdown", (e) => this.onDown(e as PointerEvent));
        on(targets.keys, "pointermove", (e) => this.onMove(e as PointerEvent));
        on(targets.keys, "pointerup", (e) => this.onUp(e as PointerEvent));
        on(targets.keys, "pointercancel", (e) => this.onUp(e as PointerEvent));
    }

    private onKey(e: KeyboardEvent, down: boolean): void {
        if (typing(e.target)) return;
        if (down) {
            const action = actionForKey(e.key);
            if (action) {
                this.options.onAction?.(action);
                return;
            }
        }
        if (!CONTROL_KEYS.has(e.code)) return;
        e.preventDefault?.();
        if (!down) {
            this.keys.delete(e.code);
            if (e.code === "KeyW" || e.code === "ArrowUp") this.sprintLatch = false;
            return;
        }
        if (this.keys.has(e.code)) return;
        this.keys.add(e.code);
        this.edges.add(e.code);
        if (e.code === "KeyW" || e.code === "ArrowUp") {
            const now = this.now();
            if (now - this.lastW < DOUBLE_TAP_MS) this.sprintLatch = true;
            this.lastW = now;
        }
        if (e.code === "Escape") this.options.onRelease?.();
    }

    private onDown(e: PointerEvent): void {
        if (!this.options.view) return;
        if ((e.target as {closest?: (s: string) => unknown} | null)?.closest?.("[data-ark-control-ui]")) return;
        this.drag = {id: e.pointerId, x: e.clientX, y: e.clientY};
    }

    private onMove(e: PointerEvent): void {
        const view = this.options.view;
        if (!view || !this.drag || this.drag.id !== e.pointerId) return;
        const scale = e.pointerType === "mouse" ? 1 : 1.4;
        view.look(-(e.clientX - this.drag.x) * LOOK_PER_PX * scale, -(e.clientY - this.drag.y) * LOOK_PER_PX * scale, this.now() / 1000);
        this.drag = {id: e.pointerId, x: e.clientX, y: e.clientY};
    }

    private onUp(e: PointerEvent): void {
        if (this.drag && this.drag.id === e.pointerId) this.drag = null;
    }

    /** The HUD's stick (null: let go). */
    setStick(tilt: Tilt | null): void {
        this.stick = tilt;
    }

    /** The HUD's buttons: held while pressed (run, up, down, fly, dive) or pressed once (takeoff, land, dig, climb, jump). */
    press(button: HeldButton | PressButton): void {
        if (button === "takeoff" || button === "land" || button === "dig" || button === "climb" || button === "jump") this.pressed.add(button);
        else this.held.add(button);
    }

    releaseButton(button: HeldButton): void {
        this.held.delete(button);
    }

    /** Everything let go (the window lost focus, control ended). */
    clear(): void {
        this.keys.clear();
        this.edges.clear();
        this.held.clear();
        this.pressed.clear();
        this.stick = null;
        this.drag = null;
        this.sprintLatch = false;
    }

    private gamepad(dt: number): GamepadFrame | null {
        const nav = typeof navigator !== "undefined" ? (navigator as {getGamepads?: () => ArrayLike<Gamepad | null>}) : null;
        const pads = nav?.getGamepads ? Array.from(nav.getGamepads()) : [];
        for (const pad of pads) {
            if (!pad) continue;
            const dead = (v: number | undefined) => (Math.abs(v ?? 0) < 0.15 ? 0 : (v ?? 0));
            const frame: GamepadFrame = {move: {x: dead(pad.axes[0]), y: -dead(pad.axes[1])}, look: {x: dead(pad.axes[2]), y: -dead(pad.axes[3])}, a: false, b: Boolean(pad.buttons[1]?.pressed), run: Boolean(pad.buttons[10]?.pressed || pad.buttons[7]?.pressed)};
            // (A takes off once a press.)
            const a = Boolean(pad.buttons[0]?.pressed);
            frame.a = a && !this.padA;
            this.padA = a;
            if (this.options.view && (frame.look.x || frame.look.y)) this.options.view.look(-frame.look.x * 2.1 * dt, frame.look.y * 1.4 * dt, this.now() / 1000);
            return frame;
        }
        return null;
    }

    /** This frame's input (the move turned by the camera's heading into world space). Presses are cleared. */
    sample(cameraYaw: number, dt: number): ControlInput {
        const input = frameInput({keys: this.keys, edges: this.edges, held: this.held, pressed: this.pressed, stick: this.stick, pad: this.gamepad(dt), sprintLatch: this.sprintLatch}, cameraYaw);
        this.edges.clear();
        this.pressed.clear();
        return input;
    }

    dispose(): void {
        for (const fn of this.cleanup) fn();
        this.cleanup.length = 0;
        this.clear();
    }
}
