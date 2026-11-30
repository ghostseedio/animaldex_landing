/**
 * The camera behind an animal under control, practice's and live's alike (lane PC-SCENE-MODULES; design §4.7). Pure
 * maths: the scene applies the pose to its camera.
 *
 * - **Third person** (v1's `thirdPerson` maths, kept): behind and a little above the animal, `max(4 D, 0.6 m)` back and
 *   `0.6 D` up, 1.5 × that in flight, on the view's turn and tilt.
 * - **The pull-in**: a sphere cast from the animal toward the eye it wants against the camera's own body of the world
 *   (`runtime/cast-eye.ts`, the runtime's `castEye`: trunks, crowns, rocks, the town's buildings); never under the
 *   ground; on the animal's side of the water's surface, read from the sampler's `waterSurface` (the bigger island's
 *   lake and river stand above the sea, the town's canal and ponds at their own level).
 * - **The view** (`ChaseView`): the reader's own turn and tilt (a drag, the right stick); while the animal moves and the
 *   reader has not looked round for a moment it swings round behind it, as practice's camera has done.
 *
 * First person is deferred (read-scene §3): its field of view breaks the streamer's and the level of detail's sums.
 */

import type {Abilities} from "@/ark-control/species";
import type {Mode} from "@/ark-control/protocol";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

export type Vec = {x: number; y: number; z: number};
export type CameraPose = {eye: Vec; target: Vec; fov: number; near: number};

export const THIRD_PERSON_VFOV = 45;
/** The eye's sphere (m): the runtime's camera radius. */
export const EYE_RADIUS = 0.35;
/** Never pulled in closer than this share of the way (the animal's own body is not in the way). */
const PULL_MIN = 0.15;
/** Kept this far (m) on its side of the water's surface. */
const SURFACE_GAP = 0.2;
export const PITCH_MIN = -1.2;
export const PITCH_MAX = 0.6;

export type CameraWorld = {
    ground: (x: number, z: number) => number;
    /** The water's surface over a point, or null on land. */
    water: (x: number, z: number) => number | null;
    /** How far toward `to` (0–1) a sphere of `radius` from `from` gets clear (the runtime's `castEye`); absent: clear. */
    cast?: (from: Vec, to: Vec, radius: number) => number;
};

/** The camera's world from the scene's sampler (the composed one: both islands) and the runtime's cast. */
export function cameraWorldOf(sampler: ArkWorldSampler, cast?: CameraWorld["cast"]): CameraWorld {
    return {
        ground: (x, z) => sampler.heightAt(x, z),
        water: (x, z) => (sampler.isWater(x, z) ? (sampler.waterSurface ? sampler.waterSurface(x, z) : 0) : null),
        cast
    };
}

/** The animal's middle, from its pose (feet for grounded modes, the body's middle in the water and the air). */
export function bodyMiddle(p: {x: number; y: number; z: number; mode: Mode}, D: number): Vec {
    const grounded = p.mode === "ground" || p.mode === "wade" || p.mode === "climb" || p.mode === "burrow";
    return {x: p.x, y: grounded ? p.y + 0.4 * D : p.y, z: p.z};
}

/** How far back the eye wants to be (m). */
export function chaseDistance(D: number, mode: Mode): number {
    return Math.max(4 * D, 0.6) * (mode === "air" || mode === "strait" ? 1.5 : 1);
}

export function thirdPerson(p: {x: number; y: number; z: number; mode: Mode}, a: Pick<Abilities, "D">, view: {yaw: number; pitch: number}, world: CameraWorld): CameraPose {
    const D = a.D;
    const target = bodyMiddle(p, D);
    target.y += 0.2 * D;
    const distance = chaseDistance(D, p.mode);
    const pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, view.pitch));
    // Behind the view: the view looks along its yaw, so the eye sits the other way.
    const back = {x: -Math.sin(view.yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(view.yaw) * Math.cos(pitch)};
    const want = {x: target.x + back.x * distance, y: target.y + back.y * distance + 0.6 * D, z: target.z + back.z * distance};
    // The sphere cast: stop short of the first thing in the way (never closer than PULL_MIN of the way).
    const clear = Math.max(world.cast ? world.cast(target, want, EYE_RADIUS) : 1, PULL_MIN);
    const level = world.water(p.x, p.z);
    const underwater = level !== null && target.y < level;
    const steps = Math.max(4, Math.ceil((distance * clear) / 0.25));
    let eye = {...target};
    for (let i = 1; i <= steps; i++) {
        const f = (i / steps) * clear;
        const x = target.x + (want.x - target.x) * f;
        const z = target.z + (want.z - target.z) * f;
        let y = target.y + (want.y - target.y) * f;
        // Under ground (a burrow's cutaway too): over the ground instead.
        const g = world.ground(x, z);
        if (y < g + EYE_RADIUS) y = g + EYE_RADIUS;
        // The animal's side of the surface, never straddling it.
        const surface = world.water(x, z);
        if (surface !== null) {
            if (underwater && y > surface - SURFACE_GAP) y = surface - SURFACE_GAP;
            if (!underwater && y < surface + SURFACE_GAP) y = surface + SURFACE_GAP;
        }
        eye = {x, y, z};
    }
    return {eye, target, fov: THIRD_PERSON_VFOV, near: Math.max(0.05, Math.min(0.4, 0.15 * D))};
}

/** Seconds after the reader's last look round before the view swings back behind a moving animal. */
export const LOOK_HOLD_S = 1.2;
/** The swing's time constant (s). */
export const SWING_TAU_S = 0.45;
/** The tilt it settles to (rad, down): lower on a phone. */
export const REST_PITCH = {desktop: -0.25, phone: -0.15} as const;

const wrap = (a: number) => {
    let out = a;
    while (out > Math.PI) out -= Math.PI * 2;
    while (out < -Math.PI) out += Math.PI * 2;
    return out;
};

/** The view's turn and tilt behind the animal (radians; yaw looks along (sin, cos)). */
export class ChaseView {
    yaw: number;
    pitch: number;
    private lookedAt = -Infinity;

    constructor(yaw = 0, pitch: number = REST_PITCH.desktop) {
        this.yaw = yaw;
        this.pitch = pitch;
    }

    /** The reader looks round (a drag, the right stick): radians. */
    look(dYaw: number, dPitch: number, nowS: number): void {
        this.yaw = wrap(this.yaw + dYaw);
        this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + dPitch));
        this.lookedAt = nowS;
    }

    /** Each frame: swings round behind the animal while it moves, unless the reader has just looked round. */
    follow(animalYaw: number, moving: boolean, dt: number, nowS: number, restPitch: number = REST_PITCH.desktop): void {
        if (nowS - this.lookedAt < LOOK_HOLD_S) return;
        const k = 1 - Math.exp(-Math.max(dt, 0) / SWING_TAU_S);
        if (moving) this.yaw = wrap(this.yaw + wrap(animalYaw - this.yaw) * k * 0.6);
        this.pitch += (restPitch - this.pitch) * k * 0.5;
    }
}

/** Eases a camera pose toward the wanted one (per second, `tau` s): the scene's camera follows without a jolt. */
export function easeCamera(from: CameraPose | null, to: CameraPose, dt: number, tau = 0.12): CameraPose {
    if (!from || dt <= 0) return to;
    const k = 1 - Math.exp(-dt / tau);
    const mix = (a: Vec, b: Vec) => ({x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k});
    return {eye: mix(from.eye, to.eye), target: mix(from.target, to.target), fov: to.fov, near: to.near};
}
