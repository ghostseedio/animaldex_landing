// Web twin of AnimalDex supabase/functions/_shared/ark-self-recent.ts (app commit 2bb903909). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// CHAT-ARK-MEMORY (owner 2026-12-21: "seems to have forgotten about the ark incident"): on every turn of the owner's own card
// thread, the animal stays true to its own current Ark state and its recent incidents, whatever the chat history window holds.
//
// Before: the every-turn state line (voyage_chat_self_facts) carried no injury (health "well", not_recorded ["moves", "fights"]),
// and the diary that does hold the fight and the injury (voyage_animal_diary_v1) was read only when the turn read said the
// message was about the Ark. "hows your face" and "what about the russian tortoise" were not, so the animal denied its own fight.
//
// Now one small line, `ark_my_recent`, from the engine's own record:
//   - hurt_now: its open injuries (voyage_animal_injuries_v1, the same read as the Ark panel), where, how, with what kind, how
//     bad, when it heals (with its care), whether its human looked after it today;
//   - lately: the notable diary rows of the last 48 real hours (fights, escapes, perils, broods, moves home; not sleep, place,
//     orders or meals it caught), at most 6, each from its own side (bondDiaryDigest: closed words, repeats as one line, what
//     happened to itself first);
//   - i_told_them: the Ark incident notes it sent in that window (animal_messages kind ark_peril: closed server words, no names).
// Facts and a principle only (no-hardcoded-replies). Nothing to say: no line. Any read failing: that part is left out.
import { arkMealAgo } from "@/lib/ask-animaldex/ark-chat-mention";
import { type BondDiaryRow, bondDiaryDigest, bondOtherAnimal, ORDER_DIARY_KINDS, orderRowFact, parseBondDiary } from "@/lib/ask-animaldex/ark-bond";
import { healDayOf } from "@/lib/ask-animaldex/ark-injury-effects";
import { CARE_DAYS_MOST, type InjuryCareRead, type InjuryRead, parseInjuryCareRead, parseInjuryRead, REST_DAYS_MOST } from "@/lib/ask-animaldex/ark-injuries";
import { safeError } from "@/lib/ask-animaldex/safe-log";

/** Ark days in one real day (365 Ark days = 14 real days). */
const ARK_DAYS_PER_REAL_DAY = 365 / 14;
export const ARK_RECENT_WINDOW_HOURS = 48;
const LATELY_LIMIT = 6;
const NOTES_LIMIT = 2;
const NOTE_MAX = 300;

/// Diary kinds that are routine, not incidents: never in `lately`.
const ROUTINE_KINDS: ReadonlySet<string> = new Set([
  "place", "slept", "practice", "guided", "intent_followed", "intent_void", ...ORDER_DIARY_KINDS,
]);

type QueryResult = { data: unknown; error: { message: string } | null };
type Query = PromiseLike<QueryResult> & {
  eq(column: string, value: unknown): Query;
  gte(column: string, value: unknown): Query;
  order(column: string, opts: { ascending: boolean }): Query;
  limit(n: number): Query;
};
export type ArkRecentAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<QueryResult>;
  from: (table: string) => { select: (columns: string) => Query };
};

export type ArkRecentNote = { at: string; body: string };
/// (care: phase 2, voyage_animal_injury_care_v1: its care and rest days and how its person cared for it today; absent or null: left out.)
export type ArkRecent = {
  diary: BondDiaryRow[];
  injuries: InjuryRead | null;
  notes: ArkRecentNote[];
  care?: InjuryCareRead | null;
  /// FABLE-AWARENESS: the last orders its person gave it (the orders state read's 48 h, newest first; ark-orders/store.ts OrderRecord).
  /// That read was made "for retelling outcomes" on every owner turn and never reached a prompt: asked "did you do what I asked?",
  /// the animal had nothing to answer from unless the turn read as an Ark question and the order had reached the engine.
  orders?: ArkRecentOrder[] | null;
};
export type ArkRecentOrder = {
  act: string;
  decision: string;
  reasons: string[];
  outcome: string | null;
  settleReason: string | null;
  claimChecked: boolean | null;
  createdAt: string | null;
};

const ORDERS_LIMIT = 3;

/// What they asked it to do and what came of it, newest first: the act as plain words (its own code, dots and underscores as
/// spaces) and the outcome as the diary's own fact key (orderRowFact); an order it took that has not been settled yet says so.
export function askedFacts(orders: ArkRecentOrder[] | null | undefined, now: Date, limit = ORDERS_LIMIT): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const o of orders ?? []) {
    const at = o.createdAt && Number.isFinite(Date.parse(o.createdAt)) ? o.createdAt : null;
    const asked = /^[a-z][a-z0-9._]{0,39}$/.test(o.act) ? o.act.replace(/[._]+/g, " ") : null;
    if (!at || !asked || now.getTime() - Date.parse(at) > ARK_RECENT_WINDOW_HOURS * 3_600_000) continue;
    const came = orderRowFact({ decision: o.decision, reasons: o.reasons, outcome: o.outcome, settle_reason: o.settleReason, claim_checked: o.claimChecked }) ??
      (o.decision === "accept" || o.decision === "own_way" ? "said_yes_and_it_is_not_finished_yet" : null);
    if (!came) continue;
    out.push({ when: arkMealAgo(at, now), you_asked: asked, what_came_of_it: came });
    if (out.length >= limit) break;
  }
  return out;
}

