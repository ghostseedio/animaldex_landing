import {APP_CARDS_WITHOUT_A_PAGE, GENERAL_PAGE_ANIMALS} from "@/data/general-page-animals";
import type {SpeciesStats} from "@/lib/battle-tier";
import {getSnapshotSpeciesBySlug} from "@/lib/published-seo-page-data";
import {sameAnimalSlugs} from "@/lib/same-animal-pages";
import {getStaticSpeciesOverlay} from "@/lib/static-species-overlay";

/*
 * An animal's numbers as the app has them, from the website's own files: no request, no estimate. Kept apart from
 * species-stats.ts, which can also ask the database and is therefore server-only, so that the lists can use it too.
 */

const STAT_KEYS = ["dominance", "speed", "size", "intelligence", "rarity"] as const;

/** Five numbers from 1 to 100, or null when one is missing. */
export function parseSpeciesStats(value: unknown): SpeciesStats | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;

    const record = value as Record<string, unknown>;
    const parsed = {} as SpeciesStats;

    for (const key of STAT_KEYS) {
        const raw = record[key];
        const number = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
        if (!Number.isFinite(number)) return null;
        parsed[key] = Math.max(1, Math.min(100, Math.round(number)));
    }

    return parsed;
}

/** The numbers on file under one of the animal's own names. */
function getOwnStats(slug: string): SpeciesStats | null {
    for (const name of sameAnimalSlugs(slug)) {
        const stats = parseSpeciesStats(
            getStaticSpeciesOverlay(name)?.canonicalGameStats ?? getSnapshotSpeciesBySlug(name)?.databaseSource?.canonicalGameStats
        );
        if (stats) return stats;
    }
    return null;
}

/** The animal with a page of its own that a general page ("shark") takes its numbers from; null for any other page. */
export function getAnimalBehindPage(slug: string): string | null {
    if (getOwnStats(slug)) return null;
    return sameAnimalSlugs(slug).map((name) => GENERAL_PAGE_ANIMALS[name]).find(Boolean) ?? null;
}

/**
 * The catalogue's numbers for any name the website uses: the animal's own, those of its second page or of the original, or
 * for a general page those of the animal behind it. Null only for a name nobody has looked at yet (the tests find it).
 */
export function getCatalogStats(slug: string): SpeciesStats | null {
    const own = getOwnStats(slug);
    if (own) return own;

    const kept = sameAnimalSlugs(slug).map((name) => APP_CARDS_WITHOUT_A_PAGE[name]).find(Boolean);
    if (kept) return {...kept.stats};

    const animal = getAnimalBehindPage(slug);
    return animal ? getOwnStats(animal) : null;
}
