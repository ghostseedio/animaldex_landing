# Ark credits

Every third-party asset the Ark uses, with its licence: one section per lane (graphics, the asset library and the reef, sound and the ambient beds, the animal look). Only CC0, public domain, CC BY and CC BY-SA, or another licence free for commercial use, checked before download. Nothing NC or ND, because Pro is paid.

## Graphics (terrain, water, sky)

Every asset the Ark scene (`src/ark-scene`, `public/ark`) uses from outside the project. Licence checked before download. Downloads are kept outside the repo; only the processed files below are committed.

| Asset | Source | Licence | Used as | Committed file(s) |
|---|---|---|---|---|
| leafy_grass | https://polyhaven.com/a/leafy_grass | CC0 (polyhaven.com/license) | ground: grass layer | `public/ark/graphics/ground-albedo-512.webp`, `ground-normal-512.webp` (layer 0) |
| forest_leaves_02 | https://polyhaven.com/a/forest_leaves_02 | CC0 | ground: forest floor | same strips, layer 1 |
| dirt | https://polyhaven.com/a/dirt | CC0 | ground: soil, paths | layer 2 |
| coast_sand_01 | https://polyhaven.com/a/coast_sand_01 | CC0 | ground: dry sand, desert | layer 3 |
| damp_beach_sand | https://polyhaven.com/a/damp_beach_sand | CC0 | ground: wet sand at the waterline | layer 4 |
| rock_face_03 | https://polyhaven.com/a/rock_face_03 | CC0 | ground: rock on slopes, cliffs; rocks | layer 5 |
| brown_mud_02 | https://polyhaven.com/a/brown_mud_02 | CC0 | ground: wetland mud, river banks | layer 6 |
| snow_02 | https://polyhaven.com/a/snow_02 | CC0 | ground: snow | layer 7 |
| farm_soil | https://polyhaven.com/a/farm_soil | CC0 | ground: tilled fields | layer 8 |
| kloofendal_48d_partly_cloudy_puresky | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0 | sky light (image-based lighting) | `public/ark/graphics/sky-day.hdr` (downsampled) |

