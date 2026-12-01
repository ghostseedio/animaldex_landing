# Ark animal shadows (SHADOWS lane, 2026-12-01)

The owner, 2026-12-01: "also can you fix the shadows of all the animals, i need ultra realistic shadows as best as you
can, go fully in don't hold back on realism, just aim for lean workflow".

Stills: the dev Ark (`/ark?snapshot=/ark-local/shadows.json`, the v2 fixture plus a sheep, a horse, a giraffe, a ground
beetle, a common frog, a cat and a dog), desktop 1440×900, high tier, the camera following each animal from the side
the sun's shadow falls toward. Three lights: day (11:00, sun 56°), low sun (17:24, sun 9°), overcast (11:00, cloud 0.95).

## Milestone 1: audit

`m1-before-*.jpg` is main as it was (926192f6). `m1-baseline-*.jpg` is main with one line put back (cause 1 below), so
the rest of the audit can be seen at all.

| Animal | Casts a shadow of its posed body | Contact darkening | Darkened in a tree's/house's shade | Float / detach / flicker / acne / peter-pan / vanish |
|---|---|---|---|---|
| ground beetle (1.5 cm) | no: 1 texel at the closest view, so nothing in the map | the footprint blob only (sized to it) | the blob only | — |
| common frog (7 cm) | no: 3-5 texels, filtered away | blob (sized to it) | yes when in a large shade | — |
| cat | rest pose only (cause 2) | soft blob | yes | faint (cause 3) |
| dog (rigged, walking) | rest pose: the legs never move in it (cause 2) | soft blob | yes | faint (cause 3) |
| sheep | rest pose | blob | yes | faint |
| horse | rest pose | blob | yes | faint |
| elephant | rest pose; ears are one sheet each and cast nothing from behind (cause 2b) | blob | yes | before: black streaks over the pond (cause 1) |
| giraffe | rest pose; long neck shadow there at low sun but soft | blob | yes | black shards on the pond surface at low sun |
| flying bird | in the map while inside the shadow box; the blob fades as it leaves the ground (right) | none aloft (right) | — | — |
| swimming duck | none: the sea and the ponds do not receive shadows | none where water covers the ground | — | no shadow on the surface at all (cause 6) |

### Causes

1. **Regression on main (102e2fb6, this morning's fence-acne fix):** the edit replaced
   `this.sun.target.position.set(cx, 0, cz)` instead of adding a line after it. The sun's shadow camera has since looked
   at the world's origin from over the view, so its box missed what the camera looks at: away from the origin no animal,
   tree or house cast a shadow on what you see (the "before" sheets: no animal shadow at a 9° sun; a straight shadow-box
   edge across the grass). Put back in milestone 1. (The fence "stopped flickering" mostly because its shadow was gone;
   the texel-scaled normal offset that commit added is kept.)
2. **The animals' shadows are cast by three's own depth material**, which knows nothing of the animal shader's vertex
   code: rig bones, the live gait, a sleeper lying down, the sleep curl, a head turned, a defence move or a shake. Every
   animal's shadow is its model's rest pose. 2b: three draws back faces only into the shadow map, so a one-sheet ear,
   wing, fin or tail casts nothing from one side, and light leaks under feet.
3. **Shade reads too light.** The sky light and the hemisphere fill were most of the light on open ground: measured on the
   same pixels with and without the sun's shadow (one sun-only mask, every render in one task), an animal's shadow was
   1.3-1.6:1 against the sand beside it and 1.15-1.2:1 on grass, in linear light. A clear day's shade is about 4:1 (two
   stops). (This audit first said 1.9:1 from two separate pixels, lit 166 and shade 124; that was a mis-measurement.)
   With the sky's light off the same shadow is black and sharp (`m1-elephant-full-vs-sun-only.jpg`), so the map is
   right and the balance is what washes the animals' shadows out.
