// Web twin of AnimalDex supabase/functions/_shared/ark-ecology/injury-effects.ts (app commit b1187afa5). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Injuries, the effects (lane INJURIES 2026-12-19; injuries.ts is the engine side). What an injury does to an animal, as pure numbers with no
// imports, so the engine (hunt.ts, rules.ts naturalDeathDay), the survival odds (ark-survival.ts) and the lifetime bar (ark-around.ts) read
// one rule and say one thing.
//
// An injury carries its own losses `fx` (shares 0..1, decided when it happened from its region and severity: injuries.ts effectsOf):
//   pace    how much slower it moves (a hurt leg, wing, fin or tail; less for the body)
//   vision  how much of its watch it loses (an eye)
//   hunt    how much weaker it strikes (its face: jaw, beak, teeth; a little for the body)
//   life    PERMANENT only: the share of the life it had left that the injury takes (severity x LIFE_PER_SEV)
// A TEMPORARY injury's losses fade in a straight line to nothing at its heal day (day + heal / care); fear is the same fading share of its
// severity. A PERMANENT one keeps its losses for good.
// Together: losses combine as independent shares, 1 - prod(1 - x).
// On a hunt (hunt.ts tryDecide): the prey's chance to get away (1 - c) x (1 - PREY_PACE pace) x (1 - PREY_VISION vision); the hunter's
// catch chance x (1 - hunt) x (1 - HUNTER_PACE pace) x (1 - HUNTER_VISION vision). Fear: a hurt hunter's miss cooldown x (1 + fear).
// Lifespan: each permanent injury shortens what was left of its life from the day it happened: end' = day + (end - day) x (1 - life).

export type InjuryRegion = "leg" | "wing" | "fin" | "tail" | "eye" | "face" | "neck" | "back" | "flank" | "skin";
export type InjuryCause = "hunt" | "fought_back" | "fight" | "flood" | "fire";

export interface InjuryFx {
  pace: number;
  vision: number;
  hunt: number;
  life: number;
}

export interface Injury {
  /** The Ark step it happened on (day x 96); with `cause` and `region` its id. */
  k: number;
  /** The Ark day it happened. */
  day: number;
  cause: InjuryCause;
  /** The other animal's look (species id), when another animal did it. */
  by: string | null;
  region: InjuryRegion;
  /** 0..1 */
  sev: number;
  perm: boolean;
  /** A temporary injury's Ark days to heal with no help; null when permanent. */
  heal: number | null;
  fx: InjuryFx;
  /** Help to heal (rest orders, its person's care), CARE_LEAST..CARE_MOST, from the database read; absent = 1. Never in an event. Below 1
   *  only while voyage_config aware_strain is on and its person insisted on running with it (ARK-AWARE, ark_injury_care_of). */
  care?: number;
}

/** A hurt prey's escape: pace and vision losses cut its chance to get away by these shares. */
export const PREY_PACE = 0.5;
export const PREY_VISION = 0.3;
/** A hurt hunter: its catch chance falls by its hunt loss and these shares of its pace and vision losses. */
export const HUNTER_PACE = 0.5;
export const HUNTER_VISION = 0.3;
/** Help to heal at most this fast (rest + care). */
export const CARE_MOST = 1.5;
/** (ARK-AWARE, aware_strain) Strained by being pushed on: at worst this slow. The database never sends below 1 while the switch is off. */
export const CARE_LEAST = 0.7;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const r4 = (x: number) => Math.round(x * 10000) / 10000;

/** The Ark day a temporary injury heals on, with its help (null: permanent). */
export function healDayOf(i: Injury): number | null {
  if (i.perm || i.heal == null) return null;
  const care = clamp(typeof i.care === "number" && Number.isFinite(i.care) ? i.care : 1, CARE_LEAST, CARE_MOST);
  return i.day + i.heal / care;
}

/** How much of a temporary injury is still there at `t` (1 on the day, 0 healed); a permanent one 1 (its residual losses). */
export function stillThere(i: Injury, t: number): number {
  const end = healDayOf(i);
  if (end === null) return 1;
  if (!(t < end)) return 0;
  if (t <= i.day) return 1;
  return clamp((end - t) / Math.max(1e-9, end - i.day), 0, 1);
}

export interface InjuryLoad {
  pace: number;
  vision: number;
  hunt: number;
  fear: number;
}

/** Its injuries' combined losses at `t` (none: all 0). */
export function loadOf(list: readonly Injury[] | null | undefined, t: number): InjuryLoad {
  let pace = 1, vision = 1, hunt = 1, fear = 0;
  for (const i of list ?? []) {
    const s = stillThere(i, t);
    if (!(s > 0)) continue;
    pace *= 1 - clamp(i.fx.pace * s, 0, 1);
    vision *= 1 - clamp(i.fx.vision * s, 0, 1);
    hunt *= 1 - clamp(i.fx.hunt * s, 0, 1);
    if (!i.perm) fear = Math.max(fear, i.sev * s);
  }
  return { pace: r4(1 - pace), vision: r4(1 - vision), hunt: r4(1 - hunt), fear: r4(fear) };
}

/** The catch chance `c` with the hunter's and the prey's injuries (each load all 0: `c` itself). */
export function injuredCatch(c: number, hunter: InjuryLoad | null, prey: InjuryLoad | null): number {
  let x = c;
  if (prey && (prey.pace > 0 || prey.vision > 0)) x = 1 - (1 - x) * (1 - PREY_PACE * prey.pace) * (1 - PREY_VISION * prey.vision);
  if (hunter && (hunter.hunt > 0 || hunter.pace > 0 || hunter.vision > 0)) {
    x = x * (1 - hunter.hunt) * (1 - HUNTER_PACE * hunter.pace) * (1 - HUNTER_VISION * hunter.vision);
  }
  return r4(clamp(x, 0.02, 0.98));
}

/** A day of its life `end` (an age or an Ark day, the same scale as `day`s) moved by its permanent injuries, oldest first. */
export function lifeEndAfter(end: number, list: readonly Injury[] | null | undefined, toScale: (i: Injury) => number = (i) => i.day): number {
  let out = end;
  const perm = (list ?? []).filter((i) => i.perm && i.fx.life > 0).sort((a, b) => a.day - b.day || a.k - b.k);
  for (const i of perm) {
    const at = toScale(i);
    if (out > at) out = at + (out - at) * (1 - clamp(i.fx.life, 0, 0.9));
  }
  return out;
}
