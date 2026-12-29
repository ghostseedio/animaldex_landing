import type {SpeciesEntry} from "@/data/species";
import {buildDeterministicCanonicalStats} from "@/data/species-stats";
import {getBattleTier, type AnimalBattleTier, type SpeciesStats} from "@/lib/battle-tier";
import {getCatalogStats} from "@/lib/catalog-stats";

const STAT_KEYS = ["dominance", "speed", "size", "intelligence", "rarity"] as const;

function readCanonicalStats(entry: SpeciesEntry): SpeciesStats | null {
    const rawStats = entry.databaseSource?.canonicalGameStats;

    if (!rawStats) {
        return null;
    }

    const stats = {} as SpeciesStats;

    for (const key of STAT_KEYS) {
        const value = Number(rawStats[key]);

        if (!Number.isFinite(value)) {
            return null;
        }

        stats[key] = value;
    }

    return stats;
}

/**
 * The stat tier (S to E) for a resolved species entry, as the location pages
 * badge it.
 *
 * From the catalog's numbers, so the tier matches the species' own page: those the entry carries, else those the website
 * has on file for its name (a general page such as "Lion" too).
 */
export function getSpeciesTier(entry: SpeciesEntry): AnimalBattleTier {
    return getBattleTier(readCanonicalStats(entry) ?? getCatalogStats(entry.slug) ?? buildDeterministicCanonicalStats(entry));
}
