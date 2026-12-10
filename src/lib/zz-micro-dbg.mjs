import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
const id = process.argv[2];
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/seat.json&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene, null, {timeout: 400_000});
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(10000);
  const d = await page.evaluate((id) => globalThis.__microDbg?.[id] ?? null, id);
  console.log(i, JSON.stringify(d));
  if (d && d.rocks === "ok") break;
}
await browser.close();
