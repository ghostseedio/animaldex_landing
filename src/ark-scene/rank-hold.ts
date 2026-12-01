/**
 * GLITCH-FIX C (owner 11-30: animals vanish on zoom): rank hysteresis for capped lists.
 *
 * Each frame the scene ranks animals for a few capped slots (near models, models, rigs). With a hard cut, two animals
 * near the cap's edge swap every time the camera moves a little: one drops to its far model or an icon and back, a
 * flicker the owner saw as animals vanishing. Here a current holder ranks as if a share (`RANK_HOLD`) better than it
 * is, so a newcomer must beat it clearly to take its slot. Pure; the SEAT lane's tree caps can use the same.
 */

/** How much better a current holder ranks than it is (a fraction of its score). */
export const RANK_HOLD = 0.15;

/** A lower-is-better score (a distance) as a holder's: a holder at 10 m ranks as if at 8.5 m. */
export function heldDistance(distance: number, holding: boolean, hold = RANK_HOLD): number {
    return holding ? distance * (1 - hold) : distance;
}

/** A higher-is-better score (a size on screen) as a holder's: a holder ranks as if a share larger. */
export function heldWeight(weight: number, holding: boolean, hold = RANK_HOLD): number {
    return holding ? weight * (1 + hold) : weight;
}

/**
 * The first `cap` of `items` by `score` (higher is better), holders favoured by `hold`; ties keep `items`' order.
 * `first` (optional) ranks before the score: higher first (the one chosen, a leap under way).
 */
export function topHeld<T>(items: readonly T[], cap: number, o: {score: (item: T) => number; holding: (item: T) => boolean; first?: (item: T) => number; hold?: number}): T[] {
    if (cap <= 0) return [];
    const hold = o.hold ?? RANK_HOLD;
    const ranked = items.map((item, index) => ({item, index, first: o.first ? o.first(item) : 0, score: heldWeight(o.score(item), o.holding(item), hold)}));
    ranked.sort((a, b) => b.first - a.first || b.score - a.score || a.index - b.index);
    return ranked.slice(0, cap).map((r) => r.item);
}
