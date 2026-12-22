// Web twin of AnimalDex supabase/functions/_shared/ark-injuries.ts (app commit 4d78c371e). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Injuries for the person (lane INJURIES, 2026-12-19): the animal's open injuries as the drawer's "Right now", the Ark focus panel and the
// cards show them, composed from the engine's own record (voyage_animal_injuries_v1, migration 20270263100000) with the words in the
// reader's language (server_strings injury.*, 20270263110000). Pure: facts in, answer out; ark-around-me calls it.
//
// Each open injury: a chip ("Leg · healing", "Eye · lasting"), a line ("Heals in about 3 real days" / "Won't fully heal"), its cause and
// the other animal's kind, and its effects (pace, vision, hunt as shares). The lifetime bar's cut: what its lasting injuries took off its
// life (injury-effects.ts lifeEndAfter on its kind's stored lifespan, the same rule naturalDeathDay uses). "Look after it": only the
// person's own card animal with an open temporary injury, once a UTC day (ark_injury_support_v1).
import { healDayOf, type Injury, type InjuryCause, type InjuryRegion, lifeEndAfter, loadOf } from "@/lib/ask-animaldex/ark-injury-effects";

/** Ark days in one real day (365 Ark days = 14 real days). */
const ARK_DAYS_PER_REAL_DAY = 365 / 14;
const REGIONS = new Set<InjuryRegion>(["leg", "wing", "fin", "tail", "eye", "face", "neck", "back", "flank", "skin"]);
const CAUSES = new Set<InjuryCause>(["hunt", "fought_back", "fight", "flood", "fire"]);

export type InjuryRow = Injury & { from: string | null; byName: string | null; bySpecies: string | null };

export type InjuryRead = {
  arkDay: number;
  own: boolean;
  canSupport: boolean;
  supportedToday: boolean;
  open: InjuryRow[];
  healed: Array<{ region: InjuryRegion; healedDay: number }>;
  words: Record<string, string>;
};

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const share = (v: unknown) => Math.min(1, Math.max(0, num(v) ?? 0));

export function parseInjuryRead(raw: unknown): InjuryRead | null {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  if (!o || o.ok !== true) return null;
  const open: InjuryRow[] = [];
  for (const r of Array.isArray(o.open) ? o.open : []) {
    const x = r && typeof r === "object" ? r as Record<string, unknown> : null;
    const k = num(x?.k), day = num(x?.day);
    const region = x?.region as InjuryRegion, cause = x?.cause as InjuryCause;
    if (!x || k === null || day === null || !REGIONS.has(region) || !CAUSES.has(cause)) continue;
    const perm = x.perm === true;
    const heal = perm ? null : num(x.heal);
    if (!perm && !(heal !== null && heal > 0)) continue;
    const fx = x.fx && typeof x.fx === "object" ? x.fx as Record<string, unknown> : {};
    open.push({
      k, day, cause, region, perm, heal, sev: share(x.sev), by: typeof x.by_species === "string" ? x.by_species : null,
      fx: { pace: share(fx.pace), vision: share(fx.vision), hunt: share(fx.hunt), life: share(fx.life) },
      care: Math.min(1.5, Math.max(0.7, num(x.care) ?? 1)),
      from: typeof x.from === "string" ? x.from : null,
      byName: typeof x.by_name === "string" && x.by_name.trim() ? x.by_name.trim() : null,
      bySpecies: typeof x.by_species === "string" ? x.by_species : null,
    });
  }
  const healed: InjuryRead["healed"] = [];
  for (const r of Array.isArray(o.healed) ? o.healed : []) {
    const x = r && typeof r === "object" ? r as Record<string, unknown> : null;
    const d = num(x?.healed_day);
    if (x && d !== null && REGIONS.has(x.region as InjuryRegion)) healed.push({ region: x.region as InjuryRegion, healedDay: d });
  }
  const words: Record<string, string> = {};
  if (o.words && typeof o.words === "object") for (const [k, v] of Object.entries(o.words as Record<string, unknown>)) if (typeof v === "string") words[k] = v;
  return {
    arkDay: num(o.ark_day) ?? 0, own: o.own === true, canSupport: o.can_support === true, supportedToday: o.supported_today === true,
    open, healed, words,
  };
}

const fill = (t: string | undefined, ...args: string[]) => typeof t === "string" ? args.reduce((s, a, i) => s.split(`{${i + 1}}`).join(a), t) : null;
const real = (arkDays: number) => Math.round((arkDays / ARK_DAYS_PER_REAL_DAY) * 10) / 10;
const band = (sev: number) => (sev < 0.3 ? "minor" : sev < 0.6 ? "serious" : "severe");

