// Web twin of AnimalDex supabase/functions/_shared/animal-order-lexicon.ts (app commit 5c0f83cf0). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18): the pre-parser's lexicon shape and its registry. One Lexicon per language;
// English is the reference (animal-order-lexicon-en.ts); the other shipped languages are filled in beside it, one file
// each, and registered below. Words are data the pre-parser reads: they are never shown to a person and never become
// an animal's reply (no hardcoded replies).
//
// Pure (no Deno, no fetch): the web chat carries the same files.

import type { PlaceId, Zone } from "@/ark-scene/will/types";
import { EN } from "@/lib/ask-animaldex/animal-order-lexicon-en";
import { ES } from "@/lib/ask-animaldex/animal-order-lexicon-es";
import { FR } from "@/lib/ask-animaldex/animal-order-lexicon-fr";
import { DE } from "@/lib/ask-animaldex/animal-order-lexicon-de";
import { PT } from "@/lib/ask-animaldex/animal-order-lexicon-pt";
import { IT } from "@/lib/ask-animaldex/animal-order-lexicon-it";
import { ID } from "@/lib/ask-animaldex/animal-order-lexicon-id";
import { NL } from "@/lib/ask-animaldex/animal-order-lexicon-nl";
import { JA } from "@/lib/ask-animaldex/animal-order-lexicon-ja";
import { KO } from "@/lib/ask-animaldex/animal-order-lexicon-ko";
import { ZH_HANS } from "@/lib/ask-animaldex/animal-order-lexicon-zh-hans";
import { ZH_HANT } from "@/lib/ask-animaldex/animal-order-lexicon-zh-hant";
import { TR } from "@/lib/ask-animaldex/animal-order-lexicon-tr";
import { RU } from "@/lib/ask-animaldex/animal-order-lexicon-ru";

/// The acts a short imperative can name by its words alone (ark-will builtins; catalog acts are matched elsewhere).
export type LexAct =
  | "spin"
  | "jump"
  | "roll"
  | "circle"
  | "rest"
  | "sleep"
  | "hide"
  | "flee"
  | "eat"
  | "drink"
  | "groom"
  | "call"
  | "look_out"
  | "stay"
  | "come"
  | "follow_group"
  | "join_group"
  | "stay_apart"
  | "welcome"
  | "explore"
  | "wander_off"
  | "fight"
  | "approach"
  | "warn_group"
  | "build_nest"
  | "seek_mate";

export const LEX_ACTS: readonly LexAct[] = [
  "spin", "jump", "roll", "circle", "rest", "sleep", "hide", "flee", "eat", "drink", "groom", "call", "look_out", "stay",
  "come", "follow_group", "join_group", "stay_apart", "welcome", "explore", "wander_off", "fight", "approach",
  "warn_group", "build_nest", "seek_mate",
];

/// Words and phrases, lower case, letters only (no punctuation). A word ending in `*` matches any word that starts with
/// the rest ("spin*" spin, spins, spinning, spinny). A phrase is words separated by one space and matches whole words in a
/// row. In a `spaceless` language (Japanese, Chinese) a phrase matches anywhere in the text and `*` means nothing.
export type Lexicon = {
  code: string;
  spaceless?: boolean;
  /// Words that carry no order of their own: please, the, a, to, buddy, "can you" ... Nothing is dropped before the
  /// acts are matched; these only decide how much of a message is left over once the order is read (its confidence).
  fillers: string[];
  /// Phrases for each act. The earliest match wins; of two at the same place the longer one.
  acts: Partial<Record<LexAct, string[]>>;
  /// Verbs of going somewhere (go, walk, run, head, travel, swim ...): with a place or a biome they are go_to / go_to_biome.
  moveVerbs: string[];
  /// Number words to 50 ("ten": 10, "twenty": 20; a tens word then a ones word adds).
  numbers: Record<string, number>;
  /// Words that follow a count and mean nothing else (times, x, rounds, turns ...).
  times: string[];
  places: Partial<Record<PlaceId, string[]>>;
  /// Habitat words (snow, desert, jungle ...) by the zone they mean.
  biomes: Partial<Record<Zone, string[]>>;
  /// Words that force a biome reading of a place word ("biome", "habitat", "region", "zone", "land").
  biomeWords: string[];
  /// A danger is being claimed: "watch out", "danger", "careful", "beware", "look out for".
  danger: string[];
  /// Words after an act that are not its target: a, the, that, this, those, some ...
  targetFillers: string[];
  /// Never a target kind: me, you, yourself, him, her, them, people, human ...
  notTargets: string[];
  /// Words that start a second clause ("and", "then", "but", "so", "because"): the order ends there.
  clauseBreaks: string[];
  /// Words for the acts only some kinds have (play, hunt, court, challenge): used when the animal's own list has them.
  catalog?: Partial<Record<"play" | "hunt" | "court" | "challenge", string[]>>;
  /// Lane F-BEFRIEND: phrases for the act `befriend` ("make friends with the crow", "go say hello to the otter"), kept apart from
  /// `acts` and read ONLY when the chat offers the act (app flag ark_befriend with ties on; parse option `befriend`). Off, nothing
  /// here is read and "go say hello to" stays `approach`. A greeting phrase that `approach` also holds wins as `befriend` when on
  /// (the same words at the same place: befriend is tried first). A target kind must follow the phrase, as for `approach`.
  befriend?: string[];
};

const REGISTRY = new Map<string, Lexicon>();
REGISTRY.set("en", EN);
REGISTRY.set("es", ES);
REGISTRY.set("fr", FR);
REGISTRY.set("de", DE);
REGISTRY.set("pt", PT);
REGISTRY.set("it", IT);
REGISTRY.set("id", ID);
REGISTRY.set("nl", NL);
REGISTRY.set("ja", JA);
REGISTRY.set("ko", KO);
REGISTRY.set("zh-Hans", ZH_HANS);
REGISTRY.set("zh-Hant", ZH_HANT);
REGISTRY.set("tr", TR);
REGISTRY.set("ru", RU);

/// Every lexicon, English first.
export function lexicons(): Lexicon[] {
  return [...REGISTRY.values()];
}

/// The chat's `language_name` ("Spanish", "Chinese (Simplified)", "Bahasa Indonesia") as a lexicon code, or null.
const NAME_TO_CODE: Readonly<Record<string, string>> = {
  english: "en",
  spanish: "es",
  french: "fr",
  german: "de",
  portuguese: "pt",
  italian: "it",
  indonesian: "id",
  "bahasa indonesia": "id",
  dutch: "nl",
  japanese: "ja",
  korean: "ko",
  "chinese simplified": "zh-Hans",
  "simplified chinese": "zh-Hans",
  "chinese (simplified)": "zh-Hans",
  chinesesimplified: "zh-Hans",
  "chinese traditional": "zh-Hant",
  "traditional chinese": "zh-Hant",
  "chinese (traditional)": "zh-Hant",
  chinesetraditional: "zh-Hant",
  turkish: "tr",
  russian: "ru",
};

export function lexiconCodeOf(languageName: string | null | undefined): string | null {
  const key = (languageName ?? "").trim().toLowerCase();
  return NAME_TO_CODE[key] ?? null;
}
