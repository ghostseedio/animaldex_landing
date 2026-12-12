// Ported verbatim from the apps' supabase/functions/_shared/ark-bond.ts (bond-chat lane; paths only).
// Animal Bond: the chat side (lane bond-chat, 2026-12-13; ~/AnimalDex-work/animal-bond/CONTRACT.md "Chat";
// design: audits/animal-bond-audit-2026-12-13.md §2, animal-bond-addendum-conflicts.md §3-§5).
//
// Everything here is pure (no Deno, no fetch) so the web chat ports it verbatim
// (landing src/lib/ask-animaldex/ark-bond.ts). Every Bond behaviour sits behind its own app_feature_flags switch,
// all default off; with every switch off nothing in this file is called on the turn's path, so the prompt, the
// stream and the JSON reply stay byte-identical to main (ark-bond-identity.test.ts pins it against main's hashes).
//
// What it holds:
//   1. reasons: the diary formatter turns a row's engine reason (owner_wish, own_choice, rival, …) into a fact
//      told from the reader's own side ("her human asked her to wait" vs "I turned him down, like you asked").
//   2. diary/needs: voyage_animal_diary_v1 rows in place of ark_my_history, the social and energy needs and the
//      loneliness rule, and the diary rules 1-7 (addendum §4). All of it goes in the uncached user turn only.
//
// Anonymity by construction: the parser copies only the CONTRACT's whitelisted fields, and every free-text value
// that reaches a prompt passes `safeLabel`, which refuses ids, @handles, links and "user…" strings. Another animal's
// owner is only ever "her human", "his human" or "their human".

import { arkMealAgo } from "@/lib/ask-animaldex/ark-chat-mention";
import { arkZoneName } from "@/lib/ask-animaldex/ark-kin-activity";

// ---------------------------------------------------------------------------------------------------------------------
// Switches (app_feature_flags; CONTRACT "Switches")

export const BOND_FLAG_KEYS = [
  "bond_diary",
  "bond_needs_v2",
  "bond_chat_intents",
  "bond_hunt_intent",
  "bond_guard",
  "bond_profile",
  "bond_push",
  "ark_intent_autopilot",
] as const;
export type BondFlagKey = typeof BOND_FLAG_KEYS[number];
export type BondFlags = Readonly<Record<BondFlagKey, boolean>>;

export const BOND_FLAGS_OFF: BondFlags = Object.freeze(
  Object.fromEntries(BOND_FLAG_KEYS.map((key) => [key, false])) as Record<BondFlagKey, boolean>,
);

/// app_feature_flags_v1()'s `{key: boolean}` answer as Bond switches: only `true` is on; anything else is off.
export function decodeBondFlags(raw: unknown): BondFlags {
  const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  return Object.freeze(
    Object.fromEntries(BOND_FLAG_KEYS.map((key) => [key, row[key] === true])) as Record<BondFlagKey, boolean>,
  );
}

/// Any Bond switch on at all.
export function bondAnyOn(flags: BondFlags): boolean {
  // ark_intent_autopilot is read only to offer build_nest; on its own it changes nothing in the chat.
  return BOND_FLAG_KEYS.some((key) => key !== "ark_intent_autopilot" && flags[key]);
}

/// The Bond guard runs when its own switch is on, and ALWAYS when any other Bond switch is (CONTRACT).
export function bondGuardOn(flags: BondFlags): boolean {
  return bondAnyOn(flags);
}

export type BondAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

let flagCache: { at: number; value: BondFlags } | null = null;
const FLAG_TTL_MS = 60_000;

/// The Bond switches, one read of app_feature_flags_v1() a minute per worker. All off when it cannot be read.
export async function loadBondFlags(admin: BondAdmin, nowMs = Date.now()): Promise<BondFlags> {
  if (flagCache && nowMs - flagCache.at < FLAG_TTL_MS) return flagCache.value;
  let value = BOND_FLAGS_OFF;
  try {
    const { data, error } = await admin.rpc("app_feature_flags_v1", {});
    if (!error) value = decodeBondFlags(data);
  } catch {
    value = BOND_FLAGS_OFF;
  }
  flagCache = { at: nowMs, value };
  return value;
}

