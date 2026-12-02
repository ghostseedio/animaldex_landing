# WORLD-TOWN, stage 4: the town's v3 layout (behind the switch)

Lane WORLD-TOWN, 2026-12-01, branch `world-town` (from `world-layout` 7bd25138). PLAN §3.2 and §3.6 stage 4.

## The switch

`islands/town/layout.ts`: `TOWN_LAYOUT` is chosen once as the module loads: `globalThis.__ARK_TOWN_LAYOUT__`, `?town=`,
`ARK_TOWN_LAYOUT`, else `v3` if any of the world's asks (`__ARK_WORLD__`, `?world=`, `ARK_WORLD`) is `v3`. Off (`v2`) the
town is today's to the bit: `src/lib/ark-town-layout-v2-pinned.test.ts` digests the plan, coast, misses, zoo layouts,
trees, hall, street clip, dome, safari, annexes and ground as at 7bd25138. Every worker the page starts carries
`town=v3` (`runtime/prebuild.ts` forWorld, `islands/town/prebuild.ts`).

Still to do with stage 1 (the switch from the snapshot): the page sets `__ARK_TOWN_LAYOUT__` (or `__ARK_WORLD__ = "v3"`)
from `voyage_config.world_layout` before it imports the scene. The town's constants derive from the layout as the
modules load, so a switch across `world_layout_at` must reload the scene's code (a remount is not enough).

## What v3 is

- **The square**: 14 × 14 chunks (369.6 m half), land 21.8 ha (18.9 today): the zoo's lobe west, the dome's lobe in
  the south-west, a small lobe for Shore Road's bend. The town's reach back toward the wild island is unchanged
  (210.25 m), but the bigger square would overlap the wild island's (the wild's deep water drew over the town's
  shelf: a straight cut through the dome lobe's shallows), so in v3 the town's origin moves out until the squares only
  touch. Beside the v2 wild island that is (633.8, −262.5). With WORLD-WILD's bigger v3 wild island, the origin we
  agreed is (686.4, −284.3) (743 m, a 283.25 m strait); WORLD-WILD's clamp in `islands/index.ts` townWorldOrigin
  sets it, and a test pins it.
