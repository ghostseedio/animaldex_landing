// Web twin of AnimalDex supabase/functions/_shared/ark-bond.ts (app commit 2bb903909). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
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
// (Friends together: the help chain's words. A cycle with ark-together-chain.ts, which takes safeLabel from here: neither uses the
// other at module load, only inside functions.)
import { parseTogetherChain, TOGETHER_CHAT_RULE, type TogetherChain, togetherChainFacts } from "@/lib/ask-animaldex/ark-together-chain";
import { safeError } from "@/lib/ask-animaldex/safe-log";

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

/// Orders (lane orders-engine, 2026-12-18): reasons only the Orders event kinds carry (order_settled, order_done); read
/// only on those kinds, so every other row parses exactly as before.
/// Order replays (lane R1-settle, append-only): the CAUSES of an interrupted order (the live room's `by`: predator, other_animal,
/// steered, superseded, quota, timeout, engine, gone, server, weather) and `short` (it ran to its end but did fewer than planned).
/// Fire and orders (lane SIM-EVENTS, append-only): `smoke` and `fire`, the engine cut the order short as a wildfire's smoke came or its
/// flames neared (fire_orders).
export const ORDER_REASONS = [
  "dizzy", "tired", "bored", "lost_nerve", "true_alarm", "false_alarm",
  "predator", "other_animal", "steered", "superseded", "quota", "timeout", "engine", "gone", "server", "weather", "short",
  "smoke", "fire",
] as const;
export type OrderReason = typeof ORDER_REASONS[number];

/// Orders (lane orders-engine): the engine's event kinds for the animal's orders (DESIGN amendment "settled event shapes").
export const ORDER_DIARY_KINDS = ["order_settled", "order_done", "went_to", "hunt_abandoned", "alarm_checked"] as const;
const ORDER_KIND_SET: ReadonlySet<string> = new Set(ORDER_DIARY_KINDS);

export type BondDiaryRole = "actor" | "other";
export type BondSex = "female" | "male" | null;

/// One voyage_animal_diary_v1 row (CONTRACT "Database"), as parsed: the whitelisted fields only.
export type BondDiaryRow = {
  at: string;
  arkDay: number | null;
  role: BondDiaryRole;
  kind: string;
  outcome: string | null;
  reason: BondReason | OrderReason | null;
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
  /// The derived practice row (B-TRIAL, voyage_animal_practice_v1): what the real-life steps and trials its person
  /// finished help it with on the Ark, once that practice is at least a quarter of what the engine's cap allows.
  practice?: BondPractice;
  /// Friendship (A2-1 SOCIAL): the whitelisted facts of a friendship or gossip row (the read sends `social` only while the
  /// app flag ark_social_diary is on; absent, the row is exactly as before).
  social?: BondSocialFacts;
  /// Journeys (WILD-SURVIVE-2, DECISIONS 691; voyage_animal_diary_v1 20270245100000): a trip to a new home, as words.
  journey?: BondJourney;
  /// Injuries (lane INJURIES; voyage_animal_diary_v1 20270263100000): an `injured` / `injury_healed` row's closed words.
  injury?: BondInjury;
  /// FABLE-AWARENESS (voyage_animal_diary_v1 20270285100000): how a `peril_end` went, a brood row's count and stage, and what a
  /// heart was lost to on a `revived` row. Closed words; absent (an older read), the row is told without them or not at all.
  peril?: BondPeril;
  brood?: BondBrood;
  back?: BondBack;
  /// Half hearts: this end (`death_old`) was its wounds (the read's reason).
  wounds?: true;
  /// DIARY-EGGS (voyage_animal_diary_v1 20270294900000): this meal was a nest's eggs, so nothing was caught.
  ate?: "eggs";
  /// The window held more rows of this kind and side than the read gave (it gives the newest 10): a count of them is "or more".
  capped?: boolean;
};

/// A predator peril's end (the engine's peril.ts endPeril): caught | close_call | passed | moved | gone; whether its person helped.
export const PERIL_OUTCOMES = ["caught", "close_call", "passed", "moved", "gone"] as const;
export type BondPeril = { outcome: typeof PERIL_OUTCOMES[number] | null; helped: boolean };

export function parseBondPeril(raw: unknown): BondPeril | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const j = raw as Record<string, unknown>;
  return { outcome: PERIL_OUTCOMES.find((o) => o === j.outcome) ?? null, helped: j.helped === true };
}

/// A brood row of the laying parent (laid, brood_stage, brood_loss; the engine's broods.ts): how many eggs or young; for a stage
/// change what they were before (eggs that hatched, young born live); for a loss its stage and the engine's own cause
/// (did_not_survive: some were lost; failed: the whole brood; unsettled: young that grew up and left; parent_lost is never told).
export const BROOD_CAUSES = ["did_not_survive", "failed", "unsettled", "parent_lost"] as const;
export type BondBrood = {
  count: number | null;
  stage: "egg" | "young" | null;
  from: "egg" | "carried" | null;
  cause: typeof BROOD_CAUSES[number] | null;
};

export function parseBondBrood(raw: unknown): BondBrood | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const j = raw as Record<string, unknown>;
  const count = typeof j.count === "number" && Number.isFinite(j.count) && j.count > 0 ? Math.min(100000, Math.floor(j.count)) : null;
  return {
    count,
    stage: j.stage === "egg" || j.stage === "young" ? j.stage : null,
    from: j.from === "egg" || j.from === "carried" ? j.from : null,
    cause: BROOD_CAUSES.find((c) => c === j.cause) ?? null,
  };
}

/// A `revived` row: what the heart was lost to, in the self history's own words.
export const BACK_CAUSES = ["was_caught", "starved", "grew_old", "cause_not_known", "was_swatted", "my_wounds"] as const;
export type BondBack = { after: typeof BACK_CAUSES[number] | null };

export function parseBondBack(raw: unknown): BondBack | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return { after: BACK_CAUSES.find((c) => c === (raw as Record<string, unknown>).after) ?? null };
}

/// Injuries (lane INJURIES; the engine's injuries.ts): where it was hurt, whether it lasts, what did it and how badly; or that it healed.
export const INJURY_REGIONS = ["leg", "wing", "fin", "tail", "eye", "face", "neck", "back", "flank", "skin"] as const;
export type BondInjury = {
  region: typeof INJURY_REGIONS[number];
  perm: boolean | null;
  cause: "hunt" | "fought_back" | "fight" | "flood" | "fire" | null;
  from: "escaped" | "meal" | "lucky_escape" | "scuffle" | "fire" | "flood" | null;
  band: "minor" | "serious" | "severe" | null;
};

/// voyage_animal_diary_v1's `injury` object, cut to the documented words; null when it is not one.
export function parseBondInjury(raw: unknown): BondInjury | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const j = raw as Record<string, unknown>;
  const region = INJURY_REGIONS.find((r) => r === j.region);
  if (!region) return null;
  const pick = <T extends string>(v: unknown, list: readonly T[]): T | null => (list as readonly unknown[]).includes(v) ? v as T : null;
  return {
    region,
    perm: typeof j.perm === "boolean" ? j.perm : null,
    cause: pick(j.cause, ["hunt", "fought_back", "fight", "flood", "fire"] as const),
    from: pick(j.from, ["escaped", "meal", "lucky_escape", "scuffle", "fire", "flood"] as const),
    band: pick(j.band, ["minor", "serious", "severe"] as const),
  };
}

