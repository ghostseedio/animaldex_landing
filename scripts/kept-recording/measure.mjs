// Local measurement only: does an order's act change the animal's drawn body? Each animal holds "stay" (its idle), then
// does the act; its drawn vertices (moved to its own place and heading) are compared, as a share of its body length.
const {chromium} = await import(process.env.PLAYWRIGHT_CORE);
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const [out, pairsFile, port = "8793"] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const pairs = JSON.parse(readFileSync(pairsFile, "utf8"));
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((e) => path.join(cache, e, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find((p) => existsSync(p));
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const page = await browser.newPage({viewport: {width: 450, height: 800}});
page.on("pageerror", (e) => console.error("pageerror", String(e).slice(0, 200)));
await page.goto(`http://127.0.0.1:${port}/?who=wild&m=1${process.env.NIGHT ? "&night=1" : ""}`, {waitUntil: "domcontentloaded", timeout: 180000});
await page.waitForFunction(() => window.__rec?.ready, null, {timeout: 360000, polling: 500});
// (The frame: the animal's own, from the order's holding place: the vertices about their mean x z and lowest y, its heading taken out.)
const sample = (id, ms, every) => page.evaluate(async ([who, span, gap]) => {
    const out = [];
    const t0 = performance.now();
    while (performance.now() - t0 < span) {
        const d = window.__arkDebug;
        const body = d.drawnBody(who);
        const at = d.drawnAt(who);
        const rig = d.rigState(who);
        if (body && at) {
            const v = body.xyz;
            const n = v.length / 3;
            let x = 0, z = 0, low = Infinity;
            for (let i = 0; i < n; i++) { x += v[3 * i]; z += v[3 * i + 2]; low = Math.min(low, v[3 * i + 1]); }
            x /= n; z /= n;
            const c = Math.cos(at.yaw ?? 0), s = Math.sin(at.yaw ?? 0);
            const step = Math.max(1, Math.floor(n / 600));
            const p = [];
            for (let i = 0; i < n; i += step) {
                const dx = v[3 * i] - x, dz = v[3 * i + 2] - z;
                p.push(dx * c - dz * s, v[3 * i + 1] - low, dx * s + dz * c);
            }
            out.push({p, clip: rig?.clip ?? null, rigOn: rig?.rigOn ?? false, at: [at.x, at.y, at.z], yaw: at.yaw, ms: Math.round(performance.now() - t0)});
        }
        await new Promise((r) => setTimeout(r, gap));
    }
    return out;
}, [id, ms, every]);
const length = (p) => {
    let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) { a[i % 3] = Math.min(a[i % 3], p[i]); b[i % 3] = Math.max(b[i % 3], p[i]); }
    return Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
};
// 90th percentile of the points' distances.
const apart = (p, q) => {
    const d = [];
    for (let i = 0; i < Math.min(p.length, q.length); i += 3) d.push(Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1], p[i + 2] - q[i + 2]));
    d.sort((x, y) => x - y);
    return d[Math.floor(d.length * 0.9)] ?? 0;
};
const report = [];
const snapshotIds = await (await fetch(`http://127.0.0.1:${port}/api/ark/voyage`)).json();
for (const [act, slug] of pairs) {
    const id = snapshotIds.animals.find((a) => a.model_slug === slug && a.island === "wild")?.id;
    const row = {act, slug};
    report.push(row);
    try {
        const held = (a) => page.evaluate(([i, s, x]) => window.__puppet(i, s, x), [id, slug, a]);
        await held(null);
        await page.evaluate(async (who) => {
            await window.__handle.crossTo("wild", {select: who, closeUp: true});
            window.__handle.follow(who);
        }, id);
        await page.waitForTimeout(7000);
        await page.waitForFunction((who) => window.__arkDebug.drawnBody(who) && window.__arkDebug.drawnAt(who), id, {timeout: 60000, polling: 500});
        const idle = await sample(id, 8000, 150);
        await page.screenshot({path: path.join(out, `${act}-${slug}-idle.png`)});
        await held(act);
        const during = [];
        for (let i = 0; i < 5; i++) {
            during.push(...await sample(id, 1100, 150));
            await page.screenshot({path: path.join(out, `${act}-${slug}-${i}.png`)});
        }
        const L = length(idle[0].p);
        const idleSelf = Math.max(...idle.slice(1).map((s) => apart(s.p, idle[0].p))) / L;
        const change = Math.max(...during.map((s) => Math.min(...idle.map((i) => apart(s.p, i.p))))) / L;
        const travelled = Math.max(...during.map((s) => Math.hypot(s.at[0] - idle.at(-1).at[0], s.at[2] - idle.at(-1).at[2]))) / L;
        const turned = Math.max(...during.map((s) => Math.abs(Math.atan2(Math.sin(s.yaw - idle.at(-1).yaw), Math.cos(s.yaw - idle.at(-1).yaw)))));
        Object.assign(row, {change: +change.toFixed(3), idleSelf: +idleSelf.toFixed(3), travelled: +travelled.toFixed(2), turned: +turned.toFixed(2), idleClips: [...new Set(idle.map((s) => s.clip))], clips: [...new Set(during.map((s) => s.clip))], rigOn: during.at(-1)?.rigOn, samples: during.length});
    } catch (error) {
        row.error = String(error).slice(0, 200);
    }
    console.log(JSON.stringify(row));
    writeFileSync(path.join(out, "measure.json"), JSON.stringify(report, null, 2));
    await page.evaluate((i) => window.__handle.setRemotePuppet(i, null), id);
}
await browser.close();
