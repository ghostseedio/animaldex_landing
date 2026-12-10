// Probe (never commit): resume14 item 5: the dung and urine marks near the camera on the dev page, and stills of them.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark/embed.html?snapshot=${process.env.SNAP ?? "/ark-local/fixture-v2.json"}&hud=0&lang=en`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 600_000});
await page.evaluate(() => window.__arkScene.mounted());
await page.waitForTimeout(6000);
await page.evaluate(() => { window.__arkScene.setHours?.(11); window.__arkScene.setEnvironment?.({rain: 0, wetness: 0, fog: 0, storm: 0, snow: 0, cloud: 0.15, wind: 0}); });
const want = (process.env.SLUGS ?? "cattle|deer|zebra|horse|wildebeest|buffalo|bison|elephant|giraffe|antelope|gazelle|wolf|lion").split("|");
const herds = await page.evaluate((want) => window.__arkDebug.entries().filter((e) => !e.ghost && want.some((w) => e.animal.model_slug.includes(w))).map((e) => ({id: e.animal.id, slug: e.animal.model_slug})), want);
console.log("candidates", herds.length);
let shot = 0;
const seen = new Set();
for (const h of herds.slice(0, Number(process.env.N ?? 12))) {
    const at = await page.evaluate((id) => window.__arkScene.locate(id), h.id);
    if (!at) continue;
    await page.evaluate((r) => { window.__arkDebug.controls.minDistance = 0.05; window.__arkScene.setView({target: {x: r.x, y: r.y, z: r.z}, distance: 14, polar: 1.0, azimuth: 0.6}); }, at);
    await page.waitForTimeout(3500);
    const d = await page.evaluate(() => window.__arkDebug.dung());
    const marks = d.marks.filter((m) => !seen.has(m.key));
    marks.forEach((m) => seen.add(m.key));
    console.log(h.slug, "marks", d.marks.length, JSON.stringify(Object.fromEntries(["dung", "urine"].map((k) => [k, d.marks.filter((m) => m.kind === k).length]))), "pauses", d.pauses.length, "visits", d.visits.length);
    const pick = (process.env.KIND ?? "dung") === "pause" ? null : marks.filter((m) => m.kind === (process.env.KIND ?? "dung")).sort((a, b) => b.size - a.size)[0];
    if (pick && shot < Number(process.env.SHOTS ?? 2)) {
        for (const dist of [Number(process.env.NEAR ?? 3.5), Number(process.env.FAR ?? 25)]) {
            for (let i = 0; i < 6; i++) { await page.evaluate(([m, dist]) => { window.__arkDebug.controls.minDistance = 0.05; window.__arkScene.setView({target: {x: m.x, y: window.__arkScene.locate ? 0 : 0, z: m.z}, distance: dist, polar: 0.95, azimuth: 0.6}); }, [pick, dist]); await page.waitForTimeout(250); }
            // target y: the ground there
            const gy = await page.evaluate((m) => window.__arkDebug.camera && window.__arkScene.groundAt ? null : null, pick);
            await page.waitForTimeout(800);
            await page.screenshot({path: `/tmp/dung-${process.env.KIND ?? "dung"}-${shot}-${dist}.png`});
        }
        console.log("shot", shot, JSON.stringify(pick));
        shot++;
    }
}
console.log("errors", errs.slice(0, 3));
await browser.close();
