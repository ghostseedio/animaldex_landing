#!/usr/bin/env node
/**
 * A recorded Ark encounter (a hunt, an escape) filmed as a short film's takes (lane C34-VIRAL, owner 12-12): the replay
 * harness's page (`src/ark-scene/replay/harness-entry.ts`: the record's own event at its own time, its cast and acts,
 * exactly as /ark?record=1&replay=<id> plays it) with a FILM camera instead of the recorder's: one pass of the event per
 * take, each its own rig, all on the same clock (the replay is deterministic, so the takes cut together on time).
 *
 *   node scripts/ark-replay-film.mjs --data <dir: voyage.json + events.json> --out <dir> --event <id>
 *        [--takes wide,track,faceP,faceQ,slow] [--hour 9] [--size 1080x1920] [--seconds 40]
 *        [--haze 0.01] [--garden 0|1]   (fight coverage: tightP,tightQ,otsP,otsQ,contact; slow = contact at 1/4)
 *        [--anim all] [--catch contact] [--spar spar|grapple]   (C34-ANIM's layers: blood, contact catch, contest spar)
 *
 * Rigs (P = the event's first animal (the hunter in a meal, the prey in an escape: see `--lead`), Q = the other):
 *   wide   a high wide two-shot from the side of their line            two    a side-on two-shot at eye level, fitted to both
 *   track  low beside the lead at its own speed, a long lens (compression), leading into the other
 *   faceP  in front of P, close, low, on its face          faceQ  the same on Q
 *   slow   `track` at quarter speed (true slow motion, the world moved 1/120 s a frame) from 2 s before the catch/miss
 * Every rig goes through scripts/lib/camera-director.mjs (the line of sight to the rig's subject; a cut when blocked).
 * Writes <out>/<take>.mp4 (H.264, no audio), <out>/<take>-acts.txt (each half second: world t, each member's act, screen
 * place, occlusion), <out>/scout.json (the first pass: where everyone is, the act's moments).
 */
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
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
const data = path.resolve(arg("data", "."));
const out = path.resolve(arg("out", ""));
if (!out.startsWith("/Users/lennybeadle/AnimalDex-work/")) throw new Error(`out must be under AnimalDex-work: ${out}`);
mkdirSync(out, {recursive: true});
const event = arg("event", "");
const takes = arg("takes", "wide,track,faceP,faceQ,slow").split(",");
const hour = arg("hour", null);
const [W, H] = arg("size", "1080x1920").split("x").map(Number);
const maxSeconds = Number(arg("seconds", "40"));
const lead = arg("lead", "0"); // the index of the cast member most rigs follow
const FPS = 30;

const site = path.join(root, ".ark-golden", "replay-film");
mkdirSync(site, {recursive: true});
if (!process.argv.includes("--no-build")) await build({
    entryPoints: [path.join(root, "src/ark-scene/replay/harness-entry.ts")], outfile: path.join(site, "replay-scene.js"), bundle: true, format: "iife",
    platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("replay-film"), "process.env.ARK_GPU": JSON.stringify("webgl")},
    banner: {js: "var process = globalThis.process || {env: {}};"}, loader: {".json": "json"}, logLevel: "warning"
});
writeFileSync(path.join(site, "replay.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark replay film</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script>window.__ARK_WORLD__="v2"${process.argv.includes("--anim") ? `;globalThis.__arkAnim=${JSON.stringify(arg("anim", "all"))}` : ""}${process.argv.includes("--blood") ? ";globalThis.__arkSocialBlood=true" : ""}</script><script src="./replay-scene.js"></script></body></html>`);
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : url.pathname.startsWith("/data/") ? data : site;
    const rel = url.pathname.startsWith("/data/") ? url.pathname.slice(6) : path.normalize(url.pathname).replace(/^\/+/, "") || "replay.html";
    const file = path.join(folder, rel);
    if (!file.startsWith(folder) || !existsSync(file)) return void response.writeHead(404).end();
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
const flags = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"];
let browser;
try {
    browser = await chromium.launch({channel: "chrome", headless: true, args: flags});
} catch {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: flags});
}
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
const page = await (await browser.newContext({viewport: {width: W, height: H}, deviceScaleFactor: 1})).newPage();
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) log("page error:", m.text().slice(0, 300)); });
// (C34-ANIM's body layers on the film page: `--anim all` (blood, contact, react, …) or a list, e.g. "blood,react,contact";
// off live, films and sandbox only (owner 12-12: blood in every fight master). `--anim off` for the in-app cut.)
if (arg("anim", "") && arg("anim", "") !== "off") await page.addInitScript((v) => { globalThis.__arkAnim = v; }, arg("anim", ""));
await page.goto(`http://127.0.0.1:${server.address().port}/replay.html?quality=high`, {waitUntil: "domcontentloaded", timeout: 180000});
await page.waitForFunction(() => window.__replay?.ready || window.__replayError, null, {timeout: 600000, polling: 500});
const failed = await page.evaluate(() => window.__replayError ?? null);
if (failed) throw new Error(failed);
log("mounted", JSON.stringify(await page.evaluate(() => window.__replay.counts())));

