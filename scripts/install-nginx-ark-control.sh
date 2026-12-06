#!/usr/bin/env bash
# nginx routes for the Ark's live server (`animaldex-ark-control` on 127.0.0.1:8787; docs/ark/live-server.md):
#   /live/v1/live   the WebSocket (Upgrade map, HTTP/1.1, X-Real-IP, a 300 s read timeout, no buffering)
#   /live/health    its public health (no user data); /stats stays local (127.0.0.1:8787/stats, behind its token)
#   /live/v1/feed, /live/v1/feed/kill   the Roblox feed (`animaldex-ark-feed` on 127.0.0.1:8789, ROBLOX-SYNC; its own key)
# Per-address limits (connections and upgrade rate) are written ONLY when nginx already restores the visitor's address
# from Cloudflare (`real_ip_header CF-Connecting-IP` with `set_real_ip_from` lines): before that every visitor comes from
# a few Cloudflare edges, and a per-address limit would lock real people out.
#
#   U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/<sha>/scripts
#   curl -fsSLo n.sh $U/install-nginx-ark-control.sh
#   sudo bash n.sh --dry-run     print every change as a diff; touch nothing
#   sudo bash n.sh               install (or update: re-running rewrites the two files, adds no second include)
#   sudo bash n.sh --undo        put back what the last install changed
#
# Files: /etc/nginx/conf.d/20-ark-control.conf (http level: the Upgrade map, the limit zones), /etc/nginx/snippets/
# ark-control.conf (the two locations), and one `include snippets/ark-control.conf;` line in each server block that
# proxies to the app (127.0.0.1:3001 or the animaldex_app upstream). Every edited file is backed up under
# /opt/animaldex/shared/nginx-ark-control-backup-<time>/ first; `nginx -t` must pass or everything is put back; nginx is
# reloaded gracefully (no dropped connections). NGINX_DIR / BACKUP_ROOT move the paths for a local test.
#
# The feed on its own VM (VM-PLAN, 12-06): ARK_FEED_ORIGIN=<feed VM internal IP>:8789 routes /live/v1/feed there, and
# ARK_FEED_INTERNAL_LISTEN=<this VM's internal IP>:8786 adds a listener on the VPC for that VM only (nginx allow + the GCP
# firewall): GET /api/ark/voyage (the site's snapshot) and GET /v1/steered (ark-control's, behind its stats token), so
# the feed reads both as it would on localhost. Neither set: the feed on 127.0.0.1:8789, no listener (as before).
set -euo pipefail

NGINX_DIR="${NGINX_DIR:-/etc/nginx}"
BACKUP_ROOT="${BACKUP_ROOT:-/opt/animaldex/shared}"
CONF="conf.d/20-ark-control.conf"
SNIPPET="snippets/ark-control.conf"
INCLUDE="include snippets/ark-control.conf;"
LAST="$BACKUP_ROOT/nginx-ark-control-backup.last"
APP_RE='proxy_pass[[:space:]]+http://((127\.0\.0\.1|localhost):3001|animaldex_app)'

FEED_ORIGIN="${ARK_FEED_ORIGIN:-127.0.0.1:8789}"
INTERNAL_LISTEN="${ARK_FEED_INTERNAL_LISTEN:-}"
IPV4_RE='[0-9]{1,3}(\.[0-9]{1,3}){3}'
[[ "$FEED_ORIGIN" =~ ^${IPV4_RE}:[0-9]{2,5}$ ]] || { echo "ARK_FEED_ORIGIN must be <IPv4>:<port>" >&2; exit 2; }
FEED_IP="${FEED_ORIGIN%:*}"
if [ -n "$INTERNAL_LISTEN" ]; then
    [[ "$INTERNAL_LISTEN" =~ ^${IPV4_RE}:[0-9]{2,5}$ ]] || { echo "ARK_FEED_INTERNAL_LISTEN must be <IPv4>:<port>" >&2; exit 2; }
    [ "$FEED_IP" != 127.0.0.1 ] || { echo "ARK_FEED_INTERNAL_LISTEN needs ARK_FEED_ORIGIN (the feed VM's address)" >&2; exit 2; }
