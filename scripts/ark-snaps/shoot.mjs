#!/usr/bin/env node
/**
 * Ark snaps (lane snap-srv, owner 2026-12-14; development only, never in the site's bundle). A real still of an
 * owner-held Ark animal, on demand, so in the chat the animal can send its owner "a selfie": where it really is on the
 * shared Ark, at the real hour, asleep or eating or with its young, as the scene has it. No AI image and no paid API: the
 * same headless Ark the moment clips film (`scripts/ark-moment-clips/record.mjs`, its page `clip-entry.ts`), on
 * production's own read of who is aboard (`voyage_public_v2`, else the site's `/api/ark/voyage`; read at the start,
 * every 30 minutes, and when the asked animal is not in the page's world: it arrived since, `catch-up.mjs`).
 *
 *   node --env-file=<.env with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY> scripts/ark-snaps/shoot.mjs [options]
 *
 *   --watch             keep one Ark page warm and take the queue (public.ark_snap_requests) every --poll seconds:
 *                       each open request's animal is shot, the still uploaded and recorded (its requests answered)
 *   --poll <s>          the queue's poll while somebody is asking (default 10; 2-60)
 *   --max-poll <s>      the longest pause once nobody has asked for a while (default 20; `pace.mjs`)
 *   --fake-queue <f>    with --watch: a local JSON queue instead ([{voyage_animal_id, capture_id, requested_at,
 *                       status: "queued"}]); answered in the file with ready_at and the still's path (for timing)
 *   --exit-after <n>    with --watch: stop after n requests answered (a measurement)
 *   --only <a:c[:pov|clip],…> these Ark animals only (voyage animal id : capture id [: pov, a photo from its eyes;
 *                       clip, a 6 s live film with sound, film.mjs]), once
 *   --dry               nothing uploaded, no row changed (the queue is not read unless --fake-queue)
 *   --out <dir>         where stills, timings and the summary go (default ~/AnimalDex-work/ark-snaps/runs/<time>)
 *   --copy-to <dir>     also copy each still there
 *   --keep-tries        also save every angle tried (<animal>-try<n>.jpg) beside the stills
 *   --leave-out <ids>   (a measurement, with --dry) these animals are not in the first read, as if they arrived after it
 *   --no-catch-up       (a measurement, with --dry) no fresh read for a missing animal, as before
 *   --old-light         (a measurement, with --dry) the stills' light after dark as it was before `night-light.ts`
 *
 * Owner 2026-12-14: on demand only (no scheduled run); one still per animal (ark_snap_record_v1 replaces the row and
 * returns the old file, deleted here). A still is kept only when the animal itself was drawn and clearly seen (never one
 * of its kind, never just its zone). Each is one JPEG, 1080×1350, at most 300 KB, a close camera from in front and to one
 * side of it (the clips' framing), its young in the picture when they are near it; after dark its own light,
 * metered on the animal (`src/lib/ark-snaps/night-light.ts`), not the clips' lift. The words stored with it (`src/lib/ark-snaps/state.ts`) are the scene's own state at that moment.
 * Needs a GPU (WebGL; a Mac), ffmpeg and playwright-core's Chromium. launchd keeps the watcher alive (job.sh beside this
 * file); it runs at low priority and is not queued behind heavy.sh's batch jobs (a shot is a few seconds of one page).
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath, pathToFileURL} from "node:url";
import {build} from "esbuild";
import {addSound} from "../ark-moment-clips/sound.mjs";
import {snapScene, voiceClip} from "../ark-moment-clips/voice.mjs";
import {filmLive} from "./film.mjs";
import {bringAboard, readWorld, remountDue, worldAnimals} from "./catch-up.mjs";
import {MAX_POLL_S, napper, nextPause} from "./pace.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const HOME = path.join(os.homedir(), "AnimalDex-work", "ark-snaps");
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = path.resolve(arg("out", path.join(HOME, "runs", stamp)));
const watch = flag("watch");
const poll = Math.min(Math.max(Number(arg("poll", "10")) || 10, 2), 60);
const maxPoll = Math.min(Math.max(Number(arg("max-poll", String(MAX_POLL_S))) || MAX_POLL_S, poll), 60);
const fakeQueue = arg("fake-queue", "");
const exitAfter = Math.max(Number(arg("exit-after", "0")) || 0, 0);
const only = arg("only", "").split(",").map((s) => s.trim()).filter(Boolean).map((entry) => {
    // (SNAP-ROBUST, a measurement: "…@<ISO time>" shoots that one at that time of the Ark's world.)
    const [pair, atText] = entry.split("@");
    const at = atText ? Date.parse(atText) : null;
    if (atText && !Number.isFinite(at)) throw new Error(`--only: ${atText} is not a time`);
    const [animal, capture, kind, event] = pair.split(":");
    if (!/^[0-9a-f-]{36}$/i.test(animal ?? "") || !/^[0-9a-f-]{36}$/i.test(capture ?? "")) throw new Error(`--only wants <animal id>:<capture id>, got ${pair}`);
    return {voyage_animal_id: animal, capture_id: capture, kind: kind === "pov" || kind === "clip" ? kind : "self", event_id: kind === "clip" && /^[0-9]+$/.test(event ?? "") ? event : null, at};
});
const dry = flag("dry");
/** SNAP-ROBUST: `--no-ladder` shoots the plain photo only, as before the ladder (a measurement's "before"). */
const ladder = !flag("no-ladder");
/** SNAP-ROBUST (a measurement or a check, with --dry): `--force-rung portrait` skips straight to the portrait. */
const forceRung = arg("force-rung", "");
const keepTries = flag("keep-tries");
/** NIGHT-LIGHT (a measurement, with --dry): the stills' light after dark as it was before `night-light.ts`. */
const oldLight = dry && flag("old-light");
const WIDTH = 1080;
const HEIGHT = 1350;
const MAX_BYTES = 300 * 1024;
const BUCKET = "ark-snaps";
const SITE = "https://animaldex.app";
/** SNAP-NEW (measurements, --dry only): a new arrival stood in for, and the old behaviour. */
const leaveOut = dry ? arg("leave-out", "").split(",").map((s) => s.trim()).filter(Boolean) : [];
const catchingUp = !(dry && flag("no-catch-up"));
/** The Ark's read is fetched again (and the page reloaded) this often while watching. */
const REFRESH_MS = 30 * 60_000;

const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (node --env-file=…)");
const authHeaders = {apikey: serviceKey, Authorization: `Bearer ${serviceKey}`};

