// Trust per (user × animal) and the boy who cried wolf (DESIGN §5). Chat-side only: never reaches the engine.
//   judge:  a followed harmless order +0.02 (at most +0.06 per Ark day); a harmful order refused for danger −0.05.
//   claim:  a danger warning verified at settle: true +0.10 (+0.04 when it named the right predator);
//           false −0.15 × (1 + 0.5·min(streak, 4)), streak = false alarms in a row INCLUDING this one (the 3rd costs 0.375).
//   wits:   a LIE costs more to a clever animal (it catches on sooner) and less to a dull one: every false-claim loss (verified
//           false alarm, impossible claim) × k = clamp(1 + 2.4·(I − 0.32), 0.4, 1.6), I = intelligence / 100 (lane orders-prelive,
//           audit B item 2, coordinator decision 12-18). 0.32 is the median intelligence, so an average animal keeps the approved
//           numbers exactly (0.6 → 0.375 → 0.075 → 0; impossible claims 0.6 → 0.525 → 0.4125 …); an orangutan (I 0.94, k 1.6)
//           stops believing after the 1st lie, a snail (k 0.4) after the 3rd. Gains, harm, thresholds and drift are unchanged.
//           The database keeps k on the trust row (`loss_scale`) so the settle's verified false alarm uses the same k.
//           "Eventually" (coordinator tuning 12-18): a FIRST false claim (no false alarm before it in a row) never takes trust from
//           at or above the belief threshold to below it unless the animal is SHARP (I ≥ 0.70, it sees through it at once): the floor
//           is 0.35. So a plains zebra (I 0.42, k 1.24) believes a liar once more (0.6 → 0.35 → 0, stops after 2), an orangutan
//           (I 0.94) stops after 1, I 0.05 after 3, and the average animal's numbers are untouched (0.375 is above the floor).
//           The database keeps the flag on the row too (`sharp`).
//   belief: it believes a warning when T ≥ 0.35 (a sentinel kind 0.3) or it senses the danger itself.
//   come / follow: below 0.2 it refuses most.
//   drift:  toward 0.5 by 0.02 per real day with no orders (forgiveness), never past 0.5.
// Pure.

import type { TrustBand, TrustReason, TrustState, TrustUpdate } from "./types";

export const TRUST_DEFAULT = 0.6;
export const FOLLOWED_GAIN = 0.02;
export const FOLLOWED_DAY_CAP = 0.06;
export const HARMFUL_LOSS = 0.05;
export const TRUE_ALARM_GAIN = 0.1;
export const RIGHT_PREDATOR_GAIN = 0.04;
export const FALSE_ALARM_LOSS = 0.15;
export const FALSE_STREAK_STEP = 0.5;
export const FALSE_STREAK_CAP = 4;
/** An impossible danger claim costs half of FALSE_ALARM_LOSS's base (coordinator decision 12-18). */
export const IMPOSSIBLE_CLAIM_LOSS = 0.075;
export const BELIEVE_AT = 0.35;
export const BELIEVE_AT_SENTINEL = 0.3;
export const COME_REFUSE_BELOW = 0.2;
export const DRIFT_PER_DAY = 0.02;
export const DRIFT_TO = 0.5;
/** Wits (lossScale): the median intelligence (the stat is compressed: mean 31.5, p90 48), the slope and the clamp. */
export const WITS_MEDIAN_I = 0.32;
export const WITS_SLOPE = 2.4;
export const WITS_MIN = 0.4;
export const WITS_MAX = 1.6;
/** Sharp (sees through a lie at once): intelligence ≥ 0.70; anyone else keeps believing after a first lie (floor BELIEVE_AT). */
export const SHARP_I = 0.7;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const r4 = (v: number) => Math.round(v * 10000) / 10000;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * How hard a lie hits this animal's belief: k = clamp(1 + 2.4·(I − 0.32), 0.4, 1.6), I = intelligence / 100, to 3 decimals (the
 * database column `animal_order_trust.loss_scale` is numeric(4,3), so the chat and the settle use the very same number).
 */
