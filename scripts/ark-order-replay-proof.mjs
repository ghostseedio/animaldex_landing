#!/usr/bin/env node
/**
 * Order replays, lane R2: the replay page's browser proof, pictures and measurements (development only).
 *
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json scripts/ark-order-replay-fixtures.mts     # the answers first
 *   node scripts/ark-order-replay-proof.mjs proof   [--out <dir>]        # paths within 5 cm, drawn ids ⊆ roster, determinism, stills
 *   node scripts/ark-order-replay-proof.mjs fps     [--cpu 4] [--only <name>]   # frame rate while it plays (phone profile)
 *   node scripts/ark-order-replay-proof.mjs load    [--net fast3g|slow3g]       # first frame with the scene's code cached
 *   node scripts/ark-order-replay-proof.mjs frame   [--cpu 4] [--only <name>]   # the film's own picture (?frame=1), its size and time, then played
 *   node scripts/ark-order-replay-proof.mjs serve                               # just the server (for scripts/…/pan.cjs)
 *
 * Serves the built public/ark (scripts/build-ark-bundle.mjs; run scripts/ark-world-data.mjs for the world's data as
 * production ships it) with production's cache rules for the versioned scripts, replay.html stamped with this build's
 * version, and `/api/ark/order-replay?token=` from the harness answers. Chromium: playwright-core (PLAYWRIGHT_CORE=<path>
 * to its index.mjs when this checkout has none).
 */

import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const mode = process.argv[2] ?? "proof";
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "order-replay")));
const answers = JSON.parse(readFileSync(path.join(root, ".ark-golden", "order-replay", "answers.json"), "utf8"));
const version = readFileSync(path.join(root, "public/ark/ark-version.txt"), "utf8").trim();
const port = Number(arg("port", "8791"));
mkdirSync(out, {recursive: true});

// MARK: The server
const TYPES = {".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".json": "application/json", ".glb": "model/gltf-binary", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".ktx2": "image/ktx2", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".bin": "application/octet-stream"};
const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/api/ark/order-replay") {
        const a = answers[url.searchParams.get("token") ?? ""];
        res.writeHead(a ? 200 : 404, {"content-type": "application/json", "cache-control": "no-store"});
        res.end(JSON.stringify(a ? a.answer : {ok: false, code: "not_here"}));
        return;
    }
    const file = path.join(root, "public", path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, ""));
    if (!file.startsWith(path.join(root, "public")) || !existsSync(file) || statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end();
        return;
    }
    let body = readFileSync(file);
    const ext = path.extname(file);
    // (As production: the page never cached and stamped with the build's version; a versioned script kept for good; the
    // scenery a day.)
    let cache = "public, max-age=86400";
    if (url.pathname === "/ark/replay.html") {
        body = Buffer.from(body.toString("utf8").replace(/var ARK_BUILT_V = "[^"\n]*";/, `var ARK_BUILT_V = "${version}";`));
        cache = "no-cache";
    } else if (ext === ".js" && url.searchParams.has("v")) cache = "public, max-age=31536000, immutable";
    res.writeHead(200, {"content-type": TYPES[ext] ?? "application/octet-stream", "cache-control": cache, "content-length": body.length});
    res.end(body);
});
await new Promise((resolve) => server.listen(port, resolve));
const base = `http://localhost:${port}`;
console.error(`serving ${base}/ark/replay.html?token=… (${Object.keys(answers).length} answers, version ${version})`);
if (mode === "serve") {
    for (const [token, a] of Object.entries(answers)) console.error(`  ${a.name}: ${base}/ark/replay.html?token=${token}`);
    await new Promise(() => undefined);
}

