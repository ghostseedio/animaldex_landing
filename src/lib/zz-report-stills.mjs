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


const SHOTS = JSON.parse(process.env.SHOTS);
const shotDir = out;
for (const [island, x, z, distance, name, caption] of SHOTS) {
    if ((await page.evaluate(() => window.__arkScene.island?.())) !== island) {
        await page.evaluate((i) => window.__arkScene.crossTo?.(i), island);
        await wait(12000);
    }
    await page.evaluate(({x, z, distance}) => {
        const hits = window.__arkDebug.rayAll(x, z, 80);
        const y = hits.length ? hits[hits.length - 1].y : 0;
        window.__arkScene.setView({target: {x, y, z}, distance, polar: 0.9, azimuth: 0.6});
    }, {x, z, distance});
    await wait(6000);
    await page.evaluate(({caption, x, z}) => {
        let el = document.getElementById("zz-caption");
        if (!el) { el = document.createElement("div"); el.id = "zz-caption"; el.style.cssText = "position:fixed;left:0;top:0;right:0;padding:10px 14px;background:rgba(0,0,0,.65);color:#fff;font:15px Helvetica;z-index:99999"; document.body.appendChild(el); }
        el.textContent = `${caption}  (at ${x}, ${z}, the target in the middle)`;
    }, {caption, x, z});
    await page.screenshot({path: path.join(shotDir, `${name}.png`)});
    log("shot", name);
}
await browser.close();
