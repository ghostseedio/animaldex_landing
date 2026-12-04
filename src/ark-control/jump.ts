/**
 * A species' jump under control: a ballistic arc (up, forward, down), the same numbers on the server (the validator's
 * bounds) and the page (the mover's arc). Pure, from data in the repo only.
 *
 * Who jumps, from the data first:
 *  - a leaper: its hunt act is a pounce, a leap or a jump (`hunt-acts.json`, from `scripts/ark-hunt-acts.mts`), or one
 *    of its signature recipes has a `leap` block (`recipes.json` + `recipe-templates.ts`: the fox's and the cats'
 *    mousing pounce, the jumping spider's);
 *  - an amphibian by its land gait (`locomotion/land-gaits.json`: leap, hop; crawl: none);
 *  - a hopper by its behaviour profile's move (`behaviours.json`: move or moves "hop", from its own text or its
 *    family's cited prior: a grasshopper, a cricket, a flea, a froghopper as well as a hare or a kangaroo);
 *  - the rest by body class (`map/body.json`) and size. The data carries no jump distances, so the sizes are a
 *    conservative body-plan rule (the table below, in body lengths D, running values, each capped).
 *
 * | kind                      | length   | height  | caps (L, H) | basis                                                    |
 * |---------------------------|----------|---------|-------------|----------------------------------------------------------|
 * | mammal leaper             | 4 D      | 1.5 D   | 8 m, 2.5 m  | a cat leaps ~4–5 body lengths, a fox's mousing pounce ~1 m up |
 * | invertebrate leaper       | 10 D     | 4 D     | 0.6, 0.25 m | jumping spiders reach tens of body lengths (held low)    |
 * | invertebrate hopper       | 20 D     | 5 D     | 1 m, 0.25 m | a locust jumps about a metre, 20 body lengths (Wikipedia, Grasshopper) |
 * | amphibian, gait leap      | 8 D      | 3 D     | 2 m, 0.8 m  | true and tree frogs jump 10–20 body lengths              |
 * | amphibian, gait hop       | 3 D      | 1 D     | 0.6, 0.25 m | toads: short hops                                        |
 * | mammal hopper             | 4 D      | 1.5 D   | 9 m, 3 m    | hares and kangaroos bound several body lengths           |
 * | bird (on foot)            | 0.8 D    | 0.4 D   | 0.6, 0.3 m  | a hop; it flies for anything more                        |
 * | lizard                    | 1.5 D    | 0.4 D   | 1 m, 0.3 m  | a short scramble-jump                                    |
 * | other mammal              | 2 D      | 0.6 D   | 3 m, 1.2 m  | any quadruped can hop a log (measured deer: `JUMP_RECORDS`) |
 * | none                      |          |         |             | D ≥ 3 m mammals (elephants, hippos, rhinos, giraffes can't jump), sessile kinds, fish, snakes, turtles, crocodiles, bats on foot, invertebrates that aren't leapers (snails, worms) |
 *
 * Measured jumps (`JUMP_RECORDS`, PC-FEEL item 6, 2026-12-03) replace the rule for the kinds there is real data for, each
 * cited there: the deer from the exclusion-fence heights that stop them, the impala, the domestic cat and the kangaroos.
 * Where only the height is known, the length is 3 × the height: a ballistic arc's range is 4H / tan(launch angle), and
 * a fence-jumping deer leaves the ground steeply (~53°), not at 45°. Macropods (kangaroos, wallabies, wallaroos,
 * pademelons) hop: the hopper rule, whatever their behaviour profile says (the eastern grey kangaroo had no jump at all).
 *
 * Standing still it reaches `STANDING` of each; a run-up adds the rest by its speed over its run.
 * The cooldown and the stamina cost are the meters' (`meters.ts` LEAP_COOLDOWN_S, DRAIN_PER_S.leap).
 */

import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import huntActs from "@/ark-scene/hunt-acts.json";
import recipeTable from "@/ark-scene/recipes.json";
import landGaits from "@/ark-scene/locomotion/land-gaits.json";
import {TEMPLATES} from "@/ark-scene/recipe-templates";
import {bodyClassOf, type Abilities} from "@/ark-control/species";