/// For tests: forget the cached switches.
export function resetBondFlagCache(): void {
  flagCache = null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Safe labels: nothing that could name or point at a person ever reaches a prompt, a diary line or a chip.

const UUID_RE = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i;
const HANDLE_RE = /(^|[^\p{L}\p{N}_])@[\p{L}\p{N}_.]{2,}/u;
const LINK_RE = /https?:|www\.|\.com\b|\/\//i;
const USERISH_RE = /\b(user|username|uid|owner_id|user_id|player)[\s_:#-]*[\p{L}\p{N}_]*\d/iu;

/// A short label (a kind's name, a place) that is safe to show the model, or null. Refuses ids, @handles, links,
/// long digit runs and "user123"-like strings; keeps letters, spaces and light punctuation only.
export function safeLabel(value: unknown, max = 60): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || text.length > max) return null;
  if (UUID_RE.test(text) || HANDLE_RE.test(text) || LINK_RE.test(text) || USERISH_RE.test(text)) return null;
  if (/\d{3,}/.test(text)) return null;
  if (!/^[\p{L}\p{M}][\p{L}\p{M}\s'’().,-]*$/u.test(text)) return null;
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------
// 1. The diary rows and their reasons

/// CONTRACT "Engine": every reason an outcome may carry.
export const BOND_REASONS = [
  "owner_wish",
  "own_choice",
  "rival",
  "out_of_season",
  "has_mate",
  "not_receptive",
  "hidden",
  "fled",
  "full",
  "no_partner",
  "partner_busy",
  "partner_gone",
] as const;
export type BondReason = typeof BOND_REASONS[number];

export type BondDiaryRole = "actor" | "other";
export type BondSex = "female" | "male" | null;

/// One voyage_animal_diary_v1 row (CONTRACT "Database"), as parsed: the whitelisted fields only.
export type BondDiaryRow = {
  at: string;
  arkDay: number | null;
  role: BondDiaryRole;
  kind: string;
  outcome: string | null;
  reason: BondReason | null;
  override: boolean;
  /// The reader's own animal acted on its human's intent (optional in the read; see the amendment).
  intent: boolean;
  otherKind: string | null;
  otherSex: BondSex;
  place: string | null;
  source: "recorded" | "derived";
  /// Derived sleep: when it woke (null: still asleep). Derived place: the island label.
  until?: string | null;
  island?: string | null;
  /// The derived place row's activity (diurnal, nocturnal, crepuscular, any), for the sleep lines.
  activity?: string | null;
};

const KIND_RE = /^[a-z][a-z0-9_]{1,40}$/;
const OUTCOMES = ["accepted", "declined", "followed", "blocked_by_other", "void", "won", "lost", "escaped", "caught"] as const;

function sexOf(value: unknown): BondSex {
  const word = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (word === "female" || word === "f") return "female";
  if (word === "male" || word === "m") return "male";
  return null;
}

/// voyage_animal_diary_v1's answer, newest first. Rows that are not the documented shape are dropped; fields the
/// CONTRACT does not list (ids, names, owners) are never copied, whatever the read sends. The read's one derived
/// `place` row (bond-db 12-13: {kind:'place', place, island, area?, activity, source:'derived'}) carries no time or
/// role: it is the reader's own, as of `now`.
export function parseBondDiary(data: unknown, now?: Date): BondDiaryRow[] {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).rows)
    ? (data as Record<string, unknown>).rows as unknown[]
    : [];
  const rows: BondDiaryRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const derived = row.source === "derived";
    const at = typeof row.at === "string" && Number.isFinite(Date.parse(row.at))
      ? row.at
      : derived && now
      ? now.toISOString()
      : null;
    const kind = typeof row.kind === "string" && KIND_RE.test(row.kind) ? row.kind : null;
    const role = row.role === "actor" || row.role === "other" ? row.role : derived ? "actor" : null;
    if (!at || !kind || !role) continue;
    const day = typeof row.ark_day === "number" && Number.isFinite(row.ark_day) ? row.ark_day : null;
    const outcome = (OUTCOMES as readonly string[]).includes(row.outcome as string) ? row.outcome as string : null;
    const reason = (BOND_REASONS as readonly string[]).includes(row.reason as string) ? row.reason as BondReason : null;
    rows.push({
      at,
      arkDay: day,
      role,
      kind,
      outcome,
      reason,
      override: row.override === true,
      intent: row.intent === true,
      otherKind: safeLabel(row.other_kind),
      otherSex: sexOf(row.other_sex),
      place: safeLabel(typeof row.place === "string" ? row.place.replace(/_/g, " ") : null, 40),
      source: derived ? "derived" : "recorded",
      ...(derived && kind === "place"
        ? {
          island: safeLabel(row.island, 20),
          activity: (["diurnal", "nocturnal", "crepuscular", "any"] as const).find((a) => a === row.activity) ?? null,
        }
        : {}),
    });
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/// "her human", "his human" or "their human": the only way another animal's owner is ever named.
export function otherHuman(sex: BondSex): string {
  return sex === "female" ? "her human" : sex === "male" ? "his human" : "their human";
}

function pronoun(sex: BondSex): { subj: string; obj: string; pos: string } {
  return sex === "female"
    ? { subj: "she", obj: "her", pos: "her" }
    : sex === "male"
    ? { subj: "he", obj: "him", pos: "his" }
    : { subj: "they", obj: "them", pos: "their" };
}

/// What happened, from the reader's own side: the row's kind, turned around when the reader was the other animal.
export function bondDiaryWhat(row: Pick<BondDiaryRow, "kind" | "role" | "outcome">): string {
  const mine = row.role === "actor";
  switch (row.kind) {
    case "courting":
      return mine ? "went_courting" : "was_courted";
    case "contest":
      return mine ? "contest_for_a_partner" : "two_came_courting_me";
    case "escaped":
      return mine ? "a_hunter_came_and_i_got_away" : "hunted_but_it_got_away";
    case "joined_group":
      return mine ? "joined_a_group_of_my_kind" : "a_newcomer_joined_us";
    case "turned_away":
      return mine ? "a_group_of_my_kind_turned_me_away" : "we_kept_a_newcomer_out";
    case "intent_followed":
      return "did_what_you_asked";
    case "intent_void":
      return "could_not_do_what_you_asked_today";
    case "mate_found":
      return "found_a_partner";
    case "meal":
      return mine ? "caught_food" : "was_caught";
    case "place":
      return "where_i_live_now";
    case "slept":
      return "slept";
    default:
      return row.kind;
  }
}

/// The reason as a fact told from the reader's side (step 1 of the build order): what the model may say about WHY.
/// Null when the row has no reason. Never blames anyone; owner_wish from the reader's own human is loyalty, from the
/// other animal's human it is "her human asked her to wait".
export function bondReasonFact(row: Pick<BondDiaryRow, "kind" | "role" | "outcome" | "reason" | "otherSex" | "override">): string | null {
  const mine = row.role === "actor";
  const other = pronoun(row.otherSex);
  const human = otherHuman(row.otherSex);
  if (row.override) {
    // Rule W overrides a stance: in courting and group rows the stance holder is the OTHER animal of the row (the
    // courted female, the resident); in every other row (rest) it is the row's own animal.
    const stanceIsOthers = row.kind === "courting" || row.kind === "joined_group" || row.kind === "turned_away";
    const readerOverrode = stanceIsOthers ? !mine : mine;
    return readerOverrode ? "followed_my_own_heart_this_time" : `${other.subj}_followed_${other.pos}_own_heart_this_time`;
  }
  switch (row.reason) {
    case null:
      return null;
    case "owner_wish":
      if (row.kind === "joined_group" || row.kind === "turned_away") {
        return mine ? "the_group_kept_to_themselves_as_their_humans_wished" : "we_kept_together_like_you_asked";
      }
      if (row.kind === "courting" || row.kind === "contest") {
        return mine ? `${human.replace(" ", "_")}_asked_${other.obj}_to_wait` : "i_said_not_now_like_you_asked";
      }
      return mine ? "like_you_asked" : `as_${human.replace(" ", "_")}_wished`;
    case "own_choice":
      if (row.kind === "courting") {
        if (row.outcome === "accepted") return mine ? `${other.subj}_said_yes` : "i_said_yes";
        return mine ? `${other.subj}_was_not_interested` : "i_turned_them_down_my_own_choice";
      }
      if (row.kind === "turned_away") return mine ? "they_did_not_take_to_me" : "we_did_not_take_to_the_newcomer";
      return "own_choice";
    case "rival":
      return mine ? "a_stronger_rival_got_there_first" : "rivals_sorted_it_out_between_them";
    case "out_of_season":
      return mine ? "it_was_not_the_season" : "not_my_season";
    case "has_mate":
      return mine ? `${other.subj}_already_has_a_mate` : "i_already_have_my_mate";
    case "not_receptive":
      return mine ? `${other.subj}_was_not_ready` : "i_was_not_ready";
    case "hidden":
      return mine ? "i_stayed_hidden_like_you_asked" : "it_was_hidden_and_i_lost_its_scent";
    case "fled":
      return mine ? "i_ran_the_moment_i_sensed_it" : "it_bolted_before_i_was_close";
    case "full":
      return mine ? "there_was_no_room" : "too_crowded_for_newcomers";
    case "no_partner":
      return "found_no_partner_nearby_today";
    case "partner_busy":
      return "could_not_find_a_partner_free_today";
    case "partner_gone":
      return "the_one_i_looked_for_was_gone";
  }
}

/// The other animal, in words: "a female Gray Wolf", "a Mule Deer", or null. Never an id, a name or an owner.
export function bondOtherAnimal(row: Pick<BondDiaryRow, "otherKind" | "otherSex">): string | null {
  if (!row.otherKind) return null;
  const sex = row.otherSex ? `${row.otherSex} ` : "";
  const word = `${sex}${row.otherKind}`;
  return `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
}

const ISLAND_WORDS: Record<string, string> = { wild: "the wild island", town: "the town" };

/// The derived sleep lines: each bout of sleep in the last `windowHours` real hours, from the animal's own awake rule
/// (ark-bond-sleep.ts), scanned every 15 real minutes; bouts under 45 minutes are left out, newest first, at most 4.
export function bondSleepRows(awake: (ms: number) => boolean, now: Date, windowHours = 24): BondDiaryRow[] {
  const step = 15 * 60_000;
  const end = Math.floor(now.getTime() / step) * step;
  const bouts: Array<{ from: number; to: number | null }> = [];
  let from: number | null = null;
  for (let t = end - windowHours * 3_600_000; t <= end; t += step) {
    const asleep = !awake(t);
    if (asleep && from === null) from = t;
    if (!asleep && from !== null) {
      bouts.push({ from, to: t });
      from = null;
    }
  }
  if (from !== null) bouts.push({ from, to: null });
  return bouts
    .filter((bout) => (bout.to ?? end) - bout.from >= 45 * 60_000 || bout.to === null)
    .reverse()
    .slice(0, 4)
    .map((bout) => ({
      at: new Date(bout.from).toISOString(),
      arkDay: null,
      role: "actor" as const,
      kind: "slept",
      outcome: null,
      reason: null,
      override: false,
      intent: false,
      otherKind: null,
      otherSex: null,
      place: null,
      source: "derived" as const,
      until: bout.to === null ? null : new Date(bout.to).toISOString(),
    }));
}

/// The read's rows and the derived sleep lines, newest first.
export function bondDiaryWithSleep(rows: BondDiaryRow[], sleep: BondDiaryRow[]): BondDiaryRow[] {
  return [...rows, ...sleep].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/// The diary as prompt data, newest first: each row from the reader's side. `limit` caps it (the prompt budget).
export function bondDiaryForPrompt(rows: BondDiaryRow[], now: Date, limit = 12): Array<Record<string, unknown>> {
  return rows.slice(0, limit).map((row) => {
    const why = bondReasonFact(row);
    const withAnimal = bondOtherAnimal(row);
    const place = row.place ? arkZoneName(row.place.replace(/ /g, "_")) ?? row.place : null;
    return {
      when: arkMealAgo(row.at, now),
      what: bondDiaryWhat(row),
      ...(row.outcome ? { outcome: row.outcome } : {}),
      ...(why ? { why } : {}),
      ...(withAnimal ? { with: withAnimal } : {}),
      ...(row.role === "actor" && row.reason === "owner_wish" && withAnimal ? { the_other_side: otherHuman(row.otherSex) } : {}),
      ...(row.intent && row.role === "actor" ? { you_asked_for_this: true } : {}),
      ...(row.override ? { of_its_own_spirit: true } : {}),
      ...(place ? { where: place } : {}),
      ...(row.kind === "place" && row.island ? { island: ISLAND_WORDS[row.island] ?? row.island } : {}),
      ...(row.kind === "slept" ? (row.until ? { woke: arkMealAgo(row.until, now) } : { still_asleep: true }) : {}),
      ...(row.source === "derived" ? { from: "the_ark_clock" } : {}),
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// 2a. Needs v2 (behind bond_needs_v2): social and energy, derived by the read, never stored meters

export type BondSocial = "with_kin" | "kin_near" | "alone_of_kind";
export type BondEnergy = "fresh" | "tired" | "spent";
export type BondNeeds2 = { social: BondSocial | null; energy: BondEnergy | null };

/// What the Bond reads add to voyage_chat_self_facts (v2, or v1 plus a `needs2` key; CONTRACT "Self facts"), and the
/// kind traits the intent chips need (see the bond-chat amendment): all optional, all null when absent.
export type BondSelfExtras = {
  needs2: BondNeeds2 | null;
  traits: { predator: boolean | null; breedsInPairs: boolean | null; sociality: string | null; nests?: boolean | null };
};

const pickOf = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
  allowed.find((item) => item === value) ?? null;
const objOf = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const boolOf = (value: unknown): boolean | null => typeof value === "boolean" ? value : null;

/// The Bond parts of a self-facts answer, or null when it carries none (then the facts parse exactly as on main).
export function parseBondSelfExtras(raw: unknown): BondSelfExtras | null {
  const row = objOf(raw);
  if (!row) return null;
  const state = objOf(row.state);
  const needsRaw = objOf(row.needs2) ?? objOf(state?.needs2) ?? objOf(row.needs);
  const social = pickOf(needsRaw?.social, ["with_kin", "kin_near", "alone_of_kind"] as const);
  const energy = pickOf(needsRaw?.energy, ["fresh", "tired", "spent"] as const);
  const traitsRaw = objOf(row.bond_traits) ?? objOf(row.traits);
  const traits = {
    predator: boolOf(traitsRaw?.predator),
    breedsInPairs: boolOf(traitsRaw?.breeds_in_pairs),
    sociality: typeof traitsRaw?.sociality === "string" && /^[a-z_]{2,20}$/.test(traitsRaw.sociality) ? traitsRaw.sociality : null,
    nests: boolOf(traitsRaw?.nests),
  };
  const needs2 = social || energy ? { social, energy } : null;
  if (!needs2 && traits.predator === null && traits.breedsInPairs === null && traits.sociality === null && traits.nests === null) return null;
  return { needs2, traits };
}

/// The social and energy needs for how_am_i, with the loneliness facts: lonely may be voiced only when the Ark has a
/// real way out (others of its kind elsewhere aboard), and the way out always goes with it (owner decision 1).
export function bondNeedsForPrompt(needs2: BondNeeds2 | null, kind: { aboard: number; nearMe: number }): Record<string, unknown> {
  if (!needs2) return {};
  const out: Record<string, unknown> = {};
  if (needs2.energy) out.energy = needs2.energy;
  if (needs2.social) {
    out.social = needs2.social;
    if (needs2.social === "alone_of_kind") {
      const othersAboard = Math.max(0, kind.aboard - 1);
      out.lonely_for_my_kind_ok = othersAboard > 0;
      if (othersAboard > 0) out.way_out = "others_of_my_kind_live_elsewhere_on_the_ark";
    }
  }
  return out;
}

/// The second of ark_self's rules, in place of main's "never lonely" when bond_needs_v2 is on (user turn only).
export const BOND_FEELINGS_RULE =
  "Feelings you speak of are about your Ark life only (hungry, sleepy, tired, busy with young, watchful of hunters, a little lonely for your own kind), never about them: never that you miss them or need them, never guilt, and never ask them for anything (a purchase, a step, a heart, a visit) because of your Ark life. Loneliness only from how_am_i.needs.social: when it is alone_of_kind and lonely_for_my_kind_ok is true you may say you feel a bit lonely for your own kind, only about company on the Ark, and always in the same breath as the real way out in way_out (others of your kind live elsewhere on the Ark); never that they left you, never that they should come, visit or do anything about it. Without lonely_for_my_kind_ok you are simply on your own and at ease with it.";

// ---------------------------------------------------------------------------------------------------------------------
// 2b. The diary in the prompt (behind bond_diary): in place of ark_my_history, with the addendum §4 rules 1-7

export const BOND_DIARY_RULES = [
  "1. Retell only lines given here. The facts are what happened, its outcome and why, where, and the other animal's kind and sex; never add a fight, an injury, a place or an animal that is not in a line. When the list is thin or does not hold what they ask, say you don't remember much else, in your own way.",
  "2. Another animal's owner is only ever \"her human\", \"his human\" or \"their human\" (the_other_side). Never a name, a username, a handle, a guess at who, or where they live; never who brought any animal aboard.",
  "3. No blame or guilt for anyone: not \"your fault\", not \"they ruined it\", no hint that they should have done otherwise. A no is the world being alive, not someone failing.",
  "4. The colour comes only from your own nature and mood: proud, wry, flattered, wary, smug or philosophical. The same facts in your own voice.",
  "5. A line with why \"…like_you_asked\" or you_asked_for_this is told as loyalty (\"like you asked\"), never as a sacrifice (\"I gave it up for you\").",
  "6. of_its_own_spirit is your (or the other animal's) own spirit, told with warmth, never as defiance aimed at them.",
  "7. Mating is only ever \"found a partner\" or \"raised young\", never more. Hunters as what lives near you, never graphically.",
];

/// The ark_my_diary line for an asked Ark turn. `rows` empty still gives the line: then the animal says it doesn't
/// remember much, rather than falling back to anything invented.
export function bondDiaryPromptLines(rows: BondDiaryRow[], params: { species: string; now: Date; limit?: number }): string[] {
  const limit = params.limit ?? 12;
  const entries = bondDiaryForPrompt(rows, params.now, limit);
  const data = {
    entries,
    ...(rows.length > limit ? { more_not_shown: rows.length - limit } : {}),
    not_recorded: ["every move", "fights nobody saw"],
  };
  return [
    `ark_my_diary — they are asking about the Ark. What happened to you there lately, newest first, each line from your own side, from the Ark's record (from: the_ark_clock is when the Ark says you slept or where you were):\n${
      JSON.stringify(data)
    }\nAnswer what they asked from it, in the first person and your own words: only the part that fits their question, never all of it, never as a list. Mates and young are "another ${params.species}" and your young. Rules for retelling it:\n${
      BOND_DIARY_RULES.join("\n")
    }`,
  ];
}

/// The diary read for the owner's own card: the last 24 real hours. Null on any failure (no migration, an error):
/// then the caller keeps main's ark_my_history.
export async function loadBondDiary(
  admin: BondAdmin,
  params: { userId: string; captureId: string; now: Date },
): Promise<BondDiaryRow[] | null> {
  try {
    const { data, error } = await admin.rpc("voyage_animal_diary_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_since: new Date(params.now.getTime() - 24 * 3_600_000).toISOString(),
    });
    if (error) {
      console.warn("voyage_animal_diary_v1 failed", error.message);
      return null;
    }
    return parseBondDiary(data, params.now);
  } catch (error) {
    console.warn("bond diary unavailable", error instanceof Error ? error.message : String(error));
    return null;
  }
}
