# Lessons and Trials that fit together, 25 December 2026

Every animal has one lesson, and its Trials are how a person practises it. Two things were wrong:

- Many lessons only stated a fact about the animal ("X thrives by adapting to ...", "It shows us that a species can live on one
  island") or a general saying full of abstract nouns ("Adaptation becomes confidence when movement fits resistance"). They gave the
  person nothing to do.
- About half of the Trials practised another trait of the animal than its lesson, or were too abstract to start.

## What changed

| File | What it holds | Written with |
| --- | --- | --- |
| `lessons.json` | 23 animals from the 100 most-caught: new lesson sentences, and for three of them new "too little / balanced / too much" texts, questions and practices | `apply-lessons.sql` |
| `lessons-2.json` | 524 lessons that only described their animal, with a new example where the old one no longer matched | `apply-lessons.sql` |
| `lessons-3.json` | 948 more lessons, numbers 1001 to 2609, that were general sayings; also a few wrong background facts and mottos | `apply-lessons.sql` |
| `lessons-breeds.json` | 81 breeds and groups that have a power of their own (Labrador Retriever, Ragdoll Cat, Coral, ...), by id | `apply-lessons.sql` |
| `trials.json` | 139 Trials: all of the 100 most-caught animals, Common Raven and Sacred Kingfisher that did not clearly practise their lesson, and 24 others whose Trial no longer matched the new lesson: texts, proof, animation | `apply-trials.sql` |
| `captions-1.json` to `captions-4.json` | the captions of the new animations in 44 languages (123 Trials; the White-rumped Vulture shares the Mealworm Beetle's animation, 15 Trials kept theirs) | `apply-captions.sql` |
| `apply-power-names.sql` | 18 powers whose name was a leftover word ("Warty", "Urban") or untrue ("Bloodless Cold"), and what has to change together with a name | itself |

A new Trial can be started within a minute, says when it is done, uses the person's real day (work, friends, home, habits), and
is safe for a teenager. Each statement about an animal was checked by a second reader, and so was the fit between lesson and Trial.
Difficulty, credits and frequency of the Trials did not change. Every new lesson was compared with all others, so that no two
animals teach the same sentence.

A breed without a power of its own shows its parent's lesson: the app reads it from the parent, the website's snapshot holds a copy.
The field guide's `species_spotlight` ends with the lesson for some animals; those were changed with it.

## How it was applied

The scripts read a data file from this repository, compare its checksum, check that every row is still the one that was reviewed,
copy the old rows to `public.species_fix_backup_20261225` and only then write. Each was run as a rehearsal first (`rehearse := true`
raises an error at the end, so nothing is saved).

Not applied yet: `captions-1.json` to `captions-4.json` and `lessons-breeds.json`. Until then the new animations show English
captions in every language.

To take a change back, the old rows are in that backup table (`table_name`, `species_profile_id`, `row_data`).

Texts are translated again on demand, because the app looks translations up by the text itself. Animation captions are not, which
is why they are delivered here in all languages.
