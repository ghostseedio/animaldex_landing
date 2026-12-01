// Player control, where a released animal is (decision 554, DECISIONS 555; owner 2026-12-01 "always think server" and
// "no glitching, jumping, dissappearing, teleporting ever"): the ONE rule the engine (voyage-world, engine-live) and the
// 3D scene (lane LOCATION, ~/AnimalDex-work/location/HANDOFF.md "the release contract") both call, so every viewer and
// the engine put a released animal in the same place at the same moment.
//
//   kept pose (voyage_player_rests_v1: where the player let go, and when)
//     -> HOLD: it stays exactly there for RELEASE_HOLD_S;
//     -> WALK: k = (t - at - HOLD) x walk / D0, D0 = |lifeAtSetOff - kept| (fixed at the set-off, so k is linear in time
//        and pure); drawn = kept + (life(t) - kept) x smoothstep(k); facing the travel;
//     -> DONE at k >= 1: exactly its life's pose (its schedule) from then on.
// `life(t)` is wherever the caller's own rule has the animal at t: the scene's schedule pose; the engine's home centre
// (positions.ts homeOf, constant). Times are the server's epoch seconds (the engine converts its Ark days with
// positions.ts epochMsAt; the scene uses its shared clock).
//
// RULES FOR THIS FILE (it is copied byte-for-byte into the web, next to positions.ts, like positions.ts itself):
// - Pure: no I/O, no Date, no Math.random, no globals. Same inputs, same outputs, on Deno and in every browser.
// - Import-free and ES5-safe at runtime: no Map/Set, no Math.imul/hypot/log2, no Array#find/includes, no
//   Object.assign/entries, no `**`, no optional chaining or `??`. (TypeScript syntax is fine: both sides compile it.)
// - Changing a result changes where every viewer draws the animal: bump RELEASE_PATH_VERSION and re-pin the web copy.

/**
 * 1 (2026-12-01): LOCATION's proposed shape (hold, then a smoothstep blend toward the life pose), with PC-ENGINE-PLAN's
 * hold of 10 minutes (the owner: it stays where it was left) and a walk of at most RELEASE_WALK_MAX_S.
 */
export const RELEASE_PATH_VERSION = 1;

/** It stays where it was left this long (s). LOCATION proposed 6 s (practice's Entry.left); see DECISIONS 555. */
export const RELEASE_HOLD_S = 600;

/** The longest walk back (s): a pose kept far from its life walks faster (walk raised to D0 / this). */
export const RELEASE_WALK_MAX_S = 300;

/** The kind's walk (m/s) is clamped to this range. */
export const RELEASE_WALK_MIN = 0.15;
export const RELEASE_WALK_TOP = 2.5;

export interface ReleaseKept {
  /** The kept pose (voyage_player_rests: where the player let go). */
  x: number;
  z: number;
  /**
   * Its facing at the release (radians, the scene's yaw). Null or absent (the rests read holds none yet): it faces the
   * way it will walk back, so every viewer agrees.
   */
  yaw?: number | null;
  /** The release time, the server's epoch seconds. */
  at: number;
  /** The kind's walk (m/s): releaseWalk(sheet.move, sheet.len) on both sides; clamped here. */
  walk: number;
}

export interface ReleasePose {
  x: number;
  z: number;
  yaw: number;
  phase: "hold" | "walk" | "done";
}

/** The kind's walk back (m/s), from the atlas sheet both sides read (positions.ts Sheet: move, len): unhurried. */
export function releaseWalk(move: string | null | undefined, len: number): number {
  const L = len > 0 ? len : 0.3;
  let v: number;
  if (move === "fly") v = 1.5 + 1.5 * L;
  else if (move === "swim") v = 0.4 + 0.5 * L;
  else if (move === "slither" || move === "crawl" || move === "cling" || move === "burrow") v = 0.15 + 0.3 * L;
  else v = 0.4 + 0.6 * L;
  return clampWalk(v);
}

function clampWalk(v: number): number {
  return v > RELEASE_WALK_TOP ? RELEASE_WALK_TOP : v < RELEASE_WALK_MIN || !(v === v) ? RELEASE_WALK_MIN : v;
}

function dist(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  return Math.sqrt(dx * dx + dz * dz);
}

/** The walk actually used: the kind's, clamped, and raised so that D0 takes at most RELEASE_WALK_MAX_S. */
function walkOf(kept: ReleaseKept, d0: number): number {
  const w = clampWalk(kept.walk);
  const need = d0 / RELEASE_WALK_MAX_S;
  return need > w ? need : w;
}

/** When it is back (epoch s): at + HOLD + D0 / walk. */
export function releaseEnds(kept: ReleaseKept, lifeAtSetOff: { x: number; z: number }): number {
  const d0 = dist(kept.x, kept.z, lifeAtSetOff.x, lifeAtSetOff.z);
  return kept.at + RELEASE_HOLD_S + (d0 > 0 ? d0 / walkOf(kept, d0) : 0);
}

/**
 * Where a released animal is at epoch second t, given where its life has it at t (`life`) and at the set-off
 * (`lifeAtSetOff` = life(at + HOLD)). Before `at` (a clock behind the server's) it holds too: never backwards.
 */
export function releasePose(kept: ReleaseKept, t: number, life: { x: number; z: number }, lifeAtSetOff: { x: number; z: number }): ReleasePose {
  const d0 = dist(kept.x, kept.z, lifeAtSetOff.x, lifeAtSetOff.z);
  const out = Math.atan2(lifeAtSetOff.x - kept.x, lifeAtSetOff.z - kept.z);
  const holdYaw = typeof kept.yaw === "number" && kept.yaw === kept.yaw ? kept.yaw : out;
  const go = t - kept.at - RELEASE_HOLD_S;
  if (!(go > 0)) return { x: kept.x, z: kept.z, yaw: holdYaw, phase: "hold" };
  const k = d0 > 0 ? (go * walkOf(kept, d0)) / d0 : 1;
  if (k >= 1) return { x: life.x, z: life.z, yaw: Math.atan2(life.x - kept.x, life.z - kept.z), phase: "done" };
  const s = k * k * (3 - 2 * k);
  const dx = life.x - kept.x, dz = life.z - kept.z;
  return { x: kept.x + dx * s, z: kept.z + dz * s, yaw: dx === 0 && dz === 0 ? holdYaw : Math.atan2(dx, dz), phase: "walk" };
}
