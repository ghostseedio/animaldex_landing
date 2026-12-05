/**
 * ANIMATIONS (the owner, 2026-12-05: "I'm not seeing the Sumatran tiger kicking its legs when it's in the sea, it just
 * appears frozen"): a four-legged mammal's dog paddle, posed from its skeleton as its rig loads, for every four-legged rig
 * with no `paddle` or `swim` clip of its own (the big cats, canids, deer, bears, pigs, elephants, capybaras...). Their
 * rigs bake none, so afloat the scene had only the walk, which it refuses on the water (a walk on the surface), and
 * the standing idle: the tiger floated with its legs still. The scene plays this as any paddle: by the distance it goes,
 * and held slow while it floats still (`index.ts`, `paddle-clip.ts`).
 *
 * The stroke (Fish & DiNenno, "The 'dog paddle': stereotypic swimming gait pattern in different dog breeds", SICB 2014;
 * Fish, DiNenno & Trail, Anat. Rec. 2021, doi:10.1002/ar.24396; as reported by Science News, 2014-01-08): the legs
 * work under the body through an arc, drag-based paddling; each leg is extended for the power stroke, sweeping down and
 * back, then brought forward slowly, tucked close to the body to cut drag; diagonally opposite legs do not stroke
 * together as in a trot ("more of a type of run than a trot"), and the pattern is the same across breeds.
 * Here: each leg straight through its power stroke (`POWER_SHARE` of the cycle), folded on the way forward; the legs in a
 * lateral sequence a quarter cycle apart (left fore, left hind, right fore, right hind), so no diagonal pair strokes
 * together; the hind legs through a shorter arc than the fore. The body low with the head up out of the water: the trunk
 * pitched up at the front (`BODY_PITCH_DEG`) and the head lifted (`HEAD_UP_DEG`), the tail trailing out behind.
 * ESTIMATES (flagged; the reports give no angles or timings): every angle and share below, and the distance a stroke
 * cycle carries it (`PADDLE_STRIDE_BL`, body lengths), which sets the strokes a second at the speed it swims.
 *
 * Space: the rig file's mesh space (+y up, facing +z or −z by its own legs). Pure but for three's maths.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {rotateSubtree, skinRow} from "@/ark-scene/locomotion/skeleton";
import type {LocoRig} from "@/ark-scene/locomotion/types";

/** The share of each leg's cycle in its power stroke (extended, sweeping down and back): an estimate (the recovery is slowed, so longer). */
export const POWER_SHARE = 0.45;
/** Each leg's arc (degrees from straight down, + toward the head): reaching forward, and at the end of the power stroke. Estimates. */
export const PADDLE_ARC: Record<"fore" | "hind", readonly [number, number]> = {
    fore: [55, -30],
    hind: [35, -40]
};
/** On the way forward, how far each joint folds at mid-recovery (degrees): the lower limb back under the upper, the foot forward. Estimates. */
export const TUCK_DEG: Record<"fore" | "hind", readonly [number, number]> = {
    fore: [-110, 80],
    hind: [-95, 70]
};
/** Each leg's place in the cycle: a lateral sequence a quarter cycle apart, so no diagonal pair strokes together. */
export const LEG_PHASE: Record<"fore" | "hind", Record<"1" | "-1", number>> = {
    fore: {"1": 0, "-1": 0.5},
    hind: {"1": 0.25, "-1": 0.75}
};
/** The trunk pitched up at the front about the hips (degrees), the head lifted more on the neck: low in the water, head up. Estimates. */
export const BODY_PITCH_DEG = 0;
export const HEAD_UP_DEG = 15;
/** The tail trailing out behind (degrees from straight down: 90 straight back, a little over: lifted by the water), and its sway (degrees). */
export const TAIL_BACK_DEG = 95;
export const TAIL_SWAY_DEG = 8;
/** The clip's rows (a loop: the last is the first again), and its cycle in seconds when held in time (floating still, slowed by the scene). */
export const PADDLE_FRAMES = 16;
export const PADDLE_SECONDS = 1;
/**
 * Body lengths a stroke cycle carries it: an ESTIMATE. With the scene's speed in the water (half its walk) it sets the
 * strokes a second: about 0.8 a second for a 2.2 m tiger at 0.6 m/s, about 2 for a 0.9 m dog at the same speed.
 */
export const PADDLE_STRIDE_BL = 0.35;

/** Whether a rig can paddle this way: four legs, a fore and a hind pair, standing (a sitting rest pose bakes its own). */
export function paddleShaped(rig: LocoRig): boolean {
    if (rig.plan !== "quadruped" || rig.sitting) return false;
    const fore = rig.legs.filter((leg) => leg.end === "fore").length;
    const hind = rig.legs.filter((leg) => leg.end === "hind").length;
    return rig.legs.length === 4 && fore === 2 && hind === 2;
}

const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(t, 0), 1));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** One leg's segment angles (degrees from straight down, + toward the head) at its own phase `u` (0…1). */
export function legStroke(end: "fore" | "hind", u: number): {upper: number; lower: number; foot: number} {
    const [reach, back] = PADDLE_ARC[end];
    const [fold, foot] = TUCK_DEG[end];
    const p = ((u % 1) + 1) % 1;
    if (p < POWER_SHARE) {
        // Extended, sweeping down and back.
        const upper = lerp(reach, back, ease(p / POWER_SHARE));
        return {upper, lower: upper, foot: upper};
    }
    // Brought forward slowly, folded close under the body.
    const r = (p - POWER_SHARE) / (1 - POWER_SHARE);
    const upper = lerp(back, reach, ease(r));
    const bend = Math.sin(Math.PI * r);
    const lower = upper + fold * bend;
    return {upper, lower, foot: lower + foot * bend};
}

