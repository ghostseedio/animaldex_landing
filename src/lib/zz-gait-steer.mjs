// Probe (never commit): a roe deer steered in practice, walked then run: its gait by Froude (locomotion/gait-clip.ts).
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
page.on("console", (m) => { if (/practice|refused/i.test(m.text())) console.log("[page]", m.text().slice(0, 200)); });
const id = process.argv[2];
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/census.json&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(10000);
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForTimeout(3000);
await page.locator("button", {hasText: "Steer (practice)"}).first().click();
await page.waitForTimeout(6000);
console.log("started", await page.evaluate(() => (document.querySelector("[data-ark-practice]") ? "practice on" : "no practice")), await page.evaluate(() => JSON.stringify(window.__arkPracticeError ?? null).slice(0, 300)));
const me = () => page.evaluate((id) => window.__arkDebug.rigGaits().find((g) => g.id === id) ?? null, id);
const start = await me();
console.log("at", JSON.stringify(start));
const shots = [];
for (const [label, run] of [["walk", false], ["run", true]]) {
    const at = (await me())?.at ?? start?.at;
    if (!at) break;
    await page.evaluate(([x, z, run]) => { window.__arkPracticeSteerTo = {x, z, run}; }, [at.x + Number(process.env.DX ?? 120), at.z + Number(process.env.DZ ?? 20), run]);
    const seen = {};
    for (let k = 0; k < 16; k++) {
        await page.waitForTimeout(400);
        const g = await me();
        if (g) seen[`${g.gait}:${g.clip}:${g.hop}`] = (seen[`${g.gait}:${g.clip}:${g.hop}`] ?? 0) + 1;
        if (g && k >= 6 && k <= 9) console.log(label, "t", k, "phase", g.phase, "pace", g.pace);
        if (k === 12) { await page.screenshot({path: `/tmp/gait-${label}.png`}); shots.push(label); }
    }
    console.log(label, JSON.stringify(seen), JSON.stringify(await me()));
}
await page.evaluate(() => { window.__arkPracticeSteerTo = null; });
console.log("shots", shots);
await browser.close();
process.exit(0);
