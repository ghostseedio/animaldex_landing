/**
 * WORLD-LAYOUT v3: the woods' groves (the owner, 2026-12-02: "reduce trees i.e. expand open land"): a broad noise about
 * 45 m across that clumps the trees kept (`scenery.ts` v3Keeps) into groves with open country between, and how much of
 * a woods' cover a point keeps, for the ground's colour (`render/ground.ts`: meadow in the open, forest floor under the
 * groves). Pure; no imports but the noise (the ground worker bundles it).
 */

import {fbm} from "@/ark-scene/world";

/** 0 in the open … 1 in a grove's heart. */
export function groveOf(x: number, z: number): number {
    return Math.min(Math.max((fbm(x * 0.022 + 7.1, z * 0.022 - 3.3) - 0.5) / 0.28 + 0.5, 0), 1);
}

/** How much of the woods' cover a point keeps (0 open country … 1 the grove's), by v3Keeps' rule at a share of 0.4. */
export function v3TreeCover(x: number, z: number): number {
    return Math.min(Math.max((0.4 - 0.75 * groveOf(x, z)) / 0.25, 0), 1);
}