4. **No contact hardening.** PCFSoft is a fixed ~1.5-texel blur: 1.4 cm a texel close in, 17 cm at a wide view. The tier's
   `shadow.radius` (3 or 2) is ignored by three r170's PCFSoft. A giraffe's head shadow is as sharp as its hooves'.
5. **Tiny animals are below the map's texel** (cause of the beetle and frog rows): only the footprint blob grounds them.
6. **Water receives no shadow:** the sea's and ponds' surface materials have `receiveShadow` off, so a swimmer has none
   and a wader's legs end in nothing; the contact blob is (rightly) dropped where water covers the ground.
7. The shadow map is drawn on every `render` call (the reflection pass too): two shadow passes a frame (cost, not look).

## Milestone 2: each animal's shadow is its own posed body

The owner, on the first m2 stills: "they still look like fucking ovals". `m2-pairs-low-sun.jpg` and `m2-pairs-noon.jpg`:
one row per animal, left main as shipped (926192f6: the oval, the sun's box at the origin, the old light), right this
branch, the same view drawn in the same task, so the same instant. Low sun is 08:00 or 09:00 (29° or 41°) and noon
12:00 (58°), picked per animal where the ground its own shadow falls on is in the sun (16:00 put most of the fixture's
animals' shadows in the woods' shade).

What changed (all on the high and medium tiers; the low tier has no shadow map and is as it was):

1. **The posed body casts.** `animalDepthMaterial` (`animal-material.ts`) is the animal shader's own vertex code (rig
   bones and the live gait, the idle, sleep, the curl, a head turned, a defence move, a shake) in a depth material, set
   on every animal mesh (`castPosedShadow`, both creation sites in `index.ts`). The idle's distance gate reads the camera's
   position, which in the shadow pass is the sun's: `arkShadowEye` carries the view's camera instead, so a shadow moves
   as the body does. Both faces draw into the map (`shadowSide = DoubleSide`): an ear, a wing, a tail or a fin that is
   one sheet casts from either side. `m2-sheep-shadow-mask.jpg`: red is what the animals' own casting darkens, the trees'
   casting off, a sun-only render: four legs, the head.
2. **No oval.** Where the sun's map is drawn, an animal's contact shadow is not drawn at all (`ContactShadows.keepUnder`,
   12 cm); only what is smaller (a beetle, a frog's foot-sized body, a fly: under a few of the map's texels) keeps one
   sized to it. The low tier keeps every one.
3. **Shade is a clear day's.** `CLEAR_SHADE` (`lighting.ts`): under a clear sky with the sun more than 14° up, the sky
   light and the fill give way, the sun takes some of it up, and the fill that is left leans to the clear sky's blue.
   Same pixels, one sun-only mask, every balance in one task: an animal's shadow on the elephant's sand went from
   1.0-1.6:1 to 1.9-3.6:1 (08:00-16:00, linear); a tree's shade on grass from 1.9-2.4:1 (hardly shade) to about 8:1
   (three stops, as a photograph shows it), its mean a third of the sunlit grass's, its texture kept (sd 26 against 47 on
   main). The first m2 balance (sky 0.88, fill 0.95, sun 1.3: 4:1 on open sand) crushed the woods' shade to 30-50:1,
   near black and brown (`m2-canopy-shade-before-after-fix.jpg`, left; right as now); the ground there is lit by the
   sky's term almost alone, so no one balance gives both 4:1 in the open and 4:1 under trees. Cloud and dusk bring the soft light back.
5. **Contact where it touches** (`footContacts`, `marks.ts`): a close animal standing still gets a small, tight spot under
   each foot from its own measured footprint (`model-base.json`: a four-footed one's four contacts, a bird's two), a lying
   one a patch under its belly; none walking (its feet swing; the map grounds them). Drawn on the high and medium tiers.
