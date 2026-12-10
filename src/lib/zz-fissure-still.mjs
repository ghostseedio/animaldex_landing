// Probe (never commit): the sleeping gecko's crack in its rock (props/burrows.ts rockFissure), close up.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
await page.addInitScript(() => { globalThis.__arkQuality = "high"; globalThis.__arkPropsWeather = {rain: 0, puddles: 0, mist: 0, wetness: 0, cold: 0.3, snowCover: 0, dew: 0}; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/gecko.json&hour=11&island=wild`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && globalThis.__arkPropsModule, null, {timeout: 400_000});
await page.waitForTimeout(12000);
const spots = await page.evaluate(() => { const m = globalThis.__arkPropsModule.marks(); return Object.entries(m.spots ?? {}).filter(([k]) => /rock_face|ledge|fissure|gecko|0b92/.test(k)).slice(0, 20); });
console.log(JSON.stringify(spots).slice(0, 2000));
const out = process.argv[2] ?? "/tmp/fissure.png";
await page.evaluate(() => {
    const d = window.__arkDebug; const s = globalThis.__arkPropsModule.marks().spots["den:leopard-gecko"];
    const dist = 0.75, fx = Math.sin(s.facing), fz = Math.cos(s.facing);
    const tick = () => {
        d.controls.minDistance = 0.05;
        d.controls.target.set(s.x, s.y, s.z);
        d.camera.position.set(s.x + fx * dist, s.y + 0.45, s.z + fz * dist);
        d.camera.lookAt(s.x, s.y, s.z);
        d.controls.update?.();
        requestAnimationFrame(tick);
    };
    tick();
});
await page.addStyleTag({content: "body * {visibility: hidden} canvas {visibility: visible}"});
await page.waitForTimeout(6000);
await page.screenshot({path: out});
if (process.argv[3] === "census") {
    await page.evaluate(() => { window.__arkDebug.census.reset?.(); window.__arkDebug.census.start(250); });
    await page.waitForTimeout(20000);
    const res = await page.evaluate(() => { const c = window.__arkDebug.census; c.stop(); const one = []; for (let k = 0; k < 3; k++) one.push(c.measureOne("0b92b235-df9b-4c94-a2e8-9eb329c092cd")); return {one, report: c.report(30)}; });
    console.log(JSON.stringify(res.one).slice(0, 1500));
    console.log(JSON.stringify(res.report.worst ?? res.report).slice(0, 3000));
}
console.log("ok", out);
await browser.close();
