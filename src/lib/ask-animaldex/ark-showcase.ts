// Web twin of AnimalDex supabase/functions/_shared/ark-showcase.ts (hand-adapted: the imports, and no usage log: the web's
// small calls (the crisis check) keep none). Keep the two in step.
// Ark showcase (lane SHOWCASE, owner 2026-12-18: "would be good to showcase to the user what it's capable of somehow, like
// even a 'hi' should send like a selfie of the animal").
//
// Server only: no app update, so it reaches the web, iOS 3.5+ and 3.6 alike (the clients already draw the snap fence and the
// follow-up chips). Two things, both in the animal's own chat, both behind what ark_snaps already gates:
//
//   1. A hello always carries the animal's photo of itself (ark-snap.ts: arkSnapPrompt's `selfie`, and the stream's `ensure`),
//      unless the chat already sent one in the last 3 hours. This file answers the two questions that needs:
//        - was a photo sent in this chat lately? (loadArkThreadFacts: the thread the server keeps, animal_chat_messages;
//          the request's own history stands in only for a person who keeps no history on the server);
//        - is their message a hello? (requestGreetingCheck: a small model reads it, in any language, slang or emoji; no
//          phrase list decides anything, owner rule 2026-10-28). The app's own hello (`greeting: true`) needs no read.
//   2. On the first hello of the day, and the first time they ever talk, the animal ends its reply with 1-3 chips, each
//      something that works for THIS animal right now: one order from its own kind's signature moves (the Orders catalog,
//      generated from the species data), "who's your best friend" when it has one, and "show me what you see" when its own
//      view can be shot. The chips go out as the reply's follow-up lines (what every client already draws as chips, a tap
//      sends the words as their message). The server picks WHAT and gives the English seed; the animal writes the words in the
//      person's language, as it does for every follow-up (planShowcaseChips, showcaseChipLines). If it writes none, the
//      seeds go out as they are, never a blank.
//
// Pure apart from the reads it is handed. Nothing here runs unless an Ark snap offer exists (the owner's own card, a client
// that lists "snap", ark_snaps on): every other turn is byte-for-byte what it was.

import { anthropicClient } from "@/lib/anthropic-keys";
import { ARK_SNAP_FENCE, ARK_SNAP_SENT_MINUTES, arkSnapSentInConversation } from "@/lib/ask-animaldex/ark-snap";
import { catalogActsOf } from "@/lib/ask-animaldex/ark-orders/acts";
import { mayOffer } from "@/lib/ask-animaldex/ark-orders/kept-offers";
import { speciesRow } from "@/ark-scene/will/species";
import orderActs from "@/lib/ask-animaldex/ark-orders/order-acts.json";

// ---------------------------------------------------------------------------
// The thread's facts
// ---------------------------------------------------------------------------

/// What the server keeps of this one-to-one thread (animal_chat_messages, docs/chat-sync/SPEC.md).
export type ArkThreadFacts = {
  /// Minutes since the animal last sent a photo of the Ark in this thread, when that was within 3 hours; else null.
  snapSentMinutes: number | null;
  /// When the animal last spoke in this thread (ISO); null when it never has.
  lastAnimalAt: string | null;
};

/// The slice of a supabase-js client the thread read needs (a test hands it a stub).
// deno-lint-ignore no-explicit-any
export type ArkThreadAdmin = { from: (table: string) => any };

