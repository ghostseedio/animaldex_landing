// Web twin of AnimalDex supabase/functions/_shared/ark-ecology/order-reach.ts (the pure core, verbatim; the import is the web's positions) with the
// level-perks table's reach part (ark-ecology/level-perks.ts levelReachFactor) at the end. Keep the two in step.
// Order reach (lane ORDER-DISTANCE, owner 2026-12-19: "for orders, does it factor in distance to that animal in the ark?"; voyage_config
// `order_reach`, default OFF, read only with `orders` and `order_targets`). An order aimed at ONE animal (a @mention, plan.target_animal_id)
// is judged by the real distance between the two animals' homes on the positions atlas, in metres, against how far the asked animal can
// travel in an order's window. Within reach it walks (flies, swims) there first and then acts; beyond reach it says honestly that it is too
// far ("across the island"), and nothing is acted.
//
// THIS FILE IS THE PURE CORE: no world, no I/O, no Date, no Math.random. The same numbers are read by
//   - the engine (order-reach-world.ts: the actor's and the target's homes from World.positions; the authoritative settle),
//   - the chat's judge (ark-orders/reach.ts: the same homes from the same atlas, before the animal answers),
// so the animal never promises a walk the Ark then refuses, except when one of them moved home in between.
//
// The window. The room acts an aimed order at once, with a walk of at most ORDER_TRAVEL_S real seconds (landing ark-control
// order-plans.ts: a goto's walk step `most`, inside the autopilot's 180 s cap). On the Ark's clock (1 Ark day = 14/365 of a real day,
// positions.ts ARK_DAY_MS: 3,312 s) that is ORDER_TRAVEL_DAYS, about 0.036 Ark days (52 Ark minutes, three or four encounter steps).
//
// Its pace (m/s, its kind's own data; never a fixed list of kinds):
//   - fixed in place (sheet move `sessile`, or search-ability roam 0): 0; it acts only on what is already beside it;
//   - flies (the atlas sheet's `flies`): flight speed U = 15.9 M^0.13 m/s (Alerstam et al. 2007, PLoS Biol 5:e197; the formula is the
//     birds'; a bat's or an insect's is an ESTIMATE on the same fit), as metabolism.ts aerialAttack;
//   - a mammal or a bird on the ground or in the water: its daily movement distance (Garland & Albuquerque 2017, from Garland 1983: log10
//     DMD km = -0.150 + 0.169 log10 M g), as metabolism.ts walkingAttack, kept inside its kind's daily roam class (search-ability.json
//     `roam`: 1 under ~1 km, 2 1-10 km, 3 over 10 km), covered over an Ark day: a 190 kg lion's 5.5 km is 1.7 m/s on the Ark's clock,
//     about its walking pace;
//   - every other kind (reptiles, amphibians, fish, invertebrates: no movement fit): its roam class's typical day (ROAM_KM, an ESTIMATE
//     from the class bounds), covered over an Ark day; a kind with no roam row: the slowest class's.
// Reach = pace x ORDER_TRAVEL_S. A lion reaches about 200 m, a duck walking 80 m and flying anywhere on the island, a mouse 40 m, a snail
// 10 m. The distance counted is the GAP between the two homes' discs (each already ranges over its own disc every day): two animals whose
// everyday ranges meet are "right here" whatever their pace.
import { ARK_DAY_MS } from "@/ark-scene/positions/positions";

/** The room's longest walk for an aimed order (real seconds): order-plans.ts's goto walk `most`. */
export const ORDER_TRAVEL_S = 120;
/** One Ark day in real seconds (3,312 s). */
export const ARK_DAY_S = ARK_DAY_MS / 1000;
/** The order's travel window on the Ark's clock (Ark days, ~0.0362). */
export const ORDER_TRAVEL_DAYS = ORDER_TRAVEL_S / ARK_DAY_S;

/** Typical / lowest / highest daily movement (km) per search-ability roam class (0 sessile .. 3 over 10 km): an ESTIMATE from its bounds. */
export const ROAM_KM: ReadonlyArray<{ typical: number; lo: number; hi: number }> = [
  { typical: 0, lo: 0, hi: 0 },
  { typical: 0.3, lo: 0, hi: 1 },
  { typical: 3, lo: 1, hi: 10 },
  { typical: 15, lo: 10, hi: 40 },
];
/** A kind with no roam row and no movement fit: the slowest moving class's typical day. */
export const ROAM_UNKNOWN_KM = ROAM_KM[1].typical;

/** What the pace is read from (all species data): its atlas sheet's way of moving, its class and adult mass, its daily roam class. */
export interface Mover {
  sessile: boolean;
  flies: boolean;
  /** tax_class (Mammalia, Aves, ...), or null. */
  cls: string | null;
  /** Adult mass (kg), or null. */
  kg: number | null;
  /** search-ability roam 0..3, or null (no row). */
  roam: number | null;
}

/** Garland & Albuquerque 2017: a mammal's daily movement distance (km) at its mass (kg). */
export function dailyMoveKm(kg: number): number {
  return 10 ** (-0.150 + 0.169 * Math.log10(Math.max(kg, 1e-6) * 1000));
}

