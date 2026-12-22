// Web twin of AnimalDex supabase/functions/_shared/ark-orders/acts.ts (app commit 32a2ea596). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18; ~/AnimalDex-work/animal-commands/DESIGN.md §2.1, §3): what one animal can be
// ordered to do, as the turn read sees it: its OWN catalog acts (data: order-acts.json, generated in the landing repo
// from behavioursOf / huntsOf / courtsOf) beside the acts the Ark's will engine owns (movement, state, social, routine),
// at most 40 ids, each with a 2-4 word gloss where the id is not plain. No act list is ever shown to a person (owner
// 11-30): this is the parse's vocabulary, the model's input.
//
// Pure (no Deno, no fetch, no imports but the JSON and ark-will's types): the web chat carries the same module.

import type { AnimalProfile, AnimalState, CatalogAct, PlaceId, SpeciesRow } from "@/ark-scene/will/types";
import { placesOf, vocabularyOf as willVocabulary } from "@/ark-scene/will/vocab";
import { profileOf } from "@/ark-scene/will/species";
import orderActs from "./order-acts.json";

/// The places an order may name (ark-will PlaceId), as the parse's closed list.
export const PLACE_IDS: readonly PlaceId[] = [
  "water",
  "den",
  "shade",
  "cover",
  "high_ground",
  "open_ground",
  "group",
  "me",
  "town_edge",
  "home",
];
const PLACE_SET = new Set<string>(PLACE_IDS);

export function placeIdOf(value: unknown): PlaceId | undefined {
  const word = typeof value === "string" ? value.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
  return PLACE_SET.has(word) ? (word as PlaceId) : undefined;
}

/// A short gloss for a builtin act where the id alone is not plain (2-4 words; the parse prompt's reading aid, never shown
/// as a button). The will engine (ark-will/vocab.ts) decides which acts this animal's body and life allow.
const FIXED_GLOSS: Readonly<Record<string, string>> = {
  go_to: "to a place",
  go_to_biome: "to a habitat",
  follow_group: "stay with group",
  stay: "hold still",
  come: "to the person",
  wander_off: "go off alone",
  flee: "run from danger",
  groom: "preen",
  call: "its own call",
  look_out: "keep watch",
  warn_group: "alert group of danger",
  welcome: "a newcomer",
  not_now_mate: "turn down suitor",
  fight: "a kind",
  approach: "a kind",
  befriend: "make friends with a kind",
  follow: "a mentioned animal",
  build_nest: "nest or den",
  play: "play with another",
  hunt: "go hunting",
  court: "display to a mate",
  challenge: "challenge a rival",
};

/// Acts the judge reads as another act ("go_to_water" is go_to with the water place): never listed.
const NEVER_LISTED = new Set(["go_to_water"]);

/// Catalog ids that are the same thing as a fixed act: the catalog's takes its place (the kind's own word for it).
const CATALOG_STANDS_FOR: Readonly<Record<string, string>> = {
  groom_self: "groom",
  preen_stretch: "groom",
  call_bout: "call",
  nest_build: "build_nest",
};

