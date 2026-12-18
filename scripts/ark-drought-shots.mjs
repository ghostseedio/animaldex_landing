#!/usr/bin/env node
/**
 * The environment layer's picture check (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §3.4): stills of a zone in
 * a fixture drought on the live world (v3, `golden-world-pick.ts`), as the record's vegetation read would carry it:
 * before, moderate, severe, extreme, the returning rains' spell and the green flush after.
 *
 *   node scripts/ark-drought-shots.mjs [--out <dir>] [--zones grassland,wetland] [--gpu metal|swiftshader] [--headed] [--width 1280 --height 800]
 *
 * Builds `src/ark-scene/golden-entry.ts` as the golden harness does, opens `golden.html?quality=high`, and for each zone
 * frames its site from a fixed view, then draws each phase (`__arkGolden.drought`, the Ark day pinned) and takes a JPEG.
 * Writes <out>/<zone>-<phase>.jpg and <out>/<zone>-sheet.jpg (the phases side by side, labelled).
 */
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "drought-shots")));
const gpu = arg("gpu", "metal");
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "800"));
const zones = arg("zones", "grassland,wetland").split(",");

/** The rains are back on this Ark day in every fixture; each phase is drawn at its own day. */
const UNTIL = 1300;
/** Phases: the zone's read (its grass level as the engine's test worlds have it, DESIGN §11) and the Ark day drawn. */
const PHASES = [
    {name: "before", label: "Before", zone: null, day: 1200},
    {name: "moderate", label: "Moderate drought", zone: {level: 0.78, drought: 0.38, droughtUntil: UNTIL}, day: 1200},
    {name: "severe", label: "Severe drought", zone: {level: 0.4, drought: 0.52, droughtUntil: UNTIL}, day: 1200},
    {name: "extreme", label: "Extreme drought", zone: {level: 0.18, drought: 0.78, droughtUntil: UNTIL}, day: 1200},
    {name: "rains", label: "The rains return", zone: {level: 0.2, drought: 0.62, droughtUntil: UNTIL}, day: UNTIL - 10 + 1.2},
    {name: "after", label: "After the rains", zone: {level: 0.45, droughtEnded: UNTIL}, day: UNTIL + 2}
];
/**
 * The zones that dry with each (the engine's region correlation, ρ 0.6: sister zones are often dry together; DESIGN §2.1),
 * and how much drier (the same SPI is a bigger deficit where rain varies more: desert CV 0.40 × β 0.9 against grassland's
 * 0.30 × 1.0).
 */
const SISTERS = {grassland: [["desert", 1.2]], desert: [["grassland", 0.83]]};
/** Each zone's view: from its site, this far, this high (polar from straight down), this bearing. */
const VIEWS = {
    grassland: [{tag: "", distance: 30, polar: 1.2, azimuth: 0.7, lift: 0.6}, {tag: "-close", distance: 8, polar: 1.25, azimuth: 0.7, lift: 0.3}],
    wetland: [{tag: "", distance: 30, polar: 1.12, azimuth: 2.2, lift: 0.3}],
    desert: [{tag: "", distance: 26, polar: 1.2, azimuth: 0.4, lift: 0.6}],
    river_lake: [{tag: "", distance: 34, polar: 1.1, azimuth: 1.4, lift: 0.3}],
    woodland: [{tag: "", distance: 24, polar: 1.2, azimuth: 0.9, lift: 0.8}]
};

