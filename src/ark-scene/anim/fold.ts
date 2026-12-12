/**
 * C34-ANIM: a body lowered with its legs folded under it (a death's buckle, a stalk's crouch, a sag).
 *
 * The layers used to lower a body by moving every bone but the legs down. The legs stayed standing, so the skin
 * blended between the body and a leg's top bone stretched into a long sheet (the "vertical sliver" at a downed deer's
 * neck and shoulder, c34-viral QC, round 4). Here the whole body goes down, legs too, and each leg bends to put its
 * foot back where it stood. Every joint stays joined.
 *
 * The bend is mostly at the knee (the lower joint). A Tripo rig's shoulder and thigh bones carry much of the flank and
 * the back with them, so a big turn there drags the coat into streaks down the whole side (round 3's side-lying fold
 * turned them 0.55-0.75 rad: the downed deer's sliver). The upper joint turns at most `IK_MAX_UPPER`; the knee
 * re-aims at the foot's mark from there; whatever is left (a deep buckle) sinks the hooves a little into the grass.
 *
 * Mesh space: +y up, the animal faces +z (`rows.ts`).
 */

import {Matrix4, Vector3} from "three";
import type {LocoRig} from "@/ark-scene/locomotion/types";
import {jointNow, pivotMotion, transformBones, type BoneSets} from "./rows";

/** The side-lying fold (pitch, radians) at the upper and the lower joint: fore legs a little back with the knee well bent, hind legs a little forward with the hock well bent (round 3's fold, moved off the shoulder and thigh). */
export const FOLD_FORE = [-0.3, 1.45] as const;
export const FOLD_HIND = [0.25, -1.3] as const;

/** The most an IK bend turns the upper and the lower joint (rad). */
export const IK_MAX_UPPER = 0.3;
export const IK_MAX_LOWER = 1.75;

const mU = new Matrix4();
const mL = new Matrix4();
const mDown = new Matrix4();
const pU = new Vector3();
const pK = new Vector3();
const pF = new Vector3();
const pT = new Vector3();

/** The angle in the side plane (z along, y up) that a pitch adds to (`pivotMotion`: a pitch p adds p to atan2(y, z)). */
const side = (y: number, z: number) => Math.atan2(y, z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The two pitches (upper joint, then lower joint) that put a leg's foot on `target` in the side plane (two-bone IK),
 * keeping the knee bent the way it already bends (`bendSign` if it stands straight). The reach is clamped.
 */
export function legIk(u: Vector3, knee: Vector3, foot: Vector3, target: Vector3, bendSign: number): {upper: number; lower: number} {
    const ay = knee.y - u.y, az = knee.z - u.z, by = foot.y - knee.y, bz = foot.z - knee.z;
    const a = Math.hypot(ay, az), b = Math.hypot(by, bz);
    const ty = target.y - u.y, tz = target.z - u.z;
    if (a < 1e-6 || b < 1e-6) return {upper: 0, lower: 0};
    const d = Math.min(Math.max(Math.hypot(ty, tz), Math.abs(a - b) + 1e-6), a + b - 1e-6);
    const phi1 = side(ay, az);
    const r0 = wrap(side(by, bz) - phi1);
    const s = Math.abs(r0) > 0.02 ? Math.sign(r0) : bendSign;
    const cosInner = Math.min(Math.max((a * a + b * b - d * d) / (2 * a * b), -1), 1);
    const r = s * (Math.PI - Math.acos(cosInner));
    const fz = a * Math.cos(phi1) + b * Math.cos(phi1 + r), fy = a * Math.sin(phi1) + b * Math.sin(phi1 + r);
    const clamp = (v: number, m: number) => Math.min(Math.max(v, -m), m);
    // (The upper joint clamped (see the header); the knee then re-aimed from where the clamp left it, at the mark or as
    // near as it reaches, clamped too: a foot far off (a gallop's stride caught mid-air) is left short of its mark.)
    const upper = clamp(wrap(side(ty, tz) - side(fy, fz)), IK_MAX_UPPER);
    const phiK = phi1 + upper;
    const ky = a * Math.sin(phiK), kz = a * Math.cos(phiK);
    const shinNow = side(by, bz) + upper;
    const lower = clamp(wrap(side(ty - ky, tz - kz) - shinNow), IK_MAX_LOWER);
    return {upper, lower};
}

/**
 * Moves the body by `m` (mesh space) on its legs: the whole animal moves, then each leg bends at its upper and lower
 * joints to put its foot back where it stood (two-bone IK in the side plane; a sideways part of the move carries the
 * feet with it, and a foot out of reach comes up with a straight leg). `minFold` (0..1) blends toward round 3's
 * side-lying fold (a body going over, its feet off the ground). A rig that isn't a quadruped moves its body only, as
 * the layers always did.
 */
export function moveOnLegs(rig: LocoRig, rows: Float32Array, offset: number, sets: BoneSets, m: Matrix4, minFold = 0): void {
    if (rig.plan !== "quadruped") {
        transformBones(rows, offset, sets.body, m);
        return;
    }
    const lie = Math.min(Math.max(minFold, 0), 1);
    const feet = rig.legs.map((l) => (l.foot >= 0 && l.lower >= 0 && l.upper >= 0 ? jointNow(rig, rows, offset, l.foot, new Vector3()) : null));
    transformBones(rows, offset, sets.all, m);
    rig.legs.forEach((l, i) => {
        if (l.upper < 0 || l.end === "mid") return;
        const [foldU, foldL] = l.end === "fore" ? FOLD_FORE : FOLD_HIND;
        let up = foldU * lie, lo = foldL * lie;
        const planted = feet[i];
        if (planted && lie < 1) {
            jointNow(rig, rows, offset, l.upper, pU);
            jointNow(rig, rows, offset, l.lower, pK);
            jointNow(rig, rows, offset, l.foot, pF);
            const ik = legIk(pU, pK, pF, pT.copy(planted), Math.sign(foldL));
            up += ik.upper * (1 - lie);
            lo += ik.lower * (1 - lie);
        }
        if (Math.abs(up) + Math.abs(lo) <= 1e-5) return;
        jointNow(rig, rows, offset, l.upper, pU);
        transformBones(rows, offset, [l.upper, ...(rig.below[l.upper] ?? [])], pivotMotion(mU, pU, 0, up, 0));
        if (l.lower >= 0) {
            jointNow(rig, rows, offset, l.lower, pK);
            transformBones(rows, offset, [l.lower, ...(rig.below[l.lower] ?? [])], pivotMotion(mL, pK, 0, lo, 0));
        }
    });
}

/** Lowers the body by `depth` (mesh units) on its legs (`moveOnLegs`), each leg folded at least `minFold`. */
export function crouchFold(rig: LocoRig, rows: Float32Array, offset: number, sets: BoneSets, depth: number, minFold = 0): void {
    if (depth <= 1e-6 && minFold <= 1e-6) return;
    moveOnLegs(rig, rows, offset, sets, mDown.makeTranslation(0, -Math.max(depth, 0), 0), minFold);
}
