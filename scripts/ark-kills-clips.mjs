#!/usr/bin/env node
/**
 * The kills harness (lane ark-kills-real): builds `src/ark-scene/kills-entry.ts` into `.ark-golden/kills/` (gitignored),
 * serves it on localhost with the scene's art, and drives Chrome (playwright-core, channel "chrome"; the cached
 * Chromium when Chrome is missing) through a made-up server meal per pair, on the page's controlled clock: frames at the
 * meal's moments (the chase, the catch, the feeding bouts, the swallow, the drink, the rest, the scavengers, the traces)
 * and a contact strip per pair, each frame labelled with what the card and the marker say.
 *
 *   node scripts/ark-kills-clips.mjs --out <dir> [--pairs lion,heron,hawk,python] [--width 1280 --height 720]
 */
import {execFileSync} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "kills-shots")));
const pairs = arg("pairs", "lion,heron,hawk,python").split(",");
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "720"));
mkdirSync(out, {recursive: true});

const site = path.join(root, ".ark-golden", "kills");
mkdirSync(site, {recursive: true});
await build({
    entryPoints: [path.join(root, "src/ark-scene/kills-entry.ts")],
    outfile: path.join(site, "kills-scene.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development")},
    logLevel: "warning"
});
writeFileSync(path.join(site, "kills.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark kills</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}#note{position:fixed;left:10px;top:8px;z-index:9;font:600 13px/1.35 ui-sans-serif,system-ui;color:#fff;text-shadow:0 1px 3px #000;white-space:pre}</style>
</head><body><div id="ark"></div><div id="note"></div><script src="./kills-scene.js"></script></body></html>`);
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const fromPublic = url.pathname.startsWith("/ark/");
    const folder = fromPublic ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "kills.html");
    if (!file.startsWith(folder) || !existsSync(file)) {
        response.writeHead(404).end();
        return;
    }
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/kills.html`;

const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
let browser;
try {
    browser = await chromium.launch({channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
} catch {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
}

/** How close each pair is framed (m). */
const DISTANCE = {lion: 7.5, heron: 5, hawk: 4, python: 2.6, fox: 2.8, "fox-cache": 2.8, wolf: 6.5, hyena: 7, bear: 7, croc: 8, cobra: 2.4, carrion: 6, komodo: 7, viper: 1.6, carcasses: 4.5, "deer-court": 9, "peafowl-court": 5, "crane-court": 6, "deer-rut": 9, "sheep-rut": 7, "grouse-lek": 3, "beetle-contest": 0.5};
// (PETS-RIG stage 11: `KILLS_DIST=<m>` for every pair, a close look at a snake's swallow.)
if (process.env.KILLS_DIST) for (const k of Object.keys(DISTANCE)) DISTANCE[k] = Number(process.env.KILLS_DIST);
const summary = {};
for (const pair of pairs) {
    const context = await browser.newContext({viewport: {width, height}});
    const page = await context.newPage();
    const errors = [];
    // (Lane STRUGGLE: `FEMALE_MAPS=<dir>`: a kind's female map from <dir>/<slug>/female.jpg, before it is published.)
    if (process.env.FEMALE_MAPS) {
        await page.route(/\.female\.jpg$/, (route) => {
            const slug = decodeURIComponent(new URL(route.request().url()).pathname.split("/").slice(-2)[0]);
            const file = path.join(process.env.FEMALE_MAPS, slug, "female.jpg");
            return existsSync(file) ? route.fulfill({status: 200, contentType: "image/jpeg", headers: {"access-control-allow-origin": "*"}, body: readFileSync(file)}) : route.continue();
        });
    }
    // (Lane STRUGGLE: `STAGE_MODELS=<stage_publish.py STAGE>` and `STAGE_RIGS=<publish_rig.py build>/rig/publish-v3`: staged
    // models and rigs (a female's own model, `sex-models.ts`) drawn from the local files before they are published; the
    // live manifests with the staged slugs added.)
    if (process.env.STAGE_MODELS) {
        const stage = process.env.STAGE_MODELS;
        const staged = JSON.parse(readFileSync(path.join(stage, "versions.json"), "utf8"));
        const json = (body) => ({status: 200, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(body)});
        await page.route(/\/v1\/ark\/manifest\.json/, async (route) => {
            const live = await (await route.fetch()).json();
            return route.fulfill(json({...live, models: {...live.models, ...staged}}));
        });
        await page.route(/\/v1\/ark\/[^/]+\/[^/]+\.(near\.glb|far\.glb|ark\.json)$/, (route) => {
            const [slug, file] = new URL(route.request().url()).pathname.split("/").slice(-2).map(decodeURIComponent);
            const [version, ...rest] = file.split(".");
            if (staged[slug] !== version) return route.continue();
            const local = path.join(stage, "ark", slug, rest.join("."));
            return route.fulfill({status: 200, contentType: local.endsWith(".json") ? "application/json" : "model/gltf-binary", headers: {"access-control-allow-origin": "*"}, body: readFileSync(local)});
        });
        if (process.env.STAGE_RIGS) {
            const rigs = process.env.STAGE_RIGS;
            const rigged = JSON.parse(readFileSync(path.join(rigs, "manifest.json"), "utf8")).species;
            await page.route(/\/ark-rig\/v3\/manifest\.json/, async (route) => {
                const live = await (await route.fetch()).json();
                return route.fulfill(json({...live, species: {...live.species, ...rigged}}));
            });
            await page.route(/\/ark-rig\/v3\/[^/]+\/[^/]+\.rig\.glb$/, (route) => {
                const [slug, file] = new URL(route.request().url()).pathname.split("/").slice(-2).map(decodeURIComponent);
                if (`${rigged[slug]}.rig.glb` !== file) return route.continue();
                return route.fulfill({status: 200, contentType: "model/gltf-binary", headers: {"access-control-allow-origin": "*"}, body: readFileSync(path.join(rigs, slug, file))});
            });
        }
    }
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text().slice(0, 300));
        if (m.text().startsWith("[kills]")) console.log(pair, m.text().slice(0, 600));
    });
    // (fox-cache: the fox pair with its catch cached (SIG-EVENTS food_cache); the fox pairs with the behaviour flows on.)
    await page.goto(`${base}?pair=${pair.replace("-cache", "")}${pair === "fox-cache" ? "&cache=1" : ""}${pair.startsWith("fox") ? "&flows=1&clips=1" : ""}&quality=high${process.argv.includes("--where") ? "&where=1" : ""}${pair === "python" ? "&jaw=1" : ""}${process.env.KILLS_QUERY ?? ""}`, {waitUntil: "domcontentloaded", timeout: 120000});
    page.on("pageerror", (e) => console.log(pair, "page error:", e.message.slice(0, 300)));
    try {
        await page.waitForFunction(() => window.__kills, null, {timeout: 300000});
    } catch (error) {
        console.log(pair, "no harness:", error.message.split("\n")[0], errors.slice(0, 5));
        await context.close();
        continue;
    }
    let [info] = await page.evaluate(() => window.__kills.info());
    // STRUGGLE: a carrion meal (a scavenger at a carcass) and a wounded strike have their own shots (`shotsOther`).
    const courts = /-(court|rut|lek|contest|sexes)$/.test(pair);
    const sexes = /-sexes$/.test(pair);
    const other = pair === "carrion" || pair === "komodo" || pair === "viper" || pair === "carcasses" || courts;
    // (A carrion meal is held as a kill is (`ark-act-hold.ts`): run the world on to it; its times from the record's step.)
    for (let k = 0; other && k < 8 && !(info?.run || info?.visits?.length || info?.carcasses?.length || info?.seconds); k++) {
        await page.evaluate((s) => window.__kills.shot(s, 6), k === 0 ? 2 : 20 * k);
        [info] = await page.evaluate(() => window.__kills.info());
    }
    if (pair === "carrion" && info?.visits?.length) {
        const lead0 = info.t0 - Number(info.key.split("@")[1]);
        info = {...info, visits: info.visits.map((v) => ({...v, start: v.start + lead0, arrive: v.arrive + lead0, leave: v.leave + lead0}))};
    }
    // (The live meal starts a moment after the event's step now: until then it is not built. Run the world on to it.)
    for (let k = 0; k < 6 && info && !info.plan && !other; k++) {
        await page.evaluate((s) => window.__kills.shot(s, 6), 20 * (k + 1));
        [info] = await page.evaluate(() => window.__kills.info());
    }
    // (When the held meal begins after its record, `ark-act-hold.ts`: the chase's shots are from then.)
    let lead = 0;
    if (info?.plan) {
        // (Times relative to the harness's own clock: the meal's start and its catch.)
        lead = info.t0 - Number(info.key.split("@")[1]);
        const shift = (v) => v + lead;
        info = {...info, catchAt: shift(info.catchAt), feedTo: shift(info.feedTo), subdue: info.subdue ? {...info.subdue, to: shift(info.subdue.to)} : null, rest: info.rest.map(shift), carcassEnd: shift(info.carcassEnd), drink: info.drink?.map(shift) ?? null, cache: info.cache?.map(shift) ?? null, visits: info.visits.map((v) => ({...v, start: shift(v.start), arrive: shift(v.arrive), leave: shift(v.leave)}))};
    }
    console.log(pair, JSON.stringify({...info, plan: info?.plan ? {style: info.plan.style, feedSeconds: +info.plan.feedSeconds.toFixed(1), naturalMinutes: +info.plan.naturalMinutes.toFixed(1), restSeconds: +info.plan.restSeconds.toFixed(0), drinkSeconds: info.plan.drinkSeconds, trace: info.plan.trace, scavengers: info.plan.scavengers} : null}));
    if (!info || (courts && !info.seconds) || (pair === "carcasses" && !info.carcasses?.length) || (pair === "carrion" && !info.visits?.length) || ((pair === "komodo" || pair === "viper") && !info.run)) {
        console.log(pair, "nothing acted", JSON.stringify(info)?.slice(0, 300), errors.slice(0, 5));
        await context.close();
        continue;
    }
    const c = info.catchAt ?? 0;
    const m0 = Math.max(info.subdue?.to ?? c, c);
    const f = info.feedTo - m0;
    const v0 = info.visits?.[0];
    const r = info.run;
    // (Sexes: the two standing near each other once she has come to him, close up.)
    const shots = sexes ? [0.3, 0.62, 0.72, 0.85].map((k) => [info.seconds * k, `${pair} ${Math.round(k * 100)}%`]) : courts ? [0.02, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.97].map((k) => [Math.max(info.seconds * k, 0.3), `${info.kind} ${info.recipe ?? "plain"} ${Math.round(k * 100)}% of ${info.seconds.toFixed(1)} s`]) : pair === "carcasses" ? info.carcasses.map((c, i) => [5 + i * 0.5, `carcass ${["fresh", "bloated", "flattened", "bones"][Number(c.id.slice(-1))] ?? c.id.slice(-2)}${c.hidden ? " (its body gone: the bones)" : ""}`, c.id]) : pair === "carrion" ? [
        [v0.arrive * 0.3, "the scavenger on its way, high"],
        ...[0.1, 0.4, 0.7, 0.92, 1].map((k) => [v0.arrive - (v0.arrive - (v0.arrive - 9)) * (1 - k), `circling down ${Math.round(k * 100)}%`]),
        [v0.arrive + 3, `feeding (stage ${info.stage?.stage ?? "-"})`],
        [(v0.arrive + v0.leave) / 2, "feeding, later"],
        [v0.leave - 1, "feeding, last"],
        [v0.leave + 2, "gone (the carcass faded with the visit)"]
    ] : r ? [
        [Math.max(r.bite - 0.6, 0.05), "the two met (the record's encounter)"],
        [r.bite, `the strike (${info.style})`],
        [r.release + 0.15, "released"],
        [(r.release + r.stops) / 2, "the prey off, slowed"],
        [r.stops + 1, "it stops, unsteady"],
        [(r.stops + r.seconds) / 2, "the biter following at a distance"],
        [r.seconds - 0.5, "the act's end (on its feet: its collapse is the meal record's)"]
    ] : [
        [lead + 0.3, "the hunter at its waypoint (the chase begins)"],
        [(lead + c) * 0.5, "the chase"],
        [Math.max(c - 0.15, 0), "the catch"],
        // (STRUGGLE: the subdue, by its method, when there is one; else down at once.)
        ...(info.subdue && info.subdue.to > c + 0.5 ? [0.08, 0.25, 0.45, 0.65, 0.85, 0.99].map((k) => [c + (info.subdue.to - c) * k, `${info.subdue.method} ${Math.round(k * 100)}% (${(info.subdue.to - c).toFixed(1)} s)${info.subdue.blood ? " blood" : ""}`]) : [[c + 0.6, "down: lying on its side (no fade)"]]),
        [(info.subdue?.to ?? c) + 2, "the meal begins"],
        ...(info.cache ? [[(c + info.cache[0]) / 2, "picking up its catch"], [(info.cache[0] + info.cache[1]) / 2, "carrying it off in its mouth"], [info.cache[1] + (info.cache[2] - info.cache[1]) * 0.3, "digging the cache"], [info.cache[1] + (info.cache[2] - info.cache[1]) * 0.75, "digging the cache, deeper"], [(info.cache[2] + info.cache[3]) / 2, "covering it over"]] : [0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((k) => [m0 + f * k, `the meal ${Math.round(k * 100)}%`])),
        [info.feedTo + 0.5, "the meal over"],
        ...(info.drink ? [[(info.drink[0] + info.drink[1]) / 2, "a drink at the water"]] : []),
        [info.rest[0] + 3, "resting nearby"],
        ...info.visits.flatMap((v) => [[(v.start + v.arrive) / 2, `a scavenger on its way (${v.id.slice(-2)})`], [v.arrive + 4, `a scavenger feeding (${v.id.slice(-2)})`]]),
        [info.carcassEnd + 1, "the carcass left: fading"],
        [info.carcassEnd + 4, "gone: the trace"],
        [info.carcassEnd + 900, "the trace later (15 min)"]
    ];
    // (STRUGGLE: `KILLS_CLIP=1`: the catch through the subdue to the meal's start, every 0.25 s, for a clip at 8 fps.)
    if (process.env.KILLS_CLIP && info.subdue) {
        shots.length = 0;
        for (let t = c - 1.5; t <= info.subdue.to + 3; t += 0.25) shots.push([t, `${info.subdue.method} (${(info.subdue.to - c).toFixed(1)} s)`]);
    }
    shots.sort((a, b) => a[0] - b[0]);
    const dir = path.join(out, pair);
    rmSync(dir, {recursive: true, force: true});
    mkdirSync(dir, {recursive: true});
    const labels = [];
    for (let i = 0; i < shots.length; i++) {
        const [s, label, own] = shots[i];
        // (The fox pairs keep the fox in frame in every shot: the cache is dug metres from the kill.)
        const follow = own ? own : sexes ? (process.env.SEXES_FOLLOW === "male" ? "0000feed-0000-4000-8000-000000000000" : "0000feed-0000-4000-8000-000000000100") : courts ? "0000feed-0000-4000-8000-000000000000" : pair === "carrion" ? (/way|circling/.test(label) ? info.visits[0].id : undefined) : r ? (/met|strike|released/.test(label) ? undefined : "0000feed-0000-4000-8000-000000000100") : pair.startsWith("fox") && !label.includes("scavenger") ? "0000feed-0000-4000-8000-000000000000" : /water|resting|on its way|chase|waypoint|carrying|digging|covering/.test(label) ? (label.includes("scavenger") ? info.visits.find((v) => label.includes(v.id.slice(-2)))?.id : "0000feed-0000-4000-8000-000000000000") : undefined;
        // (The fox's pick-up, dig and cover from the side and close: nose to the ground, forepaws working.)
        const close = (pair.startsWith("fox") && /picking|digging|covering/.test(label)) || (Boolean(process.env.KILLS_CLOSE) && /meal/.test(label));
        // (Sexes: square on to the followed one's flank, a little above it.)
        const polar = close ? 1.3 : sexes ? 1.2 : undefined;
        const note = await page.evaluate(async ([s, d, follow, label, close, polar, side]) => {
            const text = await window.__kills.shot(s, d, follow, polar ?? undefined, close || side);
            document.getElementById("note").textContent = `${label}\n${text}`;
            return text;
        }, [s, close ? DISTANCE[pair] : sexes ? Number(process.env.SEXES_DISTANCE ?? 4) : follow ? DISTANCE[pair] * 1.6 : DISTANCE[pair], follow, label, close, polar ?? null, sexes]);
        labels.push(`${String(i).padStart(2, "0")} ${label}: ${note.replace(/\n/g, " | ")}`);
        await page.screenshot({path: path.join(dir, `${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 85});
    }
    writeFileSync(path.join(dir, "labels.txt"), labels.join("\n") + "\n");
    if (process.env.KILLS_CLIP) execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "8", "-i", path.join(dir, "%02d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-vf", "scale=1280:-2", path.join(out, `${pair}-clip.mp4`)]);
    const n = shots.length;
    const cols = 4;
    const rows = Math.ceil(n / cols);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "1", "-i", path.join(dir, "%02d.jpg"), "-vf", `scale=480:-1,tile=${cols}x${rows}:padding=4:color=black`, "-frames:v", "1", path.join(out, `${pair}-strip.jpg`)]);
    summary[pair] = {info, errors: errors.slice(0, 10), shots: labels};
    if (errors.length) console.log(pair, "errors:", errors.slice(0, 5));
    await context.close();
}
writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 1));
await browser.close();
server.close();
