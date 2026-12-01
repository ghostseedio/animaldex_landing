#!/usr/bin/env node
/**
 * CONTACT census (lane CONTACT, 2026-12-01): the dev Ark, headless, toured across the wild island, the zoo, the farm and
 * the town. At each camera stop every drawn animal is sampled a few times a second for a while (the page's
 * `__arkDebug.census`, `src/ark-scene/contact-census.ts`): inside a collider and how deep, off the surface it rests
 * on (hovering, sunk, inside a drawn solid, feet through the ground: the seat audit's probe), two bodies in each other;
 * the jumps on screen by cause (the teleport watch); and the colliders against what is drawn round the stop
 * (`__arkDebug.censusScan`). Then the worst cases are framed and shot, and the frame rate is sampled at fixed views.
 *
 *   node scripts/ark-contact-census.mjs --url http://localhost:3103 --out <dir> [--label before]
 *        [--snapshot /ark-local/census.json]  a snapshot under public/ (the seat audit's fixture, unzipped)
 *        [--areas wild,zoo,farm,town] [--stops 6] [--dwell 25] [--hour 10] [--stills 20] [--fps 15]
 *        [--cdp http://127.0.0.1:9343]       drive an open Chromium (its first Ark tab) instead of launching one
 *        [--seed 1]                            which stops (the same seed, the same stops on the same snapshot)
 *
 * Writes <out>/<label>.json and <out>/<label>.md and <out>/stills/<label>-NN-*.png. Development only; nothing leaves
 * the machine.
 */
import {existsSync, mkdirSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const url = arg("url", "http://localhost:3103");
const out = path.resolve(arg("out", ".ark-golden/contact"));
const label = arg("label", "census");
const snapshot = arg("snapshot", "/ark-local/census.json");
const areas = arg("areas", "wild,zoo,farm,town").split(",");
const stopsPer = Number(arg("stops", "8"));
const dwell = Number(arg("dwell", "20"));
const hour = Number(arg("hour", "10"));
const stillsMost = Number(arg("stills", "20"));
/** Stills shot at the stops, of the faults seen there (on top of `--stills`). */
const liveMost = Number(arg("live", "16"));
let live = 0;
const fpsSeconds = Number(arg("fps", "15"));
const seed = Number(arg("seed", "1"));
mkdirSync(path.join(out, "stills"), {recursive: true});

const {chromium} = await import("playwright-core");
function cachedChromium() {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    if (!existsSync(cache)) return undefined;
    for (const name of readdirSync(cache).filter((entry) => /^chromium-\d+$/.test(entry)).sort().reverse()) {
        const candidate = path.join(cache, name, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
        if (existsSync(candidate)) return candidate;
    }
    return undefined;
}
let browser;
let page;
if (arg("cdp", "")) {
    browser = await chromium.connectOverCDP(arg("cdp"));
    const context = browser.contexts()[0];
    page = await context.newPage();
} else {
    browser = await chromium.launch({executablePath: process.env.ARK_CHROMIUM || cachedChromium(), headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]});
    page = await (await browser.newContext()).newPage();
}
await page.setViewportSize({width: 1280, height: 800});
// (The town's meshes keep their vertices for the probe and the scan: `__arkKeepArrays`, development only.)
await page.addInitScript(() => {
    globalThis.__arkKeepArrays = true;
});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a);

await page.goto(`${url}/ark?snapshot=${snapshot}&hour=${hour}`, {waitUntil: "domcontentloaded", timeout: 900_000});
await page.waitForFunction(() => window.__arkDebug?.controls && window.__arkScene && window.__arkDebug.entries?.().length > 0 && window.__arkDebug.census, null, {timeout: 900_000, polling: 1000});
log("page up", await page.evaluate(() => ({entries: window.__arkDebug.entries().length, island: window.__arkScene.island?.(), two: window.__arkScene.twoIslands?.()})));
// (The town comes in behind the first frame: wait for its animals' entries.)
await page.waitForFunction(() => window.__arkDebug.entries().some((e) => e.animal.island === "town"), null, {timeout: 300_000, polling: 2000}).catch(() => log("no town entries"));
await wait(8000);

const areaOf = (a) => (a.island === "town" ? (a.area === "zoo" ? "zoo" : a.area === "farm" ? "farm" : "town") : "wild");
const roster = await page.evaluate(() =>
    window.__arkDebug
        .entries()
        .filter((e) => !e.ghost && !e.visitor)
        .map((e) => {
            const at = window.__arkScene.locate(e.animal.id);
            return at && {id: e.animal.id, slug: e.animal.model_slug, island: e.animal.island ?? "wild", area: e.animal.area ?? null, x: at.x, y: at.y, z: at.z, length: e.length};
        })
        .filter(Boolean)
);
log("roster", roster.length);

