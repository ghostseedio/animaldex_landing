/**
 * EATING (owner 12-05, lane RIG-FIX, audit gap C: "do all animals show their realistic eating behaviours?"): the jaw
 * chews. Until now the schedule's `chew` beat played the rig's head-down `graze` clip and nothing moved at the mouth;
 * a resting ruminant lay still.
 *
 * Real chewing, by kind (the jaw's own stroke, not the head's):
 *  - ruminants and camelids grind side to side, the lower jaw swinging across under the upper (anisognathy). While
 *    eating, about 1.2-1.4 chews a second; chewing the cud, about 1 a second, each regurgitated bolus 40-60 chews, a few
 *    seconds' pause between boluses to swallow and bring the next one up, and rumination takes several hours a day,
 *    mostly lying down (Beauchemin 1991, J. Dairy Sci. 74:3140; Welch 1982, J. Anim. Sci. 54:885);
 *  - horses, donkeys, tapirs and rhinos chew in a wide lateral ellipse at about 1-1.3 a second (Bonin et al. 2007,
 *    Equine Vet. J. 39:258);
 *  - rodents and lagomorphs chew fast and mostly up and down, 2-5 a second (a rabbit about 2-3: Morimoto et al. 1985,
 *    J. Dent. Res. 64:1084);
 *  - carnivores and the rest shear up and down, about 2 a second.
 *
 * Drawn in the shader (`animal-material.ts` JAW_VERTEX), on the model's mesh before its skin: the lower jaw (below the
 * line from the jaw joint under the eye to the mouth's corner: the eyes from `animal-look.json`, the mouth from the
 * talking model's own data, `mouths.json`) turns down about the joint and swings sideways by its style. The per-instance channel is lane L2's body channel `arkLook.w`, which only swimmers and
 * crawlers use (w >= 1); a chew is packed negative: w = -(1 + style + gain * 0.99).
 */

import type {ModelMouth} from "@/ark-scene/meal-mouth";

/**
 * The styles as packed (index); "cud" is a ruminant grinding its cud, slower than at its food; "rasp" a snail's or a
 * slug's radula (EATING gap B, molluscs: its mouth pushes out and back, not a jaw turning).
 */
export const CHEW_STYLES = ["grind", "ellipse", "gnaw", "shear", "cud", "rasp"] as const;
export type ChewStyle = (typeof CHEW_STYLES)[number];

/** Chews a second, by style. The shader keeps the same table (`JAW_VERTEX`). */
export const CHEW_HZ: Record<ChewStyle, number> = {grind: 1.3, ellipse: 1.15, gnaw: 2.6, shear: 2, cud: 1.0, rasp: 0.33};

const RUMINANT = /(^|-)(deer|chital|sambar|elk|wapiti|moose|caribou|reindeer|muntjac|antelope|gazelle|impala|kudu|eland|oryx|wildebeest|gnu|buffalo|bison|cattle|cow|ox|yak|banteng|gaur|zebu|goat|sheep|ibex|markhor|chamois|tahr|giraffe|okapi|camel|alpaca|llama|vicuna|guanaco|pronghorn|duiker|dik-dik|springbok|nilgai|blackbuck|serow|goral|takin|muskox|musk-ox|bongo|nyala|bushbuck|waterbuck|kob|lechwe|reedbuck|hartebeest|topi|addax|saiga|anoa|tamaraw|mouflon|urial|argali|bighorn|bharal|gemsbok|sitatunga|gerenuk|steenbok|klipspringer|aoudad|chevrotain|mouse-deer)(-|$)/;
/**
 * Gastropods rasp with the radula: the odontophore pushed out of the mouth against the food and drawn back, about one
 * rasp every 3 s (the pond snail's feeding rhythm, 15-20 a minute: Benjamin & Elliott 1989, J. Neurophysiol. 61:1),
 * gliding on as they feed.
 */
const GASTROPOD = /(^|-)(snail|grovesnail|tigersnail|slug|periwinkle|whelk|conch|limpet|abalone|nudibranch|sea-hare|cowrie|winkle)(-|$)/;
const EQUID = /(^|-)(horse|donkey|zebra|ass|onager|kiang|tapir|rhinoceros|rhino|pony|mule)(-|$)/;
const GNAWER = /(^|-)(rabbit|hare|cottontail|jackrabbit|squirrel|chipmunk|marmot|groundhog|woodchuck|prairie-dog|rat|mouse|hamster|gerbil|guinea-pig|capybara|coypu|nutria|agouti|paca|porcupine|degu|chinchilla|beaver|vole|lemming|dormouse|pika|cavy|mara|jerboa|gopher|hyrax|wombat|wallaby|kangaroo|quokka|pademelon)(-|$)/;

