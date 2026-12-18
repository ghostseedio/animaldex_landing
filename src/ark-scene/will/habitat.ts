// HABITAT FIT by zones (DESIGN §4.2 note): port of animaldex-roblox src/shared/Game/Habitat.luau `fit` (itself the
// landing src/ark-control/habitat.ts suitability rule without cells: the engine has no tolerances, only zones).
//   1    its home zone
//   0.6  the same region (rules.ts REGION_OF), or merely far from home
//   0.3  the opposite climate (COLD polar/mountains ↔ WARM desert/rainforest/coral_reef), cause cold | heat
//   0    impossible for its body (a land animal to the open ocean, a fish to land): cause realm (judge → `cannot`)
// Golden vectors: golden-roblox.json "habitat" (all 12×12 zone pairs through the Luau module).
// Plus the user's biome words → zones (EN first, then the top locales' common words).
// Pure.

import type { FitCause, Locomotion, Zone } from "./types";

export const ZONES: readonly Zone[] = [
  "coral_reef", "open_ocean", "seashore", "river_lake", "wetland", "rainforest", "woodland", "grassland", "desert",
  "mountains", "polar", "farm_garden",
];

/** rules.ts REGION_OF (= Habitat.luau REGION). */
export const REGION_OF: Readonly<Record<Zone, string>> = {
  farm_garden: "home",
  rainforest: "forest",
  woodland: "forest",
  river_lake: "fresh_water",
  wetland: "fresh_water",
  grassland: "open_land",
  desert: "open_land",
  seashore: "coast",
  coral_reef: "ocean",
  open_ocean: "ocean",
  mountains: "high_cold",
  polar: "high_cold",
};

const COLD = new Set<Zone>(["polar", "mountains"]);
const WARM = new Set<Zone>(["desert", "rainforest", "coral_reef"]);

/** Habitat.fit(home, here): 0..1 and a cause. Unknown zone → 0.6 far_from_home. */
export function fit(home: Zone | null | undefined, here: Zone | null | undefined): { f: number; cause: FitCause } {
  if (!home || !here) return { f: 0.6, cause: "far_from_home" };
  if (here === home) return { f: 1, cause: "none" };
  if (REGION_OF[here] !== undefined && REGION_OF[here] === REGION_OF[home]) return { f: 0.6, cause: "none" };
  if ((COLD.has(home) && WARM.has(here)) || (WARM.has(home) && COLD.has(here))) {
    return { f: 0.3, cause: COLD.has(here) ? "cold" : "heat" };
  }
  return { f: 0.6, cause: "far_from_home" };
}

/** Water zones (a gilled kind lives only in these; a land-only kind cannot go to open_ocean / coral_reef). */
const WATER_ZONES = new Set<Zone>(["open_ocean", "coral_reef"]);
const WET_ZONES = new Set<Zone>(["open_ocean", "coral_reef", "river_lake", "wetland", "seashore"]);

/**
 * Can its body be in that zone at all? A fish (gills) only in water zones; a land animal that cannot swim or fly not in
 * the open ocean or on a reef; a sessile kind nowhere else.
 */
export function bodyFits(loco: Locomotion, home: Zone, here: Zone): boolean {
  if (here === home) return true;
  if (loco.sessile) return false;
  if (loco.gills) return WET_ZONES.has(here);
  if (WATER_ZONES.has(here)) return loco.canSwim || loco.canFly;
  return loco.land || loco.canFly;
}

/** The fit with the body check: f 0 cause realm when its body cannot be there. */
export function zoneFit(loco: Locomotion, home: Zone, here: Zone): { f: number; cause: FitCause } {
  if (!bodyFits(loco, home, here)) return { f: 0, cause: "realm" };
  return fit(home, here);
}

/**
 * The user's biome / place words → a zone (DESIGN §4.2: snow/ice/arctic → polar; desert/dunes → desert; jungle →
 * rainforest; sea → open_ocean ...). Lower-case word stems; the first match in this order wins (most specific first).
 * EN, then ES, FR, DE, PT, IT, ID, NL common words.
 */
const BIOME_WORDS: ReadonlyArray<[RegExp, Zone]> = [
  [/\b(coral|reef|arrecife|récif|recif|riff|recife|barriera|terumbu|karang)/, "coral_reef"],
  [/\b(snow\w*|ice|icy|arctic|antarctic\w*|polar|tundra|glacier\w*|frozen|frost\w*|nieve|hielo|neige|glace|schnee|eis|neve|gelo|ghiaccio|salju|sneeuw|ijs|ártico|artico|arktis)/, "polar"],
  [/\b(mountain\w*|alps?\b|alpine|peak\w*|summit|cliff\w*|highland\w*|montaña\w*|montagne\w*|berg\w*|gebirge|montanha\w*|montagna\w*|gunung|pegunungan)/, "mountains"],
  [/\b(desert\w*|dune\w*|sand\w*|sahara|arid|desierto|désert|wüste|wuste|deserto|gurun|woestijn)/, "desert"],
  [/\b(jungle\w*|rain ?forest\w*|tropic\w*|selva|jungla|forêt tropicale|dschungel|regenwald|floresta tropical|giungla|hutan hujan|rimba|oerwoud)/, "rainforest"],
  [/\b(ocean\w*|open sea|deep sea|deep water|the sea|sea\b|offshore|océano|oceano|mar\b|océan|ozean|meer\b|mare\b|laut|samudra|zee\b)/, "open_ocean"],
  [/\b(beach\w*|shore\w*|coast\w*|seaside|tide ?pool\w*|playa|costa|plage|côte|strand|küste|praia|spiaggia|pantai|kust)/, "seashore"],
  [/\b(river\w*|lake\w*|stream\w*|pond\w*|creek|río|rio|lago|rivière|fleuve|lac\b|fluss|teich|fiume|sungai|danau|rivier)/, "river_lake"],
  [/\b(wetland\w*|swamp\w*|marsh\w*|bog\w*|mangrove\w*|pantano|marais|sumpf|moor|pântano|palude|rawa|moeras)/, "wetland"],
  [/\b(savann?ah?\w*|grassland\w*|prairie\w*|plain\w*|meadow\w*|steppe\w*|pampa\w*|veld|pradera|sabana|wiese|steppe|campo|prateria|padang rumput|grasland)/, "grassland"],
  [/\b(wood\w*|forest\w*|bosque|forêt|foret|wald|floresta|foresta|bosco|hutan|bos\b)/, "woodland"],
  [/\b(farm\w*|garden\w*|town|village|city|barn|granja|jardín|ferme|jardin|bauernhof|garten|fazenda|jardim|fattoria|giardino|kebun|desa|boerderij|tuin)/, "farm_garden"],
];

/** A biome word (or a zone id) → a zone; null when nothing matches. */
export function biomeZone(word: string | null | undefined): Zone | null {
  if (!word) return null;
  const w = word.toLowerCase().trim();
  if ((ZONES as readonly string[]).includes(w)) return w as Zone;
  for (const [re, zone] of BIOME_WORDS) if (re.test(w)) return zone;
  return null;
}