// MARK: The browser
const pwPath = process.env.PLAYWRIGHT_CORE ?? [path.join(root, "node_modules/playwright-core/index.mjs"), "/Users/lennybeadle/AnimalDex-work/wt/ark-snaps-runner/node_modules/playwright-core/index.mjs"].find((p) => existsSync(p));
const {chromium} = await import(pathToFileURL(pwPath).href);
const PROFILES = {
    phone: {viewport: {width: 390, height: 844}, dpr: 3, mobile: true, ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"},
    desktop: {viewport: {width: 900, height: 1000}, dpr: 1, mobile: false}
};
const NETS = {fast3g: {latency: 562.5, downloadThroughput: (1.44 * 1024 * 1024) / 8, uploadThroughput: (675 * 1024) / 8}, slow3g: {latency: 2000, downloadThroughput: (500 * 1024) / 8, uploadThroughput: (500 * 1024) / 8}};
const browser = await chromium.launch({headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"]});
const INIT = () => {
    window.__frames = [];
    const rec = (t) => {
        window.__frames.push(t);
        if (window.__frames.length > 20000) window.__frames.splice(0, 5000);
        requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
};

async function open(token, profile = "phone", o = {}) {
    const p = PROFILES[profile];
    const ctx = o.ctx ?? (await browser.newContext({viewport: p.viewport, deviceScaleFactor: p.dpr, isMobile: p.mobile, hasTouch: p.mobile, userAgent: p.ua}));
    const page = await ctx.newPage();
    await page.addInitScript(INIT);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    const cdp = await ctx.newCDPSession(page);
    if (o.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", {rate: o.cpu});
    if (o.net) {
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", {offline: false, ...NETS[o.net]});
    }
    const t0 = Date.now();
    await page.goto(`${base}/ark/replay.html?token=${token}${o.query ?? ""}`, {waitUntil: "domcontentloaded", timeout: 300000});
    // (The 3D's first frame; the words replay shows meanwhile after 10 s, and is not the end of the wait.)
    await page.waitForFunction(() => performance.getEntriesByType("mark").some((m) => m.name === "ark:load:frame") || (document.documentElement.dataset.mode === "text" && !window.AnimalDexArk && performance.now() > 60000), null, {timeout: 400000, polling: 100});
    const textAtMs = await page.evaluate(() => (document.documentElement.dataset.mode === "text" ? Math.round(performance.now()) : null));
    const firstFrameMs = await page.evaluate(() => Math.round(performance.getEntriesByType("mark").find((m) => m.name === "ark:load:frame")?.startTime ?? -1));
    return {ctx, page, cdp, errors, firstFrameMs, textAtMs, wallMs: Date.now() - t0};
}

/** Every drawn animal's place now (rounded to the mm) and the file's, at a play time. */
async function sampleAt(page, play) {
    return page.evaluate(async (t) => {
        const r = window.__orderReplay;
        r.seek(t);
        // (After a seek the scene's continuity guard walks an animal to its new pose within its pace, 1.2 s at most
        // (continuity.ts): sampled once it has arrived, as it is drawn while playing.)
        const t0 = performance.now();
        for (;;) {
            await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
            const off = r.plan.drawn.some((d) => {
                const a = r.locate(d.id), w = r.told(d.id);
                // (REPLAY-FAST: arrived to half a millimetre, as the determinism check compares to the millimetre: with
                // the patch's faster frames a sample within a centimetre of its pose came a few millimetres apart.)
                return a && w && Math.hypot(a.x - w.x, a.z - w.z) > 0.0005;
            });
            if (!off || performance.now() - t0 > 2500) break;
        }
        return r.plan.drawn.map((d) => {
            const at = r.locate(d.id);
            const want = r.expected(d.id, t);
            const told = r.told(d.id);
            return {id: d.id, role: d.role, at: at ? {x: +at.x.toFixed(3), y: +at.y.toFixed(3), z: +at.z.toFixed(3), shown: at.shown ?? null} : null, want: want ? {x: +want.x.toFixed(3), z: +want.z.toFixed(3), clip: want.clip} : null, drawnErr: at && told ? +(Math.hypot(at.x - told.x, at.z - told.z) * 100).toFixed(1) : null};
        });
    }, play);
}

const report = {mode, version, when: new Date().toISOString(), results: {}};
if (mode === "proof") {
    const only = arg("only", "");
    for (const [token, a] of Object.entries(answers)) {
        if (only && !only.split(",").includes(a.name)) continue;
        const runs = [];
        for (let k = 0; k < 2; k++) {
            const {ctx, page, errors, firstFrameMs} = await open(token, "phone");
            await page.evaluate(() => window.__orderReplay.pause());
            const plan = await page.evaluate(() => ({duration: window.__orderReplay.plan.duration, drawn: window.__orderReplay.plan.drawn.map((d) => d.id), snapshot: window.__orderReplay.snapshotIds(), beats: window.__orderReplay.plan.beats.map((b) => `${b.beat}@${b.play}`), markers: window.__orderReplay.plan.markers}));
            // (The models load after the first frame: wait until every drawn animal is shown, 60 s at most.)
            const castInMs = await page.evaluate(async () => {
                const r = window.__orderReplay;
                const t = performance.now();
                for (let i = 0; i < 600; i++) {
                    if (r.plan.drawn.every((d) => r.locate(d.id)?.shown)) return Math.round(performance.now());
                    await new Promise((res) => setTimeout(res, 100));
                }
                return Math.round(performance.now() - t) * -1;
            });
            const samples = [];
            for (let t = 0; t <= plan.duration; t += 250) samples.push({t, drawn: await sampleAt(page, t)});
            const stills = [];
            if (k === 0) {
                const times = [0, ...plan.markers.map((m) => m.at), Math.round(plan.duration * 0.35), Math.round(plan.duration * 0.7), plan.duration];
                for (const t of [...new Set(times)].sort((x, y) => x - y)) {
                    await sampleAt(page, t);
                    await page.waitForTimeout(250);
                    const file = path.join(out, `${a.name}-${String(t).padStart(5, "0")}.png`);
                    await page.screenshot({path: file});
                    stills.push(file);
                }
            }
            const stats = await page.evaluate(() => {
                const s = window.__orderReplay.handle.stats?.();
                return s ? {near: s.near, far: s.far, sprites: s.sprites, drawCalls: s.drawCalls, triangles: s.triangles} : null;
            });
            const marks = await page.evaluate(() => Object.fromEntries(performance.getEntriesByType("mark").filter((m) => /^(replay|ark):/.test(m.name)).map((m) => [m.name, Math.round(m.startTime)])));
            runs.push({plan, samples, stills, errors, firstFrameMs, castInMs, stats, marks});
            await ctx.close();
        }
        const [one, two] = runs;
        // Subject path: drawn place vs the file's pose (ground plane), every 250 ms of play.
        let worst = 0, worstAt = null, worstTold = 0;
        const subjectErr = [];
        for (const s of one.samples) {
            const sub = s.drawn.find((d) => d.role === "subject");
            if (!sub?.at || !sub.want) continue;
            const e = Math.hypot(sub.at.x - sub.want.x, sub.at.z - sub.want.z);
            subjectErr.push(+e.toFixed(4));
            if (e > worst) (worst = e), (worstAt = s.t);
            if (sub.drawnErr !== null) worstTold = Math.max(worstTold, sub.drawnErr);
        }
        const md5 = (run) => createHash("md5").update(JSON.stringify(run.samples.map((s) => s.drawn.map((d) => d.at && [d.id, Math.round(d.at.x * 1000), Math.round(d.at.z * 1000)])))).digest("hex");
        const roster = new Set(a.answer.roster.map((r) => r.id));
        report.results[a.name] = {
            token,
            firstFrameMs: [one.firstFrameMs, two.firstFrameMs],
            castInMs: [one.castInMs, two.castInMs],
            drawn: one.plan.drawn,
            drawnSubsetOfRoster: one.plan.snapshot.every((id) => roster.has(id)) && one.plan.snapshot.length === one.plan.drawn.length,
            sceneAnimals: one.stats,
            marks: one.marks,
            subjectErrCm: one.samples.map((s) => {
                const sub = s.drawn.find((d) => d.role === "subject");
                return sub?.at && sub.want ? [s.t, +(Math.hypot(sub.at.x - sub.want.x, sub.at.z - sub.want.z) * 100).toFixed(1), sub.drawnErr ?? null] : [s.t, null];
            }),
            subjectWorstCm: +(worst * 100).toFixed(2),
            subjectWorstAt: worstAt,
            within5cm: worst <= 0.05,
            subjectWorstVsToldCm: worstTold,
            deterministic: md5(one) === md5(two),
            md5: [md5(one), md5(two)],
            beats: one.plan.beats,
            markers: one.plan.markers,
            stills: one.stills,
            errors: [...one.errors, ...two.errors].slice(0, 5)
        };
        console.error(a.name, JSON.stringify({worstCm: report.results[a.name].subjectWorstCm, vsTold: worstTold, marks: one.marks, det: report.results[a.name].deterministic, subset: report.results[a.name].drawnSubsetOfRoster, first: report.results[a.name].firstFrameMs, cast: report.results[a.name].castInMs, errors: report.results[a.name].errors.length}));
    }
} else if (mode === "fps") {
    const cpu = Number(arg("cpu", "4"));
    const only = arg("only", "zebra_alarm_cast,zebra_spin_ten_cut");
    for (const [token, a] of Object.entries(answers)) {
        if (!only.split(",").includes(a.name)) continue;
        // (A warm visit first: the scene's code and models cached, as on a phone that has opened the Ark.)
        const warm = await open(token, "phone");
        await warm.page.waitForTimeout(4000);
        await warm.page.close();
        const run = await open(token, "phone", {cpu, ctx: warm.ctx, query: "&autoplay=0"});
        const {page} = run;
        await page.evaluate(async () => {
            const r = window.__orderReplay;
            for (let i = 0; i < 300 && !r.plan.drawn.every((d) => r.locate(d.id)?.shown); i++) await new Promise((res) => setTimeout(res, 100));
        });
        await page.waitForTimeout(3000);
        const duration = await page.evaluate(() => window.__orderReplay.plan.duration);
        const loops = Math.max(1, Math.ceil(20_000 / duration));
        const t0 = await page.evaluate(() => {
            window.__orderReplay.seek(0);
            window.__orderReplay.play();
            return performance.now();
        });
        for (let i = 0; i < loops; i++) {
            await page.waitForTimeout(duration + 200);
            if (i < loops - 1) await page.evaluate(() => (window.__orderReplay.seek(0), window.__orderReplay.play()));
        }
        const frames = await page.evaluate((a0) => window.__frames.filter((t) => t >= a0), t0);
        const dts = frames.slice(1).map((t, i) => t - frames[i]);
        const pct = (q) => {
            const s = dts.slice().sort((x, y) => x - y);
            return +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(1);
        };
        const secs = (frames[frames.length - 1] - frames[0]) / 1000;
        report.results[`${a.name}@cpu${cpu}`] = {fps: +(dts.length / secs).toFixed(1), p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), worst: +Math.max(...dts).toFixed(1), over50: dts.filter((d) => d > 50).length, frames: dts.length, seconds: +secs.toFixed(1), errors: run.errors.slice(0, 3)};
        // (One still at its middle, as drawn on the throttled phone.)
        await page.evaluate((t) => (window.__orderReplay.pause(), window.__orderReplay.seek(t)), Math.round(duration / 2));
        await page.waitForTimeout(500);
        await page.screenshot({path: path.join(out, `fps-${a.name}-cpu${cpu}.png`)});
        console.error(a.name, `cpu ${cpu}×`, JSON.stringify(report.results[`${a.name}@cpu${cpu}`]));
        await run.ctx.close();
    }
} else if (mode === "frame") {
    // The chat card's own size (360 × 450 pt), as the iPhone's web view: the page's messages to its host, in order.
    const only = arg("only", "");
    const cpu = Number(arg("cpu", "1"));
    PROFILES.card = {...PROFILES.phone, viewport: {width: 360, height: 450}};
    for (const [token, a] of Object.entries(answers)) {
        if (only && !only.split(",").includes(a.name)) continue;
        const ctx = await browser.newContext({viewport: PROFILES.card.viewport, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: PROFILES.phone.ua});
        await ctx.addInitScript(() => {
            window.__told = [];
            window.AndroidArk = {postMessage: (m) => window.__told.push({at: Math.round(performance.now()), ...JSON.parse(m)})};
        });
        const {page, errors} = await open(token, "card", {ctx, cpu, query: "&frame=1"});
        await page.waitForFunction(() => window.__told.some((m) => m.type === "replay:frame" || m.type === "replay:failed"), null, {timeout: 60000, polling: 50});
        await page.waitForTimeout(600);
        const told = await page.evaluate(() => window.__told);
        const frame = told.find((m) => m.type === "replay:frame");
        if (frame) writeFileSync(path.join(out, `frame-${a.name}.jpg`), Buffer.from(frame.image.split(",")[1], "base64"));
        // (Standing: the scene alone. Then as the app plays it, half a second in.)
        await page.screenshot({path: path.join(out, `frame-${a.name}-stands.png`)});
        const stands = await page.evaluate(() => ({at: window.__orderReplay.now(), bar: getComputedStyle(document.getElementById("rp")).display}));
        const plays = await page.evaluate(async () => {
            window.AnimalDexReplayHost.send({type: "replay:play"});
            const first = window.__orderReplay.now();
            await new Promise((res) => setTimeout(res, 500));
            return {first, later: Math.round(window.__orderReplay.now()), bar: getComputedStyle(document.getElementById("rp")).display, buttons: [...document.querySelectorAll("#rp button.b")].map((b) => b.className)};
        });
        await page.screenshot({path: path.join(out, `frame-${a.name}-plays.png`)});
        report.results[a.name] = {messages: told.map((m) => `${m.type}@${m.at}`), ms: frame?.ms ?? null, imageKB: frame ? +(frame.image.length / 1024).toFixed(1) : null, afterReadyMs: frame ? frame.at - told.find((m) => m.type === "replay:ready").at : null, stands, plays, errors: errors.slice(0, 3)};
        console.error(a.name, JSON.stringify(report.results[a.name]));
        await ctx.close();
    }
} else if (mode === "load") {
    const net = arg("net", "fast3g");
    const name = arg("only", "zebra_alarm_cast");
    const [token] = Object.entries(answers).find(([, a]) => a.name === name);
    const cold = await open(token, "phone", {net});
    const coldCast = await cold.page.evaluate(async () => {
        const r = window.__orderReplay;
        for (let i = 0; i < 1800; i++) {
            if (r && r.plan.drawn.every((d) => r.locate(d.id)?.shown)) return Math.round(performance.now());
            await new Promise((res) => setTimeout(res, 100));
        }
        return -1;
    });
    await cold.page.close();
    // (The scene's code and the models now cached: the case a phone that has opened the Ark is in.)
    const warm = await open(token, "phone", {net, ctx: cold.ctx});
    const warmCast = await warm.page.evaluate(async () => {
        const r = window.__orderReplay;
        for (let i = 0; i < 1800; i++) {
            if (r && r.plan.drawn.every((d) => r.locate(d.id)?.shown)) return Math.round(performance.now());
            await new Promise((res) => setTimeout(res, 100));
        }
        return -1;
    });
    const fromBlank = await warm.page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const res = performance.getEntriesByType("resource").map((e) => ({n: e.name.split("/").pop().slice(0, 50), kb: Math.round(e.transferSize / 1024), ms: Math.round(e.duration)}));
        return {domContentLoaded: Math.round(nav?.domContentLoadedEventEnd ?? -1), transferKB: res.reduce((s, r) => s + r.kb, 0), requests: res.length, biggest: res.sort((x, y) => y.kb - x.kb).slice(0, 6)};
    });
    report.results[`${name}@${net}`] = {cold: {firstFrameMs: cold.firstFrameMs, castInMs: coldCast}, cached: {firstFrameMs: warm.firstFrameMs, castInMs: warmCast, ...fromBlank}, errors: [...cold.errors, ...warm.errors].slice(0, 3)};
    await warm.page.screenshot({path: path.join(out, `load-${name}-${net}.png`)});
    console.error(name, net, JSON.stringify(report.results[`${name}@${net}`]));
    await warm.ctx.close();
}
await browser.close();
server.close();
const file = path.join(out, `${mode}-${arg("cpu", "")}${arg("net", "")}${Date.now()}.json`.replace("--", "-"));
writeFileSync(file, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1).slice(0, 6000));
console.error(`→ ${file}`);
process.exit(0);
