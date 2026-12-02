# Lane ARBOREAL: tree-dwellers travel tree to tree (handoff)

Owner, 2026-12-01: "can we do swinging monkeys and allow them from jump trees in the jungle, same for the lemurs and any
other animals". Branch `arboreal` (landing). Behind a server switch, **off**; with it off the Ark looks exactly as it did.

## What it is

A tree-dweller's home is a **canopy range**: the trees round its home and the holds on them it can use (crown tops,
hang points under limbs, trunk faces), linked where its kind can cross (swing, leap, cling-leap, run and bound, glide,
slow climb; or down, across the ground on the walk grid, and up). Where it is at any moment is a pure function of
(its id, its range, the shared clock, its waking hours): `positions/canopy-range.ts` `canopyRangeAt`. The engine and every
viewer run the same file, so everyone sees the same siamang on the same limb.

- Blocks of 3–15 min (by range size), offset per animal: it sits and feeds at a stop, then takes the quickest way through
  its range to the next block's stop. It sleeps on its roost (the best-connected home-side tree's highest hold), getting
  there before its sleep hour and leaving after it wakes.
- Its share of time up in the trees comes from its own species text, else a family or genus prior, quoted in
  `canopy-moves.json` `range` (`[mode, share, tail, modeQuote, shareQuote]`). For example, the siamang is 0.97 ("rarely come
  to the ground"), the ring-tailed lemur 0.35 (semi-terrestrial), the tufted capuchin 0.8 ("sometimes comes down to the
  ground"). A share of 0.9 or less also gets ground blocks (foraging on a ground crossing).
- Mode physics (`canopy-ways.json` `modes`, each with its source):

  | mode | gap |
  |---|---|
  | brachiate | ≤ 8 m |
  | leap | ≤ 10 m |
  | cling-leap | ≤ 10 m (Demes 1999) |
  | run | ≤ 5 m (2.5 m small) |
  | slow | ≤ 1 m (crowns touching) |
  | glide | 2:1, ≤ 50 m, down onto a trunk |
  | clamber (Pongo) | slow, arm over arm |

  Every crossing also keeps clear of other trunks by their radius + 0.35 m.
- Troops: members travel the leader's range a few seconds behind it (leader's seed and length).

## Files (landing)

| file | what |
|---|---|
| `src/ark-scene/positions/canopy-range.ts` | the shared rule (pure, import-free, ES5-safe; byte-copied to the app) |
| `src/ark-scene/positions/canopy-graph.json` | trees, holds, ground walks per world (`scripts/ark-canopy-graph.mts`, 613 KB) |
| `src/ark-scene/positions/canopy-ways.json` | modes + each kind's row (`scripts/ark-canopy-graph.mts` from `canopy-moves.json`) |
| `src/ark-scene/canopy-moves.json` `range` | each kind's mode and share with quotes (`scripts/ark-canopy-moves.mts`) |
| `src/ark-scene/canopy-range-scene.ts` | the scene side: switch, data load (dynamic import, only when on), pose and look |
| `src/ark-scene/index.ts` | `schedulePose` takes the range's place (dot, picking, camera, budget all agree); the draw takes its frame |
| `src/ark-scene/snapshot.ts` | passes `canopy_range` through (true or a whole version) |
| `src/lib/ark-canopy-range.test.ts` | the gates (below) |
| `scripts/ark-arboreal-probe.mts` | the measure (per species, per awake hour) |
| `scripts/ark-canopy-pin.mjs` | re-pins `PIN.json` `canopyRange` |

Switch: the snapshot's `canopy_range` (`true` or `CANOPY_RANGE_VERSION` = 1; another version is off). In development,
`?canopy=1` (or `?canopyRange=1`; never in a production build): e.g.
`http://localhost:3000/ark?canopy=1&focus=e0f26912-748d-4b2b-9cf9-ca6df91716a4&follow=1` (the siamang). Off is guarded by `!canopyRangeOn(current)` on every new path; the old round-trip table (`canopy-moves.json`
`species`) is byte-identical.

## Numbers (real voyage, wild island v2, 24 h)

Before (today, round trips out of a perch): **10.9 excursions an hour island-wide**. Most of the arboreals' awake time was
on the ground (`shade`). The capuchin, François langur, marmoset, squirrels, pine marten and sugar glider never moved
between trees.

After (switch on), tree-to-tree crossings per awake hour:

