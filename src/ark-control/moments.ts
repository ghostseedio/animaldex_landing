/**
 * Resume14 item 5c (the owner, 2026-12-04: "if under player control, it should be automatic when animal needs to poop or
 * pee it blocks control for a moment"): a steered animal's dung, urine and marking moments come on the same schedule as
 * a wild one's (`ark-scene/dung.ts` bodyMoments: its id and the shared clock), and when one comes control is held for it:
 * the stick is ignored for the moment's own time (`momentSeconds`), the HUD says so, then control returns.
 *
 * Never mid-hunt, mid-flight, in the water or on a climb: a moment that comes then waits (up to `MOMENT_WAIT_S`) until the
 * animal is on the ground and calm (`calmForMoment`), and lapses if it never is. The page decides when (its own mover
 * knows its state the moment it changes) and says so on each pose (`protocol.ts` POSE_FLAG.MOMENT_*); the server accepts a
 * claim only for a moment really due for that animal now (`momentDue`, the same rule), holds it still for the moment's
 * time (`validate.ts`: moving then is refused as `held`), and tells the watchers (ENTITY_FLAG.MOMENT_*), who show the same
 * stance and the same mark. Pure.
 */

import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {bodyMoments, dungDiet, momentPose, momentSeconds, sexOf, type BodyMoment, type MomentKind} from "@/ark-scene/dung";
import {bodyClassOf} from "@/ark-control/species";
import {ARK_DAY_MS} from "@/lib/ark-clock";

/** A moment that comes while it is busy waits this long (s) for it to be calm, then lapses. */
export const MOMENT_WAIT_S = 90;
/**
 * SURFACES resume15 (the first-visit funnel): none in a steer's first seconds (s): the player has just taken it. A moment
 * waiting when steering began (it came in the last `MOMENT_WAIT_S`, and a still animal is calm) held a newcomer's first
 * steer still for 8 s. Practice and live alike; the server only checks claims, so it is the clients' to hold back.
 */
export const MOMENT_START_GRACE_S = 20;
/** The server's slack on a claim's time (s): the page's clock is the server's, a round trip behind or ahead. */
export const MOMENT_CLAIM_SLACK_S = 2;
/** Moving at no more than its walk's this share is calm enough (a walk slows to a stop; a run or a sprint waits). */
export const CALM_SPEED_SHARE = 1.05;

/** Who has these moments when steered: a land mammal big enough to see (the wild rule, `leavesDung`), by its map class. */
export function hasMoments(slug: string, length: number): boolean {
    return bodyClassOf(slug) === "m" && length >= 0.25 && behaviourProfile(slug).move !== "swim";
}

/** The moments of its day still waiting at `epochS`, oldest first (a steered one's sex: the coin by its id, the same on the server). */
export function momentsWaiting(id: string, slug: string, epochS: number): BodyMoment[] {
    const diet = dungDiet(behaviourProfile(slug).diet);
    return bodyMoments(id, slug, diet, null, epochS, ARK_DAY_MS / 1000, MOMENT_WAIT_S).sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

/** Its next moment to take at `epochS`: the oldest still waiting that came after the last it took (`takenAt`), or null. */
export function nextMoment(id: string, slug: string, length: number, epochS: number, takenAt: number): (BodyMoment & {seconds: number}) | null {
    if (!hasMoments(slug, length)) return null;
    const next = momentsWaiting(id, slug, epochS).find((m) => m.at > takenAt);
    return next ? {...next, seconds: momentSeconds(next.kind, length)} : null;
}

/**
 * Whether a claimed moment of this kind is really due for it at `epochS` (the server's check): one of its kind came in
 * the last `MOMENT_WAIT_S` (with the clocks' slack) and was not the last it took. Its key, time and length, or null.
 */
export function momentDue(id: string, slug: string, length: number, kind: MomentKind, epochS: number, takenAt: number): (BodyMoment & {seconds: number}) | null {
    if (!hasMoments(slug, length)) return null;
    const list = momentsWaiting(id, slug, epochS + MOMENT_CLAIM_SLACK_S);
    const hit = list.find((m) => m.kind === kind && m.at > takenAt && m.at <= epochS + MOMENT_CLAIM_SLACK_S && epochS - m.at <= MOMENT_WAIT_S + MOMENT_CLAIM_SLACK_S);
    return hit ? {...hit, seconds: momentSeconds(kind, length)} : null;
}

/** On the ground, not leaping, no faster than a walk, and not hunting, hunted or in an act: a moment may begin. */
export function calmForMoment(s: {mode: string; leaping?: boolean; speed: number; clip: string}, walk: number, busy: boolean): boolean {
    return !busy && s.mode === "ground" && !s.leaping && s.clip !== "leap" && s.clip !== "strike" && s.speed <= walk * CALM_SPEED_SHARE + 0.05;
}

/** The pose flags' two bits for a moment (`protocol.ts` POSE_FLAG / ENTITY_FLAG): dung, urine, a mark (both). */
export function momentBits(kind: MomentKind | null): {dung: boolean; urine: boolean} {
    return {dung: kind === "dung" || kind === "mark", urine: kind === "urine" || kind === "mark"};
}

/** The kind the two bits say, or null. */
export function momentOfBits(dung: boolean, urine: boolean): MomentKind | null {
    return dung && urine ? "mark" : dung ? "dung" : urine ? "urine" : null;
}

/**
 * A steered animal's stance `s` seconds into its moment (`seconds` long), live and practice alike: dung a squat (a grazer
 * barely, the rest more), urine and marks by `dung.ts` momentPose (a male canid's leg lifted, a cat's spray, a grazer's
 * stretch), eased in and out over 0.6 s. Its body's pitch and roll to add (rad); null outside its moment.
 */
export function heldStance(kind: MomentKind, s: number, seconds: number, slug: string, id: string, length: number): {pitch: number; roll: number} | null {
    if (s < 0 || s >= seconds) return null;
    const diet = dungDiet(behaviourProfile(slug).diet);
    const k = Math.max(0, Math.min(s / 0.6, 1, (seconds - s) / 0.6));
    if (kind === "dung") return {pitch: (diet === "plants" ? -0.03 : -0.16) * k, roll: 0};
    const pose = momentPose(kind, {x: 0, z: 0}, 0, 0, diet, length, slug, sexOf(id, null), Math.min(s, momentSeconds(kind, length) - 1e-3));
    return pose ? {pitch: pose.pitch * k, roll: pose.roll * k} : null;
}
