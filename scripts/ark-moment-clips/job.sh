#!/bin/bash
# Ark moment clips, every hour on the owner's Mac (owner 12-09; up to 12 a run) (interim; lane C34R3-CLIPS). launchd runs this
# (app.animaldex.ark-moment-clips.plist beside it, installed in ~/Library/LaunchAgents). The server-side home (a GPU render
# job or the Google VM with a GPU) is the next step: the production VM has no GPU and cannot render WebGL at 1080×1920.
#
# It films from its own checkout (RUNNER, a detached worktree of the landing repo), brought up to origin/main first:
# when the code moved, the Ark's worker bundle is rebuilt; when package-lock.json moved, the checkout stays where it was
# (its node_modules would not match) and says so in the log. Runs through heavy.sh, so it waits while the Mac is busy.
# Service key: read by node from the landing repo's .env (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY); never printed.
set -u
# (Node 22 first: /usr/local/bin's node 20.10 reads none of the landing .env through --env-file, so the run had no key.)
export PATH="$HOME/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
RUNNER=${ARK_CLIPS_RUNNER:-/Users/lennybeadle/AnimalDex-work/wt/ark-moment-clips-runner}
ENV_FILE=${ARK_CLIPS_ENV:-/Users/lennybeadle/AnimalDex-landing/.env}
HOME_DIR=/Users/lennybeadle/AnimalDex-work/c34r3-clips
LOGS=$HOME_DIR/logs
mkdir -p "$LOGS"
LOG=$LOGS/run-$(date -u +%Y%m%d-%H%M).log
exec >>"$LOG" 2>&1
echo "== $(date -u +%FT%TZ) ark moment clips"
# A pause switch: touch $HOME_DIR/PAUSED to skip runs without unloading the job.
if [ -e "$HOME_DIR/PAUSED" ]; then echo "paused ($HOME_DIR/PAUSED)"; exit 0; fi
cd "$RUNNER" || { echo "no runner checkout at $RUNNER"; exit 1; }
echo "node $(node -v)"
before=$(git rev-parse HEAD)
if git fetch -q origin main; then
  if [ "$(git rev-parse origin/main)" != "$before" ]; then
    if git diff --quiet "$before" origin/main -- package-lock.json; then
      git checkout -q --detach origin/main && echo "runner moved to $(git rev-parse --short HEAD)"
    else
      echo "package-lock.json changed on main: the runner stays at $(git rev-parse --short HEAD) until its node_modules are refreshed"
    fi
  fi
fi
if [ "$(git rev-parse HEAD)" != "$before" ] || [ ! -f public/ark/ark-town-worker.js ]; then
  bash /Users/lennybeadle/AnimalDex-work/heavy.sh node scripts/build-ark-bundle.mjs || { echo "the Ark bundle did not build"; exit 1; }
fi
bash /Users/lennybeadle/AnimalDex-work/heavy.sh node --env-file="$ENV_FILE" scripts/ark-moment-clips/record.mjs --out "$HOME_DIR/runs/$(date -u +%Y%m%d-%H%M)"
status=$?
# Two weeks of logs and runs are kept.
find "$LOGS" -name 'run-*.log' -mtime +14 -delete 2>/dev/null
find "$HOME_DIR/runs" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} + 2>/dev/null
echo "== $(date -u +%FT%TZ) done ($status)"
exit $status
