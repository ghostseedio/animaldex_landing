#!/usr/bin/env bash
# Real visitors first: what a wave of robots may take up on the server, and what it may not (docs/ops/bot-traffic.md).
#
# On 29 December 2026 about 1,600 senders, all dressed up as an ordinary Chrome and nine in ten with a single request, asked
# for 2,400 pictures and pages within a minute, and the site was away for 40 seconds. Blocking addresses does not help
# against that. So:
#   1. Pictures and files that never change lie on this disk: asked for again, they cost the app nothing.
#   2. A picture that does need the app waits in a line of its own. People stand at the front; whoever shows no sign of a
#      person waits behind them, and when that part is full, gets a 429.
#   3. Robots that give their name (search engines, AI readers) are welcome. Only when they ask for very many pages at once
#      do they wait a moment.
# Nobody is shut out, and pages for people are never limited.
# The numbers come from the server itself (29 December 2026, two processors): a page costs the app about 25 ms of processor, a
# drawing 4, a freshly resized picture 40 to 450, on average 190. So robots can take up about a third of one processor each way.
#
#   U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/<sha>/scripts
#   curl -fsSLo v.sh $U/install-nginx-visitors-first.sh
#   sudo bash v.sh --dry-run     print every change as a diff; touch nothing
#   sudo bash v.sh               install (or update: re-running rewrites the two files, adds no second include)
#   sudo bash v.sh --fill        fetch every drawing once, one after the other (about five minutes), so that the next wave finds
#                                them all ready
#   sudo bash v.sh --undo        take out exactly what this script put in, and empty the store
#
# Files: /etc/nginx/conf.d/30-visitors-first.conf (http level: the store, who is who, the line), /etc/nginx/snippets/
# visitors-first.conf (the locations), and one `include snippets/visitors-first.conf;` line in each server block that proxies
# to the app. Every file is backed up under /opt/animaldex/shared/nginx-visitors-first-backup-<time>/ before it is edited.
# `nginx -t` must pass, and after the graceful reload the site must answer, or everything is put back.
# Tested by scripts/nginx-visitors-first-test.mjs (GitHub: .github/workflows/nginx-visitors-first.yml).
set -euo pipefail

NGINX_DIR=/etc/nginx
BACKUP_ROOT=/opt/animaldex/shared
STORE=/var/cache/nginx/visitors-first
LINE_PORT=3010
CONF="$NGINX_DIR/conf.d/30-visitors-first.conf"
SNIPPET="$NGINX_DIR/snippets/visitors-first.conf"
INCLUDE="include snippets/visitors-first.conf;"
APP_RE='proxy_pass[[:space:]]+http://animaldex_app'

mode=install
case "${1:-}" in
    "") ;;
    --dry-run) mode=dry ;;
    --fill) mode=fill ;;
    --undo) mode=undo ;;
    *) echo "usage: $0 [--dry-run | --fill | --undo]" >&2; exit 2 ;;
esac
[ "$(id -u)" = 0 ] || { echo "run it with sudo" >&2; exit 1; }
command -v nginx >/dev/null || { echo "nginx is not installed" >&2; exit 1; }

# Asked on the machine itself, past Cloudflare, as a browser on one of our pages.
fetch() { # fetch <path> <curl options>...
    curl -sk --max-time 20 --resolve animaldex.app:443:127.0.0.1 "${@:2}" \
        -A 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' \
        -e 'https://animaldex.app/animals' "https://animaldex.app$1"
}
ask() { # ask <path> -> "<status> <store>"
    fetch "$1" -o /dev/null -D - | tr -d '\r' | awk 'NR == 1 {s = $2} tolower($1) == "x-adx-store:" {c = $2} END {print s, c}' || true
}

if [ "$mode" = fill ]; then
    [ -e "$CONF" ] || { echo "not installed, so there is no store to fill" >&2; exit 1; }
    fetch /data/animals.json | { grep -oE '/img/species/[a-z0-9-]+\.webp' || true; } | sort -u | while IFS= read -r path; do
        ask "$path"
        sleep 0.05
    done | sort | uniq -c | sed 's/^ */drawings: /'
    exit 0
fi

