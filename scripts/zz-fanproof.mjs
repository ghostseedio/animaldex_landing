// node scripts/zz-fanproof.mjs <gpu webgpu|webgl> <out.png>: one peacock wheel and one beetle's wings forced open at the view's target.
import {chromium} from "playwright-core";
const [gpu = "webgpu", out = "/tmp/surf-fanproof.png"] = process.argv.slice(2);
const browser = await chromium.launch({headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const page = await (await browser.newContext({viewport: {width: 1000, height: 640}, deviceScaleFactor: 1})).newPage();
await page.addInitScript(([f, q]) => { window.__arkQuality = q; window.__zzNoFan = f.includes("fan"); window.__zzNoWing = f.includes("wing"); }, [process.env.ZZ_NO ?? "", process.env.ZZ_Q ?? "high"]);
const errs = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 200))); page.on("console", (m) => { if (/warn|error/.test(m.type()) && /./.test(m.text())) errs.push(m.text().slice(0, 1500)); });
await page.goto(`http://[::1]:3133/ark/embed.html?snapshot=/ark/zz-live-voyage.json&hud=0&lang=en${gpu === "webgpu" ? "&gpu=webgpu" : ""}`, {waitUntil: "domcontentloaded", timeout: 300000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 900000, polling: 1000});
await page.evaluate(async () => { for (let i = 0; i < 120 && (window.__arkDebug?.animalsXZ?.() ?? []).length < 200; i++) await new Promise((r) => setTimeout(r, 1000)); });
const r = await page.evaluate(async () => {
    const T = {x: -60, z: 100};
    const view = () => window.__arkScene.setView({target: {x: T.x, y: 3, z: T.z}, distance: 7, polar: 1.35, azimuth: 0});
    for (let i = 0; i < 20; i++) { view(); await new Promise((r) => setTimeout(r, 500)); }
    window.__zzView = setInterval(view, 200);
    const found = {};
    window.__arkDebug.scene.traverse((m) => { const a = m.geometry?.attributes; if (!a) return; if (a.arkFan) found.fan = m; if (a.arkWing) found.wing = m; });
    const hold = (m, n) => { for (const [k, v] of [["count", n], ["visible", true]]) Object.defineProperty(m, k, {get: () => v, set: () => {}, configurable: true}); };
    const M = found.fan.instanceMatrix.array.constructor;
    const set = (mesh, i, e) => { mesh.instanceMatrix.array.set(e, i * 16); mesh.instanceMatrix.needsUpdate = true; };
    // A wheel 2.4 m across standing at the target facing +z; two wings 1 m long beside it, open, at 2 Hz.
    set(found.fan, 0, [1.2, 0, 0, 0, 0, 1.2, 0, 0, 0, 0, 1.2, 0, T.x - 1.4, 2.2, T.z, 1]);
    const fs = found.fan.geometry.attributes.arkFan; fs.setXYZW(0, 1, 0, 0.5, 0); fs.needsUpdate = true;
    for (const [i, side] of [[0, 1], [1, -1]]) set(found.wing, i, [side * 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.38, 0, T.x + 1.6, 2.6, T.z, 1]);
    const ws = found.wing.geometry.attributes.arkWing; ws.setXY(0, 1, 2); ws.setXY(1, 1, 2); ws.needsUpdate = true;
    if (!window.__zzNoFan) hold(found.fan, 1); if (!window.__zzNoWing) hold(found.wing, 2);
    await new Promise((r) => setTimeout(r, 3000));
    return {fan: !!found.fan, wing: !!found.wing};
});
await page.screenshot({path: out});
const ids = Array.from(new Set(errs.join(" ").match(/renderPipeline_[A-Za-z]+_\d+/g) ?? [])).map((x) => Number(x.split("_").pop()));
console.log("invalid", JSON.stringify(await page.evaluate((ids) => { const o = []; window.__arkDebug.scene.traverse((m) => { const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const mt of mats) if (ids.includes(mt.id)) { const c = []; for (let p = m; p && c.length < 4; p = p.parent) c.push(p.name || p.type); o.push({id: mt.id, chain: c.join("<"), key: mt.customProgramCacheKey?.().slice(0, 50), inst: !!m.isInstancedMesh, attrs: Object.keys(m.geometry.attributes).join(",")}); } }); return o; }, ids)), "ids", ids.join(","));
console.log(gpu, JSON.stringify(r), "errors", errs.length, errs.filter((e) => /WGSL|error:|Invalid|pipeline/i.test(e)).slice(0, 3).join("\n----\n"));
await browser.close();