/// The three reads, side by side. Each one failing is quiet and leaves its part empty.
export async function loadArkRecent(
  admin: ArkRecentAdmin,
  /// animalId: the card's Ark animal, or a promise of it (the self facts read), so the diary and notes reads start at once.
  params: { userId: string; captureId: string; animalId: string | null | PromiseLike<string | null>; now: Date },
): Promise<ArkRecent> {
  const since = new Date(params.now.getTime() - ARK_RECENT_WINDOW_HOURS * 3_600_000).toISOString();
  const quiet = <T>(p: PromiseLike<T>, fallback: T, label: string): Promise<T> =>
    Promise.resolve(p).catch((error) => {
      console.warn(`ark recent ${label} unavailable`, safeError(error));
      return fallback;
    });
  const diaryPending = quiet(
    admin.rpc("voyage_animal_diary_v1", { p_user: params.userId, p_capture: params.captureId, p_since: since })
      .then((r) => (r.error ? [] : parseBondDiary(r.data, params.now))),
    [] as BondDiaryRow[],
    "diary",
  );
  const injuriesPending = quiet(
    Promise.resolve(params.animalId).then((animalId) =>
      animalId
        ? admin.rpc("voyage_animal_injuries_v1", { p_user: params.userId, p_animal: animalId, p_locale: "en" })
          .then((r) => (r.error ? null : parseInjuryRead(r.data)))
        : null
    ),
    null as InjuryRead | null,
    "injuries",
  );
  const notesPending = quiet(
    admin.from("animal_messages").select("body, created_at")
      .eq("user_id", params.userId).eq("capture_id", params.captureId).eq("kind", "ark_peril")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(NOTES_LIMIT)
      .then((r) => (r.error ? [] : parseArkRecentNotes(r.data))),
    [] as ArkRecentNote[],
    "notes",
  );
  const carePending = quiet(
    Promise.all([Promise.resolve(params.animalId), injuriesPending]).then(([animalId, injuries]) =>
      animalId && injuries?.own && injuries.open.some((i) => !i.perm)
        ? admin.rpc("voyage_animal_injury_care_v1", { p_user: params.userId, p_animal: animalId })
          .then((r) => (r.error ? null : parseInjuryCareRead(r.data)))
        : null
    ),
    null as InjuryCareRead | null,
    "care",
  );
  const [diary, injuries, notes, care] = await Promise.all([diaryPending, injuriesPending, notesPending, carePending]);
  return { diary, injuries, notes, care };
}

/// animal_messages rows as notes: the body cut to one short paragraph, no links or @handles.
export function parseArkRecentNotes(data: unknown): ArkRecentNote[] {
  const out: ArkRecentNote[] = [];
  for (const row of Array.isArray(data) ? data : []) {
    const r = row && typeof row === "object" ? row as Record<string, unknown> : null;
    const at = typeof r?.created_at === "string" && Number.isFinite(Date.parse(r.created_at)) ? r.created_at : null;
    const body = typeof r?.body === "string"
      ? r.body.replace(/https?:\S+|www\.\S+|(^|\s)@[\p{L}\p{N}_.]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX)
      : "";
    if (at && body) out.push({ at, body });
  }
  return out.slice(0, NOTES_LIMIT);
}

const real = (arkDays: number) => arkDays / ARK_DAYS_PER_REAL_DAY;

/// When an open injury heals, in words (its care counted), or that it will not fully heal.
export function healsInWords(arkDaysLeft: number | null): string {
  if (arkDaysLeft === null) return "will_not_fully_heal";
  const days = real(Math.max(0, arkDaysLeft));
  if (days < 1) return "within a real day";
  if (days < 1.5) return "in about a real day";
  return `in about ${Math.round(days)} real days`;
}

const HOW: Record<string, string> = {
  lucky_escape: "it_caught_me_but_i_pulled_free",
  escaped: "a_hunter_came_at_me_and_i_got_away",
  meal: "my_prey_fought_back",
  scuffle: "a_fight",
  fire: "a_fire",
  flood: "a_flood",
};

