/**
 * The cards of an animal's chat (the owner, 2026-12-31): whoever talks with an animal always has a next step that shows
 * something we already have, without an AI call. A card is saved public data; this file builds the cards from it, chooses
 * which buttons stand under a reply, and reads the marker by which the animal shows a section of its page itself. Pure.
 */
import {caseSourceLinks, type AnimalCase, type CasePicture} from "@/lib/animal-cases";
import type {SourceLink} from "@/lib/sourced-content";

export type CardKind = "area" | "coincidence" | "trial" | "doubt" | "found" | "life" | "names" | "guide" | "stats" | "subtitle" | "quiz" | "section";
export type CardGroup = "areas" | "found" | "animal" | "try";

export const CARD_GROUPS: readonly [CardGroup, string][] = [["areas", "In other areas of life"], ["found", "How we found the lesson"], ["animal", "The animal"], ["try", "Try it"]];

export type ChatCard = {
    id: string;
    kind: CardKind;
    group: CardGroup;
    /** The button: a few words, at most 24 characters, that say by themselves what one gets (the owner, 2026-12-31). */
    label: string;
    /** Its name in the list of all topics, where the heading over it says the rest. */
    short?: string;
    /** The small line over the title: what kind of thing this is. */
    eyebrow: string;
    title: string;
    /** Paragraphs, about 90 words together. */
    text: string[];
    picture?: CasePicture;
    sources: SourceLink[];
    pageHref?: string;
    note?: string;
    /** A section of the page, shown as a quotation. */
    quoted?: boolean;
    /** The Trial: it is taken in the app. */
    app?: boolean;
    quiz?: {prompt: string; choices: string[]}[];
    /** An area of life: its domain's title. */
    area?: string;
};

export type CardDeck = {cards: ChatCard[]; /** Sections of its page the animal may show, by the id of their clue. */ sections: Record<string, ChatCard>};
export const NO_CARDS: CardDeck = {cards: [], sections: {}};

export const CARD_WORDS = 90;
export const LABEL_MAX = 24;
export const NOT_ADVICE = "A comparison, not money advice.";

