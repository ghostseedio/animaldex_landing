#!/usr/bin/env bash
# Roll the production VM's `animaldex-app` container onto a new GHCR image.
#
# Usage (on the VM):
#   curl -fsSL https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/scripts/deploy-selfhost.sh | bash -s -- <git sha>
#
# The image must already exist: run the "Build self-host Docker image"
# workflow for that sha first. The script reuses the running container's env
# and restart policy, health-checks the new image on a side port before the
# swap, and prints the rollback command. Run it as a script, never `source`
# it: `set -e` in an interactive login shell closes the SSH session on error.
#
# Nobody waits for a release. The new image boots and warms up on :3002 while the old one goes on serving; then nginx sends
# everybody there, the prod container on :3001 is replaced and warmed up, and only then do visitors move back. Whichever copy
# serves visitors gets the processor first. (A fresh copy answers slowly for up to a minute. On 29 December 2026 visitors still
# waited for that, 42 s and 70 s.) It needs nginx's second server: scripts/install-nginx-zero-downtime.sh, run once. A new prod
# container that never comes up is rolled back to the old image. The health-check watchdog is paused for the swap. Tested by
# scripts/deploy-selfhost-test.mjs, with real containers.
set -euo pipefail

SHA="${1:-}"
if [ -z "$SHA" ]; then
    echo "usage: $0 <full git sha>" >&2
    exit 2
fi

CONTAINER="animaldex-app"
NEW_IMAGE="ghcr.io/ghostseedio/animaldex_landing:sha-${SHA}"
PROD_BIND="127.0.0.1:3001:3000"
SIDE_PORT=3002
WATCHDOG="animaldex-healthcheck.timer"
ENV_FILE="$(mktemp /tmp/animaldex.env.XXXXXX)"
PROBE_LOG="$(mktemp /tmp/animaldex-probe.XXXXXX)"
probe_pid=""
watchdog_paused=0
keep_side=0
visitors_at=prod
HEALTH_TRIES="${HEALTH_TRIES:-45}"
cleanup() {
    [ -n "$probe_pid" ] && kill "$probe_pid" 2>/dev/null
    [ "$watchdog_paused" = 1 ] && systemctl start "$WATCHDOG" 2>/dev/null
    if [ "$keep_side" = 1 ]; then
        echo "animaldex-next is left on :${SIDE_PORT}, where visitors are served. The next deploy removes it." >&2 || true
    else
        [ "$visitors_at" = side ] && { visitors_to prod || true; }
        docker rm -f animaldex-next >/dev/null 2>&1
    fi
    rm -f "$ENV_FILE" "$PROBE_LOG"
    return 0
}
trap cleanup EXIT

# Where nginx sends visitors: :3001 first and :3002 behind it, or turned round while :3001 is replaced. The one behind is asked
# only when the first does not answer, so a deploy that is cut off in the middle leaves the site up either way.
UPSTREAM_FILE="$(grep -RlsE "^[[:space:]]*server[[:space:]]+127\.0\.0\.1:${SIDE_PORT}([[:space:]]|;)" /etc/nginx/conf.d /etc/nginx/sites-enabled 2>/dev/null | head -n 1 || true)"
visitors_to() { # visitors_to side|prod
    local first=3001 second="$SIDE_PORT" copy="$CONTAINER" old new
    if [ "$1" = side ]; then first="$SIDE_PORT"; second=3001; copy=animaldex-next; fi
    docker update --cpu-shares 1024 "$copy" >/dev/null || echo "WARNING: ${copy} still has a small share of the processor: docker update --cpu-shares 1024 ${copy}" >&2
    old="$(mktemp)"; new="$(mktemp)"
    cat "$UPSTREAM_FILE" > "$old"
    sed -E \
        -e "s#^([[:space:]]*)server[[:space:]]+(127\.0\.0\.1|localhost):${first}([[:space:]][^;]*)?;#\1server \2:${first} max_fails=0;#" \
        -e "s#^([[:space:]]*)server[[:space:]]+(127\.0\.0\.1|localhost):${second}([[:space:]][^;]*)?;#\1server \2:${second} backup;#" \
        "$old" > "$new"
    if ! cmp -s "$old" "$new"; then
        cat "$new" > "$UPSTREAM_FILE"
        if ! { nginx -t >/dev/null 2>&1 && systemctl reload nginx; }; then
            cat "$old" > "$UPSTREAM_FILE"
            rm -f "$old" "$new"
            echo "WARNING: nginx did not take :${first} first; it still goes to the other copy when one does not answer" >&2
            return 1
        fi
        echo "visitors  : on :${first} now"
    fi
    rm -f "$old" "$new"
    visitors_at="$1"
}
# A copy that only warms up gets a quarter of the processor time of the one that serves visitors, whenever both want it.
# visitors_to gives it the full share again.
BEHIND=()
[ -z "$UPSTREAM_FILE" ] || BEHIND=(--cpu-shares 256)
# Lets a copy finish what it is answering (a chat reply can take half a minute) before it is stopped.
let_finish() { # let_finish <port>
    sleep 2
    for _ in $(seq 1 30); do
        [ -n "$(ss -Htn state established "dport = :$1" 2>/dev/null)" ] || return 0
        sleep 1
    done
}

