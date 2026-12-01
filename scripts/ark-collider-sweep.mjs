#!/usr/bin/env node
/**
 * CONTACT collider sweep (lane CONTACT, 2026-12-01): the colliders the walkers keep out of against what is drawn, over
 * the whole of each island, tile by tile (`__arkDebug.censusScan`, `src/ark-scene/contact-census.ts` scanSolids): the
 * camera over each 60 m tile so its scenery is drawn at its nearest, then every 0.5 m point tested at 15 and 50 cm over
 * the ground for a drawn closed solid and for a collider. Mismatches are grouped by what is drawn there (its mesh's
 * label) and by the collider's id.
 *
 *   node scripts/ark-collider-sweep.mjs --url http://localhost:3103 --out <dir> [--label before] [--islands wild,town]
 *        [--snapshot /ark-local/census.json] [--tile 60] [--settle 2500]
 *
 * Writes <out>/<label>-sweep.json and <out>/<label>-sweep.md. Development only.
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
const label = arg("label", "sweep");
const snapshot = arg("snapshot", "/ark-local/census.json");
const islands = arg("islands", "wild,town").split(",");
const tile = Number(arg("tile", "60"));
const settle = Number(arg("settle", "2500"));
mkdirSync(out, {recursive: true});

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
const browser = await chromium.launch({executablePath: process.env.ARK_CHROMIUM || cachedChromium(), headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const page = await (await browser.newContext({viewport: {width: 1280, height: 800}})).newPage();
await page.addInitScript(() => {
    globalThis.__arkKeepArrays = true;
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a);
await page.goto(`${url}/ark?snapshot=${snapshot}&hour=10`, {waitUntil: "domcontentloaded", timeout: 900_000});
await page.waitForFunction(() => window.__arkDebug?.controls && window.__arkScene && window.__arkDebug.censusScan && window.__arkDebug.entries?.().some((e) => e.animal.island === "town"), null, {timeout: 900_000, polling: 1000});
await wait(8000);

// Each island's extent: its animals' homes, 40 m out (the wild island's land is x -217..198, z -199..195 in v2).
const extents = await page.evaluate(() => {
    const box = {};
    for (const e of window.__arkDebug.entries()) {
        const i = e.animal.island ?? "wild";
        const at = window.__arkScene.locate(e.animal.id);
        if (!at || !Number.isFinite(at.x)) continue;
        const b = (box[i] ??= {x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity});
        b.x0 = Math.min(b.x0, at.x);
        b.x1 = Math.max(b.x1, at.x);
        b.z0 = Math.min(b.z0, at.z);
        b.z1 = Math.max(b.z1, at.z);
    }
    return box;
});
const tiles = [];
const cases = [];
const totals = {};
for (const island of islands) {
    const b = extents[island];
    if (!b) continue;
    if ((await page.evaluate(() => window.__arkScene.island?.())) !== island) {
        await page.evaluate((i) => window.__arkScene.crossTo?.(i), island);
        await wait(9000);
    }
    const t = (totals[island] = {tiles: 0, points: 0, drawnSolid: 0, colliderSolid: 0, both: 0, drawnOnly: 0, colliderOnly: 0, topOff: 0});
    for (let x = Math.floor((b.x0 - 40) / tile) * tile + tile / 2; x <= b.x1 + 40; x += tile) {
        for (let z = Math.floor((b.z0 - 40) / tile) * tile + tile / 2; z <= b.z1 + 40; z += tile) {
            await page.evaluate(({x, z}) => {
                const hits = window.__arkDebug.rayAll(x, z, 80);
                const y = hits.length ? hits[hits.length - 1].y : 0;
                window.__arkScene.setView({target: {x, y, z}, distance: 45, polar: 0.8, azimuth: 0.3});
            }, {x, z});
            await wait(settle);
            const scan = await page.evaluate(({x, z, half}) => window.__arkDebug.censusScan(x, z, half, 0.5), {x, z, half: tile / 2});
            if (!scan) continue;
            t.tiles++;
            for (const k of ["points", "drawnSolid", "colliderSolid", "both", "drawnOnly", "colliderOnly", "topOff"]) t[k] += scan[k];
            tiles.push({island, x, z, drawnOnly: scan.drawnOnly, colliderOnly: scan.colliderOnly, topOff: scan.topOff, triangles: scan.triangles, ms: scan.ms});
            for (const c of scan.cases) cases.push({island, ...c});
        }
        log(island, `x ${x}`, JSON.stringify(t));
    }
}
// Grouped: by what is drawn (drawn-no-collider), by the collider's kind of id (collider-no-drawn, top off).
const groupKey = (c) => (c.what === "drawn-no-collider" ? c.label.replace(/:\-?\d+,\-?\d+/g, "").replace(/:lod\d|:near|:far/g, "") : c.collider.replace(/[:\-]\d+.*$/, "").replace(/\d+$/, ""));
const groups = new Map();
for (const c of cases) {
    if (c.area < 0.5) continue;
    const k = `${c.island}|${c.what}|${groupKey(c)}`;
    const g = groups.get(k) ?? {island: c.island, what: c.what, key: groupKey(c), cases: 0, m2: 0, worst: c};
    g.cases++;
    g.m2 += c.area;
    if (c.area > g.worst.area) g.worst = c;
    groups.set(k, g);
}
const grouped = [...groups.values()].sort((a, b) => b.m2 - a.m2);
const result = {label, url, snapshot, tile, seconds: Math.round((Date.now() - t0) / 1000), totals, grouped, cases: cases.filter((c) => c.area >= 0.5).sort((a, b) => b.area - a.area).slice(0, 400), tiles};
writeFileSync(path.join(out, `${label}-sweep.json`), JSON.stringify(result, null, 1));
const m2 = (n) => (n * 0.25).toFixed(1);
const lines = [`# Collider sweep: ${label}`, "", `${url}, ${snapshot}; ${tile} m tiles, 0.5 m grid, 15 and 50 cm over the ground. ${result.seconds} s.`, "", "| island | tiles | drawn solid m² | collider m² | drawn, no collider m² | collider, nothing drawn m² | top off m² |", "|---|---:|---:|---:|---:|---:|---:|"];
for (const [i, t] of Object.entries(totals)) lines.push(`| ${i} | ${t.tiles} | ${m2(t.drawnSolid)} | ${m2(t.colliderSolid)} | ${m2(t.drawnOnly)} | ${m2(t.colliderOnly)} | ${m2(t.topOff)} |`);
lines.push("", "## By what (cases of 0.5 m² or more)", "", "| island | what | drawn / collider | cases | m² | largest at (x, z) | largest m² | height | by |", "|---|---|---|---:|---:|---|---:|---:|---:|");
for (const g of grouped.slice(0, 60)) lines.push(`| ${g.island} | ${g.what} | ${g.key.replace(/\|/g, "/")} | ${g.cases} | ${g.m2.toFixed(1)} | ${g.worst.x}, ${g.worst.z} | ${g.worst.area} | ${g.worst.height} | ${g.worst.by} |`);
writeFileSync(path.join(out, `${label}-sweep.md`), lines.join("\n") + "\n");
log("wrote", path.join(out, `${label}-sweep.md`));
await browser.close();
process.exit(0);
