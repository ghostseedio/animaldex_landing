// Web twin of AnimalDex supabase/functions/_shared/ark-orders/kept-offers.ts (app commit b1c5096a1). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// What nobody OFFERS an animal: what reads as nonsense where it lives (a house has no lake to send it to, a cat at home digs no burrow),
// and what could not be seen of it there (can-be-seen.ts). One question for every place that suggests orders: the ideas under the message
// bar (order-hints.ts, talk-ideas.ts), the chat's one chip (order-offers.ts), the looks' chips (ark-aware) and the stories
// (ark-first-day.ts, from the first two). Only what is offered: asked for any of it, the animal still answers for itself, and no order
// button goes away.
//
// Pure: no Deno, no fetch. The web chat carries the same file.

import { canBeSeen } from "@/lib/ask-animaldex/ark-orders/can-be-seen";

/// Never offered in this home, by act (`go_to:<place>` for a place).
const KEPT_NEVER: Readonly<Record<string, ReadonlySet<string>>> = {
  house: new Set(["go_to:water", "swim", "explore", "run"]),
  farm: new Set(["go_to:water"]),
  zoo: new Set(["explore"]),
};
/// Kept cats and dogs do not dig burrows (their catalog has it from their wild kin; at home it reads as nonsense).
const NO_BURROW_KEPT_FAMILIES: ReadonlySet<string> = new Set(["Felidae", "Canidae"]);

/// The act an idea's id reads as: "go.cover" is hide, "go.water" go_to:water, "own.dig_burrow" dig_burrow, "chip.flee" flee.
export function actOfIdea(id: string): string {
  if (id === "go.cover") return "hide";
  if (id.startsWith("go.")) return `go_to:${id.slice(3)}`;
  return id.replace(/^(act|own|chip)\./, "");
}

/// Whether an act may be offered to an animal living here (`home`: house, farm or zoo; none or "wild": it lives free, all of it may).
export function offeredAt(home: string | null | undefined, family: string | null | undefined, act: string): boolean {
  if (!home || home === "wild") return true;
  if (family && NO_BURROW_KEPT_FAMILIES.has(family) && (act === "dig_burrow" || act === "dig")) return false;
  return !KEPT_NEVER[home]?.has(act);
}

/// Whether an act may be offered to this animal: it makes sense where it lives, and it is nearly surely seen doing it there.
/// `zone` is the land it lives in now, for one living free.
export function mayOffer(
  animal: { species: { slug: string; family?: string | null }; home?: string | null; zone?: string | null },
  act: string,
): boolean {
  const { species, home, zone } = animal;
  return offeredAt(home, species.family, act) && canBeSeen({ slug: species.slug, home, zone }, act);
}
