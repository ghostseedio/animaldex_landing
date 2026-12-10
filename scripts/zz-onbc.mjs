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
console.log(JSON.stringify(await page.evaluate(() => { const o = []; window.__arkDebug.scene.traverse((m) => { const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const mt of mats) { const f = mt.onBeforeCompile; if (!f || f.toString().length < 40 || !mt.isNodeMaterial) continue; if (mt.vertexNode || mt.positionNode) continue; const chain = []; for (let p = m; p && chain.length < 4; p = p.parent) chain.push(p.name || p.type); const g = m.geometry; if (g && !g.boundingSphere) g.computeBoundingSphere?.(); o.push({chain: chain.join("<"), vis: m.visible, count: m.count, mat: mt.type + "/" + (mt.name || ""), vpatch: /begin_vertex|project_vertex|worldpos_vertex/.test(f.toString()), key: mt.customProgramCacheKey?.().slice(0, 40), attrs: Object.keys(g?.attributes ?? {}).join(","), r: g?.boundingSphere?.radius?.toFixed(2)}); } }); const seen = new Set(); return o.filter((x) => { const k = x.chain + x.key + x.attrs; if (seen.has(k)) return false; seen.add(k); return true; }); }), null, 0).replace(/\},\{/g, "}\n{"));
console.log("errors", errs.length, errs.slice(0, 3).join(" | "));
await browser.close();
