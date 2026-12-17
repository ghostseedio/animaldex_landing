// Web twin of AnimalDex supabase/functions/_shared/animal-order-lexicon-zh-hant.ts (app commit 8600d9f34). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders pre-parser lexicon: zh-Hant (see animal-order-lexicon.ts for the shape; animal-order-lexicon-en.ts is the reference). Data only.
// STUB: to be filled in. Until then this language reads nothing (every list empty), so nothing is ever misread.

import type { Lexicon } from "@/lib/ask-animaldex/animal-order-lexicon";

export const ZH_HANT: Lexicon = {
  code: "zh-Hant",
  spaceless: true,
  fillers: [],
  acts: {},
  moveVerbs: [],
  numbers: {},
  times: [],
  places: {},
  biomes: {},
  biomeWords: [],
  danger: [],
  targetFillers: [],
  notTargets: [],
  clauseBreaks: [],
};
