// Probe (never commit): steer in practice at a run (Shift+W) and compare its speed with its run clip's cover (no slide).
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
page.on("pageerror", (e) => console.log("[err]", e.message.slice(0, 200)));
const id = process.argv[2];
const key = process.argv[3] ?? "ShiftLeft";
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/fixture-v2.json&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => (window as any).__arkScene && (window as any).__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(8000);
await page.waitForFunction((id) => (window as any).__arkDebug.rigGaits().some((g: any) => g.id === id && g.at), id, {timeout: 300000});
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForSelector("[data-testid=ark-card-practice]", {state: "attached", timeout: 300000});
await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find((x) => /Steer \(practice\)/.test(x.textContent ?? "")); (b as HTMLButtonElement | undefined)?.click(); });
await page.waitForTimeout(5000);
await page.mouse.click(640, 450);
await page.keyboard.down(key);
await page.keyboard.down("KeyW");
const samples: unknown[] = [];
for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(400);
    samples.push(await page.evaluate((id) => { const d = (window as any).__arkDebug; const g = d.rigGaits().find((x: any) => x.id === id); const f = (window as any).__arkPracticeFrame; return {pace: g?.pace, clip: g?.clip, gait: g?.gait, speed: f ? +(f.speed ?? 0).toFixed(2) : null, covers: d.runCovers(id)}; }, id));
}
await page.keyboard.up("KeyW");
await page.keyboard.up(key);
console.log(JSON.stringify(samples.slice(4)));
await browser.close();
