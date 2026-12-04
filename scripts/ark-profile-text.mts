/**
 * The behaviour generator's reading of stored text (`scripts/ark-behaviour-profiles.mts`), shared with
 * `scripts/ark-move-text.mts` (lane PC-FEEL 2026-12-04, coordinator 70: "hop and fly data from the behaviour text, with
 * quotes"): the stored fields it reads, the clause it quotes, the match that is about something else, and the moves the
 * text adds (a hopper, an insect that flies).
 */

/** The text fields the rules read (a catalogue export row: `species_field_guide` and the taxonomy). */
export type TextRow = {
    sleep_pattern: string | null;
    best_time_of_day: string | null;
    typical_habitat: string | null;
    where_to_look: string | null;
    diet_summary: string | null;
    signature_traits: string[] | null;
    interesting_facts: string[] | null;
    species_spotlight: string | null;
    /** The offspring notes (`species_field_guide.female_offspring_notes`), where the export has them. */
    female_offspring_notes?: string | null;
    class_name: string | null;
    order_name: string | null;
    family_name: string | null;
    /** Its model slug, where the export has it (a genus-level prior names its kinds: `FLY_PRIORS`). */
    slug?: string | null;
};
type Row = TextRow;

export type Field = "sleep" | "time" | "habitat" | "look" | "diet" | "traits" | "facts" | "spotlight" | "activity" | "sociality" | "ambient" | "b1";
/** A stored field and the verbatim phrase that decided it; a rule from the body plan or taxonomy (stored, not text); or a default where data is missing (flagged). */
export type Source = {field: Field; phrase: string} | {rule: string} | {default: string};
/** The adult is what the Ark shows: sentences about larvae, caterpillars, nymphs or tadpoles are left out. */
export const YOUNG = /\b(larva|larvae|larval|caterpillars?|nymphs?|naiads?|tadpoles?|grubs|maggots|hellgrammites?)\b/i;
function adult(text: string | null | undefined): string | null {
    if (!text) return null;
    const kept = text.split(/(?<=[.;])\s+/).filter((sentence) => !YOUNG.test(sentence)).join(" ");
    return kept || null;
}
export const FIELD_OF: Record<Exclude<Field, "activity" | "sociality" | "ambient" | "b1">, (r: Row) => string | null> = {
    sleep: (r) => adult(r.sleep_pattern),
    time: (r) => r.best_time_of_day,
    habitat: (r) => adult(r.typical_habitat ? r.typical_habitat.replace(/^Native range keys:[^.]*\.\s*/, "") : null),
    look: (r) => adult(r.where_to_look),
    diet: (r) => adult(r.diet_summary),
    traits: (r) => adult((r.signature_traits ?? []).join(" ")),
    facts: (r) => adult((r.interesting_facts ?? []).join(" ")),
    spotlight: (r) => adult(r.species_spotlight)
};
export type TextField = keyof typeof FIELD_OF;

/**
 * The clause (between sentence or comma breaks, at most ~90 characters) round a match: a verbatim substring of the
 * text, always whole words. (It used to drop a field's first letter, "nsects": a break not found is index -1, and
 * -1 + 2 is 1. Fixed 2026-11-11.)
 */
export function clause(text: string, index: number, length: number): string {
    // Just after the last break before the match (the field's start when there is none).
    const after = (stop: string) => {
        const at = index > 0 ? text.lastIndexOf(stop, index - 1) : -1;
        return at < 0 ? 0 : at + stop.length;
    };
    const sentenceStart = Math.max(after(". "), after("; "));
    let sentenceEnd = text.length;
    for (const stop of [". ", "; "]) {
        const at = text.indexOf(stop, index + length);
        if (at >= 0) sentenceEnd = Math.min(sentenceEnd, at + 1);
    }
    let start = sentenceStart;
    let end = sentenceEnd;
    if (end - start > 90) {
        const comma = after(", ");
        if (comma > start && index - comma < 60) start = comma;
        const next = text.indexOf(", ", index + length);
        if (next >= 0 && next < end) end = next;
        if (end - start > 110) {
            // A window round the match, widened to whole words.
            let from = Math.max(start, index - 40);
            while (from > start && /\w/.test(text[from - 1])) from--;
            let to = Math.min(end, index + length + 50);
            while (to < end && /\w/.test(text[to])) to++;
            start = from;
            end = to;
        }
    }
    return text.slice(start, end).trim().replace(/[.;,]$/, "");
}