/** Its lasting injuries' cut on its life: the shortened [lo, hi] (Ark days of life) and what that took, in real days. */
export function lifeCut(lo: number, hi: number, birthArkDay: number, open: readonly Injury[]): { lo: number; hi: number; lostRealDays: number } | null {
  const perm = open.filter((i) => i.perm && i.fx.life > 0);
  if (!perm.length) return null;
  const toAge = (i: Injury) => i.day - birthArkDay;
  const lo2 = lifeEndAfter(lo, perm, toAge), hi2 = lifeEndAfter(hi, perm, toAge);
  const lost = (lo + hi) / 2 - (lo2 + hi2) / 2;
  return lost > 0 ? { lo: lo2, hi: hi2, lostRealDays: real(lost) } : null;
}

/** The `injuries` block of ark-around-me (null: nothing open and nothing healed lately). */
/** (CHAT-ARK-MEMORY: `care`, voyage_animal_injury_care_v1, adds the care lines to the person's own support block; absent or a failed read
 *  (null, e.g. before 20270274100000), it is as before: no counts are guessed.) */
export function injuriesOut(read: InjuryRead, locale: string, lifeLostRealDays: number | null, care?: InjuryCareRead | null): Record<string, unknown> | null {
  if (!read.open.length && !read.healed.length) return null;
  const w = read.words;
  const num1 = (x: number) => {
    try {
      return new Intl.NumberFormat(locale, { maximumFractionDigits: x < 10 ? 1 : 0 }).format(x);
    } catch {
      return String(x);
    }
  };
  const t = read.arkDay;
  const list = read.open.map((i) => {
    const end = healDayOf(i);
    const left = end === null ? null : Math.max(0, end - t);
    const leftReal = left === null ? null : real(left);
    const region = w[`injury.region.${i.region}`] ?? i.region;
    const state = w[i.perm ? "injury.state.lasting" : "injury.state.healing"] ?? (i.perm ? "lasting" : "healing");
    return {
      region: i.region, cause: i.cause, from: i.from, perm: i.perm, band: band(i.sev),
      by_species: i.bySpecies, by_name: i.byName,
      effects: { pace: i.fx.pace, vision: i.fx.vision, hunt: i.fx.hunt, life: i.fx.life },
      heals_real_days: leftReal,
      chip: `${region} · ${state}`,
      line: i.perm ? w["injury.line.lasting"] ?? null
        : leftReal !== null && leftReal < 1.5 ? w["injury.line.heals_soon"] ?? null : fill(w["injury.line.heals"], num1(Math.max(1, Math.round(leftReal ?? 1)))),
    };
  });
  const load = loadOf(read.open, t);
  return {
    title: w["injury.title"] ?? null,
    radar_word: w["injury.radar"] ?? null,
    open: list,
    healed: read.healed.map((h) => ({ region: h.region })),
    now: { pace: load.pace, vision: load.vision, hunt: load.hunt, fear: load.fear },
    life_line: lifeLostRealDays !== null && lifeLostRealDays >= 0.1 ? fill(w["injury.life_cut"], num1(lifeLostRealDays)) : null,
    support: read.own
      ? { can: read.canSupport && !read.supportedToday, done: read.supportedToday, button: w["injury.support"] ?? null,
          done_text: w["injury.supported"] ?? null, note: w["injury.support_note"] ?? null,
          ...(care ? injuryCareLines(read, care, locale, read.supportedToday) : {}) }
      : null,
  };
}

