/**
 * Practice mode's input (decision 534): a virtual stick on a touch screen, the keys on a desktop, turned into the
 * core's `ControlInput` relative to the camera (up on the stick, or W, goes away from the camera). Pure.
 */

import {NO_INPUT, type ControlInput} from "@/ark-control/movement";

/** How far the stick goes from its middle before it is at full tilt (px), and its dead zone (a fraction of that). */
export const STICK_RADIUS_PX = 56;
export const STICK_DEAD = 0.12;
/** Past this tilt the animal trots or runs (its run cap); below it, it walks. */
export const RUN_TILT = 0.92;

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

/**
 * The tilt as the core's input: in world space from the camera's heading (`cameraYaw`, the scene's convention: forward
 * is (sin yaw, cos yaw)), walking below `RUN_TILT` and running at full tilt or with `run` held.
 */
/** Up or down in the water or the air (a swimmer's depth, a flyer's climb): E or Space up, Q or C down; −1…1. */
export function keysVertical(keys: ReadonlySet<string>): number {
    const has = (...codes: string[]) => codes.some((code) => keys.has(code));
    return (has("KeyE", "Space") ? 1 : 0) - (has("KeyQ", "KeyC") ? 1 : 0);
}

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

/** What the flight keys and buttons hold this frame (F or the Fly button pressed since the last frame; the rest held). */
export type FlightHeld = {
    /** F, or the touch Fly / Land button: take off on the ground, land in the air. */
    flyPressed: boolean;
    /** Space or E (or touch Up): flap and climb. */
    up: boolean;
    /** Q or C (or touch Down): sink. */
    down: boolean;
    /** Shift in the air: a stoop (a diver's; others just sink faster). */
    dive: boolean;
};

/**
 * A flyer's input (practice): F takes off, or in the air starts a landing that holds (it comes down and touches down
 * where it can) until it is down or the player climbs again. Pure; `landing` is the caller's to keep between frames.
 */
export function flightInput(moved: ControlInput, mode: string, held: FlightHeld, landing: boolean): {input: ControlInput; landing: boolean} {
    const aloft = mode === "air";
    if (!aloft) return {input: held.flyPressed ? {...moved, takeoff: true, flap: true} : moved, landing: false};
    let down = landing || held.flyPressed;
    if (held.up) down = false;
    const vertical = down ? -1 : held.up ? 1 : held.down || held.dive ? -1 : 0;
    return {
        input: {...moved, run: false, sprint: false, vertical, flap: held.up, dive: held.dive && !down, land: down},
        landing: down
    };
}
