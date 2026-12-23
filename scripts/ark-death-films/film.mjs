#!/usr/bin/env node
/**
 * One death (or escape) of the Ark's record as a short vertical film (lane DEATH-FILM):
 *
 *   node --env-file=<.env> scripts/ark-death-films/film.mjs --events <voyage_events id>@<ISO>[,…] --voyage <voyage.json> --out <dir>
 *        [--size 1080x1920] [--as fight]
 *
 * The scene's live layers act the event as the engine recorded it (the same two, the place, the time, the light); a small
 * pass sees who is where when, then each cut's bearing is chosen, then it is filmed. Writes <id>.silent.mp4 (the job adds
 * the place's sound), <id>.jpg (its poster), <id>.json (what it shows and how each shot was checked) and a strip to look
 * at. No words in the picture.
 */
import {spawn, execFileSync} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {openDeathStage} from "./stage.mjs";
import {castVoyage, filmPlay, rowsAround} from "./record.mjs";
import {alone, askedBearing, FIGHT_S, FPS, momentsOf, pathOf, SEEN_LEAST, liftOf, seenShare, shotsOf} from "./plan.mjs";

/** A night's act reads as by moonlight: the camera's exposure and fill, over the replay's own (the hour and the world stay). */
const NIGHT_GAIN = 1.7;
const SETTLE = 30;
/** A film's mean light (0 to 255), a look every fifth of a second. */
function lightOf(file) {
    const told = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-vf", "fps=5,scale=54:96,format=gray", "-f", "rawvideo", "-"], {maxBuffer: 1 << 26});
    return told.length ? told.reduce((sum, n) => sum + n, 0) / told.length : 255;
}
const SMALL = {width: 270, height: 480};
const slim = (cast) => Object.fromEntries(cast.map((c) => [c.id, {x: c.x, y: c.y, z: c.z, yaw: c.yaw, length: c.length, height: c.height, act: c.act, shown: c.shown, hidden: c.hidden}]));

const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, typeof a[n] === "number" && typeof b?.[n] === "number" ? a[n] + (b[n] - a[n]) * k : a[n]]));
function between(views, i) {
    const at = Math.floor(i), k = i - at, a = views[at], b = views[Math.min(at + 1, views.length - 1)];
    return {...mix(a, b, k), target: mix(a.target, b.target, k)};
}
function castBetween(scout, i) {
    const f = Math.min(Math.max(i, 0), scout.length - 1), at = Math.floor(f), next = scout[Math.min(at + 1, scout.length - 1)].cast;
    return Object.fromEntries(Object.entries(scout[at].cast).map(([id, c]) => [id, mix(c, next[id], f - at)]));
}

