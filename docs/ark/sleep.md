# Ark sleep and rest (`ark-sleep`)

How sleep looks and behaves in the Ark. It's visual only: the server and ecology are unchanged. Everything that varies is seeded from ids and the shared world clock, so every viewer sees the same thing. The one exception is the local reactive layer near the camera (waking), which may differ a little between viewers, as all of `reactive.ts` does.

The shared schedule still decides who is asleep and where: `behaviour-schedule.ts` (its roost, its slot, the night watch) and `restingAtRoost`. This lane decides what that looks like.

## Files

| File | What it is |
|---|---|
| `src/ark-scene/sleep.ts` | Pure functions: the styles, the night's posture, lying down and getting up, the stirs, breath, sleeping together, the tap card's status, going into a den, `packSleep`. |
| `src/ark-scene/sleep.json` | The compact rows the scene reads (2,555 species): `posture\|other postures\|social\|flags (e eyelids, m mammal)\|breath`. |
| `data/ark/sleep-styles.json` | The full data, with every field's source: `{field: "sleep", phrase}`, `{recipe}` or `{rule}`. |
| `scripts/ark-sleep-styles.mts` | The generator. Its input is the behaviour lane's read-only species export (`sleep_pattern`, class, order, family). Run it as `npx tsx scripts/ark-sleep-styles.mts <export.json> [--audit out.tsv]`. |
| `src/lib/ark-rest-words.ts` | The tap card's words for a rest status. |
| `src/ark-scene/sleep-entry.ts`, `scripts/ark-sleep-clips.mjs` | The clip page and its recorder (development only). |
| `scripts/ark-sleep-bench.mts` | The CPU cost. |
| `src/lib/ark-sleep.test.ts` | The tests. |

## 1. Postures from stored data

Each species gets a posture from three sources, in this order, the strongest last:

1. **Taxon.** The family, then the order and body plan. The rule is the source.
   - Hoofed animals lie on their chests, legs folded.
   - Pigs lie on their sides.
   - Cats, foxes, rodents and small mammals curl.
   - Equids and elephants stand, and lie down some nights.
   - Birds sit or perch, head sunk or tucked.
   - Primates sit hunched.
   - Reptiles and amphibians lie flat.
   - Fish hang still in the water, or rest on the bottom when the profile says seabed or bottom.
   - Invertebrates keep still.
2. **The recipes lane's posture** (`recipes.json`: one_leg, tuck, hang, curl, float, stand, huddle).
3. **The species' own sleep text**, clause by clause: only clauses about rest, never about feeding or breeding. The text has to fit the animal (a fish can't stand). Negations ("rather than resting on the bottom") and larval clauses ("Caterpillars rest coiled") don't count.

For example, "rest standing in tight huddles" gives stand + huddle (emperor penguin). "Stretched on its side" gives side (domestic rabbits). "Mostly standing, sometimes lying on its side" gives stand, with side on some nights (Sri Lankan elephant).

**Counts (2,555 species):**

| Posture | Species |
|---|---|
| tuck | 621 |
| still | 581 |
| curl | 354 |
| flat | 236 |
| hover | 230 |
| sternal | 196 |
| side | 94 |
| sit | 75 |
| bottom | 72 |
| one_leg | 49 |
| stand | 23 |
| hang | 22 |
| float_back | 1 |
| bottle | 1 |

- 77 postures come from the species' own text, and 860 from the recipes lane.
- I read every text-derived row and every social row by hand (the audit TSV), and fixed the rules: negations, larval clauses, "tail coiled", and birds that "huddle on a branch" sitting in a row instead.

**Some nights, another posture.** A species may have other postures. On a given night an animal takes its usual one with 60% chance, and otherwise one of the others, seeded by its id and the 6-hour bout. A pride lies sprawled on its sides, on its chests and curled. A zebra herd stands most nights.