- **The zoo grid** (`zoo-grid-v3.ts`, `plan.ts` ZOO_V3_ROWS, buildZooV3): five rows between visitor paths (`zoo_a`,
  `zoo_b`, `zoo_c` 5 m, and `zoo_d` the south walk) and two keepers' paths (3 m) behind the back-to-back rows; plots
  4.05 m apart fence to fence; the plan's sizes (bears 36 × 32, big cats 34 × 32 so the raptor and owl flights on them
  are 5 m+ wide, hoofstock 36 × 30, savanna 36 × 47, primates 22 × 28, reptiles 16 × 24, small mammals 16 × 16,
  children's farm 30 × 18, aviaries 16 × 22). Every slot id is today's (aviaries-1…6 for the bake-off's peafowl);
  four spares on their own ground (the real voyage opens three past their types' slots: none now shares a plot).
  The ZOO-FIX homes on a plot keep their order and shares, 4.05 m apart (`zoo-homes.ts` annexBoxV3).
- **The aquarium hall**: on the two aquarium plots (28 × 36 each, 0.4 m apart: one building), 56 × 35.6 m, 14 m high,
  8 m+ from every enclosure and building; the ocean 30 × 20 m and 8 m deep, the river tunnel 33 m, the reef wall
  24 m, the jelly cylinder, four small tanks (fresh, reef, cold water, the touch pool).
- **Trees**: a crown's drawn radius is its leaves' whole reach (the 85 % band ÷ 0.85); no crown over any roof (a
  trunk at least that, and 2 m, from every building) nor over a zoo plot below its top; a garden tree 1.5 m from its
  garden's fences, hedges and walls; no trunk on a fence line (a field's hedgerow may hold its oaks).
- **Roads** (`network.ts`): every end is a junction, a continuation, a filled corner or a destination (the harbour
  mouth, the zoo's plaza and service apron, the safari's plaza and car park, the market square, the churchyard, the
  dome's lobby). Shore Road joins the east ends to Rural Lane; West Road joins High Street's and Harbour Road's west
  ends; Park Road and East Road reach Country Lane. Corners, and continuations bent by more than 2°, are drawn round
  (`render/streets.ts` cornerFills: the carriageway's quarter, its pavement and kerb; on a third street's surface,
  the quay's, no pavement). No end needs a turning head.
- The dome moves to the south-west lobe (not 60 m west as the plan said: the zoo's grid takes the west). The wood
  moves 18 m west for West Road.

## The spread (+50 %, the owner 2026-12-02: "everything feels much more spacious")

`islands/town/spread.ts`: every v3 place (a street's line, a block, a field, a lobe of the coast, the middle of a
building or an enclosure) is its authored place × `TOWN_SPREAD` (√1.5); what is built there keeps its size. v2's
spread is 1, so every helper returns its input (the v2 pin passes). The coast's outline is read in the authored frame
with a grain in metres added (`coastGrain`: coves, and rocks along the open shore in stretches, `render/scenery.ts`
shoreRocks). The square is 17 × 17 chunks (448.8 m half), the land 33.2 ha (21.8 before). The origin is WORLD-WILD's
rule (`ceil(squaresTouchAt(WILD_ISLAND.half, TOWN_HALF_M))`), pinned as the rule, not as a number.

Each generator enforces its own minimum (`plan.ts` MIN_APART):

- **The zoo** (`zoo-grid-v3.ts`): visitor paths 5 m with 5 m verges each side, meandering ±1.8 m (`windingPath`);
  keepers' paths 3 m with 4.5 m verges; 12 m between plots along a row, each gap a planted island; each plot turned and
  set back a little within its row's band (the hall's two plots share theirs); a gate plaza at the north gate. Each zoo
  house has 12 m clear round it (its forecourt), the aquarium hall 12.5 m in open lawn.
- **Homes**: houses 8 m from any building (a semi pair keeps its shared wall); terraces 8 m apart (a row's count
  falls to fit); each block of flats 8 m from the next (`flatsCourt` narrows its blocks, 0.5 m at a time, down to 9 m).
  The households stay 360: three terraces more on the headland streets.
- **Farms** 15 m apart, with hedged field strips between neighbours (`farmFields`).
- **Street trees** evenly spaced (15 m and more); benches, lamps and bins 3 m apart (they were already).
- **The park and green**: the park, millpond, churchyard, allotments, wild corner and wood spread with the town.
- **Roads**: the country lanes and farm road 5.5 m (4.5 / 5 before), two cars pass (the safari's one-way drive keeps 5 m). The roads keep 6 m with 1.8 m pavements.

| v3 (`town-spacing.mts`) | min | before: closest | pairs under | after: closest | pairs under |
|---|---:|---:|---:|---:|---:|
| zoo plots (slots, spares, dome) | 12 | 4 m | 61 | 12 m | 0 |
| aquarium hall to anything | 12 | 8.2 m | 3 | 12.5 m | 0 |
| houses (a semi pair as one) | 8 | 5.8 m | 48 | 9.6 m | 0 |
| terraces | 8 | 1.3 m | 27 | 8.6 m | 0 |
| flats | 8 | 1 m | 50 | 8 m | 0 |
| farms | 15 | 2.6 m | 11 | 15 m | 0 |
| street trees | 8 | 19.7 m | 0 | 15.3 m | 0 |
| benches, lamps, bins | 3 | 3.4 m | 0 | 3.3 m | 0 |
| buildings / households per ha | | 8.7 / 16.5 | | 5.8 / 10.8 | |

(The homes sharing a zoo plot keep 4 m within it by design; the safari's habitats are one drive-through between
ha-has.) Maps: `maps/spacing-problems-v3-before.jpg`, `maps/spacing-problems-v3-after.jpg`.

Engine fixes v3 found (both layouts; the v2 suite as before):

- `behaviour-schedule.ts` stepOut: a flight up to a high roof from the foot of its wall, steeper than a bird climbs,
  goes out from the wall first and in over the top (a kestrel 2.4 m from a 57 m tower flew up through its wall).
- `behaviour-schedule.ts` onItsGround: a walker's water goal only from an edge on its own ground (a goose in a
  terrace's fenced back gardens set off for the canal through the terrace).
- `deadwood.ts`: a log whose bark sat in a side slope is not placed (v3's wood).
- `behaviour-schedule.ts` walkPath: a kept flyer's walk keeps inside its flight room, as its flights do (a palm
  cockatoo's way round a trunk by the dome's drum ran 0.6 m past it and the bound pinned it).

What the spread changed besides the distances:

- **Flats courts**: 8 m between the blocks opened each court; each court is closed again by a 1.8 m wall from each
  block's court-facing corner to the next block's (22 walls, 8 to 13 m), so a court's animals stay in their court.
- **Gardens**: v3's garden spots (the wall-dwellers', the bugs') stand 8.5 m out from the house, not against its back
  wall; the cat's garden legs keep 10 cm more off a wall.
- **Trees**: v3 doubles the town's trees (348 to 687, 20.7 a hectare). A plot carrying other homes keeps crowns under the tallest of them
  (`trees.ts` plotTop: the owls' nets on a big-cat plot, not its 5 m fence; a verge oak's crown over zoo_owls-2 was an
  owl's roost 13 m up, through the net).
- **Penguin pool**: at least three haul-out ledges (the spread pool's rim kept two).
- **Shore rocks**: 124 rocks in stretches along the open shore (35.5 k triangles, drawn with the stones).
- **The beach crowd** (`humans/town-humans.ts`): the beach scan spans v3's beach (106 on the sand, 64 in the shallows;
  v2 unchanged).
- **Heap**: the zoo houses' geometry builders are released once drawn (`render/kit.ts` Geo.release): the zoo houses'
  retained JS heap v2 22.4 to 0.5 MB, v3 33.5 to 0.7 MB (typed arrays 11.9 / 17.6 MB, as before).

Known, not fixed here: from above the zoo still reads as rows (its paths wind only ±1.8 m); the practice gecko's cling
test on the flats (`ark-practice-cling`) stops 0.8 m short of the wall on v3 (the practice terrain's metre cells).

## Numbers (phase 1's measure, the real voyage's open enclosures)

| | v2 (today) | v3 |
|---|---:|---:|
| enclosures overlapping | 1 | 0 |
| under 1 m apart | 16 | 0 (the hall's own two plots aside: one building) |
| 1–4 m apart | 38 | 0 |
| clipped L-corners | 14 | 0 (5 corners + 2 bent continuations filled) |
| road ends in grass | 21 (27 by network.ts) | 0 |
| trees within 2 m of a building / crown over a roof | 4 / 4 | 0 / 0 |

Maps: `maps/town-v2-problems.jpg`, `maps/town-v3-problems.jpg`. Stills: `stills/stage4/*-before-after.jpg`.

## Perf (PLAN §3.5: phone, the real voyage, prebuilt, v2 and v3 in one run)

| phone | v2 low | v3 low | v2 medium | v3 medium |
|---|---:|---:|---:|---:|
| heap after GC (MB, two points) | 331 / 332 | 356 / 360 | 336 / 347 | 361 / 369 |
| draw calls | 247 | 255 | | |
| triangles (M) | 2.43 | 2.62 | | |
| GPU estimate (MB) | 124 | 129 | | |

A rerun in the reverse order (v3 first) gave a frame CPU p50/p95 of 18.1 / 46.5 ms for v3 against 19.2 / 77.8 ms for v2
(fps 26.9 / 16.3). So the first pass's frame-CPU gap followed the run order and was not v3's. The heap after GC is
+26 MB in both runs (358–360 MB): about 10 MB under the low tier's 370. Stage 5's data must find its room there, or
the town gives some back.

## Tests

New: `ark-town-layout-v3` (grid, ids, 4 m, sizes, hall, trees), `ark-town-network` (v3) and `ark-town-network-v2`
(today's 27 grass ends, 14 corner ends recorded), the v2 pin. Layout-aware records: `ark-town-island`,
`ark-town-grounding`. Fixed for both: `deadwood.ts` (a thin log's slope rule now matches the test's "buried"; no v2 log
moves), `ark-zoo-grounding` (a point on a raised pool's very edge counts as the pool).

With `ARK_TOWN_LAYOUT=v3`, still failing by design: `ark-town-reach` (it reads the reach mask on disk: stage 5
regenerates it), `ark-brood-town-sites` 3 (its premise, a site outside the net nearer than one inside, no longer holds
with 4 m between plots), `ark-town-prebuild-speed` (fails at the base too). ZOO-FIX's `ark-zoo-flight-room` and
`ark-zoo-lemur-bedtime` pass on both.
