#!/usr/bin/env node
/**
 * "See it in the Ark" on the apps' embed (owner, 2026-11-17): the host's `ark:select {id, closeUp, follow, arrival}` as the
 * capture's button sends it, recorded as a Playwright video (390x844, a phone's shape). Development only: a development
 * bundle (`node scripts/build-ark-bundle.mjs --dev`) and a local copy of the real public Ark under public/ark-local/
 * (gitignored; `curl https://animaldex.app/api/ark/voyage -o public/ark-local/live.json`).
 *
 *   node scripts/ark-see-it-clip.mjs --animal <animal id> [--out <dir>] [--seconds 40] [--mode arrival|follow|plain]
 *
 * `--entrance on` answers the page's switch `ark_arrival_scene` with yes (the animal comes in the way it moves,
 * `arrival-entrance.ts`; the clip is then cut to the entrance and its frames laid out on a sheet); `--at <ISO time>` runs
 * the world from that moment (its hour, its animals' day); `--name <name>` names the files; `--touch <s>` drags the view
 * that long after the animal is first drawn; `--query <&k=v>` adds to the page's address.
 *
 * `--throttle <n>` slows the page's CPU n times and takes no pictures: its frame times only (the 6 s from first drawn).
 *
 * Writes <out>/see-it-<mode>.mp4 (from just before the select on: the page's own screencast frames, timed as they came,
 * put together by ffmpeg) and stills, and prints what the scene reported (selected, followed, the host's messages).
 * Run it through `bash ~/AnimalDex-work/heavy.sh`: the scene is heavy.
 */
import {createReadStream, existsSync, mkdirSync, statSync, writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {spawnSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};
const animalId = arg("animal", "");
const out = path.resolve(arg("out", path.join(os.tmpdir(), "ark-see-it")));
const seconds = Number(arg("seconds", "40"));
const mode = arg("mode", "arrival");
const entrance = arg("entrance", "off") === "on";
const at = arg("at", "");
const name = arg("name", `see-it-${mode}`);
const throttle = Number(arg("throttle", "1"));
const touch = Number(arg("touch", "0"));
const snapshotPath = arg("snapshot", "/ark-local/live.json");
if (!animalId) {
    console.error("--animal <animal id> is needed");
    process.exit(2);
}
mkdirSync(out, {recursive: true});

const TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".webp": "image/webp", ".png": "image/png", ".glb": "model/gltf-binary", ".bin": "application/octet-stream", ".m4a": "audio/mp4", ".webm": "audio/webm", ".hdr": "application/octet-stream", ".ktx2": "image/ktx2", ".map": "application/json", ".css": "text/css"};
const publicDir = path.join(root, "public");
const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/api/feature-flags") {
        response.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({flags: {ark_arrival_scene: entrance}}));
        return;
    }
    const file = path.join(publicDir, decodeURIComponent(url.pathname));
    if (!file.startsWith(publicDir) || !existsSync(file) || !statSync(file).isFile()) {
        response.writeHead(404).end();
        return;
    }
    response.writeHead(200, {"content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache"});
    createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const {chromium} = await import("playwright-core");
