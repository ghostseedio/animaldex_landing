#!/usr/bin/env node
/**
 * Social clips (lane SPECIES-ANIM-A2, development only): builds `src/ark-scene/social-entry.ts`, serves it with the
 * scene's art and the live Ark's saved public snapshot, and films 1080x1920 frames at 30 fps on the page's clock.
 *
 *   node scripts/ark-social-clips.mjs --live <live.json> --out <dir> --probe "play_run~bow:domestic-dog,..."
 *   node scripts/ark-social-clips.mjs --live <live.json> --out <dir> --plan <plan.json>
 *   (The world is v2, as live /ark and the apps mount it, unless --world v1: the page alone would mount v1.)
 *
 * plan.json: {name, hours, island, start (epoch s) | {find: [recipe, slug, pick], before: s}, seconds,
 *             camera: {follow: true|false, target, distance | lengths, polar0, polar1, azimuth0, azimuth1 (relative to
 *             the animal's heading at the start when following), ease, lift, between (a two-shot), fit, lengths1 (a dolly,
 *             in body lengths), lift1 (the look point's lift at the end), steady (seconds: a steady camera; the look point
 *             follows the animal through a critically damped spring of that time constant, so the frame never shakes
 *             with its gait; lane C34-AUTOCONTENT)},
 *             id + start (an episode chosen from --probe), near (where its model streams in), preroll, speed (slow
 *             motion), cast (other id prefixes, logged on screen each half second)}
 * --occlusion: each half-second acts line also says whether something stands between the camera and the animal
 * (" occ 1|0 hit <m>", a pick at its on-screen point; always on with a steady camera).
 * --size 1920x1080 films the same plans for a 16:9 cut (default 1080x1920). --pin a,b keeps those animals drawn for --probe. --crf N: the clips' x264 quality (default 17;
 * a bigger number is a smaller file).
 * Writes <out>/<name>.mp4 (H.264, no audio) and <out>/<name>-acts.txt (what the animal did, and where it and the cast
 * were on screen, each half second). --probe writes <out>/probe.json (episodes, their blocks and catches) and --stills N.
 */