4. **Contact hardening** (high tier only: 2048 map): `shadow-soft.ts` patches three's PCFSoft branch with a blocker
   search and a penumbra from the sun's disc (0.93 cm a metre between caster and ground, 6 texels at most; 12 texels and
   haze blurred tree dapple into a wash). Hooves sharp, a giraffe's head softer. The shadow box's last 6% fades out
   instead of ending in a straight line. Medium keeps three's PCFSoft.


Seen in the stills and not this lane's: the black, flat-cut patches round the elephants on the beach (`elephant` rows,
before and after alike) are their wallow's wet mud (`behaviour-recipes.ts` "a wallow's is its patch of wet mud"), drawn
near black and level, so the beach's slope cuts it in straight lines.

## Milestone 3: contact, water, indoors, far

- **Contact** (milestone 2, point 5): per foot standing, under the belly lying, none walking; the sheep and dog rows.
- **Water** (`m3-water-duck-noon.jpg`: main, this branch with the water's term off, this branch): the bed under shallows
  takes the swimmer's shadow from the ground's own material (offset by the water's depth, as the sun puts it); the
  sea's and the fresh water's shader now read the sun's map too (`ARK_SUN_SHADOW`, `shadow-soft.ts`): out of the sun
  the light scattered in the water is the sky's alone (60% less on a clear day) and the sun's glint is gone, the sky's
  reflection untouched, so a swimmer's or a tree's shadow lies on the surface of deep water and none floats over it.
  The pond reads darker overall in "after" because its bed is lit by the new balance.
- **Town** (`m3-town-noon.jpg`, the two-island snapshot): garden pets and the zoo's seals and python, noon. The seals'
  shadows on the pool's floor; the dog's oval is its posed silhouette.
- **Indoors: not verified by a still.** The town snapshot draws no animal under a roof (pets indoors are not drawn but
  behind a window; the zoo's residents here are in open enclosures). Under a roof everything is in the roof's map
  shadow, lit by the sky and fill like any shade, with the per-foot contact; nothing in this lane special-cases it.
- **Far stand-ins** (`m3-far-stand-in.jpg`: a heron across the pond, red where the stand-in darkens): past the map's box
  (±0.85 × the view distance, at most ±170 m) an animal or herd figure casts nothing in the map, so it gets a streak
  from its own length, width and height thrown away from the sun (`Lighting.shadowFall`), faded in exactly where the
  map's shadows fade out (`Lighting.shadowCover`). The fixture island fits in the box at a whole-island view; it shows
  on a low view across the island.

## Milestone 4: cost

Scene render only (no post), GPU-synced by a 1 px read, median of 48 renders each, interleaved with "before" (main's
shadow: rest-pose depth, PCFSoft, no water shadow), 2880×1486 (high) / 2160×1114 (medium), the two-island snapshot, 11:00:

| tier | crowded zoo | town street | wild plain |
|---|---|---|---|
| high | 8.80 → 9.20 ms (+4.5%) | 9.80 → 9.90 ms (+1.0%) | 14.40 → 14.70 ms (+2.1%) |
| medium | 9.30 → 9.20 ms (−1.1%) | 9.90 → 9.60 ms (−3.0%) | 11.20 → 11.30 ms (+0.9%) |

Medium is within noise (the rule: no more than 10%); the low tier has no shadow map and is unchanged. (rAF fps was tried
and dropped: capped at 60 by vsync and noisy on a Mac shared with other lanes.)

## Round 2: no oval on any tier (2026-12-01 night)

The owner, again: "shadows are still looking like fucking ovals wtf". Why, verified:

- **The low tier had no shadow map** (`TIER_SETTINGS.low.shadows: 0`), so `keepUnder = Infinity` and every animal kept
  its oval. Phones and any loaded machine drop to low (`runtime/pace.ts`); the owner's Mac runs lanes at load 16-27.
- **Under 12 cm** kept an oval on every tier; **far stand-ins** were the same radial blob, stretched: an oval too.
- **Round 1's per-foot contact spots** were placed from the near model's footprint, missed a rig's real feet by a hoof
  or more, and read as grey discs next to the feet (elephant, low tier).
- (The live site has none of rounds 1-2 until the owner deploys.)

What draws an animal's shadow now (`src/ark-scene/planar-shadows.ts`, `animalPlanarMaterial` in `animal-material.ts`):

- **Planar silhouettes**: each animal mesh is drawn again by a child InstancedMesh that shares its geometry, instance
  matrix and attributes, through the same vertex chunks as its depth material (rig skin, idle, defence, shake), so the
  shadow follows the pose. Each vertex slides along the sun's ray onto its instance's plane (`arkPlane`: the ground
  under it, tilted to the slope close in, or the wall or leaf a small one is on). It is multiplied into the ground (the
  ground's texture stays) once per pixel, by a stencil bit: legs over body, or two animals' shadows, never darker twice.
  Drawn last in the opaque queue, so see-through grass in front of it is not darkened.
- **Where**: every animal on low; on medium/high, animals under 12 cm and anything past the map's box (faded in as the
  map fades out). Decided per instance on the CPU; a mesh with nothing to draw is skipped at count 0, no draw call.
- **Contact**: the same posed body straight down, kept only within 6% of its height of the ground (2 mm to 12 cm),
  darker the closer: under a hoof, a paw, a lying belly, on every tier, for near animals. It follows a rig's real feet.
- **Retired**: ovals (`keepUnder = 0`), far streaks and round 1's foot spots. They are built only while a development
  before still asks (`ContactShadows.retired`).

Stills (before = main af47d1b8 as shipped, after = this branch; the same frame drawn twice): `r2-pairs-low.jpg`,
`r2-pairs-medium.jpg`, `r2-pairs-high.jpg` (the 10 subjects at 09:00 and 12:00), `r2-owner-low.jpg` (the islands
snapshot, low forced, an elephant), `r2-beetle-medium.jpg` (a beetle's oval becomes its silhouette, legs and antennae).

### Cost

Scene render only, GPU-synced by a 1 px read, median of 48 renders, before and after interleaved; the islands snapshot,
11:00, clear. Low desktop is 1440×743 at 1×; low phone is 360×603 at 2×, CPU throttled 4×; medium/high are desktop at 2×.

| tier / device | zoo | town | wild | herd (70 m) | whole island (260 m) |
|---|---|---|---|---|---|
| low desktop | 6.6 → 6.8 | 4.5 → 4.4 | 10.8 → 10.5 | 14.2 → 14.2 | 16.9 → 16.7 |
| low phone | 7.8 → 7.5 | 9.0 → 9.4 | 12.6 → 12.4 | 8.4 → 8.4 | 8.5 → 9.3 |
| medium | 8.8 → 9.5 | 8.7 → 8.6 | 9.9 → 10.0 | | |
| high | 23.8 → 23.8 | 28.5 → 28.6 | 44.6 → 44.6 | | |

ms, before → after. Low is within −0.3 to +0.8 ms in every row; the +0.8 (phone, whole island) draws 4 instances, so it
is noise on a Mac shared with other lanes. rAF fps (in `r2cost-*.json`) swings 20-40% between repeats of the *same*
state here and says nothing either way. Draw calls go up by 0-22 (one per species mesh with a shadow).

The alternative, a 512 shadow map on low with animals the only casters, interleaved against planar once both shader
sets were compiled (`r2alt-*.json`):

| low | zoo | wild | herd | island |
|---|---|---|---|---|
| desktop: planar / map512 | 5.0 / 6.1 | 7.2 / 7.8 | 8.4 / 9.3 | 21.2 / 22.3 |
| phone: planar / map512 | 9.1 / 10.5 | 13.8 / 14.9 | 15.2 / 17.1 | 10.9 / 11.2 |

Planar is cheaper in every row (0.3-1.9 ms), and the map would also recompile every receiver at each tier switch.