export function lossScale(intelligence01: number): number {
  const I = Number.isFinite(intelligence01) ? clamp01(intelligence01) : WITS_MEDIAN_I;
  return r3(Math.min(WITS_MAX, Math.max(WITS_MIN, 1 + WITS_SLOPE * (I - WITS_MEDIAN_I))));
}

/** Is it sharp (I ≥ 0.70: a first lie may take it straight past the belief threshold)? */
export function isSharp(intelligence01: number): boolean {
  return Number.isFinite(intelligence01) && intelligence01 >= SHARP_I;
}

/**
 * The first-lie floor: a false claim with no false alarm before it in a row never takes a not-sharp animal from at or above
 * BELIEVE_AT to below it (it stops at BELIEVE_AT). Already below, or a later lie, or sharp: no floor.
 */
function floorFirstLie(T: number, t: number, streakBefore: number, sharp: boolean): number {
  return !sharp && streakBefore === 0 && T >= BELIEVE_AT ? Math.max(t, BELIEVE_AT) : t;
}

/** A valid k (anything else counts as an average animal, 1). */
const scaleOf = (k: number | undefined) => (typeof k === "number" && Number.isFinite(k) ? Math.min(WITS_MAX, Math.max(WITS_MIN, k)) : 1);

/** A fresh row's state. */
export function newTrust(): TrustState {
  return { trust: TRUST_DEFAULT, false_alarms: 0, true_alarms: 0, harmful: 0, false_streak: 0, gained_today: 0 };
}

/** Its band (words and behaviour only; never a number in the UI, D3). */
export function trustBand(t: number): TrustBand {
  if (t >= 0.7) return "trusting";
  if (t >= BELIEVE_AT) return "normal";
  if (t >= COME_REFUSE_BELOW) return "wary";
  return "distrust";
}

/** Does it believe a warning? */
export function believes(t: number, sensed: boolean, sentinel = false): boolean {
  return sensed || t >= (sentinel ? BELIEVE_AT_SENTINEL : BELIEVE_AT);
}

/** The judge-time trust update (judge.ts): followed harmless (capped per Ark day) and harmful refused. */
export function trustAfterJudge(
  trust: TrustState,
  day: number,
  o: {
    followedHarmless: boolean;
    harmfulRefused: boolean;
    claim?: TrustUpdate["pending_claim"];
    impossibleClaim?: boolean;
    lossScale?: number;
    sharp?: boolean;
  },
): TrustUpdate {
  const T = clamp01(trust.trust);
  if (o.impossibleClaim) {
    // (lane will-data) a warning about a danger that cannot exist for this animal counts against the user NOW: nothing will settle
    // it (a refused order never reaches the engine), and it is not merely unverified. Half a verified false alarm (× its wits k).
    const c = trustAfterImpossibleClaim(trust, o.lossScale, o.sharp);
    const out: TrustUpdate = {
      delta: c.delta,
      next: c.next.trust,
      reasons: [c.reason],
      harmful_inc: 0,
      gained_today: r4(trust.gained_on === day ? trust.gained_today : 0),
      false_claim: true,
    };
    if (o.claim) out.pending_claim = o.claim;
    if (o.lossScale !== undefined) out.loss_scale = scaleOf(o.lossScale);
    if (o.sharp !== undefined) out.sharp = o.sharp;
    return out;
  }
  const gainedBefore = trust.gained_on === day ? trust.gained_today : 0;
  let delta = 0;
  const reasons: TrustReason[] = [];
  let gained = gainedBefore;
  let harmful_inc = 0;
  if (o.harmfulRefused) {
    delta -= HARMFUL_LOSS;
    harmful_inc = 1;
    reasons.push("harmful_refused");
  } else if (o.followedHarmless) {
    const g = Math.max(0, Math.min(FOLLOWED_GAIN, FOLLOWED_DAY_CAP - gainedBefore));
    if (g > 0) {
      delta += g;
      gained = gainedBefore + g;
      reasons.push("followed_harmless");
    }
  }
  const next = r4(clamp01(T + delta));
  const out: TrustUpdate = { delta: r4(next - T), next, reasons, harmful_inc, gained_today: r4(gained) };
  if (o.claim) out.pending_claim = o.claim;
  if (o.lossScale !== undefined) out.loss_scale = scaleOf(o.lossScale);
  if (o.sharp !== undefined) out.sharp = o.sharp;
  return out;
}