/** The first field (in order) whose text matches, with its phrase. */
/**
 * The words before a match that make it about something else: a prey's colony, an insect's nest, three pairs of eyes,
 * a negation ("little gliding"), new colonies started by people.
 */
export const NOT_ITS_OWN = /\b(weaver|weavers'?|ant|ants'?|termite|termites'?|bee|bees'?|wasp|wasps'?|insect|insects'?|bird|birds'?|seabird|prey|new|introduced|three|four|two|eight|six|little|no|rarely|seldom|without|not|never|cannot|can't|unable to|too heavy to|follow\w*|hunt\w*|target\w*|raid\w*|attack\w*|chas\w*|stalk\w*|ambush\w*|feral|escaped|established)\s+(\w+\s+)?$/i;
/** What follows a match that makes it about something else: "schooling fish", "swarms of krill", "colonies inside trunks". */
const NOT_ITS_OWN_AFTER = /^\s+(of\s+|inside\s+|within\s+)?(\w+\s+)?(ants?|termites?|bees?|wasps?|krill|fish|baitfish|prey|plankton|copepods|insects?|trunks|logs|wood|sardines|anchov\w*|squid|locusts?)\b/i;

/** The first field (in order) whose text matches, with its phrase (a match about something else is passed over). */
export function find(row: Row, fields: TextField[], pattern: RegExp, veto?: (before: string) => boolean, vetoAfter?: (after: string) => boolean): {field: TextField; phrase: string; match: string} | null {
    const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
    for (const field of fields) {
        const text = FIELD_OF[field](row);
        if (!text) continue;
        global.lastIndex = 0;
        for (let m = global.exec(text); m; m = global.exec(text)) {
            if (NOT_ITS_OWN.test(text.slice(Math.max(0, m.index - 32), m.index))) continue;
            if (NOT_ITS_OWN_AFTER.test(text.slice(m.index + m[0].length, m.index + m[0].length + 40))) continue;
            if (veto?.(text.slice(Math.max(0, m.index - 32), m.index))) continue;
            if (vetoAfter?.(text.slice(m.index + m[0].length, m.index + m[0].length + 40))) continue;
            return {field, phrase: clause(text, m.index, m[0].length), match: m[0].toLowerCase()};
        }
    }
    return null;
}

/** Frogs and toads that never need the water: no tadpole stage (direct development), in the kind's own words. */
const NO_TADPOLE = /\b(?:there is no (?:free-swimming |typical )?tadpole stage|no (?:free-swimming |typical )?tadpole stage|without a free-swimming tadpole stage|develop directly rather than as (?:free-)?swimming tadpoles)\b/i;

/**
 * Lane SURFACES (coordinator 70, 2026-12-04, "frogs and toads swim, from that family prior, except kinds whose own text
 * says they avoid water"): a frog or toad swims (both hind legs kicked together, as it jumps: Nauwelaerts, Stevens &
 * Aerts 2007, J. Exp. Biol. 210:3009) unless its own text says it develops with no tadpole stage (the desert rain frog,
 * Hamilton's frog, the turtle frog: eggs on land, never a pond). The phrase that says so, or null. Read on the whole
 * text: the tadpole sentences are the ones `adult` leaves out.
 */
export function anuranNoWater(r: Pick<TextRow, "signature_traits" | "interesting_facts" | "species_spotlight" | "typical_habitat" | "female_offspring_notes">): {field: Field; phrase: string} | null {
    const fields: Array<[Field, string | null | undefined]> = [["facts", (r.interesting_facts ?? []).join(" ")], ["traits", (r.signature_traits ?? []).join(". ")], ["spotlight", r.species_spotlight], ["habitat", r.typical_habitat], ["facts", r.female_offspring_notes]];
    for (const [field, text] of fields) {
        const m = text ? NO_TADPOLE.exec(text) : null;
        if (m && text) return {field, phrase: clause(text, m.index, m[0].length)};
    }
    return null;
}

