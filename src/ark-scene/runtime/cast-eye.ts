/**
 * The chase camera's pull-in (lane PC-SCENE-MODULES; `control/camera.ts`): a sphere cast from the animal toward the eye
 * it wants, against the camera's own body of the world (`camera.ts` CameraObstacles: trunks, crowns, rocks, the town's
 * buildings), using that body's own `penetration` and `inside`. What the animal itself is inside (a crown it climbs, a
 * house it is in) never stops the cast; the forest fill counts only under the tier's share, as `collideCamera` has it.
 */

import {inside, penetration, type CameraObstacles} from "@/ark-scene/runtime/camera";

type Point = {x: number; y: number; z: number};

/** The sample step along the cast (m). */
export const CAST_STEP_M = 0.25;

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
    let clear = 0;
    for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        const p = {x: from.x + dx * f, y: from.y + dy * f, z: from.z + dz * f};
        for (const obstacle of obstacles.near(p.x, p.z)) {
            if (obstacle.rank !== undefined && obstacle.rank >= fill) continue;
            if (inside(obstacle, from, 0.05)) continue;
            if (penetration(obstacle, p, radius).depth > 0) return clear;
        }
        clear = f;
    }
    return 1;
}
