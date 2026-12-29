import {speciesEntries} from "@/data/species";
import {resolveCollectionIdentityToken} from "@/lib/collection-identity-aliases";
import {getSnapshotSpeciesBySlug, listSnapshotSpecies} from "@/lib/published-seo-page-data";
import {isPublishedAnimalSlug, normalizePublishedSeoSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {resolveCanonicalSlugFromIdentity} from "@/lib/species-life-stage-policy";
import {listStaticSpeciesProfiles} from "@/lib/static-species-profiles";

/**
 * Which /animals page an animal read from the live catalog has, if any.
 *
 * The catalog is live, the pages are not: /animals/<slug> is built from the
 * checked-in snapshot and the middleware 404s every other slug. So an animal
 * numbered since the last `refresh:published-seo` has no page yet, and one
 * renamed since then still has it at its old slug. Whatever links to an animal
 * it got from Supabase asks here first.
 *
 * Server code only: it loads the page snapshot.
 */

type LiveAnimal = {slug: string; speciesProfileId?: string | null};

/** Where the pages are read from; the tests pass made-up ones. */
export type AnimalPages = {
    /** Whether /animals/<slug> opens a page. */
    serves: (slug: string) => boolean;
    /** [species_profile_id, page slug] pairs, the species' best page first. */
    byProfile: () => Iterable<readonly [string, string]>;
    /** The slug of the animal this one is folded into (african-lion → lion), or the slug itself. */
    foldedInto: (slug: string) => string;
};

export function createAnimalPageLookup(pages: AnimalPages) {
    let slugByProfile: Map<string, string> | null = null;

    /** Built on the first animal whose own slug has no page: most never need it. */
    function pageOfProfile(speciesProfileId: string) {
        if (!slugByProfile) {
            slugByProfile = new Map();
            for (const [id, slug] of Array.from(pages.byProfile())) {
                const key = id.toLowerCase();
                if (!slugByProfile.has(key) && pages.serves(slug)) slugByProfile.set(key, slug);
            }
        }
        return slugByProfile.get(speciesProfileId.toLowerCase()) ?? null;
    }

    return function animalPageSlug(animal: LiveAnimal): string | null {
        const slug = normalizePublishedSeoSlug(animal.slug);
        if (slug && pages.serves(slug)) return slug;

        const renamedFrom = animal.speciesProfileId ? pageOfProfile(animal.speciesProfileId) : null;
        if (renamedFrom) return renamedFrom;

        const folded = slug ? pages.foldedInto(slug) : "";
        return folded && folded !== slug && pages.serves(folded) ? folded : null;
    };
}

let handCodedSlugs: Set<string> | null = null;

const servedAnimalPageSlug = createAnimalPageLookup({
    serves(slug) {
        // The slug list alone is not enough: a refresh can list a slug it found no row for, and that page 404s too.
        if (!isPublishedAnimalSlug(slug)) return false;
        handCodedSlugs ??= new Set(speciesEntries.map((entry) => entry.slug));
        return handCodedSlugs.has(slug) || getSnapshotSpeciesBySlug(slug) !== null;
    },
    byProfile: () => [
        ...listSnapshotSpecies().map((entry) => [entry.speciesProfileId ?? "", entry.slug] as const),
        ...listStaticSpeciesProfiles().map((page) => [page.speciesProfileId, page.slug] as const)
    ],
    // As getResolvedSpeciesBySlug resolves a requested slug.
    foldedInto(slug) {
        const identity = resolveCollectionIdentityToken(slug);
        return resolveCanonicalSlugFromIdentity(identity) ?? identity.replace(/_/g, "-");
    }
});

/**
 * The slug of the /animals page this animal has today, the original one where it has two; null until a snapshot refresh
 * gives it one.
 */
export function publishedAnimalPageSlug(animal: LiveAnimal): string | null {
    const slug = servedAnimalPageSlug(animal);
    return slug && originalAnimalSlug(slug);
}

/**
 * The animals that have a page, in the same order, and where that page is for
 * each one it does not sit at its own slug.
 */
export function animalsWithPages<T extends LiveAnimal>(animals: readonly T[], pageSlugOf = publishedAnimalPageSlug) {
    const listed: T[] = [];
    const pageSlugs = new Map<string, string>();

    for (const animal of animals) {
        const pageSlug = pageSlugOf(animal);
        if (!pageSlug) continue;
        listed.push(animal);
        if (pageSlug !== animal.slug) pageSlugs.set(animal.slug, pageSlug);
    }

    return {listed, pageSlugs};
}
