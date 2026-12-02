/**
 * WORLD-ART: the cold country's planting recipes (the owner, 2026-12-02: "i asked for a whole snow biome"), for the
 * polar land WORLD-WILD adds and today's north coast. By band, from the sea up:
 *
 * - polar_sea: pack ice, floes thickest near the shore (`floesPerHa`, drawn by `art/snow-render.ts`);
 * - polar_shore: shingle and snow, lichen on the stones, a little moss;
 * - tundra: moss cushions, lichen crusts, dwarf willow and birch, cotton grass in the wet lows, frozen ponds;
 * - scree: lichen on the stones, almost nothing else;
 * - alpine: krummholz (the treeline's wind-stunted conifers), dwarf shrubs, moss;
 * - snowfield / glacier / ice: bare (the ground's snow and ice; rocks' snow caps).
 *
 * `TREELINE`: the gradual change for WORLD-WILD's tree seeding, by the ground's temperature (`sampleWildGround`'s
 * `temperature`, 0 cold … 1 hot): tundra without trees → krummholz → open boreal (spruce, pine, birch) → closed boreal
 * → mixed → the temperate wood. Pure; x east, z south, y up, metres.
 */

import type {HabitatBand} from "@/ark-scene/islands/wild/habitat";
import type {SnowPlantKind} from "@/ark-scene/islands/wild/art/snow-plants";
import {SNOW_PLANT_KINDS} from "@/ark-scene/islands/wild/art/snow-plants";

export type ColdRecipe = {
    plants: Partial<Record<SnowPlantKind, {perHa: number; scale: readonly [number, number]; clump: number}>>;
    /** Ice floes a hectare of sea (polar_sea only), at the shore; thinning to a quarter 60 m out. */
    floesPerHa?: number;
    /** Frozen ponds a hectare of flat low ground. */
    pondsPerHa?: number;
    /** Snow falling (0…1) and the cold air's strength (0…1). */
    snowfall: number;
    air: number;
};

export const COLD_RECIPES: Partial<Record<HabitatBand, ColdRecipe>> = {
    polar_sea: {plants: {}, floesPerHa: 70, snowfall: 0.8, air: 0.7},
    polar_shore: {plants: {lichen: {perHa: 1100, scale: [0.8, 1.6], clump: 3}, moss: {perHa: 500, scale: [0.8, 1.4], clump: 3}, cotton: {perHa: 200, scale: [0.8, 1.2], clump: 4}, shrub: {perHa: 200, scale: [0.7, 1.2], clump: 3}, tussock: {perHa: 500, scale: [0.8, 1.3], clump: 4}}, snowfall: 0.8, air: 0.7},
    tundra: {plants: {moss: {perHa: 1500, scale: [0.9, 1.9], clump: 4}, lichen: {perHa: 1900, scale: [0.9, 2], clump: 3}, shrub: {perHa: 900, scale: [0.9, 1.7], clump: 5}, cotton: {perHa: 500, scale: [0.9, 1.4], clump: 6}, tussock: {perHa: 1300, scale: [0.8, 1.5], clump: 6}, heather: {perHa: 1000, scale: [0.9, 1.8], clump: 5}}, pondsPerHa: 16, snowfall: 0.7, air: 0.6},
    scree: {plants: {lichen: {perHa: 1600, scale: [0.6, 1.3], clump: 2}, moss: {perHa: 120, scale: [0.6, 1], clump: 2}}, snowfall: 0.8, air: 0.6},
    alpine: {plants: {krummholz: {perHa: 220, scale: [0.7, 1.4], clump: 3}, shrub: {perHa: 400, scale: [0.7, 1.2], clump: 3}, heather: {perHa: 700, scale: [0.8, 1.5], clump: 4}, moss: {perHa: 500, scale: [0.7, 1.3], clump: 3}, lichen: {perHa: 800, scale: [0.7, 1.4], clump: 3}, cotton: {perHa: 150, scale: [0.8, 1.2], clump: 4}}, snowfall: 0.6, air: 0.5},
    snowfield: {plants: {lichen: {perHa: 60, scale: [0.6, 1], clump: 1}}, snowfall: 1, air: 0.8},
    glacier: {plants: {}, snowfall: 1, air: 0.85},
    ice: {plants: {}, snowfall: 1, air: 0.85}
};

/** The bands the snow kit draws in. */
export const COLD_BANDS = Object.keys(COLD_RECIPES) as HabitatBand[];

/**
 * The treeline, coldest first: below each `upTo` temperature, the trees a hectare and their mix (library assets).
 * The seeding blends each step into the next over `blend` of temperature (no hard line between the bands).
 */
