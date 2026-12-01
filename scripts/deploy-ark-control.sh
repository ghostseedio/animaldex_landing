#!/usr/bin/env bash
# The Ark's live server for player control (`animaldex-ark-control`) on the web VM: the web image's second command
# (`node ark-control/dist/server.mjs`), beside `animaldex-app`. Runbook: docs/ark/live-server.md.
#
#   U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/<sha>/scripts/deploy-ark-control.sh
#   curl -fsSL $U | sudo bash -s -- deploy <full git sha>     health-check on :8788, then swap :8787
#   curl -fsSL $U | sudo bash -s -- if-changed <full sha>     the deploy-main.sh hook: deploy only when the image's
#                                                             live server (bundle + atlases: ark-control/BUILD) changed
#   curl -fsSL $U | sudo bash -s -- rollback                  back to the image before the current one
#   curl -fsSL $U | sudo bash -s -- stop                      end every session and remove the container
#   curl -fsSL $U | sudo bash -s -- status
#   ... deploy|if-changed <sha> --dry-run                     print what would run; change nothing
#
# Every restart ends every session (the server's SIGTERM ends each through ark_live_end_v1, writing its kept pose first),
# so a web deploy restarts the live server only when its own build changed. The new image boots on the side port 8788
# first; it must answer /health with ok and the image's stamp (= the web's /ark/ark-version.txt) before the old one is
# stopped (docker stop -t 30). A new container that does not come up is replaced by the old image again.
#
# Never runs during a web deploy (its `animaldex-next` side container) or beside another run of itself. The container:
# --network host on 127.0.0.1:8787, 512 MB with no swap, half a CPU at a quarter of the default weight, the kernel's
# first choice under memory pressure, a read-only root (the byte meter's directory is the one writable mount), logs
# capped at 3 x 20 MB. Secrets come from the env file (mode 0600, root) and are never printed.
#
# Paths can be moved for a local test (docs/ark/live-server.md "Local proof"): ARK_CONTROL_ENV_FILE, ARK_CONTROL_STATE_DIR,
# ARK_CONTROL_DEPLOY_STATE, ARK_CONTROL_CA_FILE, ARK_CONTROL_IMAGE (an image instead of ghcr.io/...:sha-<sha>),
# ARK_CONTROL_PUBLISH=1 (Docker Desktop without host networking: publish the ports on 127.0.0.1 instead).
set -euo pipefail

CONTAINER="animaldex-ark-control"
SIDE="animaldex-ark-control-next"
PORT=8787
SIDE_PORT=8788
REPO="ghcr.io/ghostseedio/animaldex_landing"
ENV_FILE="${ARK_CONTROL_ENV_FILE:-/opt/animaldex/shared/ark-control.env}"
STATE_DIR="${ARK_CONTROL_STATE_DIR:-/var/lib/ark-control}"
DEPLOY_STATE="${ARK_CONTROL_DEPLOY_STATE:-/opt/animaldex/shared/ark-control.deploy}"
CA_FILE="${ARK_CONTROL_CA_FILE:-/opt/animaldex/shared/ark-control-ca.pem}"
WATCHDOG="ark-control-healthcheck.timer"
LOCK="${STATE_DIR}/.deploy.lock"

say() { echo "ark-control: $*"; }
die() { echo "ark-control: $*" >&2; exit 1; }

cmd="${1:-}"
arg="${2:-}"
dry=0
for a in "$@"; do [ "$a" = "--dry-run" ] && dry=1; done
[ "$arg" = "--dry-run" ] && arg=""

usage() {
    sed -n '2,13p' "$0" 2>/dev/null | sed 's/^# \{0,1\}//' >&2 || true
    echo "usage: $0 deploy|if-changed <full git sha> [--dry-run] | rollback | stop | status" >&2
    exit 2
}
case "$cmd" in deploy | if-changed | rollback | stop | status) ;; *) usage ;; esac

running_image() { docker inspect "$1" --format '{{.Config.Image}}' 2>/dev/null || true; }
label_of() { docker inspect "$1" --format "{{index .Config.Labels \"$2\"}}" 2>/dev/null || true; }
exists() { docker ps -a --format '{{.Names}}' | grep -qx "$1"; }

