#!/usr/bin/env node
// Tries scripts/deploy-selfhost.sh with real containers and nginx while visitors keep asking for pages. It installs over
// /etc/nginx and names its containers like the site's, so it only runs on a throw-away machine:
//   .github/workflows/deploy-selfhost-test.yml, or: sudo node scripts/deploy-selfhost-test.mjs [old script to compare with]
import {execFileSync, spawn} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "deploy-selfhost.sh");
const OLD_SCRIPT = process.argv[2];
const IMAGE = "ghcr.io/ghostseedio/animaldex_landing";
const UPSTREAM = "/etc/nginx/conf.d/10-animaldex-upstream.conf";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
if (process.getuid?.() !== 0) throw new Error("run it as root, on a throw-away machine");
if (fs.existsSync("/opt/animaldex") || fs.existsSync("/etc/nginx/sites-available/animaldex")) {
    throw new Error("this looks like the real server; the test replaces its containers and is not run here");
}

let failed = 0, passed = 0;
const check = (name, ok, detail = "") => {
    if (ok) passed += 1; else failed += 1;
    console.log(`${ok ? "  ok  " : "FAILED"}  ${name}${detail !== "" ? `  (${detail})` : ""}`);
};
const title = (text) => console.log(`\n== ${text}`);
const docker = (...args) => execFileSync("/usr/bin/docker", args, {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();
const running = (name) => { try { return docker("inspect", name, "--format", "{{.State.Running}} {{.Config.Image}}"); } catch { return ""; } };

// ------------------------------------------------------------------------------------------------------ a site that wakes up slowly
// Like a fresh Next.js: it listens at once, and the first visit to each page keeps its one thread busy.
const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-test-"));
const state = path.join(work, "state");
fs.mkdirSync(state);
fs.mkdirSync(path.join(work, "image"));
fs.writeFileSync(path.join(work, "image/server.js"), `
const http = require("http"), fs = require("fs");
const version = fs.readFileSync("/app/version", "utf8").trim();
fs.appendFileSync("/state/starts", version + "\\n");
const start = fs.readFileSync("/state/starts", "utf8").split("\\n").filter((line) => line === version).length;
const sick = fs.existsSync("/state/sick-" + version + "-" + start);
const warm = new Set();
process.on("SIGTERM", () => process.exit(0));
http.createServer((req, res) => {
    const page = new URL(req.url, "http://site").pathname;
    if (sick) { res.writeHead(500); return res.end("sick"); }
    if (!warm.has(page)) {
        for (const until = Date.now() + (page === "/id/tier-list" ? 4000 : page === "/" ? 2000 : 250); Date.now() < until;);
        warm.add(page);
    }
    res.writeHead(200, {"X-Version": version, "Content-Type": "text/html"});
    if (page === "/api/long") {
        let words = 0;
        const timer = setInterval(() => { res.write("word "); if (++words === 12) { clearInterval(timer); res.end("done"); } }, 500);
        return;
    }
    res.end(page === "/sitemap.xml" ? "<loc>https://animaldex.app/animals/from-the-sitemap</loc>" : "page");
}).listen(3000);
`);
fs.writeFileSync(path.join(work, "image/Dockerfile"), "FROM node:22-alpine\nWORKDIR /app\nCOPY server.js version ./\nCMD [\"node\", \"server.js\"]\n");
const sha = (version) => createHash("sha1").update(version).digest("hex");
const build = (version) => {
    fs.writeFileSync(path.join(work, "image/version"), version);
    docker("build", "-q", "-t", `${IMAGE}:sha-${sha(version)}`, path.join(work, "image"));
};
// The images are made here, so there is nothing to pull.
fs.mkdirSync(path.join(work, "bin"));
fs.writeFileSync(path.join(work, "bin/docker"), `#!/bin/bash\n[ "$1" = pull ] && exit 0\n[ "$1" = run ] || [ "$1" = update ] && echo "$*" | grep -oE "^(run|update)|animaldex-(app|next)|--cpu-shares [0-9]+" | paste -sd" " >> ${work}/docker.log\nexec /usr/bin/docker "$@"\n`, {mode: 0o755});

// ------------------------------------------------------------------------------------------------------------ the server around it
fs.mkdirSync("/etc/nginx/ssl/animaldex", {recursive: true});
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=animaldex.app", "-addext", "subjectAltName=DNS:animaldex.app",
    "-keyout", "/etc/nginx/ssl/animaldex/origin.key", "-out", "/etc/nginx/ssl/animaldex/origin.pem"], {stdio: "ignore"});
