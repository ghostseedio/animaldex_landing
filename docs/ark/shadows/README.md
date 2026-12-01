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
3. **Shade reads too light.** The sky light and the hemisphere fill are about half the light on open ground at noon: on
   the elephant still, lit ground 166 and its shade 124 (sRGB), about 1.9:1 in linear light; a clear noon is nearer 4:1.
   With the sky's light off the same shadow is black and sharp (`m1-elephant-full-vs-sun-only.jpg`), so the map is
   right and the balance is what washes the animals' shadows out.
4. **No contact hardening.** PCFSoft is a fixed ~1.5-texel blur: 1.4 cm a texel close in, 17 cm at a wide view. The tier's
   `shadow.radius` (3 or 2) is ignored by three r170's PCFSoft. A giraffe's head shadow is as sharp as its hooves'.
5. **Tiny animals are below the map's texel** (cause of the beetle and frog rows): only the footprint blob grounds them.
6. **Water receives no shadow:** the sea's and ponds' surface materials have `receiveShadow` off, so a swimmer has none
   and a wader's legs end in nothing; the contact blob is (rightly) dropped where water covers the ground.
7. The shadow map is drawn on every `render` call (the reflection pass too): two shadow passes a frame (cost, not look).
