/**
 * STRUGGLE (owner, 2026-12-02: "when an animal is being attacked - what sort of animation do we see, is there struggle?
 * is it instant in one hit?"): the subdue between the catch and the meal. The engine's record says the prey was caught;
 * this is how the catch is drawn becoming still, by the hunter's real way of killing (`kill-methods.json`, cited) and
 * the prey's mass against its own:
 *
 *   throat_hold  a big cat: throat or muzzle clamp on large prey (kicking, trying to rise, sinking); a nape bite on small
 *   pull_down    a dog, wolf or hyena: seized at the rump and pulled down; it staggers, falls and kicks
 *   constrict    a boa or python: coiled round it, squeezing as it breathes out, until still (no blood)
 *   venom_hold   an elapid: bitten and held until still (no blood); a viper's strike-release is the wounded strike
 *   drag_roll    a crocodilian: dragged towards the water, rolled, held
 *   mantle_pin   a raptor: pinned under its talons, wings over it; a bite to the neck
 *   maul         a bear: knocked down and bitten, held by the forepaws
 *   bite_shake   a fox, weasel, monitor: a bite and a shake of the head
 *   none         swallowed alive or at once (a frog's fly, a heron's fish, an insect): nothing drawn
 *
 * Never a breakaway: a caught record is a catch (a breakaway is only ever an `escaped` record's, and today's escapes are
 * misses: no contact). The scene only draws it: its length is the record's (`encounter.subdue.s`, when the engine sends
 * it) or, until then, this table's on the Ark's clock, the same for every viewer (pure in the two animals and the seed).
 *
 * Blood (`blood` per method, scene setting `arkBlood`, `blood-setting.ts`): a darkened mark at the bite on the prey's
 * coat, and a small stain on the ground where it is fed on; never for a swallowed catch, an insect, a fish in the water.
 */
import table from "@/ark-scene/kill-methods.json";
import type {MealSide, MealStyle} from "@/ark-scene/meals";

export const KILL_METHODS = ["throat_hold", "pull_down", "constrict", "venom_hold", "drag_roll", "mantle_pin", "maul", "bite_shake", "none"] as const;
export type KillMethod = (typeof KILL_METHODS)[number];
export type BiteSpot = "throat" | "neck" | "rump" | "head" | "none";

type Row = {minutes: {small: number; large: number}; blood: boolean; bite: BiteSpot; sources: string[]; look: string};
const T = table as unknown as {screen: {min: number; max: number}; ratio: {small: number; large: number}; methods: Record<KillMethod, Row>};

/** Ark seconds per real second (`meals.ts` ARK_TIME_SCALE: 365 / 14; repeated here to keep this module free of a cycle). */
const ARK_TIME_SCALE = 365 / 14;

export type Subdue = {
    method: KillMethod;
    /** Scene seconds from the catch to the prey still. 0: none drawn. */
    seconds: number;
    /** Nature's minutes before the clock compresses them (the table's), or the record's seconds back on nature's clock. */
    naturalMinutes: number;
    /** Where it holds on (the blood mark's place). */
    bite: BiteSpot;
    /** A blood mark and ground stain may be drawn (the method draws blood and the prey is one that shows it). */
    blood: boolean;
    /** Large prey (fights back longer, tries to rise). */
    large: boolean;
    /** The record's (the engine's encounter.subdue), or the table's. */
    from: "record" | "table";
};