export const GRAVITY = 9.81;
/** Standing, it reaches this share of its running length and height. */
export const STANDING = {length: 0.6, height: 0.75} as const;
/** Mammals this long (m) or longer don't jump. */
export const NO_JUMP_FROM_D = 3;

export type JumpKind = "leaper" | "amphibian_leap" | "amphibian_hop" | "hopper" | "invertebrate_hop" | "bird" | "lizard" | "mammal";
export type Jump = {kind: JumpKind; /** Running length (m). */ length: number; /** Running height (m). */ height: number};

const RULES: Record<JumpKind, {l: number; h: number; maxL: number; maxH: number}> = {
    leaper: {l: 4, h: 1.5, maxL: 8, maxH: 2.5},
    amphibian_leap: {l: 8, h: 3, maxL: 2, maxH: 0.8},
    amphibian_hop: {l: 3, h: 1, maxL: 0.6, maxH: 0.25},
    hopper: {l: 4, h: 1.5, maxL: 9, maxH: 3},
    // (PC-FEEL item 5: "A large grasshopper, such as a locust, can jump about a metre (20 body lengths) without using its
    // wings", en.wikipedia.org/wiki/Grasshopper; a 45° arc of 20 lengths tops out at a quarter of them, 5.)
    invertebrate_hop: {l: 20, h: 5, maxL: 1, maxH: 0.25},
    bird: {l: 0.8, h: 0.4, maxL: 0.6, maxH: 0.3},
    lizard: {l: 1.5, h: 0.4, maxL: 1, maxH: 0.3},
    mammal: {l: 2, h: 0.6, maxL: 3, maxH: 1.2}
};
const SMALL_LEAPER = {l: 10, h: 4, maxL: 0.6, maxH: 0.25};

/**
 * Measured running jumps (m), by slug: height first, length where measured (else 3 × height, above). Each figure's
 * source in its row. A fence that stops a kind is a little over what it clears, so its height is the bound here.
 */