async function rest(pathAndQuery, init = {}) {
    const response = await fetch(`${supabaseUrl}/rest/v1/${pathAndQuery}`, {...init, headers: {...authHeaders, "Content-Type": "application/json", ...(init.headers ?? {})}});
    const text = await response.text();
    if (!response.ok) throw new Error(`rest ${pathAndQuery.split("?")[0]} ${response.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
}
const rpc = (fn, args) => rest(`rpc/${fn}`, {method: "POST", body: JSON.stringify(args)});

function run(command, args) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: ["ignore", "pipe", "pipe"]});
        let err = "";
        let text = "";
        child.stdout.on("data", (chunk) => (text += chunk));
        child.stderr.on("data", (chunk) => (err += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(text) : reject(new Error(`${command} exited ${code}: ${err.trim().slice(-400)}`))));
    });
}

/** Storage objects removed (older stills, gone animals). Best effort: a failure is logged, never fatal. */
async function removeObjects(paths) {
    if (!paths.length) return;
    const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}`, {method: "DELETE", headers: {...authHeaders, "Content-Type": "application/json"}, body: JSON.stringify({prefixes: paths})}).catch((error) => ({ok: false, status: String(error)}));
    log(response.ok ? `  removed ${paths.length} old file(s)` : `  could not remove ${paths.length} old file(s): ${response.status}`);
}

// ---------------------------------------------------------------- who
mkdirSync(out, {recursive: true});
if (!watch && !only.length) throw new Error("--watch or --only is needed (snaps are on demand only)");
const made = [];
const skipped = [];
const timings = [];

/** Its young aboard now, the newest litter first (the scene keeps only those drawn as young and near it). */
async function youngOf(id) {
    const kids = await rest(`voyage_animals?select=id,born_ark_day&status=eq.present&or=(parent_a.eq.${id},parent_b.eq.${id})&order=born_ark_day.desc.nullslast&limit=12`);
    if (!kids.length) return [];
    const newest = kids[0].born_ark_day;
    return kids.filter((kid) => newest === null || Math.abs((kid.born_ark_day ?? 0) - newest) < 0.5).slice(0, 5).map((kid) => kid.id);
}

// ---------------------------------------------------------------- the Ark, as production has it now
const site = path.join(root, ".ark-golden", "ark-snaps");
const data = path.join(out, ".data");
mkdirSync(site, {recursive: true});
mkdirSync(data, {recursive: true});
// SNAP-NEW: the database's own public read first (current the moment an animal lands: computed whenever something it
// shows has changed), the site's route (cached, up to minutes behind) when that fails.
const freshWorld = () => readWorld([
    ["voyage_public_v2", () => rest("rpc/voyage_public_v2", {method: "POST", body: JSON.stringify({p_voyage: "first"}), signal: AbortSignal.timeout(20_000)})],
    ["/api/ark/voyage", async () => {
        const response = await fetch(`${SITE}/api/ark/voyage`, {headers: {"User-Agent": "AnimalDex-ark-snaps"}, signal: AbortSignal.timeout(30_000)});
        if (!response.ok) throw new Error(`${response.status}`);
        return response.json();
    }],
]);
const keepWorld = (world) => writeFileSync(path.join(data, "voyage.json"), JSON.stringify(world));
async function fetchVoyage() {
    keepWorld((await freshWorld()).world);
}
await fetchVoyage();
if (leaveOut.length) {
    const world = JSON.parse(readFileSync(path.join(data, "voyage.json"), "utf8"));
    const snapshot = world.snapshot ?? world;
    snapshot.animals = worldAnimals(world).filter((animal) => !leaveOut.includes(animal.id));
    keepWorld(world);
    log(`the first read leaves out ${leaveOut.length} animal(s), as if not yet arrived`);
}

// The words beside a still (`src/lib/ark-snaps/state.ts`), bundled for node here.
await build({entryPoints: [path.join(root, "src/lib/ark-snaps/state.ts")], outfile: path.join(site, "state.mjs"), bundle: true, format: "esm", platform: "node", target: ["node20"], logLevel: "warning"});
const {arkSnapState, arkSnapSight, arkSnapPersonState} = await import(pathToFileURL(path.join(site, "state.mjs")).href);

if (!existsSync(path.join(root, "public", "ark", "ark-town-worker.js"))) throw new Error("public/ark has no workers: run `node scripts/build-ark-bundle.mjs` first");
await build({entryPoints: [path.join(root, "scripts/ark-moment-clips/clip-entry.ts")], outfile: path.join(site, "clips.js"), bundle: true, format: "iife", platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"), define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify(readFileSync(path.join(root, "public/ark/ark-version.txt"), "utf8").trim()), "process.env.ARK_GPU": JSON.stringify("webgl")}, banner: {js: "var process = globalThis.process || {env: {}};"}, loader: {".json": "json"}, logLevel: "warning"});
writeFileSync(path.join(site, "clips.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark snaps</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./clips.js"></script></body></html>`);
const TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".glb": "model/gltf-binary", ".bin": "application/octet-stream"};
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : url.pathname.startsWith("/data/") ? data : site;
    const rel = url.pathname.startsWith("/data/") ? url.pathname.slice(6) : path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, "") || "clips.html";
    const file = path.join(folder, rel);
    if (!file.startsWith(folder) || !existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
    response.writeHead(200, {"Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
// SNAP-ROBUST: `--at <ISO time>` (a measurement, with --only --dry): the Ark's world at that time, not now.
const atIso = arg("at", "");
const atMs = atIso ? Date.parse(atIso) : NaN;
if (atIso && !Number.isFinite(atMs)) throw new Error(`--at wants an ISO time, got ${atIso}`);
const pageUrl = `http://127.0.0.1:${server.address().port}/clips.html?quality=high${Number.isFinite(atMs) ? `&at=${atMs}` : ""}`;

/** The frame as a JPEG of at most 300 KB at 1080×1350 (re-encoded, the quality stepped down until it fits). */
async function fit(bytes, file) {
    const raw = file.replace(/\.jpg$/, "-raw.jpg");
    writeFileSync(raw, bytes);
    for (const q of [3, 4, 5, 6, 7, 8, 10, 12]) {
        await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-vf", `scale=${WIDTH}:${HEIGHT}:flags=lanczos`, "-q:v", String(q), "-pix_fmt", "yuvj420p", file]);
        if (statSync(file).size <= MAX_BYTES) break;
    }
    const probe = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "json", file]));
    const s = probe.streams?.[0];
    const bytesOut = statSync(file).size;
    if (s?.codec_name !== "mjpeg" || s.width !== WIDTH || s.height !== HEIGHT || bytesOut > MAX_BYTES) {
        throw new Error(`off-brief still: ${s?.codec_name} ${s?.width}×${s?.height} ${bytesOut} bytes`);
    }
    return bytesOut;
}

const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
const flags = ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"];
let browser;
try {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: flags});
} catch {
    browser = await chromium.launch({channel: "chrome", headless: true, args: flags});
}
const started = Date.now();

