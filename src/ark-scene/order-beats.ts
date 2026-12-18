/**
 * Orders (lane orders-scene; ~/AnimalDex-work/animal-commands/DESIGN.md §6-§7): the scene-only beats around an order.
 * **Scene only**: nothing here writes anything or reaches the engine.
 *
 * - **The herd's bunch** (`bunchPlan` / `bunchPose`): an animal raised the alarm (its order session's `alarm_call` beat,
 *   on the shared clock). The others of its kind near it, as this viewer's scene lays them out (the layout is the shared
 *   clock's, so every viewer's is the same), each hear it a seeded moment apart, heads snap up and they freeze, then
 *   trot into a tight ring round the group's middle, rumps in, and stand facing OUT (many eyes: Pulliam 1973, Roberts
 *   1996; a kind whose defence is to face its danger faces it, where the scene knows it), the young in the middle (as
 *   the scene knows their age), heads up and sweeping, for `BUNCH_S`; their last seconds they relax, then they are let
 *   go where they stand and walk back to their day.
 * - **The hunter gives up** (`abandonPose`): the engine's `hunt_abandoned` (pursuit deterrence, Caro 2005). It coasts to
 *   a stop, turns to the bunched group, holds a long stare at it, turns away and walks off unhurried, stopping once to
 *   look back. Never a snap; never faster than a walk once it has stopped.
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
/** Its trot in (s): at least this long, longer for a far one (at most `BUNCH_MOVE_MOST_S`). */
export const BUNCH_MOVE_LEAST_S = 1.4;
export const BUNCH_MOVE_MOST_S = 7;
/** Its pace in, as a share of its walk: a brisk trot, not a stroll (lane orders-polish). */
export const BUNCH_TROT = 2.4;
/** Each hears the call after a seeded moment (s, `BUNCH_REACT_S` at most), freezes head up (`BUNCH_FREEZE_S`), then moves. */
export const BUNCH_REACT_S = 0.6;
export const BUNCH_FREEZE_S = 0.35;
/** Its last seconds it relaxes: the head comes down, its idle, then it is let go. */
export const BUNCH_RELAX_S = 2.5;
/** How far each head sweeps left and right while it stands (rad), and how high it is held (rad, up). */
export const BUNCH_SWEEP = 0.5;
export const BUNCH_HEAD_UP = 0.25;

/** What the bunch plays: its gait while it trots in (null), frozen alert while it stands, its idle as it relaxes. */
export const BUNCH_CLIPS = {walk: null, hold: ["alert", "idle"], relax: ["idle"]} as const;

export type BunchMember = {
    id: string;
    from: {x: number; z: number; yaw: number};
    to: {x: number; z: number};
    /** Its heading at its place: out from the group's middle, or at the danger (a kind that faces it). */
    faceYaw: number;
    /** When this page began the bunch (s from the alarm call), when it hears the call (s after that), its trot in (s). */
    startS: number;
    reactS: number;
    moveS: number;
    /** Its look's seeded phase. */
    phase: number;
    /** A young one: in the middle of the ring. */
    young: boolean;
};

/** A body's walking pace for its length (m/s), as the scene's acknowledgement walks: about a length a second. */
export function walkPace(length: number): number {
    return Math.min(1.2, Math.max(0.12, length * 0.9));
}

/** The ring's radius for `n` adults of body length `L` (m): rumps in, heads out, shoulder to shoulder with a little room. */
export function ringRadius(n: number, L: number): number {
    return L * Math.max(1.1, 0.55 + 0.09 * n);
}

/**
 * The ring's middle, radius and the caller's place on it: through where the caller stands (it holds its place: its
 * session has it), on the side toward the group's middle (they gather to the one that called).
 */
export function bunchRing(alarm: {x: number; z: number}, members: ReadonlyArray<{x: number; z: number; length: number; young?: boolean}>, key: string): {x: number; z: number; r: number; alarmAng: number} {
    const all = [alarm, ...members];
    const mx = all.reduce((sum, p) => sum + p.x, 0) / all.length;
    const mz = all.reduce((sum, p) => sum + p.z, 0) / all.length;
    const adults = members.filter((m) => !m.young);
    const lengths = (adults.length ? adults : members).map((m) => m.length).sort((a, b) => a - b);
    const L = Math.max(lengths[Math.floor(lengths.length / 2)] ?? 0.2, 0.2);
    const r = ringRadius(adults.length + 1, L);
    const inward = Math.hypot(mx - alarm.x, mz - alarm.z) > 1e-6 ? Math.atan2(mx - alarm.x, mz - alarm.z) : beatUnit(`bunch|${key}`) * 2 * Math.PI;
    return {x: alarm.x + Math.sin(inward) * r, z: alarm.z + Math.cos(inward) * r, r, alarmAng: wrap(inward + Math.PI)};
}