if [ "$cmd" = "status" ]; then
    if exists "$CONTAINER"; then
        docker ps -a --filter "name=^${CONTAINER}$" --format 'container : {{.Names}} {{.Image}} ({{.Status}})'
        echo "build     : $(label_of "$CONTAINER" animaldex.ark-control.build) stamp $(label_of "$CONTAINER" animaldex.ark-control.stamp)"
        curl -sS --max-time 5 "http://127.0.0.1:${PORT}/health" || echo "(no answer on :${PORT})"
        echo
    else
        echo "container : none"
    fi
    [ -r "$DEPLOY_STATE" ] && sed 's/^/state     : /' "$DEPLOY_STATE"
    exit 0
fi

[ "$(id -u)" = 0 ] || [ -n "${ARK_CONTROL_STATE_DIR:-}" ] || die "run it with sudo"
command -v docker >/dev/null || die "docker is not installed"

# One run at a time (mkdir is atomic); a web deploy in progress wins.
mkdir -p "$STATE_DIR"
if [ "$dry" = 0 ]; then
    mkdir "$LOCK" 2>/dev/null || die "another deploy-ark-control run holds $LOCK (remove it only if none is running)"
fi
probe_side=0
watchdog_paused=0
cleanup() {
    [ "$probe_side" = 1 ] && docker rm -f "$SIDE" >/dev/null 2>&1
    rm -f "$STATE_DIR/meter-side.json"
    [ "$watchdog_paused" = 1 ] && systemctl start "$WATCHDOG" 2>/dev/null
    [ "$dry" = 0 ] && rmdir "$LOCK" 2>/dev/null
    return 0
}
trap cleanup EXIT
if exists animaldex-next; then die "a web deploy is running (animaldex-next exists); try again after it"; fi

if [ "$cmd" = "stop" ]; then
    exists "$CONTAINER" || { say "no $CONTAINER container; nothing to stop"; exit 0; }
    [ "$dry" = 1 ] && { say "would stop $CONTAINER (docker stop -t 30) and remove it"; exit 0; }
    say "stopping $CONTAINER: every session ends (each writes its kept pose)"
    docker stop -t 30 "$CONTAINER" >/dev/null || true
    docker rm -f "$CONTAINER" >/dev/null
    say "stopped and removed. Start again with: deploy <sha> (or rollback)"
    exit 0
fi

# MARK: Which image

image_for_sha() {
    [[ "$1" =~ ^[0-9a-f]{40}$ ]] || die "a full 40-hex git sha is needed, got '${1:0:60}'"
    echo "${REPO}:sha-$1"
}
if [ "$cmd" = "rollback" ]; then
    [ -r "$DEPLOY_STATE" ] || die "no $DEPLOY_STATE: nothing recorded to roll back to"
    NEW_IMAGE="$(sed -n 's/^previous=//p' "$DEPLOY_STATE")"
    [ -n "$NEW_IMAGE" ] || die "$DEPLOY_STATE records no previous image"
else
    [ -n "$arg" ] || usage
    if [ -n "${ARK_CONTROL_IMAGE:-}" ]; then NEW_IMAGE="$ARK_CONTROL_IMAGE"; else NEW_IMAGE="$(image_for_sha "$arg")"; fi
fi

if [ "$cmd" = "if-changed" ] && [ ! -r "$ENV_FILE" ]; then
    say "not installed on this VM (no $ENV_FILE); nothing to do"
    exit 0
fi
[ -r "$ENV_FILE" ] || die "no $ENV_FILE (KEY=value lines, mode 0600; docs/ark/live-server.md 'Secrets')"
perm="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%Lp' "$ENV_FILE")"
case "$perm" in 600 | 400) ;; *) die "$ENV_FILE is mode $perm; it holds secrets: chmod 600 it" ;; esac
for key in ARK_CONTROL_HOST ARK_CONTROL_PORT ARK_CONTROL_METER_FILE; do
    if grep -qE "^${key}=" "$ENV_FILE"; then die "$ENV_FILE sets $key; this script sets it (remove the line)"; fi
done

if [ "$dry" = 0 ] && ! docker image inspect "$NEW_IMAGE" >/dev/null 2>&1; then
    free_gb=$(df --output=avail -BG / 2>/dev/null | tail -1 | tr -dc 0-9)
    [ "${free_gb:-99}" -lt 6 ] && die "only ${free_gb} GB free on /, not pulling; free space first"
    docker pull "$NEW_IMAGE" >/dev/null