/**
 * Not a mammal, whatever its name says: by its body plan, or by what its name ends in (the devil's coach-horse is a beetle,
 * the eastern rat snake a snake, the horse-fly, the deer tick, the camel spider, the horse mackerel; the names alone had
 * the beetle chewing like a horse, 12-05).
 */
const NOT_MAMMAL_PLAN = new Set(["bird", "flying_bird", "walking_bird", "reptile", "snake", "turtle", "legless", "frog", "amphibian", "fish", "eel", "ray", "insect", "flying_insect", "arthropod", "arachnid", "jellyfish", "cephalopod_jelly", "cetacean", "invertebrate", "mollusc", "crustacean"]);
const NOT_MAMMAL_END = /-(beetle|fly|flies|tick|mite|snake|viper|python|boa|cobra|lizard|gecko|skink|spider|scorpion|crab|shrimp|lobster|fish|mackerel|shark|ray|eel|bird|moth|butterfly|bug|wasp|bee|ant|killer|mantis|frog|toad|newt|salamander|worm|millipede|centipede|weevil|cricket|hopper|louse|flea)$/;

/** The kind's chewing style, or null for a kind that does not chew (birds, reptiles, fish, insects ...). */
export function chewStyleOf(slug: string, plan: string | null | undefined): Exclude<ChewStyle, "cud"> | null {
    if (GASTROPOD.test(slug)) return "rasp";
    if ((plan && NOT_MAMMAL_PLAN.has(plan)) || NOT_MAMMAL_END.test(slug)) return null;
    if (RUMINANT.test(slug)) return "grind";
    if (EQUID.test(slug)) return "ellipse";
    if (GNAWER.test(slug)) return "gnaw";
    if (plan === "quadruped" || plan === "primate" || plan === "pet") return "shear";
    return null;
}

/** Ruminants (and camelids) chew the cud. */
export function chewsCud(slug: string): boolean {
    return RUMINANT.test(slug) && !NOT_MAMMAL_END.test(slug);
}

/** Rumination's rhythm: in a period of this many seconds it ruminates the first `CUD_ON_S`, then rests still. */
export const CUD_PERIOD_S = 600;
export const CUD_ON_S = 380;
/** One bolus: chewed this long, then a pause to swallow and bring the next one up. */
export const BOLUS_CHEW_S = 50;
export const BOLUS_PAUSE_S = 4;

/** A resting ruminant's cud chewing now (0-1), by the clock (s) and its own seed (0-1): bouts, boluses, pauses. */
export function cudGain(t: number, seed: number): number {
    const inPeriod = (((t + seed * CUD_PERIOD_S) % CUD_PERIOD_S) + CUD_PERIOD_S) % CUD_PERIOD_S;
    if (inPeriod >= CUD_ON_S) return 0;
    const inBolus = inPeriod % (BOLUS_CHEW_S + BOLUS_PAUSE_S);
    if (inBolus >= BOLUS_CHEW_S) return 0;
    // (eased in and out over a second, so the jaw never jumps)
    return Math.min(1, inBolus, BOLUS_CHEW_S - inBolus);
}

/** A snail's feeding bouts: in a period of `RASP_PERIOD_S` it rasps the first `RASP_ON_S`, eased over a second. */
export const RASP_PERIOD_S = 90;
export const RASP_ON_S = 55;

/** A gastropod's rasping now (0-1), by the clock (s) and its own seed (0-1). */
export function raspGain(t: number, seed: number): number {
    const u = (((t + seed * RASP_PERIOD_S) % RASP_PERIOD_S) + RASP_PERIOD_S) % RASP_PERIOD_S;
    return u >= RASP_ON_S ? 0 : Math.min(1, u, RASP_ON_S - u);
}

export type ChewInput = {
    slug: string;
    plan: string | null | undefined;
    /** The schedule's beat and doing (null when it has none). */
    beat: string | null | undefined;
    doing: string | null | undefined;
    /** Its clip now. */
    clip: string | null | undefined;
    asleep: boolean;
    /** Its act's meal phase (`ActPose.meal`), if in one. */
    meal: string | null | undefined;
    /** The clock (s) and its own seed (0-1). */
    t: number;
    seed: number;
};