const browser = await chromium.launch({channel: "chrome", headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"]});
const context = await browser.newContext({
    viewport: {width: 390, height: 844},
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
});
const startedAt = Date.now();
const page = await context.newPage();
const errors = [];
const told = [];
// The page's own screencast (CDP): every frame the compositor makes, with its time, kept as it comes.
const frames = [];
const cast = await context.newCDPSession(page);
cast.on("Page.screencastFrame", (frame) => {
    frames.push({at: frame.metadata.timestamp, data: Buffer.from(frame.data, "base64")});
    cast.send("Page.screencastFrameAck", {sessionId: frame.sessionId}).catch(() => undefined);
});
let casting = false;
page.on("pageerror", (error) => errors.push(error.message));
await page.exposeFunction("__toldHost", (message) => told.push({at: Date.now() - startedAt, type: message.type, id: message.animal?.id, state: message.state}));
// (The Android bridge, as the app's WebView has it: the page tells the host through it.)
await page.addInitScript("window.AndroidArk = {postMessage: function (text) { window.__toldHost(JSON.parse(text)); }};");
await page.goto(`${base}/ark/embed.html?snapshot=${snapshotPath}&hud=0&lang=en${Number(arg("panel", "0")) ? `&insetTop=${arg("bar", "46")}` : ""}${arg("query", "")}`, {waitUntil: "domcontentloaded"});
await page.waitForFunction(() => Boolean(window.AnimalDexArkHost), null, {timeout: 120_000});
const send = (message) => page.evaluate((x) => window.AnimalDexArkHost.send(x), message);

// `--panel <px>`: an app's panel over the page's foot, that tall, and its bar over the top (`--bar <px>`), drawn plainly for the
// film, with what the app says of it (`ark:inset`); `--panel-then <px>`: that tall `--panel-after <s>` later, moved as the app does.
const panel = Number(arg("panel", "0"));
const bar = Number(arg("bar", panel ? "46" : "0"));
// (An iPhone's own safe area above the bar.)
const notch = panel ? 59 : 0;
// (None while the page is loaded ahead, in no window yet: it comes as the page is shown.)
const safeArea = () => (panel ? cast.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, topMax: 59, bottom: 34, bottomMax: 34}}) : undefined);
const setPanel = async (px) => {
    await page.evaluate(([tall, top]) => {
        const make = (key, css) => {
            const old = document.getElementById(key);
            if (old) return old;
            const el = document.createElement("div");
            el.id = key;
            el.style.cssText = css;
            document.body.appendChild(el);
            return el;
        };
        make("film-bar", `position:fixed;left:12px;right:12px;top:${top - 40}px;height:34px;border-radius:17px;background:rgba(20,30,20,.62);z-index:99`);
        make("film-panel", "position:fixed;left:0;right:0;bottom:0;border-radius:28px 28px 0 0;background:#12291b;transition:height .38s ease-out;z-index:99").style.height = `${tall}px`;
    }, [px, bar + notch]);
    await send({type: "ark:inset", bottom: px});
};
// The scene up (the wild island at least) and its first frames drawn: the apps send their selection when the page says ready.
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 600_000});
await page.evaluate(() => window.__arkScene.mounted());
if (at) await page.evaluate((ms) => window.__arkScene.setClockScale(1, ms), Date.parse(at));
await page.waitForTimeout(6000);
// What the scene has the animal and the camera doing, ten times a second (development's own reads).
await page.evaluate((id) => {
    window.__seen = [];
    let last = performance.now();
    const step = () => {
        const now = performance.now();
        const d = window.__arkDebug;
        const at = d?.drawnAt?.(id) ?? null;
        window.__seen.push({wall: Date.now(), ms: now - last, e: d?.entrance?.() ?? null, held: window.__arkScene.flightHeld?.() ?? null, day: window.__seen.length % 60 ? undefined : d?.day?.(id) ?? null, at, eye: d ? d.camera.position.toArray() : null, look: d ? d.controls.target.toArray() : null});
        last = now;
        requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}, animalId);
const selectAt = Date.now() - startedAt;
if (throttle > 1) await cast.send("Emulation.setCPUThrottlingRate", {rate: throttle});
else await cast.send("Page.startScreencast", {format: "jpeg", quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1});
casting = true;
await page.waitForTimeout(1500);
const message = {type: "ark:select", id: animalId, closeUp: true, ...(mode === "arrival" ? {follow: true, arrival: true, ...(arg("label", "") ? {name: arg("label", "")} : {})} : mode === "follow" ? {follow: true} : {})};
// (With an app's panel, as the apps do it: loaded ahead and told everything, then shown.)
if (panel) {
    await send({type: "ark:visible", visible: false});
    await setPanel(panel);
}
await send(message);
if (panel) {
    await page.waitForTimeout(1000);
    await safeArea();
    await send({type: "ark:visible", visible: true});
}
if (arg("panel-then", "")) {
    await page.waitForFunction(() => window.__arkDebug?.entrance?.().state?.shown, null, {timeout: 120_000, polling: 50}).catch(() => undefined);
    await page.waitForTimeout(Number(arg("panel-after", "7")) * 1000);
    await setPanel(Number(arg("panel-then", "0")));
}
if (touch) {
    await page.waitForFunction(() => window.__arkDebug?.entrance?.().state?.shown, null, {timeout: 120_000, polling: 50});
    await page.waitForTimeout(touch * 1000);
    await page.mouse.move(195, 420);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(195 + i * 6, 420);
    await page.mouse.up();
}
// (It may be a while: a town animal comes in once the town is built. Until it is first drawn, a minute at most.)
await page.waitForFunction(() => window.__seen.some((s) => s.at), null, {timeout: 60_000, polling: 250}).catch(() => undefined);
const stills = [];
const stillCount = 8;
for (let i = 0; i < stillCount; i++) {
    await page.waitForTimeout((seconds * 1000) / stillCount);
    const file = path.join(out, `${name}-still-${i}.png`);
    if (throttle === 1) await page.screenshot({path: file});
    stills.push(file);
}
const seen = await page.evaluate(() => window.__seen);
writeFileSync(path.join(out, `${name}.json`), JSON.stringify(seen));
const selection = await page.evaluate(() => window.__arkScene.selection?.() ?? null);
if (casting) await cast.send("Page.stopScreencast").catch(() => undefined);
await context.close();
await browser.close();
server.close();

// The frames as a video: each shown until the next one came (ffmpeg's concat list), then at a steady 30 fps.
let mp4 = null;
// (Its own entrance's first moment; else the last time it came into the scene.)
let shownAt = seen.find((s) => s.e?.state?.shown)?.wall ?? null;
if (!shownAt) seen.forEach((s, i) => s.at && !seen[i - 1]?.at && (shownAt = s.wall));
const cut = arg("cut", "");
if (cut && shownAt) {
    // From a little before it is first drawn, for so many seconds.
    const from = shownAt / 1000 - 1.6;
    const kept = frames.filter((frame) => frame.at >= from && frame.at <= from + 1.6 + Number(cut));
    frames.splice(0, frames.length, ...kept);
}
if (frames.length > 2) {
    const dir = path.join(out, `frames-${name}`);
    mkdirSync(dir, {recursive: true});
    const list = [];
    frames.forEach((frame, i) => {
        const file = path.join(dir, `f${String(i).padStart(5, "0")}.jpg`);
        writeFileSync(file, frame.data);
        const next = frames[i + 1];
        list.push(`file '${file}'`, `duration ${next ? Math.max(next.at - frame.at, 0.001).toFixed(4) : "0.5"}`);
    });
    list.push(`file '${path.join(dir, `f${String(frames.length - 1).padStart(5, "0")}.jpg`)}'`);
    writeFileSync(path.join(dir, "list.txt"), list.join("\n"));
    mp4 = path.join(out, `${name}.mp4`);
    const made = spawnSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "23", "-an", mp4], {stdio: "ignore"});
    if (made.status !== 0) mp4 = null;
}
const told_ = seen.filter((s) => s.e).at(-1)?.e;
const during = seen.filter((s) => shownAt && s.wall > shownAt && s.wall < shownAt + 6000).map((s) => s.ms).sort((a, b) => a - b);
console.log(JSON.stringify({name, way: seen.find((s) => s.e?.state?.way)?.e.state.way ?? null, reason: told_?.reason ?? null, planMs: told_?.planMs ?? null, shownAt: shownAt && shownAt - startedAt - selectAt, frameMs: during.length ? {n: during.length, p50: during[during.length >> 1], p95: during[Math.floor(during.length * 0.95)], max: during.at(-1)} : null, mp4, frames: frames.length, selectAt, selection, errors, told: told.filter((m) => m.type === "ark:selected" || m.type === "ark:ready" || m.type === "ark:arrival" || m.type === "ark:can").slice(0, 6), stills: stills.length}));