export const ALL: TextField[] = ["sleep", "habitat", "look", "traits", "facts", "spotlight", "diet"];
export const BEHAVIOUR_TEXT: TextField[] = ["sleep", "traits", "facts", "look", "habitat", "spotlight"];

// MARK: Moves the text adds (lane PC-FEEL)

/**
 * PC-FEEL (coordinator 70, 2026-12-04, "hop and fly data from the behaviour text, with quotes"): a hopper by its own
 * words. A frog's hop, a kangaroo's or a rabbit's bound, a grasshopper's or a flea's jump, a jumping spider's leap.
 * Before this only birds with a hop clip and frogs with a leap clip hopped. Read on legged land plans only: a fish's
 * "leaps from the water" is a swimmer's.
 */
export const HOP = /\b(hops?|hopping|jumps?|jumping|jumper|leaps?|leaping|bounds|bounding|springs (?:away|off|up|into|from))\b/i;
/** A larva's model (a caterpillar, a grub, a maggot): neither hops nor flies, whatever its adult's text says. */
export const LARVA_SLUG = /caterpillar|larva|grub|maggot|inchworm|silkworm|hornworm/;
/** Plans whose legs can throw it into the air (birds hop by their clips already). */
export const HOP_PLANS = new Set(["quadruped", "primate", "amphibian", "lizard", "insect", "arachnid", "crustacean", "walking_bird"]);
/** A jump that is not its own: a "jump" in a name or a figure of speech, a pounce on prey from where it sits. */
const NOT_A_HOP_AFTER = /^\s*(?:-?\s*start|-yip|to conclusions|ship|the queue|in (?:numbers|population)|run\b|along\b|up\b)/i;
/**
 * Words before it that make the hop not its own: one it does not make ("rather than leaping", "a poor jumper", "seldom jumps", "rarely
 * move like typical hopping frogs", "too wide to swing or leap across"), other kinds' ("unlike ... most jumping spiders"),
 * a climb or a swim in hops (a colugo up a trunk, a water flea), a running bound ("a bounding run", "bounds along": the
 * after-words), and a power's name ("Giant Leap").
 */
const NOT_A_HOP_BEFORE = /(?:\b(?:rather than|instead of|poor|rarely|seldom|not|never|most|unlike)\s*(?:\w+\s+)?|\blike(?:\s+\w+)?\s*|\btoo wide to\b.*|\bclimbs?\b.*|\bswims?\b.*)$/i;
/** Its text says it does not ("it seldom jumps and usually runs"). */
const HOP_NEVER = /\b(?:seldom|rarely|never|does not|doesn't|cannot|can't|unable to) (?:hops?|jumps?|leaps?|bounds?)\b/i;
const POWER_NAME_BEFORE = /\bGiant\s*$/;

/** A text match its words deny: "rather than open-ground hopping", "a poor jumper", "rarely ... hopping frogs". */
const DENIED_BEFORE = /\b(?:rather than|instead of|poor|rarely|seldom|not|never|cannot|unable to)\s*(?:[\w-]+\s+){0,3}$/i;

/**
 * PC-FEEL (coordinator 70, 2026-12-04: "family priors with a cited source ... marked as a family prior and not quoted
 * from the species' own text"): a move a whole family (or order) makes, each with one source and its exact words. Used
 * only where the species' own text says nothing of it; its own text saying otherwise wins.
 */
