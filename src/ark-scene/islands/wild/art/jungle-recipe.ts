/**
 * WORLD-ART: the planting recipes by habitat band (the owner, 2026-12-02: "doesn't show jungle its like a forest").
 *
 * A rainforest is told from a temperate wood by its layers, not by its trees' count: emergents standing far over a
 * closed glossy evergreen canopy, an understorey of palms, tree ferns, bananas and heliconias, a ground of huge leaves
 * and ferns with almost no grass, lianas looped between the crowns, epiphytes on every limb, stranglers on the big
 * trunks, and the light inside it dim and green with shafts where the canopy breaks. This file is the table of those
 * layers per band, for WORLD-WILD's seeding (the trees, the floor's logs and litter, the grass), and the planter of the
 * plants this lane draws (`art/jungle-render.ts`): `plantsIn` is a pure function of a rectangle, keyed by whole cells
 * of the world, so any tile, in any order, on any thread, plants exactly the same plants (tiles agree at their seams).
 *
 * x east, z south, y up, metres, the island's own frame. Pure.
 */

import type {HabitatBand} from "@/ark-scene/islands/wild/habitat";

/** The plants this lane draws (procedural, instanced: `art/jungle-plants.ts`). */
export const JUNGLE_PLANT_KINDS = ["alocasia", "monstera", "fern", "tree-fern", "banana", "heliconia", "palmlet"] as const;
export type JunglePlantKind = (typeof JUNGLE_PLANT_KINDS)[number];

/** A tree layer's pick: a library asset, its share of the layer, its scale range. */
export type TreePick = {asset: string; share: number; scale: readonly [number, number]};

export type BandRecipe = {
    /**
     * The trees by layer, per hectare, for the band's seeding (WORLD-WILD's `jungle.ts` offers): emergents stand
     * alone over the canopy, the canopy closes between them, the understorey trees stand under it. No conifer.
     */
    trees: {
        emergent: {perHa: number; picks: readonly TreePick[]};
        canopy: {perHa: number; picks: readonly TreePick[]};
        understorey: {perHa: number; picks: readonly TreePick[]};
        /** Kinds that must not grow in the band (the seeding's other lists, the forest fill's and the decor's). */
        never: readonly string[];
    };
    /** The ground plants this lane draws, per hectare of open ground (not in water, a trunk or a clearing). */
    plants: Partial<Record<JunglePlantKind, {perHa: number; scale: readonly [number, number]; /** Clumped: drawn in groups of up to this many, a metre or two apart. */ clump: number}>>;
    /** For WORLD-WILD's floor and grass lists: their density against the temperate wood's (1 = as today). */
    floor: {grass: number; litter: number; mossyLogsPerHa: number; ferns: number};
    /** Epiphytes per jungle tree (on its branch holds) and stranglers' share of the big trees. */
    epiphytesPerTree: number;
    stranglerShare: number;
    /** Lianas: crown-to-crown links per hectare at most (`art/lianas.ts`). */
    lianasPerHa: number;
    /** The big-leaved plants' density at the band's edge against its inside (a rainforest's edge is a wall). */
    edge: number;
    /** The light inside: how much the plants are shaded, the mist's density, the shafts per hectare. */
    light: {shade: number; mist: number; shaftsPerHa: number};
};

/**
 * The recipes. Densities are of a real lowland rainforest at the island's scale (its trees are scaled 0.5–0.8, so a
 * real forest's 25 emergents and 400 canopy trees a hectare are taken as about 14 and 230 here, the heap's share kept).
 */
export const BAND_RECIPES: Partial<Record<HabitatBand, BandRecipe>> = {
    jungle: {
        trees: {
            emergent: {perHa: 14, picks: [{asset: "kapok-a", share: 0.5, scale: [0.6, 0.78]}, {asset: "kapok-b", share: 0.5, scale: [0.58, 0.74]}]},
            canopy: {perHa: 230, picks: [{asset: "emergent-b", share: 0.72, scale: [0.48, 0.74]}, {asset: "emergent-a", share: 0.28, scale: [0.42, 0.62]}]},
            // (Palms under the canopy and at its edges, never as the canopy itself: 40 % of v3's jungle was palms.)
            understorey: {perHa: 40, picks: [{asset: "palm-a", share: 0.4, scale: [0.55, 0.8]}, {asset: "palm-c", share: 0.6, scale: [0.5, 0.75]}]},
            never: ["conifer", "pine-a", "pine-b", "pine-c", "spruce-a", "spruce-b", "spruce-c", "yew-a", "yew-b", "birch-a", "birch-b", "birch-c"]
        },
        plants: {
            // (Denser and bigger than a real floor's: the stills, 2026-12-02, at a real floor's counts read as the
            // temperate wood with a few more ferns. The near ring is drawn whole, the far thinned: `jungle-render.ts`.)
            alocasia: {perHa: 1100, scale: [1, 1.9], clump: 3},
            monstera: {perHa: 650, scale: [1, 1.7], clump: 3},
            fern: {perHa: 2600, scale: [0.9, 1.7], clump: 6},
            "tree-fern": {perHa: 150, scale: [0.9, 1.5], clump: 2},
            banana: {perHa: 220, scale: [1, 1.5], clump: 4},
            heliconia: {perHa: 260, scale: [0.9, 1.4], clump: 5},
            palmlet: {perHa: 300, scale: [0.85, 1.35], clump: 3}
        },
        floor: {grass: 0.05, litter: 1.6, mossyLogsPerHa: 14, ferns: 1.5},
        epiphytesPerTree: 3,
        stranglerShare: 0.08,
        lianasPerHa: 90,
        edge: 2.2,
        light: {shade: 0.62, mist: 1, shaftsPerHa: 10}
    },
    cloud_forest: {
        trees: {
            emergent: {perHa: 4, picks: [{asset: "kapok-b", share: 1, scale: [0.5, 0.62]}]},
            canopy: {perHa: 200, picks: [{asset: "emergent-b", share: 1, scale: [0.4, 0.6]}]},
            understorey: {perHa: 10, picks: [{asset: "palm-c", share: 1, scale: [0.45, 0.6]}]},
            never: ["pine-a", "pine-b", "pine-c"]
        },
        plants: {
            fern: {perHa: 1800, scale: [0.8, 1.5], clump: 5},
            "tree-fern": {perHa: 180, scale: [0.8, 1.3], clump: 3},
            alocasia: {perHa: 120, scale: [0.6, 1], clump: 2}
        },
        floor: {grass: 0.15, litter: 1.3, mossyLogsPerHa: 20, ferns: 2},
        epiphytesPerTree: 5,
        stranglerShare: 0,
        lianasPerHa: 20,
        edge: 1.4,
        light: {shade: 0.5, mist: 1.6, shaftsPerHa: 3}
    }
};