/** Applies a judge-time update to the row (the chat writes it back). */
export function applyTrust(trust: TrustState, u: TrustUpdate, day: number): TrustState {
  const out = { ...trust, trust: u.next, harmful: trust.harmful + u.harmful_inc, gained_today: u.gained_today, gained_on: day };
  if (u.false_claim) {
    out.false_alarms = trust.false_alarms + 1;
    out.false_streak = trust.false_streak + 1;
  }
  return out;
}

/**
 * A danger claim verified at settle: `claimTrue` = a hunter of it (or the named predator) was in its zone that Ark hour;
 * `namedRight` = the user named the predator that was there; `lossScale` = its wits k (lossScale; 1 = an average animal): a
 * false alarm costs 0.15 × (1 + 0.5·min(streak, 4)) × k; `sharp` = I ≥ 0.70 (isSharp): without it a FIRST false alarm stops at
 * the belief threshold (floorFirstLie). Returns the new row and the change. (The database applies the same arithmetic at settle,
 * apply_animal_order_trust_v1 `alarm`, with the k and the flag stored on the row.)
 */
export function trustAfterClaim(
  trust: TrustState,
  claimTrue: boolean,
  namedRight = false,
  lossScale = 1,
  sharp = false,
): { next: TrustState; delta: number; reason: TrustReason } {
  const T = clamp01(trust.trust);
  if (claimTrue) {
    const t = r4(clamp01(T + TRUE_ALARM_GAIN + (namedRight ? RIGHT_PREDATOR_GAIN : 0)));
    return {
      next: { ...trust, trust: t, true_alarms: trust.true_alarms + 1, false_streak: 0 },
      delta: r4(t - T),
      reason: "true_alarm",
    };
  }
  const streak = trust.false_streak + 1;
  const loss = FALSE_ALARM_LOSS * (1 + FALSE_STREAK_STEP * Math.min(streak, FALSE_STREAK_CAP)) * scaleOf(lossScale);
  const t = r4(floorFirstLie(T, clamp01(T - loss), trust.false_streak, sharp));
  return {
    next: { ...trust, trust: t, false_alarms: trust.false_alarms + 1, false_streak: streak },
    delta: r4(t - T),
    reason: "false_alarm",
  };
}

/**
 * A danger claim that is IMPOSSIBLE for this animal (judge time, `no_such_danger`): half a verified false alarm,
 * −0.075 × (1 + 0.5·min(streak, 4)) × k with `streak` = the false alarms in a row before this one and k its wits (lossScale; 1 =
 * an average animal), the first-lie floor unless `sharp` (floorFirstLie), and the same counters (one shared streak: a verified
 * false alarm after it counts one more). The caller writes it to the database as
 * `{trust: delta, false_alarms: 1, false_streak: 1, loss_scale: k, sharp}` (apply_animal_order_trust_v1 adds each exactly).
 */
export function trustAfterImpossibleClaim(trust: TrustState, lossScale = 1, sharp = false): { next: TrustState; delta: number; reason: TrustReason } {
  const T = clamp01(trust.trust);
  const loss = IMPOSSIBLE_CLAIM_LOSS * (1 + FALSE_STREAK_STEP * Math.min(trust.false_streak, FALSE_STREAK_CAP)) * scaleOf(lossScale);
  const t = r4(floorFirstLie(T, clamp01(T - loss), trust.false_streak, sharp));
  return {
    next: { ...trust, trust: t, false_alarms: trust.false_alarms + 1, false_streak: trust.false_streak + 1 },
    delta: r4(t - T),
    reason: "impossible_claim",
  };
}

/** Forgiveness: `days` real days with no orders move trust toward 0.5 by 0.02 a day, never past it. */
export function trustDrift(trust: TrustState, days: number): TrustState {
  if (!(days > 0)) return trust;
  const T = clamp01(trust.trust);
  const step = DRIFT_PER_DAY * Math.floor(days);
  const t = T < DRIFT_TO ? Math.min(DRIFT_TO, T + step) : Math.max(DRIFT_TO, T - step);
  return { ...trust, trust: r4(t) };
}
