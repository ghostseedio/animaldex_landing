#!/usr/bin/env -S npx tsx
/**
 * The Ark's visual-regression check (docs/ark/visual-ci.md).
 *
 *   npx tsx scripts/ark-visual.mts                 render the set in tests/ark-visual/config.json, compare with the
 *                                                  baselines, write .ark-golden/visual/ (report.md, report.json,
 *                                                  actual/*.webp, diff/*.png); exit 1 on any failure
 *   npx tsx scripts/ark-visual.mts --update        render and write the results as the new baselines (accept)
 *   npx tsx scripts/ark-visual.mts accept --from <dir> [--only id,id]
 *                                                  accept a run's pictures (a CI artifact's actual/) as baselines
 *   npx tsx scripts/ark-visual.mts hooks           run the other lanes' checks in tests/ark-visual/hooks.json
 *   options: --only id,id  --devices desktop,phone  --tier high|medium|low  --gpu swiftshader|metal  --out <dir>  --headed  --slow-rigs <ms>  --wait-before-freeze <ms>
 *            --baselines <dir>  compare with (or, with --update, write) the pictures in this folder instead of the committed ones
 *            --webgpu   the page built for three's node renderer, as `?gpu=webgpu` draws it (the WebGPU bundle's `three` shim,
 *                       its ports registered first; Chromium's WebGPU on the host GPU: with --gpu metal). WebGPU parity
 *                       (scripts/ark-webgpu-parity.mjs): the WebGL pictures as baselines, the WebGPU ones compared with them.
 *            --webgl2   that node build on three's WebGL2 backend (`?gpu=webgl2`: browsers without WebGPU)
 *
 * The page is the golden-shot page (`src/ark-scene/golden-entry.ts`, the same shots and framing as
 * scripts/ark-golden-shots.mjs), with two things added before it runs: WebGL on SwiftShader (the same software
 * renderer on a Mac and on the CI's Linux, so a baseline taken on one holds on the other), and a clock that the
 * harness freezes at a fixed time for each shot, so the water, grass, clouds, light and the animals' schedules are
 * the same on every run. Before the clock freezes, every animal the view draws on its rig has its rig in and drawn
 * (`settleRigs`: the scene's `loading()` does not count rigs, so a slow bucket could give a picture with some animals on
 * their standing model), and the scene's `resetTransients` drops what the real-clock frames carried over (the gait among
 * it). What still moves between runs is inside the tolerances.
 *   --cpu-throttle <n>   the page's CPU n times slower (CDP), as the CI's runners are: for what only shows there
 *   --slow-rigs <ms>   hold every rig file's download this long (a slow bucket, locally: the pictures must not change)
 *   --wait-before-freeze <ms>   let the page run this long on the real clock before each shot's clock freezes (a slower or
 *                      faster runner reaches the freeze with the animals elsewhere: the pictures must not change)
 */

import {execSync, spawnSync} from "node:child_process";
import {createServer} from "node:http";
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import sharp from "sharp";
import {webgpuThreePlugin} from "./ark-webgpu-three-plugin.mjs";
import {compareImages, diffPicture, toleranceFor, type VisualDiff, type VisualTolerance} from "../src/ark-scene/runtime/visual-compare";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const arg = (name: string, fallback: string) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const flag = (name: string) => argv.includes(`--${name}`);
const command = argv[0] && !argv[0].startsWith("--") ? argv[0] : "check";

type Device = {width: number; height: number; deviceScaleFactor: number; mobile: boolean; quality: "high" | "medium" | "low"};
type Shot = {device: string; place: string; time: "day" | "dusk" | "night"};
type Config = {devices: Record<string, Device>; shots: Shot[]; tolerance?: Partial<VisualTolerance>; overrides?: Record<string, Partial<VisualTolerance>>; holds?: Record<string, string>};
type Hook = {name: string; lane?: string; requires: string[]; command: string; artifacts?: string; enabled?: boolean; ci?: boolean; ciNote?: string};

