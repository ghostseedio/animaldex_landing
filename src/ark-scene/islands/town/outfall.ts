/**
 * The canal's outfall into the millpond (lane SURFACES, coordinator 70's canal item, 12-05: "canal–pond outfall with
 * headwall or wing walls, continuous water"). The canal's walled channel stopped square 2–3 m short of the pond, the
 * pond's bank raised over its end: a strip of grass between the two waters. Now its walls turn out as wing walls, down
 * the bank to the pond's shore, and the mouth between them is dug as water, the canal's level the pond's (one water).
 *
 * One model: `ground.ts` digs the mouth, `render/scenery.ts` draws the wing walls and the mouth's water from it, and
 * their coping is a walk surface (`canalCopingTris`).
 */
import {CANAL, CANAL_LEVEL, CANAL_WIDTH, millpondNorm} from "@/ark-scene/islands/town/plan";

/** Each wing wall turns out from the canal's wall by this much (rad, about 35°). */
export const WING_ANGLE = 0.6;
/** The canal walls' water face from its line (m): `render/scenery.ts` CANAL_WALL_FACE. */
const FACE = CANAL_WIDTH / 2 - 0.15;
/** A wing wall runs on this far into the pond past its shore (m), so its end stands in the water. */
const INTO = 0.6;

export type Wing = {side: -1 | 1; ax: number; az: number; bx: number; bz: number};
export type Outfall = {
    /** The canal's end (its line's first point) and the way out of it into the pond (d), across it (n: left). */
    x: number;
    z: number;
    dx: number;
    dz: number;
    nx: number;
    nz: number;
    /** How far past the canal's end the mouth reaches (m, along d): its wings' far ends. */
    reach: number;
    wings: Wing[];
};

let cached: Outfall | null | undefined;

/** The outfall where the canal's line starts by the millpond; null if it starts in the pond or far from it. */
export function canalOutfall(): Outfall | null {
    if (cached !== undefined) return cached;
    const a = CANAL[0];
    const b = CANAL[1];
    const l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
    const dx = (a.x - b.x) / l;
    const dz = (a.z - b.z) / l;
    const nx = -dz;
    const nz = dx;
    if (millpondNorm(a.x, a.z) <= 1 || millpondNorm(a.x, a.z) > 1.6) return (cached = null);
    const wings: Wing[] = [];
    let reach = 0;
    for (const side of [-1, 1] as const) {
        const ax = a.x + nx * side * FACE;
        const az = a.z + nz * side * FACE;
        const wx = dx * Math.cos(WING_ANGLE) + nx * side * Math.sin(WING_ANGLE);
        const wz = dz * Math.cos(WING_ANGLE) + nz * side * Math.sin(WING_ANGLE);
        let t = 0;
        while (t < 12 && millpondNorm(ax + wx * t, az + wz * t) > 1) t += 0.05;
        t += INTO;
        const bx = ax + wx * t;
        const bz = az + wz * t;
        wings.push({side, ax, az, bx, bz});
        reach = Math.max(reach, (bx - a.x) * dx + (bz - a.z) * dz);
    }
    return (cached = {x: a.x, z: a.z, dx, dz, nx, nz, reach, wings});
}

/**
 * Where a point is in the outfall's mouth: its distance past the canal's end (m, along the way out), or null outside
 * the mouth (before the canal's end, past its wings' far ends, or behind a wing wall's water face).
 */
export function outfallMouth(x: number, z: number, o: Outfall | null = canalOutfall()): number | null {
    if (!o) return null;
    const s = (x - o.x) * o.dx + (z - o.z) * o.dz;
    if (s < 0 || s > o.reach) return null;
    const u = (x - o.x) * o.nx + (z - o.z) * o.nz;
    return Math.abs(u) <= FACE + s * Math.tan(WING_ANGLE) ? s : null;
}

/** The water's level in the mouth: the canal's and the pond's, one water. */
export const OUTFALL_LEVEL = CANAL_LEVEL;
