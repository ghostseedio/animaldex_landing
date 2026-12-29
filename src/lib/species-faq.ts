/**
 * The questions an animal's page answers, for the page's structured data. Every answer is text that stands on the page
 * itself, and the questions about its life stand there too (over the list of places and beside the guide's headings):
 * what is marked up must be visible. Facts first, what people ask about an animal, then what it means.
 */
import {writtenText} from "@/lib/species-page-text";
import {fillPlacesWords, type SpeciesPlacesWords} from "@/lib/species-places-words";

export type SpeciesFaqItem = {question: string; answer: string};

export type SpeciesFaqInput = {
    /** The animal as a sentence says it: "lion". */
    animal: string;
    words: SpeciesPlacesWords;
    /** Where it has been recorded; null when nowhere we have a page for. */
    places: {total: number; byHand: number; first: string[]} | null;
    /** What the field guide says about its life; null for a page that is not about a living animal. */
    facts: {
        habitat: string | null;
        range: string | null;
        diet: string | null | undefined;
        lifespan: string | null | undefined;
    } | null;
    /** What it stands for, from animal-meaning-sections. */
    meaning: readonly SpeciesFaqItem[];
    dream: SpeciesFaqItem | null;
};

/** The catalogue's lines as sentences: "dry savannah, thorn scrub" is "Dry savannah, thorn scrub." */
function sentence(text: string) {
    const line = `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
    return /[.!?]$/.test(line) ? line : `${line}.`;
}

function listOf(names: readonly string[], and: string) {
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
}

export function buildSpeciesFaq({animal, words, places, facts, meaning, dream}: SpeciesFaqInput): SpeciesFaqItem[] {
    const recorded = places ? places.total - places.byHand : 0;
    const ask = (question: string, answer: string | null | undefined) => (
        answer ? [{question: fillPlacesWords(question, {animal}), answer: sentence(answer)}] : []
    );
    const lives = [facts?.habitat && sentence(facts.habitat), facts?.range && `${words.faq.range} ${facts.range}`].filter(Boolean).join(" ");
    return [
        ...ask(words.title, places && recorded > 0 ? fillPlacesWords(recorded === 1 ? words.faq.seeAnswerOne : words.faq.seeAnswer, {
            animal,
            recorded,
            places: listOf(places.first, words.faq.and)
        }) : null),
        ...ask(words.faq.live, lives),
        ...ask(words.faq.eat, writtenText(facts?.diet)),
        ...ask(words.faq.age, writtenText(facts?.lifespan)),
        ...meaning.map(({question, answer}) => ({question, answer})),
        ...(dream ? [dream] : [])
    ];
}
