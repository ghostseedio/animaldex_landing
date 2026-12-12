#!/usr/bin/env node
/**
 * The tales' film stage (lane C34-TALES): builds `src/ark-scene/tales-entry.ts` into `.ark-golden/tales/` (gitignored),
 * serves it with the scene's art, and drives Chrome on the page's controlled clock.
 *
 *   node scripts/ark-tales/film.mjs probe  --stage <stage.json> --out <dir>
 *       scouts the stage: dry ground round the first one's home, the cast pinned at each candidate, every standard shot
 *       checked for a clear line of sight; writes <dir>/probe.json (the chosen centre and axis) and the stills of the
 *       performance layer (the same frame with a still face and a talking one).
 *   node scripts/ark-tales/film.mjs film   --stage <stage.json> --probe <probe.json> --perform <perform.json> --shots <shots.json> --out <dir>
 *       films every frame: the faces of the performance at that time, the camera on the shot's view (the director's
 *       ring when the line of sight is blocked); writes <dir>/frames/%05d.jpg and <dir>/qc.jsonl (per frame: the
 *       subject's head on screen, whether it is clear, each one's jaw).
 *
 * Camera grammar (the shot's `kind`): two (a two-shot on a diagonal, both faces), single:<i> (a medium close-up on one,
 * three-quarter front), close:<i> (a reaction close-up), low:<i> (from below its head, for size and menace), ots:<i>
 * (over the other's shoulder onto <i>), wide (the habitat, for the punchline). Each shot moves a little (a push-in, a
 * drift) and a held camera breathes; the wide cranes.
 */
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, appendFileSync, rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const mode = process.argv[2];
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "tales-out")));
const stagePath = path.resolve(arg("stage", ""));
const [W, H] = arg("size", "1080x1920").split("x").map(Number);
mkdirSync(out, {recursive: true});

const site = path.join(root, ".ark-golden", "tales");
mkdirSync(site, {recursive: true});
await build({
    entryPoints: [path.join(root, "src/ark-scene/tales-entry.ts")],
    outfile: path.join(site, "tales-scene.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    tsconfig: path.join(root, "tsconfig.json"),
    define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify("tales"), "process.env.ARK_GPU": JSON.stringify("webgl")},
    banner: {js: "var process = globalThis.process || {env: {}};"},
    jsx: "automatic",
    logLevel: "warning"
});
writeFileSync(path.join(site, "tales.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark tales</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./tales-scene.js"></script></body></html>`);
writeFileSync(path.join(site, "stage.json"), readFileSync(stagePath));
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const fromPublic = url.pathname.startsWith("/ark/");
    const folder = fromPublic ? path.join(root, "public") : site;
    const file = path.join(folder, path.normalize(url.pathname).replace(/^\/+/, "") || "tales.html");
    if (!file.startsWith(folder) || !existsSync(file)) {
        response.writeHead(404).end();
        return;
    }
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".json") ? "application/json" : "application/octet-stream";
    response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/tales.html?q=${arg("quality", "medium")}&closeup=${arg("closeup", "1")}&look=${arg("look", "1")}`;

const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
let browser;
try {
    browser = await chromium.launch({channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
} catch {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"]});
}
const context = await browser.newContext({viewport: {width: W, height: H}, deviceScaleFactor: 1});
const page = await context.newPage();
page.on("console", (m) => {
    const t = m.text();
    if (/\[tales\]|error|Error/.test(t) && !/favicon|404/.test(t)) console.log("page:", t.slice(0, 300));
});
await page.goto(base);
await page.waitForFunction(() => window.__talesReady || window.__talesError, null, {timeout: 300_000});
const err = await page.evaluate(() => window.__talesError ?? null);
if (err) throw new Error(err);

// ---------------- the camera grammar ----------------
const fov = await page.evaluate(() => window.__tales.fov());
const vfov = (fov * Math.PI) / 180;
const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (W / H));
/** The distance that fits `width` (m) across the frame (and `height` up it), with a margin. */
const fit = (width, height = 0, margin = 1.12) => Math.max(width / 2 / Math.tan(hfov / 2), height / 2 / Math.tan(vfov / 2)) * margin;
const azOf = (v) => Math.atan2(v.x, v.z);
const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z});
const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2});