/// The open injuries as prompt facts, newest first (closed words and kind names only).
export function hurtNowFacts(read: InjuryRead | null, care: InjuryCareRead | null = null): Array<Record<string, unknown>> {
  if (!read) return [];
  return read.open.slice(0, 3).map((i) => {
    const end = healDayOf(i);
    const how = (i.from && HOW[i.from]) ?? (i.cause === "fought_back" ? HOW.meal : i.cause === "fight" ? HOW.scuffle : i.cause === "fire" ? HOW.fire
      : i.cause === "flood" ? HOW.flood : null);
    const by = i.byName && i.cause !== "fire" && i.cause !== "flood" ? bondOtherAnimal({ otherKind: i.byName, otherSex: null }) : null;
    return {
      where: i.region === "flank" ? "side" : i.region,
      ...(how ? { how } : {}),
      ...(by ? { with: by } : {}),
      how_bad: i.sev < 0.3 ? "minor" : i.sev < 0.6 ? "serious" : "severe",
      ...(i.fx.hunt > 0.05 ? { harder_for_now: "hunting" } : i.fx.pace > 0.05 ? { harder_for_now: "moving_fast" } : i.fx.vision > 0.05 ? { harder_for_now: "seeing" } : {}),
      heals: healsInWords(end === null ? null : end - read.arkDay),
      ...(read.supportedToday && !i.perm && care?.caredToday !== "trial" ? { my_human_looked_after_me_today: true } : {}),
      // (Phase 2: a Trial done together today counted as its care; and how many care and rest days have helped it heal.)
      ...(!i.perm && care?.caredToday === "trial" ? { a_trial_we_did_together_today_counted_as_care: true } : {}),
      ...(!i.perm ? careCounts(care, i.k, i.region) : {}),
    };
  });
}

/// Its care and rest days for one injury (each helps it heal faster, up to the engine's caps), when the care read has it.
function careCounts(care: InjuryCareRead | null, k: number, region: string): Record<string, unknown> {
  const row = care?.open.find((c) => c.k === k && c.region === region);
  if (!row) return {};
  return {
    days_my_human_cared_for_me: `${Math.min(row.careDays, CARE_DAYS_MOST)} of ${CARE_DAYS_MOST}`,
    times_i_rested_for_it: `${Math.min(row.restDays, REST_DAYS_MOST)} of ${REST_DAYS_MOST}`,
  };
}

/// The notable diary rows of the window, newest first, from its own side.
/// FABLE-AWARENESS (2026-12-22): through the diary's digest (ark-bond.ts bondDiaryDigest), so a row the diary has no words for from
/// this animal's side is never passed raw (a hunter was told its prey's perils as its own), the same warning passed on ten times
/// is one line, and when more than six lines are left the ones that happened to its own body, family, friends and home come first.
export function latelyFacts(rows: BondDiaryRow[], now: Date, limit = LATELY_LIMIT): Array<Record<string, unknown>> {
  const notable = rows.filter((row) =>
    row.source === "recorded" && !ROUTINE_KINDS.has(row.kind) && !(row.kind === "meal" && row.role === "actor")
  );
  return bondDiaryDigest(notable, now, limit).entries;
}

/// The rule that goes with the line: the facts override the history window and the "not recorded" notes.
export const ARK_RECENT_RULE =
  "Stay true to these on every reply, whatever the chat above shows: never deny, forget or contradict them. If they ask how you are, or about a part of you that is hurt, the injury is part of your answer; if they name an animal in them, you remember what happened with it; if they ask whether you did what they asked, answer from they_asked_me. Otherwise they are background and you need not bring them up. Gently and simply, never graphically; resting and your human's care help you heal. A line marked tell_only_if_asked (a friend gone, eggs or young that did not make it), and a line that says you were caught, starved, grew weak or came back to the Ark, is told only when they ask about it. They come before any \"not recorded\" note and before anything you would guess from your kind.";

/// FABLE-AWARENESS: the same rule for a voice call, in a few words.
export const ARK_RECENT_RULE_CALL =
  "Stay true to these: never deny or contradict them. Asked how you are or about a hurt part, the injury is part of your answer; a friend gone, lost eggs or young, or a time you were caught or came back, only if they ask. Otherwise do not bring them up. Gently, never graphically.";

/// The ark_my_recent line, or [] when there is nothing recent to stay true to.
/// `call` (FABLE-AWARENESS): a voice call gets the same facts cut short (two injuries, four lines of lately, its newest note) and the
/// rule in a few words, so a call's prompt stays small.
export function arkRecentPromptLines(recent: ArkRecent | null, now: Date, opts: { call?: boolean } = {}): string[] {
  if (!recent) return [];
  const call = opts.call === true;
  const hurt = hurtNowFacts(recent.injuries, recent.care ?? null).slice(0, call ? 2 : 3);
  const lately = call ? latelyFacts(recent.diary, now, 4) : latelyFacts(recent.diary, now);
  const told = recent.notes.slice(0, call ? 1 : NOTES_LIMIT).map((note) => ({ when: arkMealAgo(note.at, now), said: note.body }));
  const asked = askedFacts(recent.orders, now, call ? 2 : ORDERS_LIMIT);
  if (!hurt.length && !lately.length && !told.length && !asked.length) return [];
  const data = {
    ...(hurt.length ? { hurt_now: hurt } : {}),
    ...(lately.length ? { lately } : {}),
    ...(told.length ? { i_told_them: told } : {}),
    ...(asked.length ? { they_asked_me: asked } : {}),
  };
  return [
    `ark_my_recent — true things that happened to you on the Ark in the last two days and how you are because of them, from the Ark's own record (i_told_them: what you yourself told them about it; they_asked_me: what they asked you to do there and what came of it; times: it happened that many times):\n${
      JSON.stringify(data)
    }\n${call ? ARK_RECENT_RULE_CALL : ARK_RECENT_RULE}`,
  ];
}