Processing: the 1k JPG diffuse maps are high-passed (large-scale light drift divided out, so repeats don't show) and resized to 512 px; the OpenGL normal maps are resized to 512 px; each set becomes one layer of a vertical strip, read into a texture array at load. Licences: Poly Haven "Our assets are all licensed as CC0" (polyhaven.com/license, checked 2026-11-11); ambientCG is CC0 1.0 (docs.ambientcg.com/license, checked 2026-11-11, nothing used from it yet).

Tools (not shipped): `playwright-core` (Apache-2.0, existing dev dependency) for the golden-shot harness.

## Asset library (`public/ark/assets/v1`, the asset lane)

Every mesh in `public/ark/assets/v1/` (trees, plants, rocks, forest floor) is generated in this repo by `scripts/ark-assets/` (procedural Python, run inside Blender 5.2 for the contact-sheet renders): no downloaded models, textures or scans. Colour is vertex colour only (no textures, so no KTX2). Made for AnimalDex and released as CC0 1.0 by its authors; no attribution needed.

| Asset | Source | Licence | Author | Committed file(s) |
|---|---|---|---|---|
| Trees (12 kinds, 33 variants), plants (76), rocks (21: boulders, clusters, cliff faces, scree, pebbles, shells, tide-pool rocks, cave mouths, stalactites, stalagmites), forest floor (13: logs, twigs, cones, leaf litter) | generated: `scripts/ark-assets/{trees,plants,rocks,floor}.py` | CC0 1.0 (made in this repo) | AnimalDex (asset lane, 2026-11-11) | `public/ark/assets/v1/<set>/*.glb`, `<set>/attach.json`, `src/ark-scene/assets-manifest.json` |

Tools (not shipped): Blender 5.2 (GPL-3.0, renders the contact sheets only; nothing from it is in the output), gltfpack 1.3.0 (MIT, npm `gltfpack@1.3.0`, meshopt compression; the same pinned tool the model lane uses), Pillow (HPND, contact-sheet layout), three.js `GLTFLoader` + `MeshoptDecoder` (MIT, existing dependency, `scripts/ark-assets/verify.mjs`).

### The island's own rocks (scenery lane, the motion 100x pass, 2026-11-12)

The mountain's crags, scree and boulders, and the decor's rocks on the mountain and the ice, are made in code at run time by `src/ark-scene/rock-shapes.ts` (a seeded icosphere fractured along joint planes, stepped along bedding, crevice-shaded vertex colours) and placed by `src/ark-scene/rock-layout.ts` and `rock-assets.ts`: no downloaded models, textures or scans, nothing third-party. The surface grain is the ground's CC0 `rock_face_03` (Poly Haven, above), already credited. The tree crowns' measurements (`src/ark-scene/tree-footprints.json`, `scripts/ark-tree-footprints.mjs`) are taken from the asset library's own trees.

| Asset | Source | Licence | Author | Committed file(s) |
|---|---|---|---|---|
| Rocks: crags (8 shapes), boulders (6), slabs (3), scree (4), each at three levels of detail | generated in code at run time | CC0 1.0 (made in this repo) | AnimalDex (scenery lane, 2026-11-12) | `src/ark-scene/rock-shapes.ts`, `rock-layout.ts` |

Batch 4, reef and coast water (`reef.ts`, `reef-render.ts`, `fish-schools.ts`, `fish-render.ts`): no third-party assets. Every coral, sponge, anemone, kelp and seagrass shape, every fish and every surface pattern is built in code.

## Sound

### Where the sounds come from

The Ark plays the same recordings as the chat's animal sounds. Nothing new is downloaded for them.
- **Bucket:** `animal-chat-sounds`.
- **Records:** `AnimalDex/scripts/animal-sounds/`.
- **Audit:** 2026-11-11, in the liveliness lane's report.

**Species recordings.**
- **Path:** `v1/<species_profile_id>/manifest.json` with `"kind": "species"`.
- **What they are:** real field recordings of that one species, from iNaturalist, Wikimedia Commons and GBIF.
- **Coverage:** 657 of the 2,680 Ark species.
- **Who recorded what:** each manifest's `credits` (recordist, licence, source, page). The full list is `AnimalDex/scripts/animal-sounds/data/published-species.csv`.
- **Held back:** 47 banks never play, in the Ark's calls, its clips, or the chat's animal sounds. The list is `src/lib/held-sound-banks.ts`.
  - 18 were held by the chat's final listen.
  - 48 were held on 2026-12-05 because they play another animal or none at all. Examples: the domestic pig's played guinea pigs, the drill's a power drill, the gray wolf's a barking dog. These came from Wikimedia Commons files that the catalogue's free-text search matched by a word, and the final listen let them through. The audit is in `~/AnimalDex-work/calls/stage-2/published-audit.md`. Each will be rebuilt from its own species' recordings.
  - 5 more of the 17 'worth a listen' (markhor, mouflon, European wildcat, brown bear, Grévy's zebra) were held the same day: a domestic relative, a chewing sound, or a file of uncertain origin, with no clean rebuild.
  - Rebuilds for 33 kinds are staged in `~/AnimalDex-work/calls/stage-2-fix/`. A held kind plays again only once its rebuilt bank is uploaded and its id is removed from the list. The 24 rebuilds of the 48 were published on 2026-12-05 and leave the list; 24 of the 48 stay held. Of those, the green peafowl and the termite get the shared forest-floor and grassland habitat pointers (staged in `stage-2-fix/habitat-pointers/`) and leave the list once they are uploaded. The domestic goat, the domestic pig and the Eurasian wolf stay held until a clean recording of their own calls turns up.

**xeno-canto banks (lane CALLS, 2026-12-04).** The owner asked for xeno-canto recordings for the Ark kinds with no voice of their own.
- **Searched:** 708 kinds (no own bank, a call in their repertoire, a two-word scientific name); one API v3 query each, one request at a time.
- **Licences:** only 48 of the 4,988 recordings found had a licence free for commercial use. The rest are CC BY-NC-SA or CC BY-NC-ND.
- **Filters:** quality A or B, no other species named, no playback.
- **Listening:** the same pipeline as every bank (`AnimalDex/scripts/animal-sounds`): analyse, the ear, cut, the final listen.
- **Breeds:** breeds were left to their kind's own bank (A1). Examples are the duck and pig breeds, which would otherwise get mallard and wild boar recordings.
- **Result:** 7 banks. Each recording's licence was checked again on its page before staging.
- **Credits:** in each manifest (`"source": "xeno-canto"`), so the Sounds panel lists them like any other bank.
- **Status:** they play once the coordinator has uploaded them to the bucket.

| Kind | Bank | Recordist | Licence | Original |
|---|---|---|---|---|
| Giant Waxy Monkey Frog | sprite-085d077a | M.S. Hoogmoed | CC BY 4.0 | https://xeno-canto.org/882828 |
| Great Blue Turaco | sprite-8a209ba3 | paulo kivuyo | CC BY-SA 4.0 | https://xeno-canto.org/781312 |
| Macaroni Penguin | sprite-2db26fe9 | Kevin Guille | CC0 | https://xeno-canto.org/864003, https://xeno-canto.org/864004 |
| Paradoxical Frog | sprite-c5b7227e | M.S. Hoogmoed | CC BY 4.0 | https://xeno-canto.org/882845 |
| Roseate Tern | sprite-42141a50 | Doug Hynes | CC BY-SA 4.0 | https://xeno-canto.org/993637, https://xeno-canto.org/1036207 |
| Thick-billed Murre | sprite-284f44b6 | steve | CC BY-SA 4.0 | https://xeno-canto.org/817317 |
| Wilson's Storm Petrel | sprite-23de5b92 | Kevin Guille | CC0 | https://xeno-canto.org/863017 |

**Habitat beds.**
- **Path:** `v1/habitat/<habitat>/sprite-<sha8>.m4a`.
- **What they are:** real recordings of a place, shared by every species of that habitat.
- **Use in the Ark:** ambient beds only. Never an animal's voice.

**Licences in use.** The habitat beds' credits are in the table below; the species banks' are in the published CSV.

| Licence | What it requires |
|---|---|
| CC0 | Nothing. Credited anyway. |
| Public domain | Nothing. Credited anyway. |
| CC BY (2.5, 3.0, 4.0) | Credit the recordist and licence, and link the original. |
| CC BY-SA (1.0, 2.5, 3.0, 4.0) | Credit and link as for CC BY. Our trimmed, level-matched cuts of these recordings stay under CC BY-SA. |

### How the Ark credits them on screen

The credit lines come from the manifests themselves. `soundCreditLines()` in `src/lib/ark-sound.ts` dedupes them by recordist, licence and source, and sorts them.

1. **Sounds panel:** opened from the sound toggle. It lists every recording heard in this visit, as "Recordist (licence, source)", each linking to its original `page`. It shows both the calls (species banks) and the beds (habitat banks).
2. **Tap card:** when the tapped animal has its own voice, the card adds one "Sounds:" line with its recordists. A breed calling with its kind's voice (A1) credits the kind's recordists.
3. **Clips and the livestream:** sounds used in a recorded clip are listed in the clip's description from the same function.

A recording that would play without its manifest's credits is not played. The parser drops any credit without a recordist, licence and source.

### Habitat beds used as ambience

Copied from `AnimalDex/scripts/animal-sounds/data/published-habitats.csv`.

| Ark bed | Habitat bank | Credits |
|---|---|---|
| waves | shore (`sprite-9f77a0de`) | Jarrod stanley (CC0); Ganesh Mohan T (CC BY-SA 4.0); earthcalling (public domain); Dsw4 (CC BY 3.0); me (CC BY-SA 3.0). All Wikimedia Commons. |
| wind | grassland (`sprite-5cea18c0`) | Beeld en Geluid (CC BY-SA 3.0, Wikimedia Commons) |
| river | river (`sprite-6be9222a`) | Dirtslayer (PD); Amada44 (CC BY-SA 4.0); Thomas Bresson (CC BY 4.0); stephan (PD); Dsw4 (PD), all Wikimedia Commons. National Park Service (PD). |
| pond | pond (`sprite-b8de66d4`) | Burkhard Mücke (CC BY-SA 4.0); thoschi (CC0); Andrew Migneault (CC BY-SA 4.0); Amuzujoe (CC BY-SA 4.0). All Wikimedia Commons. |
| forest by day | forest-canopy (`sprite-a6e8f999`) | Robert EA Harvey (CC BY-SA 4.0); luc de bruijn (CC BY 3.0); Gravity Sound (CC BY 4.0); W.carter (CC BY-SA 4.0). All Wikimedia Commons. |
| forest by day, rainforest | rainforest (`sprite-124204c6`) | Robert EA Harvey (CC BY-SA 4.0); Mijesty (CC BY-SA 4.0); Gravity Sound (CC BY 4.0); Beeld en Geluid (CC BY-SA 3.0). All Wikimedia Commons. |
| underwater | open-ocean (`sprite-0809ccac`) | L. Ginzkey (CC BY 2.5); Crone T, Wilcock W, Barclay A, Parsons J (CC BY 2.5). Both Wikimedia Commons. |
| underwater, reef | reef (`sprite-8e0e78d2`) | H.dav.are (CC BY-SA 4.0); Caldas-Morgan M, Alvarez-Rosario A, Rodrigues Padovese L (CC BY 4.0). Both Wikimedia Commons. |
| polar wind | snow-ice (`sprite-e229331d`) | Beeld en Geluid (CC BY-SA 3.0, 2 recordings); National Park Service (PD); Ludwig Berger (CC BY-SA 4.0) |
| desert wind | desert (`sprite-5e750224`) | Tvabutzku1234 (CC0); Beeld en Geluid (CC BY-SA 3.0); 胡蘿蔔 (CC0). All Wikimedia Commons. |

### Still needed

Rain, the night beds (crickets, frogs), the dawn chorus, thunder (inside the storm bed) and mountain wind now have recordings of their own: see "Ambient beds" below. Nothing else is needed for the beds. `ARK_AMBIENT_SOURCES` in `src/lib/ark-sound.ts` still lists them as needed; the engine takes those beds from `src/ark-scene/ambient-beds.ts` instead.

### Footsteps, splashes, paddling and shake-offs (PERF lane, 2026-12-04)

No recordings and no downloads: every one is synthesised in the browser (`src/ark-scene/ark-audio.ts` playFx) from one second of white noise made after the tap, shaped by a filter, an envelope and (a hoof's weight, a big plunge) a low sine thump, as `src/lib/ark-footsteps.ts` decides (foot by body, ground by where the foot is, size and speed). There is no third-party licence to credit; the Sounds panel lists them once heard as "synthesised in the browser (no recordings)" (`SYNTH_CREDIT`).

### Ambient beds (the Ark's own files)

Looping beds (and two thunder one-shots, `thunderClaps`) in `public/ark/sound/ambient/<id>.webm` (Opus) and `<id>.m4a` (AAC), chosen by `selectAmbientBeds` in `src/ark-scene/ambient-beds.ts` from the table in `ambient-beds.json`. Each is a cut of one real recording (night insects mixes two recordings; forest by day lays two calm stretches of one morning together), made by `scripts/ark-ambient/make_beds.py` from `scripts/ark-ambient/beds.recipe.json`: crossfaded loop, loudness-normalised, mono. Every licence was checked on its source page on 2026-11-11, before download. Downloads went to their own folder and nothing in them was run.

Only public domain (US National Park Service; pdsounds.org authors' public domain releases; a recordist's own Public Domain Mark) and CC0. Nothing needs attribution, and we credit everyone anyway: `ambientCredits()` gives the Sounds panel one line per recordist, from the same table.

| Bed | Recording | Recordist | Licence | Source page |
|---|---|---|---|---|
| rain | Light rain, distant thunder, 5 July 2016, deep woods, Midwest USA (38 s on, no thunder in the cut) | kvgarlic (freesound.org/people/kvgarlic) | CC0 1.0 | https://commons.wikimedia.org/wiki/File:Light_Rain_Distant_Thunder_July_5th_2016.wav |
| storm | Rain and thunder, 13 November 2008 | ezwa (pdsounds.org) | Public domain (author's release) | https://commons.wikimedia.org/wiki/File:Rain_and_thunder_(1).ogg |
| night_insects | Country night noise, 9 May 2008 | hc (pdsounds.org) | Public domain (author's release) | https://commons.wikimedia.org/wiki/File:Country_night_noise.ogg |
| night_insects | Crickets, Mojave National Preserve | National Park Service | Public domain (US government work) | https://www.nps.gov/subjects/sound/sounds-crickets.htm |
| night_frogs | Western chorus frogs in Moraine Park, Rocky Mountain NP | J. Job, National Park Service | Public domain (US government work) | https://www.nps.gov/romo/learn/photosmultimedia/sounds-wildlife-soundscapes.htm |
| dawn_chorus | Dawn chorus near Mammoth Hot Springs, Yellowstone, 28 June 2014 | Jennifer Jerrett, National Park Service | Public domain (US government work) | https://www.nps.gov/yell/learn/photosmultimedia/sounds-dawnchorus.htm |
| forest_day | Morning soundscape from Finch Lake, Rocky Mountain NP, 20 June 2016 | J. Job, National Park Service | Public domain (US government work) | https://www.nps.gov/romo/learn/photosmultimedia/sounds-ambient-soundscapes.htm |
| wind_trees | Strong wind in the trees, Lower Geyser Basin, Yellowstone, 21 March 2015 | Peter Comley, National Park Service | Public domain (US government work) | https://www.nps.gov/yell/learn/photosmultimedia/sounds-soundscapes.htm |
| mountain_wind | Wind soundscape from Gem Lake, Rocky Mountain NP, 25 May 2016 | J. Job, National Park Service | Public domain (US government work) | https://www.nps.gov/romo/learn/photosmultimedia/sounds-ambient-soundscapes.htm |
| surf | Glassy winter surf, Silver Strand, Coronado, California, 30 November 2012 | Rolf Yngve (radio aporee ::: maps) | Public Domain Mark 1.0, set by the recordist | https://archive.org/details/aporee_15707_18266 |
| shore | Waves on the shore of Lake Ontario, Webster NY, autumn 2008 | Dsw4 | Public domain (author's release, PD-self) | https://commons.wikimedia.org/wiki/File:Waves.ogg |
| rapids | Stream soundscape from the Black Canyon Trail, Rocky Mountain NP, 25 May 2016 | J. Job, National Park Service | Public domain (US government work) | https://www.nps.gov/romo/learn/photosmultimedia/sounds-ambient-soundscapes.htm |
| waterfall | Siklawica waterfall, Tatra Mountains, Zakopane, Poland, 4 November 2025 | alas23/sala (radio aporee ::: maps) | Public Domain Mark 1.0, set by the recordist | https://archive.org/details/aporee_70170_81768 |
| pond | Dawn wetland soundscape, Moraine Park, Rocky Mountain NP, 18 May 2016 | J. Job, National Park Service | Public domain (US government work) | https://www.nps.gov/romo/learn/photosmultimedia/sounds-ambient-soundscapes.htm |
| thunder_near, thunder_far (one-shots after lightning) | Thunder, NPS Natural Sounds and Night Skies Division | National Park Service | Public domain (US government work) | https://www.nps.gov/subjects/sound/sounds-thunder.htm |

**Where each licence is stated:**
- **NPS:** "The files are in the public domain and may be downloaded" (Sound Gallery, https://www.nps.gov/subjects/sound/gallery.htm); "The recordings found here are in the public domain and may be downloaded and used without limitation; however, please credit the National Park Service" (Rocky Mountain library, https://www.nps.gov/romo/learn/photosmultimedia/soundlibrary.htm); "The files available here were recorded in the park and are in the public domain" (Yellowstone library, https://www.nps.gov/yell/learn/photosmultimedia/soundlibrary.htm). Yellowstone recordings co-credited to MSU's Acoustic Atlas were left out, because MSU is not the federal government.
- **Wikimedia Commons:** each file page's licence template (`cc-zero`, `PD-self`, or `PD-pdsounds.org` + `PD-author`), read through the Commons API on 2026-11-11, and each page checked for deletion or copyright-violation tags. None had any.
- **radio aporee ::: maps (Internet Archive):** the item's licence, set by the recordist when uploading: Public Domain Mark 1.0. This marks the recording free of known restrictions. It is not the formal CC0 waiver, so it is the one licence here an owner might want to swap out; the shore recording (Dsw4, PD-self) could stand in for surf.

**Looked at and not used:**
- **Jarrod stanley's uploads on Commons** ("Ocean Waves on a Tropical Beach", "James River Rapids", "Georgia Rapids", "Florida Rapids", the Iguazu falls): marked CC0, but nominated for deletion on 2026-10-28 as copyright violations (re-uploads of YouTube videos). Not used. **The chat's shore habitat bank (`sprite-9f77a0de`, credited "Jarrod stanley (CC0)" above) may hold one of these: worth checking before the Ark plays it.**
- **Vojníkov weir (Juandev, Commons):** tagged `PD-ineligible`, a doubtful claim for a field recording.
- **BigSoundBank (CC0):** the site refuses automated downloads. **Freesound:** needs a login. Neither was used.
- **Snowmelt into Okanagan Lake (Extemporalist, CC0):** recorded too quietly to use.

## Animal look (fur, feathers, scales, eyes, contact shadows, close-up skins)

No third-party art. The surfaces (fur, feathers, scales, skin, shell, slime), wet, dust, eye catchlights, fur shells and contact shadows are procedural (`src/ark-scene/animal-look-shader.ts`, `marks.ts`). The close-up skins are the project's own talking-model textures (`<build>/assets/<slug>.talking.jpg`), re-encoded.

| Component | Source | Licence | Used as | Committed file(s) |
|---|---|---|---|---|
| Basis Universal transcoder (JS + WASM) | three.js r170 `examples/jsm/libs/basis/` (byte-identical copy of the npm package's files; Basis Universal by Binomial) | Apache-2.0 (Basis Universal), redistributed in three.js (MIT) | decodes the KTX2 close-up skins in the browser | `public/ark/basis/basis_transcoder.js`, `basis_transcoder.wasm` |

Tools (not shipped): `basisu` 2.50 (Basis Universal, Apache-2.0, `brew install basis_universal`) builds the close-up skins offline (AnimalDex `scripts/talking-models/ark/export_closeup.py`).

## Town island (`src/ark-scene/islands/`, lane T2)

Every building, street, fence, tree, bin, boat, stall and zoo enclosure on the town, countryside and zoo island is generated in code (`src/ark-scene/islands/town/render/`), coloured by vertex colours, with no models or scans downloaded. Made for AnimalDex; no attribution needed. The cars and bicycles are Quaternius's CC0 models (below). The town reuses the Ark's existing CC0 day sky (`public/ark/graphics/sky-day.hdr`, credited under Graphics above) and its shared lighting.

### The town's ground and paving (lane GA, 2026-11-12)

Six CC0 texture sets from Poly Haven for the paving, each at its measured real size (true scale). The licence was checked on each asset's page before download: "CC0" on every page; polyhaven.com/license, "CC0 means absolute freedom", checked 2026-11-12. The 1k JPGs were kept outside the repo. Only the processed arrays are committed.

| Asset | Source | Licence | Real size | Used as | Committed file(s) |
|---|---|---|---|---|---|
| asphalt_02 | https://polyhaven.com/a/asphalt_02 | CC0 | 3.0 m | carriageways, under worn paint | `public/ark/graphics/town-albedo.ktx2`, `town-normal.ktx2` (layer 0) |
| concrete_pavement | https://polyhaven.com/a/concrete_pavement | CC0 | 1.8 m | pavement slabs, garden paths | same arrays, layer 1 |
| cobblestone_floor_03 | https://polyhaven.com/a/cobblestone_floor_03 | CC0 | 2.4 m | the market square's granite setts | layer 2 |
| gravel_floor | https://polyhaven.com/a/gravel_floor | CC0 | 2.25 m | towpaths, zoo paths, gravel drives | layer 3 |
| patterned_brick_floor | https://polyhaven.com/a/patterned_brick_floor | CC0 | 1.81 m | block-paved drives, the zoo plaza | layer 4 |
| granite_tile | https://polyhaven.com/a/granite_tile | CC0 | 2.3 m | kerbs (top and face), quay flags, church walks | layer 5 |

- **Processing** (`scripts/ark-town-textures.mjs`):
  - the diffuse map is half high-passed (the light drift of a wrapped blur is divided out, so the repeats don't show) and resized to 512 px; the roughness map goes into its alpha;
  - the OpenGL normal map is resized to 512 px;
  - each set becomes one layer of a KTX2 2D array: the albedo in ETC1S (sRGB, 556 KB), the normals in UASTC with Zstandard (1,346 KB), both with mipmaps.
- **The rest of the town's ground** (grass, soil, mud, sand, wet sand, leaf litter, tilled soil) reads the wild ground's existing Poly Haven strips (Graphics, above). Nothing new is downloaded for them.
- **Decals and close-up detail:** the cracks are the asphalt's own. The stains, puddles, ripples, wheel tracks, repair patches, manhole and grating patterns, leaves, weeds, stones, daisies and litter are made in code (`render/surfaces.ts`, `render/near.ts`).
- **Street furniture, lamps and signs** are made in code (`render/furniture.ts`). The signs and the bus stop flags carry no text, names or logos.

Tools (not shipped): `basisu` 2.50 (Basis Universal, Apache-2.0; only its ETC1S and UASTC LDR 4x4 codecs, which three's bundled transcoder reads), `sharp` (Apache-2.0, an existing dev dependency).


### The town's trees, planting, farm and zoo barriers (lane GC, 2026-11-13)

No third-party assets. Every tree, shrub, reed and lily pad on the town island is from the Ark's own asset library (above: generated in this repo by `scripts/ark-assets/`, CC0 1.0), and everything else is made in code. Downloaded tree models were looked at and not used: Poly Haven's photoscanned trees carry 2k–4k textures and hundreds of thousands of triangles each (over the phone tiers' budgets), and the stylised low-poly packs (Kenney's Nature Kit, Quaternius' nature packs, both CC0) do not match the chosen "detailed, slightly stylised natural" look; neither carries the wind weights, levels of detail and measured crowns the Ark's tree spacing and sway need.

| Asset | Source | Licence | Author | Committed file(s) |
|---|---|---|---|---|
| Town trees: common lime (3 variants: park, street form with a lifted crown, a big park tree), London plane (2), English yew (2), garden cherry (2: in leaf, in blossom), each at four levels of detail with wind weights | generated: `scripts/ark-assets/trees.py` (four new species beside the wild island's twelve) | CC0 1.0 (made in this repo) | AnimalDex (lane GC, 2026-11-12) | `public/ark/assets/v1/trees/{lime,plane,yew,cherry}-*.glb`, their rows in `trees/attach.json`, `src/ark-scene/assets-manifest.json`, `tree-footprints.json`, `tree-attach.json` |
| The library's oak, birch, willow, pine, apple and acacia trees; holly and hazel bushes; common reed, reedmace and lily pads (already in the library) | the asset library above | CC0 1.0 | AnimalDex (asset lane) | (existing files, reused) |
| Leafy hedges and hedgerows, flower beds, standing crops, bales, troughs, hay shelters, five-bar gates, zoo barriers (glass, welded mesh, cranked tops, rockwork, dry-stone walls, timber and cable fences), aviary frames and netting, narrowboats and fishing boats, the canal lock's gates | made in code: `src/ark-scene/islands/town/render/{nature,zoo-barriers,instanced,scenery}.ts`, `islands/town/farm.ts` | CC0 1.0 (made in this repo) | AnimalDex (lane GC) | (code only) |

The zoo's signs are plain boards with a round pictogram: no lettering, names or logos. The boats carry no names.

### The town's cars and bicycles (lane GB, 2026-11-12)

Low-poly models with material colours only (no textures, no logos), checked CC0 before download: each pack's page on quaternius.com links its licence to creativecommons.org/publicdomain/zero/1.0, and the Cars download's own `License.txt` reads "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication" (checked 2026-11-12). The OBJ and MTL files were kept outside the repo; only the processed binary is committed. Made into it by `scripts/ark-town-vehicles.mts` (turned, stood, scaled to true length, materials sorted into classes, welded, a second level simplified with meshoptimizer 0.18.1, MIT, an existing dependency's dependency, tooling only).

| Asset | Source | Licence | Author | Used as | Committed file |
|---|---|---|---|---|---|
| Cars pack: Taxi (its roof sign cut off), NormalCar1, NormalCar2, SUV, SportsCar, SportsCar2 | https://quaternius.com/packs/cars.html | CC0 1.0 | Quaternius | the saloon, hatchback, city car, SUV, coupe and estate, parked and moving | `public/ark/assets/town-v1/vehicles.bin` |
| Public Transport pack: Bicycle | https://quaternius.com/packs/publictransport.html | CC0 1.0 | Quaternius | bicycles left out by doors and shops | same file |

The cars' far proxies, their colours and lamps, and every shop sign's pictogram are made in code (`render/vehicles.ts`, `render/buildings.ts`). Kenney's Car Kit (CC0) was looked at and not used.


## People (`public/ark/assets/people-v1`, p6 people, 2026-11-17)

The town's and the forest's people (one generic body per human aboard; privacy: never the capture's photo, face or name)
are twelve bodies built in Blender with MPFB2 from the MakeHuman **system assets** pack, every item of which is CC0
(https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html): the low-poly body proxies
`male1591` / `female1605`, the system clothes, hair, `eyebrow001` and `eyelashes01` (their PNGs only sampled at build time
to cut the shapes; no texture ships), and the game-engine skeleton. The fourteen clips are our own keyframes. No CC-BY
pack, no Mixamo, no skin textures (photo-derived) are used. Full check: AnimalDex `rig-pilot/people/LICENCES.md`.

| Asset | Source | Licence | Author | Committed file(s) |
|---|---|---|---|---|
| 12 people (near ~5,800 and far 650 triangles each, vertex-painted, meshopt), 14 clips on one 23-bone skeleton | MakeHuman / MPFB2 system assets + our keyframes | CC0 1.0 | MakeHuman community; AnimalDex (clips) | `public/ark/assets/people-v1/{people-near,people-far,clips}.glb`, `people.manifest.json` |

Courtesy credit: "People bodies made with MakeHuman / MPFB2 (CC0 assets), makehumancommunity.org".
