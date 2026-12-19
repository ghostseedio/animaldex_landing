#!/usr/bin/env node
/**
 * STORY-DIRECTOR renderer (owner 2026-12-19: social clips need STORY and PERSONALITY; development + the Mac job only, never in
 * the site's bundle). Turns one director CUT (supabase/functions/_shared/story-director/cut.ts) into a vertical 9:16 film of
 * the REAL Ark:
 *
 *   1. voice: tts.py (the one adapter; one acted take, a timeline of every line and word)
 *   2. shots: one shot per line (a cut on every change of speaker; the hook's line in the first second), each filmed with
 *      the moment clips' own page (scripts/ark-moment-clips/clip-entry.ts) at the real beat's world time (`worldAt`), on the
 *      speaker's animal with the other one framed, the beat's camera (`look`); the turn's shot is filmed at half length and
 *      slowed in the edit; nothing is acted: the engine's world, the camera only
 *   3. sound kit: the zone's soundscape and the cast's own calls (sound.mjs banks: real recordings)
 *   4. compose.py: captions, markers, music, effects, the end card with the lesson; -16 LUFS; H.264 1080x1920 30 fps
 *
 *   node --env-file=<landing .env> scripts/ark-story-director/render.mjs --cut <cut.json> --out <dir> [--index 0] [--skip-voice] [--skip-film]
 *
 * Needs a GPU (WebGL at 1080x1920), ffmpeg, playwright-core's Chromium, python3 with PIL + numpy. Run through heavy.sh.
 */