/** Is it chewing now, and how much (0-1)? Null: the jaw is still. */
export function chewNow(i: ChewInput): {style: ChewStyle; gain: number} | null {
    const style = chewStyleOf(i.slug, i.plan);
    if (!style || i.asleep) return null;
    // Eating a kill or a meal (a carnivore's tearing and chewing, a herbivore at its food).
    if (i.meal === "eating" || i.meal === "scavenging") return {style, gain: 1};
    // Grazing and browsing: it chews between bites, and crops as it bites.
    if (i.beat === "chew") return {style, gain: 1};
    // Sitting up with its food held to its mouth (EATING gap A, the rig's eat_hold): it gnaws as it eats.
    if (i.clip === "eat_hold") return {style, gain: 1};
    if (i.beat === "bite" && (i.doing === "graze" || i.doing === "browse" || i.doing === "forage")) return {style, gain: 0.45};
    // A snail or a slug awake rasps in feeding bouts as it glides (its creep out and back, `microPose`).
    if (style === "rasp") {
        const gain = raspGain(i.t, i.seed);
        return gain > 0 ? {style, gain} : null;
    }
    // Lying (or standing) at rest, awake: a ruminant chews its cud.
    const resting = i.doing === "rest" || i.beat === "rest" || i.clip === "lie" || i.clip === "rest";
    if (resting && chewsCud(i.slug)) {
        const gain = cudGain(i.t, i.seed);
        return gain > 0 ? {style: "cud", gain} : null;
    }
    return null;
}

/** The chew packed for `arkLook.w` (negative; 0 none). */
export function chewChannel(style: ChewStyle, gain: number): number {
    const g = Math.min(Math.max(gain, 0), 1);
    if (g <= 0.001) return 0;
    return -(1 + CHEW_STYLES.indexOf(style) + g * 0.99);
}

/** The channel read back (the shader's arithmetic, for the tests). */
export function readChewChannel(w: number): {style: ChewStyle; gain: number} | null {
    if (w > -1) return null;
    const k = -w - 1;
    const s = Math.floor(k);
    return {style: CHEW_STYLES[Math.min(s, CHEW_STYLES.length - 1)], gain: (k - s) / 0.99};
}

/**
 * The jaw's shape for the shader (mesh space, +z forward, y up). The talking model's own "hinge" sits at the lips (its
 * mouth is a small cavity at the muzzle's tip); a real mandible hinges at the jaw joint, under and a little behind the
 * eye. So with the eyes known (`animal-look.json`) the jaw turns about a point under the eye, and its top is the line
 * from there to the mouth's corner; without eyes, about the talking model's hinge.
 * `a` = (pivot y, pivot z, mouth line y, the jaw's front z); `b` = (mouth centre x, the jaw's half width, the soft band, on).
 */
export function jawUniform(m: ModelMouth, eye?: readonly [number, number, number] | null, rasp = false): {a: [number, number, number, number]; b: [number, number, number, number]} {
    const [cx, cy, cz] = m.centre;
    // A gastropod's mouth lies under its head, inside it (the talking model's cavity): the rasp moves the head's
    // underside round it, a ball of RASP_RADIUS (the models' unit length 1) about its centre: (y, z, y, z), (x, radius).
    if (rasp) return {a: [cy, cz, cy, cz], b: [cx, RASP_RADIUS, RASP_RADIUS * 0.5, 1]};
    const [rx, , rz] = m.radii;
    const [, hy, hz] = m.hinge;
    const mouthY = Math.min(cy, hy);
    const front = Math.max(cz + Math.max(rz, 0.012) * 1.6, hz + 0.03);
    if (eye && eye[2] < front - 0.02 && eye[1] > mouthY + 0.01) {
        const rise = eye[1] - mouthY;
        const pivotZ = eye[2] - 0.15 * (front - eye[2]);
        const pivotY = mouthY + 0.35 * rise;
        const half = Math.max(Math.abs(eye[0]) * 1.15, rx * 1.7, 0.015);
        return {a: [pivotY, pivotZ, mouthY, front], b: [cx, half, Math.max(0.2 * rise, 0.006), 1]};
    }
    const half = Math.max(rx, 0.012) * 1.7;
    return {a: [hy, hz, mouthY, front], b: [cx, half, Math.max((front - hz) * 0.2, 0.006), 1]};
}

/** A rasp's reach round the mouth (mesh units: the models are 1 long). */
export const RASP_RADIUS = 0.08;

/** A stable seed (0-1) from an id. */
export function chewSeed(id: string): number {
    let h = 2166136261;
    for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
    return ((h >>> 0) % 10000) / 10000;
}
