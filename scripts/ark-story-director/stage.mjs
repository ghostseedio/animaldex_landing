#!/usr/bin/env node
/**
 * STAGED-SCENES (owner 12-19 on Home Alone v1: "visuals are poor, the chipmunk doesn't nibble at the ground or move
 * around and doesn't accurately do what's in the script; sometimes when the voice changes it doesn't show the correct
 * animal; if there are multiple it should show them together talking to each other"; "and no mouth movements").
 *
 * A story film's STAGED mode, render only (development and the Mac job; the live Ark and players' animals are never
 * touched): the cast is set down together on a small film set in its real habitat (the talking tales' stage,
 * `src/ark-scene/tales-entry.ts`: a cast-only scene on a controlled clock, the habitat's own ground, plants and light),
 * and every beat is DIRECTED:
 *
 *   blocking   each actor's marks and moves per beat from its species' real behaviour: a graze (the rig's own graze
 *              clip, or the Roblox act clip where the rig lacked one), a scurry or a hop to the next mark (the rig's
 *              run and walk paced by its speed), a freeze and a look round, a perch, a take-off, a swoop and a landing
 *              (the rig's takeoff, flap and glide); always forward along its way, never a jump
 *   faces      each speaker's jaw or beak from its own line's voice (`talk-face.ts` jawFromEnvelope: the shader's jaw
 *              hinge on the Ark model, on top of whatever clip plays), shut between lines; blinks, its line's mood in
 *              the lids and chin; it looks at whom it talks to and the listener at it (look-at), and the director's
 *              extra looks (the chipmunk up at the buzzard)
 *   light      the emotion map's preset per beat (a golden morning, a warm day, dusk with fill), no rain
 *   camera     establishing wide, two-shots when two interact, shot/reverse-shot and over-the-shoulder for an exchange,
 *              close-ups for feelings; the speaker always on screen during its line; one side of the action (180°);
 *              a shallow depth of field on whom the shot is about; slow push-ins
 *   checks     per shot (re-shot on a fail, up to --passes): the speaker in the picture and big enough during its line,
 *              its mouth moving (the jaw signal's spread), the directed clip really playing, no backwards motion, no
 *              teleport, the picture bright enough
 *
 *   node scripts/ark-story-director/stage.mjs --render <dir: cut.json, scene-plan.json, voice/> --direction <direction.json> --out <dir>
 *        [--quality high] [--passes 2] [--clips] [--until <seconds>]
 *
 * Writes <out>/frames/*.jpg, <out>/film.mp4 (the picture, the body's exact length), <out>/stage-qc.json (per shot),
 * <out>/screens.json (each cast member's head on screen per frame, for the edit's name tags), <out>/shots.json.
 * Run through heavy.sh.
 *
 * CLOUD-RENDER (one film split across machines): `--part 3,4,5` films only those shots. The world still runs from the top
 * through every frame up to the part's last shot (each shot plays exactly what the whole film plays: the shot cache's own
 * rule), frames and checks are made for the part's shots only, re-shoots stay inside the part, and nothing is encoded:
 * `stage-stitch.mjs` merges the parts' frames, checks and per-frame rows into the same film.mp4, stage-qc.json,
 * screens.json and shots.json one whole run writes (and a later `--reuse` on the Mac reads them as its shot cache).
 */
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";
import {openStage} from "./stage-page.mjs";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const FPS = 30;
// (LONGFORM-1: --aspect 16:9 films a widescreen 1920x1080 picture (YouTube long-form); 9:16, the default, the vertical one)
const ASPECT = arg("aspect", "9:16");
// (LONGFORM-2, the owner's "faster way": --preview films at a third of the size (640x360 or 360x640) for the preview pass;
// every check runs the same, on the smaller picture)
const SCALE = flag("preview") ? 1 / 3 : 1;
const W = Math.round((ASPECT === "16:9" ? 1920 : 1080) * SCALE);
const H = Math.round((ASPECT === "16:9" ? 1080 : 1920) * SCALE);
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

const rd = path.resolve(arg("render", ""));
const out = path.resolve(arg("out", path.join(rd, "staged")));
const direction = JSON.parse(readFileSync(path.resolve(arg("direction", "")), "utf8"));
const cut = JSON.parse(readFileSync(path.join(rd, "cut.json"), "utf8"));
const plan = JSON.parse(readFileSync(path.join(rd, "scene-plan.json"), "utf8"));
mkdirSync(out, {recursive: true});

// ------------------------------------------------------------------ the script's lines on the film's clock
const cutLines = cut.beats.flatMap((b) => b.lines);
const EMOTION = [[/whisper/, "whisper"], [/shout|angry|furious/, "indignant"], [/laugh|giggl|chuckl/, "laughing"], [/sad|soft|quiet/, "sad"], [/nervous|scared|panic|gasp/, "scared"], [/smug|sly|smirk/, "sly"], [/surpris/, "surprised"], [/excit/, "excited"]];
const emotionOf = (direction) => {
    const d = (direction ?? []).join(" ").toLowerCase();
    for (const [re, e] of EMOTION) if (re.test(d)) return e;
    return "neutral";
};
const lines = plan.beats.flatMap((b) => b.lines.map((l) => ({...l, beat: b.i, t0: l.at, t1: l.at + l.seconds, text: cutLines[l.k]?.text ?? "", emotion: direction.emotions?.[l.k] ?? emotionOf(cutLines[l.k]?.direction)})));
const body = plan.body;
const until = Number(arg("until", String(body)));
const nFrames = Math.round(Math.min(body, until) * FPS);
const PART = arg("part", "") ? new Set(String(arg("part", "")).split(",").filter(Boolean).map(Number)) : null;

// ------------------------------------------------------------------ each speaker's voice loudness per frame
function pcm(file) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", "48000", "-"], {maxBuffer: 1 << 30});
    if (r.status !== 0) throw new Error(`ffmpeg could not read ${file}`);
    return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
}
const rms = {};
// (STORY-2: a soft or whispered line drove the jaw at a third of a spoken one's gape (the heron's "Same pond...", jaw max
// 0.15, the mouth check failed on every re-shoot): each line's loudness is lifted toward the take's typical line (its
// frames' 90th percentile to the lines' median), at most 3x and never lowered, so a quiet line still moves the mouth)
const lineRms = lines.map((l) => {
    const file = path.join(rd, "voice", `line-${String(l.k).padStart(2, "0")}.wav`);
    if (!existsSync(file)) throw new Error(`no voice for line ${l.k}: ${file}`);
    const s = pcm(file);
    const per = 48000 / FPS;
    const out = [];
    for (let i = 0; i * per < s.length; i++) {
        let q = 0;
        const a = Math.floor(i * per);
        const b = Math.min(s.length, Math.floor((i + 1) * per));
        for (let j = a; j < b; j++) q += s[j] * s[j];
        out.push(Math.sqrt(q / Math.max(b - a, 1)));
    }
    return out;
});
const p90 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.9)] ?? 0;
const typical = [...lineRms.map(p90)].sort((x, y) => x - y)[Math.floor(lineRms.length / 2)] ?? 0;
lines.forEach((l, n) => {
    const gain = Math.min(3, Math.max(1, typical / Math.max(p90(lineRms[n]), 1e-6)));
    const arr = (rms[l.speaker] ??= new Array(Math.round(body * FPS) + FPS).fill(0));
    const f0 = Math.round(l.at * FPS);
    lineRms[n].forEach((v, i) => {
        if (f0 + i < arr.length) arr[f0 + i] = Math.max(arr[f0 + i], v * gain);
    });
});

// ------------------------------------------------------------------ the stage
const castKeys = direction.cast.map((c) => c.key);
const stage = {ownGroups: true, zone: direction.zone ?? cut.zone, hours: direction.light?.[0]?.hours ?? 8, date: direction.date ?? 1781107200, centre: direction.centre,
    // (LONGFORM-1: every set's ground kept clear of shrubs, 6 m round its centre; a set marked `clearRocks: <m>` also clear of
    // rocks and logs that far round it (the ridge: its boulders stood among the marks and filled the lens))
    clearings: (direction.sets?.length ? direction.sets : [{centre: direction.centre}]).filter((x) => x.centre).map((x) => ({x: x.centre.x, z: x.centre.z, r: 6, ...(x.clearRocks ? {rocks: x.clearRocks} : {})})),
    cast: direction.cast.map((c) => ({slug: c.slug, name: c.name ?? c.key, mark: c.mark, lift: c.lift, ...(typeof c.ageDays === "number" ? {ageDays: c.ageDays} : {})}))};