/// Journeys (lane WILD-SURVIVE-2; the engine's journey.ts): why it travelled, how, how far, towards what, and what met it on the way.
export const JOURNEY_REASONS = ["hungry", "fled", "flood", "fire", "settle"] as const;
export type BondJourney = {
  reason: typeof JOURNEY_REASONS[number];
  way: "air" | "water" | "ground" | null;
  far: "close_by" | "a_walk_away" | "far_off" | null;
  /// safe | escaped | wounded (a caught trip is told by its own death row, never here).
  onTheWay: "safe" | "escaped" | "wounded" | null;
  /// The kind it went towards (a hungry hunter's prey), a kind name only.
  food: string | null;
  /// Friends together (20270261100000): it settled near its friend (`friend`) or fled with the friend it followed (`with_friend`).
  why?: "friend" | "with_friend" | null;
  /// That friend's kind, a name only.
  friend?: string | null;
};

/// voyage_animal_diary_v1's `journey` object, cut to the documented words; null when it is not one.
export function parseBondJourney(raw: unknown): BondJourney | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const j = raw as Record<string, unknown>;
  const reason = JOURNEY_REASONS.find((r) => r === j.reason);
  if (!reason) return null;
  return {
    reason,
    way: j.way === "air" || j.way === "water" || j.way === "ground" ? j.way : null,
    far: j.far === "close_by" || j.far === "a_walk_away" || j.far === "far_off" ? j.far : null,
    onTheWay: j.on_the_way === "safe" || j.on_the_way === "escaped" || j.on_the_way === "wounded" ? j.on_the_way : null,
    food: safeLabel(j.food),
    // (Friends together: only when the read sends them; absent, the journey is exactly as before.)
    ...(j.why === "friend" || j.why === "with_friend" ? { why: j.why, friend: safeLabel(j.friend) } : {}),
  };
}

/// Friendship (lane A2-1 SOCIAL, 2026-12-18; voyage_animal_diary_v1 20270209120000, app flag ark_social_diary): the engine's
/// friendship and gossip event kinds the diary may hold (_shared/ark-ecology/ties.ts, ties-alarm.ts, gossip.ts).
export const SOCIAL_DIARY_KINDS = ["alarm_raised", "friend_warned", "befriended", "hunter_adapted", "friend_lost", "gossiped", "rumoured"] as const;

/// Befriend outcomes (P2-INT follow-up, voyage_animal_diary_v1 20270209150000; app flag ark_social_diary or ark_befriend): why a hello
/// its human asked for was declined, from ties-befriend.ts. Always the OTHER animal's reason (the read leaves the row's own `reason` out).
export const BEFRIEND_DECLINED = ["eats_me", "afraid", "rival", "owner_wish", "own_choice"] as const;
export type BefriendDeclined = typeof BEFRIEND_DECLINED[number];

/// A friendship row's facts, each a closed word list (never an id, a name or a number but a rumour's depth).
export type BondSocialFacts = {
  /// friend_warned: the reader got away, or the hunter gave up.
  outcome?: "escaped" | "abandoned";
  /// befriended: through danger shared, or a befriend its human asked for.
  how?: "shared_danger" | "befriend";
  /// alarm_raised / friend_warned: after an escape, spotted before the strike, or an order's warning; gossiped: how the teller knew;
  /// fire (lane SIM-EVENTS, fire_warning): the alarm at a wildfire's smoke.
  source?: "escape" | "detect" | "order" | "first_hand" | "alarm" | "rumour" | "fire" | "guard" | "cover";
  /// gossiped: 1 = the friend saw it itself, 2 = the friend had heard it from another.
  depth?: 1 | 2;
  /// rumoured: how far the talk about the reader (a hunter) has gone.
  band?: "whispered" | "feared";
  /// alarm_raised: the caller's friends were told too.
  friendsTold?: boolean;
  /// hunt_abandoned of a self or friend alarm (not an order's); guard: a friend standing by the prey made it give up (friends together).
  alarm?: "self" | "friend" | "guard";
  /// The kind of the hunter a warning or a rumour was about (safeLabel).
  hunterKind?: string;
  /// rebuffed: why the other animal declined the hello (eats_me: it hunts the asker's kind; afraid: the asker's kind hunts it).
  declined?: BefriendDeclined;
  /// Friends together (20270261100000): a friend_warned's or a befriended's chain of what happened, in closed words.
  chain?: TogetherChain;
};

/// B-TRIAL (lane B-TRIAL, 2026-12-18): the diary's one practice line. The keys are the engine's own list (skill-growth.ts
/// stepBoost reach: the prey's escape, the forage reach, and the hunter's catch only for an animal that has caught prey on
/// the Ark); the model's words are never these keys. `howMuch` is a size word, never a number.
export const PRACTICE_BETTER_AT = ["slipping_away_from_predators", "finding_food", "going_after_prey"] as const;
export type BondPracticeBetterAt = typeof PRACTICE_BETTER_AT[number];
export type BondPractice = { betterAt: BondPracticeBetterAt[]; howMuch: "a_little" | "clearly" };

const KIND_RE = /^[a-z][a-z0-9_]{1,40}$/;
// (lane SIM-EVENTS, append-only: `interrupted`, an order the engine cut short (a fire, fire_orders); only Orders kinds carry it.)
const OUTCOMES = ["accepted", "declined", "followed", "blocked_by_other", "void", "won", "lost", "escaped", "caught", "done", "partial", "own_way", "interrupted"] as const;

const SOCIAL_SOURCES = ["escape", "detect", "order", "first_hand", "alarm", "rumour", "fire", "guard", "cover"] as const;

/// voyage_animal_diary_v1's `social` object (20270209120000), cut to the documented words; null when it is not an object.
export function parseBondSocial(raw: unknown): BondSocialFacts | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const out: BondSocialFacts = {};
  if (row.outcome === "escaped" || row.outcome === "abandoned") out.outcome = row.outcome;
  if (row.how === "shared_danger" || row.how === "befriend") out.how = row.how;
  const source = SOCIAL_SOURCES.find((s) => s === row.source);
  if (source) out.source = source;
  if (row.depth === 1 || row.depth === 2) out.depth = row.depth;
  if (row.band === "whispered" || row.band === "feared") out.band = row.band;
  if (typeof row.friends_told === "boolean") out.friendsTold = row.friends_told;
  if (row.alarm === "self" || row.alarm === "friend" || row.alarm === "guard") out.alarm = row.alarm;
  const hunterKind = safeLabel(row.hunter_kind);
  if (hunterKind) out.hunterKind = hunterKind;
  const declined = BEFRIEND_DECLINED.find((d) => d === row.declined);
  if (declined) out.declined = declined;
  const chain = parseTogetherChain(row.chain);
  if (chain) out.chain = chain;
  return out;
}