/** Whole sentences, up to about `most` words; a first sentence longer than that is cut at a word. */
export function fitWords(paragraphs: readonly (string | null | undefined)[], most = CARD_WORDS): string[] {
    const out: string[] = [];
    let used = 0;
    for (const paragraph of paragraphs) {
        const sentences = paragraph?.replace(/\s+/g, " ").trim().match(/[^.!?]+(?:[.!?]+["'”’)]*|$)/g) ?? [];
        const kept: string[] = [];
        for (const sentence of sentences) {
            const words = sentence.trim().split(" ");
            if (used + words.length > most) {
                if (used === 0) kept.push(`${words.slice(0, most).join(" ")}…`);
                used = most;
                break;
            }
            kept.push(sentence.trim());
            used += words.length;
        }
        if (kept.length) out.push(kept.join(" "));
        if (used >= most) break;
    }
    return out;
}

/**
 * An area of life by its domain's title: where the lesson is seen ("Lesson in business": a button says by itself where it leads,
 * the owner, 2026-12-31), its name in the list of "More", and the words of a person that ask for it.
 */
const AREAS: Record<string, [where: string, name: string, topic: RegExp | null]> = {
    "Money & Finance": ["in money", "Money", /\b(money|pay|paid|save|saving|salary|debt|rent|invest\w*|budget|price|bank)\b/i],
    "Business": ["in business", "Business", /\b(work|job|boss|office|career|colleague|team meeting|business|client|company)\b/i],
    "Human behaviour": ["with people", "People", /\b(love|friend\w*|family|partner|relationship|dating|mum|mom|dad|school|class|study\w*|exam|sleep\w*)\b/i],
    "Sport & Athletics": ["in sport", "Sport", /\b(sport\w*|training|match|game|gym|run\w*|football|swim\w*)\b/i],
    "Music": ["in music", "Music", /\b(music|song|sing\w*|band|guitar|piano)\b/i],
    "Art": ["in art", "Art", /\b(art|paint\w*|draw\w*|design)\b/i],
    "Technology": ["in tech", "Tech", /\b(tech\w*|phone|computer|app|code|coding|internet)\b/i],
    "Food & Nutrition": ["in food", "Food", /\b(food|eat\w*|cook\w*|meal|diet)\b/i],
    "Entertainment": ["in films", "Films", /\b(film|movie|show|series|video)\b/i],
    "Transport": ["on the road", "On the road", /\b(car|drive|driving|travel\w*|train|flight)\b/i],
    "Architecture": ["in buildings", "Buildings", /\b(house|home|build\w*|room)\b/i],
    "Strategy": ["in strategy", "Strategy", /\b(plan\w*|strategy|decid\w*|decision)\b/i],
    "People, History & Power": ["in history", "History", /\b(history|power|leader\w*|politic\w*|war)\b/i],
    "Natural forces": ["in nature", "Nature", null],
    "Plant Kingdom": ["in plants", "Plants", /\b(plant\w*|garden\w*)\b/i],
    "Place & Geography": ["in places", "Places", /\b(city|country|place|map)\b/i],
    "Stars": ["in the stars", "Stars", /\b(star\w*|space|sky)\b/i],
    "Engineering": ["in engineering", "Engineering", /\b(engineer\w*|machine\w*)\b/i]
};
const AREA_ORDER = Object.keys(AREAS);

/** The areas as "More" lists them, the same for every animal, the best known first. */
const LISTED = ["Money & Finance", "Business", "Human behaviour", "Sport & Athletics", "Music", "Technology", "Food & Nutrition", "Natural forces",
    "Art", "People, History & Power", "Transport", "Architecture", "Stars", "Entertainment", "Strategy", "Engineering", "Plant Kingdom", "Place & Geography"];
const listed = (card: ChatCard) => card.area ? LISTED.indexOf(card.area) : 0;

const STOP = new Set("about after again also because been being from have into just like more most much only other over same some than that their them then there these they this those very what when where which while with would your".split(" "));
const stems = (text: string) => new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((word) => !STOP.has(word)).map((word) => word.slice(0, 5)));

export type CardFacts = {
    name: string;
    /** The lesson's own words, to choose the area that fits it best. Empty while the data is behind the page. */
    lesson: string;
    /** The page's case, if it has one, and the page's address. */
    case: AnimalCase | null;
    pageHref: string | null;
    areas: {domain: string; entries: {equivalent: string; reasoning: string}[]}[];
    trial: {title: string; text: string[]; minutes: number} | null;
    guide: [label: string, text: string | null][];
    stats: [label: string, value: number][];
    subtitle: {title: string | null; story: string | null} | null;
    quiz: {prompt: string; choices: string[]}[];
};

function areaCards(facts: CardFacts): ChatCard[] {
    const lesson = stems(facts.lesson);
    const fit = (area: CardFacts["areas"][number]) => [...stems(area.entries.map((entry) => `${entry.equivalent} ${entry.reasoning}`).join(" "))].filter((stem) => lesson.has(stem)).length;
    const place = (domain: string) => AREA_ORDER.indexOf(domain) < 0 ? AREA_ORDER.length : AREA_ORDER.indexOf(domain);
    return facts.areas
        .filter((area) => AREAS[area.domain] && area.entries.length > 0)
        .map((area) => ({area, fit: fit(area)}))
        .sort((a, b) => b.fit - a.fit || place(a.area.domain) - place(b.area.domain))
        .map(({area}) => ({
            id: `area:${area.domain.toLowerCase().replace(/[^a-z]+/g, "-")}`,
            kind: "area" as const,
            group: "areas" as const,
            label: `The lesson ${AREAS[area.domain][0]}`,
            short: AREAS[area.domain][1],
            eyebrow: `The lesson ${AREAS[area.domain][0]}`,
            title: area.entries[0].equivalent,
            text: fitWords([area.entries[0].reasoning, ...area.entries.slice(1, 3).map((entry) => `${entry.equivalent}: ${entry.reasoning}`)]),
            sources: [],
            area: area.domain,
            ...(area.domain === "Money & Finance" ? {note: NOT_ADVICE} : {})
        }));
}

function caseCards(data: AnimalCase, pageHref: string | null): {cards: ChatCard[]; sections: Record<string, ChatCard>} {
    const links = (ids: readonly string[]) => caseSourceLinks(data, ids).slice(0, 3);
    const page = (anchor: string) => pageHref ? {pageHref: `${pageHref}#${anchor}`} : {};
    const cards: ChatCard[] = [];
    const story = (key: string) => data.story.find((part) => part.key === key);
    const part = (key: string) => data.parts.find((one) => one.key === key);

    data.coincidences.entries.forEach((one, index) => cards.push({
        id: `coincidence:${index}`, kind: "coincidence", group: "found", label: one.clue.length <= LABEL_MAX ? one.clue : "A strange coincidence", short: one.clue,
        eyebrow: `Coincidence · ${one.rating === "Reach" ? "a reach" : one.rating.toLowerCase()}`,
        title: one.clue, text: fitWords([one.text]), sources: links(one.sources),
        ...(one.picture ? {picture: one.picture} : {}), ...page("case-coincidences")
    }));

    const won = data.ideas.entries.find((idea) => idea.verdict === "won");
    const clues = data.strongestClues.slice(0, 3).map((clue) => clue.text);
    if (data.opening && (clues.length > 0 || won)) cards.push({
        id: "found", kind: "found", group: "found", label: "How we found the lesson", eyebrow: "How we found the lesson",
        title: won ? `${won.name} won` : data.word,
        // The question, the clues and the end each keep their place: none is crowded out by a long one before it.
        text: [...fitWords([data.opening], 30), ...fitWords(clues, 48), ...fitWords([won?.outcome ?? data.ideas.howItChanged], 24)],
        sources: [], ...page("case")
    });

    if (data.doesNotFit.length > 0) cards.push({
        id: "doubt", kind: "doubt", group: "found", label: "What speaks against it", eyebrow: "What does not fit",
        title: "Where the lesson stops", text: fitWords(data.doesNotFit), sources: [], ...page("case-does-not-fit")
    });
    else if (story("against")) cards.push({
        id: "doubt", kind: "doubt", group: "found", label: "What speaks against it", eyebrow: "What does not fit",
        title: story("against")!.title, text: fitWords(story("against")!.paragraphs), sources: links(story("against")!.sources), ...page("case")
    });

    const life = story("life");
    const behavior = part("behavior");
    if (life) cards.push({
        id: "life", kind: "life", group: "animal", label: "From birth to death", eyebrow: "From birth to death",
        title: life.title, text: fitWords(life.paragraphs), sources: links(life.sources), ...page("case")
    });
    else if (behavior) cards.push({
        id: "life", kind: "life", group: "animal", label: "Its life", eyebrow: "Its life",
        title: behavior.blocks[0].clue, text: fitWords([behavior.tellsUs, ...behavior.blocks.map((block) => block.text)]),
        sources: links(behavior.blocks[0].sources), ...page("case-behavior")
    });

    const names = part("names");
    if (names) cards.push({
        id: "names", kind: "names", group: "animal", label: "What its name means", eyebrow: "Its names",
        title: names.blocks[0].clue, text: fitWords(names.blocks.map((block) => block.text)),
        sources: links(names.blocks.flatMap((block) => block.sources)), ...page("case-names")
    });

    const sections = Object.fromEntries(data.parts.flatMap((one) => one.blocks.map((block): [string, ChatCard] => [block.id, {
        id: `section:${block.id}`, kind: "section", group: "found", label: "Its page",
        eyebrow: `${one.title} · ${block.label === "Fact" ? "fact" : block.label === "Belief" ? "belief" : "our reading"}`,
        title: block.clue, text: fitWords([block.text], 60), quoted: true, sources: links(block.sources),
        ...(block.picture ? {picture: block.picture} : {}), ...page(`clue-${block.id}`)
    }])));
    return {cards, sections};
}

/** Every card the animal has data for, the areas of life with the best fit first. No data, no card. */
export function buildCardDeck(facts: CardFacts): CardDeck {
    const fromCase = facts.case ? caseCards(facts.case, facts.pageHref) : {cards: [], sections: {}};
    const cards: ChatCard[] = [...areaCards(facts), ...fromCase.cards];
    if (facts.trial) cards.push({
        id: "trial", kind: "trial", group: "try", label: "Want to try it yourself?", short: "Its Trial",
        eyebrow: facts.trial.minutes > 0 ? `Its Trial · ${facts.trial.minutes} min` : "Its Trial",
        title: facts.trial.title, text: fitWords(facts.trial.text), sources: [], app: true
    });
    if (facts.quiz.length > 0) cards.push({
        id: "quiz", kind: "quiz", group: "try", label: "Quiz me on this", short: "Quiz", eyebrow: "Quiz",
        title: `${facts.quiz.length} ${facts.quiz.length === 1 ? "question" : "questions"} on its lesson`, text: [], sources: [], quiz: facts.quiz
    });
    if (facts.subtitle?.story) cards.push({
        id: "subtitle", kind: "subtitle", group: "animal", label: "Its nickname", eyebrow: "Its nickname",
        title: facts.subtitle.title ?? facts.name, text: fitWords([facts.subtitle.story]), sources: []
    });
    const guide = facts.guide.filter(([, text]) => text?.trim());
    if (guide.length > 0) cards.push({
        id: "guide", kind: "guide", group: "animal", label: "Field guide facts", eyebrow: "Field guide", title: facts.name,
        text: guide.map(([label, text]) => `${label}: ${fitWords([text], Math.floor(CARD_WORDS / guide.length)).join(" ")}`), sources: []
    });
    // (Its game numbers, and never tied to the lesson.)
    if (facts.stats.length > 0) cards.push({
        id: "stats", kind: "stats", group: "animal", label: "Its strength and speed", short: "Its stats", eyebrow: "Stats · 0 to 100", title: facts.name,
        text: facts.stats.map(([label, value]) => `${label}: ${value}`), sources: []
    });
    return {cards, sections: fromCase.sections};
}

/** The area a person's last words name, if the animal has it. */
export function topicArea(cards: readonly ChatCard[], words: string): ChatCard | null {
    return cards.find((card) => card.area && AREAS[card.area]?.[2]?.test(words)) ?? null;
}

/** The order of kinds after the first answer. */
const LATER: CardKind[] = ["coincidence", "found", "area", "doubt", "quiz", "life", "trial", "subtitle", "names", "guide", "stats"];

export type NextSteps = {buttons: ChatCard[]; more: [title: string, cards: ChatCard[]][]};

/**
 * The buttons under a reply or a card, the recommended one first, and everything else behind "More". `seen`: the ids of the
 * cards already shown, in order. First: the life area that fits the lesson best, a coincidence, its Trial. Later only unseen
 * ones of different kinds; by the third card one of them is the Trial. A topic they just named puts that area first.
 */
export function nextSteps(deck: CardDeck, seen: readonly string[], words = "", count = 3): NextSteps {
    const unseen = deck.cards.filter((card) => !seen.includes(card.id));
    const buttons: ChatCard[] = [];
    const take = (card: ChatCard | null | undefined) => {
        if (card && buttons.length < count && !buttons.some((one) => one.kind === card.kind)) buttons.push(card);
    };
    const of = (kind: CardKind) => unseen.find((card) => card.kind === kind);
    take(topicArea(unseen, words));
    if (seen.length === 0) {
        take(of("area"));
        take(of("coincidence"));
        take(of("trial"));
    } else if (seen.length >= 2 && of("trial")) {
        // (Kept a place among them, whatever stands first.)
        if (buttons.length >= count) buttons.pop();
        const rest = LATER.filter((kind) => kind !== "trial" && !seen.some((id) => id.split(":")[0] === kind));
        rest.forEach((kind) => { if (buttons.length < count - 1) take(of(kind)); });
        take(of("trial"));
    }
    // Kinds they have not seen at all come before a second of one they have.
    LATER.filter((kind) => !seen.some((id) => id.split(":")[0] === kind)).forEach((kind) => take(of(kind)));
    LATER.forEach((kind) => take(of(kind)));
    const left = unseen.filter((card) => !buttons.includes(card));
    return {
        buttons,
        more: CARD_GROUPS.map(([group, title]): [string, ChatCard[]] => [title, left.filter((card) => card.group === group).sort((a, b) => listed(a) - listed(b))]).filter(([, cards]) => cards.length > 0)
    };
}

const SHOW_LINE = /\[\[show:\s*([a-z0-9_-]{1,40})\s*\]\]/gi;

/**
 * A reply without its `[[show:<id>]]` lines, and the first id it named. Also for a reply still arriving: a line that may yet
 * become a marker is held back.
 */
export function takeShowMarker(text: string): {text: string; show: string | null} {
    let show: string | null = null;
    let clean = text.replace(SHOW_LINE, (_, id: string) => {
        show ??= id.toLowerCase();
        return "";
    });
    const open = clean.lastIndexOf("[[");
    if (open >= 0) {
        const tail = clean.slice(open).toLowerCase();
        if ("[[show:".startsWith(tail) || tail.startsWith("[[show:") && !tail.includes("\n")) clean = clean.slice(0, open);
    } else if (/(^|\n)\[$/.test(clean)) clean = clean.slice(0, -1);
    return {text: clean === text ? text : clean.replace(/\n{3,}/g, "\n\n").trimEnd(), show};
}

/** What the animal is told of the cards they have opened, for a question typed after them. */
export function shownCardLines(deck: CardDeck, seen: readonly string[]): string[] {
    const shown = seen.flatMap((id) => deck.cards.find((card) => card.id === id) ?? []).slice(-6);
    if (shown.length === 0) return [];
    return [
        "cards_shown — they tapped these cards under your replies and have them on screen (what we hold, not your words). \"That\" or",
        "\"the card\" may mean one of them; do not tell it all again.",
        "What stands on these cards, you know. This goes before every rule about human things you do not know: asked about a word, a name,",
        "a place or a story on a card, answer it plainly in your first sentence, and never say that you do not know it. If the card speaks",
        "of something well known without its name (a sea, a king, a book), give the name if you are sure of it. Do not change the subject,",
        "and show another section only if it answers what they asked.",
        ...shown.map((card) => `- ${card.eyebrow}: ${card.title}. ${card.text.join(" ").slice(0, 320)}`)
    ];
}

/** The sections of the page the animal may show itself, listed under the page's text. */
export function showableLines(data: AnimalCase | null): string[] {
    const blocks = data?.parts.flatMap((part) => part.blocks) ?? [];
    if (blocks.length === 0) return [];
    return [
        "Sections of this page you can show them: when your reply talks about one of them, you may put [[show:<id>]] alone on a",
        "line, at most once in a reply, and they see that section as a small card. Only these ids:",
        ...blocks.map((block) => `${block.id} | ${block.clue}${block.picture ? " | has a picture" : ""}`)
    ];
}

export type QuizQuestion = {prompt: string; choices: string[]; answer: number; explain: string | null};

/** An address as the cards' endpoint takes it; anything else is no animal. */
export const cardSlug = (value: unknown): string => typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.trim().toLowerCase()) ? value.trim().toLowerCase() : "";

/** The questions as they are sent out: never with their answers. */
export const quizAsAsked = (questions: readonly QuizQuestion[]) => questions.map(({prompt, choices}) => ({prompt, choices}));

/** Whether one choice is right, with the reason only then. Nothing for a question there is none of. */
export function quizCheck(questions: readonly QuizQuestion[], question: unknown, choice: unknown): {correct: boolean; explain?: string} | null {
    const asked = typeof question === "number" ? questions[question] : undefined;
    if (!asked) return null;
    const correct = choice === asked.answer;
    return {correct, ...(correct && asked.explain ? {explain: asked.explain} : {})};
}
