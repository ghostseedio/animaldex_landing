export type SpeciesFieldGuideKnowledge = {
    name: string;
    summary: string;
    habitat: string;
    nativeRange: string;
    identification: string[];
    behaviorTraits: string[];
    interestingFacts?: string[];
    diet?: string | null;
    predators?: string | null;
    sleepPattern?: string | null;
    lifespan?: string | null;
};

export type SpeciesAtAGlance = {
    facts: string[];
    knownFor: string[];
    principleName: string | null;
};

const PLACEHOLDER_COPY = [
    "indexed animaldex species",
    "habitat data is maintained",
    "live animaldex field guide",
    "scientific classification under review",
    "recognized in animaldex as",
    "indexed profile #"
];

/** The first clause of a line, whole when it fits; a longer one ends in "…" (cut silently it read "Most wild lions remain in"). */
function compactClause(value: string, max: number) {
    const cleaned = value
        .replace(/^(restricted to|found (?:in|across)|native to|occurs in)\s+/i, "")
        .replace(/\s+/g, " ")
        .trim();
    const clause = cleaned.split(/[.,;]/)[0]?.trim() || cleaned;
    if (clause.length <= max) return clause.replace(/\.$/, "");
    return `${clause.slice(0, max).replace(/\s+\S*$/, "").trim()}…`;
}

/**
 * A trait as it was written, whole when it fits. (Until 29 Dec 2026 it stopped at the first comma or point: "Short" for
 * "Short, rounded, dark ears", "Tiny body about 3" for "3.5 to 5 centimetres long", on 747 pages.)
 */
function wholeTrait(value: string, max = 90) {
    const trait = value.replace(/\s+/g, " ").trim().replace(/\.$/, "");
    if (trait.length <= max) return trait;
    const upTo = trait.slice(0, max);
    const comma = upTo.lastIndexOf(", ");
    return comma > max / 2 ? upTo.slice(0, comma) : `${upTo.replace(/\s+\S*$/, "")}…`;
}

/** What stands in front of the places a range names: "Widespread across Europe", "Dragonflies occur worldwide". */
export const BEFORE_THE_PLACES = new RegExp("^(?:(?:[A-Z][a-z]+ (?:[a-z]+ )?occurs? (?:across )?)(?=worldwide|globally|much|in )|most wild [a-z]+ remain in |now fragmented across |widely distributed in |found on (?=every continent)|(?:originally |mostly |mainly )?"
    + "(?:widespread (?:across|in|throughout)|native to|found (?:in|across)|restricted to|endemic to|occurs? (?:in|across)) "
    + "|(?:fragmented populations|limited island distribution) in )", "i");
/** What a comma leads to when it is no further place: "…, with a small population in India", "…, especially Arctic shelf seas". */
const NO_FURTHER_PLACE = /, (?:and introduced|but|depending|especially|expanding|including|now|once|originally|with)\b/;
/** The parts of the world as the catalogue names them, one test for each continent but Antarctica. */
const CONTINENTS = [/^North America$/, /^South America$/, /^Europe$/, /Africa/, /Asia$/, /^Australia & Oceania$/];
const SEA_OR_POLE = /Atlantic|Pacific|Ocean$|Sea$|Mediterranean|Coral Triangle|Coastal$|^Arctic & Antarctic$/;
const GREAT_OCEANS = ["North Atlantic", "South Atlantic", "North Pacific", "South Pacific", "Indian Ocean"];
/** "Southeast Asia Coastal" says nothing beside "Southeast Asia". */
const LAND_OF_COAST: Record<string, string> = {"Southeast Asia Coastal": "Southeast Asia", "Australia Coastal": "Australia & Oceania"};
const LONGEST_RANGE = 130;

/**
 * Where an animal lives, in one line, with every place of the list. (Until 29 Dec 2026 it stopped at the first comma:
 * "Parts of North America" for the wolf, "Australia & Oceania" for the ladybird, on 1,077 pages.)
 */