export const JUMP_RECORDS: Readonly<Record<string, {height: number; length?: number; source: string}>> = {
    // Forestry Commission, deer fencing (Countryside Stewardship FG9 / woodland capital grants FG9): minimum fence 1.5 m for
    // roe, 1.8 m for red, sika and fallow (https://www.gov.uk/countryside-stewardship-grants/deer-fencing-fg9).
    "roe-deer": {height: 1.5, source: "FC deer fencing FG9: roe 1.5 m"},
    "red-deer": {height: 1.8, source: "FC deer fencing FG9: red 1.8 m"},
    "sika-deer": {height: 1.8, source: "FC deer fencing FG9: sika 1.8 m"},
    "fallow-deer": {height: 1.8, source: "FC deer fencing FG9: fallow 1.8 m"},
    // VerCauteren et al. 2010, Assessment of abilities of white-tailed deer to jump fences, J. Wildl. Manage. 74(6):
    // a 2.4 m fence stopped every test deer (doi 10.2193/2008-463).
    "white-tailed-deer": {height: 2.3, source: "VerCauteren et al. 2010: 2.4 m fence stopped all"},
    // San Diego Zoo Wildlife Alliance, "Unbe-leap-able wildlife": an impala leaps up to 3 m high and 10 m forward.
    "impala": {height: 3, length: 10, source: "SDZWA: impala 3 m high, 10 m long"},
    // Domestic cats jump about 5-6 times their body length, ~1.5 m up for a 0.3 m-bodied cat (Chewy, "How high can cats jump").
    "domestic-cat": {height: 1.5, length: 3, source: "cats ~5-6 body lengths up (Chewy)"},
    // WWF, red kangaroo: 9 m in one bound; Guinness World Records: a red kangaroo cleared a 3.1 m stack of timber.
    "red-kangaroo": {height: 3, length: 9, source: "WWF 9 m bound; Guinness 3.1 m"},
    // Guinness World Records, highest jump by a kangaroo: a captive eastern grey cleared a 2.44 m fence.
    "eastern-grey-kangaroo": {height: 2.4, source: "Guinness: eastern grey over a 2.44 m fence"},
    // Flea, en.wikipedia.org/wiki/Flea: "a flea can jump vertically up to 18 centimetres (7 inches) and horizontally up to
    // 33 cm (13 in)".
    "cat-flea": {height: 0.18, length: 0.33, source: "Wikipedia, Flea: 18 cm up, 33 cm along"},
    // PC-FEEL steering item 5 (owner: "an ostrich steps or bounds over low logs"): a running ostrich's stride is 3-5 m
    // (en.wikipedia.org/wiki/Common_ostrich); no measured jump height was found, so the height is an estimate, half its
    // ~1.2 m leg: it strides over a low log, it does not leap a fence. The bird hop rule (0.3 m) never cleared a log.
    "ostrich": {height: 0.6, length: 3, source: "Wikipedia, Common ostrich: stride 3-5 m; height est. half its leg"},
    // AKC Agility regulations: a dog jumps the bar for its height at the withers, the top class 24 in (0.61 m) for dogs over
    // 22 in (owner: "a wolf or dog clears about its shoulder height"); the generic dog, the top class's bar.
    "domestic-dog": {height: 0.61, source: "AKC Agility: jump height by withers, top class 24 in"},
    // Lane SURFACES, resume14 item 2.6 (goats ledge to ledge): "Mountain goats are powerful but nimble and can jump nearly
    // 12 feet in a single bound" (National Geographic, Mountain goat): a bound's length, 3.5 m; its height by the steep
    // arc's rule above, a third of it.
    "mountain-goat": {height: 3.5 / 3, length: 3.5, source: "National Geographic: nearly 12 ft in a single bound"},
    // Southern cassowary, en.wikipedia.org/wiki/Southern_cassowary: "capable of jumping up to 1.5 m".
    "southern-cassowary": {height: 1.5, source: "Wikipedia, Southern cassowary: jumps up to 1.5 m"}
};
/** Macropods hop (Australian Museum: kangaroos and wallabies move by bounding on the hind legs). */
const MACROPOD = /(^|-)(kangaroo|wallaby|wallaroo|pademelon|quokka|tree-kangaroo)$/;

const HUNT = (huntActs as {species: Record<string, string>}).species;
const RECIPES = (recipeTable as {species: Record<string, string>}).species;
const GAITS = (landGaits as {species: Record<string, string>}).species;

/** Its signature recipes' ids (`recipes.json`: "id.weight" or "id~variant.weight", comma separated, first field). */
export function recipeIdsOf(slug: string): Array<{id: string; weight: number}> {
    const row = RECIPES[slug];
    if (!row) return [];
    return row
        .split("|")[0]
        .split(",")
        .filter(Boolean)
        .map((part) => {
            const [name, weight] = part.split(".");
            return {id: name.split("~")[0], weight: Number(weight) || 1};
        });
}

function leaps(slug: string): boolean {
    const act = HUNT[slug];
    if (act === "pounce" || act === "leap" || act === "jump") return true;
    return recipeIdsOf(slug).some(({id}) => TEMPLATES[id]?.steps.some((step) => step.b === "leap"));
}

const cache = new Map<string, Jump | null>();

/** Its jump, or null when its kind can't jump. */
export function jumpOf(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land">): Jump | null {
    const hit = cache.get(a.slug);
    if (hit !== undefined) return hit;
    const out = jumpFor(a);
    cache.set(a.slug, out);
    return out;
}

function jumpFor(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land">): Jump | null {
    if (a.sessile || a.gills || !a.land) return null;
    const rule = ruleJump(a);
    const record = JUMP_RECORDS[a.slug];
    if (!record) return rule;
    return {kind: rule?.kind ?? (MACROPOD.test(a.slug) ? "hopper" : "mammal"), height: record.height, length: record.length ?? record.height * 3};
}

