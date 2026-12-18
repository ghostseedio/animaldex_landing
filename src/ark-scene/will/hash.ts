// Keyed draws for the Will engine: the engine's own hashUnit (ark-ecology/rules.ts: cyrb128 of `purpose|id`) and the
// engine's temperament (ark-ecology/temperament.ts), COPIED here so the chat function's import graph does not pull in
// the engine: temperament.ts imports types.ts, which drags most of ark-ecology (≈2.6 MB) into the deployed source and
// pushed generate-applied-insight over the functions API upload limit (413, 2026-12-18). hash-pin.test.ts pins both
// copies bit for bit to the engine's (tests are not part of the deployed graph).
// Pure: no I/O, no Date, no Math.random.

/** cyrb128 (ark-ecology/rng.ts hash128, verbatim): a fast 128-bit string hash, as four uint32. */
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

/** A stable fraction in [0, 1) per purpose and id (rules.ts hashUnit, bit for bit). */
export function hashUnit(purpose: string, id: string): number {
  return hash128(`${purpose}|${id}`)[0] / 4294967296;
}

/**
 * The engine's keyed chance roll, its FIRST draw: ark-ecology/rng.ts `rngFor(voyageId, seed, arkDay, purpose).next()`, bit for bit
 * (cyrb128 of `voyageId|seed|arkDay|purpose` seeds sfc32, 12 warm-up draws, then one). `seed` is the engine's `seedAt(world, t)`
 * (anti-staging.ts: the voyage's number, or with config.antiStaging that number with the Ark year's SECRET appended): the caller
 * passes it in, so this module never imports the engine. Pinned to the engine's in hash-pin.test.ts.
 */
export function keyedUnit(voyageId: string, seed: number | string, arkDay: number, purpose: string): number {
  let [a, b, c, d] = hash128(`${voyageId}|${seed}|${arkDay}|${purpose}`);
  let out = 0;
  for (let i = 0; i < 13; i++) {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    out = (t >>> 0) / 4294967296;
  }
  return out;
}

/** A short stable hex key for a string (the order hash). */
export function hashKey(text: string): string {
  const [a, b] = hash128(text);
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

// ark-ecology/temperament.ts, verbatim (FNV-1a + murmur3 finaliser; landing ark-clock.ts `centred`).
function fnv(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function finalise(value: number): number {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function hash32(...parts: string[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) h = finalise(fnv(part, h));
  return h >>> 0;
}

const unit = (...parts: string[]) => hash32(...parts) / 4294967296;
const centred = (...parts: string[]) => unit(...parts, "a") + unit(...parts, "b") - 1;

export interface Temperament {
  bold: number;
  wander: number;
}

const cache = new Map<string, Temperament>();

/** The animal's temperament from its id (temperament.ts temperamentOf, bit for bit: the scene's boldness). */
export function temperamentOf(id: string): Temperament {
  let t = cache.get(id);
  if (!t) {
    if (cache.size > 200000) cache.clear();
    cache.set(id, (t = { bold: centred(id, "bold"), wander: centred(id, "wander") }));
  }
  return t;
}