const at = (m: Matrix4, out: Vector3) => out.set(m.elements[12], m.elements[13], m.elements[14]);
const A = new Vector3();
const B = new Vector3();
const NOW = new Vector3();
const TARGET = new Vector3();
const AXIS = new Vector3();
const Q = new Quaternion();

/** The dog paddle: a pose (bone world matrices, mesh space) at any phase, and its texture rows. */
export class PaddlePose {
    private readonly fwd: number;

    constructor(readonly rig: LocoRig) {
        const z = (end: string) => {
            const legs = rig.legs.filter((leg) => leg.end === end);
            return legs.reduce((sum, leg) => sum + leg.hip[2], 0) / Math.max(legs.length, 1);
        };
        this.fwd = z("fore") >= z("hind") ? 1 : -1;
    }

    /** The pose at `phase` (0…1, a loop), into `world`. */
    pose(phase: number, world: Matrix4[]): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        for (const leg of rig.legs) {
            const end = leg.end === "hind" ? "hind" : "fore";
            const a = legStroke(end, phase + LEG_PHASE[end][String(leg.side) as "1" | "-1"]);
            this.aim(world, leg.upper, leg.lower, a.upper);
            this.aim(world, leg.lower, leg.foot, a.lower);
            // (The foot: toward its own child where it has one (a toe), else along its own long axis.)
            const toe = rig.below[leg.foot].find((b) => rig.bones[b].parent === leg.foot);
            if (toe !== undefined) this.aim(world, leg.foot, toe, a.foot);
        }
        // The tail out behind, swaying a little with the stroke.
        const tail = rig.tail.filter((b) => b >= 0);
        for (let k = 0; k + 1 < tail.length; k++) this.aim(world, tail[k], tail[k + 1], TAIL_BACK_DEG);
        if (tail.length) {
            at(world[tail[0]], A);
            rotateSubtree(rig, world, tail[0], Q.setFromAxisAngle(AXIS.set(0, 1, 0), TAIL_SWAY_DEG * Math.sin(2 * Math.PI * phase) * (Math.PI / 180)), A.clone());
        }
        // The trunk up at the front about the hips (everything turns with it), then the head up on the neck.
        const hips = rig.hips >= 0 ? rig.hips : 0;
        at(world[hips], A);
        Q.setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -BODY_PITCH_DEG * (Math.PI / 180));
        const pivot = A.clone();
        for (const m of world) {
            const p = at(m, B).sub(pivot).applyQuaternion(Q).add(pivot);
            const turn = new Matrix4().makeRotationFromQuaternion(Q);
            const r = new Matrix4().extractRotation(m);
            const scale = new Vector3().setFromMatrixScale(m);
            m.copy(turn.multiply(r)).scale(scale).setPosition(p);
        }
        const headRoot = rig.neck >= 0 ? rig.neck : rig.head;
        if (headRoot >= 0) {
            at(world[headRoot], A);
            rotateSubtree(rig, world, headRoot, Q.setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -HEAD_UP_DEG * (Math.PI / 180)), A.clone());
        }
        return world;
    }

    /** The pose at `phase` as the bone texture's row (`skinRow`). */
    row(phase: number, out: Float32Array, offset = 0): Float32Array {
        skinRow(this.rig, this.pose(phase, this.rig.bones.map(() => new Matrix4())), out, offset);
        return out;
    }

    /** Turn `bone` (with all it carries) about its joint so the line to `child`'s joint points `deg` from straight down in the body's long plane (its splay across the body kept). */
    private aim(world: Matrix4[], bone: number, child: number, deg: number): void {
        if (bone < 0 || child < 0) return;
        at(world[bone], A);
        NOW.subVectors(at(world[child], B), A);
        if (NOW.lengthSq() < 1e-12) return;
        NOW.normalize();
        const r = deg * (Math.PI / 180);
        TARGET.set(0, -Math.cos(r), this.fwd * Math.sin(r));
        TARGET.x = NOW.x;
        TARGET.normalize();
        rotateSubtree(this.rig, world, bone, new Quaternion().setFromUnitVectors(NOW, TARGET), A.clone());
    }
}

/**
 * A four-legged rig's paddle rows appended after its own (`toHalf`: the half-float encoder), and the clip that plays
 * them; null for a rig that can't take it.
 */
export function posedPaddleRows(rig: LocoRig, data: Uint16Array, bones: number, toHalf: (value: number) => number): {data: Uint16Array; clip: {name: "paddle"; row: number; rows: number; frames: number; loop: true; seconds: number; ground_speed: number; stride: number; pass: true; posed: true}} | null {
    if (!paddleShaped(rig)) return null;
    const pose = new PaddlePose(rig);
    const per = bones * 12;
    const own = data.length / per;
    const rows = PADDLE_FRAMES + 1;
    // (A body length in mesh units: the clips' speeds are mesh units a second.)
    const stride = rig.length > 1e-6 ? rig.length : 1;
    const out = new Uint16Array(data.length + rows * per);
    out.set(data, 0);
    const row = new Float32Array(per);
    for (let k = 0; k < rows; k++) {
        pose.row((k % PADDLE_FRAMES) / PADDLE_FRAMES, row);
        const o = data.length + k * per;
        for (let i = 0; i < per; i++) out[o + i] = toHalf(row[i]);
    }
    return {data: out, clip: {name: "paddle", row: own, rows, frames: PADDLE_FRAMES, loop: true, seconds: PADDLE_SECONDS, ground_speed: (PADDLE_STRIDE_BL * stride) / PADDLE_SECONDS, stride: PADDLE_STRIDE_BL * stride, pass: true, posed: true}};
}
