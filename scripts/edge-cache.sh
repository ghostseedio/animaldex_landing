#!/usr/bin/env bash
# Copies of the public pages at Cloudflare: switch them on, switch them off, throw them away.
#
#   scripts/edge-cache.sh on      two Cache Rules and Smart Tiered Cache
#   scripts/edge-cache.sh off     takes away exactly what `on` added
#   scripts/edge-cache.sh purge   throws away the stored pages (Cache-Tag: page), nothing else
#   scripts/edge-cache.sh rules   prints the two rules; asks Cloudflare nothing
#
# bash 3.2 is enough (what macOS has).
#
# CLOUDFLARE_API_TOKEN holds the key. `purge` needs Zone > Cache Purge; `on` and `off` need Zone > Cache Rules (Edit) and
# Zone > Zone Settings (Edit). The zone is looked up by name (Zone > Zone (Read)), or given in CLOUDFLARE_ZONE_ID.
# `on`, `off` and `rules` need jq and a checkout (they read src/data/edge-cache.json); `purge` needs curl alone, as the
# release script runs it on the server without a checkout. On the server the key may also stand in
# /opt/animaldex/shared/edge-cache.env (chmod 600; not app.env, which is handed to the app).
#
# What the rules do, and why there are two: the Free plan can put the whole query string into a stored copy's address, or
# none of it. So a request that carries a parameter a page reads keeps its full address (rule 1), and every other request
# leaves the query string out (rule 2): utm_*, gclid, fbclid and anything unknown share the page's one copy.
set -euo pipefail

API="${CLOUDFLARE_API_BASE:-https://api.cloudflare.com/client/v4}"
KEY_FILE="${EDGE_CACHE_KEY_FILE:-/opt/animaldex/shared/edge-cache.env}"
ZONE_NAME="animaldex.app"
PHASE="http_request_cache_settings"
REF_READ="animaldex_pages_with_parameters"
REF_PLAIN="animaldex_pages"

die() { echo "edge-cache: $*" >&2; exit 1; }

need_jq() { command -v jq >/dev/null || die "jq is needed for this command"; }

need_key() {
    if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] && [ -r "$KEY_FILE" ]; then
        CLOUDFLARE_API_TOKEN="$(sed -n 's/^CLOUDFLARE_API_TOKEN=//p' "$KEY_FILE" | head -1)"
        CLOUDFLARE_ZONE_ID="${CLOUDFLARE_ZONE_ID:-$(sed -n 's/^CLOUDFLARE_ZONE_ID=//p' "$KEY_FILE" | head -1)}"
    fi
    [ -n "${CLOUDFLARE_API_TOKEN:-}" ] || die "no CLOUDFLARE_API_TOKEN; nothing was changed"
}

# call METHOD PATH [JSON] -> body in $body, HTTP status in $status. The key goes in on stdin, so `ps` never shows it.
body="" status=""
call() {
    local out data=()
    [ $# -ge 3 ] && data=(--data "$3")
    out="$(printf 'header = "Authorization: Bearer %s"\n' "$CLOUDFLARE_API_TOKEN" \
        | curl -sS --max-time 30 --config - -X "$1" -H 'Content-Type: application/json' ${data[@]+"${data[@]}"} -w '\n%{http_code}' "$API$2")" \
        || die "$1 $2: no answer"
    status="${out##*$'\n'}"
    body="${out%$'\n'*}"
}
must() {
    call "$@"
    case "$status" in 2??) ;; *) die "$1 $2 -> HTTP $status: $body" ;; esac
}

find_zone() {
    if [ -z "${CLOUDFLARE_ZONE_ID:-}" ]; then
        must GET "/zones?name=$ZONE_NAME"
        # No jq here: `purge` runs on the server. The zone's own id is the first one in the answer.
        CLOUDFLARE_ZONE_ID="$(printf '%s' "$body" | grep -oE '"id": ?"[0-9a-f]{32}"' | head -1 | grep -oE '[0-9a-f]{32}' || true)"
        [ -n "$CLOUDFLARE_ZONE_ID" ] || die "this key does not see the zone $ZONE_NAME"
    fi
    ZONE="/zones/$CLOUDFLARE_ZONE_ID"
}

