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

for (const [build, site, extra] of [["webgl", "visual-site", ""], ["webgpu", "visual-site-webgpu", ""]].filter(([b]) => !process.env.ZZ_ONLY || b === process.env.ZZ_ONLY)) {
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
    await page.goto(`http://127.0.0.1:${server.address().port}/golden.html?quality=medium${extra}`, {waitUntil: "commit"});
    await page.waitForFunction(() => window.__arkGolden || window.__arkGoldenError, null, {timeout: 300000, polling: 1000});
    await page.evaluate(() => window.__arkGolden.prepare());
    await page.evaluate(() => window.__arkGolden.shoot("forest_floor", "day"));
    await page.waitForTimeout(6000);
    const at = 4e7;
    await page.evaluate(`(() => { window.__arkClock.freeze(${at}); window.__arkGolden.resetTransients(); return ${STEPPED(at, 60)}; })()`);
    const info = await page.evaluate(() => {
        const s = window.__arkDebug.scene; const lights = []; const mats = {};
        s.traverse((o) => { if (o.isLight) lights.push(`${o.type} i=${o.intensity.toFixed(3)} vis=${o.visible} layers=${o.layers.mask} col=${o.color?.getHexString()}${o.groundColor ? "/" + o.groundColor.getHexString() : ""}`);
            if (o.isMesh && o.visible && o.material && !Array.isArray(o.material)) { const m = o.material; const k = `${m.type}|${m.customProgramCacheKey?.() ?? ""}`; if (!mats[k]) mats[k] = {lights: m.lights, env: !!m.envMap, envI: m.envMapIntensity, color: !!m.colorNode, light: !!m.lightsNode, out: !!m.outputNode, aoN: !!m.aoNode, emis: m.emissive?.getHexString?.()}; } });
        const env = s.environment; return {lights, envType: env ? `${env.constructor.name} ${env.image?.width ?? ""}x${env.image?.height ?? ""} mapping=${env.mapping}` : "none", envI: s.environmentIntensity, mats: Object.entries(mats).slice(0, 40)};
    });
    
    const sharp = (await import("sharp")).default;
    const lum = async (label) => { await page.evaluate(HOLD(at, 3)); const buf = await page.screenshot(); const f = `${out}/${build}-${label}.png`; (await import("node:fs")).writeFileSync(f, buf);
        const {data, info} = await sharp(buf).raw().toBuffer({resolveWithObject: true}); let s = 0, n = 0, r = 0, g = 0, b = 0;
        for (let y = info.height >> 1; y < info.height; y++) for (let x = 0; x < info.width; x++) { const i = (y * info.width + x) * info.channels; s += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
        console.log(build, label.padEnd(22), "lum", (s / n).toFixed(1), "rgb", (r / n).toFixed(1), (g / n).toFixed(1), (b / n).toFixed(1)); };
    await lum("base");
    await page.evaluate(() => { window.__arkDebug.scene.traverse((o) => { if (o.isDirectionalLight && o.shadow) Object.defineProperty(o.shadow, "intensity", {get: () => 0, set: () => {}, configurable: true}); }); });
    await lum("noshadow");
    const solo = await page.evaluate(() => { let t = 0; window.__arkDebug.scene.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return; if (o.geometry?.attributes?.arkLayers) { t++; return; } o.userData.zzVis = o.visible; Object.defineProperty(o, "visible", {get: () => false, set: () => {}, configurable: true}); }); return t; });
    console.log(build, "terrain meshes", solo);
    await lum("noshadow-terrain-only");
    await page.evaluate(() => { const s = window.__arkDebug.scene; s.userData.zzEnvI = s.environmentIntensity; s.environmentIntensity = 0; });
    await lum("terrain-no-env");
    await page.evaluate(() => { const s = window.__arkDebug.scene; s.traverse((o) => { if (o.isHemisphereLight) { o.userData.zzI = o.intensity; o.intensity = 0; } }); });
    await lum("terrain-sun-only");
    await page.evaluate(() => { const s = window.__arkDebug.scene; s.environmentIntensity = s.userData.zzEnvI; s.traverse((o) => { if (o.isHemisphereLight) o.intensity = o.userData.zzI; if (o.isDirectionalLight) { o.userData.zzI = o.intensity; Object.defineProperty(o, "intensity", {get: () => 0, set: () => {}, configurable: true}); } }); });
    await lum("terrain-ambient-only");
    console.log(build, "terrain mat", await page.evaluate(() => { let r = ""; window.__arkDebug.scene.traverse((o) => { if (!r && o.geometry?.attributes?.arkLayers) { const m = o.material; r = JSON.stringify({type: m.type, envI: m.envMapIntensity, rough: m.roughness, metal: m.metalness, ao: !!m.aoMap, aoI: m.aoMapIntensity, light: !!m.lightMap, env: !!m.envMap, emis: m.emissive?.getHexString(), col: m.color?.getHexString(), vc: m.vertexColors, irr: !!m.irradianceNode || undefined, aoNode: !!m.aoNode, envNode: !!m.envNode}); } }); return r; }));
    await page.evaluate(() => { window.__arkDebug.scene.traverse((o) => { if (o.userData.zzVis !== undefined) { delete o.visible; o.visible = o.userData.zzVis; } else if (o.geometry?.attributes?.arkLayers) Object.defineProperty(o, "visible", {get: () => false, set: () => {}, configurable: true}); }); });
    await lum("others-ambient-only");
    console.log(build, "plain", await page.evaluate(() => { let Ctor = null; const want = []; window.__arkDebug.scene.traverse((o) => { if (o.geometry?.attributes?.arkLayers) want.push(o); else if (o.isMesh && !Ctor && /^MeshStandard(Node)?Material$/.test(o.material?.type)) Ctor = o.material.constructor; });
        window.__arkDebug.scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) { if (o.geometry?.attributes?.arkLayers) delete o.visible; else Object.defineProperty(o, "visible", {get: () => false, set: () => {}, configurable: true}); } });
        const plain = new Ctor({color: 0x808080, roughness: 0.94, metalness: 0}); for (const o of want) { o.visible = true; o.material = plain; } return `${Ctor.name} on ${want.length}`; }));
    await lum("plain-ambient-only");
    await page.evaluate(() => { const s = window.__arkDebug.scene; s.environmentIntensity = 0; });
    await lum("plain-hemi-only");
    for (const [env, hemi] of [[1, 0], [0, 1], [0, 0]]) {
        await page.evaluate(([env, hemi]) => { const s = window.__arkDebug.scene; s.environmentIntensity = env ? s.userData.zzEnvI : 0; s.traverse((o) => { if (o.isHemisphereLight) o.intensity = hemi ? o.userData.zzI : 0; }); }, [env, hemi]);
        await lum(`plain-env${env}-hemi${hemi}`); console.log(build, "   ", await page.evaluate(() => { const s = window.__arkDebug.scene; let h = 0; s.traverse((o) => { if (o.isHemisphereLight) h = o.intensity; }); return `envI=${s.environmentIntensity.toFixed(3)} hemi=${h.toFixed(3)}`; }));
    }
    if (process.env.ZZ_LIGHTS) console.log(build, JSON.stringify(info.lights), info.envType, info.envI);
    await context.close(); server.close();
}
await browser.close();