export type BunchOptions = {
    /** Where the danger is, when the scene knows it (a hunter that gave up, the nearest drawn predator of the kind). */
    threat?: {x: number; z: number} | null;
    /** A kind that faces its danger (its defence data says so): with a known danger they all face it, else out. */
    facesThreat?: boolean;
};

/**
 * Where each of the others goes: the adults round a tight ring through the alarm animal's own place (one of its slots,
 * as its session has it), on the side toward the group's middle, in the order they already stand round it (no one
 * crosses another's path), each a little jittered by the key; the young in the middle (`young`).
 * Each faces out (many eyes), or at the danger for a kind that faces it. `startS`: how far into the beat this page
 * came to it (s; a page that opens late starts the walk where it draws them now).
 */
export function bunchPlan(alarm: {x: number; z: number; yaw: number}, members: ReadonlyArray<{id: string; x: number; z: number; yaw: number; length: number; young?: boolean}>, key: string, startS = 0, o: BunchOptions = {}): BunchMember[] {
    if (!members.length) return [];
    const adults = members.filter((m) => !m.young);
    const {x: cx, z: cz, r, alarmAng} = bunchRing(alarm, members, key);
    const step = (2 * Math.PI) / (adults.length + 1);
    const threat = o.threat ?? null;
    const facing = (to: {x: number; z: number}, out: number) => (o.facesThreat && threat && Math.hypot(threat.x - to.x, threat.z - to.z) > 0.5 ? Math.atan2(threat.x - to.x, threat.z - to.z) : out);
    // (Round the ring from the alarm's slot, in the order they stand now.)
    const order = (list: typeof members) =>
        list
            .map((m) => ({m, ang: ((Math.atan2(m.x - cx, m.z - cz) - alarmAng) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)}))
            .sort((a, b) => a.ang - b.ang || (a.m.id < b.m.id ? -1 : a.m.id > b.m.id ? 1 : 0))
            .map((e) => e.m);
    const startAt = Math.max(0, startS);
    const place = (m: (typeof members)[number], to: {x: number; z: number}, out: number, young: boolean): BunchMember => {
        const d = Math.hypot(to.x - m.x, to.z - m.z);
        const moveS = clamp(d / (walkPace(m.length) * BUNCH_TROT), BUNCH_MOVE_LEAST_S, BUNCH_MOVE_MOST_S);
        const reactS = startAt > 0 ? 0 : beatUnit(`hear|${key}|${m.id}`) * BUNCH_REACT_S;
        return {id: m.id, from: {x: m.x, z: m.z, yaw: m.yaw}, to, faceYaw: wrap(facing(to, out)), startS: startAt, reactS, moveS, phase: beatUnit(`look|${key}|${m.id}`) * 2 * Math.PI, young};
    };
    const ring = order(adults).map((m, i) => {
        const u = beatUnit(`bunch|${key}|${m.id}`);
        const v = beatUnit(`ring|${key}|${m.id}`);
        const ang = alarmAng + (i + 1) * step + (u - 0.5) * 0.3 * step;
        const rr = r * (0.92 + 0.16 * v);
        return place(m, {x: cx + Math.sin(ang) * rr, z: cz + Math.cos(ang) * rr}, ang, false);
    });
    // (The young in the middle, spread a little so none stands on another.)
    const young = order(members.filter((m) => m.young));
    const inner = young.map((m, i) => {
        const ang = alarmAng + (i + 0.5) * ((2 * Math.PI) / Math.max(young.length, 1)) + beatUnit(`calf|${key}|${m.id}`) * 0.4;
        const rr = young.length > 1 ? Math.min(0.3 * r, 0.6 * m.length) : 0;
        return place(m, {x: cx + Math.sin(ang) * rr, z: cz + Math.cos(ang) * rr}, ang, true);
    });
    return [...ring, ...inner];
}

export type BeatHead = {yaw: number; pitch: number; weight: number};
export type BeatPose = {x: number; z: number; yaw: number; pitch: number; moving: boolean; done: boolean; head?: BeatHead | null};

/**
 * Its pose `t` seconds after the alarm call: it hears it (a seeded moment), its head snaps up and it freezes, then it
 * trots in (heading where it goes, turning to face out over its last second), then stands facing out, still, its head
 * up and sweeping left and right; its last `BUNCH_RELAX_S` it relaxes, head down. `done` from `BUNCH_S` on.
 */
