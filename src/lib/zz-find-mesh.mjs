import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 640, height: 360}});
await page.goto(`http://localhost:3133/ark/embed.html?snapshot=/ark-local/seat.json&hud=0&lang=en`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene?.mounted, null, {timeout: 400_000});
await page.evaluate(() => window.__arkScene.mounted());
await page.waitForFunction(() => !window.__arkScene.attached || window.__arkScene.attached(), null, {timeout: 900_000}).catch(() => undefined);
await page.evaluate(() => window.__arkScene.setView({target: {x: 686.4, y: 0, z: -284.3}, distance: 300, polar: 0.3, azimuth: 0}));
await page.waitForTimeout(20000);
const r = await page.evaluate((pat) => {
  const out = [];
  const re = new RegExp(pat, "i");
  window.__arkDebug.scene.traverse((o) => {
    if (!o.isMesh || !re.test(o.name || "")) return;
    o.geometry.computeBoundingBox?.();
    const b = o.geometry.boundingBox; if (!b) return;
    const m = o.matrixWorld.elements;
    out.push(`${o.name} min ${(b.min.x + m[12]).toFixed(1)},${(b.min.y + m[13]).toFixed(1)},${(b.min.z + m[14]).toFixed(1)} max ${(b.max.x + m[12]).toFixed(1)},${(b.max.y + m[13]).toFixed(1)},${(b.max.z + m[14]).toFixed(1)}`);
  });
  return {view: window.__arkScene.view?.(), out: out.slice(0, 40)};
}, process.argv[2] ?? "fresh|water|canal|pond");
console.log(JSON.stringify(r.view)); for (const l of r.out) console.log(l);
await browser.close();