// (A second prepare of the event on the same page starts its cast from where the last pass left them, running in to
// their places for the first seconds (seen 12-12: the wolf ran 38 m in for 7 s of every take after the scout). Every
// pass after the first is on a freshly loaded page, as the scout is.)
let passes = 0;
const fresh = async () => {
    if (passes++ === 0) return;
    await page.reload({waitUntil: "domcontentloaded", timeout: 180000});
    await page.waitForFunction(() => window.__replay?.ready || window.__replayError, null, {timeout: 600000, polling: 500});
    const bad = await page.evaluate(() => window.__replayError ?? null);
    if (bad) throw new Error(bad);
};
const prepare = async () => {
    await fresh();
    await page.evaluate(() => window.__replay.camera(null));
    await page.evaluate(() => window.__replay.lens(null));
    const p = await page.evaluate(([id, o]) => window.__replay.prepare(id, o), [event, {mount: "show", hour: hour === null ? null : Number(hour), nightGain: 1}]);
    // (its models: a few frames without time passing until nothing is loading)
    for (let k = 0; k < 60; k++) {
        const c = await page.evaluate(() => window.__replay.counts());
        if (!c.loading && k > 4) break;
        await page.evaluate(() => window.__replay.frame(0, 0));
        await page.waitForTimeout(500);
    }
    // (C34-ANIM's layers, needs `--anim` with "contact"/"all": `--catch contact` makes a meal's catch land only when the
    // hunter's drawn jaw or fore paw reaches the prey (owner 12-12: "appears caught when the predator is nowhere near");
    // a contest gets its kind's spar at the scout's fight start (`--spar spar|grapple`), the loser recoiling on contacts.)
    if (arg("catch", "") === "contact" && p.kind === "meal")
        log("catchOnContact", await page.evaluate(([a, b]) => { const an = window.__arkDebug?.anim; if (!an?.catchOnContact) return "no anim.catchOnContact"; an.catchOnContact(a, b, {die: true}); return "armed"; }, [p.cast[0].id, p.cast[1].id]));
    if (arg("spar", "") && p.kind === "contest" && sparAt !== null)
        log("pair", await page.evaluate(([a, b, kind, at, secs]) => { const an = window.__arkDebug?.anim; if (!an?.pair) return "no anim.pair"; an.hold?.(a, true); an.hold?.(b, true); an.pair(a, b, kind, {at, seconds: secs, seed: 1}); return `pair ${kind} at ${at.toFixed(2)} for ${secs.toFixed(1)} s`; }, [p.cast[0].id, p.cast[1].id, arg("spar", "spar"), sparAt, sparSeconds]));
    return p;
};
let sparAt = null, sparSeconds = 3;

