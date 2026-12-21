/**
 * HOTSPOT-STAGING (owner 2026-12-21: "yes build the hotspot staging and animation clips"): three shared clips every rig can
 * play, made from moves every rig already has (its gait, its idle, its rest, its head look), and the drink. **Scene only**:
 * the camera chose a pair at a hotspot; nothing here writes anything or reaches the engine, and each animal is let go where
 * it stands when its beat ends (it then walks back to its day, as after an order's bunch).
 *
 *   approach_face  the two come up to each other (the first a seeded moment before the second, each at a walk) and stop
 *                  face to face, a body's length apart; a short sniff (head down and forward), heads up, a look, then they
 *                  relax. Only for two that neither eats.
 *   rest_side      they walk to two places side by side, a little apart, both facing the same way (out over the water at a
 *                  waterhole), and lie down (the rig's rest: `lie`, `bask`, `rest_one_leg` or `sleep`, the recipes' rule);
 *                  now and then one turns its head to the other. Friends.
 *   facing_hold    a stand-off: they turn square to each other and hold, low and still, eyes fixed, weight shifting a
 *                  little; two that do not hunt each other first close to a stand-off distance (never a step toward a
 *                  hunter). Rivals, and a hunter with its prey.
 *   drink          the drink (graze stands in, head down): it steps to the water's edge in front of it and drinks.
 *
 * Deterministic: pure functions of their inputs and a key (the hotspot, the pair), seeded by FNV-1a (`beatUnit`). The
 * poses are `order-beats.ts`'s (`BeatPose`): where it stands, its heading, its pitch, moving or not, its head's look.
 */

import {beatUnit, walkPace, type BeatHead, type BeatPose} from "@/ark-scene/order-beats";

export type HotspotBeatKind = "approach_face" | "rest_side" | "facing_hold" | "drink";

/** Each beat's length (s), its walk in included; its last `RELAX_S` it relaxes. */
export const HOTSPOT_BEAT_S: Readonly<Record<HotspotBeatKind, number>> = {approach_face: 14, rest_side: 24, facing_hold: 12, drink: 12};
export const RELAX_S = 2.5;
/** Two farther apart than this are not staged (m): from that far they would not come together for a moment's look. */
export const STAGE_MAX_APART_M = 24;
/** The longest any of them walks (m): a few steps at a hotspot, never a journey. */
export const STAGE_MAX_WALK_M = 12;
/** The drink: it is staged only within this of the water's edge (m). */
export const DRINK_REACH_M = 10;
/** The longest it walks at its own pace (s): a small animal covers a few of its lengths, never a sprint across the bank. */
export const STAGE_WALK_MOST_S = 6;