**Eyelids.** Mammals, birds, turtles, crocodilians, lizards with lids and frogs have them. Fish, snakes, geckos and invertebrates don't. (The goldfish's own text: "it has no eyelids, so the eyes stay open".)

**Procedural, until the rig's clips play.** These are `POSTURE_SPECS`, drawn in `index.ts` before the instance matrix, the same at every level of detail:

- **The body is lowered** until its torso (the box above the legs' share of the height) meets the ground at its roll (`lyingDrop`). The legs go under it, out of sight.
- **It rolls onto a side** for side-lying: a seeded side each night.
- **Its nose dips** for a primate's hunch, and so on.
- **The spine bends round in the vertex shader** for a curl (an arc, head and tail coming together; near only). The rig gets the same bend.
- **The head goes through the look attribute**, within the plan's head limits and allowing for the material's droop:
  - back to the flank, or chin down, or head up, for sternal;
  - turned back onto the back, or sunk, for a bird.

**Water postures.**

- **bottom:** the fish settles to the floor.
- **hover:** still, a little nose down. The loop is already slowed asleep.
- **bottle:** upright.
- **float_back:** the recipes lane's roll, now eased in and out.

**Rig v6 clips win when present.** The rig player's base-pose machine on the release (`baseStep`: `lie_down`, `get_up`, `get_up_fast`, `side_down`, `side_up`) plays the sleep clips (contract 8.2). This lane changes three things about it:

- The night's posture asks for its own clip first (`sleepPostureClips`): side → `sleep_side`; curl → `sleep_curl`; stand → `sleep_stand`; one_leg → `sleep_one_leg`; tuck → `sleep_tuck`; hang → `sleep_hang`; float_back → `sleep_float`; sternal, sit and flat → `sleep` (flat also `bask`). After that come the rig player's own choices.
- The rig sleeps only while `sleepNow.down`, so an animal woken locally gets up through `get_up_fast`, because the reactive action is urgent.
- While a sleep or lying clip plays (`entry.sleepClipped`), the procedural body, head, curl and breath give way to it in proportion to the rig's weight. The clips breathe themselves (`breath_hz`).
- The eyes stay this lane's: the clips have no lids.

## 2. Lying down and getting up (no pops)

- `stepSleepNow` moves `t` (0 up … 1 asleep) at a constant rate: it lies down in 1.1–3.5 s by size and gets up in three quarters of that, or 0.35 s when startled.
- The stages are smoothsteps within `t`, all continuous:
  - the body goes down first (0–0.7);
  - the roll and curl follow (0.25–1);
  - then the head (0.35–0.95);
  - the eyes shut last (0.75–1).

  Getting up runs them back: the eyes open first and the body comes up last.
- **No lying down on load.** An animal that is asleep the first time it is stepped (the page opening at night, or a schedule that was still building) starts lying.
- **Attitudes ease too.** The recipes lane's sleep attitudes (a bat turned over, an otter on its back) used to snap on. They now ease in with the roll stage, and back out as the animal wakes: the attitude is kept from its last sleeping frame.
- **Tests:** the largest change of any stage in one frame stays inside its rate, at 60 and 12 fps, through down, half-up, down again and a startled get-up. The stage order is tested too.

## 3. Closed eyes

The packed sleep value `arkInstance.w` (`packSleep`) carries `eyes shut 0…1`.

- **A packed component, not a new attribute.** A new attribute pushed a rigged fur-shell program past the GPU's attribute slots ("Too many attributes"), so the value rides in the instance attribute.
- **Lids cover the painted eye.** In `animal-look-shader.ts`, lids cover an almond round each eye in the rest pose (×4.2 the eyeball's radius along the head, ×2.7 up and down). The painted eye is much larger than the eyeball's dome, which first covered only the pupil (checked with a red overlay).
- **Lid colour and seam.** The lid is the skin round the eye: the texture read from a coarse mip. A darker seam runs across the middle where the lids meet.
- **What goes with the open eye:** its gloss, dome and catchlight.
- **Far models too.** Asleep herd figures shut their eyes as well.

## 4. Breath and stirs

- **Breath.** The chest rises and falls on the shared shader clock at the species' rate: a mammal's by length, about 15 breaths a minute for a lion, 10 for an elephant and 50 for a mouse; ×1.25 for birds, ×0.3 for reptiles; none through gills.
  - The movement is a bell along the body: 4.5% of height and 3% of width at full sleep.
  - Near only, rigs included, and not while a clip breathes.
- **Stirs** (`sleepStir`, shared): every 25–70 s of sleep it stirs for about 3 s.
  - The head lifts a little and the eyes half open, then it settles; or the tail flicks (in the shader's tail region).
  - Every stir settles it on a slightly new heading, eased and kept.

## 5. Sleeping together (schedule hooks in `behaviour-schedule.ts`)

- **Night watch.** At night one of the members, never the leader's empty turn, stands watch for `NIGHT_WATCH_SLOTS` = 4 slots (about five minutes). The guard changes visibly: one gets up, another lies down.
  - Before this change, one slot in every group-size had nobody up.
  - The watch is awake with full senses (the reactive layer's alarm).
- **Huddles and piles touch** (`sleepSpacing` 0.45 of the usual spread): pigs "lying close together", emperor penguins, macaques, marmosets and banded mongooses (in their den).
  - A young mammal sleeps against the adult its group keeps to: puppies, foals, cubs.
  - Near the camera, `keepApart` lets such sleepers touch.
- **Rows on a raised perch** (fairywrens, white-eyes, laughingthrushes, macaws): members sit side by side along the leader's limb (`roostOffset`, along the attach point's heading).
  - Bats with colonies in their text cluster at the leader's hang point.
  - Flocking species whose text says they sleep together roost as a group too.
  - The European bee-eater's text says rows, but it is a pair species (the scene doesn't group pairs), so it doesn't show yet.
- **Data only.** No rule goes past the stored text and the taxon. Meerkats sleep underground (their text), so no visible huddle.

## 6. Waking (`reactive.ts`, kept small)

- **Asleep it perceives less:** sight ×0.12 (eyes shut: movement within a few body lengths), hearing ×0.4, smell as awake. It checks on its own perception frames.
- **It wakes with a start** (`woke`, `startled`) at:
  - a threat it perceives inside its flight distance;
  - an alarm call it hears through its dulled hearing (its own kind's, or another's about a threat that eats it too);
  - its group running past;
  - the camera walking at it (closing at 0.6–6 m/s) inside half its flight distance, a quarter for a hunter (it sleeps deeper). A deer wakes when the camera walks within about 5 m; a lion only within about 1.3 m, inside the camera's 4 m minimum.
- **What never wakes it:** a still camera, a camera cut (a jump faster than 25 m/s resets the camera's velocity), and the camera flying to the animal the viewer selected or follows (`watched`).
- **Woken, it is awake here.** It reacts like any awake animal (alert, flee, watch the camera) and counts as a threat again if it hunts. The scene gets it up (`rest` → 0, `sleepNow.down` false, a quick get-up), and after 18–32 s of calm it lies down again.

## 7. The tap card

- **The scene tells the page how the selected animal rests** (`onRest`, `handle.rest(id)`, `restStatus`): asleep in its den or burrow, on its perch, hanging upside down, on its feet, on one leg, in the water, or huddled with its group; resting, resting in its den, dozing in the sun, basking, or keeping watch.
- **Card states.** On `ark-sleep` the status replaces the "Asleep now" chip (night blue while asleep). The words are `life.rest.*` in all 45 Ark languages.
- **With `ark-thrive-web`.** Its "Right now" row (`life.now`) shows the status before the condition: "Asleep in its den · Well-fed". This lands with the release merge (see the report).
- **Going into a den.** A den, burrow or cave animal whose roost is a way in (`goesIntoRoost`: `burrow:`, `burrow_entrance:` or `cave_mouth:` ids) goes down into it once settled, to sleep or rest, over 1.6 s, and comes out as it sets off.
  - It is drawn no more once it is in.
  - Looked at or followed, it stays half in at the way in.

## 8. Clips (development)

```
node scripts/ark-sleep-clips.mjs --out <dir> --clips night,den [--at 80,200 --scale 3 --compare-eyes]
```

- **night:** the grassland at 01:30. A Grevy's zebra herd asleep on its feet with one on watch, blue wildebeest lying, a pride of lions, and superb starlings. Then the camera walks at a sleeping wildebeest and it wakes.
- **den:** a pair of bat-eared foxes walk back to their burrow at dawn and go in.
- **lab and eyes:** lions asleep at midday close up. `--compare-eyes` draws each still again with the eyes open.

## Cost

Measured on 2026-11-11 on the shared Mac (load about 15–25).

**Reactive layer:** `scripts/ark-sleep-bench.mts`, node, the same 130 animals. Median CPU ms per frame:

| Tier | Awake by day | Asleep at night (1 in 8 up) |
|---|---|---|
| high | 1.33 | 0.25 |
| medium | 0.38 | 0.11 |
| low | 0.15 | 0.06 |

**Sleep layer's own work** (`stepSleepNow`, `sleepDraw`, `lyingDrop`, `packSleep`): 0.53 µs per sleeping animal per frame, after caching the stirs once a period (0.92 before).

**Phone tier in the browser:** `node scripts/ark-sleep-clips.mjs --out <dir> --perf --mul 4`. 360×800 at DPR 2, Android UA, 4× CPU throttle, medium quality, 84 animals drawn one by one, the night clip's herd view, 3 × 5 s of frames:

| Hours | Near models | Frame interval (mean) | p95 |
|---|---|---|---|
| 01:30 (asleep) | 24 | 16.6–16.7 ms | 18.1–19.0 ms |
| 18:00 (awake) | 18 | 16.7 ms | 18.6–19.1 ms |

- **Sleeping costs less, not more.** Asleep is no worse than awake with a third more near models, all with the lids, curl, breath and stirs.
- **Den sleepers cost nothing to draw.** An animal gone into its den isn't drawn.
- **GPU work only where it shows.** The curl, breath and stirs run only near the camera, and the lid code only on shut eyes.

## 9. Where they sleep, and the primates' sit (lane ark-sleep, 2026-11-21)

The owner: "some animals like monkeys are sleeping weird, and also generally animals don't sleep in the open - they find a hiding spot or something".

- **Cover by kind** (`sleep-sites.ts`, used by `behaviour-schedule.ts` `rawRoostOf` and the bed search in `roostOf`). The species' own roost still comes first. When nothing of it is in reach, the cover its kind sleeps in, best first:
  - primates: a limb, then a rock or a ledge;
  - hunters (cats, dogs, bears, hyenas): a cave mouth or den, the foot of a rock, the shade of trees and bushes;
  - small mammals: a burrow, under a bush, a log, a rock, the leaf litter;
  - birds: a branch, a tree hole, a ledge, a post, a rock, the reeds, the water's edge;
  - reptiles and amphibians: a rock face, a burrow, a log, a rock, the leaf litter, a bush's shade;
  - grazers: shade if any (a herd still sleeps clustered round its leader).

  The pick is seeded by id and weighted to the nearest (`placeNear`), so neighbours spread over the cover. Beds keep the walk-region and enclosure checks (`bedFits`) and the collisions (`clearOfSolid`).
- **Never stacked:** ground cover (a bush's shade, a burrow, a log, a rock) is slept *by*: each animal a seeded step of one to two and a half body lengths off the point. A post or a rock's top holds one body, so birds and primates are not sent to one (birds: branch, tree hole, ledge, reeds, water's edge; primates: branch, ledge). A bird whose own roost is on the ground or the water (a crane, a duck) keeps to the reeds, the water's edge or the leaf litter. Collision audit (islands, v2 fixture): overlaps 859,655 on main, 897,357 here, against the limit of 1,063,555.
- **Kept stock's resting figures** (`islands/town/stock-beds.ts`, `scene.ts` roostFigure): a kept mammal in a pen sleeps beside its pen's nearest shelter (field shelter, pig ark, stable, barn; a garden pet by its home's back wall), 21:00 to 06:00 (a night animal 08:00 to 17:00), each a seeded step from the spot, kept in its pen (`inPen`).
- **The town's shelters** (`islands/town/sampler.ts`): shade places at a field shelter's front, a pig ark's mouth, along the farms' barns and stables, at a home's back wall (garden pets), and before a zoo paddock's keepers' shed.
- **Primates sit asleep** (`locomotion/sit-sleep-pose.ts`, `rig-player.ts`). The rig's own primate `sleep` crouched on all fours with the head down. A primate rig now gets a sit posed from its skeleton, replacing that clip (`sit_down`, `sit_up`, `sleep`):
  - the back leans up 58 degrees;
  - the knees are drawn up and the hands rest on them;
  - the head is forward and down in front of the chest;
  - the rump sits where its feet were (on the branch).

  `__arkPosedSit = false` turns it off. `scripts/ark-sit-sleep-sheet.mts` draws it on the fixture rigs.
- **Measure** with `scripts/ark-sleep-sites.mts <snapshot>`: each wild animal's roost, what it is on and the nearest cover. On the live Ark (958 scheduled wild animals), sleepers with no cover were 74 before, about half that after. Most of the rest are group members, which sleep round their leader by design.
- **Zoo primates sleep up** (`islands/town/zoo-swing.ts` zooSleepFrame, `islands/scene.ts` zooSwing): a primate house resident that climbs (a canopy traveller, or a tree or cliff roost: macaques, lemurs, gibbons, baboons) sleeps on the top of one of the hall's climbing-frame beams, its place seeded by its id; the gorillas (nesting) stay on the floor. Before, they slept on the hall floor.

## 10. Its first two hours aboard (2026-12-26)

The owner: an animal a person has just brought aboard is awake for its first two hours, whatever its sleep hours say; after that it sleeps exactly as before.

- **The rule** (`sleep-hours.ts`: `newcomerHoursOf`, `newcomerAwake`): up from `arrived_at` until two hours later, by the shared clock, so it is the same for every viewer. Only one that arrived (`origin` "arrived", or absent), never one born aboard. It is read by date, not by the island's hour, so the next day's same hour is an ordinary one.
- **The schedule** (`behaviour-schedule.ts` `awakeIn`, `ScheduleAnimal.newcomer`): awake is decided at a slot's start, as ever. The slot it arrives in counts. The slot its two hours end in is lived out, the next one takes it to its roost, then it sleeps: the ordinary way there. What it does while up is its own schedule for an animal awake at that hour.
- **Its own alone.** A flock's leader that has just come wakes nobody, and a member that has just come is up among sleepers.
- **Off the schedule** (motion reduced, a pet in its room, a zoo hall, a resting figure, the quick stage of the phone's page): `stateOf`, `awakeNowOf`, `zoo-swing.ts` and `lite/arrival-stage.ts` ask the same.
- **A kind asleep for the season** (`setDormant`): one of it that has just come is up first, then in its den with the others.
- **The card, its day and Talk** follow, as they read the schedule: "Asleep", "Wakes about" and the closed chat (`lib/ark-asleep.ts`) come back when it sleeps. Its log and, in the two hours, its day start with its arrival: it was not asleep here before it came.
- **Not the engine's.** `positions/*` and `hunting.ts` keep the engine's own hours, so what the server decides (a hunt, a meal, hunger) is as before.
- **Tests:** `ark-newcomer-awake`, `ark-newcomer-others` and `ark-newcomer-card` (`src/lib/*.test.ts`).
