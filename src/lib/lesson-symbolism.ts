/**
 * "What does the fox symbolize?" as an animal's lesson page answers it: what we read in the animal, said to be ours, and where
 * on the page stands what people have believed, with its sources. Worded here once, for the page, its FAQ data and its text copy.
 */
import {isLegendaryEarthBeastSpeciesSlug} from "@/data/legendary-earth-beasts";
import type {LessonBreakdown} from "@/data/lesson-breakdowns";
import {lessonIsOfCase, type AnimalCase} from "@/lib/animal-cases";
import {isNamedInPlural, theAnimalInSentence} from "@/lib/animal-name";
import {stripBrandSuffix, TITLE_MAX} from "@/lib/brand-title";

type Lesson = {slug: string; displayName: string; principleName: string; shortMotto: string; bestUseCases: readonly string[]};

export type LessonSymbolism = {
    question: string;
    /** What it stands for to us. */
    ours: string;
    /** What people have believed, in the few words a full case has for all of it. */
    believed: string | null;
    /** Where on the page the beliefs stand, and what the link there says. */
    beliefs: {href: string; label: string} | null;
    /** The whole answer for the page's FAQ data: every word of it is on the page. */
    answer: string;
};

/** "patience, focus and timing", without the lesson's own name. */
function qualitiesInSentence(lesson: Lesson): string {
    const others = lesson.bestUseCases.map((quality) => quality.trim().toLowerCase()).filter((quality) => quality && quality !== lesson.principleName.toLowerCase());
    return others.length > 1 ? `${others.slice(0, -1).join(", ")} and ${others[others.length - 1]}` : others.join("");
}

/** Whether a full case came to another word than the lesson its animal has in the app: the page tells both. */
const caseHasItsOwnWord = (lesson: Lesson, data: AnimalCase | null): data is AnimalCase => data !== null && data.story.length === 0 && !lessonIsOfCase(lesson, data);

/** The word the page came to for its animal: the case's own, or the lesson's name. */
export const lessonWord = (lesson: Lesson, data: AnimalCase | null) => caseHasItsOwnWord(lesson, data) ? data.word : lesson.principleName;

/** Nothing for a rock or a place: what it stands for is for the people there to tell. */
export function lessonSymbolism(lesson: Lesson, animalCase: AnimalCase | null, breakdown: LessonBreakdown | null): LessonSymbolism | null {
    if (isLegendaryEarthBeastSpeciesSlug(lesson.slug)) return null;
    const many = isNamedInPlural(lesson.displayName);
    const animal = theAnimalInSentence(lesson.displayName);
    const qualities = qualitiesInSentence(lesson);
    const symbolizes = `To us, ${animal} ${many ? "symbolize" : "symbolizes"}`;
    const reading = caseHasItsOwnWord(lesson, animalCase)
        ? `${symbolizes} “${animalCase.word}”. ${animalCase.sentence}`
        : `${symbolizes} “${lesson.principleName}”${qualities ? `, and with it ${qualities}` : ""}.`;
    const ours = `${reading} That is our own reading of how ${many ? "they live" : "it lives"}. It isn't an ancient teaching or a scientific finding.`;

    const told = animalCase?.story.find((part) => part.key === "beliefs");
    const part = animalCase?.parts.find((one) => one.key === "beliefs");
    const believed = part?.tellsUs ?? null;
    const older = animalCase ? null : breakdown;
    const beliefs = told
        ? {href: "#case-beliefs", label: told.title}
        : part
            ? {href: "#case-beliefs", label: `${part.blocks.filter((block) => block.label === "Belief").length} beliefs, each with its people, place and time`}
            : older
                ? {href: "#what-people-have-believed", label: "Old beliefs, and what the science says"}
                : null;

    return {
        question: `What ${many ? "do" : "does"} ${animal} symbolize?`,
        ours, believed, beliefs,
        answer: [ours, believed ?? told?.paragraphs.join(" ") ?? older?.article?.summary].filter(Boolean).join(" What people have believed: ")
    };
}

/**
 * The words for search results of a page that tells what people have believed. An animal with an article about its symbolism
 * keeps the lesson's own words: that article is the page for this search.
 */
export function symbolismMeta(lesson: Lesson, animalCase: AnimalCase | null, {question}: {question: string}): {title: string; description: string} | null {
    if (!animalCase || isLegendaryEarthBeastSpeciesSlug(lesson.slug)) return null;
    const many = isNamedInPlural(lesson.displayName);
    const title = [`${lesson.displayName} Symbolism: What Can We Learn from ${many ? "Them" : "It"}?`, `${lesson.displayName} Symbolism and Lesson`, stripBrandSuffix(question)];
    return {
        title: title.find((one) => one.length <= TITLE_MAX) ?? title[title.length - 1],
        description: `What ${theAnimalInSentence(lesson.displayName)} ${many ? "symbolize" : "symbolizes"}: what people have believed about ${many ? "them, how they really live" : "it, how it really lives"}, and the lesson we took from that: ${lessonWord(lesson, animalCase)}.`
    };
}
