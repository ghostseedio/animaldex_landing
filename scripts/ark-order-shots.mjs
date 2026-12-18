#!/usr/bin/env node
/**
 * Orders' picture check (lane orders-scene; ~/AnimalDex-work/animal-commands/DESIGN.md §7): frame strips of orders acted on
 * the real scene and rigs, as a viewer's page draws an order session (`src/ark-scene/golden-orders.ts`): the room's own
 * script through the page's mover, the beats' clips and lean from the wire, the herd's bunch from the scene.
 *
 *   node scripts/ark-order-shots.mjs [--out <dir>] [--only otter_spin_10,...] [--every 0.6] [--gpu metal|swiftshader] [--headed] [--before <dir>]
 *
 * Builds `src/ark-scene/golden-entry.ts` as the golden harness does (scripts/ark-golden-shots.mjs), opens
 * `golden.html?orders=1` (an otter and an orangutan aboard the v2 fixture), and for each shot frames the animal, plays the
 * order and captures a frame every `--every` seconds. Writes <out>/<shot>/frame-NN.png, <out>/<shot>.png (the strip) and
 * <out>/shots.json (each frame's time and beat). Lane orders-polish: each shot framed close on what acts (the animal, or
 * the herd's middle for a bunch, the herd and the hunter for one that backs off); `--before <dir>` (an earlier run's
 * out) adds <out>/<shot>_before_after.png: six frames of each, the earlier run's on top.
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
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "order-shots")));
const every = Number(arg("every", "0.6"));
const before = arg("before", "") ? path.resolve(arg("before", "")) : null;
const gpu = arg("gpu", "metal");

const plan = (over) => ({asked: 1, count: 1, give_up_at: null, engine: false, ...over});
/** The shots: the §12 acceptance cases (decisions as lane will's judge makes them). */
const SHOTS = {
    otter_spin_10: {slug: "european-otter", zone: "river_lake", decision: "accept", plan: plan({kind: "routine", act: "spin", asked: 10, count: 10}), distance: 2.8, polar: 1.2},
    zebra_spin_gives_up_5: {slug: "plains-zebra", zone: "grassland", decision: "partial", plan: plan({kind: "routine", act: "spin", asked: 10, count: 5, give_up_at: 5, beat: "dizzy"}), distance: 6.5, polar: 1.25, every: 0.5},
    otter_spin_dizzy_4: {slug: "european-otter", zone: "river_lake", decision: "partial", plan: plan({kind: "routine", act: "spin", asked: 10, count: 4, give_up_at: 4, beat: "dizzy"}), distance: 2.8, polar: 1.2, every: 0.5},
    zebra_spin_bored_3: {slug: "plains-zebra", zone: "grassland", decision: "partial", plan: plan({kind: "routine", act: "spin", asked: 10, count: 3, give_up_at: 3, beat: "bored"}), distance: 8, polar: 1.2},
    lion_spin_tired_2: {slug: "african-lion", zone: "grassland", decision: "partial", plan: plan({kind: "routine", act: "spin", asked: 6, count: 2, give_up_at: 2, beat: "yawn"}), distance: 5.5, polar: 1.25},
    zebra_alarm_herd_bunch: {slug: "plains-zebra", zone: "grassland", decision: "accept", plan: plan({kind: "alarm", act: "warn_group", beat: "alarm_call", engine: true}), frame: "herd", distance: 15, polar: 1.0, tail: 16},
    orangutan_refuses_fight: {slug: "bornean-orangutan", zone: "rainforest", decision: "refuse", plan: plan({kind: "none", act: "fight", count: 0, beat: "look_at_owner", target: "sun-bear"}), distance: 3.4, polar: 1.15, every: 0.4},
    orangutan_cannot_fly: {slug: "bornean-orangutan", zone: "rainforest", decision: "cannot", plan: plan({kind: "none", act: "fly", count: 0}), distance: 3.4, polar: 1.15, every: 0.4},
    lion_backs_off_herd: {hunt: true, slug: "african-lion", group: "plains-zebra", distance: 16, polar: 1.15, every: 0.8}
};
const only = arg("only", "") ? arg("only", "").split(",") : Object.keys(SHOTS);