/** The page, mounted (or mounted again on a fresh read). */
async function openArk(page) {
    const t0 = Date.now();
    await page.goto(pageUrl, {waitUntil: "domcontentloaded", timeout: 180_000});
    await page.waitForFunction(() => window.__clips?.ready || window.__clipsError, null, {timeout: 600_000, polling: 500});
    const failed = await page.evaluate(() => window.__clipsError ?? null);
    if (failed) throw new Error(`the page failed: ${failed}`);
    if (oldLight) await page.evaluate(() => window.__clips.setOldLight(true));
    log(`mounted in ${((Date.now() - t0) / 1000).toFixed(1)} s:`, JSON.stringify(await page.evaluate(() => window.__clips.counts())));
}

/** FRIENDS-TOGETHER: its live friends on the Ark (a friend tie: `voyage_ties` score 20 or more, not gone, first-hand), best first. */
async function friendsOf(id) {
    const rows = await rest(`voyage_ties?select=other_id,score&animal_id=eq.${id}&gone_day=is.null&score=gte.20&or=(depth.is.null,depth.eq.0)&order=score.desc&limit=4`).catch(() => []);
    return (Array.isArray(rows) ? rows : []).map((r) => r.other_id).filter((x) => typeof x === "string");
}

/** One animal shot: its still (fitted), the scene's state, and, unless dry, uploaded and recorded. Throws why not. */
/** A film over 3 MB is encoded again at a lower quality (CRF 26, 28, 30, 32; its sound copied) until it fits; null if never. */
async function fitFilm(file) {
    const LIMIT = 3 * 1024 * 1024;
    if (statSync(file).size <= LIMIT) return statSync(file).size;
    const smaller = file.replace(/\.mp4$/, "-fit.mp4");
    for (const crf of [26, 28, 30, 32]) {
        await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-c:v", "libx264", "-preset", "slow", "-crf", String(crf), "-maxrate", "2000k", "-bufsize", "4000k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-c:a", "copy", "-movflags", "+faststart", smaller]);
        if (statSync(smaller).size <= LIMIT) {
            copyFileSync(smaller, file);
            log(`  film encoded again at CRF ${crf}: ${(statSync(file).size / 1048576).toFixed(2)} MB`);
            return statSync(file).size;
        }
    }
    return null;
}

/**
 * A short live film of the animal (kind "clip", no event): ARK-CLIPS (owner 2026-12-19), `film.mjs`: the still's own
 * checked view, followed for 6 s at the stills' 4:5, its place when it cannot be seen, real sound, at most 2 MB.
 */
const filmContext = () => ({rpc, run, log, out, dry, youngOf, arkSnapState, removeObjects, supabaseUrl, authHeaders, bucket: BUCKET});

/**
 * A film of a recorded event (kind "clip" with an event): the replay harness (`scripts/ark-replay-shots.mjs`, the path
 * the moment clips' deaths use, `death.mjs`) acts the event of the public log again at its own time, from this run's
 * read; the clip is cut around the act (just before it to its end, 6–9 s), the animal drawn in most of it; real sound.
 * A separate page load, so it takes minutes, not seconds.
 */
async function shootReplay(item, t0) {
    const id = item.voyage_animal_id;
    const eventId = Number(item.event_id);
    const name = `${id.slice(0, 8)}-replay-${eventId}`;
    const [event] = await rest(`voyage_events?select=id,at,kind,species_profile_id&id=eq.${eventId}`);
    if (!event) throw new Error(`event ${eventId} not found`);
    const dir = path.join(out, `.replay-${eventId}`);
    mkdirSync(dir, {recursive: true});
    copyFileSync(path.join(data, "voyage.json"), path.join(dir, "voyage.json"));
    const since = new Date(Date.parse(event.at) - 10 * 60_000).toISOString();
    const response = await fetch(`${SITE}/api/ark/events?since=${encodeURIComponent(since)}`, {headers: {"User-Agent": "AnimalDex-ark-snaps"}});
    if (!response.ok) throw new Error(`/api/ark/events ${response.status}`);
    writeFileSync(path.join(dir, "events.json"), Buffer.from(await response.arrayBuffer()));
    await run(process.execPath, [path.join(root, "scripts/ark-replay-shots.mjs"), "--data", dir, "--out", dir, "--events", String(eventId), "--kinds", event.kind, "--width", "1080", "--height", "1920", "--step", "1"]);
    const summary = JSON.parse(readFileSync(path.join(dir, `summary-${eventId}.json`), "utf8"));
    const entry = summary.events.find((e) => e.marks);
    const raw = entry ? path.join(dir, `${entry.name}.mp4`) : null;
    if (!entry || !raw || !existsSync(raw) || !entry.report?.acted) throw new Error(`the replay did not act: ${(summary.errors?.[0] ?? entry?.report?.reason ?? "no entry").toString().slice(0, 160)}`);
    const shown = entry.report.seen?.[id];
    // (The harness's `seen` is the share of the replay's samples the animal was drawn in, in percent.)
    const share = shown && typeof shown.shown === "number" ? (shown.frames ? shown.shown / shown.frames : shown.shown / 100) : 0;
    if (share < 0.6) throw new Error(`the animal was drawn in ${(share * 100).toFixed(0)}% of the replay`);
    const marks = entry.marks;
    const cut = (entry.report.cuts ?? []).map((c) => c.at).filter((t) => t > marks.act).sort((a, b) => a - b)[0];
    let end = Math.min(cut !== undefined ? cut - 0.1 : marks.actEnd, marks.actEnd + 1, marks.total - 0.1);
    let start = Math.max(marks.act - 1, 0);
    if (end - start > 9) end = start + 9;
    if (end - start < 6) start = Math.max(end - 6, 0);
    if (end - start < 4) throw new Error("the act is too short to film");
    const silent = path.join(out, `${name}-silent.mp4`);
    const file = path.join(out, `${name}.mp4`);
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(start), "-to", String(end), "-i", raw, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-maxrate", "2400k", "-bufsize", "4800k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-movflags", "+faststart", silent]);
    const zone = entry.plan?.cast?.find((c) => c.id === id)?.zone ?? null;
    // CLIP-VOICES (owner 12-20: every clip has dialogue): the animal speaks about the replayed event (voice.mjs).
    let speech = null;
    try {
        speech = await voiceClip({seconds: end - start, scene: await snapScene({speciesId: event.species_profile_id, event: event.kind, zone, dark: 0, seconds: end - start}), out: path.join(out, `${name}-voice`), log, clip: `snap-replay:${id}|${eventId}`});
    } catch (error) {
        log(`  replay: no voice (${error instanceof Error ? error.message.slice(0, 120) : error})`);
    }
    const sound = await addSound({file: silent, out: file, kind: event.kind === "meal" ? "your_young" : "snap", zone, featured: event.species_profile_id, other: null, death: null, seed: `${id}|${eventId}`, speech, log});
    const posterFile = file.replace(/\.mp4$/, ".jpg");
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(start + (end - start) * 0.4), "-i", raw, "-frames:v", "1", "-q:v", "4", posterFile]);
    const bytes = await fitFilm(file);
    if (bytes === null) throw new Error(`over 3 MB even at CRF 32`);
    const seconds = Math.round((end - start) * 100) / 100;
    const state = {activity: event.kind === "meal" ? "eating" : event.kind === "escaped" ? "alert" : event.kind === "mated" ? "moving" : "with_young", place_words: "", near: [], hour: entry.report.hour ?? 12, island: entry.plan?.cast?.find((c) => c.id === id)?.island === "town" ? "town" : "wild", event: {id: String(eventId), kind: event.kind, at: event.at}};
    const takenAt = new Date().toISOString();
    const result = {voyage_animal_id: id, capture_id: item.capture_id, kind: "clip", event_id: String(eventId), file: posterFile, video: file, seconds, bytes, seen: Math.round(share * 100) / 100, sound, taken_at: takenAt, state, shoot_ms: Date.now() - t0, id: null, url: null};
    log(`  replay of ${event.kind} ${eventId}: ${(bytes / 1048576).toFixed(2)} MB, ${seconds} s (${start}–${end} of the act), drawn ${(share * 100).toFixed(0)}%, in ${(result.shoot_ms / 1000).toFixed(0)} s`);
    if (!dry) {
        const stem = `${takenAt.slice(0, 10)}/${id}-${createHash("sha1").update(`${id}|replay|${eventId}|${Date.now()}`).digest("hex").slice(0, 8)}`;
        const files = [[file, `${stem}.mp4`, "video/mp4"], [posterFile, `${stem}.jpg`, "image/jpeg"], ...(speech ? [[speech.wordsFile, `${stem}.words.json`, "application/json"], [speech.vttFile, `${stem}.vtt`, "text/vtt"]] : [])];
        for (const [local, objectName, type] of files) {
            const up = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(local)});
            if (!up.ok) throw new Error(`upload ${objectName} ${up.status}: ${(await up.text()).slice(0, 200)}`);
        }
        const recorded = await rpc("ark_snap_record_v1", {p_capture: item.capture_id, p_animal: id, p_taken_at: takenAt, p_image_path: `${stem}.jpg`, p_width: 1080, p_height: 1920, p_state: state, p_kind: "clip", p_video_path: `${stem}.mp4`, p_seconds: seconds, p_event: eventId});
        result.id = recorded?.id ?? null;
        await removeObjects(Array.isArray(recorded?.pruned) ? recorded.pruned : []);
    }
    return result;
}