export function bunchPose(m: BunchMember, t: number): BeatPose {
    const go = m.startS + m.reactS + BUNCH_FREEZE_S;
    const k = (t - go) / m.moveS;
    const e = ease(k);
    const x = m.from.x + (m.to.x - m.from.x) * e;
    const z = m.from.z + (m.to.z - m.from.z) * e;
    const d = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
    const travel = d > 0.05 ? Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z) : m.from.yaw;
    // (Turning to the way it goes over its first second, and out over its last second in.)
    const into = ease((t - go) / 1);
    const out = ease((t - go - m.moveS + 1) / 1);
    const walkingYaw = wrap(m.from.yaw + wrap(travel - m.from.yaw) * (d > 0.05 ? into : 0));
    const yaw = wrap(walkingYaw + wrap(m.faceYaw - walkingYaw) * out);
    const heard = t - m.startS - m.reactS;
    const holdT = t - go - m.moveS;
    const relax = ease((t - (BUNCH_S - BUNCH_RELAX_S)) / BUNCH_RELAX_S);
    // (Head: snapped up as it hears, held up on the way in, sweeping once it stands, down as it relaxes.)
    let head: BeatHead | null = null;
    if (heard >= 0) {
        const up = Math.min(heard / 0.15, 1);
        const sweep = holdT > 0 ? Math.sin(holdT * 0.9 + m.phase) * BUNCH_SWEEP * ease(holdT / 1.2) : 0;
        head = {yaw: sweep * (1 - relax), pitch: BUNCH_HEAD_UP * up * (1 - relax), weight: 1 - relax};
    }
    const moving = k > 0 && k < 1 && d > 0.05;
    return {x, z, yaw, pitch: heard >= 0 && !moving ? -0.04 * (1 - relax) : 0, moving, done: t >= BUNCH_S, head};
}

/** What the rig plays `t` seconds in: frozen alert once it hears, its gait (null) while it trots in, its idle as it relaxes. */
export function bunchClips(m: BunchMember, t: number): readonly string[] | null {
    if (t >= BUNCH_S) return null;
    if (t >= BUNCH_S - BUNCH_RELAX_S) return BUNCH_CLIPS.relax;
    const go = m.startS + m.reactS + BUNCH_FREEZE_S;
    if (t - m.startS - m.reactS < 0) return null;
    if (t < go || t - go >= m.moveS) return BUNCH_CLIPS.hold;
    return null;
}

// MARK: The hunter gives up

/**
 * It coasts to a stop (`ABANDON_STOP_S`), turns to the group (`ABANDON_LOOK_TURN_S`), holds a long stare at it
 * (`ABANDON_LOOK_S`), turns away unhurried (`ABANDON_AWAY_TURN_S`), walks off (`ABANDON_WALK1_S`), stops for a glance
 * back over its shoulder (`ABANDON_GLANCE_S`), and walks on (`ABANDON_WALK2_S`), at `ABANDON_PACE` of its walk.
 */
export const ABANDON_STOP_S = 1;
export const ABANDON_LOOK_TURN_S = 1;
export const ABANDON_LOOK_S = 3;
export const ABANDON_AWAY_TURN_S = 1.6;
export const ABANDON_WALK1_S = 4;
export const ABANDON_GLANCE_S = 1.8;
export const ABANDON_WALK2_S = 6;
export const ABANDON_WALK_S = ABANDON_WALK1_S + ABANDON_GLANCE_S + ABANDON_WALK2_S;
export const ABANDON_S = ABANDON_STOP_S + ABANDON_LOOK_TURN_S + ABANDON_LOOK_S + ABANDON_AWAY_TURN_S + ABANDON_WALK_S;
export const ABANDON_PACE = 0.75;
/** Its glance back: the body comes round this far toward the group (rad); the head the rest, as far as it turns. */
const GLANCE_TURN = 0.6;
/** What it plays: its gait while it stops (null), its idle under a fixed stare, its gait as it turns and walks off. */
export const ABANDON_CLIPS = {stop: null, look: ["idle"], away: null} as const;

/** Distance along a walk of `t` s at `v` that eases in over its first second. */
const walkedIn = (v: number, t: number) => (t <= 0 ? 0 : t <= 1 ? (v * t * t) / 2 : v * (t - 0.5));

/**
 * The hunter's pose `t` seconds after it gave up: it coasts to a stop (from `from.speed`, never faster), turns to the
 * group (`groupAt`; none: ahead), stares at it (head a little low, still), turns away (a seeded lean to one side) and
 * walks off at `ABANDON_PACE` of `walk` (m/s), easing into it; part way it stops and looks back at the group, then walks
 * on. `done` from `ABANDON_S` on (then it is let go there).
 */