/// Friendship: a friendship or gossip row as a fact key from the reader's own side (never a sentence); null when the row
/// is not one (the caller then reads it as before). The reasons are the animals' own: a warning saved it because a
/// friend called, never because anyone was told to.
export function socialDiaryWhat(kind: string, mine: boolean, social: BondSocialFacts): string | null {
  switch (kind) {
    case "friend_warned":
      // (Friends together: a chained help is told by how it went, one key per `how`; a lookout reads as before.)
      if (social.chain && social.chain.how !== "lookout") return FRIEND_HELP_WHATS[social.chain.how][mine ? 0 : 1];
      return mine
        ? (social.outcome === "abandoned" ? "a_friend_warned_me_and_the_hunter_gave_up" : "a_friend_warned_me_and_i_got_away")
        : "i_warned_my_friend";
    case "alarm_raised":
      return mine ? "i_raised_the_alarm" : "my_prey_raised_the_alarm";
    case "befriended":
      // (A hello its human asked for, accepted: each side reads its own row.)
      if (social.how === "befriend") return "we_said_hello_and_now_we_know_each_other";
      // (Friends together: a save made this friendship; each side reads its own part of it.)
      if (social.chain?.side) return social.chain.side === "helped" ? "we_became_friends_when_it_helped_me" : "we_became_friends_when_i_helped_it";
      return mine ? "made_a_friend" : "another_animal_took_to_me";
    case "rebuffed":
      // (A hello its human asked for, declined: the asker reads "they did not want to"; the other kept its distance.)
      return mine ? "they_did_not_want_to_be_friends" : "i_kept_my_distance_when_one_came_to_say_hello";
    case "hunter_adapted":
      return mine ? "i_tried_other_prey" : "the_hunter_left_me_alone";
    case "friend_lost":
      return mine ? "a_friend_is_gone" : null;
    case "gossiped":
      return mine ? "i_told_my_friend_about_a_hunter" : "a_friend_told_me_about_a_hunter";
    case "rumoured":
      return mine ? null : "they_say_i_am_one_to_watch";
    case "hunt_abandoned":
      if (!social.alarm) return null;
      // (Friends together: a friend standing by the prey.)
      if (social.alarm === "guard") return mine ? "i_gave_up_my_prey_had_a_friend_standing_guard" : "i_stood_guard_and_the_hunter_gave_up";
      if (mine) return "i_gave_up_my_prey_was_warned";
      return social.alarm === "friend" ? "my_call_saved_a_friend_the_hunter_gave_up" : "my_alarm_call_made_the_hunter_give_up";
    default:
      return null;
  }
}

function sexOf(value: unknown): BondSex {
  const word = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (word === "female" || word === "f") return "female";
  if (word === "male" || word === "m") return "male";
  return null;
}

/// Friends together: a chained help's fact key by how it went (the helped animal's, the helper's). A lookout keeps the warning keys.
export const FRIEND_HELP_WHATS: Record<Exclude<TogetherChain["how"], "lookout">, readonly [string, string]> = {
  guard: ["a_friend_stood_guard_and_kept_me_safe", "i_stood_guard_for_my_friend"],
  cover: ["a_friend_let_me_hide_in_its_burrow", "i_let_my_friend_hide_in_my_burrow"],
  smoke: ["a_friend_saw_the_fire_smoke_and_warned_me", "i_saw_the_fire_smoke_and_warned_my_friend"],
};

const BROOD_KINDS: ReadonlySet<string> = new Set(["laid", "brood_stage", "brood_loss"]);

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
    const reason = (BOND_REASONS as readonly string[]).includes(row.reason as string)
      ? row.reason as BondReason
      : ORDER_KIND_SET.has(kind) && (ORDER_REASONS as readonly string[]).includes(row.reason as string)
      ? row.reason as OrderReason
      : null;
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
      // (Friendship: only when the read sends it, ark_social_diary on; absent, the row is exactly as before.)
      ...(!derived && row.social !== undefined && parseBondSocial(row.social) ? { social: parseBondSocial(row.social)! } : {}),
      // (Journeys: only on a journey row; any other row is exactly as before.)
      ...(!derived && kind === "journey" && parseBondJourney(row.journey) ? { journey: parseBondJourney(row.journey)! } : {}),
      // (Injuries: only on an injured / injury_healed row; any other row is exactly as before.)
      ...(!derived && (kind === "injured" || kind === "injury_healed") && parseBondInjury(row.injury) ? { injury: parseBondInjury(row.injury)! } : {}),
      // (FABLE-AWARENESS: only on the rows that carry them, from a read that sends them.)
      ...(!derived && kind === "peril_end" && parseBondPeril(row.peril) ? { peril: parseBondPeril(row.peril)! } : {}),
      ...(!derived && BROOD_KINDS.has(kind) && parseBondBrood(row.brood) ? { brood: parseBondBrood(row.brood)! } : {}),
      ...(!derived && kind === "revived" && parseBondBack(row.back) ? { back: parseBondBack(row.back)! } : {}),
      ...(!derived && kind === "death_old" && row.reason === "wounds" ? { wounds: true as const } : {}),
      ...(!derived && kind === "meal" && row.ate === "eggs" ? { ate: "eggs" as const } : {}),
      ...(!derived && row.capped === true ? { capped: true } : {}),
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

/// voyage_animal_practice_v1's answer (B-TRIAL): `[]` or one derived practice row. Only the documented keys are copied
/// (a number, an id or any other field the read might ever send is dropped); a row with no known `better_at` key is no row.
export function parseBondPractice(data: unknown, now: Date): BondDiaryRow[] {
  const list = Array.isArray(data) ? data : [];
  const rows: BondDiaryRow[] = [];
  for (const item of list.slice(0, 1)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    if (row.kind !== "practice" || row.source !== "derived") continue;
    const betterAt = PRACTICE_BETTER_AT.filter((key) => Array.isArray(row.better_at) && row.better_at.includes(key));
    if (!betterAt.length) continue;
    rows.push({
      at: now.toISOString(),
      arkDay: null,
      role: "actor",
      kind: "practice",
      outcome: null,
      reason: null,
      override: false,
      intent: false,
      otherKind: null,
      otherSex: null,
      place: null,
      source: "derived",
      practice: { betterAt, howMuch: row.how_much === "clearly" ? "clearly" : "a_little" },
    });
  }
  return rows;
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
export function bondDiaryWhat(row: Pick<BondDiaryRow, "kind" | "role" | "outcome"> & { reason?: BondReason | OrderReason | null; social?: BondSocialFacts; journey?: BondJourney; injury?: BondInjury; peril?: BondPeril; brood?: BondBrood; ate?: "eggs"; wounds?: true }): string {
  const mine = row.role === "actor";
  // FABLE-AWARENESS: the engine's life events, each from the side the ROW gives the reader (never a species list).
  const life = lifeDiaryWhat(row.kind, mine, row);
  if (life) return life;
  // Injuries: hurt (and whether for good), or healed; from the other animal's side, the one it hurt.
  if ((row.kind === "injured" || row.kind === "injury_healed") && row.injury) {
    if (row.kind === "injury_healed") return INJURY_WHATS.healed;
    // (FABLE-AWARENESS: the reader did it. Which of the two it was is the row's own cause: `hunt` is a hunter's grip on prey that got
    // away, so the reader was the hunter; `fought_back` is the prey's own weapon, so the reader was the one hunted. A crocodile that
    // mauled an egret was told "I hurt another animal when it attacked me ... a hunter came at me and I got away".)
    if (!mine) {
      return row.injury.cause === "hunt" ? INJURY_WHATS.hurt_my_prey : row.injury.cause === "fought_back" ? INJURY_WHATS.fought_back
        : row.injury.cause === "fight" ? INJURY_WHATS.hurt_in_fight : INJURY_WHATS.hurt_another;
    }
    return row.injury.perm ? INJURY_WHATS.hurt_for_good : INJURY_WHATS.hurt;
  }
  // Journeys (WILD-SURVIVE-2): why it moved home.
  if (row.kind === "journey" && row.journey) {
    // (Friends together: it moved closer to its friend, or ran with it.)
    if (row.journey.why) return FRIEND_JOURNEY_WHATS[row.journey.why];
    return JOURNEY_WHATS[row.journey.reason];
  }
  // Friendship (A2-1 SOCIAL): rows that carry social facts (ark_social_diary on); every other row as before.
  if (row.social) {
    const key = socialDiaryWhat(row.kind, mine, row.social);
    if (key) return key;
  }
  if (ORDER_KIND_SET.has(row.kind)) return orderDiaryWhat(row.kind, mine, row.outcome, row.reason ?? null);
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
      return mine ? row.ate === "eggs" ? "found_eggs_and_ate" : "caught_food" : "was_caught";
    case "place":
      return "where_i_live_now";
    case "slept":
      return "slept";
    case "practice":
      return "my_practice_is_paying_off";
    // GUIDE-MERGE (voyage_animal_diary_v1 20270267100000): one of its person's own live guiding sessions on it.
    case "guided":
      return GUIDED_WHAT;
    default:
      return row.kind;
  }
}

