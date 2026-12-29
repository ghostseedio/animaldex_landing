import {originalAnimalSlug} from "@/lib/same-animal-pages";

/**
 * Links from an animal page's running text to the other animals it names. The name of an animal with two pages leads to
 * its original one; on that page itself it is the animal's own name and stays plain.
 *
 * The text travels as one string with marks in it, "hunts like a [[gray-wolf|wolf]]", and the page's parts turn the marks
 * into links when they draw it. (Before, every piece of text between two links was an element of its own, written into
 * the page twice.)
 */
export type SpeciesTextLink = {text: string; slug: string};
export type SpeciesLinkMatcher = {matcher: RegExp; linkMap: Map<string, SpeciesTextLink>; currentSlug: string} | null;
export type SpeciesTextPart = string | {slug: string; text: string};

const IRREGULAR_PLURALS: Record<string, string> = {
    wolf: "wolves",
    jellyfish: "jellyfish",
    octopus: "octopuses"
};

function pluralizeWord(word: string) {
    const lowerWord = word.toLowerCase();
    if (IRREGULAR_PLURALS[lowerWord]) return IRREGULAR_PLURALS[lowerWord];
    if (lowerWord.endsWith("fe")) return `${word.slice(0, -2)}ves`;
    if (lowerWord.endsWith("f")) return `${word.slice(0, -1)}ves`;
    if (lowerWord.endsWith("y") && !/[aeiou]y$/.test(lowerWord)) return `${word.slice(0, -1)}ies`;
    if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
    return `${word}s`;
}

function pluralPhrase(text: string) {
    const words = text.split(" ");
    return [...words.slice(0, -1), pluralizeWord(words[words.length - 1])].join(" ");
}

/** Every name and its plural, longest first, so "red wolf" is found before "wolf". */
export function buildSpeciesTextLinks(names: readonly SpeciesTextLink[]): SpeciesTextLink[] {
    const links = names.flatMap(({text, slug}) => {
        const single = text.toLowerCase();
        const plural = pluralPhrase(single);
        return plural === single ? [{text: single, slug}] : [{text: single, slug}, {text: plural, slug}];
    });
    return Array.from(new Map(links.map((link) => [`${link.slug}:${link.text}`, link])).values())
        .sort((left, right) => right.text.length - left.text.length);
}

/** The matcher for one page: every animal but the page's own. */
export function createSpeciesLinkMatcher(allLinks: readonly SpeciesTextLink[], currentSlug: string): SpeciesLinkMatcher {
    const links = allLinks.filter((link) => link.slug !== currentSlug);
    if (links.length === 0) return null;
    const pattern = links.map((link) => link.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    return {
        matcher: new RegExp(`\\b(${pattern})\\b`, "gi"),
        linkMap: new Map(links.map((link) => [link.text, link])),
        currentSlug
    };
}

/** The text with the first mention of each other animal marked as a link. */
export function markSpeciesLinks(text: string, state: SpeciesLinkMatcher): string {
    if (!state) return text;
    const linked = new Set<string>();
    return text.replace(state.matcher, (mention) => {
        const link = state.linkMap.get(mention.toLowerCase());
        const target = link && originalAnimalSlug(link.slug);
        if (!target || target === state.currentSlug || linked.has(target)) return mention;
        linked.add(target);
        return `[[${target}|${mention}]]`;
    });
}

/** A list item that starts with an animal's name ("Leopard (smaller, spotted)") links as a whole. */
export function markSpeciesListItem(text: string, currentSlug: string, allLinks: readonly SpeciesTextLink[], state: SpeciesLinkMatcher): string {
    const normalized = text.trim().toLowerCase();
    const named = allLinks.find((link) => link.slug !== currentSlug && (
        normalized === link.text
        || normalized.startsWith(`${link.text} `)
        || normalized.startsWith(`${link.text}(`)
        || normalized.startsWith(`${link.text},`)
    ));
    const target = named && originalAnimalSlug(named.slug);
    return target && target !== currentSlug ? `[[${target}|${text}]]` : markSpeciesLinks(text, state);
}

/** A marked text as plain pieces and links, in order. */
export function splitSpeciesLinks(marked: string): SpeciesTextPart[] {
    const parts: SpeciesTextPart[] = [];
    let cursor = 0;
    for (const match of Array.from(marked.matchAll(/\[\[([a-z0-9-]+)\|([^\]]+)\]\]/g))) {
        const index = match.index ?? 0;
        if (index > cursor) parts.push(marked.slice(cursor, index));
        parts.push({slug: match[1], text: match[2]});
        cursor = index + match[0].length;
    }
    if (cursor < marked.length) parts.push(marked.slice(cursor));
    return parts;
}
