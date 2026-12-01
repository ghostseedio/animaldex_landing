/**
 * WORLD-LAYOUT (coordinator ruling, the owner via WORLD-ART 2026-12-02: "no rock on slopes steeper than ~35° in v3"):
 * how steep the ground is under a footprint. A loose rock (a decor boulder, a mountain boulder or scree stone) on
 * ground steeper than this reads as stuck on the cliff; v3 drops it, and seats its crags deeper. Pure.
 */

/** tan 35°: the steepest ground (rise over run) a loose rock is laid on in v3. */
export const V3_ROCK_MAX_SLOPE = Math.tan((35 * Math.PI) / 180);

/**
 * The ground's slope (rise over run) under a footprint of radius `r` (at least 1.5 m, WORLD-ART's measure): the
 * steeper of the gradient across it (x and z, ± the radius) and its eight rim points' spread over its width.
 */
export function footprintSlope(height: (x: number, z: number) => number, x: number, z: number, r: number): number {
    const h = Math.max(1.5, r);
    const gradient = Math.hypot(height(x + h, z) - height(x - h, z), height(x, z + h) - height(x, z - h)) / (2 * h);
    let low = Infinity;
    let high = -Infinity;
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const y = height(x + Math.cos(a) * h, z + Math.sin(a) * h);
        low = Math.min(low, y);
        high = Math.max(high, y);
    }
    return Math.max(gradient, (high - low) / (2 * h));
}
