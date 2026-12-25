# Lessons and Trials that fit together, 25 December 2026

Every animal has one lesson, and its Trials are how a person practises it. Two things were wrong:

- Many lessons only stated a fact about the animal ("X thrives by adapting to ...", "It shows us that a species can live on one
  island"). They gave the person nothing to do.
- About half of the Trials practised another trait of the animal than its lesson, or were too abstract to start.

## What changed

| File | What it holds |
| --- | --- |
| `lessons.json` | 23 animals from the 100 most-caught: new lesson sentences, and for three of them new "too little / balanced / too much" texts, questions and practices |
| `lessons-2.json` | every other lesson in the dex that only described its animal, with a new example where the old one no longer matched |
| `trials.json` | every Trial of the 100 most-caught animals (plus Common Raven and Sacred Kingfisher) that did not clearly practise its lesson: texts, proof, animation |
| `captions-1.json` to `captions-4.json` | the captions of the new animations in 44 languages |

A new Trial can be started within a minute, says when it is done, uses the person's real day (work, friends, home, habits), and
is safe for a teenager. Each statement about an animal was checked by a second reader, and so was the fit between lesson and Trial.
Difficulty, credits and frequency of the Trials did not change.

## How it was applied

`apply-lessons.sql`, `apply-trials.sql` and `apply-captions.sql` read a data file from this repository, compare its checksum, check
that every row is still the one that was reviewed, copy the old rows to `public.species_fix_backup_20261225` and only then write.
Each was run as a rehearsal first (`rehearse := true` raises an error at the end, so nothing is saved).

To take a change back, the old rows are in that backup table (`table_name`, `species_profile_id`, `row_data`).

Texts are translated again on demand, because the app looks translations up by the text itself. Animation captions are not, which
is why they are delivered here in all languages.
