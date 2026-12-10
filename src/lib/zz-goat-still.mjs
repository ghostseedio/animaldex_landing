// Probe (never commit): a frog steered in practice toward the water in 8 directions; a still when it leaps in.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
let ledge = 0;
page.on("console", (m) => { const t = m.text(); if (/Up onto the ledge|Down to the ledge/.test(t)) ledge = Date.now(); if (/practice|refused/i.test(t)) console.log("[page]", t.slice(0, 200)); });
const id = process.argv[2];
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/fixture-v2.json&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(10000);
await page.waitForFunction((id) => window.__arkDebug.rigGaits().some((g) => g.id === id && g.at), id, {timeout: 300000});
const rockSpot = process.env.ROCK ? await page.evaluate((id) => {
    const s = window.__arkScene.practiceSampler(id).sampler;
    const at = window.__arkDebug.rigGaits().find((g) => g.id === id)?.at;
    if (!s.flightFloor) return {none: "no flightFloor"};
    for (let r = 2; r < 200; r += 1) for (let k = 0; k < 64; k++) {
        const a0 = (k / 64) * Math.PI * 2;
        const x = at.x + Math.sin(a0) * r, z = at.z + Math.cos(a0) * r;
        const g = s.heightAt(x, z), top = s.flightFloor(x, z) - g;
        if (!(top > 0.35 && top < 0.85)) continue;
        for (let j = 0; j < 16; j++) {
            const y = (j / 16) * Math.PI * 2;
            const sx = x - Math.sin(y) * 2.5, sz = z - Math.cos(y) * 2.5;
            if (s.flightFloor(sx, sz) - s.heightAt(sx, sz) > 0.01 || Math.abs(s.heightAt(sx, sz) - g) > 0.25 || s.isWater(sx, sz)) continue;
            return {x: sx, z: sz, yaw: y, r, top};
        }
    }
    return null;
}, id) : null;
const spot = rockSpot ?? (process.argv[3] ? JSON.parse(process.argv[3]) : await page.evaluate((id) => {
    const w = window.__arkScene.practiceSampler(id);
    const at = window.__arkDebug.rigGaits().find((g) => g.id === id)?.at;
    const s = w.sampler;
    const h = (x, z) => s.heightAt(x, z);
    let best = null;
    for (let r = 0; r < 700 && !best; r += 1.5) for (let k = 0; k < 96 && !best; k++) {
        const a0 = (k / 64) * Math.PI * 2;
        const x = at.x + Math.sin(a0) * r, z = at.z + Math.cos(a0) * r;
        if (s.isWater(x, z)) continue;
        for (let j = 0; j < 24; j++) {
            const y = (j / 24) * Math.PI * 2;
            const ux = Math.sin(y), uz = Math.cos(y);
            let ok = true, steep = 0, rise = 0;
            let prev = h(x, z);
            for (let t = 0.05; t <= 2.4 && ok; t += 0.05) {
                const px = x + ux * t, pz = z + uz * t;
                if (s.isWater(px, pz) || s.blocked?.(px, pz)) { ok = false; break; }
                const yy = h(px, pz);
                const sl = (yy - prev) / 0.05;
                if (t < 1.2) {} else if (t < 1.5 || t > 2.1) { if (Math.abs(sl) > 2.2) ok = false; }
                else { steep = Math.max(steep, sl); rise += yy - prev; }
                prev = yy;
            }
            if (ok && steep > 2.6 && rise > 0.25 && rise < 1.15 && s.zoneAt(x, z) === "mountains") { best = {x, z, yaw: y, r, rise, steep}; break; }
        }
    }
    return best;
}, id));
console.log("spot", JSON.stringify(spot));
if (!spot) { await browser.close(); process.exit(1); }
await page.evaluate((s) => { window.__arkPracticeStartAt = {x: s.x, z: s.z, yaw: s.yaw}; }, spot);
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForSelector("[data-testid=ark-card-practice]", {state: "attached", timeout: 300000});
await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find((x) => /Steer \(practice\)/.test(x.textContent ?? "")); if (b) b.click(); else console.log("practice: no steer button"); });
await page.waitForTimeout(6000);
const me = () => page.evaluate((id) => window.__arkDebug.rigGaits().find((g) => g.id === id) ?? null, id);
await page.evaluate((s) => { window.__arkPracticeSteerTo = {x: s.x + Math.sin(s.yaw) * 6, z: s.z + Math.cos(s.yaw) * 6, run: true}; }, spot);
let shot = 0;
for (let i = 0; i < 150; i++) {
    await page.waitForTimeout(60);
    const g = await me();
    if (i % 5 === 0) console.log("t", i, JSON.stringify({clip: g?.clip, at: g?.at && {x: +g.at.x.toFixed(2), z: +g.at.z.toFixed(2)}}));
    if (ledge && !shot && Date.now() - ledge > 200) { shot = 1; await page.screenshot({path: "/tmp/goat-ledge.png"}); await page.mouse.move(640, 450); await page.mouse.down(); await page.mouse.move(900, 450, {steps: 8}); await page.mouse.up(); await page.waitForTimeout(60); await page.screenshot({path: "/tmp/goat-ledge-side.png"}); console.log("shot at", i); }
}
console.log("dbg", JSON.stringify(await page.evaluate(() => (globalThis.__ledgeDbg ?? []).slice(0, 40))));
await browser.close();