const {page, close} = await openStage(stage, {quality: arg("quality", "high"), width: W, height: H, log});
const T = (fn, ...a) => page.evaluate(fn, ...a);
if (flag("clips")) {
    for (const c of direction.cast) log(c.slug, JSON.stringify(await T((s) => window.__tales.clips(s), c.slug)));
}
const placed = await T(([c, r]) => window.__tales.place(c, r), [direction.sets?.[0]?.centre ?? direction.centre, direction.sets?.[0]?.rot ?? direction.rot ?? 0]);
const ids = placed.cast.map((c) => c.id);
const idOf = Object.fromEntries(castKeys.map((k, i) => [k, ids[i]]));
const keyOf = Object.fromEntries(castKeys.map((k, i) => [ids[i], k]));
const slugOf = Object.fromEntries(direction.cast.map((c) => [c.key, c.slug]));
const clipsOf = {};
for (const c of direction.cast) clipsOf[c.key] = new Set(await T((s) => window.__tales.clips(s), c.slug));
log("clips", JSON.stringify(Object.fromEntries(Object.entries(clipsOf).map(([k, v]) => [k, [...v]]))));
// LONGFORM-1 (owner: "use the whole map ... a journey"): a direction may move between SETS, real spots anywhere on the map
// (direction.sets: [{from, name, centre, rot}], film times, each switch on a shot boundary). Marks are read in the set that
// is on at their segment's time; the camera's side of the action is the set's. Without sets, the one centre and turn.
const SETS = (direction.sets?.length ? direction.sets : [{from: 0, name: "set", centre: direction.centre, rot: direction.rot ?? 0}]).map((x) => ({...x})).sort((a, b) => a.from - b.from);
const setAt = (t) => [...SETS].filter((x) => x.from <= t + 1e-6).pop() ?? SETS[0];
let rot = SETS[0].rot ?? 0;
let C = SETS[0].centre;
let ax = {x: Math.cos(rot), z: -Math.sin(rot)};
let tw = {x: Math.sin(rot), z: Math.cos(rot)};
let sideAz = Math.atan2(tw.x, tw.z);
function useSet(set) {
    rot = set.rot ?? 0;
    C = set.centre;
    ax = {x: Math.cos(rot), z: -Math.sin(rot)};
    tw = {x: Math.sin(rot), z: Math.cos(rot)};
    sideAz = Math.atan2(tw.x, tw.z);
}
const ground = async (x, z) => T(([a, b]) => window.__tales.ground(a, b), [x, z]);
/** A mark (a name in the direction's `marks`, or {u, v[, h]}) on the ground (h: metres above it). */
const markCache = new Map();
async function mark(m, set = SETS[0]) {
    const spec = typeof m === "string" ? direction.marks[m] : m;
    if (!spec) throw new Error(`no mark ${JSON.stringify(m)}`);
    const key = JSON.stringify([set.name, spec]);
    if (markCache.has(key)) return markCache.get(key);
    const r = set.rot ?? 0;
    const x = set.centre.x + Math.cos(r) * spec.u + Math.sin(r) * spec.v;
    const z = set.centre.z - Math.sin(r) * spec.u + Math.cos(r) * spec.v;
    // (LONGFORM-1: the water's surface there, if any: a swim or a float rides it, v3's river and lake stand above the sea)
    const p = {x, z, g: await ground(x, z), h: spec.h ?? 0, w: await T(([a, b]) => window.__tales.water?.(a, b) ?? null, [x, z])};
    markCache.set(key, p);
    return p;
}
const angle = (d) => {
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
};
const smooth = (u) => u * u * (3 - 2 * u);

// ------------------------------------------------------------------ the world's clock (slow motion: the world runs slower than the film)
const rateAt = (t) => (direction.slowmo ?? []).find((s) => t >= s.from && t < s.to)?.rate ?? 1;
/** The world's time at film time t (the direction's times are film times; the world lags through a slow-motion stretch). */
function worldOf(t) {
    let w = t;
    for (const s of direction.slowmo ?? []) if (t > s.from) w -= (Math.min(t, s.to) - s.from) * (1 - s.rate);
    return w;
}

// ------------------------------------------------------------------ the blocking
/**
 * Each actor's segments (direction.blocking[key]: [{t, do, at, to, dur, face, apex, h}]), resolved to world points once.
 * `do`: graze | stand | scan | freeze | crouch | run | hop | walk | fly | perch | sit. A move (run, hop, walk, fly) goes
 * from where the last segment left it to `to` over `dur` (s); the others hold at `at` (or where it is).
 */
const blocking = {};
// (LONGFORM-1: "swim" a move through the water (the rig's paddle), "limp" a slow walk with a hitch in its step (an injured
// leg: the pace falters every stride, the head dips on the bad step); always forward along its way)
const MOVES = ["run", "hop", "walk", "fly", "swim", "limp"];
for (const key of castKeys) {
    const segs = [...(direction.blocking[key] ?? [])].sort((a, b) => a.t - b.t);
    const outSegs = [];
    let here = await mark(direction.cast.find((c) => c.key === key).markName ?? direction.cast.find((c) => c.key === key).mark, SETS[0]);
    let yaw = null;
    let hereSet = SETS[0].name;
    for (const s of segs) {
        const seg = {...s, t: worldOf(s.t), dur: s.dur === undefined ? undefined : worldOf(s.t + s.dur) - worldOf(s.t)};
        const set = setAt(s.t);
        if (MOVES.includes(s.do)) {
            // (a move starts where the last segment left it, unless that was in another set: then at its own `from` mark)
            seg.from = s.from ? await mark(s.from, set) : hereSet === set.name ? here : await mark(s.to, set);
            seg.to = await mark(s.to, set);
            here = seg.to;
        } else if (s.at) here = await mark(s.at, set);
        hereSet = set.name;
        seg.here = here;
        if (s.face) seg.facePoint = typeof s.face === "string" && idOf[s.face] ? {actor: s.face} : typeof s.face === "number" ? {yaw: s.face} : await mark(s.face, set);
        outSegs.push(seg);
    }
    blocking[key] = outSegs;
}
/** Where the last drawn frame had each actor (for facing an actor). */
let lastAt = {};
function headingOf(key, seg, fallback) {
    const f = seg.facePoint;
    if (!f) return fallback;
    if (f.yaw !== undefined) return rot + f.yaw;
    const p = f.actor ? lastAt[idOf[f.actor]] : f;
    if (!p) return fallback;
    return Math.atan2(p.x - seg.here.x, p.z - seg.here.z);
}
const heldYaw = {};
/** The world time each actor's held facing was last turned (for its turning rate). */
const lastTurnT = {};
/**
 * A directed act for the rig (the scene's recipe act: its state picks the clip, `RECIPE_CLIPS`): a dig, an eat (a sit-up
 * nibble from the paws, eat_hold), or none (null: the schedule's own acts never leak into a directed beat).
 */
const directedAct = (key, state) => (state ? {episode: `stage:${key}`, recipe: "stage", block: state, state, u: 0.5, pitch: 0, roll: 0, own: false, carry: null, prey: null, catch: null, fx: null, mark: null, label: state} : null);
/** An actor's pose at film time t: its pinned pose's fields, the beat that drives its clip, and its face overrides. */
function poseAt(key, t) {
    const segs = blocking[key];
    let k = -1;
    for (let i = 0; i < segs.length; i++) if (segs[i].t <= t) k = i;
    const s = segs[Math.max(k, 0)];
    if (!s) return null;
    if (k < 0) return {x: s.here.x, z: s.here.z, lift: s.here.h, yaw: heldYaw[key] ?? rot, moving: false, aloft: false, doing: "watch", beat: "pause", over: {}};
    const over = {};
    const prevYaw = heldYaw[key] ?? rot;
    if (MOVES.includes(s.do)) {
        const dur = Math.max(s.dur ?? 1, 0.2);
        const u = Math.min(Math.max((t - s.t) / dur, 0), 1);
        // (a limp: the stride's pace falters (monotone: never back), about 1.6 strides a second)
        const strides = Math.max(1, Math.round(dur * 1.6));
        const e = s.do === "fly" ? u : s.do === "limp" ? u - (0.9 / (2 * Math.PI * strides)) * Math.sin(2 * Math.PI * strides * u) : smooth(u);
        const yaw = Math.atan2(s.to.x - s.from.x, s.to.z - s.from.z);
        heldYaw[key] = u >= 1 ? headingOf(key, s, yaw) : yaw;
        const x = s.from.x + (s.to.x - s.from.x) * e;
        const z = s.from.z + (s.to.z - s.from.z) * e;
        if (s.do === "fly") {
            const y0 = s.from.g + s.from.h;
            const y1 = s.to.g + s.to.h;
            const apex = s.apex ?? 0;
            const y = y0 + (y1 - y0) * e + apex * 4 * e * (1 - e);
            const landed = u >= 1;
            const stage = u < 0.15 ? "climb" : u > 0.8 ? "glide_in" : "cruise";
            return {x, z, y, act: null, yaw: heldYaw[key], moving: !landed, aloft: !landed, doing: landed ? "watch" : "fly", beat: landed ? "pause" : "fly", air: landed ? undefined : {stage, speed: Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z) / dur, from: y0, to: y1, u, seconds: dur}, over};
        }
        const moving = u < 1;
        if (s.do === "swim") {
            const wa = s.from.w ?? s.from.g, wb = s.to.w ?? s.to.g;
            return {x, z, y: wa + (wb - wa) * e, act: moving ? directedAct(key, "swim") : null, yaw: heldYaw[key], moving, aloft: false, doing: "swim", beat: moving ? "swim" : "pause", over, expect: moving && t - s.t > 0.6 ? ["paddle", "swim"] : null};
        }
        if (s.do === "limp" && moving) over.pitchAdd = -0.16 * Math.max(0, Math.sin(2 * Math.PI * strides * u));
        return {x, z, act: null, lift: s.to.h * e + s.from.h * (1 - e), yaw: heldYaw[key], moving, aloft: false, doing: moving ? "wander" : "watch", beat: moving ? (s.do === "run" ? "run" : "walk") : "pause", over};
    }
    // (LONGFORM-1: a held actor turns to a new facing at up to 3 rad/s, never in one frame)
    const want = headingOf(key, s, prevYaw);
    const dtTurn = Math.max(0, Math.min(t - (lastTurnT[key] ?? t), 0.25));
    lastTurnT[key] = t;
    const dYaw = angle(want - prevYaw);
    const step = 3 * dtTurn;
    const yaw = heldYaw[key] === undefined ? want : prevYaw + Math.max(-step, Math.min(step, dYaw));
    heldYaw[key] = yaw;
    const base = {x: s.here.x, z: s.here.z, lift: s.here.h, yaw, moving: false, aloft: false, act: null};
    const since = t - s.t;
    if (s.do === "graze" || s.do === "dig" || s.do === "nibble") {
        // (the rig's own: a nibble sits up and eats from its paws (eat_hold) where the rig has it, a dig digs (the rig's dig
        // under the scene's feeding beat), a graze takes the head down to the ground (graze); a rig with none of them gets the
        // head down and a chewing jaw between its lines, from the face layer)
        const has = (n) => clipsOf[key].has(n);
        const nibble = s.do === "nibble" && (has("eat_hold") || has("graze"));
        const own = nibble || has("graze") || has("dig");
        if (!own) {
            over.pitchAdd = -0.45 + 0.08 * Math.sin(since * 9);
            over.nibble = 0.35 + 0.3 * Math.max(0, Math.sin(since * 13));
        } else if (nibble) over.nibble = 0.2 + 0.25 * Math.max(0, Math.sin(since * 14));
        return {...base, act: directedAct(key, nibble ? "eat" : s.do === "dig" && has("dig") ? "dig" : null), doing: nibble ? "graze" : s.do === "dig" ? "rest" : "forage", beat: nibble ? "peck" : "bite", over, expect: !own || since < 0.6 ? null : nibble ? ["eat_hold", "graze"] : s.do === "dig" ? ["dig"] : ["graze", "dig"]};
    }
    if (s.do === "act") {
        // (STORY-2: any recipe state the rig has a clip for, `rig-player.ts` RECIPE_CLIPS: an alligator's bask, a heron's
        // call or strike, a fight; `expect` names the clips the check wants playing (none for a once-played strike))
        return {...base, act: directedAct(key, s.state), doing: s.doing ?? "watch", beat: s.beat ?? "pause", over, expect: since < 0.6 || !s.expect ? null : s.expect};
    }
    if (s.do === "scan" || s.do === "freeze") {
        // (stops dead, looks one way, then the other: a prey animal's freeze)
        over.yawAdd = 0.55 * Math.sin(Math.min(since / 1.6, 1) * Math.PI * 2) * (s.do === "freeze" ? 1 : 0.6);
        over.pitchAdd = 0.12;
        over.lids = 0;
        return {...base, doing: "watch", beat: s.do === "freeze" ? "pause" : "scan", over};
    }
    if (s.do === "lookup") {
        over.pitchAdd = (s.pitch ?? 0.5) * smooth(Math.min(since / 0.4, 1));
        over.look = null;
        return {...base, doing: "watch", beat: "pause", over};
    }
    if (s.do === "perch") return {...base, doing: "perch", beat: "pause", over};
    // (LONGFORM-1: afloat on its mark, treading water: the paddle in place)
    if (s.do === "float") return {...base, ...(s.here.w !== null && s.here.w !== undefined ? {y: s.here.w} : {lift: 0}), act: directedAct(key, "swim"), doing: "swim", beat: "pause", over};
    if (s.do === "crouch") return {...base, doing: "watch", beat: "pause", over, crouch: true};
    return {...base, doing: "watch", beat: "pause", over};
}
/** The director's looks (direction.looks: [{key, t0, t1, look, pitchAdd, yawAdd}]) over the faces' own. */
function looksAt(key, t) {
    const o = {};
    for (const l of direction.looks ?? []) if (l.key === key && t >= l.t0 && t < l.t1) {
        if (l.look !== undefined) o.look = l.look === null ? null : idOf[l.look];
        if (l.pitchAdd) o.pitchAdd = (o.pitchAdd ?? 0) + l.pitchAdd;
        if (l.yawAdd) o.yawAdd = (o.yawAdd ?? 0) + l.yawAdd;
    }
    return o;
}

