#!/bin/bash
# Ark snaps, every 2 hours on the owner's Mac (lane snap-srv, owner 2026-12-14), the way the moment clips run
# (scripts/ark-moment-clips/job.sh). launchd runs this (~/AnimalDex-work/ark-snaps/app.animaldex.ark-snaps.plist).
# It shoots from its own runner checkout (RUNNER: a detached worktree of the landing repo with its own node_modules, made
# by ~/AnimalDex-work/ark-snaps/golive.sh), brought up to origin/main first: when the code moved, the Ark's worker bundle
# is rebuilt; when package-lock.json moved, the checkout stays where it was and says so. Through heavy.sh, so it waits
# while the Mac is busy.
# Service key: read by node from the landing repo's .env (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY); never printed.
# Pause without unloading: touch ~/AnimalDex-work/ark-snaps/PAUSED
set -u
export PATH="$HOME/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
RUNNER=${ARK_SNAPS_RUNNER:-/Users/lennybeadle/AnimalDex-work/wt/ark-snaps-runner}
ENV_FILE=${ARK_SNAPS_ENV:-/Users/lennybeadle/AnimalDex-landing/.env}
HOME_DIR=/Users/lennybeadle/AnimalDex-work/ark-snaps
LOGS=$HOME_DIR/logs
mkdir -p "$LOGS"
LOG=$LOGS/run-$(date -u +%Y%m%d-%H%M).log
exec >>"$LOG" 2>&1
echo "== $(date -u +%FT%TZ) ark snaps"
if [ -e "$HOME_DIR/PAUSED" ]; then echo "paused ($HOME_DIR/PAUSED)"; exit 0; fi
cd "$RUNNER" || { echo "no runner checkout at $RUNNER"; exit 1; }
before=$(git rev-parse HEAD)
if git fetch -q origin main; then
  if [ "$(git rev-parse origin/main)" != "$before" ]; then
    if git diff --quiet "$before" origin/main -- package-lock.json; then
      git checkout -q --detach origin/main && echo "runner moved to $(git rev-parse --short HEAD)"
    else
      echo "package-lock.json changed on main: the runner stays at $(git rev-parse --short HEAD) until its node_modules are refreshed (npm ci in $RUNNER)"
    fi
  fi
fi
[ -f scripts/ark-snaps/shoot.mjs ] || { echo "the runner has no scripts/ark-snaps/shoot.mjs (landing main without ark-snaps)"; exit 0; }
if [ "$(git rev-parse HEAD)" != "$before" ] || [ ! -f public/ark/ark-town-worker.js ]; then
  bash /Users/lennybeadle/AnimalDex-work/heavy.sh node scripts/build-ark-bundle.mjs || { echo "the Ark bundle did not build"; exit 1; }
fi
echo "node $(node -v), runner $(git rev-parse --short HEAD)"
bash /Users/lennybeadle/AnimalDex-work/heavy.sh node --env-file="$ENV_FILE" scripts/ark-snaps/shoot.mjs --out "$HOME_DIR/runs/$(date -u +%Y%m%d-%H%M)"
status=$?
find "$LOGS" -name 'run-*.log' -mtime +14 -delete 2>/dev/null
find "$HOME_DIR/runs" -mindepth 1 -maxdepth 1 -type d -mtime +3 -exec rm -rf {} + 2>/dev/null
echo "== $(date -u +%FT%TZ) done ($status)"
exit $status
