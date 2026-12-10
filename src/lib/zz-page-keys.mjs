import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 640, height: 360}});
await page.goto(`http://localhost:3133/ark/embed.html?snapshot=/ark-local/seat.json&hud=0&lang=en`, {waitUntil: "domcontentloaded", timeout: 600_000});
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(20000);
  console.log(i, JSON.stringify(await page.evaluate(() => ({keys: Object.keys(window).filter((k) => /ark/i.test(k)), scene: window.__arkScene ? Object.keys(window.__arkScene) : null, mounted: typeof window.__arkScene?.mounted, text: document.body.innerText.slice(0, 200)}))));
}
await browser.close();