function ruleJump(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land">): Jump | null {
    const body = bodyClassOf(a.slug);
    const profile = behaviourProfile(a.slug);
    const hops = profile.move === "hop" || profile.moves.includes("hop");
    const sized = (kind: JumpKind, rule = RULES[kind]): Jump => ({kind, length: Math.min(rule.l * a.D, rule.maxL), height: Math.min(rule.h * a.D, rule.maxH)});
    if (body === "a") {
        const gait = GAITS[a.slug];
        return gait === "leap" ? sized("amphibian_leap") : gait === "hop" ? sized("amphibian_hop") : null;
    }
    if (body === "i") return leaps(a.slug) ? sized("leaper", SMALL_LEAPER) : hops ? sized("invertebrate_hop") : null;
    if (body === "f" || body === "t") return null;
    if (body === "r") {
        if (profile.move === "slither" || profile.water === "turtle" || profile.water === "croc" || profile.water === "snake") return null;
        // (Tortoises and land turtles can't jump: a heavy shell on short columnar legs, en.wikipedia.org/wiki/Tortoise;
        // their water is none, so the turtle line above missed them. PC-FEEL steering item 5: "a tortoise can't".)
        if (/(^|-)(tortoise|turtle|terrapin)(-|$)/.test(a.slug)) return null;
        return sized("lizard");
    }
    if (body === "b") return sized("bird");
    if (body === "m" || body === "?") {
        if (a.D >= NO_JUMP_FROM_D) return null;
        if (leaps(a.slug)) return sized("leaper");
        if (hops || MACROPOD.test(a.slug)) return sized("hopper");
        return body === "m" ? sized("mammal") : null;
    }
    return null;
}

/** The arc from its speed now: its height, length, take-off climb (m/s), forward speed (m/s) and time in the air (s). */
export function jumpArc(j: Jump, speed: number, run: number): {height: number; length: number; vy: number; vh: number; time: number} {
    // (Its full running jump from its run, or from the arc's own forward speed where its run is faster: a dog galloping at
    // 9.4 m/s (the gallop covers, lane SURFACES 12-05) needs no more than its 1.83 m jump's own 2.6 m/s to make it.)
    const own = j.length / ((2 * Math.sqrt(2 * GRAVITY * j.height)) / GRAVITY);
    const k = Math.min(Math.max(speed / Math.max(Math.min(run, own), 0.1), 0), 1);
    const height = j.height * (STANDING.height + (1 - STANDING.height) * k);
    const length = j.length * (STANDING.length + (1 - STANDING.length) * k);
    const vy = Math.sqrt(2 * GRAVITY * height);
    const time = (2 * vy) / GRAVITY;
    return {height, length, vy, vh: length / time, time};
}

/** The most any of its arcs may do (the validator's bounds). */
export function jumpBounds(j: Jump): {height: number; vh: number; time: number} {
    const full = jumpArc(j, 1, 1);
    const standing = jumpArc(j, 0, 1);
    return {height: full.height, vh: Math.max(full.vh, standing.vh), time: full.time};
}

/**
 * Out of the water in a leap (lane SURFACES water, coordinator 70 for the owner, 2026-12-03: "a penguin hopping out onto
 * a floe or rock"): how high above the water's surface (m) a swimmer or a paddler gets out onto a bank, a rock or an ice
 * edge in one leap. A penguin launches from its swimming speed; the measured figures, each cited:
 *  - Adélie: "momentum can carry Adelie penguins up to two or three metres out of the water" (International Antarctic
 *    Centre, "Depth charge: how penguins fly", https://www.iceberg.co.nz/depth-charge-how-penguins-fly/; SeaWorld
 *    "Penguin adaptations": up to 3 m onto a floe). The lower figure: 2 m.
 *  - Emperor: about 45 cm (the same International Antarctic Centre page; heavy, it barely clears an ice edge).
 *  - Rockhoppers: leap up to 1.5 m out of the water onto rocky shores (ASOC, "Rockhopper penguins",
 *    https://www.asoc.org/learn/rockhopper-penguins/).
 *  - Any other penguin (a gentoo, a king, a chinstrap, an African, a Humboldt, a little penguin): no measured figure was
 *    found (searched again 2026-12-03: one blog's 2-3 m for a gentoo, unsourced); the least measured, the emperor's 45 cm.
 * Anyone else that swims or paddles and jumps on land scrambles out from the water as its standing jump, hauling its
 * forequarters onto a ledge no higher than its own height (an estimate; half its height, the rule a body steps onto a rock
 * by, kept a small-clawed otter, 23 cm tall, in a zoo pool under a rim 15 cm over the water: coordinator 70, 2026-12-03,
 * "every pool kind must be able to get out"). Seals and sea lions too, the leopard seal and the Weddell seal (no jump of
 * their own) by the same rule: no haul-out height is measured for any seal or sea lion, an estimate.
 * Null: it gets out only where the bank is a walk.
 */
