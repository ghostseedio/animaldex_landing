import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {currentAnimalAddress} from "@/lib/old-animal-names";
import {originalLessonSlug} from "@/lib/same-animal-pages";

// Refresh with `yarn refresh:published-seo` (slugs + page snapshots) before
// publishing newly catalogued species. `yarn refresh:published-seo-slugs` still
// updates the slug index only. Unknown slugs 404 locally and never fall back
// to Supabase. Newly published DB content is not an SEO page until the
// snapshot is refreshed and deployed.

const publishedAnimalSlugs = new Set(publishedSeoSlugs.animals);
const publishedLessonSlugs = new Set(publishedSeoSlugs.lessons);

export function normalizePublishedSeoSlug(slug: string) {
    return slug.trim().toLowerCase();
}

export function isPublishedAnimalSlug(slug: string) {
    const normalized = normalizePublishedSeoSlug(slug);
    return Boolean(normalized) && publishedAnimalSlugs.has(normalized);
}

/**
 * The address of the page that a name leads to: its own, or today's of an animal that had its page under this one (an
 * older address, the catalogue's own name for it, the name of its model on the Ark). Null when there is no page.
 */
export function publishedAnimalAddress(slug: string): string | null {
    const normalized = normalizePublishedSeoSlug(slug);
    if (isPublishedAnimalSlug(normalized)) return normalized;
    const now = currentAnimalAddress(normalized);
    return now && isPublishedAnimalSlug(now) ? now : null;
}

/** The same for a list of names, such as the models on the Ark: each that has a page, with its address. */
export function publishedAnimalAddresses(slugs: readonly string[]): Map<string, string> {
    return new Map(slugs.flatMap((slug): [string, string][] => {
        const page = publishedAnimalAddress(slug);
        return page ? [[slug, page]] : [];
    }));
}

export function isPublishedLessonSlug(slug: string) {
    const normalized = normalizePublishedSeoSlug(slug);
    return Boolean(normalized) && publishedLessonSlugs.has(normalized);
}

/**
 * The lesson a page offers next: the one that follows in the alphabet. An animal with two pages is offered by its
 * original only, and never to somebody who has just read about it: the drill's page went on to the drill monkey's.
 */
export function getNextPublishedLessonSlug(slug: string) {
    const normalized = normalizePublishedSeoSlug(slug);
    const slugs = publishedSeoSlugs.lessons;
    const index = slugs.indexOf(normalized);

    if (index < 0) {
        return null;
    }

    const own = originalLessonSlug(normalized);
    const isAnotherAnimal = (next: string) => next !== own && originalLessonSlug(next) === next;
    return slugs.slice(index + 1).find(isAnotherAnimal) ?? slugs.find(isAnotherAnimal) ?? null;
}
