// Herd alarm numbers (DESIGN §6), pure helpers for the engine (settle) and the scene, so both use one formula.
//   vigilance v = 0.2 + 0.25·min(n, 8)/8 for a believed alarm told to n group members (many eyes and dilution:
//     Pulliam 1973, "On the advantages of flocking"; Roberts 1996, "Why individual vigilance declines as group size
//     increases"); each member's catch factor × (1 − v); eavesdropping prey kinds in the zone get half (Magrath et al.
//     2015, "Eavesdropping on heterospecific alarm calls"; Roblox Startle.heard).
//   a hunter that targets a vigilant group gives up early with chance 0.25 + 0.35·v (pursuit deterrence: Caro 2005,
//     "Antipredator Defenses in Birds and Mammals"): the `hunt_abandoned {reason: "herd_alert"}` event.
//   the members bunch and stop foraying far: foray × 0.8 (the real cost); a FALSE alarm believed: foray × 0.85 for the
//     rest of the Ark day, no benefit.
// Pure.

import { keyedUnit } from "./hash";

export const VIGILANCE_BASE = 0.2;
export const VIGILANCE_GROUP = 0.25;
export const VIGILANCE_GROUP_CAP = 8;
export const ABANDON_BASE = 0.25;
export const ABANDON_V = 0.35;
export const ALARM_FORAY = 0.8;
export const FALSE_ALARM_FORAY = 0.85;
export const EAVESDROP_SHARE = 0.5;

/** Group vigilance for an alarm told to `n` members (not counting the caller). */
export function herdVigilance(n: number): number {
  return VIGILANCE_BASE + VIGILANCE_GROUP * Math.min(Math.max(n, 0), VIGILANCE_GROUP_CAP) / VIGILANCE_GROUP_CAP;
}

/** The factor on a member's catch chance (eavesdropper: half the effect). */
export function alarmCatchFactor(v: number, eavesdropper = false): number {
  return 1 - (eavesdropper ? EAVESDROP_SHARE * v : v);
}

/** The chance a hunter targeting the vigilant group gives up early. */
export function huntAbandonChance(v: number): number {
  return ABANDON_BASE + ABANDON_V * v;
}

/**
 * The keyed draw for that, exactly the engine's (ark-ecology/herd-alarm.ts herdAbandon): one draw per approach,
 * rngFor(voyageId, seed, step, `hunt_abandoned:<hunter>:<alarm animal>`). `seed` is the engine's `seedAt(world, t)`: with
 * anti-staging on it carries the Ark year's SECRET, so nobody can tell in advance when a hunter gives up (lane orders-prelive
 * 2026-12-18; it was a public key). Passed in: this module never imports the engine.
 */
export function huntAbandoned(
  voyageId: string,
  seed: number | string,
  step: number,
  hunterId: string,
  alarmAnimalId: string,
  v: number,
): { abandoned: boolean; u: number; p: number } {
  const u = keyedUnit(voyageId, seed, step, `hunt_abandoned:${hunterId}:${alarmAnimalId}`);
  const p = huntAbandonChance(v);
  return { abandoned: u < p, u, p };
}