/** A miss the page could not take: a second page is wanted now, not at the half hour (`remountDue`). */
let remountWanted = false;

/** SNAP-NEW: the asked animal in the page's world before anything is shot of it (`catch-up.mjs`). */
async function ensureAboard(page, item) {
    const id = item.voyage_animal_id;
    if (!catchingUp) return {state: "aboard", slug: null};
    const t0 = Date.now();
    const result = await bringAboard({
        id,
        has: (a) => page.evaluate((x) => window.__clips.has(x), a),
        read: async () => (await freshWorld()).world,
        keep: keepWorld,
        update: (world, ids) => page.evaluate(([w, i]) => window.__clips.update(w, i), [world, ids]),
    });
    if (result.state !== "aboard") log(`  new since the page's read: ${result.state}${result.why ? ` (${result.why.slice(0, 200)})` : ""} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (result.state === "missed") remountWanted = true;
    return result;
}

async function shoot(page, item) {
    const aboard = await ensureAboard(page, item);
    if (item.kind === "clip" && item.event_id) return shootReplay(item, Date.now());
    if (item.kind === "clip") {
        const entry = await filmLive(page, item, filmContext());
        // (A second ask for a film of it within 90 s is answered with this one, as stills are: `take`.)
        if (entry.id) lastShot.set(`${item.voyage_animal_id}|clip`, {id: entry.id, at: Date.now()});
        return entry;
    }
    const id = item.voyage_animal_id;
    // (SNAP-NEW: a person has no scene entry and no animal model: their own path, never the portrait.)
    if (await page.evaluate((a) => window.__clips.isPerson(a), id).catch(() => null)) return shootPerson(page, item);
    const name = `${id.slice(0, 8)}${item.at ? `-${new Date(item.at).toISOString().slice(5, 19).replace(/[-:]/g, "")}` : ""}`;
    const t0 = Date.now();
    await page.evaluate((t) => window.__clips.setClock?.(t), item.at ?? null);
    const kids = await youngOf(id);
    const withIds = kids.length ? await page.evaluate((ids) => window.__clips.juvenile(ids), kids) : [];
    const friendIds = await friendsOf(id);
    const prepared = await page.evaluate(([t, secs, o]) => window.__clips.prepare(t, secs, o), [{animalId: id, withIds, speciesProfileId: null, zone: null, wide: false}, 1, ladder ? {shownWait: 8000} : {}]);
    // FRIENDS-TOGETHER (owner 2026-12-19: "animals could work together as friends like they stick around each other in the ark
    // and you can see them in snaps"): its friends drawn within 30 m are in its world (the words); the nearest one close
    // enough to share the picture with it (within 12 m, or 8 of its lengths) is framed with it ("me and my friend").
    const friendsNear = friendIds.length ? await page.evaluate(([a, f]) => window.__clips.friendsNear(a, f, 30), [id, friendIds]).catch(() => []) : [];
    const ownLength = prepared.subject?.length ?? 0.5;
    const framedFriend = friendsNear.find((f) => f.d <= Math.max(12, ownLength * 8)) ?? null;
    if (framedFriend && prepared.shot) prepared.shot.with = [...(prepared.shot.with ?? []), framedFriend.id];
    if (friendsNear.length) log(`  friends near: ${friendsNear.map((f) => `${f.name} ${f.d} m${f === framedFriend ? " (framed)" : ""}`).join(", ")}`);
    const shot = prepared.shot;
    const kind = item.kind === "pov" ? "pov" : "self";
    if (forceRung === "portrait" && dry) {
        await page.evaluate(() => window.__clips.end());
        return lastResort(page, item, t0, name, "forced", prepared, [], {skipEarlier: true, slug: aboard.slug});
    }
    if (shot.mode !== "animal" || shot.subject !== id) {
        await page.evaluate(() => window.__clips.end());
        const why = `not drawn in the scene (${shot.why})`;
        // SNAP-ROBUST: a promised photo still comes: its last real photo of today, else a portrait (`lastResort`).
        if (ladder && kind === "self") return lastResort(page, item, t0, name, why, prepared, [], {slug: aboard.slug});
        throw new Error(why);
    }
    log(`  shot: ${shot.zone ?? "-"} on the ${shot.island} island, ${shot.with.length} young in frame; hour ${prepared.hour}, dark ${prepared.dark}`);
    // (A float or a missing shadow: what is drawn under it, for the log.)
    const under = await page.evaluate((a) => window.__clips.under(a), id).catch(() => null);
    if (under) log(`  under: ground gap ${under.drawnGround} m; hits ${JSON.stringify((under.hits ?? []).slice(0, 3))}`);
    // What is in its sight now, with how each is to it (its young; the Ark's food links between its kind and theirs).
    const about = await page.evaluate(([a, w]) => window.__clips.about(a, w), [id, shot.with]);
    if (!about) {
        await page.evaluate(() => window.__clips.end());
        throw new Error("gone from the scene while shot");
    }
    const kindsAhead = [...new Set((about.ahead ?? []).map((thing) => thing.species).filter(Boolean))];
    let hunts = [];
    let huntedBy = [];
    if (kindsAhead.length && about.species) {
        const links = await rest(`voyage_food_links?select=predator,prey&or=(and(predator.eq.${about.species},prey.in.(${kindsAhead.join(",")})),and(prey.eq.${about.species},predator.in.(${kindsAhead.join(",")})))`).catch(() => []);
        hunts = links.filter((l) => l.predator === about.species).map((l) => l.prey);
        huntedBy = links.filter((l) => l.prey === about.species).map((l) => l.predator);
    }
    const seen = arkSnapSight(about, {young: kids, hunts, huntedBy, dark: prepared.dark, friends: friendsNear.map((f) => ({...f, framed: f === framedFriend}))});
    // The phone photo (self: the scene's photo mode, up to three angles; pov: from its own eyes, up to three headings),
    // each checked, the best kept (`clip-entry.ts` snap / pov).
    const logTries = (label, result) => {
        if (keepTries) {
            for (const t of result.tries ?? []) writeFileSync(path.join(out, `${name}-${label}-try${t.index}.jpg`), Buffer.from(t.image.slice(t.image.indexOf(",") + 1), "base64"));
        }
        const triesLog = (result.tries ?? []).map(({image, ...t}) => t);
        log(`  ${label} tries: ${triesLog.map((t) => `#${t.index} ${t.score} ${t.why.join("/") || "ok"} fill ${t.fill ?? "-"} hidden ${t.hidden ?? "-"} moved ${t.moved ?? "-"} sharp ${t.sharp} light ${t.light} gain ${t.gain ?? "-"}${t.macro ? ` macro ${t.macro} m at ${t.real} m (asked ${t.distance}) feet ${t.feet ?? "-"} front ${t.front ?? "-"}` : ""}`).join(" | ")}${label === kind ? `; drawn ${JSON.stringify(result.drawn ?? null)}` : ""}${label === "pov" ? `; looking at ${seen.lookAt ?? "ahead"}` : ""}`);
        return triesLog;
    };
    const whyOf = (triesLog, result) => triesLog.map((t) => t.why.join("/")).join(" | ") || result.error || "no tries";
    // The phone photo (self: the scene's photo mode, up to eight angles; pov: from its own eyes, up to three headings),
    // each checked, the best kept (`clip-entry.ts` snap / pov).
    let snapped = kind === "pov"
        ? await page.evaluate(([a, l]) => window.__clips.pov(a, l), [id, seen.lookAt])
        : await page.evaluate(([a, w, o]) => window.__clips.snap(a, w, o), [id, shot.with, ladder ? {} : {legacy: true}]);
    let triesLog = logTries(kind, snapped);
    const tried = [{rung: "photo", why: snapped.best ? null : whyOf(triesLog, snapped)}];
    let shown = null;
    // SNAP-ROBUST (owner 2026-12-19, "need to make this more robust / reliable"; the American Badger in its burrow): when
    // no angle shows it, the ladder, by the real reason. Each rung is honest about what it shows (`shown`, state.ts).
    if (!snapped.best && ladder && kind === "self") {
        const n = Math.max(triesLog.length, 1);
        const hiddenShare = triesLog.filter((t) => t.why.some((w) => w.startsWith("hidden") || w === "not in the picture" || w === "under the surface")).length / n;
        const dark = triesLog.some((t) => t.why.some((w) => /^dark \d/.test(w)));
        const where = await page.evaluate((a) => window.__clips.whereabouts(a), id).catch(() => null);
        log(`  ladder: hidden ${(hiddenShare * 100).toFixed(0)}%${dark ? ", too dark" : ""}; ${JSON.stringify(where)}`);
        const rung = async (label, run, as) => {
            if (snapped.best) return;
            const result = await page.evaluate(run.fn, run.args).catch((error) => ({error: String(error).slice(0, 200), tries: []}));
            const log2 = logTries(label, result);
            tried.push({rung: label, why: result.best ? null : whyOf(log2, result)});
            if (result.best) {
                snapped = {...result, drawn: result.drawn ?? snapped.drawn};
                triesLog = log2;
                shown = as;
            }
        };
        const snapWith = (opts) => ({fn: ([a, w, o]) => window.__clips.snap(a, w, o), args: [id, shot.with, opts]});
        const placeOf = (as, stops = 0) => ({fn: ([a, r, st]) => window.__clips.place(a, r, st), args: [id, as, stops]});
        // 1. Gone under its ground (into its burrow or den, or down an underground one's tunnel): the cutaway shows it
        //    down there; else the way in, where it is.
        if (where?.below) {
            await rung("burrow", snapWith({angles: "low", cutaway: true}), "burrow");
            await rung("den", placeOf("den"), "den");
        }
        // 2. Under the water: down at its depth looking up at it; else the surface over it.
        if ((where?.under ?? 0) > 0.15 && hiddenShare >= 0.5) {
            await rung("under", snapWith({angles: "under"}), null);
            await rung("water", placeOf("water"), "water");
        }
        // 3. Hidden by plants or rocks: nearer and lower, all round it, and from straight above.
        if (hiddenShare >= 0.5) await rung("close", snapWith({angles: "close"}), null);
        // 4. Too dark (the night's own lift was not enough): brighter, the same low angles.
        if (dark) await rung("bright", snapWith({angles: "low", stops: 1.5}), null);
        // 4b. Framed with its young and one of them far or off the picture ("small 0.00"): it alone.
        if (shot.with.length && triesLog.some((t) => t.why.some((w) => /^small|^too close/.test(w)))) {
            await rung("alone", {fn: ([a, o]) => window.__clips.snap(a, [], o), args: [id, {}]}, null);
        }
        // 5. Its spot, from a little way back (it is there, out of sight), brighter at night if needed.
        await rung("spot", placeOf("spot"), "spot");
        if (dark) await rung("spot-bright", placeOf("spot", 1.5), "spot");
    }
    await page.evaluate(() => window.__clips.end());
    if (!snapped.best) {
        const why = `no angle passed: ${tried.map((t) => `${t.rung}: ${t.why}`).join(" || ")}`.slice(0, 900);
        if (ladder && kind === "self") return lastResort(page, item, t0, name, why, prepared, tried, {slug: aboard.slug});
        throw new Error(why);
    }
    const pick = {bytes: Buffer.from(snapped.best.image.slice(snapped.best.image.indexOf(",") + 1), "base64"), index: snapped.best.index, hidden: triesLog[snapped.best.index]?.hidden ?? null};
    // The words are what the picture shows: the scene's drawn action first (`state.ts`).
    about.drawn = snapped.drawn ?? await page.evaluate((a) => window.__clips.drawn(a), id).catch(() => null);
    // (FRIENDS-TOGETHER: the friend is in the photo only when the photo that passed framed it: not its place, not the
    // ladder's "alone" rung.)
    if (framedFriend && (shown || tried[tried.length - 1]?.rung === "alone")) {
        for (const thing of seen.sight.in_sight ?? []) if (thing.relation === "your friend, in the photo") thing.relation = "your friend";
    }
    const state = arkSnapState(about, {young: shown ? 0 : shot.with.filter((w) => w !== framedFriend?.id).length, dark: prepared.dark, sight: shown ? {...seen.sight, shown} : seen.sight});
    // (Not a picture of it: whether its pose reads is not a question.)
    if (shown && shown !== "burrow") delete state.pose_reads;
    const entry = await keepStill({item, kind, name, pick, state, t0, extra: {look_at: kind === "pov" ? seen.lookAt : null, tries: triesLog, world: prepared.world, about, rung: shown ?? (tried.length > 1 ? tried[tried.length - 1].rung : "photo"), shown, ladder: tried}});
    return entry;
}

/**
 * SNAP-NEW, a person: the town's own figure of them, where it is now (`person`, `clip-entry.ts`). Not drawn (at work,
 * away): their last photo of today, else no picture, said plainly. There is no model to stand in and none is made up.
 */
async function shootPerson(page, item) {
    // (No view from their eyes and no film of a person: a view's request is answered with their photo, `take`.)
    if (item.kind === "pov" || item.kind === "clip") throw new Error(`no ${item.kind} of a person`);
    const id = item.voyage_animal_id;
    const t0 = Date.now();
    const name = `${id.slice(0, 8)}${item.at ? `-${new Date(item.at).toISOString().slice(5, 19).replace(/[-:]/g, "")}` : ""}`;
    await page.evaluate((t) => window.__clips.setClock?.(t), item.at ?? null);
    const snapped = await page.evaluate((a) => window.__clips.person(a), id);
    const hourNow = await page.evaluate(() => window.__clips.hourNow());
    await page.evaluate(() => window.__clips.end());
    const tries = (snapped.tries ?? []).map(({image, ...t}) => t);
    if (keepTries) for (const t of snapped.tries ?? []) writeFileSync(path.join(out, `${name}-person-try${t.index}.jpg`), Buffer.from(t.image.slice(t.image.indexOf(",") + 1), "base64"));
    log(`  person (${snapped.what ?? "-"}, ${snapped.pose ?? "-"}) tries: ${tries.map((t) => `#${t.index} ${t.score} ${t.why.join("/") || "ok"} hidden ${t.hidden ?? "-"} light ${t.light} gain ${t.gain ?? "-"}`).join(" | ") || snapped.error}`);
    if (!snapped.best) {
        const why = `no photo of this person: ${snapped.error ?? tries.map((t) => t.why.join("/")).join(" | ")}`.slice(0, 300);
        return lastResort(page, item, t0, name, why, hourNow, [], {portrait: false});
    }
    const pick = {bytes: Buffer.from(snapped.best.image.slice(snapped.best.image.indexOf(",") + 1), "base64"), index: snapped.best.index, hidden: tries[snapped.best.index]?.hidden ?? null};
    const state = arkSnapPersonState(snapped, hourNow);
    return keepStill({item, kind: "self", name, pick, state, t0, extra: {tries, rung: "person", shown: null}});
}

/** A still fitted, and unless dry, uploaded and recorded (it answers every open request for its animal and kind). */
async function keepStill({item, kind, name, pick, state, t0, extra}) {
    const id = item.voyage_animal_id;
    const file = path.join(out, `${name}-${extra.shown ?? kind}-${Date.now()}.jpg`);
    const bytes = await fit(pick.bytes, file);
    const takenAt = new Date().toISOString();
    const entry = {voyage_animal_id: id, capture_id: item.capture_id, kind, file, bytes, angle: pick.index, hidden: pick.hidden, taken_at: takenAt, state, shoot_ms: Date.now() - t0, id: null, url: null, ...extra};
    log(`  still${extra.shown ? ` (${extra.shown})` : ""} ${(bytes / 1024).toFixed(0)} KB in ${(entry.shoot_ms / 1000).toFixed(1)} s, angle ${pick.index}, ${JSON.stringify(state)}`);
    if (!dry) {
        const objectName = `${takenAt.slice(0, 10)}/${id}-${createHash("sha1").update(`${id}|${Date.now()}`).digest("hex").slice(0, 8)}.jpg`;
        const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": "image/jpeg", "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(file)});
        if (!response.ok) throw new Error(`upload ${objectName} ${response.status}: ${(await response.text()).slice(0, 200)}`);
        // One still per animal and kind: this row replaces the last one, whose file goes in the same step.
        const recorded = await rpc("ark_snap_record_v1", {p_capture: item.capture_id, p_animal: id, p_taken_at: takenAt, p_image_path: objectName, p_width: WIDTH, p_height: HEIGHT, p_state: state, p_kind: kind});
        entry.id = recorded?.id ?? null;
        entry.url = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${objectName}`;
        await removeObjects(Array.isArray(recorded?.pruned) ? recorded.pruned : []);
        log(`  uploaded; snap ${entry.id}`);
        if (entry.id) lastShot.set(`${id}|${kind}`, {id: entry.id, at: Date.now()});
    }
    return entry;
}

