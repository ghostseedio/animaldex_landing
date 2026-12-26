// Web twin of AnimalDex supabase/functions/_shared/ark-orders/chip-order.ts (app commit f270bd226). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// AWARE-FIX (owner 2026-12-20, his Javan Pond Heron: tapped "Go and hide" under the animal's own warning and got a lesson speech and a
// Trial card): a chip that IS an order says so. The app sends the chip's act with the message (`order_act` on the chat request: an
// aware chip's id, an order hint's id, or CHAT-TUNE's next-chip act id), and the server takes the order path from it without asking a
// model what the words meant. The words still go as the person's message; the act decides.
//
//   "act.eat" / "act.rest"            the act itself (an order hint's own act)
//   "own.bask_sun"                    this kind's own catalog act
//   "go.water" / "go.den" / ...       go_to that place
//   "go.cover"                        hide (as order-hints.ts PLACE_IDEAS reads it)
//   "chip.flee" / "chip.hunt"         flee / hunt (ark-aware chips)
//   "go_to:water"                     go_to that place (order-hints.ts OrderHint.act)
//   "hide" / "bask_sun"               a bare act id (CHAT-TUNE `NEXT: order | <act id> | ...`)
//   "defence.rear_threat"             a bare act id with a dot in it
//   "hunt:house_mouse" / "flee:..."   the map card's: after (or away from) a KIND, one that has no card to mention (ark-around.ts dotActs)
//   "mate"                            the map card's: this kind's own courtship, else looking for a mate
//
// Anything else, or an act this animal does not have, is null: the turn then reads the words as before. Pure (the web carries it).

import type { PlaceId } from "@/ark-scene/will/types";
import { actInVocabulary, type OrderVocabulary, placeIdOf } from "@/lib/ask-animaldex/ark-orders/acts";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";

/** The chat request's `order_act`, cleaned (an id, never free text), or null. */
export function orderActFromRequest(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim().toLowerCase();
  return /^[a-z][a-z0-9_]*([.:][a-z][a-z0-9_]*)?$/.test(id) && id.length <= 60 ? id : null;
}

/** The order a chip id stands for, for THIS animal's vocabulary, or null. `words`: the person's message (its verb, for the log). */
export function chipOrderOf(id: string | null, vocabulary: OrderVocabulary | null, words?: string | null): RawOrder | null {
  if (!id || !vocabulary) return null;
  let act: string;
  let place: PlaceId | undefined;
  let target: string | undefined;
  const aimed = /^(hunt|flee):([a-z][a-z0-9_]*)$/.exec(id);
  if (aimed) {
    act = aimed[1];
    target = aimed[2].replace(/_/g, "-");
  } else if (id === "mate") {
    act = actInVocabulary("court", vocabulary) !== "other" ? "court" : "seek_mate";
  } else if (id.startsWith("go.")) {
    const p = placeIdOf(id.slice(3));
    if (!p) return null;
    if (p === "cover") act = "hide";
    else {
      act = "go_to";
      place = p;
    }
  } else if (id.startsWith("go_to:")) {
    const p = placeIdOf(id.slice(6));
    if (!p) return null;
    act = "go_to";
    place = p;
  } else if (actInVocabulary(id, vocabulary) !== "other") act = id; // (Its own act whose name has a dot: "defence.rear_threat".)
  else if (id === "chip.flee") act = "flee";
  else if (id === "chip.hunt") act = "hunt";
  else if (id.startsWith("act.") || id.startsWith("own.")) act = id.slice(4);
  else if (id.includes(".") || id.includes(":")) return null;
  else act = id;
  const known = actInVocabulary(act, vocabulary);
  if (known === "other") return null;
  // A place the body cannot be sent to is no order of this kind (the judge would not know where).
  if (place && !vocabulary.places.includes(place)) return null;
  // The order's card shows these words: the whole sentence where it fits (the database keeps 40 characters), never "Go and find @Duck" for
  // "Go and find @Duck and attack".
  const said = typeof words === "string" ? words.replace(/[\p{Cc}<>{}\[\]"`]/gu, " ").replace(/\s+/g, " ").trim() : "";
  const verb = [...said].length <= 40 ? said : said.split(" ").slice(0, 4).join(" ");
  return { act: known, ...(place ? { place } : {}), ...(target ? { target } : {}), ...(verb ? { verb } : {}), tone: "neutral", from: "words" };
}
