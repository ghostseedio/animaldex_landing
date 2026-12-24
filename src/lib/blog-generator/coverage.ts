// Does a page of ours already answer this search? Pure: the daily writer asks
// it before every topic, whatever the source (auto-generate.ts, jobs.ts).
// Between 16 Nov and Dec 2026 the writer published posts for "jaguar vs
// leopard", "what is the strongest animal" and twenty more searches our lists
// and matchups already answered, because it only looked for a blog post.
//
// Searches are compared by meaning, not by words. Each one is reduced to:
// - a matchup: the animals in it, in any order ("leopard vs jaguar" is
//   "jaguar vs leopard", "polar bear vs hippo" is "hippopotamus vs polar bear");
// - a list: the trait and what it is limited to ("top 1 strongest animal",
//   "most powerful animal in the world" are both "strong", limited to nothing;
//   "strongest bite" is "strong", limited to "bite");
// - or its plain words ("why do lions roar" is "lion roar").
// A place or a group we have no page for stays in the meaning, so "most
// dangerous animals in Australia" is not covered by the world list.

export type CoveragePage = {
    kind: "species" | "comparison" | "hybrid" | "ranking" | "location" | "blog" | "hub";
    title: string;
    href: string;
    slug: string;
    /** Searches the page is written for, when it says (tier lists do). */
    searches?: readonly string[];
};

/** Everyday names for the animals our pages file under a longer one. Applied to whole words. */
const SAME_ANIMAL: Array<[RegExp, string]> = [
    [/\bhippos?\b/g, "hippopotamus"],
    [/\b(?:rhinos?|rhinoceros(?:es)?)\b/g, "rhinoceros"],
    [/\bcrocs?\b/g, "crocodile"],
    [/\b(?:gators?|american alligators?)\b/g, "alligator"],
    [/\b(?:killer whales?|orcas?)\b/g, "orca"],
    [/\bgreat whites?\b(?! shark)/g, "great white shark"],
    [/\b(?:honey bees?|honeybees?|bees?)\b/g, "honeybee"],
    [/\bchimps?\b/g, "chimpanzee"],
    [/\b(?:pumas?|mountain lions?)\b/g, "cougar"],
    [/\bgrizzl(?:y|ies)\b(?! bear)/g, "grizzly bear"]
];

/** Phrases that say a trait in more than one word, before the words are split. */
const SAME_PHRASE: Array<[RegExp, string]> = [
    [/\b(?:highest|best|top) (?:iq|intelligence)\b/g, "smartest"],
    [/\bmost (?:strength|power)\b/g, "strongest"],
    [/\b(?:kills?|killed) the most (?:people|humans)\b/g, "deadliest"],
    [/\b(?:to|for|against) (?:humans?|people|man)\b/g, " "],
    [/\b(?:after|besides|except|other than|apart from|not counting) (?:humans?|people|man|us)\b/g, " "],
    [/\bnon ?human\b/g, " "],
    [/\bbite force\b/g, "bite"]
];

/** Every word for a trait, as one trait. */
const TRAITS: Record<string, readonly string[]> = {
    strong: ["strong", "strongest", "powerful", "mighty", "mightiest", "strength"],
    fast: ["fast", "fastest", "quick", "quickest", "speedy", "speediest", "speed"],
    smart: ["smart", "smartest", "intelligent", "clever", "cleverest", "brainy", "brainiest", "intelligence"],
    dangerous: ["dangerous", "deadly", "deadliest", "lethal"],
    ugly: ["ugly", "ugliest"],
    big: ["big", "biggest", "large", "largest", "heavy", "heaviest"],
    rare: ["rare", "rarest"],
    tough: ["tough", "toughest", "resilient", "hardy", "hardiest"]
};
const TRAIT_OF = new Map(Object.entries(TRAITS).flatMap(([trait, words]) => words.map((word) => [word, trait] as const)));

/** Words that ask, count or decorate, and never change what a search is after. */
const FILLER = new Set((
    "a an the this that these those of in on at to for with and by from as it its is are was were be do does did can could will would should "
    + "has have had what whats which who whos why how when where i you we my your our their they there "
    + "world worlds earth planet kingdom ever all time alive living nature "
    + "top list ranked ranking rankings rank number one no best most really actually exactly explained facts fact about information info guide meaning"
).split(" "));

/** On a matchup, the words around the two animals. */
const MATCHUP_FILLER = new Set((
    "win wins winner winning won fight fights fighting battle beat beats kill kills versus between difference differences different compare compared comparison "
    + "tell apart stronger bigger faster better smarter deadlier size strength speed bite real life if against"
).split(" "));

const ANIMAL_WORDS = new Set(["animal", "creature", "beast", "wildlife"]);

/** Endings that look plural or superlative and are not. */
const KEEP_S = /(?:ss|us|is|os|as)$/;
const NOT_SUPERLATIVE = new Set(["best", "forest", "nest", "pest", "rest", "chest", "guest", "quest", "west", "test", "harvest", "interest", "honest", "invest", "digest", "request", "protest", "contest", "crest", "vest"]);

