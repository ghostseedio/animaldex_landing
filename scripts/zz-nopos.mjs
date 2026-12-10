// node shoot.mjs <out> <place:time>...: each golden shot by the WebGL build and the WebGPU build (sites the parity run
// built), with its animals and without, at the same frozen instant; the animals' pixels = what hiding them changes on
// WebGL. Writes <out>/<build>-<place>-<time>-{on,off}.png.
import {createServer} from "node:http";
import {readFileSync, existsSync, mkdirSync} from "node:fs";
import path from "node:path";
const root = process.cwd();
const out = process.argv[2] ?? "/tmp/surf-floor"; mkdirSync(out, {recursive: true});
const CLOCK = `(() => { const real = performance.now.bind(performance); const epoch = Date.UTC(2026, 5, 21, 9, 0, 0); let frozen = null; let offset = 0; const now = () => (frozen === null ? real() + offset : frozen); performance.now = now; Date.now = () => Math.round(epoch + now()); window.__arkClock = { freeze: (ms) => { frozen = ms; }, run: () => { if (frozen === null) return; offset = frozen - real(); frozen = null; } }; })();`;
const STEPPED = (from, n) => `new Promise((resolve) => { let k = 0; const step = () => { if (++k > ${n}) return resolve(true); window.__arkClock.freeze(${from} + k * 1000 / 60); requestAnimationFrame(step); }; requestAnimationFrame(step); })`;
const HOLD = (at, n) => `new Promise((resolve) => { let k = 0; const step = () => { if (++k > ${n}) return resolve(true); window.__arkClock.freeze(${at}); requestAnimationFrame(step); }; requestAnimationFrame(step); })`;
// (By its layers: the scene sets an animal mesh's own visible each frame. Its shadow twins are its children.)
const animals = (show) => `(() => { let n = 0; window.__arkDebug.scene.traverse((o) => { if (o.material && o.material.userData && o.material.userData.arkUniforms) { o.traverse((c) => { if (${show}) { if (c.userData.arkMask !== undefined) c.layers.mask = c.userData.arkMask; } else { c.userData.arkMask = c.layers.mask; c.layers.mask = 0; } }); n++; } }); return n; })()`;
const {chromium} = await import(`${root}/node_modules/playwright-core/index.mjs`);
const browser = await chromium.launch({headless: true, args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU"]});

for (const [build, site, extra] of [["webgpu", "visual-site-webgpu", ""]].filter(([b]) => !process.env.ZZ_ONLY || b === process.env.ZZ_ONLY)) {
    const folder = path.join(root, ".ark-golden", site);
    const server = createServer((req, res) => {
        const url = new URL(req.url ?? "/", "http://x");
        const base = url.pathname.startsWith("/ark/") ? path.join(root, "public") : folder;
        const file = path.join(base, path.normalize(url.pathname).replace(/^\/+/, "") || "golden.html");
        if (!file.startsWith(base) || !existsSync(file)) return res.writeHead(404).end();
        const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".json") ? "application/json" : file.endsWith(".webp") ? "image/webp" : "application/octet-stream";
        res.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const context = await browser.newContext({viewport: {width: 800, height: 500}, deviceScaleFactor: 1});
    await context.addInitScript(CLOCK);
    const page = await context.newPage();
    page.on("pageerror", (e) => console.log(build, "pageerror", String(e).slice(0, 200)));
    await page.goto(`http://127.0.0.1:${server.address().port}/golden.html?quality=high${extra}`, {waitUntil: "commit"});
    await page.waitForFunction(() => window.__arkGolden || window.__arkGoldenError, null, {timeout: 300000, polling: 1000});
    await page.evaluate(() => window.__arkGolden.prepare());
    await page.evaluate(() => window.__arkGolden.shoot("coast_rocks", "day"));
    await page.waitForTimeout(6000);
    const at = 4e7;
    await page.evaluate(`(() => { window.__arkClock.freeze(${at}); window.__arkGolden.resetTransients(); return ${STEPPED(at, 60)}; })()`);
    console.log(JSON.stringify(await page.evaluate(() => { const out = []; window.__arkDebug.scene.traverse((o) => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; const a = o.geometry?.attributes ?? {}; const miss = ["position", "normal", "uv"].filter((k) => !a[k]); if (!miss.length) return; let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false; const chain = []; for (let p = o; p && chain.length < 5; p = p.parent) chain.push(p.name || p.type); const m = Array.isArray(o.material) ? o.material[0] : o.material; out.push({miss, vis, chain: chain.join("<"), type: o.type, mat: `${m?.type}/${m?.name}`, attrs: Object.keys(a).join(","), count: o.count, draw: o.geometry.drawRange?.count, idx: o.geometry.index?.count ?? null, inst: o.geometry.instanceCount, vnode: !!m?.vertexNode, pnode: !!m?.positionNode, wf: m?.wireframe}); }); return out; }), null, 1));
    await context.close(); server.close();
}
await browser.close();
