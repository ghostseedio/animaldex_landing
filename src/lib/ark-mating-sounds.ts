/**
 * MATING ACTS, the sound side (coordinator 70, 12-05; ANIMATIONS builds the acts' poses): which kinds are heard while
 * they mate, who calls, and in which part of the act. Real calls only, from the kind's own bank (`animal-chat-sounds`,
 * CC0 / CC BY / CC BY-SA, credited in its manifest); quiet where no vocalisation is documented or no bank is on the
 * Ark. Nothing synthesised. Pure: the scene asks with the kind and the act's phases and plays what comes back through
 * the call player (`ark-audio.ts`), as the context calls are played.
 *
 * The banks are UNTYPED (no clip says "copulation call"): the kind's own calls are played by shape, so a documented
 * copulation vocalisation sounds as the nearest of that kind's calls, not as a recording of that act. Where none fits
 * (a tortoise has no bank; a frog's bank is its advertisement call, not its release call) it is quiet: the gaps are
 * listed in the lane's report and `docs/ark/calls-missing-recordings.md`.
 *
 * Documented vocalisations, by family (the act's part; who):
 * - frogs and toads: the male's advertisement call draws the female (`approach`; male). Wells 2007, The Ecology and
 *   Behavior of Amphibians (U. Chicago Press), ch. 7. A clasped male's release call is not in the banks.
 * - domestic and small wild cats: the female's copulation cry as the male withdraws, and her turn on him (`after`;
 *   female); the male's calls on approach. Michael 1961, Behaviour 18:1-24 (the domestic cat, laboratory).
 * - primates: the female's copulation calls (macaques, baboons, many others: `act`; female). Pradhan, Engelhardt,
 *   van Schaik & Maestripieri 2006, Behav. Ecol. Sociobiol. 59:333-343 (a review across species).
 * - deer in the rut: the stag's roar or the buck's groan as he courts (`approach`; male). Clutton-Brock & Albon 1979,
 *   Behaviour 69:145-170 (red deer).
 * - elephants: rumbles round a mating, the female's after it and her family's chorus (`after`; female). Poole, Payne,
 *   Langbauer & Moss 1988, Behav. Ecol. Sociobiol. 22:385-392 (African elephants; the Asian bank plays by shape).
 * - crocodilians: the male's bellow in courtship (`approach`; male). Vliet 1989, Am. Zool. 29:1019-1031 (the American
 *   alligator).
 * - fowl (ducks, geese, swans, the junglefowl's kin, peafowl, turkeys): the male's courtship calls and displays
 *   (`approach`; male); the cloacal contact itself is quiet.
 * - singing insects (crickets, katydids, cicadas): the male's song draws the female (`approach`; male).
 * - other birds with a courtship use cited (`call-repertoire.json` letter m): the male's song (`approach`; male).
 * Quiet: fish, snakes and lizards (but geckos), salamanders and newts, other invertebrates; any kind with no own bank.
 */

export type MatingSoundFamily = "frog_toad" | "small_cat" | "primate" | "deer" | "elephant" | "crocodilian" | "fowl" | "singing_insect" | "gecko" | "bird" | "quiet";
/** The act's parts the sound hangs on (ANIMATIONS' phases map onto these). */
export type MatingPart = "approach" | "act" | "after";
export type MatingSoundRule = {family: MatingSoundFamily; part: MatingPart; who: "male" | "female"} | null;

/** The map's body classes (`map/body.json`): b bird, t bat, m mammal, r reptile, a amphibian, f fish, i invertebrate. */
type Body = "b" | "t" | "m" | "r" | "a" | "f" | "i" | null;