/// A gloss for a catalog id whose words are not plain (2-4 words, data for the parse only).
const CATALOG_GLOSS: Readonly<Record<string, string>> = {
  groom_self: "groom or preen",
  preen_stretch: "preen and stretch",
  call_bout: "its own call",
  stretch_yawn: "stretch and yawn",
  hunt: "go hunting",
  court: "display to a mate",
  challenge: "challenge a rival",
  play: "play with another",
  play_run: "play-run",
  bathe: "bathe or splash",
  bask_sun: "bask in the sun",
  root_dig: "dig for food",
  strut_display: "strut and display",
  pounce: "pounce",
  hawk_insects: "catch insects in flight",
  dig_burrow: "dig a burrow",
  burrow_dig: "dig a burrow",
  bank_burrow: "dig a bank burrow",
  dust_bathe: "bathe in dust",
  bury_sand: "bury itself in sand",
  cache_food: "hide food away",
  dabble: "dabble at the surface",
  chase_fish: "chase fish",
  wallow: "wallow in mud",
  probe_feed: "probe for food",
  pushup: "do push-ups",
  wade_spear: "wade and spear fish",
  scent_mark: "scent-mark",
  worm_pull: "pull up worms",
  beach_nest: "make a beach nest",
  air_plunge: "plunge from the air",
  perch_drop: "drop from a perch",
  perch_plunge: "plunge from a perch",
  talon_grab: "grab with talons",
  bill_sweep: "sweep with its bill",
  drum_bark: "drum on bark",
  flower_hover: "hover at flowers",
  wing_dry: "dry its wings",
  river_fish: "fish the river",
  hover_drop: "hover then drop",
  pouch_scoop: "scoop with its pouch",
  dip_lay: "dip and lay",
  ground_feed: "feed on the ground",
  display_flight: "display flight",
  sniff_trail: "sniff a trail",
  edge_ambush: "ambush from the edge",
  sit_snap: "sit and snap",
  knead_settle: "knead and settle",
  scratch_feed: "scratch for food",
  dummy_nests: "build dummy nests",
  snail_extract: "pull out snails",
  shell_tool: "crack shells with a tool",
  stick_tool: "use a stick as a tool",
  anvil_smash: "smash on an anvil",
  perch_drop_insect: "drop on insects",
  perch_drop_insect_feet: "drop on insects",
  "defence.shell": "pull into its shell",
  "defence.rear_threat": "rear up to threaten",
  "defence.puff": "puff up",
  "defence.curl": "curl into a ball",
  "defence.blur": "shake to a blur",
  "defence.coil": "coil up",
  "defence.thump": "thump or stamp",
  "defence.spines_locked": "lock its spines",
  "defence.legs_tucked": "tuck in its legs",
  "defence.flash": "flash its colours",
  "defence.contract_flat": "flatten itself",
  "defence.beard_puff": "puff its beard",
  "defence.tail_drop": "drop its tail",
  "defence.tail_flag": "flag its tail",
};

const KIND_OF_LETTER: Readonly<Record<string, CatalogAct["kind"]>> = {
  s: "signature",
  p: "play",
  d: "defence",
  h: "hunt",
  c: "court",
  x: "challenge",
};

type OrderActsFile = { version: string; species: Record<string, string> };
const FILE = orderActs as unknown as OrderActsFile;

export const ORDER_ACTS_VERSION: string = FILE.version;

/// "shell_tool" -> "shell tool"; "defence.curl" -> "curl".
function wordsOf(id: string): string {
  return id.replace(/^defence\./, "").replace(/_/g, " ");
}

/// The catalog acts of one kind (its slug), from the generated file: [] for a kind the data has nothing for.
export function catalogActsOf(slug: string | null | undefined): CatalogAct[] {
  const row = slug ? FILE.species[slug] : undefined;
  if (!row) return [];
  const out: CatalogAct[] = [];
  for (const part of row.split(",")) {
    const [id, flag] = part.split(":");
    const kind = KIND_OF_LETTER[flag?.[0] ?? ""];
    if (!id || !kind) continue;
    out.push({
      id,
      kind,
      gloss: CATALOG_GLOSS[id] ?? wordsOf(id),
      ...(flag.endsWith("!") ? { youngOnly: true } : {}),
    });
  }
  return out;
}

/// How many ids the parse prompt may list (DESIGN §2.1).
export const VOCABULARY_MOST = 40;

export type OrderVocabulary = {
  /// Every id the model may answer with, besides "other".
  ids: string[];
  /// The prompt's one line: "id (gloss), id, ...".
  line: string;
  /// Each listed id's plain gloss ("" for an id that is plain as it stands), for callers that word an act themselves.
  glosses: Record<string, string>;
  /// This kind's catalog acts (all of them, for the judge), whether or not they were listed.
  catalog: CatalogAct[];
  /// A fixed act's id -> the kind's own catalog id for it (groom -> groom_self), for turning the parse's word into its.
  stands: Record<string, string>;
  /// The places this body can be sent to (ark-will placesOf).
  places: PlaceId[];
  /// The kind's will row and a profile of it (no individual: animalId is empty), for the judge's inputs.
  species: SpeciesRow;
  profile: AnimalProfile;
};

