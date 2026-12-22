#!/usr/bin/env node
/**
 * Lane ARRIVAL-SCENE: "Watch it arrive" on Ark Lite, as the apps open it on a phone (`view=lite`, the page told of the
 * animal while still hidden, then shown), recorded and measured. As `ark-see-it-clip.mjs`, with a local copy of the public
 * Ark under public/ark-local/.
 *
 *   node scripts/ark-lite-arrival-clip.mjs --animal <animal id> [--name cat] [--label Pip] [--at <ISO time>] [--out <dir>]
 *
 * `--warm <s>`: how long the page knows before it is shown (0: told as it is shown); `--throttle <n>`: the CPU slowed n
 * times, `--wait-ready`: as Android's app already out does, nothing is said of the animal before the page's `ark:ready`;
 * `--ios`: the iOS bridge instead; `--open3d`: then the 3D Ark is opened in the same page. `--mbps <n>`: the link (with 60 ms of latency). `--off`: the switch off. Prints when it first moved after the page was
 * shown, what it downloaded, the JS heap before and with the stage, and its frame times. Run it through heavy.sh.
 */
import {createReadStream, existsSync, mkdirSync, statSync, writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};
const id = arg("animal", "");
const name = arg("name", "lite");
const label = arg("label", "");
const warm = Number(arg("warm", "0"));
const throttle = Number(arg("throttle", "1"));
const mbps = Number(arg("mbps", "0"));
const seconds = Number(arg("seconds", "9"));
const out = path.resolve(arg("out", "/tmp/ark-lite-arrival"));
const at = arg("at", "");
const on = !process.argv.includes("--off");
mkdirSync(out, {recursive: true});
const TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".css": "text/css"};
const publicDir = path.join(root, "public");
// (`--ark-dir <dir>`: another build's public/ark, to compare; `--cold`: shown at once, as it opens, told of the animal the moment it can be: the wait from the page's very start, and where it goes.)
const arkDir = arg("ark-dir", "");
const cold = process.argv.includes("--cold");
const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/api/feature-flags") return void response.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({flags: {ark_arrival_scene: on}}));
    const wanted = decodeURIComponent(url.pathname);
    const file = arkDir && wanted.startsWith("/ark/") ? path.join(arkDir, wanted.slice(5)) : path.join(publicDir, wanted);
    if (!(file.startsWith(publicDir) || (arkDir && file.startsWith(arkDir))) || !existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
    response.writeHead(200, {"content-type": TYPES[path.extname(file)] ?? "application/octet-stream"});
    createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const {chromium} = await import("playwright-core");
const browser = await chromium.launch({channel: "chrome", headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--enable-precise-memory-info"]});
const context = await browser.newContext({viewport: {width: 390, height: Number(arg("tall", "760"))}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
const page = await context.newPage();
const errors = [];
const told = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (line) => line.type() === "warning" && line.text().includes("lite") && errors.push(line.text()));
await page.exposeFunction("__toldHost", (message) => told.push({at: Date.now(), ...message}));
const bridge = process.argv.includes("--ios") ? "window.webkit = {messageHandlers: {ark: {postMessage: function (message) { window.__toldHost(message); }}}};" : "window.AndroidArk = {postMessage: function (text) { window.__toldHost(JSON.parse(text)); }};";
await page.addInitScript(`${bridge}${at ? `(() => { const shift = ${Date.parse(at)} - Date.now(); const now = Date.now.bind(Date); Date.now = () => now() + shift; window.__arkClockSyncOff = true; })();` : ""}`);
const cdp = await context.newCDPSession(page);
await cdp.send("Network.enable");
const files = new Map();
cdp.on("Network.responseReceived", (e) => files.set(e.requestId, {url: e.response.url, bytes: 0}));
cdp.on("Network.loadingFinished", (e) => files.get(e.requestId) && (files.get(e.requestId).bytes = e.encodedDataLength));
// (`--no-height`: a web view whose stylesheets' `vh` is 0, or a stage that cannot open: `ark:arrival` must say none.)
if (process.argv.includes("--no-height")) await page.addInitScript("document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.arkl-stage.on{height:0 !important}'; document.head.append(s); });");
const openedAt = Date.now();
if (cold) {
    if (throttle > 1) await cdp.send("Emulation.setCPUThrottlingRate", {rate: throttle});
    if (mbps) await cdp.send("Network.emulateNetworkConditions", {offline: false, latency: 60, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: 125_000});
}
await page.goto(`http://127.0.0.1:${server.address().port}/ark/embed.html?snapshot=/ark-local/live.json&hud=0&lang=en&view=lite${Number(arg("panel", "0")) ? `&insetTop=${arg("bar", "46")}` : ""}`, {waitUntil: "domcontentloaded"});
await page.waitForFunction(() => Boolean(window.AnimalDexArkHost) && document.querySelector(".arkl-region"), null, {timeout: 120_000});
const send = (message) => page.evaluate((x) => window.AnimalDexArkHost.send(x), message);

// `--panel <px>`: an app's panel over the page's foot, that tall, and its bar over the top (`--bar <px>`), drawn plainly for the
// film, with what the app says of it (`ark:inset`); `--panel-then <px>`: that tall `--panel-after <s>` later, moved as the app does.
const panel = Number(arg("panel", "0"));
const bar = Number(arg("bar", panel ? "46" : "0"));
// (An iPhone's own safe area above the bar.)
const notch = panel ? 59 : 0;
// (None while the page is loaded ahead, in no window yet: it comes as the page is shown.)
const safeArea = () => (panel ? cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, topMax: 59, bottom: 34, bottomMax: 34}}) : undefined);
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
if (cold) {
    const up = Date.now();
    await send({type: "ark:visible", visible: true});
    await send({type: "ark:select", id, closeUp: true, follow: true, arrival: true});
    for (let i = 0; i < 300 && !told.some((m) => m.type === "ark:arrival"); i++) await page.waitForTimeout(50);
    const end = told.find((m) => m.type === "ark:arrival");
    console.log(JSON.stringify({name, cold, throttle, mbps, liteUpMs: up - openedAt, canMs: (told.find((m) => m.type === "ark:can")?.at ?? 0) - openedAt, answerMs: end ? end.at - openedAt : null, afterLiteUpMs: end ? end.at - up : null, state: end?.state ?? null, errors}));
    await browser.close();
    server.close();
    process.exit(0);
}
await page.waitForTimeout(1500);
const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return Math.round((await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)) / 1e5) / 10;
};
const heapBefore = await heap();
if (throttle > 1) await cdp.send("Emulation.setCPUThrottlingRate", {rate: throttle});
if (mbps) await cdp.send("Network.emulateNetworkConditions", {offline: false, latency: 60, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: 125_000});
const before = new Set(files.keys());
await send({type: "ark:visible", visible: false});
if (panel) await setPanel(panel);
const ask = {type: "ark:select", id, closeUp: true, follow: true, arrival: true, ...(label ? {name: label} : {})};
const waitReady = async () => {
    for (let i = 0; process.argv.includes("--wait-ready") && i < 100 && !told.some((m) => m.type === "ark:ready"); i++) await page.waitForTimeout(100);
    return !process.argv.includes("--wait-ready") || told.some((m) => m.type === "ark:ready");
};
if (warm) {
    if (await waitReady()) await send(ask);
    await page.waitForTimeout(warm * 1000);
}
const early = await page.evaluate(() => Boolean(document.querySelector(".arkl-stage")));
const frames = [];
cdp.on("Page.screencastFrame", (frame) => {
    frames.push({at: frame.metadata.timestamp, data: Buffer.from(frame.data, "base64")});
    cdp.send("Page.screencastFrameAck", {sessionId: frame.sessionId}).catch(() => undefined);
});
if (throttle === 1) await cdp.send("Page.startScreencast", {format: "jpeg", quality: 90, maxWidth: 780, maxHeight: 1520, everyNthFrame: 1});
await page.evaluate(() => {
    window.__ms = [];
    let last = performance.now();
    const step = (now) => {
        window.__ms.push([Math.round(now - last), Boolean(document.querySelector(".arkl-stage.on"))]);
        last = now;
        requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
});
const shown = Date.now();
await safeArea();
await send({type: "ark:visible", visible: true});
if (!warm && (await waitReady())) await send(ask);
await page.waitForTimeout(seconds * 1000);
if (throttle === 1) await cdp.send("Page.stopScreencast");
const answer = told.find((m) => m.type === "ark:arrival");
const all = await page.evaluate(() => window.__ms);
const held = all.filter((row) => !row[1]).map((row) => row[0]).sort((a, b) => b - a).slice(0, 4);
const ms = all.filter((row) => row[1]).map((row) => row[0]).sort((a, b) => a - b);
const loaded = [...files].filter(([key]) => !before.has(key)).map(([, file]) => file).filter((file) => /talking-models/.test(file.url));
await page.screenshot({path: path.join(out, `${name}-end.png`)});
const heapWith = await heap();
if (process.argv.includes("--open3d")) {
    await send({type: "ark:mine", value: true});
    await send({type: "ark:visitor", visitor: {slug: "red-fox", name: "Red Fox", label: "visiting"}});
    await send({type: "ark:view", view: "3d"});
    for (let i = 0; i < 600 && !told.some((m) => m.type === "ark:ready" && !m.view); i++) await page.waitForTimeout(100);
    await page.waitForTimeout(6000);
}
await context.close();
await browser.close();
server.close();
let mp4 = null;
if (frames.length > 2) {
    const dir = path.join(out, `frames-${name}`);
    mkdirSync(dir, {recursive: true});
    const list = [];
    frames.forEach((frame, i) => {
        const file = path.join(dir, `f${String(i).padStart(5, "0")}.jpg`);
        writeFileSync(file, frame.data);
        list.push(`file '${file}'`, `duration ${frames[i + 1] ? Math.max(frames[i + 1].at - frame.at, 0.001).toFixed(4) : "0.5"}`);
    });
    writeFileSync(path.join(dir, "list.txt"), list.join("\n"));
    mp4 = path.join(out, `${name}.mp4`);
    spawnSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-an", mp4], {stdio: "ignore"});
}
console.log(JSON.stringify({name, warm, throttle, mbps, startedEarly: early, state: answer?.state ?? null, firstMoveMs: answer ? answer.at - shown : null, ready: told.filter((m) => m.type === "ark:ready").map((m) => m.view ?? "3d"), arrivals: told.filter((m) => m.type === "ark:arrival").map((m) => `${m.view} ${m.state}`), visitor: told.filter((m) => m.type === "ark:visitor-id").map((m) => m.id), can: told.find((m) => m.type === "ark:can")?.arrival ?? null, canMs: (told.find((m) => m.type === "ark:can")?.at ?? 0) - openedAt, kB: Math.round(loaded.reduce((sum, file) => sum + file.bytes, 0) / 1000), files: loaded.map((file) => `${file.url.split("/").slice(-2).join("/")} ${Math.round(file.bytes / 1000)}`), heapMB: [heapBefore, heapWith], frameMs: ms.length ? {n: ms.length, p50: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)], max: ms.at(-1)} : null, heldBeforeMs: held, errors, mp4}));
