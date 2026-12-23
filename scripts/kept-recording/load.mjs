// Local measurement only: how long the apps' embed takes to show a first frame at a phone size, CPU throttled.
const {chromium} = await import(process.env.PLAYWRIGHT_CORE);
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const [port = "8793", rate = "4", view = "3d"] = process.argv.slice(2);
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((e) => path.join(cache, e, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find((p) => existsSync(p));
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]});
const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", {rate: Number(rate)});
page.on("console", (m) => /error|warn/.test(m.type()) && console.error("console", m.text().slice(0, 300)));
page.on("pageerror", (e) => console.error("pageerror", String(e).slice(0, 300)));
if (process.env.DEBUG_SHOT) setTimeout(async () => { await page.screenshot({path: process.env.DEBUG_SHOT}); console.error(JSON.stringify(await page.evaluate(() => performance.getEntriesByType("mark").map((m) => m.name + "@" + Math.round(m.startTime))))); process.exit(0); }, 45000);
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/ark/embed.html?view=${view}&hud=0`, {waitUntil: "domcontentloaded", timeout: 180000});
const out = {view, rate: Number(rate)};
if (view === "3d") {
    await page.waitForFunction(() => performance.getEntriesByType("mark").some((m) => m.name === "ark:load:frame"), null, {timeout: 400000, polling: 200});
    out.firstFrameS = (Date.now() - t0) / 1000;
    out.marks = await page.evaluate(() => Object.fromEntries(performance.getEntriesByType("mark").filter((m) => /^ark:/.test(m.name)).map((m) => [m.name, Math.round(m.startTime / 100) / 10])));
} else {
    await page.waitForFunction(() => document.querySelector(".arkl-col"), null, {timeout: 180000, polling: 100});
    out.liteS = (Date.now() - t0) / 1000;
}
console.log(JSON.stringify(out));
await browser.close();