/// What the turn read assumes of the animal's state when it lists acts: grown, rested, free. The judge reads the real one.
const LISTING_STATE: AnimalState = {
  energy: 1,
  hunger: 0,
  stage: "adult",
  steered: false,
  dormant: false,
  zone: "grassland",
  hunters_here: false,
  predators_near: [],
  group_n: 0,
  hazards: [],
};

/// The vocabulary of one animal (its kind's slug): its catalog acts first (what only its kind does), then the acts the
/// will engine says its body allows; at most 40. Null when the will engine has no row for the kind: nothing can be
/// judged for it, so nothing is asked.
export function vocabularyOf(slug: string | null | undefined, options: { befriend?: boolean; mentions?: boolean } = {}): OrderVocabulary | null {
  if (!slug) return null;
  const catalog = catalogActsOf(slug);
  const profile = profileOf("", slug, catalog);
  if (!profile) return null;
  const stands: Record<string, string> = {};
  for (const act of catalog) {
    const fixed = CATALOG_STANDS_FOR[act.id];
    if (fixed && !stands[fixed]) stands[fixed] = act.id;
  }
  // (`befriend`, lane F-BEFRIEND: listed only when the chat offers it, ark-orders/befriend.ts; absent, the list is what it was.)
  // (`follow`, lane SERVER-MENTIONS: listed only when the message mentions another animal; absent, the list is what it was.)
  const listed = willVocabulary(profile, { ...LISTING_STATE, zone: profile.species.zone }, VOCABULARY_MOST + 8, {
    befriend: options.befriend === true,
    ...(options.mentions === true ? { mentions: true } : {}),
  })
    .filter((entry) => !NEVER_LISTED.has(entry.id) && !stands[entry.id])
    // (A catalog id that another catalog id already stands in for is not listed twice: preen_stretch beside groom_self.)
    .filter((entry) => !(CATALOG_STANDS_FOR[entry.id] && stands[CATALOG_STANDS_FOR[entry.id]] !== entry.id))
    .slice(0, VOCABULARY_MOST);
  const gloss = (id: string) => CATALOG_GLOSS[id] ?? FIXED_GLOSS[id] ?? (catalog.some((act) => act.id === id) ? wordsOf(id) : "");
  return {
    ids: listed.map((entry) => entry.id),
    glosses: Object.fromEntries(listed.map((entry) => [entry.id, gloss(entry.id)])),
    line: listed.map((entry) => {
      const text = gloss(entry.id);
      return text ? `${entry.id} (${text})` : entry.id;
    }).join(", "),
    catalog,
    stands,
    places: placesOf(profile.species),
    species: profile.species,
    profile,
  };
}

/// The id to use for an act the parse named: itself when it is listed, the kind's own catalog id when it stands for it,
/// else "other".
export function actInVocabulary(act: unknown, vocabulary: OrderVocabulary): string {
  const id = typeof act === "string" ? act.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
  if (!id) return "other";
  if (vocabulary.ids.includes(id)) return id;
  if (vocabulary.stands[id]) return vocabulary.stands[id];
  // A catalog id the cap cut from the list is still this kind's own act.
  if (vocabulary.catalog.some((entry) => entry.id === id)) return id;
  // Its own spelling of a standing-in id: "call_bout" asked of a kind whose catalog has no such act is "call".
  for (const [fixed, own] of Object.entries(CATALOG_STANDS_FOR)) {
    if (id === fixed && vocabulary.ids.includes(own)) return own;
    if (id === own && vocabulary.ids.includes(fixed)) return fixed;
  }
  return "other";
}