// The script asks https://animaldex.app itself: here that is this machine, never the real site.
fs.appendFileSync("/etc/hosts", "\n127.0.0.1 animaldex.app\n");
fs.copyFileSync("/etc/nginx/ssl/animaldex/origin.pem", "/usr/local/share/ca-certificates/animaldex-test.crt");
execFileSync("update-ca-certificates", {stdio: "ignore"});
for (const f of fs.readdirSync("/etc/nginx/sites-enabled")) fs.rmSync(path.join("/etc/nginx/sites-enabled", f));
const NORMAL = "upstream animaldex_app {\n    server 127.0.0.1:3001 max_fails=0;\n    server 127.0.0.1:3002 backup;\n}\n";
fs.writeFileSync(UPSTREAM, NORMAL);
fs.writeFileSync("/etc/nginx/sites-available/animaldex", `server {
    listen 443 ssl default_server;
    server_name animaldex.app;
    ssl_certificate     /etc/nginx/ssl/animaldex/origin.pem;
    ssl_certificate_key /etc/nginx/ssl/animaldex/origin.key;
    location / {
        proxy_pass http://animaldex_app;
        proxy_http_version 1.1;
        proxy_set_header Host animaldex.app;
    }
}
`);
fs.symlinkSync("/etc/nginx/sites-available/animaldex", "/etc/nginx/sites-enabled/animaldex");
fs.writeFileSync("/etc/systemd/system/animaldex-healthcheck.service", "[Service]\nType=oneshot\nExecStart=/bin/true\n");
fs.writeFileSync("/etc/systemd/system/animaldex-healthcheck.timer", "[Timer]\nOnUnitInactiveSec=1h\nOnActiveSec=1h\n");
execFileSync("systemctl", ["daemon-reload"]);
execFileSync("systemctl", ["start", "animaldex-healthcheck.timer"]);
execFileSync("systemctl", ["restart", "nginx"]);

const ask = (page) => new Promise((done) => {
    const at = performance.now();
    const end = (more) => done({at, ms: performance.now() - at, status: 0, version: "", body: "", ...more});
    const req = https.get({host: "127.0.0.1", servername: "animaldex.app", rejectUnauthorized: false, agent: false, path: page, headers: {Host: "animaldex.app"}, timeout: 60_000}, (res) => {
        let body = "";
        res.on("data", (d) => body += d);
        res.on("end", () => end({status: res.statusCode, version: res.headers["x-version"] ?? "", body}));
        res.on("error", () => end({}));
        res.on("aborted", () => end({}));
    });
    req.on("error", () => end({}));
    req.on("timeout", () => req.destroy());
});
const PAGES = ["/", "/animals", "/blog", "/tier-list", "/locations", "/animals/lion", "/animals/red-fox", "/animal-survival", "/locations/bali", "/llms.txt", "/animals/from-the-sitemap", "/id", "/id/tier-list"];

// Ten visitors a second, and every second a long answer (a chat reply of six seconds), while `during` runs.
async function visitorsWhile(during) {
    let on = true;
    const visits = [], replies = [];
    const come = (async () => {
        for (let i = 0; on; i++) {
            visits.push(ask(PAGES[i % PAGES.length]));
            if (i % 10 === 0) replies.push(ask("/api/long"));
            await sleep(100);
        }
    })();
    const result = await during();
    await sleep(2000);
    on = false;
    await come;
    const all = await Promise.all(visits), long = await Promise.all(replies);
    const slowest = Math.round(Math.max(...all.map((v) => v.ms)));
    return {
        ...result, count: all.length, broken: all.filter((v) => v.status !== 200).length, slowest,
        waited: all.filter((v) => v.ms > 1000).length, cut: long.filter((v) => !v.body.endsWith("done")).length, long: long.length,
        versions: all.map((v) => v.version).filter((v, i, list) => v && v !== list[i - 1])
    };
}
const deploy = (version, {script = SCRIPT, watch} = {}) => new Promise((done) => {
    let text = "";
    const child = spawn("bash", [script, sha(version)], {env: {...process.env, PATH: `${work}/bin:${process.env.PATH}`, HEALTH_TRIES: "5", WARM_AT_ANY_MINUTE: "1"}, stdio: ["ignore", "pipe", "pipe"]});
    const more = (d) => { text += d; watch?.(text, child); };
    child.stdout.on("data", more);
    child.stderr.on("data", more);
    child.on("close", (code) => done({code, text}));
});
const show = (r) => console.log(JSON.stringify({visits: r.count, broken: r.broken, "waited over 1 s": r.waited, "slowest ms": r.slowest, "long answers": r.long, "cut off": r.cut, versions: r.versions}));
const quiet = (name, r, slowest = 1000) => {
    check(`${name}: nobody got an error`, r.broken === 0, `${r.count} visits`);
    check(`${name}: nobody waited`, r.slowest < slowest, `the slowest ${r.slowest} ms`);
};
const tidy = (name, version) => {
    check(`${name}: visitors are back on :3001, the helper copy is gone`, fs.readFileSync(UPSTREAM, "utf8") === NORMAL && running("animaldex-next") === "");
    check(`${name}: ${version} runs`, running("animaldex-app") === `true ${IMAGE}:sha-${sha(version)}`, running("animaldex-app"));
    check(`${name}: the watchdog is awake again`, execFileSync("systemctl", ["is-active", "animaldex-healthcheck.timer"], {encoding: "utf8"}).trim() === "active");
};