export const EXIT_LEAPS: Readonly<Record<string, {height: number; source: string}>> = {
    "adelie-penguin": {height: 2, source: "International Antarctic Centre: 2-3 m out of the water (SeaWorld: up to 3 m)"},
    "emperor-penguin": {height: 0.45, source: "International Antarctic Centre: about 45 cm"},
    "southern-rockhopper-penguin": {height: 1.5, source: "ASOC: up to 1.5 m onto rocky shores"},
    "northern-rockhopper-penguin": {height: 1.5, source: "ASOC: up to 1.5 m onto rocky shores"}
};
const PENGUIN = /(^|-)penguin($|-)/;
/** The most a scrambler gets out of the water by, over the surface: its own height (an estimate, above). */
const EXIT_BODY = 1;
/** The seals, the sea lions, the fur seals and the walrus (by name). */
const PINNIPED = /(^|-)(seal|sea-lion|walrus)($|-)/;
const exitCache = new Map<string, Jump | null>();

export function exitJumpOf(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land" | "canSwim" | "paddles" | "height">): Jump | null {
    const hit = exitCache.get(a.slug);
    if (hit !== undefined) return hit;
    let out: Jump | null = null;
    if (!a.sessile && !a.gills && a.land && (a.canSwim || a.paddles)) {
        const record = EXIT_LEAPS[a.slug] ?? (PENGUIN.test(a.slug) ? EXIT_LEAPS["emperor-penguin"] : null);
        if (record) out = {kind: "bird", height: record.height, length: Math.max(1.5 * record.height, 0.6)};
        else {
            const j = jumpOf(a);
            if (j) {
                // (A paddling bird, a duck, a goose, a swan: flaps and scrambles out up to its own height, whatever its
                // standing hop; an estimate, as the others'. Coordinator 70, 2026-12-03: "real ducks also scramble out
                // over a 15 cm lip".)
                const height = j.kind === "bird" ? EXIT_BODY * a.height : Math.min(j.height * STANDING.height, EXIT_BODY * a.height);
                out = {kind: j.kind, height, length: Math.max(Math.min(j.length * STANDING.length, 4 * height), 2 * height)};
            } else if (PINNIPED.test(a.slug)) {
                // (A seal with no jump of its own (a leopard seal's, a Weddell seal's): the other seals' rule, up to its
                // height, the most of their length (their standing jump's 3 m × 0.6). An estimate, as theirs: no
                // haul-out height is measured for any seal or sea lion (lane SURFACES search, 2026-12-03).)
                const height = EXIT_BODY * a.height;
                out = {kind: "mammal", height, length: Math.max(Math.min(3 * STANDING.length, 4 * height), 2 * height)};
            }
        }
    }
    exitCache.set(a.slug, out);
    return out;
}

/**
 * PC-FEEL item 5 (coordinator 70, 2026-12-04: "the Hop act, plus beetle flight on Space"): Space (the touch Fly or Jump
 * button, a pad's A) on land, by its kind's data: one that flies takes off (a bird, a beetle whose text says it flies);
 * one that does not, but jumps (a hare, a grasshopper, a flea, a jumping spider), jumps. Anything else: as it was.
 */
export function landSpace<I extends {takeoff: boolean; jump?: boolean; vertical: number}>(a: Pick<Abilities, "slug" | "D" | "sessile" | "gills" | "land" | "canFly">, mode: string, input: I): I {
    if (!input.takeoff || mode !== "ground" || a.canFly || !jumpOf(a)) return input;
    return {...input, takeoff: false, jump: true, vertical: 0};
}
