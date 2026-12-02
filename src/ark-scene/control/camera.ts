/**
 * The camera behind an animal under control, practice's and live's alike (lane PC-SCENE-MODULES; design §4.7). Pure
 * maths: the scene applies the pose to its camera.
 *
 * - **Third person** (v1's `thirdPerson` maths): behind and a little above the animal, `0.6 D` up, on the view's turn
 *   and tilt. How far back is practice's chase camera's (`chaseDistance`, the scene's `chasePuppet` today, which the
 *   owner has steered with: 5 lengths back, 4 on a phone, never nearer than 3.5 m nor further than 30; a small one
 *   (under 30 cm) framed as the scene meets it, a tiny one (a flea) 14 of its lengths off), 1.5 × that in flight,
 *   eased in and out over practice's 0.45 s (`ChaseView.ease`). v1's `max(4 D, 0.6 m)` is replaced (decision row
 *   in DECISIONS-pc-scene-modules.md).
 * - **The pull-in**: a sphere cast from the animal toward the eye it wants against the camera's own body of the world
 *   (`runtime/cast-eye.ts`, the runtime's `castEye`: trunks, crowns, rocks, the town's buildings); never under the
 *   ground; on the animal's side of the water's surface, read from the sampler's `waterSurface` (the bigger island's
 *   lake and river stand above the sea, the town's canal and ponds at their own level).
 * - **The view** (`ChaseView`): the reader's own turn and tilt (a drag, the right stick); while the animal moves and the
 *   reader has not looked round for a moment it swings round behind it, as practice's camera does (1.2 s after a look,
 *   within 0.6 s of its last step, 0.45 s to swing; resting tilt 0.25 rad down, 0.15 on a phone).
 *
 * First person is deferred (read-scene §3): its field of view breaks the streamer's and the level of detail's sums.
 */

import type {Abilities} from "@/ark-control/species";
import type {Mode} from "@/ark-control/protocol";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";
import {meetDistance} from "@/ark-scene/runtime/camera";
import {TINY_BELOW} from "@/ark-scene/tiny-lift";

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

/** Practice's chase camera's distances (the scene's `chasePuppet`, index.ts). */
export const CHASE = {
    /** Lengths back: desktop, phone. */
    bodies: {desktop: 5, phone: 4},
    floor: 3.5,
    most: 30,
    /** A tiny one (true length under `TINY_BELOW`, a flea): this many of its drawn lengths off. */
    tinyBodies: 14,
    tinyLeast: 0.02,
    /** A small one (true length under this, m): framed as the scene meets it (`meetDistance`), × `smallMeet`. */
    smallBelow: 0.3,
    smallMeet: 1.3,
    /** In the air (and over the strait): this × as far. */
    air: 1.5
} as const;

/** How the scene draws the animal and its view (absent: its true length is `D`, a desktop's 16:9). */
export type ChaseFrame = {
    /** Its true length (m): `D` is the length it is drawn at, a tiny one lifted. */
    trueLength?: number;
    phone?: boolean;
    /** The view's width over its height. */
    aspect?: number;
    /** The orbit's nearest (m), when the scene has one. */
    minDistance?: number;
};

/** How far back the eye wants to be (m): practice's chase camera's distance for the drawn length `D`. */
export function chaseDistance(D: number, mode: Mode, f: ChaseFrame = {}): number {
    const trueLength = f.trueLength ?? D;
    const least = f.minDistance ?? 0;
    const aspect = f.aspect ?? (f.phone ? 9 / 19.5 : 16 / 9);
    const small = trueLength < TINY_BELOW ? Math.max(D * CHASE.tinyBodies, CHASE.tinyLeast, least) : trueLength < CHASE.smallBelow ? Math.max(meetDistance(D, aspect) * CHASE.smallMeet, least) : null;
    const near = small ?? Math.min(Math.max(D * (f.phone ? CHASE.bodies.phone : CHASE.bodies.desktop), CHASE.floor), CHASE.most);
    return near * (mode === "air" || mode === "strait" ? CHASE.air : 1);
}

/**
 * The camera's pose behind the animal. `view.distance` is how far back (the view's eased one); absent, the chase
 * distance for its drawn length (`frame`: how the scene draws it).
 */
export function thirdPerson(p: {x: number; y: number; z: number; mode: Mode}, a: Pick<Abilities, "D">, view: {yaw: number; pitch: number; distance?: number | null}, world: CameraWorld, frame?: ChaseFrame): CameraPose {
    const D = a.D;
    const target = bodyMiddle(p, D);
    target.y += 0.2 * D;
    const distance = view.distance ?? chaseDistance(D, p.mode, frame);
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
/** The swing's time constant (s), and the distance's ease. */
export const SWING_TAU_S = 0.45;
/** It swings round behind the animal while it has moved within this long (s). */
export const MOVED_HOLD_S = 0.6;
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
    /** How far back (m), eased toward the chase distance; null until the first frame. */
    distance: number | null = null;
    private lookedAt = -Infinity;
    private movedAt = -Infinity;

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
        if (moving) this.movedAt = nowS;
        if (nowS - this.lookedAt < LOOK_HOLD_S) return;
        const k = 1 - Math.exp(-Math.max(dt, 0) / SWING_TAU_S);
        // (Behind its heading, as practice's: the yaw the animal looks along.)
        if (nowS - this.movedAt < MOVED_HOLD_S) this.yaw = wrap(this.yaw + wrap(animalYaw - this.yaw) * k * 0.6);
        this.pitch += (restPitch - this.pitch) * k * 0.5;
    }

    /** Each frame: how far back eases toward `want` (m) over practice's 0.45 s (into flight and back out). */
    ease(want: number, dt: number): number {
        if (this.distance === null || dt <= 0) this.distance = this.distance ?? want;
        else this.distance += (want - this.distance) * (1 - Math.exp(-dt / SWING_TAU_S));
        return this.distance;
    }
}

/** Eases a camera pose toward the wanted one (per second, `tau` s): the scene's camera follows without a jolt. */
export function easeCamera(from: CameraPose | null, to: CameraPose, dt: number, tau = 0.12): CameraPose {
    if (!from || dt <= 0) return to;
    const k = 1 - Math.exp(-dt / tau);
    const mix = (a: Vec, b: Vec) => ({x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k});
    return {eye: mix(from.eye, to.eye), target: mix(from.target, to.target), fov: to.fov, near: to.near};
}
