/**
 * Where the water's surface is (graphics pass, batch 5). The sea rises and
 * falls with the tide (`ark-clock.ts` seaLevelAt); the lake and the river keep
 * their own fixed level, whatever the tide does. The ground shader, the two
 * water meshes (`terrain.ts`) and the sampler all use this one rule, so an
 * animal floats on the surface that is drawn.
 *
 * Pure: no three.js.
 */

import {arkWildWorld, LAKE, pointMemo, sampleGround, sampleGroundShared, smoothstep, type GroundSample} from "@/ark-scene/world";

/** The lake's and the river's surface (m), fixed (today's world; the v2 world's descends with its river: `freshLevelAt`). */
export const FRESH_LEVEL = 0;

/**
 * The river's tidal reach (graphics pass 2026-11-14): how much a stretch of river whose own surface stands at `level`
 * (m) follows the sea (0…1). The v2 river comes down to 0.05 m where it meets the sea, and the sea moves ±0.35 m with
 * the tide: at low water the river ended in a ledge over the sea, at high water in a step down under it. Its last
 * stretch (its level under 0.2 m: about its last 15 m) is drawn eased onto the sea's level (`tidalFreshLevel`), so the
 * two surfaces meet at every tide. Kept that short on purpose: what floats there (a swimmer, a lily pad) still stands
 * at the river's own level (`sea-depth.ts` waterSurfaceAt), so only that stretch can show them a little off the drawn
 * water at the highest and lowest tides. Higher water (the rest of the river, the wetland's pools, the lake) never moves.
 */
export function tidalReach(level: number): number {
    return smoothstep(0.2, 0.06, level);
}

/** A tidal stretch of river as it is drawn: its own level eased onto the sea's (`tidalReach`). */
export function tidalFreshLevel(level: number, seaLevel: number): number {
    return level + (seaLevel - level) * tidalReach(level);
}

/** The v2 world's sample carries its own fresh water (`islands/wild/ground.ts`): how much, and its surface. */
type V2Fresh = {fresh?: number; freshLevel?: number | null};

/** How much a point is fresh water (0…1; 0.5 and up is drawn as the lake or river), from its ground sample. */
export function freshFrom(sample: Pick<GroundSample, "river" | "inland">, x: number, z: number): number {
    if (arkWildWorld()) return (sample as V2Fresh).fresh ?? 0;
    const lake = smoothstep(LAKE.r + 4, LAKE.r, Math.hypot(x - LAKE.x, z - LAKE.z));
    const river = sample.river < 5 && sample.inland > 4 ? 1 : 0;
    return Math.min(lake + river, 1);
}

export function freshWaterAt(x: number, z: number): number {
    return freshFrom(sampleGround(x, z), x, z);
}

/** The fresh water's surface over a point (m): today's world's fixed level; v2's lake's or river's own level there (the river descends). */
export function freshLevelAt(x: number, z: number): number {
    if (!arkWildWorld()) return FRESH_LEVEL;
    return freshLevelFrom(sampleGround(x, z));
}

/** `freshLevelAt` from a ground sample already taken there (no second sample). */
export function freshLevelFrom(sample: GroundSample): number {
    if (!arkWildWorld()) return FRESH_LEVEL;
    return (sample as V2Fresh).freshLevel ?? FRESH_LEVEL;
}

/**
 * Part C (lane TB): another island's own water, inside its square: its surface over a point (the town's canal, ponds and
 * pools at their own levels), its ground's height where there is no water, or null where its water is the sea's.
 * Unset (one island, or before the town is in): every answer below is exactly as before.
 */
export type IslandWater = {
    /** Trip planning (`waterLevelAt`): the water's level, the ground's height on dry land, null at sea (the tide's). */
    level: (x: number, z: number) => number | null;
    /** Every frame (`sea-depth.ts` waterSurfaceAt): the water's level, or null (the sea's, and dry land's: no water over it). */
    surface: (x: number, z: number) => number | null;
    /**
     * p3 (reflect, `water-reflect.ts`): still water, where reflections are drawn: its level; NaN for a basin of the sea
     * held still (the town's harbour: the sea's level now); null for dry land and the open sea; undefined outside the
     * island (the wild island answers there).
     */
    still?: (x: number, z: number) => number | null | undefined;
};

let islandWater: IslandWater | null = null;

export function setIslandWater(water: IslandWater | null): void {
    islandWater = water;
}

export function islandWaterNow(): IslandWater | null {
    return islandWater;
}

/** The water's surface over a point: the lake's or river's level there, else the sea's level now. */
export function waterLevelAt(x: number, z: number, seaLevel: number): number {
    const own = islandWater ? islandWater.level(x, z) : null;
    if (own !== null) return own;
    const fresh = freshLevelHere(x, z);
    return Number.isNaN(fresh) ? seaLevel : fresh;
}

/**
 * `freshWaterAt(x, z) >= 0.5 ? freshLevelAt(x, z) : NaN` from one ground sample (they were two of the same point),
 * remembered by the exact point (PERF 12-04, `world.ts` pointMemo).
 */
// (Lane perf-ark-frame: the whole sample shared with `heightAt`'s memo, which asks the same points, and 16,384 points.)
const freshLevelHere = pointMemo(16384, (x, z) => {
    const sample = sampleGroundShared(x, z);
    return freshFrom(sample, x, z) >= 0.5 ? freshLevelFrom(sample) : Number.NaN;
});
