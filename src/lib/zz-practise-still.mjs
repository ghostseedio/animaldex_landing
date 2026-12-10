// Probe (never commit): the Ark card's practise nudge, the life read stubbed with step_skill (ARK-FOOD's, not live yet).
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 800}});
let stubbed = 0;
await page.route(/\/api\/ark\/life\/[^/?]+/, async (route) => {
    const response = await route.fetch();
    let body = {};
    try { body = await response.json(); } catch {}
    const life = body.life ?? body;
    stubbed++;
    route.fulfill({response, json: body});
});
await page.goto(`http://localhost:3133/ark?fixture=full&mine=red-fox&focus=red-fox&hour=10`, {waitUntil: "domcontentloaded", timeout: 600_000});
const el = page.locator("[data-testid=ark-card-practise]").first();
try { await el.waitFor({timeout: 240_000}); } catch { console.log("no nudge; life stubbed", stubbed); console.log(await page.locator("[data-testid=ark-card-power]").count()); await page.screenshot({path: "/tmp/practise-fail.png"}); process.exit(1); }
await page.waitForTimeout(2000);
const box = await el.boundingBox();
await page.screenshot({path: process.argv[2], clip: {x: 0, y: Math.max(0, box.y - 170), width: 1280, height: 320}});
console.log("ok", stubbed);
await browser.close();
