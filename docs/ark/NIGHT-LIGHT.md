# NIGHT-LIGHT: Ark photos after dark (paused 2026-12-24)

Cause: a still used the moment clips' night lift (exposure x2.6, sky light x3.2) and then 1.6 stops more on the finished
picture. The Ark's night is already lit to be read, so every pale thing burned white. Photo path only.

Done
- `src/lib/ark-snaps/night-light.ts` (tests: `src/lib/ark-snaps-night-light.test.ts`): the night's own look, then a meter
  on the subject and the whole picture sets the renderer's exposure. Dusk and dawn keep their old gentle lift; day is as
  it was. Used by the stills in `scripts/ark-moment-clips/clip-entry.ts` (`stillLight`, `metered`). Clips are unchanged.
- `shoot.mjs --dry --old-light` takes the "before".

Left
- Someone asleep at 4 am in a lamp-lit room (person 38156159): 4% of the picture burned (0% before). The subject box for a
  sleeper (`own` in `person`) misses the bed.
- The black bear and the sea turtle use the meter's full range (4.5).
- Photos from an animal's eyes (`pov`) go through the meter but were not shot.
- Night clips still have the old lift (x2.6 / x3.2, without the extra stops).

Resume
- Before/after runs, sheet and its tools: `~/AnimalDex-work/ark-snaps/before-after/night-light/` (`tools/run.sh <out>
  tools/l3 [--old-light]` through `heavy.sh`, then `tools/sheet.py x`; the run folders are named inside).
- To go live: merge, then the watcher's checkout (`wt/ark-snaps-runner`) needs `npm ci` if package-lock.json moved, or it
  stays on its old code (`job.sh`).
