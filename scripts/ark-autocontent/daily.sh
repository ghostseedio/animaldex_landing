#!/bin/bash
# Daily auto content (lane C34-AUTOCONTENT): keeps ≥ 3 days of buffer in social-queue/ark-story/ and
# social-queue/app-promo/, at most 2 new videos a day (both generators together; common.py enforces it too).
#
#   daily.sh [--dry-run]       launchd app.animaldex.autocontent-daily, 02:00 WIB (plist in c34-autocontent/launchd/, NOT loaded)
#
# Order: the queue with the smaller buffer goes first. A queue at ≥ MAX items is left alone. Each generator runs
# under a watchdog (story 4 h: filming on a busy Mac is slow; promo 1 h). A cap hit (ElevenLabs / LLM / videos)
# ends that generator cleanly with "CAP" in the log; nothing is queued that failed its QC.
set -u
HOME_AC=/Users/lennybeadle/AnimalDex-work/c34-autocontent
TOOLS=$(cd "$(dirname "$0")" && pwd)
PY=$HOME_AC/.venv/bin/python
QROOT=/Users/lennybeadle/AnimalDex-work/social-queue
MIN=${AC_BUFFER_MIN:-3}
MAX=${AC_BUFFER_MAX:-5}
export PATH="/Users/lennybeadle/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export TZ=Asia/Jakarta
# LLM backend (owner money rule 12-12): the scheduled run uses the paid API path with its day caps; hand runs default
# to session tokens (common.py llm_backend). An explicit AC_LLM_BACKEND in the environment still wins.
export AC_SCHEDULED=1
export AC_LLM_BACKEND=${AC_LLM_BACKEND:-api}
mkdir -p "$HOME_AC/logs"
LOG=$HOME_AC/logs/daily-$(date +%Y-%m-%d).log
LOCK=$HOME_AC/logs/.daily.lock
[ "${1:-}" = "--dry-run" ] && DRY=1 || DRY=0
[ $DRY = 1 ] || exec >>"$LOG" 2>&1
say() { echo "$(date '+%Y-%m-%dT%H:%M:%S%z') [daily] $*"; }

if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -f "$LOCK/pid" ] && kill -0 "$(cat "$LOCK/pid")" 2>/dev/null; then say "another run is active (pid $(cat "$LOCK/pid")); exiting"; exit 0; fi
  say "stale lock removed"; rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ >"$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

killtree() { local p; for p in $(pgrep -P "$1"); do killtree "$p" "$2"; done; kill "-$2" "$1" 2>/dev/null; }
watchdog() {
  local limit=$1; shift
  "$@" & local pid=$!
  ( sleep "$limit"; if kill -0 $pid 2>/dev/null; then echo "$(date '+%Y-%m-%dT%H:%M:%S%z') [daily] WATCHDOG: killed after ${limit}s: $*"; killtree $pid TERM; sleep 10; killtree $pid KILL; fi ) &
  local dog=$!
  wait $pid; local rc=$?
  { killtree $dog TERM; wait $dog; } 2>/dev/null
  return $rc
}
# Pause switch for the Ark story generator (lane C34-VIRAL, 12-12): AC_ARK_STORY=off in the environment, or the file
# $HOME_AC/state/ark-story.off (its first line says why). Paused, it logs "ark: PAUSED" and makes nothing; promo runs as usual.
ARK_OFF=""
[ "${AC_ARK_STORY:-on}" = "off" ] && ARK_OFF="AC_ARK_STORY=off"
[ -f "$HOME_AC/state/ark-story.off" ] && ARK_OFF="state/ark-story.off: $(head -1 "$HOME_AC/state/ark-story.off")"
count() { ls -d "$QROOT/$1"/[0-9][0-9][0-9]-*/caption.json 2>/dev/null | wc -l | tr -d ' '; }

ark=$(count ark-story); promo=$(count app-promo)
say "start: buffer ark-story $ark, app-promo $promo (min $MIN, max $MAX)"
order="ark promo"; [ "$promo" -lt "$ark" ] && order="promo ark"
made=0
for g in $order; do
  [ $made -ge 2 ] && break
  if [ $g = ark ]; then n=$ark; else n=$promo; fi
  if [ "$n" -ge "$MAX" ]; then say "$g: buffer $n ≥ $MAX, skipped"; continue; fi
  if [ $g = ark ] && [ -n "$ARK_OFF" ]; then say "ark: PAUSED ($ARK_OFF)"; continue; fi
  if [ $DRY = 1 ]; then say "DRY: would make one $g video"; made=$((made + 1)); continue; fi
  if [ $g = ark ]; then
    watchdog 14400 "$PY" "$TOOLS/arkstory.py" make --enqueue; rc=$?
  else
    watchdog 3600 "$PY" "$TOOLS/promo.py" make --enqueue; rc=$?
  fi
  say "$g exit $rc"
  [ $rc -eq 0 ] && made=$((made + 1))
done
# under the minimum after today's run: say so loudly (the coordinator's morning check greps for LOW BUFFER)
ark=$(count ark-story); promo=$(count app-promo)
[ "$ark" -lt "$MIN" ] && say "LOW BUFFER: ark-story has $ark (< $MIN)${ARK_OFF:+ (generator paused)}"
[ "$promo" -lt "$MIN" ] && say "LOW BUFFER: app-promo has $promo (< $MIN)"
say "done: buffer ark-story $ark, app-promo $promo"
exit 0
