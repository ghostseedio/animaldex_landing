/**
 * The wild island's biomes from its climate fields (islands plan §2.2): climate fields, not nearest centres.
 *
 * - **Landform zones** come first, each a smooth membership of the land itself: the river and the lake (their water and
 *   banks), the wetland (its low basin), the coast (low ground near the sea), the polar cove (the coldest low ground),
 *   the mountains (by elevation). Each takes its share of what is left, in that order.
 * - **Climate zones** share the rest by temperature and moisture, as in a Whittaker chart: rainforest (warm, wet),
 *   woodland (temperate), grassland and savanna (warm, half dry), desert (dry). Their weights are a soft-max over each
 *   zone's distance from its place in (temperature, moisture), so a boundary follows the fields' contours: valleys,
 *   slopes and the rain shadow, never a straight line or a circle.
 *
 * The transitions are 20–50 m wide (measured in `summary.ts` and the tests). The zone ids are the Ark's own (the 11
 * wild zones; `farm_garden` is never present), so species zones, spawn tags, food links and the harness don't change.
 */

import {smoothstep} from "@/ark-scene/world";
import type {ArkZone} from "@/ark-scene/types";
import {onWildLayout} from "@/ark-scene/islands/wild/layout";

/** The land zones, in `world.ts` GroundSample's key order (farm_garden kept at 0 for its shape). */
export const WILD_LAND_ZONES = ["farm_garden", "seashore", "river_lake", "wetland", "rainforest", "woodland", "grassland", "desert", "mountains", "polar"] as const;
export type WildLandZone = typeof WILD_LAND_ZONES[number];
export type ZoneWeights = Record<WildLandZone, number>;

/** The wild island's zones (no farm_garden: decision 16 took garden and countryside wildlife to the town). */
export const WILD_ZONES: readonly ArkZone[] = ["coral_reef", "open_ocean", "seashore", "river_lake", "wetland", "rainforest", "woodland", "grassland", "desert", "mountains", "polar"];

/** Each climate zone's place in (temperature, moisture). */
let CLIMATE: ReadonlyArray<{zone: "rainforest" | "woodland" | "grassland" | "desert"; t: number; m: number}> = [
    {zone: "rainforest", t: 0.88, m: 0.84},
    {zone: "woodland", t: 0.63, m: 0.6},
    {zone: "grassland", t: 0.84, m: 0.36},
    {zone: "desert", t: 0.84, m: 0.06}
];
/** The soft-max's temperature in climate space (smaller: sharper edges). */
let CLIMATE_SOFTNESS = 0.02;

/**
 * WORLD-LAYOUT v3 (docs/ark/world-layout/PLAN.md §3.1): the same four climate zones, the woodland in four places of
 * climate space so the hot zones keep to hot ground: temperate woodland in the middle, cloud forest where it is wet and
 * cool (without it the wettest cool ground was read as rainforest), a cool dry woodland where it is dry and cool
 * (without it the driest cool ground was read as grassland), and the dry forest of the warm south between the jungle
 * and the savanna. Every hot zone (rainforest, grassland, desert) then needs a temperature over about 0.72, which v3's
 * temperature (`fields.ts`) keeps about 140 m from the cold. The soft-max softer (ecotones of 40–80 m, not 15–47).
 */
const CLIMATE_V2 = CLIMATE;
const CLIMATE_V3: typeof CLIMATE = [
    {zone: "rainforest", t: 0.93, m: 0.86},
    {zone: "woodland", t: 0.62, m: 0.58},
    {zone: "woodland", t: 0.56, m: 0.98},
    {zone: "woodland", t: 0.62, m: 0.22},
    {zone: "woodland", t: 0.96, m: 0.6},
    {zone: "grassland", t: 0.91, m: 0.36},
    {zone: "desert", t: 0.88, m: 0.04}
];
let V3 = false;
onWildLayout((layout) => {
    V3 = layout === "v3";
    CLIMATE = V3 ? CLIMATE_V3 : CLIMATE_V2;
    CLIMATE_SOFTNESS = V3 ? 0.025 : 0.02;
});