PROXY=(-H 'Host: animaldex.app' -H 'X-Forwarded-Host: animaldex.app' -H 'X-Forwarded-Proto: https')

# Polls / on 127.0.0.1:<port> every 2 s, up to <tries> times; leaves the last status in $code.
code=000
wait_healthy() {
    for _ in $(seq 1 "$2"); do
        code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 --max-redirs 0 "${PROXY[@]}" "http://127.0.0.1:$1/" || true)"
        [ "$code" = "200" ] && return 0
        sleep 2
    done
    return 1
}

# A fresh copy starts with cold code and an empty ISR cache (the home page pre-renders no locale, the hubs revalidate daily): the
# first visitor to each hub pays 3-10 s, and everybody else waits behind them. So its main pages are asked for once before
# visitors come. Best effort, two and a half minutes at most; never fails the deploy. One page at a time, and none in the minute
# after a full ten minutes, when many timed jobs run: on 24 December 2026 the database hung twice when both came together.
warm() { # warm <port>
    local start paths path count=0 asked=" " spent=0 at took
    start=$(date +%s)
    # The big lists, in every language that is asked for: they are drawn on the first visit. (Animals, posts and single rankings
    # come ready with the image.) /id/tier-list was missing on 29 December 2026, and its first visitor held up everybody for 10 s.
    paths="/ /tier-list /id /id/tier-list /es/tier-list /fr/tier-list /pt/tier-list
        /animals /id/animals /locations /id/locations /blog /id/blog
        /animal-hybrids /id/animal-hybrids /comparisons /id/comparisons /animal-powers /id/animal-powers
        /qualities /id/qualities /animal-map /id/animal-map /wildlife-guides /id/wildlife-guides
        /animal-frequencies /animal-trials /id/animal-trials /pokemon-animals /animals/lion /animals/bengal-tiger
        /animals/red-fox /animals/bald-eagle /animals/great-white-shark
        /animals/cheetah /animal-survival /id/animal-survival
        /locations/bali /legendary-earth-beasts /llms.txt
        /animals.md /locations.md /data/animals.json /data/locations.json
        /data/animal-map.json /data/animal-map-lists.json"
    # The sitemap is a daily-ISR route itself, so this fetch warms it as well. Its <loc>s carry the public host.
    paths="$paths $(curl -s --max-time 30 "${PROXY[@]}" "http://127.0.0.1:$1/sitemap.xml" \
        | grep -oE '<loc>[^<]+</loc>' \
        | sed -E 's#^<loc>https?://[^/]+##; s#</loc>$##' \
        | grep -E '^/' | head -40 || true)"
    for path in $paths; do
        case "$asked" in *" $path "*) continue ;; esac
        [ "$spent" -lt 150 ] || break
        while [ "${WARM_AT_ANY_MINUTE:-0}" = 0 ] && [ "$(date +%M | cut -c2)" = 0 ]; do sleep 3; done
        if [ "$(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo)" -lt 400 ]; then
            echo "less than 400 MB of memory left, so warming stops here" >&2
            break
        fi
        at=$(date +%s)
        curl -s -o /dev/null --max-time 30 "${PROXY[@]}" "http://127.0.0.1:$1$path" || true
        took=$(( $(date +%s) - at ))
        spent=$((spent + took))
        [ "$took" -lt 3 ] || echo "  ${path} took ${took} s"
        asked="${asked}${path} "
        count=$((count + 1))
    done
    echo "warmed ${count} URL(s) on :$1 in $(( $(date +%s) - start )) s ($(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo) MB of memory left)"
}

