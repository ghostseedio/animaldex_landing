# Ark PLAY (owner 2026-12-04 "ok do it"; coordinator 70; lane ARK-FOOD)

Animals that really play do, in safe moments, the same for every viewer.

## 1. Who plays (data)
`scripts/ark-play-profiles.mts` reads a read-only export of each kind's taxonomy and its stored text (field guide and
behaviour evidence; `~/AnimalDex-work/ark-food/play/pull.sql`). It writes `data/ark/play-profiles.json`, which keeps the
sources, and `src/ark-scene/play.json`, which holds the scene's rows (`slug -> "y|forms"` for young only, `"a|forms"` for
adults too). No AI calls.

- **A kind plays only where research says its family plays.** These are cited family priors: Fagen 1981, Burghardt 2005,
  Bekoff 1977/1995 (the canid play bow), Caro 1981 (kittens), Byers 1984 (locomotor play in hoofed young), Pellis &
  Pellis 2009 (rats), Heinrich & Smolker 1998 (ravens), Diamond & Bond 1999 (parrots), Paulos et al. 2010 (dolphins),
  Beckel 1991 (otter slides) and others, one per row in the script.
- **Stored text alone never makes a kind play.** On 2026-12-04, all 28 kinds whose text had play-like words but no
  family prior were false positives: beetles wrestling rivals, turtles sliding into water, "playful" as a metaphor. A
  kind's text only adds forms it names, for example chase or slide.
- **Result: 545 kinds.**
  - 376 play as young only; 169 play as adults too (canids, mustelids, great apes, corvids, parrots, dolphins).
  - Largest families: Bovidae 138, Canidae 61, parrots 46, Felidae 37.
  - Insects, reptiles, fish and amphibians: none.
- **Otters slide.** The sea otter does not, because it has no banks.

## 2. Forms → recipes (`recipe-templates-play.ts`)
| Form | Recipe | What it looks like |
|---|---|---|
| bow (canids) | `play_bout~bow` (pair) | One side play-bows, both rush in and play-fight, break apart, then the **other** side bows: the roles swap (Bekoff). The bout runs up to 4 rounds. |
| pounce (felids) | `play_bout~pounce` (pair) | A leap in, a tumble, a break. |
| box (kangaroos, wallabies) | `play_box` (pair) | They spar standing. |
| wrestle / chase | `play_bout` (pair) | Run in, play-fight, break apart. |
| frisk (hoofed young) | `play_frisk` (stay, young only) | Bursts of running with leaps, then a look round. |
| slide (otters) | `play_slide` (stay) | Slide down the bank into the water, swim, haul out, again. |

The new blocks `play_bow`, `play_fight` and `play_box` reuse the contest bodies in a play tone (gentler, slower). They
are never a strike, a bite or a real fight. Status label: "playing".

## 3. When: safe moments only (`behaviour-recipes.ts`)
- **Fed.** No play while hungry (`condition !== "hungry"`).
- **No weather to shelter from.** `setPlayWeather` takes `weatherAt(...).hints.seekCover` from the shared clock, the same
  for everyone.
- **No awake predator within `PLAY_SAFE_M` (40 m) of either animal.** A predator that sleeps is no bar. The schedule
  already sends an animal to watch a threat it can see.
- **Awake, on land, within reach.** This is the pair machinery's own gate.
- **The young play more often.**
  - A pair of two young plays in one 10-minute pair period in 2 (`PLAY_EVERY.young`).
  - A pair with an adult plays in one period in 4.
  - A young-only kind pairs only its young.
  - Following Fagen 1981, play is mostly juvenile.

## 4. Deterministic
- `wireRecipes`' play pass pairs each player with its nearest same-kind animal within 25 m: littermates first, sorted
  by id, one play pair each. Its other pairs keep their windows.
- Windows come from the pair key and the shared clock, and both sides build the same episode.
- Every viewer sees the same bout at the same moment. `src/lib/ark-play.test.ts` rebuilds the bout from scratch and
  checks it matches.

## 5. Next pushes
- **Push 2: the steered "Play" button.** Only kinds that play. It is lit when a same-kind animal is near and it is safe.
  It plays the invite (the play bow for canids). The partner joins by its own rules. Steerer and watchers see it.
- **Engine link (play feeds young skill_growth).** Only if cheap and cited, with a 3-seed forecast; otherwise skipped
  and said so.