const FELIDS = /(^|-)(lion|tiger|leopard|cheetah|jaguar|puma|cougar|lynx|bobcat|caracal|serval|ocelot|margay|wildcat|cat|jaguarundi)$/;
const NOT_FELIDS = /(sea-lion|antlion|catfish|cattle|catbird)/;
const CANIDS = /(wolf|jackal|wild-dog|dingo|coyote|fox|dhole|hyena|aardwolf|dog)$/;
const NOT_CANIDS = /(prairie-dog|flying-fox|dogfish)/;
const BEARS = /(^|-)bear$/;
const CROCS = /(crocodile|alligator|caiman|gharial)/;
const MONITORS = /(monitor|komodo|tegu|goanna)/;
/** Constrictors: boas and pythons (and the rat snakes and kingsnakes that constrict; Greene & Burghardt 1978). */
const CONSTRICTORS = /(python|boa|anaconda|kingsnake|king-snake|rat-snake|ratsnake|corn-snake|bullsnake|gopher-snake|milk-snake|carpet-python)/;
/** Venomous snakes (the vipers' strike-release is the wounded strike; on a small catch they hold like the rest here). */
const VENOMOUS = /(viper|cobra|mamba|krait|taipan|adder|rattlesnake|lancehead|bushmaster|sidewinder|coral-snake|copperhead|cottonmouth|sea-snake|sea-krait|boomslang|fer-de-lance|death-adder|brown-snake|tiger-snake)/;
const RAPTORS = /(hawk|eagle|kite|buzzard|harrier|goshawk|sparrowhawk|osprey|owl|falcon|kestrel|merlin|hobby|caracara|secretary-bird|condor|vulture)/;
const SNAKES = /(python|boa|viper|cobra|mamba|snake|adder|rattlesnake|anaconda|krait|taipan|lancehead|bushmaster|sidewinder)/;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The hunter's way of killing this prey (by its kind, then the pair: small prey of any hunter is a quick bite). */
export function killMethodOf(predator: MealSide, prey: MealSide, style: MealStyle): KillMethod {
    const slug = predator.slug;
    const plan = predator.plan ?? "";
    const preyPlan = prey.plan ?? "";
    const ratio = prey.massKg / Math.max(predator.massKg, 1e-6);
    // An insect, a fish taken in the water, a frog's or a fish's catch: taken at once.
    if (preyPlan === "arthropod" || (prey.water && !CROCS.test(slug))) return "none";
    if (plan === "snake" || SNAKES.test(slug)) return CONSTRICTORS.test(slug) ? "constrict" : VENOMOUS.test(slug) ? "venom_hold" : "none";
    if (CROCS.test(slug)) return "drag_roll";
    if (plan === "bird" || predator.flies) {
        if (RAPTORS.test(slug)) return "mantle_pin";
        return style === "feed" ? "bite_shake" : "none";
    }
    if (FELIDS.test(slug) && !NOT_FELIDS.test(slug)) return "throat_hold";
    if (CANIDS.test(slug) && !NOT_CANIDS.test(slug)) return ratio >= 0.3 ? "pull_down" : "bite_shake";
    if (BEARS.test(slug)) return ratio >= 0.08 ? "maul" : "bite_shake";
    if (MONITORS.test(slug)) return "bite_shake";
    if (plan === "mammal" || plan === "reptile") return style === "feed" || ratio >= 0.01 ? "bite_shake" : "none";
    return "none";
}

/** Where the table puts this pair between its small and large prey (0 to 1, on the log of the mass ratio). */
export function sizeShare(ratio: number): number {
    const lo = Math.log10(T.ratio.small);
    const hi = Math.log10(T.ratio.large);
    return clamp((Math.log10(Math.max(ratio, 1e-6)) - lo) / (hi - lo), 0, 1);
}

/** A record's subdue (`encounter.subdue`: {m, s}), when the engine sends one; else null. */
export type RecordSubdue = {m: string; s: number};

/** The subdue for a pair (pure): the record's when it has one, else the cited table on the Ark's clock. */
export function subdueOf(predator: MealSide, prey: MealSide, style: MealStyle, record?: RecordSubdue | null): Subdue {
    const ratio = prey.massKg / Math.max(predator.massKg, 1e-6);
    const fromRecord = record && (KILL_METHODS as readonly string[]).includes(record.m) && Number.isFinite(record.s) && record.s >= 0 ? record : null;
    const method = (fromRecord?.m as KillMethod | undefined) ?? killMethodOf(predator, prey, style);
    const row = T.methods[method];
    const share = sizeShare(ratio);
    const natural = row.minutes.small + (row.minutes.large - row.minutes.small) * share;
    const seconds = fromRecord ? Math.min(fromRecord.s, T.screen.max) : method === "none" ? 0 : clamp((natural * 60) / ARK_TIME_SCALE, T.screen.min, T.screen.max);
    const preyPlan = prey.plan ?? "";
    // (Blood shows on a mammal, a bird or a reptile on land, fed on: never swallowed whole, never an insect or a fish in the water.)
    const shows = style === "feed" && !prey.water && preyPlan !== "arthropod" && preyPlan !== "fish" && prey.length >= 0.12;
    return {method, seconds, naturalMinutes: fromRecord ? (fromRecord.s * ARK_TIME_SCALE) / 60 : natural, bite: row.bite, blood: row.blood && shows && method !== "none", large: method === "bite_shake" ? ratio >= 0.3 : share >= 0.5, from: fromRecord ? "record" : "table"};
}