/** A small deterministic random (the stops' order and azimuths). */
let state = seed * 2654435761;
const rand = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);

/** The busiest 24 m cells of an area, spread at least 40 m apart. */
function stopsOf(area) {
    const mine = roster.filter((r) => areaOf(r) === area && Number.isFinite(r.x) && r.y > -2);
    const cells = new Map();
    for (const r of mine) {
        const k = `${Math.floor(r.x / 24)},${Math.floor(r.z / 24)}`;
        const c = cells.get(k) ?? {n: 0, x: 0, y: 0, z: 0};
        c.n++;
        c.x += r.x;
        c.y += r.y;
        c.z += r.z;
        cells.set(k, c);
    }
    const ranked = [...cells.values()].map((c) => ({n: c.n, x: c.x / c.n, y: c.y / c.n, z: c.z / c.n})).sort((a, b) => b.n - a.n);
    const chosen = [];
    for (const c of ranked) {
        if (chosen.length >= stopsPer) break;
        if (chosen.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 40)) continue;
        chosen.push(c);
    }
    return {animals: mine.length, stops: chosen};
}

const setView = (v) => page.evaluate((v) => window.__arkScene.setView(v), v);
const islandOf = (area) => (area === "wild" ? "wild" : "town");
async function onIsland(island) {
    const now = await page.evaluate(() => window.__arkScene.island?.() ?? "wild");
    if (now === island) return;
    await page.evaluate((i) => window.__arkScene.crossTo?.(i), island);
    await wait(9000);
}

/** Frames for `seconds` (requestAnimationFrame): fps, the median and 95th percentile frame, and the longest. */
async function fpsSample(seconds) {
    return page.evaluate(
        (ms) =>
            new Promise((resolve) => {
                const times = [];
                let last = performance.now();
                const end = last + ms;
                const step = (now) => {
                    times.push(now - last);
                    last = now;
                    if (now < end) requestAnimationFrame(step);
                    else {
                        const s = [...times].sort((a, b) => a - b);
                        const p = (q) => Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] * 10) / 10;
                        resolve({frames: times.length, fps: Math.round((times.length / (ms / 1000)) * 10) / 10, medianMs: p(0.5), p95Ms: p(0.95), longestMs: Math.round(s[s.length - 1])});
                    }
                };
                requestAnimationFrame(step);
            }),
        seconds * 1000
    );
}

const stills = [];
let n = 0;
/** The case seen again at the still: the same kind of fault on the same animal now. */
function offAgain(c, m) {
    if (!m) return false;
    if (c.what.startsWith("in-")) return Boolean(m.collider && m.collider.depth > 0.05);
    const s = m.seat;
    if (!s) return false;
    if (c.what === "inside-drawn") return s.middle || s.inside >= 2;
    if (c.what === "floating") return (s.low ?? 0) > 0.03 && !s.leaping;
    if (c.what === "sunk") return (s.gap ?? 0) < -0.03;
    return false;
}
async function shoot(c) {
    n++;
    try {
        await onIsland(islandOf(c.area));
        let at = null;
        let distance = 6;
        if (c.kind === "scan") at = {x: c.x, y: 0, z: c.z};
        else {
            const id = c.id.split("|")[0];
            at = await page.evaluate((id) => window.__arkScene.locate(id), id);
            const len = await page.evaluate((id) => window.__arkDebug.entries().find((e) => e.animal.id === id)?.length ?? 1, id);
            distance = Math.min(Math.max(len * 5, 2.5), 14);
        }
        if (!at) return;
        if (c.kind === "scan") {
            const y = await page.evaluate(({x, z}) => {
                const hits = window.__arkDebug.rayAll(x, z, 60);
                return hits.length ? hits[hits.length - 1].y : 0;
            }, at);
            at.y = y;
            distance = Math.max(Math.sqrt(c.m2) * 2.5, 6);
        }
        await page.evaluate(() => (window.__arkDebug.controls.minDistance = 0.3));
        // (An animal's case looked at again where it is now, up to three times 2 s apart: shot when it is off again.)
        let confirm = null;
        for (let tries = 0; tries < (c.kind === "animal" ? 3 : 1); tries++) {
            if (c.kind === "animal" && tries > 0) {
                const now = await page.evaluate((id) => window.__arkScene.locate(id), c.id.split("|")[0]);
                if (now) at = now;
            }
            await setView({target: {x: at.x, y: at.y, z: at.z}, distance, polar: 1.1, azimuth: 0.6});
            await wait(2000);
            if (c.kind !== "animal") break;
            confirm = await page.evaluate((id) => window.__arkDebug.census.measureOne(id), c.id.split("|")[0]).catch(() => null);
            if (offAgain(c, confirm)) break;
        }
        const file = path.join(out, "stills", `${label}-${String(n).padStart(2, "0")}-${c.area}-${c.what}-${String(c.slug ?? c.label ?? "").replace(/[^a-z0-9+_-]+/gi, "_").slice(0, 40)}.png`);
        await page.addStyleTag({content: "body * {visibility: hidden !important} canvas {visibility: visible !important}"}).catch(() => undefined);
        await page.screenshot({path: file});
        stills.push({file: path.relative(out, file), ...c, confirm, confirmed: c.kind === "animal" ? offAgain(c, confirm) : null});
    } catch (e) {
        log("still failed", c.what, String(e).slice(0, 200));
    }
}


