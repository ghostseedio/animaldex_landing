/**
 * The big cats' climbing and their reach (PC-FEEL, the owner via coordinator 70, 2026-12-05: a tiger "scrambles up a
 * leaning trunk" and "leaps and swipes 3-4 m"; leopards and jaguars climb well). Shared by the mover (`species.ts`: a
 * scrambler's climb is capped at its scramble) and the hunt's reach (`hunt-reach.ts`). Sources:
 *   - leopards, jaguars and clouded leopards climb well (Panthera, "Wild Cats 101: why do lions climb trees": the
 *     leopard the climber of the big cats);
 *   - lions scramble to low, near-horizontal limbs (Ishasha's and Lake Manyara's fig and acacia limbs, "not too far above
 *     the ground", IFAW; Panthera: "not very good at climbing trees"): 4 m, an Ark estimate;
 *   - tigers about as high: a Bengal tigress reached a limb about 4.6 m up (NBC News, "How high? Tiger attacks spark wall
 *     worries", 2007, from a 1974 Nepal account);
 *   - cheetahs barely: 2 m up a sloping trunk (an Ark estimate);
 *   - a tiger's leap and swipe reaches about 3.5 m, a lion's 3 m (coordinator 70: "tigers leap about 3-4 m"; no hard
 *     numbers known, Ark estimates in that range).
 *
 * Pure: no DOM, no three.js; the server reads it.
 */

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

/**
 * A scrambler's pace up a trunk (m/s, along it): ANIMATIONS' clamber clip (af5e3944e): a half-bound of 0.3 of its body
 * length a cycle of 1.1 s, played by the distance it goes (no measured climbing speed found for a tiger, a lion or a
 * cheetah).
 */
export const CLAMBER_LENGTHS_A_SECOND = 0.3 / 1.1;
