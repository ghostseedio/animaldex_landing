#!/bin/bash
# Ark snaps watcher on the owner's Mac (lane snap-srv, owner 2026-12-14: on demand only, no scheduled run). launchd keeps
# it alive (~/AnimalDex-work/ark-snaps/app.animaldex.ark-snaps-watch.plist, KeepAlive): one warm headless Ark page takes
# the request queue every 10 s (scripts/ark-snaps/shoot.mjs --watch). It is not queued behind heavy.sh: it would hold a
# slot for good, and a shot is a few seconds of one page; it runs at Nice 10 and pauses itself while the Mac is
# overloaded (load above HIGH_LOAD for a minute).
# It shoots from its own runner checkout (RUNNER: a detached worktree of the landing repo with its own node_modules,
# made by ~/AnimalDex-work/ark-snaps/golive.sh), brought up to origin/main at each start: when the code moved, the Ark's
# worker bundle is rebuilt (through heavy.sh); when package-lock.json moved, the checkout stays where it was and says so.
# Service key: read by node from the landing repo's .env (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY); never printed.
# Pause: touch ~/AnimalDex-work/ark-snaps/PAUSED (the job then sleeps and exits; launchd starts it again later).
set -u
export PATH="$HOME/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
RUNNER=${ARK_SNAPS_RUNNER:-/Users/lennybeadle/AnimalDex-work/wt/ark-snaps-runner}
ENV_FILE=${ARK_SNAPS_ENV:-/Users/lennybeadle/AnimalDex-landing/.env}
HOME_DIR=/Users/lennybeadle/AnimalDex-work/ark-snaps
HIGH_LOAD=${ARK_SNAPS_HIGH_LOAD:-40}
LOGS=$HOME_DIR/logs
mkdir -p "$LOGS"
LOG=$LOGS/watch-$(date -u +%Y%m%d).log
exec >>"$LOG" 2>&1
echo "== $(date -u +%FT%TZ) ark snaps watcher"
if [ -e "$HOME_DIR/PAUSED" ]; then echo "paused ($HOME_DIR/PAUSED)"; sleep 300; exit 0; fi
load=$(sysctl -n vm.loadavg | awk '{print int($2)}')
if [ "$load" -gt "$HIGH_LOAD" ]; then echo "load $load > $HIGH_LOAD: waiting"; sleep 60; exit 0; fi
cd "$RUNNER" || { echo "no runner checkout at $RUNNER"; sleep 300; exit 1; }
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
[ -f scripts/ark-snaps/shoot.mjs ] || { echo "the runner has no scripts/ark-snaps/shoot.mjs (landing main without ark-snaps)"; sleep 300; exit 0; }
if [ "$(git rev-parse HEAD)" != "$before" ] || [ ! -f public/ark/ark-town-worker.js ]; then
  bash /Users/lennybeadle/AnimalDex-work/heavy.sh node scripts/build-ark-bundle.mjs || { echo "the Ark bundle did not build"; sleep 300; exit 1; }
fi
echo "node $(node -v), runner $(git rev-parse --short HEAD)"
find "$LOGS" -name 'watch-*.log' -mtime +14 -delete 2>/dev/null
find "$HOME_DIR/runs" -mindepth 1 -maxdepth 1 -type d -mtime +3 -exec rm -rf {} + 2>/dev/null
# Hours of watching; launchd starts it again when it ends (the page's read is refreshed every 30 min inside).
exec node --env-file="$ENV_FILE" scripts/ark-snaps/shoot.mjs --watch --poll 10 --out "$HOME_DIR/runs/watch-$(date -u +%Y%m%d-%H%M)"