function singular(word: string) {
    if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
    if (word === "wolves") return "wolf";
    if (word.length > 4 && /(?:ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
    if (word.length > 3 && word.endsWith("s") && !KEEP_S.test(word)) return word.slice(0, -1);
    return word;
}

function clean(value: string) {
    let text = ` ${value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]s\b/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
    for (const [pattern, name] of [...SAME_PHRASE, ...SAME_ANIMAL]) text = text.replace(pattern, name);
    return text.replace(/\s+/g, " ").trim();
}

function plainWords(text: string) {
    return text.split(" ").filter((word) => word && !FILLER.has(word) && !/^\d+$/.test(word)).map(singular);
}

/** "intelligent" and "smart" are one word when two questions are compared. */
const sameTrait = (word: string) => TRAIT_OF.get(word) ?? word;

const key = (kind: string, words: Iterable<string>) => `${kind}:${Array.from(new Set(words)).sort().join(" ")}`;

function matchupMeaning(text: string) {
    let sides = text.split(/ (?:vs|versus|v) /);
    if (sides.length < 2 && /\bdifferences? between\b/.test(text)) sides = text.replace(/.*\bdifferences? between\b/, "").split(" and ");
    if (sides.length < 2 && /\b(?:win|wins|stronger|bigger|faster|smarter|deadlier|better)\b/.test(text)) sides = text.split(" or ");
    // "can a honey badger beat a wolverine"
    if (sides.length < 2 && /^(?:can|could|would|will|does|do) /.test(text)) sides = text.split(/ (?:beat|kill|defeat|fight) /);
    if (sides.length < 2) return null;
    const animals = sides.map((side) => plainWords(side).filter((word) => !MATCHUP_FILLER.has(word)).join(" ")).filter(Boolean);
    return animals.length < 2 ? null : `matchup:${animals.sort().join(" + ")}`;
}

function listMeaning(text: string) {
    const raw = text.split(" ");
    const words = plainWords(text);
    let trait: string | null = null;
    const limits: string[] = [];
    for (const word of words) {
        const known = TRAIT_OF.get(word);
        const found = known ?? (/[a-z]{3,}est$/.test(word) && !NOT_SUPERLATIVE.has(word) ? word.replace(/(?:i?est)$/, "") : null);
        if (found && !trait) trait = found;
        else if (!ANIMAL_WORDS.has(word)) limits.push(found ?? word);
    }
    // "most patient animals": the word after "most" is the trait.
    if (!trait && raw.includes("most")) {
        const next = singular(raw[raw.indexOf("most") + 1] ?? "");
        if (next && !ANIMAL_WORDS.has(next) && limits.includes(next)) {
            trait = next;
            limits.splice(limits.indexOf(next), 1);
        }
    }
    if (!trait) return null;
    // "how fast is a cheetah" asks about one animal; it is not a list.
    const asksForList = raw.includes("most") || raw.some((word) => /est$/.test(word) && !NOT_SUPERLATIVE.has(word)) || words.some((word) => ANIMAL_WORDS.has(word));
    return asksForList ? key(`list ${trait}`, limits) : null;
}

/** What a search is after, as one comparable string; null when nothing is left of it. */
export function searchMeaning(search: string): string | null {
    const text = clean(search);
    const words = plainWords(text);
    return matchupMeaning(text) ?? listMeaning(text) ?? (words.length ? key("words", words.map(sameTrait)) : null);
}

/** A headline's main clause: "Jaguar vs Tiger: Can the Cat That Bites Skulls Win?" is about "Jaguar vs Tiger". */
const mainClause = (title: string) => title.split(/[:?!]|\s[|–—-]\s/)[0];

function pageMeanings(page: CoveragePage) {
    const phrases = [page.slug, mainClause(page.title), page.title, ...(page.searches ?? [])];
    return new Set(phrases.map(searchMeaning).filter((meaning): meaning is string => Boolean(meaning)));
}

type Indexed = {page: CoveragePage; meanings: Set<string>; words: Set<string>};
const indexes = new WeakMap<readonly CoveragePage[], Indexed[]>();

function indexed(pages: readonly CoveragePage[]) {
    let index = indexes.get(pages);
    if (!index) {
        index = pages.map((page) => ({page, meanings: pageMeanings(page), words: new Set(plainWords(clean(`${page.slug} ${page.title}`)).map(sameTrait))}));
        indexes.set(pages, index);
    }
    return index;
}

/**
 * The page of ours that already answers one of `searches`, or null when none
 * does. A page answers a search that means the same as its address, its
 * headline or a search it is written for. A blog post also answers a plain
 * question whose every word (two or more) is in its address and headline.
 */
export function coveringPage(searches: string | readonly string[], pages: readonly CoveragePage[]): CoveragePage | null {
    for (const search of typeof searches === "string" ? [searches] : searches) {
        const meaning = searchMeaning(search);
        if (!meaning) continue;
        const words = meaning.startsWith("words:") ? meaning.slice("words:".length).split(" ") : [];
        const hit = indexed(pages).find((entry) => entry.meanings.has(meaning)
            || (entry.page.kind === "blog" && words.length > 1 && words.every((word) => entry.words.has(word))));
        if (hit) return hit.page;
    }
    return null;
}

/** The searches a topic is after: its primary keyword and its headline's main clause. */
export function ideaSearches(idea: {title: string; primaryKeyword?: string}) {
    return [idea.primaryKeyword ?? "", mainClause(idea.title)].filter((search) => search.trim());
}