/** Alerstam et al. 2007: a flier's cruising flight speed (m/s) at its mass (kg). */
export function flightSpeed(kg: number): number {
  return 15.9 * Math.max(kg, 1e-6) ** 0.13;
}

/** Its daily movement (km) as the pace reads it (see the header), for a kind that does not fly. */
export function dayKm(m: Mover): number {
  const band = m.roam !== null && m.roam >= 0 && m.roam <= 3 ? ROAM_KM[Math.floor(m.roam)] : null;
  if (m.cls === "Mammalia" || m.cls === "Aves") {
    const dmd = dailyMoveKm(m.kg !== null && m.kg > 0 ? m.kg : 1);
    return band ? Math.min(band.hi, Math.max(band.lo, dmd)) : dmd;
  }
  return band ? band.typical : ROAM_UNKNOWN_KM;
}

/** Its travel pace (m/s on the Ark's clock): see the header. */
export function travelSpeed(m: Mover): number {
  if (m.sessile || m.roam === 0) return 0;
  if (m.flies) return flightSpeed(m.kg !== null && m.kg > 0 ? m.kg : 1);
  return (dayKm(m) * 1000) / ARK_DAY_S;
}

/** How far (m) it can get in an order's window. */
export function orderReachM(m: Mover): number {
  return travelSpeed(m) * ORDER_TRAVEL_S;
}

/** How far the target is, as an animal would say it (the prompt's data; the reply is the model's own words). */
export type DistanceWords = "right_here" | "close_by" | "a_walk_away" | "far_off" | "across_the_island";

/** Words for a centre-to-centre distance `d` (m) on an island `span` m across (its mask's diagonal); `gap` 0: their ranges meet. */
export function distanceWords(d: number, gap: number, span: number): DistanceWords {
  if (gap <= 0) return "right_here";
  if (d < 60) return "close_by";
  if (d < 200) return "a_walk_away";
  if (Number.isFinite(span) && d >= 0.4 * span) return "across_the_island";
  return "far_off";
}

/** Two homes as the reach reads them: centre (m) and disc radius (m). */
export interface Spot {
  x: number;
  z: number;
  r: number;
}

export interface Reach {
  /** Centre to centre (m, rounded). */
  distance: number;
  /** The walk it needs: the gap between the two discs (m, rounded; 0 when their ranges meet). */
  walk: number;
  /** How far it can get in the window (m, rounded). */
  reach: number;
  /** Within reach: it goes there, then acts. */
  ok: boolean;
  /** The walk's time (real seconds on the room's clock, rounded; 0 when none; Infinity when it cannot move and must). */
  seconds: number;
  /** The walk's time on the Ark's clock (Ark days). */
  days: number;
  words: DistanceWords;
}

const round = (v: number) => Math.round(v);

/**
 * The reach from one home to another (see the header). `window`: the order window's factor (level-perks.ts levelReachFactor, 1..1.5,
 * read only while `level_perks` is on; 1 otherwise, exactly the rule above): a levelled animal may walk longer, at its own pace.
 */
export function reachBetween(from: Spot, to: Spot, mover: Mover, span: number, window = 1): Reach {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  const gap = Math.max(0, d - from.r - to.r);
  const v = travelSpeed(mover);
  const reach = v * ORDER_TRAVEL_S * window;
  const ok = gap <= 0 || gap <= reach;
  const seconds = gap <= 0 ? 0 : v > 0 ? gap / v : Infinity;
  return {
    distance: round(d), walk: round(gap), reach: round(reach), ok,
    seconds: Number.isFinite(seconds) ? round(seconds) : seconds,
    days: Number.isFinite(seconds) ? seconds / ARK_DAY_S : Infinity,
    words: distanceWords(d, gap, span),
  };
}

/** An island's span (m): its atlas mask's diagonal; Infinity with no mask. */
export function maskSpan(mask: { nx: number; nz: number; cell: number } | null | undefined): number {
  return mask ? Math.hypot(mask.nx, mask.nz) * mask.cell : Infinity;
}

// ---- level-perks.ts (the reach part): a card's level lengthens the order window 5 % per 10 levels, up to +50 % ----
/** The top level (AnimalProgressionCurve.maxLevel). */
export const MAX_LEVEL = 100;
/** Levels per extra Trial of practice (perk 1). */
export const LEVELS_PER_TRIAL = 20;
/** Extra order window per 10 levels (perk 2): 5 %. */
export const REACH_STEP = 0.05;

const clampLevel = (level: number | null | undefined): number =>
  typeof level === "number" && Number.isFinite(level) ? Math.min(MAX_LEVEL, Math.max(1, Math.floor(level))) : 1;

/** Perk 2: the order window's factor (1..1.5). */
export function levelReachFactor(level: number | null | undefined): number {
  return Math.round((1 + REACH_STEP * Math.floor(clampLevel(level) / 10)) * 100) / 100;
}

