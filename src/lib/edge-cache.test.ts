import assert from "node:assert/strict";
import {spawn, spawnSync} from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import {createRequire} from "node:module";
import path from "node:path";
import test from "node:test";
import {edgeCacheRules, FakeEdgeCache, type Origin} from "@/lib/edge-cache-fake";
import edgeCache from "@/data/edge-cache.json";

/**
 * Stored copies of the public pages at Cloudflare (scripts/edge-cache.sh). These tests run the rules the script really
 * sends against a small fake cache that ignores Vary, as Cloudflare does. The same cache in front of a real build of the
 * site: scripts/edge-cache-check.ts.
 */

const root = process.cwd();
const require = createRequire(path.join(root, "next.config.js"));
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const SITE = "https://animaldex.app";
const SIGNED_IN = {cookie: "theme=dark; sb-abc-auth-token.0=base64-x"};

/** Answers like Next: HTML or an RSC payload at one address, told apart by a header and by Vary alone. */
function origin() {
    const asked: string[] = [];
    const answer: Origin = async ({url, headers}) => {
        asked.push(url);
        const {pathname, search, searchParams} = new URL(url);
        const vary = "RSC, Next-Router-State-Tree, Next-Router-Prefetch";
        const page: Record<string, string> = {"cache-control": "s-maxage=86400, stale-while-revalidate", "cache-tag": "page", vary};
        if (headers.cookie?.includes("auth-token")) return {status: 200, headers: page, body: "html for one person"};
        if (pathname === "/old") return {status: 308, headers: {...page, location: `/new${search}`}, body: ""};
        if (pathname === "/gone") return {status: 404, headers: page, body: "404"};
        if (pathname === "/broken") return {status: 500, headers: page, body: "500"};
        if (pathname === "/silent") return {status: 200, headers: {}, body: "no cache-control"};
        if (pathname === "/private") return {status: 200, headers: {"cache-control": "private, no-store"}, body: "mine"};
        if (headers.rsc) return {status: 200, headers: {...page, "content-type": "text/x-component"}, body: `rsc ${pathname}`};
        if (headers.accept?.includes("text/markdown")) return {status: 200, headers: {...page, "content-type": "text/markdown"}, body: `markdown ${pathname}`};
        return {status: 200, headers: {...page, "content-type": "text/html"}, body: `html ${pathname} ${searchParams.get("lang") ?? "en"}`};
    };
    return {asked, answer};
}

test("HTML and the RSC payload are never mixed, whichever is asked for first", async () => {
    for (const order of [["html", "rsc"], ["rsc", "html"]]) {
        const cache = new FakeEdgeCache(origin().answer);
        for (const kind of [...order, ...order]) {
            const headers: Record<string, string> = kind === "rsc" ? {RSC: "1", "Next-Router-Prefetch": "1"} : {};
            const answer = await cache.fetch({url: `${SITE}/animals/lion`, headers});
            assert.equal(answer.body.split(" ")[0], kind);
            if (kind === "rsc") assert.equal(answer.edge, "DYNAMIC");
        }
        assert.equal(cache.size, 1);
    }
});

test("a request for Markdown never gets a stored web page, and its answer is never stored for visitors", async () => {
    for (const order of [["html", "markdown"], ["markdown", "html"]]) {
        const cache = new FakeEdgeCache(origin().answer);
        for (const kind of [...order, ...order]) {
            const headers: Record<string, string> = kind === "markdown" ? {Accept: "text/markdown, text/html;q=0.9, */*;q=0.1"} : {Accept: "text/html"};
            const answer = await cache.fetch({url: `${SITE}/locations/bali`, headers});
            assert.equal(answer.body.split(" ")[0], kind);
            if (kind === "markdown") assert.equal(answer.edge, "DYNAMIC");
        }
        assert.equal(cache.size, 1);
    }
});

