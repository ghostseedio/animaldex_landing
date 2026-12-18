# Ark visual CI

The golden shots (`docs/ark/graphics-step1.md`) as a regression check: a set of them is rendered on every pull request that touches the Ark and compared with committed baselines, within tolerances. Workflow `.github/workflows/ark-visual.yml`; script `scripts/ark-visual.mts`; set, tolerances and baselines in `tests/ark-visual/`.

## What runs

1. **Golden shots** (job `visual`): `npx tsx scripts/ark-visual.mts`.
   - The golden-shot page itself (`src/ark-scene/golden-entry.ts`: the v2 fixture, every model preloaded, `recording: true`, calm weather at mean tide pinned), so the shots are the graphics lane's, by name.
   - WebGL on **SwiftShader** (software rendering), on the Mac and in CI alike: a GPU renders differently from another GPU, but SwiftShader is the same code everywhere, so a baseline taken on one machine holds on another (with the same Chromium build, the one `playwright-core` pins).
   - The **clock is frozen** per shot: `performance.now` and `Date.now` are the harness's; after a shot is framed, the clock is set to that shot's own fixed time and a few frames are drawn at it. Water, grass, clouds, light and the animals' schedules are then the same every run. Two more things make a shot a function of its time only (the `desktop-river_pond-day` flake, 2026-11-19: the elephant and a capybara in another pose on one run in two, worst tile 47-54 % against the 35 % limit, the water and ground identical):
     - the animals the view draws on their rigs have their rigs in, and drawn, before the clock freezes (`settleRigs`, bounded: a rig is fetched when its animal comes into view and the scene's `loading()` does not count it, so a picture could be taken with some animals on their standing model when the bucket answered slowly). A rig the view wants that nothing is loading or queued for 15 s (`RIG_IDLE_MS`) is not waited for (the line of the shot says why: `not asked for (slug: the loader's state, its model's, the animal's)`); before, the check waited the whole `RIG_LOAD_MS` (120 s) for one such rig in most shots (about half of the 75 minutes a run took);
     - `resetTransients` drops what the real-clock frames carried into the frozen ones, and the harness freezes and resets in one evaluate (no frame between them): each animal's gait (the jump from where an elephant stood on the real clock to where its schedule has it at the frozen time counted as a step, and the ~1 m/s left of it after the 60 frames put the elephant on its rig, drawn near, on one run and a far model standing on the next: a walker is near only above a fifth of its length a second), and how far it is into lying down or up (its eased shares are set straight to where its schedule has it on the first frame, as on load: a capybara falling asleep during the frames was a different pose from one already asleep);
     What still differs between runs (an animal that loops on its own) stays inside the tolerances. To check a change did not bring a dependence back, run a few shots plain, with `--wait-before-freeze 7000` and with `--wait-before-freeze 17000` (and `--slow-rigs 8000`): the pictures must be the same (river_pond, island_far, coast_rocks and forest_floor are identical to the pixel; a 10 x 20 px bird on house_fields still moves).
   - The set (`tests/ark-visual/config.json`): 13 desktop shots at 800×500 on the medium tier (the seven places in day light, the house at dusk, the island at night, the four close-ups), 2 on the high tier (`desktophigh`: the island by day and the house at dusk, for its ambient occlusion, bloom and SMAA), and 4 phone shots at 360×800 on the medium tier. Smaller than the full golden run, and mostly the medium tier, because SwiftShader draws every pixel on the CPU: a high-tier frame at 960×600 took over 30 s on the shared Mac under load.
2. **Hooks** (job `hooks`): `npx tsx scripts/ark-visual.mts hooks` runs the other lanes' checks listed in `tests/ark-visual/hooks.json`, each only once every file it `requires` exists. Today: the map's spawn validator (`src/lib/ark-map.test.ts`, lane ark-map), the intelligence scenarios (`scripts/ark-intelligence-scenarios.mjs`, lane ark-intelligence-web) and the behaviour audit's checks (`src/lib/ark-audit.test.ts`, lane ark-audit). A lane adds or changes its own entry; nothing else needs touching. A hook fails the job when its command exits non-zero.

**The world.** The shots are drawn on world **v1**: the harness opens `golden.html?world=v1` (`--world v3` renders the live one). The golden page's own default became v3 on 2026-12-18 (`c43b84b3b`, D-ENV-6, so stills show the live world and not v1's polar ice beside the grassland); on that default all 19 shots changed at once (73-99 % of pixels, a different island), which is a different world and not a regression. Re-baselining the set on v3 is its own change (CI's render, and the cottage shots lose their house, there is no hamlet on v3); until then the pin keeps every baseline honest.

The models are read from the public model bucket (read only), as the site reads them. A change in the bucket (a new model set) changes the shots too: accept new baselines with it.

## Tolerances

Per shot, three measures against its baseline (`src/ark-scene/runtime/visual-compare.ts`):

| Measure | Default | Catches |
|---|---|---|
| `changed`: share of pixels whose largest channel difference passes `pixel` (24/255) | 1.2 % | a broad change (the light, the water, a material) |
| `mean`: mean absolute difference, 0–255 | 2.5 | a subtle change everywhere (a grade, fog, exposure) |
| `block`: the worst of 16 × 16 tiles' changed share | 35 % | a local break (a missing house, a black shard, a hole in the ground) |

A shot fails when any measure passes its tolerance. Defaults are in `config.json` → `tolerance`; one shot can have its own in `overrides`, by id (`desktop-reef_underwater-day`), when its own noise needs it. The run writes, in `.ark-golden/visual/` (the CI artifact `ark-visual`):

- `report.md` / `report.json`: every shot's measures and result (also the job summary in CI);
- `actual/<id>.webp`: this run's pictures, in the baseline's format;
- `diff/<id>.png`: for a failed shot, its picture greyed with the changed pixels in magenta.

## Accepting new baselines

A change that is meant to change the picture (a graphics batch, a new model set) fails the check until its baselines are accepted, in the same pull request. **Both sets**: the golden shots (`tests/ark-visual/baselines`) and the town's four (`tests/ark-visual/town`, the `hooks` job's town visual check). A look change (light, sky, haze, grade, water) moves both; the LOOK series of 2026-12-04 re-accepted three golden shots and no town shot, and the check failed on main from that evening until 2026-12-18.

**Baselines are CI's own render, never a Mac's.** A Mac's SwiftShader draws some things differently from the Linux runner's (the field tiles' colours: whole tiles flip), so a Mac-rendered baseline fails CI by 1-4 % at once while the Mac's own render matches it (2026-12-04, `f65e1a58e`: three goldens re-accepted from a Mac render, failing CI the same night; `scripts/ark-visual.mts accept` and `--update` now refuse a render made off CI, `--local-ok` to override).

1. Run the workflow on your branch (Actions → Ark visual check → Run workflow). Download its `ark-visual` artifact (golden shots) and `ark-hooks` artifact (the town's pictures are in `town/visual/actual/`). Look at `diff/` and `actual/`, then
   ```
   npx tsx scripts/ark-visual.mts accept --from <the unzipped ark-visual artifact> [--only desktop-island_far-day,...]
   cp <ark-hooks>/town/visual/actual/<id>.webp tests/ark-visual/town/<id>.webp     # the town's, only those meant to change
   git add tests/ark-visual && git commit
   ```
   Accept only the shots your change moved, and say in the commit which change moved each. Running the workflow by hand with `accept` on renders straight into `actual/` without comparing, for a set with no baselines yet.
2. Run it again on the same commit: every shot passes. (A shot that passes on one run and fails on the next is a flake to fix or hold, not to accept.)

Baselines are near-lossless WebP (every pixel within a few levels of the render), ~150–400 KB each; the 19 committed ones are 4.3 MB.

A new shot: add it to `config.json` → `shots`, then accept its baseline (a shot with no baseline reports `new` and does not fail).

## Running it

- Whole set: `npx tsx scripts/ark-visual.mts` (about a minute per shot on SwiftShader on a loaded machine).
- A few: `--only desktop-coast_rocks-day,phone-house_fields-day`; one device: `--devices phone`.
- On the GPU for a quick look (not comparable with the baselines): `--gpu metal`.
- The shared Mac: one browser run at a time, under `nice -n 10`.
