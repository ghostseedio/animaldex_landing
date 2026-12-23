/**
 * Lane CALLS audibility (owner 12-05: "I want to hear the animals; I rarely hear dogs barking"). How often each kind of
 * animal calls on its own, how many calls a bout holds, at which hours, and how far its voice carries, by the group its
 * voice belongs to. Pure: the Ark's sound plan (`ark-sound.ts` `scheduledCalls`, `ark-audio-plan.ts` `planCalls`) reads it,
 * the same for every viewer.
 *
 * Before, every kind called at 0.8 calls a minute awake times a pace from its bank's rhythm (0.4–1.6), and a bank whose
 * clips are long (the dog's two clips are 3.4 and 4.5 s of barking) was paced as a howl: a dog called once every three
 * minutes, and at 20 m it was quieter than the ambient bed.
 *
 * Rates are calls (or bouts) a minute of an undisturbed, awake animal, from field and kennel studies, kept below the real
 * rate only where the real one would carpet the scene:
 * - dog: barks come in bouts of several barks 0.2–0.6 s apart (Yin & McCowan 2004; Pongrácz et al. 2005), given again
 *   and again at disturbances (a stranger, another animal passing: Yin 2002); here a bout every 40 s or so by day, more
 *   at dawn and dusk, and more again for each other animal within 12 m (`startle`, up to three times as often).
 * - songbirds: 6–10 songs a minute at the dawn chorus, fewer by day, a smaller evening chorus (Catchpole & Slater
 *   2008; Staicer et al. 1996).
 * - frogs and toads: males call through the evening and first half of the night, many calls a minute (Gerhardt & Huber
 *   2002); little by day.
 * - crickets and katydids: chirp continuously on warm nights (Alexander 1957); cicadas by day.
 * - parrots: noisiest at the dusk roost and the dawn departure (Bradbury & Balsby 2016).
 * - geese, ducks, swans: contact calls in bouts of honks, a flock calling often (Raveling 1969).
 * - roosters: crow mostly before and after dawn (Shimmura et al. 2015); hens cackle and cluck by day.
 * - cattle low a few times an hour each unless separated (Watts & Stookey 2000), more round feeding; sheep and goats
 *   keep up contact bleats in a flock (Sèbe et al. 2007); hens cluck and cackle through the day (Collias 1987).
 * - lions roar mostly at night, in bouts minutes apart (McComb et al. 1994); wolves howl most at dusk and night
 *   (Harrington & Mech 1979); gibbons and siamangs sing their morning duets after dawn (Geissmann 2002).
 *
 * How far a voice carries comes from its source level: songbirds about 80–90 dB at 1 m (Brumm 2004), a dog's bark about
 * 100 dB, a goose's honk or a rooster's crow about 100 dB, a lion's roar about 114 dB (and heard 8 km off), an
 * elephant's trumpet over 110 dB; crickets near 70–90 dB at a few centimetres. `ref` is the distance at which a call is
 * still at full level (the WebAudio inverse model's reference) and `max` where it is cut: louder kinds carry further.
 * The dB are compressed (half the slope) so that a lion is not heard across the whole island.
 */

import {dawnChorus} from "@/lib/ark-clock";

export type ArkVoiceGroup =
    | "dog"
    | "songbird"
    | "corvid"
    | "pigeon"
    | "parrot"
    | "waterfowl"
    | "gull"
    | "rooster"
    | "fowl"
    | "frog"
    | "night_insect"
    | "cicada"
    | "cattle"
    | "sheep_goat"
    | "equid"
    | "big_cat"
    | "elephant"
    | "howler_canid"
    | "singing_primate"
    | "primate"
    | "owl"
    | "default";

export type ArkVoiceProfile = {
    group: ArkVoiceGroup;
    /** Calls (bouts) a minute, awake and undisturbed, at the group's busiest hour's factor 1. Null: the old rate (pace × mood). */
    rate: number | null;
    /** Seconds of calling a bout holds (bank clips are cut to fill it: 1 clip for a long clip, several short ones). */
    boutSeconds: number;
    /** Most clips in one bout. */
    boutMax: number;
    /** Seconds between the clips of a bout. */
    boutGap: number;
    /** Source level at 1 m (dB SPL), for `ref` and `max`. */
    sourceDb: number;
    /** 0–n: how much more (or less) it calls at this hour of the island's day. */
    diel: (hours: number) => number;
    /** How much each other animal close by (within `STARTLE_RADIUS`) raises its rate (a dog barks at passers-by). */
    startle: number;
};