/// One bounded read each (the thread's index is user, thread, newest first; a thread keeps at most 120 messages):
/// the newest reply that carried a snap fence in the last 3 hours, and the newest reply at all. Null on any failure
/// (then the request's own history stands in, ark-snap.ts arkSnapSentInConversation).
export async function loadArkThreadFacts(
  admin: ArkThreadAdmin,
  params: { userId: string; captureId: string; now: Date },
): Promise<ArkThreadFacts | null> {
  try {
    const thread = `capture:${params.captureId.toLowerCase()}`;
    const since = new Date(params.now.getTime() - ARK_SNAP_SENT_MINUTES * 60_000).toISOString();
    const base = () =>
      admin.from("animal_chat_messages").select("created_at").eq("user_id", params.userId).eq("thread_key", thread)
        .eq("role", "assistant");
    const [sent, last] = await Promise.all([
      base().gte("created_at", since).like("body", `%${ARK_SNAP_FENCE}%`).order("created_at", { ascending: false }).limit(1),
      base().order("created_at", { ascending: false }).limit(1),
    ]);
    if (sent?.error || last?.error) return null;
    const sentAt = firstDate(sent?.data);
    const lastAt = firstDate(last?.data);
    const minutes = sentAt ? Math.max(0, Math.floor((params.now.getTime() - sentAt.getTime()) / 60_000)) : null;
    return {
      snapSentMinutes: minutes != null && minutes <= ARK_SNAP_SENT_MINUTES ? minutes : null,
      lastAnimalAt: lastAt ? lastAt.toISOString() : null,
    };
  } catch (error) {
    console.warn("ark thread facts unavailable", error instanceof Error ? error.message : String(error));
    return null;
  }
}