test("a signed-in visitor never gets a stored page, and theirs is never stored", async () => {
    const cache = new FakeEdgeCache(origin().answer);
    await cache.fetch({url: `${SITE}/animals`});
    const mine = await cache.fetch({url: `${SITE}/animals`, headers: SIGNED_IN});
    assert.equal(mine.edge, "DYNAMIC");
    assert.equal(mine.body, "html for one person");
    assert.match((await cache.fetch({url: `${SITE}/animals`})).body, /^html \/animals/);
});

test("only a page itself is stored: no redirect, no 404, no error, nothing silent or private", async () => {
    const cache = new FakeEdgeCache(origin().answer);
    for (const [page, status] of [["/old", 308], ["/gone", 404], ["/broken", 500], ["/silent", 200], ["/private", 200]] as const) {
        for (let i = 0; i < 2; i++) {
            const answer = await cache.fetch({url: SITE + page});
            assert.equal(answer.status, status);
            assert.equal(answer.edge, "BYPASS", page);
        }
    }
    // A redirect keeps the campaign of the visitor who asked, never the one before.
    assert.equal((await cache.fetch({url: `${SITE}/old?utm_source=a`})).headers.location, "/new?utm_source=a");
    assert.equal((await cache.fetch({url: `${SITE}/old?utm_source=b`})).headers.location, "/new?utm_source=b");
    assert.equal(cache.size, 0);
});

test("campaign parameters share one copy; a parameter a page reads makes its own", async () => {
    const {asked, answer} = origin();
    const cache = new FakeEdgeCache(answer);
    const campaigns = ["", "?utm_source=x&utm_medium=social&utm_campaign=list-fastest&utm_content=page%3D2&utm_term=t&utm_id=1", "?gclid=1", "?fbclid=2", "?ttclid=3", "?msclkid=4", "?gbraid=5&wbraid=6", "?ref=someone"];
    for (const query of campaigns) await cache.fetch({url: `${SITE}/tier-list${query}`});
    assert.equal(asked.length, 1);
    for (const param of [...edgeCache.pageParams, "_rsc"]) {
        const before = asked.length;
        await cache.fetch({url: `${SITE}/tier-list?utm_source=x&${param}=1`});
        await cache.fetch({url: `${SITE}/tier-list?utm_source=x&${param}=2`});
        assert.equal(asked.length, before + 2, param);
    }
    assert.match((await cache.fetch({url: `${SITE}/tier-list?lang=es`})).body, / es$/);
    assert.match((await cache.fetch({url: `${SITE}/tier-list`})).body, / en$/);
});

test("purge throws away every stored page, and a stored page runs out by itself", async () => {
    const {asked, answer} = origin();
    const cache = new FakeEdgeCache(answer);
    await cache.fetch({url: `${SITE}/animals`});
    cache.now = 86_401;
    assert.equal((await cache.fetch({url: `${SITE}/animals`})).edge, "MISS");
    cache.purgeTag("page");
    assert.equal(cache.size, 0);
    assert.equal(asked.length, 2);
});

test("GET only, our own host only, and the rules stay inside Cloudflare's limits", () => {
    const rules = edgeCacheRules();
    const cache = new FakeEdgeCache(origin().answer, rules);
    assert.equal(cache.ruleFor({url: `${SITE}/animals`, method: "POST"}), null);
    assert.equal(cache.ruleFor({url: `${SITE}/animals`, method: "HEAD"}), null);
    for (const name of ["RSC", "Next-Router-Prefetch", "X-Middleware-Prefetch"]) assert.equal(cache.ruleFor({url: `${SITE}/animals`, headers: {[name]: "1"}}), null, name);
    assert.equal(cache.ruleFor({url: "https://other.animaldex.app/animals"}), null);
    assert.equal(rules.length, 2);
    for (const rule of rules) {
        assert.ok(rule.expression.length <= 4096, `${rule.ref}: ${rule.expression.length} characters`);
        assert.equal(rule.action_parameters.edge_ttl.mode, "bypass_by_default");
        // Otherwise the zone's own browser time (hours) would reach people, where no purge does.
        assert.equal(rule.action_parameters.browser_ttl.mode, "respect_origin");
    }
});