fi

mode=install
case "${1:-}" in
    "") ;;
    --dry-run) mode=dry ;;
    --undo) mode=undo ;;
    *) echo "usage: $0 [--dry-run | --undo]" >&2; exit 2 ;;
esac
[ "$(id -u)" = 0 ] || [ "$mode" = dry ] || { echo "run it with sudo" >&2; exit 1; }
command -v nginx >/dev/null || { echo "nginx is not installed" >&2; exit 1; }

reload() {
    if command -v systemctl >/dev/null && systemctl is-active --quiet nginx 2>/dev/null; then systemctl reload nginx; else nginx -s reload; fi
}

if [ "$mode" = undo ]; then
    [ -r "$LAST" ] || { echo "no $LAST: nothing installed by this script to undo" >&2; exit 1; }
    dir="$(cat "$LAST")"
    [ -d "$dir" ] || { echo "the backup $dir is gone" >&2; exit 1; }
    while IFS= read -r file; do
        [ -n "$file" ] || continue
        cp -a "$dir/$(echo "$file" | tr / _)" "$file"
        echo "restored  : $file"
    done < "$dir/edited.list"
    while IFS= read -r file; do
        [ -n "$file" ] || continue
        rm -f "$file"
        echo "removed   : $file"
    done < "$dir/created.list"
    nginx -t
    reload
    rm -f "$LAST"
    echo "undone from $dir; /live/* is no longer routed"
    exit 0
fi

# Does nginx already restore the real address from Cloudflare?
real_ip=0
if nginx -T 2>/dev/null | grep -qE '^[[:space:]]*real_ip_header[[:space:]]+CF-Connecting-IP[[:space:]]*;' \
    && nginx -T 2>/dev/null | grep -qE '^[[:space:]]*set_real_ip_from[[:space:]]'; then
    real_ip=1
fi

conf_body() {
    cat <<'EOF'
# The Ark's live server (scripts/install-nginx-ark-control.sh; docs/ark/live-server.md). http level.
# A WebSocket upgrade keeps Connection: upgrade; anything else closes.
map $http_upgrade $ark_control_connection {
    default upgrade;
    ''      close;
}
EOF
    if [ "$real_ip" = 1 ]; then
        cat <<'EOF'
# Per visitor (the real address restored from CF-Connecting-IP): open sockets, and new upgrades a minute.
limit_conn_zone $binary_remote_addr zone=ark_control_conn:10m;
limit_req_zone $binary_remote_addr zone=ark_control_up:10m rate=30r/m;
EOF
    else
        echo "# No per-address limits: nginx does not restore the real address from CF-Connecting-IP yet (re-run after it does)."
    fi
    if [ -n "$INTERNAL_LISTEN" ]; then
        local app="127.0.0.1:3001"
        if nginx -T 2>/dev/null | grep -qE '^[[:space:]]*upstream[[:space:]]+animaldex_app[[:space:]]*\{'; then app="animaldex_app"; fi
        cat <<INTERNAL
# ROBLOX-SYNC: the Roblox feed's own VM ($FEED_IP) reads the snapshot and the steered animals here, on the VPC only.
server {
    listen $INTERNAL_LISTEN;
    allow $FEED_IP;
    deny all;
    access_log off;
    location = /api/ark/voyage {
        limit_except GET { deny all; }
        proxy_pass http://$app/api/ark/voyage;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host animaldex.app;
        proxy_read_timeout 20s;
    }
    location = /v1/steered {
        limit_except GET { deny all; }
        proxy_pass http://127.0.0.1:8787/v1/steered;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_read_timeout 5s;
    }
    location / {
        return 404;
    }
}
INTERNAL
    fi
}