export function abandonPose(from: {x: number; z: number; yaw: number; speed: number}, groupAt: {x: number; z: number} | null, t: number, key: string, walk = 1.2): BeatPose {
    const v0 = Math.max(0, from.speed);
    const s = clamp(t, 0, ABANDON_STOP_S);
    // (Speed falling linearly to 0: distance v s − v s² / (2 STOP_S).)
    const coast = v0 * s - (v0 * s * s) / (2 * ABANDON_STOP_S);
    const sx = from.x + Math.sin(from.yaw) * coast;
    const sz = from.z + Math.cos(from.yaw) * coast;
    const known = Boolean(groupAt && Math.hypot(groupAt.x - sx, groupAt.z - sz) > 0.2);
    const lookYaw = known ? Math.atan2(groupAt!.x - sx, groupAt!.z - sz) : from.yaw;
    const side = beatUnit(`abandon|${key}`) < 0.5 ? -1 : 1;
    const awayYaw = wrap(lookYaw + Math.PI + side * 0.35);
    const v = walk * ABANDON_PACE;
    const t1 = ABANDON_STOP_S;
    const t2 = t1 + ABANDON_LOOK_TURN_S;
    const t3 = t2 + ABANDON_LOOK_S;
    const t4 = t3 + ABANDON_AWAY_TURN_S;
    const t5 = t4 + ABANDON_WALK1_S;
    const t6 = t5 + ABANDON_GLANCE_S;
    let yaw = from.yaw;
    if (t < t2) yaw = wrap(from.yaw + wrap(lookYaw - from.yaw) * ease((t - t1) / ABANDON_LOOK_TURN_S));
    else if (t < t3) yaw = lookYaw;
    else if (t < t4) yaw = wrap(lookYaw + wrap(awayYaw - lookYaw) * ease((t - t3) / ABANDON_AWAY_TURN_S));
    else yaw = awayYaw;
    // (Its glance back: slowing to a stop over 0.6 s, the body a little round toward the group and back.)
    const g = t - t5;
    const turnBack = known && g > 0 && g < ABANDON_GLANCE_S ? ease((g - 0.6) / 0.5) * (1 - ease((g - (ABANDON_GLANCE_S - 0.5)) / 0.5)) : 0;
    const toGroup = known ? wrap(lookYaw - awayYaw) : 0;
    yaw = wrap(yaw + Math.sign(toGroup) * GLANCE_TURN * turnBack);
    let walked = walkedIn(v, Math.min(Math.max(t - t4, 0), ABANDON_WALK1_S));
    if (g > 0) walked += Math.min(g, 0.6) * v - (Math.min(g, 0.6) ** 2 * v) / (2 * 0.6);
    if (t > t6) walked += walkedIn(v, Math.min(t - t6, ABANDON_WALK2_S));
    const x = sx + Math.sin(awayYaw) * walked;
    const z = sz + Math.cos(awayYaw) * walked;
    // (The stare: a fixed look, head a little low; the glance: its head the rest of the way round, as far as it turns.)
    let head: BeatHead | null = null;
    if (t >= t1 + ABANDON_LOOK_TURN_S * 0.5 && t < t3) head = {yaw: 0, pitch: -0.08, weight: ease((t - t1 - ABANDON_LOOK_TURN_S * 0.5) / 0.5)};
    else if (turnBack > 0) head = {yaw: (toGroup - Math.sign(toGroup) * GLANCE_TURN) * turnBack, pitch: 0, weight: turnBack};
    const pitch = t >= t2 && t < t3 ? 0.05 : 0;
    const walking = (t > t4 && t < t5) || (g > 0 && g < 0.6) || (t > t6 && t < t6 + ABANDON_WALK2_S);
    return {x, z, yaw, pitch, moving: (t < t1 && v0 > 0.05) || walking, done: t >= ABANDON_S, head};
}

/** What the hunter's rig plays `t` seconds in: its gait (null), its idle while it stares at the group and while it glances back. */
export function abandonClips(t: number): readonly string[] | null {
    const t2 = ABANDON_STOP_S + ABANDON_LOOK_TURN_S * 0.5;
    const t3 = ABANDON_STOP_S + ABANDON_LOOK_TURN_S + ABANDON_LOOK_S;
    const t5 = t3 + ABANDON_AWAY_TURN_S + ABANDON_WALK1_S;
    if (t >= t2 && t < t3) return ABANDON_CLIPS.look;
    if (t >= t5 + 0.6 && t < t5 + ABANDON_GLANCE_S) return ABANDON_CLIPS.look;
    return null;
}