/// FABLE-AWARENESS (2026-12-22): what a predator peril's end was for the animal it was about.
export const PERIL_END_WHATS: Record<typeof PERIL_OUTCOMES[number], string> = {
  caught: "the_hunter_caught_me",
  close_call: "the_hunter_came_and_i_only_just_got_away",
  passed: "the_hunter_never_came_for_me",
  moved: "i_moved_away_and_the_hunter_never_came",
  gone: "the_hunter_went_away",
};

/// FABLE-AWARENESS: the engine's own life events as fact keys, from the side the row gives the reader: `mine` is the row's actor
/// (voyage_events.animal_id), otherwise the reader is the row's other animal. Null: this side of that row is not the reader's to tell
/// (a peril is the hunted animal's: the hunter's side of it is its hunt, told by its own meal / escaped / hunt_abandoned rows), or the
/// row does not say enough (a peril's end with no outcome). Kinds not listed here and not in bondDiaryWhat (eaten, the prey's copy of
/// a meal row; witnessed, blamed, misjudged, false_alarm, extinct_wild and other bookkeeping) are never told: bondDiaryTold drops them.
export function lifeDiaryWhat(kind: string, mine: boolean, row: { peril?: BondPeril; brood?: BondBrood; wounds?: true } = {}): string | null {
  switch (kind) {
    case "peril":
      return mine ? "a_hunter_was_after_me" : null;
    case "peril_end":
      return mine && row.peril?.outcome ? PERIL_END_WHATS[row.peril.outcome] : null;
    case "scuffle":
      return "i_had_a_fight";
    case "mated":
      return "found_a_partner";
    case "laid":
      return "my_partner_and_i_had_eggs";
    // (A brood's rows name the laying parent only. Its stage change: the eggs hatched, or the young were born live.)
    case "brood_stage":
      return !mine || !row.brood?.from ? null : row.brood.from === "egg" ? "my_eggs_hatched" : "my_young_were_born";
    // (A loss is told only with the engine's own cause: without it a loss cannot be told from young that grew up and left.)
    case "brood_loss": {
      const b = row.brood;
      if (!mine || !b?.cause || b.cause === "parent_lost") return null;
      if (b.cause === "unsettled") return "my_young_grew_up_and_moved_on";
      const all = b.cause === "failed";
      return b.stage === "egg" ? (all ? "my_eggs_did_not_make_it" : "some_of_my_eggs_did_not_make_it")
        : b.stage === "young" ? (all ? "my_young_did_not_make_it" : "some_of_my_young_did_not_make_it")
        : null;
    }
    case "birth":
      return mine ? "i_was_born_on_the_ark" : null;
    case "revived":
      return mine ? "i_came_back_to_the_ark" : null;
    case "starved":
      return mine ? "i_starved_and_lost_a_heart" : null;
    case "death_old":
      return mine ? row.wounds ? "i_grew_too_weak_from_my_wounds_and_lost_a_heart" : "i_grew_too_weak_and_lost_a_heart" : null;
    case "grew_old":
      return mine ? "i_am_getting_old" : null;
    case "grown_up":
      return mine ? "i_grew_up" : null;
    case "hungry":
      return mine ? "i_went_hungry" : null;
    case "fed":
      return mine ? "i_found_food_again" : null;
    case "released":
      return mine ? "i_was_set_free_into_the_wild" : null;
    case "returned_to_care":
      return mine ? "the_carers_took_me_in" : null;
    case "rehomed":
      return mine ? "i_moved_to_a_new_place_in_the_town" : null;
    case "arrival":
      return mine ? "i_came_aboard" : null;
    default:
      return null;
  }
}

/// Kinds whose fact key is the kind itself on purpose.
const SELF_NAMED_KINDS: ReadonlySet<string> = new Set(["slept"]);

/// The row's fact key, or null when the diary has no words for it from the reader's side: such a row is never given to a model
/// (a raw engine kind with "with: a Red Junglefowl" reads as if the reader were the one hunted, or eaten by what it ate).
export function bondDiaryTold(row: Parameters<typeof bondDiaryWhat>[0]): string | null {
  const what = bondDiaryWhat(row);
  return what === row.kind && !SELF_NAMED_KINDS.has(row.kind) ? null : what;
}

/// How much a line matters to the animal it happened to, by its fact key (never by species): 1 = it happened to its own body, life,
/// family or home, or it is its person's own order; 3 = the everyday chatter of a busy place (warnings passed on, hunts given up,
/// meals); 2 = the rest. When there are more lines than fit, the diary keeps the lower numbers first.
const CHATTER_WHATS: ReadonlySet<string> = new Set([
  "i_told_my_friend_about_a_hunter", "a_friend_told_me_about_a_hunter", "they_say_i_am_one_to_watch", "i_raised_the_alarm",
  "my_prey_raised_the_alarm", "i_gave_up_my_prey_was_warned", "my_call_saved_a_friend_the_hunter_gave_up",
  "my_alarm_call_made_the_hunter_give_up", "i_tried_other_prey", "the_hunter_left_me_alone", "hunted_but_it_got_away",
  "the_hunter_gave_up", "i_gave_up_the_herd_was_alert", "i_gave_up_my_prey_had_a_friend_standing_guard", "i_went_hungry",
  "i_found_food_again", "caught_food", "found_eggs_and_ate", "your_warning_was_checked",
]);
const EVERYDAY_WHATS: ReadonlySet<string> = new Set([
  "slept", "where_i_live_now", "made_a_friend", "another_animal_took_to_me", "i_stood_guard_for_my_friend",
  "i_let_my_friend_hide_in_my_burrow", "i_saw_the_fire_smoke_and_warned_my_friend", "we_became_friends_when_i_helped_it",
  "i_kept_my_distance_when_one_came_to_say_hello", "a_newcomer_joined_us", "we_kept_a_newcomer_out", "i_am_getting_old", "i_grew_up",
  "i_hurt_another_animal_when_it_attacked_or_fought_me", "i_hurt_the_prey_i_was_hunting_but_it_got_away", "i_hurt_another_animal_in_a_fight",
  "i_warned_my_friend", "i_stood_guard_and_the_hunter_gave_up",
  "went_courting", "was_courted", "my_practice_is_paying_off",
]);

export function bondDiaryWeight(what: string): 1 | 2 | 3 {
  return CHATTER_WHATS.has(what) ? 3 : EVERYDAY_WHATS.has(what) ? 2 : 1;
}