// ------------------------------------------------------------------ the performance (faces from the voices)
const performLines = lines.map((l) => ({who: idOf[l.speaker], to: idOf[direction.to?.[l.k] ?? ""] ?? null, t0: l.t0, t1: l.t1, emotion: l.emotion, gesture: direction.gestures?.[l.k] ?? null}));
const jaws = await T((x) => window.__tales.perform(x), {cast: ids, fps: FPS, duration: body, lines: performLines, jaws: {}, rms: Object.fromEntries(Object.entries(rms).map(([k, v]) => [idOf[k], v]))});
log("jaws", JSON.stringify(jaws));

// ------------------------------------------------------------------ the camera grammar
const fovDeg = await T(() => window.__tales.fov());
const vfov = (fovDeg * Math.PI) / 180;
const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (W / H));
const fit = (width, height) => Math.max(width / 2 / Math.tan(hfov / 2), height / 2 / Math.tan(vfov / 2));
const shots = direction.shots.map((s, i) => ({...s, i}));
// ------------------------------------------------------------------ the shot cache (LONGFORM-2, the owner's "faster way")
// Each shot's inputs hashed: the shot itself, plus everything that can change what it shows (the rest of the direction, the
// script's lines and their timing, the size, quality and the stage's code). With --reuse, a film already in <out> keeps
// every shot whose hash is unchanged and that passed its checks last time; only the changed, failed or --shots ones are
// filmed again. The world still runs through every frame (each shot plays exactly what the film around it plays), but
// frames are only captured and checked for the shots being re-filmed.
const codeHash = createHash("sha1").update(readFileSync(new URL(import.meta.url))).update(readFileSync(new URL("./stage-page.mjs", import.meta.url))).digest("hex").slice(0, 12);
const sceneHash = createHash("sha1").update(JSON.stringify({d: {...direction, shots: undefined}, lines: plan.beats, cut: cut.beats.map((b) => b.lines), W, H, q: arg("quality", "high"), fps: FPS, code: codeHash})).digest("hex");
const shotHash = (s) => createHash("sha1").update(sceneHash).update(JSON.stringify({...s, i: undefined})).digest("hex").slice(0, 16);
const hashes = Object.fromEntries(shots.map((s) => [s.i, shotHash(s)]));
const cacheFile = path.join(out, "shot-cache.json");
let initRedo = null;
let cachedReport = null;
if (flag("reuse") && existsSync(cacheFile) && existsSync(path.join(out, "stage-qc.json"))) {
    const old = JSON.parse(readFileSync(cacheFile, "utf8"));
    const oldQc = JSON.parse(readFileSync(path.join(out, "stage-qc.json"), "utf8"));
    const okOld = Object.fromEntries((oldQc.shots ?? []).map((r) => [r.i, r]));
    const framesThere = (() => { try { return existsSync(path.join(out, "frames", `${String(Math.max(0, Math.round(Math.min(body, until) * FPS) - 1)).padStart(5, "0")}.jpg`)); } catch { return false; } })();
    if (old.nFrames === Math.round(Math.min(body, until) * FPS) && framesThere) {
        const forced = new Set(String(arg("shots", "")).split(",").filter(Boolean).map(Number));
        initRedo = new Set(shots.filter((s) => forced.has(s.i) || old.hashes?.[s.i] !== hashes[s.i] || !okOld[s.i]?.ok).map((s) => s.i));
        cachedReport = shots.map((s) => (initRedo.has(s.i) ? null : okOld[s.i])).filter(Boolean);
        // (the kept shots' per-frame rows, for the name tags' screens.json)
        const keep = [];
        for (let p = 1; p <= 9; p++) {
            const f = path.join(out, `qc-pass${p}.jsonl`);
            if (existsSync(f)) for (const r of readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x))) if (r.captured && !initRedo.has(r.shot)) keep[r.f] = r;
        }
        if (existsSync(path.join(out, "qc-cache.jsonl"))) for (const r of readFileSync(path.join(out, "qc-cache.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x))) if (!initRedo.has(r.shot) && !keep[r.f]) keep[r.f] = r;
        writeFileSync(path.join(out, "qc-cache.jsonl"), keep.filter(Boolean).map((r) => JSON.stringify(r)).join("\n") + "\n");
        for (let p = 1; p <= 9; p++) rmSync(path.join(out, `qc-pass${p}.jsonl`), {force: true});
        log(`shot cache: ${shots.length - initRedo.size} of ${shots.length} shots kept; filming ${[...initRedo].join(", ") || "none"}`);
    } else log("shot cache: the old film does not match (length or frames): filming everything");
}
if (PART) {
    // (CLOUD-RENDER: a part films its own shots only, from a fresh out dir; the others are another part's)
    const missing = [...PART].filter((i) => !shots[i]);
    if (missing.length) throw new Error(`--part: no shot ${missing.join(", ")} (the direction has ${shots.length})`);
    initRedo = new Set(PART);
    cachedReport = [];
    log(`part: shots ${[...PART].join(", ")} of ${shots.length}`);
}
const inPart = (s) => !PART || PART.has(s.i);
const shotAt = (t) => shots.find((s) => t >= s.t0 && t < s.t1) ?? shots[shots.length - 1];
/** An actor as drawn: its middle, head, size, heading. */
function figure(id) {
    const a = lastAt[id];
    if (!a) return null;
    const L = Math.max(a.length ?? 0.2, 0.05);
    const h = Math.max(a.height ?? L * 0.5, 0.04);
    const f = {x: Math.sin(a.yaw), z: Math.cos(a.yaw)};
    // (a.y: the pinned pose's base, on the ground or the perch)
    return {mid: {x: a.x, y: a.y + h * 0.5, z: a.z}, head: {x: a.x + f.x * L * 0.38, y: a.y + h * 0.85, z: a.z + f.z * L * 0.38}, L, h, S: Math.max(L, h), yaw: a.yaw, f};
}
/** Keeps an azimuth on the scene's side of the action (the 180-degree rule): within `spread` of the side. */
const onSide = (az, spread = 1.25) => sideAz + Math.max(-spread, Math.min(spread, angle(az - sideAz)));
const fromEye = (eye, target) => {
    const dx = eye.x - target.x, dy = eye.y - target.y, dz = eye.z - target.z;
    const d = Math.hypot(dx, dy, dz);
    return {target, distance: d, polar: Math.acos(Math.max(-1, Math.min(1, dy / d))), azimuth: Math.atan2(dx, dz)};
};
/** A shot's view at u (0..1 through it), from where the cast is drawn now; `fix` the shot's re-shoot adjustments. */
function viewOf(shot, u, fix) {
    const on = (Array.isArray(shot.on) ? shot.on : [shot.on]).map((k) => idOf[k]);
    const bs = on.map(figure).filter(Boolean);
    if (!bs.length) return null;
    const push = 1 - (shot.push ?? 0.06) * smooth(u);
    const az0 = (shot.az ?? 0) + (fix.daz ?? 0);
    // (LONGFORM-1: a shot may ask to be framed tighter or looser (ds), as a vertical Short's wides do)
    const ds = (fix.ds ?? 1) * (shot.ds ?? 1);
    const b = bs[0];
    // (three-quarter front, toward the camera's side, unless the shot names its angle)
    const threeQ = () => onSide(b.yaw + Math.sign(angle(sideAz - b.yaw) || 1) * 0.75 + az0);
    let v;
    if (shot.kind === "wide") {
        const cx = bs.reduce((s, x) => s + x.mid.x, 0) / bs.length;
        const cy = bs.reduce((s, x) => s + x.mid.y, 0) / bs.length;
        const cz = bs.reduce((s, x) => s + x.mid.z, 0) / bs.length;
        const spread = Math.max(...bs.map((x) => Math.hypot(x.mid.x - cx, x.mid.z - cz))) * 2 + Math.max(...bs.map((x) => x.S));
        const d = Math.max(fit(spread * 1.6, spread * 1.6), (shot.min ?? 3)) * ds;
        v = {target: {x: cx, y: cy + (shot.up ?? 0), z: cz}, distance: d * push, polar: shot.polar ?? 1.22, azimuth: onSide(sideAz + az0 + 0.1 * u)};
    } else if (shot.kind === "two") {
        const a = bs[0], c = bs[1] ?? bs[0];
        const t = {x: (a.mid.x + c.mid.x) / 2, y: (a.head.y + c.head.y) / 2, z: (a.mid.z + c.mid.z) / 2};
        const line = Math.atan2(c.mid.x - a.mid.x, c.mid.z - a.mid.z);
        let az = line + Math.PI / 2;
        // (LONGFORM-1: the side a two-shot was framed from is kept through the shot: when one of the pair walks past the
        // other the line between them turns over, and choosing the side afresh whipped the camera round (0.4 rad in a frame))
        const prevAz = twoSide.get(shot.i);
        if (prevAz === undefined ? Math.abs(angle(az - sideAz)) > Math.PI / 2 : Math.abs(angle(az - prevAz)) > Math.PI / 2) az += Math.PI;
        twoSide.set(shot.i, az);
        az = onSide(az + az0 + (shot.diag ?? 0.45));
        // (LONGFORM-1: and it turns at no more than 0.5 rad/s: when the pair stand close the line between them swings fast,
        // and following it outright jerked the lens 0.45 rad in a frame)
        {
            const time = shot.t0 + u * (shot.t1 - shot.t0);
            const was = twoAz.get(shot.i);
            if (was && Math.abs(time - was.t) < 0.5) {
                const step = 0.5 * Math.max(0, time - was.t);
                az = was.az + Math.max(-step, Math.min(step, angle(az - was.az)));
            }
            twoAz.set(shot.i, {az, t: time});
        }
        const sep = Math.hypot(c.mid.x - a.mid.x, c.mid.z - a.mid.z);
        const span = Math.abs(sep * Math.cos(az - line - Math.PI / 2)) + Math.max(a.S, c.S) * 1.2;
        const d = Math.max(fit(span * 1.08, Math.max(a.h, c.h) * 2.6), Math.max(a.S, c.S) * 1.5) * ds;
        v = {target: t, distance: d * push, polar: shot.polar ?? 1.4, azimuth: az};
    } else if (shot.kind === "ots") {
        // (over the listener's shoulder onto the speaker: the listener big and soft at the edge, the speaker sharp)
        const sp = b;
        const ls = figure(idOf[shot.over]);
        if (!ls) return viewOf({...shot, kind: "medium"}, u, fix);
        const dir = {x: ls.mid.x - sp.mid.x, z: ls.mid.z - sp.mid.z};
        const n = Math.hypot(dir.x, dir.z) || 1;
        const side = Math.sign(angle(sideAz - Math.atan2(dir.x, dir.z)) || 1);
        const perp = {x: dir.z / n * side, z: -dir.x / n * side};
        const back = ls.S * (shot.back ?? 1.1) * ds;
        const eye = {x: ls.mid.x + (dir.x / n) * back + perp.x * ls.S * (shot.offset ?? 0.55), y: Math.max(ls.head.y, sp.head.y) + ls.h * (shot.rise ?? 0.6), z: ls.mid.z + (dir.z / n) * back + perp.z * ls.S * (shot.offset ?? 0.55)};
        v = fromEye(eye, {x: sp.head.x, y: sp.head.y - sp.h * 0.15, z: sp.head.z});
        v.distance *= push;
    } else if (shot.kind === "track") {
        const d = fit(b.S * 3.2, b.S * 3.2) * ds;
        v = {target: b.mid, distance: Math.max(d, shot.min ?? 0) * push, polar: shot.polar ?? 1.38, azimuth: onSide(sideAz + az0)};
    } else {
        // medium | close | low: one character, three-quarter front
        const k = shot.kind === "close" ? 1.15 : shot.kind === "low" ? 2.0 : 1.9;
        const d = fit(b.S * k, b.S * k * 0.9) * ds;
        const polar = shot.polar ?? (shot.kind === "low" ? 1.78 : shot.kind === "close" ? 1.5 : 1.44);
        const t = shot.kind === "close" ? {x: b.head.x * 0.7 + b.mid.x * 0.3, y: b.head.y * 0.7 + b.mid.y * 0.3, z: b.head.z * 0.7 + b.mid.z * 0.3} : {x: b.mid.x * 0.6 + b.head.x * 0.4, y: b.mid.y * 0.6 + b.head.y * 0.4, z: b.mid.z * 0.6 + b.head.z * 0.4};
        // (LONGFORM-1: a single follows the actor's facing at no more than 0.5 rad/s; following it outright whipped the lens
        // round when the actor turned to face someone new mid-shot (0.45 rad in one frame, then eased back: read as a shake))
        let wantAz = shot.az !== undefined && shot.absAz ? rot + shot.az : threeQ();
        const time = shot.t0 + u * (shot.t1 - shot.t0);
        // (LONGFORM-1: no other cast member between the lens and the subject, or against the lens: one there was drawn as a
        // pure black slab across a close-up (Pip's closes in chapter 8, Marlo 1.5 m away on the next mark). The angle swings
        // until the line from the lens to the subject is clear, nearest first)
        {
            const others = castKeys.map((k) => idOf[k]).filter((id) => !on.includes(id)).map(figure).filter(Boolean);
            const dist = d * push;
            const inWay = (az) => {
                const eye = {x: t.x + dist * Math.sin(polar) * Math.sin(az), y: t.y + dist * Math.cos(polar), z: t.z + dist * Math.sin(polar) * Math.cos(az)};
                const sx = t.x - eye.x, sy = t.y - eye.y, sz = t.z - eye.z;
                const len2 = sx * sx + sy * sy + sz * sz || 1;
                return others.some((o) => {
                    const k = Math.max(0, Math.min(1, ((o.mid.x - eye.x) * sx + (o.mid.y - eye.y) * sy + (o.mid.z - eye.z) * sz) / len2));
                    if (k > 0.85) return false;
                    const px = eye.x + sx * k - o.mid.x, py = eye.y + sy * k - o.mid.y, pz = eye.z + sz * k - o.mid.z;
                    return Math.hypot(px, py, pz) < o.S * 0.6 + 0.25;
                });
            };
            if (others.length && inWay(wantAz)) {
                for (const k of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
                    if (!inWay(wantAz + k)) {
                        wantAz += k;
                        break;
                    }
                }
            }
        }
        const was = singleAz.get(shot.i);
        let az = wantAz;
        if (was && Math.abs(time - was.t) < 0.5) {
            const step = 0.5 * Math.max(0, time - was.t);
            az = was.az + Math.max(-step, Math.min(step, angle(wantAz - was.az)));
        }
        singleAz.set(shot.i, {az, t: time});
        v = {target: t, distance: d * push, polar, azimuth: az};
    }
    if (fix.dpol) v.polar += fix.dpol;
    // (headroom: the aim lifted by a share of its size, so the head sits lower in the picture)
    if (fix.shift) {
        // (screen right is (cos az, 0, -sin az) for a view at azimuth az; the picture's half width and height at its distance)
        const halfW = v.distance * Math.tan(hfov / 2);
        const halfH = v.distance * Math.tan(vfov / 2);
        v.target = {x: v.target.x + Math.cos(v.azimuth) * fix.shift[0] * halfW, y: v.target.y + fix.shift[1] * halfH, z: v.target.z - Math.sin(v.azimuth) * fix.shift[0] * halfW};
    }
    const tdy = (shot.tdy ?? 0) + (fix.tdy ?? 0);
    if (tdy) v.target = {...v.target, y: v.target.y + tdy * b.S};
    return v;
}
/** The view eased from the last frame's (a held camera follows its subject softly; a cut lands at once). */
let eased = null;
/** Each two-shot's side (its pair line's normal) from the last frame, so it never flips mid-shot. */
const twoSide = new Map();
/** Each two-shot's last azimuth and its time (for its turning rate). */
const twoAz = new Map();
/** Each single's azimuth, fixed on its first frame. */
const singleAz = new Map();
/** The ground-clearance ceiling on the camera's polar (a smoothed one: see the frame loop). */
let polarCap = null;
function easeView(v, cutNow) {
    if (!eased || cutNow) return (eased = JSON.parse(JSON.stringify(v)));
    const k = 0.18;
    const lerp = (a, b) => a + (b - a) * k;
    eased = {target: {x: lerp(eased.target.x, v.target.x), y: lerp(eased.target.y, v.target.y), z: lerp(eased.target.z, v.target.z)}, distance: lerp(eased.distance, v.distance), polar: lerp(eased.polar, v.polar), azimuth: eased.azimuth + angle(v.azimuth - eased.azimuth) * k};
    return eased;
}

// ------------------------------------------------------------------ light
const lightAt = (t) => [...(direction.light ?? [])].filter((l) => l.from <= t).pop() ?? {hours: 8, gain: 1, fill: 1};
// (LONGFORM-1: the weather of a stretch (rain, storm, wetness, fog, cloud, wind), else the stage's dry calm)
const weatherAt = (t) => [...(direction.weather ?? [])].filter((w) => w.from <= t).pop() ?? null;

// ------------------------------------------------------------------ settle, then film
/** The world run on (unfilmed) at film time t until every actor is drawn within half a metre (or half its length) of its pin. */
async function untilOnMarks(t, view, most = 600) {
    let off = Infinity;
    let i = 0;
    for (; i < most; i++) {
        const mv = {};
        for (const key of castKeys) {
            const p = poseAt(key, worldOf(t));
            if (p) mv[idOf[key]] = (({over, expect, crouch, ...m}) => m)(p);
        }
        await T(([tt, v, m]) => window.__tales.frameAt(tt, 1 / 10, v, m, {}), [t, view, mv]);
        if (i % 5 !== 4) continue;
        const smp = await T(() => window.__tales.sample());
        off = Math.max(...Object.values(smp).map((x) => (x.pin && x.at ? Math.hypot(x.at.x - x.pin.x, x.at.z - x.pin.z) / Math.max(0.5, (x.pin.length ?? 0.3) * 0.5) : 0)));
        if (off <= 1) break;
    }
    log(`  on marks after ${((i + 1) / 10).toFixed(1)} s of world (worst ${off === Infinity ? "?" : off.toFixed(2)} of tolerance)`);
    // (LONGFORM-1: the scene reports an actor on its pin while its drawn body is still on its way there: a long move on v3 is
    // walked as a journey and can take half a minute. So each actor on the set is checked where it is DRAWN: the lens on its
    // mark, its kind lit in the ID colour, its pixels near the middle; the world runs on until every one shows, up to a minute)
    const onSet = castKeys.filter((key) => {
        const p = poseAt(key, worldOf(t));
        return p && Math.hypot(p.x - C.x, p.z - C.z) < 30;
    });
    for (let round = 0; round < 12; round++) {
        const missing = [];
        for (const key of onSet) {
            const p = poseAt(key, worldOf(t));
            const L = placed.cast[castKeys.indexOf(key)]?.length ?? 0.5;
            const gy = await ground(p.x, p.z);
            const look = {target: {x: p.x, y: (p.y ?? gy + (p.lift ?? 0)) + L * 0.25, z: p.z}, distance: Math.max(L * 3.5, 1.2), polar: 1.2, azimuth: sideAz};
            const mv = {};
            for (const k of castKeys) {
                const q = poseAt(k, worldOf(t));
                if (q) mv[idOf[k]] = (({over, expect, crouch, ...m}) => m)(q);
            }
            await T(([tt, v, m]) => window.__tales.frameAt(tt, 1 / 30, v, m, {}), [t, look, mv]);
            await T(([slug]) => window.__tales.hideKind(slug, true), [slugOf[key]]);
            const b = await page.screenshot({type: "jpeg", quality: 85});
            await T(([slug]) => window.__tales.hideKind(slug, false), [slugOf[key]]);
            const px = await T(([x]) => window.__tales.idPixels(x), [b.toString("base64")]);
            const near = (px.blobs ?? []).some((bl) => Math.abs(bl.mid[0]) < 0.45 && Math.abs(bl.mid[1]) < 0.45 && bl.share > 0.002);
            if (!near) missing.push(key);
        }
        if (!missing.length) {
            log(`  drawn on their marks${round ? ` after ${round * 5} s more of world` : ""}`);
            return;
        }
        for (let i = 0; i < 50; i++) {
            const mv = {};
            for (const k of castKeys) {
                const q = poseAt(k, worldOf(t));
                if (q) mv[idOf[k]] = (({over, expect, crouch, ...m}) => m)(q);
            }
            await T(([tt, v, m]) => window.__tales.frameAt(tt, 1 / 10, v, m, {}), [t, view, mv]);
        }
        if (round === 11) log(`  WARNING: ${missing.join(", ")} still not drawn on the mark after a minute of world`);
    }
}
/** (LONGFORM-1: on the v3 island a cast member sent more than ~60 m is walked there as a journey and may never arrive (a
 * cliff top, the far side of the river): so a far set switch walks the cast over in hops of at most 45 m, each set down at
 * the next point on the line with their marks' layout and given 3 s of the world, which they reach every time) */
async function hopTo(fromC, t, setName) {
    const dist = Math.hypot(C.x - fromC.x, C.z - fromC.z);
    const n = Math.ceil(dist / 45);
    if (n < 2) return;
    log(`  walking the cast ${dist.toFixed(0)} m to ${setName} in ${n} hops`);
    for (let k = 1; k < n; k++) {
        const P = {x: fromC.x + ((C.x - fromC.x) * k) / n, z: fromC.z + ((C.z - fromC.z) * k) / n};
        await T(([c, r]) => window.__tales.place(c, r), [P, rot]);
        const gP = await ground(P.x, P.z);
        for (let i = 0; i < 30; i++) {
            const mv = {};
            for (const key of castKeys) {
                const q = poseAt(key, worldOf(t));
                if (!q) continue;
                const {over, expect, crouch, ...m} = q;
                mv[idOf[key]] = {...m, x: q.x - C.x + P.x, z: q.z - C.z + P.z, y: undefined, moving: false, doing: "watch", beat: "pause"};
            }
            await T(([tt, v, m]) => window.__tales.frameAt(tt, 1 / 10, v, m, {}), [t, {target: {x: P.x, y: gP + 0.5, z: P.z}, distance: 6, polar: 1.3, azimuth: sideAz}, mv]);
        }
    }
}
/** The cast set down on its first marks and given a few seconds of the world to take them up (again before each pass). */
async function settle(attempt = 1) {
    useSet(SETS[0]);
    await T(([c, r]) => window.__tales.place(c, r), [C, rot]);
    for (const k of Object.keys(heldYaw)) delete heldYaw[k];
    for (const k of Object.keys(lastTurnT)) delete lastTurnT[k];
    const g0 = await ground(C.x, C.z);
    for (let i = 0; i < 90; i++) {
        const moves = {};
        for (const key of castKeys) {
            const p = poseAt(key, 0);
            if (p) moves[idOf[key]] = (({over, expect, crouch, ...m}) => m)(p);
        }
        await T(([t, v, m]) => window.__tales.frameAt(t, 1 / 15, v, m, {}), [-6 + i / 15, {target: {x: C.x, y: g0 + 0.5, z: C.z}, distance: 6, polar: 1.3, azimuth: sideAz}, moves]);
    }
    // (LONGFORM-1: on the big v3 island a cast member far from its mark is not set there: it runs there, at 30-40 m/s, so
    // the stage's world runs on until every actor is drawn on its mark (up to a minute of world time))
    await untilOnMarks(0, {target: {x: C.x, y: g0 + 0.5, z: C.z}, distance: 6, polar: 1.3, azimuth: sideAz});
    const settled = await T(() => window.__tales.sample());
    for (const [id, s] of Object.entries(settled)) lastAt[id] = s.pin;
    log("settled", JSON.stringify(Object.fromEntries(Object.entries(settled).map(([id, s]) => [keyOf[id], [s.at?.x, s.at?.z, s.clip]]))));
    // (AUTO-STORY: an actor that did not take up its first mark (a lapwing took flight from a buzzard set down near it and
    // walked back for 9 s of the film) is set down again, up to three times)
    const off = castKeys.filter((key) => {
        const p = poseAt(key, 0);
        const at = settled[idOf[key]]?.at;
        const L = placed.cast[castKeys.indexOf(key)]?.length ?? 0.3;
        return p && at && Math.hypot(at.x - p.x, at.z - p.z) > Math.max(0.6, L * 3);
    });
    if (off.length && attempt < 3) {
        log(`  ${off.join(", ")} not on the first mark: settling again`);
        return settle(attempt + 1);
    }
}

const fixes = Object.fromEntries(shots.map((s) => [s.i, {}]));
const passes = Number(arg("passes", "2"));
let report = cachedReport;
for (let pass = 1; pass <= passes; pass++) {
    const redo = pass === 1 && initRedo ? initRedo : report ? new Set(report.filter((r) => !r.ok).map((r) => r.i)) : null;
    if (redo && !redo.size) break;
    log(`pass ${pass}${redo ? `: re-shooting ${[...redo].join(", ")}` : ""}`);
    const frames = path.join(out, "frames");
    if (!redo) {
        rmSync(frames, {recursive: true, force: true});
        mkdirSync(frames, {recursive: true});
    }
    // (CLOUD-RENDER: a part starts from a fresh out dir with its shots to film: the folder is made here too)
    mkdirSync(frames, {recursive: true});
    const qcFile = path.join(out, `qc-pass${pass}.jsonl`);
    writeFileSync(qcFile, "");
    let lastShot = -1;
    let litKey = "";
    let curSet = SETS[0].name;
    let weatherKey = "";
    const began = Date.now();
    // (the world from the top each pass, so a re-shot shot plays exactly what the film around it plays)
    await settle();
    eased = null;
    twoSide.clear();
    twoAz.clear();
    singleAz.clear();
    // (CLOUD-RENDER: a part's world stops after the last frame it films (no frame after it is captured or checked))
    const lastFrame = PART ? Math.max(...shots.filter((s) => (redo ?? PART).has(s.i)).map((s) => Math.min(nFrames, Math.ceil(s.t1 * FPS - 1e-9) + 1))) : nFrames;
    for (let f = 0; f < Math.min(nFrames, lastFrame); f++) {
        const t = f / FPS;
        const shot = shotAt(t);
        // (LONGFORM-1: a new set: the stage moved there (its ground, plants and the cast's homes), the cast set on their
        // directed marks, and 1.5 s of the world run unfilmed so every animal has settled on its mark before the cut lands)
        const setNow = setAt(t);
        if (setNow.name !== curSet) {
            curSet = setNow.name;
            const fromC = C;
            useSet(setNow);
            if (f > 0) {
                await hopTo(fromC, t, setNow.name);
                await T(([c, r]) => window.__tales.place(c, r), [C, rot]);
                for (const k of Object.keys(heldYaw)) delete heldYaw[k];
                for (const k of Object.keys(lastTurnT)) delete lastTurnT[k];
                const g0 = await ground(C.x, C.z);
                await untilOnMarks(t, {target: {x: C.x, y: g0 + 0.5, z: C.z}, distance: 6, polar: 1.3, azimuth: sideAz});
                for (const [id, x] of Object.entries(await T(() => window.__tales.sample()))) if (x.pin) lastAt[id] = x.pin;
            }
            eased = null;
            polarCap = null;
            litKey = "";
            weatherKey = "";
        }
        const capture = !redo || redo.has(shot.i);
        const cutNow = shot.i !== lastShot;
        const L = lightAt(t);
        const gain = (L.gain ?? 1) * (fixes[shot.i].gain ?? 1);
        const lk = `${L.hours}|${gain}|${L.fill ?? 1}`;
        if (lk !== litKey) {
            await T(([h, g, fl]) => window.__tales.light(h, g, fl), [L.hours, gain, L.fill ?? 1]);
            litKey = lk;
        }
        const Wx = weatherAt(t);
        const wk = JSON.stringify(Wx);
        if (wk !== weatherKey) {
            const {from, ...w} = Wx ?? {};
            await T((x) => window.__tales.weather?.(x), w);
            weatherKey = wk;
        }
        const moves = {};
        const over = {};
        for (const key of castKeys) {
            const p = poseAt(key, worldOf(t));
            if (!p) continue;
            const {over: o, expect, crouch, ...m} = p;
            moves[idOf[key]] = m;
            const looks = looksAt(key, t);
            const ov = {...o, ...looks};
            if (o.pitchAdd !== undefined && looks.pitchAdd !== undefined) ov.pitchAdd = o.pitchAdd + looks.pitchAdd;
            // (a nibble between its lines: the jaw chews; on its line the voice drives it)
            const speaking = lines.some((l) => l.speaker === key && t >= l.t0 - 0.05 && t < l.t1 + 0.05);
            if (o.nibble !== undefined && !speaking) ov.jaw = o.nibble;
            if (speaking && o.pitchAdd !== undefined && o.pitchAdd < -0.2) ov.pitchAdd = o.pitchAdd * 0.35;
            delete ov.nibble;
            if (Object.keys(ov).length) over[idOf[key]] = ov;
            if (crouch && Math.round(t * FPS) % 30 === 0) await T(([id]) => window.__tales.act(id, "crouch", 1.3), [idOf[key]]);
        }
        const u = (t - shot.t0) / Math.max(shot.t1 - shot.t0, 0.01);
        // (a shot may hold still from a moment on: the robin flies out of a held frame)
        const raw = shot.lockAfter !== undefined && t - shot.t0 > shot.lockAfter && eased ? eased : viewOf(shot, Math.min(Math.max(u, 0), 1), fixes[shot.i]);
        let view = easeView(raw ?? eased, cutNow);
        // (the lens never in the ground or a bank. LONGFORM-1, the owner's "shakiness": this lifted the eased view in 0.06 rad
        // steps and wrote it back into the easing, so on a sloped bank the camera bobbed +-0.04 rad every frame (15 Hz).
        // Now the highest polar that clears the ground is found finely (0.01 rad), kept as a ceiling that drops at once and
        // rises slowly, and applied to the output only: the easing itself is never kicked)
        {
            const clearOf = async (v) => {
                const eye = {x: v.target.x + v.distance * Math.sin(v.polar) * Math.sin(v.azimuth), y: v.target.y + v.distance * Math.cos(v.polar), z: v.target.z + v.distance * Math.sin(v.polar) * Math.cos(v.azimuth)};
                return eye.y >= (await ground(eye.x, eye.z)) + Math.min(0.06 + v.distance * 0.06, 0.4);
            };
            let need = view.polar;
            // (v3's banks and beaches rise behind the lens: searched up to near-overhead, not 0.6 rad, or the lens stayed in
            // the slope and filmed the leaf litter)
            for (let k = 0; k < 140 && need > 0.25 && !(await clearOf({...view, polar: need})); k++) need -= 0.01;
            polarCap = cutNow || polarCap === null || need < polarCap ? need : polarCap + (need - polarCap) * 0.04;
            if (view.polar > polarCap) view = {...view, polar: polarCap};
        }
        if (cutNow || f % 10 === 0) {
            const subjects = (Array.isArray(shot.on) ? shot.on : [shot.on]).map((k) => idOf[k]);
            await T(([vs, ss]) => window.__tales.clearPath(vs, ss), [[view], subjects]);
            const focusId = idOf[shot.focus ?? (Array.isArray(shot.on) ? shot.on[0] : shot.on)];
            const fb = figure(focusId);
            const eye = {x: view.target.x + view.distance * Math.sin(view.polar) * Math.sin(view.azimuth), y: view.target.y + view.distance * Math.cos(view.polar), z: view.target.z + view.distance * Math.sin(view.polar) * Math.cos(view.azimuth)};
            await T(([d, a]) => window.__tales.focus(d, a), [shot.kind === "wide" || !fb ? null : Math.hypot(fb.mid.x - eye.x, fb.mid.y - eye.y, fb.mid.z - eye.z), shot.kind === "close" ? 0.5 : 0.6]);
        }
        lastShot = shot.i;
        const dt = (f === 0 ? 0.001 : 1 / FPS) * rateAt(t);
        const faces = await T(([tt, d, v, m, o]) => window.__tales.frameAt(tt, d, v, m, o), [t, dt, view, moves, over]);
        const sample = await T(() => window.__tales.sample());
        for (const [id, s] of Object.entries(sample)) if (s.pin) lastAt[id] = s.pin;
        const heads = Object.fromEntries(ids.map((id) => [keyOf[id], sample[id].head]));
        let shotJpg = null;
        if (capture) {
            shotJpg = await page.screenshot({type: "jpeg", quality: 92});
            writeFileSync(path.join(frames, `${String(f).padStart(5, "0")}.jpg`), shotJpg);
        }
        // THE DRAWN CHECK (coordinator 12-20: "measured from what is actually DRAWN, not from placement"): on every sixth
        // frame of a line, the frame drawn again with the speaker's own materials in an ID colour (pure magenta): those
        // pixels are exactly the speaker as drawn (hidden parts excluded). In a two-shot or an over-the-shoulder, the others the shot
        // is on every twelfth frame too.
        const drawn = {};
        if (capture) {
            const speakers = lines.filter((l) => t >= l.t0 && t < l.t1).map((l) => l.speaker);
            const others = ["two", "ots"].includes(shot.kind) ? [...(Array.isArray(shot.on) ? shot.on : [shot.on]), ...(shot.over ? [shot.over] : [])].filter((k) => !speakers.includes(k)) : [];
            const silent = !speakers.length && shot.kind !== "wide" ? (Array.isArray(shot.on) ? shot.on : [shot.on]) : [];
            const want = [...(f % 6 === 0 ? [...speakers, ...silent] : []), ...(f % 12 === 0 ? others : [])];
            // (LONGFORM-1: two of one kind on screen (a father and his pup) share their ID colour; each blob of it is given to
            // the one whose drawn box (from its pose) it sits nearest, so each is measured on its own pixels)
            const idOfSlug = {};
            for (const key of [...new Set(want)]) {
                if (!idOfSlug[slugOf[key]]) {
                    await T(([slug]) => window.__tales.hideKind(slug, true), [slugOf[key]]);
                    const b = await page.screenshot({type: "jpeg", quality: 92});
                    if (process.env.STAGE_ID_DEBUG && f % 60 === 0) writeFileSync(path.join(process.env.STAGE_ID_DEBUG, `id-${String(f).padStart(5, "0")}-${key}.jpg`), b);
                    await T(([slug]) => window.__tales.hideKind(slug, false), [slugOf[key]]);
                    idOfSlug[slugOf[key]] = await T(([x]) => window.__tales.idPixels(x), [b.toString("base64")]);
                }
                const all = idOfSlug[slugOf[key]];
                const twins = castKeys.filter((k) => k !== key && slugOf[k] === slugOf[key]);
                if (!twins.length || !all.blobs?.length) {
                    drawn[key] = all;
                    continue;
                }
                const centreOf = (k) => {
                    const sp = sample[idOf[k]]?.span;
                    return sp ? [(sp[0] + sp[1]) / 2, (sp[2] + sp[3]) / 2, Math.max(sp[1] - sp[0], 0.02)] : null;
                };
                const me = centreOf(key);
                const others = twins.map(centreOf).filter(Boolean);
                const dist = (m, c) => Math.hypot(m[0] - c[0], m[1] - c[1]) / c[2];
                const mine = me ? all.blobs.filter((bl) => others.every((o) => dist(bl.mid, me) <= dist(bl.mid, o))) : all.blobs;
                if (!mine.length) {
                    drawn[key] = {share: 0, box: null, mid: null};
                    continue;
                }
                const n = mine.reduce((a, bl) => a + bl.n, 0);
                drawn[key] = {share: +(n / all.px).toFixed(4), box: [Math.min(...mine.map((bl) => bl.box[0])), Math.max(...mine.map((bl) => bl.box[1])), Math.min(...mine.map((bl) => bl.box[2])), Math.max(...mine.map((bl) => bl.box[3]))],
                    mid: [mine.reduce((a, bl) => a + bl.mid[0] * bl.n, 0) / n, mine.reduce((a, bl) => a + bl.mid[1] * bl.n, 0) / n]};
            }
        }
        appendFileSync(qcFile, JSON.stringify({f, t: +t.toFixed(3), shot: shot.i, captured: capture, drawn, view: {d: +view.distance.toFixed(3), p: +view.polar.toFixed(3), a: +view.azimuth.toFixed(3)},
            cast: Object.fromEntries(ids.map((id) => [keyOf[id], {span: sample[id].span, clip: sample[id].clip, at: sample[id].at, head: heads[keyOf[id]], jaw: faces[id]?.jaw ?? 0, doing: moves[id]?.doing, beat: moves[id]?.beat, expect: poseAt(keyOf[id], worldOf(t))?.expect ?? null}]))}) + "\n");
        if (f % 150 === 0) log(`  frame ${f}/${nFrames} (${((Date.now() - began) / 1000).toFixed(0)} s)`);
    }
    // ---- the checks, per shot
    const rows = readFileSync(qcFile, "utf8").trim().split("\n").map((x) => JSON.parse(x));
    // (a shot not re-shot this pass keeps its last check: its frames are the last pass's)
    const last = report ? Object.fromEntries(report.map((r) => [r.i, r])) : {};
    report = shots.filter((s) => s.t0 < nFrames / FPS && inPart(s)).map((s) => (redo && !redo.has(s.i) && last[s.i] ? last[s.i] : checkShot(s, rows.filter((r) => r.shot === s.i), path.join(out, "frames"))));
    writeFileSync(cacheFile, JSON.stringify({nFrames, code: codeHash, hashes}, null, 1));
    for (const r of report) {
        log(`  shot ${r.i} ${r.kind} ${r.on} ${r.t0}-${r.t1}: ${r.ok ? "ok" : "FAIL " + r.problems.join("; ")}`);
        if (!r.ok && (!redo || redo.has(r.i))) {
            // (STORY-2's one failing kind: an over-the-shoulder whose foreground animal never appears. It is reframed, not
            // re-shot the same way: to a two-shot of both, and if the listener is still not drawn, to a single on the speaker)
            const sh = shots[r.i];
            const missing = (k) => r.problems.some((p) => p.startsWith(`${k} not drawn on screen in the ${sh.kind}`));
            if (sh.kind === "ots" && sh.over && missing(sh.over)) {
                const {over, rise, back, offset, ...rest} = sh;
                shots[r.i] = {...rest, kind: "two", on: [sh.on, over], focus: sh.on, reframed: "ots>two"};
                fixes[r.i] = {};
                log(`  shot ${r.i}: reframed from an over-the-shoulder to a two-shot (${over} never drawn in the foreground)`);
                continue;
            }
            if (sh.kind === "two" && sh.reframed && Array.isArray(sh.on) && sh.on.slice(1).some(missing)) {
                shots[r.i] = {...sh, kind: "medium", on: sh.focus ?? sh.on[0], reframed: `${sh.reframed}>single`};
                fixes[r.i] = {};
                log(`  shot ${r.i}: reframed to a single on ${shots[r.i].on} (the listener still not drawn)`);
                continue;
            }
            const fx = fixes[r.i];
            for (const p of r.problems) {
                if (/small/.test(p)) fx.ds = (fx.ds ?? 1) * 0.72;
                if (/big|cut off/.test(p)) fx.ds = (fx.ds ?? 1) * 1.3;
                if (/not drawn|not on screen|hidden/.test(p)) {
                    fx.daz = (fx.daz ?? 0) + 0.35;
                    fx.dpol = (fx.dpol ?? 0) - 0.1;
                    fx.ds = (fx.ds ?? 1) * 0.85;
                }
                if (/off-centre|too small|cut off/.test(p) && r.stats.drawnCentre) {
                    // (re-aimed on where it is drawn: the aim moved by its drawn centre's offset in the picture)
                    // (AUTO-STORY: the step learnt from the last one (a full step overshot a lapwing, -0.62 then +0.39; a
                    // 0.6 step barely moved a squirrel, 0.86 then 0.61): the offset's response to the last step sets this one)
                    const x = r.stats.drawnCentre[0];
                    let k = 0.6;
                    if (fx.lastX !== undefined && fx.lastStep) {
                        const response = (fx.lastX - x) / fx.lastStep;
                        if (response > 0.15 && response < 4) k = 0.9 / response;
                    }
                    const step = Math.max(-1.5, Math.min(1.5, x * k));
                    fx.shift = [(fx.shift?.[0] ?? 0) + step, (fx.shift?.[1] ?? 0) + r.stats.drawnCentre[1] * 0.3];
                    fx.lastX = x;
                    fx.lastStep = step;
                }
                if (/headroom/.test(p)) {
                    fx.ds = (fx.ds ?? 1) * 1.2;
                    fx.tdy = (fx.tdy ?? 0) + 0.2;
                }
                if (/dark/.test(p)) fx.gain = (fx.gain ?? 1) * 1.35;
                // (LONGFORM-1: black blocks on v3 are the lens inside a shrub or against a plant's cards (unlit shards the
                // near fade does not reach): the re-shoot swings the lens round and lifts it above the undergrowth)
                if (/black blocks/.test(p)) {
                    fx.daz = (fx.daz ?? 0) + 0.6;
                    fx.dpol = (fx.dpol ?? 0) - 0.15;
                }
            }
        }
    }
    // (AUTO-STORY: an actor drawn off to one side in every single on it (a squirrel at x 0.94 in all its mediums, its body
    // not where its pin says): the side learnt from its singles that were measured is given to its singles that were not)
    const sideOf = {};
    for (const r of report) {
        const sh = shots[r.i];
        if (!r.ok && ["close", "medium", "low"].includes(sh.kind) && typeof sh.on === "string" && r.stats.drawnCentre) (sideOf[sh.on] ??= []).push(r.stats.drawnCentre[0]);
    }
    for (const r of report) {
        const sh = shots[r.i];
        const xs = typeof sh.on === "string" ? sideOf[sh.on] : null;
        if (r.ok || !xs || xs.length < 2 || r.stats.drawnCentre || !["close", "medium", "low"].includes(sh.kind) || (redo && !redo.has(r.i))) continue;
        const mid = [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
        if (Math.abs(mid) > 0.3) fixes[r.i].shift = [(fixes[r.i].shift?.[0] ?? 0) + mid * 0.6, fixes[r.i].shift?.[1] ?? 0];
    }
    writeFileSync(path.join(out, "stage-qc.json"), JSON.stringify({pass, fixes, shots: report}, null, 1));
}
await close();
if (PART) {
    writeFileSync(path.join(out, "part.json"), JSON.stringify({part: [...PART], nFrames, passes, fixes: Object.fromEntries([...PART].map((i) => [i, fixes[i]])), code: codeHash, hashes}, null, 1));
    log(`part done: ${path.join(out, "part.json")}`);
    process.exit(0);
}

// ------------------------------------------------------------------ the picture, the screens
const qcRows = [];
if (existsSync(path.join(out, "qc-cache.jsonl"))) for (const r of readFileSync(path.join(out, "qc-cache.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x))) qcRows[r.f] = r;
for (let p = 1; p <= passes; p++) {
    const file = path.join(out, `qc-pass${p}.jsonl`);
    if (!existsSync(file)) continue;
    for (const r of readFileSync(file, "utf8").trim().split("\n").map((x) => JSON.parse(x))) if (r.captured) qcRows[r.f] = r;
}
writeFileSync(path.join(out, "screens.json"), JSON.stringify({fps: FPS, frames: qcRows.map((r) => r ? Object.fromEntries(Object.entries(r.cast).map(([k, c]) => [k, c.head && Math.abs(c.head[0]) < 1 && Math.abs(c.head[1]) < 1 && c.head[2] < 1 ? [c.head[0], c.head[1]] : null])) : null)}));
writeFileSync(path.join(out, "shots.json"), JSON.stringify(shots.map((s) => ({...s, fix: fixes[s.i]})), null, 1));
const enc = spawnSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", path.join(out, "frames", "%05d.jpg"), "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", path.join(out, "film.mp4")], {stdio: "inherit"});
if (enc.status !== 0) throw new Error("encode failed");
log(`film: ${path.join(out, "film.mp4")}`);

// ------------------------------------------------------------------ the checks
function lumaOf(file) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=54:96,format=gray", "-f", "rawvideo", "-"], {maxBuffer: 1 << 24});
    if (r.status !== 0) return null;
    let s = 0;
    for (const b of r.stdout) s += b;
    return s / r.stdout.length;
}
/** The share of a frame's pixels that are pure black (a GPU failure, never a real night: the darkest scene keeps some light). */
function blackShare(file) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=192:108,format=gray", "-f", "rawvideo", "-"], {maxBuffer: 1 << 24});
    if (r.status !== 0) return null;
    let n = 0;
    for (const b of r.stdout) if (b < 4) n++;
    return n / r.stdout.length;
}
function checkShot(s, rows, frameDir) {
    const problems = [];
    const stats = {};
    const spoken = lines.filter((l) => l.t0 < s.t1 && l.t1 > s.t0);
    const minFill = {close: 0.33, medium: 0.25, low: 0.25, ots: 0.2, two: 0.15, track: 0.12, wide: 0}[s.kind] ?? 0.2;
    // (a wide shot shows the place: its speaker small but drawn)
    const MIN_PIX = s.kind === "wide" ? 0.0002 : 0.0025;
    const drawnRows = (key) => rows.filter((r) => r.drawn && r.drawn[key]);
    for (const l of spoken) {
        const during = rows.filter((r) => r.t >= Math.max(l.t0, s.t0) && r.t < Math.min(l.t1, s.t1));
        if (during.length < 0.8 * FPS && during.length < (l.t1 - l.t0) * FPS * 0.8) continue;
        // (LONGFORM-2: a line whose speaker is not in the cast (a renamed key) fails its shot, not the whole film: ch8's
        // preview threw here after 17 minutes of filming)
        const c = during.map((r) => r.cast[l.speaker]).filter(Boolean);
        if (!c.length) {
            problems.push(`speaker ${l.speaker} not in the cast for line ${l.k}`);
            continue;
        }
        const jaws = c.map((x) => x.jaw);
        const mean = jaws.reduce((a, b) => a + b, 0) / jaws.length;
        const sd = Math.sqrt(jaws.reduce((a, b) => a + (b - mean) ** 2, 0) / jaws.length);
        // (what is drawn: the speaker's own pixels, sampled through the line)
        const d = during.filter((r) => r.drawn && r.drawn[l.speaker]).map((r) => r.drawn[l.speaker]);
        let inFrame, fill, headroom = 1;
        if (d.length) {
            inFrame = d.filter((x) => x.share >= MIN_PIX && x.box).length / d.length;
            const fills = d.map((x) => (x.box ? Math.max((x.box[1] - x.box[0]) / 2, (x.box[3] - x.box[2]) / 2) : 0)).sort((a, b) => a - b);
            fill = fills[Math.floor(fills.length / 2)];
            headroom = d.filter((x) => x.box && x.box[3] > 0.96).length / d.length;
        } else {
            inFrame = c.filter((x) => x.head && Math.abs(x.head[0]) < 0.92 && Math.abs(x.head[1]) < 0.92 && x.head[2] < 1).length / c.length;
            const fills = c.map((x) => (x.span ? Math.max((x.span[1] - x.span[0]) / 2, (x.span[3] - x.span[2]) / 2) : 0)).sort((a, b) => a - b);
            fill = fills[Math.floor(fills.length / 2)];
        }
        const mids = d.filter((x) => x.box).map((x) => [(x.box[0] + x.box[1]) / 2, (x.box[2] + x.box[3]) / 2]);
        if (mids.length && (s.kind === "close" || s.kind === "medium" || s.kind === "low")) {
            const mx = mids.map((m) => m[0]).sort((a, b) => a - b)[Math.floor(mids.length / 2)];
            const my = mids.map((m) => m[1]).sort((a, b) => a - b)[Math.floor(mids.length / 2)];
            stats.drawnCentre = [+mx.toFixed(3), +my.toFixed(3)];
            if (Math.abs(mx) > 0.35) problems.push(`speaker ${l.speaker} drawn off-centre for line ${l.k} (x ${mx.toFixed(2)})`);
        }
        stats[`line${l.k}`] = {speaker: l.speaker, drawnSamples: d.length, onScreen: +inFrame.toFixed(2), fill: +fill.toFixed(2), cutAtTop: +headroom.toFixed(2), jawSd: +sd.toFixed(3), jawMax: +Math.max(...jaws).toFixed(2)};
        if (inFrame < 0.9) problems.push(`speaker ${l.speaker} not drawn on screen for line ${l.k} (${(inFrame * 100).toFixed(0)}%)`);
        else if (minFill && fill < minFill) problems.push(`speaker ${l.speaker} too small for line ${l.k} (${(fill * 100).toFixed(0)}% < ${(minFill * 100).toFixed(0)}%)`);
        if (s.kind !== "close" && headroom > 0.5) problems.push(`speaker ${l.speaker} cut off at the top (no headroom) for line ${l.k}`);
        else if (fill > 0.95 && s.kind !== "close") problems.push(`speaker ${l.speaker} too big / cut off for line ${l.k}`);
        if (s.kind !== "wide" && (sd < 0.06 || Math.max(...jaws) < 0.25)) problems.push(`speaker ${l.speaker} mouth not moving on line ${l.k} (sd ${sd.toFixed(3)})`);
    }
    // (a two-shot or an over-the-shoulder shows everyone it is on, drawn; a shot with no words shows whom it is on)
    const mustSee = ["two", "ots"].includes(s.kind) ? [...(Array.isArray(s.on) ? s.on : [s.on]), ...(s.over ? [s.over] : [])] : !spoken.length && s.kind !== "wide" ? (Array.isArray(s.on) ? s.on : [s.on]) : [];
    for (const key of mustSee) {
        const d = drawnRows(key).map((r) => r.drawn[key]);
        if (!d.length) continue;
        const seen = d.filter((x) => x.share >= MIN_PIX * 0.6 && x.box).length / d.length;
        stats[`drawn_${key}`] = +seen.toFixed(2);
        if (seen < 0.7) problems.push(`${key} not drawn on screen in the ${s.kind} (${(seen * 100).toFixed(0)}%)`);
    }
    // the directed clip really playing (once it has had a quarter second to blend in)
    for (const key of castKeys) {
        const want = rows.filter((r) => r.cast[key].expect && r.cast[key].head && Math.abs(r.cast[key].head[0]) < 1 && Math.abs(r.cast[key].head[1]) < 1);
        if (want.length < 10) continue;
        const ok = want.filter((r) => r.cast[key].expect.includes(r.cast[key].clip)).length / want.length;
        stats[`clip_${key}`] = +ok.toFixed(2);
        if (ok < 0.5) problems.push(`${key}'s directed clip not playing (${(ok * 100).toFixed(0)}%: ${[...new Set(want.map((r) => r.cast[key].clip))].join("/")})`);
    }
    // no backwards motion, no teleports (on screen)
    for (const key of castKeys) {
        let moving = 0, back = 0, jumps = 0;
        const L = placed.cast[castKeys.indexOf(key)].length;
        for (let i = 3; i < rows.length; i += 1) {
            const a = rows[i - 3].cast[key].at, b = rows[i].cast[key].at;
            const vis = rows[i].cast[key].head && Math.abs(rows[i].cast[key].head[0]) < 1 && Math.abs(rows[i].cast[key].head[1]) < 1;
            if (!a || !b || !vis) continue;
            const dx = b.x - a.x, dz = b.z - a.z;
            const step = Math.hypot(dx, dz);
            const dt = (rows[i].t - rows[i - 3].t) * rateAt(rows[i].t);
            if (dt <= 0) continue;
            const flying = rows[i].cast[key].doing === "fly";
            if (step / dt > (flying ? 25 : 12)) jumps += 1;
            if (step / dt < Math.max(0.06, L / 3)) continue;
            moving += 1;
            if ((dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / step < -0.2) back += 1;
        }
        if (jumps) problems.push(`${key} jumped ${jumps}x`);
        if (moving >= 6 && back / moving > 0.25) problems.push(`${key} moved backwards (${((back / moving) * 100).toFixed(0)}%)`);
        stats[`motion_${key}`] = {moving, back, jumps};
    }
    // LONGFORM-1 (the owner saw shakiness): no camera shake. The view's frame-to-frame second difference (polar, azimuth,
    // distance relative to itself) over 0.012 rad on more than 4% of a shot's frames is a jittering camera; a subject drawn
    // with its position jerking (second difference over 6% of its length a frame, not in flight) on more than 4% too
    {
        let jerks = 0, n = 0;
        const subj = {};
        for (let i = 2; i < rows.length; i++) {
            const a = rows[i - 2], b = rows[i - 1], c = rows[i];
            if (c.f - a.f !== 2) continue;
            n += 1;
            const dd = Math.abs(c.view.d - 2 * b.view.d + a.view.d) / Math.max(b.view.d, 0.1);
            const dp = Math.abs(c.view.p - 2 * b.view.p + a.view.p);
            const da = Math.abs(angle(c.view.a - b.view.a) - angle(b.view.a - a.view.a));
            if (Math.max(dd, dp, da) > 0.012) jerks += 1;
            for (const key of castKeys) {
                const A = a.cast[key].at, Bp = b.cast[key].at, Cp = c.cast[key].at;
                const vis = c.cast[key].head && Math.abs(c.cast[key].head[0]) < 1 && Math.abs(c.cast[key].head[1]) < 1;
                // (in flight or afloat: a bird's flap and the water's bob are not jitter)
                if (!A || !Bp || !Cp || !vis || ["fly", "swim"].includes(c.cast[key].doing) || ["fly", "swim"].includes(b.cast[key].doing)) continue;
                const j = Math.hypot(Cp.x - 2 * Bp.x + A.x, Cp.y - 2 * Bp.y + A.y, Cp.z - 2 * Bp.z + A.z) / Math.max(Bp.length ?? 0.3, 0.1);
                subj[key] = (subj[key] ?? 0) + (j > 0.06 ? 1 : 0);
            }
        }
        stats.shake = n ? +(jerks / n).toFixed(3) : 0;
        if (n >= 10 && jerks / n > 0.04) problems.push(`camera shake (${((jerks / n) * 100).toFixed(0)}% of frames jerk)`);
        for (const [key, m] of Object.entries(subj)) if (n >= 10 && m / n > 0.04) problems.push(`${key} jitters (${((m / n) * 100).toFixed(0)}% of frames)`);
    }
    // the picture bright enough (the middle frame and the ends)
    const caps = rows.filter((r) => r.captured);
    const sampleFrames = caps.length ? [caps[0], caps[Math.floor(caps.length / 2)], caps[caps.length - 1]] : [];
    const lum = sampleFrames.map((r) => lumaOf(path.join(frameDir, `${String(r.f).padStart(5, "0")}.jpg`))).filter((x) => x !== null);
    const luma = lum.length ? lum.reduce((a, b) => a + b, 0) / lum.length : null;
    stats.luma = luma === null ? null : +luma.toFixed(1);
    if (luma !== null && luma < (direction.lumaFloor ?? 62)) problems.push(`too dark (luma ${luma.toFixed(0)})`);
    // (LONGFORM-2: black blocks. Under GPU pressure (several high-quality v3 stages at once) whole rectangles of a frame came
    // back pure black (12 of 41 sampled frames in a chapter). Every fifth captured frame is checked: more than 2% of its
    // pixels pure black in a frame fails the shot, so the shot cache films it again)
    const black = caps.filter((_, i) => i % 5 === 0).map((r) => blackShare(path.join(frameDir, `${String(r.f).padStart(5, "0")}.jpg`))).filter((x) => x !== null);
    const worst = black.length ? Math.max(...black) : 0;
    stats.black = +worst.toFixed(3);
    if (worst > 0.02) problems.push(`black blocks (${(worst * 100).toFixed(0)}% of a frame)`);
    return {i: s.i, kind: s.kind, on: s.on, t0: s.t0, t1: s.t1, ok: !problems.length, problems, stats};
}
