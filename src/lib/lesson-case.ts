import type {AnimalCase} from "@/lib/animal-cases";
import {fetchAnimalCase} from "@/lib/animal-cases-server";
import {listSnapshotSpecies} from "@/lib/published-seo-page-data";
import {originalLessonSlug} from "@/lib/same-animal-pages";
import {storedLessonSlug} from "@/lib/species-power";
import {getStaticSpeciesProfileId} from "@/lib/static-species-profiles";

/** The catalogue's own page of each of its records. */
let pageOfRecord: ReadonlyMap<string, string> | null = null;

/**
 * Where the case of a page's lesson may lie: under the page's own address, or under that of the animal the lesson comes from. That is the
 * original of a second page, the catalogue's animal for a page with a name of its own ("african-lion" for /animals/lion), or the
 * catalogue's page of the same record ("common-wombat" for /animals/wombat). A page about a whole group has a lesson of its own, and no case.
 */
export function caseAddresses(slug: string): string[] {
    const stored = storedLessonSlug(slug);
    if (!stored) return [slug];
    pageOfRecord ??= new Map(listSnapshotSpecies().flatMap((entry) => entry.speciesProfileId ? [[entry.speciesProfileId, entry.slug] as const] : []));
    const record = pageOfRecord.get(getStaticSpeciesProfileId(slug) ?? "");
    return Array.from(new Set([slug, originalLessonSlug(slug), stored, ...(record ? [record] : [])]));
}

/** The published case of the lesson a page shows: the first of its addresses that has one the website can draw. */
export async function fetchLessonCase(slug: string, options: {revalidate: number}): Promise<AnimalCase | null> {
    for (const address of caseAddresses(slug)) {
        const found = await fetchAnimalCase(address, options);
        if (found) return found;
    }
    return null;
}
