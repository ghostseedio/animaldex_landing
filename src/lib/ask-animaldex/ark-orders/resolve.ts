// Web twin of AnimalDex supabase/functions/_shared/ark-orders/resolve.ts (app commit ed31c83a9). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18): names the person typed, turned into the will engine's kinds. "a bear" is a kind
// the judge can weigh (a brown bear, preferring one that lives where the animal does), "a lion" the predator a warning
// names. Names come from the will engine's own species table (ark-will/species.json); nothing here is shown to a person.
//
// Pure (no Deno, no fetch): the web chat carries the same file.

import { speciesRow, speciesSlugs, type WillSpecies } from "@/ark-scene/will/species";
import type { Zone } from "@/ark-scene/will/types";

type Index = { byName: Map<string, string[]>; byWord: Map<string, string[]> };
let index: Index | null = null;

const norm = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ses|xes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function build(): Index {
  const byName = new Map<string, string[]>();
  const byWord = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, slug: string) => {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(slug);
    else map.set(key, [slug]);
  };
  for (const slug of speciesSlugs()) {
    const row = speciesRow(slug);
    if (!row) continue;
    const name = norm(row.name);
    add(byName, name, slug);
    add(byName, norm(slug.replace(/-/g, " ")), slug);
    const words = name.split(" ");
    // The kind's last word names the group it is in ("brown bear" -> bear); a one-word name is itself.
    if (words.length > 1) add(byWord, words[words.length - 1], slug);
  }
  return { byName, byWord };
}

function indexOf(): Index {
  if (!index) index = build();
  return index;
}

/// Of several kinds a word could mean, the one a person most likely means (lane will-tune: before, "bear" was the water bear
/// for an animal by a river and "lion" the California sea lion anywhere but the grassland, the most common kind of each):
///   1 the plainest names: a bare word means the kinds named "<one word> <word>" ("lion" → African lion, not the three
///     "<place> sea lion" kinds);
///   2 among those, the family most of them belong to ("bear" → the Ursidae, not the water bear);
///   3 one that lives where the animal does; 4 the most common (lowest rarity); 5 by slug (the answer never changes).
function pick(slugs: string[], zone: Zone | null): WillSpecies | null {
  const rows = slugs.map((slug) => speciesRow(slug)).filter((row): row is WillSpecies => row !== null);
  if (rows.length === 0) return null;
  const wordsIn = (row: WillSpecies) => norm(row.name).split(" ").length;
  const fewest = Math.min(...rows.map(wordsIn));
  let pool = rows.filter((row) => wordsIn(row) === fewest);
  const families = new Map<string, number>();
  for (const row of pool) if (row.family) families.set(row.family, (families.get(row.family) ?? 0) + 1);
  const top = [...families.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  if (top && top[1] > 1) pool = pool.filter((row) => row.family === top[0]);
  let best: WillSpecies | null = null;
  for (const row of pool) {
    if (!best) {
      best = row;
      continue;
    }
    const here = (row.zone === zone ? 0 : 1) - (best.zone === zone ? 0 : 1);
    if (here < 0 || (here === 0 && (row.stats.rarity < best.stats.rarity || (row.stats.rarity === best.stats.rarity && row.slug < best.slug)))) {
      best = row;
    }
  }
  return best;
}

/// The kind a name means, or null. Exact name or slug first ("polar bear"), then a group word ("bear", "lions"). `zone` is
/// the animal's own zone: a word that fits several kinds means the one nearest to it.
export function resolveKind(name: string | null | undefined, zone: Zone | null = null): WillSpecies | null {
  const text = norm(name ?? "").replace(/^(a|an|the|that|this|those|some) /, "");
  if (!text || text.length > 60) return null;
  const { byName, byWord } = indexOf();
  const exact = byName.get(text) ?? byName.get(text.split(" ").map(singular).join(" "));
  if (exact) return pick(exact, zone);
  const words = text.split(" ");
  const last = singular(words[words.length - 1]);
  const group = byWord.get(last) ?? byWord.get(words[words.length - 1]);
  if (group && words.length === 1) return pick(group, zone);
  // A group word with a qualifier ("big brown bear"): the qualifier must be in the kind's name.
  if (group) {
    const near = group.filter((slug) => {
      const row = speciesRow(slug);
      return row ? words.slice(0, -1).every((word) => norm(row.name).includes(word)) : false;
    });
    if (near.length > 0) return pick(near, zone);
  }
  // A one-word name that is the first word of kinds ("lion" -> african lion is the last word, "tiger shark" first).
  return null;
}

/// Whether a name is a kind the engine knows (for the pre-parser's targets and warnings).
export function isKindName(name: string): boolean {
  return resolveKind(name, null) !== null;
}