/** The view of a shot at `u` (0..1 through it), before the director's offset. */
function shotView(info, shot, u) {
    const c = info.cast;
    const tw = {x: Math.sin(info.axis.rot), z: Math.cos(info.axis.rot)};
    const camSide = azOf(tw);
    const [kind, who] = shot.kind.split(":");
    const i = who === undefined ? 0 : Number(who);
    const me = c[i] ?? c[0];
    const other = c[i === 0 ? 1 : 0] ?? c[0];
    // (the framing size: its length, or for a small or upright one (a meerkat on sentry) its height, never under a size a
    // lens can hold without sitting in its fur)
    const sizeOf = (x) => Math.max(x.length, x.head && x.spot ? (x.head.y - x.spot.y) * 1.5 : 0, 0.45);
    const L = sizeOf(me);
    const facing = me.spot ? {x: Math.sin(me.spot.yaw), z: Math.cos(me.spot.yaw)} : tw;
    // (a held camera breathes: a slow drift of a few thousandths of a radian)
    const breathe = (k) => 0.004 * Math.sin(u * 3.1 + k) + 0.002 * Math.sin(u * 7.3 + 2 * k);
    if (kind === "two") {
        // (round 2: a tall frame filled by depth. On a diagonal from the bigger one's side (it nearer the lens, so the
        // size gap reads: from the small one's side a fox read as big as the wolf twice its length), looking down a
        // little (polar 1.3) so the far one rises up the frame instead of spreading across it (side on, a tall frame held
        // both tiny); aimed between their bodies, leaning to the small one, the one the story is usually about)
        const a = c[0].head;
        const b = (c[1] ?? c[0]).head;
        const bigI = (c[1] ?? c[0]).length > c[0].length ? 1 : 0;
        const big = bigI ? b : a;
        const small = bigI ? a : b;
        const spanL = Math.max(sizeOf(c[0]), sizeOf(c[1] ?? c[0]));
        const sB = (c[bigI] ?? c[0]).spot ?? big;
        const sS = (c[1 - bigI] ?? c[0]).spot ?? small;
        const t = {x: sB.x * 0.45 + sS.x * 0.55, y: big.y * 0.4 + small.y * 0.6, z: sB.z * 0.45 + sS.z * 0.55};
        const near = (az) => Math.hypot(t.x + Math.sin(az) * 5 - big.x, t.z + Math.cos(az) * 5 - big.z);
        const off = near(camSide + 0.7) < near(camSide - 0.7) ? 0.7 : -0.7;
        const az = camSide + off + breathe(2);
        const perp = Math.abs((sB.x - sS.x) * Math.cos(az) - (sB.z - sS.z) * Math.sin(az));
        const d = fit(perp + spanL * 0.8, spanL * 1.0, 1.0) * (1.04 - 0.06 * u);
        return {target: {x: t.x, y: t.y - spanL * 0.1, z: t.z}, distance: Math.max(d, spanL * 1.6), polar: 1.3 + breathe(1), azimuth: az};
    }
    if (kind === "wide") {
        const ctr = info.cast.reduce((s, x) => ({x: s.x + x.head.x / c.length, y: s.y + x.head.y / c.length, z: s.z + x.head.z / c.length}), {x: 0, y: 0, z: 0});
        const spanL = Math.max(...c.map(sizeOf));
        const sep = Math.max(...c.map((x) => Math.hypot(x.head.x - ctr.x, x.head.z - ctr.z))) * 2 + spanL;
        // (the group across a tall frame, a little above them: the place they stand in reads, and so do they)
        const d = Math.max(fit(sep * 1.15, spanL * 2.6), spanL * 3) * (1 + 0.08 * u);
        return {target: {x: ctr.x, y: ctr.y - spanL * 0.1, z: ctr.z}, distance: d, polar: 1.34 - 0.05 * u, azimuth: camSide - 0.25 * (shot.side ?? 1) + 0.12 * u};
    }
    const h = me.head;
    const faceAz = azOf(facing);
    // (three-quarter front: between its facing and the camera's side)
    let dAz = camSide - faceAz;
    while (dAz > Math.PI) dAz -= 2 * Math.PI;
    while (dAz < -Math.PI) dAz += 2 * Math.PI;
    // (a single sits near the listener's eyeline: from this one's head toward the other's, a little to the camera's side,
    // so a speaker looking at whom it talks to looks almost into the lens; the 180-degree line is kept: always that side)
    const eyeAz = c.length > 1 ? azOf(sub(other.head, h)) : faceAz;
    let dEye = camSide - eyeAz;
    while (dEye > Math.PI) dEye -= 2 * Math.PI;
    while (dEye < -Math.PI) dEye += 2 * Math.PI;
    // (round 2: a full three-quarter, 0.6 rad off its eyeline: a head-on lens flattens a muzzle (the leopard's read melted),
    // the three-quarter shows its shape and still both eyes)
    const threeQ = eyeAz + Math.sign(dEye || 1) * 0.6;
    // (round 3: a low head's shot (`eye`: a sleeper, or a big one looking down at a small partner): the lens at its eye
    // height, 1.2-2 m in front of its face, looking slightly up at it. Its face is found from the ground, not the drawn
    // head: the body layer's crouch and the head dip are drawn on the GPU, so the measured head sits up at its crown and
    // a level lens aimed there looked down on its back)
    if ((kind === "single" || kind === "close") && shot.eye) {
        const g = me.spot?.y ?? h.y - L * 0.3;
        const fy = Math.min(h.y, g + me.length * (shot.eye === "awake" ? 0.3 : 0.17));
        // (round 3b: headroom: the aim a little above the face and the lens a little further back, so the top of a big
        // head is not cut by the frame)
        const f = {x: h.x + facing.x * me.length * 0.06, y: fy + me.length * 0.05, z: h.z + facing.z * me.length * 0.06};
        const dist = Math.min(2.4, Math.max(1.4, fit(me.length * (kind === "close" ? 0.32 : 0.45), me.length * 0.4, 1.0) * 1.2)) * (1.04 - 0.06 * u);
        return {target: f, distance: dist, polar: 1.7 + breathe(3), azimuth: faceAz + Math.sign(dAz || 1) * 0.35 + breathe(4)};
    }
    // (round 3: the rear-up from the front side, back far enough for all of it standing: its face and its raised paws,
    // aimed at its chest when up, not the old low lens under its belly)
    // (round 3b: only a big animal's rear-up (a bear's, standing a body length tall): a fox's or a badger's barely lifts,
    // and the wider frame only made it smaller)
    if (kind === "single" && shot.rear && me.length >= 1.2) {
        const g = me.spot?.y ?? h.y - L * 0.3;
        const s0 = me.spot ?? h;
        const t = {x: s0.x + facing.x * me.length * 0.15, y: g + me.length * 0.5, z: s0.z + facing.z * me.length * 0.15};
        return {target: t, distance: fit(me.length * 0.9, me.length * 1.15, 1.08) * (1.03 - 0.04 * u), polar: 1.52 + breathe(3), azimuth: faceAz + Math.sign(dAz || 1) * 0.6 + breathe(4)};
    }
    if (kind === "single") return {target: {x: h.x, y: h.y - L * 0.08, z: h.z}, distance: fit(L * 0.7, L * 0.62, 1.0) * (1.05 - 0.07 * u), polar: 1.48 + breathe(3), azimuth: threeQ + breathe(4)};
    if (kind === "close") return {target: {x: h.x, y: h.y - L * 0.03, z: h.z}, distance: fit(L * 0.4, L * 0.34, 1.0) * (1.03 - 0.05 * u), polar: 1.52 + breathe(5), azimuth: threeQ + breathe(6)};
    if (kind === "low") return {target: {x: h.x, y: h.y - L * 0.06, z: h.z}, distance: fit(L * 0.8, L * 0.7, 1.0) * (1.04 - 0.06 * u), polar: 1.68, azimuth: threeQ + 0.05 * u};
    if (kind === "ots") {
        const v = sub(other.head, h);
        const dist = Math.hypot(v.x, v.z);
        return {target: {x: h.x, y: h.y - L * 0.05, z: h.z}, distance: dist + other.length * 0.7, polar: 1.44 + breathe(7), azimuth: azOf(v) + 0.22 * Math.sign(dAz || 1) + breathe(8)};
    }
    throw new Error(`unknown shot ${shot.kind}`);
}
/** The subject of a shot (whose line of sight the director keeps clear). */
const subjectOf = (shot) => (shot.kind.includes(":") ? Number(shot.kind.split(":")[1]) : null);