conf_body() {
    cat <<'EOF'
# Real visitors first (scripts/install-nginx-visitors-first.sh; docs/ops/bot-traffic.md). http level.

# 1. The store: pictures and files that never change, on this disk.
proxy_cache_path /var/cache/nginx/visitors-first levels=1:2 keys_zone=vf_store:20m max_size=2g min_free=5g inactive=30d use_temp_path=off;
# Resized pictures are kept when they are made from our own drawings and page pictures. Never a person's profile picture.
map $arg_url $vf_not_ours {
    default 1;
    "~*^(%2F|/)images(%2F|/)" 0;
    "~*^https(%3A|:)(%2F|/)(%2F|/)[a-z0-9]+\.supabase\.co(%2F|/)storage(%2F|/)v1(%2F|/)object(%2F|/)public(%2F|/)animals(%2F|/)" 0;
}

# 2. Who is who.
map $http_user_agent $vf_named_robot {
    default 0;
    "" 1;
    # (A phone brand.)
    "~*cubot" 0;
    "~*(bot|crawl|spider|slurp|gpt|claude|anthropic|perplexity|openai|facebookexternal|meta-|preview|python|curl/|wget/|go-http|scrapy|axios|node-fetch|undici|headless|libwww|java/|httpclient)" 1;
}
# Whoever has opened a page of ours in a browser has a cookie; the wave came for one picture and had never opened one.
map $http_cookie $vf_has_cookie {
    default 1;
    "" 0;
}
map $http_user_agent $vf_our_app {
    default 0;
    "~*(animaldex|cfnetwork|okhttp)" 1;
}
# Which page of ours the picture stands on: 0 none, 1 the home page, 2 any other.
map $http_referer $vf_page {
    default 0;
    "~^https://animaldex\.app(/id)?/?([?#].*)?$" 1;
    "~^https://animaldex\.app/." 2;
}
# Empty: at the front, not counted. "back": the part shared by all who show no sign of a person. The home page shows people's
# photos (/api/...), but no species picture and nothing resized: the wave gave it as the page for all of those.
map "$vf_named_robot$vf_has_cookie$vf_our_app$vf_page$uri" $vf_place {
    default back;
    "~^0(1|.1|..2)" "";
    "~^0..1/api/" "";
}
# Robots that give their name, on pages and data. Their pictures wait in the line below. Fixed files cost nothing, and what
# other services send to /api, /auth and /live is never held up.
map "$vf_named_robot$uri" $vf_robot {
    default "";
    "~*\.(js|mjs|css|map|wasm|bin|glb|gltf|ktx2|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|mp3|m4a|ogg|wav|mp4|webm|webmanifest)$" "";
    # (A search engine that is refused robots.txt stays away altogether.)
    "~^1/robots\.txt$" "";
    "~^1/(?!api/|auth/|live/|_next/)" robot;
}
limit_req_zone $vf_robot zone=vf_robots:1m rate=12r/s;

# 3. The line: only what the store does not have comes here.
limit_req_zone $http_x_line_place zone=vf_back:1m rate=25r/s;
limit_conn_zone $http_x_line_place zone=vf_back_open:1m;
limit_req_zone $http_x_line_place zone=vf_back_resize:1m rate=2r/s;
limit_conn_zone $http_x_line_place zone=vf_back_resize_open:1m;
limit_conn_zone $server_port zone=vf_line_open:1m;
server {
    listen 127.0.0.1:3010;
    access_log off;
    limit_req_status 429;
    limit_conn_status 429;
    limit_req_log_level warn;
    limit_conn_log_level warn;
    error_page 429 = @later;
    proxy_http_version 1.1;
    proxy_set_header Host animaldex.app;
    proxy_set_header X-Line-Place "";
    # Everybody's pictures together never take more than 400 of the app's connections, so that pages always get through.
    location / {
        # From the back: 40 at once, then 25 a second, 460 may wait. At most 80 of them in the app at any time.
        limit_req zone=vf_back burst=500 delay=40;
        limit_conn vf_back_open 80;
        limit_conn vf_line_open 400;
        proxy_pass http://animaldex_app;
    }
    # Making a picture smaller is real work for the processor, so few of these from the back: 4 at once, then 2 a second.
    location = /_next/image {
        limit_req zone=vf_back_resize burst=60 delay=4;
        limit_conn vf_back_resize_open 12;
        limit_conn vf_line_open 400;
        proxy_pass http://animaldex_app;
    }
    location @later {
        add_header Retry-After 10 always;
        add_header Cache-Control "no-store" always;
        return 429;
    }
}
EOF
}

headers_body() {
    cat <<'EOF'
    proxy_http_version 1.1;
    proxy_set_header Host animaldex.app;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Host animaldex.app;
    proxy_set_header X-Forwarded-Proto https;
EOF
}

store_body() {
    cat <<'EOF'
    # Nothing personal can get into the store: the app never learns who asks.
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_cache vf_store;
    # Many ask for the same new picture at once: one of them fetches it. An old copy is better than none.
    proxy_cache_lock on;
    proxy_cache_lock_age 2s;
    proxy_cache_lock_timeout 5s;
    proxy_cache_use_stale error timeout updating http_429 http_500 http_502 http_503 http_504;
    proxy_cache_background_update on;
    add_header X-Adx-Store $upstream_cache_status always;
EOF
}