export function rangeAtAGlance(range: string): string {
    const whole = range.replace(/\s+/g, " ").trim().replace(BEFORE_THE_PLACES, "");
    const named = (whole.split(/[.;]/)[0] || whole).split(NO_FURTHER_PLACE)[0].trim();
    const places = named.split(", ").filter((place, _, all) => !all.includes(LAND_OF_COAST[place]));
    if (CONTINENTS.every((continent) => places.some((place) => continent.test(place)))) {
        return places.some((place) => SEA_OR_POLE.test(place)) ? "Worldwide" : "Every continent except Antarctica";
    }
    if (GREAT_OCEANS.every((ocean) => places.includes(ocean)) && places.every((place) => SEA_OR_POLE.test(place))) return "Oceans worldwide";
    let count = places.length;
    while (count > 1 && places.slice(0, count).join(", ").length > LONGEST_RANGE) count -= 1;
    const line = places.slice(0, count).join(", ");
    if (count < places.length) return `${line} and more`;
    return line.length <= LONGEST_RANGE ? line : `${line.slice(0, LONGEST_RANGE).replace(/\s+\S*$/, "")}…`;
}

function uniqueNonEmpty(values: Array<string | null | undefined>) {
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const value of values) {
        const next = value?.replace(/\s+/g, " ").trim();
        if (!next) continue;
        const key = next.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(next);
    }
    return unique;
}

function isPlaceholderCopy(value: string) {
    const lower = value.toLowerCase();
    return PLACEHOLDER_COPY.some((marker) => lower.includes(marker));
}

function substantiveText(value: string | null | undefined, min = 24) {
    const text = value?.replace(/\s+/g, " ").trim() ?? "";
    return text.length >= min && !isPlaceholderCopy(text);
}

/**
 * The catalogue's traits as lines of a list: some were one sentence once ("white coat, curling horns, and steep
 * terrain"), so its last one begins with "and" and none with a capital.
 */
export function readableTraits(traits: readonly string[]): string[] {
    return traits.map((trait) => trait.trim().replace(/^(?:and|or) (?=\S)/i, "")).filter(Boolean)
        .map((trait) => trait[0].toUpperCase() + trait.slice(1));
}

/** Two traits written out ("Long reddish fur with very long arms"), or three short ones ("White fur", "Yellow nose", "Leaf tents"). */
function describesTheAnimal(traits: readonly string[]) {
    return traits.filter((item) => substantiveText(item, 18)).length >= 2 || traits.filter((item) => substantiveText(item, 8)).length >= 3;
}

/**
 * Whether a guide says enough about the animal to be found in a search. The lengths only tell words from an empty field:
 * "Asia" and "Cuba" are whole answers to where an animal lives. (Until Dec 2026 a range needed 12 letters, which kept
 * the full guides of 220 animals of "Europe", "Madagascar" or "South Asia" out of Google.)
 */
export function speciesHasSubstantiveFieldGuide(entry: SpeciesFieldGuideKnowledge) {
    const uniqueBiology = [
        entry.diet,
        entry.predators,
        entry.sleepPattern,
        entry.lifespan,
        ...(entry.interestingFacts ?? [])
    ].filter((item) => substantiveText(item, 24));

    const hasOverview = substantiveText(entry.summary, 48);
    // Where nobody has written the habitat (or the range) yet, one line stands for both: it has to say more than "Europe".
    const hasHabitat = substantiveText(entry.habitat, entry.habitat.trim() === entry.nativeRange.trim() ? 24 : 12);
    const hasRange = substantiveText(entry.nativeRange, 4);
    const hasIdentity = describesTheAnimal(entry.identification) || describesTheAnimal(entry.behaviorTraits);
    const hasUniqueBiology = uniqueBiology.length >= 1 || (entry.interestingFacts ?? []).filter((item) => substantiveText(item, 24)).length >= 1;

    return hasOverview && hasHabitat && hasRange && hasIdentity && hasUniqueBiology;
}

export function buildSpeciesAtAGlance(input: {
    category: string;
    /** In a few words already (`habitatLead`). */
    habitat: string;
    nativeRange: string;
    rarityLabel: string;
    identification: string[];
    behaviorTraits: string[];
    principleName: string | null;
}): SpeciesAtAGlance {
    const socialCue = input.behaviorTraits.find((item) =>
        /(solitary|social|pack|herd|troop|colony|pod|flock|pair|group)/i.test(item)
    );

    return {
        facts: uniqueNonEmpty([
            compactClause(input.category, 28),
            rangeAtAGlance(input.nativeRange),
            input.habitat,
            socialCue ? compactClause(socialCue, 70) : null,
            compactClause(input.rarityLabel, 24)
        ]).slice(0, 5).map((fact) => fact[0].toUpperCase() + fact.slice(1)),
        knownFor: uniqueNonEmpty(input.identification.map((item) => wholeTrait(item))).slice(0, 3),
        principleName: input.principleName?.trim() || null
    };
}
