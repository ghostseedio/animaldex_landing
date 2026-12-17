// Keyed draws for the Will engine: the engine's own hashUnit (ark-ecology/rules.ts: cyrb128 of `purpose|id`), taken
// from rng.ts (rules.ts itself pulls in the whole engine). will.test.ts pins identical outputs to rules.ts hashUnit.
// Pure: no I/O, no Date, no Math.random.
import { hash128 } from "../ark-ecology/rng";
import { temperamentOf } from "../ark-ecology/temperament";

/** A stable fraction in [0, 1) per purpose and id (rules.ts hashUnit, bit for bit). */
export function hashUnit(purpose: string, id: string): number {
  return hash128(`${purpose}|${id}`)[0] / 4294967296;
}

/** A short stable hex key for a string (the order hash). */
export function hashKey(text: string): string {
  const [a, b] = hash128(text);
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** The animal's temperament (temperament.ts: the scene's boldness to the bit). */
export { temperamentOf };