const RING = [];
for (const daz of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.1, -1.1])
    for (const ds of [1, 0.8, 1.25])
        for (const dpol of [0, -0.12, 0.1]) if (daz || ds !== 1 || dpol) RING.push({daz, ds, dpol, cost: Math.abs(daz) + Math.abs(1 - ds) * 1.2 + Math.abs(dpol) * 1.5});
RING.sort((a, b) => a.cost - b.cost);
const withOff = (v, o) => ({target: v.target, distance: v.distance * o.ds, polar: Math.min(1.85, Math.max(0.5, v.polar + o.dpol)), azimuth: v.azimuth + o.daz});

/** The director: the cheapest offset of the ring with every subject's line of sight clear at the shot's start, middle and end. */
async function direct(info, shot) {
    const who = subjectOf(shot);
    const subjects = who === null ? info.ids.slice(0, 2) : [info.ids[who]];
    const views = [0, 0.5, 1].map((u) => shotView(info, shot, u));
    const test = async (o) => {
        for (const id of subjects) {
            const rs = await page.evaluate(([x, vs]) => window.__tales.clear(x, vs), [id, views.map((v) => withOff(v, o))]);
            if (rs.some((r) => r.blocked || r.under)) return rs.find((r) => r.blocked || r.under);
        }
        return null;
    };
    const first = await test({daz: 0, ds: 1, dpol: 0});
    if (!first) return {off: {daz: 0, ds: 1, dpol: 0}, why: null};
    for (const o of RING) if (!(await test(o))) return {off: o, why: `${first.what || "ground"} at ${first.at}`};
    return {off: {daz: 0, ds: 1, dpol: 0}, why: `blocked (${first.what}) and no clear view in the ring`, blocked: true};
}

