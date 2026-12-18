// One key for a kind on both sides of a danger warning (lane will-tune, 2026-12-18).
//
// The chat resolves the predator a person names ("a lion") to a will slug (species.json key), and the self facts list the
// kinds hunting near the animal as `voyage_species.model_slug`. Checked on production (read only, 12-18): every one of the
// 2,591 species.json keys IS a model slug (the Roblox export keys by model slug), so the two sides already share a key
// space; what differs is coverage and naming:
//   - 182 Ark kinds (of 2,773 with a model slug) have no species.json row (leopard, blue-jay, tarpon ...): the chat can
//     never resolve a name to them, while `predators_near` can list them;
//   - a name resolves to ONE kind ("lion" → african-lion) while the kind hunting there may be a sibling (asiatic-lion);
//   - an unresolved name reaches the judge as the person's own word, sanitised ("big-cat", "lion").
// `kindKey` puts any of these in one form (lower-case, hyphens, no accents, no article); `sameKind` says whether a named
// predator is a kind near it: the same key, or the same head word ("lion" ~ "african-lion" ~ "asiatic-lion",
// "leopard" ~ "snow-leopard"). A head-word match can only say "yes" when such a kind really hunts near the animal, so a
// loose match never invents a danger: it is used for "it senses the danger itself" (the engine's settle keeps its own
// exact check for `named_right`).
// Pure.

/** A kind's key: model slug form ("African Lion" → "african-lion", "panthera_leo" → "panthera-leo"). "" when empty. */
export function kindKey(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(a|an|the|that|this|some)-/, "");
}

function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("ves")) return `${word.slice(0, -3)}f`;
  if (word.length > 4 && /(ses|xes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** The head word of a key (its last word, singular): "african-lion" → "lion", "wolves" → "wolf", "lions" → "lion". */
export function headWord(key: string): string {
  const words = kindKey(key).split("-").filter(Boolean);
  return words.length ? singular(words[words.length - 1]) : "";
}

/** Is the named kind `a` the kind `b` (same key, or the same head word)? */
export function sameKind(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = kindKey(a);
  const kb = kindKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const ha = headWord(ka);
  return ha.length >= 3 && ha === headWord(kb);
}

/** Is the named predator one of the kinds near it (self facts `predators_near`)? */
export function namedKindNear(named: string | null | undefined, near: readonly string[]): boolean {
  return !!named && near.some((n) => sameKind(named, n));
}
