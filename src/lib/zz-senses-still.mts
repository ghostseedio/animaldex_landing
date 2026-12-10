// Probe (never commit): practice-steer an animal; its relation lines with sense icons; the prompt.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
page.on("console", (m) => { const t = m.text(); if (/practice|refused|sense/i.test(t)) console.log("[page]", t.slice(0, 200)); });
page.on("pageerror", (e) => console.log("[err]", e.message.slice(0, 200)));
const id = process.argv[2] ?? "9650250d-035d-4e7a-a21c-dd4520530606";
const snap = process.env.SNAP ?? "/ark-local/fixture-v2.json";
await page.addInitScript(() => { (globalThis as any).__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark?snapshot=${snap}&hour=11&island=wild&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => (window as any).__arkScene && (window as any).__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(10000);
await page.waitForFunction((id) => (window as any).__arkDebug.rigGaits().some((g: any) => g.id === id && g.at), id, {timeout: 300000});
if (process.env.RABBIT) {
    await page.waitForFunction((r) => { (window as any).__arkScene.senseOf?.(r, r, "prey"); const t = (window as any).__arkDebug.trailOf?.(r); return t && t.length; }, process.env.RABBIT, {timeout: 120000}).catch(() => console.log("no trail for the rabbit"));
    const pts = await page.evaluate((r) => (window as any).__arkDebug.trailOf(r), process.env.RABBIT);
    console.log("rabbit trail", JSON.stringify(pts?.map((p: any) => [Math.round(p.x), Math.round(p.z), +p.fresh.toFixed(2), p.wet])));
    const dry = pts?.filter((p: any) => !p.wet) ?? [];
    console.log("dry", dry.length);
    if (dry.length) await page.evaluate((p) => { (window as any).__arkPracticeStartAt = {x: p.x + 2.5, z: p.z + 1.5, yaw: -2.1}; }, dry[0]);
}
const practice = page.locator("button", {hasText: /^Practice$/}).first();
if (await practice.count()) await practice.click();
await page.waitForSelector("[data-testid=ark-card-practice]", {state: "attached", timeout: 300000});
await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find((x) => /Steer \(practice\)/.test(x.textContent ?? "")); if (b) (b as HTMLButtonElement).click(); else console.log("practice: no steer button"); });
await page.waitForTimeout(9000);
const read = await page.evaluate((id) => {
    const s = (window as any).__arkScene;
    const ids = (window as any).__arkDebug.entries().map((e: any) => e.animal.id).filter((x: string) => x !== id);
    const out: Record<string, number> = {};
    const near: unknown[] = [];
    for (const t of ids) {
        const p = s.senseOf?.(id, t, "prey") ?? "none";
        out[p] = (out[p] ?? 0) + 1;
        if (p !== "none" && p !== null && near.length < 6) near.push([t.slice(0, 8), p]);
    }
    const d = (window as any).__arkDebug;
    return {counts: out, near, prey: s.practicePrey?.(id) ?? null, threat: s.liveThreat?.(id) ?? null, trail: d.scentTrail?.() ?? null, why: d.scentWhy?.(), me: d.rigGaits().find((g: any) => g.id === id)?.at ?? null};
}, id);
console.log(JSON.stringify(read).slice(0, 300));
const mesh = await page.evaluate(() => { const m = (window as any).__arkDebug.scene.getObjectByName("ark-scent-trail"); return m ? m.geometry.drawRange.count : "no mesh"; });
console.log("puffs", mesh);
await page.mouse.move(640, 420);
for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(150); }
await page.waitForTimeout(1500);
await page.screenshot({path: `/tmp/senses-${process.env.TAG ?? "lion"}.png`});
await browser.close();
