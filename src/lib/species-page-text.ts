/**
 * Small text rules for the species page: which catalogue lines are worth showing, and how an animal's name and its
 * range read inside a sentence.
 */
import {nativeRangeRegionsNamed} from "@/data/native-range";
import type {SpeciesEntry} from "@/data/species";
import {isSeaAnimal, keptWhere} from "@/data/species-spotting";
import {animalInSentence} from "@/lib/animal-name";
import {substantiveFieldText} from "@/lib/talk-landing";
import {withArticle} from "@/lib/with-article";

/** A catalogue line, or null when it only says that nothing is written yet ("habitat data is maintained in…"). */
export function writtenText(text: string | null | undefined): string | null {
    return substantiveFieldText(text, 3);
}

/** Where it lives, each thing said once: about thirty records carry the same line as habitat and as range (one of them "Australia & Oceania"). */
export function habitatAndRange(analysis: Pick<SpeciesEntry["analysis"], "habitat" | "nativeRange">): {habitat: string | null; range: string | null} {
    const habitat = writtenText(analysis.habitat);
    const range = writtenText(analysis.nativeRange);
    if (range !== habitat) return {habitat, range};
    return habitat && nativeRangeRegionsNamed(habitat) ? {habitat: null, range} : {habitat, range: null};
}

/** The start of a text for a small card, cut between two words. */
export function cardLine(text: string, max = 88): string {
    const line = text.replace(/\s+/g, " ").trim();
    return line.length <= max ? line : `${line.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

export {animalInSentence, withArticle};

/** The places in the titles of the animals' principles; every other capital there is the title's own. */
const PLACES_IN_TITLES = /^(?:Amazon|Andean|Antarctic|Arctic|Gulf|Sahara)$/;

/**
 * A title the way a sentence writes it: "Termite-Tongue Night Feeding" is "Termite-tongue night feeding". About a
 * thousand animals have a title there and the others a sentence, which ends with a full stop and stays as it is.
 */
export function titleAsSentence(text: string): string {
    if (/[.!?]/.test(text)) return text;
    return text.trim().replace(/[A-Z][a-z]*/g, (word, at: number) => (at === 0 || PLACES_IN_TITLES.test(word) ? word : word.toLowerCase()));
}

/** Words that make a range a sentence ("Sub-Saharan Africa in regions where…") instead of a list of places. */
const SENTENCE_WORDS = /\b(?:in|is|are|was|were|has|have|had|with|where|from|to|across|throughout|once|now|also|mostly|mainly|originally|formerly|historically|especially|including|introduced|restricted|associated|domesticated|endemic|found|native|widespread|remain|remains|globally|worldwide)\b/i;

/**
 * A range as a sentence can hold it. "Europe, Central Asia" goes into brackets; a range that is a sentence itself is
 * left out, because it stands in full elsewhere on the page.
 */
export function rangeInSentence(range: string | null): string {
    const places = range?.replace(/\.$/, "") ?? "";
    const isList = places.length > 0 && places.length <= 90 && !/[.;:()]/.test(places) && !SENTENCE_WORDS.test(places);
    return isList ? `its native range (${places})` : "its native range";
}

/**
 * The entry as the spotting advice should read it. The advice is made of sentences with the name and the range put in
 * as they are in the catalogue, which gave "inside most wild lions remain in sub-Saharan Africa. than by covering…".
 */
export function entryForSpotting(entry: SpeciesEntry): SpeciesEntry {
    const name = animalInSentence(entry.name);
    const kept = keptWhere(entry);
    const breed = kept === "people" && /domestic breed/i.test(entry.analysis.category);
    const named = entry.databaseSource?.identityKind === "legendary_species";
    return {
        ...entry,
        // "A truly wild {name} is uncommon", but "To find {name} in the wild". A rock formation has a name of its own.
        name: named ? entry.name : breed ? name : withArticle(name),
        analysis: {
            ...entry.analysis,
            // The range below may no longer say that it is a sea.
            category: !kept && isSeaAnimal(entry) && !/marine/i.test(entry.analysis.category) ? `Marine ${entry.analysis.category.toLowerCase()}` : entry.analysis.category,
            nativeRange: breed ? "its home region" : kept ? entry.analysis.nativeRange : rangeInSentence(writtenText(entry.analysis.nativeRange))
        }
    };
}

/** "X can still be found in good habitat, but …" or "AnimalDex canonical rarity score: 35/100": a pattern filled in, not a finding about this animal. */
const PATTERNED_STATUS = new RegExp("canonical rarity score|can still be found in good habitat, but|depends on a narrow or fragile habitat base"
    + "|remains? fairly widespread where|is never easy to find and becomes less secure when", "i");

/** Why the animal is as rare as its score says, where somebody has written it for this animal. */
export function ownRarityReason(reason: string): string | null {
    return PATTERNED_STATUS.test(reason) ? null : substantiveFieldText(reason, 3);
}