export const TREELINE: ReadonlyArray<{upTo: number; name: string; perHa: number; picks: ReadonlyArray<{asset: string; share: number; scale: readonly [number, number]}>}> = [
    {upTo: 0.18, name: "tundra", perHa: 0, picks: []},
    // (Krummholz is this lane's, drawn as plants: `alpine` and the tundra's warm edge.)
    {upTo: 0.26, name: "krummholz", perHa: 0, picks: []},
    {upTo: 0.34, name: "open boreal", perHa: 60, picks: [{asset: "spruce-b", share: 0.5, scale: [0.4, 0.6]}, {asset: "pine-b", share: 0.2, scale: [0.4, 0.55]}, {asset: "birch-b", share: 0.3, scale: [0.35, 0.5]}]},
    {upTo: 0.44, name: "boreal", perHa: 180, picks: [{asset: "spruce-a", share: 0.45, scale: [0.5, 0.75]}, {asset: "spruce-c", share: 0.2, scale: [0.5, 0.7]}, {asset: "pine-a", share: 0.2, scale: [0.5, 0.7]}, {asset: "birch-a", share: 0.15, scale: [0.45, 0.65]}]},
    {upTo: 0.52, name: "mixed", perHa: 160, picks: [{asset: "spruce-a", share: 0.3, scale: [0.55, 0.75]}, {asset: "pine-c", share: 0.2, scale: [0.5, 0.7]}, {asset: "birch-c", share: 0.3, scale: [0.5, 0.7]}, {asset: "willow-a", share: 0.2, scale: [0.5, 0.7]}]}
    // (Above 0.52: the temperate wood as WORLD-WILD seeds it today.)
];
export const TREELINE_BLEND = 0.04;

// MARK: - The planter (as the jungle's: pure, by whole cell of the world)

export type ColdPlant = {kind: SnowPlantKind; x: number; z: number; yaw: number; scale: number};
export const COLD_CELL = 4;

function unit(i: number, j: number, salt: number): number {
    const s = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453;
    return s - Math.floor(s);
}

/** The cold plants of every whole cell in [x0, x1) × [z0, z1): each cell's from its own seed. */
export function coldPlantsIn(x0: number, z0: number, x1: number, z1: number, bandAt: (x: number, z: number) => HabitatBand | null, open: (x: number, z: number, r: number) => boolean): ColdPlant[] {
    const out: ColdPlant[] = [];
    const area = (COLD_CELL * COLD_CELL) / 10000;
    for (let i = Math.floor(x0 / COLD_CELL); i < Math.ceil(x1 / COLD_CELL); i++) {
        for (let j = Math.floor(z0 / COLD_CELL); j < Math.ceil(z1 / COLD_CELL); j++) {
            const band = bandAt((i + 0.5) * COLD_CELL, (j + 0.5) * COLD_CELL);
            const recipe = band ? COLD_RECIPES[band] : undefined;
            if (!recipe) continue;
            SNOW_PLANT_KINDS.forEach((kind, k) => {
                const spec = recipe.plants[kind];
                if (!spec) return;
                const clumps = (spec.perHa * area) / spec.clump;
                const n = Math.floor(clumps) + (unit(i, j, 210 + k) < clumps - Math.floor(clumps) ? 1 : 0);
                for (let c = 0; c < n; c++) {
                    const px = (i + unit(i, j, 220 + k * 7 + c)) * COLD_CELL;
                    const pz = (j + unit(i, j, 240 + k * 7 + c)) * COLD_CELL;
                    const members = 1 + Math.floor(unit(i, j, 260 + k * 7 + c) * spec.clump);
                    for (let m = 0; m < members; m++) {
                        const a = unit(i, j, 280 + k * 13 + c * 5 + m) * Math.PI * 2;
                        const d = m === 0 ? 0 : 0.5 + 1.2 * unit(i, j, 300 + k * 13 + c * 5 + m);
                        const x = px + Math.cos(a) * d;
                        const z = pz + Math.sin(a) * d;
                        if (m && bandAt(x, z) !== band) continue;
                        const scale = spec.scale[0] + (spec.scale[1] - spec.scale[0]) * unit(i, j, 320 + k * 13 + c * 5 + m);
                        if (!open(x, z, 0.3 * scale)) continue;
                        // (Krummholz all lean one way, the wind's: their yaw varies a little round it.)
                        const yaw = kind === "krummholz" ? (unit(i, j, 340 + c) - 0.5) * 0.6 : unit(i, j, 340 + k * 13 + c * 5 + m) * Math.PI * 2;
                        out.push({kind, x, z, yaw, scale});
                    }
                }
            });
        }
    }
    return out;
}
