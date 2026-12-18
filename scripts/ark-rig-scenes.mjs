#!/usr/bin/env node
/**
 * The rig player's scene recordings (flight, grazing, head look). Builds
 * `src/ark-scene/rig-scenes-entry.ts` into `.ark-golden/rig/` (gitignored),
 * serves it on localhost with the scene's art and a local rig set, and
 * drives Playwright's cached Chromium (playwright-core, an existing dev
 * dependency) through each scene: a video (mp4, from the DevTools screencast
 * and the system's ffmpeg), key frames (png) and every cast animal's rig and
 * head look sampled every 100 ms (json). With --perf, frame intervals and
 * draw counts per tier on the desktop and the phone proxy.
 *
 *   node scripts/ark-rig-scenes.mjs --set <publish dir> --out <dir> [--scenes a,b] [--seconds 22] [--perf] [--device desktop|phone]
 *
 * `--set` is a local rig set's folder (publish_rig.py's output: manifest.json, <slug>/<v>.rig.glb), served as
 * /ark-rig/<--setv, default v3>; every species it does not list falls back to the live v1 set beside the live model set (read only).
 * Nothing is uploaded.
 */

import {execFileSync} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "rig-shots")));
const set = arg("set", null) ? path.resolve(arg("set")) : null;
const seconds = Number(arg("seconds", "22"));
const deviceName = arg("device", "desktop");
// (C34-ANIM round 3: `--true-time` (always on the portrait device): the story starts once the screencast's frames flow,
// and the film keeps the screencast's own clock (each frame held for its time), for films on a loaded machine.)
const trueTime = deviceName === "portrait" || flag("true-time");
// `--models <dir>` (rig pilot): a local Ark model folder, <dir>/<slug>/near.glb, far.glb, ark.json. The page's model set
// is then served from here as /tm/v1/ark: the live manifest with those slugs' versions swapped for local ones (the
// first 12 hex of the near file's SHA-256), their files from the folder; everything else under /tm/ (other species'
// models, the live rig sets beside them, the close-up skins) proxied read-only from the live public bucket.
const modelsDir = arg("models", null) ? path.resolve(arg("models")) : null;
const LIVE_TM = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models";
const localModels = {};
if (modelsDir) {
    const {createHash} = await import("node:crypto");
    for (const slug of readdirSync(modelsDir)) {
        const near = path.join(modelsDir, slug, "near.glb");
        if (/^[a-z0-9][a-z0-9-]{0,120}$/.test(slug) && existsSync(near)) localModels[slug] = createHash("sha256").update(readFileSync(near)).digest("hex").slice(0, 12);
    }
    console.log("local models", JSON.stringify(localModels));
}
const proxyCache = new Map();
async function proxied(rest) {
    if (!proxyCache.has(rest)) {
        proxyCache.set(rest, fetch(`${LIVE_TM}/${rest}`).then(async (r) => ({status: r.status, type: r.headers.get("content-type") ?? "application/octet-stream", body: r.ok ? Buffer.from(await r.arrayBuffer()) : null})));
    }
    return proxyCache.get(rest);
}
mkdirSync(out, {recursive: true});

