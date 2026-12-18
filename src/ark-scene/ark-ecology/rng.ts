// Seeded PRNG keyed by (voyageId, seed, arkDay, purpose). No Math.random.

/** cyrb128: a fast 128-bit string hash, as four uint32. */
export function hash128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [lo, hi] (inclusive). */
  int(lo: number, hi: number): number;
}

/** sfc32 over a 128-bit state. */
export function sfc32(a: number, b: number, c: number, d: number): Rng {
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return {
    next,
    int(lo: number, hi: number) {
      const l = Math.ceil(Math.min(lo, hi));
      const h = Math.floor(Math.max(lo, hi));
      if (h <= l) return l;
      return l + Math.floor(next() * (h - l + 1));
    },
  };
}

/**
 * The one way the module draws randomness: keyed by (voyageId, seed, arkDay, purpose). `seed` is the voyage's number,
 * or (config.antiStaging, anti-staging.ts seedAt) that number with the Ark year's secret appended: the key is the
 * same text for a number, so every draw with the flag off is exactly what it was.
 */
export function rngFor(voyageId: string, seed: number | string, arkDay: number, purpose: string): Rng {
  const [a, b, c, d] = hash128(`${voyageId}|${seed}|${arkDay}|${purpose}`);
  return sfc32(a, b, c, d);
}

/** A deterministic uuid-shaped id (version nibble 4, variant 8..b) from a key. */
export function deterministicId(key: string): string {
  const [a, b, c, d] = hash128(key);
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  const s = hex(a) + hex(b) + hex(c) + hex(d);
  const variant = ((parseInt(s[16], 16) & 0x3) | 0x8).toString(16);
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-${variant}${s.slice(17, 20)}-${s.slice(20, 32)}`;
}
