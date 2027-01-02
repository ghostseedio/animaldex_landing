/**
 * Where an animal lives in a few words, for a tag, a heading and the facts at a glance. (Until 29 Dec 2026 they stopped
 * at the first comma: "Why Clear?" for the Amano shrimp's streams, "Why Bank Voles live in woodlands?".)
 */
import {waitsForItsNoun} from "@/lib/unfinished-clause";

/** Some habitats are written as sentences: "Bank Voles live in woodlands", "Breeds on mountain cliffs", "Favors dry, shrubby vegetation". */
const BEFORE_THE_PLACE = new RegExp("^(?:"
    + "(?:in [A-Z][a-z]+ )?(?:mostly|mainly) (?:inside )?"
    + "|kept (?:only )?(?:in|on) |people meet them in |in and on "
    + "|(?:(?!\\bintroduced\\b)[^,])*?\\b(?:lives?|breeds?|occurs?|found|known|recorded|grows?|comes?|native(?= to| from)|keeps|diverse|belongs?)\\b(?:(?!\\bintroduced\\b)[^,])*?"
    + "\\b(?:in|on|over|along|around|beside|from|to|near|inside)(?: or near)? (?:(?:colonies|burrows) on )?"
    + "|[^,]*?\\b(?:inhabits?|occup(?:y|ies)|favou?rs?|uses?|infests?) "
    + ")", "i");
const AFTER_THE_PLACE = /,? (?:where|which|that|because|such as(?!.*\boccur)|matters|fits?|was selected|is its stronghold)\b.*$/;
/** A place to live, not only a part of the world: "are native to western North America" names no habitat. */
const NAMES_A_HABITAT = new RegExp("(?:forest|wood|jungle|grass|savann|scrub|shrub|bush|desert|dune|mountain|hill|cliff|slope|rock|cave|river|stream|creek|lake|pond|pool|marsh|swamp|bog|wetland|reed|reef|coral|lagoon|coast|shore|beach"
    + "|\\bseas?\\b|seafloor|ocean|water|shelf|mudflat|flats|tundra|taiga|steppe|meadow|pasture|field|farm|garden|orchard|park|cit(?:y|ies)|town|home|building|soil|sand|ground|floor|canopy|leaf|foliage|frond|bark|herb|heath"
    + "|mangrove|estuar|island|\\bice\\b|valley|plain|basin|vegetation|hollow|cavit|climates|places|zone|habitat|aquari|cage|roof)", "i");
const IS_A_SENTENCE = /^originally\b|\b(?:is|are|was|were|has|have|had|exists?|occurs?|lives?|breeds?|belongs?|descends?|originated|ranges? (?:from|across|through|over))\b/i;
/** Where a long phrase may stop: "Cold, clear lakes and rivers | of the Arctic", "Rocky offshore islands | from central Namibia". */
const GOES_ON = / (?:(?:far |just )?from|of|in|on|at|across|along|around|near|beside|between|with|over|through|throughout|during|running|draining|off|especially|low|mostly|mainly|used) /g;
/** But not in the middle of "Slow-flowing stretches of lowland rivers", "both sides of the Atlantic", "in the mountains of New Guinea". */
const PART_OF = /\b(?:interior|surface|film|edges?|fringes?|stretches|reaches|stands|banks?|parts?|zones?|layers?|sides?|shallows|mid-?water|plenty|kinds?|foot|tops?|mix|range)$|\b(?:the|an?) (?:[\w-]+ ){0,2}[\w-]+$/i;
/**
 * Nor after these: "across much | of South America", "with nesting | on islands", "from Mexico | through Central America".
 * Every word begins with its own space, so there is one way to read a text. (With the space left open, "[\w-]+ ?" again
 * and again, each word could be cut in two anywhere: for the spider monkey's forest "from southern Mexico through Central
 * America to" that were billions of ways, and the website stood still for minutes, 29 Dec 2026 to 2 Jan 2027.)
 */
const NEVER_LAST = /\b(?:much|most|nesting|from(?: (?!to\b)[\w-]+)+ ?)$/i;
const LONGEST = 50;