export type Prior = {rule: string};
const prior = (taxon: string, what: string, source: string, quote: string): Prior => ({rule: `family prior, ${taxon}: ${what} (${source}: "${quote}")`});
const CAELIFERA = /^(Acrididae|Pyrgomorphidae|Romaleidae|Pamphagidae|Tetrigidae|Tridactylidae|Eumastacidae|Proscopiidae|Pneumoridae|Ommexechidae|Thericleidae|Lentulidae|Lathiceridae|Charilaidae|Dericorythidae|Pamphagodidae|Episactidae|Morabidae|Tristiridae|Xyronotidae|Cylindrachetidae|Ripipterygidae|Chorotypidae|Tanaoceridae|Trigonopterygidae|Mastacideidae|Euschmidtiidae|Thericleidae)$/;
const HOP_PRIORS: Array<[(row: TextRow) => boolean, Prior]> = [
    [(r) => CAELIFERA.test(r.family_name ?? ""), prior("Caelifera (grasshoppers, locusts)", "jumps", "https://en.wikipedia.org/wiki/Grasshopper", "Grasshoppers are typically ground-dwelling insects with powerful hind legs which allow them to escape from threats by leaping vigorously.")],
    [(r) => r.family_name === "Gryllidae", prior("Gryllidae (crickets)", "jumps", "https://en.wikipedia.org/wiki/Cricket_(insect)", "The femora (third segments) of the back pair of legs are greatly enlarged for jumping.")],
    [(r) => r.family_name === "Leporidae", prior("Leporidae (rabbits, hares)", "bounds and hops", "https://en.wikipedia.org/wiki/Leporidae", "Over the course of their evolution, this group has become increasingly adapted to lives of fast running and leaping.")],
    [(r) => r.family_name === "Dipodidae", prior("Dipodidae (jerboas)", "hops", "https://en.wikipedia.org/wiki/Jerboa", "Jerboas move around in a similar manner to kangaroos, which is by hopping, or saltation.")],
    [(r) => r.family_name === "Macropodidae", prior("Macropodidae (kangaroos, wallabies)", "hops", "https://en.wikipedia.org/wiki/Macropodidae", "The greatly elongated feet provide enormous leverage for the strong legs, but the famous kangaroo hop has more: kangaroos and wallabies have a unique ability to store elastic strain energy in their tendons.")],
    [(r) => r.family_name === "Salticidae", prior("Salticidae (jumping spiders)", "jumps", "https://en.wikipedia.org/wiki/Jumping_spider", "Although they normally move unobtrusively and fairly slowly, most species are capable of very agile jumps, notably when hunting, but sometimes in response to sudden threats or crossing long gaps.")],
    [(r) => r.order_name === "Siphonaptera", prior("order Siphonaptera (fleas)", "jumps", "https://en.wikipedia.org/wiki/Flea", "They lack wings; their hind legs are extremely well adapted for jumping.")],
    [(r) => r.family_name === "Cercopidae", prior("Cercopidae (froghoppers)", "jumps", "https://en.wikipedia.org/wiki/Cercopoidea", "Adult froghoppers jump from plant to plant; some species can jump up to 70 cm (28 in) vertically: a more impressive performance relative to body weight than fleas.")]
];
/** The Ark's rhinoceros beetles (Dynastinae, by their catalogue names: Dynastes hercules, Chalcosoma atlas, Megasoma elephas, Oryctes). */
const DYNASTINAE: ReadonlySet<string> = new Set(["hercules-beetle", "atlas-beetle", "elephant-beetle", "european-rhinoceros-beetle", "asiatic-rhinoceros-beetle"]);
const FLY_PRIORS: Array<[(row: TextRow) => boolean, Prior]> = [
    [(r) => r.family_name === "Buprestidae", prior("Buprestidae (jewel beetles)", "flies", "https://uwm.edu/field-station/bug-of-the-week/lined-buprestid-beetle/", "The adults of many species are day-flying (they’re strong flyers) and feed on nectar, pollen, or vegetation.")],
    // (ANIMATIONS, owner 12-05: "The ladybird should be able to fly": the flying beetles, each with one source's exact words. Where
    // no source was found to quote (the leaf chafers, Rutelinae: the green chafer Anomala cupripes and the Japanese beetle
    // Popillia japonica; Wikipedia's pages for them say nothing of flight), the kind is left without, never guessed.)
    [(r) => r.family_name === "Coccinellidae", prior("Coccinellidae (ladybirds)", "flies", "https://en.wikipedia.org/wiki/Coccinellidae", "Coccinellids mostly fly during the day.")],
    [(r) => r.family_name === "Lampyridae", prior("Lampyridae (fireflies)", "flies (the males)", "https://en.wikipedia.org/wiki/Firefly", "the unique courtship flash patterns emitted by flying males in search of females.")],
    [(r) => r.family_name === "Lucanidae", prior("Lucanidae (stag beetles)", "flies", "https://en.wikipedia.org/wiki/Stag_beetle", "typically feeling the need to fly from one location to another.")],
    [(r) => r.family_name === "Scarabaeidae" && DYNASTINAE.has(r.slug ?? ""), prior("Dynastinae (rhinoceros beetles: Dynastes, Chalcosoma, Megasoma, Oryctes)", "flies", "https://en.wikipedia.org/wiki/Dynastinae", "allowing the rhinoceros beetle to fly, although not very efficiently owing to its large size.")],
    [(r) => r.family_name === "Scarabaeidae" && r.slug === "rainbow-scarab", prior("Phanaeus (rainbow scarabs)", "flies", "https://en.wikipedia.org/wiki/Phanaeus_(beetle)", "They are excellent diggers and good fliers.")],
    [(r) => r.family_name === "Cerambycidae" && r.slug === "harlequin-beetle", prior("Acrocinus longimanus (harlequin beetle)", "flies", "https://en.wikipedia.org/wiki/Harlequin_beetle", "Harlequin beetles mainly fly during the night")]
];

