// Probe (never commit): stills of the dev Ark at given views. args: out-prefix then views "x,y,z,dist,polar,azimuth"
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
const [out, ...views] = process.argv.slice(2);
page.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 400)); });
const port = process.env.PORT ?? "3133";
await page.addInitScript(() => { globalThis.__arkQuality = "high"; globalThis.__arkPropsWeather = {rain: 0, puddles: 0, mist: 0, wetness: 0, cold: 0.3, snowCover: 0, dew: 0}; });
await page.goto(`http://localhost:${port}/ark/embed.html?snapshot=/ark-local/seat.json&hud=0&lang=en${process.env.WORLD ? `&world=${process.env.WORLD}` : ""}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene?.mounted, null, {timeout: 400_000});
await page.evaluate(() => window.__arkScene.mounted());
await page.waitForFunction(() => !window.__arkScene.attached || window.__arkScene.attached(), null, {timeout: 900_000}).catch(() => undefined);
await page.evaluate(() => { window.__arkScene.setHours?.(11); window.__arkScene.setEnvironment?.({wetness: 0, snow: 0, wind: 0.25, rain: 0, fog: 0}); });
await page.addStyleTag({content: "body * {visibility: hidden} canvas {visibility: visible}"});
let i = 0;
let found = null;
if (process.env.FIND) {
  await page.waitForTimeout(Number(process.env.WAIT ?? 20000));
  found = await page.evaluate((slug) => { const r = window.__arkScene.resting?.() ?? []; return r.filter((m) => m.slug === slug); }, process.env.FIND);
  console.log("FOUND", JSON.stringify(found), JSON.stringify(await page.evaluate(() => window.__arkScene.watchView?.())));
}
for (const v of views) {
  let [x, y, z, distance, polar, azimuth] = v.split(",").map(Number);
  if (found?.length && Number.isNaN(x)) ({x, z} = found[0]), (y = found[0].ground);
  await page.evaluate((r) => { const c = window.__arkDebug?.controls; if (c) c.minDistance = 0.5; window.__arkScene.setView({target: {x: r.x, y: r.y, z: r.z}, distance: r.distance, polar: r.polar, azimuth: r.azimuth}); }, {x, y, z, distance, polar, azimuth});
  await page.waitForTimeout(Number(process.env.WAIT ?? 20000));
  await page.screenshot({path: `${out}-${i++}.png`});
  console.log("shot", i);
}
await browser.close();
