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
