// Web twin of AnimalDex supabase/functions/_shared/ark-orders/can-be-seen.ts (app commit 22e2d9339). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Which orders can really be SEEN in this animal, where it lives. The live room tries every order; what this file says yes to was shown in 99
// of 100 tries, so what suggests orders offers only that (kept-offers.ts mayOffer). Only what is OFFERED: asked for anything else, the
// animal still answers for itself, the room still tries, and no order button goes away. Nor is it asked in danger (talk-ideas.ts, the
// looks' urgent chips): there what protects it decides, seen or not.
//
// From three tables, nothing is asked:
//   - order-seen.json: the movements its kind really has, for what it does where it stands (a groom, a roll, a meal, hiding, a drink);
//   - order-body.json: how fast an order's walk of its kind goes, whether it flies, climbs, swims, jumps, and whether a home keeps it in a
//     tank, a cage, a vivarium or a pond (generated from the live room's own abilities: the website's scripts/ark-order-body.mts);
//   - SURE below: from how far a walk of its kind gets in an order's time on, in which land, what needs ground to cover is nearly always
//     shown. Measured on 26 December 2026 with the room's own code: every order, for every animal on the Ark that somebody brought.
//
// Pure: no Deno, no fetch. The web chat carries the same file.

import { ORDER_BODY, ORDER_SEEN } from "@/lib/ask-animaldex/ark-orders/order-tables";

const BODIES = ORDER_BODY.species;
const MOVES = ORDER_SEEN.species;

/// Of the 120 seconds an order has, 95 are for the way, and a quarter of the way goes into turning and going round things.
const ORDER_WALK_S = 95 / 1.25;

/// By act and land: a letter for the body (w walks, f walks and flies, a only flies, s swims and breathes air, g has gills), then from how
/// many metres of a walk's reach on (order-body.json's pace over ORDER_WALK_S) it is nearly always shown; "-" never surely. `wild` stands
/// for a land with too few animals to measure. At home wings do not count, there are walls: `boxed` is a tank, a cage, a vivarium or a pond.
const SURE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "go_to:water": {
    desert: "w-", grassland: "w- f-", rainforest: "w- f25", river_lake: "w15 f4 a- g-", seashore: "w0 f0", wetland: "w20 f1",
    woodland: "w- f80", wild: "w- f80 a- s- g-", boxed: "w-", house: "w-", farm: "w-", zoo: "w-",
  },
  // (With its own drinking movement; at home it drinks where it is.)
  drink: {
    desert: "w-", grassland: "w- f-", rainforest: "w- f25", river_lake: "w15 f4 a-", seashore: "w0 f0", wetland: "w8 f0",
    woodland: "w- f80", wild: "w- f80 a- s- g-", boxed: "w0", house: "w0", farm: "w0", zoo: "w0",
  },
  "go_to:cover": {
    desert: "w6", grassland: "w0 f0", rainforest: "w0 f0", river_lake: "w0 f0 a- g-", seashore: "w0 f0", wetland: "w0 f0", woodland: "w1 f0",
    wild: "w1 f0 a- s- g-", boxed: "w20", house: "w0", farm: "w60", zoo: "w0",
  },
  "go_to:shade": {
    desert: "w6", grassland: "w4 f4", rainforest: "w1 f0", river_lake: "w15 f3 a- g-", seashore: "w3 f-", wetland: "w0 f0", woodland: "w3 f4",
    wild: "w6 f3 a- s- g-", boxed: "w0", house: "w50", farm: "w60", zoo: "w60",
  },
  "go_to:high_ground": {
    desert: "w20", grassland: "w15 f0", rainforest: "w100 f25", river_lake: "w- f3 a0", seashore: "w- f-", wetland: "w40 f-", woodland: "w- f0",
    wild: "w- f- a0 s- g-", boxed: "w-", house: "w-", farm: "w-", zoo: "w-",
  },
  "go_to:den": {
    desert: "w0", grassland: "w0 f0", rainforest: "w0 f0", river_lake: "w15 f60 a-", seashore: "w0 f0", wetland: "w0 f0", woodland: "w0 f0",
    wild: "w0 f0 a- s- g-", boxed: "w-", house: "w0", farm: "w0", zoo: "w0",
  },
  "go_to:open_ground": {
    desert: "w2", grassland: "w0 f1", rainforest: "w100 f40", river_lake: "w15 f3 a-", seashore: "w0 f0", wetland: "w0 f0", woodland: "w4 f0",
    wild: "w80 f4 a- s- g-", boxed: "w-", house: "w-", farm: "w60", zoo: "w0",
  },
  come: { wild: "w0 f0 a0 s0 g-", boxed: "w0", house: "w0", farm: "w0", zoo: "w0" },
  explore: { rainforest: "w80 f0", river_lake: "w0 f3 a0 g0", wild: "w0 f0 a0 s0 g0", boxed: "w-", house: "w0", farm: "w0", zoo: "w0" },
  befriend: { rainforest: "w80 f0", river_lake: "w0 f3 a0 g0", wild: "w0 f0 a0 s0 g0", boxed: "w-", house: "w0", farm: "w0", zoo: "w0" },
  flee: { seashore: "w0 f-", wild: "w0 f0 a0 s0 g0", boxed: "w0", house: "w0", farm: "w0", zoo: "w0" },
  run: { rainforest: "w- f0", river_lake: "w0 f3 a0", wild: "w0 f0 a0 s- g-", boxed: "w-", house: "w0", farm: "w0", zoo: "w0" },
  fly: { rainforest: "f25", river_lake: "f3 a0", wild: "f0 a0", boxed: "w-", house: "w-", farm: "w-", zoo: "w-" },
  swim: {
    desert: "w8", river_lake: "w25 f0 a0 g0", seashore: "w0 f0", wetland: "w8 f0", wild: "w- f0 a0 s0 g0", boxed: "w-", house: "w-", farm: "w-",
    zoo: "w-",
  },
  dive: { seashore: "w0 f0", wild: "w- f0 a0 s0 g0", boxed: "w-", house: "w-", farm: "w-", zoo: "w-" },
  climb: { rainforest: "w10 f4", wild: "w12 f-", boxed: "w-", house: "w-", farm: "w-", zoo: "w-" },
};