const site = path.join(root, ".ark-golden", "site-drought");
mkdirSync(site, {recursive: true});
mkdirSync(out, {recursive: true});
await build({
    entryPoints: [path.join(root, "src/ark-scene/golden-entry.ts")],
    outfile: path.join(site, "golden-scene.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.ARK_GPU": JSON.stringify("webgl"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("")},
    logLevel: "warning"
});
writeFileSync(path.join(site, "golden.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ark drought shots</title>
<style>html,body{margin:0;height:100%;background:#ecdcc4;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./golden-scene.js"></script></body></html>
`);
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const fromPublic = url.pathname.startsWith("/ark/");
    const folder = fromPublic ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "golden.html");
    if (!file.startsWith(folder) || !existsSync(file)) return void response.writeHead(404).end();
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".wasm") ? "application/wasm" : file.endsWith(".glb") ? "model/gltf-binary" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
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
const {chromium} = await import("playwright-core");
const gpuArgs = gpu === "swiftshader" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=angle"] : ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];
const browser = await chromium.launch({executablePath: process.env.ARK_CHROMIUM || cachedChromium() || undefined, headless: !flag("headed"), args: [...(flag("headed") ? [] : ["--headless=new"]), ...gpuArgs, "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text().slice(0, 300));
});
await page.goto(`${base}/golden.html?quality=high`, {waitUntil: "domcontentloaded", timeout: 180_000});
await page.waitForFunction(() => window.__arkGolden || window.__arkGoldenError, null, {timeout: 180_000});
const failed = await page.evaluate(() => window.__arkGoldenError ?? null);
if (failed) throw new Error(failed);
log("page up; preparing models");
await page.evaluate(() => window.__arkGolden.prepare());

const report = {};
for (const zone of zones) for (const look of VIEWS[zone] ?? VIEWS.grassland) {
    const centre = await page.evaluate((z) => window.__arkGolden.zoneHeart(z), zone);
    if (!centre) {
        log(zone, "no site");
        continue;
    }
    const view = {target: {x: centre.x, y: Math.max(centre.y ?? 0, 0) + look.lift, z: centre.z}, distance: look.distance, polar: look.polar, azimuth: look.azimuth};
    const files = [];
    for (const phase of PHASES) {
        const zonesOf = (entry) => {
            if (!entry) return {};
            const out = {[zone]: entry};
            for (const [sister, k] of SISTERS[zone] ?? []) out[sister] = {...entry, ...(entry.drought !== undefined ? {drought: Math.min(0.95, entry.drought * k)} : {})};
            return out;
        };
        await page.evaluate(({zones, day}) => window.__arkGolden.drought({zones, arkDay: day}), {zones: zonesOf(phase.zone), day: phase.day});
        await page.evaluate(({view}) => window.__arkGolden.shootAt(view, "day"), {view});
        const png = await page.screenshot({type: "png"});
        const file = path.join(out, `${zone}${look.tag}-${phase.name}.jpg`);
        await sharp(png).jpeg({quality: 80, mozjpeg: true}).toFile(file);
        files.push({file, label: phase.label});
        log(zone, phase.name, path.basename(file));
    }
    // The sheet: the phases in a 3 × 2 grid, each labelled, at half size.
    const tileW = Math.round(width / 2);
    const tileH = Math.round(height / 2);
    const tiles = await Promise.all(files.map(async ({file, label}) => {
        const svg = Buffer.from(`<svg width="${tileW}" height="${tileH}"><rect x="0" y="0" width="${tileW}" height="34" fill="rgba(0,0,0,0.45)"/><text x="12" y="23" font-family="Helvetica, Arial" font-size="19" fill="#fff">${label}</text></svg>`);
        return sharp(file).resize(tileW, tileH).composite([{input: svg, top: 0, left: 0}]).toBuffer();
    }));
    const sheet = path.join(out, `${zone}${look.tag}-sheet.jpg`);
    await sharp({create: {width: tileW * 3, height: tileH * 2, channels: 3, background: "#222"}})
        .composite(tiles.map((input, i) => ({input, left: (i % 3) * tileW, top: Math.floor(i / 3) * tileH})))
        .jpeg({quality: 78, mozjpeg: true})
        .toFile(sheet);
    report[`${zone}${look.tag}`] = {view, files: files.map((f) => path.basename(f.file)), sheet: path.basename(sheet)};
}
writeFileSync(path.join(out, "shots.json"), JSON.stringify({report, errors: errors.slice(0, 20)}, null, 2));
log("done", out, errors.length ? `${errors.length} page errors (shots.json)` : "no page errors");
await browser.close();
server.close();
