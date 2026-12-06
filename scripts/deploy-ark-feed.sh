#!/usr/bin/env bash
# The Roblox feed (`animaldex-ark-feed`, ROBLOX-SYNC) on the web VM: the web image's third command
# (`node ark-control/dist/feed.mjs`), beside `animaldex-app` and `animaldex-ark-control`. Contract: docs/ark/roblox-feed.md.
#
#   U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/<sha>/scripts/deploy-ark-feed.sh
#   curl -fsSL $U | sudo bash -s -- deploy <full git sha>     (re)start the feed on that image
#   curl -fsSL $U | sudo bash -s -- stop                      stop and remove it (Roblox falls back to its own NPCs only)
#   curl -fsSL $U | sudo bash -s -- status
#   ... deploy <sha> --dry-run                                print what would run; change nothing
#
# Opt-in: nothing runs until the env file exists (mode 0600, root): ARK_FEED_KEYS (the Roblox secret), and to lay the
# steered animals over the schedule ARK_FEED_STEERED_TOKEN (= ark-control's ARK_CONTROL_STATS_TOKEN); optional
# ARK_FEED_STATS_TOKEN, ARK_FEED_EGRESS_CAP_USD (10), ARK_FEED_TOWN (1: the town's animals too; 0: the wild island
# only), and for Roblox's kill path (docs/ark/external-kills.md; absent: every catch escapes) ARK_ENGINE_LIVE_URL,
# ARK_ENGINE_LIVE_KEY, ARK_ENGINE_LIVE_KEY_ID exactly as ark-control's env has them. The script sets HOST, PORT,
# METER_FILE and VOYAGE_URL itself. ARK_FEED_MEMORY (this script's environment, default 1400m): the container's limit.
#
# The container: --network host on 127.0.0.1:8789, 1.4 GB with no swap (measured 12-06 with the town: ~1.1 GB RSS;
# the wild island alone ~0.6 GB), half a CPU at an eighth of the default weight,
# the kernel's FIRST choice under memory pressure (--oom-score-adj 900: before ark-control's 500 and the site), a
# read-only root (the byte meter's directory is the one writable mount), logs capped at 3 x 10 MB, restart unless
# stopped. It reads the site's own /api/ark/voyage and ark-control's /v1/steered on localhost; it talks to the engine VM
# only for a Roblox catch (engine-live /v1/external-kill, a few a day) and the kill switch (/v1/external-status, every 30 s). Never runs during a web deploy (its `animaldex-next` side container).
#
# On its own VM (VM-PLAN, 12-06): set ARK_FEED_UPSTREAM=http://<web VM internal IP>:8786 in this script's environment
# (the web VM's internal nginx listener: install-nginx-ark-control.sh with ARK_FEED_ORIGIN). The feed then reads
# the snapshot and the steered animals through it, listens on this VM's internal IP (ARK_FEED_BIND, default from the
# GCE metadata) for the web VM's nginx, and may use more of the machine: ARK_FEED_CPUS (default 1.5 there, else 0.5),
# ARK_FEED_CPU_SHARES (1024 there, else 128), ARK_FEED_MEMORY (1500m there, else 1400m).
set -euo pipefail

CONTAINER="animaldex-ark-feed"
PORT=8789
REPO="ghcr.io/ghostseedio/animaldex_landing"
ENV_FILE="${ARK_FEED_ENV_FILE:-/opt/animaldex/shared/ark-feed.env}"
UPSTREAM="${ARK_FEED_UPSTREAM:-}"
BIND="${ARK_FEED_BIND:-}"
STATE_DIR="${ARK_FEED_STATE_DIR:-/var/lib/ark-feed}"

say() { echo "ark-feed: $*"; }
die() { echo "ark-feed: $*" >&2; exit 1; }

cmd="${1:-}"
arg="${2:-}"
dry=0
for a in "$@"; do [ "$a" = "--dry-run" ] && dry=1; done
[ "$arg" = "--dry-run" ] && arg=""
case "$cmd" in deploy | stop | status) ;; *) echo "usage: $0 deploy <full git sha> [--dry-run] | stop | status" >&2; exit 2 ;; esac

exists() { docker ps -a --format '{{.Names}}' | grep -qx "$1"; }

if [ "$cmd" = "status" ]; then
    if exists "$CONTAINER"; then
        docker ps -a --filter "name=^${CONTAINER}$" --format 'container : {{.Names}} {{.Image}} ({{.Status}})'
        docker stats --no-stream --format 'usage     : {{.CPUPerc}} CPU, {{.MemUsage}}' "$CONTAINER" || true
        h="$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$CONTAINER" 2>/dev/null | sed -n 's/^ARK_FEED_HOST=//p' | head -1)"
        curl -sS --max-time 5 "http://${h:-127.0.0.1}:${PORT}/health" || echo "(no answer on ${h:-127.0.0.1}:${PORT})"
        echo
    else
        echo "container : none"
    fi
    exit 0
fi