/// Journeys: the fact key of a trip by its reason (never a sentence).
export const JOURNEY_WHATS: Record<BondJourney["reason"], string> = {
  hungry: "i_was_hungry_so_i_moved_to_where_my_food_is",
  fled: "i_got_away_from_danger_and_found_a_new_home",
  flood: "a_flood_made_me_move_home",
  fire: "a_fire_made_me_move_home",
  settle: "i_moved_to_a_new_home",
};

/// Injuries: the fact keys of an injury row (never a sentence).
export const INJURY_WHATS = {
  hurt: "i_got_hurt",
  hurt_for_good: "i_got_hurt_and_it_will_not_fully_heal",
  healed: "my_injury_healed",
  hurt_another: "i_hurt_another_animal_when_it_attacked_or_fought_me",
  hurt_my_prey: "i_hurt_the_prey_i_was_hunting_but_it_got_away",
  fought_back: "i_fought_back_and_hurt_the_one_hunting_me",
  hurt_in_fight: "i_hurt_another_animal_in_a_fight",
} as const;

/// Injuries: an injury row's facts for the prompt (closed words only). `mine` false: the reader hurt the other animal, so the part and
/// how bad are the OTHER animal's (never "hurt_where", which is the reader's own body), and the how is told by the line itself.
function injuryDiaryFacts(j: BondInjury, mine = true): Record<string, unknown> {
  if (!mine) {
    return { its_hurt_part: j.region === "flank" ? "side" : j.region, ...(j.band ? { how_badly_it_was_hurt: j.band } : {}) };
  }
  const how = j.from === "lucky_escape" ? "it_caught_me_but_i_pulled_free" : j.from === "escaped" ? "a_hunter_came_at_me_and_i_got_away"
    : j.from === "meal" || j.cause === "fought_back" ? "my_prey_fought_back" : j.from === "scuffle" ? "a_fight" : j.cause === "fire" ? "a_fire"
    : j.cause === "flood" ? "a_flood" : null;
  return {
    hurt_where: j.region === "flank" ? "side" : j.region,
    ...(how ? { how } : {}),
    ...(j.band ? { how_bad: j.band } : {}),
  };
}

/// Injuries: the rule added to the diary rules ONLY on a turn whose diary holds an injury line (every other turn is byte-identical).
export const BOND_INJURY_RULE =
  "An injury line (hurt_where, how, how_bad) is real: say it gently and simply when it fits (my leg still aches from that hawk), never graphically; a lasting one stays with you; resting and your human's care help you heal. Never invent an injury the diary does not hold.";

/// Friends together: the fact key of a trip with a friend (journey `why`).
export const FRIEND_JOURNEY_WHATS: Record<"friend" | "with_friend", string> = {
  friend: "i_moved_closer_to_my_friend",
  with_friend: "i_ran_with_my_friend_to_a_new_home",
};

/// Journeys: a trip row's facts for the prompt (keys and kind names only).
function journeyDiaryFacts(j: BondJourney): Record<string, unknown> {
  return {
    ...(j.way ? { how: j.way === "air" ? "flew" : j.way === "water" ? "swam" : "walked" } : {}),
    ...(j.far ? { how_far: j.far } : {}),
    ...(j.food ? { towards: `where the ${j.food} live` } : {}),
    ...(j.onTheWay ? { on_the_way: j.onTheWay === "safe" ? "nothing_troubled_me" : j.onTheWay === "escaped" ? "a_hunter_came_and_i_got_away" : "a_hunter_hurt_me_but_i_got_away" } : {}),
    ...(j.why && j.friend ? { my_friend: `${aOrAn(j.friend)} ${j.friend}` } : {}),
  };
}

/// Journeys: the rule added to the diary rules ONLY on a turn whose diary holds a journey line (every other turn is byte-identical).
export const BOND_JOURNEY_RULE =
  "A move home (how, how_far, where, towards, on_the_way) is a real trip you made: tell it as a journey in your own words (I was starving, so I swam down to where the urchins are), never as being put somewhere. Only what the line says happened on the way; a hunter on the way is told mildly, never graphically.";

/// Orders: what the engine did with the reader's order, as a fact key (never a sentence). `reason` is the engine's code.
///   done -> did_what_you_asked (warn_group: warned_the_herd, or false_alarm when no hunter was there);
///   partial -> gave_up_dizzy | gave_up_tired | gave_up_bored | lost_my_nerve_and_turned_back (else did_part_of_what_you_asked);
///     interrupted (order replays: the room's truth that it was cut short) is told as partial, by its cause: stopped_when_a_predator_came |
///     stopped_when_another_animal_got_in_the_way | stopped_when_you_took_over_steering | stopped_for_your_newer_order |
///     ran_out_of_time_for_it_today | took_too_long_so_i_stopped | had_to_leave_before_finishing | stopped_because_of_the_weather |
///     smelled_smoke_so_i_stopped_and_got_away_from_the_fire | a_wildfire_came_so_i_stopped_and_fled_the_flames
///     (engine, server, short: did_part_of_what_you_asked);
///   own_way -> did_it_my_way; void -> could_not_do_what_you_asked_today; went_to -> did_what_you_asked;
///   hunt_abandoned -> the_hunter_gave_up (the reader's warned herd; `with` says which hunter) | i_gave_up_the_herd_was_alert.
export function orderDiaryWhat(kind: string, mine: boolean, outcome: string | null, reason: string | null): string {
  if (kind === "hunt_abandoned") return mine ? "i_gave_up_the_herd_was_alert" : "the_hunter_gave_up";
  if (kind === "alarm_checked") return "your_warning_was_checked";
  if (kind === "went_to") return outcome === "void" ? "could_not_do_what_you_asked_today" : "did_what_you_asked";
  if (reason === "true_alarm" && outcome !== "void") return "warned_the_herd";
  if (reason === "false_alarm" && outcome !== "void") return "false_alarm";
  switch (outcome) {
    case "own_way":
      return "did_it_my_way";
    case "void":
      return "could_not_do_what_you_asked_today";
    case "interrupted":
    case "partial":
      switch (reason) {
        case "dizzy":
          return "gave_up_dizzy";
        case "tired":
          return "gave_up_tired";
        case "bored":
          return "gave_up_bored";
        case "lost_nerve":
          return "lost_my_nerve_and_turned_back";
        case "predator":
          return "stopped_when_a_predator_came";
        case "other_animal":
          return "stopped_when_another_animal_got_in_the_way";
        case "steered":
          return "stopped_when_you_took_over_steering";
        case "superseded":
          return "stopped_for_your_newer_order";
        case "quota":
          return "ran_out_of_time_for_it_today";
        case "timeout":
          return "took_too_long_so_i_stopped";
        case "gone":
          return "had_to_leave_before_finishing";
        case "weather":
          return "stopped_because_of_the_weather";
        case "smoke":
          return "smelled_smoke_so_i_stopped_and_got_away_from_the_fire";
        case "fire":
          return "a_wildfire_came_so_i_stopped_and_fled_the_flames";
        default:
          return "did_part_of_what_you_asked";
      }
    default:
      return "did_what_you_asked";
  }
}

