/**
 * C34-ANIM: additive body layers on a posed frame. The locomotion layer's output for one animal is a row of skin
 * matrices (per bone 3×4, row-major: rest pose to the frame, mesh space; `locomotion/skeleton.ts` skinRow). A rigid
 * motion T of some bones in mesh space is T · skin for each of them, so the layers here work on the finished row,
 * whatever made it (a gait, a planted clip, a posed lie), without re-solving it.
 *
 * Mesh space: +y up, the animal faces +z, its left is +x.
 */

import {Matrix4, Vector3} from "three";
import type {LocoRig} from "@/ark-scene/locomotion/types";

/** Where a bone's joint is in this frame (mesh space): its skin row applied to its rest position. */
export function jointNow(rig: LocoRig, rows: Float32Array, offset: number, bone: number, out: Vector3): Vector3 {
    const r = rig.bones[bone].restWorld.elements;
    const x = r[12], y = r[13], z = r[14];
    const o = offset + bone * 12;
    return out.set(
        rows[o] * x + rows[o + 1] * y + rows[o + 2] * z + rows[o + 3],
        rows[o + 4] * x + rows[o + 5] * y + rows[o + 6] * z + rows[o + 7],
        rows[o + 8] * x + rows[o + 9] * y + rows[o + 10] * z + rows[o + 11]
    );
}

/** Left-multiplies the listed bones' rows by T (mesh space). */
export function transformBones(rows: Float32Array, offset: number, bones: readonly number[], t: Matrix4): void {
    const e = t.elements;
    for (const b of bones) {
        const o = offset + b * 12;
        // (T · S, both affine: row i of the result is T's row i times S's columns.)
        const s00 = rows[o], s01 = rows[o + 1], s02 = rows[o + 2], s03 = rows[o + 3];
        const s10 = rows[o + 4], s11 = rows[o + 5], s12 = rows[o + 6], s13 = rows[o + 7];
        const s20 = rows[o + 8], s21 = rows[o + 9], s22 = rows[o + 10], s23 = rows[o + 11];
        for (let i = 0; i < 3; i++) {
            const t0 = e[i], t1 = e[4 + i], t2 = e[8 + i], t3 = e[12 + i];
            rows[o + i * 4] = t0 * s00 + t1 * s10 + t2 * s20;
            rows[o + i * 4 + 1] = t0 * s01 + t1 * s11 + t2 * s21;
            rows[o + i * 4 + 2] = t0 * s02 + t1 * s12 + t2 * s22;
            rows[o + i * 4 + 3] = t0 * s03 + t1 * s13 + t2 * s23 + t3;
        }
    }
}

const mA = new Matrix4();
const mB = new Matrix4();
const mC = new Matrix4();

/**
 * A rotation about a pivot, then a translation (mesh units): yaw about +y (+ turns its head to its left), pitch about
 * +x (+ lifts its nose), roll about +z (+ lifts its right side, tips it toward its left).
 */
export function pivotMotion(out: Matrix4, pivot: Vector3, yaw: number, pitch: number, roll: number, dx = 0, dy = 0, dz = 0): Matrix4 {
    // Nose up is a rotation about +x by -pitch (z toward +y).
    mA.makeRotationY(yaw);
    mB.makeRotationX(-pitch);
    mC.makeRotationZ(-roll);
    out.makeTranslation(pivot.x + dx, pivot.y + dy, pivot.z + dz).multiply(mA).multiply(mB).multiply(mC);
    mA.makeTranslation(-pivot.x, -pivot.y, -pivot.z);
    return out.multiply(mA);
}

/** A scale about a pivot (x side to side, y up, z along), for the chest's breath. */
export function pivotScale(out: Matrix4, pivot: Vector3, sx: number, sy: number, sz: number): Matrix4 {
    out.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(mA.makeScale(sx, sy, sz));
    return out.multiply(mA.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

/** The bone sets the layers move, per rig (cached on the rig object). */
export type BoneSets = {
    all: number[];
    /** Every leg bone (upper, lower, foot and what they carry). */
    legs: Set<number>;
    /** Everything but the legs (the body, neck, head, tail, wings). */
    body: number[];
    /** The chest with what it carries, but no legs: the spine's aim and the chest's lean. */
    chestUp: number[];
    /** The chest with what it carries, the fore legs included: a rear lifts them. */
    chestAll: number[];
    /** The neck and head (and what they carry). */
    neckHead: number[];
    head: number[];
    /** Everything but the hind legs: a rear pivots on them. */
    noHind: number[];
    /** Everything but the hind legs and the tail: an upright stand pivots on the hind legs and leaves the tail down. */
    upper: number[];
    /** Each fore limb (its chain and what it carries), left (+x) and right, and its shoulder bone. */
    foreL: number[];
    foreR: number[];
    shoulderL: number;
    shoulderR: number;
};

const SETS = new WeakMap<LocoRig, BoneSets>();

export function boneSets(rig: LocoRig): BoneSets {
    const hit = SETS.get(rig);
    if (hit) return hit;
    const all = rig.bones.map((_, i) => i);
    const legs = new Set<number>();
    for (const leg of rig.legs) {
        for (const b of [leg.upper, leg.lower, leg.foot]) {
            if (b < 0) continue;
            legs.add(b);
            for (const c of rig.below[b] ?? []) legs.add(c);
        }
    }
    const below = (b: number) => (b >= 0 ? [b, ...(rig.below[b] ?? [])] : []);
    const chest = rig.chest >= 0 ? rig.chest : rig.neck >= 0 ? rig.neck : -1;
    const sets: BoneSets = {
        all,
        legs,
        body: all.filter((b) => !legs.has(b)),
        chestUp: below(chest).filter((b) => !legs.has(b)),
        chestAll: below(chest),
        neckHead: below(rig.neck >= 0 ? rig.neck : rig.head),
        head: below(rig.head),
        noHind: (() => {
            const hind = new Set<number>();
            for (const leg of rig.legs) if (leg.end === "hind") for (const b of [leg.upper, leg.lower, leg.foot]) if (b >= 0) [b, ...(rig.below[b] ?? [])].forEach((c) => hind.add(c));
            return all.filter((b) => !hind.has(b));
        })(),
        upper: [],
        foreL: [],
        foreR: [],
        shoulderL: -1,
        shoulderR: -1
    };
    const tail = new Set<number>();
    for (const t of rig.tail) [t, ...(rig.below[t] ?? [])].forEach((c) => tail.add(c));
    sets.upper = sets.noHind.filter((b) => !tail.has(b));
    for (const side of [1, -1] as const) {
        const leg = rig.legs.find((l) => l.end === "fore" && l.side === side && l.upper >= 0);
        if (!leg) continue;
        if (side === 1) {
            sets.foreL = below(leg.upper);
            sets.shoulderL = leg.upper;
        } else {
            sets.foreR = below(leg.upper);
            sets.shoulderR = leg.upper;
        }
    }
    SETS.set(rig, sets);
    return sets;
}