if [ -n "$UPSTREAM" ]; then
    [[ "$UPSTREAM" =~ ^http://[0-9]{1,3}(\.[0-9]{1,3}){3}:[0-9]{2,5}$ ]] || die "ARK_FEED_UPSTREAM must be http://<internal IP>:<port>, got '${UPSTREAM:0:60}'"
    if [ -z "$BIND" ]; then
        BIND="$(curl -fsS --max-time 3 -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/ip 2>/dev/null || true)"
    fi
    [[ "$BIND" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die "no internal IP to listen on (set ARK_FEED_BIND), got '${BIND:0:40}'"
    CPUS="${ARK_FEED_CPUS:-1.5}"; SHARES="${ARK_FEED_CPU_SHARES:-1024}"; MEMORY="${ARK_FEED_MEMORY:-1500m}"
else
    BIND="${BIND:-127.0.0.1}"
    CPUS="${ARK_FEED_CPUS:-0.5}"; SHARES="${ARK_FEED_CPU_SHARES:-128}"; MEMORY="${ARK_FEED_MEMORY:-1400m}"
fi
VOYAGE="${UPSTREAM:-http://127.0.0.1:3001}/api/ark/voyage"
STEERED="${UPSTREAM:-http://127.0.0.1:8787}/v1/steered"

[ "$(id -u)" = 0 ] || [ -n "${ARK_FEED_STATE_DIR:-}" ] || die "run it with sudo"
command -v docker >/dev/null || die "docker is not installed"
if exists animaldex-next; then die "a web deploy is running (animaldex-next exists); try again after it"; fi

if [ "$cmd" = "stop" ]; then
    exists "$CONTAINER" || { say "no $CONTAINER container; nothing to stop"; exit 0; }
    [ "$dry" = 1 ] && { say "would stop and remove $CONTAINER"; exit 0; }
    docker stop -t 10 "$CONTAINER" >/dev/null || true
    docker rm -f "$CONTAINER" >/dev/null
    say "stopped and removed (Roblox servers show only their own NPCs until it is back)"
    exit 0
fi

[[ "$arg" =~ ^[0-9a-f]{40}$ ]] || die "a full 40-hex git sha is needed, got '${arg:0:60}'"
IMAGE="${ARK_FEED_IMAGE:-${REPO}:sha-${arg}}"
[ -r "$ENV_FILE" ] || die "no env file $ENV_FILE (the feed is opt-in: create it, mode 0600, with ARK_FEED_KEYS)"
perm="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%Lp' "$ENV_FILE")"
[ "$perm" = 600 ] || [ "$perm" = 400 ] || die "$ENV_FILE must be mode 0600 (it is $perm)"
grep -qE '^ARK_FEED_KEYS=.{32,}' "$ENV_FILE" || die "$ENV_FILE has no ARK_FEED_KEYS of at least 32 characters"
if grep -qE '^ARK_FEED_(HOST|PORT|METER_FILE|VOYAGE_URL|STEERED_URL)=' "$ENV_FILE"; then die "$ENV_FILE may not set HOST, PORT, METER_FILE, VOYAGE_URL or STEERED_URL"; fi

RUN=(docker run -d --name "$CONTAINER" --restart unless-stopped --network host
    --memory "$MEMORY" --memory-swap "$MEMORY" --cpus "$CPUS" --cpu-shares "$SHARES" --oom-score-adj 900
    --read-only --tmpfs "/tmp:rw,noexec,nosuid,size=16m" --cap-drop ALL --security-opt no-new-privileges
    --log-driver json-file --log-opt max-size=10m --log-opt max-file=3
    --env-file "$ENV_FILE"
    -e "ARK_FEED_HOST=$BIND" -e "ARK_FEED_PORT=$PORT" -e ARK_FEED_METER_FILE=/var/lib/ark-feed/meter.json
    -e "ARK_FEED_VOYAGE_URL=$VOYAGE" -e "ARK_FEED_STEERED_URL=$STEERED"
    -e "NODE_OPTIONS=--dns-result-order=ipv4first --max-old-space-size=128"
    -v "${STATE_DIR}:/var/lib/ark-feed"
    --label "animaldex.ark-feed.sha=$arg"
    "$IMAGE" node ark-control/dist/feed.mjs)

if [ "$dry" = 1 ]; then
    say "would pull $IMAGE, replace $CONTAINER and run:"
    echo "  ${RUN[*]}"
    exit 0
fi

docker pull "$IMAGE" >/dev/null
docker run --rm --network none --entrypoint test "$IMAGE" -s ark-control/dist/feed.mjs || die "$IMAGE has no ark-control/dist/feed.mjs (built before ROBLOX-SYNC?)"
mkdir -p "$STATE_DIR"
chown -R 1001:1001 "$STATE_DIR" 2>/dev/null || true
if exists "$CONTAINER"; then
    docker stop -t 10 "$CONTAINER" >/dev/null || true
    docker rm -f "$CONTAINER" >/dev/null
fi
"${RUN[@]}" >/dev/null
say "started on ${BIND}:${PORT}; waiting for its first frame (the schedule's first wiring takes about a minute)"
for _ in $(seq 1 60); do
    if curl -fsS --max-time 3 "http://${BIND}:${PORT}/health" 2>/dev/null | grep -q '"ok":true'; then
        curl -sS --max-time 3 "http://${BIND}:${PORT}/health"
        echo
        say "serving"
        exit 0
    fi
    sleep 5
done
docker logs --tail 30 "$CONTAINER" 2>&1 | grep -v -i 'key' || true
die "no fresh frame after 5 minutes (left running; see docker logs $CONTAINER)"
