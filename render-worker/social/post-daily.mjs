#!/usr/bin/env node
/**
 * The daily post, off the Mac (lane RENDER-CLOUD): the Cloud Run job that replaces app.animaldex.ark-story-daily and
 * app.animaldex.app-promo-daily. Same mechanism as the Mac's run-daily-q.sh, the queue living in a bucket instead of a folder:
 *
 *   node render-worker/social/post-daily.mjs <queue> [--dry-run]       queue: ark-story | app-promo
 *
 *   1. gs://$SOCIAL_BUCKET/social-queue/<queue>/NNN-<slug>/ : the lowest-numbered item is copied to /work (empty: "queue empty").
 *   2. health check (DB, YouTube, Instagram, TikTok through Zernio): up to 4 tries 10 min apart; still failing: SKIPPED today.
 *   3. scripts/ark-autocontent/queue/post-next-q.mts (the repo's own, SOCIAL_QUEUE_ROOT pointing at the copy), 20 min limit.
 *      --dry-run: resolves the item, checks it was never posted, prints the captions, posts NOTHING, and changes nothing in the bucket.
 *   4. posted: the item moves to social-queue/<queue>-posted/<item>/ (posted.json) and the one-post-a-day marker is written.
 * Credentials come from Secret Manager as environment variables (SOCIAL_TOKEN_ENCRYPTION_KEY, YOUTUBE_OAUTH_CLIENT_*, INSTAGRAM_APP_*,
 * FACEBOOK_APP_*, ZERNIO_*, SUPABASE_*); nothing is printed.
 */
import {spawn} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUCKET = process.env.SOCIAL_BUCKET || "animaldex-android-render";
const queue = process.argv[2];
const dry = process.argv.includes("--dry-run");
if (!queue || !/^[a-z0-9-]+$/.test(queue)) throw new Error("usage: post-daily.mjs <queue> [--dry-run]");
const WORK = process.env.SOCIAL_WORK || "/work/social-queue";
const log = (...a) => console.log(JSON.stringify({severity: "INFO", event: "post-daily", queue, message: a.join(" ")}));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let tok = {v: "", until: 0};
async function token() {
    if (tok.v && Date.now() < tok.until) return tok.v;
    const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {headers: {"Metadata-Flavor": "Google"}});
    const b = await r.json();
    tok = {v: b.access_token, until: Date.now() + (b.expires_in - 120) * 1000};
    return tok.v;
}
const api = async (url, init = {}) => fetch(url, {...init, headers: {Authorization: `Bearer ${await token()}`, ...(init.headers ?? {})}});
async function list(prefix, delimiter) {
    const items = [];
    const prefixes = [];
    let pageToken = "";
    do {
        const u = `https://storage.googleapis.com/storage/v1/b/${BUCKET}/o?prefix=${encodeURIComponent(prefix)}${delimiter ? `&delimiter=${encodeURIComponent(delimiter)}` : ""}${pageToken ? `&pageToken=${pageToken}` : ""}`;
        const r = await api(u);
        if (!r.ok) throw new Error(`list ${prefix} ${r.status}`);
        const b = await r.json();
        items.push(...(b.items ?? []));
        prefixes.push(...(b.prefixes ?? []));
        pageToken = b.nextPageToken ?? "";
    } while (pageToken);
    return {items, prefixes};
}
async function download(name, file) {
    const r = await api(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}?alt=media`);
    if (r.status === 404) return false;
    if (!r.ok) throw new Error(`download ${name} ${r.status}`);
    mkdirSync(path.dirname(file), {recursive: true});
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    return true;
}
async function upload(file, name) {
    const r = await api(`https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`, {method: "POST", headers: {"Content-Type": "application/octet-stream"}, body: readFileSync(file)});
    if (!r.ok) throw new Error(`upload ${name} ${r.status}`);
}
async function remove(name) {
    const r = await api(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}`, {method: "DELETE"});
    if (!r.ok && r.status !== 404) throw new Error(`delete ${name} ${r.status}`);
}
function run(args, timeoutMs) {
    return new Promise((resolve) => {
        const child = spawn(path.join(root, "node_modules/.bin/tsx"), ["--tsconfig", "scripts/tsconfig.scripts.json", ...args], {cwd: root, env: {...process.env, SOCIAL_QUEUE_ROOT: WORK, TZ: "Asia/Jakarta"}, stdio: ["ignore", "pipe", "pipe"]});
        const out = (c) => process.stdout.write(c);
        child.stdout.on("data", out);
        child.stderr.on("data", out);
        const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
        child.on("close", (code) => { clearTimeout(timer); resolve(code); });
    });
}

const base = `social-queue/${queue}/`;
const {prefixes} = await list(base, "/");
const folders = prefixes.map((p) => p.slice(base.length).replace(/\/$/, "")).filter((n) => /^\d{3}-/.test(n)).sort();
if (!folders.length) { log("queue empty"); process.exit(0); }
const item = folders[0];
log(`next ${item} (${folders.length} in the queue)${dry ? " [dry run: nothing is posted or changed]" : ""}`);
const lastName = queue === "ark-story" ? "last-posted.json" : `last-posted-${queue}.json`;
await download(`social-queue/logs/${lastName}`, path.join(WORK, "logs", lastName));
const {items} = await list(`${base}${item}/`);
for (const o of items) await download(o.name, path.join(WORK, queue, item, o.name.slice(`${base}${item}/`.length)));
log(`copied ${items.length} file(s) of ${item}`);

let healthy = false;
for (let attempt = 1; attempt <= 4; attempt++) {
    const code = await run(["scripts/ark-autocontent/queue/health.mts"], 180_000);
    if (code === 0) { healthy = true; break; }
    log(`health check failed (attempt ${attempt})`);
    if (attempt < 4) await sleep(600_000);
}
if (!healthy) { log("health check failed 4 times over 30 min: SKIPPED today, nothing posted"); process.exit(dry ? 1 : 0); }

const code = await run(["scripts/ark-autocontent/queue/post-next-q.mts", "--queue", queue, ...(dry ? ["--dry-run"] : [])], dry ? 300_000 : 1_200_000);
log(`post-next exit ${code}`);
if (dry) process.exit(code === 0 ? 0 : 1);

// Live: put the outcome back in the bucket.
const posted = path.join(WORK, `${queue}-posted`, item);
if (existsSync(posted)) {
    for (const f of readdirSync(posted).filter((x) => statSync(path.join(posted, x)).isFile())) await upload(path.join(posted, f), `social-queue/${queue}-posted/${item}/${f}`);
    for (const o of items) await remove(o.name);
    log(`moved ${item} to ${queue}-posted/`);
    const marker = path.join(WORK, "logs", lastName);
    if (existsSync(marker)) await upload(marker, `social-queue/logs/${lastName}`);
} else {
    // Not posted (or only partly: the uploaded.json marker keeps the next run from uploading twice).
    const mark = path.join(WORK, queue, item, "uploaded.json");
    if (existsSync(mark)) await upload(mark, `${base}${item}/uploaded.json`);
}
process.exit(0);