// ---------- scout: the event once, no pictures, the recorder's own camera ----------
const prepared = await prepare();
log("event", event, prepared.kind, JSON.stringify(prepared.cast.map((m) => `${m.role}:${m.name}`)), "hook:", prepared.hook);
const scout = [];
let catchFrame = null, missFrame = null, contactFrame = null;
for (let f = 0; f < maxSeconds * FPS; f++) {
    const fr = await page.evaluate(() => window.__replay.frame(0, 1));
    const cast = await page.evaluate(() => window.__replay.cast());
    const acting = await page.evaluate(() => window.__replay.acting());
    if (catchFrame === null && acting?.meal?.catchAt > 0) catchFrame = f;
    if (contactFrame === null && arg("catch", "") === "contact") { const c = await page.evaluate(([a, b]) => window.__arkDebug?.anim?.caught?.(a, b) ?? null, [prepared.cast[0].id, prepared.cast[1].id]); if (c) contactFrame = f; }
    if (missFrame === null && acting?.escape?.missAt != null) missFrame = f;
    scout.push({f, t: fr.t, cast: cast.map((m) => [m.x, m.y, m.z, m.yaw, m.length, m.act, m.shown ? 1 : 0])});
    if (fr.done) break;
}
const n = scout.length;
// (The moment from what the cast does, not the act's plan: `catchAt` / `missAt` are known from the act's first frame.
// A catch: the hunter's first strike act (a leap, a lunge, a stoop) or, failing that, the first frame the two touch; a
// miss: the frame they are nearest. `--moment <frame>` overrides.)
{
    const STRIKE = /leap|lunge|pounce|strike|stoop|grab|seize|snap|bite/;
    const gapAt = (k) => { const [a, b] = scout[k].cast; return a && b && a[0] != null && b[0] != null ? Math.hypot(a[0] - b[0], a[2] - b[2]) : Infinity; };
    const touch = (k) => { const [a, b] = scout[k].cast; return gapAt(k) < ((a?.[4] ?? 1) + (b?.[4] ?? 1)) * 0.45; };
    const strikeF = scout.findIndex((fr) => STRIKE.test(String(fr.cast[0]?.[5] ?? "")));
    const touchF = scout.findIndex((_, k) => touch(k));
    if (catchFrame !== null) catchFrame = contactFrame ?? (strikeF >= 0 ? strikeF : touchF >= 0 ? touchF : null);
    if (missFrame !== null) { let best = 0; for (let k = 0; k < n; k++) if (gapAt(k) < gapAt(best)) best = k; missFrame = best; }
    // (A contest (two rivals' clash, `live-courts.ts`: walk, display, fight, the loser flees): the decisive moment is the
    // last shove, a third of a second before a rival first breaks off and flees; failing that, a second into the fight.)
    if (prepared.kind === "contest") {
        const fightF = scout.findIndex((fr) => fr.cast.some((m) => /fight|clash|spar|wrestle|butt|grapple/.test(String(m?.[5] ?? ""))));
        const fleeF = scout.findIndex((fr, k) => k > Math.max(0, fightF) && fr.cast.slice(1).some((m) => /flee|run/.test(String(m?.[5] ?? ""))));
        // (`--contest-moment break`: the decisive instant is the rival breaking away (12-12 iguanas: the "fight" never
        // touched: the rival sat up the rock face, so the break is the act, not a clinch nobody sees))
        catchFrame = arg("contest-moment", "") === "break" && fleeF > 0 ? Math.min(n - 1, fleeF + 4) : fleeF > 0 ? Math.max(0, fleeF - 10) : fightF >= 0 ? Math.min(n - 1, fightF + 30) : null;
        if (fightF >= 0) { sparAt = scout[fightF].t; sparSeconds = Math.max(1.5, ((fleeF > 0 ? fleeF : fightF + 90) - fightF) / FPS); }
        log("contest: fight", fightF, "flee", fleeF, "moment", catchFrame);
    }
    if (arg("moment")) catchFrame = Number(arg("moment"));
}
const moment = catchFrame ?? missFrame ?? Math.round(n * 0.6);
writeFileSync(path.join(out, "scout.json"), JSON.stringify({event, kind: prepared.kind, cast: prepared.cast, hook: prepared.hook, cues: prepared.cues, frames: n, catchFrame, missFrame, moment, scout}));
log("scout", n, "frames; catch", catchFrame, "miss", missFrame);