/** The radar legend's word for a hurt mark when the focused animal has no `injuries` block of its own: any hurt dot gets it (else null). */
export function radarWordFor(read: InjuryRead | null, dots: ReadonlyArray<{ hurt?: boolean }>): string | null {
  const word = read?.words["injury.radar"];
  return word && dots.some((d) => d.hurt === true) ? word : null;
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// CHAT-ARK-MEMORY phase 2 ("Look after it" made real, 20270274100000): what a care day does, in the reader's words.

/** The most care days and rest days ark_injury_care_of counts (0.1 each, capped at 0.2 and 0.3). */
export const CARE_DAYS_MOST = 2;
export const REST_DAYS_MOST = 3;

/** Time left (Ark days) in words, as ark_injury_time_words says it: under an hour, about an hour, about N hours, about N days. */
/** `fine`: one decimal (6.5 hours, 2.5 days), for a before → after pair that would otherwise read the same. */
export function injuryTimeWords(arkDays: number, words: Record<string, string>, locale: string, fine = false): string {
  const hours = Math.max(0, arkDays) / ARK_DAYS_PER_REAL_DAY * 24;
  const n = (x: number) => {
    const v = fine ? Math.round(x * 10) / 10 : Math.round(x);
    try {
      return new Intl.NumberFormat(locale, { maximumFractionDigits: fine ? 1 : 0 }).format(v);
    } catch {
      return String(v);
    }
  };
  if (hours < 0.75) return words["injury.time.under_hour"] ?? "under an hour";
  if (hours < 1.5 && !fine) return words["injury.time.hour"] ?? "about an hour";
  if (hours < 36) return fill(words["injury.time.hours"] ?? "about {1} hours", n(hours))!;
  return fill(words["injury.time.days"] ?? "about {1} days", n(hours / 24))!;
}

/** "Heals in about 9 hours → about 5 hours": the pair in words, with one decimal when whole numbers would read the same; null when
 *  nothing changes. */
export function injuryEffectLine(before: number, after: number, words: Record<string, string>, locale: string): string | null {
  if (!(before - after > 1e-6)) return null;
  let a = injuryTimeWords(before, words, locale), b = injuryTimeWords(after, words, locale);
  if (a === b) {
    a = injuryTimeWords(before, words, locale, true);
    b = injuryTimeWords(after, words, locale, true);
  }
  return a === b ? null : fill(words["injury.care.effect"] ?? "Heals in {1} → {2}", a, b);
}

/** voyage_animal_injury_care_v1's answer: each open temporary injury's care_days and rest_days, and today's care ('tap' | 'trial'). */
export type InjuryCareRead = { open: Array<{ k: number; region: string; careDays: number; restDays: number }>; caredToday: "tap" | "trial" | null };

export function parseInjuryCareRead(raw: unknown): InjuryCareRead | null {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  if (!o || o.ok !== true) return null;
  const open: InjuryCareRead["open"] = [];
  for (const r of Array.isArray(o.open) ? o.open : []) {
    const x = r && typeof r === "object" ? r as Record<string, unknown> : null;
    const k = num(x?.k);
    if (!x || k === null || typeof x.region !== "string") continue;
    open.push({ k, region: x.region, careDays: Math.max(0, Math.floor(num(x.care_days) ?? 0)), restDays: Math.max(0, Math.floor(num(x.rest_days) ?? 0)) });
  }
  return { open, caredToday: o.cared_today === "tap" || o.cared_today === "trial" ? o.cared_today : null };
}

/** The open temporary injury that heals last (the one a care day is shown on), with its Ark days left; null when none. */
export function injuryHealingLast(read: InjuryRead): { injury: InjuryRow; left: number } | null {
  let best: { injury: InjuryRow; left: number } | null = null;
  for (const i of read.open) {
    const end = healDayOf(i);
    if (end === null) continue;
    const left = Math.max(0, end - read.arkDay);
    if (!best || left > best.left) best = { injury: i, left };
  }
  return best;
}

/** Ark days left if its care rose by `step` (one more care day: 0.1), within the engine's 1.5 cap. */
export function leftWithCare(i: InjuryRow, arkDay: number, step: number): number {
  const care = Math.min(1.5, (i.care ?? 1) + step);
  return Math.max(0, i.day + (i.heal ?? 0) / Math.max(0.7, care) - arkDay);
}

/** The care lines of the support block: before a tap the effect of one more care day ("Heals in about 9 hours → about 5 hours"), and
 *  how many care and rest days have counted. Null pieces are left out (nothing temporary open, or care days already at their cap). */
export function injuryCareLines(read: InjuryRead, care: InjuryCareRead | null, locale: string, supportedToday: boolean): Record<string, unknown> {
  const last = injuryHealingLast(read);
  if (!last) return {};
  const w = read.words;
  const counts = care?.open.find((c) => c.k === last.injury.k && c.region === last.injury.region) ?? null;
  const careDays = counts?.careDays ?? 0;
  const restDays = counts?.restDays ?? 0;
  const canStillCount = careDays < CARE_DAYS_MOST && (last.injury.care ?? 1) < 1.5;
  const after = leftWithCare(last.injury, read.arkDay, 0.1);
  const effect = !supportedToday && canStillCount ? injuryEffectLine(last.left, after, w, locale) : null;
  const n = (x: number) => {
    try {
      return new Intl.NumberFormat(locale).format(x);
    } catch {
      return String(x);
    }
  };
  return {
    effect,
    heals_now: supportedToday ? fill(w["injury.care.heals_now"] ?? "Now heals in {1}", injuryTimeWords(last.left, w, locale)) : null,
    care_line: fill(w["injury.care.days"] ?? "Cared for {1} of {2} days", n(Math.min(careDays, CARE_DAYS_MOST)), n(CARE_DAYS_MOST)),
    rest_line: fill(w["injury.care.rests"] ?? "Rested {1} of {2} times", n(Math.min(restDays, REST_DAYS_MOST)), n(REST_DAYS_MOST)),
    trial_note: w["injury.care.trial_note"] ?? null,
    cared_today: care?.caredToday ?? null,
  };
}
