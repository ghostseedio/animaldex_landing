import publishedSlugs from "@/data/published-seo-slugs.json";
import {getBehaviorLessonBySlug, type SpeciesBehaviorLesson} from "@/data/species-behavior-lessons";
import {originalLessonSlug} from "@/lib/same-animal-pages";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

/**
 * Every published animal lesson as [slug, animal, lesson title], A to Z by animal: the list on /animal-powers/a-z.
 * Read exactly as the lesson pages read theirs, from the files in the repository, so the two cannot disagree. An animal
 * whose lesson has two pages is here once, under the original.
 * Server only.
 */
export type LessonIndexEntry = readonly [slug: string, animal: string, lesson: string];

const listedSlugs = publishedSlugs.lessons.filter((slug) => originalLessonSlug(slug) === slug);

let lessonIndexPromise: Promise<LessonIndexEntry[]> | null = null;

/** The same lessons whole, A to Z by animal: for a hub that shows some of them and counts them all. */
export async function publishedLessons(): Promise<SpeciesBehaviorLesson[]> {
    const lessons = await Promise.all(listedSlugs.map((slug) => getBehaviorLessonBySlug(slug)));
    return lessons
        .flatMap((lesson, position) => lesson ? [{...lesson, slug: listedSlugs[position]}] : [])
        .sort((left, right) => left.displayName.localeCompare(right.displayName, "en") || left.slug.localeCompare(right.slug));
}

/** Of these lessons, the ones of the animals whose guides came last, the newest first. */
export function newestLessons(lessons: readonly SpeciesBehaviorLesson[], limit: number): SpeciesBehaviorLesson[] {
    return lessons
        .map((lesson) => ({lesson, published: getPublishedSpeciesForContent(lesson.slug)?.publishedAt ?? ""}))
        .sort((left, right) => right.published.localeCompare(left.published))
        .slice(0, limit)
        .map(({lesson}) => lesson);
}

async function readLessonIndex(): Promise<LessonIndexEntry[]> {
    return (await publishedLessons()).map((lesson): LessonIndexEntry => [lesson.slug, lesson.displayName, lesson.principleName]);
}

export function lessonIndex(): Promise<LessonIndexEntry[]> {
    lessonIndexPromise = lessonIndexPromise ?? readLessonIndex().catch((error: unknown) => {
        lessonIndexPromise = null;
        throw error;
    });
    return lessonIndexPromise;
}

export const publishedLessonCount = listedSlugs.length;
