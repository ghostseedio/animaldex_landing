/**
 * The Ark's islands as player control sees them (docs/ark/player-control-contract.md §1).
 *
 * Two islands, `wild` and `town`, each in its own local frame; a session lives on one island (crossings between them are
 * deferred in v2, so there is no strait here). Their squares are placeholders that `configureIsland` replaces from each
 * island's own data (lane PC-LIVE-TERRAIN).
 *
 * Pure: no Node, no DOM. Shared by `ark-control` and the page.
 */

export const ISLAND_IDS = ["wild", "town"] as const;
export type IslandId = (typeof ISLAND_IDS)[number];

export function isIslandId(value: unknown): value is IslandId {
    return typeof value === "string" && (ISLAND_IDS as readonly string[]).includes(value);
}

export function islandIndex(id: IslandId): number {
    return ISLAND_IDS.indexOf(id);
}

export function islandFromIndex(index: number): IslandId | null {
    return ISLAND_IDS[index] ?? null;
}

export type IslandConfig = {
    id: IslandId;
    /** The terrain's half-width (m): the island fits in [-half, half] on x and z. */
    half: number;
    /** Metres per unit of the wire's i16 positions (1 cm covers ±327 m; 2 cm covers ±655 m). */
    unit: number;
};

/**
 * Each island's square and wire unit. Data, not code: `configureIsland` replaces an entry from the island's own data
 * (its atlas header, Part C's chunk grid) when it is built. 1 cm covers ±327 m: enough for both islands as planned.
 */
export const ISLANDS: Record<IslandId, IslandConfig> = {
    // Today's island (`world.ts` TERRAIN_HALF 132). Part C's bigger wild island (12 ha in a 512 m square, decision #21)
    // waits for Part B; configureIsland gives it its half (256) when its terrain exists.
    wild: {id: "wild", half: 132, unit: 0.01},
    // The town island (Part C, `ark-town-island`): a 9 × 9 grid of 52.8 m chunks, 1.5 km east-north-east of the wild one.
    town: {id: "town", half: (9 * 52.8) / 2, unit: 0.01}
};

/** Replace an island's square from its own data (an atlas's header, the island's chunk grid). */
export function configureIsland(id: IslandId, config: {half: number; unit?: number}): void {
    const unit = config.unit ?? (config.half <= 327 ? 0.01 : 0.02);
    ISLANDS[id] = {id, half: config.half, unit};
}
