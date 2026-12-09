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
