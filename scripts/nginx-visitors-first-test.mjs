#!/usr/bin/env node
// Tries scripts/install-nginx-visitors-first.sh with the server's own nginx (Ubuntu 24.04: 1.24.0) and settings, and a
// stand-in for the app. It installs over /etc/nginx, so it only runs on a throw-away machine:
//   .github/workflows/nginx-visitors-first.yml, or: sudo node scripts/nginx-visitors-first-test.mjs
import {execFileSync, spawn, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import {fileURLToPath} from "node:url";
import zlib from "node:zlib";

const SELF = fileURLToPath(import.meta.url);
const INSTALLER = path.join(path.dirname(SELF), "install-nginx-visitors-first.sh");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

if (process.argv[2] === "app") standIn();
else await main();

// ---------------------------------------------------------------------------------------------------------------- the stand-in
// Like the real app: one thread that does everything, two processors that make pictures smaller, and storage far away. What
// things cost was measured on the server: a page 25 ms, a drawing 4 ms, a freshly resized picture 190 ms.
function standIn() {
    const seen = [];
    const open = {}, most = {};
    const added = new Set(), gone = new Set(), broken = new Set();
    let threadFree = 0;
    const helpers = [0, 0];
    const until = (t) => sleep(Math.max(0, t - performance.now()));
    const thread = (ms) => until((threadFree = Math.max(performance.now(), threadFree) + ms));
    const helper = (ms) => {
        const i = helpers.indexOf(Math.min(...helpers));
        return until((helpers[i] = Math.max(performance.now(), helpers[i]) + ms));
    };
    const script = Buffer.from("/* a program of the page */\n".repeat(400));

    const app = http.createServer(async (req, res) => {
        const url = new URL(req.url, "http://app");
        const p = url.pathname;
        const kind = p.startsWith("/img/species/") ? "drawing"
            : p === "/_next/image" ? "resized"
            : /^\/api\/(species|capture)-images\//.test(p) ? "photo"
            : p.startsWith("/_next/static/") ? "file"
            : p.startsWith("/api/") ? "api" : "page";
        seen.push({kind, url: req.url, method: req.method, headers: req.headers});
        open[kind] = (open[kind] ?? 0) + 1;
        most[kind] = Math.max(most[kind] ?? 0, open[kind]);
        const answer = (status, headers, body) => {
            open[kind] -= 1;
            res.writeHead(status, headers);
            res.end(body);
        };
        if (broken.has(p)) return answer(500, {"Content-Type": "text/html"}, "broken");
        if (kind === "drawing") {
            await thread(2);
            await sleep(200);
            await thread(2);
            const slug = p.slice("/img/species/".length, -".webp".length);
            if (slug.startsWith("missing-") && !added.has(slug)) return answer(404, {"Cache-Control": "public, max-age=3600"}, "");
            return answer(200, {
                "Content-Type": "image/webp",
                "Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=2592000",
                Vary: "RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Url"
            }, Buffer.alloc(20_000, slug));
        }
        if (kind === "resized") {
            await thread(4);
            await sleep(50);
            await helper(190);
            return answer(200, {
                "Content-Type": (req.headers.accept ?? "").includes("image/webp") ? "image/webp" : "image/jpeg",
                "Cache-Control": "public, max-age=2592000, must-revalidate", Vary: "Accept"
            }, Buffer.alloc(15_000, "r"));
        }
        if (kind === "photo") {
            await thread(10);
            await sleep(150);
            return answer(307, {Location: "https://storage.example/signed", "Cache-Control": "private, max-age=300"}, "");
        }
        if (kind === "file") {
            await thread(1);
            if (gone.has(p)) return answer(404, {"Content-Type": "text/html"}, "not in this release");
            const zip = (req.headers["accept-encoding"] ?? "").includes("gzip");
            return answer(200, {
                "Content-Type": "application/javascript", "Cache-Control": "public, max-age=31536000, immutable", Vary: "Accept-Encoding",
                ...(zip ? {"Content-Encoding": "gzip"} : {})
            }, zip ? zlib.gzipSync(script) : script);
        }
        await thread(kind === "page" ? 25 : 2);
        if (p === "/data/animals.json") {
            return answer(200, {"Content-Type": "application/json"}, JSON.stringify(["owl", "fox", "owl", "missing-two"].map((slug) => ({slug, image: `https://animaldex.app/img/species/${slug}.webp`}))));
        }
        return answer(200, {"Content-Type": kind === "page" ? "text/html" : "application/json"}, kind === "page" ? "<html>page</html>" : "{}");
    });
    app.listen(3001, "127.0.0.1");

    // The Ark's live server: a socket that opens, and its health.
    const live = http.createServer((req, res) => res.end(req.url === "/health" ? "ok" : "?"));
    live.on("upgrade", (_req, socket) => socket.end("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"));
    live.listen(8787, "127.0.0.1");

    http.createServer((req, res) => {
        const url = new URL(req.url, "http://control");
        const what = url.pathname.slice(1), value = url.searchParams.get("v");
        if (what === "seen") return res.end(JSON.stringify({seen, most}));
        if (what === "reset") { seen.length = 0; for (const k in most) delete most[k]; }
        if (what === "add") added.add(value);
        if (what === "gone") gone.add(value);
        if (what === "break") broken.add(value);
        if (what === "mend") broken.delete(value);
        if (what === "stop") { app.close(); app.closeAllConnections(); }
        if (what === "start") app.listen(3001, "127.0.0.1");
        return res.end("{}");
    }).listen(3900, "127.0.0.1", () => process.send?.("ready"));
}

// ------------------------------------------------------------------------------------------------------------------- the test
async function main() {
    if (process.getuid?.() !== 0) throw new Error("run it as root, on a throw-away machine");
    if (fs.existsSync("/etc/nginx/sites-available/animaldex") || fs.existsSync("/opt/animaldex")) {
        throw new Error("this looks like the real server; the test overwrites /etc/nginx and is not run here");
    }

    const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
    const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
    const GOOGLE = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
    const CLAUDE = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)";
    const HOME = "https://animaldex.app/", PAGE = "https://animaldex.app/animals/lion";
    const COOKIE = "_ga=GA1.1.1.1; adx_ft=x";
    const BLOG = (n, w = 640) => `/_next/image?url=%2Fimages%2Fblog%2Fpicture-${n}.webp&w=${w}&q=75`;
    const BUCKET = "https%3A%2F%2Fabcdefgh.supabase.co%2Fstorage%2Fv1%2Fobject%2F";

    let failed = 0, passed = 0;
    const check = (name, ok, detail = "") => {
        if (ok) passed += 1; else failed += 1;
        console.log(`${ok ? "  ok  " : "FAILED"}  ${name}${detail !== "" ? `  (${detail})` : ""}`);
    };
    const title = (text) => console.log(`\n== ${text}`);
    const run = (cmd, args) => spawnSync(cmd, args, {encoding: "utf8"});
    const installer = (...args) => {
        const r = run("bash", [INSTALLER, ...args]);
        return {code: r.status, text: `${r.stdout}${r.stderr}`};
    };
    const tree = () => {
        const hash = createHash("sha256");
        for (const f of fs.readdirSync("/etc/nginx", {recursive: true}).sort()) {
            const full = path.join("/etc/nginx", f);
            const stat = fs.lstatSync(full);
            hash.update(`${f} ${stat.mode} `);
            if (stat.isFile()) hash.update(fs.readFileSync(full));
        }
        return hash.digest("hex");
    };
    const control = async (what, v = "") => (await fetch(`http://127.0.0.1:3900/${what}?v=${encodeURIComponent(v)}`)).json();
    const ask = (p, {ua = SAFARI, referer, cookie, headers = {}, method = "GET", signal} = {}) => new Promise((done) => {
        const start = performance.now();
        const req = https.request({
            host: "127.0.0.1", port: 443, servername: "animaldex.app", rejectUnauthorized: false, agent: false, path: p, method, signal,
            headers: {
                Host: "animaldex.app", "User-Agent": ua, Accept: "image/avif,image/webp,*/*;q=0.8", "CF-Connecting-IP": "203.0.113.7",
                ...(referer ? {Referer: referer} : {}), ...(cookie ? {Cookie: cookie} : {}), ...headers
            }
        }, (res) => {
            const parts = [];
            res.on("data", (d) => parts.push(d));
            res.on("end", () => done({
                status: res.statusCode, headers: res.headers, body: Buffer.concat(parts), ms: performance.now() - start,
                store: res.headers["x-adx-store"] ?? ""
            }));
        });
        req.on("error", (e) => done({status: 0, headers: {}, body: Buffer.alloc(0), ms: performance.now() - start, store: "", error: e.code}));
        req.end();
    });
    const seen = async (test) => (await control("seen")).seen.filter(test);
    const restart = async () => {
        execFileSync("systemctl", ["restart", "nginx"]);
        for (let i = 0; i < 50 && (await ask("/live/health")).status !== 200; i++) await sleep(100);
    };
    const emptyStore = async () => {
        for (const f of fs.existsSync("/var/cache/nginx/visitors-first") ? fs.readdirSync("/var/cache/nginx/visitors-first") : []) {
            fs.rmSync(path.join("/var/cache/nginx/visitors-first", f), {recursive: true});
        }
        await restart();
    };
    const share = (list, q) => list.length ? Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))]) : 0;

    // The server's own settings (read there on 29 December 2026). Only here 127.0.0.1 may say who the visitor is.
    fs.mkdirSync("/etc/nginx/ssl/animaldex", {recursive: true});
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=animaldex.app",
        "-keyout", "/etc/nginx/ssl/animaldex/origin.key", "-out", "/etc/nginx/ssl/animaldex/origin.pem"], {stdio: "ignore"});
    const put = (f, text) => fs.writeFileSync(path.join("/etc/nginx", f), text);
    for (const f of fs.readdirSync("/etc/nginx/sites-enabled")) fs.rmSync(path.join("/etc/nginx/sites-enabled", f));
    put("nginx.conf", `user www-data;
worker_processes 2;
worker_rlimit_nofile 32768;
pid /run/nginx.pid;
error_log /var/log/nginx/error.log;
include /etc/nginx/modules-enabled/*.conf;
events { worker_connections 8192; }
http {
	sendfile on;
	tcp_nopush on;
	types_hash_max_size 2048;
	include /etc/nginx/mime.types;
	default_type application/octet-stream;
	ssl_protocols TLSv1 TLSv1.1 TLSv1.2 TLSv1.3;
	ssl_prefer_server_ciphers on;
	access_log /var/log/nginx/access.log;
	gzip on;
	include /etc/nginx/conf.d/*.conf;
	include /etc/nginx/sites-enabled/*;
}
`);
    put("conf.d/10-animaldex-upstream.conf", "upstream animaldex_app {\n    server 127.0.0.1:3001 max_fails=0;\n    server 127.0.0.1:3002 backup;\n}\n");
    put("conf.d/20-ark-control.conf", `map $http_upgrade $ark_control_connection {
    default upgrade;
    ''      close;
}
limit_conn_zone $binary_remote_addr zone=ark_control_conn:10m;
limit_req_zone $binary_remote_addr zone=ark_control_up:10m rate=30r/m;
`);
    put("conf.d/20-proxy-buffers.conf", "proxy_buffer_size 32k;\nproxy_buffers 8 32k;\nproxy_busy_buffers_size 64k;\n");
    put("conf.d/cloudflare-realip.conf", "set_real_ip_from 127.0.0.1;\nreal_ip_header CF-Connecting-IP;\nreal_ip_recursive on;\n");
    put("snippets/ark-control.conf", `location = /live/v1/live {
    proxy_pass http://127.0.0.1:8787/v1/live;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $ark_control_connection;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    proxy_buffering off;
    limit_conn ark_control_conn 12;
    limit_conn_status 429;
    limit_req zone=ark_control_up burst=10 nodelay;
    limit_req_status 429;
}
location = /live/health {
    proxy_pass http://127.0.0.1:8787/health;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_read_timeout 10s;
    add_header Cache-Control "no-store" always;
}
`);
    put("sites-available/animaldex", `server {
    listen 80 default_server;
    listen [::]:80 default_server;

    server_name animaldex.app www.animaldex.app;

    return 301 https://animaldex.app$request_uri;
}

server {
    listen 443 ssl default_server;
    listen [::]:443 ssl default_server;

    server_name animaldex.app www.animaldex.app;
    include snippets/ark-control.conf;

    ssl_certificate     /etc/nginx/ssl/animaldex/origin.pem;
    ssl_certificate_key /etc/nginx/ssl/animaldex/origin.key;

        # Reject secret/config probes before they reach Next.js.
    location ~* (^|/)\\.env([./_-]|$) {
        return 404;
    }

    location ~* (^|/)\\.git(/|$) {
        return 404;
    }

    location / {
        proxy_pass http://animaldex_app;
        proxy_http_version 1.1;

        proxy_set_header Host animaldex.app;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host animaldex.app;
        proxy_set_header X-Forwarded-Proto https;
    }
}
`);
    fs.symlinkSync("/etc/nginx/sites-available/animaldex", "/etc/nginx/sites-enabled/animaldex");
    const app = spawn(process.execPath, [SELF, "app"], {stdio: ["ignore", "inherit", "inherit", "ipc"]});
    await new Promise((ready) => app.once("message", ready));
    execFileSync("nginx", ["-t"], {stdio: "ignore"});
    await restart();
    const before = tree();

    // The wave of 29 December with the same kinds in the same numbers, in `seconds` instead of 66. Real people meanwhile open a
    // page every quarter of a second, each with six pictures; every second one is here for the first time and has no cookie yet.
    async function wave(seconds) {
        await control("reset");
        const jobs = [];
        for (let i = 0; i < 1720; i++) jobs.push([`/img/species/animal-${i % 787}.webp`, {ua: CHROME, referer: HOME}]);
        for (let i = 0; i < 330; i++) jobs.push([BLOG(i % 234), {ua: CHROME, referer: HOME}]);
        for (let i = 0; i < 125; i++) jobs.push([`/api/capture-images/photo-${i}`, {ua: CHROME, referer: HOME}]);
        for (let i = 0; i < 340; i++) jobs.push([`/animals/animal-${i}`, {ua: i % 2 ? GOOGLE : CLAUDE}]);
        const order = jobs.map((job, i) => [createHash("md5").update(String(i)).digest("hex"), job]).sort((a, b) => a[0] < b[0] ? -1 : 1);
        const robots = order.map(async ([, [p, who]], i) => {
            await sleep(i / order.length * seconds * 1000);
            return {robot: who.ua !== CHROME, ...(await ask(p, who))};
        });
        const people = [];
        const photos = [];
        for (let i = 0; i < seconds * 4; i++) {
            people.push((async () => {
                await sleep(i * 250);
                const cookie = i % 2 ? COOKIE : undefined;
                const page = `/animals/visited-${i}`;
                const first = await ask(page, {cookie});
                photos.push(...await Promise.all([
                    `/img/species/animal-${i}.webp`, `/img/species/seen-${i}.webp`, `/img/species/lion.webp`,
                    BLOG(`own-${i}`), BLOG(i), `/api/capture-images/own-${i}`
                ].map((p) => ask(p, {cookie, referer: `https://animaldex.app${page}`}))));
                return first;
            })());
        }
        const pages = await Promise.all(people);
        const all = await Promise.all(robots);
        const {most, seen: got} = await control("seen");
        const bad = (list) => list.filter((r) => ![200, 307].includes(r.status)).length;
        return {
            pages: {half: share(pages.map((r) => r.ms), 0.5), most95: share(pages.map((r) => r.ms), 0.95), worst: share(pages.map((r) => r.ms), 1), bad: bad(pages)},
            pictures: {half: share(photos.map((r) => r.ms), 0.5), most95: share(photos.map((r) => r.ms), 0.95), bad: bad(photos)},
            named: {bad: bad(all.filter((r) => r.robot)), most95: share(all.filter((r) => r.robot).map((r) => r.ms), 0.95)},
            wave: {later: all.filter((r) => r.status === 429).length, broken: all.filter((r) => ![200, 307, 429].includes(r.status)).length},
            app: {asked: got.length, atOnce: most}
        };
    }

    title("the wave without the protection");
    const without = await wave(12);
    console.log(JSON.stringify(without));

    title("installing");
    const dry = installer("--dry-run");
    check("a dry run says what it would do and changes nothing", dry.code === 0 && dry.text.includes("+    include snippets/visitors-first.conf;") && tree() === before);
    const first = installer();
    check("it installs", first.code === 0, first.code ? first.text : "");
    const site = fs.readFileSync("/etc/nginx/sites-available/animaldex", "utf8");
    check("one line in the one block that leads to the app", site.split("include snippets/visitors-first.conf;").length === 2
        && site.indexOf("visitors-first") > site.indexOf("listen 443"));
    const installed = tree();
    const again = installer();
    check("a second time changes nothing", again.code === 0 && again.text.includes("already installed") && tree() === installed);

    title("who is who");
    put("conf.d/99-peek.conf", `server {
    listen 127.0.0.1:3999;
    location / { return 200 "$vf_place|$vf_robot|$vf_not_ours"; }
}
`);
    execFileSync("systemctl", ["reload", "nginx"]);
    await sleep(500);
    const peek = async (p, {ua = SAFARI, referer, cookie} = {}) => {
        const r = await new Promise((done) => http.get({host: "127.0.0.1", port: 3999, path: p, headers: {
            "User-Agent": ua, ...(referer ? {Referer: referer} : {}), ...(cookie ? {Cookie: cookie} : {})
        }}, (res) => { let t = ""; res.on("data", (d) => t += d); res.on("end", () => done(t)); }));
        const [place, robot, notOurs] = r.split("|");
        return {place, robot, kept: notOurs === "0"};
    };
    const DRAWING = "/img/species/lion.webp", PHOTO = "/api/capture-images/abc";
    for (const [name, p, who, place] of [
        ["somebody who has been here", DRAWING, {cookie: COOKIE}, ""],
        ["the first page somebody opens", DRAWING, {referer: PAGE}, ""],
        ["the first page, in Indonesian", DRAWING, {referer: "https://animaldex.app/id/locations/bali"}, ""],
        ["a photo on the home page", PHOTO, {referer: HOME}, ""],
        ["a photo on the Indonesian home page", PHOTO, {referer: "https://animaldex.app/id?ref=x"}, ""],
        ["our iPhone app", DRAWING, {ua: "AnimalDex/3.6 CFNetwork/1568 Darwin/25.5.0"}, ""],
        ["our Android app", DRAWING, {ua: "okhttp/4.12.0"}, ""],
        ["a phone called Cubot", DRAWING, {ua: "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36", cookie: COOKIE}, ""],
        ["the wave", DRAWING, {ua: CHROME, referer: HOME}, "back"],
        ["the wave, resized", BLOG(1), {ua: CHROME, referer: HOME}, "back"],
        ["the wave, Indonesian home page", DRAWING, {ua: CHROME, referer: "https://animaldex.app/id"}, "back"],
        ["a picture from nowhere", DRAWING, {ua: CHROME}, "back"],
        ["a picture on somebody else's page", DRAWING, {ua: CHROME, referer: "https://example.com/animals"}, "back"],
        ["a page that only looks like ours", DRAWING, {ua: CHROME, referer: "https://animaldex.app.example.com/animals"}, "back"],
        ["Google's picture robot", DRAWING, {ua: "Googlebot-Image/1.0", referer: PAGE}, "back"]
    ]) {
        const got = await peek(p, who);
        check(`${name}: ${place === "" ? "at the front" : "behind the people"}`, got.place === place, got.place === place ? "" : JSON.stringify(got));
    }
    for (const [name, p, who, robot] of [
        ["a person's page", "/animals/lion", {}, ""],
        ["a person in Instagram's browser", "/animals/lion", {ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0 (iPhone15,2)"}, ""],
        ["a person in Facebook's browser", "/animals/lion", {ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/480.0;FBDV/iPhone15,2]"}, ""],
        ["Google reads a page", "/animals/lion", {ua: GOOGLE}, "robot"],
        ["an AI reads the text copy", "/animals/lion.md", {ua: CLAUDE}, "robot"],
        ["an AI reads the list", "/data/animals.json", {ua: CLAUDE}, "robot"],
        ["Google reads robots.txt", "/robots.txt", {ua: GOOGLE}, ""],
        ["Google draws a page: its files", "/ark/models/lion.glb", {ua: GOOGLE}, ""],
        ["another service rings", "/api/webhooks/resend", {ua: "python-requests/2.32"}, ""],
        ["a sign-in comes back", "/auth/callback", {ua: "node-fetch"}, ""]
    ]) {
        const got = await peek(p, who);
        check(`${name}: ${robot ? "counted" : "never held up"}`, got.robot === robot, got.robot === robot ? "" : JSON.stringify(got));
    }
    for (const [name, url, kept] of [
        ["a page's own picture", "%2Fimages%2Fblog%2Fa.webp", true],
        ["an animal's drawing", `${BUCKET}public%2Fanimals%2Flion.webp`, true],
        ["the same, written plainly", "https://abcdefgh.supabase.co/storage/v1/object/public/animals/lion.webp", true],
        ["a person's profile picture", `${BUCKET}public%2Favatars%2Fx.webp`, false],
        ["a signed picture", `${BUCKET}sign%2Fcaptures%2Fx.webp%3Ftoken%3Dabc`, false],
        ["a person's photo", "%2Fapi%2Fcapture-images%2Fabc", false],
        ["another site's picture", "https%3A%2F%2Fexample.com%2Fimages%2Fa.webp", false],
        ["another site that names our folder", "https%3A%2F%2Fexample.com%2Fstorage%2Fv1%2Fobject%2Fpublic%2Fanimals%2Fa.webp", false],
        ["nothing", "", false]
    ]) {
        const got = await peek(`/_next/image?url=${url}&w=640&q=75`);
        check(`${name} made smaller: ${kept ? "kept" : "not kept"}`, got.kept === kept);
    }
    fs.rmSync("/etc/nginx/conf.d/99-peek.conf");
    execFileSync("systemctl", ["reload", "nginx"]);
    await sleep(500);

    title("the store");
    await control("reset");
    const one = await ask("/img/species/tiger.webp", {referer: PAGE});
    const two = await ask("/img/species/tiger.webp?x=1", {ua: CHROME, referer: HOME});
    check("a drawing is fetched once and then comes from the store", one.status === 200 && one.store === "MISS" && two.store === "HIT"
        && two.body.equals(one.body) && (await seen((r) => r.url.includes("tiger"))).length === 1, `${Math.round(one.ms)} ms, then ${Math.round(two.ms)} ms`);
    check("it is still called a public picture that may be kept for a month", /s-maxage=2592000/.test(two.headers["cache-control"] ?? "") && two.headers["content-type"] === "image/webp");
    const crowd = await Promise.all(Array.from({length: 60}, () => ask("/img/species/crowd.webp", {referer: PAGE})));
    check("60 at once for one new drawing: the app draws it once", crowd.every((r) => r.status === 200) && (await seen((r) => r.url.includes("crowd"))).length === 1);
    check("a drawing we do not have is not remembered", (await ask("/img/species/missing-one.webp", {referer: PAGE})).status === 404);
    await control("add", "missing-one");
    check("... so a new name shows at once", (await ask("/img/species/missing-one.webp", {referer: PAGE})).status === 200);
    await ask("/img/species/secret.webp", {cookie: COOKIE, headers: {Authorization: "Bearer x"}});
    check("the app never learns who asked for a stored picture", (await seen((r) => r.url.includes("secret"))).every((r) => !r.headers.cookie && !r.headers.authorization));
    const webp = await ask(BLOG("both"), {cookie: COOKIE});
    const jpeg = await ask(BLOG("both"), {cookie: COOKIE, headers: {Accept: "image/jpeg"}});
    const webpAgain = await ask(BLOG("both"), {cookie: COOKIE});
    check("an old browser gets its own kind of picture", webp.headers["content-type"] === "image/webp" && jpeg.headers["content-type"] === "image/jpeg"
        && webpAgain.headers["content-type"] === "image/webp" && webpAgain.store === "HIT");
    await control("reset");
    for (let i = 0; i < 2; i++) await ask(`/_next/image?url=${BUCKET}public%2Favatars%2Fx.webp&w=640&q=75`, {cookie: COOKIE});
    for (let i = 0; i < 2; i++) await ask("/api/capture-images/abc", {cookie: COOKIE, headers: {"CF-Connecting-IP": "203.0.113.99"}});
    for (let i = 0; i < 2; i++) await ask("/api/species-images/abc", {cookie: COOKIE});
    const personal = await seen(() => true);
    check("people's pictures are asked for each time", personal.length === 6);
    const photo = personal.find((r) => r.kind === "photo");
    check("the app still sees who asks for a photo", photo.headers.cookie === COOKIE && photo.headers["x-real-ip"] === "203.0.113.99"
        && photo.headers["x-forwarded-proto"] === "https" && photo.headers.host === "animaldex.app" && !("x-line-place" in photo.headers));
    check("a photo's answer passes unchanged", await ask("/api/capture-images/abc", {cookie: COOKIE}).then((r) => r.status === 307 && r.headers["cache-control"] === "private, max-age=300" && !r.store));
    const zipped = await ask("/_next/static/chunks/old-1a2b.js", {headers: {"Accept-Encoding": "gzip, br"}});
    const plain = await ask("/_next/static/chunks/old-1a2b.js");
    check("a program comes zipped for those who can read it, plain for others", zipped.headers["content-encoding"] === "gzip" && !plain.headers["content-encoding"]
        && zlib.gunzipSync(zipped.body).equals(plain.body));
    await control("gone", "/_next/static/chunks/old-1a2b.js");
    const after = await ask("/_next/static/chunks/old-1a2b.js", {headers: {"Accept-Encoding": "gzip, br"}});
    check("a page opened before a release still finds its programs", after.status === 200 && after.store === "HIT");
    await control("stop");
    const during = await Promise.all([ask("/img/species/tiger.webp", {referer: PAGE}), ask(BLOG("both"), {cookie: COOKIE}), ask("/_next/static/chunks/old-1a2b.js", {headers: {"Accept-Encoding": "gzip, br"}})]);
    check("while the app is away, known pictures and programs still come", during.every((r) => r.status === 200), during.map((r) => r.status).join(" "));
    await control("start");
    check("and nothing broken was remembered", (await ask("/img/species/after.webp", {referer: PAGE})).status === 200);

    await control("reset");
    const fill = installer("--fill");
    check("the store can be filled in one go", fill.code === 0 && /2 200 MISS/.test(fill.text) && /1 404 MISS/.test(fill.text)
        && (await seen((r) => r.kind === "drawing")).length === 3 && (await ask("/img/species/owl.webp", {ua: CHROME, referer: HOME})).store === "HIT", fill.text.trim().replace(/\n/g, ", "));

    title("what must stay as it was");
    check("secrets stay hidden", (await ask("/.env.production")).status === 404 && (await ask("/.git/config")).status === 404);
    check("the live Ark's health", (await ask("/live/health")).status === 200);
    const socket = await new Promise((done) => {
        const req = https.request({host: "127.0.0.1", port: 443, servername: "animaldex.app", rejectUnauthorized: false, path: "/live/v1/live",
            headers: {Host: "animaldex.app", Upgrade: "websocket", Connection: "Upgrade", "User-Agent": SAFARI}});
        req.on("upgrade", (res, s) => { s.destroy(); done(res.statusCode); });
        req.on("response", (res) => done(res.statusCode));
        req.on("error", (e) => done(e.code));
        req.end();
    });
    check("the live Ark's line opens", socket === 101, socket);
    const sent = await ask("/api/capture-images/abc", {ua: CHROME, referer: HOME, headers: {"X-Line-Place": "front"}});
    check("nobody can put themselves elsewhere in the line", sent.status === 307 && (await seen((r) => "x-line-place" in r.headers)).length === 0);

    title("break-in robots");
    await control("reset");
    const tried = ["/.env", "/.aws/credentials", "/backend/.npmrc", "/.ssh/id_rsa", "/phpinfo.php", "/wp-login.php", "/id/index.php?a=1", "/wp-admin/css/", "/wp-sitemap-users-1.xml",
        "/config.json", "/credentials.json", "/appsettings.json", "/graphql", "/console/api/setup", "/aws/credentials", "/config/database.yml", "/dump.sql", "/Dockerfile", "/api/v1/credentials"];
    const turned = await Promise.all(tried.map((p) => ask(p, {ua: CHROME})));
    check("get their answer from the web server, the app never hears of it", turned.every((r) => r.status === 404) && (await seen(() => true)).length === 0,
        turned.map((r, i) => r.status === 404 ? "" : `${tried[i]} ${r.status}`).filter(Boolean).join(", ") || `${tried.length} tried`);
    const real = ["/.well-known/assetlinks.json", "/.well-known/apple-app-site-association", "/data/animals.json", "/ark/engine/atlas-v3.97a144d2f0d5.json.gz", "/ark/embed.html", "/animals/lion.md",
        "/llms.txt", "/sitemap.xml", "/managed-content/a", "/blog/leopard-symbolism.", "/animals/snow-leopard", "/api/v1x", "/site.webmanifest", "/id/animals",
        "/u/.maria", "/id/u/anna.sh", "/u/max.db", "/p/old.log", "/api/og/profile/.maria.png"];
    await Promise.all(real.map((p) => ask(p, {ua: CHROME, referer: PAGE})));
    const heard = (await seen(() => true)).map((r) => r.url.split("?")[0]);
    check("everything real still reaches the app", real.every((p) => heard.includes(p)), real.filter((p) => !heard.includes(p)).join(", ") || `${real.length} asked`);

    title("robots that give their name");
    await restart();
    const readers = await Promise.all(Array.from({length: 100}, (_, i) => ask(`/animals/read-${i}.md`, {ua: i % 2 ? CLAUDE : GOOGLE})));
    check("100 pages at once: all answered", readers.every((r) => r.status === 200), `the slowest ${share(readers.map((r) => r.ms), 1)} ms`);
    await restart();
    const stop = new AbortController();
    let refused = [];
    const many = Array.from({length: 1200}, (_, i) => ask(`/animals/many-${i}`, {ua: "SomeBot/1.0", signal: stop.signal}).then((r) => { if (r.status === 429) refused.push(r); return r; }));
    await sleep(2500);
    const [visitor, bell, rules] = await Promise.all([ask("/animals/lion", {cookie: COOKIE}), ask("/api/webhooks/x", {ua: "python-requests/2.32", method: "POST"}), ask("/robots.txt", {ua: GOOGLE})]);
    check("1,200 at once from robots: a person's page does not wait", visitor.status === 200 && visitor.ms < 1000, `${Math.round(visitor.ms)} ms`);
    check("... nor another service, nor robots.txt", bell.status === 200 && bell.ms < 1000 && rules.status === 200 && rules.ms < 1000);
    check("... three hundred are taken, the rest are told when to come back", refused.length >= 850 && refused.length <= 900
        && refused.every((r) => r.headers["retry-after"] === "30" && r.headers["cache-control"] === "no-store"), `${refused.length} told`);
    stop.abort();
    await Promise.all(many);
    await emptyStore();

    title("a person who wants the same new picture as a robot at the back");
    const queue = new AbortController();
    const waiting = Array.from({length: 400}, (_, i) => ask(`/img/species/queue-${i}.webp`, {ua: CHROME, referer: HOME, signal: queue.signal}));
    await sleep(300);
    waiting.push(ask("/img/species/wanted.webp", {ua: CHROME, referer: HOME, signal: queue.signal}));
    await sleep(300);
    const wanted = await ask("/img/species/wanted.webp", {cookie: COOKIE});
    check("gets it without the robot's wait", wanted.status === 200 && wanted.ms < 4500, `${Math.round(wanted.ms)} ms`);
    queue.abort();
    await Promise.all(waiting);

    title("the wave with the protection, the store still empty");
    await emptyStore();
    const empty = await wave(12);
    console.log(JSON.stringify(empty));
    title("the wave once more, with what the store kept from the first");
    await restart();
    const full = await wave(12);
    console.log(JSON.stringify(full));
    for (const [name, r] of [["store empty", empty], ["store filled", full]]) {
        check(`${name}: every person gets every page and every picture`, r.pages.bad === 0 && r.pictures.bad === 0);
        check(`${name}: a person's page takes at most a third of the time`, r.pages.most95 * 3 <= without.pages.most95, `${without.pages.most95} ms before, ${r.pages.most95} ms now`);
        check(`${name}: search engines and AI readers get every page`, r.named.bad === 0);
        check(`${name}: nothing breaks, robots at the back wait or come later`, r.wave.broken === 0, `${r.wave.later} told to come later`);
    }
    check("the app is asked for far less", full.app.asked < without.app.asked / 2, `${without.app.asked} before, ${empty.app.asked} with an empty store, ${full.app.asked} with a filled one`);
    check("and never for many pictures at once", empty.app.atOnce.drawing <= 110 && empty.app.atOnce.resized <= 60, JSON.stringify(empty.app.atOnce));

    title("back again");
    const undo = installer("--undo");
    check("undo leaves the settings exactly as they were", undo.code === 0 && tree() === before && !fs.existsSync("/var/cache/nginx/visitors-first"), undo.code ? undo.text : "");
    check("... and the site answers", (await ask("/animals")).status === 200 && (await ask("/img/species/lion.webp")).store === "");
    check("a second undo finds nothing", installer("--undo").text.includes("nothing to undo"));
    check("and there is nothing to fill", installer("--fill").code === 1);

    title("when something goes wrong");
    put("conf.d/99-other.conf", "limit_req_zone $binary_remote_addr zone=vf_robots:1m rate=1r/s;\n");
    const clash = tree();
    const r1 = installer();
    check("settings nginx refuses: everything is put back", r1.code !== 0 && r1.text.includes("nginx -t failed") && tree() === clash && (await ask("/animals")).status === 200);
    fs.rmSync("/etc/nginx/conf.d/99-other.conf");
    await control("break", "/animals");
    const r2 = installer();
    check("a page that does not answer afterwards: everything is put back", r2.code !== 0 && r2.text.includes("/animals does not answer") && tree() === before);
    await control("mend", "/animals");
    check("... and the site answers", (await ask("/animals")).status === 200);

    app.kill();
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
}
