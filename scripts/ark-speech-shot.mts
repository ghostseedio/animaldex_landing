#!/usr/bin/env -S npx tsx
/**
 * SPEECH-BUBBLES picture check (lane SPEECH-BUBBLES, 2026-12-19): the golden-shot page (`src/ark-scene/golden-entry.ts`,
 * the fixture Ark, no network but the models' bucket), an animal close up, then
 *   1. the chat hidden: its reply over its head, a word lit, the reader's own words rising from the foot;
 *   2. two animals talking: a line over each, in their colours, with their names.
 * Writes PNGs to --out (default .ark-golden/speech). Headless Chromium on the host GPU (`--gpu swiftshader` for CI-like).
 *
 *   npx tsx scripts/ark-speech-shot.mts --out ~/AnimalDex-work/audits/speech-bubbles
 */

import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const arg = (name: string, fallback: string) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "speech")));
const site = path.join(root, ".ark-golden", "speech-site");
mkdirSync(out, {recursive: true});
mkdirSync(site, {recursive: true});

await build({
    entryPoints: [path.join(root, "src/ark-scene/golden-entry.ts")],
    outfile: path.join(site, "golden-scene.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.ARK_GPU": JSON.stringify("webgl")},
    logLevel: "warning"
});
writeFileSync(path.join(site, "golden.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;height:100%;background:#ecdcc4;overflow:hidden;font-family:-apple-system,system-ui,sans-serif}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./golden-scene.js"></script></body></html>`);
const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
        response.writeHead(200, {"Content-Type": "application/json"}).end(JSON.stringify({available: false}));
        return;
    }
    const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "golden.html");
    if (!file.startsWith(folder) || !existsSync(file)) {
        response.writeHead(404).end();
        return;
    }
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

function cachedChromium(): string | undefined {
    const cache = process.platform === "darwin" ? path.join(os.homedir(), "Library", "Caches", "ms-playwright") : path.join(os.homedir(), ".cache", "ms-playwright");
    if (!existsSync(cache)) return undefined;
    for (const name of readdirSync(cache).filter((entry) => /^chromium-\d+$/.test(entry)).sort().reverse()) {
        for (const candidate of [
            path.join(cache, name, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
            path.join(cache, name, "chrome-linux64", "chrome")
        ]) if (existsSync(candidate)) return candidate;
    }
    return undefined;
}

const {chromium} = await import("playwright-core");
const swift = arg("gpu", "metal") === "swiftshader";
const browser = await chromium.launch({
    executablePath: cachedChromium(),
    headless: true,
    args: ["--headless=new", ...(swift ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=angle"] : ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])]), "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--force-color-profile=srgb"]
});
const page = await browser.newPage({viewport: {width: 1280, height: 760}, deviceScaleFactor: 2});
page.on("pageerror", (error) => console.warn("[page]", error.message));
// (tsx names the functions it passes to the page with a helper the page does not have.)
await page.addInitScript("window.__name = (f) => f;");
await page.goto(`${base}/golden.html?quality=high`, {waitUntil: "commit", timeout: 120_000});
await page.waitForFunction(() => Boolean((window as unknown as {__arkGolden?: unknown}).__arkGolden), undefined, {timeout: 180_000});
await page.evaluate(() => (window as unknown as {__arkGolden: {prepare: () => Promise<unknown>}}).__arkGolden.prepare());

type Pick = {a: {id: string; slug: string; name: string}; b: {id: string; slug: string; name: string} | null};
// Two land animals drawn near each other, near the middle of the island view.
const pick: Pick = await page.evaluate(() => {
    const debug = (window as unknown as {__arkDebug: {entries: () => Array<{animal: {id: string; model_slug: string; name: string}; middle: {x: number; y: number; z: number; distanceTo: (v: unknown) => number} | null; drawnHeight: number; place: {water: boolean}; layer?: string}>}}).__arkDebug;
    const drawn = debug.entries().filter((e) => e.middle && !e.place.water && e.drawnHeight > 0.5 && e.drawnHeight < 3);
    let best: {a: typeof drawn[number]; b: typeof drawn[number] | null; score: number} | null = null;
    for (const a of drawn) {
        for (const b of drawn) {
            if (a === b) continue;
            const d = a.middle!.distanceTo(b.middle);
            if (d < 2.5 || d > 9) continue;
            const score = Math.abs(d - 5);
            if (!best || score < best.score) best = {a, b, score};
        }
    }
    const one = (e: typeof drawn[number]) => ({id: e.animal.id, slug: e.animal.model_slug, name: e.animal.name});
    return best ? {a: one(best.a), b: best.b ? one(best.b) : null} : {a: one(drawn[0]), b: null};
});
console.log("picked", pick);
const wait = (ms: number) => page.waitForTimeout(ms);

await page.evaluate((id) => {
    const golden = (window as unknown as {__arkGolden: {handle: {select: (id: string, close: boolean) => void; follow: (id: string) => void}}}).__arkGolden;
    golden.handle.select(id, true);
}, pick.a.id);
await wait(4500);

// 1. The chat hidden: the reply over the animal's head, a word lit; the reader's own words rising from the foot.
await page.evaluate(({id, slug}) => {
    const handle = (window as unknown as {__arkGolden: {handle: Record<string, (...args: unknown[]) => unknown>}}).__arkGolden.handle;
    handle.setBubbles({enabled: true, chat: true});
    handle.said("What do you like to eat best?");
    handle.setTalking({slug, animalId: id, active: true});
    handle.talkText("Oh, I love sweet grass at dawn, when it is still wet with dew. ");
}, pick.a);
await wait(1650);
await page.screenshot({path: path.join(out, "1-chat-hidden-reply.png")});
await wait(1500);
await page.screenshot({path: path.join(out, "1b-chat-hidden-next-piece.png")});

// 2. Two animals talking: a line over each, in their colours.
if (pick.b) {
    await page.evaluate(({a, b}) => {
        const handle = (window as unknown as {__arkGolden: {handle: Record<string, (...args: unknown[]) => unknown>}}).__arkGolden.handle;
        handle.setTalking({slug: a.slug, animalId: a.id, active: false});
        handle.setBubbles({enabled: true, chat: false});
        handle.speechLine({key: "demo", speakerId: a.id, text: "Did you hear that rustle by the river?", colour: 0, label: `Your ${a.name}`, final: true});
    }, {a: pick.a, b: pick.b});
    await wait(1900);
    await page.evaluate(({b}) => {
        const handle = (window as unknown as {__arkGolden: {handle: Record<string, (...args: unknown[]) => unknown>}}).__arkGolden.handle;
        handle.speechLine({key: "demo", speakerId: b.id, text: "Yes! Stay close to me, friend.", colour: 1, label: `A wild ${b.name}`, word: 2});
    }, {b: pick.b});
    await wait(500);
    await page.screenshot({path: path.join(out, "2-two-animals-talking.png")});
}
console.log("wrote", out);
await browser.close();
server.close();
