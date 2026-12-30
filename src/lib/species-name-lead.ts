import {getNativeRangeRegionLabel, type NativeRangeRegionKey} from "@/data/native-range";
import type {SpeciesEntry} from "@/data/species";
import {rangeRegionsOf} from "@/lib/animal-range-regions";
import {exactRangeOf} from "@/lib/exact-animal-ranges";
import {BEFORE_THE_PLACES} from "@/lib/species-field-guide";
import {waitsForItsNoun} from "@/lib/unfinished-clause";
import {withArticle} from "@/lib/with-article";

/** "Snowy Owl (Bubo scandiacus): A large white owl.", or the sentence itself with the scientific name after the animal's own. */
export function nameLead(name: string, scientificName: string, sentence: string) {
    // A field-guide sentence that already names the binomial ("The burrowing parrot (Cyanoliseus patagonus) is…") keeps it once.
    const named = scientificName && sentence.toLowerCase().includes(scientificName.toLowerCase());
    const science = scientificName && !named && scientificName.toLowerCase() !== name.toLowerCase() ? ` (${scientificName})` : "";
    const article = sentence.match(/^(?:(?:the|an?) )?/i)![0].length;
    if (sentence.slice(article, article + name.length).toLowerCase() === name.toLowerCase()) {
        const plural = sentence.slice(article + name.length).match(/^(?:e?s)?(?![a-z])/i);
        if (plural) {
            const end = article + name.length + plural[0].length;
            return `${sentence.slice(0, end)}${science}${sentence.slice(end)}`;
        }
    }
    return `${name}${science}: ${sentence}`;
}

const LONGEST_DESCRIPTION = 155;

/** "The tiger is a large striped cat", "Lions are social big cats", "A stocky eagle of African savanna", "The largest swift in Europe". */
const SAYS_WHAT_IT_IS = new RegExp("\\b(?:is (?:an?|one of|the|among|[A-Z]\\w+['’]s) |are (?!not\\b))"
    + "|^(?:an? |one of |not an? |neither |the (?:only|more|most|second|wild|\\w+est|\\S+-living) )", "i");
/** The guides written around the lesson ("Barbel belongs to strong current", "a guide to overlooked pathways") say it in pictures. */
const SPEAKS_IN_PICTURES = new RegExp("\\b(?:teach(?:es)?|lessons?|proves?|shows?|turns|reminds?|reminder|AnimalDex|principles?|symbol|experiment|guide to|until|does not|is not"
    + "|courage|confidence|answer)\\b|^an? (?:\\S+ ){0,2}(?:crest|stomach|worker)\\b", "i");

/** Where a sentence may stop at a comma: "A heavy, thick-furred hare of the far north", but not "A heavy" or "A rodent of dry". */
const SAYS_SOMETHING = /\b(?:of|in|from|with|for|on|that|which|to|than|after|between|among|across|through|near|under|over|like|into|around|along)\s+\S+/i;
/** The first sentence of a guide, whole and then up to each comma where it can stop. */
function openings(summary: string, name: string, principle: string | null): string[] {
    const clean = summary.replace(/\s+/g, " ").trim();
    const sentence = clean.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? clean;
    const afterArticle = sentence.replace(/^(?:the|an?) /i, "");
    const says = afterArticle.toLowerCase().startsWith(name.toLowerCase()) ? afterArticle : sentence;
    if (sentence.split(" ").length < 5 || !SAYS_WHAT_IT_IS.test(says) || SPEAKS_IN_PICTURES.test(sentence)
        || (principle !== null && sentence.slice(1).includes(principle))) return [];
    const clauses = sentence.split(/(?:,|;| —| –)\s/);
    const complete = (clause: string) => SAYS_SOMETHING.test(clause) && !waitsForItsNoun(clause);
    // Up to the first comma that ends a thought: the second item of a list would stand there without the rest.
    const end = clauses.findIndex(complete);
    const start = clauses.slice(0, end + 1).join(", ");
    if (end < 0 || end === clauses.length - 1 || start.split(" ").length < 5 || /\bwhose\b/.test(clauses[end]) || !SAYS_WHAT_IT_IS.test(start)
        || /:/.test(clauses.slice(end).join(", "))) return [sentence];
    return [sentence, `${start}.`];
}

