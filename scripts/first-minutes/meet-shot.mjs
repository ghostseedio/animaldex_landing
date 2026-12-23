#!/usr/bin/env node
/** FIRST-MINUTES: the first meeting on a phone's screen, still and film. Local files only.
 *  node scripts/first-minutes/meet-shot.mjs --world <snapshot.json> --kind european-robin --place <jpg> --horizon 0.5 --out <dir> --name robin [--seconds 7] [--hour 10.5] */
import {createServer} from "node:http"; import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from "node:fs"; import {spawnSync} from "node:child_process";
import path from "node:path"; import {fileURLToPath} from "node:url"; import {build} from "esbuild"; import {chromium} from "playwright-core";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (n, f) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : f; };
const out = path.resolve(arg("out")), site = path.join(out, "site"), name = arg("name", "meet"), seconds = Number(arg("seconds", "7")); mkdirSync(site, {recursive: true});
await build({entryPoints: [root + "/scripts/first-minutes/meet-entry.ts"], outfile: site + "/meet.js", bundle: true, format: "iife", platform: "browser", target: ["es2020"], tsconfig: root + "/tsconfig.json", define: {"process.env.NODE_ENV": '"development"'}, banner: {js: "var process = globalThis.process || {env: {}};"}, loader: {".json": "json"}, logLevel: "warning"});
writeFileSync(site + "/meet.html", '<!doctype html><meta name="viewport" content="width=device-width"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style><body><script src="./meet.js"></script>');
const T = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm"};
const placeFile = arg("place", "");
const server = createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, "http://x").pathname); const f = u === "/place" ? placeFile : u.startsWith("/ark/") ? path.join(root, "public", u) : path.join(site, u); if (!existsSync(f) || !statSync(f).isFile()) return void r.writeHead(404).end(); r.writeHead(200, {"content-type": T[path.extname(f)] ?? "application/octet-stream"}).end(readFileSync(f)); });
await new Promise((d) => server.listen(0, "127.0.0.1", d));
const animal = JSON.parse(readFileSync(arg("world"), "utf8")).snapshot.animals.find((a) => a.model_slug === arg("kind"));
if (!animal) { console.log("no such animal"); process.exit(1); }
const browser = await chromium.launch({channel: "chrome", headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"]});
const context = await browser.newContext({viewport: {width: 402, height: 874}, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...(process.argv.includes("--film") ? {recordVideo: {dir: out + "/raw", size: {width: 804, height: 1748}}} : {})});
const page = await context.newPage(); page.on("pageerror", (e) => console.log("error", e.message)); page.on("console", (c) => c.type() === "warning" && console.log(c.text().slice(0, 200)));
// (An awake hour for it: the clock moved, nothing else.)
await page.addInitScript(`(() => { const shift = ${Number(arg("shift", "0")) * 60000}; const now = Date.now.bind(Date); Date.now = () => now() + shift; window.__arkClockSyncOff = true; })();`);
await page.goto(`http://127.0.0.1:${server.address().port}/meet.html#${encodeURIComponent(JSON.stringify({animal, place: placeFile ? "/place" : null, horizon: Number(arg("horizon", "0.5")), heading: arg("heading", "") ? Number(arg("heading", "")) : undefined, covered: Number(arg("covered", "190")), modelBase: arg("models", "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark")}))}`);
await page.waitForFunction(() => window.__state !== "wait", null, {timeout: 90000}).catch(() => console.log("never started"));
console.log("state", await page.evaluate(() => window.__state), "way", await page.evaluate(() => document.querySelector(".arkl-stage")?.dataset.arkArrival));
for (const t of process.argv.includes("--one") ? [seconds] : [1.2, 2.4, seconds]) { await page.waitForTimeout(t === 1.2 ? 1200 : t === 2.4 ? 1200 : (process.argv.includes("--one") ? seconds : seconds - 2.4) * 1000); await page.screenshot({path: `${out}/${name}-${t}.png`}); }
await context.close(); await browser.close(); server.close(); console.log("MEET_DONE");
