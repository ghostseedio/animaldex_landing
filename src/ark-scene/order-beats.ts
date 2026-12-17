/**
 * Orders (lane orders-scene; ~/AnimalDex-work/animal-commands/DESIGN.md §6-§7): the scene-only beats around an order.
 * **Scene only**: nothing here writes anything or reaches the engine.
 *
 * - **The herd's bunch** (`bunchPlan` / `bunchPose`): an animal raised the alarm (its order session's `alarm_call` beat,
 *   on the shared clock). The others of its kind near it, as this viewer's scene lays them out (the layout is the shared
 *   clock's, so every viewer's is the same), drift together into a tight ring round the group's middle and stand facing
 *   OUT (many eyes: Pulliam 1973, Roberts 1996), looking left and right, for `BUNCH_S`; then they are let go where they
 *   stand and walk back to their day.
 * - **The hunter gives up** (`abandonPose`): the engine's `hunt_abandoned` (pursuit deterrence, Caro 2005). It coasts to
 *   a stop, turns to look at the bunched group, holds the look, turns away and walks off. Never a snap; never faster than
 *   a walk once it has stopped.
 *
 * Deterministic: pure functions of their inputs and a key (the order id or the event id), seeded by FNV-1a. Pure.
 */

import {BUNCH_S} from "@/ark-control/order-plans";

export {BUNCH_S};

/** A unit in [0, 1) from text (FNV-1a), as `order-plans.ts` orderUnit. */
export function beatUnit(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h / 0x100000000;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// MARK: The bunch

/** The others it bunches at most, and how far from the alarm they are looked for (m). */
export const BUNCH_MOST = 11;
export const BUNCH_REACH_M = 40;
/** Its walk in (s): at least this long, longer for a far one (at most `BUNCH_MOVE_MOST_S`). */
export const BUNCH_MOVE_LEAST_S = 3.5;
export const BUNCH_MOVE_MOST_S = 12;
/** Spacing round the ring, in body lengths, before jitter. */
export const BUNCH_SPACING_L = 1.4;
/** How far each looks left and right while it stands (rad). */
export const BUNCH_SWEEP = 0.35;

/** What the bunch plays: its gait while it walks in (null), then alert and scanning, facing out. */
export const BUNCH_CLIPS = {walk: null, hold: ["alert", "scan", "look"]} as const;

export type BunchMember = {
    id: string;
    from: {x: number; z: number; yaw: number};
    to: {x: number; z: number};
    /** Its heading at its place: out from the group's middle. */
    faceYaw: number;
    /** When its walk in begins and how long it takes (s from the alarm call). */
    startS: number;
    moveS: number;
    /** Its look's seeded phase. */
    phase: number;
};

/** A body's walking pace for its length (m/s), as the scene's acknowledgement walks: about a length a second. */
export function walkPace(length: number): number {
    return Math.min(1.2, Math.max(0.12, length * 0.9));
}

/**
 * Where each of the others goes: a ring round the middle of the group (the alarm animal and the others), the alarm's own
 * place one of its slots (it stands where its session has it), the others' slots in the order they already stand round
 * the middle (no one crosses another's path), each a little jittered by the key. `startS`: how far into the beat this
 * page came to it (s; a page that opens late starts the walk where it draws them now).
 */
export function bunchPlan(alarm: {x: number; z: number; yaw: number}, members: ReadonlyArray<{id: string; x: number; z: number; yaw: number; length: number}>, key: string, startS = 0): BunchMember[] {
    if (!members.length) return [];
    const all = [alarm, ...members];
    const cx = all.reduce((sum, p) => sum + p.x, 0) / all.length;
    const cz = all.reduce((sum, p) => sum + p.z, 0) / all.length;
    const lengths = members.map((m) => m.length).sort((a, b) => a - b);
    const L = Math.max(lengths[Math.floor(lengths.length / 2)], 0.2);
    const n = all.length;
    const r = Math.max(1.2 * L, (n * BUNCH_SPACING_L * L) / (2 * Math.PI));
    const step = (2 * Math.PI) / n;
    const alarmAng = Math.hypot(alarm.x - cx, alarm.z - cz) > 1e-6 ? Math.atan2(alarm.x - cx, alarm.z - cz) : beatUnit(`bunch|${key}`) * 2 * Math.PI;
    // (Round the ring from the alarm's slot, in the order they stand now.)
    const around = members
        .map((m) => ({m, ang: ((Math.atan2(m.x - cx, m.z - cz) - alarmAng) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)}))
        .sort((a, b) => a.ang - b.ang || (a.m.id < b.m.id ? -1 : a.m.id > b.m.id ? 1 : 0));
    const startAt = Math.max(0, startS);
    return around.map(({m}, i) => {
        const u = beatUnit(`bunch|${key}|${m.id}`);
        const v = beatUnit(`ring|${key}|${m.id}`);
        const ang = alarmAng + (i + 1) * step + (u - 0.5) * 0.3 * step;
        const rr = r * (0.9 + 0.2 * v);
        const to = {x: cx + Math.sin(ang) * rr, z: cz + Math.cos(ang) * rr};
        const d = Math.hypot(to.x - m.x, to.z - m.z);
        const moveS = clamp(d / walkPace(m.length), BUNCH_MOVE_LEAST_S, BUNCH_MOVE_MOST_S);
        return {id: m.id, from: {x: m.x, z: m.z, yaw: m.yaw}, to, faceYaw: wrap(ang), startS: startAt, moveS, phase: beatUnit(`look|${key}|${m.id}`) * 2 * Math.PI};
    });
}

export type BeatPose = {x: number; z: number; yaw: number; pitch: number; moving: boolean; done: boolean};

/**
 * Its pose `t` seconds after the alarm call: it walks in (heading where it goes, turning to face out over its last
 * second), then stands facing out, looking left and right, its head up. `done` from `BUNCH_S` on.
 */
export function bunchPose(m: BunchMember, t: number): BeatPose {
    const k = (t - m.startS) / m.moveS;
    const e = ease(k);
    const x = m.from.x + (m.to.x - m.from.x) * e;
    const z = m.from.z + (m.to.z - m.from.z) * e;
    const d = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
    const travel = d > 0.05 ? Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z) : m.from.yaw;
    // (Turning to the way it goes over its first second, and out over its last second in.)
    const into = ease((t - m.startS) / 1);
    const out = ease((t - m.startS - m.moveS + 1) / 1);
    const walkingYaw = wrap(m.from.yaw + wrap(travel - m.from.yaw) * (d > 0.05 ? into : 0));
    let yaw = wrap(walkingYaw + wrap(m.faceYaw - walkingYaw) * out);
    const holdT = t - m.startS - m.moveS;
    if (holdT > 0) yaw = wrap(m.faceYaw + Math.sin(holdT * 0.9 + m.phase) * BUNCH_SWEEP * ease(holdT / 1.5));
    const moving = k > 0 && k < 1 && d > 0.05;
    return {x, z, yaw, pitch: holdT > 0 ? 0.1 * ease(holdT / 0.8) : 0, moving, done: t >= BUNCH_S};
}