/// What the room draws on any body where it stands: its head turns, it lies down, it turns round, it holds still.
const ANY_BODY: ReadonlySet<string> = new Set(["stay", "spin", "look_out", "sleep"]);
/// What a kind that neither table knows yet (a new one) is still seen doing, at home and in the wild.
const NEW_KIND: ReadonlySet<string> = new Set([...ANY_BODY, "come", "flee"]);

export type Seen = {
  slug: string | null | undefined;
  /// Where it is kept (house, farm, zoo); none or "wild" for one living free.
  home?: string | null;
  /// The land it lives in now, for one living free.
  zone?: string | null;
};

/// Whether an order to do this is nearly surely seen in this animal, where it lives (`go_to:<place>` for a place).
export function canBeSeen(animal: Seen, act: string): boolean {
  const row = animal.slug ? BODIES[animal.slug] : undefined;
  if (row === undefined) return NEW_KIND.has(act);
  const [pace, does] = row.split(":");
  // (Nobody can steer it, a sea star or a slug: no order of it is ever shown.)
  if (!does) return false;
  const kept = Boolean(animal.home) && animal.home !== "wild";
  const lands = does.includes("w");
  // (A fish at home is only ever seen darting off.)
  if (kept && does.includes("g") && !lands) return act === "flee";
  if (ANY_BODY.has(act)) return true;
  if (act === "jump") return does.includes("j");
  const needsWay = SURE[act];
  if (!needsWay || act === "drink") {
    const moves = (MOVES[animal.slug!] ?? "").split(",");
    // (It catches insects on the wing: a flight, whether its rig has a movement for it or not.)
    if (!moves.includes(act) && !(act === "hawk_insects" && !kept && does.includes("f"))) return false;
    if (!needsWay) return true;
  }
  if ((act === "climb" && !does.includes("c")) || (act === "fly" && !does.includes("f"))) return false;
  if ((act === "swim" || act === "dive") && !does.includes("s") && !does.includes("g")) return false;
  const body = lands ? (!kept && does.includes("f") ? "f" : "w") : kept ? "w" : does.includes("f") ? "a" : does.includes("g") ? "g" : "s";
  const at = kept ? (animal.home === "house" && does.includes("b") ? "boxed" : animal.home!) : animal.zone ?? "wild";
  const least = leastReach(needsWay[at], body) ?? (kept ? null : leastReach(needsWay.wild, body));
  return typeof least === "number" && (Number(pace) / 100) * ORDER_WALK_S >= least;
}

/// A kind whose body nobody ever sees go or turn (a mussel, a coral, a mole under the ground): every order of it would end unseen.
export function neverMoves(slug: string | null | undefined): boolean {
  const row = slug ? BODIES[slug] : undefined;
  return row !== undefined && !row.split(":")[1];
}

/// The lake, a hill, something to climb or to swim in: no house and no farm has one its animal could get to.
const OUTSIDE: ReadonlySet<string> = new Set(["go_to:water", "go_to:high_ground", "swim", "dive", "climb"]);

/// Asked for something that is outside its home: it says so (the judge's too_far), instead of setting off to nowhere. Not said of a water
/// bird, which may have its own pond, nor of a fish, nor of anything a home keeps in a tank, a vivarium, a cage or a pond: an axolotl has
/// its water around it, a gecko something to climb. Those answer as ever, and are seen at a loss where the room cannot show it.
export function outsideItsHome(animal: Pick<Seen, "slug" | "home">, act: string): boolean {
  if ((animal.home !== "house" && animal.home !== "farm") || !OUTSIDE.has(act)) return false;
  const does = (animal.slug ? BODIES[animal.slug] ?? "" : "").split(":")[1] ?? "";
  return does.includes("w") && !does.includes("b") && !(does.includes("f") && does.includes("s"));
}

/// The least reach a row asks of this body: a number, "never" for "-", null when the row does not speak of it.
function leastReach(row: string | undefined, body: string): number | "never" | null {
  const cell = row?.split(" ").find((c) => c.startsWith(body));
  return cell === undefined ? null : cell === `${body}-` ? "never" : Number(cell.slice(1));
}
