#!/usr/bin/env node
/**
 * The world's builds as data (src/ark-scene/runtime/world-data.ts, PERF 12-05): asks the built places worker
 * (public/ark/ark-prebuild-places-worker.js, this build's) to work out the world-only builds in headless Chromium, the
 * engine the phones run, and writes each world's file beside the scripts: public/ark/ark-world-<world>-<mode>-<math>.json.
 * Run after scripts/build-ark-bundle.mjs (the version is public/ark/ark-version.txt). A page uses a file only when its
 * code version, world and engine math are the file's; anything else builds as before, so a missing or failed file costs
 * only time.
 *
 * Each file's name ends in the engine's math fingerprint (`arkMathFingerprint`), which a page asks for by its own.
 *
 *   node scripts/ark-world-data.mjs                 # the live world: v3, town v3, islands mode
 *   ARK_CHROMIUM=/path/to/chrome node scripts/ark-world-data.mjs
 *
 * Chromium: ARK_CHROMIUM, else playwright-core's own (`npx playwright-core install chromium`).
 */

import {createServer} from "node:http";
import {readFile, writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arkDir = path.join(root, "public", "ark");
/** The worlds the pages run: the shared Ark's (world v3 and its v3 town, two islands: the wild one without its hamlet). */
const WORLDS = [{world: "v3", town: "v3", noHamlet: true, file: "ark-world-v3-islands"}];

const version = (await readFile(path.join(arkDir, "ark-version.txt"), "utf8")).trim();
if (!/^[0-9a-f]{6,64}$/.test(version)) throw new Error(`ark-world-data: no code version in public/ark/ark-version.txt (${JSON.stringify(version)})`);

// The built scripts, served as the site serves them (a worker needs an http origin).
const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/") {
        response.writeHead(200, {"content-type": "text/html"});
        response.end("<!doctype html><title>ark world data</title>");
        return;
    }
    const file = path.join(arkDir, path.normalize(url.pathname.replace(/^\/ark\//, "")).replace(/^(\.\.[/\\])+/, ""));
    try {
        const body = await readFile(file);
        response.writeHead(200, {"content-type": file.endsWith(".js") ? "text/javascript" : "application/octet-stream"});
        response.end(body);
    } catch {
        response.writeHead(404);
        response.end();
    }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({headless: true, ...(process.env.ARK_CHROMIUM ? {executablePath: process.env.ARK_CHROMIUM} : {})});
try {
    const page = await browser.newPage();
    await page.goto(`${origin}/`);
    for (const world of WORLDS) {
        const started = Date.now();
        const answer = await page.evaluate(
            ({version, world}) =>
                new Promise((resolve, reject) => {
                    const worker = new Worker(`/ark/ark-prebuild-places-worker.js?v=${version}&world=${world.world}&town=${world.town}`);
                    worker.onmessage = (event) => {
                        worker.terminate();
                        resolve(event.data);
                    };
                    worker.onerror = (event) => {
                        worker.terminate();
                        reject(new Error(event.message || "worker error"));
                    };
                    worker.postMessage({produceWorldData: version, noHamlet: world.noHamlet, animals: []});
                }),
            {version, world}
        );
        if (!answer || typeof answer.worldData !== "string") throw new Error(`ark-world-data: no data for ${world.file}`);
        const head = JSON.parse(answer.worldData);
        if (!/^[0-9a-f]{14}$/.test(head.math)) throw new Error(`ark-world-data: no math fingerprint in ${world.file}`);
        const name = `${world.file}-${head.math}.json`;
        await writeFile(path.join(arkDir, name), answer.worldData);
        console.log(`ark-world-data: ${name} ${(answer.worldData.length / 1048576).toFixed(2)} MB, ${Object.keys(head.products).join(", ")}; math ${head.math}, world ${head.world}, version ${head.version}; ${answer.ms} ms in the worker, ${Date.now() - started} ms in all (${browser.version()})`);
    }
} finally {
    await browser.close();
    server.close();
}