test("Cache-Tag is on every page the rules may store and on nothing else", async () => {
    const config = require(path.join(root, "next.config.js"));
    const {pathToRegexp} = require("next/dist/compiled/path-to-regexp");
    const rules: Array<{source: string; headers: Array<{key: string; value: string}>}> = await config.headers();
    const tagged = rules.filter((rule) => rule.headers.some((header) => header.key === "Cache-Tag"));
    assert.equal(tagged.length, 1);
    assert.deepEqual(tagged[0].headers, [{key: "Cache-Tag", value: "page"}]);
    const source: RegExp = pathToRegexp(tagged[0].source, [], {strict: true, sensitive: false, delimiter: "/"});
    const cache = new FakeEdgeCache(origin().answer);
    const both = (page: string) => [source.test(page), cache.ruleFor({url: SITE + page}) !== null];

    for (const page of ["/", "/id", "/animals", "/animals/lion", "/id/animals", "/blog/axolotl-symbolism", "/tier-list/page/2", "/talk/lion", "/app-review", "/use-cases", "/pokemon-animals", "/arkansas", "/legal/terms", "/videos/ark-moment/x"]) {
        assert.deepEqual(both(page), [true, true], page);
    }
    const never = ["/account", "/app", "/app/capture", "/auth/callback", "/api/og/species/x", "/u/someone", "/u/someone/ark", "/ark", "/ark/tv", "/p/abc", "/shop", "/shop/abc", "/admin", "/checkout", "/get/x", "/compare/a-vs-b", "/animals/search", "/videos/card-video/x"];
    for (const page of [...never, ...never.map((p) => `/id${p}`), "/sitemap.xml", "/blog/feed.xml", "/_next/static/a", "/images/logo.webp"]) {
        assert.deepEqual(both(page), [false, false], page);
    }
});

test("every parameter a public page reads is in the list, so none is ever left out of the address", () => {
    const skip = new Set(["ark", "account", "u", "checkout", "dev", "compare", "p"]);
    const files: string[] = [];
    const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!skip.has(entry.name) && entry.name !== "(authenticated)") walk(full);
            } else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")) files.push(full);
        }
    };
    walk(path.join(root, "src/app/[locale]"));
    files.push(path.join(root, "src/lib/talk-landing.ts"), path.join(root, "src/components/ark/ark-food-chain-explorer.tsx"));
    const found = new Set<string>();
    for (const file of files) {
        const code = fs.readFileSync(file, "utf8");
        if (!/searchParams|useSearchParams|URLSearchParams/i.test(code)) continue;
        for (const m of code.matchAll(/\b(?:params|searchParams|search|query)\??\.(?:get|has|getAll)\("([\w-]+)"\)/g)) found.add(m[1]);
        // A page's own `searchParams` prop, read on the server.
        for (const m of code.matchAll(/\bsearchParams\??\.(?!get\b|has\b|getAll\b|set\b|delete\b|append\b|toString\b|entries\b|forEach\b)(\w+)/g)) found.add(m[1]);
    }
    // The redirects that read the query (next.config.js) and the sign-in code on the site root (middleware).
    for (const m of read("next.config.js").matchAll(/type: "query", key: "(\w+)"/g)) if (m[1] !== "v") found.add(m[1]);
    for (const m of read("src/middleware.ts").matchAll(/\bparams\.get\("(\w+)"\)/g)) found.add(m[1]);
    assert.ok(found.size > 15, [...found].join(", "));
    assert.deepEqual([...found].filter((name) => !edgeCache.pageParams.includes(name) && !name.startsWith("utm_")), []);
});