/** What follows them: "Sub-Saharan Africa in regions where digging ground remains", "The Americas from Canada to Patagonia". */
const AFTER_THE_PLACES = new RegExp("[.;:(]|,? (?:in (?!(?:central|eastern|northern|southern|western|the)\\b)[a-z]|(?:across|along|near|on|from|where|with"
    + "|depending|especially|particularly|including|once|now|but|and introduced|as well as introduced)\\b)");

function placesOf(range: string): string {
    return range.replace(/\s+/g, " ").trim().replace(BEFORE_THE_PLACES, "").split(AFTER_THE_PLACES)[0].replace(/[,\s]+$/, "");
}

/** "a mammal. Range: Central and East Africa.", with as many of a long list of regions as there is room for. */
function groupAndRange(entry: SpeciesEntry): string[] {
    const {category, nativeRange} = entry.analysis;
    if (entry.databaseSource?.identityKind === "legendary_species") {
        // One of them stands for rock formations of a kind ("Dragon-like desert, canyon, or volcanic rock"), not for a place.
        const places = nativeRange.includes(" or ") ? [] : [nativeRange, nativeRange.split(",")[0]];
        return [...places.map((place) => `a Legendary Earth Beast. Its place: ${place}.`), "a Legendary Earth Beast."];
    }
    const group = withArticle(category.toLowerCase());
    // The catalogue says so of pets and livestock, and of the pests that came with them.
    if (/^domestic(?:ated)? worldwide$/i.test(nativeRange.trim())) return [`${group}, found with people worldwide.`, `${group}.`];
    if (nativeRange === exactRangeOf(entry.slug)) {
        // "Isla Escudo de Veraguas, Panama": where there is no room for the island, its country, then the part of the world.
        const country = /, ([A-Z][^,]+)$|^(Worldwide)\b/.exec(nativeRange)?.slice(1).find(Boolean) ?? "";
        const regions = (rangeRegionsOf(entry.slug) ?? entry.analysis.nativeRangeKeys ?? []).filter((key) => key !== "domestic_global").map((key) => getNativeRangeRegionLabel(key as NativeRangeRegionKey)).join(", ");
        return [...[nativeRange, country, regions].filter(Boolean).map((range) => `${group}. Range: ${range}.`), `${group}.`];
    }
    // Some records hold the habitat a second time where the range belongs.
    const places = nativeRange === entry.analysis.habitat ? "" : placesOf(nativeRange);
    if (!/[A-Z]|world|ocean|continent|seas\b/.test(places) || /\bdata\b|domestic/i.test(places)) return [`${group}.`];
    const regions = places.split(", ");
    const shorter = regions.slice(1).map((_, index) => `${group}. Range: ${regions.slice(0, index + 1).join(", ")} and more.`).reverse();
    return [`${group}. Range: ${places}.`, ...shorter, `${group}.`];
}

/**
 * The page's description: what the animal is, its lesson, and that it can be talked to. In 155 characters, and always in
 * whole sentences: the first of the guide where it fits, else the animal's group and range. (Until Dec 2026 the guide's
 * sentence was cut at any comma, "Black Pacu: A deep-bodied.", or left out, which 1,900 of 2,730 animals had.)
 */
export function speciesDescription(entry: SpeciesEntry, principle: string | null): string {
    const {name, analysis} = entry;
    // A rock formation lives under the scientific name of the animal it looks like.
    const scientificName = entry.databaseSource?.identityKind === "legendary_species" ? "" : analysis.scientificName?.trim() ?? "";
    const lesson = principle ? ` Its lesson: ${principle}.` : "";
    const facts = [...openings(analysis.summary, name, principle), ...groupAndRange(entry)];
    for (const fact of facts) {
        for (const animal of [`the ${name}`, "it"]) {
            const text = `${nameLead(name, scientificName, fact)}${lesson} Talk to ${animal}: it answers as itself.`;
            if (text.length <= LONGEST_DESCRIPTION) return text;
        }
    }
    return `${nameLead(name, scientificName, "").replace(/:\s*$/, ".")}${lesson} Talk to it: it answers as itself.`;
}
