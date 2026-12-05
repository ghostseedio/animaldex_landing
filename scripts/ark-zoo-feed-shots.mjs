#!/usr/bin/env node
/**
 * ZOO FEEDING TIME (owner via coordinator 70, 2026-12-05): pictures of a feeding at a big cats' enclosure, a grazers'
 * paddock and the primate house, from the humans harness (`src/ark-scene/humans-entry.ts` with `?kept=1&carers=1&feed=1`,
 * `--world v3` the live world): the keeper walking in to the hatch, a piece of food in the air over the fence, the
 * residents at their food (`islands/town/zoo-feed.ts`).
 *
 *   node scripts/ark-zoo-feed-shots.mjs --out <dir> [--world v3] [--only name,name]
 */
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "zoo-feed-shots")));
mkdirSync(out, {recursive: true});
const site = path.join(root, ".ark-golden", "zoo-feed");
mkdirSync(site, {recursive: true});
await build({entryPoints: [path.join(root, "src/ark-scene/humans-entry.ts")], outfile: path.join(site, "scene.js"), bundle: true, format: "iife", platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"), define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.ARK_GPU": JSON.stringify(arg("gpu", "webgl")), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("")}, logLevel: "warning"});
writeFileSync(path.join(site, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark zoo feeding</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style></head><body><div id="ark"></div><script src="./scene.js"></script></body></html>`);
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "index.html");
    if (!file.startsWith(folder) || !existsSync(file)) return void response.writeHead(404).end();
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
let browser;
try {
    browser = await chromium.launch({channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
} catch {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
}
try {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}});
    page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
    const world = arg("world", "v3");
    await page.goto(`${base}?kept=1&carers=1&feed=1&humans=0&dogs=0&hours=7.5&world=${world}${process.argv.includes("--cats") ? `&cats=${process.argv[process.argv.indexOf("--cats") + 1]}` : ""}`, {timeout: 600000});
    await page.waitForFunction(() => window.__humansReady === true, null, {timeout: 900000});
    // [name, enclosure, visit start (island hours), s into the visit, distance, polar, turn, on]
    const shots = [
        ["cats-keeper-in", "big_cats-1", null, 1.6, 7, 1.15, 0.5, "keeper"],
        ["cats-throw", "big_cats-1", null, 4.4, 10, 1.1, 0.7, "food"],
        ["cats-eating", "big_cats-1", null, 70, 9, 1.0, 0.5, "food"],
        ["cats-lying", "big_cats-1", null, 150, 7, 0.7, 0.3, "food"],
        ["grazers-throw", "savanna_paddocks-1", null, 4.4, 11, 1.1, 0.7, "food"],
        ["grazers-eating", "savanna_paddocks-1", null, 80, 11, 1.0, 0.5, "food"],
        ["primates-eating", "primate_house-1", null, 70, 8, 1.0, 0.5, "food"],
        ["penguins-throw", "penguin_seal_pools-1", null, 4.4, 9, 1.1, 0.6, "food"],
        ["penguins-eating", "penguin_seal_pools-1", null, 40, 8, 1.0, 0.5, "food"],
        ["meerkats-eating", "small_mammals-1", null, 40, 6, 1.0, 0.5, "food"]
    ];
    const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
    const log = [];
    for (const [name, enclosure, visit, s, distance, polar, turn, on] of shots) {
        if (only && !only.includes(name)) continue;
        const state = await page.evaluate(([e, v, t, d, p, u, o]) => window.__humans.feeding(e, v, t, d, p, u, o), [enclosure, visit, s, distance, polar, turn, on]);
        await page.screenshot({path: path.join(out, `${name}.png`)});
        log.push({name, state: JSON.parse(state)});
        console.log(name, state.slice(0, 300));
    }
    writeFileSync(path.join(out, "shots.json"), JSON.stringify({log}, null, 1));
} finally {
    await browser.close();
    server.close();
}