/** A pretend Cloudflare API that keeps a zone's rules and switches. EDGE_CACHE_TEST_BASH runs the script in another bash. */
async function withApi(run: (api: {zone: Zone; call: (command: string, env?: Record<string, string>) => Promise<{code: number | null; out: string}>}) => Promise<void>, zone: Zone) {
    const server = http.createServer((request, response) => {
        let text = "";
        request.on("data", (chunk) => { text += chunk; });
        request.on("end", () => {
            const send = (status: number, result: unknown) => {
                response.writeHead(status, {"content-type": "application/json"});
                response.end(JSON.stringify({success: status < 300, result}));
            };
            const url = new URL(request.url ?? "/", "http://x");
            const route = `${request.method} ${url.pathname.replace(`/zones/${ZONE_ID}`, "")}`;
            const json = text ? JSON.parse(text) : null;
            zone.log.push(route);
            if (request.headers.authorization !== "Bearer test-key") return send(403, null);
            if (route === "GET /zones") return send(200, [{id: ZONE_ID, name: url.searchParams.get("name")}]);
            if (route === "GET /rulesets/phases/http_request_cache_settings/entrypoint") return zone.rules ? send(200, {id: "set", rules: zone.rules}) : send(404, null);
            if (route === "POST /rulesets") { zone.rules = json.rules.map((rule: object, i: number) => ({...rule, id: `new${i}`})); return send(200, {id: "set"}); }
            if (route === "POST /rulesets/set/rules") { zone.rules!.push({...json, id: `added${zone.rules!.length}`}); return send(200, {}); }
            const one = /^(PATCH|DELETE) \/rulesets\/set\/rules\/(\w+)$/.exec(route);
            if (one) {
                const at = zone.rules!.findIndex((rule) => rule.id === one[2]);
                assert.ok(at >= 0);
                if (one[1] === "DELETE") zone.rules!.splice(at, 1);
                else zone.rules![at] = {...json, id: one[2]};
                return send(200, {});
            }
            const tier = /^(GET|PATCH) \/((?:argo|cache)\/\w+)$/.exec(route);
            if (tier) {
                if (tier[1] === "PATCH") zone.switches[tier[2]] = json.value;
                return send(200, {value: zone.switches[tier[2]]});
            }
            if (route === "POST /purge_cache") { zone.purges.push(json); return send(200, {}); }
            return send(400, `unexpected ${route}`);
        });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const {port} = server.address() as {port: number};
    try {
        await run({zone, call: (command, env = {}) => new Promise((done) => {
            const child = spawn(process.env.EDGE_CACHE_TEST_BASH ?? "bash", ["scripts/edge-cache.sh", command], {
                cwd: root,
                env: {PATH: process.env.PATH, HOME: process.env.HOME, NO_PROXY: "*", EDGE_CACHE_KEY_FILE: "/nowhere", CLOUDFLARE_API_BASE: `http://127.0.0.1:${port}`, CLOUDFLARE_API_TOKEN: "test-key", ...env} as unknown as NodeJS.ProcessEnv
            });
            let out = "";
            child.stdout.on("data", (chunk) => { out += chunk; });
            child.stderr.on("data", (chunk) => { out += chunk; });
            child.on("close", (code) => done({code, out}));
        })});
    } finally {
        server.close();
    }
}
const ZONE_ID = "0123456789abcdef0123456789abcdef";
type Zone = {rules: Array<{id: string; ref?: string; [key: string]: unknown}> | null; switches: Record<string, string>; purges: unknown[]; log: string[]};
const theirs = {id: "theirs", ref: "theirs", description: "someone else's rule", action: "set_cache_settings"};
const TIER = "argo/tiered_caching";
const SMART = "cache/tiered_cache_smart_topology_enable";

test("off takes away exactly what on added, also after on ran twice", async () => {
    for (const before of [{[TIER]: "off", [SMART]: "off"}, {[TIER]: "on", [SMART]: "off"}, {[TIER]: "on", [SMART]: "on"}]) {
        await withApi(async ({zone, call}) => {
            for (let i = 0; i < 2; i++) {
                const on = await call("on");
                assert.equal(on.code, 0, on.out);
            }
            assert.deepEqual(zone.rules!.map((rule) => rule.ref), ["theirs", "animaldex_pages_with_parameters", "animaldex_pages"]);
            assert.deepEqual(zone.switches, {[TIER]: "on", [SMART]: "on"});
            const off = await call("off");
            assert.equal(off.code, 0, off.out);
            assert.deepEqual(zone.rules, [theirs]);
            assert.deepEqual(zone.switches, before);
            assert.deepEqual(zone.purges, [{tags: ["page"]}]);
        }, {rules: [theirs], switches: {...before}, purges: [], log: []});
    }
});

test("on works in a zone without cache rules, and off there changes nothing twice", async () => {
    await withApi(async ({zone, call}) => {
        assert.equal((await call("off")).code, 0);
        assert.deepEqual(zone.log.filter((line) => !line.startsWith("GET ")), []);
        assert.equal((await call("on")).code, 0);
        assert.equal(zone.rules!.length, 2);
    }, {rules: null, switches: {[TIER]: "off", [SMART]: "off"}, purges: [], log: []});
});

test("purge sends the tag alone; without a key, or with a refused one, the script says so and fails", async () => {
    await withApi(async ({zone, call}) => {
        assert.equal((await call("purge")).code, 0);
        assert.deepEqual(zone.purges, [{tags: ["page"]}]);
        const none = await call("purge", {CLOUDFLARE_API_TOKEN: ""});
        assert.notEqual(none.code, 0);
        assert.match(none.out, /no CLOUDFLARE_API_TOKEN/);
        const refused = await call("purge", {CLOUDFLARE_API_TOKEN: "wrong", CLOUDFLARE_ZONE_ID: ZONE_ID});
        assert.notEqual(refused.code, 0);
        assert.match(refused.out, /HTTP 403/);
        assert.equal(zone.purges.length, 1);
    }, {rules: null, switches: {}, purges: [], log: []});
});

test("the release script purges after the new version answers, never fails on it, and no key or zone number is in the repository", () => {
    const deploy = read("scripts/deploy-selfhost.sh");
    const purge = deploy.lastIndexOf("scripts/edge-cache.sh | bash -s -- purge || echo");
    assert.ok(purge > deploy.lastIndexOf('docker rm -f "$CONTAINER" >/dev/null\nrun_prod "$NEW_IMAGE"'), "after the old container is gone");
    assert.ok(purge < deploy.indexOf("== warming ${CONTAINER} on :3001"), "before the last copy warms up, which takes a minute");
    for (const file of ["scripts/edge-cache.sh", "scripts/measure.sh", "src/data/edge-cache.json", "scripts/deploy-selfhost.sh"]) {
        assert.doesNotMatch(read(file), /\b[0-9a-f]{32}\b/, file);
    }
    for (const file of ["scripts/edge-cache.sh", "scripts/measure.sh", "scripts/deploy-selfhost.sh"]) {
        assert.equal(spawnSync("bash", ["-n", file], {cwd: root}).status, 0, file);
    }
    // macOS has bash 3.2, where an empty array under `set -u` is an error and newer spellings are unknown.
    for (const file of ["scripts/edge-cache.sh", "scripts/measure.sh"]) {
        const code = read(file).split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");
        assert.doesNotMatch(code, /\b(?:mapfile|readarray|coproc)\b|\b(?:declare|local|typeset) -[a-zA-Z]*[Ang]|\$\{\w+(?:,|\^|@[A-Za-z])|&>>|\|&/, file);
    }
    assert.match(read("scripts/edge-cache.sh"), /\$\{data\[@\]\+"\$\{data\[@\]\}"\}/);
});
