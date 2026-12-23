#!/usr/bin/env node
/** FIRST-MINUTES: the first meeting on the apps' own page (embed.html, Lite), with a slow or missing picture of its place.
 *  node scripts/first-minutes/meet-page.mjs --world <snapshot.json> --kind european-robin --out <dir> [--delay 8000 | --drop] [--soft] [--still] [--hidden] [--unpainted] [--name x]
 *  --still: reduced motion. --hidden: loaded ahead, covered. --unpainted: what the browser paints itself on the stage (its gradient,
 *  a picture element) never comes, as on a busy Android phone: only what is drawn with the animal is there.
 *  Local files only (the models come from their public address). Prints what the page told the app and when, and keeps what a
 *  person would have seen: the compositor's own frames from the moment it says "started". */
import {createServer} from "node:http"; import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from "node:fs";
import path from "node:path"; import {fileURLToPath} from "node:url"; import {chromium} from "playwright-core";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const arg = (n, f) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : f; };
const has = (n) => process.argv.includes("--" + n);
const out = path.resolve(arg("out", ".")), name = arg("name", "page"), delay = Number(arg("delay", "0")); mkdirSync(out, {recursive: true});
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".wasm": "application/wasm"};
const asked = [];
const server = createServer(async (q, r) => {
    const u = decodeURIComponent(new URL(q.url, "http://x").pathname), f = path.join(root, u);
    if (u.startsWith("/api/feature-flags")) return void r.writeHead(200, {"content-type": "application/json"}).end('{"flags":{"ark_arrival_scene":true}}');
    if (u.includes("/assets/meet/")) {
        asked.push(Date.now());
        if (delay) await new Promise((d) => setTimeout(d, delay));
        if (has("drop")) return void r.writeHead(503).end();
    }
    if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) return void r.writeHead(404).end();
    r.writeHead(200, {"content-type": T[path.extname(f)] ?? "application/octet-stream"}).end(readFileSync(f));
});
await new Promise((d) => server.listen(0, "127.0.0.1", d));
const world = JSON.parse(readFileSync(arg("world"), "utf8")), snapshot = world.snapshot ?? world;
const animal = snapshot.animals.find((a) => a.model_slug === arg("kind"));
if (!animal) { console.log("no such animal"); process.exit(1); }
const browser = await chromium.launch({channel: "chrome", headless: true, args: has("soft") ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : ["--enable-unsafe-swiftshader"])]});
const page = await (await browser.newContext({viewport: {width: 402, height: 874}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: has("still") ? "reduce" : "no-preference"})).newPage();
page.on("pageerror", (e) => console.log("error", e.message));
await page.addInitScript("window.__told = []; window.__arkClockSyncOff = true; window.AndroidArk = {postMessage: (s) => window.__told.push([Date.now(), s])};");
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", (f) => { frames.push([Date.now(), f.data]); void cdp.send("Page.screencastFrameAck", {sessionId: f.sessionId}).catch(() => undefined); });
if (has("soft")) await cdp.send("Emulation.setCPUThrottlingRate", {rate: Number(arg("rate", "4"))});
await page.goto(`http://127.0.0.1:${server.address().port}/ark/embed.html?view=lite&hud=1&insetTop=59&lang=en&mem=4&cores=6&snapshot=`);
const told = () => page.evaluate(() => window.__told);
const until = async (test, ms) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) { const row = (await told()).find(([, s]) => test(s)); if (row) return row; } return null; };
const say = (message) => page.evaluate((m) => window.postMessage(m, "*"), message);
if (has("hidden")) await say({type: "ark:visible", visible: false});
if (has("unpainted")) await page.addStyleTag({content: ".arkl-stage{background:none!important}.arkl-stage img{visibility:hidden!important}"});
await say({type: "ark:snapshot", snapshot});
console.log("can", (await until((s) => String(s).includes("ark:can"), 60000))?.[1]);
await page.waitForTimeout(800);
await say({type: "ark:inset", bottom: 250});
if (!has("hidden")) await say({type: "ark:visible", visible: true});
await cdp.send("Page.startScreencast", {format: "jpeg", quality: 70, maxWidth: 402, maxHeight: 874});
const t0 = Date.now();
await say({type: "ark:select", id: animal.id, closeUp: true, follow: true, arrival: true, meet: true, name: "Pip"});
if (has("hidden")) await page.waitForTimeout(6000).then(() => say({type: "ark:visible", visible: true}));
await page.waitForTimeout(400);
await page.screenshot({path: `${out}/${name}-waiting.png`});
console.log("waiting", JSON.stringify(await page.evaluate(() => ({text: document.body.innerText.replace(/\s+/g, " ").slice(0, 160)}))));
const said = await until((s) => String(s).includes("ark:arrival"), 90000);
console.log("said", said?.[1], said ? said[0] - t0 : null, "ms; picture asked", asked.map((t) => t - t0), "ms");
await page.waitForTimeout(3500);
await page.screenshot({path: `${out}/${name}-met.png`});
console.log("met", JSON.stringify(await page.evaluate(() => ({text: document.body.innerText.replace(/\s+/g, " ").slice(0, 160)}))));
if (said) {
    // The last frame shown before it said so, and the next ones.
    const at = Math.max(0, frames.findIndex(([t]) => t >= said[0]) - 1);
    frames.slice(at).filter((_, i) => i < 4 || i % 15 === 0).slice(0, 8).forEach(([t, data], i) => { writeFileSync(`${out}/${name}-f${i}.jpg`, Buffer.from(data, "base64")); console.log(`f${i}`, t - said[0]); });
}
await browser.close(); server.close(); console.log("PAGE_DONE");
