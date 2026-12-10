// node scripts/zz-fans.mjs <out>: the opening view at high on WebGPU (dev :3133, live record), a still with and without the beetle wings.
import {chromium} from "playwright-core";
import {mkdirSync} from "node:fs";
const out = process.argv[2] ?? "/tmp/surf-fans"; mkdirSync(out, {recursive: true});
const browser = await chromium.launch({headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const page = await (await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1})).newPage();
await page.addInitScript(() => { window.__arkQuality = "high"; });
const errs = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
await page.goto(`http://[::1]:3133/ark/embed.html?snapshot=/ark/zz-live-voyage.json&hud=0&lang=en&gpu=webgpu`, {waitUntil: "domcontentloaded", timeout: 300000});
await page.waitForFunction(() => Boolean(window.__arkScene), null, {timeout: 900000, polling: 1000});
await page.evaluate(async () => { for (let i = 0; i < 120 && (window.__arkDebug?.animalsXZ?.() ?? []).length < 200; i++) await new Promise((r) => setTimeout(r, 1000)); });
await page.waitForTimeout(20000);
const list = () => page.evaluate(() => { const o = []; window.__arkDebug.scene.traverse((m) => { const a = m.geometry?.attributes; if (a && (a.wingK || a.arkWing)) o.push({type: m.type, vis: m.visible, count: m.count, onBC: !!m.material.onBeforeCompile && m.material.onBeforeCompile.toString().length > 40, node: !!m.material.isNodeMaterial, vnode: !!m.material.positionNode}); }); return o; });
for (let k = 0; k < 6; k++) {
    console.log("wings", JSON.stringify(await list()));
    await page.screenshot({path: `${out}/on-${k}.png`});
    const hid = await page.evaluate(() => { let n = 0; window.__arkDebug.scene.traverse((m) => { const a = m.geometry?.attributes; if (a && (a.wingK || a.arkWing)) { m.userData.zzHide = true; m.onBeforeRender = () => {}; Object.defineProperty(m, "visible", {get: () => false, set: () => {}, configurable: true}); n++; } }); return n; });
    await page.waitForTimeout(300);
    await page.screenshot({path: `${out}/off-${k}.png`});
    await page.evaluate(() => window.__arkDebug.scene.traverse((m) => { if (m.userData.zzHide) { delete m.visible; m.visible = true; m.userData.zzHide = false; } }));
    console.log("shot", k, "hid", hid);
    await page.waitForTimeout(5000);
}
console.log("errors", errs.length, errs.slice(0, 3).join(" | "));
await browser.close();
