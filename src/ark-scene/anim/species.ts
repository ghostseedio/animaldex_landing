/**
 * C34-ANIM: per-species animation parameters, derived from species data (never a fixed act list):
 *
 * - **mass** from the engine's body mass (`real-mass.json`, rules.ts massKg); a species it lacks gets one from its
 *   drawn length (L = 0.33·M^(1/3), as `locomotion/flee.ts`).
 * - **breathing**: resting rate by allometry. Mammals 53.5·M^-0.26 breaths a minute (Stahl 1967), birds
 *   17.2·M^-0.31 (Lasiewski and Calder 1971), reptiles and amphibians about a third of a mammal's.
 *   Depth falls as the rate rises, so a mouse's breath is a flutter and an elephant's a slow heave.
 * - **body springs** (settle, recoil): their frequency scales with size as a pendulum does (f ∝ L^-0.5), and heavier
 *   bodies move less under the same blow (displacement ∝ M^-0.15).
 * - **fight style**, from the rig's own clips first: a rig with `clash` butts; with `play_wrestle` or `fight` and a
 *   bear's, a cat's or a primate's body it rears and grapples; a canid bites; a bird pecks and buffets; a lizard
 *   wrestles. Only plans with no legs or no rig get none.
 */

import realMass from "@/ark-scene/real-mass.json";

const KINDS = (realMass as unknown as {kinds: Record<string, number[]>}).kinds;

export type FightStyle = "butt" | "rear" | "bite" | "peck" | "wrestle" | "none";

export type AnimSpecies = {
    slug: string;
    plan: string;
    massKg: number;
    /** Resting breaths a second, and the chest's swell at rest (a share of its size). */
    breathHz: number;
    breathDepth: number;
    /** The body's spring: natural frequency (Hz) for settle and recoil, and how far a full blow moves it (body lengths). */
    bodyHz: number;
    recoil: number;
    fight: FightStyle;
    /** Rears up to fight (bears, big cats, primates, horses, goats): the chest's pitch at full rear (radians). */
    rear: number;
    /** Stands right up on its hind legs to grapple (bears, primates, kangaroos): spine near vertical, fore limbs up. */
    upright: boolean;
};

const BEARS = /(bear|panda(?!.*red)|wolverine)/;
const CATS = /(cat\b|cat$|-cat|lion|tiger|leopard|cheetah|jaguar|puma|cougar|lynx|caracal|serval|ocelot|bobcat|panther)/;
const DOGS = /(dog|wolf|fox|jackal|coyote|dingo|dhole|hyena|aardwolf)/;
const EQUIDS = /(horse|zebra|donkey|\bass\b|pony|appaloosa)/;
const CAPRINES = /(goat|ibex|sheep|mouflon|chamois|markhor|tahr)/;
const KANGAROOS = /(kangaroo|wallaby|wallaroo)/;

const BIRD_PLANS = new Set(["flying_bird", "walking_bird", "flightless_bird"]);
const COLD_PLANS = new Set(["lizard", "turtle", "amphibian", "legless"]);

/** Body mass (kg): the engine's, else from the drawn length. */
export function massOf(slug: string, lengthM: number): number {
    const kg = KINDS[slug]?.[0];
    if (typeof kg === "number" && kg > 0) return kg;
    return Math.max((Math.max(lengthM, 0.005) / 0.33) ** 3, 1e-5);
}

/** Resting breaths a second by class and mass. */
export function breathHzOf(plan: string, massKg: number): number {
    const m = Math.max(massKg, 1e-4);
    const perMin = BIRD_PLANS.has(plan) ? 17.2 * m ** -0.31 : COLD_PLANS.has(plan) ? (53.5 * m ** -0.26) / 3 : 53.5 * m ** -0.26;
    // (Capped where a breath would shimmer at 30 fps: past 3 a second it reads as a flutter, drawn at 3.)
    return Math.min(perMin / 60, 3);
}

/** The swell at rest: 1.2% of the chest for a mammal of a few kilograms, less as the rate climbs, less for reptiles. */
export function breathDepthOf(plan: string, hz: number): number {
    const base = BIRD_PLANS.has(plan) ? 0.014 : COLD_PLANS.has(plan) ? 0.008 : 0.012;
    return base * Math.min(1, 0.6 / Math.max(hz, 0.05)) ** 0.35;
}

export function fightStyleOf(slug: string, plan: string, clips: ReadonlySet<string>): FightStyle {
    if (BIRD_PLANS.has(plan)) return "peck";
    if (plan === "lizard" || plan === "turtle" || plan === "amphibian") return "wrestle";
    if (plan === "primate") return "rear";
    if (plan !== "quadruped" && plan !== "bat") return "none";
    if (clips.has("clash")) return "butt";
    if (BEARS.test(slug) || CATS.test(slug) || EQUIDS.test(slug) || KANGAROOS.test(slug)) return "rear";
    if (CAPRINES.test(slug)) return "butt";
    if (DOGS.test(slug)) return "bite";
    if (clips.has("fight") || clips.has("play_wrestle")) return "rear";
    return "butt";
}

/** How far a style rears its chest at the peak (radians): bears and primates stand up, cats and horses rise. */
function rearOf(slug: string, plan: string, fight: FightStyle): number {
    if (fight !== "rear") return fight === "wrestle" ? 0.15 : 0.08;
    if (plan === "primate" || BEARS.test(slug) || KANGAROOS.test(slug)) return 0.9;
    if (EQUIDS.test(slug)) return 0.75;
    return 0.55;
}

const cache = new Map<string, AnimSpecies>();

export function animSpecies(slug: string, plan: string, lengthM: number, clips: ReadonlySet<string> = new Set()): AnimSpecies {
    const key = `${slug}|${plan}|${Math.round(lengthM * 100)}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const massKg = massOf(slug, lengthM);
    const breathHz = breathHzOf(plan, massKg);
    const fight = fightStyleOf(slug, plan, clips);
    const out: AnimSpecies = {
        slug,
        plan,
        massKg,
        breathHz,
        breathDepth: breathDepthOf(plan, breathHz),
        bodyHz: Math.min(Math.max(1.6 * Math.max(lengthM, 0.02) ** -0.5, 0.6), 6),
        recoil: Math.min(0.12 * Math.max(massKg, 1e-3) ** -0.15, 0.4),
        fight,
        rear: rearOf(slug, plan, fight),
        upright: fight === "rear" && (plan === "primate" || BEARS.test(slug) || KANGAROOS.test(slug))
    };
    cache.set(key, out);
    return out;
}
