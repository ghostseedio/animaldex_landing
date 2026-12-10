#!/usr/bin/env -S npx tsx
/**
 * The town island's workbench (docs/ark/town-island.md): builds the town's page (`src/ark-scene/islands/town/entry.ts`),
 * serves it, and drives it in headless Chromium.
 *
 *   npx tsx scripts/ark-town.mts stills  [--out dir] [--quality high] [--size 1280x720] [--only id,id] [--gpu metal|swiftshader]
 *                                        [--device phone] (360×800 at 2×, touch)  [--hours 22.3] (every shot at that hour)
 *   npx tsx scripts/ark-town.mts fly     [--out dir] [--seconds 48] [--fps 24] [--quality high]   frames → mp4 (ffmpeg)
 *   npx tsx scripts/ark-town.mts perf    [--out dir] [--seconds 20]                               per tier and device
 *   npx tsx scripts/ark-town.mts perf    --at <shot> [--seconds 10]                               held at one shot's camera, desktop
 *   npx tsx scripts/ark-town.mts visual  [--update]                                                SwiftShader, compare
 *                                                                                                   with tests/ark-visual/town
 *   npx tsx scripts/ark-town.mts parity  [--webgpu|--webgl2] [--quality high|medium] [--baselines dir] [--out dir] [--only id,id]   WEBGPU parity: the
 *        config's `parity` spots on this machine's GPU, by the WebGL build (written as the baselines) or, `--webgpu`, by
 *        the WebGPU build (the node renderer, the lanes' ports) compared with them (scripts/ark-webgpu-parity.mjs runs both)
 * Run under `nice -n 10` on the shared Mac.
 */

import {execFileSync} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import sharp from "sharp";
import {compareImages, diffPicture, toleranceFor, type VisualTolerance} from "../src/ark-scene/runtime/visual-compare";
import {webgpuThreePlugin} from "./ark-webgpu-three-plugin.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith("--") ? argv[0] : "stills";
const arg = (name: string, fallback: string) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const flag = (name: string) => argv.includes(`--${name}`);
const log = (...parts: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...parts);