const word = (pattern: string) => new RegExp(`(^|-)(${pattern})(-|$)`);
const FROG = word("frog|toad|bullfrog|treefrog");
const CAT = word("cat|lynx|ocelot|serval|caracal|margay|bobcat|wildcat");
const PRIMATE = word("macaque|baboon|monkey|chimpanzee|gorilla|orangutan|gibbon|lemur|capuchin|tamarin|marmoset|mandrill|langur|colobus|bonobo");
const DEER = word("deer|elk|moose|reindeer|caribou|muntjac|chital|sambar|wapiti");
const ELEPHANT = word("elephant");
const CROC = word("crocodile|alligator|caiman|gharial");
const FOWL = word("duck|goose|swan|teal|mallard|wigeon|shelduck|chicken|hen|rooster|junglefowl|pheasant|peafowl|grouse|quail|turkey");
const SINGER = word("cricket|katydid|cicada|bush-cricket");
const GECKO = word("gecko");

/** The kind's mating-sound family by its model's slug and its body class (pure). */
export function matingSoundFamily(slug: string, body: Body, courtshipCited = false): MatingSoundFamily {
    if (body === "a") return FROG.test(slug) ? "frog_toad" : "quiet";
    if (body === "m") {
        if (CAT.test(slug)) return "small_cat";
        if (PRIMATE.test(slug)) return "primate";
        if (DEER.test(slug)) return "deer";
        if (ELEPHANT.test(slug)) return "elephant";
        return "quiet";
    }
    if (body === "r") return CROC.test(slug) ? "crocodilian" : GECKO.test(slug) ? "gecko" : "quiet";
    if (body === "b") return FOWL.test(slug) ? "fowl" : courtshipCited ? "bird" : "quiet";
    if (body === "i") return SINGER.test(slug) ? "singing_insect" : "quiet";
    return "quiet";
}

const RULES: Record<MatingSoundFamily, MatingSoundRule> = {
    frog_toad: {family: "frog_toad", part: "approach", who: "male"},
    small_cat: {family: "small_cat", part: "after", who: "female"},
    primate: {family: "primate", part: "act", who: "female"},
    deer: {family: "deer", part: "approach", who: "male"},
    elephant: {family: "elephant", part: "after", who: "female"},
    crocodilian: {family: "crocodilian", part: "approach", who: "male"},
    fowl: {family: "fowl", part: "approach", who: "male"},
    singing_insect: {family: "singing_insect", part: "approach", who: "male"},
    // (A tokay's and a house gecko's calls are their courtship and contact calls; the male's.)
    gecko: {family: "gecko", part: "approach", who: "male"},
    bird: {family: "bird", part: "approach", who: "male"},
    quiet: null
};

/** Who calls, and when, for a kind (null: quiet). `ownBank`: the kind has its own bank on the Ark (not a habitat's, not held). */
export function matingSoundRule(slug: string, body: Body, ownBank: boolean, courtshipCited = false): MatingSoundRule {
    if (!ownBank) return null;
    return RULES[matingSoundFamily(slug, body, courtshipCited)];
}

/**
 * The calls for one act (pure): the act's parts as [start, end] seconds from its start, the rule, and a seed (the act's
 * key). `approach` calls come at the courtship cadence (a bout every ~10 s, the context calls' `courtship` gap, first
 * within 1-3 s); `act` once or twice in it; `after` once at its start.
 */
export function matingCalls(parts: Partial<Record<MatingPart, readonly [number, number]>>, rule: MatingSoundRule, seed: number): Array<{at: number; who: "male" | "female"}> {
    if (!rule) return [];
    const span = parts[rule.part];
    if (!span || !(span[1] > span[0])) return [];
    const jitter = (n: number) => {
        const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
        return x - Math.floor(x);
    };
    const [from, to] = span;
    const out: Array<{at: number; who: "male" | "female"}> = [];
    if (rule.part === "after") out.push({at: from + 0.2 + jitter(0) * 0.6, who: rule.who});
    else if (rule.part === "act") {
        out.push({at: from + (to - from) * (0.3 + jitter(1) * 0.3), who: rule.who});
        if (to - from > 8) out.push({at: from + (to - from) * (0.75 + jitter(2) * 0.15), who: rule.who});
    } else for (let t = from + 1 + jitter(3) * 2, n = 0; t < to - 0.5; t += 10 + jitter(4 + n) * 6, n++) out.push({at: t, who: rule.who});
    return out;
}