snippet_body() {
    cat <<'EOF'
# The Ark's live server (scripts/install-nginx-ark-control.sh; docs/ark/live-server.md). Included in the site's server block.
location = /live/v1/live {
    proxy_pass http://127.0.0.1:8787/v1/live;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $ark_control_connection;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    proxy_buffering off;
EOF
    if [ "$real_ip" = 1 ]; then
        cat <<'EOF'
    limit_conn ark_control_conn 12;
    limit_conn_status 429;
    limit_req zone=ark_control_up burst=10 nodelay;
    limit_req_status 429;
EOF
    fi
    cat <<'EOF'
}
location = /live/health {
    proxy_pass http://127.0.0.1:8787/health;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_read_timeout 10s;
    add_header Cache-Control "no-store" always;
}
# ROBLOX-SYNC: the Roblox feed (scripts/deploy-ark-feed.sh; docs/ark/roblox-feed.md). Its key is checked by the feed itself;
# without the feed container this answers 502 and Roblox keeps its own NPCs.
location = /live/v1/feed {
    proxy_pass http://127.0.0.1:8789/v1/feed;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_read_timeout 10s;
    client_max_body_size 4k;
    add_header Cache-Control "no-store" always;
}
location = /live/v1/feed/kill {
    proxy_pass http://127.0.0.1:8789/v1/feed/kill;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_read_timeout 20s;
    client_max_body_size 4k;
    add_header Cache-Control "no-store" always;
}
EOF
}