| animal | before (excursions/h) | after (crossings per awake h) | mode, how |
|---|---|---|---|
| siamang | 2.58 | 78.9 | all swings, 19 trees |
| tufted gray langur | 0.38 | 58 | leaps, 98% up |
| François langur | 0 | 51.6 | leaps |
| black giant squirrel | 0.38 | 38 | leaps |
| sugar glider | 0 | 35.7 | glides, at night |
| capuchin | 0 | 29.4 | |
| howler | 1.58 | 31.5 | |
| marmoset | 0 | 31.7 | |
| ruffed lemur | 0.25 | 31.2 | |
| ring-tailed lemur | 1.42 | 28.9 | 59% up, the rest on the ground |
| titi | 1.67 | 31.5 | |
| surili | 0.54 | 22.8 | leaps, 100% up |
| macaques | — | 20–34 | |
| red squirrel | 0 | 29 | |
| Prevost's squirrel | 0 | 30 | |
| iguanas | — | 10–41 | |

**Island: 515 crossings an hour** (12,369 in 24 h).

No range: the veiled chameleon (crowns never touch within 1 m) and the pine marten (trees over 16 m apart). The runners
mostly cross on the ground because the v2 crowns don't meet; WORLD-WILD's v3 jungle stage is planting for it (below).

Stills and clips (before = switch off, after = on, same animals, same moments):
`~/AnimalDex-work/arboreal/shots/compare/*.jpg` (top row before, bottom after) and `after4/*.mp4`, `before/*.mp4`, plus
`glide2/glide-a.mp4` (the glide, side-on). The siamang swings through its crown, the langur and surili leap between crowns,
the capuchin runs down a trunk and across, and the sugar glider glides at night from one tree to a lower trunk. Before,
each of them stands on the ground.

## Gates

- `src/lib/ark-canopy-range.test.ts`, 9 tests (and `ark-canopy-steer.test.ts`, 3: below):
  - two machines and any order give the same place;
  - no jumps between 0.1 s samples over 24 h;
  - asleep exactly in its sleep hours, on its roost;
  - no crossing through a trunk;
  - every crossing within its mode's gap (a glide within its ratio, onto a trunk);
  - gap per mode from the data;
  - every kind's row quoted;
  - the PIN hashes;
  - the ES5/import-free scan;
  - off by default, and only for this version;
  - the snapshot decoder.
- tsc: clean.
- Full suite: 4682 pass; 5 fail, all failing on the base commit too (ark-behaviour-recipes "episodes are deterministic",
  ark-first-pose "skips the cold trip", ark-practice "hooded vulture", ark-solid-props, ark-town-prebuild-speed), plus
  the known TODO validator rows.
- Perf, inside one page, switch off and on in turn (4 rounds of 5 s, jungle view, profiler CPU ms per frame):
  - low: p50 6.53 off vs 6.57 on (+0.04), mean 6.80 vs 6.77;
  - medium: on is cheaper (p50 10.4 vs 11.8; fewer animals in view, up in the crowns).

  The rule costs 0.3–0.8 µs a call with the block memo; a range builds in 4–40 ms once, at most ~8 ms of building per
  50 ms.

## For the app repo (coordinator: exact diff; nothing was written in ~/AnimalDex)

1. Copy three files byte for byte from landing `src/ark-scene/positions/` to
   `supabase/functions/_shared/ark-positions/` (on the branch that has `release-path.ts`, e.g. pc-engine-plan):
   - `canopy-range.ts`: sha256 per landing `src/ark-scene/positions/PIN.json` `canopyRange`
   - `canopy-graph.json`: f57da0535c9fbe1620a484d390f17c354e94bcc4ed55a08b7d8ad8f0ae99f71d
   - `canopy-ways.json`: 0d045e9b66e3618b867da7cb33e94c4a4ec671a8a297e423649e181047976164
2. `voyage_config.canopy_range` (default absent = off). While on, the snapshot (voyage-world handler, the same place
   `islands` / `player_rests` are added) sends top-level `canopy_range: 1` (the CANOPY_RANGE_VERSION it runs). The web
   decodes `true` or a whole version.
3. The engine's position for an animal whose kind has a row in `canopy-ways.json` `species` (on the wild island, not
   kept), while the switch is on:
   ```ts
   import {canopyRange, canopyRangeAt, rangeSeed} from "../_shared/ark-positions/canopy-range.ts";
   // once per animal (cache it): world = graph.worlds.v2 (the island's world key), row = ways.species[slug]
   const mode = ways.modes[row[0]];
   const range = canopyRange(world, mode, row[0], row[1], length, home, mode.radius); // null → today's position
   // length: the record's display length (web: arkBody(animal).display, the schedule's `length`);
   // home: its schedule home (x, z), the same one positions.ts homeOf gives the scene.
   // A troop member: the leader's home, the leader's length, rangeSeed(leader.id), rank = its rank (≥ 1).
   const at = canopyRangeAt(range, rangeSeed(leaderId ?? id), epochSeconds,
       (t) => awakeAtHour(activity ?? profileActivity, islandHours(t * 1000, ISLAND_OFFSET_HOURS), sleep), rank, memo);
   // at.x, at.y, at.z (its body's middle), at.phase: sleep | sit | hop | down | walk | forage | up
   ```
   The awake rule must be the scene's: positions.ts `awakeAtHour(activity, hours, sleep)` with the animal's activity, else
   its species profile's, and its own sleep windows for an any-hour kind (behaviour-schedule `awakeAt`). Pass a
   `{k: 0, block: null}` memo per animal to skip re-planning a block on every call; it changes no answer.
