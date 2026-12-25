# Corrections of the accuracy review, 25 December 2026

The data the review writes into the database, and the statements that write it.

| File | What it corrects | One row |
| --- | --- | --- |
| `texts.json` | 2,672 stored texts of 1,027 animals | dex number, where the text stands, md5 of the reviewed text, the changed stretches (start, length, new words) |
| `texts-2.json` | 101 more texts of 60 animals: trials whose goal no longer fitted their instructions, and facts from the last read that stood elsewhere too | as above; apply with `apply-texts.sql` and this file's md5 |
| `texts-3.json` | 4 texts of 4 animals a last check found | as above |
| `texts-4.json` | 32 texts of 30 animals that still repeated a passage corrected elsewhere in the same animal | as above |
| `newest.json` | the newest animals: six daily routines, four scores, the strike of the Largemouth Bass, the hairs of the American Dagger Moth | by dex number |
| `routines.json` | 296 daily routines | dex number, md5 of the reviewed line, new line, effort levels |
| `examples.json` | the examples from other fields for 176 animals with two modes | dex number, for each mode the 18 examples |
| `names.json` | 79 outdated or misspelt scientific names, and the old and new names of 142 animals that lead to the right entry | dex number, corrected name or null, all names |
| `facts.json` | active times (36), social life (4), typical lifespans in the wild (226), best times to look (5), group names and kinds | dex number, value, the words that say so |
| `scores.json` | the scores of 263 newer animals, set next to their relatives | dex number, reviewed scores, new scores, reasons, changed scores |

Two statements carry their own values: `apply-shares.sql` (the share of each mode for 59 animals) and
`apply-ark-scores.sql` (the Ark's copy of size, speed and dominance follows `scores.json`, 207 animals).

Every other `apply-*.sql` fetches its file from this repository (`net.http_get`), takes it only with the right md5, compares every
stored value with the one that was reviewed, saves the old value in `species_fix_backup_20261225` and then writes. Fill in
`%ID%` (the id `net.http_get` returned), `%SKIP%` (`'{}'::text[]`, or rows to leave out) and `%REHEARSE%` (`true` changes
nothing and reports what would happen).
