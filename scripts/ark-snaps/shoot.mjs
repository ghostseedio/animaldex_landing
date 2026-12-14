#!/usr/bin/env node
/**
 * Ark snaps (lane snap-srv, owner 2026-12-14; development only, never in the site's bundle). One real still of each
 * owner-held Ark animal whose owner has been talking with it, so in the chat the animal can send them "a selfie": where it
 * really is on the shared Ark, at the real hour, asleep or eating or with its young, as the scene has it. No AI image and
 * no paid API: the same headless Ark the moment clips film (`scripts/ark-moment-clips/record.mjs`, its page
 * `clip-entry.ts`), on production's own read of who is aboard (`/api/ark/voyage`, fetched at the start of the run).
 *
 *   node --env-file=<.env with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY> scripts/ark-snaps/shoot.mjs [options]
 *
 *   --max <n>        stills this run (default 60, at most 60)
 *   --only <a:c,…>   these Ark animals only (voyage animal id : capture id), whoever they are; no due list is read
 *   --dry            shoot only: nothing uploaded, no row changed (the due list is still read, unless --only)
 *   --out <dir>      where stills and the summary go (default ~/AnimalDex-work/ark-snaps/runs/<time>)
 *
 * Which animals (public.ark_snaps_due_v1): owner-held, alive, aboard; their owner talked with them in the last 14 days;
 * while the switch ark_snaps is off only testers' (public.ark_talk_testers); none shot in the last 100 minutes; the oldest
 * still first. A still is kept only when the animal itself was drawn and clearly seen (never one of its kind, never just
 * its zone). Each is one JPEG, 1080×1350, at most 300 KB, a close camera from in front and to one side of it (the clips'
 * framing), its young in the picture when they are near it; at the Ark's night the clips' own lift of the dark.
 * The words stored with it (`src/lib/ark-snaps/state.ts`) are the scene's own state at that moment.
 * After a real run: the newest 3 stills per animal are kept (ark_snap_record_v1 returns the older files, deleted here),
 * and the stills of animals no longer aboard or held are removed (ark_snaps_gone_v1).
 * Needs a GPU (WebGL; a Mac), ffmpeg and playwright-core's Chromium. Runs through heavy.sh (job.sh beside this file).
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const HOME = path.join(os.homedir(), "AnimalDex-work", "ark-snaps");
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = path.resolve(arg("out", path.join(HOME, "runs", stamp)));
const max = Math.min(Math.max(Math.round(Number(arg("max", "60"))) || 60, 1), 60);
const only = arg("only", "").split(",").map((s) => s.trim()).filter(Boolean).map((pair) => {
    const [animal, capture] = pair.split(":");
    if (!/^[0-9a-f-]{36}$/i.test(animal ?? "") || !/^[0-9a-f-]{36}$/i.test(capture ?? "")) throw new Error(`--only wants <animal id>:<capture id>, got ${pair}`);
    return {voyage_animal_id: animal, capture_id: capture, last_taken_at: null};
});
const dry = flag("dry");
const WIDTH = 1080;
const HEIGHT = 1350;
const MAX_BYTES = 300 * 1024;
const BUCKET = "ark-snaps";
const SITE = "https://animaldex.app";
/** Frames shot per animal (the camera settles for two seconds before them, `prepare`); the clearest late one is kept. */
const FRAMES = 36;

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
if (!dry && !only.length) {
    const gone = await rpc("ark_snaps_gone_v1", {p_max: 500}).catch((error) => (log(`gone: ${error.message}`), []));
    await removeObjects(Array.isArray(gone) ? gone : []);
}
const due = (only.length ? only : await rpc("ark_snaps_due_v1", {p_max: max, p_days: 14, p_gap_minutes: 100})).slice(0, max);
log(`${due.length} animal(s) to shoot${dry ? " (dry: nothing uploaded, no row changed)" : ""}`);
const made = [];
const skipped = [];
if (!due.length) {
    writeFileSync(path.join(out, "summary.json"), JSON.stringify({at: new Date().toISOString(), dry, made, skipped, note: "nobody due"}, null, 2));
    process.exit(0);
}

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
const voyageResponse = await fetch(`${SITE}/api/ark/voyage`, {headers: {"User-Agent": "AnimalDex-ark-snaps"}});
if (!voyageResponse.ok) throw new Error(`${SITE}/api/ark/voyage ${voyageResponse.status}`);
writeFileSync(path.join(data, "voyage.json"), Buffer.from(await voyageResponse.arrayBuffer()));