4. Tests to copy alongside: the "two clocks agree", "no trunk", "gap per mode" and PIN checks from
   `src/lib/ark-canopy-range.test.ts` (Deno: `assertEquals`).

## For v3 (WORLD-WILD)

Sent 2026-12-02. WORLD-WILD has it in its jungle stage:
- crown holds at two or more heights in the 12–25 m band;
- hang points under the main limbs;
- crowns meeting at 2–4 m;
- lianas as explicit hold pairs (format to come);
- a brachiator stand with trees within 8 m;
- a touching-crowns patch.

When v3 lands, run `npx tsx scripts/ark-canopy-graph.mts` with the v3 world added as a key (it reads `jungleHolds()`,
which still returns the whole list), then `node scripts/ark-canopy-pin.mjs`, and copy the graph to the app again.

## Steering (M4)

Up in a tree with its range (the switch on), **Space crosses to the next tree the way it is pushed** (else the way it
faces): a siamang swings (clip `hang`, its body a reach below its hand), a langur or a squirrel leaps (`leap`), a sugar
glider glides (`glide`). The crossing is one its kind has from the hold it is at (within 1.5 m: `CROSS_START_M`), the
one most along the push within 60°, so it is never longer than its gap and never through a trunk. No crossing that way:
Space lets go, as before. It lands on the far tree's drawn place (the canopy walk) or, where none is, holds on at the
hold till the next Space.

- Shared, in `canopy-range.ts` (so the engine can check the same): `rangeHoldNear`, `rangeCrossesFrom`, `rangeCrossTo`,
  `rangeCrossAt` (the very arc `canopyRangeAt` draws, the start blended in from where it set off), `rangeCrossFit`.
- Practice: `src/ark-practice/room.ts` (`range` option; the panel asks the scene's `practiceRange(id)`, null with the
  switch off). Its own validator check runs on every crossing pose (0 corrections in the test).
- Live validator: `src/ark-control/validate.ts` `crossVerdict`, with `ValidateContext.range`. A climb pose with a crossing's
  clip must lie within 0.5 m of one of its kind's crossings from the hold it set off from (the candidates narrow as it
  goes), no further along than its time × 1.3 + 0.12; else refused (`mode`). The first pose after it lands takes hold
  within 1.5 m. Without a range, those poses get the usual climb checks (a swing's 5 m in 0.1 s is refused).
- Live room: `src/ark-control/room.ts` `RoomOptions.canopyRange(session)`; **not wired yet** in the server's start-up
  (it needs the animal's schedule home and display length, and the graph: build once per session and cache it, as the
  engine's position does in step 3 above). Owner of that wiring: PC-LIVE-SERVER.
- Tests: `src/lib/ark-canopy-steer.test.ts` (3): crossings per push, within the gap, on the arc; the validator accepts a
  siamang's swing, a langur's leap and a sugar glider's 50 m glide at their own time and refuses one 2.2× faster, one
  1.2 m off the arc, one not from a hold and one its kind doesn't have; practice: a siamang swings on Space with no
  corrections and no jumps between frames, and with the switch off Space does what it did.

## Open

- Live server wiring of `RoomOptions.canopyRange` (above).
- BAKEOFF: sent 2026-12-02 (read from the published rig files' clip lists: `~/AnimalDex-work/arboreal/rigs/list.mjs`).
  The ones missing the clip that is their mode: gliders without `glide` (6: sugar glider, feathertail glider, greater
  glider, southern flying squirrel, Sunda colugo, paradise flying snake); gibbons without `hang` (3: lar, northern
  white-cheeked, silvery); leapers without `leap` (7: indri, both sifakas, bald uakari, black giant and Malabar squirrels,
  tayra). Also `leap` for 78 runners and `climb` for 54. Until those arrive, the travel draws with stand-ins.
- WORLD-ART's v3 lianas: `lianaLinks()` (ends with attach ids, a curve sampled every 0.5 m, sag, girth), read by
  `scripts/ark-canopy-graph.mts` as hold pairs with a swing link along the curve. Asked for: ends 12–25 m up, girth ≥ 3 cm
  (≥ 6 cm for apes), ≤ 35°, sag ≤ 30% of the span, trunk clearance as crossings. Regenerate the graph when it lands.
- Harness changes (`scripts/ark-canopy-shots.mjs`, `canopy-entry.ts`):
  - `find` scans forward only;
  - clips pin their animal;
  - `light` in clips;
  - `bench` (perf A/B) and `rigs` (clip lists) shots.
