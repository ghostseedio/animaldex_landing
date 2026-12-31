/**
 * An animal whose page has a new lesson while its data still has the old one (`animal_cases`, `sections.lesson` = "new"): its
 * chat shows and tells nothing that was made for the old lesson (the owner, 2026-12-31). Once the data is updated the row
 * says "kept" and everything is back by itself. Pure.
 */
import {originalAnimalSlug, originalLessonSlug, sameAnimalSlugs} from "@/lib/same-animal-pages";
import type {AskSpeciesGrounding} from "@/lib/ask-animaldex/grounding";

/** The lesson a page came to, where the animal's data still has another: the word, the sentence and the motto of the case. */
export type NewLesson = {word: string; sentence: string; motto: string | null};

/** Every name this animal has a page under, for each of the addresses it is asked by. */
const names = (slugs: (string | null | undefined)[]) => slugs.flatMap((slug) =>
    slug ? [slug, originalAnimalSlug(slug), originalLessonSlug(slug), ...sameAnimalSlugs(slug)] : []);

/** Whether any of them is among the pages with a new lesson. */
export function hasNewLesson(newLessons: {has(name: string): boolean}, ...slugs: (string | null | undefined)[]): boolean {
    return names(slugs).some((name) => newLessons.has(name));
}

/**
 * The animal as its chat is given it. With a new lesson: no name, lesson, motto or Trials of the old one and no life areas
 * (System Dynamics), and the new one for the model alone, so that it has no reason to make one up. (The screen reads
 * `power`, which stays empty: nothing stands under its name.) Otherwise as it is.
 */
export function withNewLesson(species: AskSpeciesGrounding, newLessons: ReadonlyMap<string, NewLesson>, ...slugs: (string | null | undefined)[]): AskSpeciesGrounding {
    const found = names([...slugs, species.slug]).find((name) => newLessons.has(name));
    return found
        ? {...species, power: null, systemDynamics: null, trials: [], qualities: [], oldLessonHidden: true, newLesson: newLessons.get(found)}
        : species;
}