/** Films one event on an open stage; returns its account ({ok:false, why} when it cannot be shown truly). */
export async function filmEvent({stage, event, at, voyage, as = null, env = process.env, out, size = {width: 1080, height: 1920}, log = () => {}}) {
    const started = Date.now();
    const rows = await rowsAround(env, at);
    const play = filmPlay(rows, event);
    if (!play) return {ok: false, why: "no_record"};
    // (`as`: a demonstration by hand only, never the job's: a real hurt filmed as a lost fight while there is no fight death.)
    if (as) play.kind = as;
    const data = {voyage: castVoyage(voyage, play), events: {events: play.rows}};
    const {page} = stage;
    const begin = async (sz) => {
        await stage.load(data, sz);
        const p = await page.evaluate(([id, nightGain]) => window.__replay.prepare(id, {mount: "show", hour: null, nightGain}), [String(play.row.id), NIGHT_GAIN]);
        if (play.swats) await page.evaluate((rows) => window.__replay.swatted(rows), play.swats);
        // (The film holds the lens itself: the recorder's own cutaway (its near plane out to its subject, `replay/shot.ts`
        // cone) sliced a heron open in a close-up. `closest`: the eye may come within centimetres of a beetle.)
        await page.evaluate(([fallAt, victim, apart]) => {
            const h = window.__replay.handle;
            const cut = h.setNearCut.bind(h);
            h.setNearCone?.(null);
            h.setGroundClear?.(null);
            h.setNearCut = h.setNearCone = h.setGroundClear = () => undefined;
            window.__lensFree = () => cut(null, 0.03);
            // (One frame on; at `fallAt` the fight's loser falls where it stands: the scene's own dying act, of wounds.)
            let count = 0, ready = 0;
            window.__step = (quality, step = 1) => {
                const R = window.__replay;
                if (fallAt !== null && count === fallAt) {
                    const loser = R.cast().find((c) => c.id === victim.id);
                    h.clearLiveActs?.();
                    h.addDeaths?.([{key: `fall:${victim.id}`, animal: victim, // (Its last sway and its fall: the layer's six seconds of weakening are for old age.)
                        t0: window.__arkDebug.clock().worldMs / 1000 - 6, at: {x: loser.x, z: loser.z}, cause: "wounds"}]);
                }
                count += step;
                return R.frame(quality, step);
            };
            // How much of the picture an animal really fills: the picture with it and without it, small, compared (its place
            // on the screen says nothing of the grass or the ground in front of it). Null: not drawn as a body of its own.
            const small = Object.assign(document.createElement("canvas"), {width: 108, height: 192});
            const pen = small.getContext("2d", {willReadFrequently: true});
            const look = () => {
                window.__replay.frame(0, 0.001);
                const from = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
                pen.drawImage(from, 0, 0, 108, 192);
                return pen.getImageData(0, 0, 108, 192).data;
            };
            window.__pixels = (ids) => {
                const entries = window.__arkDebug.entries();
                const whole = look();
                return Object.fromEntries(ids.map((id) => {
                    // (Its body's meshes: those that hold an instance where it was last drawn.)
                    // (One that dies is in the scene twice: as it lived, no longer drawn, and as it falls.)
                    const drawn = [...entries].filter((e) => e.animal.id === id && e.drawn?.m).map((e) => e.drawn.m);
                    const meshes = [];
                    if (drawn.length) window.__arkDebug.scene.traverse((o) => {
                        if (!o.isInstancedMesh || !o.visible) return;
                        const a = o.instanceMatrix.array;
                        for (let k = 0; k < o.count; k++) for (const m of drawn) if (Math.abs(a[k * 16 + 12] - m[12]) + Math.abs(a[k * 16 + 13] - m[13]) + Math.abs(a[k * 16 + 14] - m[14]) < 0.002) { meshes.push(o); return; }
                    });
                    if (!meshes.length) return [id, null];
                    for (const o of meshes) Object.defineProperty(o, "visible", {configurable: true, get: () => false, set: () => undefined});
                    let bare;
                    try { bare = look(); } finally { for (const o of meshes) { delete o.visible; o.visible = true; } }
                    let n = 0;
                    for (let i = 0; i < whole.length; i += 4) if (Math.abs(whole[i] - bare[i]) + Math.abs(whole[i + 1] - bare[i + 1]) + Math.abs(whole[i + 2] - bare[i + 2]) > Math.max(4, Math.min(36, (whole[i] + whole[i + 1] + whole[i + 2] + bare[i] + bare[i + 1] + bare[i + 2]) * 0.1))) n++;  // (Against how dark it is there: a bird at night differs by little.)
                    return [id, +(n / (108 * 192)).toFixed(4)];
                }));
            };
            window.__watch = () => {
                const on = window.__replay.cast().filter((c) => c.x !== null);
                if (!on.length) return;
                window.__lensFree();
                // (Two called from their roosts to a contest: looked at only once both are at it. Watched as it began, one kept
                // its perch's offset, `grounding` seat, and fought nine metres up in the air.)
                if (apart) {
                    ready = on.length > 1 && on.every((c) => c.act) ? ready + 1 : 0;
                    if (ready < 20) return void window.__replay.camera({target: {x: on[0].x + 90, y: on[0].y + 40, z: on[0].z}, distance: 5, polar: 0.4, azimuth: Math.PI / 2});
                }
                const mid = (k) => on.reduce((sum, c) => sum + c[k], 0) / on.length;
                const target = {x: mid("x"), y: mid("y"), z: mid("z")};
                const reach = Math.max(...on.map((c) => Math.hypot(c.x - target.x, c.y - target.y, c.z - target.z) + (c.length ?? 0.1) * 2), on.length > 1 ? 0.3 : 0.05);
                window.__replay.camera({target, distance: reach * 2.2, polar: 1.1, azimuth: 0.6});
                window.__replay.lens(50);
            };
        }, [fallAt, play.rows.flatMap((r) => [r.animal, r.other]).find((a) => a?.id === play.victim), play.row.kind === "contest"]);
        return p;
    };
    let fallAt = null;
    const scouted = async () => {
        const prepared = await begin(SMALL);
        const scout = [];
        for (let done = false; !done && scout.length < 45 * FPS;) {
            const part = await page.evaluate((n) => {
                const got = [];
                for (let i = 0; i < n; i++) {
                    // (Watched from close by: one far from the camera is posed twice a second, and its place read here is stale.)
                    window.__watch();
                    const f = window.__step(0);
                    got.push({t: f.t, cast: window.__replay.cast()});
                    if (f.done) return {got, done: true};
                }
                return {got, done: false};
            }, 30);
            for (const f of part.got) scout.push({t: f.t, cast: slim(f.cast)});
            done = part.done;
        }
        // (A bite's replay is over with its blow: a few seconds more, for the fall and the ground.)
        if (play.swats) {
            const more = await page.evaluate((n) => Array.from({length: n}, () => { window.__watch(); const f = window.__step(0); return {t: f.t, cast: window.__replay.cast()}; }), 5 * FPS);
            for (const f of more) scout.push({t: scout.at(-1).t + 1 / FPS, cast: slim(f.cast)});
        }
        return {prepared, scout};
    };
    let {prepared, scout} = await scouted();
    log(event, play.kind, prepared.cast.map((c) => c.name).join(" / "));
    let moments = momentsOf(play, scout);
    if (play.kind === "fight" && moments.key !== null) {
        fallAt = Math.round((moments.key + FIGHT_S) * FPS);
        ({scout} = await scouted());
    }
    const shots = shotsOf(play, moments);
    if (env.DEATH_FILM_DEBUG) writeFileSync(path.join(out, `${event}-scout.json`), JSON.stringify({play, moments, shots, scout}));
    log("moments", JSON.stringify(moments), "scouted in", ((Date.now() - started) / 1000).toFixed(0), "s");
    if (!shots) return {ok: false, why: "not_acted", moments};
    const range = (s) => [Math.round(s.from * FPS), Math.min(Math.round(s.to * FPS), scout.length)];

    // The bearings: at each shot's own moments, on the small page, the nearest clear one to what the shot asks for.
    await begin(SMALL);
    let now = 0;
    const go = async (f, max = 60) => { while (now < f) { const n = Math.min(f - now, max); await page.evaluate((k) => { for (let i = 0; i < k; i++) { window.__watch(); window.__step(0); } }, n); now += n; } };
    for (let n = 0; n < shots.length; n++) {
        const shot = shots[n];
        const [a, b] = range(shot);
        const frames = scout.slice(a, b);
        const mid = Math.floor(frames.length / 2);
        await go(a + mid);
        const asked = askedBearing(shot, frames[mid].cast);
        const options = [];
        for (const d of shot.over ? [0.05, -0.05, 0.12, -0.12, 0.2, -0.2] : [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5, Math.PI]) for (const lift of shot.over ? [0, 0.08, 0.16, 0.26, 0.38, 0.5] : [0, 0.2, 0.42]) options.push({d, lift, azimuth: asked + d, polar: shot.polar - lift});
        const paths = options.map((o) => { const p = pathOf(shot, frames, o.azimuth, o.polar); return [p[0], p[mid], p.at(-1)]; });
        const seen = await page.evaluate(([ids, paths]) => paths.map((views) => {
            const eye = (v) => ({x: v.target.x + v.distance * Math.sin(v.polar) * Math.sin(v.azimuth), y: v.target.y + v.distance * Math.cos(v.polar), z: v.target.z + v.distance * Math.sin(v.polar) * Math.cos(v.azimuth)});
            let low = Infinity;
            for (const v of views) { const e = eye(v); const g = window.__replay.ground(e.x, e.z); if (g !== null) low = Math.min(low, (e.y - g) / v.distance); }
            let bad = 0;
            const what = [];
            for (const id of ids) (window.__replay.clear(id, [views[1], views[0], views[2]]) ?? []).forEach((r, i) => { bad += (r.blocked ? 1 : r.lines * 0.12) * (i ? 0.4 : 1); if (r.what) what.push(r.what); });
            return {low, bad, what: what.join(",")};
        }), [shot.who, paths]);
        const scored = options.map((o, i) => ({...o, ...seen[i], score: seen[i].bad * 2 + (seen[i].low < 0.05 ? 3 : 0) + Math.abs(o.d) * 0.35 + o.lift * 0.9})).sort((x, y) => x.score - y.score);
        // (A bank or a trunk behind the prey: no eye takes in both, so it opens on the prey alone.)
        if (shot.over && (scored[0].low < 0.05 || scored[0].bad >= 1)) {
            log("no clear place over the shoulder", JSON.stringify({low: scored[0].low, bad: scored[0].bad, what: scored[0].what}));
            shots[n--] = alone(shot);
            continue;
        }
        Object.assign(shot, {azimuth: scored[0].azimuth, polarUsed: scored[0].polar, pick: {d: +scored[0].d.toFixed(2), lift: scored[0].lift, bad: +scored[0].bad.toFixed(2), low: +scored[0].low.toFixed(3), what: scored[0].what}});
        log("shot", shot.name, shot.from.toFixed(1), "-", shot.to.toFixed(1), JSON.stringify(shot.pick));
    }

    // The film.
    await begin(size);
    now = 0;
    const silent = path.join(out, `${event}.silent.mp4`);
    const raw = path.join(out, `${event}.raw.mp4`);
    const enc = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", raw]);
    const finished = new Promise((resolve, reject) => enc.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}`)))));
    let count = 0, poster = null;
    const checks = [];
    for (const shot of shots) {
        const [a, b] = range(shot);
        const views = pathOf(shot, scout.slice(a, b), shot.azimuth, shot.polarUsed);
        // (Slowed: the world moves on a part of a frame per picture, and the lens goes between its frames with it.)
        // (The lens there a second before the first picture: a small one settles on its ground only once it is near.)
        const part = shot.slow ?? 1;
        const early = Math.min(Math.max(a - now, 0), SETTLE);
        await go(a - early);
        for (let i = -early, n = 0; i < views.length - 1e-6; i = i < 0 ? i + 1 : ++n * part) {
            const v = between(views, Math.max(i, 0));
            const was = castBetween(scout, a + i - part);
            const r = await page.evaluate(([v, who, was, first, part]) => {
                const R = window.__replay;
                window.__lensFree();
                // (The body as it is now, not as it was scouted: a small one's seat on the ground hangs on the lens, and a
                // spider scouted at one height was filmed half a metre under it, out of the picture.)
                const off = {x: 0, y: 0, z: 0};
                const here = R.cast().filter((c) => who.includes(c.id) && c.x !== null && was[c.id] && was[c.id].x !== null);
                for (const k of ["x", "y", "z"]) if (here.length) off[k] = here.reduce((sum, c) => sum + c[k] - was[c.id][k], 0) / here.length;
                // (A quick small one is a picture further on by the time it is drawn: led by how fast it strays.)
                const last = first ? null : window.__off;
                window.__off = {...off};
                if (last && Math.hypot(off.x - last.x, off.y - last.y, off.z - last.z) > v.distance * 0.05) for (const k of ["x", "y", "z"]) off[k] += off[k] - last[k];
                const d = first ? null : window.__drift;
                const far = d && Math.hypot(off.x - d.x, off.y - d.y, off.z - d.z) > v.distance * 0.2;
                window.__drift = !d || far ? off : {x: d.x + (off.x - d.x) * 0.25, y: d.y + (off.y - d.y) * 0.25, z: d.z + (off.z - d.z) * 0.25};
                for (const k of ["x", "y", "z"]) v.target[k] += window.__drift[k];
                const eye = (p) => ({x: v.target.x + v.distance * Math.sin(p) * Math.sin(v.azimuth), y: v.target.y + v.distance * Math.cos(p), z: v.target.z + v.distance * Math.sin(p) * Math.cos(v.azimuth)});
                // (Never under the ground.)
                let p = v.polar;
                for (let k = 0; k < 14; k++) { const e = eye(p); const g = R.ground(e.x, e.z); if (g === null || e.y >= g + Math.max(0.02, v.distance * 0.03)) break; p -= 0.06; }
                R.camera({target: v.target, distance: v.distance, polar: p, azimuth: v.azimuth});
                R.lens(v.fov);
                const cast = R.cast();
                const mine = cast.filter((c) => who.includes(c.id) && c.x !== null);
                R.garden(eye(p), mine.map((c) => ({x: c.x, y: c.y, z: c.z})), Math.max(...mine.map((c) => c.length ?? 0.1), 0.02) * 0.6, 0.05);
                const f = part ? window.__step(0.93, part) : window.__step(0);
                return {image: f.image, polar: p, drift: window.__drift,
                    cast: R.cast().map((c) => ({id: c.id, act: c.act, screen: c.screen, shown: c.shown}))};
            }, [v, shot.who, was, i === -early || i === 0, i < 0 ? 0 : part]);
            if (i < 0) continue;
            const jpg = Buffer.from(r.image.slice(r.image.indexOf(",") + 1), "base64");
            if (!enc.stdin.write(jpg)) await new Promise((res) => enc.stdin.once("drain", res));
            if (!poster && i >= Math.min(views.length - 1, 12)) poster = jpg;
            const pixels = n % 10 === 0 ? await page.evaluate((who) => window.__pixels(who), shot.who) : {};
            if (n % 10 === 0) checks.push({shot: shot.name, polar: +r.polar.toFixed(2), drift: Object.values(r.drift).map((n) => +n.toFixed(3)), cast: r.cast.filter((c) => shot.who.includes(c.id)).map((c) => [c.act, c.shown, ...(c.screen ?? [null, null, null]), pixels[c.id] ?? null])});
            count++;
        }
        now += early + views.length;
    }
    enc.stdin.end();
    await finished;
    // (A dark one is lifted until its animals read, a deep shade as a night; the light of the hour stays, only fainter.)
    const light = lightOf(raw);
    const lift = liftOf(light);
    const grade = lift > 1.03 ? `eq=gamma=${lift.toFixed(2)}:saturation=${(1 + (lift - 1) * 0.25).toFixed(2)}` : "null";
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-an", "-vf", grade, "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-maxrate", "2400k", "-bufsize", "4800k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-g", "60", "-movflags", "+faststart", silent]);
    rmSync(raw);
    writeFileSync(path.join(out, `${event}.poster.png.tmp`), poster);
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "mjpeg", "-i", path.join(out, `${event}.poster.png.tmp`), "-vf", `${grade},scale=720:-2`, "-q:v", "5", path.join(out, `${event}.jpg`)]);
    rmSync(path.join(out, `${event}.poster.png.tmp`));
    const seen = seenShare(checks);
    const account = {ok: seen >= SEEN_LEAST, ...(seen >= SEEN_LEAST ? {} : {why: "not_seen"}), seen: +seen.toFixed(2), light: Math.round(light), lift: +lift.toFixed(2), event: String(event), kind: play.kind, cast: prepared.cast.map((c) => ({role: c.role, slug: c.slug, name: c.name, zone: c.zone})), moments, shots: shots.map(({name, from, to, pick}) => ({name, from, to, pick})), seconds: +(count / FPS).toFixed(2), took: Math.round((Date.now() - started) / 1000), checks};
    return {...account, silent, victimSlug: prepared.cast.find((c) => c.id === play.victim)?.slug};
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
    const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
    const out = path.resolve(arg("out", "."));
    mkdirSync(out, {recursive: true});
    const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
    const [width, height] = arg("size", "1080x1920").split("x").map(Number);
    const voyage = JSON.parse(readFileSync(arg("voyage"), "utf8"));
    const stage = await openDeathStage({log});
    let failed = 0;
    for (const one of arg("events").split(",")) {
        const [event, at] = one.split("@");
        try {
            const r = await filmEvent({stage, event, at, voyage, out, as: arg("as", null), size: {width, height}, log});
            writeFileSync(path.join(out, `${event}.json`), JSON.stringify(r, null, 1));
            if (!r.ok) { failed++; log(event, "no film:", r.why, JSON.stringify(r.seen ?? r.moments ?? null)); if (!r.silent) continue; }
            execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", r.silent, "-vf", "fps=2,scale=270:-2,tile=8x3", "-frames:v", "1", "-q:v", "3", path.join(out, `${event}-strip.jpg`)]);
            log(event, "filmed", r.seconds, "s in", r.took, "s");
        } catch (e) { failed++; log(event, "failed:", String(e.message).slice(0, 500)); }
    }
    await stage.close();
    process.exitCode = failed ? 1 : 0;
}
