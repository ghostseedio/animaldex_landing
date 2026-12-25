# Habitat type corrections, 24 December 2026

The accuracy review of 24 December found 214 kinds whose stored habitat type (`voyage_species.zone`) does not match where the
animal lives: a Star-nosed Mole in woodland, a Lesser Grison in the desert, coastal fish in the open ocean, the Striped
Albatross (a butterfly) at sea. 208 are corrected here; the list with a reason for each is `zone-corrections.tsv`.

**State: the web side is ready. The types themselves are not live yet, because the engine must read the new map table first.**

## Why the order matters

The type decides where a newcomer lives, what grows there and who hunts there. The engine finds an animal's home in
`atlas-v3.json`, by kind and zone. A kind with no entry for a zone has no home there: it takes no part in encounters, so a
hunter would starve. 147 of the 208 kinds are hunters.

So each of them now has a second entry, the corrected zone, beside the one it had. Nothing else in the table changed:

- all 2,788 kinds keep every home they had (each row compared; 63,037 homes sampled, none moved);
- 2,580 kinds are unchanged to the byte;
- the 208 have homes in their corrected zone (8,993 sampled, none missing);
- one sheet serves both zones: the corrected zone's, with the old zone's habitat bands and the wider of the two home ranges.

## Steps

1. **Deploy the web.** It serves `public/ark/engine/atlas-v3.2d9a919b05ca.json.gz`. The older tables stay, so today's engine
   keeps working.
2. **Move the engine to it** (AnimalDex): copy `src/ark-scene/positions/atlas-v3.json` and `contract.json`, set
   `WORLD_V3_FILES["atlas-v3.json"]` in `voyage-world/engine-deps.ts` and the reach table's pin to
   `2d9a919b05ca4464bbcfed53e39aeefd65ea8f907c7fed1060c804251b8fd341`, and deploy the functions and the control server.
3. **Run `zone-corrections.sql`.** It touches only kinds that still have the type that was reviewed, keeps a backup, and stops
   if one differs. Animals already aboard keep their zone and their home.
4. **Refresh the island rules** for these kinds the usual way (`voyage_species_islands_rules`): 19 of them move to the town's
   type and 12 leave it.

## With the same engine deploy: sleep for 17 more kinds

On 25 December 17 kinds were corrected to "active at any hour": #225, #599, #726, #760, #833, #876, #957, #985, #1096, #1207,
#1208, #1347, #1353, #1366, #1487, #1525 and #1553. Such an animal sleeps by the hours in `positions/sleep.json`, and that
table has no row for these kinds yet, so a newcomer of them would never sleep. None was aboard on 25 December. Run
`scripts/ark/generate_sleep_hours.py` (AnimalDex) and copy the new `sleep.json` to both repositories with its pin.

## Afterwards

When the generators next run on the live catalogue:

- `will/species.json` (names and zones, pinned in both repositories) also still has the 60 names corrected the same day;
- `map/species.json`, `depth-bands.json`, `data/ark/behaviour-profiles.json`: the rows named `slug#zone` can go, and so can the
  hold on `striped-albatross`.
- `positions/town-reach.json` (pinned in both repositories): #2390 Eastern Slow-worm and #2391 Española Lava Lizard are no longer
  small enough for the "small crawler" mark. Their rows keep it until the reach file is made again.

## What the page needed

A few kinds are placed by a table row that came from their old type. They have a second row, `slug#zone`, read only for an
animal of that zone, so nobody aboard today moves:

- `depth-bands.json`: ten water animals (two storm petrels float, the harp sponge stands on the deep floor, the dusky sleeper
  lives in fresh water);
- `map/species.json`: seven whose spot was only their old zone's default, such as the stone centipede (desert sand, now dead wood).

The striped albatross is held off the sea only while its zone is the sea.

## Left as they were

| Kind | Type | Why |
| --- | --- | --- |
| #401 Great Frigatebird | seashore | nests and roosts on islands and coasts; both types fit |
| #794 Bengal Tiger | rainforest | lives in many habitats; only one check flagged it |
| #1265 Cliff Swallow | mountains | cliffs are its natural nest site; only one check flagged it |
| #1828 Kemp's Ridley Sea Turtle | open_ocean | migrates through open sea; only one check flagged it |
| #1741 Dark Fishing Spider | wetland | its own text puts it at the water's edge |
| #1245 Golden-fronted Bowerbird | woodland | its homes already stand in mountain forest, where it lives |

## Making the table

```
ARK_WORLD=v3 npx tsx scripts/ark-positions-atlas.mts --catalogue <[[id,slug,zone],...]> --slots <{zone:count}> --out part.json
npx tsx scripts/ark-positions-atlas-add.mts --second-zone yes --base <atlas-v3.json> --parts part.json --out <atlas.json>
```