const visualDir = path.join(root, "tests", "ark-visual");
const baselines = path.resolve(arg("baselines", path.join(visualDir, "baselines")));
// (`--webgl2`: the same node build on three's WebGL2 backend, where browsers without WebGPU draw.)
const webgl2 = flag("webgl2");
const webgpu = flag("webgpu") || webgl2;
const config = JSON.parse(readFileSync(path.join(visualDir, "config.json"), "utf8")) as Config;
// (`--tier high|medium|low`: every device on that tier instead of its own: the WebGPU flip's check of the whole set at
// both desktop tiers. Its pictures are compared only with baselines drawn on the same tier.)
const tierOverride = arg("tier", "");
if (tierOverride) for (const device of Object.values(config.devices)) device.quality = tierOverride as Device["quality"];
/** The golden page's world for every shot (`--world v3` to render the live one; the baselines are v1: see the goto below). */
const VISUAL_WORLD = arg("world", "v1");
const idOf = (shot: Shot) => `${shot.device}-${shot.place}-${shot.time}`;
const only = arg("only", "") ? new Set(arg("only", "").split(",")) : null;
const log = (...parts: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...parts);

/** A baseline: near-lossless WebP (small in git, every pixel within a few levels of the render). */
async function writeBaseline(png: Buffer, file: string) {
    await sharp(png).webp({nearLossless: true, quality: 60, effort: 5}).toFile(file);
}

async function raw(file: Buffer | string): Promise<{data: Buffer; width: number; height: number}> {
    const {data, info} = await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    return {data, width: info.width, height: info.height};
}

// MARK: accept and hooks

if (command === "accept") {
    const from = path.resolve(arg("from", path.join(root, ".ark-golden", "visual")));
    const folder = existsSync(path.join(from, "actual")) ? path.join(from, "actual") : from;
    // (Baselines are CI's own render. A Mac's SwiftShader draws some things differently from the Linux runner's: the field
    // tiles' colours, whole tiles flipping. The 12-04 goldens re-accepted from a Mac render (f65e1a58e) failed CI by
    // 0.9-4 % the same night, the Mac's own render matching them. `--local-ok` for the rare shot known to be the same.)
    const reportFile = path.join(from, "report.json");
    const drawn = existsSync(reportFile) ? (JSON.parse(readFileSync(reportFile, "utf8")) as {ci?: boolean; platform?: string}) : null;
    if (!flag("local-ok") && (!drawn || drawn.ci !== true)) {
        console.error(`Refusing to accept ${drawn ? `a render made off CI (${drawn.platform ?? "?"})` : "pictures with no report.json beside them (unknown where they were drawn)"}: baselines come from the CI run's own artifact (docs/ark/visual-ci.md). Add --local-ok to accept them anyway.`);
        process.exit(2);
    }
    mkdirSync(baselines, {recursive: true});
    let accepted = 0;
    for (const name of readdirSync(folder).filter((entry) => entry.endsWith(".webp"))) {
        const id = name.replace(/\.webp$/, "");
        if (only && !only.has(id)) continue;
        if (!config.shots.some((shot) => idOf(shot) === id)) continue;
        copyFileSync(path.join(folder, name), path.join(baselines, name));
        accepted++;
        log("accepted", id);
    }
    log(`${accepted} baselines accepted from ${folder}; commit tests/ark-visual/baselines.`);
    process.exit(accepted ? 0 : 1);
}