/** Within how far (m) other animals set a startle-prone one calling. */
export const STARTLE_RADIUS = 12;

/** The domestic dog's species profile: every breed calls with it (A1), so a beagle barks like a dog. */
export const DOMESTIC_DOG_PROFILE_ID = "c54e5eca-48bc-4b31-bef6-7f69515e76f7";

const flat = () => 1;
/** 0–1 how close the hour is to a centre, on the 24 h circle (`width` h either side to 0). */
function near(hours: number, centre: number, width: number): number {
    const d = Math.abs((((hours - centre) % 24) + 36) % 24 - 12);
    return Math.max(0, 1 - d / width);
}
const night = (hours: number) => (hours >= 19 || hours < 5 ? 1 : near(hours, 19, 2) + near(hours, 5, 1.5));
const dusk = (hours: number) => near(hours, 19, 2.5);

const PROFILES: Record<ArkVoiceGroup, Omit<ArkVoiceProfile, "group">> = {
    dog: {rate: 1.4, boutSeconds: 3, boutMax: 3, boutGap: 0.4, sourceDb: 100, diel: (h) => 0.8 + 0.5 * (near(h, 7, 2.5) + near(h, 18.5, 2.5)), startle: 0.6},
    songbird: {rate: 1.6, boutSeconds: 2.5, boutMax: 2, boutGap: 0.8, sourceDb: 86, diel: (h) => 0.6 + 3.4 * dawnChorus(h) + 1.2 * dusk(h), startle: 0},
    corvid: {rate: 1.2, boutSeconds: 2, boutMax: 4, boutGap: 0.45, sourceDb: 95, diel: (h) => 0.8 + 1.2 * dawnChorus(h) + 0.6 * dusk(h), startle: 0.15},
    pigeon: {rate: 1.1, boutSeconds: 3, boutMax: 2, boutGap: 0.6, sourceDb: 82, diel: (h) => 0.7 + 1.5 * dawnChorus(h), startle: 0},
    parrot: {rate: 1.4, boutSeconds: 2.5, boutMax: 4, boutGap: 0.3, sourceDb: 100, diel: (h) => 0.8 + 2.5 * dusk(h) + 1.8 * dawnChorus(h), startle: 0.15},
    waterfowl: {rate: 1.3, boutSeconds: 2, boutMax: 5, boutGap: 0.35, sourceDb: 98, diel: (h) => 0.8 + 0.8 * dawnChorus(h) + 0.6 * dusk(h), startle: 0.25},
    gull: {rate: 1.4, boutSeconds: 2.5, boutMax: 4, boutGap: 0.35, sourceDb: 98, diel: flat, startle: 0},
    rooster: {rate: 0.5, boutSeconds: 2.5, boutMax: 1, boutGap: 0.5, sourceDb: 105, diel: (h) => 0.6 + 7 * near(h, 5.8, 2.5), startle: 0},
    fowl: {rate: 1.4, boutSeconds: 2, boutMax: 3, boutGap: 0.4, sourceDb: 90, diel: (h) => 0.8 + 0.8 * dawnChorus(h), startle: 0.2},
    frog: {rate: 0.4, boutSeconds: 3, boutMax: 3, boutGap: 0.3, sourceDb: 92, diel: (h) => 0.3 + 9 * night(h) * (1 - 0.4 * near(h, 2.5, 3)), startle: 0},
    night_insect: {rate: 0.4, boutSeconds: 4, boutMax: 3, boutGap: 0.2, sourceDb: 76, diel: (h) => 0.3 + 14 * night(h), startle: 0},
    cicada: {rate: 1.2, boutSeconds: 4, boutMax: 2, boutGap: 0.5, sourceDb: 90, diel: (h) => (h >= 8 && h < 18.5 ? 1.6 : 0.1), startle: 0},
    cattle: {rate: 0.5, boutSeconds: 2.5, boutMax: 2, boutGap: 1.2, sourceDb: 100, diel: (h) => 0.8 + 0.8 * near(h, 7, 2) + 0.6 * near(h, 17, 2), startle: 0},
    sheep_goat: {rate: 1.2, boutSeconds: 2, boutMax: 3, boutGap: 0.8, sourceDb: 92, diel: flat, startle: 0.15},
    equid: {rate: 0.45, boutSeconds: 2, boutMax: 1, boutGap: 1, sourceDb: 100, diel: flat, startle: 0},
    big_cat: {rate: 0.12, boutSeconds: 8, boutMax: 2, boutGap: 1.5, sourceDb: 114, diel: (h) => 0.4 + 3.6 * night(h), startle: 0},
    elephant: {rate: 0.35, boutSeconds: 3, boutMax: 1, boutGap: 1, sourceDb: 110, diel: flat, startle: 0},
    howler_canid: {rate: 0.2, boutSeconds: 6, boutMax: 2, boutGap: 1.5, sourceDb: 105, diel: (h) => 0.4 + 3.6 * Math.max(dusk(h), night(h)), startle: 0},
    singing_primate: {rate: 0.4, boutSeconds: 6, boutMax: 2, boutGap: 1, sourceDb: 110, diel: (h) => 0.5 + 5 * near(h, 7.5, 2.5), startle: 0},
    primate: {rate: 0.9, boutSeconds: 2, boutMax: 3, boutGap: 0.4, sourceDb: 95, diel: (h) => 0.8 + 0.8 * dawnChorus(h), startle: 0},
    owl: {rate: 1.2, boutSeconds: 3, boutMax: 2, boutGap: 1, sourceDb: 92, diel: (h) => 0.2 + 1.8 * night(h), startle: 0},
    default: {rate: null, boutSeconds: 0, boutMax: 1, boutGap: 0.5, sourceDb: 90, diel: flat, startle: 0}
};

