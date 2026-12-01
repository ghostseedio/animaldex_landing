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

Cost (scene render only, GPU-synced ms, twice the pixel density, interleaved after/before; measured with 12-texel
PCSS, so an upper bound): high +6.2% crowded zoo, +6.4% town street, -0.7% wild plain; medium +1.9%, 0.0%, +1.0%.
Milestone 4 measures again.
