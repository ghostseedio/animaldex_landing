#!/usr/bin/env bash
# The live server's watchdog (`animaldex-ark-control`, docs/ark/live-server.md). Runs once a minute from
# ark-control-healthcheck.timer (install: scripts/install-ark-control-healthcheck.sh), as root.
#   - /stats (behind ARK_CONTROL_STATS_TOKEN, read from the env file) goes to one JSONL line a minute:
#     /var/log/ark-control/stats.jsonl (kept under 50 MB: the older half moves to stats.jsonl.1).
#   - Two failed /health probes, PROBE_GAP seconds apart, restart animaldex-ark-control ONLY (never the web container,
#     never nginx). A restart ends every session; the pages reconnect.
#   - It never creates the container: none means stopped on purpose (deploy-ark-control.sh stop) or not installed.
#   - A deploy in progress (its animaldex-ark-control-next side container) and a container younger than GRACE_SECONDS
#     are left alone.
# Log: /var/log/ark-control/healthcheck.log; what it saw before each restart: /var/log/ark-control/incidents/<time>/.
set -uo pipefail

CONTAINER="animaldex-ark-control"
URL="http://127.0.0.1:8787"
ENV_FILE="${ARK_CONTROL_ENV_FILE:-/opt/animaldex/shared/ark-control.env}"
LOG_DIR="${ARK_CONTROL_LOG_DIR:-/var/log/ark-control}"
GRACE_SECONDS=30
PROBE_GAP="${ARK_CONTROL_PROBE_GAP:-20}"
STATS_MAX_BYTES=$((50 * 1024 * 1024))

mkdir -p "$LOG_DIR/incidents"
LOG="$LOG_DIR/healthcheck.log"
say() { echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') $*" >> "$LOG"; }
probe() { curl --max-time "$1" --fail --silent --output /dev/null "$URL/health"; }

docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER" || exit 0
docker ps --format '{{.Names}}' | grep -qx "${CONTAINER}-next" && exit 0

# /stats to JSONL (best effort; never part of the health verdict).
token="$(sed -n 's/^ARK_CONTROL_STATS_TOKEN=//p' "$ENV_FILE" 2>/dev/null | tail -n 1)"
if [ -n "$token" ]; then
    stats="$(curl --max-time 5 --fail --silent -H "Authorization: Bearer ${token}" "$URL/stats" 2>/dev/null | tr -d '\n')"
    if [ -n "$stats" ]; then
        printf '{"t":"%s","stats":%s}\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$stats" >> "$LOG_DIR/stats.jsonl"
        size=$(stat -c %s "$LOG_DIR/stats.jsonl" 2>/dev/null || echo 0)
        [ "$size" -gt "$STATS_MAX_BYTES" ] && mv -f "$LOG_DIR/stats.jsonl" "$LOG_DIR/stats.jsonl.1"
    fi
fi
unset token

if [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER")" != "true" ]; then
    say "$CONTAINER is not running - starting it"
    docker start "$CONTAINER" >> "$LOG" 2>&1
    exit 0
fi
started=$(docker inspect -f '{{.State.StartedAt}}' "$CONTAINER")
started_at=$(date -d "$started" +%s 2>/dev/null || echo 0)
[ $(( $(date +%s) - started_at )) -lt "$GRACE_SECONDS" ] && exit 0

probe 5 && exit 0
sleep "$PROBE_GAP"
if probe 10; then
    say "one failed /health probe, then an answer - no restart"
    exit 0
fi

INCIDENT="$LOG_DIR/incidents/$(date -u '+%Y%m%dT%H%M%SZ')"
mkdir -p "$INCIDENT"
say "/health FAILED twice - restarting $CONTAINER only; incident=$INCIDENT"
timeout 10 docker stats "$CONTAINER" --no-stream > "$INCIDENT/docker-stats.txt" 2>&1
timeout 10 docker logs "$CONTAINER" --tail 300 > "$INCIDENT/docker-logs.txt" 2>&1
{ uptime; free -m; for f in cpu memory io; do echo "$f: $(tr '\n' ' ' < "/proc/pressure/$f" 2>/dev/null)"; done; } > "$INCIDENT/host.txt" 2>&1

t0=$(date +%s)
docker restart -t 30 "$CONTAINER" >> "$LOG" 2>&1
for _ in $(seq 1 12); do
    sleep 5
    if probe 5; then
        say "recovered $(( $(date +%s) - t0 ))s after the restart"
        exit 0
    fi
done
say "STILL DOWN $(( $(date +%s) - t0 ))s after the restart; incident=$INCIDENT"
exit 1
