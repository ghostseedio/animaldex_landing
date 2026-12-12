/**
 * C34-ANIM round 4 (`ark_anim_sprint`): a galloping quadruped's spine flexes and stretches with its stride (the
 * cheetah's "spring-loaded spine": arched with its feet gathered under it, stretched long with them reaching apart).
 *
 * The stride is read from the frame as drawn, not a clip's phase: the fore feet's and hind feet's distance apart along
 * the body against their distance standing. Gathered closer than that, the back arches (the fore half nose down, the
 * hind half rump down, about the middle of the spine); reaching further, it stretches the other way. So it follows any
 * gallop, a baked clip's (the big cats') or the legged driver's, in time with its own feet. On a spring (no jitter);
 * nothing below a gallop's pace, full from about six body lengths a second.
 */

import {Matrix4, Vector3} from "three";
import type {LocoRig} from "@/ark-scene/locomotion/types";
import {jointNow, pivotMotion, transformBones, type BoneSets} from "./rows";
import {stepSpring, type Spring} from "@/ark-scene/locomotion/secondary";

/** The whole flex (rad) at full stride and pace, half to each half of the spine. A cheetah's spine bends about 30°. */
export const SPRINT_FLEX = 0.3;
/** Body lengths a second where it starts, and where it is full. */
export const SPRINT_FROM = 3;
export const SPRINT_FULL = 6;

const REST = new WeakMap<LocoRig, number>();
const mF = new Matrix4();
const pv = new Vector3();
const pa = new Vector3();
const pb = new Vector3();
const fz = new Vector3();

/** The fore and hind feet's mean distance apart along the body (mesh z) in this frame's rows. */
export function footSpread(rig: LocoRig, rows: Float32Array, offset: number): number | null {
    let fore = 0, hind = 0, nf = 0, nh = 0;
    for (const l of rig.legs) {
        if (l.foot < 0 || l.end === "mid") continue;
        const z = jointNow(rig, rows, offset, l.foot, fz).z;
        if (l.end === "fore") {
            fore += z;
            nf++;
        } else {
            hind += z;
            nh++;
        }
    }
    return nf && nh ? fore / nf - hind / nh : null;
}

/** Standing: the same from the rest pose (cached per rig). */
export function restSpread(rig: LocoRig): number | null {
    const hit = REST.get(rig);
    if (hit !== undefined) return hit;
    let fore = 0, hind = 0, nf = 0, nh = 0;
    for (const l of rig.legs) {
        if (l.foot < 0 || l.end === "mid") continue;
        const z = rig.bones[l.foot].restWorld.elements[14];
        if (l.end === "fore") {
            fore += z;
            nf++;
        } else {
            hind += z;
            nh++;
        }
    }
    if (!nf || !nh) return null;
    const v = fore / nf - hind / nh;
    REST.set(rig, v);
    return v;
}

/** The flex wanted (-1 stretched … 1 arched) from the stride as drawn. */
export function strideFlex(spread: number, rest: number): number {
    if (rest <= 1e-6) return 0;
    return Math.min(Math.max((rest - spread) / (0.45 * rest), -1), 1);
}

/** How much of the flex at a pace of `bls` body lengths a second. */
export function sprintShare(bls: number): number {
    const u = Math.min(Math.max((bls - SPRINT_FROM) / (SPRINT_FULL - SPRINT_FROM), 0), 1);
    return u * u * (3 - 2 * u);
}

/**
 * The flex on the frame's rows: the fore half (the chest and what it carries) and the hind half (the rest) turned
 * about the middle of the spine, opposite ways. `spring` holds the flex between frames. Returns the flex applied (rad).
 */
export function sprintFlex(rig: LocoRig, rows: Float32Array, offset: number, sets: BoneSets, spring: Spring, bls: number, grounded: boolean, dt: number): number {
    if (rig.plan !== "quadruped" || rig.chest < 0 || rig.hips < 0) return 0;
    const rest = restSpread(rig);
    const spread = footSpread(rig, rows, offset);
    const share = grounded ? sprintShare(bls) : 0;
    const want = rest !== null && spread !== null && share > 0 ? strideFlex(spread, rest) * share * SPRINT_FLEX : 0;
    const flex = stepSpring(spring, want, dt, 9, 0.9);
    if (Math.abs(flex) < 1e-4) return 0;
    jointNow(rig, rows, offset, rig.hips, pa);
    jointNow(rig, rows, offset, rig.chest, pb);
    pv.copy(pa).add(pb).multiplyScalar(0.5);
    // (Arched: the fore half nose down, the hind half rump down. A pitch + is nose up.)
    transformBones(rows, offset, sets.chestAll, pivotMotion(mF, pv, 0, -flex / 2, 0));
    transformBones(rows, offset, rearOf(rig, sets), pivotMotion(mF, pv, 0, flex / 2, 0));
    return flex;
}

const REAR = new WeakMap<LocoRig, number[]>();
/** Everything but the fore half (cached per rig). */
function rearOf(rig: LocoRig, sets: BoneSets): number[] {
    let r = REAR.get(rig);
    if (!r) {
        const front = new Set(sets.chestAll);
        r = sets.all.filter((b) => !front.has(b));
        REAR.set(rig, r);
    }
    return r;
}
