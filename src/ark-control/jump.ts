/**
 * A species' jump under control: a ballistic arc (up, forward, down), the same numbers on the server (the validator's
 * bounds) and the page (the mover's arc). Pure, from data in the repo only.
 *
 * Who jumps, from the data first:
 *  - a leaper: its hunt act is a pounce, a leap or a jump (`hunt-acts.json`, from `scripts/ark-hunt-acts.mts`), or one
 *    of its signature recipes has a `leap` block (`recipes.json` + `recipe-templates.ts`: the fox's and the cats'
 *    mousing pounce, the jumping spider's);
 *  - an amphibian by its land gait (`locomotion/land-gaits.json`: leap, hop; crawl: none);
 *  - a hopper by its behaviour profile's move (`behaviours.json`: move or moves "hop");
 *  - the rest by body class (`map/body.json`) and size. The data carries no jump distances, so the sizes are a
 *    conservative body-plan rule (the table below, in body lengths D, running values, each capped).
 *
 * | kind                      | length   | height  | caps (L, H) | basis                                                    |
 * |---------------------------|----------|---------|-------------|----------------------------------------------------------|
 * | mammal leaper             | 4 D      | 1.5 D   | 8 m, 2.5 m  | a cat leaps ~4–5 body lengths, a fox's mousing pounce ~1 m up |
 * | invertebrate leaper       | 10 D     | 4 D     | 0.6, 0.25 m | jumping spiders reach tens of body lengths (held low)    |
 * | amphibian, gait leap      | 8 D      | 3 D     | 2 m, 0.8 m  | true and tree frogs jump 10–20 body lengths              |
 * | amphibian, gait hop       | 3 D      | 1 D     | 0.6, 0.25 m | toads: short hops                                        |
 * | mammal hopper             | 4 D      | 1.5 D   | 9 m, 3 m    | hares and kangaroos bound several body lengths           |
 * | bird (on foot)            | 0.8 D    | 0.4 D   | 0.6, 0.3 m  | a hop; it flies for anything more                        |
 * | lizard                    | 1.5 D    | 0.4 D   | 1 m, 0.3 m  | a short scramble-jump                                    |
 * | other mammal              | 2 D      | 0.6 D   | 3 m, 1.2 m  | any quadruped can hop a log (deer clear more: no data yet) |
 * | none                      |          |         |             | D ≥ 3 m mammals (elephants, hippos, rhinos, giraffes can't jump), sessile kinds, fish, snakes, turtles, crocodiles, bats on foot, invertebrates that aren't leapers (snails, worms) |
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

export type JumpKind = "leaper" | "amphibian_leap" | "amphibian_hop" | "hopper" | "bird" | "lizard" | "mammal";
export type Jump = {kind: JumpKind; /** Running length (m). */ length: number; /** Running height (m). */ height: number};

const RULES: Record<JumpKind, {l: number; h: number; maxL: number; maxH: number}> = {
    leaper: {l: 4, h: 1.5, maxL: 8, maxH: 2.5},
    amphibian_leap: {l: 8, h: 3, maxL: 2, maxH: 0.8},
    amphibian_hop: {l: 3, h: 1, maxL: 0.6, maxH: 0.25},
    hopper: {l: 4, h: 1.5, maxL: 9, maxH: 3},
    bird: {l: 0.8, h: 0.4, maxL: 0.6, maxH: 0.3},
    lizard: {l: 1.5, h: 0.4, maxL: 1, maxH: 0.3},
    mammal: {l: 2, h: 0.6, maxL: 3, maxH: 1.2}
};
const SMALL_LEAPER = {l: 10, h: 4, maxL: 0.6, maxH: 0.25};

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
    const body = bodyClassOf(a.slug);
    const profile = behaviourProfile(a.slug);
    const hops = profile.move === "hop" || profile.moves.includes("hop");
    const sized = (kind: JumpKind, rule = RULES[kind]): Jump => ({kind, length: Math.min(rule.l * a.D, rule.maxL), height: Math.min(rule.h * a.D, rule.maxH)});
    if (body === "a") {
        const gait = GAITS[a.slug];
        return gait === "leap" ? sized("amphibian_leap") : gait === "hop" ? sized("amphibian_hop") : null;
    }
    if (body === "i") return leaps(a.slug) ? sized("leaper", SMALL_LEAPER) : null;
    if (body === "f" || body === "t") return null;
    if (body === "r") {
        if (profile.move === "slither" || profile.water === "turtle" || profile.water === "croc" || profile.water === "snake") return null;
        return sized("lizard");
    }
    if (body === "b") return sized("bird");
    if (body === "m" || body === "?") {
        if (a.D >= NO_JUMP_FROM_D) return null;
        if (leaps(a.slug)) return sized("leaper");
        if (hops) return sized("hopper");
        return body === "m" ? sized("mammal") : null;
    }
    return null;
}

/** The arc from its speed now: its height, length, take-off climb (m/s), forward speed (m/s) and time in the air (s). */
export function jumpArc(j: Jump, speed: number, run: number): {height: number; length: number; vy: number; vh: number; time: number} {
    const k = Math.min(Math.max(speed / Math.max(run, 0.1), 0), 1);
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