/** What the rig plays `t` seconds in: null (its gait) while it walks in, then the hold's clips. */
export function bunchClips(m: BunchMember, t: number): readonly string[] | null {
    return t - m.startS >= m.moveS && t < BUNCH_S ? BUNCH_CLIPS.hold : null;
}

// MARK: The hunter gives up

export const ABANDON_STOP_S = 1;
export const ABANDON_LOOK_TURN_S = 1.2;
export const ABANDON_LOOK_S = 1.5;
export const ABANDON_AWAY_TURN_S = 1.2;
export const ABANDON_WALK_S = 8;
export const ABANDON_S = ABANDON_STOP_S + ABANDON_LOOK_TURN_S + ABANDON_LOOK_S + ABANDON_AWAY_TURN_S + ABANDON_WALK_S;
/** What it plays: its gait while it stops (null), scanning while it looks at the group, its gait as it turns and walks off. */
export const ABANDON_CLIPS = {stop: null, look: ["scan", "alert", "look"], away: null} as const;

/**
 * The hunter's pose `t` seconds after it gave up: it coasts to a stop (from `from.speed`, never faster), turns to look
 * at the group (`groupAt`; none: ahead), holds the look, turns away from it (a seeded lean to one side) and walks off at
 * `walk` (m/s), easing into it. `done` from `ABANDON_S` on (then it is let go there).
 */
export function abandonPose(from: {x: number; z: number; yaw: number; speed: number}, groupAt: {x: number; z: number} | null, t: number, key: string, walk = 1.2): BeatPose {
    const v = Math.max(0, from.speed);
    const s = clamp(t, 0, ABANDON_STOP_S);
    // (Speed falling linearly to 0: distance v s − v s² / (2 STOP_S).)
    const coast = v * s - (v * s * s) / (2 * ABANDON_STOP_S);
    const sx = from.x + Math.sin(from.yaw) * coast;
    const sz = from.z + Math.cos(from.yaw) * coast;
    const lookYaw = groupAt && Math.hypot(groupAt.x - sx, groupAt.z - sz) > 0.2 ? Math.atan2(groupAt.x - sx, groupAt.z - sz) : from.yaw;
    const side = beatUnit(`abandon|${key}`) < 0.5 ? -1 : 1;
    const awayYaw = wrap(lookYaw + Math.PI + side * 0.35);
    const t1 = ABANDON_STOP_S;
    const t2 = t1 + ABANDON_LOOK_TURN_S;
    const t3 = t2 + ABANDON_LOOK_S;
    const t4 = t3 + ABANDON_AWAY_TURN_S;
    let yaw = from.yaw;
    if (t < t2) yaw = wrap(from.yaw + wrap(lookYaw - from.yaw) * ease((t - t1) / ABANDON_LOOK_TURN_S));
    else if (t < t3) yaw = lookYaw;
    else if (t < t4) yaw = wrap(lookYaw + wrap(awayYaw - lookYaw) * ease((t - t3) / ABANDON_AWAY_TURN_S));
    else yaw = awayYaw;
    const wt = Math.max(0, t - t4);
    // (Into its walk over the first second, then at its pace.)
    // (Speed rising linearly to `walk` over 1 s: distance walk·wt²/2, then walk·(wt − ½).)
    const walked = walk * (wt <= 1 ? (wt * wt) / 2 : Math.min(wt, ABANDON_WALK_S) - 0.5);
    const x = sx + Math.sin(awayYaw) * walked;
    const z = sz + Math.cos(awayYaw) * walked;
    const pitch = t >= t2 && t < t3 ? 0.08 : 0;
    return {x, z, yaw, pitch, moving: (t < t1 && v > 0.05) || (wt > 0 && wt < ABANDON_WALK_S), done: t >= ABANDON_S};
}

/** What the hunter's rig plays `t` seconds in: its gait (null), scanning while it looks at the group. */
export function abandonClips(t: number): readonly string[] | null {
    const t2 = ABANDON_STOP_S + ABANDON_LOOK_TURN_S * 0.5;
    const t3 = ABANDON_STOP_S + ABANDON_LOOK_TURN_S + ABANDON_LOOK_S;
    return t >= t2 && t < t3 ? ABANDON_CLIPS.look : null;
}
