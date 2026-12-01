# WORLD-LAYOUT: both islands bigger, real biomes, a clean town (Phase 1: audit and plan)

Lane WORLD-LAYOUT, 2026-12-01, branch `world-layout` (from origin/main at af47d1b8). **Phase 1 only: nothing in the
scene, the engine, the database or the VM was changed.** This document, the maps and the stills are the whole change.

The owner, 2026-12-01 21:38 (verbatim in `~/AnimalDex-work/world-layout/brief.md`): the islands are too crowded; the zoo's
enclosures are too close together and often overlap; houses and trees overlap; the aquarium is too small and
overlapping; road corners are clipped and roads suddenly end; the wild island has no jungle for the monkeys and no snow
biome, it is too small, and it merges suddenly into the hot biome; the volcano and the waterfall look randomly placed.
Coordinator addition: tree trunks can be walked through (PRACTICE-PEN fixes the collision; this lane owns the look).

**How it was measured.** The plan itself (`islands/town/plan.ts`, `islands/wild/*`: pure functions, no WebGL), the real
voyage (`zoo-fix/real/voyage.json`, 2,279 animals: 930 wild, 1,349 town; local only), and the live dev page on :3110
with that voyage routed in. The probes are in `~/AnimalDex-work/world-layout/tools/` (`town-measure.mts`,
`wild-measure.mts`, `zoo-trees.mts`, `aqua.mts`, `run.mjs`, `steps/`), outside the repo.

---

## 0. Summary

| | Now | Proposed |
|---|---|---|
| Wild island | 10 × 10 chunks (528 m), **12.0 ha** of land, peak 87 m | **12 × 12 chunks (633.6 m), about 21 ha**, peak about 100 m (the volcano) |
| Snow, tundra, ice | 0.9 ha of snow (crater rim and one summit), polar cove 0.35 ha; **snow within 20 m of rainforest, the polar cove within 20 m of desert** | about **2.5 ha** cold: tundra plateau and polar shore in the north, a glacier on the spine's north face; **hot never within 120 m of cold**, at least 3 bands between |
| Jungle | a 34 m stand (0.36 ha) inside 2.4 ha of open "rainforest" (bare floor, spindly trunks) | **4 ha lowland jungle** in the wet south-west: emergents with buttress roots, a closed canopy, lianas, an understorey, treefall gaps; the primates' core about 70 m across |
| Volcano | at the island's north-west corner, **28 m off the spine's line**, its cone pushing the coast 36 m out | **on the spine**, its highest summit, in the middle of the north; spurs lead up to it |
| Waterfall | from the crater's breach (it has a source), but on a lone cone at the corner | the crater lake → breach → a 30 m basalt step on the volcano's south face → the island's one river → lake → wetland → estuary |
| Town | 12 × 12 chunks, 18.9 ha | **14 × 14 chunks (739 m), about 23 ha**; the zoo from 3.0 to about 4.6 ha |
| Zoo | **55 enclosure pairs under 4 m apart, 16 under 1 m, 1 overlapping** (bears_wolves-3/-4) | every enclosure at least 4 m from the next, 4 m visitor paths, 3 m keeper paths behind, sized for its residents at a year |
| Aquarium | one 33 × 23 m hall on two plots, 0.3 m from the reptile house, 3.2 m from the aviaries | a hall of its own, about 56 × 36 m, 8 m clear all round, tanks sized for a year's 112 residents |
| Roads | **7 clipped L-corners** (14 ends, the owner's notch at Sea View South × Tower Row), **11 street ends in grass** (3 of them at the coast), 8 tracks and paths cut flat | one network: every end is a junction, a filled corner, a turning head or a destination (quay, car park, farm yard); a shore road joins the east and west ends |
| Tripo | none | 4 test meshes for $1.20: the house and the jungle tree are good; the cliff and the aquarium hall are not usable as made (§3.3) |
| Server | — | the positions atlas v5 (new homes), hunt-geometry, forest-stands, town-reach and the control atlases regenerated; one switch `voyage_config.world_layout`; **no new zone ids** (§2.3) |

The order and the estimate are in §3.6: about **10 lane-days**, in 6 stages, each behind the one switch.

---

## 1. What is wrong, measured

### 1.1 The town (`maps/town-now-problems.jpg`)

![town problems](maps/town-now-problems.jpg)

Circles: magenta = enclosures overlapping, red = under 1 m apart, orange = 1–4 m apart, cyan = a clipped L-corner, yellow
= a road that ends.

**Zoo enclosures** (the open layout of the real voyage: 30 enclosures open, 52 plots counting the closed ones). Measured
fence to fence:

| Gap | Pairs | Examples |
|---|---:|---|
| overlapping | 1 | bears_wolves-3 / bears_wolves-4 (a spare plot laid over its neighbour) |
| 0.3 m (walls touching) | 11 | aquarium-1/-2/reptile_house-1; the three reptile houses; primate_house-1/-2; the nocturnal and insect houses; zoo_river/snakes/penguins |
| 0.6–0.8 m | 5 | the owl and raptor aviaries, tortoises/walkabout |
| 1.2–1.4 m | 14 | the aviaries in a row, bears and wolves, children's farm, hoofstock |
| 2.1–3.8 m | 24 | the aquarium against the owl and raptor aviaries (3.2 m) |
| **under 4 m, all** | **55** | |

Stills: `stills/town-zoo-top.jpg`, `stills/town-zoo-oblique.jpg` (the reptile houses read as one long shed; the aquarium
hall's glass sits on the aviaries' roofs), `stills/town-bears-wolves.jpg`.

Enclosure sizes against their residents (plan slot size; residents today in the real voyage; the plan's own count at a
year, `zoo-types.ts`):

| Type | Plots | Plot (m) | Capacity | Residents at a year | Note |
|---|---:|---|---:|---:|---|
| aviaries | 7 | (block) | 40 | 359 | the validator warns: past its room |
| savanna_paddocks | 3 | 27.7 × 40.5 | 24 | 100 | past its room |
| bears_wolves | 3 (+ a spare) | 18 × 24 | 8 | 44 | past its room; 432 m² for 8 bears or wolves |
| small_mammals | 3 | 11.7 × 12 | 16 | 80 | past its room |
| childrens_farm | 2 | 26.4 × 12 | 30 | 81 | past its room |
| aquarium | 2 (one hall) | 16.7 × 23 each | 60 | 112 | |
| reptile_house | 3 | 12.2 × 23 | 40 | 99 | |
| primate_house | 4 | 16.3 × 23.5 | 16 | 62 | |
| hoofstock_paddocks | 3 | 26.9 × 24.5 | 18 | 47 | |
| big_cats | 2 | 18 × 24 | 6 | 10 | |

The plots alone are 1.82 ha (safari aside, 0.85 ha); with 4 m between each and the next they need 2.48 ha before paths,
in a zoo area of 2.97 ha. That is why they touch: there is no room for the gaps.

**The aquarium.** One hall, 33.3 × 22.6 m, on the two aquarium plots, walls 0.3 m from reptile_house-1, its front 3.2 m
from the owl and raptor aviaries, two tree crowns over its glass (1.3 and 2.8 m). Its tanks and the 37 residents of the
real voyage (`aquarium-1` 34, `aquarium-2` 3), by the scene's own rule (`hallTankOf`):

| Tank | Glass (m) | Residents | Biggest |
|---|---|---:|---|
| ocean | 18.9 × 20.2, 7.5 deep | 5 | dugong 2.7 m, European sturgeon 2.5 m |
| river tunnel | 5.1 × 20.2 | 10 | alligator gar 1.6 m, paddlefish 1.3 m, 3 giant gourami |
| reef wall | 7.3 × 5.4 (drawn) | 12 | bamboo shark 0.9 m, octopus 0.9 m, moray 0.75 m |
| reef (small) | 3.5 × 2.8 | 6 | |
| fresh (small) | 3.5 × 2.8 | 3 | |
| jelly cylinder | 6.4 across | 1 | |

Every body fits its tank (`fitsSwim`), but the plan's year count is 112, three times today's: the reef wall at 12 already
holds about 10 % of its floor in bodies, the tunnel 7.5 %. Stills: `stills/town-aquarium.jpg`.

**Houses and trees** (415 plan trees, 372 of them full trees):

- trunk inside a building: 0; trunk within 2 m of a home's footprint: 4 (crowns 0.1–0.6 m over the roof);
- crowns over a zoo house's roof: 4 (primate_house-1 1.7 m, nocturnal_house-2 **4.9 m**, the aquarium 1.3 and 2.8 m);
- crowns over an enclosure's fence: 14;
- what the owner sees in the gardens (`stills/town-houses-trees.jpg`): garden trees planted on the boundary fence between
  two gardens, their crowns over both gardens and the back of the semi. The plan keeps a trunk off the house but not off
  the fence or a neighbour's roof, and the drawn crown is wider than the plan's 85 % leaf radius.

**Farm pens:** one pair under 2 m (the rural orchard and the farmyard run, 1 m). The farms' plots are clear.

**Roads** (54 street ends, towpaths and zoo paths aside):

| What | Count | Where |
|---|---:|---|
| clipped L-corner: two streets end at one point, the outside square is not paved | 7 corners (14 ends) | Sea View × Sea View South, West Street × West Street South, Tower Row's two ends (the owner's screenshot: `stills/town-downtown-corner.jpg`, the same notch), Country Lane × Rural Lane, Farm Road × the east farm track, Farm Road × the safari drive |
| a carriageway ending in grass | 11 | High Street (west, −166, 34), High Street East (`stills/town-highstreet-east-end.jpg`), Mill Lane (west), Mill Lane East, Harbour Road (both), Bay Road, Park Road (north), Country Lane (west), the safari drive, the rural lane's south end |
| a track or path ending | 8 | the safari loop and gate road, two rural tracks, Market Walk, Church Walk (these end at a yard, a square or a gate: right, but drawn with a flat cut) |
| ends at the water | 2 | the quay (right) |