const jumps = {};
const jumpIncidents = [];
const scans = [];
const fps = {};
const stopLog = [];
await page.evaluate(() => window.__arkDebug.census.reset());
for (const area of areas) {
    await onIsland(islandOf(area));
    const {animals, stops} = stopsOf(area);
    log(area, animals, "animals,", stops.length, "stops");
    jumps[area] ??= {minutes: 0, jumps: 0, byCause: {}};
    for (let s = 0; s < stops.length; s++) {
        const stop = stops[s];
        const view = {target: {x: stop.x, y: stop.y, z: stop.z}, distance: 22, polar: 1.0, azimuth: rand() * Math.PI * 2};
        await setView(view);
        await wait(4000);
        if (s === 0 && fpsSeconds > 0) {
            fps[area] = {view, ...(await fpsSample(fpsSeconds))};
            log(area, "fps", JSON.stringify(fps[area]));
        }
        await page.evaluate(() => {
            window.__arkDebug.teleportsReset?.();
            window.__arkDebug.census.start(250);
        });
        // (The view held, then turned a little half-way: what comes into view as the camera moves is drawn too.)
        await wait((dwell * 1000) / 2);
        await setView({...view, azimuth: view.azimuth + 0.6, distance: 18});
        await wait((dwell * 1000) / 2);
        const t = await page.evaluate(() => {
            window.__arkDebug.census.stop();
            return window.__arkDebug.teleports();
        });
        if (t) {
            jumps[area].minutes += t.minutes;
            jumps[area].jumps += t.jumps;
            for (const [cause, n] of Object.entries(t.byCause)) if (n) jumps[area].byCause[cause] = (jumps[area].byCause[cause] ?? 0) + n;
            for (const i of t.recent) jumpIncidents.push({...i, area, stop: s});
        }
        const scan = await page.evaluate(({x, z}) => window.__arkDebug.censusScan(x, z, 30, 0.5), {x: stop.x, z: stop.z});
        if (scan) {
            scans.push({area, stop: s, x: stop.x, z: stop.z, ...scan, cases: scan.cases.slice(0, 30)});
            log(area, `stop ${s}`, `jumps ${t?.jumps ?? "-"}`, `scan ${scan.ms} ms: drawn ${scan.drawnSolid} collider ${scan.colliderSolid} drawnOnly ${scan.drawnOnly} colliderOnly ${scan.colliderOnly} topOff ${scan.topOff}`);
        }
        stopLog.push({area, stop: s, n: stop.n, x: stop.x, z: stop.z, jumps: t?.jumps ?? null});
        // (The stop's worst animal faults, shot now while they are there: looked at again first, `offAgain`.)
        if (liveMost > 0 && live < liveMost) {
            const worst = (await page.evaluate(() => window.__arkDebug.census.report(80))).worst ?? [];
            const rank = (c) => (c.what.startsWith("in-") ? 0 : c.what === "inside-drawn" ? 1 : c.what === "overlap" ? 2 : 3);
            const mine = worst.filter((c) => c.area === area && !stills.some((x) => x.id === c.id && x.what === c.what) && Math.hypot((c.x ?? stop.x) - stop.x, (c.z ?? stop.z) - stop.z) < 40).sort((a, b) => rank(a) - rank(b) || b.depth - a.depth);
            for (const c of mine.slice(0, 2)) {
                if (live >= liveMost) break;
                live++;
                await shoot({kind: "animal", live: true, ...c});
            }
            await setView(view);
        }
    }
}
const census = await page.evaluate(() => window.__arkDebug.census.report(200));
log("census", census.samples, "samples");

