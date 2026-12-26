/**
 * Standing on things (motion 100x pass, lane L3: "animals float or sink; tree animals aren't properly on
 * branches"). Pure: the scene (`index.ts`, through `grounding/hook.ts`), the audit and the validator call the same
 * functions, so what is checked is what is drawn.
 *
 * - On the ground: the model's contacts (its footprint at its true base, `base.ts`) on the DRAWN ground
 *   (`drawn-ground.ts`), the body leaning to the slope along its length (pitch) and a little across it (roll), and
 *   lifted until its highest-standing contact touches: nothing sinks into the slope, and on a plane every contact
 *   touches. (The rig's foot IK, lane L1, then plants each foot on the ground under it.)
 * - On a surface (a branch, a limb, bark, a wall, a rock face, a leaf): its back along the surface's normal and its
 *   base (or, with a rig, the sole of its gripping feet, not the bones' pivots) on the point.
 *
 * Model units in, metres out: `scale` is the drawn scale (metres per model unit).
 */

import {drawnGround, drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import type {Footprint} from "@/ark-scene/grounding/base";

/** How far a body leans to the slope along its length, and across it (radians). */
export const MAX_PITCH = 0.5;
export const MAX_ROLL = 0.3;

export type Stand = {
    /** The model's origin height (m). */
    rootY: number;
    /** Lean along its length (radians, the scene's convention: positive puts the head down). */
    pitch: number;
    /** Lean across it (radians about its length). */
    roll: number;
    /** The drawn ground under its middle (m). */
    ground: number;
};

/**
 * How much higher a body standing on the drawn ground (`ground`) is drawn than its pose has it (`poseBase`; m, less than 0:
 * lower). An animal steered in a house stands on the room's floor while its pose is at the lawn's height under the house: its
 * middle, so its label, its ring and the camera at it, stayed down there, and a gecko of 7 cm was over the edge of its own
 * film (26 Dec). Nothing within 3 cm (the drawn ground's own steps), all of it from 7 cm, without a jump between.
 */
export function standLift(ground: number, poseBase: number): number {
    const up = ground - poseBase;
    const k = Math.min(Math.max((Math.abs(up) - 0.03) / 0.04, 0), 1);
    return up * k * k * (3 - 2 * k);
}

/**
 * The model's origin and lean so its contacts stand on the drawn ground (the scene's Euler order: yaw, then
 * pitch, then roll, `YXZ`). `base` is the level's true base, `footprint` its contacts' extent; both model units.
 * `extraPitch` and `extraRoll` are the pose's own (a recipe's lean, sleep's roll): the contacts are found with them.
 * `give` (m): on ground too uneven for the body to lie on, how far its highest-standing contact may go in so the
 * lowest floats less (half the spread, at most `give`); keep it inside the floating/sinking tolerance.
 */
export function standOnGround(x: number, z: number, yaw: number, scale: number, base: number, footprint: Footprint, extraPitch = 0, extraRoll = 0, ground: (x: number, z: number) => number = drawnGroundHeight, give = 0): Stand {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    // Heading (+z of the model) and across it (+x of the model) in the world.
    const along = (lx: number, lz: number) => ({x: x + (lx * cy + lz * sy) * scale, z: z + (-lx * sy + lz * cy) * scale});
    const zc = (footprint.z0 + footprint.z1) / 2;
    const xc = (footprint.x0 + footprint.x1) / 2;
    const length = Math.max((footprint.z1 - footprint.z0) * scale, 1e-4);
    const width = Math.max((footprint.x1 - footprint.x0) * scale, 1e-4);
    const front = along(xc, footprint.z1);
    const back = along(xc, footprint.z0);
    const left = along(footprint.x1, zc);
    const right = along(footprint.x0, zc);
    const gf = ground(front.x, front.z);
    const gb = ground(back.x, back.z);
    const gl = ground(left.x, left.z);
    const gr = ground(right.x, right.z);
    const pitch = Math.max(Math.min(Math.atan2(gb - gf, length), MAX_PITCH), -MAX_PITCH);
    const roll = Math.max(Math.min(Math.atan2(gl - gr, width), MAX_ROLL), -MAX_ROLL);
    const p = pitch + extraPitch;
    const r = roll + extraRoll;
    // R = Ry(yaw) · Rx(p) · Rz(r): each contact's offset from the origin, in the world.
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    const cr = Math.cos(r);
    const sr = Math.sin(r);
    let rootY = -Infinity;
    let lowest = Infinity;
    const contacts: Array<[number, number]> = [
        [xc, footprint.z1],
        [xc, footprint.z0],
        [footprint.x1, zc],
        [footprint.x0, zc],
        [footprint.x1, footprint.z1],
        [footprint.x0, footprint.z1],
        [footprint.x1, footprint.z0],
        [footprint.x0, footprint.z0]
    ];
    for (const [lx, lz] of contacts) {
        // Rz(r)
        const x1 = (lx * cr - base * sr) * scale;
        const y1 = (lx * sr + base * cr) * scale;
        const z1 = lz * scale;
        // Rx(p): y, z
        const y2 = y1 * cp - z1 * sp;
        const z2 = y1 * sp + z1 * cp;
        // Ry(yaw): x, z
        const wx = x + x1 * cy + z2 * sy;
        const wz = z - x1 * sy + z2 * cy;
        const need = ground(wx, wz) - y2;
        rootY = Math.max(rootY, need);
        lowest = Math.min(lowest, need);
    }
    rootY -= Math.min(give, (rootY - lowest) / 2);
    return {rootY, pitch, roll, ground: ground(x, z)};
}

/**
 * p2 (contact; the owner, 2026-11-16: "the lions and tigers are sinking into the ground ... and sleeping poses look bad",
 * "boa constrictor is sleeping half in the ground"): a lying body on the drawn ground. Its torso (a box in model units:
 * across `x0..x1`, along `z0..z1`, from `bottom`, its belly once its legs are folded, up to `top`) turned by the pose's
 * own lean (`extraPitch`, `extraRoll`: a sleeper's roll onto its side) and leaning to the ground's slope under its
 * middle (`ground` there, `normal` its normal), its origin set so the lowest of the torso rests on that ground: nothing
 * of the body under it, nothing floating. The ground is taken as the plane through its middle, not sampled under each
 * corner: a body lying beside a rock or a kerb rests on the ground it lies on, not lifted onto the rock's top by one
 * corner (a sleeper on its side is as wide as it is tall). (The scene lowered a sleeper from its pose's base, the
 * analytic ground, a share of its height whatever its belly: on drawn floors over that ground, on slopes and for bodies
 * with no legs to fold, that put the body into the ground.) Metres out.
 */
export function lieOnGround(x: number, z: number, yaw: number, scale: number, torso: LyingTorso, extraPitch: number, extraRoll: number, ground: number, normal: {nx: number; ny: number; nz: number}, sample?: (x: number, z: number) => number): Stand {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const ny = Math.max(normal.ny, 0.2);
    // The plane's rise per metre along its heading (+z of the model) and across it (+x).
    let along = -(normal.nx * sy + normal.nz * cy) / ny;
    // ARK-CONTACT (decision 447, "saltwater crocodile sleeping with its head in the ground"): a long body's lean along its
    // heading from the ground under its two ends, not the one triangle under its middle (a 5 m crocodile spans five of the
    // drawn ground's 1.1 m triangles: on a bank's curve its head end was 20 cm under the middle's plane).
    const ends = torso.ends;
    if (sample && ends) {
        const span = (ends.z1 - ends.z0) * scale * 0.9;
        if (span > 0.6) {
            const mid = ((ends.z0 + ends.z1) / 2) * scale;
            const front = sample(x + sy * (mid + span / 2), z + cy * (mid + span / 2));
            const back = sample(x + sy * (mid - span / 2), z + cy * (mid - span / 2));
            along = (front - back) / span;
        }
    }
    const across = -(normal.nx * cy - normal.nz * sy) / ny;
    const pitch = Math.max(Math.min(Math.atan(-along), MAX_PITCH), -MAX_PITCH);
    const roll = Math.max(Math.min(Math.atan(across), MAX_ROLL), -MAX_ROLL);
    const p = pitch + extraPitch;
    const r = roll + extraRoll;
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    const cr = Math.cos(r);
    const sr = Math.sin(r);
    let rootY = -Infinity;
    const xc = (torso.x0 + torso.x1) / 2;
    const zc = (torso.z0 + torso.z1) / 2;
    for (const lx of [torso.x0, xc, torso.x1])
        for (const lz of [torso.z0, zc, torso.z1])
            for (const ly of [torso.bottom, torso.top]) {
                const x1 = (lx * cr - ly * sr) * scale;
                const y1 = (lx * sr + ly * cr) * scale;
                const z1 = lz * scale;
                const y2 = y1 * cp - z1 * sp;
                const z2 = y1 * sp + z1 * cp;
                // (The plane's height under this point: its offset from the middle along and across the heading.)
                const dx = x1 * cy + z2 * sy;
                const dz = -x1 * sy + z2 * cy;
                const plane = ground + (dx * sy + dz * cy) * along + (dx * cy - dz * sy) * across;
                rootY = Math.max(rootY, plane - y2);
            }
    // ARK-CONTACT: its head and tail ends (past the torso, at its belly's height down the middle) on the ground under them
    // as drawn: a sleeper nosed down, or lying across a hollow, keeps its chin and tail on the ground, not in it.
    if (sample && ends) {
        for (const lz of [ends.z0, ends.z1]) {
            const ly = torso.bottom;
            const x1 = (xc * cr - ly * sr) * scale;
            const y1 = (xc * sr + ly * cr) * scale;
            const z1 = lz * scale;
            const y2 = y1 * cp - z1 * sp;
            const z2 = y1 * sp + z1 * cp;
            rootY = Math.max(rootY, sample(x + x1 * cy + z2 * sy, z - x1 * sy + z2 * cy) - y2);
        }
    }
    return {rootY, pitch, roll, ground};
}

/** A lying torso, model units (`sleep.ts` lyingTorso); `ends`: the whole body's front and back along it (its head, its tail). */
export type LyingTorso = {x0: number; x1: number; z0: number; z1: number; bottom: number; top: number; ends?: {z0: number; z1: number}};

/** The world points of a lying torso as `lieOnGround` turned it (for the tests: each against the ground under it). */
export function lyingPoints(stand: Stand, x: number, z: number, yaw: number, scale: number, torso: LyingTorso, extraPitch: number, extraRoll: number): Array<{x: number; y: number; z: number}> {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const p = stand.pitch + extraPitch;
    const r = stand.roll + extraRoll;
    const out: Array<{x: number; y: number; z: number}> = [];
    for (const lx of [torso.x0, (torso.x0 + torso.x1) / 2, torso.x1])
        for (const lz of [torso.z0, (torso.z0 + torso.z1) / 2, torso.z1])
            for (const ly of [torso.bottom, torso.top]) {
                const x1 = (lx * Math.cos(r) - ly * Math.sin(r)) * scale;
                const y1 = (lx * Math.sin(r) + ly * Math.cos(r)) * scale;
                const z1 = lz * scale;
                const y2 = y1 * Math.cos(p) - z1 * Math.sin(p);
                const z2 = y1 * Math.sin(p) + z1 * Math.cos(p);
                out.push({x: x + x1 * cy + z2 * sy, y: stand.rootY + y2, z: z - x1 * sy + z2 * cy});
            }
    return out;
}

export type SurfaceFrame = {
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    tx: number;
    ty: number;
    tz: number;
};

/**
 * A surface frame for a pose the schedule holds on a raised point (a branch, a limb, bark, a wall, a rock face):
 * its normal from the schedule, its heading along the surface (up the trunk on anything steeper than 60 degrees,
 * else its yaw laid onto the surface). Null on the ground or in the air.
 */
export function scheduleSurface(at: {x: number; y: number; z: number; yaw: number; nx: number; ny: number; nz: number}, forward?: {x: number; y: number; z: number} | null): SurfaceFrame {
    const n = Math.hypot(at.nx, at.ny, at.nz) || 1;
    const nx = at.nx / n;
    const ny = at.ny / n;
    const nz = at.nz / n;
    let hx: number;
    let hy: number;
    let hz: number;
    if (forward) {
        hx = forward.x;
        hy = forward.y;
        hz = forward.z;
    } else if (ny < 0.5 && ny > -0.5) {
        // A wall or a trunk: head up it.
        hx = 0;
        hy = 1;
        hz = 0;
    } else {
        hx = Math.sin(at.yaw);
        hy = 0;
        hz = Math.cos(at.yaw);
    }
    const dot = hx * nx + hy * ny + hz * nz;
    let tx = hx - nx * dot;
    let ty = hy - ny * dot;
    let tz = hz - nz * dot;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-4) {
        // Heading straight into the surface: along it, across the world's up instead.
        tx = -nz;
        ty = 0;
        tz = nx;
        l = Math.hypot(tx, tz) || 1;
    }
    return {x: at.x, y: at.y, z: at.z, nx, ny, nz, tx: tx / l, ty: ty / l, tz: tz / l};
}

/** The drawn ground's height and normal under a point (re-exported for the scene's one import). */
export {drawnGround, drawnGroundHeight};
