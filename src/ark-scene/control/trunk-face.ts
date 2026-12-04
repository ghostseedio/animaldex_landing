/**
 * PC-FEEL (coordinator 70 for the owner, 2026-12-05: "squirrels and every climber crawl down trunks PARALLEL TO THE
 * FLOOR; orient along the trunk, pitch about -90 degrees, belly to the bark, the trunk's axis including its lean").
 *
 * A steered climber on a trunk is drawn on the bark there (`index.ts` steeredTrunkFace). That read the trunk at its foot:
 * its axis through the foot, upright, and its foot's radius, while the trunk is drawn leaning and tapering (lane
 * SURFACES' cone, `colliders.ts` drawnTrunks). A metre or two up a leaning trunk, the body's distance to that upright
 * stand-in was past its reach, no bark was found, and it was drawn level, parallel to the floor, on its way down the
 * trunk; where it was found, its body stood upright beside a leaning trunk. Here: the trunk as drawn at the body's
 * height, its axis there and its radius there, the body along that axis (up or down it), its belly to the bark.
 *
 * Pure.
 */

import type {Collider} from "@/ark-scene/collide/colliders";

/** A point on a surface with its outward normal and the way along it the body faces. */
export type TrunkFace = {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number};

/** Its feet this far out of the bark as drawn, never in it (m: `tree-climb.ts` BARK_SKIN). */
const SKIN = 0.01;
/** A drawn trunk's slimmest (m), as the colliders hold it (`colliders.ts` CONE_MIN_R). */
const MIN_R = 0.02;

/** A trunk's axis point, axis direction and radius at height `y` (its lean and taper where it is drawn so). */
export function trunkAxisAt(c: Extract<Collider, {shape: "circle"}>, y: number): {x: number; z: number; r: number; ax: number; ay: number; az: number} {
    const cone = c.cone;
    if (!cone) return {x: c.cx, z: c.cz, r: c.r, ax: 0, ay: 1, az: 0};
    const h = Math.max(y - cone.y, 0);
    const l = Math.hypot(cone.lx, 1, cone.lz);
    return {x: c.cx + cone.lx * h, z: c.cz + cone.lz * h, r: Math.max(c.r + cone.taper * h, MIN_R), ax: cone.lx / l, ay: 1 / l, az: cone.lz / l};
}

/** How far (m) a point is out from a trunk's bark at its height, as drawn (negative: inside). */
export function trunkGap(c: Extract<Collider, {shape: "circle"}>, x: number, y: number, z: number): number {
    const t = trunkAxisAt(c, y);
    return Math.hypot(x - t.x, z - t.z) - t.r;
}

/**
 * The bark under a body at (x, y, z) on a trunk: the point on the bark on its side at its height, the bark's outward
 * normal there (square to the trunk's axis), and the way up the axis (`down`: down it). Null on the axis itself.
 */
export function trunkFace(c: Extract<Collider, {shape: "circle"}>, x: number, y: number, z: number, down: boolean): TrunkFace | null {
    const t = trunkAxisAt(c, y);
    const l = Math.hypot(x - t.x, z - t.z);
    if (l < 1e-6) return null;
    const ux = (x - t.x) / l;
    const uz = (z - t.z) / l;
    // (The outward normal: the way out from the axis, square to it: a leaning trunk's bark faces a little up or down.)
    const along = ux * t.ax + uz * t.az;
    let nx = ux - along * t.ax;
    let ny = -along * t.ay;
    let nz = uz - along * t.az;
    const n = Math.hypot(nx, ny, nz) || 1;
    nx /= n;
    ny /= n;
    nz /= n;
    const s = down ? -1 : 1;
    const r = t.r + SKIN;
    return {x: t.x + ux * r, y, z: t.z + uz * r, nx, ny, nz, tx: s * t.ax, ty: s * t.ay, tz: s * t.az};
}
