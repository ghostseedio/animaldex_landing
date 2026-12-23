/**
 * The death films' stage (lane DEATH-FILM): the replay harness's page (`src/ark-scene/replay/harness-entry.ts`) with only
 * the event's own cast aboard, on the live wild island (and the town, when the event is there), so it opens in seconds.
 * The scene's own live layers act the record's event at its own time, light and weather; `film.mjs` holds the camera.
 * Development only: nothing here deploys, and the live Ark is only read.
 */
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".glb": "model/gltf-binary"};

export async function openDeathStage({width = 1080, height = 1920, log = () => {}} = {}) {
    if (!existsSync(path.join(root, "public/ark/ark-town-worker.js"))) throw new Error("public/ark has no workers: run `node scripts/build-ark-bundle.mjs` first");
    const site = path.join(root, ".ark-golden", `death-film-${process.pid}`);
    mkdirSync(site, {recursive: true});
    await build({
        entryPoints: [path.join(root, "src/ark-scene/replay/harness-entry.ts")], outfile: path.join(site, "replay-scene.js"), bundle: true, format: "iife",
        platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"),
        define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("death-film"), "process.env.ARK_GPU": JSON.stringify("webgl")},
        banner: {js: "var process = globalThis.process || {env: {}};"}, loader: {".json": "json"}, logLevel: "warning"
    });
    // (No blood in an app film: the scene's blood switch is left off, and said here so nobody turns it on by accident.)
    writeFileSync(path.join(site, "replay.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark death film</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script>window.__ARK_WORLD__="v3";globalThis.__arkGoldenCamera={free:true,maxPolar:1.85}</script><script src="./replay-scene.js"></script></body></html>`);
    let data = {voyage: null, events: null};
    const server = createServer((request, response) => {
        const url = new URL(request.url, "http://localhost");
        if (url.pathname === "/data/voyage.json" || url.pathname === "/data/events.json") return void response.writeHead(200, {"Content-Type": "application/json", "Cache-Control": "no-store"}).end(JSON.stringify(url.pathname.includes("voyage") ? data.voyage : data.events));
        const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : site;
        const file = path.join(folder, path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, ""));
        if (!file.startsWith(folder) || !existsSync(file)) return void response.writeHead(404).end();
        response.writeHead(200, {"Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store"}).end(readFileSync(file));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
    const args = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"];
    let browser;
    try {
        browser = await chromium.launch({channel: "chrome", headless: true, args});
    } catch {
        const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
        const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
        browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args});
    }
    const page = await (await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1})).newPage();
    page.on("pageerror", (e) => log("page error:", e.message.slice(0, 300)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) log("page:", m.text().slice(0, 300)); });
    return {
        page,
        /** A freshly loaded page with this cast and these rows (each pass on its own page: a second pass inherits the first's places). */
        load: async (next, size = {width, height}) => {
            data = next;
            await page.setViewportSize(size);
            await page.goto(`http://127.0.0.1:${server.address().port}/replay.html?quality=high`, {waitUntil: "domcontentloaded", timeout: 180_000});
            await page.waitForFunction(() => window.__replay?.ready || window.__replayError, null, {timeout: 300_000, polling: 200});
            const bad = await page.evaluate(() => window.__replayError ?? null);
            if (bad) throw new Error(bad.split("\n")[0]);
        },
        close: async () => {
            await browser.close().catch(() => undefined);
            server.close();
            rmSync(site, {recursive: true, force: true});
        }
    };
}
