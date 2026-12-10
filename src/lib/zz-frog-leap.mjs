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
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/census.json&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => window.__arkScene && window.__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(10000);
await page.waitForFunction((id) => window.__arkDebug.rigGaits().some((g) => g.id === id && g.at), id, {timeout: 120000});
const spot = await page.evaluate((id) => {
    const w = window.__arkScene.practiceSampler(id);
    const at = window.__arkDebug.rigGaits().find((g) => g.id === id)?.at;
    const s = w.sampler;
    const depth = (x, z) => (s.waterDepth ? s.waterDepth(x, z) : s.isWater(x, z) ? 1 : 0);
    for (let r = 2; r < 220; r += 1) for (let k = 0; k < 64; k++) {
        const a = (k / 64) * Math.PI * 2;
        const x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
        if (depth(x, z) < 0.25) continue;
        // walk back toward the frog to the dry bank
        let bx = x, bz = z;
        for (let t = 0; t < 6; t += 0.05) { bx = x - Math.sin(a) * t; bz = z - Math.cos(a) * t; if (depth(bx, bz) <= 0) break; }
        if (depth(bx, bz) > 0) continue;
        const sx = bx - Math.sin(a) * 0.25, sz = bz - Math.cos(a) * 0.25;
        if (s.slope(sx, sz) > 0.6) continue;
        return {x: sx, z: sz, yaw: a, wx: x, wz: z, r, d: depth(x, z)};
    }
    return null;
}, id);
console.log("spot", JSON.stringify(spot));
await page.evaluate((s) => { window.__arkPracticeStartAt = {x: s.x, z: s.z, yaw: s.yaw}; }, spot);
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForTimeout(3000);
await page.locator("button", {hasText: "Steer (practice)"}).first().click();
await page.waitForTimeout(6000);
const me = () => page.evaluate((id) => window.__arkDebug.rigGaits().find((g) => g.id === id) ?? null, id);
await page.evaluate((s) => { window.__arkPracticeSteerTo = {x: s.wx + Math.sin(s.yaw) * 3, z: s.wz + Math.cos(s.yaw) * 3, run: false}; }, spot);
for (let i = 0; i < 60 && !leapt; i++) await page.waitForTimeout(50);
if (leapt) {
    await page.waitForTimeout(120);
    await page.screenshot({path: "/tmp/frog-leap.png"});
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(300); console.log("after", JSON.stringify(await me())); }
    await page.screenshot({path: "/tmp/frog-swim.png"});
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
if (!leapt) console.log("no leap", JSON.stringify(await me()));
await browser.close();
