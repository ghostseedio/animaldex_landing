/**
 * CROWD (the owner, 2026-12-01, at the farm's donkey: animals "gliding without moving their legs", "moving extreme"):
 * the collisions' push off a neighbour (`collide/layer.ts`) is worked out at the shared clock's easing moments and
 * eased between them, so it changes as fast as the cluster's answer changes: a standing donkey was shoved 1.9 m at
 * 2.2 m/s, a duck at 3.5 m/s, sliding on still legs. Drawn close by, the push now moves toward the collisions' answer
 * at most at a walk, or as fast as the animal's own path moves (so one walking along a wall never lags its push out of
 * it). Further than `PUSH_SNAP` apart (a new layout) it is taken at once: the hand-over glide eases that.
 * Pure.
 */

/** A push this far (m) from the drawn one is a hand-over, taken at once. */
export const PUSH_SNAP = 3;

/** The pace (m/s) a push may move a body of this length: a walk, as keepApart's (half its length a second, 0.4 to 2). */
export function pushPace(length: number): number {
    return Math.min(Math.max(length * 0.5, 0.4), 2);
}

/** The drawn push moved toward the collisions' (`toward`) by at most `most` m/s over `dt` s (its own path's speed `own` m/s allowed too). */
export function pushToward(shown: {dx: number; dz: number}, toward: {dx: number; dz: number}, dt: number, most: number, own = 0): {dx: number; dz: number} {
    const gx = toward.dx - shown.dx;
    const gz = toward.dz - shown.dz;
    const gap = Math.hypot(gx, gz);
    const step = Math.max(most, own) * Math.max(dt, 0);
    if (gap <= step || gap > PUSH_SNAP) return {dx: toward.dx, dz: toward.dz};
    return {dx: shown.dx + (gx / gap) * step, dz: shown.dz + (gz / gap) * step};
}