// ---------- rigs ----------
const damp = (cur, target, vel, key, tau, dt) => {
    const w = 2 / Math.max(0.05, tau), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = cur - target, temp = (vel[key] + w * change) * dt;
    vel[key] = (vel[key] - w * temp) * e;
    return target + (change + temp) * e;
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mem = (cast, i) => cast[Math.min(i, cast.length - 1)];
const P = Number(lead), Q = P === 0 ? 1 : 0;
/** A rig: (cast now, the line P→Q's bearing) → {target, distance, polar, azimuth, fov, subject}. */
const RIGS = {
    wide: (c) => { const a = mem(c, P), b = mem(c, Q); const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2}; const L = Math.max(a.length, b.length); const sep = Math.hypot(a.x - b.x, a.z - b.z); return {target: mid, distance: Math.max(7 * L, sep * 1.6), polar: 1.3, side: 1, fov: 40, subject: a.id}; },  // (16 L from 1.12 rad lost both in a forest: specks under leaves)
    two: (c) => { const a = mem(c, P), b = mem(c, Q); const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + Math.max(a.length, b.length) * 0.15, z: (a.z + b.z) / 2}; const L = Math.max(a.length, b.length); const sep = Math.hypot(a.x - b.x, a.z - b.z); return {target: mid, distance: Math.max(5 * L, sep * 1.7), polar: 1.45, side: 1, fov: 38, subject: a.id}; },
    track: (c) => { const a = mem(c, P), b = mem(c, Q); const lx = a.x + (b.x - a.x) * 0.3, lz = a.z + (b.z - a.z) * 0.3; return {target: {x: lx, y: a.y + a.length * 0.1, z: lz}, distance: 6.5 * a.length, polar: 1.53, side: 1, fov: 24, subject: a.id}; },
    faceP: (c) => { const a = mem(c, P); return {target: {x: a.x, y: a.y + a.length * 0.18, z: a.z}, distance: 2.4 * a.length, polar: 1.48, front: a.yaw, fov: 30, subject: a.id}; },
    faceQ: (c) => { const b = mem(c, Q); return {target: {x: b.x, y: b.y + b.length * 0.18, z: b.z}, distance: 2.6 * b.length, polar: 1.48, front: b.yaw, fov: 30, subject: b.id}; },
};
// (Coverage, coordinator 12-12: "the animals are tiny in frame … low, close, telephoto-compressed: faces, legs and contact
// filling 50–70 % of the frame". `distance` is framing at the scene's own lens (frame height ≈ 0.93 × distance at its
// 50°), so 1.1 L frames about a body length top to bottom; the long lens then stands the camera 4–5 L off, compressed.)
// (the cast's y is the body's MIDDLE (scene locate): the head is a little over it and forward. 12-12: 0.62 H over the middle
// aimed half a metre over the wolf, and on a 14° lens that is half the frame: the animal sank to its foot)
// (lying down (rest, lie, sleep), the middle is still the standing one: the head is under it, 12-12 the deer's face fell
// off the frame's foot)
const head = (a) => { const L = a.length ?? 1, H = a.height ?? L * 0.6; const low = /rest|lie|sleep|sit|dead|down/.test(a.act ?? ""); return {x: a.x + Math.sin(a.yaw ?? 0) * L * 0.32, y: a.y + H * (low ? -0.2 : 0.2), z: a.z + Math.cos(a.yaw ?? 0) * L * 0.32}; };
const bearing = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
Object.assign(RIGS, {
    // a 3/4 front close-up on each face, low
    tightP: (c) => { const a = mem(c, P); return {target: head(a), distance: 1.15 * a.length, polar: 1.52, front: wrap((a.yaw ?? 0) + 0.6), fov: 14, subject: a.id}; },
    tightQ: (c) => { const b = mem(c, Q); return {target: head(b), distance: 1.15 * b.length, polar: 1.52, front: wrap((b.yaw ?? 0) - 0.6), fov: 14, subject: b.id}; },
    // over one's shoulder onto the other's face: the long lens stacks them (the near one a soft edge of the frame)
    otsP: (c) => { const a = mem(c, P), b = mem(c, Q); return {target: head(b), distance: 1.5 * b.length, polar: 1.5, front: wrap(bearing(b, a) + 0.28), fov: 12, subject: b.id}; },
    otsQ: (c) => { const a = mem(c, P), b = mem(c, Q); return {target: head(a), distance: 1.5 * a.length, polar: 1.5, front: wrap(bearing(a, b) - 0.28), fov: 12, subject: a.id}; },
    // low and oblique on the pair (along the line more than across it, so they overlap and fill the tall frame)
    contact: (c) => { const a = mem(c, P), b = mem(c, Q); const L = Math.max(a.length, b.length); const sep = Math.hypot(a.x - b.x, a.z - b.z); const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + L * 0.08, z: (a.z + b.z) / 2}; return {target: mid, distance: Math.max(1.9 * L, 1.45 * sep + 1.8 * L), polar: 1.42, front: wrap(bearing(a, b) + Math.PI / 2 - 1.05), fov: 16, subject: a.id}; },
    // (the tall frame is only 0.52 of its height across: the pair framed by its spread across the lens, 27° off their line
    // so the bodies stack, not by the frame's height)
});
RIGS.slow = RIGS.contact;