// The words beside a still (`src/lib/ark-snaps/state.ts`), bundled for node here.
await build({entryPoints: [path.join(root, "src/lib/ark-snaps/state.ts")], outfile: path.join(site, "state.mjs"), bundle: true, format: "esm", platform: "node", target: ["node20"], logLevel: "warning"});
const {arkSnapState} = await import(pathToFileURL(path.join(site, "state.mjs")).href);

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
const pageUrl = `http://127.0.0.1:${server.address().port}/clips.html?quality=high`;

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
try {
    const page = await (await browser.newContext({viewport: {width: WIDTH, height: HEIGHT}, deviceScaleFactor: 1})).newPage();
    page.on("console", (m) => {
        if (m.text().startsWith("[clips]") || (m.type() === "error" && !/Failed to load resource/.test(m.text()))) log("page:", m.text().slice(0, 300));
    });
    page.on("pageerror", (e) => log("page error:", e.message.slice(0, 300)));
    log(`opening ${pageUrl}`);
    await page.goto(pageUrl, {waitUntil: "domcontentloaded", timeout: 180_000});
    await page.waitForFunction(() => window.__clips?.ready || window.__clipsError, null, {timeout: 600_000, polling: 500});
    const failed = await page.evaluate(() => window.__clipsError ?? null);
    if (failed) throw new Error(`the page failed: ${failed}`);
    log("mounted:", JSON.stringify(await page.evaluate(() => window.__clips.counts())));

    for (const item of due) {
        const id = item.voyage_animal_id;
        const name = id.slice(0, 8);
        const skip = (why) => {
            skipped.push({voyage_animal_id: id, why});
            log(`  skipped: ${why}`);
        };
        log(`— ${name} (card ${item.capture_id.slice(0, 8)}, last still ${item.last_taken_at ?? "never"})`);
        try {
            const kids = await youngOf(id);
            const withIds = kids.length ? await page.evaluate((ids) => window.__clips.juvenile(ids), kids) : [];
            const prepared = await page.evaluate(([t, secs]) => window.__clips.prepare(t, secs), [{animalId: id, withIds, speciesProfileId: null, zone: null, wide: false}, FRAMES / 30]);
            const shot = prepared.shot;
            if (shot.mode !== "animal" || shot.subject !== id) {
                skip(`not drawn in the scene (${shot.why})`);
                await page.evaluate(() => window.__clips.end());
                continue;
            }
            log(`  shot: ${shot.zone ?? "-"} on the ${shot.island} island, ${shot.with.length} young in frame; hour ${prepared.hour}, dark ${prepared.dark}`);
            // The clearest late frame: the subject in the picture and at most half of it hidden (sampled every 6th frame).
            let best = null;
            let fallback = null;
            for (;;) {
                const frame = await page.evaluate(() => window.__clips.frame(0.95));
                const bytes = Buffer.from(frame.image.slice(frame.image.indexOf(",") + 1), "base64");
                if (frame.seen && frame.hidden !== null && frame.hidden <= 0.5) best = {bytes, index: frame.index, hidden: frame.hidden};
                else if (frame.seen && frame.hidden === null && !best) fallback = {bytes, index: frame.index, hidden: null};
                if (frame.done) break;
            }
            const about = await page.evaluate(([a, w]) => window.__clips.about(a, w), [id, shot.with]);
            await page.evaluate(() => window.__clips.end());
            const pick = best ?? fallback;
            if (!pick || !about) {
                skip(!about ? "gone from the scene while shot" : "never clearly seen (hidden behind plants or out of the picture)");
                continue;
            }
            const state = arkSnapState(about, {young: shot.with.length, dark: prepared.dark});
            const file = path.join(out, `${name}.jpg`);
            const bytes = await fit(pick.bytes, file);
            const takenAt = new Date().toISOString();
            const entry = {voyage_animal_id: id, capture_id: item.capture_id, file, bytes, frame: pick.index, hidden: pick.hidden, taken_at: takenAt, world: prepared.world, state, about, id: null, url: null};
            log(`  still ${(bytes / 1024).toFixed(0)} KB, frame ${pick.index}, ${JSON.stringify(state)}`);
            if (!dry) {
                const day = takenAt.slice(0, 10);
                const objectName = `${day}/${id}-${createHash("sha1").update(`${id}|${Date.now()}`).digest("hex").slice(0, 8)}.jpg`;
                const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": "image/jpeg", "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(file)});
                if (!response.ok) throw new Error(`upload ${objectName} ${response.status}: ${(await response.text()).slice(0, 200)}`);
                const recorded = await rpc("ark_snap_record_v1", {p_capture: item.capture_id, p_animal: id, p_taken_at: takenAt, p_image_path: objectName, p_width: WIDTH, p_height: HEIGHT, p_state: state});
                entry.id = recorded?.id ?? null;
                entry.url = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${objectName}`;
                await removeObjects(Array.isArray(recorded?.pruned) ? recorded.pruned : []);
                log(`  uploaded; snap ${entry.id}`);
            }
            made.push(entry);
        } catch (error) {
            skip(error instanceof Error ? error.message.slice(0, 300) : String(error));
            await page.evaluate(() => window.__clips?.end?.()).catch(() => undefined);
        }
    }
} finally {
    await browser.close().catch(() => undefined);
    server.close();
}
const wall = Math.round((Date.now() - started) / 1000);
writeFileSync(path.join(out, "summary.json"), JSON.stringify({at: new Date().toISOString(), dry, wallSeconds: wall, made, skipped}, null, 2));
const shots = arg("copy-to", "");
if (shots) {
    mkdirSync(shots, {recursive: true});
    for (const entry of made) copyFileSync(entry.file, path.join(shots, path.basename(entry.file)));
}
log(`${made.length} still(s), ${skipped.length} skipped, ${wall} s. ${path.join(out, "summary.json")}`);
process.exit(0);
