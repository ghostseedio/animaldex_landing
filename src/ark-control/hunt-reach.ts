/**
 * Whether a hunter can get at a prey where it is now (PC-FEEL, the owner via coordinator 70, 2026-12-05: a steered tiger's
 * Hunt "stuck" under a limpkin up a tree; "'in reach' must mean reachable: the hunter's height (jump or climb reach),
 * water or solids between; if out of reach say 'Up a tree, out of reach'; Hunt never gets stuck").
 *
 * How high it gets (its vertical reach, m over the ground it stands on): a climber that climbs well goes up any tree; a
 * kind that only scrambles up a leaning or forked trunk gets so high; any other reaches up from a standing leap with a
 * forepaw over its head (its jump's height, `jump.ts`, and its own height). The big cats by name (`CAT_REACH`), each
 * with what it rests on:
 *   - leopards, jaguars and clouded leopards climb well (coordinator 70's brief; Panthera "Wild Cats 101: why do lions
 *     climb trees": the leopard the climber of the big cats);
 *   - lions and tigers scramble: lions to low, near-horizontal limbs (Ishasha's and Lake Manyara's fig and acacia
 *     limbs, "not too far above the ground", IFAW, and Panthera: "not very good at climbing trees"): 4 m, an Ark estimate;
 *     tigers about as high: a Bengal tigress reached a limb about 4.6 m up (NBC News, "How high? Tiger attacks spark wall
 *     worries", 2007, from a 1974 Nepal account);
 *   - cheetahs barely: 2 m up a sloping trunk (an Ark estimate);
 *   - a tiger's leap and swipe reaches about 3.5 m (coordinator 70: "tigers leap about 3-4 m"; the NBC piece: no hard
 *     numbers are known, an Ark estimate in that range).
 * Scrambling is not yet a mover's way up (ANIMATIONS' clamber clip is asked for): till it is, a scrambler's reach is its
 * leap and swipe (`reachNow`), and `scrambleM` is what it will reach.
 *
 * Pure: no DOM, no three.js.
 */

import type {Abilities} from "@/ark-control/species";
import {jumpOf} from "@/ark-control/jump";

export type ClimbWay = "full" | "scramble" | "none";

/** The big cats' climbing and their leap-and-swipe reach (m to the forepaw, over the ground). */
const CAT_REACH: ReadonlyArray<[RegExp, {climb: ClimbWay; scrambleM?: number; swipeM?: number}]> = [
    [/(?:^|-)(?:leopard|jaguar)(?:-|$)/, {climb: "full"}],
    [/(?:^|-)tiger$/, {climb: "scramble", scrambleM: 4.6, swipeM: 3.5}],
    [/(?:^|-)lion$/, {climb: "scramble", scrambleM: 4, swipeM: 3}],
    [/(?:^|-)cheetah$/, {climb: "scramble", scrambleM: 2}]
];

/** Not a cat named above: a tiger snake, a lionfish, a tiger shark. */
const NOT_CAT = /(?:snake|shark|fish|moth|beetle|salamander|barb|lily|prawn|shrimp|heron|bittern|quoll|spider|tamarin|monkey|lionhead)/;

export function catReachOf(slug: string): {climb: ClimbWay; scrambleM?: number; swipeM?: number} | null {
    if (NOT_CAT.test(slug)) return null;
    for (const [re, r] of CAT_REACH) if (re.test(slug)) return r;
    return null;
}

/** How it climbs: a named big cat's own way, else a climber's full climb, else none. */
export function climbWayOf(slug: string, a: Pick<Abilities, "canClimb">): ClimbWay {
    return catReachOf(slug)?.climb ?? (a.canClimb ? "full" : "none");
}

/** How high its forepaw (or beak, or jaws) gets from the ground with a standing leap (m). */
export function swipeReachOf(slug: string, a: Abilities): number {
    const own = catReachOf(slug)?.swipeM;
    if (own !== undefined) return own;
    return a.height + (jumpOf(a)?.height ?? 0);
}

/** How high over its ground it can get at a prey now (m): a full climber any height, else its leap and swipe. */
export function reachNow(slug: string, a: Abilities): number {
    return climbWayOf(slug, a) === "full" && a.canClimb ? Infinity : swipeReachOf(slug, a);
}

/** Why a prey is out of its reach where it is, or null: in reach. */
export type ReachWhy = "up" | "aloft" | "under";

export const REACH_WORDS: Record<ReachWhy, string> = {
    up: "Up a tree, out of reach",
    aloft: "In the air, out of reach",
    under: "Under the water, out of reach"
};

/**
 * Whether it can get at a prey: `base` the prey's lowest point (m), `ground` the ground under it, `water` the water's
 * surface over it (null: none), `aloft` flying. A flyer reaches the air and any height; a swimmer or a diver reaches
 * under the water; anything that paddles or wades takes a prey at the surface.
 */
export function preyReach(hunter: {slug: string; a: Abilities; flies: boolean}, prey: {base: number; ground: number; water: number | null; aloft: boolean}): ReachWhy | null {
    const {a} = hunter;
    if (prey.aloft) return hunter.flies ? null : "aloft";
    if (prey.water !== null && prey.base < prey.water - 0.3 && !(a.canSwim || a.diver)) return "under";
    if (hunter.flies) return null;
    const floor = Math.max(prey.ground, prey.water ?? -Infinity);
    return prey.base - floor > reachNow(hunter.slug, a) ? "up" : null;
}
