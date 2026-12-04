/**
 * PC-FEEL (lane CALLS via coordinator 70, 2026-12-05: "when a player releases a steered flyer (a bee, a bird) it's held on
 * the ground and walks back to its scheduled spot; a flyer should fly back: take off, fly the way home, land"). The way
 * home is every viewer's and the engine's (`release-path.ts`, copied byte for byte: unchanged); this is only how high the
 * scene draws a flyer on it. Over the first and last stretch it rises off the ground and settles back onto it; between,
 * it holds its cruise, higher for a longer way home and a bigger body, never more than a few metres up.
 *
 * Pure.
 */

/** The shortest stretch (m) it takes to get up to its cruise, and to come down from it; a higher cruise takes longer (`CLIMB_PER_M`). */
const CLIMB_M = 3;
/** Metres along per metre of its cruise, up or down: its steepest about 45 degrees (the smoothstep's slope is 1.5 at most). */
const CLIMB_PER_M = 1.5;

/** Its cruise over the ground (m): a fifth of the way home, from a body length and a half up to 6 m (a bee 0.8 m up); a few metres home, lower (up and straight down again, never steeper than its climb). */
export function releaseCruise(distance: number, length: number): number {
    const low = Math.max(0.8, Math.min(length * 1.5, 2));
    return Math.min(Math.max(distance * 0.2, low), 6, distance / (2 * CLIMB_PER_M));
}

/** Its height over the ground (m) at `e` (0 at the release spot, 1 home) of a way home `distance` m long. */
export function releaseFlight(e: number, distance: number, length: number): number {
    if (!(distance > 0) || !(e > 0) || e >= 1) return 0;
    const cruise = releaseCruise(distance, length);
    const ramp = Math.min(0.5, Math.max(CLIMB_M, cruise * CLIMB_PER_M) / distance);
    const k = Math.min(1, e / ramp, (1 - e) / ramp);
    return cruise * k * k * (3 - 2 * k);
}
