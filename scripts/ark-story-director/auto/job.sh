#!/bin/bash
# AUTO-STORY daily job (launchd app.animaldex.ark-auto-story, 05:00 WIB; owner 2026-12-20: story clips post automatically,
# one a day). Makes today's story clip end to end (auto-story.mjs: film-first script, ElevenLabs eleven_v4 voices, staged
# scene, quality gate) and queues it into social-queue/ark-story/ for the 19:00 WIB poster (run-daily.sh). A failed day is
# held or skipped with its reason and the owner gets an admin push. Pause: touch ~/AnimalDex-work/auto-story/PAUSED.
# Runs from its own checkout (RUNNER: a detached worktree of the landing repo with its own node_modules and Ark bundle).
# KEEP the runner worktree: the live launchd job runs from it. Never remove it in worktree clean-ups.
#   bash job.sh            today's clip, queued for tonight
#   bash job.sh --dry      the whole run, queued into social-queue/ark-story-dry/ (never posted), no push
set -u
export PATH="$HOME/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export TZ=Asia/Jakarta
RUNNER=${AUTO_STORY_RUNNER:-/Users/lennybeadle/AnimalDex-work/wt/auto-story-runner}
ENV_FILE=${AUTO_STORY_ENV:-/Users/lennybeadle/AnimalDex-landing/.env}
WORK=/Users/lennybeadle/AnimalDex-work/auto-story
SUFFIX=""
for a in "$@"; do [ "$a" = "--dry" ] && SUFFIX="-dry"; done
LOG=/Users/lennybeadle/AnimalDex-work/social-queue/logs/auto-story-$(date +%Y-%m-%d)$SUFFIX.log
mkdir -p "$WORK" "$(dirname "$LOG")"
exec >>"$LOG" 2>&1
say() { echo "$(date '+%Y-%m-%dT%H:%M:%S%z') [auto-story job] $*"; }
LOCK=$WORK/.lock
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -f "$LOCK/pid" ] && kill -0 "$(cat "$LOCK/pid")" 2>/dev/null; then say "another run is active (pid $(cat "$LOCK/pid")); exiting"; exit 0; fi
  say "stale lock removed"; rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ >"$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT
say "start (runner $RUNNER at $(git -C "$RUNNER" rev-parse --short HEAD 2>/dev/null), args: $*)"
cd "$RUNNER" || { say "no runner at $RUNNER"; exit 1; }
[ -f public/ark/ark-town-worker.js ] || { say "the runner has no Ark bundle: node scripts/build-ark-bundle.mjs"; exit 1; }
node --env-file="$ENV_FILE" scripts/ark-story-director/auto/auto-story.mjs "$@"
rc=$?
# (run folders older than three weeks go; the queued and held films keep their own copies)
find "$WORK/runs" -mindepth 1 -maxdepth 1 -type d -mtime +21 -exec rm -rf {} + 2>/dev/null
say "done (exit $rc)"
exit 0