import {spawn, spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {speciesBank} from "../ark-moment-clips/sound.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const SITE = "https://animaldex.app";
const FPS = 30;
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

const cutPath = path.resolve(arg("cut", ""));
const out = path.resolve(arg("out", ""));
const cuts = JSON.parse(readFileSync(cutPath, "utf8"));
const cut = Array.isArray(cuts) ? cuts[Number(arg("index", "0"))] : cuts;
mkdirSync(out, {recursive: true});
writeFileSync(path.join(out, "cut.json"), JSON.stringify(cut, null, 1));

// ------------------------------------------------------------------ 1. voice
const voiceDir = path.join(out, "voice");
if (!flag("skip-voice") || !existsSync(path.join(voiceDir, "timeline.json"))) {
    const r = spawnSync("python3", [path.join(here, "tts.py"), path.join(out, "cut.json"), voiceDir], {stdio: "inherit"});
    if (r.status !== 0) throw new Error("voice failed");
}
const timeline = JSON.parse(readFileSync(path.join(voiceDir, "timeline.json"), "utf8"));

/**
 * The owner saw a bird swim backwards (2026-12-19): over a shot, the share of its moving frames (faster than a third of
 * its length a second) in which it travels more than 90 degrees away from where it faces (forward = (sin yaw, cos yaw),
 * the scene's convention: together-film yawTo). A shot over 25 % is filmed again.
 */
export function backwardsShare(poses, fps = FPS, step = 6) {
    let moving = 0;
    let backwards = 0;
    let n = 0;
    for (let i = 0; i + step < poses.length; i++) {
        const a = poses[i];
        const b = poses[i + step];
        if (!a || !b) continue;
        n += 1;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const speed = Math.hypot(dx, dz) / (step / fps);
        if (speed < Math.max(0.08, a.length / 3)) continue;
        moving += 1;
        const fx = Math.sin(a.yaw);
        const fz = Math.cos(a.yaw);
        if ((dx * fx + dz * fz) / Math.hypot(dx, dz) < 0) backwards += 1;
    }
    return {moving: n ? Math.round((moving / n) * 100) / 100 : 0, backwards: moving >= 6 ? Math.round((backwards / moving) * 100) / 100 : 0};
}

// ------------------------------------------------------------------ 2. the shot list
/** A beat's camera as the clip page's `look` (turn, tilt, distance; size in the picture). */
const LOOKS = {
    wide: {scale: 2.0, polar: 1.12, fill: {least: 0.12, most: 0.2}},
    two: {scale: 1.4, fill: {least: 0.16, most: 0.28}},
    single: {scale: 1.0},
    close: {scale: 0.6, fill: {least: 0.5, most: 0.62}},
    low: {scale: 0.8, polar: 1.46, fill: {least: 0.3, most: 0.45}},
    from_side: {scale: 1.2, azimuth: 1.5, fill: {least: 0.2, most: 0.34}},
};
const castBy = new Map(cut.cast.map((c) => [c.key, c]));
const animalOf = (beat, key) => (beat.focus.key === key ? beat.focus.animalId : beat.with?.key === key ? beat.with.animalId : castBy.get(key)?.individual ?? null);
const PRE = 0.3;
const POST = 0.3;
const shots = [];
let clock = 0;
timeline.lines.forEach((line, i) => {
    const beat = cut.beats[line.beat];
    const firstOfBeat = i === 0 || timeline.lines[i - 1].beat !== line.beat;
    const next = timeline.lines[i + 1];
    // (the hook: its line in the first tenth of a second)
    // (a breath between speakers, as people talk; a short one when the same speaker goes on)
    const pre = i === 0 ? 0.05 : firstOfBeat ? PRE : timeline.lines[i - 1].speaker !== line.speaker ? 0.32 : 0.12;
    const gapAfter = next ? Math.max(0, next.t0 - line.t1) : 0;
    const seconds = Math.max(1.4, pre + (line.t1 - line.t0) + Math.min(gapAfter, 0.25) + (next && next.beat !== line.beat ? POST : 0.04));
    const speaker = line.speaker;
    const subject = animalOf(beat, speaker);
    const other = speaker === beat.focus.key ? beat.with?.animalId ?? null : beat.focus.animalId;
    const camera = firstOfBeat ? beat.camera : (line.direction ?? []).some((d) => ["shouting", "gasps", "panicked", "scared"].includes(d)) ? "close" : "single";
    shots.push({
        i,
        beat: line.beat,
        line: line.k,
        speaker,
        subject,
        with: other && other !== subject ? [other] : [],
        species: castBy.get(speaker)?.speciesId ?? null,
        camera,
        slowmo: line.beat === cut.turnBeat && firstOfBeat,
        marker: firstOfBeat ? beat.marker : null,
        sfx: firstOfBeat ? beat.sfx : [],
        start: Math.round(clock * 1000) / 1000,
        seconds: Math.round(seconds * 1000) / 1000,
        voiceAt: Math.round((clock + pre) * 1000) / 1000,
        // (the beat's real moment; later lines of one beat a few seconds on, so the world keeps moving)
        worldMs: beat.worldMs - 2500 + Math.round((line.t0 - (timeline.lines.find((l) => l.beat === line.beat)?.t0 ?? line.t0)) * 1000),
    });
    clock += seconds;
});
writeFileSync(path.join(out, "shots.json"), JSON.stringify({shots, total: clock}, null, 1));
log(`${shots.length} shots, ${clock.toFixed(1)} s before the end card`);

// ------------------------------------------------------------------ 3. the sound kit (real recordings)
const kit = {zone: cut.zone, calls: {}};
for (const c of cut.cast) {
    const bank = await speciesBank(c.speciesId).catch(() => null);
    if (bank) kit.calls[c.key] = bank;
}
writeFileSync(path.join(out, "kit.json"), JSON.stringify(kit, null, 1));

// ------------------------------------------------------------------ 4. film the shots
const shotDir = path.join(out, "shots");
mkdirSync(shotDir, {recursive: true});
if (!flag("skip-film")) {
    const data = path.join(out, ".data");
    mkdirSync(data, {recursive: true});
    const voyage = await fetch(`${SITE}/api/ark/voyage`, {headers: {"User-Agent": "AnimalDex-ark-story-director"}});
    if (!voyage.ok) throw new Error(`/api/ark/voyage ${voyage.status}`);
    writeFileSync(path.join(data, "voyage.json"), Buffer.from(await voyage.arrayBuffer()));
    const site = path.join(root, ".ark-golden", "story-director");
    mkdirSync(site, {recursive: true});
    if (!existsSync(path.join(root, "public", "ark", "ark-town-worker.js"))) throw new Error("public/ark has no workers: run `node scripts/build-ark-bundle.mjs` first");
    await build({entryPoints: [path.join(root, "scripts/ark-moment-clips/clip-entry.ts")], outfile: path.join(site, "clips.js"), bundle: true, format: "iife", platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"), define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify(readFileSync(path.join(root, "public/ark/ark-version.txt"), "utf8").trim()), "process.env.ARK_GPU": JSON.stringify("webgl")}, banner: {js: "var process = globalThis.process || {env: {}};"}, loader: {".json": "json"}, logLevel: "warning"});
    writeFileSync(path.join(site, "clips.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark story</title>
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
    const pageUrl = `http://127.0.0.1:${server.address().port}/clips.html?quality=${arg("quality", "high")}`;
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
    const qc = [];
    try {
        const page = await (await browser.newContext({viewport: {width: 1080, height: 1920}, deviceScaleFactor: 1})).newPage();
        page.on("pageerror", (e) => log("page error:", e.message.slice(0, 200)));
        log(`opening ${pageUrl}`);
        await page.goto(pageUrl, {waitUntil: "domcontentloaded", timeout: 180_000});
        await page.waitForFunction(() => window.__clips?.ready || window.__clipsError, null, {timeout: 600_000, polling: 500});
        const failed = await page.evaluate(() => window.__clipsError ?? null);
        if (failed) throw new Error(`the page failed: ${failed}`);
        const only = arg("reshoot", "") ? new Set(arg("reshoot", "").split(",").map(Number)) : null;
        for (const shot of shots) {
            const file = path.join(shotDir, `shot-${String(shot.i).padStart(2, "0")}.mp4`);
            if (only && !only.has(shot.i) && existsSync(file)) continue;
            const filmSeconds = shot.slowmo ? Math.max(shot.seconds / 2, 0.8) : shot.seconds;
            // (the speaker, else, when it is gone from the Ark and none of its kind is aboard, the other one's reaction: a
            // voice over the listener, never an empty landscape)
            const targets = [{animalId: shot.subject, withIds: shot.with, speciesProfileId: shot.species, zone: cut.zone, wide: false},
                ...shot.with.map((id) => ({animalId: id, withIds: [], speciesProfileId: null, zone: cut.zone, wide: false}))];
            let target = targets[0];
            // (a leaf, a trunk or a bank between the lens and the animal: the shot is taken again from round the other side)
            let entry = null;
            let best = null;
            const take = file.replace(/\.mp4$/, "-take.mp4");
            // (round it first; then the same animal a little later in Ark time, when it has stepped out of the reeds)
            for (const [turn, later] of [[0, 0], [2.1, 0], [-2.1, 0], [Math.PI, 0], [0, 120_000], [2.1, 240_000]]) {
                // (a beat in the Ark's dark (18:30-06:00 UTC) is filmed in that day's late-afternoon light, each animal at its
                // home: a story film needs to be seen; the words still tell what happened when)
                let worldMs = shot.worldMs;
                await page.evaluate((ms) => window.__clips.worldAt(ms), worldMs);
                if ((await page.evaluate(() => window.__clips.darkNow())) > 0.4) {
                    const d = new Date(worldMs);
                    const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
                    const hour = d.getUTCHours();
                    worldMs = (hour < 6 ? day - 86_400_000 : day) + (16 * 3600 + 30 * 60 + shot.i * 20) * 1000;
                }
                worldMs += later;
                const world = await page.evaluate((ms) => window.__clips.worldAt(ms), worldMs);
                const base = LOOKS[shot.camera] ?? LOOKS.single;
                const look = {...base, azimuth: (base.azimuth ?? 0) + turn, cone: 0.75};
                let prepared = await page.evaluate(([t, s, l]) => window.__clips.prepare(t, s, {look: l, shownWait: 15000}), [target, filmSeconds, look]);
                for (const alt of targets.slice(1)) {
                    if (prepared.shot.mode !== "zone") break;
                    await page.evaluate(() => window.__clips.end());
                    await page.evaluate((ms) => window.__clips.worldAt(ms), worldMs);
                    target = alt;
                    prepared = await page.evaluate(([t, s, l]) => window.__clips.prepare(t, s, {look: l, shownWait: 15000}), [alt, filmSeconds, {...LOOKS.close, azimuth: turn, cone: 0.75}]);
                }
                const encoder = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), take], {stdio: ["pipe", "ignore", "pipe"]});
                const done = new Promise((resolve, reject) => encoder.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`)))));
                let frames = 0;
                let seen = 0;
                let looked = 0;
                let clear = 0;
                let clutter = 0;
                const poses = [];
                for (;;) {
                    const frame = await page.evaluate(() => window.__clips.frame(0.92));
                    const bytes = Buffer.from(frame.image.slice(frame.image.indexOf(",") + 1), "base64");
                    if (!encoder.stdin.write(bytes)) await new Promise((resolve) => encoder.stdin.once("drain", resolve));
                    frames += 1;
                    if (frame.seen) seen += 1;
                    poses.push(frame.pose ?? null);
                    // (leaves at the lens: the picture's flat blocks, a few times a shot)
                    if (frames % 12 === 1) clutter = Math.max(clutter, await page.evaluate(() => Math.max(window.__clips.clutter(), window.__clips.smooth() - 0.27)));
                    if (frame.hidden !== null && frame.hidden !== undefined) {
                        looked += 1;
                        if (frame.hidden <= 0.5) clear += 1;
                    }
                    if (frame.done) break;
                }
                encoder.stdin.end();
                await done;
                await page.evaluate(() => window.__clips.end());
                const visible = looked ? clear / looked : 1;
                const motion = backwardsShare(poses);
                entry = {i: shot.i, camera: shot.camera, turn, later, relit: worldMs !== shot.worldMs, reaction: target !== targets[0], mode: prepared.shot.mode, why: prepared.shot.why, world, hour: prepared.hour, dark: prepared.dark, frames, seen: Math.round((seen / Math.max(frames, 1)) * 100) / 100, visible: Math.round(visible * 100) / 100, clutter: Math.round(clutter * 100) / 100, moving: motion.moving, backwards: motion.backwards};
                log(`  shot ${shot.i} ${shot.camera}${turn ? ` (turned ${turn.toFixed(1)})` : ""}${later ? ` (+${later / 1000} s)` : ""} ${castBy.get(shot.speaker)?.name}: ${prepared.shot.mode}, world ${world.slice(5, 16)} hour ${prepared.hour}, in picture ${(entry.seen * 100).toFixed(0)}%, not hidden ${(visible * 100).toFixed(0)}%, leaves at the lens ${(clutter * 100).toFixed(0)}%, moving ${(motion.moving * 100).toFixed(0)}% backwards ${(motion.backwards * 100).toFixed(0)}%`);
                // (every angle tried is kept only if it is the best so far: in the picture, not hidden, no leaves at the lens)
                const score = entry.seen * visible * (1 - Math.min(clutter * 4, 1)) * (motion.backwards > 0.25 ? 0.2 : 1);
                if (!best || score > best.score) {
                    best = {score, entry};
                    renameSync(take, file);
                }
                if (entry.seen >= 0.7 && visible >= 0.7 && clutter <= 0.08 && motion.backwards <= 0.25) break;
            }
            entry = best.entry;
            if (existsSync(take)) rmSync(take);
            qc.push(entry);
        }
    } finally {
        await browser.close().catch(() => undefined);
        server.close();
    }
    writeFileSync(path.join(out, "film-qc.json"), JSON.stringify(qc, null, 1));
}

// ------------------------------------------------------------------ 5. the edit
const r = spawnSync("python3", [path.join(here, "compose.py"), out], {stdio: "inherit"});
if (r.status !== 0) throw new Error("compose failed");
log(`done: ${path.join(out, "story.mp4")}`);
