import speciesGbif from "@/data/species-gbif.json";

/**
 * The same animal at GBIF (the Global Biodiversity Information Facility): the page a machine can check ours against.
 * The keys are written by scripts/refreshSpeciesGbif.mts; an animal without a sure match has none.
 */
const keys = speciesGbif as Record<string, number>;

export function speciesGbifKey(slug: string): number | null {
    return keys[slug] ?? null;
}

export function speciesGbifUrl(slug: string): string | null {
    const key = speciesGbifKey(slug);
    return key ? `https://www.gbif.org/species/${key}` : null;
}