async function film(take) {
    const rig = RIGS[take];
    if (!rig) throw new Error(`no rig ${take}`);
    await prepare();
    const slow = take === "slow";
    const startF = slow ? Math.max(0, moment - 60) : 0;
    // (`--after <s>`: the other takes stop that long after the moment (the edit's payoff and lesson need ~12 s): a third less to draw)
    const endF = slow ? Math.min(n, moment + 45) : arg("after", "") ? Math.min(n, moment + Math.round(Number(arg("after", "")) * FPS)) : n;
    // (slow: the world run on to 2 s before the moment without pictures, then 1/4 speed)
    for (let f = 0; f < startF; f++) await page.evaluate(() => window.__replay.frame(0, 1));
    const fov0 = await page.evaluate(() => window.__replay.lens(null));
    // (the film look's depth: `--haze <per metre>`, warm; default a light 0.01)
    await page.evaluate((d) => window.__replay.haze(d), Number(arg("haze", "0.01")));
    const raw = path.join(out, `${take}.mp4`);
    const enc = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(FPS), raw], {stdio: ["pipe", "ignore", "inherit"]});
    const done = new Promise((resolve, reject) => enc.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}`)))));
    const director = createDirector({log: (m) => log(`director ${take} ${m}`)});
    const acts = [], tmap = [], heads = {};
    const sm = {pos: null, vel: {x: 0, y: 0, z: 0, a: 0, d: 0}, az: null, dist: null};
    const step = slow ? 0.25 : 1;
    const frames = Math.round((endF - startF) / step);
    let side = null;
    for (let i = 0; i < frames; i++) {
        const cast = await page.evaluate(() => window.__replay.cast());
        if (cast.length < 1 || cast.some((m) => m.x === null)) {
            await page.evaluate((s) => window.__replay.frame(0, s), step);
            continue;
        }
        // (12-12: a walking animal's `yaw` is not where its drawn body points (the wolf slid along −1.47 while its yaw
        // said −0.88), so a "3/4 front" close-up framed its rump: on the move the heading is its travel, eased; at rest
        // it eases back to the yaw)
        for (const m of cast) {
            if (m.x == null) continue;
            const h = heads[m.id];
            if (!h) { heads[m.id] = {x: m.x, z: m.z, h: m.yaw ?? 0}; continue; }
            const dx = m.x - h.x, dz = m.z - h.z, moved = Math.hypot(dx, dz);
            const want = moved > (0.25 / FPS) * step ? Math.atan2(dx, dz) : (m.yaw ?? h.h);
            h.h = wrap(h.h + wrap(want - h.h) * (moved > (0.25 / FPS) * step ? 0.2 : 0.04));
            h.x = m.x; h.z = m.z;
            m.yaw = h.h;
        }
        // (12-12 the leap: the pair moved 4 m in 0.4 s and the damped camera trailed, both animals low-left at contact.
        // The replay is fixed and the scout holds every frame: the rig aims where the cast WILL be one damping time on,
        // which cancels the lag (a camera operator leading the action))
        const tauAim = take === "wide" ? 1.2 : /^(face|tight|ots)/.test(take) ? 0.35 : 0.5;
        const ahead = scout[Math.min(n - 1, Math.round(startF + i * step + tauAim * FPS * step))]?.cast;
        const aim = cast.map((m, k) => (ahead && ahead[k] && ahead[k][0] != null && m.x != null ? {...m, x: ahead[k][0], y: ahead[k][1], z: ahead[k][2]} : m));
        const r = rig(aim);
        // (side-on rigs: the side of the P→Q line the camera keeps all film long (picked once: no crossing the line))
        const a = mem(aim, P), b = mem(aim, Q);
        const line = Math.atan2(b.x - a.x, b.z - a.z);
        if (side === null) side = 1;
        const azWant = r.front !== undefined ? r.front : wrap(line + side * Math.PI / 2);
        const dt = (1 / FPS);
        const tau = take === "wide" ? 1.2 : /^(face|tight|ots)/.test(take) ? 0.35 : 0.5;
        if (!sm.pos) { sm.pos = {...r.target}; sm.az = azWant; sm.dist = r.distance; }
        sm.pos = {x: damp(sm.pos.x, r.target.x, sm.vel, "x", tau, dt), y: damp(sm.pos.y, r.target.y, sm.vel, "y", tau * 2, dt), z: damp(sm.pos.z, r.target.z, sm.vel, "z", tau, dt)};
        sm.az = sm.az + damp(0, wrap(azWant - sm.az), sm.vel, "a", tau * 2.5, dt);
        sm.dist = damp(sm.dist, r.distance, sm.vel, "d", tau * 1.5, dt);
        let view = {target: sm.pos, distance: sm.dist * Math.tan((fov0 * Math.PI) / 360) / Math.tan((r.fov * Math.PI) / 360), polar: r.polar, azimuth: sm.az};
        view = await director.frame(i, view, (vs) => page.evaluate(([id, v]) => window.__replay.clear(id, v), [r.subject, vs]));
        // (Never under the ground: on a hillside a low side-on eye goes into the slope, the picture the ground's white
        // underside. The eye raised (a smaller polar) until it stands 0.35 m over the ground drawn under it.)
        // (12-12 wolf on the hillside: a low long-lens eye 6 m off went into the slope and the old clamp raised it to straight
        // down. Now: at most ~20° up; still under, swing round the subject along the slope (±0.35 … ±π) at the asked
        // height; the polar and the swing smoothed so the camera glides, never jumps.)
        const want = await page.evaluate((v) => {
            const eye = (p, az) => ({x: v.target.x + v.distance * Math.sin(p) * Math.sin(az), y: v.target.y + v.distance * Math.cos(p), z: v.target.z + v.distance * Math.sin(p) * Math.cos(az)});
            const clear = (p, az) => { const e = eye(p, az), g = window.__replay.ground(e.x, e.z); return g === null || e.y >= g + 0.35; };
            for (let k = 0; k <= 4; k++) { const p = v.polar - k * 0.09; if (clear(p, v.azimuth)) return {dp: k * 0.09, da: 0}; }
            for (const da of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.8, -1.8, 2.4, -2.4, Math.PI]) for (let k = 0; k <= 4; k++) { const p = v.polar - k * 0.09; if (clear(p, v.azimuth + da)) return {dp: k * 0.09, da}; }
            for (let k = 5; k < 14; k++) { const p = Math.max(0.35, v.polar - k * 0.08); if (clear(p, v.azimuth)) return {dp: v.polar - p, da: 0}; }
            return {dp: v.polar - 0.35, da: 0};
        }, view);
        sm.dp = sm.dp === undefined ? want.dp : sm.dp + (want.dp - sm.dp) * (want.dp > sm.dp ? 0.5 : 0.08);
        sm.da = sm.da === undefined ? want.da : sm.da + wrap(want.da - sm.da) * 0.12;
        view = {...view, polar: view.polar - sm.dp, azimuth: wrap(view.azimuth + sm.da)};
        await page.evaluate((v) => window.__replay.camera(v), view);
        await page.evaluate((f) => window.__replay.lens(f), r.fov);
        // (the lens's path cleared of trunks and leaf cards to each of the cast's heads; `--garden 0` turns it off)
        if (arg("garden", "1") !== "0") await page.evaluate(([v, heads]) => {
            const e = {x: v.target.x + v.distance * Math.sin(v.polar) * Math.sin(v.azimuth), y: v.target.y + v.distance * Math.cos(v.polar), z: v.target.z + v.distance * Math.sin(v.polar) * Math.cos(v.azimuth)};
            return window.__replay.garden(e, heads, 0.5, 0.2);
        }, [view, cast.filter((m) => m.x != null).map(head)]);
        const fr = await page.evaluate((s) => window.__replay.frame(0.92, s), step);
        if (i % 15 === 0 || fr.done || (slow && i % 4 === 0)) tmap.push([+(i / FPS).toFixed(3), +fr.t.toFixed(3), await page.evaluate(() => { const c = window.__arkDebug?.clock?.(); return c ? +(c.worldMs / 1000).toFixed(3) : null; })]);
        if (i % 15 === 0) {
            const now = await page.evaluate(() => window.__replay.cast());
            const eyeNow = await page.evaluate(() => { const c = window.__arkDebug?.camera?.position; return c ? [c.x, c.y, c.z, window.__replay.ground(c.x, c.z), window.__replay.groundBy?.() ?? ""] : null; });
            // (`occ 1`: something solid between the lens and that member (the sight tests of `__replay.clear` from the camera
            // where it is): "shown" is only "in the frustum" (12-12 C34-HOOKS: a wolf behind a trunk was "shown true"))
            const occ = await page.evaluate((members) => members.map((m) => {
                const c = window.__arkDebug?.camera?.position;
                if (!c || m.x == null) return null;
                const t = {x: m.x, y: m.y + (m.length ?? 1) * 0.3, z: m.z};
                const dx = c.x - t.x, dy = c.y - t.y, dz = c.z - t.z, r = Math.max(0.05, Math.hypot(dx, dy, dz));
                const v = window.__replay.clear(m.id, [{target: t, distance: r, polar: Math.acos(Math.max(-1, Math.min(1, dy / r))), azimuth: Math.atan2(dx, dz)}]);
                return v && v[0] ? (v[0].blocked ? 1 : 0) : null;
            }), now);
            acts.push(`${(i / FPS).toFixed(1)} s: w ${fr.t.toFixed(2)} ${now.map((m, k) => `${m.role} ${m.act ?? "-"} screen ${m.screen ? m.screen.join(",") : "none"} shown ${m.shown}${occ[k] == null ? "" : ` occ ${occ[k]}`}`).join(" | ")}${director.cutSinceLog ? " cut" : ""}${director.label() ? ` dir ${director.label()}` : ""}${eyeNow ? ` eye ${eyeNow.slice(0, 3).map((n) => n.toFixed(2)).join(",")} g ${eyeNow[3] == null ? "-" : eyeNow[3].toFixed(2)} by ${eyeNow[4]} view ${view.distance.toFixed(2)},${view.polar.toFixed(2)},${view.azimuth.toFixed(2)}` : ""}`);
            director.cutSinceLog = false;
        }
        const comma = fr.image.indexOf(",");
        const jpg = Buffer.from(fr.image.slice(comma + 1), "base64");
        if (!enc.stdin.write(jpg)) await new Promise((res) => enc.stdin.once("drain", res));
        if (fr.done) break;
    }
    enc.stdin.end();
    await done;
    writeFileSync(path.join(out, `${take}-acts.txt`), acts.join("\n") + "\n");
    // (the body layer's contact/blow/catch/death/lunge/rear/spray log for the shared audio stem (C34-ANIM ark_audio), with the
    // take-second → world-second map to put each on the film's clock)
    const evs = await page.evaluate(() => { const an = window.__arkDebug?.anim; try { return an?.events ? an.events() : null; } catch (e) { return String(e); } });
    writeFileSync(path.join(out, `${take}-events.json`), JSON.stringify({take, slow: !!slow, cast: prepared.cast.map((m) => ({id: m.id, role: m.role, slug: m.slug ?? null, name: m.name ?? null})), tmap, events: evs}));
    log("wrote", raw, frames, "frames", slow ? `(slow from scout frame ${startF})` : "");
}

try {
    for (const take of takes) await film(take);
} finally {
    await browser.close();
    server.close();
}
