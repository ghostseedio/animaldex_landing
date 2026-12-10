// Probe (never commit): practice: a zebra's moment held (resume14 item 5c practice), a still with the HUD line.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {nextMoment} from "@/ark-control/moments";
import {abilitiesOf} from "@/ark-control/species";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
page.on("console", (m) => { const t = m.text(); if (/practice|refused/i.test(t)) console.log("[page]", t.slice(0, 200)); });
const id = process.argv[2] ?? "6033a1c6-0321-47e9-afcb-022e395ec23e";
const slug = process.argv[3] ?? "plains-zebra";
const want = process.env.KIND ?? "dung";
await page.addInitScript(() => { (globalThis as any).__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/fixture-v2.json&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => (window as any).__arkScene && (window as any).__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(10000);
await page.waitForFunction((id) => (window as any).__arkDebug.rigGaits().some((g: any) => g.id === id && g.at), id, {timeout: 300000});
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForSelector("[data-testid=ark-card-practice]", {state: "attached", timeout: 300000});
await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find((x) => /Steer \(practice\)/.test(x.textContent ?? "")); if (b) (b as HTMLButtonElement).click(); else console.log("practice: no steer button"); });
await page.waitForTimeout(5000);
// The next moment of its kind `want` after now, and the world's clock set 1 s after it.
const D = abilitiesOf(slug).D;
let t = Math.floor(Date.now() / 1000);
let m = nextMoment(id, slug, D, t, -Infinity);
for (let i = 0; i < 20000 && (!m || m.kind !== want || t - m.at > 1); i++) m = nextMoment(id, slug, D, (t += 1), -Infinity);
console.log("moment", JSON.stringify(m), "at", t);
await page.evaluate((ms) => (window as any).__arkScene.setClockScale(1, ms), (t + 0.5) * 1000);
await page.evaluate(() => { (window as any).__arkPracticeSteerTo = null; });
for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(150);
    const f = await page.evaluate(() => (window as any).__arkPracticeFrame);
    if (f?.moment) { console.log("held", JSON.stringify(f.moment), "speed", f.speed); break; }
}
await page.waitForTimeout(1500);
await page.screenshot({path: `/tmp/moment-practice-${want}.png`});
const hud = await page.evaluate(() => document.body.innerText.match(/Stopping for a moment/)?.[0] ?? null);
console.log("hud", hud);
await browser.close();