snippet_body() {
    cat <<'EOF'
# Real visitors first (scripts/install-nginx-visitors-first.sh; docs/ops/bot-traffic.md). Included in the site's server block.
# Robots that give their name: 20 pages at once, then 12 a second, 280 may wait. People are not counted.
limit_req zone=vf_robots burst=300 delay=20;
limit_req_status 429;
limit_req_log_level warn;
error_page 429 = @vf_later;
location @vf_later {
    add_header Retry-After 30 always;
    add_header Cache-Control "no-store" always;
    return 429;
}

# A species' drawing. The route reads no parameters, so there is one copy whatever the address carries. Only a found drawing
# is kept, never a 404: a release brings new names. After a week it is looked up again, behind the visitor's back.
location ^~ /img/species/ {
    proxy_pass http://127.0.0.1:3010;
    proxy_set_header X-Line-Place $vf_place;
    proxy_cache_key "species $uri";
    proxy_ignore_headers Cache-Control Expires Vary;
    proxy_cache_valid 200 7d;
EOF
    headers_body; store_body
    cat <<'EOF'
}
# A picture made smaller for a screen.
location = /_next/image {
    proxy_pass http://127.0.0.1:3010;
    proxy_set_header X-Line-Place $vf_place;
    proxy_cache_key "resized $request_uri";
    proxy_ignore_headers Cache-Control Expires;
    proxy_cache_valid 200 7d;
    proxy_cache_bypass $vf_not_ours;
    proxy_no_cache $vf_not_ours;
EOF
    headers_body; store_body
    cat <<'EOF'
}
# The pages' own programs. Their names change with their content, so whoever still has a page of the last release open finds
# its files here after the next one, too.
location ^~ /_next/static/ {
    proxy_pass http://animaldex_app;
    proxy_cache_key "file $uri";
    proxy_ignore_headers Cache-Control Expires;
    proxy_cache_valid 200 30d;
EOF
    headers_body; store_body
    cat <<'EOF'
}
# Break-in robots ask for files this site never had, up to a hundred a minute. The app's "Page not found" costs it as much as
# five to ten real pages, so they get their answer here. Never where an address carries a person's name (/u/..., and
# /api/og/profile/...): a name may start with a dot or end like a file.
location ~* "^(?!(/[a-z][a-z])?/(u|p)/|/api/)(.*/)?(\.(?!well-known(/|$))[^/]*|[^/]*\.(php[0-9]?|phtml|aspx?|jsp|cgi|env|sql|bak|old|ya?ml|ini|conf|log|py|rb|sh|pem|key|tar|tgz|toml|lock|properties|cfg|swp|sqlite|db))(/|$)" {
    return 404;
}
location ~* "^/(wp-[^/]*|wordpress|cgi-bin|phpmyadmin|pma|actuator|graphql|aws|_ignition|telescope|server-status|solr|console|manage|credentials|dockerfile|api/v1/credentials|(config|credentials|secrets|settings|appsettings|package|swagger|openapi)\.json)(/|$)" {
    return 404;
}
# People's photos: who may see one is decided each time, so they are never stored. They only stand in the line.
location ~ ^/api/(species-images|capture-images)/ {
    proxy_pass http://127.0.0.1:3010;
    proxy_set_header X-Line-Place $vf_place;
EOF
    headers_body
    echo "}"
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
                if (index(code, "snippets/visitors-first.conf")) has = 1
            } else print line
            o = gsub(/\{/, "{", code); c = gsub(/\}/, "}", code); depth += o - c
            if (inblock && depth == 0) { if (has) want = 0; flush(); inblock = 0 }
        }
        END { if (n) flush() }
    ' "$1"
}
drop_include() { # drop_include <file>  (prints the text without our line, and nothing else changed)
    awk '!/^[[:space:]]*include snippets\/visitors-first\.conf;[[:space:]]*$/' "$1"
}

# The site's files, through the links in sites-enabled.
mapfile -t sites < <(grep -RlsE "$APP_RE" "$NGINX_DIR/sites-enabled" 2>/dev/null | xargs -r -n1 readlink -f | sort -u)
if [ "${#sites[@]}" -eq 0 ]; then
    echo "found no nginx server block that proxies to the upstream animaldex_app (scripts/install-nginx-zero-downtime.sh); nothing changed" >&2
    exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