The cause of the notch, in code: every street is a strip along its line, cut flat at its ends (`render/streets.ts`,
`street-clip.ts`). A T or X junction is handled (the side road gives way), but where two streets *end* at the same point
nothing fills the outside of the corner: half a carriageway plus a pavement, about 4.8 m square, is left as grass.

### 1.2 The wild island (`maps/wild-now-biomes-problems.jpg`)

![wild biomes now](maps/wild-now-biomes-problems.jpg)

White = snow (ground over 52 m); red dots = cold ground within 40 m of a hot zone; the red ring = the crater; cyan = the
falls; yellow = the jungle stand; the black line = the spine.

**Land per biome** (2 m grid, the zone with the most weight), with the real voyage's wild residents:

| Zone | Land | Residents | Per ha |
|---|---:|---:|---:|
| rainforest | 2.42 ha | 215 | 89 |
| river and lake | 1.39 | 192 | 138 |
| woodland | 1.37 | 178 | 130 |
| grassland | 2.15 | 164 | 76 |
| wetland | 0.74 | 79 | 107 |
| seashore | 0.83 | 50 | 60 |
| desert | 1.35 | 33 | 24 |
| mountains | 1.54 | **2** | 1.3 |
| polar | 0.35 | **0** | 0 |
| (sea: coral reef 13, open ocean 4) | | | |

**Hot against cold:**

- **Snow and the polar cove touch the hot zones.** Of the cold cells (polar zone, or ground over 52 m, sampled every
  4 m), 181 lie within 40 m of a hot zone: the polar cove **within 20 m of the desert** (23 cells), the crater's snow
  rim 20–40 m from the rainforest (106 cells, 3 under 20 m), the east summit's snow 20–40 m from the desert (24).