/** Its own words for a hop, else its family's prior, or null (also where its own words say it does not). */
export function hopOf(row: TextRow): {field: TextField; phrase: string; match: string} | Prior | null {
    if (find(row, ALL, HOP_NEVER)) return null;
    const own = find(row, BEHAVIOUR_TEXT, HOP, (before) => NOT_A_HOP_BEFORE.test(before) || POWER_NAME_BEFORE.test(before), (after) => NOT_A_HOP_AFTER.test(after));
    if (own) return own;
    if (find(row, ALL, HOP, (before) => !DENIED_BEFORE.test(before))) return null;
    return HOP_PRIORS.find(([of]) => of(row))?.[1] ?? null;
}

/**
 * PC-FEEL: an insect that flies, by its own words (a beetle's flight, a cricket taking wing). The body plan "insect"
 * (the walkers: beetles, bugs, crickets, cockroaches, ants) gave no flight at all: a jewel beetle, which flies between
 * its host trees, could not.
 */
export const INSECT_FLY = /\b(fl(?:y|ies|ying|ew|own)|flights?|takes? (?:to )?(?:the )?wing|on the wing|airborne|in the air)\b/i;
/** Its text says it cannot (no wings, or wings that do not work). */
export const INSECT_FLIGHTLESS = /\b(flightless|wingless|cannot fly|can't fly|unable to fly|does not fly|do not fly|never fl(?:y|ies)|wings? (?:are )?(?:fused|reduced|vestigial|absent)|lacks? (?:functional )?wings|no (?:functional )?wings)\b/i;
/** "Fly" as a noun before it: what it eats, a fly it looks like, a fly's name. */
const NOT_ITS_FLIGHT = /\b(eat|eats|eating|catch|catches|catching|hunt|hunts|hunting|prey|preys|feeds?|like|as|a|an|the|by|for|of|spanish|sausage|pollinators|fruit|house|crane|horse|deer|sand|black|bot|blow|flesh|dragon|damsel|butter|fire|may|stone|caddis|saw|scorpion|robber|hover|bee|tsetse|warble)\s*(?:\w+\s+)?$/i;
const NOT_ITS_FLIGHT_AFTER = /^\s*(larvae|maggots|eggs|paper|trap|swatter)/i;

/**
 * Ants and termites: the Ark's is a worker, and only the winged queens and males fly (their nuptial flights), so their
 * text's flights are not its own.
 */
const WORKER_CASTE = /^(Formicidae|Termitidae|Rhinotermitidae|Kalotermitidae|Mastotermitidae|Hodotermitidae|Archotermopsidae|Stolotermitidae|Serritermitidae)$/;

/** Its own words for its flight, else its family's prior; null when its text says it cannot fly, and for a worker ant or termite. */
export function insectFlyOf(row: TextRow): {field: TextField; phrase: string; match: string} | Prior | null {
    if (find(row, ALL, INSECT_FLIGHTLESS)) return null;
    if (WORKER_CASTE.test(row.family_name ?? "")) return null;
    const own = find(row, BEHAVIOUR_TEXT, INSECT_FLY, (before) => NOT_ITS_FLIGHT.test(before), (after) => NOT_ITS_FLIGHT_AFTER.test(after));
    return own ?? FLY_PRIORS.find(([of]) => of(row))?.[1] ?? null;
}
