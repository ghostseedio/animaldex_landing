# WORLD-LAYOUT stage 5: the server's data for v3

Lane WORLD-TOWN, from 2026-12-02, branch `world-town`. PLAN §2.1, §2.3, §3.6 stage 5. The server picks each file by
`voyage_config.world_layout`; today's (v2) files stay byte for byte, the v3 ones sit beside them. Nothing here is in
the app repo: the coordinator copies the files into AnimalDex `supabase/functions/_shared/ark-positions/`.

## Done

### The town's reach (`town-reach-v3.json`)

- `ARK_TOWN_LAYOUT=v3 npx tsx scripts/ark-town-reach.mts` writes `src/ark-scene/positions/town-reach-v3.json` from the
  v3 plan (`islands/town/reach-file.ts` `TOWN_REACH_FILE` names the layout's file): a 740 × 740 mask at 1 m, 2462
  wildlife spots, 24 wheres, 576 places, 4136 of the server's picks verified against the scene's (0 misses), 517 cases.
- `town-reach.json` is unchanged (`--check` matches). `reach.ts` and `town-reach.ts` are untouched: the mask carries
  its own extent, so the server only chooses the file.
- `PIN.json` `townReachV3` pins it; `ark-town-reach` reads the layout's file and passes on v2 and v3.
- Parts (the generator's `--parts`): a walker's biggest part holds 135,861 of 198,055 land cells on v3 (118,081 of
  170,097 on v2), a climber's 176,610 of 210,726 (158,767 of 182,726): the same share as today.

## Waiting on WORLD-WILD's stage 3 (the final v3 ground and decor)

The positions atlas is learnt by tracing the scene's own placement (tag cells, the trees' and rocks' attach points,
water cells), hunt-geometry measures on the world's samplers, forest-stands reads the wild decor, and the control
atlases bake the samplers: all four are made once the v3 wild island is final.

### Proposed: atlas v5 (to the coordinator, 2026-12-02)

Additive, so atlas v4 decodes and answers as today:

- `AtlasIsland.habitat`: an optional byte grid on the mask's grid (RLE like the mask) indexing a `bands` list
  (`islands/wild/habitat.ts` `HABITAT_BANDS`); `habitatAt(atlas, island, x, z)` (null on a v4 atlas).
- `Sheet.habitats`: the bands the species' verified homes stand in on v3, from the scene's placement (not a hand table).
- `POSITIONS_VERSION` 5; contract.json regenerated in the app repo.
