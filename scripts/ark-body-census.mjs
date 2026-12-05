// LONG-BODY CENSUS (SURFACES, the owner 12-05: "the saltwater crocodile on a hill is half in the ground"; coordinator 70:
// "frames with the body partly underground = 0 on slopes up to 35 degrees"). On the dev Ark (`npm run dev`, the bundle
// built with `node scripts/build-ark-bundle.mjs --dev`), every long low body out of the town (crocodilians, monitors and
// lizards, snakes, otters and martens, salamanders and newts, turtles and tortoises, the platypus, the pangolin) is
// selected and followed for a while, and each third frame its drawn vertices (skinned by the pose the seat was given:
// `__arkDebug.bodyUnder`) are read against the drawn ground under each: a sample is bad when any is more than 3 cm under.
//
//   node scripts/ark-body-census.mjs [--port 3133] [--snapshot /ark/some-voyage.json] [--seconds 20] [--out file.json]
import {chromium} from "playwright-core";
import {writeFileSync} from "node:fs";
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const port = arg("port", "3133"), snapshot = arg("snapshot", ""), secArg = arg("seconds", "20"), out = arg("out", "/tmp/ark-body-census.json");
const LONG = /crocodile|alligator|caiman|gharial|monitor|komodo|iguana|lizard|dragon|gecko|skink|tegu|chameleon|gila|otter|weasel|stoat|ferret|mink|marten|salamander|newt|axolotl|turtle|tortoise|terrapin|snake|python|boa|viper|cobra|mamba|adder|anaconda|tuatara|platypus|echidna|armadillo|pangolin/;
const NOT = /alligator-gar|snakehead|tortoise-beetle/;
const browser = await chromium.launch({headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const page = await browser.newPage({viewport: {width: 900, height: 600}});
const logs = [];
page.on("pageerror", (e) => logs.push(String(e).slice(0, 300)));
await page.addInitScript(() => { window.__arkQuality = "medium"; });
await page.goto(`http://[::1]:${port}/ark/embed.html?hud=0&lang=en${snapshot ? `&snapshot=${snapshot}` : ""}`, {waitUntil: "domcontentloaded", timeout: 240000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 900000});
await page.evaluate(() => window.__arkScene.mounted?.());
await page.evaluate(async () => { for (let i = 0; i < 120 && (window.__arkDebug?.animalsXZ?.() ?? []).length < 200; i++) await new Promise((r) => setTimeout(r, 1000)); });
const cands = await page.evaluate(([long, not]) => window.__arkDebug.places().filter((a) => !a.town && new RegExp(long).test(a.slug) && !new RegExp(not).test(a.slug)).map((a) => ({id: a.id, slug: a.slug, x: a.x, z: a.z})), [LONG.source, NOT.source]);
console.log(`${cands.length} long bodies`);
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
