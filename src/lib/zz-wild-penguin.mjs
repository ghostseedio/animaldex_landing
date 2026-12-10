// Probe (never commit): a wild emperor penguin watched for 90 s: how often its trips toboggan.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
const id = process.argv[2];
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/census-penguin.json&hour=${process.env.HOUR ?? 11}&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(8000);
let n = 0, prone = 0, moving = 0, shot = false;
let last = null;
for (let i = 0; i < 180; i++) {
    await page.waitForTimeout(500);
    const g = await page.evaluate((id) => window.__arkDebug.rigGaits().find((g) => g.id === id) ?? null, id);
    if (!g) continue;
    n++;
    if (last && Math.hypot(g.at.x - last.x, g.at.z - last.z) > 0.05) moving++;
    if ((g.prone ?? 0) > 0.5) { prone++; if (!shot) { shot = true; await page.screenshot({path: "/tmp/wild-toboggan.png"}); } }
    last = g.at;
}
console.log(JSON.stringify({samples: n, moving, prone, at: last}));
await browser.close();