const site = path.join(root, ".ark-golden", "rig");
mkdirSync(site, {recursive: true});
await build({
    entryPoints: [path.join(root, "src/ark-scene/rig-scenes-entry.ts")],
    outfile: path.join(site, "rig-scene.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development")},
    // (C34-ANIM: the scene reads other `process.env` keys too, e.g. NEXT_PUBLIC_ARK_CODE_V; a browser has no `process`.)
    banner: {js: "var process = globalThis.process || {env: {}};"},
    logLevel: "warning"
});
writeFileSync(path.join(site, "rig.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<title>Ark rig scenes</title>
<style>html,body{margin:0;height:100%;background:#ecdcc4;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./rig-scene.js"></script></body></html>
`);

const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;
const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "tm" && modelsDir) {
        const rest = parts.slice(1).join("/");
        try {
            if (rest === "v1/ark/manifest.json") {
                const live = await proxied(rest);
                const doc = JSON.parse(live.body.toString());
                Object.assign(doc.models, localModels);
                response.writeHead(200, {"Content-Type": "application/json", "Cache-Control": "no-store"}).end(JSON.stringify(doc));
                return;
            }
            const m = /^v1\/ark\/([a-z0-9-]+)\/([0-9a-f]{12})\.(near\.glb|far\.glb|ark\.json|female\.jpg)$/.exec(rest);
            if (m && localModels[m[1]] === m[2]) {
                const file = path.join(modelsDir, m[1], m[3]);
                response.writeHead(200, {"Content-Type": m[3].endsWith(".json") ? "application/json" : m[3].endsWith(".jpg") ? "image/jpeg" : "model/gltf-binary", "Cache-Control": "no-store"}).end(readFileSync(file));
                return;
            }
            const live = await proxied(rest);
            if (!live.body) {
                response.writeHead(live.status || 404).end();
                return;
            }
            response.writeHead(200, {"Content-Type": live.type, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"}).end(live.body);
        } catch (error) {
            response.writeHead(502).end(String(error));
        }
        return;
    }
    let file = null;
    let type = "application/octet-stream";
    if (parts[0] === "ark-rig" && /^v[0-9]+$/.test(parts[1] ?? "") && set) {
        if (parts.length === 3 && parts[2] === "manifest.json") {
            file = path.join(set, "manifest.json");
            type = "application/json";
        } else if (parts.length === 4 && SLUG.test(parts[2]) && /^[0-9a-f]{12}\.rig\.glb$/.test(parts[3])) {
            file = path.join(set, parts[2], parts[3]);
            type = "model/gltf-binary";
        } else if (parts.length === 3 && /^(act|fmove)-clips\.json$/.test(parts[2])) {
            // (ANIM-CLIPS: a local set's clip overlays beside it, when it has them: `act-clips.json`, `fmove-clips.json`.)
            file = path.join(set, parts[2]);
            type = "application/json";
        } else if (parts.length === 4 && SLUG.test(parts[2]) && /^[0-9a-f]{12}\.(act|fmove)\.bin$/.test(parts[3])) {
            file = path.join(set, parts[2], parts[3]);
            type = "model/gltf-binary";
        }
    } else {
        const fromPublic = url.pathname.startsWith("/ark/");
        const folder = fromPublic ? path.join(root, "public") : site;
        const candidate = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "rig.html");
        if (candidate.startsWith(folder)) file = candidate;
        type = candidate.endsWith(".html") ? "text/html" : candidate.endsWith(".js") ? "text/javascript" : candidate.endsWith(".webp") ? "image/webp" : candidate.endsWith(".json") ? "application/json" : type;
    }
    if (!file || !existsSync(file)) {
        response.writeHead(404).end();
        return;
    }
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

function cachedChromium() {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    if (!existsSync(cache)) return null;
    for (const name of readdirSync(cache).filter((entry) => /^chromium-\d+$/.test(entry)).sort().reverse()) {
        const candidate = path.join(cache, name, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
        if (existsSync(candidate)) return candidate;
    }
    return null;
}

const DEVICES = {
    desktop: {viewport: {width: 1280, height: 720}, deviceScaleFactor: 1, isMobile: false, hasTouch: false, cpuThrottle: 1},
    // C34-ANIM round 3: native 9:16 socials (1080 × 1920 frames).
    portrait: {viewport: {width: 1080, height: 1920}, deviceScaleFactor: 1, isMobile: false, hasTouch: false, cpuThrottle: 1},
    phone: {viewport: {width: 360, height: 800}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, cpuThrottle: 4, userAgent: "Mozilla/5.0 (Linux; Android 14; SM-A356B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36"}
};

const {chromium} = await import("playwright-core");
const browser = await chromium.launch({
    executablePath: process.env.ARK_CHROMIUM || cachedChromium() || undefined,
    headless: !flag("headed"),
    args: [...(flag("headed") ? [] : ["--headless=new"]), "--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
});
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

async function open(name, query) {
    const device = DEVICES[name];
    const context = await browser.newContext({viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor, isMobile: device.isMobile, hasTouch: device.hasTouch, userAgent: device.userAgent});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => {
        if (message.type() === "error" || /\[ark\] rig/.test(message.text())) errors.push(message.text());
    });
    const cdp = await context.newCDPSession(page);
    if (device.cpuThrottle > 1) await cdp.send("Emulation.setCPUThrottlingRate", {rate: device.cpuThrottle});
    await page.goto(`${base}/rig.html?${query}`);
    await page.waitForFunction(() => window.__arkRig || window.__arkRigError, null, {timeout: 180_000});
    const failed = await page.evaluate(() => window.__arkRigError);
    if (failed) throw new Error(failed);
    return {context, page, errors, cdp};
}

// (C34-ANIM round 3: frames so far in the running screencast; the story waits for them to flow (the portrait device's
// first frames at 1080 x 1920 on high take seconds, and the story's clock ran on without a picture).)
const recFrames = {n: 0};
async function record(cdp, name) {
    recFrames.n = 0;
    const dir = path.join(out, `.frames-${name}`);
    rmSync(dir, {recursive: true, force: true});
    mkdirSync(dir, {recursive: true});
    let n = 0;
    let stopped = false;
    const stamps = [];
    cdp.on("Page.screencastFrame", async (frame) => {
        if (stopped) return;
        writeFileSync(path.join(dir, `f${String(n++).padStart(5, "0")}.jpg`), Buffer.from(frame.data, "base64"));
        recFrames.n = n;
        stamps.push(frame.metadata.timestamp);
        await cdp.send("Page.screencastFrameAck", {sessionId: frame.sessionId}).catch(() => undefined);
    });
    // (C34-ANIM: the portrait device's frames at its device pixels (1080 x 1920), not its CSS size; the rest as before.)
    const dev = DEVICES[deviceName];
    const full = deviceName === "portrait" ? {quality: 90, maxWidth: dev.viewport.width * dev.deviceScaleFactor, maxHeight: dev.viewport.height * dev.deviceScaleFactor} : {quality: 82};
    await cdp.send("Page.startScreencast", {format: "jpeg", ...full, everyNthFrame: 1});
    return async (picks = []) => {
        stopped = true;
        await cdp.send("Page.stopScreencast").catch(() => undefined);
        if (n < 2) return null;
        // The frames nearest each pick's wall-clock time (the screencast's own timestamps), kept as stills.
        for (const pick of picks) {
            let best = 0;
            for (let i = 0; i < stamps.length; i++) if (Math.abs(stamps[i] - pick.epoch) < Math.abs(stamps[best] - pick.epoch)) best = i;
            const from = path.join(dir, `f${String(best).padStart(5, "0")}.jpg`);
            if (existsSync(from)) writeFileSync(path.join(out, pick.file), readFileSync(from));
        }
        const fps = Math.max(Math.min((stamps.length - 1) / (stamps[stamps.length - 1] - stamps[0] || 1), 60), 4);
        const file = path.join(out, `${name}.mp4`);
        if (trueTime) {
            // (C34-ANIM round 3: on a loaded machine the frames come unevenly; each frame held for its own time (the
            // screencast's stamps) at a constant 60 fps, so the film keeps the scene's clock (a mean rate squeezed a
            // stalled stretch into a fast one). Finer, for the socials' masters.)
            const list = stamps.map((t, i) => `file 'f${String(i).padStart(5, "0")}.jpg'\nduration ${Math.max((stamps[i + 1] ?? t + 1 / 30) - t, 0.001).toFixed(4)}`).join("\n");
            writeFileSync(path.join(dir, "list.txt"), `${list}\nfile 'f${String(stamps.length - 1).padStart(5, "0")}.jpg'\n`);
            execFileSync("nice", ["-n", "10", "ffmpeg", "-y", "-loglevel", "error", "-threads", "4", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=60,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "16", "-threads", "4", file]);
        } else execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", fps.toFixed(2), "-i", path.join(dir, "f%05d.jpg"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "24", file]);
        rmSync(dir, {recursive: true, force: true});
        return {file, frames: n, fps: Math.round(fps * 10) / 10, firstStamp: stamps[0] ?? null};
    };
}

// `--query`: more page parameters (the locomotion course's `cast=slug:plan,...`, `loco=0` for the before).
// (Served under its own version, `--setv` (default v3): a manifest is read only under the folder its version names.)
const query = [set ? `rig=/ark-rig/${arg("setv", "v3")}` : "", modelsDir ? "models=/tm/v1/ark" : "", arg("query", "")].filter(Boolean).join("&");
const summary = [];
const wanted = arg("scenes", flag("perf") || flag("island") ? "none" : "");
for (const name of wanted ? wanted.split(",").filter((n) => n !== "none") : ["duck_flight", "deer_graze", "deer_look"]) {
    const {context, page, errors, cdp} = await open(deviceName, query);
    const prepared = await page.evaluate(() => window.__arkRig.prepare());
    log(name, "prepared", JSON.stringify({settled: prepared.settled, tier: prepared.stats.tier}));
    const info = await page.evaluate(([n, defer]) => window.__arkRig.setup(n, defer), [name, trueTime]);
    const stop = await record(cdp, name);
    if (trueTime) {
        const t0 = Date.now();
        let last = 0, steady = 0;
        while (Date.now() - t0 < 60_000 && steady < 4) {
            await page.waitForTimeout(250);
            steady = recFrames.n - last >= 3 ? steady + 1 : 0;
            last = recFrames.n;
        }
        log(name, "frames flowing after", ((Date.now() - t0) / 1000).toFixed(1), "s");
        await page.evaluate(() => window.__arkRig.start());
    }
    await page.evaluate((watch) => window.__arkRig.trace(watch), info.watch);
    const samples = [];
    const started = Date.now();
    const shots = [];
    // Light sampling only (the page's own trace has every clip change; frames come from the video afterwards).
    while (Date.now() - started < seconds * 1000) {
        const t = (Date.now() - started) / 1000;
        samples.push({t, s: await page.evaluate((watch) => window.__arkRig.sample(watch), info.watch)});
        await page.waitForTimeout(250);
    }
    const {epoch0, log: trace} = await page.evaluate(() => window.__arkRigTrace());
    // A still a little after each clip change (past the cross-fade; a one-shot at its middle), named by the time and clip.
    const picks = [];
    const seen = new Set();
    for (const row of trace) {
        const key = `${row.id}:${row.clip}:${Math.floor(row.t / 3)}`;
        if (!row.clip || seen.has(key)) continue;
        seen.add(key);
        const after = ["takeoff", "land", "enter_water", "exit_water", "shake_off"].includes(row.clip) ? [0.3, 0.6] : [0.5];
        for (const dt of after) picks.push({epoch: epoch0 + row.t + dt, file: `${name}-t${(row.t + dt).toFixed(2).padStart(5, "0")}-${row.clip}.jpg`});
    }
    // `--every <s>`: a still every so many seconds as well (the clips scenes: several frames of each clip).
    const every = Number(arg("every", "0"));
    if (every > 0) for (let t = every; t < seconds; t += every) picks.push({epoch: epoch0 + t, file: `${name}-t${t.toFixed(2).padStart(5, "0")}-${(trace.filter((r) => r.t <= t).pop() ?? {clip: "x"}).clip}.jpg`});
    for (const extra of (arg("stills", "") || "").split(",").filter(Boolean)) picks.push({epoch: epoch0 + Number(extra), file: `${name}-t${Number(extra).toFixed(2).padStart(5, "0")}-at.jpg`});
    // C34-ANIM round 2: the shot list's cuts (wall clock), the anim events (world clock) and the blood counts, for the edit.
    const film = await page.evaluate(() => {
        const anim = window.__arkDebug?.anim;
        return {shots: window.__rigShots ?? [], clearView: window.__clearView ?? [], events: anim?.events?.() ?? [], blood: anim?.bloodCounts?.() ?? null, world: (window.__arkDebug?.worldNow?.() ?? null), wall: Date.now() / 1000};
    }).catch(() => null);
    const video = await stop(picks);
    if (film && video) film.videoStart = video.firstStamp;
    const stats = await page.evaluate(() => window.__arkRig.stats());
    await context.close();
    writeFileSync(path.join(out, `${name}.json`), JSON.stringify({name, ...info, trace, shots, samples, film}, null, 1));
    const clips = {};
    const headYaw = {};
    for (const {s} of samples) {
        for (const r of s) {
            if (r.clip) (clips[r.slug + "#" + r.id.slice(-2)] ??= new Set()).add(r.clip);
            if (r.headYaw !== null) {
                const h = (headYaw[r.slug + "#" + r.id.slice(-2)] ??= [Infinity, -Infinity]);
                h[0] = Math.min(h[0], r.headYaw);
                h[1] = Math.max(h[1], r.headYaw);
            }
        }
    }
    const row = {
        name,
        note: info.note,
        video: video ? path.basename(video.file) : null,
        videoFps: video?.fps ?? null,
        clips: Object.fromEntries(Object.entries(clips).map(([k, v]) => [k, [...v]])),
        headYawRange: Object.fromEntries(Object.entries(headYaw).map(([k, [a, b]]) => [k, [a, b]])),
        rigged: stats.rigged,
        rigsLoaded: stats.rigsLoaded,
        errors: errors.filter((e) => !/Failed to load resource/.test(e)).slice(0, Number(process.env.ARK_ERRS ?? 5))
    };
    summary.push(row);
    log(name, JSON.stringify(row).slice(0, 600));
}

// `--island`: the owner's view (`/ark?fixture=1`, the default camera, live models and rigs): a video and, per moving
// animal, its time moving backwards (facing > 90 degrees from its way), gliding (moving with no rig), the clip's pace
// against its ground speed, and how much its way turns.
if (flag("island")) {
    const device = DEVICES[deviceName];
    const context = await browser.newContext({viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor, isMobile: device.isMobile, hasTouch: device.hasTouch, userAgent: device.userAgent});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    const cdp = await context.newCDPSession(page);
    await page.goto(`${base}/rig.html?island=1${arg("quality", "") ? `&quality=${arg("quality", "")}` : ""}${arg("view", "") ? `&view=${arg("view", "")}` : ""}${flag("no-mover-gait") ? "&moverGait=0" : ""}${arg("query", "") ? `&${arg("query", "")}` : ""}`);
    await page.waitForFunction(() => window.__arkIsland || window.__arkRigError, null, {timeout: 240_000});
    const failed = await page.evaluate(() => window.__arkRigError);
    if (failed) throw new Error(failed);
    const prepared = await page.evaluate(() => window.__arkIsland.prepare());
    log("island prepared", JSON.stringify({settled: prepared.settled, tier: prepared.stats.tier, near: prepared.stats.near, far: prepared.stats.far, rigged: prepared.stats.rigged}));
    const label = arg("label", "island");
    const stop = await record(cdp, label);
    // `--start-at <epoch ms>`: start sampling at that wall-clock moment (two runs side by side see the same schedule).
    const startAt = Number(arg("start-at", "0")) || 0;
    const {rows, stats} = await page.evaluate(([sec, at]) => window.__arkIsland.motion(sec, at), [seconds, startAt]);
    const video = await stop();
    await context.close();
    const movers = rows.filter((r) => r.moving > 1);
    const sum = (k) => movers.reduce((a, r) => a + r[k], 0);
    const ratios = movers.map((r) => r.ratioMedian).filter((v) => v !== null).sort((a, b) => a - b);
    const ground = movers.filter((r) => !/fly|soar/.test(r.doing));
    const summaryRow = {
        label,
        video: video ? path.basename(video.file) : null,
        animals: rows.length,
        movers: movers.length,
        movingSeconds: Math.round(sum("moving")),
        backwardsShare: Math.round((sum("backwards") / Math.max(sum("moving"), 1e-6)) * 1000) / 10,
        // (As drawn: the body's own facing where the locomotion layer turns it, else the heading.)
        backwardsVisibleShare: Math.round((sum("backwardsVisible") / Math.max(sum("moving"), 1e-6)) * 1000) / 10,
        backwardsBy: movers.filter((r) => r.backwards > 0.2).map((r) => `${r.slug}(${r.backwards}s of ${r.moving}s, ${r.doing}, ${r.rigged > 0 ? "rigged" : "unrigged"})`),
        backwardsOver1s: movers.filter((r) => r.backRunMax > 1).map((r) => `${r.slug}(${r.backRunMax}s)`),
        glideShare: Math.round((sum("glide") / Math.max(sum("moving"), 1e-6)) * 1000) / 10,
        glideNearShare: Math.round((sum("glideNear") / Math.max(sum("moving"), 1e-6)) * 1000) / 10,
        riggedShare: Math.round((sum("rigged") / Math.max(sum("moving"), 1e-6)) * 1000) / 10,
        paceRatioMedian: ratios.length ? ratios[Math.floor(ratios.length / 2)] : null,
        paceRatioOver1_5: movers.filter((r) => r.ratioMedian !== null && r.ratioMedian > 1.5).map((r) => `${r.slug}(${r.ratioMedian})`),
        // (Only where the baked clip draws the feet: under the locomotion layer the stride follows the speed.)
        paceRatioBakedOver1_5: movers.filter((r) => r.ratioBakedMedian !== null && r.ratioBakedMedian > 1.5).map((r) => `${r.slug}(${r.ratioBakedMedian})`),
        paceWhy: Object.fromEntries(movers.filter((r) => r.ratioMedian !== null && r.ratioMedian > 1.3).map((r) => [`${r.slug}#${r.id}`, r.ratioWhy])),
        groundTurnsPerMinuteMedian: ground.length ? ground.map((r) => r.turnsPerMinute).sort((a, b) => a - b)[Math.floor(ground.length / 2)] : null,
        groundCircling: ground.filter((r) => r.turnsPerMinute > 1.5 && r.moving > 4).map((r) => `${r.slug}(${r.turnsPerMinute}/min, ${r.doing})`),
        stats: {tier: stats.tier, near: stats.near, far: stats.far, rigged: stats.rigged, rigsLoaded: stats.rigsLoaded},
        errors: errors.slice(0, 3)
    };
    writeFileSync(path.join(out, `${label}.json`), JSON.stringify({summary: summaryRow, rows}, null, 1));
    summary.push(summaryRow);
    log("island", JSON.stringify(summaryRow));
}

const perf = [];
if (flag("perf")) {
    // `--perf-scene <name>` (BIG-CATS: `catcrowd` with `--query cast=...`): that scene with its rigs on only, the desktop
    // pinned to the medium tier and the phone proxy to low; two runs with different `--set` folders are the before and after.
    const perfScene = arg("perf-scene", "crowd");
    for (const device of ["desktop", "phone"]) {
        for (const rigs of perfScene === "crowd" ? [true, false] : [true]) {
            const {context, page} = await open(device, perfScene === "crowd" ? (rigs ? query : "norig=1") : `${query}&quality=${device === "phone" ? "low" : "medium"}`);
            await page.evaluate(() => window.__arkRig.prepare());
            await page.evaluate((name) => window.__arkRig.setup(name), perfScene);
            await page.waitForTimeout(4000);
            const m = await page.evaluate(() => window.__arkRig.measure(8000));
            perf.push({device, rigs, ...m});
            log("perf", device, rigs ? "rigs" : "no rigs", JSON.stringify(m));
            await context.close();
        }
    }
}

await browser.close();
server.close();
writeFileSync(path.join(out, "summary.json"), JSON.stringify({summary, perf}, null, 2));
log("wrote", out);