/** "Shallow, salty or brackish lagoons" of "Shallow, salty or brackish lagoons, mudflats, coastal salt ponds…", or null where the text names no habitat. */
export function habitatLead(habitat: string): string | null {
    const sentence = habitat.replace(/\s+/g, " ").trim().replace(/^in the wild,\s+/i, "").split(/[:;]|\.(?=\s|$)| [—–] /)[0].replace(AFTER_THE_PLACE, "");
    const place = sentence.replace(BEFORE_THE_PLACE, "");
    const parts = place.replace(/^the /i, "").split(", ");
    let count = 1;
    // "Three Whale Rock / Hin Sam Wan, Bueng Kan" ends in a name, whatever its last letters.
    const isWhole = (text: string) => !waitsForItsNoun(text) || / [A-Z][\w'’-]*$/.test(text);
    while (count < parts.length && !isWhole(parts.slice(0, count).join(", "))) count += 1;
    let lead = parts.slice(0, count).join(", ").trim();
    // "Cotton fields and the gardens, hedges and waste ground where cotton grows": the second list is not over yet.
    if (count < parts.length) lead = lead.replace(/ and the [\w-]+$/, "");
    if (!lead || IS_A_SENTENCE.test(lead)) return null;
    if (lead.length > LONGEST) {
        const starts = Array.from(lead.matchAll(GOES_ON)).map((next) => ({start: lead.slice(0, next.index), of: next[0] === " of "}))
            .filter(({start, of}) => start.length >= 4 && !waitsForItsNoun(start) && !NEVER_LAST.test(start) && !(of && PART_OF.test(start))).map(({start}) => start);
        // As much of it as there is room for, else up to the first place where it can stop.
        lead = starts.filter((start) => start.length <= LONGEST).pop() ?? starts[0] ?? lead;
    }
    if (place !== sentence && !NAMES_A_HABITAT.test(lead)) return null;
    return lead[0].toUpperCase() + lead.slice(1);
}

/**
 * The first places of a habitat that is a list, "garden, field edge, shrubby habitat"; of a sentence only the place it
 * names. Inside a sentence, so with a small first letter.
 */
export function habitatPlaces(habitat: string): string | null {
    const lead = habitatLead(habitat);
    if (!lead) return null;
    const clauses = habitat.replace(/\s+/g, " ").trim().replace(/^the /i, "").split(/;|\.(?=\s|$)/)[0].split(/, (?:and )?/).slice(0, 3);
    const end = clauses.findIndex((clause, index) => index > 0 && /^(?:where|which|with|from|in|on|across|including|such|especially|mainly|mostly|often|notably|climbing|usually|also)\b/i.test(clause));
    const list = (end < 0 ? clauses : clauses.slice(0, end)).join(", ").replace(/ where\b.*$/, "");
    const isList = list.toLowerCase().startsWith(lead.toLowerCase()) && !IS_A_SENTENCE.test(list) && !/ — /.test(list);
    return habitatInSentence(isList ? list : lead);
}

/** Names that keep their capital in the middle of a sentence. */
const PLACE_NAME = new RegExp("^(?:(?:African?|Alaskan?|Amazon(?:ian)?|Andean|Antarctic|Arabian|Arctic|Asian?|Atlantic|Australian?|Baja|Borne(?:o|an)|Brazil(?:ian)?|California|Caribbean|Choco|Christmas|Cozumel|Cuban?|Eurasian?"
    + "|Europe(?:an)?|Florida|Gal[aá]pagos|Greek|Himalayan?|Hispaniolan?|Iberian?|Ilha|Indian?|Indo|Japan(?:ese)?|Java(?:n|nese)?|Lord|Madagas\\w+|Malay\\w*|Maluku|Mediterranean|Mexic(?:o|an)|Mojave|Mongolian?|Namib|Pacific|Patagonian?"
    + "|Philippines?|Sahara\\w*|Sahel|Seychelles|Siberian?|Sonoran|Sri|Sulawesi|Sumatran?|Taiwan(?:ese)?|Tapajós|Tasmanian?|Tibet(?:an)?|Timor)\\b|(?:Lake|Mount|New|North|South|Southeast|East|West|Upper) [A-Z])");

/** The same words inside a sentence: "shallow, salty or brackish lagoons", but "Tasmanian dry forests". */
export function habitatInSentence(lead: string): string {
    return PLACE_NAME.test(lead) ? lead : lead[0].toLowerCase() + lead.slice(1);
}
