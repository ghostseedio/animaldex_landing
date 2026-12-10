// Probe (never commit): a steered Sumatran tiger in practice pushed at a flared tree's foot; stills of it there.
// node zz-tiger-still.mjs <port> <out-prefix> <treeX> <treeZ> <reach> <angle>
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const [port, out, tx, tz, reach, angle] = process.argv.slice(2);
const X = Number(tx), Z = Number(tz), R = Number(reach), A = Number(angle);
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
page.on("console", (m) => { if (/practice|refused|rror/i.test(m.text())) console.log("[page]", m.text().slice(0, 200)); });
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:${port}/ark?snapshot=/ark-local/seat.json&hour=10&island=wild&world=v3&focus=412ab19d-336c-4d3d-b613-8333b5102277`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkSnapshot, null, {timeout: 600_000});
await page.waitForTimeout(10000);
const sx = X + Math.cos(A) * (R + 3), sz = Z + Math.sin(A) * (R + 3);
await page.evaluate(([x, z, yaw]) => { window.__arkPracticeStartAt = {x, z, yaw}; }, [sx, sz, Math.atan2(X - sx, Z - sz)]);
const steer = page.locator("[data-testid=ark-card-practice]").first();
await steer.waitFor({timeout: 600_000});
await steer.click();
await page.waitForTimeout(6000);
console.log("practice", await page.evaluate(() => (document.querySelector("[data-ark-practice]") ? "on" : "off")), await page.evaluate(() => JSON.stringify(window.__arkPracticeError ?? null).slice(0, 300)));
await page.evaluate(([x, z]) => { window.__arkPracticeSteerTo = {x, z}; }, [X, Z]);
await page.waitForTimeout(9000);
await page.evaluate(() => { window.__arkPracticeSteerTo = null; });
await page.mouse.move(640, 360);
for (let k = 0; k < 5; k++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(150); }
await page.waitForTimeout(2500);
const dbg = await page.evaluate(() => { const d = window.__arkDebug; return {follow: d?.follow?.()}; });
console.log(JSON.stringify(dbg).slice(0, 400));
await page.screenshot({path: `${out}.png`});
await browser.close();
process.exit(0);
