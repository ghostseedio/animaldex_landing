#!/bin/bash
# STORY-DIRECTOR daily job (owner 2026-12-19; NOT scheduled until the owner approves the format; install command at the end).
#   1. the director (edge function ark-story-director, mode run): scripts today's story clips from real Ark chains into
#      ark_story_cuts (one model call each; switch app_feature_flags.ark_story_director must be on)
#   2. every scripted cut: render.mjs (voice through tts.py: quota checked, 6k characters kept for the other lanes; shots
#      through the moment clips' page; compose) under heavy.sh, then hold.mjs --cut-id (uploaded, row held, a held film
#      in social-queue/ark-story-held/S-<slug>). Nothing posts: the owner approves with social-queue/tools/story-approve.mjs.
# Runs from its own checkout (RUNNER, a detached worktree of the landing repo at origin/main), like ark-moment-clips.
set -u
export PATH="$HOME/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
RUNNER=${STORY_RUNNER:-/Users/lennybeadle/AnimalDex-work/wt/ark-moment-clips-runner}
ENV_FILE=${STORY_ENV:-/Users/lennybeadle/AnimalDex-landing/.env}
HOME_DIR=/Users/lennybeadle/AnimalDex-work/story-director
mkdir -p "$HOME_DIR/logs" "$HOME_DIR/runs"
exec >>"$HOME_DIR/logs/run-$(date -u +%Y%m%d).log" 2>&1
echo "== $(date -u +%FT%TZ) story director"
if [ -e "$HOME_DIR/PAUSED" ]; then echo "paused"; exit 0; fi
load=$(uptime | sed -E 's/.*load averages?: ([0-9.]+).*/\1/'); if [ "${load%.*}" -gt 40 ]; then echo "load $load > 40: skipped today"; exit 0; fi
set -a; . "$ENV_FILE"; set +a
curl -s -m 280 -X POST "$SUPABASE_URL/functions/v1/ark-story-director" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" -d '{"mode":"run"}'
echo
cd "$RUNNER" || { echo "no runner at $RUNNER"; exit 1; }
[ -f scripts/ark-story-director/render.mjs ] || { echo "the runner has no story director yet"; exit 1; }
ids=$(curl -s "$SUPABASE_URL/rest/v1/ark_story_cuts?select=id&state=eq.scripted&order=created_at.asc&limit=3" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" | python3 -c "import json,sys;print(' '.join(r['id'] for r in json.load(sys.stdin)))")
for id in $ids; do
  out="$HOME_DIR/runs/$id"
  mkdir -p "$out"
  curl -s "$SUPABASE_URL/rest/v1/ark_story_cuts?select=cut&id=eq.$id" -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" | python3 -c "import json,sys;json.dump(json.load(sys.stdin)[0]['cut'],open('$out/cut.in.json','w'))"
  if bash /Users/lennybeadle/AnimalDex-work/heavy.sh node --env-file="$ENV_FILE" scripts/ark-story-director/render.mjs --cut "$out/cut.in.json" --out "$out"; then
    node --env-file="$ENV_FILE" scripts/ark-story-director/hold.mjs "$out" --cut-id "$id"
  else
    curl -s -X PATCH "$SUPABASE_URL/rest/v1/ark_story_cuts?id=eq.$id" -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
      -H "Content-Type: application/json" -d '{"state":"failed","reason":"render failed (see the run log)"}'
  fi
done
find "$HOME_DIR/runs" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} + 2>/dev/null
echo "== $(date -u +%FT%TZ) done"
# Install (owner's go first; 04:00 WIB, before the 19:00 post):
#   cp scripts/ark-story-director/app.animaldex.ark-story-director.plist ~/Library/LaunchAgents/ && \
#   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/app.animaldex.ark-story-director.plist
# and turn the switch on: update app_feature_flags set enabled = true where key = 'ark_story_director';
