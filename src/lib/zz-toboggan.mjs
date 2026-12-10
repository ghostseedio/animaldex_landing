// Probe (never commit): a frog steered in practice toward the water in 8 directions; a still when it leaps in.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
let leapt = 0;
page.on("console", (m) => { const t = m.text(); if (/Into the water/.test(t)) leapt = Date.now(); if (/practice|refused/i.test(t)) console.log("[page]", t.slice(0, 200)); });
const id = process.argv[2];
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/census-penguin.json&hour=19&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(10000);
await page.waitForFunction((id) => window.__arkDebug.rigGaits().some((g) => g.id === id && g.at), id, {timeout: 120000});
const spot = await page.evaluate((id) => {
    const w = window.__arkScene.practiceSampler(id);
    const at = window.__arkDebug.rigGaits().find((g) => g.id === id)?.at;
    const s = w.sampler;
    for (let r = 0; r < 400; r += 3) for (let k = 0; k < 48; k++) {
        const a0 = (k / 48) * Math.PI * 2;
        const x = at.x + Math.sin(a0) * r, z = at.z + Math.cos(a0) * r;
        if (s.zoneAt(x, z) !== "desert" || s.isWater(x, z)) continue;
        for (let j = 0; j < 16; j++) {
            const y = (j / 16) * Math.PI * 2;
            let ok = true;
            for (let t = 0; t <= 14; t += 1) { const px = x + Math.sin(y) * t, pz = z + Math.cos(y) * t; if (s.zoneAt(px, pz) !== "desert" || s.isWater(px, pz) || s.slope(px, pz) > 0.25) { ok = false; break; } }
            if (ok) return {x, z, yaw: y, r};
        }
    }
    return null;
}, id);
console.log("spot", JSON.stringify(spot));
await page.evaluate((s) => { window.__arkPracticeStartAt = {x: s.x, z: s.z, yaw: s.yaw}; }, spot);
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForTimeout(3000);
await page.screenshot({path: "/tmp/snake-pre.png"});
await page.waitForSelector("[data-testid=ark-card-practice]", {state: "attached", timeout: 300000});
await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find((x) => /Steer \(practice\)/.test(x.textContent ?? "")); if (b) b.click(); else console.log("practice: no steer button"); });
await page.waitForTimeout(6000);
const me = () => page.evaluate((id) => window.__arkDebug.rigGaits().find((g) => g.id === id) ?? null, id);
await page.evaluate((s) => { window.__arkPracticeSteerTo = {x: s.x + Math.sin(s.yaw) * 40, z: s.z + Math.cos(s.yaw) * 40, run: true}; }, spot);
for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(80);
    const g = await me();
    const p = await page.evaluate(() => { const e = window.__arkDebug; return null; });
    if (i % 5 === 0) console.log("t", i, JSON.stringify({side: g?.side, pace: g?.pace, clip: g?.clip}), JSON.stringify(await page.evaluate(() => globalThis.__sideDbg ?? null)));
    if (g?.side === true && i === 45 && !globalThis.shot) { globalThis.shot = 1; await page.mouse.move(640, 420); await page.mouse.wheel(0, -900); await page.waitForTimeout(700); await page.screenshot({path: "/tmp/toboggan.png"}); await page.mouse.move(640, 450); await page.mouse.down(); await page.mouse.move(900, 450, {steps: 8}); await page.mouse.up(); await page.waitForTimeout(60); await page.screenshot({path: "/tmp/toboggan-side.png"}); console.log("shot at", i); }
}
for (let k = 0; k < 0 && !leapt; k++) {
    const at = (await me())?.at;
    if (!at) { console.log("no pose"); break; }
    const a = (k * Math.PI) / 4;
    await page.evaluate(([x, z]) => { window.__arkPracticeSteerTo = {x, z, run: false}; }, [at.x + Math.sin(a) * 6, at.z + Math.cos(a) * 6]);
    for (let i = 0; i < 40 && !leapt; i++) await page.waitForTimeout(100);
    if (leapt) {
        await page.waitForTimeout(150);
        await page.screenshot({path: "/tmp/frog-leap.png"});
        for (let i = 0; i < 6; i++) { await page.waitForTimeout(300); console.log("after", JSON.stringify(await me())); }
        await page.screenshot({path: "/tmp/frog-swim.png"});
        console.log("leapt dir", k);
    }
}

await browser.close();