BACKUP_DIR=""
keep() { # keep <file>...  (a copy, or a note that it did not exist)
    BACKUP_DIR="$BACKUP_ROOT/nginx-visitors-first-backup-$(date -u +%Y%m%dT%H%M%SZ)"
    mkdir -p "$BACKUP_DIR"
    : > "$BACKUP_DIR/edited.list"
    : > "$BACKUP_DIR/created.list"
    local f
    for f in "$@"; do
        if [ -e "$f" ]; then
            cp -a "$f" "$BACKUP_DIR/$(echo "$f" | tr / _)"
            echo "$f" >> "$BACKUP_DIR/edited.list"
        else
            echo "$f" >> "$BACKUP_DIR/created.list"
        fi
    done
}
back_out() { # back_out <why>
    local f
    echo "$1; putting everything back from $BACKUP_DIR" >&2
    while IFS= read -r f; do cp -a "$BACKUP_DIR/$(echo "$f" | tr / _)" "$f"; echo "restored  : $f" >&2; done < "$BACKUP_DIR/edited.list"
    while IFS= read -r f; do rm -f "$f"; echo "removed   : $f" >&2; done < "$BACKUP_DIR/created.list"
    nginx -t && systemctl reload nginx
    exit 1
}

if [ "$mode" = undo ]; then
    changed=()
    for f in "${sites[@]}"; do
        drop_include "$f" > "$WORK/site"
        cmp -s "$f" "$WORK/site" || changed+=("$f")
    done
    [ "${#changed[@]}" -gt 0 ] || [ -e "$CONF" ] || [ -e "$SNIPPET" ] || { echo "not installed, nothing to undo"; exit 0; }
    keep "$CONF" "$SNIPPET" "${changed[@]}"
    for f in "${changed[@]}"; do
        drop_include "$f" > "$WORK/site"
        cat "$WORK/site" > "$f"
        echo "edited    : $f"
    done
    rm -f "$CONF" "$SNIPPET"
    nginx -t || back_out "nginx -t failed"
    systemctl reload nginx
    rm -rf "$STORE"
    echo "undone; pictures and robots go straight to the app again. Backup: $BACKUP_DIR"
    exit 0
fi

# The visitor's own address must be known, or the log would show a few Cloudflare machines instead of visitors.
nginx -T 2>/dev/null | grep -qE '^[[:space:]]*real_ip_header[[:space:]]+CF-Connecting-IP[[:space:]]*;' \
    || { echo "nginx does not restore the visitor's address from CF-Connecting-IP; nothing changed" >&2; exit 1; }
if [ ! -e "$CONF" ] && ss -Hltn "sport = :$LINE_PORT" | grep -q .; then
    echo "port $LINE_PORT is taken by something else; nothing changed" >&2
    exit 1
fi

conf_body > "$WORK/conf"
snippet_body > "$WORK/snippet"
changed=()
for f in "${sites[@]}"; do
    add_include "$f" > "$WORK/$(echo "$f" | tr / _)"
    cmp -s "$f" "$WORK/$(echo "$f" | tr / _)" || changed+=("$f")
done

if [ "$mode" = dry ]; then
    echo "== dry run: nothing is written"
    show() { # show <file> <new text>
        local old="$1"
        [ -e "$old" ] || old=/dev/null
        diff -u --label "$1" --label "$1 (new)" "$old" "$2" || true
    }
    show "$CONF" "$WORK/conf"
    show "$SNIPPET" "$WORK/snippet"
    for f in "${changed[@]}"; do show "$f" "$WORK/$(echo "$f" | tr / _)"; done
    [ "${#changed[@]}" -gt 0 ] || echo "(every server block already includes $SNIPPET)"
    exit 0
fi
if [ "${#changed[@]}" -eq 0 ] && cmp -s "$CONF" "$WORK/conf" && cmp -s "$SNIPPET" "$WORK/snippet"; then
    echo "already installed, nothing to change"
    exit 0
fi

keep "$CONF" "$SNIPPET" "${changed[@]}"
mkdir -p "$NGINX_DIR/snippets" "$NGINX_DIR/conf.d" "$(dirname "$STORE")"
install -m 644 "$WORK/conf" "$CONF"
install -m 644 "$WORK/snippet" "$SNIPPET"
for f in "${changed[@]}"; do
    cat "$WORK/$(echo "$f" | tr / _)" > "$f"
    echo "edited    : $f"
done
nginx -t || back_out "nginx -t failed"
systemctl reload nginx

sleep 1
for path in / /animals /llms.txt /api/season /img/species/lion.webp; do
    said="$(ask "$path")"
    echo "answers   : $path $said"
    case "$said" in 200*) ;; *) back_out "$path does not answer as it should" ;; esac
done
said="$(ask /img/species/lion.webp)"
[ "$said" = "200 HIT" ] || back_out "the store does not keep pictures ($said)"

echo "installed. Backup: $BACKUP_DIR. Back again: sudo bash $0 --undo"
