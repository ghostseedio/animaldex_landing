#!/usr/bin/env node
/**
 * The environment layer's blooms and swarms picture check (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §13):
 * stills of fixture crops and emergences on the live world (v3), as the record's vegetation read would carry them
 * (`mast`, `mastType`, `mastPhase`, `mastUntil`; `emergence`, `emergenceUntil`), each beside the same view without:
 * a woodland mast year, a rainforest's general flowering and its fruit, a desert superbloom and its seed heads, termite
 * alates rising from a mound at dusk, mayflies over the river at dusk.
 *
 *   node scripts/ark-bloom-shots.mjs [--out <dir>] [--gpu metal|swiftshader] [--headed] [--width 1280 --height 800]
 *
 * Writes <out>/<sheet>-<shot>.jpg and <out>/mast-sheet.jpg, bloom-sheet.jpg, emergence-sheet.jpg.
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
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "fire-shots")));
const gpu = arg("gpu", "metal");
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "800"));

const site = path.join(root, ".ark-golden", "site-bloom");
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
<title>Ark bloom shots</title>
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


const DAY = 1200.5;
const MAST = {woodland: {mast: 2.7, mastType: "mast", mastPhase: "crop", mastUntil: 1300}, mountains: {mast: 2.4, mastType: "mast", mastPhase: "crop", mastUntil: 1300}};
const FLOWERS = {rainforest: {mast: 3.1, mastType: "general_flowering", mastPhase: "flowers", mastUntil: 1400}};
const FRUIT = {rainforest: {mast: 2.8, mastType: "general_flowering", mastPhase: "crop", mastUntil: 1400}};
const SUPERBLOOM = {desert: {mast: 3.2, mastType: "superbloom", mastPhase: "flowers", mastUntil: 1300}};
const SEEDS = {desert: {mast: 2.6, mastType: "superbloom", mastPhase: "crop", mastUntil: 1300}};
const ALATES = {grassland: {emergence: "alates", emergenceUntil: 1203}, woodland: {emergence: "alates", emergenceUntil: 1203}, desert: {emergence: "alates", emergenceUntil: 1203}};
const MAYFLIES = {river_lake: {emergence: "mayflies", emergenceUntil: 1202}, wetland: {emergence: "mayflies", emergenceUntil: 1202}};

const hearts = {};
for (const zone of ["woodland", "rainforest", "desert", "grassland"]) hearts[zone] = await page.evaluate((z) => window.__arkGolden.zoneHeart(z), zone);
const mound = (await page.evaluate(({h}) => window.__arkGolden.swarmSitesNear("grassland", h.x, h.z), {h: hearts.grassland})).find((s) => s.mound) ?? null;
const water = (await page.evaluate(() => window.__arkGolden.zoneSite("river_lake")));
const pool = water ? (await page.evaluate(({w}) => window.__arkGolden.swarmSitesNear("river_lake", w.x, w.z), {w: water}))[0] ?? null : null;
log("sites", JSON.stringify({mound: mound && {x: mound.x, z: mound.z, top: mound.top}, pool: pool && {x: pool.x, z: pool.z, y: pool.y}}));

const at = (p, lift = 1) => ({x: p.x, y: (p.y ?? p.top ?? 0) + lift, z: p.z});
const SHOTS = [
    {sheet: "mast", name: "woodland-before", label: "Woodland, an ordinary year", zones: {}, view: {target: at(hearts.woodland, 6), distance: 48, polar: 1.0, azimuth: 0.6}, time: "day"},
    {sheet: "mast", name: "woodland-mast", label: "A mast year: crowns flecked with nuts", zones: MAST, view: {target: at(hearts.woodland, 6), distance: 48, polar: 1.0, azimuth: 0.6}, time: "day"},
    {sheet: "mast", name: "woodland-floor-before", label: "The woodland floor, an ordinary year", zones: {}, view: {target: at(hearts.woodland, 0.2), distance: 4.5, polar: 0.95, azimuth: 0.6}, time: "day"},
    {sheet: "mast", name: "woodland-litter", label: "A mast year: acorns and beech nuts underfoot", zones: MAST, view: {target: at(hearts.woodland, 0.2), distance: 4.5, polar: 0.95, azimuth: 0.6}, time: "day"},
    {sheet: "bloom", name: "rainforest-before", label: "Rainforest, an ordinary year", zones: {}, view: {target: at(hearts.rainforest, 22), distance: 115, polar: 0.82, azimuth: 2.2}, time: "day"},
    {sheet: "bloom", name: "rainforest-flowering", label: "General flowering: the whole forest in bloom", zones: FLOWERS, view: {target: at(hearts.rainforest, 22), distance: 115, polar: 0.82, azimuth: 2.2}, time: "day"},
    {sheet: "bloom", name: "rainforest-fruit", label: "Then the fruit, and windfalls below", zones: FRUIT, view: {target: at(hearts.rainforest, 22), distance: 115, polar: 0.82, azimuth: 2.2}, time: "day"},
    {sheet: "bloom", name: "desert-before", label: "Desert, an ordinary year", zones: {}, view: {target: at(hearts.desert), distance: 40, polar: 1.2, azimuth: 1.1}, time: "day"},
    {sheet: "bloom", name: "desert-superbloom", label: "A superbloom: the desert carpeted in flowers", zones: SUPERBLOOM, view: {target: at(hearts.desert), distance: 40, polar: 1.2, azimuth: 1.1}, time: "day"},
    {sheet: "bloom", name: "desert-close", label: "The carpet up close", zones: SUPERBLOOM, view: {target: at(hearts.desert, 0.1), distance: 3.2, polar: 0.9, azimuth: 1.1}, time: "day"},
    {sheet: "bloom", name: "desert-seeds", label: "After: the seed heads drying gold", zones: SEEDS, view: {target: at(hearts.desert), distance: 40, polar: 1.2, azimuth: 1.1}, time: "day"},
    ...(mound ? [
        {sheet: "emergence", name: "alates-before", label: "A termite mound at dusk", zones: {}, view: {target: at(mound, 6), distance: 34, polar: 1.3, azimuth: 0.3}, time: "dusk"},
        {sheet: "emergence", name: "alates", label: "Alates rising after the rain, birds hawking them", zones: ALATES, view: {target: at(mound, 6), distance: 34, polar: 1.3, azimuth: 0.3}, time: "dusk"},
        {sheet: "emergence", name: "alates-close", label: "The swarm from the other side, nearer", zones: ALATES, view: {target: at(mound, 7), distance: 24, polar: 1.36, azimuth: 3.44}, time: "dusk"}
    ] : []),
    ...(pool ? [
        {sheet: "emergence", name: "mayflies-before", label: "The river at dusk", zones: {}, view: {target: at(pool, 2), distance: 26, polar: 1.36, azimuth: 1.9}, time: "dusk"},
        {sheet: "emergence", name: "mayflies", label: "Mayflies rising over the water in clouds", zones: MAYFLIES, view: {target: at(pool, 2), distance: 26, polar: 1.36, azimuth: 1.9}, time: "dusk"},
        {sheet: "emergence", name: "mayflies-night", label: "Mayflies by night, bats and swallows through them", zones: MAYFLIES, view: {target: at(pool, 2), distance: 26, polar: 1.36, azimuth: 1.9}, time: "night"}
    ] : [])
];
const files = {};
const report = [];
// (Every "before" first: the record keeps a swarm until its last night, as the page does, so a later "before" would show it.)
const order = [...SHOTS.filter((shot) => shot.name.endsWith("-before")), ...SHOTS.filter((shot) => !shot.name.endsWith("-before"))];
for (const shot of order) {
    const state = await page.evaluate(({zones, day}) => window.__arkGolden.bloom(zones, day), {zones: shot.zones, day: DAY});
    await page.evaluate(({view, time}) => window.__arkGolden.shootAt(view, time), {view: shot.view, time: shot.time});
    await page.waitForTimeout(1500);
    const png = await page.screenshot({type: "png"});
    const file = path.join(out, `${shot.sheet}-${shot.name}.jpg`);
    await sharp(png).jpeg({quality: 80, mozjpeg: true}).toFile(file);
    (files[shot.sheet] ??= []).push({file, label: shot.label, slot: SHOTS.indexOf(shot)});
    const after = await page.evaluate(() => window.__arkEnv?.state?.() ?? null);
    report.push({...shot, state: after && {bloom: after.bloom, swarms: after.swarms ?? []}});
    log(shot.sheet, shot.name, JSON.stringify(after && {bloom: after.bloom, swarms: after.swarms?.length ?? 0}));
}
const tileW = Math.round(width / 2);
const tileH = Math.round(height / 2);
for (const [sheet, list] of Object.entries(files)) {
    list.sort((a, b) => a.slot - b.slot);
    const tiles = await Promise.all(list.map(async ({file, label}) => {
        const svg = Buffer.from(`<svg width="${tileW}" height="${tileH}"><rect x="0" y="0" width="${tileW}" height="34" fill="rgba(0,0,0,0.45)"/><text x="12" y="23" font-family="Helvetica, Arial" font-size="19" fill="#fff">${label}</text></svg>`);
        return sharp(file).resize(tileW, tileH).composite([{input: svg, top: 0, left: 0}]).toBuffer();
    }));
    const cols = 3;
    const rows = Math.ceil(tiles.length / cols);
    await sharp({create: {width: tileW * cols, height: tileH * rows, channels: 3, background: "#222"}})
        .composite(tiles.map((input, i) => ({input, left: (i % cols) * tileW, top: Math.floor(i / cols) * tileH})))
        .jpeg({quality: 78, mozjpeg: true})
        .toFile(path.join(out, `${sheet}-sheet.jpg`));
}
writeFileSync(path.join(out, "bloom-shots.json"), JSON.stringify({report, errors: errors.slice(0, 20)}, null, 2));
log("done", out, errors.length ? `${errors.length} page errors` : "no page errors");
await browser.close();
server.close();
