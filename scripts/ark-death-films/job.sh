#!/bin/bash
# The death films' job on the owner's Mac (lane DEATH-FILM, 2026-12-23): every 5 minutes one pass of job.mjs, which films
# what happened to people's own animals and what the moment page asked for, and ends at once when there is nothing to do.
# It films from its own runner checkout (RUNNER: a detached worktree of the landing repo with its own node_modules),
# brought up to origin/main when main moved; the Ark's bundle is then rebuilt. Filming goes through heavy.sh.
# Service key: read by node from the landing repo's .env; never printed.
# Pause: touch ~/AnimalDex-work/death-films/PAUSED.
set -u
export PATH="$HOME/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
HOME_DIR=/Users/lennybeadle/AnimalDex-work/death-films
RUNNER=${DEATH_FILMS_RUNNER:-/Users/lennybeadle/AnimalDex-work/wt/death-films-runner}
ENV_FILE=${DEATH_FILMS_ENV:-/Users/lennybeadle/AnimalDex-landing/.env}
HIGH_LOAD=${DEATH_FILMS_HIGH_LOAD:-40}
mkdir -p "$HOME_DIR/logs"
exec >>"$HOME_DIR/logs/job-$(date -u +%Y%m%d).log" 2>&1
[ -e "$HOME_DIR/PAUSED" ] && exit 0
load=$(sysctl -n vm.loadavg | awk '{print int($2)}')
if [ "$load" -gt "$HIGH_LOAD" ]; then echo "$(date -u +%FT%TZ) load $load > $HIGH_LOAD: next time"; exit 0; fi
cd "$RUNNER" || { echo "no runner checkout at $RUNNER"; exit 1; }
[ -f scripts/ark-death-films/job.mjs ] || { echo "the runner has no scripts/ark-death-films/job.mjs yet"; exit 0; }
# Nothing to film: no build, no page.
plan=$(node --env-file="$ENV_FILE" scripts/ark-death-films/job.mjs --dry) || { echo "$plan"; exit 1; }
case "$plan" in *"would film"*) ;; *) exit 0 ;; esac
echo "== $(date -u +%FT%TZ)"
before=$(git rev-parse HEAD)
if [ -z "${DEATH_FILMS_STAY:-}" ] && git fetch -q origin main && [ "$(git rev-parse origin/main)" != "$before" ]; then
  if git diff --quiet "$before" origin/main -- package-lock.json; then
    git checkout -q --detach origin/main && echo "runner moved to $(git rev-parse --short HEAD)"
  else
    echo "package-lock.json changed on main: the runner stays at $(git rev-parse --short HEAD) until its node_modules are refreshed"
  fi
fi
if [ "$(git rev-parse HEAD)" != "$before" ] || [ ! -f public/ark/ark-town-worker.js ]; then
  bash /Users/lennybeadle/AnimalDex-work/heavy.sh node scripts/build-ark-bundle.mjs || { echo "the Ark bundle did not build"; exit 1; }
fi
find "$HOME_DIR/logs" -name 'job-*.log' -mtime +14 -delete 2>/dev/null
find "$HOME_DIR/runs" -mindepth 1 -maxdepth 1 -type d -mtime +3 -exec rm -rf {} + 2>/dev/null
exec bash /Users/lennybeadle/AnimalDex-work/heavy.sh node --env-file="$ENV_FILE" scripts/ark-death-films/job.mjs
