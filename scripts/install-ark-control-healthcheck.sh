#!/usr/bin/env bash
# Installs (or updates, or removes) the live server's watchdog on the web VM (docs/ark/live-server.md).
#
#   U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/<sha>/scripts
#   curl -fsSLo i.sh $U/install-ark-control-healthcheck.sh && sudo bash i.sh <sha>       install / update
#   sudo bash i.sh --remove                                                              stop and remove it
#
# Downloads scripts/ark-control-healthcheck.sh at that commit to /usr/local/bin/ark-control-healthcheck.sh, writes
# ark-control-healthcheck.{service,timer} (every minute, from 2 minutes after boot), checks the script parses and
# starts the timer. deploy-ark-control.sh pauses the timer while it swaps containers.
set -euo pipefail

RUNNER=/usr/local/bin/ark-control-healthcheck.sh
UNIT=/etc/systemd/system/ark-control-healthcheck

[ "$(id -u)" = 0 ] || { echo "run it with sudo" >&2; exit 1; }

if [ "${1:-}" = "--remove" ]; then
    systemctl disable --now ark-control-healthcheck.timer 2>/dev/null || true
    rm -f "$UNIT.service" "$UNIT.timer" "$RUNNER"
    systemctl daemon-reload
    echo "removed the ark-control watchdog (logs stay in /var/log/ark-control)"
    exit 0
fi

SHA="${1:?usage: $0 <git sha> | --remove}"
[[ "$SHA" =~ ^[0-9a-f]{7,40}$ ]] || { echo "not a git sha: ${SHA:0:60}" >&2; exit 2; }
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
curl -fsSLo "$TMP" "https://raw.githubusercontent.com/ghostseedio/animaldex_landing/${SHA}/scripts/ark-control-healthcheck.sh"
bash -n "$TMP"
[ -f "$RUNNER" ] && cp "$RUNNER" "$RUNNER.bak"
install -m 755 "$TMP" "$RUNNER"
install -d -m 750 /var/log/ark-control /var/log/ark-control/incidents

cat > "$UNIT.service" <<SERVICE_EOF
[Unit]
Description=Ark live server (animaldex-ark-control) health check and stats
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=$RUNNER
TimeoutStartSec=150
SERVICE_EOF

cat > "$UNIT.timer" <<'TIMER_EOF'
[Unit]
Description=Run the Ark live server's health check every minute

[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
TIMER_EOF

systemctl daemon-reload
systemctl enable ark-control-healthcheck.timer
systemctl restart ark-control-healthcheck.timer
systemctl list-timers --no-pager | grep ark-control-healthcheck || true
echo "Installed $RUNNER from ${SHA}. Log: /var/log/ark-control/healthcheck.log; stats: /var/log/ark-control/stats.jsonl"
