// Trust per (user × animal) and the boy who cried wolf (DESIGN §5). Chat-side only: never reaches the engine.
//   judge:  a followed harmless order +0.02 (at most +0.06 per Ark day); a harmful order refused for danger −0.05.
//   claim:  a danger warning verified at settle: true +0.10 (+0.04 when it named the right predator);
//           false −0.15 × (1 + 0.5·min(streak, 4)), streak = false alarms in a row INCLUDING this one (the 3rd costs 0.375).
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

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const r4 = (v: number) => Math.round(v * 10000) / 10000;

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
  o: { followedHarmless: boolean; harmfulRefused: boolean; claim?: TrustUpdate["pending_claim"]; impossibleClaim?: boolean },
): TrustUpdate {
  const T = clamp01(trust.trust);
  if (o.impossibleClaim) {
    // (lane will-data) a warning about a danger that cannot exist for this animal counts against the user NOW: nothing will settle
    // it (a refused order never reaches the engine), and it is not merely unverified. Half a verified false alarm.
    const c = trustAfterImpossibleClaim(trust);
    const out: TrustUpdate = {
      delta: c.delta,
      next: c.next.trust,
      reasons: [c.reason],
      harmful_inc: 0,
      gained_today: r4(trust.gained_on === day ? trust.gained_today : 0),
      false_claim: true,
    };
    if (o.claim) out.pending_claim = o.claim;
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
 * `namedRight` = the user named the predator that was there. Returns the new row and the change.
 */
export function trustAfterClaim(
  trust: TrustState,
  claimTrue: boolean,
  namedRight = false,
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
  const loss = FALSE_ALARM_LOSS * (1 + FALSE_STREAK_STEP * Math.min(streak, FALSE_STREAK_CAP));
  const t = r4(clamp01(T - loss));
  return {
    next: { ...trust, trust: t, false_alarms: trust.false_alarms + 1, false_streak: streak },
    delta: r4(t - T),
    reason: "false_alarm",
  };
}

/**
 * A danger claim that is IMPOSSIBLE for this animal (judge time, `no_such_danger`): half a verified false alarm,
 * −0.075 × (1 + 0.5·min(streak, 4)) with `streak` = the false alarms in a row before this one, and the same counters (one shared
 * streak: a verified false alarm after it counts one more). The caller writes it to the database as
 * `{trust: delta, false_alarms: 1, false_streak: 1}` (apply_animal_order_trust_v1 adds each exactly).
 */
export function trustAfterImpossibleClaim(trust: TrustState): { next: TrustState; delta: number; reason: TrustReason } {
  const T = clamp01(trust.trust);
  const loss = IMPOSSIBLE_CLAIM_LOSS * (1 + FALSE_STREAK_STEP * Math.min(trust.false_streak, FALSE_STREAK_CAP));
  const t = r4(clamp01(T - loss));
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