# A pull needs several GB. If the disk is tight, drop stale image tags first
# (the daily animaldex-cleanup timer does the same); abort if it is still tight
# rather than fill the disk, which has taken the site down before.
free_gb=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
if [ "${free_gb:-0}" -lt 8 ] && [ -x /usr/local/bin/animaldex-cleanup.sh ]; then
    echo "== only ${free_gb} GB free, running animaldex-cleanup first"
    /usr/local/bin/animaldex-cleanup.sh || true
    free_gb=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
fi
if [ "${free_gb:-0}" -lt 6 ]; then
    echo "only ${free_gb} GB free on /, not pulling a new image; free space first" >&2
    exit 1
fi

OLD_IMAGE="$(docker inspect "$CONTAINER" --format '{{.Config.Image}}')"
RESTART="$(docker inspect "$CONTAINER" --format '{{.HostConfig.RestartPolicy.Name}}')"
RESTART="${RESTART:-unless-stopped}"
# The VM mounts a signal handler into /app and may start node through it, so
# binds, entrypoint and command are replicated from the running container.
BIND_ARGS=()
while IFS= read -r bind; do
    [ -n "$bind" ] && BIND_ARGS+=(-v "$bind")
done < <(docker inspect "$CONTAINER" --format '{{range .HostConfig.Binds}}{{println .}}{{end}}')
ENTRYPOINT_ARGS=()
entrypoint="$(docker inspect "$CONTAINER" --format '{{range .Config.Entrypoint}}{{.}} {{end}}')"
entrypoint="${entrypoint% }"
[ -n "$entrypoint" ] && ENTRYPOINT_ARGS=(--entrypoint "$entrypoint")
CMD_ARGS=()
while IFS= read -r word; do
    [ -n "$word" ] && CMD_ARGS+=("$word")
done < <(docker inspect "$CONTAINER" --format '{{range .Config.Cmd}}{{println .}}{{end}}')
# Memory cap (PC-HOSTING fix 12; docs/ark/live-server.md "Memory"): WEB_MEMORY (and optionally WEB_MEMORY_SWAP) in
# /opt/animaldex/shared/app-limits.env sets it, e.g. WEB_MEMORY=2560m; without that file the running container's own
# cap is carried over (none until one is set: then nothing changes). The side container gets the same cap.
LIMIT_ARGS=()
LIMITS_FILE="/opt/animaldex/shared/app-limits.env"
web_memory=""
web_swap=""
if [ -r "$LIMITS_FILE" ]; then
    web_memory="$(sed -n 's/^WEB_MEMORY=\([0-9]\{1,9\}[kmg]\{0,1\}\)$/\1/p' "$LIMITS_FILE" | tail -n 1)"
    web_swap="$(sed -n 's/^WEB_MEMORY_SWAP=\([0-9]\{1,9\}[kmg]\{0,1\}\)$/\1/p' "$LIMITS_FILE" | tail -n 1)"
else
    cur_mem="$(docker inspect "$CONTAINER" --format '{{.HostConfig.Memory}}')"
    cur_swap="$(docker inspect "$CONTAINER" --format '{{.HostConfig.MemorySwap}}')"
    if [ "${cur_mem:-0}" != 0 ]; then
        web_memory="$cur_mem"
        [ "${cur_swap:-0}" != 0 ] && web_swap="$cur_swap"
    fi
fi
if [ -n "$web_memory" ]; then
    LIMIT_ARGS=(--memory "$web_memory" --memory-swap "${web_swap:-$web_memory}")
fi
echo "old image : $OLD_IMAGE"
echo "new image : $NEW_IMAGE"
echo "restart   : $RESTART"
echo "binds     : ${BIND_ARGS[*]:-none}"
echo "entrypoint: ${entrypoint:-image default}"
echo "command   : ${CMD_ARGS[*]:-image default}"
echo "memory    : ${LIMIT_ARGS[*]:-no cap}"

docker pull "$NEW_IMAGE"

# PATH/HOSTNAME/HOME/NODE_VERSION/YARN_VERSION come from the image; everything else is ours.
docker inspect "$CONTAINER" --format '{{range .Config.Env}}{{println .}}{{end}}' \
    | grep -vE '^(PATH|HOSTNAME|HOME|NODE_VERSION|YARN_VERSION)=' | sed '/^$/d' > "$ENV_FILE"
