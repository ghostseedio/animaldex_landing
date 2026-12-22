#!/usr/bin/env node
/**
 * The environment layer's wildfire picture check (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §12): stills of a
 * fixture grassland fire on the live world (v3), as the record's vegetation read would carry it (a FireSpec replayed on the
 * shared front module): before, the fire just lit, the front mid-way (by day and by night), the black scar after, and the
 * green flush.
 *
 *   node scripts/ark-fire-shots.mjs [--out <dir>] [--gpu metal|swiftshader] [--headed] [--width 1280 --height 800]
 *
 * Writes <out>/fire-<phase>.jpg and <out>/fire-sheet.jpg.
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

/**
 * The fixture fire: a dry-season grassland fire in a 0.35 page wind (W = 5 + 35 × 0.35 = 17 km/h: head speed (0.05 + 1.0 ×
 * 0.35) m/s × 3314 s per Ark day, length-to-breadth 1.1 W^0.464 ≈ 4, Alexander 1985), burning 35 % of what it can reach.
 */
const START = 1300;
const FIRE = {zone: "grassland", start: START, until: START + 2, ros: 0.4 * 3314, lb: 3.5, wx: 0.8, wz: 0.6, share: 0.35};
const site = path.join(root, ".ark-golden", "site-fire");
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
<title>Ark fire shots</title>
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

const heart = await page.evaluate(() => window.__arkGolden.zoneHeart("grassland"));
const lit = await page.evaluate(({fire, heart}) => window.__arkGolden.fire({...fire, x: heart.x, z: heart.z}, fire.start - 0.1), {fire: FIRE, heart});
if (!lit) throw new Error("no burnable grassland cell");
log("fire", JSON.stringify({x: lit.spec.x, z: lit.spec.z, out: lit.out, burnt: lit.burnt, reach: lit.reach}));
const side = Math.atan2(FIRE.wx, FIRE.wz) + Math.PI / 2;
const mid = START + (lit.out - START) * 0.5;
// (ark-env-scene2: the front a little further in, so the head's wall, its smoke and its plume are all in the frame.)
const late = START + (lit.out - START) * 0.62;
// (--warn, lane SIM-EVENTS: fire parity's smoke first, 0.1 Ark day before the flames, as the engine's fire_warning stores it.)
const WARN = flag("warn") ? START - 0.1 : undefined;
if (WARN !== undefined) FIRE.warn = WARN;
const PHASES = [
    ...(WARN !== undefined ? [
        {name: "smoke", label: "The smoke first: a wildfire is coming", day: START - 0.03, time: "day", frame: "ignition", distance: 85, polar: 1.2, turn: Math.PI},
        {name: "smoke-far", label: "The smoke from afar (no flames yet)", day: START - 0.01, time: "day", frame: "ignition", distance: 160, polar: 1.1, turn: Math.PI}
    ] : []),
    {name: "lit", label: "Lightning: the fire starts", day: START + 0.03, time: "day", frame: "line", distance: 34, polar: 1.2},
    {name: "front", label: "The front mid-way (day): the line, its smoke and plume", day: late, time: "day", frame: "line", distance: 95, polar: 1.18, turn: Math.PI},
    {name: "front-night", label: "The front mid-way (night)", day: late, time: "night", frame: "line", distance: 95, polar: 1.18, turn: Math.PI},
    {name: "front-close", label: "The head up close (dusk)", day: late, time: "dusk", frame: "head", distance: 18, polar: 1.3, turn: -0.2},
    {name: "scar", label: "The scar after", day: lit.out + 0.6, time: "day", frame: "burnt", distance: 70, polar: 1.0, turn: Math.PI},
    {name: "flush", label: "The green flush", day: lit.out + 20, time: "day", frame: "burnt", distance: 70, polar: 1.0, turn: Math.PI}
];
const files = [];
const report = {fire: lit, phases: []};
for (const phase of PHASES) {
    await page.evaluate(({fire, heart, day}) => window.__arkGolden.fire({...fire, x: heart.x, z: heart.z}, day), {fire: FIRE, heart, day: phase.day});
    const focus = await page.evaluate(({spec, day}) => window.__arkGolden.fireFocus(spec, day), {spec: lit.spec, day: phase.day});
    const at = (phase.frame === "head" ? focus.head ?? focus.line : phase.frame === "line" ? focus.line ?? focus.burnt : phase.frame === "burnt" ? focus.burnt : null) ?? {x: lit.spec.x, z: lit.spec.z, y: heart.y};
    const view = {target: {x: at.x, y: Math.max(at.y ?? 0, 0) + 1, z: at.z}, distance: phase.distance, polar: phase.polar, azimuth: side + (phase.turn ?? 0)};
    await page.evaluate(({view, time}) => window.__arkGolden.shootAt(view, time), {view, time: phase.time});
    // (The flames flicker and the smoke rises on the page's own clock: a second more for them to be up.)
    await page.waitForTimeout(1200);
    const png = await page.screenshot({type: "png"});
    const file = path.join(out, `fire-${phase.name}.jpg`);
    await sharp(png).jpeg({quality: 80, mozjpeg: true}).toFile(file);
    files.push({file, label: phase.label});
    const flames = await page.evaluate(() => {
        const m = window.__arkDebug?.scene?.getObjectByName("ark-fire-flames");
        if (!m) return null;
        const arr = m.geometry.getAttribute("iArr").array;
        const smoke = window.__arkDebug?.scene?.getObjectByName("ark-fire-smoke");
        const sparks = window.__arkDebug?.scene?.getObjectByName("ark-fire-sparks");
        return {count: m.geometry.instanceCount, visible: m.visible, now: m.material.uniforms.uNow.value, arr: Array.from(arr.slice(0, 5)), y: Array.from(m.geometry.getAttribute("iPos").array.slice(0, 6)), smoke: smoke ? {visible: smoke.visible, columns: smoke.material.uniforms.uBases.value.filter((c) => c.w > 0.01).map((c) => [Math.round(c.x), Math.round(c.y), Math.round(c.z), Math.round(c.w * 100) / 100])} : null, sparks: sparks ? {visible: sparks.visible, drawn: sparks.geometry.drawRange.count} : null, env: window.__arkEnv?.state?.().smoke ?? null};
    });
    report.phases.push({...phase, view, line: focus.line?.n ?? 0, flames});
    log(phase.name, path.basename(file));
}
const tileW = Math.round(width / 2);
const tileH = Math.round(height / 2);
const tiles = await Promise.all(files.map(async ({file, label}) => {
    const svg = Buffer.from(`<svg width="${tileW}" height="${tileH}"><rect x="0" y="0" width="${tileW}" height="34" fill="rgba(0,0,0,0.45)"/><text x="12" y="23" font-family="Helvetica, Arial" font-size="19" fill="#fff">${label}</text></svg>`);
    return sharp(file).resize(tileW, tileH).composite([{input: svg, top: 0, left: 0}]).toBuffer();
}));
await sharp({create: {width: tileW * 3, height: tileH * Math.ceil(tiles.length / 3), channels: 3, background: "#222"}})
    .composite(tiles.map((input, i) => ({input, left: (i % 3) * tileW, top: Math.floor(i / 3) * tileH})))
    .jpeg({quality: 78, mozjpeg: true})
    .toFile(path.join(out, "fire-sheet.jpg"));