/** The table's row (for the report and the tests). */
export function killMethodRow(method: KillMethod): Readonly<Row> {
    return T.methods[method];
}

// MARK: The drawn struggle

/** The rhythm of a struggle (pure in the seed): kicks at about 2–3 a second, a heave to rise now and then. */
export function struggleRandom(seed: string): () => number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    let s = h >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 1_000_003) / 1_000_003;
    };
}

export const smooth = (t: number) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
};

/** How hard the prey still fights back, 1 at the catch to 0 when still (`k` the share of the subdue gone). */
export function resistAt(method: KillMethod, k: number): number {
    switch (method) {
        case "venom_hold":
            return 1 - smooth(k / 0.85);
        case "constrict":
            return 1 - smooth((k - 0.1) / 0.75);
        case "bite_shake":
            return 1 - smooth(k / 0.75);
        case "pull_down":
            // (In stages once it is down: three bouts of kicking, each weaker, then still.)
            return 1 - (0.35 * smooth((k - 0.5) / 0.08) + 0.35 * smooth((k - 0.68) / 0.08) + 0.3 * smooth((k - 0.84) / 0.1));
        default:
            return 1 - smooth((k - 0.3) / 0.62);
    }
}

/** How far down onto its side the prey is (0 standing, 1 down), by the method and the share gone. */
export function downAt(method: KillMethod, large: boolean, k: number): number {
    switch (method) {
        case "throat_hold":
            return large ? smooth((k - 0.08) / 0.45) : smooth(k / 0.3);
        case "pull_down": {
            // (Two stumbles to its knees under the pull before it goes down.)
            const stumble = (c: number, w: number, depth: number) => (Math.abs(k - c) < w ? depth * Math.sin((Math.PI * (k - c + w)) / (2 * w)) : 0);
            return Math.max(smooth((k - 0.3) / 0.22), stumble(0.12, 0.05, 0.4), stumble(0.22, 0.05, 0.5));
        }
        case "maul":
            return smooth(k / 0.25);
        case "mantle_pin":
            return smooth(k / 0.15);
        case "constrict":
            return 0.85 * smooth(k / 0.3);
        case "venom_hold":
            return smooth((k - 0.2) / 0.5);
        case "drag_roll":
            return smooth(k / 0.3);
        case "bite_shake":
            return large ? smooth(k / 0.3) : 0.9;
        default:
            return 1;
    }
}

/**
 * Its heaves to rise (large prey only, while it still fights): a bump of about a second, every 2.5–4 s (seeded), that
 * lifts it part way off its side.
 */
export function heaveAt(seed: string, t: number): number {
    const random = struggleRandom(`${seed}#heave`);
    let at = 0.8 + random() * 1.2;
    while (at < t + 2) {
        const d = t - at;
        if (d >= 0 && d < 1.1) return Math.sin((Math.PI * d) / 1.1);
        at += 2.5 + random() * 1.5;
    }
    return 0;
}

/** A kick's beat (0..1): legs working at about 2.6 a second, uneven. */
export function kickAt(seed: string, t: number): number {
    const random = struggleRandom(`${seed}#kick`);
    const a = random() * 6.283;
    const f = 2.2 + random() * 0.8;
    return 0.5 + 0.5 * Math.sin(t * f * 6.283 + a) * (0.7 + 0.3 * Math.sin(t * 1.3 + a * 2));
}
