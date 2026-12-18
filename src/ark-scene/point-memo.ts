/**
 * An exact point memo's table (PERF 12-04, `world.ts` pointMemo; lane perf-ark-frame: its own module, so another
 * island's ground keeps one without the wild world's): `slots` (a power of two) points by their exact coordinates, each
 * `fn`'s own answer for exactly that (x, z). A hit only for the very same coordinates, never 0 (whose sign the samplers
 * read). `forget` empties it. `fn` must depend on (x, z) alone between two `forget`s.
 */
const memoBits = new Float64Array(2);
const memoWords = new Uint32Array(memoBits.buffer);

export function exactPointMemo(slots: number, fn: (x: number, z: number) => number, onHit?: () => void): {at: (x: number, z: number) => number; forget: () => void} {
    const keys = new Float64Array(slots * 2).fill(Number.NaN);
    const values = new Float64Array(slots);
    const shift = 32 - Math.log2(slots);
    return {
        forget: () => keys.fill(Number.NaN),
        at: (x, z) => {
            if (x === 0 || z === 0) return fn(x, z);
            memoBits[0] = x;
            memoBits[1] = z;
            const slot = (Math.imul(memoWords[0] ^ memoWords[1], 0x9e3779b1) ^ Math.imul(memoWords[2] ^ memoWords[3], 0x85ebca6b)) >>> shift;
            if (keys[slot * 2] === x && keys[slot * 2 + 1] === z) {
                onHit?.();
                return values[slot];
            }
            const value = fn(x, z);
            keys[slot * 2] = x;
            keys[slot * 2 + 1] = z;
            values[slot] = value;
            return value;
        }
    };
}