// The worst cases, across the kinds, for stills: animals by depth (in a collider, inside drawn, sunk, floating, overlap),
// the biggest jumps, the largest collider mismatches.
const animalCases = census.worst.map((c) => ({kind: "animal", ...c}));
const jumpCases = [...jumpIncidents].sort((a, b) => b.distance - a.distance).slice(0, 10).map((j) => ({kind: "jump", what: `jump-${j.cause}`, id: j.id, slug: j.slug, area: j.area, depth: j.distance, detail: `${j.distance} m in a frame (dy ${j.dy}, ${j.was}→${j.level})`}));
const scanCases = scans.flatMap((s) => s.cases.map((c) => ({kind: "scan", ...c, m2: c.area, area: s.area, depth: c.area})));
const pick = [];
const take = (list, n) => {
    for (const c of list) {
        if (pick.length >= stillsMost || n <= 0) break;
        if (pick.some((p) => p.id && p.id === c.id)) continue;
        pick.push(c);
        n--;
    }
};
take(animalCases.filter((c) => c.what.startsWith("in-")), 5);
take(animalCases.filter((c) => c.what === "inside-drawn"), 3);
take(animalCases.filter((c) => c.what === "floating" || c.what === "sunk"), 3);
take(animalCases.filter((c) => c.what === "overlap"), 3);
take(jumpCases, 2);
take(scanCases.filter((c) => c.what === "drawn-no-collider").sort((a, b) => b.m2 - a.m2), 3);
take(scanCases.filter((c) => c.what !== "drawn-no-collider").sort((a, b) => b.m2 - a.m2), 2);
take(animalCases, stillsMost);
for (const c of pick) {
    if (stills.some((x) => x.id && x.id === c.id && x.what === c.what)) continue;
    if (stills.length >= stillsMost + liveMost) break;
    await shoot(c);
}

const sum = (k) => scans.reduce((a, s) => a + s[k], 0);
const scanTotals = {stops: scans.length, points: sum("points"), drawnSolid: sum("drawnSolid"), colliderSolid: sum("colliderSolid"), both: sum("both"), drawnOnly: sum("drawnOnly"), colliderOnly: sum("colliderOnly"), topOff: sum("topOff")};
const scanByArea = Object.fromEntries(areas.map((a) => {
    const mine = scans.filter((s) => s.area === a);
    const t = (k) => mine.reduce((x, s) => x + s[k], 0);
    const cases = mine.flatMap((s) => s.cases);
    const count = (w) => cases.filter((c) => c.what === w && c.area >= 0.5).length; // (here `area` is the case's m²)
    return [a, {stops: mine.length, drawnSolidM2: t("drawnSolid") * 0.25, colliderSolidM2: t("colliderSolid") * 0.25, drawnOnlyM2: t("drawnOnly") * 0.25, colliderOnlyM2: t("colliderOnly") * 0.25, topOffM2: t("topOff") * 0.25, drawnNoCollider: count("drawn-no-collider"), colliderNoDrawn: count("collider-no-drawn"), colliderTopOff: count("collider-top-off")}];
}));
const result = {label, url, snapshot, hour, areas, stopsPer, dwell, seconds: Math.round((Date.now() - t0) / 1000), census, jumps, jumpIncidents: jumpIncidents.sort((a, b) => b.distance - a.distance).slice(0, 60), scanTotals, scanByArea, scans, fps, stills, stopLog, errors: errors.slice(0, 20)};
writeFileSync(path.join(out, `${label}.json`), JSON.stringify(result, null, 1));

