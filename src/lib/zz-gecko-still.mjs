// Probe (never commit): a wall climber steered onto a wild boulder in practice; a still of it on the face.
import {existsSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
page.on("console", (m) => { if (/practice|refused|error/i.test(m.text())) console.log("[page]", m.text().slice(0, 200)); });
const mode = process.argv[2] ?? "list";
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/gecko.json&hour=10&island=wild&focus=0b92b235-df9b-4c94-a2e8-9eb329c092cd`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkSnapshot, null, {timeout: 400_000});
await page.waitForTimeout(8000);
const practice = page.locator("button", {hasText: /^Practice$/}).first();
console.log("practice button", await practice.count());
if (await practice.count()) await practice.click();
await page.waitForTimeout(3000);
await page.evaluate(() => { window.__arkPracticeStartAt = {x: -233.3, z: -266.2, yaw: -Math.PI / 2, y: 19.6}; });
await page.locator("button", {hasText: "Steer (practice)"}).first().click();
await page.waitForTimeout(4000);
const started = await page.evaluate(() => document.querySelector("[data-ark-practice]") ? "practice on" : "no practice");
console.log("started", JSON.stringify(started ?? null).slice(0, 800), await page.evaluate(() => JSON.stringify(window.__arkPracticeError ?? null).slice(0, 600)));
await page.waitForTimeout(5000);
await page.screenshot({path: "/tmp/gecko-0.png"});
await page.evaluate(() => { window.__arkPracticeSteerTo = {x: -237.9, z: -266.2}; });
await page.waitForTimeout(6000);
await page.mouse.move(500, 400);
for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(150); }
for (const k of [1, 2, 3]) {
    await page.waitForTimeout(2000);
    await page.screenshot({path: `/tmp/gecko-${k}.png`});
}
const dbg = await page.evaluate(() => { const d = window.__arkDebug; const c = d.camera.position; return {cam: [c.x, c.y, c.z].map((v) => +v.toFixed(2)), follow: d.follow()}; });
console.log(JSON.stringify(dbg));
await page.evaluate(() => { window.__arkPracticeSteerTo = null; });
await browser.close();
process.exit(0);