import {execFileSync, spawn} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {createDirector} from "./lib/camera-director.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", ""));
if (!out.startsWith("/Users/lennybeadle/AnimalDex-work/")) throw new Error(`out must be under AnimalDex-work: ${out}`);
mkdirSync(out, {recursive: true});
const site = path.join(root, ".ark-golden", "social");
mkdirSync(site, {recursive: true});
copyFileSync(path.resolve(arg("live", "")), path.join(site, "live.json"));
if (!process.argv.includes("--no-build")) await build({entryPoints: [path.join(root, "src/ark-scene/social-entry.ts")], outfile: path.join(site, "scene.js"), bundle: true, format: "iife", platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"), define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("social"), "process.env.ARK_GPU": JSON.stringify("webgl")}, banner: {js: "var process = globalThis.process || {env: {}};"}, jsx: "automatic", logLevel: "warning"});
writeFileSync(path.join(site, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./scene.js"></script></body></html>`);
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "index.html");
    if (!file.startsWith(folder) || !existsSync(file)) return void response.writeHead(404).end();
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
let browser;
try {
    browser = await chromium.launch({channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
} catch {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
}
const plans = arg("plan", "") ? arg("plan", "").split(",").map((f) => JSON.parse(readFileSync(f, "utf8"))) : [];
const plan = plans[0] ?? null;
const hours = plan?.hours ?? Number(arg("hours", "10"));
const island = plan?.island ?? arg("island", "town");
// (--size WxH: the frame, 1080x1920 by default; 1920x1080 for a 16:9 cut of the same plans.)
const [frameW, frameH] = arg("size", "1080x1920").split("x").map(Number);
const context = await browser.newContext({viewport: {width: frameW, height: frameH}, deviceScaleFactor: 1});
const page = await context.newPage();
// (--arrival <id prefix>:<slug>:<delay ms>:<seconds>:<every frames>[:distance:polar:azimuth]: a fresh arrival, as the next
// live read brings one, of a real aboard animal held out of the first read, its model's files slowed by <delay ms> (and
// taken out of the far-model pack, as a kind new to the Ark is not in it). Stills of where it comes in.)
const arrival = arg("arrival", "") ? arg("arrival", "").split(":") : null;
if (arrival) {
    const [, slug, delay] = arrival;
    await context.route(/\/talking-models\/v1\/ark\/manifest\.json/, async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        for (const tier of Object.values(body.packs ?? {})) for (const part of Array.isArray(tier) ? tier : [tier]) if (part?.kinds) part.kinds = part.kinds.filter((k) => k !== slug);
        await route.fulfill({response, json: body});
    });
    await context.route(new RegExp(`/talking-models/v1/ark/${slug}/`), async (route) => {
        await new Promise((resolve) => setTimeout(resolve, Number(delay)));
        await route.continue();
    });
}
page.on("console", (m) => {
    const t = m.text();
    if (t.startsWith("[social]") || m.type() === "error") if (!/Failed to load resource/.test(t)) console.log("page:", t.slice(0, 300));
});
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?hours=${hours}&island=${island}${process.argv.includes("--user") ? "&user=1" : ""}${arrival ? `&hold=${arrival[0]}` : ""}&world=${arg("world", "v2")}`);
await page.waitForFunction(() => window.__socialReady || window.__socialError, undefined, {timeout: 600_000, polling: 500});
const failed = await page.evaluate(() => window.__socialError ?? null);
if (failed) throw new Error(failed);
// (The world the page mounted: it must be the one asked for, or every clip shows another island than live.)
const mounted = await page.evaluate(() => globalThis.__ARK_WORLD__ ?? "v1");
if (mounted !== arg("world", "v2")) throw new Error(`the page mounted world ${mounted}, not ${arg("world", "v2")}`);
console.log("world", mounted);
// (The page's camera pulls a fixed target down to the ground unless an animal is followed: a free camera, as a viewer's.)
if (process.argv.includes("--free")) await page.evaluate(() => { window.__arkGoldenCamera = {free: true}; });
if (arg("ids", "")) for (const prefix of arg("ids", "").split(",")) console.log("id", prefix, await page.evaluate((p) => window.__social.idOf(p), prefix));

try {
    // (--eval a.js,b.js: run each file's expression in the page after the world is up and report it; nothing filmed.)
    if (arg("eval", "")) {
        if (arg("at", "")) await page.evaluate((x) => window.__social.at(x), Number(arg("at", "")));
        for (const file of arg("eval", "").split(",")) {
            const r = await page.evaluate(readFileSync(file, "utf8"));
            console.log("EVAL", file, typeof r === "string" ? r : JSON.stringify(r));
        }
        if (arg("still", "")) await page.screenshot({path: path.join(out, arg("still", "")), type: "jpeg", quality: 85});
    }
    // (--strip <id prefix>:<seconds>:<every>[:<distance>:<polar>:<azimuth>]: the page's own follow, as a viewer's tap on
    // Follow, for `seconds`; a still every `every` s and a log line a second: where the animal is on screen, how far the
    // view's middle is from it.)
    if (arg("strip", "")) {
        const [prefix, secs, every, dist, polar, az] = arg("strip", "").split(":");
        const id = await page.evaluate((p) => window.__social.idOf(p), prefix);
        if (!id) throw new Error(`no drawn animal ${prefix}`);
        if (arg("at", "")) await page.evaluate((x) => window.__social.at(x), Number(arg("at", "")));
        else await page.evaluate(() => window.__social.at(window.__social.t0));
        const look = await page.evaluate((i) => window.__social.look(i), id);
        await page.evaluate(([l, d, p, a]) => window.__social.view({target: {x: l.x, y: l.y, z: l.z}, distance: d, polar: p, azimuth: a}), [look, Number(dist ?? 14), Number(polar ?? 1.3), Number(az ?? 0)]);
        await page.evaluate((i) => window.__social.follow(i), id);
        await page.evaluate(() => window.__social.tick(1, 30));
        const log = [];
        for (let s = 0; s <= Number(secs); s++) {
            const r = await page.evaluate((i) => {
                const S = window.__social;
                const l = S.look(i);
                const e = S.eye();
                return {s: S.onScreen(i), l, gap: Math.hypot(e.target.x - l.x, e.target.z - l.z), followed: S.following?.() ?? null};
            }, id);
            const line = `t ${s}s bird (${r.l.x.toFixed(0)}, ${r.l.y.toFixed(0)}, ${r.l.z.toFixed(0)}) r ${Math.hypot(r.l.x, r.l.z).toFixed(0)} gap ${r.gap.toFixed(1)} screen ${JSON.stringify(r.s)}`;
            log.push(line);
            console.log(line);
            if (s % Number(every) === 0) await page.screenshot({path: path.join(out, `strip-${String(s).padStart(3, "0")}.jpg`), type: "jpeg", quality: 80});
            await page.evaluate(() => window.__social.tick(1, 30));
        }
        writeFileSync(path.join(out, "strip.log"), log.join("\n") + "\n");
    }
    if (arrival) {
        const [prefix, , , secs, every, dist, polar, az] = arrival;
        await page.evaluate(() => window.__social.at(window.__social.t0));
        // (The camera already where it comes in, before the frame that brings it: a viewer looking at that spot.)
        const brought = await page.evaluate(([p, d, po, a]) => {
            const S = window.__social;
            S.bring();
            const id = S.idOf(p);
            const look = id ? S.look(id) : null;
            if (!look) return null;
            const view = {target: {x: look.x, y: look.y + look.length * 0.3, z: look.z}, distance: d, polar: po, azimuth: a};
            S.view(view);
            return {id, look, view};
        }, [prefix, Number(dist ?? 6), Number(polar ?? 1.15), Number(az ?? 0.6)]);
        if (!brought) throw new Error(`no arrival ${prefix}`);
        const {id, look, view} = brought;
        console.log("arrival", id.slice(0, 8), JSON.stringify(look));
        const log = [];
        const frames = Math.round(Number(secs) * 30);
        for (let f = 0; f <= frames; f++) {
            const r = await page.evaluate(([i, v]) => {
                const S = window.__social;
                const d = window.__arkDebug;
                const e = d.entries().find((x) => x.animal.id === i);
                const dr = window.__arkSeatProbe?.drawn ?? d.drawn; const drawn = dr ? dr(1).some((x) => x.id === i) : null;
                return S.step(1 / 30, v).then(() => ({now: S.now(), arrivedAt: e?.arrivedAt ?? null, seen: e?.arrivalSeen, tok: (() => { let n = null; d.scene?.traverse?.((o) => { if (o.geometry?.getAttribute?.("tokenCell")) n = `${o.visible}/${o.count}`; }); return n; })(), waitd: e?.arrivalWait ? 1 : 0, level: e?.level ?? null, drawn}));
            }, [id, view]);
            await new Promise((resolve) => setTimeout(resolve, 33));
            if (f % Number(every) === 0) {
                const name = `arrival-${String(f).padStart(3, "0")}.jpg`;
                await page.screenshot({path: path.join(out, name), type: "jpeg", quality: 80});
                const line = `f ${f} t ${(f / 30).toFixed(2)}s level ${r.level} drawn ${r.drawn} entrance start ${r.arrivedAt === null ? "none" : r.arrivedAt.toFixed(2)} ${name}`;
                log.push(line);
                console.log(line);
            }
        }
        writeFileSync(path.join(out, "arrival.log"), log.join("\n") + "\n");
    }
    // (--pin a,b,c: those aboard animals kept drawn before the probe (the live budget's rotation rests some of a kind:
    // a pair that plays, a hen near a displaying male), then a few seconds for their models.)
    if (arg("pin", "")) {
        console.log("pinned for the probe", JSON.stringify(await page.evaluate((x) => window.__social.pin(x), arg("pin", "").split(","))).slice(0, 400));
        for (let k = 0; k < 20; k++) {
            await page.evaluate(() => window.__social.tick(0.1, 1));
            await page.waitForTimeout(500);
        }
    }
    if (arg("probe", "")) {
        // (A spec is recipe:slug[@YYYY-MM-DD]: scanned from that day at the page's hour; more specs may wait in
        // <out>/probe-more.txt, one a line, read when the run starts. Each catch is marked + made or - missed. At least
        // 450 slots (10 h) are scanned: a recipe is one slot's goal among many.)
        const more = existsSync(path.join(out, "probe-more.txt")) ? readFileSync(path.join(out, "probe-more.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];
        const t0 = await page.evaluate(() => window.__social.t0);
        const probes = [];
        for (const spec of [...arg("probe", "").split(","), ...more]) {
            const [what, day] = spec.split("@");
            const [recipe, slug] = what.split(":");
            const from = day ? Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), hours) / 1000 + 60 : t0;
            const census = await page.evaluate((s) => window.__social.census(s), slug);
            const found = await page.evaluate(([r, s, k, f, p]) => window.__social.find(r, s, k, 24, f, p), [recipe, slug, Math.max(Number(arg("slots", "450")), 450), from, Number(arg("per", "3"))]);
            console.log(`== ${recipe} ${slug}${day ? ` from ${day}` : ""} census ${JSON.stringify(census)} episodes ${found.length}`);
            for (const f of found) console.log(`  ${f.id.slice(0, 8)} ${f.island ?? "-"}/${f.container ?? "-"} t0 ${f.t0.toFixed(1)} (+${(f.t0 - from).toFixed(0)} s, hour ${new Date(f.t0 * 1000).getUTCHours()})${f.other ? ` with ${f.other.slice(0, 8)}` : ""} ${f.keys.map((k) => `${k.b}${k.caught === true ? "+" : k.caught === false ? "-" : ""} ${(k.t1 - k.t0).toFixed(1)}s`).join(" > ")}`);
            probes.push({spec, recipe, slug, from, census, found});
            // (--stills N: a look at the first N episodes, the camera following the animal at its recipe's own act (its
            // first block that is not a walk), for framing; a still each, named <slug>-<recipe>-<id>-<block>.jpg.)
            for (const f of found.slice(0, Number(arg("stills", "0")))) {
                const key = f.keys.find((k) => !["walk", "go", "wade", "swim", "fly", "take_off"].includes(k.b)) ?? f.keys[0];
                if (!key) continue;
                const at = (key.t0 + key.t1) / 2;
                await page.evaluate((x) => window.__social.at(x), at - 1);
                for (let k = 0; k < 40; k++) {
                    await page.evaluate(([x]) => window.__social.step(0, {follow: x, distance: 6, polar: 1.25, azimuth: 0.6, ease: 1}), [f.id]);
                    const l = await page.evaluate((x) => window.__social.look(x), f.id);
                    if (l && l.shown !== false && k >= 6) break;
                    await page.waitForTimeout(250);
                }
                const l = await page.evaluate((x) => window.__social.look(x), f.id);
                const view = {follow: f.id, distance: Math.max(2, (l?.length ?? 1) * 4), polar: 1.3, azimuth: (l?.yaw ?? 0) + 1.2, ease: 1};
                for (let k = 0; k < 30; k++) await page.evaluate(([v]) => window.__social.step(1 / 30, v), [view]);
                const look = await page.evaluate((x) => window.__social.look(x), f.id);
                const name = `${slug}-${recipe.replace(/[^a-z0-9]+/gi, "_")}-${f.id.slice(0, 8)}-${key.b}.jpg`;
                await page.screenshot({path: path.join(out, name), type: "jpeg", quality: 70});
                console.log(`  still ${name} act ${look?.act ?? "-"} length ${look?.length?.toFixed(2) ?? "?"}`);
            }
        }
        writeFileSync(path.join(out, "probe.json"), JSON.stringify(probes, null, 1));
        if (arg("still", "")) {
            const view = await page.evaluate((w) => window.__social.island(w), island);
            console.log("island view", JSON.stringify(view));
            await page.screenshot({path: path.join(out, "still.jpg"), type: "jpeg", quality: 85});
        }
    }
    // (Every plan's star and cast kept drawn: the live budget's shared rotation rests some animals at some hours.)
    const pinned = Array.from(new Set(plans.flatMap((p) => [p.id, ...(p.cast ?? []), p.between ?? p.camera?.between].filter(Boolean))));
    if (pinned.length) console.log("pinned", JSON.stringify(await page.evaluate((x) => window.__social.pin(x), pinned)).slice(0, 400));
    for (const plan of plans) {
        let start = plan.start;
        let id = plan.id ? await page.evaluate((p) => window.__social.idOf(p), plan.id) : null;
        if (plan.id && !id) { console.log("SKIP", plan.name, `no drawn animal ${plan.id}`); continue; }
        if (start === undefined) start = (await page.evaluate(() => window.__social.t0)) + (plan.after ?? 0);
        if (plan.find) {
            const [recipe, slug, pick, prefix] = plan.find;
            const found = await page.evaluate(([r, s, k]) => window.__social.find(r, s, k, 12), [recipe, slug, plan.slots ?? 90]);
            const ep = prefix ? found.find((f) => f.id.startsWith(prefix)) : found[pick ?? 0];
            if (!ep) { console.log("SKIP", plan.name, `no ${recipe} episode for ${slug}`); continue; }
            id = ep.id;
            start = ep.t0 - (plan.before ?? 1);
            if (!plan.near && ep.keys[0]?.from) plan.near = ep.keys[0].from;
            console.log("episode", ep.id.slice(0, 8), ep.container, ep.keys.map((k) => `${k.b} +${(k.t0 - ep.t0).toFixed(1)}..${(k.t1 - ep.t0).toFixed(1)}`).join(" > "));
        }
        // (A moment found by waiting on the clock: from `start`, until the animal's y reaches `minY` (a turtle up to
        // breathe), the camera over it as a viewer watching; the clip then starts `before` s ahead of that moment.)
        if (plan.waitFor && id) {
            const w = plan.waitFor;
            await page.evaluate((s) => window.__social.at(s), start);
            const camOn = {follow: id, distance: 10, polar: 0.9, azimuth: 0, ease: 1};
            let waited = 0;
            for (; waited < (w.most ?? 600); waited += w.step ?? 0.5) {
                await page.evaluate(([v]) => window.__social.step(0, v), [camOn]);
                const l = await page.evaluate((x) => window.__social.look(x), id);
                if (l && l.y >= w.minY) break;
                await page.evaluate((d) => window.__social.tick(d, Math.max(2, Math.round(d * 6))), w.step ?? 0.5);
            }
            const hit = await page.evaluate(() => window.__social.now());
            console.log("waited", waited, "s; moment at", hit.toFixed(1));
            start = hit - (w.before ?? 4);
        }
        const cam = plan.camera;
        let base = 0;
        let length = 1;
        if (id) {
            // The camera brought to the animal first (it is drawn in full only near the camera), then its heading read
            // at the moment the plan names (`headingAt`, s after the start), then the clock back to the start.
            const headingAt = start + (plan.headingAt ?? (plan.before ?? 1) + 0.3);
            await page.evaluate((s) => window.__social.at(s), headingAt);
            if (plan.near) for (let k = 0; k < 30; k++) await page.evaluate(([t]) => window.__social.step(0, {target: t, distance: 12, polar: 1.1, azimuth: 0, ease: 1}), [plan.near]);
            // (Its model streams in on real time: wait up to 60 s for it to be drawn.)
            for (let k = 0; k < 120; k++) {
                if (await page.evaluate((x) => window.__social.look(x), id)) break;
                if (plan.near) await page.evaluate(([t]) => window.__social.step(0, {target: t, distance: 12, polar: 1.1, azimuth: 0, ease: 1}), [plan.near]);
                await page.waitForTimeout(500);
            }
            for (let k = 0; k < 6; k++) await page.evaluate(([x]) => window.__social.step(0, {follow: x, distance: 5, polar: 1.2, azimuth: 0, ease: 1}), [id]);
            await page.evaluate((s) => window.__social.at(s), headingAt);
            await page.evaluate(([x]) => window.__social.step(0, {follow: x, distance: 5, polar: 1.2, azimuth: 0, ease: 1}), [id]);
            const seen = await page.evaluate((x) => window.__social.look(x), id);
            console.log("heading at", (headingAt - start).toFixed(1), "s:", JSON.stringify(seen));
            if (seen) base = seen.yaw;
        }
        // (Pre-roll: the world run on its own clock for `preroll` s up to the start, the camera on the animal, nothing
        // recorded: a pose that is smoothed over time (a flyer) is where it is, not still catching up after the jump.)
        if (plan.preroll && id) {
            await page.evaluate((s) => window.__social.at(s), start - plan.preroll);
            const v0 = {follow: id, distance: cam.distance, polar: cam.polar0, azimuth: (cam.absolute ? 0 : base) + cam.azimuth0, ease: 1, lift: cam.lift ?? 0};
            for (let k = 0; k < plan.preroll * 30; k++) await page.evaluate(([v]) => window.__social.step(1 / 30, v), [v0]);
        } else await page.evaluate((s) => window.__social.at(s), start);
        if (id) {
            const look = await page.evaluate((x) => window.__social.look(x), id);
            if (!look) { console.log("SKIP", plan.name, "not drawn"); continue; }
            length = look.length;
            console.log("at start", JSON.stringify(look));
        }
        // (Warm: its model drawn before the first frame, the clock held: a flyer far from where the camera last was is
        // streamed in as the camera reaches it.)
        if (id) {
            const v0 = {follow: id, distance: cam.distance, polar: cam.polar0, azimuth: (cam.absolute ? 0 : base) + cam.azimuth0, ease: 1, lift: cam.lift ?? 0};
            let k = 0;
            for (; k < 120; k++) {
                await page.evaluate(([v]) => window.__social.step(0, v), [v0]);
                const l = await page.evaluate((x) => window.__social.look(x), id);
                if (l && l.shown !== false && k >= 10) break;
                await page.waitForTimeout(250);
            }
            console.log("warm", k, "frames");
        }
        const fps = 30;
        const n = Math.round(plan.seconds * fps);
        const raw = path.join(out, `${plan.name}.mp4`);
        const enc = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", arg("crf", "17"), "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", "-r", String(fps), raw], {stdio: ["pipe", "ignore", "inherit"]});
        const done = new Promise((resolve, reject) => enc.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}`)))));
        const acts = [];
        const ease = (u) => u * u * (3 - 2 * u);
        // (`camera.steady` = τ seconds (C34-AUTOCONTENT, owner 12-10: "less shaky"): the look point is the animal's middle
        // run through a critically damped spring on the FRAME clock (τ for x/z, 2τ for height), so a walk's bob or a
        // wingbeat never reaches the camera; it catches up faster only when the animal drifts far from the frame's middle.
        // The camera's distance/angles are the plan's eased moves, as before. Off without `steady`: the old per-frame ease.)
        const steady = cam.steady && id ? {tau: cam.steady, pos: null, vel: {x: 0, y: 0, z: 0}} : null;
        const damp = (cur, target, vel, axis, tau, dt) => {
            const w = 2 / Math.max(0.05, tau), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
            const change = cur - target, temp = (vel[axis] + w * change) * dt;
            vel[axis] = (vel[axis] - w * temp) * e;
            return target + (change + temp) * e;
        };
        // (Lane C34-VIRAL, the camera director (owner 12-12, the brick-wall gull): with a steady camera, the line of
        // sight from the animal to the eye is tested every 3rd frame (`__social.clear`); hidden, the camera cuts to the
        // nearest clear view of a ring round it, and back to the plan's view once that is clear (scripts/lib/
        // camera-director.mjs). The acts log marks each cut (" cut") and the offset in use (" dir daz,dpol,ds").
        // `camera.avoid: false` turns it off.)
        const director = steady && cam.avoid !== false ? createDirector({log: (m) => console.log(`director ${plan.name} ${m}`)}) : null;
        // (C34-VIRAL lens: `camera.fov` (degrees, vertical; fov1 for a zoom over the shot): the distance is scaled so the
        // animal keeps its size in the frame (a long lens stands further back: the compression of a chase).)
        const fov0 = cam.fov || cam.fov1 ? await page.evaluate(() => window.__social.fov()) : null;
        // (C34-VIRAL ramp: `ramp: [[film s, speed], ...]`: the world's speed from each film time on (a speed ramp in camera:
        // real time, then 0.1, then real time again); it replaces `speed`. Each acts line carries its world time " w <epoch>".)
        const speedAt = (i) => {
            if (!plan.ramp) return plan.speed ?? 1;
            let sp = plan.ramp[0][1];
            for (const [t, v] of plan.ramp) if (i / fps >= t) sp = v;
            return sp;
        };
        let worldT = start;
        const sightTest = (views) => page.evaluate(([x, vs]) => window.__social.clear(x, vs), [id, views]);
        for (let i = 0; i < n; i++) {
            const u = n > 1 ? ease(i / (n - 1)) : 0;
            const view = {
                distance: cam.lengths ? cam.lengths * length : cam.distance,
                polar: cam.polar0 + (cam.polar1 ?? cam.polar0 - 0) * 0 + ((cam.polar1 ?? cam.polar0) - cam.polar0) * u,
                azimuth: (id && cam.follow !== false && !cam.absolute ? base : 0) + cam.azimuth0 + ((cam.azimuth1 ?? cam.azimuth0) - cam.azimuth0) * u,
                ease: i === 0 ? 1 : cam.ease ?? 0.08,
                lift: cam.lift ?? 0
            };
            if (cam.distance1 !== undefined) view.distance = cam.distance + (cam.distance1 - cam.distance) * u;
            // (`lengths1`: a dolly in or out, in body lengths: the camera itself moves, not a digital push-in.)
            if (cam.lengths1 !== undefined) view.distance = (cam.lengths + (cam.lengths1 - cam.lengths) * u) * length;
            // (`lift1`: the look point raised or lowered over the shot, a tilt that follows the act.)
            if (cam.lift1 !== undefined) view.lift = (cam.lift ?? 0) + (cam.lift1 - (cam.lift ?? 0)) * u;
            // (A two-shot: `between` names the other's id prefix; the camera's target is the pair's middle, pulled back to
            // keep both in (`fit` × their distance apart, at least the plan's distance).)
            const mate = cam.between ? await page.evaluate((p) => window.__social.idOf(p), cam.between) : null;
            const pair = mate && id ? await page.evaluate(([a, b]) => [window.__social.look(a), window.__social.look(b)], [id, mate]) : null;
            if (pair && pair[0] && pair[1]) {
                const [a, b] = pair;
                view.target = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + (cam.lift ?? 0) + Math.max(a.length, b.length) * 0.3, z: (a.z + b.z) / 2};
                view.distance = Math.max(view.distance, Math.hypot(a.x - b.x, a.z - b.z) * (cam.fit ?? 1.6));
            } else if (steady) {
                const l = await page.evaluate((x) => window.__social.look(x), id);
                if (l) {
                    const fresh = l.middle && Math.hypot(l.middle.x - l.x, l.middle.z - l.z) < Math.max(2, l.length * 2) ? l.middle : null;
                    const raw = fresh ? {x: fresh.x, y: fresh.y + (cam.lift ?? 0), z: fresh.z} : {x: l.x, y: l.y + l.length * 0.3 + (cam.lift ?? 0), z: l.z};
                    if (!steady.pos) steady.pos = {...raw};
                    else {
                        // (far off the middle of the frame: catch up faster, up to 4x)
                        const off = Math.hypot(raw.x - steady.pos.x, raw.z - steady.pos.z) / Math.max(0.5, view.distance);
                        const tau = steady.tau / Math.min(4, 1 + Math.max(0, off - 0.18) * 12);
                        steady.pos = {x: damp(steady.pos.x, raw.x, steady.vel, "x", tau, 1 / fps), y: damp(steady.pos.y, raw.y, steady.vel, "y", tau * 2, 1 / fps), z: damp(steady.pos.z, raw.z, steady.vel, "z", tau, 1 / fps)};
                    }
                }
                view.target = steady.pos ? {...steady.pos} : undefined;
                view.lift = 0;
                view.ease = 1;
                if (!view.target) view.follow = id;
            } else if (id && cam.follow !== false) view.follow = id;
            else view.target = cam.target1 ? {x: cam.target.x + (cam.target1.x - cam.target.x) * u, y: cam.target.y + (cam.target1.y - cam.target.y) * u, z: cam.target.z + (cam.target1.z - cam.target.z) * u} : cam.target;
            if (fov0 && (cam.fov || cam.fov1)) {
                view.fov = (cam.fov ?? fov0) + ((cam.fov1 ?? cam.fov ?? fov0) - (cam.fov ?? fov0)) * u;
                view.distance *= Math.tan((fov0 * Math.PI) / 360) / Math.tan((view.fov * Math.PI) / 360);
            }
            if (director && view.target) {
                Object.assign(view, await director.frame(i, {target: view.target, distance: view.distance, polar: view.polar, azimuth: view.azimuth}, sightTest));
                view.ease = 1;
            }
            // (`speed` < 1: slow motion, the world moved on `speed`/30 s a frame.)
            const dtw = i === 0 ? 0 : speedAt(i) / fps;
            worldT += dtw;
            const act = await page.evaluate(([dt, v]) => window.__social.step(dt, v), [dtw, view]);
            if (plan.pickAt && i === plan.pickAt.frame) for (const [px, py] of plan.pickAt.points) console.log("PICK", px, py, JSON.stringify(await page.evaluate(([x, y]) => window.__social.pick(x, y), [px, py])));
            // (Every half second: what the star is doing, where it is, and where it and the plan's other cast (`cast`: id
            // prefixes, a rival, a mate) are on screen (x, y in -1..1 inside the frame; z < 1 in front of the eye).)
            if (i % (fps / 2) === 0) {
                const l = id ? await page.evaluate((x) => window.__social.look(x), id) : null;
                const on = id ? await page.evaluate((x) => window.__social.onScreen(x), id) : null;
                const others = [];
                for (const prefix of plan.cast ?? []) {
                    const other = await page.evaluate((p) => window.__social.idOf(p), prefix);
                    const ol = other ? await page.evaluate((x) => window.__social.look(x), other) : null;
                    const os = other ? await page.evaluate((x) => window.__social.onScreen(x), other) : null;
                    others.push(`${prefix} ${ol?.act ?? "-"} screen ${os ? `${os.x},${os.y},${os.z}` : "none"}`);
                }
                // (`occ`: a ray through the animal's middle on screen; 1 when something else is hit well before it: a tree,
                // a wall, a bank between the camera and the animal. `--occlusion` or a steady plan turns it on.)
                // (C34-VIRAL: `occ` is 1 when either test says hidden: the old pick from the eye, or the line of sight from
                // the animal to the eye (`clear`), which also catches an eye inside a wall. " sight p" = the share of the
                // animal's two sight rays that are blocked; " box x0,y0,x1,y1" = its body's box on screen.)
                let occ = "";
                if (on && l && (steady || process.argv.includes("--occlusion")) && Math.abs(on.x) <= 1 && Math.abs(on.y) <= 1 && on.z < 1) {
                    const hits = await page.evaluate(([px, py]) => window.__social.pick(px, py), [(on.x + 1) / 2 * frameW, (1 - on.y) / 2 * frameH]);
                    const first = hits[0]?.dist ?? Infinity;
                    const sight = (await page.evaluate((x) => window.__social.clear(x, ["eye"]), id))?.[0];
                    const hidden = first < on.d - Math.max(0.35, l.length * 0.7) || sight?.blocked;
                    occ = ` occ ${hidden ? 1 : 0} hit ${Number.isFinite(first) ? first.toFixed(2) : "-"} sight ${sight ? sight.part : "-"}`;
                }
                if (on?.box) occ += ` box ${on.box.join(",")}`;
                occ += ` w ${worldT.toFixed(2)}`;
                if (director?.cutSinceLog) { occ += " cut"; director.cutSinceLog = false; }
                if (director?.label()) occ += ` dir ${director.label()}`;
                acts.push(`${(i / fps).toFixed(1)} s: ${act ?? l?.act ?? "its day"}${l ? ` (${l.x.toFixed(1)}, ${l.y.toFixed(2)}, ${l.z.toFixed(1)}) shown ${l.shown}` : ""}${on ? ` screen ${on.x},${on.y},${on.z} d ${on.d}` : ""}${occ}${others.length ? ` | ${others.join(" | ")}` : ""}`);
            }
            const jpg = await page.screenshot({type: "jpeg", quality: 92});
            if (!enc.stdin.write(jpg)) await new Promise((r) => enc.stdin.once("drain", r));
        }
        enc.stdin.end();
        await done;
        writeFileSync(path.join(out, `${plan.name}-acts.txt`), acts.join("\n") + "\n");
        console.log(acts.join("\n"));
        console.log("wrote", raw);
    }
} finally {
    await browser.close();
    server.close();
}
