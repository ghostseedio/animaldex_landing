#!/usr/bin/env bash
# Time to the first byte of 20 public pages, three times each, as a Markdown table.
#
#   scripts/measure.sh > before.md        then switch the edge cache on, then
#   scripts/measure.sh > after.md         (run it twice after switching on: the first run fills the copies)
#   scripts/measure.sh --compare before.md after.md
#
# bash 3.2 is enough (what macOS has).
#
# The columns are milliseconds from the request to the first byte, the middle one of the three, and what Cloudflare said
# of the third request (DYNAMIC: not stored at all; MISS: stored now; HIT: from the copy). A new connection each time, so
# the connection's own time is part of every number, before and after. EDGE_MEASURE_BASE points it at another host.
set -euo pipefail

BASE="${EDGE_MEASURE_BASE:-https://animaldex.app}"
PAGES=(/ /id /animals /animals/lion /animals/red-fox /animals/great-white-shark /id/animals /blog /blog/axolotl-symbolism
    /comparisons /comparisons/tiger-vs-lion /tier-list /animal-frequencies /support /animal-powers
    /animal-hybrids /pokemon-animals /qualities/resilience /locations /talk)

if [ "${1:-}" = "--compare" ]; then
    [ $# -eq 3 ] || { echo "usage: $0 --compare before.md after.md" >&2; exit 2; }
    awk -F'|' '
        function trim(s) { gsub(/^[ `]+|[ `]+$/, "", s); return s }
        trim($2) !~ /^\// { next }
        FNR == NR { before[trim($2)] = trim($6); next }
        !head++ { print "| Page | Before (ms) | After (ms) | Saved (ms) | Cloudflare |"; print "| --- | ---: | ---: | ---: | --- |" }
        { p = trim($2); if (p in before) printf "| `%s` | %s | %s | %d | %s |\n", p, before[p], trim($6), before[p] - trim($6), trim($7) }
    ' "$2" "$3"
    exit 0
fi

echo "First byte, $BASE, $(date -u '+%Y-%m-%d %H:%M') UTC"
echo
echo "| Page | 1 (ms) | 2 (ms) | 3 (ms) | Middle (ms) | Cloudflare | HTTP |"
echo "| --- | ---: | ---: | ---: | ---: | --- | --- |"
headers="$(mktemp)"
trap 'rm -f "$headers"' EXIT
for page in "${PAGES[@]}"; do
    times=()
    for _ in 1 2 3; do
        out="$(curl -s -o /dev/null -D "$headers" --max-time 30 --compressed -w '%{time_starttransfer} %{http_code}' "$BASE$page" || true)"
        times+=("$(awk '{printf "%d", $1 * 1000}' <<< "$out")")
    done
    middle="$(printf '%s\n' "${times[@]}" | sort -n | sed -n 2p)"
    cache="$(tr -d '\r' < "$headers" | awk 'tolower($1) == "cf-cache-status:" {v = $2} END {print v == "" ? "-" : v}')"
    echo "| \`$page\` | ${times[0]} | ${times[1]} | ${times[2]} | $middle | $cache | ${out##* } |"
done
