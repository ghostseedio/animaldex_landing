// Probe (never commit): a wild ibex mid-bound up to (or down from) its cliff ledge on the dev page, by its own trip.
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const page = await browser.newPage({viewport: {width: 1280, height: 720}});
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(() => { globalThis.__arkQuality = "high"; });
await page.goto(`http://localhost:3133/ark/embed.html?snapshot=/ark-local/fixture-v2.json&hud=0&lang=en`, {waitUntil: "domcontentloaded", timeout: 600_000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 600_000});
await page.evaluate(() => window.__arkScene.mounted());
await page.waitForTimeout(6000);
const ids = await page.evaluate(() => window.__arkDebug.entries().filter((e) => /ibex/.test(e.animal.model_slug)).map((e) => e.animal.id));
console.log("ibex", ids.length, "world", await page.evaluate(() => window.__arkScene.island?.()));
const day0 = Date.UTC(2026, 11, 4) / 1000;
if (process.env.DUMP) {
    const dump = await page.evaluate((ids) => window.__arkDebug.entries().filter((e) => ids.includes(e.animal.id)).map((e) => ({id: e.animal.id, activity: e.animal.activity, animal: JSON.parse(JSON.stringify(e.sched.animal, (k, v) => (k === "group" && v ? {...v, leader: v.leader ? {...v.leader, group: undefined} : v.leader, profile: undefined} : v)))})), ids);
    (await import("node:fs")).writeFileSync("/tmp/ibex-page-animals.json", JSON.stringify(dump, null, 1));
    console.log("dumped", dump.length);
    await browser.close();
    process.exit(0);
}
if (process.env.DBG) {
    for (const h of [6, 12, 18.3, 23]) {
        await page.evaluate((ms) => window.__arkScene.setClockScale(1, ms), (day0 + h * 3600) * 1000);
        await page.waitForTimeout(1500);
        console.log(h, JSON.stringify(await page.evaluate((ids) => window.__arkDebug.entries().filter((e) => ids.includes(e.animal.id)).map((e) => ({keys: Object.keys(e.sched ?? {}).join(","), trip: e.sched?.trip && {start: e.sched.trip.start, mode: e.sched.trip.mode, legs: e.sched.trip.legs.map((l) => l.mode + ":" + (l.to.point ?? "") + ":" + l.to.y.toFixed(1))}, level: e.level})), ids)));
    }
}
let found = null;
for (let m = Number(process.env.FROM ?? 16) * 3600; m < Number(process.env.TO ?? 21) * 3600 && !found; m += 80) {
    const T = day0 + m + 5;
    await page.evaluate((ms) => window.__arkScene.setClockScale(1, ms), T * 1000);
    await page.waitForTimeout(150);
    found = await page.evaluate((ids) => {
        for (const e of window.__arkDebug.entries()) {
            if (!ids.includes(e.animal.id)) continue;
            const trip = e.sched?.trip;
            if (!trip) continue;
            let t = trip.start;
            for (const l of trip.legs) {
                if (l.hops?.some((h) => "y0" in h) && Math.abs(l.to.y - l.from.y) > 1) return {id: e.animal.id, start: t, seconds: l.seconds, from: l.from, to: l.to, n: l.hops.length};
                t += l.seconds;
            }
        }
        return null;
    }, ids);
}
console.log("found", JSON.stringify(found));
if (found) {
    const fr = (process.env.F ?? "0.45,0.6,0.75").split(",").map(Number);
    for (const [k, f] of fr.entries()) {
        const at0 = found.start + found.seconds * f;
        // Set the clock a few seconds before, frame the camera, then let it run into the moment.
        await page.evaluate((ms) => window.__arkScene.setClockScale(1, ms), (at0 - 4) * 1000);
        const mid = {x: (found.from.x + found.to.x) / 2, y: (found.from.y + found.to.y) / 2, z: (found.from.z + found.to.z) / 2};
        const az = Number(process.env.AZ ?? 2.2);
        for (let i = 0; i < 8; i++) { await page.evaluate(([r, az]) => { window.__arkDebug.controls.minDistance = 0.05; window.__arkScene.setView({target: r, distance: 7, polar: 1.35, azimuth: az}); }, [mid, az]); await page.waitForTimeout(300); }
        await page.evaluate((ms) => window.__arkScene.setClockScale(1, ms), at0 * 1000);
        await page.waitForTimeout(60);
        const at = await page.evaluate((id) => window.__arkScene.locate(id), found.id);
        await page.screenshot({path: `/tmp/ibex-bound-${k}.png`});
        console.log("shot", k, f, JSON.stringify(at && {x: at.x.toFixed(2), y: at.y.toFixed(2), z: at.z.toFixed(2), ground: at.ground.toFixed(2)}));
    }
}
console.log("errors", errs.slice(0, 3));
await browser.close();