- The steepest temperature fall on land is **0.48 in 10 m** (the crater's outer wall at −75, −193): the whole range
  from tropical to icy is 1.0.
- `stills/wild-ne-desert-snow.jpg`: a snowy summit standing straight on desert sand, conifers on the sand.
- `stills/wild-polar-cove.jpg`: the polar cove is a white patch on a sandy beach, temperate trees on its slopes.
- Transitions are 15–47 m everywhere (`summary.ts`); polar to woodland 17 m.

**Where the primates live.** 16 wild primates, all in the rainforest (siamang, chimpanzee, western gorilla, three
langurs, toque and pig-tailed macaques, capuchin, howler, titi, squirrel monkey, marmoset, two lemurs), plus a hamadryas
baboon in the grassland. The rainforest is 2.42 ha; the jungle stand (`jungle.ts`) is a 34 m circle, 0.36 ha, round
their homes. From above (`stills/wild-top.jpg`) the rainforest reads as bare brown ground with palms; close to
(`stills/wild-jungle.jpg`) as thin straight trunks and broad crowns on a bare floor: no buttresses, no lianas, no
understorey, no emergent layer. The scene has two rainforest tree models (`emergent-a`, `emergent-b`) and three palms.

**Where the cold species live.** Nowhere on the wild island: the real voyage has **no polar resident on the wild island
and two in the mountains** (a wall lizard and a bar-headed goose). The voyage's cold kinds are elsewhere by the
server's routing: King and Gentoo penguins and a barnacle goose (zone polar) in the zoo's pools and aviaries; Andean
sparrows, ravens and jackdaws (zone mountains) in the town as urban wildlife. So the snow is empty today because of who
has arrived and where the server sends them, not because of the ground. A snow biome is still needed: for the look,
for the next cold arrivals, and because the mountains' 1.54 ha are the island's least used land.

**The volcano and the falls.** The crater (`crater.ts`: middle −84, −132, rim 44 m, lake at 53.6 m) stands **28 m off
the spine's line** (north of it, seaward), at the island's north-west corner, its cone adding 36 m of coast behind it
(`coastRadius` bump at 327°). The falls (`falls.ts`) do have a source: the crater lake drains through a breach and an
outlet to a 52.4 m lip, falls to a plunge pool at 24.9 m, and the pool feeds the river's spring at 21 m, then the lake
(6 m), the wetland and the estuary. What reads as random (`stills/wild-volcano-falls-south.jpg`, `wild-top.jpg`): the
cone is a lone lump at the corner, far bigger than the spine beside it, which barely reads as a range; the snow is a ring
on its rim only; the falls are a sheet on its front with jungle below; nothing leads up to it.

---

## 2. Every consumer of island geometry

### 2.1 Engine (the app repo `supabase/functions/`, voyage-world on the VM)

| Consumer | What it reads | On a resize |
|---|---|---|
| `_shared/ark-positions/positions.ts` (byte-identical web copy `src/ark-scene/positions/positions.ts`) | the zone slot atlas: per island, per zone, lists of cells, recipes, species → sheets, a walk mask; `homeOf`, `homeCentre`, `forayAt`, `reachable`, `placeYoung` | **atlas.json regenerated** on the new world (`scripts/ark-positions-atlas.mts`), **POSITIONS_VERSION 5**, contract.json regenerated there; `slot % n` makes every stored slot valid in either atlas (rollback-safe) |
| `voyage-world/handler.ts` `loadWorldInputs`, `planEncounterTick`, `attachPositions` (pc-engine-plan) | the atlas (decoded once), the places (`voyage_animal_place` slots), forest stands, hunt geometry; breeding needs both homes joined in the atlas's mask | picks the atlas **by `voyage_config.world_layout`** (new); nothing else |
| `_shared/ark-positions/release-path.ts` (LOCATION M5) | where a released animal is: from its old place to its home | unchanged rule; reused for the relocation walk (§3.4) |
| `hunt-geometry.json` (`scripts/ark-hunt-geometry.mts`, decision 500) | per-kind strike and lean lengths measured on the scene | regenerated (it measures on the world's samplers) |
| `forestry.ts` + `forest-stands.json` (`scripts/ark-forest-stands.mts`, decision 379) | logging stands from the wild decor | regenerated (new decor) |
| `town-reach.ts` + `town-reach.json` (`scripts/ark-town-reach.mts`) | the town's reach mask | regenerated (new plan) |
| player control (`ark-control/`, the VM's `ark-control` image): `scripts/ark-control-bake-atlas.mjs`, `src/ark-control/terrain.ts` (format 3) | 1 m walkability cells of each island from the scene's samplers | rebaked; the cache key is the bake bundle's sha, so any sampler change makes a new key by itself; the VM must bake (its `heavy.sh`) before the switch flips |
| ecology rules (`_shared/ark-ecology/rules.ts`) | zone **labels** only: `REGION_OF` (rainforest/woodland → forest, mountains/polar → high_cold…), ambient food by zone, D12 hunt regions | **unchanged** (no new zone ids, §2.3) |
| `voyage_route_v1`, `voyage_zoo_enclosure_pick` (DB) | island, area and enclosure **ids** by species | **unchanged**: every zoo enclosure id, household id and farm id is kept; only where their plots stand moves |
| thrive (`ark-step-thrive.ts`, `voyage_step_thrive_facts_v1`) | steps worked, not ground | unchanged |

### 2.2 Scene (landing `src/ark-scene/`)

| Area | Files | On a resize |
|---|---|---|
| world switch | `world.ts` (`setArkWorld`, live bindings: ZONE_SITES, LAKE, RIVER, RIVER_UPPER, VISITOR_LANDING, TERRAIN_HALF/SEGMENTS, WORLD_RADIUS), `islands/wild/world-v2.ts`, `islands/wild-default.ts` (`ARK_LIVE_WILD_ISLAND`, a client constant today), `islands/archipelago.ts` (chooses before import) | a `v3` world beside `v2`, chosen **from the snapshot's config**, not a client constant |
| wild generator | `islands/wild/frame.ts` (WILD_HALF 264, 480 segments, 10 × 10 chunks), `fields.ts`, `biomes.ts`, `crater.ts`, `falls.ts`, `ground.ts`, `terrain-cache.ts`, `jungle.ts`, `reserves.ts`, `zone-sites.ts`, `sites.ts`, `map-sampler.ts`, `map-v2.ts`, `scenery.ts`, `decor-v2.ts`, `validate.ts`, `summary.ts`, `render/*` | v3 copies or v3 branches (v2 stays byte-identical: its tests hash it) |
| the frame and views | `islands/index.ts` (`ARK_ISLANDS`, `wildReachToward`, the town's origin = wild reach + 250 m strait), `islands/views.ts` | the town's origin moves out about 55 m; views refit (the tests project the coasts) |
| scenery and solids | `decor.ts`, `tree-pick.ts`, `asset-trees.ts`, `tree-spacing.ts`, `rock-layout.ts`, `collide/colliders.ts`, `grounding/drawn-ground.ts`, `reef.ts`, `sea-depth.ts`, `water-level.ts`, `snow.ts`, `terrain.ts` (snow line per world) | follow the switch; new tree kinds (§3.3) |
| town | `islands/town/plan.ts` (TOWN_CHUNKS 12, coast lobes, streets, zoo slots), `areas.ts`, `zoo-types.ts`, `aquarium-hall.ts`, `tanks.ts`, `trees.ts`, `solids.ts`, `colliders.ts`, `sampler.ts`, `placement.ts`, `chunks.ts`, `prebuild*.ts`, `street-clip.ts`, `render/streets.ts`, `render/*`, `reach-mask.ts`, `dome*.ts`, `safari.ts`, `rural.ts`, `zoo-swing.ts` (primate hall limbs), `penguin-pool.ts` | **116 files import `plan.ts`**: the plan's exported names and shapes stay; ids stay |
| streaming and chunks | `streaming/*`, `islands/town/chunks.ts`, `islands/wild/frame.ts` | more chunks; tiles all under 11 m of sea are not built |
| LOCATION | `continuity.ts` (the guard), `plan-hold.ts`, `live-journeys.ts`, `/api/ark/now` | the relocation walk is a journey; the guard is the safety net only |
| practice | `src/ark-practice/*`, `src/ark-control/*` | the rebaked atlases |
| tests that pin numbers | `ark-wild-island`, `ark-wild-frame`, `ark-wild-scenery`, `ark-wild-map`, `ark-town-island`, `ark-positions`, `ark-town-reach`, `ark-release-path`, `ark-control-atlas`, `ark-aquarium-hall`, `ark-zoo-*`, `ark-town-street-*`, `ark-rural` … | v2 tests keep passing on v2; v3 gets its own records |

### 2.3 What must change server-side, exactly

1. **No new zone ids.** The zone is a species' catalogue label (`voyage_species`, 11 wild zones and `farm_garden`), read
   by the ecology rules, the routing, the food links, the hunt regions, the clients' labels. A jungle is the rainforest
   zone done properly; snow, tundra and alpine are the mountains and polar zones done properly. Adding zone ids would
   be a catalogue migration and a change to every rule table for no gain in where an animal lives.
2. **Sub-biomes in the atlas.** Where a species lives *inside* its zone is the atlas's per-zone cell lists and each
   species' sheet (band, water, roost, enclosed, flies, aquatic). v3 adds a **habitat band** to each cell (canopy,
   understorey, floor, gap edge; montane, alpine, snowfield, tundra, ice), and each sheet asks for the bands its kind
   lives in (an arboreal primate: jungle canopy cells; a snow leopard or a pika: alpine and snowfield; a lemming or an
   arctic fox: tundra). The engine reads homes from the same atlas (`homeOf`), so jungle and snow species are housed
   and hunt correctly on the server with no other engine change. This is the atlas format's own change: **positions.ts
   and atlas.json together, POSITIONS_VERSION 5**, contract.json regenerated in the app repo, PIN.json re-pinned.
3. **The switch.** `voyage_config.world_layout` (`v2` | `v3`, with `world_layout_at`, the switch's epoch ms):
   voyage-world loads atlas v4 or v5 by it; the snapshot carries it to every client, so the page and the apps choose the
   world from the server (today the page's `ARK_LIVE_WILD_ISLAND` constant does).
4. **Regenerated, copied into the app repo:** atlas.json, hunt-geometry.json, forest-stands.json, town-reach.json; the
   VM rebakes the control atlases. **Deployed functions:** voyage-world (and the ecology harness's fixtures). **No
   migration** beyond the config key (a JSON key in `voyage_config`; the DB rows of `voyage_animal_place` keep their
   slots).
5. **Polar shore (owner's ruling, 2026-12-01, through coordinator 70):** wild-caught cold kinds (penguins, polar geese
   and the like) live free on the new polar shore and ice shelf; captive ones stay in the zoo.
   - **`voyage_route_v1` needs no change for it.** Its rules (app repo `20261117110000_voyage_islands_route.sql`, as
     written at 219d315a1) send a capture to the zoo only by its setting (`p_setting IN ('Zoo', 'Captive')` → `town/zoo`,
     rule `setting`); pet, livestock, `farm_garden` and built-up-phrase kinds go to the town; **everything else is rule
     `wild`: island `wild`, its species' zone**. A wild-caught King penguin (zone `polar`) is already routed to the wild
     island's polar zone. The real voyage's four cold birds in the zoo (King, Gentoo and Humboldt penguins in
     `penguin_seal_pools-1`, a barnacle goose in `aviaries-2`) are there by their captures' Zoo/Captive setting: they stay,
     as the ruling says. Check before the flip (read-only): `select a.id, s.slug, r ->> 'rule' from voyage_animals a ...
     cross join lateral voyage_route_v1(<setting>, <look>, <kind>, a.zone) r where a.zone = 'polar'` gives `setting` for
     every polar animal in the zoo, `wild` for the rest.
   - **What changes is where the wild island houses them** (this lane, v3): on v3 the cold sea off the north shore and in
     the cove (temperature under 0.47, within 48 m of the coast) is the polar zone's water (`islands/wild/map-sampler.ts`
     `POLAR_SEA_T`), so the polar zone's homes are its tundra, its shore, the ice shelf and that water; on v2 its seals and
     auks were borrowed into the open ocean's far corner. Measured on v3 (`placeWild`, slots 0–5, all 27 polar kinds of the
     catalogue): tundra 58, polar shore 50, polar sea 24, ice 18, the crater lake 6 (the Arctic char), open sea 6 (the
     bowhead whale, in the whales' water). The habitat bands `polar_shore`, `ice`, `polar_sea`, `tundra`
     (`islands/wild/habitat.ts`) go into atlas v5's cells in stage 5; a penguin's sheet asks for `polar_shore`, `ice` and
     `polar_sea` (it swims from the shore), a polar goose's for `polar_shore` and `tundra`.
   - **Only if the owner later wants captive cold kinds freed too** (not asked): that would be a new branch in
     `voyage_route_v1` before the setting rule (`ELSIF p_setting IN ('Zoo', 'Captive') AND p_zone = 'polar' AND
     voyage_config.world_layout = 'v3'` → wild), plus a move for the animals already in the zoo. Not proposed.
6. **Optional, later:** a real habitat-fit score (a home cell's band against the species' microhabitat tags feeding
   thrive) does not exist in the engine today. It is not needed for the layout; if the owner wants it, it is its own
   engine lane.

Scene-only: the town's look and layout (the town has no position atlas: its spots come from the plan, the enclosure,
household and farm ids stay), the roads, the trees' models, the aquarium hall, the waterfall's mesh, the stills.

---

## 3. The plan

### 3.1 The wild island, v3

![proposed wild island](maps/wild-proposed-v3.jpg)

**Size: 12 × 12 chunks (633.6 m square), land about 21 ha (now 12.0), peak about 100 m.** Why this size:

- the biomes it must hold, at the densities the island has today (75–140 animals a hectare where it works): lowland
  jungle 4 ha (the rainforest's 215 residents at 54 a hectare, the primates' core 0.4 ha in it), dry forest 1.2,
  savanna and grassland 3.0, desert 1.5, temperate woodland 2.0, river, lake and wetland 2.5, coast 1.5, montane forest
  1.5, alpine 1.0, snow, glacier and tundra 1.5, the polar shore and cove 0.8: about 20.5 ha;
- transitions of 40–80 m (now 15–47), with at least three bands between hot and cold: at the island's scale an animal
  walks 40 m in under a minute, and from the default views a 60 m band is a clear colour change;
- 14 × 14 (739 m, about 31 ha) would cost more than the low tier's memory allows (§3.5); 11 × 11 leaves no room for
  three bands on the cold side;
- 60–80 m of its own sea all round, as now (the lagoon, the kelp, the whales' drop-off in the strait).

**The layout, by real-world logic** (north is cold, south is warm; the wind and the rain come from the west):

- **The spine** runs west to east across the north, a real range now: crests 40–60 m, cols between, spurs down to the
  south. **The volcano is its highest summit**, in the middle (about −20, −170), a stratovolcano of about 100 m with
  the caldera lake (about 55 m) the owner asked for; lava flows down its east flank, its snow on the north face and
  the rim, cinder and bare rock above 80 m. The coast bump behind it goes.
- **The cold side**, north of the spine, coldest at the north coast: glacier and snowfield on the north face (over
  60 m, or over 48 m on a north face), alpine meadow and scree below it, then a **tundra plateau** (low, open, mossy,
  boulder fields, dwarf willow) down to the **polar shore**: the cove with its ice shelf and floes, now under a cold
  shoulder of land, not beside a beach.
- **The south face of the spine** steps down: alpine meadow (45–60 m), montane conifers (28–45 m, snow-laden in winter),
  then the foothills' temperate woodland round the lake in the central valley.
- **The wet west**, windward: cloud forest on the spine's western foot, then **lowland jungle** over the west and
  south-west to the lagoon: tall emergents, a closed canopy, lianas, an understorey, treefall gaps for the swingers
  (the jungle lane's gaps, kept), the primates' core in its middle.
- **The dry east**, in the lee: dry forest south of the lake, savanna and grassland across the east, **desert in the
  south-east** by the sea, the warmest and driest corner, **at least 250 m from any snow**.
- **Bands**: hot (desert, grassland, rainforest) never within 120 m of cold (snow, tundra, polar), with temperate,
  montane or dry forest between; every ecotone 40–80 m (soft-max softness raised, temperature falling no faster than
  0.06 in 10 m on any land, now 0.48).
- **The town side** (compass 67.5°) stays beach and dunes (decision 141).

**The water.** One river, from the crater lake through the breach to the **falls on the volcano's south face**: a 30 m
basalt step (columnar jointing, ledges, a horseshoe lip about 20 m across), a plunge pool, then the river down the
central valley to the lake, out through the wetland and the floodplain to the mangrove estuary on the south-west coast.
Snowmelt rills on the crater's inner walls (`render/falls.ts` has them) and a second, small cascade off the glacier into
the crater make the source visible from the default views. The water is level or falling all the way, as now.

**Trees per biome** (coordinator 2026-12-01; the collision is PRACTICE-PEN's, the models and the layout are this lane's):

| Biome | Trees (now) | v3 |
|---|---|---|
| lowland jungle | emergent-a/b, palms | **emergent with buttress roots** (Tripo, 2 variants), the canopy layer (emergent-b, young), **liana curtains** between crowns (one instanced strip model), palms at the edges, ferns and broadleaf understorey |
| cloud forest | — | emergent-b with moss tint, tree ferns |
| dry forest | — | acacia-b/c, a deciduous broadleaf (oak tinted dry) |
| savanna | acacia | acacia, a baobab-form (Tripo, optional), termite mounds |
| desert | — | sparse acacia, desert shrubs (town's `desert-plants.ts` models) |
| temperate woodland | oak, birch, beech | as now |
| montane | pine, spruce | spruce and pine, **snow-laden by `snow.ts` cover** (no new model) |
| alpine | — | **krummholz** (dwarf spruce, the spruce model scaled and bent), juniper shrubs |
| tundra | — | dwarf willow and birch shrubs, mosses, lichen rocks (floor plants) |
| mangrove estuary | mangrove-a/b | as now |

### 3.2 The town, v2 layout

**Size: 14 × 14 chunks (739 m square), land about 23 ha (now 18.9).** Where the land goes: the zoo grows west over its
current lawn and the dome's lobe (the dome moves 60 m further west on a bigger lobe), +1.6 ha; the aquarium hall +0.13;
the shore road +0.4; the gardens' slack +0.3. Tiles all under 11 m of sea cost nothing (`render/index.ts`), so only the
new land's chunks cost.

**The zoo** (ids, types and counts unchanged; plots move and grow):

- **4 m at least between any two enclosures, fence to fence**; 4 m visitor paths in front, a 3 m keepers' path behind
  every row; zoo houses as separate buildings, 6 m apart; no spare plot laid over another (the bears_wolves-4 overlap
  comes from `zooLayout` putting a spare on a type's plot: spares get their own ground).
- **Sized for the residents at a year** (`zoo-types.ts` year counts), by area per resident from the true-scale lengths
  (about 8 × body length² per resident for walkers, a floor of the type's present footprint):

  | Type | Plot now (m) | Proposed (m) |
  |---|---|---|
  | bears_wolves | 18 × 24 | 32 × 36 |
  | big_cats | 18 × 24 | 28 × 32, the high platform kept |
  | hoofstock_paddocks | 26.9 × 24.5 | 36 × 30 |
  | savanna_paddocks | 27.7 × 40.5 | 36 × 48 (the safari takes the giants) |
  | primate_house | 16.3 × 23.5 | 22 × 28 (the glazed hall and an outdoor island) |
  | reptile_house | 12.2 × 23 | 16 × 24 |
  | small_mammals | 11.7 × 12 | 16 × 16 |
  | childrens_farm | 26.4 × 12 | 30 × 18 |
  | aviaries | a block of 64 × 64 | 7 flights 16 × 22 each, 4 m apart (and the dome) |

- **The aquarium**: a hall of its own, about 56 × 36 m and 14 m high, 8 m clear all round, on the zoo's entrance plaza:
  the ocean tank 30 × 20 m and 8 m deep (the dugong, sturgeon, sharks, turtles), the reef wall 24 m long, the river
  tunnel 30 m, the jelly cylinder, 4 small tanks (fresh, reef, cold water, a touch pool). Room for the year's 112 at
  under 8 % of each floor. The two aquarium enclosures keep their ids and share it, as now.

**Houses and gardens**: every garden tree's trunk at least its crown's drawn radius from any roof (its own and the
neighbour's) and 1.5 m from a boundary fence or hedge; no tree on a fence line; street trees only in their pits (as
now). The plan's crown radius becomes the drawn crown's (measured from the model at its scale), not 85 % of it.

**Roads: one network** (a graph of nodes and edges in the plan; the renderer draws nodes):

- every street end is one of: a **junction** (T or X, as now), a **filled corner** (two streets ending at one point:
  the outside quarter drawn as a kerb radius of 6 m on roads, 3 m on lanes, the pavement following it), a **turning
  head** (a hammerhead or a 9 m-radius turning circle where a road must end), or a **destination** (the quay, a car
  park, a farm yard, the safari gate);
- **a shore road** joins the east ends (High Street East, Mill Lane East, Harbour Road East, Bay Road) along the east
  coast to the rural lane; **a west road** joins High Street and Harbour Road's west ends to Sea View; Park Road's north
  end meets Country Lane in a T; Country Lane's west end runs into the zoo's car park;
- a test: no street end in grass, every corner filled, every carriageway end at a node.

### 3.3 Tripo: the test meshes and the pieces

Four text-to-model tests (Tripo v2, `bakeoff-client/1.0`), **120 credits, $1.20 of the $15 scenery cap** (logged in
`pets/bakeoff/spend.log` and the VENDORS.md table). `stills/tripo-test-meshes.jpg`:

![tripo tests](stills/tripo-test-meshes.jpg)

| Piece | Triangles (asked) | Verdict |
|---|---:|---|
| waterfall cliff | 12,002 | **not usable as made**: a spire, not a horseshoe, with water painted into its texture. The cliff stays procedural (`falls.ts` skin, already shaped to the ground); Tripo makes its dressing: 4–6 basalt column blocks and ledge boulders, instanced along the face |
| aquarium hall | 14,956 | **not usable**: a malformed hall with a stray arch structure. The hall stays procedural (`render/aquarium-hall.ts`: its tanks are the scene's own geometry and must stay so); Tripo, if anything, for its entrance canopy |
| semi-detached house | 3,998 | **good**: reads as the town's semis, in the scene's style. But the town's houses are procedural with lit windows per household (people implied, §4 of town-island.md): a Tripo house loses that. Use for landmarks only (the town hall, the station, the mill), not the 72 homes |
| jungle tree (kapok) | 4,786 | **good**: buttress roots, lianas, an umbrella crown. The jungle's emergent at LOD0 after decimating to about 1,500 triangles; LOD1 about 300; far, the instanced crown impostor the forest fill already uses |

**The pieces for Phase 2** (about 12 more meshes, about $4–6 of the cap): the jungle emergent (2 variants), a liana
curtain strip, basalt column blocks and ledges for the falls (3), lava-flow rocks (2), a tundra boulder set, krummholz
(optional, else the spruce bent), a baobab (optional), 2 landmark buildings. Each one:

- decimated to its tier's budget (LOD0 ≤ 1.5 k triangles for anything drawn more than 20 times, ≤ 4 k for a landmark);
- its 2K texture packed into a shared atlas per biome (one material, one program);
- instanced (one call per kind per LOD per pass);
- a collision shape authored with it: a trunk capsule and buttress boxes for trees (handed to PRACTICE-PEN, who owns
  trunk collision), convex boxes for rocks and buildings into `collide/colliders.ts` and `islands/town/solids.ts`.

### 3.4 Migration: no teleport, one switch, a rollback

- **One switch**: `voyage_config.world_layout` (`v2` → `v3`) with `world_layout_at` (epoch ms). The engine and every
  client read it; the town's v2 layout rides the same switch (one release, one flip).
- **At the switch**, every wild animal's home changes (atlas v5). The relocation is **a planned walk**, the same for
  the engine and every viewer: a pure function of (old home, new home, `world_layout_at`, id), on LOCATION's
  release-path rule (`release-path.ts`, the one rule the engine and every viewer already call for a released animal).
  Each animal starts at its v2 home carried into v3 by its zone's correspondence (each zone's v2 core mapped onto its
  v3 core, so a jungle monkey starts in the jungle), and walks, flies or swims home over the first Ark day, staggered
  by id, nocturnal kinds at their dusk. While it walks, the engine hunts and is hunted at its walking position (the
  release path's own answer), so the server and the picture agree.
- **The frame of the switch**: the world cannot morph live. A page open across `world_layout_at` sees it in the
  snapshot, flies out to the archipelago's far view (map style, animals as dots, about 2 s), remounts on v3 and flies
  back in; every animal is drawn at the start of its walk, so nothing jumps. A page opened later mounts on v3 at once.
  LOCATION's continuity guard stays the safety net; it should report zero interventions over the switch (a test and a
  live probe).
- **The town**: enclosure, household and farm ids stay, so every town animal keeps its place's id; its spot moves with
  its plot. The same walk rule moves it (inside the zoo, along the new paths).
- **Rollback**: set `world_layout` back to `v2`. Atlas v4 stays in the function and the page; `slot % n` makes every
  slot written under v3 (births, arrivals) valid in v4; the same walk runs in reverse.

### 3.5 Performance budget

Measured today (wild v2, phone profile 4× CPU, 360 × 800, the live 3,145 animals; town on the same profiles,
`town-draws-2026-11.md`): low tier heap 361 MB of its 384, GPU 126 of 192, 60 fps; medium 439 of 512, 127 of 320, 54 fps;
all draw calls on the low tier's default view 203 (town 77 of them); the town's low view 185 k triangles.

What v3 adds, and what pays for it:

| | High | Medium | Low |
|---|---|---|---|
| ground tiles (12 × 12 vs 10 × 10; the town 14 × 14 vs 12 × 12, sea tiles not built) | +44 % tile count drawn near, far tiles map-style | same | far tiles at half resolution |
| scenery instances (+75 % land, same density per hectare) | buffers +6 MB | +6 MB | the fill tier's share as now (60 % trees) |
| new kinds (jungle emergent ×2, lianas, basalt, lava rocks, tundra set, krummholz) | +8 calls, +16 with shadows | +8, +12 | **+6** |
| triangles in the jungle view (150 emergents near: LOD0 1.5 k, LOD1 0.3 k) | +0.20 M | +0.12 M | +0.06 M |
| the atlas (2.3 MB → about 4 MB JSON, parsed in the places worker) | +3 MB heap in the worker | same | same |
| **paid back by** | — | dropping the workbench renderer from the page's chunks (not on its path), ground heights as Int16 | the same, plus far chunks' decor released after 6 s like the ground |
| **budget, v3** | ≤ 460 draw calls, ≤ 1.4 M tris, 16.7 ms | ≤ 230 calls, ≤ 0.7 M tris, 16.7 ms desktop / ≤ 25 ms phone | **heap ≤ 370 MB of 384, GPU ≤ 140 MB, ≤ 215 calls, ≤ 0.45 M tris, ≥ 50 fps on the phone profile** |

The gate for every stage: `scripts/ark-runtime-measure.mjs --islands --world v3 --prebuild` on the phone profile at
low and medium, against v2's numbers measured in the same run (the Mac's load moves both).

### 3.6 Lanes, order and estimate

| Stage | What | Files | Collides with | Days |
|---|---|---|---|---:|
| 1 | the switch: `world_layout` in the snapshot; `setArkWorld("v3")` from it; the v3 world record | `world.ts`, `islands/archipelago.ts`, `wild-default.ts`, `islands/index.ts`, `views.ts` | **LOCATION** (archipelago, `/api/ark/now`), PC-HOSTING (the control server's config) | 0.5 |
| 2 | the v3 wild generator: frame, coast, spine and volcano, crater, falls, river, climate and bands, zone sites, reserves, the validator at 0 failures, v2 byte-identical | `islands/wild/*` (v3 branches or a `v3/` folder) | **PC-LIVE-TERRAIN / PC-EDGES** (they read the samplers; their atlas re-keys itself) | 2 |
| 3 | v3 scenery per biome: the jungle, the snow, the tundra, the Tripo trees and rocks with LODs, liana strips, snow-laden conifers | `decor-v2.ts`, `tree-pick.ts`, `asset-trees.ts`, `jungle.ts`, `snow.ts`, `public/ark/assets/v1` | **SHADOWS** (tree and rock shadows), **PRACTICE-PEN** (trunk collision: they take the trunk shapes) | 2 |
| 4 | the town v2 layout: the bigger square, the zoo grid at 4 m, the aquarium hall, gardens and trees, the road network with corners and turning heads | `islands/town/plan.ts`, `areas.ts`, `zoo-types.ts`, `aquarium-hall.ts`, `trees.ts`, `street-clip.ts`, `render/streets.ts`, `dome.ts`, `safari.ts`, `rural.ts` | **ZOO-FIX** (aviary rooms, the primate hall's limbs, the dome's boardwalk all hang off plot boxes), **the bake-off's peafowl-scene** (zoo aviary plots), LOCATION | 3 |
| 5 | the server's data: atlas v5 with habitat bands + POSITIONS_VERSION 5, hunt-geometry, forest-stands, town-reach, the control atlases; the app repo's copies and contract (through the coordinator; this lane never edits ~/AnimalDex) | `positions/*`, `scripts/ark-positions-atlas.mts`, `ark-hunt-geometry.mts`, `ark-forest-stands.mts`, `ark-town-reach.mts`, `ark-control-bake-atlas.mjs` | the encounter lane (POSITIONS_VERSION), PC-HOSTING (the VM's bake) | 1 |
| 6 | migration: the relocation walk on the release path, the switch's remount, rollback; the gates (tests v2 and v3, tsc, lint, collide audit, the map validator on the live voyage, the phone profile per tier, stills of every circled problem before and after) | `live-journeys.ts`, `continuity.ts` (read only), `positions/release-path.ts` (with LOCATION) | LOCATION | 1.5 |
| | | | | **10** |

Stages 2–3 and 4 can run side by side (different files); 5 needs 2–4; 6 needs 5. Every stage merges behind the switch
off, so v2 keeps drawing exactly as today until the coordinator flips it.

### 3.7 For the coordinator to decide

1. The sizes: wild 12 × 12 chunks (about 21 ha), town 14 × 14 (about 23 ha).
2. No new zone ids; sub-biomes as atlas habitat bands (POSITIONS_VERSION 5).
3. The volcano moved onto the spine's middle (the crater's animals move with it on the walk).
4. Tripo for trees and rock dressing only; the cliff, the aquarium hall and the 72 homes stay procedural.
5. The owner's routing question (§2.3.5): should wild-caught polar kinds go to the new polar shore?
6. Whether Stage 4's zoo grid waits for ZOO-FIX to land (its aviary rooms and the primate hall's limbs are drawn from
   the plot boxes this stage moves).

## 4. Phase 2 progress (lane WORLD-WILD, stages 1–3)

Branch `world-layout`, behind the switch: absent or `v2` is today's island, byte for byte (`ark-world-v2-identical`:
every v2 source fingerprinted at 7bd25138, also after v2 → v3 → v2). `?wild=v3` on the page shows v3.

**Stage 1, the switch** (4cbe31cd): `setArkWorld("v3")`, `arkWildWorld()` for every "bigger wild island" branch, the
wild layout switch (`islands/wild/layout.ts`), the snapshot's `world_layout {layout, at}` (PROPOSED, not yet sent by
the server) read by `arkWildIslandFor` (`?wild=` > the page's setting > v3 once `at` has passed > the live default).

**Stage 2, the v3 generator** (4cbe31cd), measured (`scripts/ark-wild-layout-measure.mts`): 20.6 ha of land; the
crater on the spine's middle (0 m off it, peak 97 m); falls 27.5 m; hot ground 150 m from the polar zone and 131 m
from the drawn cold band (0 cells under 120 m); steepest temperature fall 0.046 per 10 m; ecotones rainforest/woodland
~50 m, grassland/woodland ~61 m, desert/grassland 43 m; bands (ha) jungle 3.2, temperate ~3.4, dry forest ~1.8,
savanna ~1.8, desert 1.4, montane 1.5, cloud forest ~1.1, tundra 0.6, polar shore 0.5, glacier 0.17, ice 0.15,
snowfield 0.2; the validator at 0 failures (2,232 species). **Short of the plan:** the jungle is 3.2 ha, not 4.

**Stage 3, part 1** (3afd4436):
- Snow by aspect (64 m south, 48 m north) in the shader, `snow.ts`, the rocks' dusting and the bands.
- The jungle is the whole jungle band (744 trees, 6 gaps), palms at its edges only.
- **The kapok is procedural, not Tripo.** The Tripo test kapok (§3.3) was made into the library's format
  (vertex-coloured, wind weights, 4 levels): its trunk and plank buttresses held at 3 k triangles, but its crown
  (thin double leaf sheets) broke into dark shards at every budget tried (3 k / 900 / 300 and 1.5 k / 420 / 160). The
  kapok is `trees.py` `kapok` instead (two variants): the emergent's crown on a taller trunk with 7 plank buttresses
  and lianas, the library's own leaves, wind and attach points. v3's rainforest giants and the jungle's first
  layer are kapoks (17 + the jungle's).
- **PRACTICE-PEN's data**: `src/ark-scene/trunk-shapes.ts` (`TRUNK_SHAPES`, `placedTrunkShapes`): each kapok's
  trunk radius and buttress fins as boxes (`trunk-shapes/<id>.json`, measured by `scripts/ark-assets/trunk_shape.py`);
  every other library tree, the manifest's trunk radius.

**Stage 3, part 2** (this commit):
- **The basalt dressing round the falls** (ruling 4): three Tripo text-to-model rocks (basalt columns 6 m, a ledge
  block, a boulder) made into the rock library's format by `scripts/ark-assets/tripo_rock.py` (one flat colour per
  triangle, 1,200 / 320 / 90 triangles, meshopt-packed; `public/ark/assets/v1/rocks/basalt-*`, their bounds in
  `islands/wild/basalt-assets.json`, not in the shared manifest). `falls.ts` `basaltDressing()` stands column stacks
  at the cliff's foot west of the curtain, a short stack on each shoulder, a ledge block at the pool's west back
  corner and boulders on the south rim. Each piece stands on level ground (≤ 1.5 m within its footprint), its foot at
  the lowest ground under it. The east side is a slope straight up from the pool, so it gets only its shoulder stack.
  Colliders: `basaltBlocks()` → `collide/colliders.ts` (`rock:basalt:n`). Stills `stills/v3s3-falls-basalt*.jpg`
  (before: `stills/v3-wild-falls-close.jpg`). The light-grey library rocks stuck on the east face are older and are
  in v2 too.
- **The floor on v3 is thinned to 0.65** (`floor-assets.ts` `V3_FLOOR_SHARE`): v3's floor items were 18,403 against
  v2's 7,076. (Decor 3,663 / 2,214, fill 467 / 190, jungle 757 / 103.)
- Tripo in this lane: 3 × $0.20 = $0.60 of phase 2's $10 (the lane's total $1.80 with phase 1's tests);
  `pets/bakeoff/spend.log` and `bakeoff/VENDORS.md`.

- **The town's origin on v3** (agreed with WORLD-TOWN, 2026-12-02): the two terrain squares at most touch, because
  where they overlap the wild island's deep water is drawn over the town's shelf. So the distance is the farther of
  reach + 250 m + reach and the squares' touching distance (`islands/index.ts` `squaresTouchAt`; test
  `ark-islands-squares-v3`). With WORLD-TOWN's 369.6 m town: 743 m, (686.4, −284.3), a 283.25 m strait. With the 12-chunk
  town on this branch it is still (655.7, −271.6). v1 and v2 are unchanged. Stage 5's voyage data takes the final origin.
- Gate (phone, dev build, real snapshot, 60 s; v2 against v3 in the same run): see the lane's report. The Mac was at
  load 44 in the second run, so only the same-run deltas count: heap v3 − v2 +116 MB on low (673 against 557 MB),
  +277 MB on medium; GPU +14 MB; prebuild worker 2.1–2.5× longer (about 12 s against 5 s). **v3 is over the low
  tier's 370 MB heap budget** (v2 is too, under this load).

Still open in stage 3: the tundra floor, krummholz, dry-forest and desert planting by band, and the far cards that
read as green strips from straight above (in v2 too: `stills/wild-top.jpg`).

## Files here

- `maps/town-now-problems.jpg`, `maps/wild-now-biomes-problems.jpg`, `maps/wild-now-plan.jpg` (the plan picture, 1 px =
  1 m), `maps/wild-proposed-v3.jpg` (the sketch).
- `stills/*.jpg`: the live page on :3110 with the real voyage, 2026-12-01 21:45; `stills/tripo-test-meshes.jpg`.
- The Tripo meshes themselves (GLB) are in `~/AnimalDex-work/world-layout/tripo/`, not committed (2–4 MB each, not in
  the scene yet).