echo "env vars  : $(wc -l < "$ENV_FILE") carried over ($(grep -E '^NODE_OPTIONS=' "$ENV_FILE" || echo 'no NODE_OPTIONS'))"
# New or changed variables go in this file (KEY=value lines, no quotes, chmod
# 600); its values replace the carried-over ones, and later deploys keep them
# because they carry the running container's env forward.
EXTRA_ENV="/opt/animaldex/shared/app.env"
if [ -r "$EXTRA_ENV" ]; then
    keys="$(grep -oE '^[A-Za-z_][A-Za-z0-9_]*=' "$EXTRA_ENV" | sed 's/=$//' | paste -sd'|' - || true)"
    if [ -n "$keys" ]; then
        { grep -vE "^(${keys})=" "$ENV_FILE" || true; } > "$ENV_FILE.merged"
        grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$EXTRA_ENV" >> "$ENV_FILE.merged"
        mv "$ENV_FILE.merged" "$ENV_FILE"
        echo "env vars  : $(echo "$keys" | tr '|' '\n' | wc -l) set from $EXTRA_ENV ($(echo "$keys" | tr '|' ' '))"
    fi
fi

echo "== booting new image on 127.0.0.1:${SIDE_PORT} for a health check"
if [ -n "$UPSTREAM_FILE" ] && ! grep -qE "127\.0\.0\.1:${SIDE_PORT}[[:space:]]+backup" "$UPSTREAM_FILE"; then
    keep_side=1
    echo "== visitors are still on :${SIDE_PORT} from a deploy that was cut off; first back to :3001"
    if ! wait_healthy 3001 5; then
        echo "${CONTAINER} on :3001 does not answer, so they stay. Look at: docker logs --tail 50 ${CONTAINER}" >&2
        echo "To deploy all the same (the site is away until the new image boots): docker rm -f animaldex-next, then again." >&2
        exit 1
    fi
    warm 3001
    visitors_to prod && let_finish "$SIDE_PORT"
    keep_side=0
fi
docker rm -f animaldex-next >/dev/null 2>&1 || true
docker run -d --name animaldex-next --env-file "$ENV_FILE" "${BIND_ARGS[@]}" "${ENTRYPOINT_ARGS[@]}" "${LIMIT_ARGS[@]}" "${BEHIND[@]}" \
    -p "127.0.0.1:${SIDE_PORT}:3000" "$NEW_IMAGE" "${CMD_ARGS[@]}" >/dev/null
wait_healthy "$SIDE_PORT" "$HEALTH_TRIES" || true
echo "new image / -> $code"
if [ "$code" != "200" ]; then
    echo "NEW IMAGE UNHEALTHY, aborting before touching prod" >&2
    docker logs --tail 50 animaldex-next || true
    exit 1
fi
curl -sS -o /dev/null -w 'new image /comparisons/cheetah-vs-leopard -> %{http_code} %{redirect_url}\n' \
    --max-redirs 0 "${PROXY[@]}" "http://127.0.0.1:${SIDE_PORT}/comparisons/cheetah-vs-leopard"

backup_ready=0
[ -n "$UPSTREAM_FILE" ] && backup_ready=1
if [ "$backup_ready" = 1 ]; then
    echo "== warming the new image; visitors are still on the old one"
    warm "$SIDE_PORT"
else
    docker rm -f animaldex-next >/dev/null
    echo "== swapping ${CONTAINER} (down until it boots: nginx has no :${SIDE_PORT} behind it; run scripts/install-nginx-zero-downtime.sh once)"
fi
if systemctl is-active --quiet "$WATCHDOG" 2>/dev/null; then
    systemctl stop "$WATCHDOG"
    watchdog_paused=1
fi
# What visitors get through Cloudflare during the swap, once a second (the
# query string misses any edge cache).
( while :; do
    for page in / /animals /animals/lion /blog /tier-list; do
        curl -s -o /dev/null --max-time 15 -w '%{http_code} %{time_total}\n' "https://animaldex.app${page}?deploy-probe=$(date +%s%N)" >> "$PROBE_LOG" 2>/dev/null || true
        sleep 1
    done
done ) &
probe_pid=$!

run_prod() {
    docker run -d --name "$CONTAINER" --restart "$RESTART" --env-file "$ENV_FILE" "${BIND_ARGS[@]}" "${ENTRYPOINT_ARGS[@]}" "${LIMIT_ARGS[@]}" "${BEHIND[@]}" \
        -p "$PROD_BIND" "$1" "${CMD_ARGS[@]}" >/dev/null
}
if [ "$backup_ready" = 1 ]; then
    echo "== swapping ${CONTAINER}; visitors are on the new image at :${SIDE_PORT} meanwhile"
    visitors_to side && let_finish 3001
    # Until :3001 answers again, the copy on :3002 is the only one: whatever happens here, it stays.
    keep_side=1