// MARK: - The planter

/** A plant as planted: its kind, where its foot is (the ground's height is the caller's), its turn and size. */
export type PlantPlacement = {kind: JunglePlantKind; x: number; z: number; yaw: number; scale: number};

/** The planter's cell (m): each whole cell of the world plants from its own seed, whichever tile asks. */
export const PLANT_CELL = 4;

function unit(i: number, j: number, salt: number): number {
    const s = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453;
    return s - Math.floor(s);
}

/**
 * The plants of every whole cell inside [x0, x1) × [z0, z1) (snapped to the cell grid), for a band function and an
 * open-ground test (water, trunks, clearings and steep ground say no). Each cell rolls each kind's expected count from
 * its band's recipe (a whole number by its own dice), places a clump round a seeded point, and keeps what the open
 * test passes. Pure and order-free: a cell's plants depend only on its indices.
 */
export function plantsIn(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    bandAt: (x: number, z: number) => HabitatBand | null,
    open: (x: number, z: number, r: number) => boolean
): PlantPlacement[] {
    const out: PlantPlacement[] = [];
    const area = (PLANT_CELL * PLANT_CELL) / 10000;
    for (let i = Math.floor(x0 / PLANT_CELL); i < Math.ceil(x1 / PLANT_CELL); i++) {
        for (let j = Math.floor(z0 / PLANT_CELL); j < Math.ceil(z1 / PLANT_CELL); j++) {
            const cx = (i + 0.5) * PLANT_CELL;
            const cz = (j + 0.5) * PLANT_CELL;
            const band = bandAt(cx, cz);
            const recipe = band ? BAND_RECIPES[band] : undefined;
            if (!recipe) continue;
            // (At the band's edge, where light comes in from the side, a rainforest is a wall: the cells within a
            // couple of cells of another band grow the recipe's `edge` times as many of its big-leaved plants.)
            const edge = [[-2, 0], [2, 0], [0, -2], [0, 2]].some(([di, dj]) => bandAt(cx + di * PLANT_CELL, cz + dj * PLANT_CELL) !== band);
            JUNGLE_PLANT_KINDS.forEach((kind, k) => {
                const spec = recipe.plants[kind];
                if (!spec) return;
                // Clumps a cell: the expected count over the clump's size, its fraction by a die.
                const clumps = (spec.perHa * area * (edge && kind !== "fern" ? recipe.edge : 1)) / spec.clump;
                const n = Math.floor(clumps) + (unit(i, j, 10 + k) < clumps - Math.floor(clumps) ? 1 : 0);
                for (let c = 0; c < n; c++) {
                    const px = i * PLANT_CELL + unit(i, j, 20 + k * 7 + c) * PLANT_CELL;
                    const pz = j * PLANT_CELL + unit(i, j, 40 + k * 7 + c) * PLANT_CELL;
                    const members = 1 + Math.floor(unit(i, j, 60 + k * 7 + c) * spec.clump);
                    for (let m = 0; m < members; m++) {
                        const a = unit(i, j, 80 + k * 13 + c * 5 + m) * Math.PI * 2;
                        const d = m === 0 ? 0 : 0.6 + 1.3 * unit(i, j, 100 + k * 13 + c * 5 + m);
                        const x = px + Math.cos(a) * d;
                        const z = pz + Math.sin(a) * d;
                        // (A clump's members stay in the cell's band: a clump at the band's edge does not spill out.)
                        if (m && bandAt(x, z) !== band) continue;
                        const scale = spec.scale[0] + (spec.scale[1] - spec.scale[0]) * unit(i, j, 120 + k * 13 + c * 5 + m) * (m ? 0.85 : 1);
                        if (!open(x, z, 0.35 * scale)) continue;
                        out.push({kind, x, z, yaw: unit(i, j, 140 + k * 13 + c * 5 + m) * Math.PI * 2, scale});
                    }
                }
            });
        }
    }
    return out;
}
