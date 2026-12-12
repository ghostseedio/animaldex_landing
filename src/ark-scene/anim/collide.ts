/**
 * C34-ANIM round 3 (switch `ark_anim_collide`; the coordinator 12-12 on the bear grapple: "the two heads
 * interpenetrate (one bear's face sinks into the other's head and neck)"): heads kept apart in a paired grapple or spar.
 *
 * Each frame an animal in such a pair publishes its head as drawn (spheres in world metres: the skull, the muzzle, and
 * the neck), before any push. Its partner, drawn after it (or a frame later), tests its own skull and muzzle against
 * them. Any overlap is split evenly, so each one moves half: its neck and head turn away about the neck joint, and any
 * push straight back along the neck moves the body back. The spheres are published unpushed, so the push comes from
 * the two poses alone. It does not feed back on itself, and nothing oscillates.
 *
 * A bite still lands. A muzzle may touch the partner's neck (its sphere sits just inside the fur); only sinking in
 * is stopped. Throat holds, pins and carries are left alone. Visual only: the root never moves.
 */

import {Matrix4, Vector3} from "three";
import type {PairKind} from "@/ark-scene/anim/cues";

export type HeadSphere = {x: number; y: number; z: number; r: number};

/** Published heads (world metres) by animal id, with the clock they were drawn at. */
export const headsDrawn = new Map<string, {at: number; spheres: HeadSphere[]}>();

/** Pair kinds whose heads are kept apart. */
export const COLLIDE_KINDS: ReadonlySet<PairKind> = new Set<PairKind>(["grapple", "spar"]);

/** Sphere radii as shares of body length: the skull (with fur), the muzzle, the neck (a little inside its fur). */
export const HEAD_R = 0.085;
export const MUZZLE_R = 0.05;
export const NECK_R = 0.075;
/** A muzzle reaches this far in front of the head joint, and this far below it (shares of length; as `blood.ts`). */
export const MUZZLE_FWD = 0.07;
export const MUZZLE_DOWN = 0.015;
/** At most this far per side (share of length) and this turn (radians), so a bad frame can never fold the neck. */
export const MAX_PUSH = 0.12;
export const MAX_TURN = 0.6;

/**
 * The push (same space as the input) that takes `mine` out of `theirs`, half the overlap: the sum of each overlapping
 * pair's half overlap along the line between their centres, clamped to `maxPush`. Zero when nothing overlaps.
 */
export function halfPush(mine: readonly HeadSphere[], theirs: readonly HeadSphere[], maxPush: number, out: Vector3): Vector3 {
    out.set(0, 0, 0);
    for (const a of mine) {
        for (const b of theirs) {
            let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
            let d = Math.hypot(dx, dy, dz);
            const overlap = a.r + b.r - d;
            if (overlap <= 0) continue;
            // (Dead centre on: out sideways, so the push still has a direction.)
            if (d < 1e-6) {
                dx = 1;
                dy = 0;
                dz = 0;
                d = 1;
            }
            const k = (overlap * 0.5) / d;
            out.x += dx * k;
            out.y += dy * k;
            out.z += dz * k;
        }
    }
    const len = out.length();
    if (len > maxPush) out.multiplyScalar(maxPush / len);
    return out;
}

const tmp = new Vector3();
const axis = new Vector3();
const mR = new Matrix4();
const mP = new Matrix4();

/**
 * The bone motion (mesh space) that moves a point at `lever` (the muzzle) by `push`, both about the neck joint `pivot`:
 * the part across the neck as a turn of the neck and head (`turn`, about the pivot), the part along it as a shift
 * (`shift`, for the body). `turn` is identity and `shift` zero when there is no push.
 */
export function pushMotion(pivot: Vector3, lever: Vector3, push: Vector3, maxTurn: number, turn: Matrix4, shift: Vector3): void {
    turn.identity();
    shift.set(0, 0, 0);
    const p = push.length();
    if (p < 1e-9) return;
    tmp.subVectors(lever, pivot);
    const r = tmp.length();
    if (r < 1e-9) {
        shift.copy(push);
        return;
    }
    const along = push.dot(tmp) / r;
    shift.copy(tmp).multiplyScalar(along / r);
    // (The rest, across the neck: a turn about the axis r × push, by the arc length over the lever.)
    axis.crossVectors(tmp, push);
    const across = Math.sqrt(Math.max(p * p - along * along, 0));
    if (axis.lengthSq() < 1e-18 || across < 1e-9) return;
    axis.normalize();
    const angle = Math.min(across / r, maxTurn);
    mR.makeRotationAxis(axis, angle);
    turn.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(mR).multiply(mP.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}
