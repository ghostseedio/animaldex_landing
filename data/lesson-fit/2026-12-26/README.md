# The remaining 3,010 Trials, 26 December 2026

On 25 December every lesson was reworded so that it gives a person something to do, and 139 Trials were rewritten to fit
(`../2026-12-25`). The other 3,010 Trials still practised another trait of the animal than its lesson, or stayed too abstract to
start. This folder holds their new versions, and with them the last lessons and examples that did not work for a person.

## What changed

| File | What it holds | Written with |
| --- | --- | --- |
| `lessons.json` | 326 animals: 89 new lesson sentences, 315 new examples, 12 mottos in American spelling, and new reflection questions for five animals whose new lesson no longer matched the old ones | `apply-lessons.sql` |
| `trials-1.json` to `trials-8.json` | 3,010 Trials of 2,309 animals: title, instructions, what to prove, how it links to the animal, minutes, safety notes and the animation | `apply-trials.sql` |
| `caption-lines-1.json` to `caption-lines-4.json` | the 4,625 different captions of those animations in 44 languages, eleven per file; the animations share their captions, so each is stored once | `apply-trials.sql` |

`apply-captions.sql` adds or renews languages later without touching the Trials.

## How a Trial is written now

- It practises the lesson of its animal, not just any trait of it.
- It can be started within a minute, and it says when it is done.
- It uses the person's real day: friends, home, school, work, a walk, a phone.
- It is safe for a teenager and costs nothing. Nobody has to touch a stranger, cook over a fire, climb or fast.
- No two Trials have the same title or ask for the same thing.
- Statements about the animal are careful: what is only supposed is written as supposed.

Difficulty, credits and frequency did not change. Trials that somebody had already started keep the text they were started with.

## How it was checked

- Every Trial was read by a second reader who had not written it (about 900 of them were changed in that round).
- Every animation was drawn once with the player of this website, and its captions were compared with the Trial's instructions.
- The captions of all languages were checked for length, missing lines, wrong numbers, swapped neighbours and quotation marks. About
  180 captions that can be misread without their Trial ("At three, cheer together", "Say after you") were compared with the
  Trial in every language.

## How it was applied

All files are applied and were read back afterwards: 326 lessons and 3,010 Trials are identical to the files, and each of the 3,154
Trials has its captions in all 44 languages, matching its animation.

As in the folder before: the scripts read a data file from this repository, compare its checksum, check that every row is still the
one that was reviewed, copy the old rows to `public.species_fix_backup_20261225` and only then write. Each was run as a rehearsal
first (`rehearse := true` raises an error at the end, so nothing is saved).

The old rows are in that backup table: `species_trials` as whole rows, `trial_motion_caption_translations` as one row per Trial with
all its languages (`{"frequency": ..., "rows": {"de": [source captions, captions], ...}}`).

Titles, instructions and lessons are translated on demand by the app, which looks a translation up by the text itself. Captions are
not, which is why they are delivered here in all languages.

## The website's copies

`src/data/published-animal-trials.json` (the list behind /animal-trials) was brought in line with the same files. It also got the 129
newer Trials that its snapshot of October did not have yet, and lost two of animals that are hidden in the app, so it now holds
what `scripts/refreshAnimalBehaviourSnapshots.mts` would write: 3,144 Trials, sorted by title. The lessons were renewed in
`published-seo-lesson-pages.json`, `published-species-powers.json` and `ark-species-cards.json`. No address changed.