// The tables.
const lines = [`# CONTACT census: ${label}`, "", `${url}, ${snapshot}, hour ${hour}; ${stopsPer} stops per area, ${dwell} s each, sampled 4 times a second. ${result.seconds} s.`, ""];
const measures = [
    ["grounded", "on the ground or a surface (sampled)"],
    ["collider", "in a collider > 5 cm"],
    ["collider<=0.15", "  5-15 cm"],
    ["collider<=0.3", "  15-30 cm"],
    ["collider<=0.6", "  30-60 cm"],
    ["collider<=inf", "  > 60 cm"],
    ["seated", "seat-probed (near)"],
    ["inside-drawn", "inside a drawn solid"],
    ["floating", "floating > 3 cm"],
    ["sunk", "sunk > 3 cm"],
    ["feet-through", "lowest point > 6 cm under the ground"],
    ["nothing-under", "nothing drawn under"],
    ["persistent-floating", "floating, 2 probes running"],
    ["persistent-sunk", "sunk, 2 probes running"],
    ["persistent-inside", "inside drawn, 2 probes running"],
    ["overlap", "two bodies overlapping (pairs)"]
];
lines.push("| measure | " + areas.join(" | ") + " |", "|---|" + areas.map(() => "---:").join("|") + "|");
lines.push("| animals drawn (distinct) | " + areas.map((a) => census.byArea[a]?.animals ?? 0).join(" | ") + " |");
lines.push("| animal-samples | " + areas.map((a) => census.byArea[a]?.animalSamples ?? 0).join(" | ") + " |");
for (const [k, name] of measures) lines.push(`| ${name} | ` + areas.map((a) => { const r = census.byArea[a]?.[k]; return r ? `${r.animals} (${r.samples})` : "0"; }).join(" | ") + " |");
const kinds = new Set();
for (const a of areas) for (const k of Object.keys(census.byArea[a] ?? {})) if (k.startsWith("collider:")) kinds.add(k);
for (const k of [...kinds].sort()) lines.push(`| in ${k.slice(9)} | ` + areas.map((a) => { const r = census.byArea[a]?.[k]; return r ? `${r.animals} (${r.samples})` : "0"; }).join(" | ") + " |");
lines.push("", "Cells: distinct animals (animal-samples). Overlaps: distinct pairs (pair-samples).", "", "## Jumps on screen (teleport watch)", "", "| area | minutes | jumps | per minute | by cause |", "|---|---:|---:|---:|---|");
for (const a of areas) { const j = jumps[a]; if (j) lines.push(`| ${a} | ${j.minutes.toFixed(1)} | ${j.jumps} | ${(j.jumps / Math.max(j.minutes, 1e-6)).toFixed(1)} | ${Object.entries(j.byCause).map(([c, n]) => `${c} ${n}`).join(", ")} |`); }
lines.push("", "Largest jumps:", "", "| area | slug | m | cause | dy | level |", "|---|---|---:|---|---:|---|");
for (const j of result.jumpIncidents.slice(0, 12)) lines.push(`| ${j.area} | ${j.slug} | ${j.distance} | ${j.cause} | ${j.dy} | ${j.was}→${j.level} |`);
lines.push("", "## Colliders against what is drawn (60 m squares round each stop, 0.5 m grid, 15 and 50 cm over the ground)", "", "| area | stops | drawn solid m² | collider m² | drawn, no collider m² | collider, nothing drawn m² | top off m² | cases ≥0.5 m²: drawn-no-collider / collider-no-drawn / top-off |", "|---|---:|---:|---:|---:|---:|---:|---|");
for (const a of areas) { const s = scanByArea[a]; lines.push(`| ${a} | ${s.stops} | ${s.drawnSolidM2} | ${s.colliderSolidM2} | ${s.drawnOnlyM2} | ${s.colliderOnlyM2} | ${s.topOffM2} | ${s.drawnNoCollider} / ${s.colliderNoDrawn} / ${s.colliderTopOff} |`); }
lines.push("", "Largest mismatches:", "", "| area | what | m² | x, z | height | drawn | collider | by |", "|---|---|---:|---|---:|---|---|---:|");
for (const c of [...scanCases].sort((a, b) => b.m2 - a.m2).slice(0, 20)) lines.push(`| ${c.area} | ${c.what} | ${c.m2} | ${c.x}, ${c.z} | ${c.height} | ${c.label.replace(/\|/g, "/")} | ${c.collider} | ${c.by} |`);
lines.push("", "## Frame rate (15 s, requestAnimationFrame, first stop of each area)", "", "| area | fps | median ms | p95 ms | longest ms |", "|---|---:|---:|---:|---:|");
for (const a of areas) { const f = fps[a]; if (f) lines.push(`| ${a} | ${f.fps} | ${f.medianMs} | ${f.p95Ms} | ${f.longestMs} |`); }
lines.push("", "## Worst cases (stills)", "", "Animal cases are looked at again where the animal is at the still: `again` says whether the fault was there then.", "", "| # | area | what | slug | depth / m | samples | detail | again | still |", "|---|---|---|---|---:|---:|---|---|---|");
stills.forEach((s, i) => lines.push(`| ${i + 1} | ${s.area} | ${s.what} | ${s.slug ?? s.label ?? ""} | ${s.depth} | ${s.hits ?? ""} | ${(s.detail ?? `${s.collider ?? ""} ${s.label ?? ""}`).replace(/\|/g, "/")} | ${s.confirmed === null ? "" : s.confirmed ? "yes" : "no"} | ${s.file} |`));
if (errors.length) lines.push("", "Page errors:", "", ...errors.slice(0, 10).map((e) => `- ${e}`));
writeFileSync(path.join(out, `${label}.md`), lines.join("\n") + "\n");
log("wrote", path.join(out, `${label}.md`));
if (arg("cdp", "")) await page.close();
await browser.close().catch(() => undefined);
process.exit(0);