fi
docker stop -t 10 "$CONTAINER" >/dev/null 2>&1 || true
docker rm -f "$CONTAINER" >/dev/null
run_prod "$NEW_IMAGE"
if ! wait_healthy 3001 "$HEALTH_TRIES"; then
    echo "NEW PROD CONTAINER UNHEALTHY (/ -> $code); rolling back to $OLD_IMAGE" >&2
    docker logs --tail 50 "$CONTAINER" >&2 || true
    docker rm -f "$CONTAINER" >/dev/null
    run_prod "$OLD_IMAGE"
    if wait_healthy 3001 "$HEALTH_TRIES"; then
        if [ "$backup_ready" = 1 ]; then
            warm 3001
            visitors_to prod && let_finish "$SIDE_PORT"
            keep_side=0
        fi
        echo "rolled back: prod is on $OLD_IMAGE again" >&2
        # Visitors were served by the new image meanwhile, so its pages may be stored.
        curl -fsSL https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/scripts/edge-cache.sh | bash -s -- purge || echo "WARNING: pages stored at Cloudflare were NOT thrown away; if the edge cache is on, run scripts/edge-cache.sh purge" >&2
    elif [ "$backup_ready" = 1 ]; then
        echo "ROLLBACK UNHEALTHY TOO: left animaldex-next ($NEW_IMAGE) on :${SIDE_PORT}, which nginx serves from. Fix :3001 before removing it." >&2
    fi
    exit 1
fi
# A page stored at Cloudflare points at the files of the build that made it. Never fails the deploy.
curl -fsSL https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/scripts/edge-cache.sh | bash -s -- purge || echo "WARNING: pages stored at Cloudflare were NOT thrown away; if the edge cache is on, run scripts/edge-cache.sh purge" >&2
if [ "$backup_ready" = 1 ]; then
    echo "== warming ${CONTAINER} on :3001; visitors stay on :${SIDE_PORT} until that is done"
    warm 3001
    visitors_to prod && let_finish "$SIDE_PORT"
    keep_side=0
fi
kill "$probe_pid" 2>/dev/null || true
wait "$probe_pid" 2>/dev/null || true
probe_pid=""
docker rm -f animaldex-next >/dev/null 2>&1 || true
if [ "$watchdog_paused" = 1 ]; then
    systemctl start "$WATCHDOG"
    watchdog_paused=0
fi
docker ps --filter "name=${CONTAINER}" --format 'running   : {{.Image}} ({{.Status}})'
echo "visitors  : $(awk '{n[$1]++; if ($2 > worst) worst = $2} END {for (c in n) printf "%s HTTP %s, ", n[c], c; printf "the slowest after %.1f s", worst}' "$PROBE_LOG") during the swap"
curl -sS -o /dev/null -w 'prod / -> HTTP %{http_code}\n' "${PROXY[@]}" "http://127.0.0.1:3001/"
curl -sS -o /dev/null -w 'prod /blog/capture-animals-app -> HTTP %{http_code}\n' "${PROXY[@]}" "http://127.0.0.1:3001/blog/capture-animals-app"

echo
echo "Done. Rollback if needed:"
echo "  curl -fsSL https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/scripts/deploy-selfhost.sh | bash -s -- ${OLD_IMAGE##*:sha-}"

# Keep only the new image and the one it replaced; every older tag goes now,
# so the disk never again fills with a month of deploys.
echo "== removing image tags older than ${OLD_IMAGE##*:sha-}"
removed=0
while IFS= read -r tag; do
    [ -z "$tag" ] && continue
    [ "$tag" = "$NEW_IMAGE" ] && continue
    [ "$tag" = "$OLD_IMAGE" ] && continue
    if docker image rm "$tag" >/dev/null 2>&1; then removed=$((removed + 1)); fi
done < <(docker image ls ghcr.io/ghostseedio/animaldex_landing --format '{{.Repository}}:{{.Tag}}')
docker image prune -f >/dev/null 2>&1 || true
echo "removed ${removed} old tag(s); disk now $(df --output=pcent / | tail -1 | tr -d ' ') used"

# Without nginx's second server visitors are on the fresh copy already; warm it as fast as it goes.
[ "$backup_ready" = 1 ] || warm 3001