# The include, after the first server_name line of each top-level server block that proxies to the app and has none.
add_include() { # add_include <file>  (prints the edited text)
    awk -v inc="$INCLUDE" -v app="$APP_RE" '
        function flush(   i, done) {
            done = 0
            for (i = 1; i <= n; i++) {
                print buf[i]
                if (want && !done && buf[i] ~ /^[[:space:]]*server_name[[:space:]]/) {
                    match(buf[i], /^[[:space:]]*/)
                    print substr(buf[i], 1, RLENGTH) inc
                    done = 1
                }
            }
            n = 0; want = 0; has = 0
        }
        {
            line = $0
            code = line; sub(/#.*/, "", code)
            if (depth == 0 && !inblock && code ~ /^[[:space:]]*server[[:space:]]*\{/) { inblock = 1; n = 0; want = 0; has = 0 }
            if (inblock) {
                buf[++n] = line
                if (code ~ app) want = 1
                if (index(code, "snippets/ark-control.conf")) has = 1
            } else print line
            o = gsub(/\{/, "{", code); c = gsub(/\}/, "}", code); depth += o - c
            if (inblock && depth == 0) { if (has) want = 0; flush(); inblock = 0 }
        }
        END { if (n) flush() }
    ' "$1"
}

mapfile -t sites < <(grep -RlsE "$APP_RE" "$NGINX_DIR/sites-enabled" "$NGINX_DIR/conf.d" 2>/dev/null | xargs -r -n1 readlink -f | sort -u)
if [ "${#sites[@]}" -eq 0 ]; then
    echo "found no nginx server block that proxies to the app (127.0.0.1:3001 or animaldex_app); nothing changed" >&2
    exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
conf_body > "$WORK/conf"
snippet_body | sed "s|127\.0\.0\.1:8789|$FEED_ORIGIN|g" > "$WORK/snippet"
changed=()
for f in "${sites[@]}"; do
    add_include "$f" > "$WORK/$(echo "$f" | tr / _)"
    if ! cmp -s "$f" "$WORK/$(echo "$f" | tr / _)"; then changed+=("$f"); fi
done

echo "real IP from Cloudflare: $([ "$real_ip" = 1 ] && echo "yes: per-address limits on (12 sockets, 30 upgrades a minute)" || echo "NO: no per-address limits; set ARK_CONTROL_TRUST_REAL_IP=0")"
if [ "$mode" = dry ]; then
    echo "== dry run: nothing is written"
    diff -u "$NGINX_DIR/$CONF" "$WORK/conf" --label "$NGINX_DIR/$CONF" --label "$NGINX_DIR/$CONF (new)" 2>/dev/null || diff -u /dev/null "$WORK/conf" --label /dev/null --label "$NGINX_DIR/$CONF (new)" || true
    diff -u "$NGINX_DIR/$SNIPPET" "$WORK/snippet" --label "$NGINX_DIR/$SNIPPET" --label "$NGINX_DIR/$SNIPPET (new)" 2>/dev/null || diff -u /dev/null "$WORK/snippet" --label /dev/null --label "$NGINX_DIR/$SNIPPET (new)" || true
    for f in "${changed[@]}"; do diff -u "$f" "$WORK/$(echo "$f" | tr / _)" --label "$f" --label "$f (new)" || true; done
    [ "${#changed[@]}" -eq 0 ] && echo "(every server block already includes $SNIPPET)"
    exit 0
fi

BACKUP_DIR="$BACKUP_ROOT/nginx-ark-control-backup-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR" "$NGINX_DIR/snippets" "$NGINX_DIR/conf.d"
: > "$BACKUP_DIR/edited.list"
: > "$BACKUP_DIR/created.list"
for f in "$NGINX_DIR/$CONF" "$NGINX_DIR/$SNIPPET" "${changed[@]}"; do
    if [ -e "$f" ]; then
        cp -a "$f" "$BACKUP_DIR/$(echo "$f" | tr / _)"
        echo "$f" >> "$BACKUP_DIR/edited.list"
    else
        echo "$f" >> "$BACKUP_DIR/created.list"
    fi
done
restore() {
    while IFS= read -r file; do [ -n "$file" ] && cp -a "$BACKUP_DIR/$(echo "$file" | tr / _)" "$file"; done < "$BACKUP_DIR/edited.list"
    while IFS= read -r file; do [ -n "$file" ] && rm -f "$file"; done < "$BACKUP_DIR/created.list"
    return 0
}

install -m 644 "$WORK/conf" "$NGINX_DIR/$CONF"
install -m 644 "$WORK/snippet" "$NGINX_DIR/$SNIPPET"
echo "wrote     : $NGINX_DIR/$CONF, $NGINX_DIR/$SNIPPET"
for f in "${changed[@]}"; do
    cat "$WORK/$(echo "$f" | tr / _)" > "$f"
    echo "edited    : $f (+ $INCLUDE)"
done
if ! nginx -t; then
    echo "nginx -t failed; putting the previous config back from $BACKUP_DIR" >&2
    restore
    nginx -t && reload
    exit 1
fi
reload
# --undo goes back to before the FIRST install: an update adds to that backup only the files it had never touched.
ORIG="$BACKUP_DIR"
if [ -r "$LAST" ] && [ -d "$(cat "$LAST")" ]; then
    ORIG="$(cat "$LAST")"
    for list in edited created; do
        while IFS= read -r file; do
            [ -n "$file" ] || continue
            grep -qxF "$file" "$ORIG/edited.list" "$ORIG/created.list" 2>/dev/null && continue
            [ "$list" = edited ] && cp -a "$BACKUP_DIR/$(echo "$file" | tr / _)" "$ORIG/"
            echo "$file" >> "$ORIG/$list.list"
        done < "$BACKUP_DIR/$list.list"
    done
fi
echo "$ORIG" > "$LAST"
echo "backup    : $BACKUP_DIR (this run); undo goes back to before the first install: sudo bash $0 --undo ($ORIG)"
sleep 1
curl -sS -o /dev/null -w 'http://127.0.0.1/live/health (Host animaldex.app) -> HTTP %{http_code}\n' -H 'Host: animaldex.app' http://127.0.0.1/live/health || true