/// Orders: an order row of the state read (voyage_animal_orders_state_v1 `orders[]`, or the owner read) as a fact key, for
/// the orders the engine never sees (refuse, cannot) and the ones it settled. Null for a row still pending.
///   refuse + judged_dangerous -> refused_harm; refuse -> said_no; cannot -> could_not_do_that; a settled row: as
///   orderDiaryWhat (its outcome, its settle_reason; a checked claim that was false -> false_alarm).
export function orderRowFact(o: { decision?: unknown; reasons?: unknown; outcome?: unknown; settle_reason?: unknown; claim_checked?: unknown }): string | null {
  const reasons = Array.isArray(o.reasons) ? o.reasons.filter((r): r is string => typeof r === "string") : [];
  if (o.decision === "refuse") return reasons[0] === "judged_dangerous" ? "refused_harm" : "said_no";
  if (o.decision === "cannot") return "could_not_do_that";
  if (typeof o.outcome !== "string" || !["done", "partial", "own_way", "void", "interrupted"].includes(o.outcome)) return null;
  if (o.claim_checked === false && o.outcome !== "void") return "false_alarm";
  return orderDiaryWhat("order_settled", true, o.outcome, typeof o.settle_reason === "string" ? o.settle_reason : null);
}

/// The reason as a fact told from the reader's side (step 1 of the build order): what the model may say about WHY.
/// Null when the row has no reason. Never blames anyone; owner_wish from the reader's own human is loyalty, from the
/// other animal's human it is "her human asked her to wait".
export function bondReasonFact(row: Pick<BondDiaryRow, "kind" | "role" | "outcome" | "reason" | "otherSex" | "override">): string | null {
  const mine = row.role === "actor";
  // (Orders: the `what` key already tells it: dizzy, own_choice ... are part of it.)
  if (ORDER_KIND_SET.has(row.kind)) return null;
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
    default:
      // (The Orders reasons: only on the Orders kinds, which returned above.)
      return null;
  }
}

/// "a" or "an" before an English name, by its first sound: a vowel letter, except the ones said with a consonant ("a Eurasian Coot",
/// "a European Perch", "a Unicornfish", "a Ural Owl", "a One-striped ..."). It read "an Eurasian Coot".
export function aOrAn(word: string): "a" | "an" {
  return /^[aeiou]/i.test(word) && !/^(eu|ew|uni|use|usu|ura|uro|one\b|once\b)/i.test(word) ? "an" : "a";
}

