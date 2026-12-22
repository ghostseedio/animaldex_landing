// Web twin of AnimalDex supabase/functions/_shared/ark-orders/reach.ts (hand-adapted: the imports are the web's atlas, senses table, will engine and
// order-reach.ts; the sense table is set by ../ark-reach-atlas.ts). Keep the two in step.
// Order reach in the chat (lane ORDER-DISTANCE, 2026-12-19; ark-ecology order-reach.ts is the rule). Before the animal answers an order
// aimed at a mentioned animal, the chat measures the real distance between the two homes on the same positions atlas the engine reads,
// in metres, against the asked animal's reach in an order's window, so its answer is honest: "I'll head over to the duck by the river"
// (within reach: it travels there, then acts) or "it is right across the island, too far for me" (the judge refuses too_far_to_reach).
// The engine measures again when it settles the order (the authority); the two read the same homes from the same slots.
//
// On only while the engine's switches `orders`, `order_targets` and `order_reach` are all on (voyage_config; read once a minute per worker),
// on the v3 world (its atlas: ../ark-reach-atlas.ts, fetched once per instance, sha-256 pinned). Anything missing (switch off, another
// world, the atlas or a slot unavailable): no measure, and the chat keeps the zone rule (too_far_away) exactly as before.
//
// Pure apart from the `admin` it is handed: no fetch, no user id, no card id, no model call.
import { type Atlas, habitatAt, homeOf } from "@/ark-scene/positions/positions";
import { searchKindOf } from "@/ark-scene/senses";
import { speciesRow } from "@/ark-scene/will/species";
import { type DistanceWords, levelReachFactor, maskSpan, type Mover, reachBetween } from "@/lib/ask-animaldex/ark-orders/order-reach";

export type ReachAdmin = {
  from: (table: string) => {
    select: (columns: string) => { in: (column: string, values: readonly string[]) => PromiseLike<{ data: unknown; error: unknown }> };
  };
};

const on = (v: unknown) => v === true || v === "true";

/** The engine's switches as the chat reads them: the reach (orders, order_targets, order_reach all true), the world's layout, and
 * (lane LEVEL-PERKS) `level_perks`: the asker's card level lengthens its order window as the engine's does (level-perks.ts). */
export type ReachSwitch = { on: boolean; layout: string; levelPerks: boolean };

/** voyage_config rows -> the reach is on (orders, order_targets, order_reach all true) and the world's layout. */
export function reachConfig(rows: unknown): ReachSwitch {
  const m = new Map<string, unknown>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row && typeof row === "object" && typeof (row as { key?: unknown }).key === "string") m.set((row as { key: string }).key, (row as { value?: unknown }).value);
  }
  const layout = m.get("world_layout");
  return {
    on: on(m.get("orders")) && on(m.get("order_targets")) && on(m.get("order_reach")),
    layout: typeof layout === "string" ? layout : "v2",
    levelPerks: on(m.get("level_perks")),
  };
}

const TTL_MS = 60_000;
let switchCache: { at: number; value: Promise<ReachSwitch> } | null = null;

/** The engine's switches for the reach, once a minute per worker; off for anything unreadable. */
export function reachSwitch(admin: ReachAdmin, nowMs = Date.now()): Promise<ReachSwitch> {
  if (switchCache && nowMs - switchCache.at < TTL_MS) return switchCache.value;
  const off: ReachSwitch = { on: false, layout: "v2", levelPerks: false };
  const value = Promise.resolve(
    admin.from("voyage_config").select("key, value").in("key", ["orders", "order_targets", "order_reach", "world_layout", "level_perks"]),
  ).then((r) => (r.error ? off : reachConfig(r.data)), () => off);
  switchCache = { at: nowMs, value };
  return value;
}

/** One end of the measure, as voyage_mention_targets_v1 answers it (20270227100000). */
export type ReachEnd = {
  island: string | null;
  zone: string | null;
  slug: string | null;
  speciesProfileId: string | null;
  kindId: string | null;
  slot: number | null;
  rank: number | null;
};

/** What the chat knows of the distance: the prompt's data and the judge's. */
export type MentionReach = {
  ok: boolean;
  distance_m: number;
  walk_m: number;
  reach_m: number;
  /** The walk's time on the room's clock (s, rounded; 0: none). */
  walk_s: number;
  words: DistanceWords;
  /** Where the target lives: its zone and habitat band there. */
  zone: string | null;
  place: string | null;
};

/** The level perk's read (lane LEVEL-PERKS): what the chat's measure needs to call. */
export type LevelAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

/**
 * (lane LEVEL-PERKS) The asker's card level for its order window (card_level_of: the card's summed XP as a level, the same number
 * the engine reads through voyage_level_perks_v1), or null: `level_perks` off, the reach off, no card, or the read failed (then
 * the window is the plain one, as the engine's for an animal it has no level for).
 */
export async function reachLevelOf(admin: LevelAdmin, sw: ReachSwitch, captureId: string | null | undefined): Promise<number | null> {
  if (!sw.on || !sw.levelPerks || !captureId) return null;
  try {
    const r = await admin.rpc("card_level_of", { p_capture: captureId });
    const v = Number(r.data);
    return r.error || !Number.isFinite(v) || v < 1 ? null : v;
  } catch {
    return null;
  }
}

/**
 * The reach from the asker's animal to a mentioned one on `atlas` (order-reach.ts), or null when either home is not on it.
 * `level`: the asker's card level (reachLevelOf; null with `level_perks` off): its window is levelReachFactor(level) long.
 */
export function measureReach(atlas: Atlas, from: ReachEnd, to: ReachEnd, level: number | null = null): MentionReach | null {
  if (!from.slug || !to.slug || !from.zone || !to.zone || from.slot === null || to.slot === null) return null;
  if ((from.island ?? "wild") !== (to.island ?? "wild")) return null;
  const island = from.island ?? "wild";
  const home = (e: ReachEnd) => homeOf(atlas, { island, zone: e.zone!, slug: e.slug!, speciesId: e.speciesProfileId ?? "", slot: e.slot!, rank: e.rank ?? 0 });
  const ha = home(from), hb = home(to);
  if (!ha || !hb) return null;
  const row = speciesRow(from.slug);
  const roam = (searchKindOf(from.kindId) ?? searchKindOf(from.speciesProfileId))?.roam;
  const mover: Mover = {
    sessile: ha.sheet.move === "sessile", flies: !!ha.sheet.flies, cls: row?.taxClass ?? null,
    kg: row && row.massKg > 0 ? row.massKg : null, roam: typeof roam === "number" ? roam : null,
  };
  const r = reachBetween(ha, hb, mover, maskSpan(atlas.islands[island]?.mask), level !== null ? levelReachFactor(level) : 1);
  return {
    ok: r.ok, distance_m: r.distance, walk_m: r.walk, reach_m: r.reach, walk_s: Number.isFinite(r.seconds) ? r.seconds : -1, words: r.words,
    zone: to.zone, place: habitatAt(atlas, island, hb.x, hb.z),
  };
}

/** For tests: forget the cached switch. */
export function resetReachSwitch(): void {
  switchCache = null;
}
