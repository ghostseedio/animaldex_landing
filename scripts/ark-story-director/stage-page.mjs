/**
 * STAGED-SCENES: the story films' stage page (development only). Builds the talking tales' stage
 * (`src/ark-scene/tales-entry.ts`: a cast-only scene in a real habitat on a controlled clock) into `.ark-golden/stage/`,
 * serves it with the scene's art and opens it in Chrome. Nothing here deploys; the live Ark is never touched.
 *
 *   const {page, close} = await openStage(stage, {quality: "high"});
 */
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * The world the stage is built on (owner's real-data rule: the live /ark's world). v3, the wild island the live /ark and
 * the picture checks show, is the default; `ARK_STAGE_WORLD=v1` (or `world: "v1"`) films the retired compact island, for a
 * before/after or an older film's re-cut. The entry imports `golden-world-pick` first, so the world is set before any of
 * the scene's modules sample it, and the page asks for it with `?world=`.
 */
export const STAGE_WORLD_DEFAULT = "v3";
export function stageWorld(asked = process.env.ARK_STAGE_WORLD) {
    return asked === "v1" || asked === "v2" || asked === "v3" ? asked : STAGE_WORLD_DEFAULT;
}

export async function openStage(stage, {quality = "high", width = 1080, height = 1920, log = () => {}, world = stageWorld()} = {}) {
    // (LONGFORM-1: each render its own page folder: two renders at once both wrote stage.json here, and the second's page
    // loaded the first's cast (a heron filmed as an otter pup))
    const site = path.join(root, ".ark-golden", `stage-${process.pid}`);
    mkdirSync(site, {recursive: true});
    if (!existsSync(path.join(root, "public", "ark", "ark-town-worker.js"))) throw new Error("public/ark has no workers: run `node scripts/build-ark-bundle.mjs` first");
    // (the stage's entry: the world picked first, then the tales stage)
    const entry = path.join(site, "stage-entry.ts");
    writeFileSync(entry, `import ${JSON.stringify(path.join(root, "src/ark-scene/golden-world-pick"))};\nimport ${JSON.stringify(path.join(root, "src/ark-scene/tales-entry"))};\n`);
    await build({
        entryPoints: [entry],
        outfile: path.join(site, "tales-scene.js"),
        bundle: true,
        format: "iife",
        platform: "browser",
        target: ["es2020"],
        minify: true,
        tsconfig: path.join(root, "tsconfig.json"),
        define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("stage"), "process.env.ARK_GPU": JSON.stringify("webgl")},
        banner: {js: "var process = globalThis.process || {env: {}};"},
        jsx: "automatic",
        loader: {".json": "json"},
        logLevel: "warning"
    });
    writeFileSync(path.join(site, "tales.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark story stage</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./tales-scene.js"></script></body></html>`);
    writeFileSync(path.join(site, "stage.json"), JSON.stringify(stage));
    const TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".glb": "model/gltf-binary"};
    const server = createServer((request, response) => {
        const url = new URL(request.url, "http://localhost");
        const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : site;
        const file = path.join(folder, path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, "") || "tales.html");
        if (!file.startsWith(folder) || !existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
        response.writeHead(200, {"Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store"}).end(readFileSync(file));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}/tales.html?q=${quality}&world=${world}`;
    log(`stage world ${world}`);
    const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
    const args = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"];
    let browser;
    // (CLOUD-RENDER: off the Mac (the cloud render image, Linux with an NVIDIA L4) or with ARK_GL set, the shared launcher
    // (`scripts/ark-render/browser.mjs`: ARK_GL=egl draws on the L4); on the Mac with no ARK_GL, exactly the old launch)
    if (process.platform !== "darwin" || process.env.ARK_GL) {
        const {launchArkBrowser, watchFailedRequests} = await import("../ark-render/browser.mjs");
        browser = await launchArkBrowser(chromium);
        log(`browser: ARK_GL=${process.env.ARK_GL || "default"}`);
        const page0 = await (await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1})).newPage();
        watchFailedRequests(page0, log);
        // (which GPU draws: "NVIDIA L4" on the cloud's L4; SwiftShader would be the CPU)
        log(`gpu: ${await page0.evaluate(() => {
            const gl = document.createElement("canvas").getContext("webgl2");
            const d = gl?.getExtension("WEBGL_debug_renderer_info");
            return gl ? (d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : "no webgl2";
        })}`);
        return finishOpen(page0, browser, url, server, site, log);
    }
    try {
        browser = await chromium.launch({channel: "chrome", headless: true, args});
    } catch {
        const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
        const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
        browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args});
    }
    const page = await (await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1})).newPage();
    return finishOpen(page, browser, url, server, site, log);
}

async function finishOpen(page, browser, url, server, site, log) {
    page.on("console", (m) => {
        const t = m.text();
        if (/\[tales\]|rror/.test(t) && !/favicon|404/.test(t)) log("page:", t.slice(0, 300));
    });
    page.on("pageerror", (e) => log("page error:", e.message.slice(0, 300)));
    await page.goto(url);
    await page.waitForFunction(() => window.__talesReady || window.__talesError, null, {timeout: 300_000});
    const err = await page.evaluate(() => window.__talesError ?? null);
    if (err) throw new Error(err);
    return {page, close: async () => {
        await browser.close().catch(() => undefined);
        server.close();
        rmSync(site, {recursive: true, force: true});
    }};
}