rules_json() {
    need_jq
    local list
    list="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/src/data/edge-cache.json"
    [ -r "$list" ] || die "src/data/edge-cache.json is missing: run this from a checkout"
    jq --arg read "$REF_READ" --arg plain "$REF_PLAIN" '
        def q: "\"" + . + "\"";
        ([.neverStored[] | "/" + ., "/id/" + .]) as $never
        | ([
            "http.host eq " + (.host | q),
            "http.request.method eq \"GET\"",
            "not http.cookie contains \"auth-token\"",
            "not any(http.request.headers[\"rsc\"][*] ne \"\")",
            # Without rsc these two get an empty or half page with status 200 where Next holds no copy of its own.
            "not any(http.request.headers[\"next-router-prefetch\"][*] ne \"\")",
            "not any(http.request.headers[\"x-middleware-prefetch\"][*] ne \"\")",
            # An AI assistant that asks for Markdown gets the plain-text copy at the same address (src/middleware.ts).
            "not any(http.request.headers[\"accept\"][*] contains \"text/markdown\")",
            "not http.request.uri.path contains \".\"",
            "not starts_with(http.request.uri.path, \"/_next/\")",
            "not http.request.uri.path in {" + ($never | map(q) | join(" ")) + "}"
          ] + ($never | map("not starts_with(http.request.uri.path, " + (. + "/" | q) + ")"))
          | join(" and ")) as $page
        | ((.pageParams + ["_rsc"]) | map("http.request.uri.query contains " + (. + "=" | q)) | join(" or ")) as $reads
        | {
            cache: true,
            # Stored only as long as the page itself says; a page that says nothing is not stored.
            edge_ttl: {
                mode: "bypass_by_default",
                # Only a page itself is stored: no redirect (it carries the query of the request it answered), no 404, no
                # error. 304 stays out of the ranges: it renews a stored page.
                status_code_ttl: [
                    {status_code_range: {from: 300, to: 303}, value: -1},
                    {status_code_range: {from: 305, to: 599}, value: -1}
                ]
            },
            # Without this the zone would tell browsers to keep a stored page for hours, where no purge reaches it.
            browser_ttl: {mode: "respect_origin"}
          } as $store
        | [
            {
                ref: $read,
                description: "Public pages, asked for with a parameter a page reads: one copy per address (scripts/edge-cache.sh)",
                expression: ("(" + $page + " and (" + $reads + "))"),
                action: "set_cache_settings",
                action_parameters: $store,
                enabled: true
            },
            {
                ref: $plain,
                description: "Public pages: one copy, whatever campaign parameters the address carries (scripts/edge-cache.sh)",
                expression: ("(" + $page + " and not (" + $reads + "))"),
                action: "set_cache_settings",
                action_parameters: ($store + {cache_key: {custom_key: {query_string: {exclude: {all: true}}}}}),
                enabled: true
            }
          ]' "$list"
}

# The zone's cache ruleset, or an empty answer when it has none yet.
ruleset_id="" our_rules=""
read_ruleset() {
    call GET "$ZONE/rulesets/phases/$PHASE/entrypoint"
    case "$status" in
        2??)
            ruleset_id="$(jq -r '.result.id' <<< "$body")"
            our_rules="$(jq -r --arg a "$REF_READ" --arg b "$REF_PLAIN" '.result.rules // [] | .[] | select(.ref == $a or .ref == $b) | .ref + " " + .id' <<< "$body")"
            ;;
        404) ruleset_id="" our_rules="" ;;
        *) die "reading the cache rules -> HTTP $status: $body" ;;
    esac
}

