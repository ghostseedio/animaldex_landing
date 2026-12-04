/**
 * The chase camera's pull-in (lane PC-SCENE-MODULES; `control/camera.ts`): a sphere cast from the animal toward the eye
 * it wants, against the camera's own body of the world (`camera.ts` CameraObstacles: trunks, crowns, rocks, the town's
 * buildings), using that body's own `penetration` and `inside`. What the animal itself is inside (a crown it climbs, a
 * house it is in) never stops the cast; what it stands on (a roof, a rock's top) stops only the eye's middle; the forest fill counts only under the tier's share, as `collideCamera` has it.
 */

import {inside, penetration, type CameraObstacles} from "@/ark-scene/runtime/camera";

type Point = {x: number; y: number; z: number};

/** The sample step along the cast (m). */
export const CAST_STEP_M = 0.25;
/** An obstacle whose top is within this (m, past the eye's radius) under the animal is what it stands on. */
export const FLOOR_BELOW_M = 0.3;

/**
 * How far along the line from `from` to `to` (0–1) a sphere of `radius` gets before it would be inside an obstacle;
 * 1 when the way is clear. `fill`: the tier's forest fill share (obstacles ranked at or past it are not drawn).
 */
export function castEye(obstacles: CameraObstacles, from: Point, to: Point, radius: number, fill = 1): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const span = Math.hypot(dx, dy, dz);
    if (!(span > 1e-6)) return 1;
    const steps = Math.max(2, Math.ceil(span / CAST_STEP_M));
    // (What it stands on, its top just under the animal (a flat roof, a rock's top): its floor. The eye's middle keeps out
    // of it, not the whole sphere: a jackdaw on a block of flats' roof, its middle 0.18 m over the roof, had the cast's
    // first sphere in the roof, and the eye was pulled in to its least, against the bird (the owner, 2026-12-05).)
    const under = {x: from.x, y: from.y - radius - FLOOR_BELOW_M, z: from.z};
    let clear = 0;
    for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        const p = {x: from.x + dx * f, y: from.y + dy * f, z: from.z + dz * f};
        for (const obstacle of obstacles.near(p.x, p.z)) {
            if (obstacle.rank !== undefined && obstacle.rank >= fill) continue;
            if (inside(obstacle, from, 0.05)) continue;
            const floor = inside(obstacle, under, 0);
            if (penetration(obstacle, p, floor ? 0 : radius).depth > 0) return clear;
        }
        clear = f;
    }
    return 1;
}
