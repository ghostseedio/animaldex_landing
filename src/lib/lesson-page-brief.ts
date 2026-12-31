/**
 * An animal's lesson page as its animal is given it, to answer from while somebody reads it (@/data/ask-lesson-page): the
 * page's own words, without its links and sources. A page told as a story fits whole. A full case is about ten times as
 * long: all it came to is told, then as many of its clues as there is room for, some of every part.
 */
import type {LessonBreakdown} from "@/data/lesson-breakdowns";
import {STORY_LABELS, caseClue, caseLabel, caseTheory, lessonIsOfCase, type AnimalCase} from "@/lib/animal-cases";

export const LESSON_BRIEF_MAX = 9_000;

type LessonOnPage = {
    principleName: string;
    principleExpression: string | null;
    coreLesson: string;
    biologicalBasis: string;
    shortMotto: string;
    applicationExample: string;
};

type Line = [label: string, text: string] | null;
const line = (label: string, text: string | null | undefined): Line => text?.trim() ? [label, text.replace(/\s+/g, " ").trim()] : null;

/** A page told as a story, part by part. */
const storyLines = (data: AnimalCase): Line[] => [
    line("How it opens", data.opening),
    ...data.story.map((part) => line(STORY_LABELS[part.key] ?? part.title, [`${part.title.replace(/[.!?]$/, "")}.`, ...part.paragraphs].join(" "))),
    line("What we concluded", data.sentence),
    line("Its dark side", data.darkSide),
    line("In plain words", data.plain)
];

/** What a full case came to. */
const caseLines = (data: AnimalCase): Line[] => [
    line("How it opens", data.opening),
    ...data.strongestClues.map(({clue, text}) => line(`Strongest clue, ${caseClue(data, clue)?.clue ?? "of all"}`, text)),
    ...caseTheory(data).theory.map((block) => line(`Our theory, ${block.clue}`, block.text)),
    // (Told in full: people ask about them most, and without them the red ant did not know the Red Sea on its own page.)
    ...data.coincidences.entries.map((one) => line(`A coincidence (${one.rating.toLowerCase()}), ${one.clue}`, one.text)),
    ...data.parts.map((part) => line(`${part.title}, what it tells us`, part.tellsUs)),
    line("Coincidences, what they tell us", data.coincidences.tellsUs),
    line("How our idea changed", data.ideas.howItChanged),
    line("Next to other animals", data.neighbors.tellsUs),
    ...data.doesNotFit.map((text) => line("What does not fit", text)),
    line("What we concluded", data.sentence),
    line("Its dark side", data.darkSide),
    line("In plain words", data.plain)
];

/** Its clues: the first of every part, then the second of every part, and so on. */
function clueLines(data: AnimalCase): Line[] {
    const longest = Math.max(0, ...data.parts.map((part) => part.blocks.length));
    return Array.from({length: longest}, (_, place) => place)
        .flatMap((place) => data.parts.flatMap((part) => part.blocks[place] ? [{part, block: part.blocks[place]}] : []))
        .map(({part, block}) => line(`${part.title}, ${block.clue} (${caseLabel(block)})`, block.text));
}

/** The older story behind eleven lessons. */
const breakdownLines = (data: LessonBreakdown): Line[] => [
    line("What it is really about", data.about),
    ...data.features.map((row) => line(row.feature, `${row.does} What it suggests to us: ${row.suggests}`)),
    ...data.beliefs.map((row) => line(`What people have believed (${[row.people, row.place, row.period].filter(Boolean).join(", ")})`, row.belief)),
    ...data.agreement.map((part) => line("Where beliefs and science agree or not", part.text)),
    line("Too little of it", data.life.tooLittle),
    line("Balanced", data.life.balanced),
    line("Too much of it", data.life.tooMuch)
];

/** Six full cases came to another word than the lesson their animal has in the app. The page tells both, and is about the case's. */
const lessonOfPage = (lesson: LessonOnPage, animalCase: AnimalCase | null): LessonOnPage => animalCase && !animalCase.story.length && !lessonIsOfCase(lesson, animalCase)
    ? {principleName: animalCase.word, principleExpression: null, coreLesson: animalCase.sentence, biologicalBasis: "", shortMotto: animalCase.motto ?? "", applicationExample: animalCase.example ?? ""}
    : lesson;

export function lessonPageBrief(lesson: LessonOnPage, animalCase: AnimalCase | null, breakdown: LessonBreakdown | null): string {
    const isStory = Boolean(animalCase?.story.length);
    const own = lessonOfPage(lesson, animalCase);
    const whole = [
        line("The lesson's name", own.principleName),
        line("The lesson", own.coreLesson),
        line("Said another way", own.principleExpression),
        line("Its motto", own.shortMotto),
        line("Everyday example", own.applicationExample),
        own === lesson ? null : line("Another lesson of this animal, at the top of the page", `${lesson.principleName}. ${lesson.coreLesson}`),
        // (A story tells the behaviour itself.)
        isStory ? null : line("The real behaviour behind it", own.biologicalBasis),
        ...(animalCase ? isStory ? storyLines(animalCase) : caseLines(animalCase) : breakdown ? breakdownLines(breakdown) : [])
    ];

    // What the lesson and the case say alike is told once.
    const told = new Set<string>();
    let brief = "";
    for (const one of [...whole, ...(animalCase ? clueLines(animalCase) : [])]) {
        if (!one || told.has(one[1])) continue;
        const next = `${brief}${brief && "\n"}${one[0]}: ${one[1]}`;
        // The first line that does not fit ends it: no line is cut.
        if (next.length > LESSON_BRIEF_MAX) break;
        told.add(one[1]);
        brief = next;
    }
    return brief;
}
