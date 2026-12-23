// Local recording only: films each animal's first order (tap, then 12 s), and keeps a still every second to check.
const {chromium} = await import(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
import {existsSync, mkdirSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const [out, port = "8793", ...only] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((e) => path.join(cache, e, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find((p) => existsSync(p));
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const report = {};
for (const who of only.length ? only : ["wild", "house", "farm", "zoo"]) {
    const context = await browser.newContext({viewport: {width: 450, height: 800}, deviceScaleFactor: 1, recordVideo: {dir: path.join(out, "raw"), size: {width: 450, height: 800}}});
    const made = Date.now();
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.goto(`http://127.0.0.1:${port}/?who=${who}`, {waitUntil: "domcontentloaded", timeout: 180_000});
    try {
        await page.waitForFunction(() => window.__rec?.ready, null, {timeout: 360_000, polling: 500});
    } catch (error) {
        await page.screenshot({path: path.join(out, `${who}-stuck.png`)});
        report[who] = {error: String(error).slice(0, 200), errors};
        await context.close();
        continue;
    }
    await page.waitForTimeout(8000);
    const tapAt = (Date.now() - made) / 1000;
    await page.click("#go");
    for (let i = 0; i <= 12; i++) {
        await page.screenshot({path: path.join(out, `${who}-${String(i).padStart(2, "0")}.png`)});
        await page.waitForTimeout(700);
    }
    report[who] = {tapAt, result: await page.evaluate(() => window.__rec.result), clock: await page.evaluate(() => document.getElementById("clock").textContent), errors};
    report[who].trace = await page.evaluate(() => window.__rec.trace);
    const video = page.video();
    await context.close();
    report[who].video = await video.path();
    const tr = report[who].trace;
    console.log(who, report[who].clock, report[who].result?.decision, JSON.stringify(errors), "trace", JSON.stringify(tr.filter((_, i) => i % 12 === 0)));
}
writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
await browser.close();
