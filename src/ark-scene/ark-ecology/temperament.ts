// Seeded per-animal temperament (lane ENGINE, owner 2026-11-26; voyage_config.temperament, default off:
// config.temperament absent; docs/ark/temperament.md). Each animal has two fixed leanings, read from its id alone:
//
//   bold   -1 shy .. 1 bold          EXACTLY the scene's `animalPersonality(id).boldness` (landing src/lib/ark-clock.ts:
//                                   centred(id, "bold"), FNV-1a + murmur3 finaliser), so the shy animal the scene shows
//                                   moving off early is the one the engine lets get away more often.
//   wander -1 homebody .. 1 wanderer centred(id, "wander"), the same hash (the scene can read it the same way).
//
// Both are the mean of two uniform draws less 1 (a triangle about 0): most animals are near the middle, few at the ends.
//
// They NUDGE four existing rules and add none:
//   flee     (prey, bold)      the catch chance against it: + flee x bold (a bold one lets a hunter closer before it
//                              moves off, a shy one goes sooner), clamped to the engine's own 0.02..0.98.
//   persist  (hunter, bold)    its cooldown after a miss: x (1 - persist x bold) (a bold one tries again sooner),
//                              never under hunt styles' missCooldownMinDays.
//   roam     (any, wander)     its foray radius (hunters, foragers): x (1 + roam x wander).
//   mate     (pair, wander)    mate finding's search range for a far pair: x (1 + mate x the pair's mean wander).
// The sizes are Ark estimates, kept small so every kind stays inside its own range: flee 0.03 (3 points at the ends),
// persist 0.2, roam 0.15, mate 0.15.
//
// Pure: no I/O, no Date, no RNG stream (a hash of the id, so no other draw in the engine moves).
import type { Animal, World } from "./types";

export interface TemperamentConfig {
  flee: number;
  persist: number;
  roam: number;
  mate: number;
}

export const DEFAULT_TEMPERAMENT: TemperamentConfig = { flee: 0.03, persist: 0.2, roam: 0.15, mate: 0.15 };

/** FNV-1a over a string, then a murmur3 finaliser (landing ark-clock.ts `fnv` / `finalise`, verbatim). */
function fnv(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function finalise(value: number): number {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** landing ark-clock.ts `hash32` for string parts. */
function hash32(...parts: string[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) h = finalise(fnv(part, h));
  return h >>> 0;
}

const unit = (...parts: string[]) => hash32(...parts) / 4294967296;
/** landing ark-clock.ts `centred`: in [-1, 1], the mean of two draws. */
const centred = (...parts: string[]) => unit(...parts, "a") + unit(...parts, "b") - 1;

export interface Temperament {
  bold: number;
  wander: number;
}

const cache = new Map<string, Temperament>();

/** An animal's temperament from its id (fixed for life; the same on every run, server and scene). */
export function temperamentOf(id: string): Temperament {
  let t = cache.get(id);
  if (!t) {
    if (cache.size > 200000) cache.clear();
    cache.set(id, (t = { bold: centred(id, "bold"), wander: centred(id, "wander") }));
  }
  return t;
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;

/** flee: a catch chance against `prey` moved by its boldness (temperament on), clamped 0.02..0.98. Off: `chance`. */
export function fleeChance(world: World, prey: Animal, chance: number): number {
  const c = world.config.temperament;
  if (!c || !(c.flee > 0)) return chance;
  return round4(Math.min(0.98, Math.max(0.02, chance + c.flee * temperamentOf(prey.id).bold)));
}

/** persist: the factor on a hunter's cooldown after a miss. Off: 1. */
export function persistFactor(world: World, hunter: Animal): number {
  const c = world.config.temperament;
  return c ? 1 - c.persist * temperamentOf(hunter.id).bold : 1;
}

/** roam: the factor on an animal's foray radius. Off: 1. */
export function roamFactor(world: World, a: Animal): number {
  const c = world.config.temperament;
  return c ? 1 + c.roam * temperamentOf(a.id).wander : 1;
}

/** mate: the factor on a far pair's search range. Off: 1. */
export function mateFactor(world: World, a: Animal, b: Animal): number {
  const c = world.config.temperament;
  return c ? 1 + c.mate * (temperamentOf(a.id).wander + temperamentOf(b.id).wander) / 2 : 1;
}