fi
read_file() { docker run --rm --network none --entrypoint cat "$NEW_IMAGE" "$1" 2>/dev/null | tr -d '[:space:]'; }
if [ "$dry" = 1 ] && ! docker image inspect "$NEW_IMAGE" >/dev/null 2>&1; then
    NEW_STAMP="(not pulled)"; NEW_BUILD="(not pulled)"
else
    NEW_STAMP="$(read_file /app/ark-control/STAMP)"
    NEW_BUILD="$(read_file /app/ark-control/BUILD)"
    [ -n "$NEW_STAMP" ] && [ -n "$NEW_BUILD" ] || die "$NEW_IMAGE has no ark-control (no /app/ark-control/STAMP or BUILD): built before PC-HOSTING?"
fi
OLD_IMAGE="$(running_image "$CONTAINER")"
OLD_BUILD="$(label_of "$CONTAINER" animaldex.ark-control.build)"
say "old image $OLD_IMAGE (build ${OLD_BUILD:-none})"
say "new image $NEW_IMAGE (build $NEW_BUILD, stamp $NEW_STAMP)"

if [ "$cmd" = "if-changed" ]; then
    if ! exists "$CONTAINER"; then
        say "no $CONTAINER container (stopped on purpose, or never started): left alone; deploy it by hand"
        exit 0
    fi
    if [ "$OLD_BUILD" = "$NEW_BUILD" ]; then
        say "the live server's build is unchanged ($NEW_BUILD): no restart, every session goes on"
        exit 0
    fi
    say "the live server's build changed ($OLD_BUILD -> $NEW_BUILD): deploying"
fi

# MARK: The container

NET_ARGS=(--network host)
publish=0
[ "${ARK_CONTROL_PUBLISH:-}" = 1 ] && publish=1
CA_ARGS=()
[ -r "$CA_FILE" ] && CA_ARGS=(-v "${CA_FILE}:/run/ark-control/ca.pem:ro")
RUN_ARGS=(
    --memory 512m --memory-swap 512m --cpus 0.5 --cpu-shares 256 --oom-score-adj 500
    --read-only --tmpfs "/tmp:rw,noexec,nosuid,size=16m" --cap-drop ALL --security-opt no-new-privileges
    --log-driver json-file --log-opt max-size=20m --log-opt max-file=3
    --env-file "$ENV_FILE"
    -e "NODE_OPTIONS=--dns-result-order=ipv4first --max-old-space-size=384"
    -v "${STATE_DIR}:/var/lib/ark-control"
)
run_control() { # run_control <name> <image> <port> <meter file> <restart> <build> <stamp>
    local net=("${NET_ARGS[@]}") host=127.0.0.1
    if [ "$publish" = 1 ]; then net=(-p "127.0.0.1:$3:$3"); host=0.0.0.0; fi
    docker run -d --name "$1" --restart "$5" "${net[@]}" "${RUN_ARGS[@]}" "${CA_ARGS[@]}" \
        -e "ARK_CONTROL_HOST=$host" -e "ARK_CONTROL_PORT=$3" -e "ARK_CONTROL_METER_FILE=/var/lib/ark-control/$4" \
        --label "animaldex.ark-control.build=$6" --label "animaldex.ark-control.stamp=$7" \
        "$2" node ark-control/dist/server.mjs >/dev/null
}

if [ "$dry" = 1 ]; then
    say "dry run: would boot $NEW_IMAGE as $SIDE on 127.0.0.1:${SIDE_PORT}, check /health (ok, stamp $NEW_STAMP),"
    say "         then docker stop -t 30 $CONTAINER and run it on 127.0.0.1:${PORT} with:"
    echo "  docker run -d --name $CONTAINER --restart unless-stopped ${NET_ARGS[*]} ${RUN_ARGS[*]} ${CA_ARGS[*]} -e ARK_CONTROL_HOST=127.0.0.1 -e ARK_CONTROL_PORT=$PORT -e ARK_CONTROL_METER_FILE=/var/lib/ark-control/meter.json $NEW_IMAGE node ark-control/dist/server.mjs"
    exit 0
fi

# /health on a port: ok true and the stamp. Leaves the last body in $health.
health=""
healthy() { # healthy <port> <tries, 2 s apart> [available]
    for _ in $(seq 1 "$2"); do
        health="$(curl -sS --max-time 5 "http://127.0.0.1:$1/health" 2>/dev/null || true)"
        if [[ "$health" == *'"ok":true'* && "$health" == *"\"stamp\":\"${NEW_STAMP}\""* ]]; then
            if [ "${3:-}" != available ] || [[ "$health" == *'"available":true'* ]]; then return 0; fi
        fi
        sleep 2
    done
    return 1
}