const site = path.join(root, ".ark-golden", "site-orders");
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
<title>Ark order shots</title>
<style>html,body{margin:0;height:100%;background:#ecdcc4;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./golden-scene.js"></script></body></html>
`);
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const fromPublic = url.pathname.startsWith("/ark/graphics/") || url.pathname.startsWith("/ark/basis/") || url.pathname.startsWith("/ark/assets/");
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

const context = await browser.newContext({viewport: {width: 960, height: 640}, deviceScaleFactor: 1});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
await page.goto(`${base}/golden.html?orders=1&quality=high`, {waitUntil: "domcontentloaded", timeout: 180_000});
await page.waitForFunction(() => window.__arkGolden || window.__arkGoldenError, null, {timeout: 180_000});
const failed = await page.evaluate(() => window.__arkGoldenError ?? null);
if (failed) throw new Error(failed);
log("page up; preparing models");
await page.evaluate(() => window.__arkGolden.prepare());

const report = {};
for (const name of only) {
    const shot = SHOTS[name];
    if (!shot) continue;
    log(name);
    // (Its close-up framing first: the animal found, its rig in and playing.)
    const found = await page.evaluate((s) => window.__arkGolden.animal(s.slug, "day", {look: true, still: false}), shot);
    if (!found.found) {
        log(name, "no such animal drawn");
        report[name] = {found: false};
        continue;
    }
    // (Its own framing for the order: close on the animal for a spin, a stagger or a turn; on the herd's middle for a
    // bunch; on the herd and the hunter's way in for one that backs off. Held still.)
    let played;
    // (A herd shot: the alarm raised in the middle of the kind's biggest herd.)
    if (shot.frame === "herd") found.id = (await page.evaluate((slug) => window.__arkGolden.herdLeader(slug), shot.slug)) ?? found.id;
    if (shot.hunt) {
        const group = await page.evaluate((s) => window.__arkGolden.animal(s.group, "day", {look: false, still: false}), shot);
        // (The biggest herd of the kind: the one the hunter comes for.)
        if (group.found) group.id = (await page.evaluate((slug) => window.__arkGolden.herdLeader(slug), shot.group)) ?? group.id;
        if (!group.found) {
            log(name, "no herd drawn");
            report[name] = {found: false};
            continue;
        }
        const herd = await page.evaluate(({id, slug}) => window.__arkGolden.herdOf(id, slug), {id: group.id, slug: shot.group});
        // (The camera where the harness found a clear sight of the herd; the hunter comes in across the view, 90° round
        // from it, and the view is held on the middle of the herd and where the hunter stops.)
        const round = Array.from({length: 12}, (_, k) => (group.view?.azimuth ?? 0) + (k * Math.PI) / 6);
        // (The hunter's way: in from 17 m, stopping ~10 m off, walking off past where it came in; the view on its middle.)
        const path = {turn: Math.PI / 2, along: [5, 10, 14, 18], shift: 5};
        const best = await page.evaluate(({herd, distance, polars, round, path}) => window.__arkGolden.clearestView({x: herd.x, y: herd.y, z: herd.z}, distance, polars, round, 4, path), {herd, distance: shot.distance, polars: [shot.polar, shot.polar + 0.15], round: [...round, ...round.map((a) => a + Math.PI / 12)], path});
        const azimuth = best?.azimuth ?? group.view?.azimuth ?? 0;
        const bearing = azimuth + path.turn;
        log(name, "clutter", best?.clutter?.toFixed(2), "hidden", best?.hidden?.toFixed(2), "polar", best?.polar?.toFixed(2));
        await page.waitForTimeout(1500);
        played = await page.evaluate(({hunter, s, group, bearing}) => window.__arkGolden.playHunt(hunter, s.slug, group, s.group, bearing, 17), {hunter: found.id, s: shot, group: group.id, bearing});
    } else {
        // (Round the harness's clear sight of it (`animal`), the azimuth with least in front (`clearestView`): near its
        // front for one alone (a refusal looks at you), any way round a herd.)
        const best = await page.evaluate(async ({id, slug, distance, polar, herd, azimuth}) => {
            const h = window.__arkGolden.handle;
            const at = h.locate(id);
            if (!at) return null;
            const mid = herd ? window.__arkGolden.herdOf(id, slug) : null;
            const target = mid ? {x: mid.x, y: mid.y, z: mid.z} : {x: at.x, y: at.y, z: at.z};
            const base = azimuth ?? at.yaw + 0.6;
            const round = herd ? Array.from({length: 12}, (_, k) => base + (k * Math.PI) / 6) : [0, 0.45, -0.45, 0.9, -0.9].map((d) => base + d);
            return window.__arkGolden.clearestView(target, distance, herd ? [polar, polar + 0.15] : polar, round, herd ? 4 : 0);
        }, {id: found.id, slug: shot.slug, distance: shot.distance, polar: shot.polar, herd: shot.frame === "herd", azimuth: found.view?.azimuth ?? null});
        log(name, "clutter", best?.clutter?.toFixed(2), "hidden", best?.hidden?.toFixed(2), "polar", best?.polar?.toFixed(2));
        await page.waitForTimeout(600);
        played = await page.evaluate(({id, s, orderId}) => window.__arkGolden.playOrder(id, s.slug, s.zone, s.plan, s.decision, orderId), {id: found.id, s: shot, orderId: String(9000 + Object.keys(report).length)});
    }
    if (!played) {
        log(name, "nothing to act");
        report[name] = {found: true, played: false};
        continue;
    }
    const seconds = played.seconds + (shot.tail ?? 1.5);
    const dir = path.join(out, name);
    mkdirSync(dir, {recursive: true});
    const frames = [];
    const started = Date.now();
    const step = shot.every ?? every;
    for (let k = 0; ; k++) {
        const due = started + k * step * 1000;
        const wait = due - Date.now();
        if (wait > 0) await page.waitForTimeout(wait);
        const t = (Date.now() - started) / 1000;
        if (t > seconds) break;
        const file = path.join(dir, `frame-${String(k).padStart(2, "0")}.png`);
        await page.screenshot({path: file});
        const beat = [...played.beats].reverse().find((b) => b.t <= t)?.beat ?? (t > played.seconds ? "after" : "?");
        frames.push({file: path.basename(file), t: Math.round(t * 10) / 10, beat});
    }
    report[name] = {found: true, id: found.id, seconds: played.seconds, beats: played.beats, frames};
    // (The strip: the frames in rows of six, each labelled with its time and beat.)
    const cols = 6;
    const w = 320;
    const h = 214;
    const rows = Math.ceil(frames.length / cols);
    const tiles = await Promise.all(frames.map(async (f, i) => {
        const label = Buffer.from(`<svg width="${w}" height="24"><rect width="${w}" height="24" fill="black" fill-opacity="0.55"/><text x="8" y="17" font-family="Helvetica" font-size="14" fill="white">${f.t.toFixed(1)} s · ${f.beat}</text></svg>`);
        const input = await sharp(path.join(dir, f.file)).resize(w, h).composite([{input: label, top: 0, left: 0}]).png().toBuffer();
        return {input, top: Math.floor(i / cols) * h, left: (i % cols) * w};
    }));
    await sharp({create: {width: cols * w, height: rows * h, channels: 3, background: "#222"}}).composite(tiles).png().toFile(path.join(out, `${name}.png`));
    log(name, frames.length, "frames,", played.seconds.toFixed(1), "s acted");
    // (Before and after: six frames of each across what it acted, the earlier run's on top.)
    const was = before && existsSync(path.join(before, "shots.json")) ? JSON.parse(readFileSync(path.join(before, "shots.json"), "utf8")).report?.[name] : null;
    if (was?.frames?.length) {
        const pick = (list, acted) => {
            const inside = list.filter((f) => f.t <= acted);
            const from = inside.length >= 6 ? inside : list;
            return Array.from({length: 6}, (_, i) => from[Math.round((i * (from.length - 1)) / 5)]);
        };
        const rowsOf = [
            {label: "before", dir: path.join(before, name), frames: pick(was.frames, was.seconds ?? Infinity)},
            {label: "after", dir, frames: pick(frames, played.seconds)}
        ];
        const pairTiles = [];
        for (const [r, row] of rowsOf.entries()) {
            for (const [i, f] of row.frames.entries()) {
                const file = path.join(row.dir, f.file);
                if (!existsSync(file)) continue;
                const label = Buffer.from(`<svg width="${w}" height="24"><rect width="${w}" height="24" fill="${row.label === "after" ? "#0b6e4f" : "black"}" fill-opacity="0.7"/><text x="8" y="17" font-family="Helvetica" font-size="14" fill="white">${row.label} · ${f.t.toFixed(1)} s · ${f.beat}</text></svg>`);
                pairTiles.push({input: await sharp(file).resize(w, h).composite([{input: label, top: 0, left: 0}]).png().toBuffer(), top: r * h, left: i * w});
            }
        }
        await sharp({create: {width: 6 * w, height: 2 * h, channels: 3, background: "#222"}}).composite(pairTiles).png().toFile(path.join(out, `${name}_before_after.png`));
    }
    await page.waitForTimeout(1500);
}
writeFileSync(path.join(out, "shots.json"), JSON.stringify({report, errors: errors.slice(0, 20)}, null, 1));
log("wrote", out, errors.length ? `${errors.length} page errors` : "");
await browser.close();
server.close();
