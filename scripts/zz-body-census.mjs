// node scripts/zz-body-census.mjs <candidates.json> <seconds each> <out.json>: each long body selected and followed on the
// dev page (live record), its drawn vertices against the drawn ground (`__arkDebug.bodyUnder`, 3 cm).
import {chromium} from "playwright-core";
import {readFileSync, writeFileSync} from "node:fs";
const [list, secArg = "20", out = "/tmp/surf-body-census.json"] = process.argv.slice(2);
const cands = JSON.parse(readFileSync(list, "utf8"));
const browser = await chromium.launch({headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const page = await browser.newPage({viewport: {width: 900, height: 600}});
const logs = [];
page.on("pageerror", (e) => logs.push(String(e).slice(0, 300)));
await page.addInitScript(() => { window.__arkQuality = "medium"; });
await page.goto(`http://[::1]:3133/ark/embed.html?hud=0&lang=en&snapshot=/ark/zz-live-voyage.json`, {waitUntil: "domcontentloaded", timeout: 240000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 900000});
await page.evaluate(() => window.__arkScene.mounted?.());
await page.evaluate(async () => { for (let i = 0; i < 120 && (window.__arkDebug?.animalsXZ?.() ?? []).length < 200; i++) await new Promise((r) => setTimeout(r, 1000)); });
const results = [];
for (const a of cands) {
    const r = await page.evaluate(async ({a, seconds}) => {
        const view = (x, z) => window.__arkScene.setView({target: {x, y: 2, z}, distance: 14, polar: 1.1, azimuth: 0.4});
        const where = window.__arkDebug.traceOf(a.id);
        const p0 = where?.middle ?? where?.pose ?? a;
        view(p0.x, p0.z);
        window.__arkScene.select(a.id, false);
        await new Promise((r) => setTimeout(r, 2500));
        const rows = [];
        let k = 0, nulls = 0;
        const t0 = performance.now();
        await new Promise((done) => {
            const step = () => {
                const t = (performance.now() - t0) / 1000;
                const d = window.__arkDebug;
                if (k++ % 3 === 0) { const b = d.bodyUnder(a.id, 0.03); if (b) rows.push({t, under: b.under, n: b.n, deepest: b.deepest, slope: b.slope, state: b.state, doing: b.doing, clip: b.clip, level: b.level, x: b.x, z: b.z}); else nulls++; }
                const tr = d.traceOf(a.id); const p = tr?.middle ?? tr?.pose; if (p) view(p.x, p.z);
                if (t < seconds) requestAnimationFrame(step); else done();
            };
            requestAnimationFrame(step);
        });
        window.__arkScene.select(null, false);
        return {rows, nulls};
    }, {a, seconds: Number(secArg)});
    const s35 = r.rows.filter((x) => x.slope <= 35);
    const bad = s35.filter((x) => x.under > 0);
    const res = {id: a.id, slug: a.slug, samples: r.rows.length, nulls: r.nulls, onSlope35: s35.length, bad: bad.length, deepest: Math.max(0, ...s35.map((x) => x.deepest)), maxSlope: Math.max(0, ...r.rows.map((x) => x.slope)), worst: bad.sort((p, q) => q.deepest - p.deepest).slice(0, 2)};
    results.push(res);
    console.log(`${a.slug.padEnd(34)} samples ${String(res.samples).padStart(4)} null ${String(res.nulls).padStart(3)} bad ${String(res.bad).padStart(3)} deepest ${res.deepest.toFixed(3)} maxSlope ${res.maxSlope.toFixed(1)}${res.bad ? " " + JSON.stringify(res.worst[0]) : ""}`);
    writeFileSync(out, JSON.stringify(results));
}
const tot = results.reduce((s, r) => s + r.onSlope35, 0), bad = results.reduce((s, r) => s + r.bad, 0);
console.log(`TOTAL animals ${results.length} samples(≤35°) ${tot} with a vertex >3 cm under ${bad} (${results.filter((r) => r.bad).length} animals); max slope seen ${Math.max(0, ...results.map((r) => r.maxSlope)).toFixed(1)}; page errors ${logs.length} ${logs.slice(0, 2).join(" | ")}`);
await browser.close();
