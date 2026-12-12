/**
 * C34-ANIM: the look-at solver (switch `ark_anim_lookat`). A look is asked for as a world point or another animal
 * (its head); the solver turns it into the head and neck's share (the material's `arkLook`, within the plan's limits,
 * `head-look.ts`) and the spine's (the chest turned and pitched in the body layer, `layers.ts`), each at its own
 * speed: the head leads, the chest follows a beat later and takes what the head cannot reach. Past both, the body
 * itself turns (the drawn heading's own rule, `bodyAfter`), as today.
 *
 * The attention (who looks at whom, when, glances, double takes) is the narrator's: lane C34-TALES' performance layer,
 * a film's script, the engine's acts. This module only aims.
 */

import {animCues, type Vec3} from "@/ark-scene/anim/cues";
import {headLimits, lookAngles, stepHead, type HeadLimits, type HeadState} from "@/ark-scene/head-look";
import {newSpring, stepSpring, type Spring} from "@/ark-scene/locomotion/secondary";

/** Where another animal's head is now (world), as the scene draws it; set by the scene (`index.ts`). */
export type AnimLocator = (id: string) => {x: number; y: number; z: number; length: number; yaw: number; height?: number} | null;
let locator: AnimLocator = () => null;
export function setAnimLocator(fn: AnimLocator): void {
    locator = fn;
}
export const locateAnimal = (id: string) => locator(id);

/** The spine's share of a look per plan (how much of a turn the chest takes), and the most it turns (radians). */
const SPINE: Record<string, [number, number]> = {
    quadruped: [0.25, 0.35],
    primate: [0.35, 0.55],
    flying_bird: [0.1, 0.15],
    walking_bird: [0.12, 0.2],
    flightless_bird: [0.12, 0.2],
    lizard: [0.4, 0.4],
    legless: [0.5, 0.6],
    turtle: [0, 0],
    amphibian: [0.3, 0.2],
    bat: [0.2, 0.25]
};

/** A rough head point for an animal drawn at `at` (its middle) facing `yaw`: ahead of the middle and up. */
export function headPointOf(at: {x: number; y: number; z: number; length: number; yaw: number; height?: number}): Vec3 {
    const ahead = at.length * 0.42;
    return {x: at.x + Math.sin(at.yaw) * ahead, y: at.y + (at.height ?? at.length * 0.5) * 0.35, z: at.z + Math.cos(at.yaw) * ahead};
}

export type LookSolve = {
    /** The head and neck's share (radians, + its left; + up) and weight, for `arkLook`. */
    head: HeadState;
    weight: number;
    /** The spine's share (radians) for the chest. */
    spineYaw: number;
    spinePitch: number;
};

type LookState = {head: HeadState; w: Spring; sy: Spring; sp: Spring; at: number; last: LookSolve};
const states = new Map<string, LookState>();

/** Splits a wanted look between the spine and the head: the spine takes its share, and whatever the head can't reach. */
export function splitLook(want: {yaw: number; pitch: number}, limits: HeadLimits, plan: string): {head: {yaw: number; pitch: number}; spine: {yaw: number; pitch: number}} {
    const [share, most] = SPINE[plan] ?? [0, 0];
    const clamp = (v: number, m: number) => Math.min(Math.max(v, -m), m);
    let sy = clamp(want.yaw * share, most);
    const over = Math.abs(want.yaw - sy) - limits.yaw;
    if (over > 0) sy = clamp(sy + Math.sign(want.yaw) * over, most);
    const sp = clamp(want.pitch * share * 0.6, most * 0.5);
    return {head: {yaw: clamp(want.yaw - sy, limits.yaw), pitch: Math.min(Math.max(want.pitch - sp, -limits.down), limits.up)}, spine: {yaw: sy, pitch: sp}};
}

/**
 * One frame of an animal's asked-for look (null: none asked, or it has eased off). `head` is where its head is
 * (world), `yaw` its drawn heading. The head steps at its plan's rate; the spine follows on a spring.
 */
export function solveLook(id: string, head: Vec3, yaw: number, plan: string, slug: string, dt: number, now: number): LookSolve | null {
    const cue = animCues.looks.get(id);
    let st = states.get(id);
    if (!cue && !st) return null;
    if (!st) {
        st = {head: {yaw: 0, pitch: 0}, w: newSpring(), sy: newSpring(), sp: newSpring(), at: now, last: {head: {yaw: 0, pitch: 0}, weight: 0, spineYaw: 0, spinePitch: 0}};
        states.set(id, st);
    }
    let target: Vec3 | null = null;
    if (cue) {
        if (typeof cue.target === "string") {
            const other = locator(cue.target);
            target = other ? headPointOf(other) : null;
        } else target = cue.target;
    }
    const limits = headLimits(plan, slug);
    const want = target ? lookAngles(head, yaw, target) : {yaw: 0, pitch: 0};
    const split = splitLook(want, limits, plan);
    st.head = stepHead(st.head, split.head, dt, limits);
    const w = stepSpring(st.w, target ? cue!.weight : 0, dt, 1.4, 1);
    // (The chest a beat behind the head: a slower, softer spring.)
    const sy = stepSpring(st.sy, split.spine.yaw, dt, 0.9, 0.9);
    const sp = stepSpring(st.sp, split.spine.pitch, dt, 0.9, 0.9);
    st.at = now;
    st.last = {head: {...st.head}, weight: Math.min(Math.max(w, 0), 1), spineYaw: sy * w, spinePitch: sp * w};
    if (!target && w < 0.005 && Math.abs(sy) < 0.002) {
        states.delete(id);
        return null;
    }
    return st.last;
}

/** The last solve (for the body layer, which runs after the scene's look this frame), or null. */
export function lookNow(id: string, now: number): LookSolve | null {
    const st = states.get(id);
    return st && now - st.at < 0.5 ? st.last : null;
}
