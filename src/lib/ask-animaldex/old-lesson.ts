/**
 * An animal whose page has a new lesson while its data still has the old one (`animal_cases`, `sections.lesson` = "new"): its
 * chat shows and tells nothing that was made for the old lesson (the owner, 2026-12-31). Once the data is updated the row
 * says "kept" and everything is back by itself. Pure.
 */
import {originalAnimalSlug, originalLessonSlug, sameAnimalSlugs} from "@/lib/same-animal-pages";
import type {AskSpeciesGrounding} from "@/lib/ask-animaldex/grounding";

/** Whether any name this animal has a page under is among the pages with a new lesson. */
export function hasNewLesson(newLessons: ReadonlySet<string>, ...slugs: (string | null | undefined)[]): boolean {
    return slugs.some((slug) => Boolean(slug) && [slug!, originalAnimalSlug(slug!), originalLessonSlug(slug!), ...sameAnimalSlugs(slug!)]
        .some((name) => newLessons.has(name)));
}

/** The animal without its old lesson: no name, lesson, motto or Trials of it, and no life areas (System Dynamics). */
export function withoutOldLesson(species: AskSpeciesGrounding): AskSpeciesGrounding {
    return {...species, power: null, systemDynamics: null, trials: [], qualities: [], oldLessonHidden: true};
}
