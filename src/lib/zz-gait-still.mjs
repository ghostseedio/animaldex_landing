// Probe (never commit): wild rigs' gaits by Froude (locomotion/gait-clip.ts); frame one trotting or galloping.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/census.json&hour=${process.argv[3] ?? 17}&island=wild`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(25000);
const seen = new Map();
let best = null;
const ids = JSON.parse((await import("node:fs")).readFileSync("/tmp/gait-ids.json", "utf8"));
const rank = (g) => (/gallop|rotary|bound/.test(g.gait) ? 3 : /canter/.test(g.gait) ? 2 : /trot|pace/.test(g.gait) ? 1 : 0);
for (const id of ids) {
    await page.evaluate((id) => window.__arkScene.select(id, false), id);
    for (let k = 0; k < 40; k++) {
        const list = await page.evaluate(() => window.__arkDebug.rigGaits());
        for (const g of list) {
            const key = `${g.slug}:${g.gait}:${g.clip}`;
            seen.set(key, (seen.get(key) ?? 0) + 1);
            if (g.at && rank(g) > 0 && (!best || rank(g) > rank(best))) best = g;
        }
        await page.waitForTimeout(500);
    }
    if (best && rank(best) >= 3) break;
}
await page.evaluate(() => window.__arkScene.select(null));
console.log(JSON.stringify([...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60)));
console.log("best", JSON.stringify(best));
const out = process.argv[2] ?? "/tmp/gait.png";
if (best) {
    await page.evaluate((id) => {
        const d = window.__arkDebug;
        const tick = () => {
            const g = d.rigGaits().find((x) => x.id === id);
            if (g?.at) {
                d.controls.minDistance = 0.05;
                d.controls.target.set(g.at.x, (g.at.y ?? g.at.base ?? 0) + 0.6, g.at.z);
                d.camera.position.set(g.at.x + 5, (g.at.y ?? g.at.base ?? 0) + 2.2, g.at.z + 5);
                d.camera.lookAt(g.at.x, (g.at.y ?? g.at.base ?? 0) + 0.6, g.at.z);
                window.__gaitNow = g;
            }
            requestAnimationFrame(tick);
        };
        tick();
    }, best.id);
    await page.addStyleTag({content: "body * {visibility: hidden} canvas {visibility: visible}"});
    await page.waitForTimeout(1500);
    await page.screenshot({path: out});
    console.log("framed", JSON.stringify(await page.evaluate(() => window.__gaitNow)));
}
await browser.close();