# Smart Tiered Cache is two switches. `on` turns on only the ones that are off, and writes which into the second rule's
# description, so `off` knows what was there before.
TIERS=("argo/tiered_caching" "cache/tiered_cache_smart_topology_enable")
tier_value() {
    call GET "$ZONE/$1"
    case "$status" in
        2??) jq -r '.result.value' <<< "$body" ;;
        404) echo off ;;
        *) die "reading $1 -> HTTP $status: $body" ;;
    esac
}

cmd_on() {
    need_jq; need_key; find_zone
    local rules turned="" tier value rule ref id count
    rules="$(rules_json)"
    read_ruleset
    # What an earlier `on` switched on stays written down.
    if [ -n "$our_rules" ]; then
        turned="$(jq -r --arg b "$REF_PLAIN" '.result.rules[] | select(.ref == $b) | .description | capture("\\[switched on: (?<t>[^]]*)\\]").t // ""' <<< "$body")"
    fi
    for tier in "${TIERS[@]}"; do
        value="$(tier_value "$tier")"
        if [ "$value" != "on" ]; then
            must PATCH "$ZONE/$tier" '{"value":"on"}'
            turned="${turned:+$turned }$tier"
        fi
        echo "$tier: on (was $value)"
    done
    rules="$(jq --arg b "$REF_PLAIN" --arg t "$turned" 'map(if .ref == $b and $t != "" then .description += " [switched on: " + $t + "]" else . end)' <<< "$rules")"
    if [ -z "$ruleset_id" ]; then
        must POST "$ZONE/rulesets" "$(jq --arg p "$PHASE" '{name: "Cache rules", kind: "zone", phase: $p, rules: .}' <<< "$rules")"
        echo "cache rules: 2 added"
    else
        # Each rule is added or changed on its own: the zone's other rules are never sent, so never lost.
        count="$(jq length <<< "$rules")"
        for ((i = 0; i < count; i++)); do
            rule="$(jq -c ".[$i]" <<< "$rules")"
            ref="$(jq -r .ref <<< "$rule")"
            id="$(awk -v r="$ref" '$1 == r {print $2}' <<< "$our_rules")"
            if [ -n "$id" ]; then
                must PATCH "$ZONE/rulesets/$ruleset_id/rules/$id" "$rule"
                echo "cache rule $ref: updated"
            else
                must POST "$ZONE/rulesets/$ruleset_id/rules" "$rule"
                echo "cache rule $ref: added"
            fi
        done
    fi
    echo "On. Check it: scripts/measure.sh"
}

cmd_off() {
    need_jq; need_key; find_zone
    read_ruleset
    [ -n "$our_rules" ] || { echo "Nothing of ours is switched on; nothing was changed."; return 0; }
    local turned tier ref id
    turned="$(jq -r --arg b "$REF_PLAIN" '.result.rules[] | select(.ref == $b) | .description | capture("\\[switched on: (?<t>[^]]*)\\]").t // ""' <<< "$body")"
    # The switches first: the note about them lives in the rule, so a stop halfway can be run again.
    for tier in $turned; do
        must PATCH "$ZONE/$tier" '{"value":"off"}'
        echo "$tier: off again"
    done
    while read -r ref id; do
        must DELETE "$ZONE/rulesets/$ruleset_id/rules/$id"
        echo "cache rule $ref: removed"
    done <<< "$our_rules"
    must POST "$ZONE/purge_cache" '{"tags":["page"]}'
    echo "Off, and the stored pages are gone."
}

cmd_purge() {
    need_key; find_zone
    must POST "$ZONE/purge_cache" '{"tags":["page"]}'
    echo "edge-cache: stored pages thrown away"
}

case "${1:-}" in
    on) cmd_on ;;
    off) cmd_off ;;
    purge) cmd_purge ;;
    rules) rules_json ;;
    *) die "usage: edge-cache.sh on | off | purge | rules" ;;
esac
