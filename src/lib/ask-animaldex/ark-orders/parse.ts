// Web twin of AnimalDex supabase/functions/_shared/ark-orders/parse.ts (app commit 79a5ee61f). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18; DESIGN.md §2.1): the turn read's `order` object, and the pre-parser's, as one
// closed shape before the server resolves names. Whatever the model wrote is clamped here: an act is an id from the
// animal's own list or "other", a count is 1..50, a place is one of the listed ids, text is short and plain.
//
// Pure (no Deno, no fetch): the web chat carries the same module.

import type { DangerClaim, PlaceId, Tone } from "@/ark-scene/will/types";
import { actInVocabulary, type OrderVocabulary, placeIdOf } from "@/lib/ask-animaldex/ark-orders/acts";

/// An order as read, before names are resolved to species or zones (what the judge's `Order` is made from).
export type RawOrder = {
  /// An id from the animal's vocabulary, or "other".
  act: string;
  /// The user's own verb, 4 words at most.
  verb?: string;
  /// 1..50 when they gave a number.
  count?: number;
  place?: PlaceId;
  /// The habitat word they used ("snowy biome"), plain text.
  biome?: string;
  /// The animal kind they named, plain text (a common name or a slug).
  target?: string;
  claim?: DangerClaim;
  tone: Tone;
  /// Where it came from, for the log: the turn read or the deterministic pre-parser.
  from: "read" | "words";
  /// (lane SERVER-MENTIONS) The one animal it is aimed at: a `@mention` the server resolved (mentions.ts bindMention). Never from the model.
  target_animal?: TargetAnimal;
};

/// The individual an order is aimed at (mentions.ts; buildOrder turns it into Order.target_animal_id): its Ark animal id, whether it is in
/// the asker's own zone, its kind, and its public name (the card's title only where the asker may see it). Never a user or card id.
export type TargetAnimal = {
  id: string;
  near: boolean;
  slug: string | null;
  name: string | null;
  kindName: string | null;
  own: boolean;
  /** (lane ORDER-DISTANCE, `order_reach`) The measured distance and whether it can get there (reach.ts); absent: the zone rule. */
  reach?: import("./reach.ts").MentionReach;
};

export const ORDER_COUNT_MOST = 50;
const TONES: readonly Tone[] = ["kind", "neutral", "harmful", "testing"];

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value.replace(/[\p{Cc}<>{}\[\]"`]/gu, " ").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, max) : undefined;
}

function countOf(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n)) return undefined;
  const whole = Math.round(n);
  return whole >= 1 ? Math.min(ORDER_COUNT_MOST, whole) : undefined;
}

function toneOf(value: unknown): Tone {
  const word = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (TONES as readonly string[]).includes(word) ? word as Tone : "neutral";
}

/// A danger the user warns of: `danger: true`, `danger: "lion"`, or `claim: "danger"` / `{kind: "danger", predator}`.
function claimOf(raw: Record<string, unknown>): DangerClaim | undefined {
  const claim = raw.claim;
  const asObject = claim && typeof claim === "object" && !Array.isArray(claim) ? claim as Record<string, unknown> : null;
  const named = text(raw.predator, 40) ?? text(asObject?.predator, 40) ?? (typeof raw.danger === "string" ? text(raw.danger, 40) : undefined);
  const claimed = claim === "danger" || asObject?.kind === "danger" || raw.danger === true || typeof raw.danger === "string" ||
    named !== undefined;
  if (!claimed) return undefined;
  return { kind: "danger", ...(named && !/^(true|yes|danger|something)$/i.test(named) ? { predator: named.toLowerCase() } : {}) };
}

/// The model's `order` object as a RawOrder, or null when it is not an order (absent, `is_order: false`, no act).
/// `vocabulary` turns the act into an id the animal has; with none given, the act is kept as written.
export function parseRawOrder(value: unknown, vocabulary?: OrderVocabulary | null): RawOrder | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.is_order === false) return null;
  const written = text(raw.act, 40);
  if (!written) return null;
  const act = vocabulary ? actInVocabulary(written, vocabulary) : written.toLowerCase().replace(/[\s-]+/g, "_");
  const claim = claimOf(raw);
  const place = placeIdOf(raw.place);
  const biome = text(raw.biome, 30);
  const target = text(raw.target ?? raw.target_kind, 40);
  const verb = text(raw.verb ?? raw.raw_verb, 40)?.split(" ").slice(0, 4).join(" ");
  const count = countOf(raw.count ?? raw.n);
  return {
    act: claim && act === "other" ? "warn_group" : act,
    ...(verb ? { verb } : {}),
    ...(count !== undefined ? { count } : {}),
    ...(place ? { place } : {}),
    ...(biome ? { biome } : {}),
    ...(target ? { target } : {}),
    ...(claim ? { claim } : {}),
    tone: toneOf(raw.tone),
    from: "read",
  };
}
