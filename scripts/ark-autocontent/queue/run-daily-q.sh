#!/bin/bash
# Daily post of one queue (generalised copy of run-daily.sh, lane C34-AUTOCONTENT):
#   run-daily-q.sh <queue> [--dry-run]     e.g. app-promo (launchd app.animaldex.app-promo-daily, 12:00 WIB)
# Owner 12-10: one Ark mini story and one app promo a day, automatic.
#   1. queue empty -> log "queue empty", done.
#   2. health check (DB + YouTube + Instagram + TikTok); on failure retry 3 times, 10 min apart (30 min);
#      still failing -> log "SKIPPED today" and stop (nothing posted, no double post).
#   3. post-next.mts under a 20-minute watchdog.
set -u
ROOT=/Users/lennybeadle/AnimalDex-work/social-queue
RT=$ROOT/runtime/landing
NODE_BIN=/Users/lennybeadle/.nvm/versions/node/v22.13.0/bin
export PATH="$NODE_BIN:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export TZ=Asia/Jakarta
Q=${1:?usage: run-daily-q.sh <queue> [--dry-run]}; shift
case "$Q" in *[!a-z0-9-]*) echo "bad queue $Q"; exit 2;; esac
LOG=$ROOT/logs/$Q-$(date +%Y-%m-%d).log
LOCK=$ROOT/logs/.run-$Q.lock
exec >>"$LOG" 2>&1
say() { echo "$(date '+%Y-%m-%dT%H:%M:%S%z') [run-daily] $*"; }

say "start (node $(node -v), args: $*)"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -f "$LOCK/pid" ] && kill -0 "$(cat "$LOCK/pid")" 2>/dev/null; then say "another run is active (pid $(cat "$LOCK/pid")); exiting"; exit 0; fi
  say "stale lock removed"; rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ >"$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

# Kills a process and all its descendants.
killtree() { local p; for p in $(pgrep -P "$1"); do killtree "$p" "$2"; done; kill "-$2" "$1" 2>/dev/null; }
# Runs a command with a hard time limit (seconds); a killed run returns non-zero.
watchdog() {
  local limit=$1; shift
  "$@" & local pid=$!
  ( sleep "$limit"; if kill -0 $pid 2>/dev/null; then echo "$(date '+%Y-%m-%dT%H:%M:%S%z') [run-daily] WATCHDOG: killed after ${limit}s"; killtree $pid TERM; sleep 10; killtree $pid KILL; fi ) &
  local dog=$!
  wait $pid; local rc=$?
  { killtree $dog TERM; wait $dog; } 2>/dev/null
  return $rc
}
tsx() { (cd "$RT" && node_modules/.bin/tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env --env-file=.env.local "$@"); }

if ! ls -d "$ROOT"/$Q/[0-9][0-9][0-9]-*/caption.json >/dev/null 2>&1; then say "queue empty"; exit 0; fi

if [ "${1:-}" = "--dry-run" ]; then watchdog 300 tsx "$ROOT/tools/post-next-q.mts" --queue "$Q" --dry-run; say "dry run exit $?"; exit 0; fi

healthy=0
for attempt in 1 2 3 4; do
  if watchdog 180 tsx "$ROOT/tools/health.mts"; then healthy=1; break; fi
  if [ $attempt -lt 4 ]; then say "health check failed (attempt $attempt); retry in 10 min"; sleep 600; fi
done
if [ $healthy -ne 1 ]; then say "health check failed 4 times over 30 min: SKIPPED today, nothing posted"; exit 0; fi

watchdog 1200 tsx "$ROOT/tools/post-next-q.mts" --queue "$Q" "$@"
rc=$?
say "post-next exit $rc"
exit 0