function firstDate(data: unknown): Date | null {
  const row = Array.isArray(data) ? data[0] : null;
  const value = row && typeof row === "object" ? (row as Record<string, unknown>).created_at : null;
  const date = typeof value === "string" ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

/// Whether a photo of the animal already went out in this chat in the last 3 hours. The thread the server keeps says;
/// when it cannot (a person who keeps no history on the server, or the read failed) the request's own recent turns do:
/// the safe side, one photo fewer rather than two.
export function arkSnapSentLately(
  thread: ArkThreadFacts | null,
  history: Array<{ role: string; content: unknown }> | null | undefined,
  historySync: boolean | null | undefined,
): boolean {
  if (thread && historySync !== false) return thread.snapSentMinutes != null;
  return arkSnapSentInConversation(history);
}

/// Their local day, as a number: the day the instant falls on at `utcOffsetMinutes` east of UTC.
function dayOf(date: Date, utcOffsetMinutes: number): number {
  return Math.floor((date.getTime() + utcOffsetMinutes * 60_000) / 86_400_000);
}

export type ArkFirstness = { firstEver: boolean; firstOfDay: boolean };

/// Is this the first time the animal speaks to them today, or ever? From the thread when the server keeps it, else from
/// the request's own history (none at all = first).
export function arkFirstness(params: {
  thread: ArkThreadFacts | null;
  history: Array<{ role: string }> | null | undefined;
  historySync: boolean | null | undefined;
  now: Date;
  utcOffsetMinutes: number;
}): ArkFirstness {
  const animalTurns = (params.history ?? []).filter((turn) => turn.role === "assistant").length;
  if (!params.thread || params.historySync === false) {
    return { firstEver: animalTurns === 0, firstOfDay: animalTurns === 0 };
  }
  const last = params.thread.lastAnimalAt ? new Date(params.thread.lastAnimalAt) : null;
  if (!last || !Number.isFinite(last.getTime())) return { firstEver: animalTurns === 0, firstOfDay: animalTurns === 0 };
  return { firstEver: false, firstOfDay: dayOf(last, params.utcOffsetMinutes) < dayOf(params.now, params.utcOffsetMinutes) };
}

// ---------------------------------------------------------------------------
// Is their message a hello? A small model reads it (no phrase list, any language)
// ---------------------------------------------------------------------------

/// The longest message that is read: a hello is short; anything longer is a question or a story.
export const GREETING_READ_MAX_CHARS = 60;

export function buildGreetingCheckPrompt(message: string): string {
  return [
    "A person has just written this to an animal in a chat app:",
    `<message>${message.replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200)}</message>`,
    "",
    "Is the whole message a hello: a greeting, with at most a how-are-you or the animal's name or a wave? In any language,",
    "in slang, or as emoji ('hi', 'hey luna', 'yo', 'sup', 'hola', 'konnichiwa', 'good morning', 'hru', a wave). A message that",
    "also asks for something, asks a question, tells a problem or says anything more is not a hello. Thanks, laughs, goodbyes",
    "and 'ok' are not a hello.",
    "",
    'Return JSON only, on one line: {"greeting": true} or {"greeting": false}',
  ].join("\n");
}

/// The first {...} of a model's text as a record (the model may fence it), or null.
function jsonRecord(text: string): Record<string, unknown> | null {
  const match = /\{[^{}]*\}/.exec(text);
  if (!match) return null;
  try {
    const value = JSON.parse(match[0]);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export function parseGreetingCheck(raw: Record<string, unknown>): boolean | null {
  return typeof raw.greeting === "boolean" ? raw.greeting : null;
}

/// True / false when the model answered; null on any failure or timeout (then the animal judges it itself, as before).
export async function requestGreetingCheck(params: {
  apiKey: string;
  model: string;
  message: string;
  timeoutMs?: number;
  /// For tests.
  fetchImpl?: typeof fetch;
}): Promise<boolean | null> {
  try {
    const client = anthropicClient({
      apiKey: params.apiKey,
      fetch: (input, init) => (params.fetchImpl ?? fetch)(input, init),
      timeout: params.timeoutMs ?? 2_500,
      maxRetries: 0,
    });
    const response = await client.messages.create({
      model: params.model,
      max_tokens: 24,
      thinking: { type: "disabled" as const },
      messages: [{ role: "user" as const, content: buildGreetingCheckPrompt(params.message) }],
    });
    const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
    const raw = jsonRecord(text);
    return raw ? parseGreetingCheck(raw) : null;
  } catch (error) {
    console.warn("greeting read failed", error instanceof Error ? error.message : String(error));
    return null;
  }
}

/// What the turn does about a hello.
///   hello: true when it is a hello (the app's own, or the read said so), false when the read said it is not, null when unknown.
///   selfie: the photo goes with the reply, every time (ark-snap.ts `selfie`).
export type ArkShowcaseTurn = { hello: boolean | null; selfie: boolean };

export function arkShowcaseTurn(params: { appHello: boolean; read: boolean | null; sentLately: boolean }): ArkShowcaseTurn {
  const hello = params.appHello ? true : params.read;
  return { hello, selfie: hello === true && !params.sentLately };
}

// ---------------------------------------------------------------------------
// The chips
// ---------------------------------------------------------------------------

export type ShowcaseChipKind = "order" | "friend" | "view";

/// One thing the animal can show of itself right now. `seed` is the English fallback and the meaning the animal words in the
/// person's language; `means` is the plain-English reading for the animal.
export type ShowcaseChip = { kind: ShowcaseChipKind; seed: string; means: string };

export type ShowcaseChipInput = {
  /// The animal's name as they know it (the card's nickname, else its kind's name).
  name: string;
  /// Orders are on for this account and the animal is alive and aboard.
  ordersReady: boolean;
  /// The kind's slug (the Orders catalog key), for its own moves.
  speciesSlug: string | null;
  /// Where it lives now (self facts: house, farm, zoo, or its land): only a move it can be seen doing there is offered.
  home?: string | null;
  zone?: string | null;
  /// Its strongest living friend on the Ark (self facts), when it has one.
  bestFriend: { name: string } | null;
  /// Its own view can be shot now (the Ark snap offer is on).
  viewPossible: boolean;
  /// What varies the pick from day to day: the card and the day.
  seedKey: string;
  max?: number;
};

/// How many kinds hold each catalog act (so its own moves can be told from the ones every animal has).
let rarity: Map<string, number> | null = null;
function actRarity(): Map<string, number> {
  if (rarity) return rarity;
  const counts = new Map<string, number>();
  const rows = (orderActs as unknown as { species: Record<string, string> }).species;
  for (const row of Object.values(rows)) {
    for (const part of row.split(",")) {
      const [id, flag] = part.split(":");
      if (id && flag?.startsWith("s")) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  rarity = counts;
  return counts;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/// One of THIS kind's own signature moves (the Orders catalog, generated from the species data): the rarer half first, so a
/// cat's pounce comes before the groom every kind has; which of them varies by card and day. Null when it could show none.
export function signatureMoveFor(slug: string | null, seedKey: string, where: { home?: string | null; zone?: string | null } = {}): { id: string; gloss: string } | null {
  const acts = catalogActsOf(slug).filter((act) => act.kind === "signature" && !act.youngOnly && mayOffer({ species: { slug: slug!, family: speciesRow(slug!)?.family }, ...where }, act.id));
  if (acts.length === 0) return null;
  const counts = actRarity();
  const ranked = [...acts].sort((a, b) => (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0) || a.id.localeCompare(b.id));
  const pool = ranked.slice(0, Math.max(2, Math.ceil(ranked.length / 2)));
  const pick = pool[hash(seedKey) % pool.length];
  return { id: pick.id, gloss: pick.gloss ?? pick.id.replace(/^defence\./, "").replace(/_/g, " ") };
}

/// Up to `max` chips, each only because it works for this animal now. No fixed list: nothing is offered that its own data
/// and state do not back (owner 11-30).
export function planShowcaseChips(input: ShowcaseChipInput): ShowcaseChip[] {
  const chips: ShowcaseChip[] = [];
  const name = input.name.replace(/[\r\n*_`[\]<>#"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "it";
  if (input.ordersReady) {
    const move = signatureMoveFor(input.speciesSlug, input.seedKey, input);
    if (move) {
      chips.push({ kind: "order", seed: `Ask ${name} to ${move.gloss}`, means: `they ask you to do this, a move of your own kind: ${move.gloss}` });
    }
  }
  if (input.bestFriend) {
    chips.push({ kind: "friend", seed: "Who's your best friend?", means: "they ask who your best friend on the Ark is" });
  }
  if (input.viewPossible) {
    chips.push({ kind: "view", seed: "Show me what you see", means: "they ask you to show them what you see right now, from your own eyes" });
  }
  return chips.slice(0, Math.max(1, input.max ?? 3));
}

/// The prompt lines for the turn (the uncached user turn: the cached blocks never carry them).
export function showcaseChipLines(chips: readonly ShowcaseChip[]): string[] {
  if (chips.length === 0) return [];
  return [
    [
      `showcase_chips — this is the first hello of their day with you (or the first time you talk at all), so show them what you can do. After your reply and the follow-up marker, write EXACTLY these ${chips.length} line${chips.length === 1 ? "" : "s"} as your follow-up lines, in this order, instead of your usual ones: each in THEIR language, worded as the person would say it to you (at most 6 words; a tap sends it as their message), no numbering, nothing added:`,
      JSON.stringify(chips.map((chip) => ({ english: chip.seed, they_mean: chip.means }))),
      "Write no NEXT line this time. Your reply itself stays as short as the rules say: these lines are the showing.",
    ].join("\n"),
  ];
}

/// What goes out as the follow-ups when the animal wrote none: the English seeds.
export function showcaseFallbackFollowUps(chips: readonly ShowcaseChip[]): string[] {
  return chips.map((chip) => chip.seed);
}

/// The follow-ups an animal wrote, or, when it wrote none, the ones the server planned (the first hello's chips). A reply with
/// no words gets none.
export function withFallbackFollowUps(
  split: { answer: string; followUps: string[] },
  fallback: string[] | undefined,
): { answer: string; followUps: string[] } {
  return split.followUps.length === 0 && split.answer.trim() && fallback && fallback.length > 0
    ? { ...split, followUps: fallback.slice(0, 3) }
    : split;
}