if (command === "hooks") {
    const {hooks} = JSON.parse(readFileSync(path.join(visualDir, "hooks.json"), "utf8")) as {hooks: Hook[]};
    let failed = 0;
    for (const hook of hooks) {
        const missing = hook.requires.filter((file) => !existsSync(path.join(root, file)));
        // (`ci: false`: runnable locally, skipped on GitHub's runners, with the hook's `ciNote` saying why.)
        const ciSkip = hook.ci === false && Boolean(process.env.CI);
        if (hook.enabled === false || ciSkip || missing.length) {
            log(`skip  ${hook.name}${missing.length ? ` (not landed: ${missing.join(", ")})` : ciSkip ? ` (not in CI: ${hook.ciNote ?? "see hooks.json"})` : " (disabled)"}`);
            continue;
        }
        log(`run   ${hook.name}: ${hook.command}`);
        const result = spawnSync(hook.command, {cwd: root, shell: true, stdio: "inherit"});
        if (result.status !== 0) {
            failed++;
            log(`FAIL  ${hook.name} (exit ${result.status})`);
        } else {
            log(`pass  ${hook.name}`);
        }
    }
    process.exit(failed ? 1 : 0);
}

// MARK: build + serve the golden page

const out = path.resolve(arg("out", path.join(root, ".ark-golden", "visual")));
const site = path.join(root, ".ark-golden", webgpu ? "visual-site-webgpu" : "visual-site");
for (const folder of [site, out, path.join(out, "actual"), path.join(out, "diff"), baselines]) mkdirSync(folder, {recursive: true});
await build({
    // (WebGPU: the bundle's bare `three` is the node build's shim, and its ports are registered before the scene's modules
    // run, as `embed-entry-webgpu.ts` does for the embed; scripts/build-ark-bundle.mjs.)
    ...(webgpu
        ? {stdin: {contents: 'import "@/ark-scene/gpu/webgpu/register";\nimport "@/ark-scene/golden-entry";\n', resolveDir: root, sourcefile: "golden-webgpu-entry.ts", loader: "ts" as const}, plugins: [webgpuThreePlugin(root)]}
        : {entryPoints: [path.join(root, "src/ark-scene/golden-entry.ts")]}),
    outfile: path.join(site, "golden-scene.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.ARK_GPU": JSON.stringify(webgpu ? "webgpu" : "webgl")},
    logLevel: "warning"
});
writeFileSync(path.join(site, "golden.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<title>Ark visual check</title>
<style>html,body{margin:0;height:100%;background:#ecdcc4;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./golden-scene.js"></script></body></html>
`);
const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const fromPublic = url.pathname.startsWith("/ark/");
    const folder = fromPublic ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "golden.html");
    if (!file.startsWith(folder) || !existsSync(file)) {
        response.writeHead(404).end();
        return;
    }
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

// MARK: browser

function cachedChromium(): string | undefined {
    if (process.env.ARK_CHROMIUM) return process.env.ARK_CHROMIUM;
    const cache = process.platform === "darwin" ? path.join(os.homedir(), "Library", "Caches", "ms-playwright") : path.join(os.homedir(), ".cache", "ms-playwright");
    if (!existsSync(cache)) return undefined;
    for (const name of readdirSync(cache).filter((entry) => /^chromium-\d+$/.test(entry)).sort().reverse()) {
        const candidates = [
            path.join(cache, name, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
            path.join(cache, name, "chrome-linux64", "chrome"),
            path.join(cache, name, "chrome-linux", "chrome")
        ];
        const found = candidates.find((candidate) => existsSync(candidate));
        if (found) return found;
    }
    return undefined;
}

const {chromium} = await import("playwright-core");
type Page = import("playwright-core").Page;
const gpu = arg("gpu", "swiftshader");
if (webgpu && gpu === "swiftshader") throw new Error("--webgpu draws on the host GPU: add --gpu metal");
const gpuArgs = gpu === "swiftshader"
    ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=angle"]
    : ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), ...(webgpu ? ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU"] : [])];
const browser = await chromium.launch({
    executablePath: cachedChromium(),
    headless: !flag("headed"),
    args: [...(flag("headed") ? [] : ["--headless=new"]), ...gpuArgs, "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--font-render-hinting=none", "--force-color-profile=srgb"]
});
const chromiumVersion = browser.version();

/**
 * Before the page's own script: a clock the harness can freeze (performance.now and Date.now). A string, not a
 * function: tsx keeps function names with a helper the page does not have.
 */
const CLOCK = `(() => {
    const real = performance.now.bind(performance);
    // A fixed epoch: the island clock's days and the schedules' trips are the same on every run.
    const epoch = Date.UTC(2026, 5, 21, 9, 0, 0);
    let frozen = null;
    let offset = 0;
    const now = () => (frozen === null ? real() + offset : frozen);
    performance.now = now;
    Date.now = () => Math.round(epoch + now());
    window.__arkClock = {
        freeze: (ms) => { frozen = ms; },
        run: () => { if (frozen === null) return; offset = frozen - real(); frozen = null; }
    };
})();`;

/** Draw `n` frames with the frozen clock moved on 1/60 s before each (a string, as FRAMES). */
const STEPPED = (from: number, n: number) => `new Promise((resolve) => { let k = 0; const step = () => { if (++k > ${n}) return resolve(true); window.__arkClock.freeze(${from} + k * 1000 / 60); requestAnimationFrame(step); }; requestAnimationFrame(step); })`;

/** Draw `n` frames, then resolve (a string for the same reason). */
const FRAMES = (n: number) => `new Promise((resolve) => { let k = 0; const step = () => (++k >= ${n} ? resolve(true) : requestAnimationFrame(step)); requestAnimationFrame(step); })`;

/** `rigState` of the golden page: a rig still on its way, and every animal drawn on its rig (listed, in, how far faded in). */
type RigState = {busy: boolean; wanted: Array<{id: string; slug: string; available: boolean; loaded: boolean; weight: number; why?: string}>};

type GoldenWindow = Window & {
    __arkGolden?: {prepare: () => Promise<{settled: boolean; stats: {tier: string}}>; shoot: (place: string, time: string) => Promise<{anchor: string}>; rigState: () => RigState};
    __arkGoldenError?: string;
    __arkClock: {freeze: (ms: number) => void; run: () => void};
};

/**
 * The rigs of every animal the view draws on its rig are in, and drawn, on the real clock, before it freezes.
 * A rig is fetched when its animal first comes into view (the shot's framing) and its shader compiled when it is first
 * drawn, and the scene's `loading()` counts neither: the frozen frames then caught an animal on its standing model or
 * half way through its fade-in, depending on how fast the bucket answered. Two waits, each bounded (never an error: a
 * rig that does not come or does not draw is the same on every run, and the picture is taken as it is):
 *   1. no rig on its way and every listed rig of the view's animals loaded (`RIG_LOAD_MS`);
 *   2. each of those animals seen drawn on it (its fade-in started: the shader is compiled) or `RIG_DRAW_MS` after (a
 *      flyer whose rig does not fly, in the air, is never drawn on it).
 */
const RIG_LOAD_MS = 120_000;
const RIG_DRAW_MS = 8000;
/** A rig the view wants that nothing is loading or queued for this long is not coming: no use waiting `RIG_LOAD_MS` for it (the CI waited 120 s for the european-rabbit in 15 of 19 shots, 2026-12-04 on). */
const RIG_IDLE_MS = 15_000;
async function settleRigs(page: Page): Promise<string> {
    const started = Date.now();
    let loadedAt = 0;
    let idleSince = 0;
    // (Rigs the view wants that were never asked for or never came: told in the line, the draw wait for the others goes on.)
    let missing = "";
    const drawn = new Set<string>();
    const told = (rigs: RigState["wanted"]) => rigs.map((rig) => `${rig.slug}: ${rig.why || "?"}`).join(" | ");
    for (;;) {
        const state = await page.evaluate(() => (window as unknown as GoldenWindow).__arkGolden!.rigState());
        const listed = state.wanted.filter((rig) => rig.available);
        const waiting = listed.filter((rig) => !rig.loaded);
        const now = Date.now();
        if (!loadedAt && !state.busy && !waiting.length) loadedAt = now;
        if (!state.busy && waiting.length) idleSince ||= now;
        else idleSince = 0;
        if (!loadedAt && idleSince && now - idleSince > RIG_IDLE_MS) {
            missing = `, ${waiting.length} not asked for (${told(waiting)})`;
            loadedAt = now;
        }
        for (const rig of listed) if (rig.loaded && rig.weight > 0) drawn.add(rig.id);
        const undrawn = listed.filter((rig) => rig.loaded && !drawn.has(rig.id));
        if (loadedAt && !undrawn.length) return `${listed.length - (missing ? waiting.length : 0)} rigs in${missing}`;
        if (loadedAt && now - loadedAt > RIG_DRAW_MS) return `${listed.length - (missing ? waiting.length : 0)} rigs in${missing}, ${undrawn.length} not drawn on them (${told(undrawn)})`;
        if (!loadedAt && now - started > RIG_LOAD_MS) return `${listed.length - waiting.length} rigs in, ${waiting.length} never came (${told(waiting)})`;
        await page.evaluate(FRAMES(3));
    }
}

type Row = {id: string; device: string; place: string; time: string; anchor: string; status: "pass" | "fail" | "held" | "new"; diff: VisualDiff | null; tolerance: VisualTolerance; ms: number};
const rows: Row[] = [];
const devices = arg("devices", Object.keys(config.devices).join(",")).split(",").filter((name) => config.devices[name]);
const shots = config.shots.filter((shot) => devices.includes(shot.device) && (!only || only.has(idOf(shot))));
const update = flag("update");
if (update && !process.env.CI && !flag("local-ok")) {
    console.error("Refusing --update off CI: a Mac's SwiftShader draws some tiles differently from the Linux runner's, so baselines taken here fail the check (12-04, f65e1a58e). Take them from the CI run's artifact: `accept --from <artifact>`; or add --local-ok to write them anyway (to look at).");
    process.exit(2);
}
const waitBeforeFreeze = Number(arg("wait-before-freeze", "0"));
const errors: string[] = [];
// (The rig loader's own console.warn when a species' rig file fails: told in the shot's line, so a rig that never comes is
// named with its reason, visual-ci lane 2026-12-18. Every distinct line once.)
const rigWarnings = new Set<string>();

for (const deviceName of devices) {
    const device = config.devices[deviceName];
    const list = shots.filter((shot) => shot.device === deviceName);
    if (!list.length) continue;
    const context = await browser.newContext({viewport: {width: device.width, height: device.height}, deviceScaleFactor: device.deviceScaleFactor, isMobile: device.mobile, hasTouch: device.mobile});
    await context.addInitScript({content: CLOCK});
    const slowRigs = Number(arg("slow-rigs", "0"));
    if (slowRigs > 0) {
        await context.route("**/*.rig.glb", async (route) => {
            await new Promise((resolve) => setTimeout(resolve, slowRigs));
            await route.continue();
        });
    }
    const page = await context.newPage();
    // (`--cpu-throttle <n>`: the page's CPU n times slower, as the CI's small runners are: a diagnostic for what only shows there.)
    if (Number(arg("cpu-throttle", "0")) > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", {rate: Number(arg("cpu-throttle", "0"))});
    page.on("pageerror", (error) => errors.push(`${deviceName}: ${String(error)}`));
    page.on("console", (message) => {
        if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(`${deviceName}: ${message.text()}`);
        if (message.type() === "warning" && /^\[ark\] rig /.test(message.text())) rigWarnings.add(message.text().slice(0, 300));
    });
    page.on("response", (response) => {
        if (/\.rig\.glb(\?|$)|\/manifest\.json/.test(response.url()) && !response.ok()) rigWarnings.add(`HTTP ${response.status()} ${response.url().replace(/^.*\/talking-models\//, "")}`);
    });
    // (Not "load": the scene's mount holds the page's load event for seconds on SwiftShader.)
    // (`world=v1`: the baselines were all taken on v1; the golden page's default became the live v3 on 12-18 (c43b84b3b, D-ENV-6),
    // which redraws every shot. Pinned until the set is re-baselined on v3, a lane-sized change: the cottage shots have no house there.)
    await page.goto(`${base}/golden.html?quality=${device.quality}&world=${VISUAL_WORLD}${webgl2 ? "&gpu=webgl2" : ""}`, {waitUntil: "commit", timeout: 120_000});
    await page.waitForFunction(() => (window as unknown as GoldenWindow).__arkGolden || (window as unknown as GoldenWindow).__arkGoldenError, null, {timeout: 300_000, polling: 1000});
    const failed = await page.evaluate(() => (window as unknown as GoldenWindow).__arkGoldenError);
    if (failed) throw new Error(failed);
    const prepared = await page.evaluate(() => (window as unknown as GoldenWindow).__arkGolden!.prepare());
    log(deviceName, "prepared", JSON.stringify({settled: prepared.settled, tier: prepared.stats.tier}));
    for (const shot of list) {
        const started = Date.now();
        const id = idOf(shot);
        const index = config.shots.findIndex((s) => idOf(s) === id);
        const framed = await page.evaluate(([place, time]) => (window as unknown as GoldenWindow).__arkGolden!.shoot(place, time), [shot.place, shot.time] as const);
        // The clock frozen at this shot's own time (an hour apart per shot, always ahead of the page's), then a few
        // frames drawn at it: everything that follows the clock is where it is on every run.
        // Then everything earlier real-time frames carried is dropped (the reactive layer, rig blends) and a second is
        // drawn on a frame-locked clock from that instant: a shot is a function of its time only.
        const at = 4e7 + index * 3.6e6;
        const rigs = await settleRigs(page);
        if (waitBeforeFreeze > 0) await page.waitForTimeout(waitBeforeFreeze);
        // (One evaluate, so no frame is drawn between the freeze and the reset: the first frame at the frozen clock is the
        // same step on every run, not a frame of 0 or of 0.1 s by when the page's own frames fell.)
        await page.evaluate(`(() => { window.__arkClock.freeze(${at}); window.__arkGolden.resetTransients(); return ${STEPPED(at, 60)}; })()`);
        // (Still every rig fully in after the frames: a rig let go or a fade cut short would show here.)
        const after = await page.evaluate(() => (window as unknown as GoldenWindow).__arkGolden!.rigState());
        const loose = after.wanted.filter((rig) => rig.available && rig.loaded && rig.weight < 0.999);
        if (loose.length) log(id, "rigs below full weight after the frames (a flyer in the air, a placeholder):", loose.map((rig) => `${rig.slug} ${rig.weight}`).join(", "));
        // (A frame on SwiftShader can take seconds on a busy machine: the screenshot waits for one.)
        const png = await page.screenshot({type: "png", timeout: 300_000});
        await page.evaluate(() => (window as unknown as GoldenWindow).__arkClock.run());
        const tolerance = toleranceFor(id, config);
        const baselineFile = path.join(baselines, `${id}.webp`);
        await writeBaseline(png, path.join(out, "actual", `${id}.webp`));
        let diff: VisualDiff | null = null;
        let status: Row["status"] = "new";
        if (update) {
            await writeBaseline(png, baselineFile);
        } else if (existsSync(baselineFile)) {
            const a = await raw(png);
            const b = await raw(baselineFile);
            const mask = new Uint8Array(a.width * a.height);
            diff = a.width === b.width && a.height === b.height ? compareImages(a.data, b.data, a.width, a.height, tolerance, mask) : compareImages(a.data, new Uint8Array(0), a.width, a.height, tolerance);
            // (A known hold (config.json `holds`: shot -> why): still drawn and compared, reported as held with its reason,
            // not counted as a failure; one that passes again is reported so the hold can be lifted.)
            status = diff.pass ? "pass" : config.holds?.[id] ? "held" : "fail";
            if (!diff.pass && !diff.failed.includes("size")) {
                await sharp(Buffer.from(diffPicture(a.data, mask, a.width, a.height)), {raw: {width: a.width, height: a.height, channels: 4}}).png().toFile(path.join(out, "diff", `${id}.png`));
            }
        }
        rows.push({id, device: deviceName, place: shot.place, time: shot.time, anchor: framed.anchor, status, diff, tolerance, ms: Date.now() - started});
        if (rigWarnings.size) {
            log(id, "rig warnings:", Array.from(rigWarnings).join(" | "));
            rigWarnings.clear();
        }
        log(deviceName, id, `[${rigs}]`, update ? "written as baseline" : status, diff ? `changed ${(diff.changed * 100).toFixed(2)}%, mean ${diff.mean}, worst tile ${(diff.block * 100).toFixed(1)}%` : "", `${((Date.now() - started) / 1000).toFixed(1)} s`);
    }
    await context.close();
}
await browser.close();
server.close();

// MARK: report

const fails = rows.filter((row) => row.status === "fail");
const fresh = rows.filter((row) => row.status === "new");
const held = rows.filter((row) => row.status === "held");
const heldPassing = rows.filter((row) => row.status === "pass" && config.holds?.[row.id]);
let commit = "";
try {
    commit = execSync("git rev-parse --short HEAD", {cwd: root}).toString().trim();
} catch {
    commit = "?";
}
writeFileSync(path.join(out, "report.json"), JSON.stringify({commit, chromium: chromiumVersion, gpu, update, ci: Boolean(process.env.CI), platform: process.platform, rows, errors}, null, 2));
const lines = [
    `# Ark visual check: ${update ? "baselines written" : fails.length ? `${fails.length} of ${rows.length} shots differ` : fresh.length ? `${rows.length - fresh.length} pass, ${fresh.length} without a baseline` : `all ${rows.length} shots pass`}${held.length ? ` (${held.length} held, known: see below)` : ""}`,
    "",
    `Commit ${commit}, Chromium ${chromiumVersion}, ${webgl2 ? "the node renderer's WebGL2 backend" : webgpu ? "WebGPU" : "WebGL"} on ${gpu}. Tolerances: a pixel counts as changed past ${config.tolerance?.pixel ?? 24}/255 in any channel; see tests/ark-visual/config.json. Diff pictures (changed pixels magenta) in \`diff/\`, this run's pictures in \`actual/\` (accept with \`npx tsx scripts/ark-visual.mts accept --from <this folder>\`).`,
    "",
    "| shot | result | changed | mean | worst tile | anchor |",
    "|---|---|---|---|---|---|",
    ...rows.map((row) => `| ${row.id} | ${row.status === "fail" ? `**fail** (${row.diff?.failed.join(", ")})` : row.status === "held" ? `**held, known** (${row.diff?.failed.join(", ")})` : row.status} | ${row.diff ? `${(row.diff.changed * 100).toFixed(2)}% / ${(row.tolerance.changed * 100).toFixed(1)}%` : "–"} | ${row.diff ? `${row.diff.mean} / ${row.tolerance.mean}` : "–"} | ${row.diff ? `${(row.diff.block * 100).toFixed(1)}% / ${(row.tolerance.block * 100).toFixed(0)}%` : "–"} | ${row.anchor} |`),
    "",
    ...held.map((row) => `Held, known (tests/ark-visual/config.json holds): ${row.id}: ${config.holds![row.id]}`),
    ...heldPassing.map((row) => `Held but passing now: ${row.id}: lift its hold in tests/ark-visual/config.json.`),
    ...(held.length || heldPassing.length ? [""] : []),
    errors.length ? `Page errors (${errors.length}):\n\n${errors.slice(0, 20).map((e) => `- ${e.split("\n")[0].slice(0, 300)}`).join("\n")}` : "No page errors.",
    ""
];
writeFileSync(path.join(out, "report.md"), lines.join("\n"));
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n"), {flag: "a"});
process.exit(!update && fails.length ? 1 : 0);
