// Web twin of AnimalDex supabase/functions/_shared/ark-orders/order-offers.ts (app commit b1c5096a1). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Order offers (lane CHAT-TUNE, 2026-12-19; owner after his Great Egret chat: "are you hungry" with an alligator near got a question back,
// where a real order he could give would have helped it). The one next chip (animal-next.ts, type `order`) may be a real ORDER, so the
// person can help their own Ark animal in the moment. What it may name is data, never prose: the SAME act list the order prompt lists
// for this animal (`vocabularyOf(slug)`: its own catalog acts and the acts its body and life allow), kept to what the judge's own
// capability rule (`canDo`) says it can really do in its real state now (asleep for the season, too young, a body that cannot).
//
// Which one fits the moment is the animal's own judgement (its prompt has its real state: hungry, tired, a hunter near); nothing here
// reads their words. A tap sends the chip's words as a normal message and the normal order flow runs (the turn read, the judge).
//
// What is NEVER offered (same rule as ark-order-hints): a warning (a false alarm costs the person its trust), a fight, a hunt, courting
// or a suitor, anything aimed at another animal, a change of land, or a wander. Each place is offered as a place to go
// ("go to the shade"), only where its body can be sent.
//
// Pure: no Deno, no fetch. The web chat carries the same file.

import type { AnimalState, PlaceId } from "@/ark-scene/will/types";
import { ACTS, canDo, isBuiltin } from "@/ark-scene/will/vocab";
import type { OrderVocabulary } from "@/lib/ask-animaldex/ark-orders/acts";
import { mayOffer } from "@/lib/ask-animaldex/ark-orders/kept-offers";

export type OrderOffer = { act: string; words: string };

/// The most acts one turn lists (its own acts first): the model needs a menu, not the whole catalogue.
export const ORDER_OFFERS_MOST = 22;
const PLACE_ROOM = 4;

/// Builtin acts and catalog kinds that are not offered as a chip (see the header).
const NOT_OFFERED: ReadonlySet<string> = new Set([
  "go_to", "go_to_water", "go_to_biome", "wander_off", "follow", "follow_group", "join_group", "stay_apart", "approach",
  "warn_group", "fight", "hunt", "court", "challenge", "seek_mate", "not_now_mate", "welcome", "circle",
]);
const NOT_OFFERED_KINDS: ReadonlySet<string> = new Set(["hunt", "court", "challenge"]);

/// Places an order may send it to (plain words for the model; the id is `go_to:<place>`), in the order they are offered.
const PLACE_WORDS: ReadonlyArray<readonly [PlaceId, string]> = [
  ["cover", "go into cover"],
  ["shade", "rest in the shade"],
  ["water", "go to the water"],
  ["high_ground", "go up high"],
  ["den", "go to its den"],
  ["open_ground", "step out into the open"],
];

/// The orders this animal can really be given now, its own acts first. Empty when it can do almost nothing now.
/// `home`: where it is kept (house, farm, zoo), none for one living free: some acts make no sense or cannot be seen there (kept-offers.ts).
export function orderOffers(input: { vocabulary: OrderVocabulary; state: AnimalState; home?: string | null }): OrderOffer[] {
  const { vocabulary: v, state } = input;
  const real: AnimalState = { ...state, steered: false };
  const can = (act: string, place?: PlaceId) =>
    mayOffer({ species: v.species, home: input.home, zone: state.zone }, place ? `${act}:${place}` : act) &&
    canDo(act, v.profile, real, place) === null;
  const grown = state.stage === "adult" || state.stage === "old";
  const catalogOf = new Map(v.catalog.map((a) => [a.id, a]));
  const out: OrderOffer[] = [];
  // (Places keep their own room at the end: a long list of its own acts never crowds out "go into cover".)
  const add = (act: string, words: string, most = ORDER_OFFERS_MOST - PLACE_ROOM) => {
    if (out.length < most && !out.some((o) => o.act === act)) out.push({ act, words });
  };
  // (A builtin act's own plain words; a catalog act's gloss, else its id as words.)
  const words = (id: string) => (isBuiltin(id) ? ACTS[id].gloss : v.glosses[id] || id.replace(/^defence\./, "").replace(/[_.]/g, " ")).trim();
  // 1. Its own acts first (the catalog's: what only its kind does), then the plain moves its body allows: the order prompt's own order.
  for (const id of v.ids) {
    if (NOT_OFFERED.has(id)) continue;
    const own = catalogOf.get(id);
    if (own && (NOT_OFFERED_KINDS.has(own.kind) || (own.youngOnly && grown))) continue;
    if (can(id)) add(id, words(id));
  }
  // 2. A place to go, where its body can be sent (the water only for a body that lives on land: a fish is already there).
  if (v.ids.includes("go_to")) {
    for (const [place, text] of PLACE_WORDS) {
      if (place === "water" && !v.species.loco.land) continue;
      if (!v.places.includes(place) || !can("go_to", place)) continue;
      add(`go_to:${place}`, text, ORDER_OFFERS_MOST);
    }
  }
  // Fewer than two: nothing worth a menu (asleep for the season, a body that cannot do much).
  return out.length >= 2 ? out : [];
}
