/**
 * An animal's full case (table `animal_cases`): what we asked, every clue with its sources, what people believe, the ideas we
 * tested and the conclusion. The website, the apps and the chats read the same row; this file knows its shape and nothing else.
 */
import {tellOneStory, withoutRepeats} from "@/lib/lesson-lines";
import type {SourceLink} from "@/lib/sourced-content";

export type CaseSource = {title: string; who: string; year: string; url: string; short: string};
export type CaseBlock = {
    id: string;
    clue: string;
    label: "Fact" | "Belief" | "Our reading";
    text: string;
    sources: string[];
    certainty?: "settled" | "disputed" | "one study";
    people?: string;
    place?: string;
    period?: string;
    picture?: CasePicture;
};
/** A picture beside the clue it shows: free to use, with its maker, license and page (our own drawings have no page). The files lie in `public/img/stories`. */
export type CasePicture = {src: string; width: number; height: number; alt: string; caption: string; credit: string; page: string | null};
export type CasePart = {key: string; title: string; more: string; blocks: CaseBlock[]; tellsUs: string | null};
export type CaseCoincidence = {clue: string; rating: "Strong" | "Fun" | "Reach"; text: string; sources: string[]; picture?: CasePicture};
export type CaseIdea = {
    name: string;
    sentence: string;
    outcome: string | null;
    /** A shorter page says in one word how an idea ended, in place of a list of clues it was held against. */
    verdict: "won" | "lost" | null;
    tests: {clue: string; verdict: "fits" | "partly" | "against"; why: string}[];
};
/** One part of a page told as a story: a heading of its own and its paragraphs. The parts and their order are the same for every animal. */
export type StoryPart = {key: string; title: string; paragraphs: string[]; sources: string[]};
export type CaseNeighbor = {animal: string; scientificName: string; fits: "yes" | "partly" | "no"; why: string; sources: string[]};

export type AnimalCase = {
    slug: string;
    name: string;
    scope: string | null;
    word: string;
    sentence: string;
    darkSide: string | null;
    motto: string | null;
    strongestClues: {clue: string; text: string}[];
    doesNotFit: string[];
    /** For a ten-year-old, in paragraphs (`paragraphsOf`). (The everyday example of the case is the lesson's own: `applicationExample`.) */
    plain: string | null;
    opening: string | null;
    parts: CasePart[];
    coincidences: {entries: CaseCoincidence[]; tellsUs: string | null};
    ideas: {entries: CaseIdea[]; howItChanged: string | null};
    neighbors: {entries: CaseNeighbor[]; tellsUs: string | null};
    bestKnown: {fact: string; sources: string[]}[];
    notFound: string[];
    sources: Record<string, CaseSource>;
    /** The shorter page of an animal (schema_version 2): one story in parts, in place of the lists of clues. Empty for a full case. */
    story: StoryPart[];
    /** The everyday example written for this page. */
    example: string | null;
    /** The page came to another lesson than the one the animal had: then the whole page speaks of this one. */
    newLesson: boolean;
    /** When this case was last written or published, and null where the row says neither. */
    changed: string | null;
};

/** The columns people may read. `qa` and `internal` are ours: they are never asked for. */
export const ANIMAL_CASE_COLUMNS = "slug,animal_name,scope,word,sentence,dark_side,motto,strongest_clues,does_not_fit,plain,opening,sections,sources,updated_at,published_at";

/** The parts of the evidence, in the order they are told, and what a fold with the rest of them says ("8 more clues about its body"). */
const PARTS: [key: string, title: string, more: string][] = [
    ["biology", "Its body", "more clues about its body"],
    ["behavior", "Its life", "more clues about its life"],
    ["place", "Where it lives", "more clues about where it lives"],
    ["names", "Its names", "more clues about its names"],
    ["beliefs", "What people believe", "more beliefs and stories"],
    ["inner_readings", "Inner meanings, then and now", "more inner meanings"]
];

