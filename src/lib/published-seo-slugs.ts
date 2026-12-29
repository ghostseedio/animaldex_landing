import publishedSeoSlugs from "@/data/published-seo-slugs.json";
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