/** How far it may walk in a beat (m): its walking pace for `STAGE_WALK_MOST_S`, at most `STAGE_MAX_WALK_M`. */
export function walkReach(length: number): number {
    return Math.min(STAGE_MAX_WALK_M, walkPace(length) * STAGE_WALK_MOST_S);
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const headingTo = (from: {x: number; z: number}, to: {x: number; z: number}, or: number) => (Math.hypot(to.x - from.x, to.z - from.z) > 1e-3 ? Math.atan2(to.x - from.x, to.z - from.z) : or);

export type StageBody = {id: string; x: number; z: number; yaw: number; length: number};

export type HotspotMember = {
    id: string;
    beat: HotspotBeatKind;
    from: {x: number; z: number; yaw: number};
    to: {x: number; z: number};
    /** Its heading once there: at the other, or the way the two rest, or at the water. */
    faceYaw: number;
    /** Its partner's place once there (its head turns to it), or null (the drink). */
    other: {x: number; z: number} | null;
    /** Neither walks (the ground between them is not land, or the place to rest is not): they only turn and look. */
    still?: boolean;
    /** When this page began the beat (s from its start), when it starts to move (s), its walk (s). */
    startS: number;
    delayS: number;
    moveS: number;
    /** Its look's seeded phase. */
    phase: number;
    /** The first of the two (it moves first, sniffs first). */
    lead: boolean;
};

/** Its walk (s) for a distance: its own walking pace, at least a second and a half, at most eight. */
function walkS(d: number, length: number): number {
    return d < 0.05 ? 0 : clamp(d / walkPace(length), 1.5, 8);
}

/** A point `d` m from `p` toward `q`, never past it, and no more than `STAGE_MAX_WALK_M`. */
function toward(p: {x: number; z: number}, q: {x: number; z: number}, d: number): {x: number; z: number} {
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const k = len > 1e-6 ? Math.min(d, len, STAGE_MAX_WALK_M) / len : 0;
    return {x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k};
}

export type PairStageOptions = {
    /** Either eats the other's kind: no step toward the other (the hold only). */
    eats?: boolean;
    /** Where the water is (a waterhole): the two rest facing out over it. */
    water?: {x: number; z: number} | null;
    /** How far into the beat this page came to it (s). */
    startS?: number;
    /** Neither walks (two kinds that do not know each other: a look, not a greeting). */
    still?: boolean;
    /** Land the scene stands animals on (the atlas's medium 0). Given, every walk and every place must be on it: else they
     *  only turn and look at each other where they stand (two on either bank of a river never meet in the water). */
    land?: (x: number, z: number) => boolean;
};

/** Every half metre of the way from `p` to `q` on land (`q` included). */
export function landPath(p: {x: number; z: number}, q: {x: number; z: number}, land: (x: number, z: number) => boolean): boolean {
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    for (let s = 0.5; s < d; s += 0.5) if (!land(p.x + ((q.x - p.x) * s) / d, p.z + ((q.z - p.z) * s) / d)) return false;
    return land(q.x, q.z);
}

/**
 * The pair's beat: where each goes and faces. Null when they are too far apart to stage (`STAGE_MAX_APART_M`), or the beat
 * asks for a walk toward a hunter. Who leads is seeded by the key (the same for every viewer).
 */
export function pairPlan(asked: Exclude<HotspotBeatKind, "drink">, p: StageBody, q: StageBody, key: string, o: PairStageOptions = {}): HotspotMember[] | null {
    let beat = asked;
    const apart = Math.hypot(q.x - p.x, q.z - p.z);
    if (!(apart <= STAGE_MAX_APART_M)) return null;
    if (o.eats && beat !== "facing_hold") return null;
    const [a, b] = beatUnit(`lead|${key}`) < 0.5 ? [p, q] : [q, p];
    const startS = Math.max(0, o.startS ?? 0);
    const reach = (a.length + b.length) / 2;
    const mid = {x: (a.x + b.x) / 2, z: (a.z + b.z) / 2};
    const line = headingTo(a, b, a.yaw);
    let ta: {x: number; z: number};
    let tb: {x: number; z: number};
    let fa: number;
    let fb: number;
    /** A gap they cannot close at a walk. */
    let tooFar = false;
    if (beat === "rest_side") {
        // (Side by side: across the way they will face, shoulder to shoulder with a little room; facing out over the water at
        // a waterhole, else the way the pair's line turns a quarter.)
        const face = o.water ? wrap(headingTo(o.water, mid, line) + Math.PI) : wrap(line + (beatUnit(`side|${key}`) < 0.5 ? 1 : -1) * (Math.PI / 2));
        const gap = Math.max(a.length, b.length) * 0.35 + reach * 0.5;
        const across = face + Math.PI / 2;
        const sa = {x: mid.x + Math.sin(across) * gap, z: mid.z + Math.cos(across) * gap};
        const sb = {x: mid.x - Math.sin(across) * gap, z: mid.z - Math.cos(across) * gap};
        // (Each to the nearer of the two places.)
        const straight = Math.hypot(sa.x - a.x, sa.z - a.z) + Math.hypot(sb.x - b.x, sb.z - b.z);
        const crossed = Math.hypot(sb.x - a.x, sb.z - a.z) + Math.hypot(sa.x - b.x, sa.z - b.z);
        [ta, tb] = straight <= crossed ? [sa, sb] : [sb, sa];
        fa = face;
        fb = face;
    } else {
        // (Face to face: a body's length apart to greet (heads meet for the sniff), about two in a stand-off. In a hunter's
        // stand-off nobody steps toward the other: they turn where they are.)
        const keep = beat === "approach_face" ? reach * 1.15 + 0.2 : reach * 2.2 + 0.5;
        const close = o.eats || o.still ? 0 : Math.max(0, apart - keep);
        // (The lead covers more of the gap; the other a little, to meet it; each within its own walk. A gap they cannot close
        // at a walk: they stay and look.)
        const ra = walkReach(a.length);
        const rb = walkReach(b.length);
        const fits = close <= ra + rb;
        tooFar = !fits;
        const goA = fits ? Math.min(ra, Math.max(close * 0.65, close - rb)) : 0;
        ta = toward(a, b, goA);
        tb = toward(b, a, fits ? close - goA : 0);
        fa = headingTo(ta, tb, a.yaw);
        fb = headingTo(tb, ta, b.yaw);
    }
    // (Off land, or across water: they stay where they are and turn to each other; friends that cannot rest together greet
    // from where they stand.)
    let still = Boolean(o.still && !o.eats) || tooFar;
    const restTooFar = beat === "rest_side" && (Math.hypot(ta.x - a.x, ta.z - a.z) > walkReach(a.length) || Math.hypot(tb.x - b.x, tb.z - b.z) > walkReach(b.length));
    if (restTooFar || (o.land && (!landPath(a, ta, o.land) || !landPath(b, tb, o.land))) || (still && beat === "rest_side")) {
        still = true;
        ta = {x: a.x, z: a.z};
        tb = {x: b.x, z: b.z};
        fa = headingTo(a, b, a.yaw);
        fb = headingTo(b, a, b.yaw);
        if (beat === "rest_side") beat = "approach_face";
    }
    const da = Math.hypot(ta.x - a.x, ta.z - a.z);
    const db = Math.hypot(tb.x - b.x, tb.z - b.z);
    const lag = 0.6 + beatUnit(`lag|${key}`) * 0.8;
    const make = (m: StageBody, to: {x: number; z: number}, face: number, other: {x: number; z: number}, d: number, lead: boolean): HotspotMember => ({
        id: m.id,
        beat,
        from: {x: m.x, z: m.z, yaw: m.yaw},
        to,
        faceYaw: wrap(face),
        other,
        startS,
        delayS: startS > 0 ? 0 : (lead ? 0.3 : lag) + beatUnit(`go|${key}|${m.id}`) * 0.3,
        moveS: walkS(d, m.length),
        phase: beatUnit(`look|${key}|${m.id}`) * 2 * Math.PI,
        lead,
        ...(still ? {still} : {})
    });
    return [make(a, ta, fa, tb, da, true), make(b, tb, fb, ta, db, false)];
}

/**
 * The drink: it steps to the water's edge in front of it (`edge`: the shore point nearest it, the scene's) and faces the
 * water (`water`). Null when it is farther than `DRINK_REACH_M` from the edge.
 */
export function drinkPlan(m: StageBody, edge: {x: number; z: number}, water: {x: number; z: number}, key: string, startS = 0, land?: (x: number, z: number) => boolean): HotspotMember | null {
    const d = Math.hypot(edge.x - m.x, edge.z - m.z);
    if (!(d <= Math.min(DRINK_REACH_M, walkReach(m.length) + m.length * 0.3))) return null;
    const to = toward(m, edge, Math.max(0, d - m.length * 0.3));
    if (land && !landPath(m, to, land)) return null;
    return {
        id: m.id,
        beat: "drink",
        from: {x: m.x, z: m.z, yaw: m.yaw},
        to,
        faceYaw: wrap(headingTo(to, water, m.yaw)),
        other: null,
        startS: Math.max(0, startS),
        delayS: startS > 0 ? 0 : beatUnit(`drink|${key}|${m.id}`) * 1.5,
        moveS: walkS(Math.hypot(to.x - m.x, to.z - m.z), m.length),
        phase: beatUnit(`look|${key}|${m.id}`) * 2 * Math.PI,
        lead: false
    };
}

/** Seconds into the hold (after its walk and the turn), or negative while it is still on its way. */
const holdT = (m: HotspotMember, t: number) => t - m.startS - m.delayS - m.moveS;

/**
 * Its pose `t` seconds into the beat: it waits its seeded moment, walks there (turning to the way it goes over its first
 * second and to its facing over its last), then holds its beat's attitude; its last `RELAX_S` it relaxes. `done` from the
 * beat's length on (then it is let go there).
 */
export function hotspotPose(m: HotspotMember, t: number): BeatPose {
    const total = HOTSPOT_BEAT_S[m.beat];
    const go = m.startS + m.delayS;
    const k = m.moveS > 0 ? (t - go) / m.moveS : t >= go ? 1 : 0;
    const e = ease(k);
    const x = m.from.x + (m.to.x - m.from.x) * e;
    const z = m.from.z + (m.to.z - m.from.z) * e;
    const d = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
    const travel = d > 0.05 ? Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z) : m.from.yaw;
    const into = d > 0.05 ? ease((t - go) / 1) : 0;
    // (Turning to its facing: over its last second in, or over a second and a half where it does not walk.)
    const turn = d > 0.05 ? ease((t - go - m.moveS + 1) / 1) : ease((t - go) / 1.5);
    const walkingYaw = wrap(m.from.yaw + wrap(travel - m.from.yaw) * into);
    let yaw = wrap(walkingYaw + wrap(m.faceYaw - walkingYaw) * turn);
    const h = holdT(m, t);
    const relax = ease((t - (total - RELAX_S)) / RELAX_S);
    let head: BeatHead | null = null;
    let pitch = 0;
    if (h > 0) {
        const on = ease(h / 0.8) * (1 - relax);
        switch (m.beat) {
            case "approach_face": {
                // (The sniff: the lead's head down and forward for a moment, the other's a beat later; then heads up, a look.)
                const at = m.lead ? 0.4 : 1.3;
                const sniff = m.still ? 0 : ease((h - at) / 0.5) * (1 - ease((h - at - 1.6) / 0.6));
                const look = Math.sin(h * 0.7 + m.phase) * 0.12;
                head = {yaw: look * (1 - sniff), pitch: -0.35 * sniff + 0.08 * (1 - sniff), weight: on};
                break;
            }
            case "rest_side": {
                // (Now and then a turn of the head to the other: toward its side, held a few seconds.)
                const toOther = m.other ? wrap(headingTo(m.to, m.other, yaw) - yaw) : 0;
                const glance = Math.max(0, Math.sin(h * 0.33 + m.phase)) ** 3;
                head = {yaw: clamp(toOther, -1.1, 1.1) * glance, pitch: -0.05, weight: on};
                break;
            }
            case "facing_hold": {
                // (Low and still, eyes fixed on the other; the weight shifting a little side to side.)
                head = {yaw: 0, pitch: -0.12, weight: on};
                pitch = 0.05 * on;
                yaw = wrap(yaw + Math.sin(h * 0.9 + m.phase) * 0.04 * on);
                break;
            }
            case "drink": {
                head = {yaw: 0, pitch: -0.2, weight: on * 0.5};
                break;
            }
        }
    } else if (m.beat === "facing_hold" && m.other && t - m.startS >= 0) {
        // (On its way into a stand-off its eyes are already on the other.)
        head = {yaw: clamp(wrap(headingTo({x, z}, m.other, yaw) - yaw), -1, 1), pitch: 0, weight: 0.8};
    }
    const moving = k > 0 && k < 1 && d > 0.05;
    return {x, z, yaw, pitch, moving, done: t >= total, head};
}

/**
 * What its rig plays `t` seconds into the beat (the first of the list its rig has, by name or by the recipes' rule): its
 * gait while it walks (null), then its idle (a greeting, a stand-off), its rest (lying side by side) or its graze (the
 * drink); its idle as it relaxes; null once done.
 */
export function hotspotClips(m: HotspotMember, t: number): readonly string[] | null {
    const total = HOTSPOT_BEAT_S[m.beat];
    if (t >= total) return null;
    const h = holdT(m, t);
    if (h < 0) return t - m.startS - m.delayS < 0 ? ["idle"] : null;
    if (t >= total - RELAX_S) return ["idle"];
    switch (m.beat) {
        case "rest_side":
            return ["rest", "idle"];
        case "drink":
            return ["eat", "peck", "idle"];
        default:
            return ["idle"];
    }
}