# The meter (the month's bytes): the side run counts into a copy, never into the live one's file.
[ -f "$STATE_DIR/meter.json" ] && cp "$STATE_DIR/meter.json" "$STATE_DIR/meter-side.json"
chown -R 1001:1001 "$STATE_DIR" 2>/dev/null || true

say "booting $NEW_IMAGE on 127.0.0.1:${SIDE_PORT} for a health check"
docker rm -f "$SIDE" >/dev/null 2>&1 || true
probe_side=1
run_control "$SIDE" "$NEW_IMAGE" "$SIDE_PORT" meter-side.json no "$NEW_BUILD" "$NEW_STAMP"
if ! healthy "$SIDE_PORT" 30; then
    docker logs --tail 40 "$SIDE" >&2 || true
    die "NEW IMAGE UNHEALTHY on :${SIDE_PORT} (/health: ${health:-no answer}); nothing changed"
fi
# available: the store and engine-live answered its first probes (both are needed for a start).
if ! healthy "$SIDE_PORT" 20 available; then
    if [ "${ARK_CONTROL_ALLOW_UNAVAILABLE:-}" != 1 ]; then
        docker logs --tail 20 "$SIDE" >&2 || true
        die "the new image is up but not available (the store or engine-live does not answer: $health); nothing changed. ARK_CONTROL_ALLOW_UNAVAILABLE=1 deploys anyway"
    fi
    say "not available ($health); deploying anyway (ARK_CONTROL_ALLOW_UNAVAILABLE=1)"
fi
say "new image healthy on :${SIDE_PORT}: $health"
docker rm -f "$SIDE" >/dev/null
probe_side=0

if systemctl is-active --quiet "$WATCHDOG" 2>/dev/null; then
    systemctl stop "$WATCHDOG"
    watchdog_paused=1
fi
if exists "$CONTAINER"; then
    say "stopping the old container (docker stop -t 30): its sessions end, each with its kept pose"
    docker stop -t 30 "$CONTAINER" >/dev/null || true
    docker rm -f "$CONTAINER" >/dev/null
fi
run_control "$CONTAINER" "$NEW_IMAGE" "$PORT" meter.json unless-stopped "$NEW_BUILD" "$NEW_STAMP"
if ! healthy "$PORT" 30; then
    docker logs --tail 40 "$CONTAINER" >&2 || true
    docker rm -f "$CONTAINER" >/dev/null
    if [ -n "$OLD_IMAGE" ]; then
        old_stamp="$(docker run --rm --network none --entrypoint cat "$OLD_IMAGE" /app/ark-control/STAMP 2>/dev/null | tr -d '[:space:]')"
        old_build="$(docker run --rm --network none --entrypoint cat "$OLD_IMAGE" /app/ark-control/BUILD 2>/dev/null | tr -d '[:space:]')"
        run_control "$CONTAINER" "$OLD_IMAGE" "$PORT" meter.json unless-stopped "$old_build" "$old_stamp"
        NEW_STAMP="$old_stamp"
        if healthy "$PORT" 30; then die "NEW CONTAINER UNHEALTHY; rolled back to $OLD_IMAGE"; fi
        die "NEW CONTAINER UNHEALTHY, AND THE ROLLBACK TOO: no live server on :${PORT}; player control is down (pages say so)"
    fi
    die "NEW CONTAINER UNHEALTHY; there was no old one: no live server on :${PORT}"
fi

{
    echo "current=$NEW_IMAGE"
    if [ -n "$OLD_IMAGE" ] && [ "$OLD_IMAGE" != "$NEW_IMAGE" ]; then
        echo "previous=$OLD_IMAGE"
    elif [ -r "$DEPLOY_STATE" ]; then
        grep '^previous=' "$DEPLOY_STATE" || true
    fi
    echo "at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$DEPLOY_STATE.tmp"
mv "$DEPLOY_STATE.tmp" "$DEPLOY_STATE"
say "running: $(docker ps --filter "name=^${CONTAINER}$" --format '{{.Image}} ({{.Status}})')"
say "health : $(curl -sS --max-time 5 "http://127.0.0.1:${PORT}/health")"
say "rollback: ... deploy-ark-control.sh rollback   (to ${OLD_IMAGE:-nothing recorded})"