/// The other animal, in words: "a female Gray Wolf", "a Mule Deer", or null. Never an id, a name or an owner.
export function bondOtherAnimal(row: Pick<BondDiaryRow, "otherKind" | "otherSex">): string | null {
  if (!row.otherKind) return null;
  const sex = row.otherSex ? `${row.otherSex} ` : "";
  const word = `${sex}${row.otherKind}`;
  return `${aOrAn(word)} ${word}`;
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

/// One told row as prompt facts (no `when`), or null when the diary has no words for it from the reader's side.
function diaryEntryFacts(row: BondDiaryRow, now: Date): Record<string, unknown> | null {
  const what = bondDiaryTold(row);
  if (!what) return null;
  // B-TRIAL: the practice line is standing, not an event: no "when", no number, only what it helps and a size word.
  if (row.kind === "practice" && row.practice) {
    return { what, better_at: row.practice.betterAt, how_much: row.practice.howMuch };
  }
  const why = bondReasonFact(row);
  const withAnimal = bondOtherAnimal(row);
  const place = row.place ? arkZoneName(row.place.replace(/ /g, "_")) ?? row.place : null;
  return {
    what,
    ...(row.outcome ? { outcome: row.outcome } : {}),
    ...(why ? { why } : {}),
    // (FABLE-AWARENESS: a trip's other animal is the hunter it got away from (peril.ts, together.ts), never company: only a move to
    // settle by a friend names that friend. It read "I ran with my friend to a new home, with a female American Alligator".)
    ...(withAnimal ? { [row.kind === "journey" && row.journey?.why !== "friend" ? "away_from" : "with"]: withAnimal } : {}),
    ...(row.role === "actor" && row.reason === "owner_wish" && withAnimal ? { the_other_side: otherHuman(row.otherSex) } : {}),
    ...(row.intent && row.role === "actor" ? { you_asked_for_this: true } : {}),
    ...(row.override ? { of_its_own_spirit: true } : {}),
    ...(place ? { where: place } : {}),
    ...(row.kind === "place" && row.island ? { island: ISLAND_WORDS[row.island] ?? row.island } : {}),
    ...(row.kind === "slept" ? (row.until ? { woke: arkMealAgo(row.until, now) } : { still_asleep: true }) : {}),
    ...(row.source === "derived" ? { from: "the_ark_clock" } : {}),
    ...(row.social ? socialDiaryFacts(row) : {}),
    ...(row.journey ? journeyDiaryFacts(row.journey) : {}),
    ...(row.injury ? injuryDiaryFacts(row.injury, row.kind === "injury_healed" || row.role === "actor") : {}),
    // (FABLE-AWARENESS: a peril its person helped with; a brood row's count; what a heart was lost to.)
    ...(row.peril?.helped ? { my_human_was_there_for_me: true } : {}),
    ...(row.brood ? broodDiaryFacts(row.kind, row.brood) : {}),
    ...(row.back?.after ? { after: row.back.after } : {}),
  };
}

function broodDiaryFacts(kind: string, b: BondBrood): Record<string, unknown> {
  if (!b.count) return {};
  if (kind === "laid") return { eggs: b.count };
  if (kind === "brood_stage") return { young: b.count };
  // (A loss: told only when they ask about its family; see BOND_BROOD_RULE.)
  return { how_many: b.count, ...(b.cause !== "unsettled" ? { tell_only_if_asked: true } : {}) };
}

export type BondDiaryDigest = { entries: Array<Record<string, unknown>>; more: number };

/// FABLE-AWARENESS (2026-12-22). The diary as prompt data, newest first, each line from the reader's side.
///   - a row the diary has no words for is left out (bondDiaryTold), never passed raw;
///   - the same thing happening again and again (the same what, with the same animal, the same facts) is ONE line: the newest, with
///     `times` and `first` (when the oldest was), so a busy day of warnings cannot push the rest out;
///   - when there are still more lines than `limit`, the ones that matter most to the animal are kept first (bondDiaryWeight), the
///     newest among equals, and the kept lines are given newest first. `more` is how many lines were left out.
/// Before (owner's Great Egret, 2026-12-22): the 6 newest rows were six warnings passed on; its best friend eaten that morning, the
/// alligator that stalked it and how that ended never reached the model.
export function bondDiaryDigest(rows: BondDiaryRow[], now: Date, limit = 12): BondDiaryDigest {
  type Line = { facts: Record<string, unknown>; newest: string; oldest: string; n: number; weight: number; capped: boolean };
  const lines = new Map<string, Line>();
  for (const row of rows) {
    const facts = diaryEntryFacts(row, now);
    if (!facts) continue;
    // (Each sleep is its own line. Everything else is one line per what happened, with whom, how it ended, why (or why not) and where,
    // and for an injury which part: the other facts of a repeated line are its newest row's.)
    const key = row.kind === "slept"
      ? `slept:${row.at}`
      : JSON.stringify([facts.what, facts.with ?? facts.away_from ?? null, facts.outcome ?? null, facts.why ?? null, facts.where ?? null, facts.hurt_where ?? null, facts.you_asked_for_this ?? null, facts.why_not ?? null]);
    const line = lines.get(key);
    if (line) {
      line.n += 1;
      line.capped ||= row.capped === true;
      if (Date.parse(row.at) > Date.parse(line.newest)) line.newest = row.at;
      if (Date.parse(row.at) < Date.parse(line.oldest)) line.oldest = row.at;
    } else {
      lines.set(key, { facts, newest: row.at, oldest: row.at, n: 1, weight: bondDiaryWeight(facts.what as string), capped: row.capped === true });
    }
  }
  const all = [...lines.values()];
  const byTime = (a: Line, b: Line) => Date.parse(b.newest) - Date.parse(a.newest);
  const cap = Math.max(0, limit);
  const kept = all.length <= cap ? all : [...all].sort((a, b) => a.weight - b.weight || byTime(a, b)).slice(0, cap);
  return {
    entries: kept.sort(byTime).map((line) => {
      const { what, ...rest } = line.facts;
      // (The practice line is standing: no time.)
      if (what === "my_practice_is_paying_off") return { what, ...rest };
      const first = arkMealAgo(line.oldest, now);
      const when = arkMealAgo(line.newest, now);
      // (or_more: the read gave only the newest of a kind that happened more often than it reads.)
      return { when, what, ...(line.n > 1 ? { times: line.n, ...(line.capped ? { or_more: true } : {}), ...(first !== when ? { first } : {}) } : {}), ...rest };
    }),
    more: all.length - kept.length,
  };
}

/// The digest's lines (see bondDiaryDigest). `limit` caps it (the prompt budget).
export function bondDiaryForPrompt(rows: BondDiaryRow[], now: Date, limit = 12): Array<Record<string, unknown>> {
  return bondDiaryDigest(rows, now, limit).entries;
}

/// Friendship: a social row's extra facts for the prompt (keys and kind names only). A friend gone is told only when asked.
function socialDiaryFacts(row: BondDiaryRow): Record<string, unknown> {
  const s = row.social!;
  const hunter = s.hunterKind ? `${aOrAn(s.hunterKind)} ${s.hunterKind}` : null;
  return {
    ...(hunter ? { about_hunter: hunter } : {}),
    ...(row.kind === "gossiped" && s.depth ? { they_knew_it: s.depth === 1 ? "saw_it_themselves" : "heard_it_from_another" } : {}),
    ...(row.kind === "rumoured" && s.band ? { talk: s.band === "feared" ? "many_are_saying_it" : "a_few_are_saying_it" } : {}),
    ...(row.kind === "alarm_raised" && s.friendsTold ? { my_friends_heard_too: true } : {}),
    ...(row.kind === "befriended" && s.how === "shared_danger" ? { through: "danger_we_faced_together" } : {}),
    ...(row.kind === "friend_lost" ? { tell_only_if_asked: true } : {}),
    ...(row.kind === "rebuffed" && s.declined ? declinedFacts(row, s.declined) : {}),
    // (Friends together: the chain of a help, from either side; a befriended row's own side of the save that made it.)
    ...(s.chain && row.kind === "friend_warned" ? togetherChainFacts(s.chain, row.role === "actor") : {}),
    ...(s.chain && row.kind === "befriended" && s.chain.side ? { how_we_met: togetherChainFacts(s.chain, s.chain.side === "helped") } : {}),
  };
}

/// Befriend: why a hello was declined, from the reader's side, as keys (never a sentence). The other's owner is only "her human";
/// the reader's own human's stance (it kept apart because they asked) is loyalty.
function declinedFacts(row: BondDiaryRow, declined: BefriendDeclined): Record<string, unknown> {
  const mine = row.role === "actor";
  switch (declined) {
    case "eats_me":
      return { why_not: mine ? "it_hunts_animals_like_me" : "it_is_a_kind_i_hunt" };
    case "afraid":
      return { why_not: mine ? "it_is_wary_of_my_kind" : "its_kind_hunts_mine" };
    case "rival":
      return { why_not: "we_do_not_get_along" };
    case "owner_wish":
      return mine
        ? { why_not: `${otherHuman(row.otherSex).replace(" ", "_")}_wished_it_to_keep_apart`, the_other_side: otherHuman(row.otherSex) }
        : { why_not: "like_you_asked" };
    case "own_choice":
      return { why_not: mine ? "it_was_not_in_the_mood" : "my_own_choice" };
  }
}

/// Friendship: the fact keys a social row can carry (the rule below is added only when one of these is in the diary).
const SOCIAL_WHATS: ReadonlySet<string> = new Set([
  "a_friend_warned_me_and_the_hunter_gave_up", "a_friend_warned_me_and_i_got_away", "i_warned_my_friend", "i_raised_the_alarm",
  "my_prey_raised_the_alarm", "made_a_friend", "another_animal_took_to_me", "i_tried_other_prey", "the_hunter_left_me_alone",
  "a_friend_is_gone", "i_told_my_friend_about_a_hunter", "a_friend_told_me_about_a_hunter", "they_say_i_am_one_to_watch",
  "i_gave_up_my_prey_was_warned", "my_call_saved_a_friend_the_hunter_gave_up", "my_alarm_call_made_the_hunter_give_up",
  "we_said_hello_and_now_we_know_each_other", "they_did_not_want_to_be_friends", "i_kept_my_distance_when_one_came_to_say_hello",
  // (Friends together, 20270261100000.)
  "a_friend_stood_guard_and_kept_me_safe", "i_stood_guard_for_my_friend", "a_friend_let_me_hide_in_its_burrow",
  "i_let_my_friend_hide_in_my_burrow", "a_friend_saw_the_fire_smoke_and_warned_me", "i_saw_the_fire_smoke_and_warned_my_friend",
  "we_became_friends_when_it_helped_me", "we_became_friends_when_i_helped_it", "i_gave_up_my_prey_had_a_friend_standing_guard",
  "i_stood_guard_and_the_hunter_gave_up",
]);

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

/// B-TRIAL: rule 8, added to the diary rules ONLY on a turn whose diary holds the practice line (so every other turn's prompt
/// is byte-identical to before). The practice is the engine's own (skill-growth.ts stepBoost), small by design.
export const BOND_PRACTICE_RULE =
  "8. A line with what \"my_practice_is_paying_off\": the Ark counts the real steps and trials your person finished as practice for you, and better_at is what it helps you with when no one is steering you (how_much: a_little or clearly). Say it once, in your own words, only when it fits what they asked (how you are getting on, hunters, finding food), as a small true thing you notice about yourself: never a number, never a lot, never that it saved you, never what the steps or trials were. No guilt and no pressure: do not thank them as if you were owed more, never ask for another step or trial, never mention a streak or a next one. Never the words skill, stats, XP or level.";

/// Friendship (A2-1 SOCIAL): the rule added to the diary rules ONLY on a turn whose diary holds a friendship or gossip line
/// (so every other turn's prompt is byte-identical). Numbered after the rules already given.
export const BOND_SOCIAL_RULE =
  "Friends and what others say: a warning that saved you is told as what happened between animals, your friend's call or your own (the crow shouted, so you ran), never because anyone was told to. A friend made is warm and simple. A hello that was not wanted (they_did_not_want_to_be_friends, why_not) is told lightly and kindly, as the other animal's own nature or its human's wish, never anyone's fault, never sad, never as if they did something wrong by asking, and never a reason to try again. A friend who is gone (tell_only_if_asked) is spoken of only if they ask about your friends or about that friend: gently, in a few words, never how it went, never sad for long, never anyone's fault, and never brought up on your own. What others say (about_hunter, talk, they_knew_it) is \"they say\": mild, a hunter seen about, never a hunt, a wound or a death, and always only kinds, never a person, a name or who brought anyone aboard. Never \"welcome back\", never how long they were away, never that you missed them.";

/// GUIDE-MERGE: the fact key of a `guided` row (its person guided it live on the Ark), and its rule, added ONLY on a turn whose diary holds
/// one (so every other diary's rules are exactly as before).
export const GUIDED_WHAT = "my_person_guided_me";
export const BOND_GUIDED_RULE =
  "A line with what \"my_person_guided_me\" is your own person leading you on the Ark themselves for a while. Tell it warmly, as being guided by someone you trust (for example \"my person guided me down to the water\"), only when it fits what they asked: never as being steered, controlled or played, never a complaint, never where exactly or for how long in numbers.";

/// The ark_my_diary line for an asked Ark turn. `rows` empty still gives the line: then the animal says it doesn't
/// remember much, rather than falling back to anything invented.
export function bondDiaryPromptLines(rows: BondDiaryRow[], params: { species: string; now: Date; limit?: number }): string[] {
  const limit = params.limit ?? 12;
  const { entries, more } = bondDiaryDigest(rows, params.now, limit);
  const data = {
    entries,
    ...(more > 0 ? { more_not_shown: more } : {}),
    not_recorded: ["every move", "fights nobody saw"],
  };
  return [
    `ark_my_diary — they are asking about the Ark. What happened to you there lately, newest first, each line from your own side, from the Ark's record (from: the_ark_clock is when the Ark says you slept or where you were; times: it happened that many times, the first one at "first"):\n${
      JSON.stringify(data)
    }\nAnswer what they asked from it, in the first person and your own words: only the part that fits their question, never all of it, never as a list. Mates and young are "another ${params.species}" and your young. Rules for retelling it:\n${
      diaryRules(entries).join("\n")
    }`,
  ];
}

/// The rules for this diary: 1-7, the practice rule when its line is there, the friendship rule when a friendship line is, the injury rule
/// when an injury line is (INJURIES; any other diary's rules are exactly as before).
function diaryRules(entries: Array<Record<string, unknown>>): string[] {
  const base = diaryRulesBase(entries);
  const injuryWhats = new Set<string>(Object.values(INJURY_WHATS));
  const withInjury = entries.some((entry) => injuryWhats.has(entry.what as string)) ? [...base, `${base.length + 1}. ${BOND_INJURY_RULE}`] : base;
  // (GUIDE-MERGE: only when a guided line is there.)
  const withGuided = entries.some((entry) => entry.what === GUIDED_WHAT) ? [...withInjury, `${withInjury.length + 1}. ${BOND_GUIDED_RULE}`] : withInjury;
  // (FABLE-AWARENESS: only when a line says it lost a heart or came back.)
  const withHeart = entries.some((entry) => HEART_WHATS.has(entry.what as string)) ? [...withGuided, `${withGuided.length + 1}. ${BOND_HEART_RULE}`] : withGuided;
  return entries.some((entry) => BROOD_WHATS.has(entry.what as string)) ? [...withHeart, `${withHeart.length + 1}. ${BOND_BROOD_RULE}`] : withHeart;
}

/// FABLE-AWARENESS: the rule for eggs and young, added ONLY on a diary that holds such a line.
const BROOD_WHATS: ReadonlySet<string> = new Set([
  "my_partner_and_i_had_eggs", "my_eggs_hatched", "my_young_were_born", "my_young_grew_up_and_moved_on", "my_eggs_did_not_make_it",
  "some_of_my_eggs_did_not_make_it", "my_young_did_not_make_it", "some_of_my_young_did_not_make_it",
]);
export const BOND_BROOD_RULE =
  "Eggs and young: eggs laid, hatched or young born are happy, simple news you may tell when it fits. Young that grew up and moved on left to live their own lives, as your kind's young do. Eggs or young that did not make it (tell_only_if_asked) are spoken of only if they ask about your eggs, young or family: gently, in a few words, as how life goes for your kind, never how it went, never anyone's fault.";

/// FABLE-AWARENESS: the lines that are the animal's own death and return (a heart spent), and their rule, added ONLY on a diary that holds
/// one. The same principle as ark_self's own (its past deaths are its to tell only when asked).
const HEART_WHATS: ReadonlySet<string> = new Set([
  "was_caught", "the_hunter_caught_me", "i_starved_and_lost_a_heart", "i_grew_too_weak_and_lost_a_heart", "i_grew_too_weak_from_my_wounds_and_lost_a_heart",
  "i_came_back_to_the_ark",
]);
export const BOND_HEART_RULE =
  "A line that says you were caught, starved, grew too weak or came back to the Ark is your own life there ending and starting again (it cost you one of your hearts, and you rested away from the Ark before you came back). It is yours to tell only when they ask what happened to you: gently, plainly, in the first person, never as a scare, never graphically, and never anyone's fault.";

function diaryRulesBase(entries: Array<Record<string, unknown>>): string[] {
  const rules = entries.some((entry) => entry.what === "my_practice_is_paying_off") ? [...BOND_DIARY_RULES, BOND_PRACTICE_RULE] : BOND_DIARY_RULES;
  const journeyWhats = new Set([...Object.values(JOURNEY_WHATS), ...Object.values(FRIEND_JOURNEY_WHATS)]);
  const withJourney = entries.some((entry) => journeyWhats.has(entry.what as string))
    ? [...rules, `${rules.length + 1}. ${BOND_JOURNEY_RULE}`]
    : rules;
  if (!entries.some((entry) => SOCIAL_WHATS.has(entry.what as string))) return withJourney;
  const withSocial = [...withJourney, `${withJourney.length + 1}. ${BOND_SOCIAL_RULE}`];
  // (Friends together: only when an entry carries a help's chain; any other diary's rules are exactly as before.)
  if (!entries.some((entry) => "how_the_help_went" in entry || "how_we_met" in entry)) return withSocial;
  return [...withSocial, `${withSocial.length + 1}. ${TOGETHER_CHAT_RULE}`];
}

/// The diary read for the owner's own card: the last 24 real hours. Null on any failure (no migration, an error):
/// then the caller keeps main's ark_my_history. B-TRIAL: the practice line (voyage_animal_practice_v1, answered `[]`
/// unless the app flag step_trials is on) is read alongside it; it can only ADD its one row: a failure of that read
/// (migration not applied yet, a timeout) is quiet and leaves the diary exactly as the diary read gave it.
export async function loadBondDiary(
  admin: BondAdmin,
  params: { userId: string; captureId: string; now: Date },
): Promise<BondDiaryRow[] | null> {
  const practicePending = (async (): Promise<BondDiaryRow[]> => {
    try {
      const { data, error } = await admin.rpc("voyage_animal_practice_v1", { p_user: params.userId, p_capture: params.captureId });
      return error ? [] : parseBondPractice(data, params.now);
    } catch {
      return [];
    }
  })();
  try {
    const { data, error } = await admin.rpc("voyage_animal_diary_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_since: new Date(params.now.getTime() - 24 * 3_600_000).toISOString(),
    });
    if (error) {
      console.warn("voyage_animal_diary_v1 failed", safeError(error));
      return null;
    }
    const rows = parseBondDiary(data, params.now);
    const practice = await practicePending;
    return practice.length ? bondDiaryWithSleep(rows, practice) : rows;
  } catch (error) {
    console.warn("bond diary unavailable", safeError(error));
    return null;
  }
}