// Before and after (ark-env-scene2): the previous sheet over the new one, when it is given.
const previous = arg("previous", null);
if (previous && existsSync(previous)) {
    const w = tileW * 3;
    const h = tileH * 2;
    const label = (text) => Buffer.from(`<svg width="${w}" height="44"><rect width="${w}" height="44" fill="#111"/><text x="14" y="30" font-family="Helvetica, Arial" font-size="24" fill="#fff">${text}</text></svg>`);
    const old = await sharp(previous).resize(w, h).toBuffer();
    const now = await sharp(path.join(out, "fire-sheet.jpg")).resize(w, h).toBuffer();
    await sharp({create: {width: w, height: h * 2 + 88, channels: 3, background: "#111"}})
        .composite([{input: label("Before (ark-env-scene, c0529ff36)"), top: 0, left: 0}, {input: old, top: 44, left: 0}, {input: label("After (ark-env-scene2): the flame front, sparks, smoke and plume, the fire's glow"), top: h + 44, left: 0}, {input: now, top: h + 88, left: 0}])
        .jpeg({quality: 78, mozjpeg: true})
        .toFile(path.join(out, "fire-before-after.jpg"));
}
writeFileSync(path.join(out, "fire-shots.json"), JSON.stringify({report, errors: errors.slice(0, 20)}, null, 2));
log("done", out, errors.length ? `${errors.length} page errors` : "no page errors");
await browser.close();
server.close();
