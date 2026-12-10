import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 800, height: 600}});
await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/fixture-v2.json&hour=11&island=wild`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => (window as any).__arkScene && (window as any).__arkDebug?.rigGaits, null, {timeout: 400_000});
await page.waitForTimeout(8000);
await page.waitForFunction(() => { const d = (window as any).__arkDebug; const ids = d.entries().map((e: any) => e.animal.id); (window as any).__arkScene.senseOf?.(ids[0], ids[1], "prey"); return d.trailOf(ids.find((i: string) => d.trailOf(i)?.length) ?? ids[0])?.length; }, null, {timeout: 120000, polling: 1000});
const out = await page.evaluate(() => {
    const d = (window as any).__arkDebug;
    const gaits = new Map(d.rigGaits().map((g: any) => [g.id, g.at]));
    const rows: unknown[] = [];
    let wet = 0, all = 0;
    for (const e of d.entries()) {
        const t = d.trailOf(e.animal.id);
        if (!t?.length) continue;
        const w = t.filter((p: any) => p.wet).length;
        wet += w; all += t.length;
        const at: any = gaits.get(e.animal.id) ?? (window as any).__arkScene.locate(e.animal.id);
        const cx = t.reduce((s: number, p: any) => s + p.x, 0) / t.length, cz = t.reduce((s: number, p: any) => s + p.z, 0) / t.length;
        rows.push([e.animal.model_slug, w + "/" + t.length, at ? Math.round(Math.hypot(at.x - cx, at.z - cz)) : null]);
    }
    return {wet, all, rows: rows.slice(0, 25)};
});
console.log(JSON.stringify(out));
await browser.close();
