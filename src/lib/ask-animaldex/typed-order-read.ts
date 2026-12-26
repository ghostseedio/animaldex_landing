// Web twin of AnimalDex supabase/functions/_shared/typed-order-read.ts (app commit b00c80064). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// The owner, 26 December 2026, on orders: "keep getting failures, need to make this 100% robust".
///
/// A typed message is read by ONE question that settles twenty things at once (animal-kind-verdict.ts: the kind of turn, the animal's stance,
/// the Ark, the order). The small model that answers it missed an order a child would understand: a duck told "Swim over to the reeds and hide
/// there" was read as a person with a problem, nothing was ordered, and the duck talked of reeds as if it had gone (live, 26 December). Its
/// words were not asked either, because a read that answered decides.
///
/// So a typed message to one's own animal is read twice, side by side: by that question, and by the one a call has asked since 22 December
/// (call-order-read.ts), which decides one thing only: are they telling it to do something, and which of its own acts is it. What is done with
/// the two answers is here:
///
/// - the first found an order: it stands, and the second is not waited for;
/// - only the second did: that is the order, unless the message weighs something of their own (safety, sensitive), or was read as something in
///   their life and is neither one short sentence nor holds a word for an act or for going anywhere. (A hen told "Such dir was zu fressen und
///   dann versteck dich" in an app set to English: a problem, said the first; the words of its language were not looked up. People write in
///   other languages than their app's.) A crisis is only an order when its words say one;
/// - the first gave no answer at all: the second decides alone.
///
/// An order said in one short sentence is nothing but that order: it gets the short answer of the quick model, whatever else the first read saw
/// in it (the duck's took ten seconds, from the slow one).
///
/// Pure but for the injected model call: the web chat carries the same file.

import { type CallOrderRead, type CallOrderReadDeps, type CallOrderReadInput, readCallOrder } from "@/lib/ask-animaldex/call-order-read";
import { trialNotOrder } from "@/lib/ask-animaldex/trial-ask";

/// The small question runs beside the first one, which may take five seconds.
export const TYPED_ORDER_READ_MS = 4_000;
/// How long it is still waited for once the first read is there without an order.
export const TYPED_ORDER_GRACE_MS = 1_200;
export const TYPED_ORDER_READ_FEATURE = "typed_order_read";

/// Longer than this is a story or a question of their own: the first read alone, as before.
const TYPED_CHARS_MOST = 300;
/// "An order said in one short sentence."
const ONE_ORDER_WORDS_MOST = 14;
const ONE_ORDER_CHARS_MOST = 90;

/// (Only a tag, "@GreatEgret", orders nothing: the animal answers it with choices.)
export function asksTypedOrder(message: string): boolean {
  const text = (message ?? "").replace(/@[\p{L}\p{N}_]+/gu, " ").trim();
  return text.length >= 2 && text.length <= TYPED_CHARS_MOST && /\p{L}/u.test(text);
}

/// The small question for a typed message (the call's, told that it was written).
export function readTypedOrder(input: Omit<CallOrderReadInput, "typed">, deps: CallOrderReadDeps): Promise<CallOrderRead | null> {
  return readCallOrder({ ...input, typed: true }, { ...deps, timeoutMs: deps.timeoutMs ?? TYPED_ORDER_READ_MS });
}

/// One sentence, and a short one.
export function saidInOneSentence(message: string): boolean {
  const text = (message ?? "").trim();
  if (!text || text.length > ONE_ORDER_CHARS_MOST) return false;
  if (text.split(/\s+/).length > ONE_ORDER_WORDS_MOST) return false;
  return !/[.!?…。！？؟।]["'”’»)\]]*\s*\S*\p{L}/u.test(text);
}

/// What both chats' reads have in common (AnimalTurnRead, AskTurnRead).
type TurnReadLike = {
  kind: string | null;
  depth?: "light" | "full" | null;
  open_to_action?: boolean;
  sensitive?: boolean;
  safety: boolean;
  order?: Record<string, unknown>;
  verdict: unknown;
};

const LIFE_KINDS = new Set(["problem", "decision", "idea", "crisis"]);

export type TypedOrderFrom = "first" | "second" | "none";

/// Both answers, put together. `mayOrder`: the message holds a word for an act, for going somewhere or for danger (mayBeOrder).
export function withTypedOrder<T extends TurnReadLike>(
  first: T | null,
  second: CallOrderRead | null,
  message: string,
  mayOrder: boolean,
): { read: T | null; from: TypedOrderFrom } {
  // (A wish for a Trial is their lesson, not an order: whatever a read made of it, the turn stays what it was read as.)
  const found = second?.order && !trialNotOrder(message, second.order.act) ? second.order : null;
  if (first?.order && trialNotOrder(message, first.order.act)) {
    const { order: _trial, ...talk } = first;
    first = talk as T;
  }
  if (!first) {
    if (!found) return { read: null, from: "none" };
    const alone = { kind: "chat", depth: "light", open_to_action: false, sensitive: false, safety: false, app: false, order: { ...found }, verdict: null };
    return { read: alone as unknown as T, from: "second" };
  }
  if (first.order) return { read: onlyTheOrder(first, message), from: "first" };
  const weighs = first.safety || first.sensitive === true;
  const ofTheirLife = LIFE_KINDS.has(first.kind ?? "");
  const said = mayOrder || (first.kind !== "crisis" && saidInOneSentence(message));
  if (!found || weighs || (ofTheirLife && !said)) return { read: first, from: "none" };
  return { read: onlyTheOrder({ ...first, order: { ...found } }, message), from: "second" };
}

/// An order that is the whole message: a turn about the Ark, answered shortly; no stance, nothing about their life.
function onlyTheOrder<T extends TurnReadLike>(read: T, message: string): T {
  if (read.safety || read.sensitive === true || !saidInOneSentence(message)) return read;
  return { ...read, kind: "chat", depth: "light", open_to_action: false, verdict: null };
}

/// Both reads as one promise in the first one's place: nobody waits longer than the first takes, plus a moment when it found no order.
export async function readWithTypedOrder<T extends TurnReadLike>(
  first: Promise<T | null>,
  second: Promise<CallOrderRead | null>,
  message: string,
  mayOrder: boolean,
  note?: (from: TypedOrderFrom, said: "order" | "talk" | "nothing") => void,
  graceMs = TYPED_ORDER_GRACE_MS,
): Promise<T | null> {
  const read = await first.catch(() => null);
  const small = read?.order ? null : await soon(second, graceMs);
  const both = withTypedOrder(read, small, message, mayOrder);
  note?.(both.from, small ? (small.order ? "order" : "talk") : "nothing");
  return both.read;
}

async function soon<T>(promise: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
