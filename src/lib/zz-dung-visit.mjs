// Probe (never commit): a deer/cow pat with a dung visitor, and a urine patch, on the seat snapshot.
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
await page.goto(`http://localhost:3133/ark/embed.html?snapshot=${process.env.SNAP ?? "/ark-local/seat.json"}&hud=0&lang=en`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 600_000});
await page.evaluate(() => window.__arkScene.mounted());
await page.waitForTimeout(8000);
await page.evaluate(() => { window.__arkScene.setHours?.(11); window.__arkScene.setEnvironment?.({rain: 0, wetness: 0, fog: 0, storm: 0, snow: 0, cloud: 0.15, wind: 0}); });
const want = (process.env.SLUGS ?? "deer|cattle|cow|bison|buffalo|wildebeest|elk|moose|zebra|horse").split("|");
const herds = await page.evaluate((want) => window.__arkDebug.entries().filter((e) => !e.ghost && want.some((w) => e.animal.model_slug.includes(w))).map((e) => ({id: e.animal.id, slug: e.animal.model_slug})), want);
console.log("candidates", herds.length);
const kind = process.env.KIND ?? "visit";
const done = new Set();
for (const h of herds.slice(0, Number(process.env.N ?? 30))) {
    const at = await page.evaluate((id) => window.__arkScene.locate(id), h.id);
    if (!at) continue;
    const zone = process.env.ALL ? h.id : `${Math.round(at.x / 60)}:${Math.round(at.z / 60)}`;
    if (done.has(zone)) continue; done.add(zone);
    await page.evaluate((r) => { window.__arkDebug.controls.minDistance = 0.05; window.__arkScene.setView({target: {x: r.x, y: r.y, z: r.z}, distance: 14, polar: 1.0, azimuth: 0.6}); }, at);
    await page.waitForTimeout(4000);
    const d = await page.evaluate(() => window.__arkDebug.dung());
    console.log(h.slug, "marks", d.marks.length, "visits", d.visits.length, d.visits.slice(0, 3).map((v) => v.slug + "@" + v.mark).join(" "));
    let pick = null;
    if (kind === "visit" && d.visits.length) pick = d.marks.find((m) => m.key === d.visits[0].mark);
    if (kind === "urine") pick = d.marks.filter((m) => m.kind === "urine").sort((a, b) => b.size - a.size)[0];
    if (!pick) continue;
    const gy = at.y;
    const vis = kind === "visit" ? await page.evaluate((id) => window.__arkScene.locate(id), d.visits[0].id) : null;
    console.log("visitor at", JSON.stringify(vis));
    if (vis) { for (let i = 0; i < 6; i++) { await page.evaluate((v) => window.__arkScene.setView({target: {x: v.x, y: v.y, z: v.z}, distance: 0.45, polar: 0.75, azimuth: v.az}), {...vis, az: Number(process.env.AZ ?? 2.4)}); await page.waitForTimeout(250); } await page.waitForTimeout(1200); await page.screenshot({path: `/tmp/dung-visit-beetle.png`}); }
    for (const dist of [Number(process.env.NEAR ?? 2.5), Number(process.env.FAR ?? 8)]) {
        for (let i = 0; i < 6; i++) { await page.evaluate(([m, dist, gy]) => { window.__arkScene.setView({target: {x: m.x, y: gy, z: m.z}, distance: dist, polar: 0.9, azimuth: 0.6}); }, [pick, dist, gy]); await page.waitForTimeout(250); }
        await page.waitForTimeout(1200);
        await page.screenshot({path: `/tmp/dung-${kind}-${dist}.png`});
    }
    console.log("shot", JSON.stringify(pick), "near", h.slug);
    break;
}
console.log("errors", errs.slice(0, 3));
await browser.close();
