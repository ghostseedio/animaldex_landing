// Web twin of AnimalDex supabase/functions/_shared/call-order-read.ts (app commit b00c80064). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// VOICE-CONTROL (owner 2026-12-22: "voice mode and controlling ... audit and improve and fill gaps").
///
/// A live call has no turn read (its voice must start at once), so an order said aloud was understood only when its words alone
/// parsed as a plain imperative (animal-order-words.ts, read before the kind's own acts were known). Said naturally ("hey, why don't
/// you go hide", "I think you should rest now", "go hunting", "would you go for a swim") nothing happened on the Ark, and nothing told
/// the animal so: it could talk as if it had gone.
///
/// Now: a call turn whose words MAY be an order (mayBeOrder: an act, a verb of going or a danger word anywhere in a short sentence)
/// and are not already a plain imperative is read by one small model call, started the moment the request arrives, beside the turn's
/// loads. It answers only whether this is an order and which of the kind's own acts, in the closed shape the typed chat's turn read
/// fills (ark-orders/parse.ts RawOrder), so everything after it (the judge, the order row, the card, the reply) is the typed chat's.
/// Every other call turn asks nothing and starts as fast as before.
///
/// (Since 26 December a typed message asks the same question, beside its own read: typed-order-read.ts.)
///
/// The read decides when it answers; when it fails or runs out of time the words stand in, as before. Never in practice guiding
/// (callOrderAllowed), never outside the owner's own card thread with Orders on (the same gates as a typed order).
///
/// Pure but for the injected model call: the web chat carries the same file.

import type { OrderVocabulary } from "@/lib/ask-animaldex/ark-orders/acts";
import { parseRawOrder, type RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";

/// The read answers within this or the words stand in (a call never waits longer for it).
export const CALL_ORDER_READ_MS = 1_800;
export const CALL_ORDER_READ_FEATURE = "call_order_read";

export type CallOrderRead = {
  /// The order they gave, or null: the read says this is talk, not an order.
  order: RawOrder | null;
};

export type CallOrderReadInput = {
  vocabulary: OrderVocabulary;
  /// What speech recognition heard.
  message: string;
  /// The animal's kind ("Red Fox") and what it last said on the call, for "yes, do that".
  animalName?: string | null;
  lastAnimalLine?: string | null;
  /// Written in the chat, not said aloud (typed-order-read.ts).
  typed?: boolean;
};

function clip(text: string, most: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > most ? `${flat.slice(0, most)}…` : flat;
}

/// The prompt: one closed question, the kind's own acts and places, what was said.
export function callOrderReadPrompt(input: CallOrderReadInput): string {
  const last = input.lastAnimalLine ? clip(input.lastAnimalLine, 300) : "";
  const theirs = input.animalName ? `their ${clip(input.animalName, 60)}` : "their animal";
  return [
    ...(input.typed
      ? [
        `Someone is writing to ${theirs}, which lives on the Ark, a shared world where they can watch it.`,
        "They write in any language, short, with slang and typos.",
      ]
      : [
        `Someone is on a live voice call with ${theirs}, which lives on the Ark, a shared world.`,
        "Speech recognition wrote down what they just said; it may have misheard a word, and it may be in any language.",
      ]),
    "Decide one thing only: are they telling the animal to DO something on the Ark now (move, perform, eat, rest, hide, warn",
    "others, go somewhere, go to another animal)? A request counts however it is put (\"could you...\", \"why don't you...\",",
    "\"I think you should...\", \"go and...\", \"let's see you...\", a yes to something the animal just offered to do).",
    "Not an order: a question about the animal or its life (\"do you like to hide?\", \"what do you eat?\", \"how do you sleep?\"),",
    "a wish or goodbye (\"sleep well\", \"take care\"), talk about the person's own life, a hello, a story, an idea, or asking",
    "for a photo, a lesson or advice. \"Let's do a Trial together\" asks for its lesson's Trial (something the person does in their own",
    "life): never an order.",
    ...(input.typed
      ? [
        "Who is to do it decides: \"hide in the reeds\" is an order; \"I want to hide from everyone\", \"should I go for a walk?\" and",
        "\"I can't sleep\" are their own life. \"Tell me more\" and \"show me a photo\" ask for words or a picture, not an order.",
        "Two things in one breath (\"swim to the reeds and hide\"): the act is what they want in the end, the place is where.",
      ]
      : []),
    "If it is an order, return {\"order\": {\"act\": an id from ACTS or \"other\", \"verb\": their words (4 at most), \"count\":",
    "the number if given, \"place\": one of PLACES if named, \"biome\": the habitat if named, \"target\": the animal kind if named,",
    "\"danger\": the predator's name or true if they warn of a danger, \"tone\": kind, neutral, harmful (it would hurt or",
    "endanger the animal) or testing (probing or joking)}}. If it is not, return {\"order\": null}. JSON only.",
    `ACTS: ${clip(input.vocabulary.line, 1400)}`,
    `PLACES: ${input.vocabulary.places.join(", ")}`,
    ...(last ? [`The animal just said: ${JSON.stringify(last)}`] : []),
    `They said: ${JSON.stringify(clip(input.message, 400))}`,
  ].join("\n");
}

/// The model's answer, checked: `{order: null}` is a decision (talk); an `order` object becomes a RawOrder of the kind's own acts.
/// Anything else (no `order` key, not an object, an order with no act) is no answer: null, and the words stand in.
export function parseCallOrderRead(json: Record<string, unknown> | null | undefined, vocabulary: OrderVocabulary): CallOrderRead | null {
  if (!json || typeof json !== "object" || !("order" in json)) return null;
  const value = (json as Record<string, unknown>).order;
  if (value === null || value === false) return { order: null };
  const order = parseRawOrder(value, vocabulary);
  // (`is_order: false` inside the object is the model saying no in its own way.)
  if (!order) return value && typeof value === "object" && (value as Record<string, unknown>).is_order === false ? { order: null } : null;
  return { order };
}

export type CallOrderReadDeps = {
  /// One fast JSON call (debate-models.ts fastJSON), or a stub in tests.
  ask: (prompt: string) => Promise<Record<string, unknown> | null>;
  /// The most the call waits (CALL_ORDER_READ_MS).
  timeoutMs?: number;
};

/// The read: the model's decision, or null when it gave none in time. Never throws.
export async function readCallOrder(input: CallOrderReadInput, deps: CallOrderReadDeps): Promise<CallOrderRead | null> {
  const most = deps.timeoutMs ?? CALL_ORDER_READ_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), most);
    });
    const json = await Promise.race([deps.ask(callOrderReadPrompt(input)).catch(() => null), late]);
    return parseCallOrderRead(json, input.vocabulary);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/// Which of the two decides on a call: plain words need no read; a read that answered decides (an order, or none); a read that did
/// not answer leaves the words, as before. `words` is the turn's own parse (with the kind's acts and the animal's names).
export function callOrderOf(
  words: { order: RawOrder; confident: boolean } | null,
  read: CallOrderRead | null,
): { order: RawOrder | null; from: "words" | "read" | "none" } {
  if (words?.confident) return { order: words.order, from: "words" };
  if (read) return { order: read.order, from: "read" };
  return words ? { order: words.order, from: "words" } : { order: null, from: "none" };
}