export type BiomeInputs = {
    temperature: number;
    moisture: number;
    /** The regional elevation (m): the land's broad shape, without the mountains' arêtes and gullies. */
    elevation: number;
    /** Metres inside the coast. */
    inland: number;
    /** 0…1: the river's and the lake's water and banks. */
    freshBank: number;
    /** 0…1: the wetland's basin. */
    basin: number;
    /** 0…1: how much a cliff this coast is. */
    cliff: number;
    /** 0…1: near the mouth (the estuary's mangroves widen the coast). */
    estuary: number;
    /** 0…1: the cove's ice shelf. */
    ice: number;
    /** A little noise (0…1) to rag the edges. */
    rag: number;
};

/** The memberships of the landform zones (0…1 each) before they take their shares. */
export function landforms(i: BiomeInputs): {river_lake: number; wetland: number; seashore: number; polar: number; mountains: number} {
    if (V3) return landformsV3(i);
    const r = i.rag - 0.5;
    const coastReach = 13 + 18 * i.estuary - 7 * i.cliff;
    const seashore = smoothstep(coastReach + 14, coastReach - 14, i.inland + 10 * r) * (1 - smoothstep(4, 11, i.elevation + 3 * r));
    const cold = smoothstep(0.32, 0.1, i.temperature + 0.05 * r);
    const polar = Math.max(i.ice, cold * (1 - smoothstep(18, 34, i.elevation + 6 * r)));
    const mountains = smoothstep(12, 44, i.elevation + 8 * r);
    return {river_lake: i.freshBank, wetland: i.basin, seashore, polar, mountains};
}

/**
 * v3's landforms: the cold side's tundra and shore are the polar zone below 34–52 m (above it the mountains': alpine,
 * snowfield, glacier); the mountains from 22–52 m of regional height (the montane conifers below it are the woodland's).
 */
function landformsV3(i: BiomeInputs): {river_lake: number; wetland: number; seashore: number; polar: number; mountains: number} {
    const r = i.rag - 0.5;
    const coastReach = 14 + 18 * i.estuary - 7 * i.cliff;
    const seashore = smoothstep(coastReach + 16, coastReach - 16, i.inland + 10 * r) * (1 - smoothstep(4, 11, i.elevation + 3 * r));
    const cold = smoothstep(0.47, 0.35, i.temperature + 0.04 * r);
    const polar = Math.max(i.ice, cold * (1 - smoothstep(34, 52, i.elevation + 6 * r)));
    const mountains = smoothstep(22, 52, i.elevation + 8 * r);
    return {river_lake: i.freshBank, wetland: i.basin, seashore: Math.max(seashore * (1 - cold), 0), polar, mountains};
}

/** The zone weights at a point (summing to 1 over the land zones). */
export function zoneWeights(i: BiomeInputs): ZoneWeights {
    const forms = landforms(i);
    const out: ZoneWeights = {farm_garden: 0, seashore: 0, river_lake: 0, wetland: 0, rainforest: 0, woodland: 0, grassland: 0, desert: 0, mountains: 0, polar: 0};
    let left = 1;
    for (const zone of ["wetland", "river_lake", "polar", "seashore", "mountains"] as const) {
        const w = forms[zone] * left;
        out[zone] = w;
        left -= w;
    }
    if (left > 1e-6) {
        const scores = CLIMATE.map((c) => -((i.temperature - c.t) ** 2 + (i.moisture - c.m) ** 2) / CLIMATE_SOFTNESS);
        const top = Math.max(...scores);
        const raw = scores.map((s) => Math.exp(s - top));
        const total = raw.reduce((sum, w) => sum + w, 0);
        // (v3's woodland stands in several places of climate space: its shares add up. v2 has each zone once. And a hot zone
        // never on ground under 0.68: what it would have had is the woodland's, so no hot ground lies near the cold.)
        if (V3) {
            const hotCap = smoothstep(0.68, 0.74, i.temperature);
            CLIMATE.forEach((c, k) => {
                const share = (raw[k] / total) * left;
                const hot = c.zone !== "woodland";
                out[c.zone] += hot ? share * hotCap : share;
                if (hot) out.woodland += share * (1 - hotCap);
            });
        }
        else CLIMATE.forEach((c, k) => {
            out[c.zone] = (raw[k] / total) * left;
        });
    }
    return out;
}

/** The land zone with the most weight. */
export function topZone(w: ZoneWeights): WildLandZone {
    let best: WildLandZone = "grassland";
    let weight = -1;
    for (const zone of WILD_LAND_ZONES) {
        if (w[zone] > weight) {
            weight = w[zone];
            best = zone;
        }
    }
    return best;
}