/** Who speaks in an old reading, as its label says it: two short names in full, any other as it stands. ("other" names its teller in the text.) */
const TRADITIONS: Record<string, string> = {Jung: "Carl Jung", Kundalini: "Yoga"};
const teller = (tradition: string | null) => !tradition || tradition === "other" ? undefined : TRADITIONS[tradition] ?? tradition;

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Bag : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const words = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
/** The paragraphs of a text: a blank line stands between two of them. */
export const paragraphsOf = (text: string): string[] => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined => allowed.find((one) => one === value);

function decodeSources(value: unknown): Record<string, CaseSource> {
    const sources: Record<string, CaseSource> = {};
    for (const [id, raw] of Object.entries(bag(value))) {
        const source = bag(raw);
        const title = words(source.title);
        const url = words(source.url);
        if (!title || !url || !/^https?:\/\//.test(url)) continue;
        const who = words(source.who) ?? "";
        sources[id] = {title, url, who, year: words(source.year) ?? "", short: words(source.short) ?? (who || title)};
    }
    return sources;
}

/** Only our own files, and never a picture without its maker and license. */
function decodePicture(value: unknown): CasePicture | undefined {
    const raw = bag(value);
    const [src, alt, caption, credit, page] = [words(raw.src), words(raw.alt), words(raw.caption), words(raw.credit), words(raw.page)];
    const [width, height] = [Number(raw.width), Number(raw.height)];
    if (!src || !/^\/img\/stories\/[a-z0-9-]+\.webp$/.test(src) || !alt || !caption || !credit || !(width > 0) || !(height > 0)) return undefined;
    // Somebody else's picture is never shown without the page that names its license.
    if (page ? !/^https:\/\//.test(page) : !/AnimalDex/.test(credit)) return undefined;
    return {src, alt, caption, credit, page, width, height};
}

/** The day a row's words last changed: the later of its writing and its publishing. */
export function caseChanged(row: unknown): string | null {
    const times = [bag(row).updated_at, bag(row).published_at].map((value) => Date.parse(words(value) ?? "")).filter(Number.isFinite);
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

/** A row as the page draws it, or nothing: a case with a hole in it stays off the page, and the page stands without it. */
export function decodeAnimalCase(row: unknown): AnimalCase | null {
    const raw = bag(row);
    const [slug, name, word, sentence] = [words(raw.slug), words(raw.animal_name), words(raw.word), words(raw.sentence)];
    if (!slug || !name || !word || !sentence) return null;

    const sources = decodeSources(raw.sources);
    const known = (value: unknown) => list(value).filter((id): id is string => typeof id === "string" && id in sources);
    const sections = bag(raw.sections);

    const parts = PARTS.map(([key, title, more]): CasePart => {
        const section = bag(sections[key]);
        const blocks = list(section.blocks).flatMap((entry): CaseBlock[] => {
            const block = bag(entry);
            const [id, clue, text] = [words(block.id), words(block.clue), words(block.text)];
            const label = oneOf(block.label, ["Fact", "Belief", "Our reading"] as const);
            if (!id || !clue || !text || !label) return [];
            return [{
                id, clue, text, label,
                sources: known(block.sources),
                certainty: oneOf(block.certainty, ["settled", "disputed", "one study"] as const),
                people: words(block.people) ?? teller(words(block.tradition)),
                place: words(block.place) ?? undefined,
                period: words(block.period) ?? undefined,
                picture: decodePicture(block.picture)
            }];
        });
        return {key, title, more, blocks, tellsUs: words(section.tells_us)};
    }).filter((part) => part.blocks.length > 0 || part.tellsUs);
    const story = list(sections.story).flatMap((entry): StoryPart[] => {
        const part = bag(entry);
        const [key, title, paragraphs] = [words(part.key), words(part.title), list(part.paragraphs).map(bag)];
        const texts = paragraphs.flatMap((paragraph) => words(paragraph.text) ?? []);
        if (!key || !title || texts.length === 0) return [];
        return [{key, title, paragraphs: texts, sources: [...new Set(paragraphs.flatMap((paragraph) => known(paragraph.sources)))]}];
    });
    if (parts.length === 0 && story.length === 0) return null;

    return {
        slug, name, word, sentence,
        scope: words(raw.scope),
        darkSide: words(raw.dark_side),
        motto: words(raw.motto),
        strongestClues: list(raw.strongest_clues).flatMap((entry) => {
            const [clue, text] = [words(bag(entry).clue), words(bag(entry).text)];
            return clue && text ? [{clue, text}] : [];
        }),
        doesNotFit: list(raw.does_not_fit).flatMap((entry) => words(entry) ?? []),
        plain: words(bag(raw.plain).text),
        opening: words(raw.opening),
        parts,
        coincidences: {
            entries: list(bag(sections.coincidences).entries).flatMap((entry): CaseCoincidence[] => {
                const one = bag(entry);
                const [clue, text, rating] = [words(one.clue), words(one.text), oneOf(one.rating, ["Strong", "Fun", "Reach"] as const)];
                return clue && text && rating ? [{clue, text, rating, sources: known(one.sources), picture: decodePicture(one.picture)}] : [];
            }),
            tellsUs: words(bag(sections.coincidences).tells_us)
        },
        ideas: {
            entries: list(bag(sections.ideas).entries).flatMap((entry): CaseIdea[] => {
                const one = bag(entry);
                const [ideaName, ideaSentence] = [words(one.name), words(one.sentence)];
                if (!ideaName || !ideaSentence) return [];
                return [{
                    name: ideaName,
                    sentence: ideaSentence,
                    outcome: words(one.outcome),
                    verdict: oneOf(one.verdict, ["won", "lost"] as const) ?? null,
                    tests: list(one.tests).flatMap((test) => {
                        const {clue, why} = bag(test);
                        const verdict = oneOf(bag(test).verdict, ["fits", "partly", "against"] as const);
                        return words(clue) && words(why) && verdict ? [{clue: words(clue)!, why: words(why)!, verdict}] : [];
                    })
                }];
            }),
            howItChanged: words(bag(sections.ideas).how_it_changed)
        },
        neighbors: {
            entries: list(bag(sections.neighbors).entries).flatMap((entry): CaseNeighbor[] => {
                const one = bag(entry);
                const [animal, why, fits] = [words(one.animal), words(one.why), oneOf(one.fits, ["yes", "partly", "no"] as const)];
                return animal && why && fits ? [{animal, why, fits, scientificName: words(one.scientific_name) ?? "", sources: known(one.sources)}] : [];
            }),
            tellsUs: words(bag(sections.neighbors).tells_us)
        },
        bestKnown: list(bag(sections.best_known).entries).flatMap((entry) => {
            const fact = words(bag(entry).fact);
            return fact ? [{fact, sources: known(bag(entry).found_in)}] : [];
        }),
        notFound: [sections.beliefs, sections.inner_readings].flatMap((section) => list(bag(section).not_found).flatMap((entry) => words(entry) ?? [])),
        sources,
        story,
        example: words(bag(raw.plain).example),
        newLesson: sections.lesson === "new",
        changed: caseChanged(raw)
    };
}

/** What each part of a story is, said over the heading the part has for itself. */
export const STORY_LABELS: Record<string, string> = {
    does: "What it does",
    life: "From birth to death",
    place: "Where it lives",
    beliefs: "What people have believed",
    against: "What does not fit",
    coincidences: "Coincidences",
    conclusion: "What we make of it"
};

/** The lesson the page came to, where it is another one than the animal had: title, summary and share card then speak of it too. */
export function newLessonOf(data: AnimalCase | null) {
    if (!data?.newLesson) return null;
    return {
        principle: data.word,
        principleExpression: undefined,
        coreLesson: data.sentence,
        motto: data.motto ?? data.sentence,
        biologicalBasis: data.strongestClues.map(({text}) => text).join(" "),
        applicationExample: data.example ?? data.sentence
    };
}

type LessonLines = {principleName: string; principleExpression: string | null; coreLesson: string; biologicalBasis: string; shortMotto: string; applicationExample: string; bestUseCases: string[]};

/** Whether "In plain words" tells this example already: its last paragraph is one real case, mostly the same one told in full. Then that one stays. */
export const plainWordsTell = (data: AnimalCase | null, example: string | null): boolean => Boolean(data?.plain && example && paragraphsOf(data.plain).some((part) => tellOneStory(part, example)));

/** The biology behind a lesson beside its case: without the sentences that the case, or the page (`elsewhere`), says as well. */
export const biologyBeside = (biology: string, data: AnimalCase | null, elsewhere: readonly (string | null)[] = []): string =>
    withoutRepeats(biology, [...elsewhere, ...(data ? [data.sentence, data.darkSide, ...data.strongestClues.map(({text}) => text)] : [])]);

/** Whether an animal's lesson is the one its full case came to (one motto). Then the lesson tells example and motto, and the case below it does not say them again. */
export const lessonIsOfCase = (lesson: {shortMotto: string}, data: AnimalCase) => data.motto !== null && data.motto === lesson.shortMotto;

/** The lesson as its page tells it: motto and example are the story's own, and the rest too where the story came to another lesson. What the old lesson was best for is then left out. */
export function lessonWithCase<Lesson extends LessonLines>(lesson: Lesson, data: AnimalCase | null): Lesson {
    if (!data) return lesson;
    // A full case leaves the lesson's lines to the lesson; where both are one, the lesson tells the case's whole example, not a short form of it.
    if (data.story.length === 0) return data.example && lessonIsOfCase(lesson, data) ? {...lesson, applicationExample: data.example} : lesson;
    const told = {...lesson, shortMotto: data.motto ?? lesson.shortMotto, applicationExample: data.example ?? lesson.applicationExample};
    const own = newLessonOf(data);
    return own ? {...told, principleName: own.principle, principleExpression: null, coreLesson: own.coreLesson, biologicalBasis: own.biologicalBasis, bestUseCases: []} : told;
}

/** The sources of a statement as links. Two pages of one house get a number, so that no two links read the same. */
export function caseSourceLinks(data: AnimalCase, ids: readonly string[]): SourceLink[] {
    const seen = new Map<string, number>();
    return ids.map((id) => {
        const {short, url} = data.sources[id];
        const count = (seen.get(short) ?? 0) + 1;
        seen.set(short, count);
        return {name: count > 1 ? `${short} (${count})` : short, url};
    });
}

/** The words of a clue's title, for a list that points to it. */
export function caseClue(data: AnimalCase, id: string): CaseBlock | null {
    for (const part of data.parts) {
        const block = part.blocks.find((one) => one.id === id);
        if (block) return block;
    }
    return null;
}

/** Our theory (what the last chapter holds of our own) stands apart from the facts, near the top; the other parts without it. */
export function caseTheory(data: AnimalCase): {theory: CaseBlock[]; parts: AnimalCase["parts"]} {
    const inner = data.parts.find((part) => part.key === "inner_readings");
    const theory = inner?.blocks.filter((block) => block.label === "Our reading") ?? [];
    if (theory.length === 0) return {theory, parts: data.parts};
    return {theory, parts: data.parts.map((part) => part === inner ? {...part, blocks: part.blocks.filter((block) => block.label !== "Our reading")} : part)};
}

/** What kind of statement it is, in the words a reader sees. A belief says whose, where and when. */
export function caseLabel(block: CaseBlock): string {
    if (block.label === "Fact") return block.certainty === "disputed" ? "Fact, still disputed" : block.certainty === "one study" ? "Fact, from one study" : "Fact";
    if (block.label === "Belief") return ["Belief", block.people, block.place, block.period].filter(Boolean).join(" · ");
    // (The table keeps the label "Our reading"; people read "Our theory": the owner, 31 December 2026.)
    return "Our theory";
}

/** "3 fit, 4 partly, 6 against" */
export function caseTally(idea: CaseIdea): string {
    const count = (verdict: "fits" | "partly" | "against") => idea.tests.filter((test) => test.verdict === verdict).length;
    return `${count("fits")} fit, ${count("partly")} partly, ${count("against")} against`;
}