// ---------------- modes ----------------
const STANDARD = [{kind: "two"}, {kind: "single:0"}, {kind: "single:1"}, {kind: "wide"}, {kind: "close:0"}, {kind: "close:1"}];

if (mode === "probe") {
    const stageJson = JSON.parse(readFileSync(stagePath, "utf8"));
    const cands = await page.evaluate(([n, c]) => window.__tales.candidates(n, c), [Number(arg("candidates", "16")), stageJson.centre ?? null]);
    console.log("candidates", cands.length);
    let best = null;
    for (const c of cands) {
        for (const rot of [0, 1.05, 2.1, 3.14, 4.19, 5.24]) {
            const info0 = await page.evaluate(([cc, r]) => window.__tales.place(cc, r), [c, rot]);
            const info = {...info0, ids: info0.cast.map((x) => x.id)};
            let score = 0;
            const notes = [];
            // (each one drawn where it was pinned, standing on the ground there: not still walking over, not inside a rock)
            const where = await page.evaluate(() => window.__tales.where());
            const off = where.map((w) => {
                const o = w.origin ?? w.at;
                return o && w.at && w.spot ? Math.hypot(o.x - w.spot.x, o.z - w.spot.z) + Math.abs(w.at.ground - w.spot.y) : 99;
            });
            if (off.some((d, k) => d > Math.max(0.35, info.cast[k].length * 0.25))) {
                console.log(`centre ${c.x},${c.z} rot ${rot}: not taken up (${off.map((d) => d.toFixed(2)).join(", ")} m off)`);
                continue;
            }
            for (const shot of STANDARD) {
                const d = await direct(info, shot);
                const pen = d.blocked ? 10 : d.why ? 1 + d.off.cost : 0;
                score += pen;
                if (d.why) notes.push(`${shot.kind}: ${d.why}`);
            }
            // (level ground under the pair: the heights of the two spots)
            const ys = info.cast.map((x) => x.spot?.y ?? 0);
            score += Math.abs(ys[0] - (ys[1] ?? ys[0])) * 4;
            console.log(`centre ${c.x},${c.z} rot ${rot}: score ${score.toFixed(2)} ${notes.join("; ")}`);
            if (!best || score < best.score) best = {centre: c, rot, score, notes};
            if (score === 0) break;
        }
        if (best?.score === 0) break;
    }
    if (!best) throw new Error("no stage found");
    const info0 = await page.evaluate(([cc, r]) => window.__tales.place(cc, r), [best.centre, best.rot]);
    const info = {...info0, ids: info0.cast.map((x) => x.id)};
    writeFileSync(path.join(out, "probe.json"), JSON.stringify({...best, info, fov}, null, 1));
    // The performance layer's before and after: each one's close-up and the two-shot with a still face, then talking (jaw
    // open, the emotion's lids, looking at the other).
    for (const shot of [{kind: "two"}, {kind: "close:0"}, {kind: "close:1"}]) {
        const d = await direct(info, shot);
        const view = withOff(shotView(info, shot, 0.5), d.off);
        for (const [label, faces] of [
            ["still", {}],
            ["talk", Object.fromEntries(info.ids.map((id, k) => [id, {jaw: k === 0 ? 0.85 : 0, lids: k === 0 ? 0.05 : 0.4, look: info.ids[k === 0 ? 1 : 0], yaw: 0, pitch: k === 0 ? 0.06 : 0.1, weight: 0.9}]))]
        ]) {
            await page.evaluate(([v, f]) => window.__tales.frame(0.001, v, f), [view, faces]);
            await page.evaluate(([v, f]) => window.__tales.frame(0.001, v, f), [view, faces]);
            writeFileSync(path.join(out, `perf-${label}-${shot.kind.replace(":", "")}.jpg`), await page.screenshot({type: "jpeg", quality: 92}));
        }
    }
    console.log("probe", JSON.stringify({centre: best.centre, rot: best.rot, score: best.score}));
} else if (mode === "film") {
    const probe = JSON.parse(readFileSync(path.resolve(arg("probe")), "utf8"));
    const perform = JSON.parse(readFileSync(path.resolve(arg("perform")), "utf8"));
    const shots = JSON.parse(readFileSync(path.resolve(arg("shots")), "utf8"));
    const fps = perform.fps;
    const info0 = await page.evaluate(([cc, r]) => window.__tales.place(cc, r), [probe.centre, probe.rot]);
    const info = {...info0, ids: info0.cast.map((x) => x.id)};
    // (the performance's cast as the page's ids, in the stage's order)
    const idOf = (k) => info.ids[k];
    const map = (x) => (typeof x === "number" ? idOf(x) : x);
    const input = {cast: info.ids, fps, duration: perform.duration, lines: perform.lines.map((l) => ({...l, who: map(l.who), to: l.to === null || l.to === undefined ? null : map(l.to)})), jaws: Object.fromEntries(Object.entries(perform.jaws ?? {}).map(([k, v]) => [map(/^\d+$/.test(k) ? Number(k) : k), v])), rms: Object.fromEntries(Object.entries(perform.rms ?? {}).map(([k, v]) => [map(/^\d+$/.test(k) ? Number(k) : k), v]))};
    console.log("jaws", JSON.stringify(await page.evaluate((x) => window.__tales.perform(x), input)));
    const frames = path.join(out, "frames");
    rmSync(frames, {recursive: true, force: true});
    mkdirSync(frames, {recursive: true});
    const qc = path.join(out, "qc.jsonl");
    writeFileSync(qc, "");
    const n = Math.round(perform.duration * fps);
    // (each shot framed and directed at its start, on the cast as drawn then: a head that rose (a meerkat up on sentry)
    // or dropped since the placing is framed where it is)
    const offs = [];
    const infos = [];
    let shotK = -1;
    const began = Date.now();
    for (let f = 0; f < n; f++) {
        const t = f / fps;
        const k = Math.max(0, shots.findIndex((s) => t >= s.t0 && t < s.t1));
        const s = shots[k];
        if (k !== shotK) {
            shotK = k;
            const i1 = await page.evaluate(() => window.__tales.info());
            infos[k] = {...i1, ids: info.ids};
            // (the set dressed for this shot: flora out of the lens's path, before the director tests its sight lines)
            const subs = subjectOf(s) === null ? info.ids.slice(0, 2) : [info.ids[subjectOf(s)]];
            const base = [0, 0.5, 1].map((uu) => shotView(infos[k], s, uu));
            await page.evaluate(([vs, ss]) => window.__tales.clearPath(vs, ss), [base, subs]);
            offs[k] = await direct(infos[k], s);
            if (offs[k].off.daz || offs[k].off.dpol || offs[k].off.ds !== 1) await page.evaluate(([vs, ss]) => window.__tales.clearPath(vs, ss), [base.map((v) => withOff(v, offs[k].off)), subs]);
            if (offs[k].why) console.log(`director: ${s.kind} at ${s.t0}s: ${offs[k].why}; offset ${JSON.stringify(offs[k].off)}`);
        }
        const u = Math.min(1, Math.max(0, (t - s.t0) / Math.max(s.t1 - s.t0, 0.01)));
        const view = withOff(shotView(infos[k], s, u), offs[k].off);
        const faces = await page.evaluate(([tt, dt, v]) => window.__tales.frameAt(tt, dt, v), [t, f === 0 ? 0.001 : 1 / fps, view]);
        writeFileSync(path.join(frames, `${String(f).padStart(5, "0")}.jpg`), await page.screenshot({type: "jpeg", quality: 90}));
        const who = subjectOf(s);
        const on = {};
        for (const [i, id] of info.ids.entries()) on[i] = await page.evaluate((x) => window.__tales.onScreen(x), id);
        appendFileSync(qc, JSON.stringify({f, t: +t.toFixed(3), shot: s.kind, subject: who, on, jaw: Object.fromEntries(info.ids.map((id, i) => [i, faces[id]?.jaw ?? 0])), lids: Object.fromEntries(info.ids.map((id, i) => [i, faces[id]?.lids ?? 0])), blocked: Boolean(offs[k].blocked)}) + "\n");
        if (f % 60 === 0) console.log(`frame ${f}/${n} (${((Date.now() - began) / 1000).toFixed(0)} s)`);
    }
    console.log("filmed", n, "frames");
    console.log("lamps hidden", await page.evaluate(() => window.__tales.lamps?.() ?? 0));
    console.log("skins", JSON.stringify(await page.evaluate(() => window.__tales.skins?.() ?? [])));
} else if (mode === "where") {
    const c = JSON.parse(arg("at", "null"));
    const info = await page.evaluate(([cc, r]) => window.__tales.place(cc, r), [c, 0]);
    // (`--look k`: close on cast k's spot instead of the whole set)
    const lk = arg("look", null);
    const sp = lk === null ? null : info.cast[Number(lk)].spot;
    const view = sp ? {target: {x: sp.x + Number(arg("dx", "0")), y: sp.y + 0.3, z: sp.z}, distance: Number(arg("dist", "3")), polar: 1.2, azimuth: 0} : {target: {x: c.x, y: info.cast[0].spot.y + 1, z: c.z}, distance: 9, polar: 1.3, azimuth: 0};
    for (let i = 0; i < 30; i++) await page.evaluate(([v]) => window.__tales.frame(0.05, v, {}), [view]);
    console.log(JSON.stringify(await page.evaluate(() => window.__tales.where()), null, 0));
    console.log(JSON.stringify(await page.evaluate(() => window.__tales.info()), null, 0));
    // (`--eval js`: a development probe run in the page after the placing)
    if (arg("eval", null)) console.log("eval", JSON.stringify(await page.evaluate(arg("eval", null))));
    writeFileSync(path.join(out, "where.jpg"), await page.screenshot({type: "jpeg", quality: 80}));
} else if (mode === "face") {
    // (the face layer on one animal, for its before and after: jaw shut and open, lids, the head turned each way)
    const probe = JSON.parse(readFileSync(path.resolve(arg("probe")), "utf8"));
    const info0 = await page.evaluate(([cc, r]) => window.__tales.place(cc, r), [probe.centre, probe.rot]);
    const info = {...info0, ids: info0.cast.map((x) => x.id)};
    const i = Number(arg("who", "0"));
    // (`--kind single --eye 1|awake --rear 1`: a film shot's framing instead of the close-up, to check it in one load)
    const eyeArg = arg("eye", null);
    const view = shotView(info, {kind: `${arg("kind", "close")}:${i}`, eye: eyeArg === null ? undefined : eyeArg === "1" ? true : eyeArg, rear: arg("rear", null) === "1"}, 0.5);
    await page.evaluate(([vs, ss]) => window.__tales.clearPath(vs, ss), [[view], [info.ids[i]]]);
    // (a probe's own script run before the stills: tint or hide a mesh to name it)
    if (arg("pre", null)) console.log("pre", JSON.stringify(await page.evaluate(arg("pre", null))));
    const tests = JSON.parse(arg("tests", '[["shut",0,0.05,0,0],["open",1,0.05,0,0],["lids",0,0.5,0,0],["left",0,0.05,0.6,0],["right",0,0.05,-0.6,0]]'));
    // (a test may carry a camera offset: [label, jaw, lids, yaw, pitch, dAzimuth, dPolar, distanceScale])
    // (looking at its partner, as it does talking in the film)
    const partner = info.ids.find((x) => x !== info.ids[i]) ?? null;
    for (const [label, jaw, lids, yaw, pitch, daz = 0, dpol = 0, ds = 1] of tests) {
        const faces = {[info.ids[i]]: {jaw, lids, look: partner, yaw, pitch, weight: 0.9}};
        const v = withOff(view, {daz, dpol, ds});
        for (let k = 0; k < 12; k++) await page.evaluate(([vv, f]) => window.__tales.frame(0.03, vv, f), [v, faces]);
        writeFileSync(path.join(out, `face-${i}-${label}.jpg`), await page.screenshot({type: "jpeg", quality: 92}));
    }
    console.log("rig", JSON.stringify(await page.evaluate(() => window.__tales.where())));
    console.log("lamps hidden", await page.evaluate(() => window.__tales.lamps?.() ?? 0));
    console.log("skins", JSON.stringify(await page.evaluate(() => window.__tales.skins?.() ?? [])));
    if (arg("eval", null)) console.log("eval", JSON.stringify(await page.evaluate(arg("eval", null))));
} else if (mode === "gesture") {
    // (the body layer's gestures on one animal, each from still: a still frame, then its peak, for the before and after)
    const probe = JSON.parse(readFileSync(path.resolve(arg("probe")), "utf8"));
    const info0 = await page.evaluate(([cc, r]) => window.__tales.place(cc, r), [probe.centre, probe.rot]);
    const info = {...info0, ids: info0.cast.map((x) => x.id)};
    const i = Number(arg("who", "0"));
    const partner = info.ids.find((x) => x !== info.ids[i]) ?? null;
    // (`--rear 1`: the film's rear-up framing, to check it)
    const view = arg("rear", null) === "1" ? shotView(info, {kind: `single:${i}`, rear: true}, 0.5) : withOff(shotView(info, {kind: `single:${i}`}, 0.5), {daz: 0, dpol: 0, ds: 1.35});
    await page.evaluate(([vs, ss]) => window.__tales.clearPath(vs, ss), [[view], [info.ids[i]]]);
    const still = {jaw: 0, lids: 0.05, look: partner, yaw: 0, pitch: 0, weight: 0.9};
    for (const g of JSON.parse(arg("gestures", '["rear_up","lean_in","recoil","sulk","bow","turn_away"]'))) {
        for (let k = 0; k < 40; k++) await page.evaluate(([v, f]) => window.__tales.frame(0.05, v, f), [view, {[info.ids[i]]: still}]);
        writeFileSync(path.join(out, `gesture-${i}-${g}-0.jpg`), await page.screenshot({type: "jpeg", quality: 90}));
        const peak = g === "turn_away" ? 40 : g === "recoil" ? 6 : 16;
        for (let k = 0; k < peak; k++) await page.evaluate(([v, f, u]) => window.__tales.frame(0.05, v, f), [view, {[info.ids[i]]: {...still, cue: {name: g, u: k === 0 ? 0 : 0.5}}}, k]);
        writeFileSync(path.join(out, `gesture-${i}-${g}-1.jpg`), await page.screenshot({type: "jpeg", quality: 90}));
        if (g === "turn_away") await page.evaluate(() => window.__tales.place && true);
    }
    console.log("anim", JSON.stringify(await page.evaluate(() => window.__arkDebug.anim?.switches?.() ?? null)));
    if (arg("eval", null)) console.log("eval", JSON.stringify(await page.evaluate(arg("eval", null))));
} else throw new Error("mode: probe | film | where | face | gesture");
await browser.close();
server.close();