const BY_SLUG: Array<[RegExp, ArkVoiceGroup]> = [
    // Named for dogs, not dogs.
    [/prairie-dog|raccoon-dog|dogfish|bush-dog|wild-dog|bulldog-bat/, "default"],
    [/(^|-)(dog|puppy|retriever|terrier|shepherd|beagle|poodle|goldendoodle|collie|husky|spaniel|corgi|pug|dachshund|labrador|rottweiler|bulldog|chihuahua|dalmatian|malinois|mastiff|schnauzer|samoyed|shiba|akita|basenji|boxer|doberman|pinscher|weimaraner|maltese|papillon|pomeranian|kangal|great-dane|newfoundland|shih-tzu|hound)(-|$)/, "dog"],
    [/rooster/, "rooster"],
    [/chicken|junglefowl|peafowl|pheasant|turkey|guineafowl|quail|partridge|grouse/, "fowl"],
    [/goose|duck|swan|mallard|teal|wigeon|pintail|eider|merganser|shelduck|gadwall|pochard|scaup|shoveler/, "waterfowl"],
    [/gull|tern|kittiwake/, "gull"],
    [/crow|raven|rook|jackdaw|magpie|(^|-)jay(-|$)|nutcracker|chough/, "corvid"],
    [/pigeon|(^|-)dove(-|$)|turtle-dove/, "pigeon"],
    [/parrot|macaw|cockatoo|cockatiel|lorikeet|lory|conure|parakeet|amazon|budgerigar|kakapo|kea|(^|-)kaka(-|$)|rosella|lovebird|caique/, "parrot"],
    [/(^|-)owl(-|$)|owlet/, "owl"],
    [/frog|toad|peeper|treefrog/, "frog"],
    [/cricket|katydid|grasshopper|locust|cone-?head|bush-cricket|mole-cricket|weta/, "night_insect"],
    [/cicada/, "cicada"],
    [/(^|-)(cow|cattle|ox|bull|bison|buffalo|yak|zebu|gaur|banteng|watusi|highland-cattle)(-|$)/, "cattle"],
    [/sheep|goat|ibex|markhor|mouflon|tahr|chamois|argali|urial/, "sheep_goat"],
    [/horse|zebra|donkey|(^|-)ass(-|$)|onager|kiang|pony/, "equid"],
    [/(^|-)(lion|tiger|jaguar|leopard)(-|$)/, "big_cat"],
    [/elephant/, "elephant"],
    [/(^|-)(wolf|coyote|jackal|dingo)(-|$)/, "howler_canid"],
    [/gibbon|siamang|howler|indri/, "singing_primate"],
    // Birds that call seldom (a heron's croak, a raptor's scream): the old rate, not a songbird's.
    [/heron|egret|bittern|eagle|hawk|falcon|kite|buzzard|vulture|osprey|harrier|stork|crane|ibis|spoonbill|pelican|cormorant|penguin|flamingo|ostrich|emu|rhea|cassowary|kiwi|albatross|petrel|shearwater|booby|gannet|frigatebird|hummingbird|swift/, "default"]
];

