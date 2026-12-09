#!/bin/bash
# C34-MINISTORY3: film the heron's shots (one page load), through heavy.sh. SIZE=1920x1080 OUT=... for the 16:9 cut.
set -e
cd /Users/lennybeadle/AnimalDex-work/wt/c34-ministory
R=/Users/lennybeadle/AnimalDex-work/c34-ministory3
OUT=${OUT:-$R/shots/v}
plans=$(ls $R/plans/heron/${ONLY:-*}.json | paste -sd, -)
node scripts/ark-social-clips.mjs --live $R/work/live.json --out "$OUT" --island wild --hours 10 --size ${SIZE:-1080x1920} --plan "$plans" ${BUILT:+--no-build}