// ------------------------------------------------------------------------------------------------------------------------ the test
build("one");
docker("run", "-d", "--name", "animaldex-app", "--restart", "unless-stopped", "-v", `${state}:/state`, "-e", "KEPT=yes", "-p", "127.0.0.1:3001:3000", `${IMAGE}:sha-${sha("one")}`);
await sleep(1500);
for (const page of [...PAGES, "/api/long"]) await ask(page);
let current = "one";

if (OLD_SCRIPT) {
    title("a release as it was until now");
    build("two");
    const r = await visitorsWhile(() => deploy("two", {script: OLD_SCRIPT}));
    show(r);
    check("the test notices the wait we want to get rid of", r.code === 0 && r.slowest > 1500, `the slowest ${r.slowest} ms, ${r.waited} visits over a second`);
    current = "two";
}

title("a release now");
build("three");
const good = await visitorsWhile(() => deploy("three"));
show(good);
check("it succeeds", good.code === 0, good.code ? good.text : good.text.match(/visitors {2}: .*during the swap/)?.[0]);
quiet("a release", good);
check("a release: no long answer is cut off", good.cut === 0, `${good.long} long answers`);
check("a release: from the old version straight to the new one", good.versions.join() === `${current},three` || good.versions.lastIndexOf(current) <= 4 && good.versions.at(-1) === "three", good.versions.join());
tidy("a release", "three");
check("a release: a page that took long is named", /\/id\/tier-list took [345] s/.test(good.text));
const share = (name) => docker("inspect", name, "--format", "{{.HostConfig.CpuShares}}");
const shares = fs.readFileSync(path.join(work, "docker.log"), "utf8").trim().split("\n").slice(-4).join(" | ");
check("a release: a copy that warms up stands behind the one that serves visitors, and gets its full share for them", share("animaldex-app") === "1024"
    && /^run .*animaldex-next.*256.* \| update .*1024.*animaldex-next.* \| run .*animaldex-app.*256.* \| update .*1024.*animaldex-app/.test(shares), shares);
const container = docker("inspect", "animaldex-app", "--format", "{{json .Config.Env}} {{json .HostConfig.Binds}} {{.HostConfig.RestartPolicy.Name}}");
check("a release: settings, folders and restart rule are carried over", container.includes("KEPT=yes") && container.includes("/state") && container.includes("unless-stopped"));

title("a new version that does not work");
build("four");
fs.writeFileSync(path.join(state, "sick-four-1"), "");
const sick = await visitorsWhile(() => deploy("four"));
show(sick);
check("it is refused before anything changes", sick.code !== 0 && sick.text.includes("NEW IMAGE UNHEALTHY"));
quiet("a broken version", sick);
check("a broken version: no visitor ever saw it", sick.versions.join() === "three", sick.versions.join());
tidy("a broken version", "three");

title("a new version that works at first, and not in its final place");
build("five");
fs.writeFileSync(path.join(state, "sick-five-2"), "");
const back = await visitorsWhile(() => deploy("five"));
show(back);
check("it is rolled back", back.code !== 0 && back.text.includes("rolled back"), back.text.includes("rolled back") ? "" : back.text);
quiet("a rollback", back);
tidy("a rollback", "three");

title("a release that is cut off in the middle");
build("six");
let killed = false;
const cut = await visitorsWhile(async () => {
    const r = await deploy("six", {watch: (text, child) => {
        if (!killed && text.includes("on :3002 now")) {
            killed = true;
            const wait = setInterval(() => { if (!running("animaldex-app").includes(sha("three"))) { clearInterval(wait); child.kill("SIGTERM"); } }, 100);
        }
    }});
    await sleep(3000);
    return r;
});
show(cut);
check("it was cut off", killed && cut.code !== 0);
quiet("cut off", cut);
check("cut off: the copy that serves visitors stays", running("animaldex-next") === `true ${IMAGE}:sha-${sha("six")}`, running("animaldex-next"));
if (running("animaldex-app") === "") docker("run", "-d", "--name", "animaldex-app", "--restart", "unless-stopped", "-v", `${state}:/state`, "-e", "KEPT=yes", "-p", "127.0.0.1:3001:3000", `${IMAGE}:sha-${sha("six")}`);
build("seven");
const next = await visitorsWhile(() => deploy("seven"));
show(next);
check("the next release cleans up behind it", next.code === 0 && next.text.includes("from a deploy that was cut off"), next.code ? next.text : "");
quiet("the next release", next);
tidy("the next release", "seven");

title("a server without the second place");
fs.writeFileSync(UPSTREAM, "upstream animaldex_app {\n    server 127.0.0.1:3001 max_fails=0;\n}\n");
execFileSync("systemctl", ["reload", "nginx"]);
build("eight");
const alone = await deploy("eight");
check("a release still works, as before", alone.code === 0 && running("animaldex-app") === `true ${IMAGE}:sha-${sha("eight")}` && running("animaldex-next") === "", alone.code ? alone.text : "");

docker("rm", "-f", "animaldex-app");
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
