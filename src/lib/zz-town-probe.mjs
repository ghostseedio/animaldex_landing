import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
// args: hour then groups of id,x,y,z
const [hour, ...rest] = process.argv.slice(2);
const targets = rest.map((s) => { const [id, x, y, z] = s.split(","); return {id, x: +x, y: +y, z: +z}; });
await page.goto(`http://localhost:3133/ark/embed.html?snapshot=/ark-local/seat.json&hud=0&lang=en`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene?.mounted, null, {timeout: 400_000});
await page.evaluate(() => window.__arkScene.mounted());
await page.waitForFunction(() => !window.__arkScene.attached || window.__arkScene.attached(), null, {timeout: 900_000}).catch(() => undefined);
await page.evaluate((h) => window.__arkScene.setHours?.(Number(h)), hour);
for (const t of targets) {
  await page.evaluate((r) => window.__arkScene.setView({target: {x: r.x, y: r.y, z: r.z}, distance: 12, polar: 1.05, azimuth: 0.7}), t);
  await page.waitForTimeout(25000);
  const d = await page.evaluate((id) => {
    const e = window.__arkDebug.entries().find((x) => x.animal.id.startsWith(id));
    if (!e) return null;
    const c = (o) => { try { const s = JSON.stringify(o ?? null, (k, v) => (typeof v === "object" && v && v.isObject3D ? undefined : v)); return s === undefined ? null : JSON.parse(s); } catch { return "x"; } };
    return {slug: e.animal.model_slug, enclosure: e.animal.enclosure, at: window.__arkScene.locate(e.animal.id), trip: c(e.sched?.trip), pose: c(e.sched?.pose), attach: c(e.place?.map?.attach), roost: c(e.place?.map?.roost), den: c(e.place?.map?.den), length: e.length, level: e.level};
  }, t.id);
  console.log(t.id, JSON.stringify(d).slice(0, 2500));
}
await browser.close();