/**
 * SNAP-ROBUST, the ladder's end, when nothing of it or its spot could be shot (not drawn, or every rung failed): its
 * last real photo if it is under 24 hours old (the app's caption says how old: "On the Ark · 3 hours ago"; no new row,
 * its requests answered with it), else a portrait of its kind from its own rig at the Ark's landing (`shown: portrait`).
 * Throws only when even the portrait could not be taken.
 */
async function lastResort(page, item, t0, name, why, prepared, tried = [], {skipEarlier = false, slug: freshSlug = null, portrait = true} = {}) {
    const id = item.voyage_animal_id;
    log(`  ${why.slice(0, 240)}: its last photo of today, else a portrait`);
    const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const [earlier] = skipEarlier ? [] : await rest(`ark_snaps?select=id,taken_at,state,image_path&voyage_animal_id=eq.${id}&kind=eq.self&taken_at=gt.${since}&order=taken_at.desc&limit=1`).catch(() => []);
    const shownBefore = earlier?.state?.sight?.shown ?? null;
    if (earlier && (!shownBefore || shownBefore === "burrow")) {
        const entry = {voyage_animal_id: id, capture_id: item.capture_id, kind: "self", file: null, reused: earlier.id, taken_at: earlier.taken_at, state: earlier.state, shoot_ms: Date.now() - t0, id: earlier.id, url: `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${earlier.image_path}`, rung: "earlier", shown: "earlier", ladder: [...tried, {rung: "earlier", why: null}]};
        log(`  earlier: its photo from ${earlier.taken_at} (snap ${earlier.id})`);
        if (!dry && !fakeQueue) {
            await rest(`ark_snap_requests?voyage_animal_id=eq.${id}&kind=eq.self&status=eq.queued`, {method: "PATCH", headers: {Prefer: "return=minimal"}, body: JSON.stringify({status: "done", snap_id: earlier.id, done_at: new Date().toISOString(), error: `answered by its photo from ${earlier.taken_at}: ${why}`.slice(0, 300)})});
        }
        return entry;
    }
    if (!portrait) throw new Error(why);
    // (SNAP-NEW: one the page could not take still has its model from the fresh read.)
    const slug = (await page.evaluate((a) => window.__clips.slugOf(a), id).catch(() => null)) ?? freshSlug;
    if (!slug) throw new Error(`${why} | no photo of today, no portrait (its model is not known)`.slice(0, 900));
    const result = await page.evaluate((s) => window.__clips.portrait(s), slug).catch((error) => ({error: String(error).slice(0, 200), tries: []}));
    await page.evaluate(() => window.__clips.end()).catch(() => undefined);
    const triesLog = (result.tries ?? []).map(({image, ...t}) => t);
    if (keepTries) for (const t of result.tries ?? []) writeFileSync(path.join(out, `${name}-portrait-try${t.index}.jpg`), Buffer.from(t.image.slice(t.image.indexOf(",") + 1), "base64"));
    log(`  portrait tries: ${triesLog.map((t) => `#${t.index} ${t.score} ${t.why.join("/") || "ok"}`).join(" | ") || result.error}`);
    if (!result.best) throw new Error(`${why} | portrait: ${triesLog.map((t) => t.why.join("/")).join(" | ") || result.error}`.slice(0, 900));
    const hour = typeof prepared?.hour === "number" ? Math.round(prepared.hour * 10) / 10 : 12;
    const dark = typeof prepared?.dark === "number" ? prepared.dark : 0;
    const state = {activity: "awake", place_words: "the Ark's landing", near: [], hour, island: "wild", ...(dark > 0.5 ? {dark: true} : {}), sight: {light: dark > 0.66 ? "night" : dark > 0.25 ? "dusk" : "day", shown: "portrait"}};
    const pick = {bytes: Buffer.from(result.best.image.slice(result.best.image.indexOf(",") + 1), "base64"), index: result.best.index, hidden: null};
    return keepStill({item, kind: "self", name, pick, state, t0, extra: {tries: triesLog, rung: "portrait", shown: "portrait", ladder: [...tried, {rung: "earlier", why: earlier ? `its newest is a ${shownBefore}` : "none in 24 h"}, {rung: "portrait", why: null}]}});
}

/** SNAP-ROBUST: the stills this watcher recorded, by animal and kind, for the requests that come in right after one. */
const lastShot = new Map();

/** The queue: production's (claimed for 2 minutes) or the local fake one. */
const readFake = () => (existsSync(fakeQueue) ? JSON.parse(readFileSync(fakeQueue, "utf8")) : []);
async function claim() {
    if (fakeQueue) {
        const seen = new Set();
        return readFake().filter((r) => r.status === "queued" && !seen.has(`${r.voyage_animal_id}|${r.kind ?? "self"}`) && seen.add(`${r.voyage_animal_id}|${r.kind ?? "self"}`));
    }
    if (dry) return [];
    const rows = await rpc("ark_snap_requests_claim_v1", {p_max: 4});
    return Array.isArray(rows) ? rows : [];
}
async function answer(item, entry, why) {
    if (fakeQueue) {
        const queue = readFake();
        for (const r of queue) {
            if (r.voyage_animal_id !== item.voyage_animal_id || (r.kind ?? "self") !== (item.kind ?? "self") || r.status !== "queued") continue;
            r.status = entry ? "done" : "failed";
            r.ready_at = new Date().toISOString();
            r.ready_ms = Date.parse(r.ready_at) - Date.parse(r.requested_at);
            r.still = entry?.file ?? null;
            r.state = entry?.state ?? null;
            r.why = why ?? null;
            timings.push({voyage_animal_id: r.voyage_animal_id, ready_ms: r.ready_ms, shoot_ms: entry?.shoot_ms ?? null});
        }
        writeFileSync(fakeQueue, JSON.stringify(queue, null, 2));
        return;
    }
    if (!entry && !dry) await rpc("ark_snap_requests_fail_v1", {p_animal: item.voyage_animal_id, p_error: String(why).slice(0, 300), p_kind: item.kind === "pov" || item.kind === "clip" ? item.kind : "self"}).catch(() => undefined);
    if (entry && item.requested_at) timings.push({voyage_animal_id: item.voyage_animal_id, ready_ms: Date.now() - Date.parse(item.requested_at), shoot_ms: entry.shoot_ms});
}

async function take(page, item) {
    log(`— ${item.voyage_animal_id.slice(0, 8)} (card ${item.capture_id.slice(0, 8)}${item.requested_at ? `, asked ${((Date.now() - Date.parse(item.requested_at)) / 1000).toFixed(1)} s ago` : ""})`);
    // SNAP-ROBUST (owner's badger, 2026-12-19: the chat's open and its reply each asked): a request for an animal this
    // watcher shot in the last 90 s is answered with that still, not shot again.
    const kindNow = item.kind === "pov" || item.kind === "clip" ? item.kind : "self";
    // (ARK-CLIPS: a live film too; never a replay, which is of one event.)
    const recent = !item.event_id && !dry && !fakeQueue ? lastShot.get(`${item.voyage_animal_id}|${kindNow}`) : null;
    if (recent && Date.now() - recent.at < 90_000) {
        await rest(`ark_snap_requests?voyage_animal_id=eq.${item.voyage_animal_id}&kind=eq.${kindNow}&status=eq.queued`, {method: "PATCH", headers: {Prefer: "return=minimal"}, body: JSON.stringify({status: "done", snap_id: recent.id, done_at: new Date().toISOString()})}).catch((error) => log(`  dedupe: ${error.message}`));
        log(`  answered by its still from ${((Date.now() - recent.at) / 1000).toFixed(0)} s ago (snap ${recent.id})`);
        return;
    }
    try {
        const entry = await shoot(page, item);
        made.push(entry);
        if (shots && entry.file) {
            copyFileSync(entry.file, path.join(shots, `${item.voyage_animal_id.slice(0, 8)}${entry.kind === "self" ? "" : `-${entry.kind}`}.jpg`));
            if (entry.video) copyFileSync(entry.video, path.join(shots, `${item.voyage_animal_id.slice(0, 8)}-${entry.event_id ? `replay-${entry.event_id}` : "clip"}.mp4`));
        }
        await answer(item, entry, null);
    } catch (error) {
        let why = error instanceof Error ? error.message.slice(0, 300) : String(error);
        await page.evaluate(() => window.__clips?.end?.()).catch(() => undefined);
        // SNAP-FIX (owner 2026-12-19, "twice it said it'd show me but nothing"): a view from its eyes that will not come
        // is answered with a photo of it where it is (the chat promised a picture; one of it is honest), never nothing.
        if (item.kind === "pov") {
            log(`  pov failed (${why.slice(0, 120)}): a photo of it instead`);
            try {
                const entry = await shoot(page, {...item, kind: "self", event_id: null});
                entry.fallback_for = "pov";
                made.push(entry);
                if (!dry && !fakeQueue && entry.id) {
                    await rest(`ark_snap_requests?voyage_animal_id=eq.${item.voyage_animal_id}&kind=eq.pov&status=eq.queued`, {method: "PATCH", headers: {Prefer: "return=minimal"}, body: JSON.stringify({status: "done", snap_id: entry.id, done_at: new Date().toISOString(), error: `pov answered by a photo: ${why}`.slice(0, 300)})});
                    log(`  pov request answered by snap ${entry.id}`);
                }
                if (fakeQueue) await answer(item, entry, null);
                return;
            } catch (second) {
                why = `${why} | then a photo: ${second instanceof Error ? second.message : String(second)}`.slice(0, 300);
                await page.evaluate(() => window.__clips?.end?.()).catch(() => undefined);
            }
        }
        skipped.push({voyage_animal_id: item.voyage_animal_id, kind: item.kind ?? "self", why});
        log(`  skipped: ${why}`);
        await answer(item, null, why);
    }
}

const shots = arg("copy-to", "");
if (shots) mkdirSync(shots, {recursive: true});
let stopping = false;
const nap = napper();
const stop = () => ((stopping = true), nap.wake());
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
try {
    const context = await browser.newContext({viewport: {width: WIDTH, height: HEIGHT}, deviceScaleFactor: 1});
    const newPage = async () => {
        const fresh = await context.newPage();
        fresh.on("console", (m) => {
            if (m.text().startsWith("[clips]") || (m.type() === "error" && !/Failed to load resource/.test(m.text()))) log("page:", m.text().slice(0, 300));
        });
        fresh.on("pageerror", (e) => log("page error:", e.message.slice(0, 300)));
        return fresh;
    };
    let page = await newPage();
    log(`opening ${pageUrl}`);
    await openArk(page);
    let mountedAt = Date.now();
    // SNAP-FIX (2026-12-19): the half-hourly fresh read mounts a second page while the first keeps shooting (a request
    // that came in during a remount used to wait up to five minutes), then the two swap.
    let refreshing = null;
    let tidiedAt = 0;
    if (!watch) {
        for (const item of only) {
            if (stopping) break;
            await take(page, item);
        }
    } else {
        log(`watching the ${fakeQueue ? `local queue ${fakeQueue}` : "queue"} every ${poll} s, up to ${maxPoll} s when quiet`);
        let pauseMs = poll * 1000;
        let askedAt = Date.now();
        while (!stopping) {
            if (!dry && !fakeQueue && Date.now() - tidiedAt > 3_600_000) {
                tidiedAt = Date.now();
                const gone = await rpc("ark_snaps_gone_v1", {p_max: 500}).catch((error) => (log(`gone: ${error.message}`), []));
                await removeObjects(Array.isArray(gone) ? gone : []);
            }
            let failed = false;
            const items = await claim().catch((error) => ((failed = true), log(`queue: ${error.message}`), []));
            if (remountDue({refreshing, wanted: remountWanted, mountedAt, now: Date.now(), every: REFRESH_MS, load: os.loadavg()[0]})) {
                remountWanted = false;
                // A fresh read of who is aboard, on a second page in the background.
                mountedAt = Date.now();
                const slot = {fresh: null, done: false};
                refreshing = slot;
                void (async () => {
                    const fresh = await newPage();
                    try {
                        await fetchVoyage();
                        await openArk(fresh);
                        slot.fresh = fresh;
                    } catch (error) {
                        log(`refresh: ${error instanceof Error ? error.message : String(error)}`);
                        await fresh.close().catch(() => undefined);
                    }
                    slot.done = true;
                })().catch((error) => {
                    log(`refresh: ${error instanceof Error ? error.message : String(error)}`);
                    slot.done = true;
                });
            }
            if (refreshing?.done && !items.length) {
                if (refreshing.fresh) {
                    const old = page;
                    page = refreshing.fresh;
                    await old.close().catch(() => undefined);
                    log("swapped to the freshly mounted page");
                }
                refreshing = null;
            }
            for (const item of items) await take(page, item);
            if (exitAfter && timings.length >= exitAfter) break;
            // (A shot takes a while: the quiet time counts from when the last one ended.)
            if (items.length) askedAt = Date.now();
            else if (!stopping) {
                pauseMs = nextPause({pauseMs, quietMs: Date.now() - askedAt, failed, pollMs: poll * 1000, maxMs: maxPoll * 1000});
                await nap.sleep(pauseMs);
            }
        }
    }
} finally {
    await browser.close().catch(() => undefined);
    server.close();
}
const wall = Math.round((Date.now() - started) / 1000);
writeFileSync(path.join(out, "summary.json"), JSON.stringify({at: new Date().toISOString(), dry, watch, wallSeconds: wall, made, skipped, timings}, null, 2));
log(`${made.length} still(s), ${skipped.length} skipped, ${wall} s. ${path.join(out, "summary.json")}`);
process.exit(0);