// `--webgpu`: the page built for three's node renderer, as the Ark's WebGPU bundle (its `three` shim, the lanes' ports
// registered before the scene's modules run; scripts/build-ark-bundle.mjs, scripts/ark-visual.mts --webgpu).
// (`--webgl2`, parity: that node build on three's WebGL2 backend, `?gpu=webgl2`, where browsers without WebGPU draw.)
const webgl2 = flag("webgl2");
const webgpu = flag("webgpu") || webgl2;
const site = path.join(root, ".ark-golden", webgpu ? "town-site-webgpu" : "town-site");
mkdirSync(site, {recursive: true});
await build({
    ...(webgpu
        ? {stdin: {contents: 'import "@/ark-scene/gpu/webgpu/register";\nimport "@/ark-scene/islands/town/entry";\n', resolveDir: root, sourcefile: "town-webgpu-entry.ts", loader: "ts" as const}, plugins: [webgpuThreePlugin(root)]}
        : {entryPoints: [path.join(root, "src/ark-scene/islands/town/entry.ts")]}),
    outfile: path.join(site, "town.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    // (`gpu/ports.ts` reads ARK_GPU: undefined, the page stopped at "process is not defined" once the ports came in.)
    define: {"process.env.NODE_ENV": JSON.stringify(process.env.ZZ_DEV ? "development" : "production"), "process.env.ARK_GPU": JSON.stringify(webgpu ? "webgpu" : "webgl")},
    logLevel: "warning",
    metafile: true
}).then((result) => {
    const bytes = Object.values(result.metafile!.outputs).reduce((sum, o) => sum + o.bytes, 0);
    log(`town.js ${(bytes / 1024).toFixed(0)} KB`);
});
writeFileSync(path.join(site, "town.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;background:#9fb6cc;overflow:hidden}#ark-town{width:100vw;height:100vh}</style></head><body><div id="ark-town"></div><script src="town.js"></script></body></html>`);

const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    // The sky, the KTX2 transcoder (GA) and the asset library (the town's trees, shrubs and reeds: the GC lane; the cars, `town-v1/vehicles.bin`: the GB lane).
    const fromPublic = url.pathname.startsWith("/ark/graphics/") || url.pathname.startsWith("/ark/basis/") || url.pathname.startsWith("/ark/assets/");
    const folder = fromPublic ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "town.html");
    if (!file.startsWith(folder) || !existsSync(file)) return void response.writeHead(404).end();
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type}).end(readFileSync(file));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${(server.address() as {port: number}).port}`;

/** The Chromium playwright-core pins, on the Mac or on Linux (CI), as `scripts/ark-visual.mts` finds it. */
function cachedChromium(): string | undefined {
    if (process.env.ARK_CHROMIUM) return process.env.ARK_CHROMIUM;
    const cache = process.platform === "darwin" ? path.join(os.homedir(), "Library", "Caches", "ms-playwright") : path.join(os.homedir(), ".cache", "ms-playwright");
    if (!existsSync(cache)) return undefined;
    for (const name of readdirSync(cache).filter((entry) => /^chromium-\d+$/.test(entry)).sort().reverse()) {
        const found = [
            path.join(cache, name, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
            path.join(cache, name, "chrome-linux64", "chrome"),
            path.join(cache, name, "chrome-linux", "chrome")
        ].find((candidate) => existsSync(candidate));
        if (found) return found;
    }
    return undefined;
}
const {chromium} = await import("playwright-core");
const gpu = arg("gpu", command === "visual" ? "swiftshader" : "metal");
if (webgpu && gpu === "swiftshader") throw new Error("--webgpu draws on the host GPU: add --gpu metal");
const gpuArgs = gpu === "swiftshader"
    ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=angle"]
    : ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), ...(webgpu ? ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU"] : [])];
const browser = await chromium.launch({
    executablePath: cachedChromium(),
    headless: true,
    args: ["--headless=new", "--enable-precise-memory-info", ...gpuArgs, "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--font-render-hinting=none", "--force-color-profile=srgb"]
});

type Device = {width: number; height: number; scale: number; mobile: boolean};
async function open(quality: string, device: Device, extra = "") {
    const context = await browser.newContext({viewport: {width: device.width, height: device.height}, deviceScaleFactor: device.scale, isMobile: device.mobile, hasTouch: device.mobile});
    const page = await context.newPage();
    // `--cpu-throttle N`: the page's CPU N times slower (Chrome's own throttle), as on GitHub's small runners: a still
    // must come out the same however fast the machine (housekeeping 51).
    const throttle = Number(arg("cpu-throttle", "0"));
    if (throttle > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", {rate: throttle});
    // SwiftShader on the shared Mac under load: a frame of the town can take minutes.
    page.setDefaultTimeout(900_000);
    page.on("pageerror", (error) => log("page error:", error.message));
    page.on("console", (message) => {
        // (WebGPU: the node renderer's and the device's complaints are warnings: a frame that fails says so only there.)
        if (message.type() === "error" || (webgpu && message.type() === "warning")) log(`console ${message.type()}:`, message.text().slice(0, 400));
    });
    if (process.env.ZZ_INIT) await page.addInitScript({content: process.env.ZZ_INIT});
    await page.goto(`${base}/town.html?quality=${quality}${extra}`, {waitUntil: "domcontentloaded", timeout: 1_800_000});
    await page.waitForFunction(() => window.__arkTown?.ready, null, {timeout: 1_800_000});
    // The paving's and the ground's textures load after the first frame (lane GA); a shot without them is the fallback.
    await page.waitForFunction(() => window.__arkTown?.paved?.(), null, {timeout: 120_000}).catch(() => log("the paving textures did not arrive"));
    // The day sky (HDR) loads after mount: give it a moment.
    await page.waitForTimeout(2500);
    return {context, page};
}

const [width, height] = arg("size", "1280x720").split("x").map(Number);
const quality = arg("quality", "high");

if (command === "stills") {
    const out = path.resolve(arg("out", path.join(root, ".ark-golden", "town", "stills")));
    mkdirSync(out, {recursive: true});
    const phone = arg("device", "desktop") === "phone";
    // `--query homes=all`: extra page parameters (the props lane's gardens).
    const {context, page} = await open(quality, phone ? {width: 360, height: 800, scale: 2, mobile: true} : {width, height, scale: 1, mobile: false}, arg("query", "") ? `&${arg("query", "")}` : "");
    // `--views file.json`: extra shots ([{id, eye, target, hours, day?, fov?}]) added to the page's list, for a lane's
    // before/after frames of its own views (the graphics pass).
    const views = arg("views", "") ? JSON.parse(readFileSync(arg("views", ""), "utf8")) : [];
    if (views.length) await page.evaluate((extra) => window.__arkTown!.shots.push(...extra), views);
    const ids = (await page.evaluate(() => window.__arkTown!.shots.map((s) => s.id))) as string[];
    const only = arg("only", "") ? new Set(arg("only", "").split(",")) : null;
    const hours = arg("hours", "") ? Number(arg("hours", "")) : null;
    for (const id of ids) {
        if (only && !only.has(id)) continue;
        await page.evaluate(async ({shot, hours}) => {
            // (The shot waits for the trees' nearer levels its view asks for: the town reads them as the camera comes near.)
            await window.__arkTown!.shot(shot);
            const s = window.__arkTown!.shots.find((x) => x.id === shot)!;
            if (hours !== null) {
                window.__arkTown!.view(s.eye, s.target, hours, s.day, s.fov);
                await window.__arkTown!.settle();
            }
            // (Three frames, as before: the first re-sorts the trees for the levels just read.)
            window.__arkTown!.render(3);
            // (The parked cars change level at most every 200 ms of a moving camera (`vehicles.ts`): a shot after a jump
            // waits that out, so the cars near it are drawn at their near level, as a viewer who stops sees them.)
            await new Promise((resolve) => setTimeout(resolve, 260));
            window.__arkTown!.render(2);
        }, {shot: id, hours});
        const png = await page.screenshot({type: "png"});
        await sharp(png).jpeg({quality: 88}).toFile(path.join(out, `${id}.jpg`));
        log("still", id);
    }
    const stats = await page.evaluate(() => window.__arkTown!.stats());
    writeFileSync(path.join(out, "stats.json"), JSON.stringify(stats, null, 2));
    log(JSON.stringify(stats));
    await context.close();
}

if (command === "fly") {
    const out = path.resolve(arg("out", path.join(root, ".ark-golden", "town", "fly")));
    const frames = path.join(out, "frames");
    rmSync(frames, {recursive: true, force: true});
    mkdirSync(frames, {recursive: true});
    const seconds = Number(arg("seconds", "48"));
    const fps = Number(arg("fps", "24"));
    const {context, page} = await open(quality, {width, height, scale: 1, mobile: false});
    const total = Math.round(seconds * fps);
    for (let i = 0; i < total; i++) {
        await page.evaluate(({t, time}) => {
            const pose = window.__arkTown!.flyPose(t);
            (window as unknown as {__townTime?: number}).__townTime = time;
            window.__arkTown!.view(pose.eye, pose.target, pose.hours);
        }, {t: i / total, time: i / fps});
        const png = await page.screenshot({type: "jpeg", quality: 90});
        writeFileSync(path.join(frames, `${String(i).padStart(5, "0")}.jpg`), png);
        if (i % 60 === 0) log(`frame ${i}/${total}`);
    }
    await context.close();
    const video = path.join(out, `town-flythrough-${quality}.mp4`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(frames, "%05d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", video]);
    log("video", video);
}

if (command === "perf") {
    const out = path.resolve(arg("out", path.join(root, ".ark-golden", "town", "perf")));
    mkdirSync(out, {recursive: true});
    const seconds = Number(arg("seconds", "20"));
    const at = arg("at", "");
    const runs = at ? [{device: "desktop", quality: "high"}, {device: "desktop", quality: "medium"}] : [
        {device: "desktop", quality: "high"},
        {device: "desktop", quality: "medium"},
        {device: "desktop", quality: "low"},
        {device: "phone", quality: "medium"},
        {device: "phone", quality: "low"}
    ];
    const results: unknown[] = [];
    for (const run of runs) {
        const phone = run.device === "phone";
        const t0 = Date.now();
        const {context, page} = await open(run.quality, phone ? {width: 360, height: 800, scale: 2, mobile: true} : {width: 1280, height: 720, scale: 1, mobile: false});
        if (phone) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", {rate: 4});
        const mountMs = await page.evaluate(() => window.__arkTown!.mountMs);
        if (at) await page.evaluate((id) => window.__arkTown!.shot(id), at);
        const perf = await page.evaluate(([s, id]) => window.__arkTown!.perf(s as number, (id as string) || undefined), [seconds, at] as const);
        const stats = await page.evaluate(() => window.__arkTown!.stats());
        const result = {...run, mountMs: Math.round(mountMs), openMs: Date.now() - t0, perf, stats};
        results.push(result);
        log(JSON.stringify(result));
        await context.close();
    }
    writeFileSync(path.join(out, "perf.json"), JSON.stringify({gpu, machineLoad: os.loadavg(), results}, null, 2));
}

if (command === "visual" || command === "parity") {
    // visual: a small set at the CI's size on SwiftShader, compared with tests/ark-visual/town/<id>.webp.
    // parity (WEBGPU, 2026-12-05): the config's `parity` spots on this machine's GPU, the WebGL build's pictures the
    // baselines (written, in `--baselines`), the WebGPU build's compared with them.
    const parity = command === "parity";
    const tests = path.join(root, "tests", "ark-visual", "town");
    type ShotSet = {shots: string[]; width: number; height: number; quality: string; tolerance?: Partial<VisualTolerance>};
    const config = JSON.parse(readFileSync(path.join(tests, "config.json"), "utf8")) as ShotSet & {parity: ShotSet};
    const set = parity ? config.parity : config;
    const dir = parity ? path.resolve(arg("baselines", path.join(root, ".ark-golden", "town", "parity", "webgl", "baselines"))) : tests;
    mkdirSync(dir, {recursive: true});
    const out = path.resolve(arg("out", parity ? path.join(root, ".ark-golden", "town", "parity", webgpu ? "webgpu" : "webgl") : path.join(root, ".ark-golden", "town", "visual")));
    mkdirSync(path.join(out, "actual"), {recursive: true});
    mkdirSync(path.join(out, "diff"), {recursive: true});
    // (Parity: the WebGL run is the baselines' own.)
    const update = flag("update") || (parity && !webgpu);
    const only = arg("only", "") ? new Set(arg("only", "").split(",")) : null;
    // (`--quality`: the spots on another tier than the config's, as the golden set's two.)
    if (parity && arg("quality", "")) set.quality = arg("quality", "");
    const {context, page} = await open(set.quality, {width: set.width, height: set.height, scale: 1, mobile: false}, `&sky=0${webgl2 ? "&gpu=webgl2" : ""}`);
    let failed = 0;
    const unportedBy = new Map<string, string[]>();
    const report: string[] = [
        ...(parity ? [`Town WebGPU parity: ${webgpu ? "the WebGPU build (three's node renderer, the lanes' ports)" : "the WebGL build (the baselines)"} on ${gpu}, ${set.width}×${set.height} ${set.quality}, compared with ${dir}. Diff pictures (changed pixels magenta) in \`diff/\`.`, ""] : []),
        "| shot | result | changed | mean | block |",
        "|---|---|---|---|---|"
    ];
    for (const id of set.shots) {
        if (only && !only.has(id)) continue;
        const started = Date.now();
        await page.evaluate(async (shot) => {
            await window.__arkTown!.shot(shot, 20406);
            window.__arkTown!.render(3);
        }, id);
        const png = await page.screenshot({type: "png"});
        if (process.env.ZZ_EVAL) console.log(id, "ZZ eval", JSON.stringify(await page.evaluate(process.env.ZZ_EVAL)));
        if (process.env.ZZ_STEPS) {
            for (const [name, expr] of JSON.parse(process.env.ZZ_STEPS) as Array<[string, string]>) {
                console.log(id, "ZZ step", name, JSON.stringify(await page.evaluate(expr)));
                await page.waitForTimeout(1500);
                writeFileSync(path.join(process.env.ZZ_STEP_DIR ?? "/tmp", `${id}-${name}.png`), await page.screenshot({type: "png"}));
            }
        }
        const file = path.join(dir, `${id}.webp`);
        await sharp(png).webp({nearLossless: true, quality: 60, effort: 5}).toFile(path.join(out, "actual", `${id}.webp`));
        // `--eval <js>`: a probe's expression, evaluated in the page after each spot and logged (`window.__arkTownRoot`: the town).
        if (arg("eval", "")) log(id, "eval", JSON.stringify(await page.evaluate(arg("eval", ""))).slice(0, 4000));
        if (parity) {
            // (WebGPU: the ShaderMaterials the node renderer left out of this picture, by name: `gpu/webgpu/core.ts`.)
            const unported = webgpu ? await page.evaluate(() => (window as unknown as {__arkGpuUnported?: () => string[]}).__arkGpuUnported?.() ?? []) : [];
            log(id, `drawn in ${((Date.now() - started) / 1000).toFixed(1)} s`, unported.length ? `unported: ${unported.join(", ")}` : "");
            if (unported.length) unportedBy.set(id, unported);
        }
        if (update || !existsSync(file)) {
            await sharp(png).webp({nearLossless: true, quality: 60, effort: 5}).toFile(file);
            report.push(`| ${id} | ${existsSync(file) && !flag("update") ? "new" : "accepted"} | | | |`);
            continue;
        }
        const raw = async (input: Buffer | string) => {
            const {data, info} = await sharp(input).ensureAlpha().raw().toBuffer({resolveWithObject: true});
            return {data, width: info.width, height: info.height};
        };
        const a = await raw(png);
        const b = await raw(file);
        const tolerance = toleranceFor(id, {tolerance: set.tolerance});
        const mask = new Uint8Array(a.width * a.height);
        const diff = compareImages(a.data, b.data, a.width, a.height, tolerance, mask);
        if (!diff.pass) {
            failed++;
            const picture = diffPicture(a.data, mask, a.width, a.height);
            await sharp(Buffer.from(picture), {raw: {width: a.width, height: a.height, channels: 4}}).png().toFile(path.join(out, "diff", `${id}.png`));
        }
        report.push(`| ${id} | ${diff.pass ? "pass" : "FAIL"} | ${(diff.changed * 100).toFixed(2)}% | ${diff.mean.toFixed(2)} | ${(diff.block * 100).toFixed(1)}% |`);
        log(id, diff.pass ? "pass" : "FAIL", JSON.stringify(diff));
    }
    if (unportedBy.size) report.push("", "Left out by the node renderer (unported ShaderMaterials, by name or uuid):", ...[...unportedBy].map(([id, names]) => `- ${id}: ${names.join(", ")}`));
    writeFileSync(path.join(out, "report.md"), report.join("\n") + "\n");
    await context.close();
    await browser.close();
    server.close();
    process.exit(failed ? 1 : 0);
}

await browser.close();
server.close();