/**
 * The voice profile of an animal: by the species whose bank it calls with (a breed: its kind's), its slug and its
 * movement plan. Unknown kinds keep the old rate (`rate: null`) with the default carry.
 */
export function voiceProfile(input: {voiceSpeciesProfileId?: string | null; slug?: string | null; plan?: string | null}): ArkVoiceProfile {
    let group: ArkVoiceGroup = "default";
    if (input.voiceSpeciesProfileId?.toLowerCase() === DOMESTIC_DOG_PROFILE_ID) group = "dog";
    else {
        const slug = (input.slug ?? "").toLowerCase();
        const hit = BY_SLUG.find(([re]) => re.test(slug));
        if (hit) group = hit[1];
        else if (input.plan === "bird" || input.plan === "flying_bird") group = "songbird";
        else if (input.plan === "frog" || input.plan === "amphibian") group = "frog";
        else if (input.plan === "primate") group = "primate";
    }
    return {group, ...PROFILES[group]};
}

/** Per quality tier: how far (of a voice's own reach) calls are heard. */
export const ARK_CARRY_TIER = {high: 1, medium: 0.75, low: 0.55} as const;

/**
 * A voice's reach for the listener: `ref` (m), within which it is at full level, and `max` (m), where it is cut. The
 * source level's dB are compressed by half (a 6 dB louder voice carries √2 further, not twice): at 90 dB, ref 4 m
 * (the old fixed value); a lion's 114 dB, 16 m; a cricket's 76 dB, 1.8 m. `max` is 14 refs, between 25 and 160 m,
 * scaled by the tier.
 */
export function voiceCarry(profile: Pick<ArkVoiceProfile, "sourceDb">, tier: keyof typeof ARK_CARRY_TIER): {ref: number; max: number} {
    const ref = 4 * Math.pow(10, (profile.sourceDb - 90) / 40);
    const max = Math.min(Math.max(ref * 14, 25), 160) * ARK_CARRY_TIER[tier];
    return {ref, max};
}

/** How many clips a bout holds: enough of the bank's clips (`clipSeconds` long) to fill the bout, at most `boutMax`, seeded ±1. */
export function boutLength(profile: Pick<ArkVoiceProfile, "boutSeconds" | "boutMax">, clipSeconds: number, seed: number): number {
    if (profile.boutMax <= 1 || profile.boutSeconds <= 0) return 1;
    const fill = profile.boutSeconds / Math.max(clipSeconds, 0.15);
    const n = Math.round(fill + (seed - 0.5) * 1.2);
    return Math.min(Math.max(n, 1), profile.boutMax);
}

/** How a mood changes a profiled voice's rate (the hour's chorus is the profile's own `diel`). */
export const VOICED_MOOD_FACTOR: Record<"asleep" | "resting" | "awake" | "dawn" | "courting" | "alarm", number> = {asleep: 0, resting: 0.35, awake: 1, dawn: 1, courting: 1.8, alarm: 0};

/**
 * Its calm calls' rate and bouts now, for `scheduledCalls`: its group's rate x the hour's factor x its mood's, raised by
 * the others close by where it is startle-prone (each one `startle` more, at most three times); its bank's middle clip
 * length for the bouts. Null: the old rule (a kind with no profile).
 */
export function callVoicing(profile: ArkVoiceProfile, clips: ReadonlyArray<readonly [number, number]>, mood: keyof typeof VOICED_MOOD_FACTOR, hours: number, othersNear = 0): {perMinute: number; boutMax: number; boutSeconds: number; boutGap: number; clipSeconds: number} | null {
    if (profile.rate === null) return null;
    const lengths = clips.map((c) => c[1]).sort((a, b) => a - b);
    const startled = Math.min(1 + profile.startle * Math.max(othersNear, 0), 3);
    return {perMinute: profile.rate * profile.diel(hours) * VOICED_MOOD_FACTOR[mood] * startled, boutMax: profile.boutMax, boutSeconds: profile.boutSeconds, boutGap: profile.boutGap, clipSeconds: lengths[Math.floor(lengths.length / 2)] ?? 1};
}
