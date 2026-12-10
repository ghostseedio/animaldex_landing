# Ark mini stories, round 3 (C34-MINISTORY3): cinematic first-person cut

Development tooling only, never in the site bundle. Nothing here uploads or posts anything.

1. `make_plans.py`: one harness plan per beat (an Ark animal's own episode, camera per shot).
2. `film.sh`: films the plans with `scripts/ark-social-clips.mjs` through heavy.sh. Set `SIZE=1920x1080` for the 16:9 cut.
3. `make_voice.py <story.json>`: ElevenLabs eleven_v3, one call per line.
   - It checks `GET /v1/user/subscription` before every call.
   - It has a 3,000-character lane cap and logs every call to costs.jsonl.
   - It needs `ELEVENLABS_API_KEY` in the environment. Run it with /usr/bin/python3, whose SSL certificates work.
4. `gfx.py <captions.json>`: the lesson card and caption plates (brand: near-black, lime #A7F432, AnimalDex logo).
5. `build.py <timeline.json> 9x16|16x9`: the edit.
   - Picture: hard cuts, a per-shot grade, digital push-ins, grain and vignette, burned captions, the card, and 2.39:1 bars for 16:9.
   - Sound: voice phrases placed on their shots; music and beds ducked under the voice by sidechain; the effects.
   - Master: two-pass loudnorm to −14 LUFS / −1.5 dBTP.
6. `strip.py`: frame strips for checking shots against the acts log.

The example (grey heron, "Still as a Reed") and its sources are in `/Users/lennybeadle/AnimalDex-work/c34-ministory3/`. The `heron-*.json` files are its inputs.

## Round 4 (C34-MINISTORY4): the same tools for any lane folder
- `MS_ROOT` (the lane folder), `MS_LANE` (its name in costs.jsonl) and `MS_CAP` (its character cap) point the voice maker, `gfx.py` and `build.py` at another round. The defaults stay round 3's.
- `make_voice.py`:
  - `stability` per story or per line (eleven_v3 takes 0.0, 0.5 or 1.0; 0.0 makes `[whispers]` actually whisper);
  - `seed` per line;
  - backs off on 429.
- `gfx.py`: a spec with `"story"` writes to `edit/gfx/<story>/`.
- `build.py`:
  - `"master": "2560x1920"` cuts both formats from one 4:3 film of each shot. The 9:16 is a 1080×1920 window at `x9` (0..1, or `[from, to]` for an eased pan). The 16:9 is a `w16`-wide window at `x16`/`y16`.
  - `--inapp`: the caption-free, card-free 720-wide copy at about 0.6 Mbit/s (under the ark-moment-clips bucket's 4 MB a file).
  - `--card off`: drops the lesson card.
- The harness (`scripts/ark-social-clips.mjs`):
  - `camera.lengths1`: a real dolly in body lengths;
  - `camera.lift1`: a tilt over the shot.
