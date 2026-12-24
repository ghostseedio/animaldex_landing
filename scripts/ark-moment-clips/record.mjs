#!/usr/bin/env node
/**
 * Ark moment clips (3.4 round 3, lane C34R3-CLIPS; development only, never in the site's bundle). Fills
 * `ark_moments.video_url / poster_url / video_seconds` (S8) with a short vertical film of the REAL Ark at the moment's
 * animal: 1080×1920, H.264, 30 fps, at most 3 MB, plus a JPEG poster; with real sound (sound.mjs: its habitat's soundscape
 * and the species' own call, AAC 48 kHz stereo, owner 12-11). No words are burned in: the apps draw
 * the moment's words and the species' Power chip over it, in every language.
 *
 * The world is production's own read of who is aboard (`/api/ark/voyage`, fetched at recording time), mounted as the
 * site mounts it (`clip-entry.ts`), the world clock at the real time of the recording. The engine decides; the clip is the
 * place, never a re-enactment: the camera follows the moment's animal (with its young for a birth); if it is gone or not
 * drawn, one of its kind; if the moment is the Ark's own, a wide shot of its zone.
 * An extinction (C34-DEATHCLIPS, owner 12-10) is never a zone shot without the animal: `death.mjs` films the death
 * itself at its own time (the scene's replay of the recorded event: the last one's dying act, or the hunt that ended
 * the kind), else the newest earlier clip of that animal, else its species' icon art.
 *
 *   node --env-file=<.env with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY> scripts/ark-moment-clips/record.mjs [options]
 *
 *   --max <n>        clips this run (default 12, at most 12)
 *   --hours <h>      moments newer than this (default 48)
 *   --seconds <s>    clip length (default 8; 6–10)
 *   --only <ids>     these moment ids only (comma-separated), whatever their age or clip
 *   --dry            film only: nothing uploaded, no row changed
 *   --out <dir>      where clips, posters, the read and the summary go (default /Users/lennybeadle/AnimalDex-work/c34r3-clips/runs/<time>)
 *   --keep-days <d>  storage folders older than this are deleted (default 10; moments expire in 3–7 days)
 *   --night film     film at the Ark's night too (default: defer, see NIGHT_AGE_H)
 *   --plan           print the picks in order and stop (nothing filmed, nothing read but the moments)
 *   --fixture <f>    FRIENDS-TOGETHER: film these moment rows (a JSON list, as ark_moments rows with their facts) instead
 *                    of the table's; always --dry (nothing uploaded, no row changed): a forced cooperation moment's check
 *
 * FRIENDS-TOGETHER (owner 2026-12-19): the engine's cooperation moments (`friends_together`, `your_friends_together`,
 * migration 20270262100000: a friend's warning with its chain, a friendship a save made, fleeing together, settling near a
 * friend) are filmed first, a pair of two kinds before a pair of one, and at their own time with BOTH friends (and the
 * hunter): `clip-entry.ts` `together`, the beats and motions of `src/ark-scene/together-film.ts` (each one fact of the chain).
 *
 * Picks (at most 12 a run, none older than 48 h or with a clip already), in this order: an event with a published public
 * moment (Discover shows only moments with a clip, 20270122163000); then extinctions (a zone shot) and births,
 * generations and the other action kinds of animals of 50 g and up; then first-aboard animals of 50 g and up, the
 * biggest first; then the action of tiny animals (under 50 g, or of unknown mass); tiny first-aboard animals last. Within each: an event someone owns or that is published before a public one waiting to be picked; then the
 * newest. Public moments not yet published are filmed when the publisher could still pick them (≤24 h old, ≥6 h to run):
 * it prefers a moment with a clip. One clip serves every row of one event (the arrival's first_aboard and
 * your_first_aboard; a litter's rows): rows are grouped by their voyage event, and ark_moment_set_clip_v1 also sets the
 * clip on the event's other rows.
 * A moment that failed twice is left (the ledger in the runs folder). Needs a GPU (WebGL at 1080×1920; a Mac), ffmpeg
 * and playwright-core's Chromium. Nothing is posted anywhere.
 *
 * CLIP-VOICES (owner 2026-12-20: every clip has dialogue, and no shaking): each film is checked for camera shake
 * (`shake.py`, LONGFORM-1's limits measured from the picture) and a shaky one is not kept (the next run films it again);
 * then the animals in it speak (`voice.mjs`: lines by Gemini from the moment's facts, ElevenLabs eleven_v4 within the
 * clips' daily allowance, else Google Chirp 3 HD), mixed over the place and its calls (`sound.mjs`). The lines' word
 * timings go beside the clip in the bucket (`<stem>.words.json`, `<stem>.vtt`) for the apps' captions. Paid calls: one
 * Gemini call (a few hundred tokens) and the voice per clip, in ~/AnimalDex-work/clip-voices/ledger.jsonl.
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {deathClip} from "./death.mjs";
import {addSound} from "./sound.mjs";
import {momentScene, voiceClip} from "./voice.mjs";
import {cameraShake} from "./camera-shake.mjs";
import {holdFriendsForSocial} from "./social-hold.mjs";
import {namesToDelete, publishedClipUrls} from "./prune.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const HOME = "/Users/lennybeadle/AnimalDex-work/c34r3-clips";
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = path.resolve(arg("out", path.join(HOME, "runs", stamp)));
const max = Math.min(Math.max(Math.round(Number(arg("max", "12"))) || 12, 1), 12);
const hours = Math.min(Math.max(Number(arg("hours", "48")) || 48, 1), 48);
const seconds = Math.min(Math.max(Number(arg("seconds", "8")) || 8, 6), 10);
const only = arg("only", "").split(",").map((s) => s.trim()).filter(Boolean);
const fixture = arg("fixture", "");
const dry = flag("dry") || Boolean(fixture);
const keepDays = Math.max(Number(arg("keep-days", "10")) || 10, 4);
const MAX_BYTES = 3 * 1024 * 1024;
/** Room kept for the sound track (128 kb/s AAC: ~16 KB a second; a 12 s death clip ~190 KB). */
const SOUND_BYTES = 200 * 1024;
const BUCKET = "ark-moment-clips";
const SITE = "https://animaldex.app";
const WIDE = new Set(["ark_milestone"]);
/** Deaths: filmed by `death.mjs` (the replay of the death, else a memorial clip, else the icon art), at most this many a run. */
const DEATH = new Set(["extinction"]);
const DEATHS_PER_RUN = 3;
const WITH_YOUNG = new Set(["your_young", "first_young"]);
const LEDGER = path.join(HOME, "ledger.json");
/** At the Ark's night, moments younger than this wait for daylight (the oldest wait is about 12 h; the window is 48 h). */
const NIGHT_AGE_H = 30;

const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (node --env-file=…)");
const authHeaders = {apikey: serviceKey, Authorization: `Bearer ${serviceKey}`};

async function rest(pathAndQuery, init = {}) {
    const response = await fetch(`${supabaseUrl}/rest/v1/${pathAndQuery}`, {...init, headers: {...authHeaders, "Content-Type": "application/json", ...(init.headers ?? {})}});
    const text = await response.text();
    if (!response.ok) throw new Error(`rest ${pathAndQuery.split("?")[0]} ${response.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
}

function run(command, args, input) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: [input ? "pipe" : "ignore", "pipe", "pipe"]});
        let err = "";
        let outText = "";
        child.stdout.on("data", (chunk) => (outText += chunk));
        child.stderr.on("data", (chunk) => (err += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(outText) : reject(new Error(`${command} exited ${code}: ${err.trim().slice(-400)}`))));
        if (input) child.stdin.end(input);
    });
}

// ---------------------------------------------------------------- the picks
const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : {};
const since = new Date(Date.now() - hours * 3_600_000).toISOString();
const select = "id,kind,tier,voyage_id,event_ids,subject_animal_id,species_profile_id,zone,happened_at,published_at,expires_at,video_url,facts";
/** FRIENDS-TOGETHER: the cooperation moments (filmed first, with both friends: `together`). */
const FRIENDS = new Set(["friends_together", "your_friends_together"]);
const rows = fixture
    ? JSON.parse(readFileSync(fixture, "utf8"))
    : only.length
    ? await rest(`ark_moments?select=${select}&id=in.(${only.join(",")})`)
    : await rest(`ark_moments?select=${select}&kind=neq.battle&video_url=is.null&happened_at=gte.${encodeURIComponent(since)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=happened_at.desc&limit=1000`);
/** A public moment the publisher could still pick (private.ark_moments_collect: ≤24 h old, ≥6 h before it ends). */
const candidate = (row) => row.tier === "public" && !row.published_at && Date.parse(row.happened_at) > Date.now() - 24 * 3_600_000
    && Date.parse(row.expires_at) > Date.now() + 6 * 3_600_000;
// One event, one clip: rows that share a voyage event (an arrival, a litter, an extinction); rows with none (the
// milestones) by the same animal (or kind and zone) at the same time.
const groups = new Map();
for (const row of rows) {
    const events = (row.event_ids ?? []).map(Number).filter(Number.isFinite);
    const key = events.length
        ? `ev|${row.voyage_id}|${Math.min(...events)}|${WIDE.has(row.kind) || DEATH.has(row.kind) ? "wide" : "near"}`
        : `${row.subject_animal_id ?? "-"}|${row.subject_animal_id ? "" : `${row.species_profile_id ?? "-"}|${row.zone ?? "-"}`}|${row.happened_at}|${WIDE.has(row.kind) || DEATH.has(row.kind) ? "wide" : "near"}`;
    const group = groups.get(key) ?? {key, rows: [], own: false, published: false, candidate: false, at: row.happened_at};
    group.rows.push(row);
    group.own ||= row.tier === "own";
    group.published ||= row.tier === "public" && Boolean(row.published_at);
    group.candidate ||= candidate(row);
    if (row.happened_at > group.at) group.at = row.happened_at;
    groups.set(key, group);
}
// The lead row (whose animal the camera follows): an own row first (a parent with its young, the owner's animal).
for (const group of groups.values()) group.rows.sort((a, b) => Number(b.tier === "own") - Number(a.tier === "own"));
const usable = [...groups.values()].filter((group) => fixture || only.length || group.own || group.published || group.candidate);
for (const group of usable) {
    group.friends = group.rows.some((row) => FRIENDS.has(row.kind));
    group.cross = group.friends && group.rows.some((row) => row.facts?.cross === true);
}

// Size: the species' (else its kind's) adult mass; first-aboard animals under 50 g (or of unknown mass) go last.
const TINY_KG = 0.05;
const massOf = new Map();
{
    const ids = [...new Set(usable.flatMap((group) => group.rows.map((row) => row.species_profile_id)).filter(Boolean))];
    for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100);
        for (const r of await rest(`voyage_species_traits?select=species_profile_id,adult_mass_kg&species_profile_id=in.(${part.join(",")})`)) {
            if (r.adult_mass_kg !== null) massOf.set(r.species_profile_id, Number(r.adult_mass_kg));
        }
        const missing = part.filter((id) => !massOf.has(id));
        if (!missing.length) continue;
        const kinds = await rest(`voyage_species?select=species_profile_id,parent_species_profile_id&species_profile_id=in.(${missing.join(",")})&parent_species_profile_id=not.is.null`);
        if (!kinds.length) continue;
        for (const r of await rest(`voyage_species_traits?select=species_profile_id,adult_mass_kg&species_profile_id=in.(${[...new Set(kinds.map((k) => k.parent_species_profile_id))].join(",")})`)) {
            for (const k of kinds) if (k.parent_species_profile_id === r.species_profile_id && r.adult_mass_kg !== null) massOf.set(k.species_profile_id, Number(r.adult_mass_kg));
        }
    }
}
const ABOARD = new Set(["first_aboard", "your_first_aboard"]);
for (const group of usable) {
    group.mass = massOf.get(group.rows[0].species_profile_id) ?? null;
    const big = group.mass !== null && group.mass >= TINY_KG;
    const aboard = group.rows.every((row) => ABOARD.has(row.kind));
    // 0 action of a ≥50 g animal or a wide zone shot · 1 a ≥50 g animal aboard · 2 action of a tiny one · 3 a tiny one aboard
    group.death = group.rows.some((row) => DEATH.has(row.kind));
    group.band = group.rows.some((row) => WIDE.has(row.kind) || DEATH.has(row.kind)) ? 0 : aboard ? (big ? 1 : 3) : (big ? 0 : 2);
}
const ordered = usable
    .filter((group) => fixture || only.length || (ledger[group.key]?.fails ?? 0) < 2)
    // (FRIENDS-TOGETHER: a cooperation moment before any routine one; a pair of two kinds before a pair of one.)
    .sort((a, b) => Number(b.friends) - Number(a.friends) || Number(b.cross) - Number(a.cross)
        || Number(b.published) - Number(a.published)
        || a.band - b.band
        || Number(b.own || b.published) - Number(a.own || a.published)
        || (a.band % 2 === 1 ? (b.mass ?? 0) - (a.mass ?? 0) : 0)
        || Date.parse(b.at) - Date.parse(a.at));
const bands = [0, 1, 2, 3].map((band) => ordered.filter((group) => group.band === band).length);
log(`${rows.length} moments without a clip in ${hours} h → ${groups.size} events, ${ordered.length} to film (${ordered.filter((g) => g.published).length} published; ${bands[0]} action, ${bands[1]} aboard ≥50 g, ${bands[2]} tiny action, ${bands[3]} tiny aboard); filming up to ${max}`);
if (flag("plan")) {
    for (const group of ordered.slice(0, 40)) log(`  ${group.published ? "P" : group.own ? "O" : "c"}${group.friends ? ` friends ${group.rows[0].facts?.type ?? "?"}${group.cross ? " cross" : ""}` : ""} band ${group.band} ${group.mass ?? "?"} kg ${group.rows.map((r) => `${r.kind}/${r.tier}`).join(",")} ${group.at}`);
    process.exit(0);
}
mkdirSync(out, {recursive: true});
if (!ordered.length) {
    writeFileSync(path.join(out, "summary.json"), JSON.stringify({at: new Date().toISOString(), made: [], skipped: [], note: "nothing to film"}, null, 2));
    log("nothing to film");
    process.exit(0);
}

/** A parent's young aboard now, the newest litter first (the ones the moment is about). */
async function youngOf(id) {
    const kids = await rest(`voyage_animals?select=id,born_ark_day&status=eq.present&or=(parent_a.eq.${id},parent_b.eq.${id})&order=born_ark_day.desc.nullslast&limit=12`);
    if (!kids.length) return [];
    const newest = kids[0].born_ark_day;
    return kids.filter((kid) => newest === null || Math.abs((kid.born_ark_day ?? 0) - newest) < 0.5).slice(0, 5).map((kid) => kid.id);
}


/** CLIP-VOICES: the camera shake of a film (`shake.py`); null when it could not be measured (never blocks a clip). */
async function shakeOf(file) {
    try {
        return JSON.parse(await run(process.env.ARK_CLIPS_PYTHON || "python3", [path.join(root, "scripts/ark-moment-clips/shake.py"), file]));
    } catch (error) {
        log(`  shake: not measured (${error instanceof Error ? error.message.slice(0, 160) : error})`);
        return null;
    }
}

/**
 * A filmed clip checked (size, codec, frame, length) and, unless --dry, uploaded and set on its event's rows. `posterBytes`:
 * the poster's JPEG from the filming (undefined: `posterFile` is already written). Null when it was off the brief.
 */
async function finish(group, name, file, posterFile, posterBytes, about, note) {
    let bytes = statSync(file).size;
    if (bytes > MAX_BYTES - SOUND_BYTES) {
        const smaller = file.replace(/\.mp4$/, "-s.mp4");
        await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-maxrate", "2000k", "-bufsize", "4000k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", smaller]);
        await run("mv", [smaller, file]);
        bytes = statSync(file).size;
    }
    if (bytes > MAX_BYTES - SOUND_BYTES) {
        note(`${(bytes / 1048576).toFixed(2)} MB after a second encode`);
        return null;
    }
    // Real sound (owner 12-11): the zone's soundscape + the species' own call (+ the hunter's in a hunt that ended a kind).
    const soundLead = group.rows.find((row) => DEATH.has(row.kind)) ?? group.rows[0];
    let other = null;
    let featured = soundLead.species_profile_id;
    if (about.together) {
        // (FRIENDS-TOGETHER: the lookout's call at its warning, the helped one's after: `sound.mjs` design.)
        featured = about.together.helperSpecies ?? featured;
        other = about.together.helpedSpecies ?? null;
    }
    if (about.death?.predatorSlug) {
        other = (await rest(`species_profiles?select=id&landing_page_slug=eq.${encodeURIComponent(about.death.predatorSlug)}&limit=1`).catch(() => []))[0]?.id ?? null;
    }
    const silent = file.replace(/\.mp4$/, "-silent.mp4");
    await run("mv", [file, silent]);
    // CLIP-VOICES: no shaking camera. LONGFORM-1's check on the camera itself where the filming reported it
    // (`camera-shake.mjs`); else measured from the picture (`shake.py`: a death's replay or memorial film). The picture's
    // measure is logged either way (animals and leaves moving at the picture's edges can read as motion there).
    const shake = await shakeOf(silent);
    about.shake = shake;
    if (about.camera) {
        log(`  camera: ${Math.round(about.camera.share * 100)}% of frames jerk (worst ${about.camera.worst}); picture ${shake ? `${Math.round(shake.jerk_share * 100)}%` : "n/a"}`);
        if (about.camera.shaky) {
            note(`camera shake (${Math.round(about.camera.share * 100)}% of frames jerk, LONGFORM-1's check)`);
            return null;
        }
    } else if (shake?.shaky) {
        note(`camera shake (${Math.round(shake.jerk_share * 100)}% of frames jerk in the picture: ${shake.zoom_jerks} zoom, ${shake.pan_jerks} pan)`);
        return null;
    }
    // CLIP-VOICES: the animals speak (voice.mjs); a clip nobody could voice keeps its place and calls, and says so.
    let speech = null;
    try {
        const seconds = Number(JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", silent])).format.duration);
        const predator = about.death?.predatorSlug ? (await rest(`species_profiles?select=display_name&landing_page_slug=eq.${encodeURIComponent(about.death.predatorSlug)}&limit=1`).catch(() => []))[0]?.display_name ?? null : null;
        const scene = await momentScene({rows: group.rows, about: {...about, death: about.death ? {...about.death, predator} : null}, seconds});
        speech = await voiceClip({seconds, scene, out: path.join(out, `.voice-${name}`), log, clip: name});
    } catch (error) {
        log(`  voice: failed (${error instanceof Error ? error.message.slice(0, 200) : error})`);
    }
    if (!speech) log("  voice: NONE (this clip has no dialogue: listed for the re-voice backfill)");
    about.sound = await addSound({file: silent, out: file, kind: soundLead.kind, zone: soundLead.zone, featured, other, death: about.death ? {hunt: Boolean(about.death.window?.hunt && other), source: about.death.source} : null, together: about.together ? {warnAt: about.together.warnAt, call: about.together.call, after: about.together.after} : null, seed: soundLead.id, speech, log});
    bytes = statSync(file).size;
    if (posterBytes !== undefined) await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-i", "-", "-frames:v", "1", "-q:v", "4", posterFile], posterBytes ?? Buffer.alloc(0)).catch(async () => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", "2.5", "-i", file, "-frames:v", "1", "-q:v", "4", posterFile]));
    const probe = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate,codec_type:format=duration,size", "-of", "json", file]));
    const video = probe.streams.find((s) => s.codec_type === "video");
    const problems = [];
    if (video?.codec_name !== "h264") problems.push(`codec ${video?.codec_name}`);
    if (video?.width !== 1080 || video?.height !== 1920) problems.push(`${video?.width}×${video?.height}`);
    if (video?.r_frame_rate !== "30/1") problems.push(`fps ${video?.r_frame_rate}`);
    const audio = probe.streams.find((s) => s.codec_type === "audio");
    if (audio?.codec_name !== "aac") problems.push(`audio ${audio?.codec_name ?? "missing"}`);
    const duration = Number(probe.format.duration);
    if (!(duration >= 5.9 && duration <= (group.death ? 12.1 : 10.1))) problems.push(`${duration} s`);
    if (problems.length) {
        note(`off-brief: ${problems.join(", ")}`);
        return null;
    }
    const lead = group.rows[0];
    const entry = {name, ids: group.rows.map((r) => r.id), kinds: [...new Set(group.rows.map((r) => r.kind))], tier: group.own ? "own" : "public", happened: lead.happened_at, ...about, seconds: Math.round(duration * 100) / 100, bytes, video: file, poster: posterFile, url: null, rows: 0};
    if (!dry) {
        const day = new Date().toISOString().slice(0, 10);
        // (A new name every time: a public URL is cached, never written over: `blog-share-images`.)
        const stem = `${day}/${lead.id}-${createHash("sha1").update(`${group.key}|${Date.now()}`).digest("hex").slice(0, 8)}`;
        const upload = async (local, objectName, type) => {
            const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(local)});
            if (!response.ok) throw new Error(`upload ${objectName} ${response.status}: ${(await response.text()).slice(0, 200)}`);
            return `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${objectName}`;
        };
        const videoUrl = await upload(file, `${stem}.mp4`, "video/mp4");
        const posterUrl = await upload(posterFile, `${stem}.jpg`, "image/jpeg");
        // CLIP-VOICES: the spoken lines' word timings beside the clip (same stem), for the apps' captions.
        if (speech) {
            await upload(speech.wordsFile, `${stem}.words.json`, "application/json").catch((error) => log(`  words not uploaded: ${error.message}`));
            await upload(speech.vttFile, `${stem}.vtt`, "text/vtt").catch((error) => log(`  vtt not uploaded: ${error.message}`));
        }
        const changed = await rest("rpc/ark_moment_set_clip_v1", {method: "POST", body: JSON.stringify({p_moment_ids: entry.ids, p_video_url: videoUrl, p_poster_url: posterUrl, p_video_seconds: entry.seconds})});
        entry.url = videoUrl;
        entry.posterUrl = posterUrl;
        entry.rows = changed;
        log(`  uploaded ${(bytes / 1048576).toFixed(2)} MB; ${changed} row(s) set`);
    }
    delete ledger[group.key];
    made.push(entry);
    return entry;
}

/**
 * FRIENDS-TOGETHER: a cooperation moment's film (`clip-entry.ts` `together`): at its own time, both friends and the hunter,
 * the beats of `together-film.ts`. Kept when each beat's lead was in the picture in most of its frames (the lookout while it
 * notices, the helped one while it reacts, both at the end) and the lead was not hidden; then `finish` (its sound: the
 * lookout's call at the warning when it called).
 */
async function filmTogether(page, group, lead, name, note) {
    const facts = group.rows.find((row) => row.facts?.helper_id)?.facts ?? lead.facts ?? {};
    if (!facts.helper_id || !facts.helped_id) return note("no friends in its facts");
    const spec = {
        at: Date.parse(lead.happened_at),
        helper: facts.helper_id,
        helped: facts.helped_id,
        hunter: facts.hunter_id ?? null,
        facts: {type: facts.type, how: facts.how ?? null, vantage: facts.vantage ?? null, signal: facts.signal ?? null, outcome: facts.outcome ?? null},
        seconds: 10
    };
    try {
        const prepared = await page.evaluate((s) => window.__clips.together(s), spec);
        log(`  together: ${facts.type} ${facts.helper_name ?? "?"} -> ${facts.helped_name ?? "?"}${facts.hunter_name ? ` (${facts.hunter_name})` : ""}; warning at ${prepared.plan.warnAt.toFixed(1)} s; ${prepared.plan.told.join("; ")}; world ${prepared.world}, hour ${prepared.hour}, dark ${prepared.dark}; drawn ${JSON.stringify(prepared.drawn)}; check ${JSON.stringify(prepared.check)}`);
        const file = path.join(out, `${name}.mp4`);
        const encoder = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", "2400k", "-bufsize", "4800k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-movflags", "+faststart", file], {stdio: ["pipe", "ignore", "pipe"]});
        let encoderError = "";
        encoder.stderr.on("data", (chunk) => (encoderError += chunk));
        const encoded = new Promise((resolve, reject) => encoder.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${encoderError.slice(-300)}`)))));
        const perBeat = new Map();
        const roles = {};
        let frames = 0;
        let looked = 0;
        let clear = 0;
        let poster = null;
        const posterAt = Math.round((prepared.plan.warnAt + 1.2) * 30);
        const cams = [];
        const cuts = [];
        let lastBeat = null;
        for (;;) {
            const frame = await page.evaluate(() => window.__clips.frame(0.9));
            cams.push(frame.cam ?? null);
            if (lastBeat !== null && frame.act !== lastBeat) cuts.push(cams.length - 1);
            lastBeat = frame.act;
            const bytes = Buffer.from(frame.image.slice(frame.image.indexOf(",") + 1), "base64");
            if (!bytes.length) throw new Error(`frame ${frame.index} came back empty`);
            if (!encoder.stdin.write(bytes)) await new Promise((resolve) => encoder.stdin.once("drain", resolve));
            frames += 1;
            const beat = perBeat.get(frame.act) ?? {frames: 0, seen: 0};
            beat.frames += 1;
            if (frame.seen) beat.seen += 1;
            perBeat.set(frame.act, beat);
            for (const [role, inIt] of Object.entries(frame.roles ?? {})) roles[role] = (roles[role] ?? 0) + (inIt ? 1 : 0);
            if (frame.hidden !== null && frame.hidden !== undefined) {
                looked += 1;
                if (frame.hidden <= 0.5) clear += 1;
            }
            // (The poster: the helped one reacting, just after the warning, with its lead in the picture.)
            if (frame.seen && (!poster || frame.index <= posterAt)) poster = bytes;
            if (frame.done) break;
        }
        encoder.stdin.end();
        await encoded;
        await page.evaluate(() => window.__clips.end());
        const beats = Object.fromEntries([...perBeat].map(([beat, v]) => [beat, Math.round((v.seen / Math.max(v.frames, 1)) * 100) / 100]));
        const visible = looked ? clear / looked : null;
        const share = Object.fromEntries(Object.entries(roles).map(([role, n]) => [role, Math.round((n / Math.max(frames, 1)) * 100) / 100]));
        log(`  filmed ${frames} frames; each beat's lead in the picture ${JSON.stringify(beats)}; in the picture ${JSON.stringify(share)}; lead not hidden ${visible === null ? "n/a" : `${(visible * 100).toFixed(0)}%`}`);
        if (Object.values(beats).some((v) => v < 0.6) || (visible !== null && visible < 0.6)) return note(`the friends were not seen well enough (${JSON.stringify(beats)}, not hidden ${visible === null ? "n/a" : (visible * 100).toFixed(0)}%)`);
        const signalCall = (facts.signal ?? (facts.how === "lookout" ? "call" : null)) === "call";
        return await finish(group, name, file, path.join(out, `${name}.jpg`), poster, {camera: cameraShake(cams, cuts), together: {type: facts.type, helper: facts.helper_id, helped: facts.helped_id, hunter: facts.hunter_id ?? null, helperSpecies: facts.helper_species ?? null, helpedSpecies: facts.helped_species ?? null, warnAt: prepared.plan.warnAt, after: Math.min(prepared.plan.warnAt + 4.5, 8), call: signalCall && prepared.plan.warnAt > 0, beats, share, told: prepared.plan.told}, facts: {type: facts.type, how: facts.how ?? null, sense: facts.sense ?? null, vantage: facts.vantage ?? null, signal: facts.signal ?? null, outcome: facts.outcome ?? null, cross: facts.cross === true, helper_name: facts.helper_name ?? null, helped_name: facts.helped_name ?? null, hunter_name: facts.hunter_name ?? null}, world: prepared.world, hour: prepared.hour, dark: prepared.dark, seen: Math.min(...Object.values(beats)), visible: visible === null ? null : Math.round(visible * 100) / 100}, note);
    } catch (error) {
        note(error instanceof Error ? error.message.slice(0, 300) : String(error));
        await page.evaluate(() => window.__clips?.end?.()).catch(() => undefined);
        return null;
    }
}

// ---------------------------------------------------------------- the Ark, as production has it now
const data = path.join(out, ".data");
mkdirSync(data, {recursive: true});
const voyageResponse = await fetch(`${SITE}/api/ark/voyage`, {headers: {"User-Agent": "AnimalDex-ark-moment-clips"}});
if (!voyageResponse.ok) throw new Error(`${SITE}/api/ark/voyage ${voyageResponse.status}`);
writeFileSync(path.join(data, "voyage.json"), Buffer.from(await voyageResponse.arrayBuffer()));

// ---------------------------------------------------------------- deaths first (`death.mjs`: the death itself, replayed)
const made = [];
const skipped = [];
const started = Date.now();
/**
 * CLIP-VOICES (12-20): the browser gone (the run's watchdog, a crash) is the run's failure, not the moment's. The 14:16 UTC
 * run's watchdog killed Chromium and every moment left in the run got a fail (two runs like that left 211 moments never
 * filmed again). Now such a failure is not counted, and the run stops filming.
 */
let browserGone = false;
const BROWSER_GONE = /Target page, context or browser has been closed|Browser has been closed|browser has disconnected/i;
const noteFor = (group) => (why) => {
    skipped.push({key: group.key, ids: group.rows.map((r) => r.id), why});
    if (BROWSER_GONE.test(String(why))) {
        browserGone = true;
        log(`  skipped (the browser is gone; not counted against the moment): ${why}`);
        return null;
    }
    ledger[group.key] = {fails: (ledger[group.key]?.fails ?? 0) + 1, last: new Date().toISOString(), why};
    log(`  skipped: ${why}`);
    return null;
};
{
    let deaths = 0;
    for (const group of ordered) {
        if (!group.death) continue;
        if (made.length >= max || deaths >= DEATHS_PER_RUN) break;
        const lead = group.rows.find((row) => DEATH.has(row.kind)) ?? group.rows[0];
        const name = `${lead.kind}-${lead.id.slice(0, 8)}`;
        if (!only.length) {
            const still = await rest(`ark_moments?select=id&video_url=is.null&id=in.(${group.rows.map((r) => r.id).join(",")})`);
            if (!still.length) continue;
        }
        deaths += 1;
        const note = noteFor(group);
        log(`— ${name}: ${group.rows.length} row(s), ${group.rows.map((r) => `${r.kind}/${r.tier}`).join(", ")}, at ${lead.happened_at}`);
        try {
            const eventId = (lead.event_ids ?? []).map(Number).find(Number.isFinite);
            if (!eventId) throw new Error("no voyage event on the row");
            const clip = await deathClip({root, site: SITE, rest, out, name, eventId, voyageJson: path.join(data, "voyage.json"), speciesProfileId: lead.species_profile_id, log});
            await finish(group, name, clip.file, clip.poster, undefined, {death: {source: clip.source, why: clip.why, window: clip.window ?? null, from: clip.from ?? null, predatorSlug: clip.predatorSlug ?? null}}, note);
        } catch (error) {
            note(error instanceof Error ? error.message.slice(0, 300) : String(error));
        }
    }
}
if (made.length >= max || !ordered.some((group) => !group.death)) {
    // (Nothing else to film: the Ark's page is not opened.)
    if (!dry) writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
    writeFileSync(path.join(out, "summary.json"), JSON.stringify({at: new Date().toISOString(), dry, hours, max, seconds, wallSeconds: Math.round((Date.now() - started) / 1000), made, skipped}, null, 2));
    log(`${made.length} clip(s), ${skipped.length} skipped. ${path.join(out, "summary.json")}`);
    process.exit(0);
}

const site = path.join(root, ".ark-golden", "moment-clips");
mkdirSync(site, {recursive: true});
if (!existsSync(path.join(root, "public", "ark", "ark-town-worker.js"))) throw new Error("public/ark has no workers: run `node scripts/build-ark-bundle.mjs` first");
await build({entryPoints: [path.join(root, "scripts/ark-moment-clips/clip-entry.ts")], outfile: path.join(site, "clips.js"), bundle: true, format: "iife", platform: "browser", target: ["es2020"], minify: true, tsconfig: path.join(root, "tsconfig.json"), define: {"process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify(readFileSync(path.join(root, "public/ark/ark-version.txt"), "utf8").trim()), "process.env.ARK_GPU": JSON.stringify("webgl")}, banner: {js: "var process = globalThis.process || {env: {}};"}, loader: {".json": "json"}, logLevel: "warning"});
writeFileSync(path.join(site, "clips.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ark moment clips</title>
<style>html,body{margin:0;height:100%;background:#0b1020;overflow:hidden}#ark{position:fixed;inset:0}</style>
</head><body><div id="ark"></div><script src="./clips.js"></script></body></html>`);
const TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".glb": "model/gltf-binary", ".bin": "application/octet-stream"};
const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const folder = url.pathname.startsWith("/ark/") ? path.join(root, "public") : url.pathname.startsWith("/data/") ? data : site;
    const rel = url.pathname.startsWith("/data/") ? url.pathname.slice(6) : path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, "") || "clips.html";
    const file = path.join(folder, rel);
    if (!file.startsWith(folder) || !existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
    response.writeHead(200, {"Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store"}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const pageUrl = `http://127.0.0.1:${server.address().port}/clips.html?quality=${arg("quality", "high")}`;

const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
const flags = ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"];
let browser;
try {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    browser = await chromium.launch({executablePath: path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"), headless: true, args: flags});
} catch {
    browser = await chromium.launch({channel: "chrome", headless: true, args: flags});
}
try {
    const page = await (await browser.newContext({viewport: {width: 1080, height: 1920}, deviceScaleFactor: 1})).newPage();
    page.on("console", (m) => {
        if (m.text().startsWith("[clips]") || (m.type() === "error" && !/Failed to load resource/.test(m.text()))) log("page:", m.text().slice(0, 300));
    });
    page.on("pageerror", (e) => log("page error:", e.message.slice(0, 300)));
    log(`opening ${pageUrl}`);
    await page.goto(pageUrl, {waitUntil: "domcontentloaded", timeout: 180_000});
    await page.waitForFunction(() => window.__clips?.ready || window.__clipsError, null, {timeout: 600_000, polling: 500});
    const failed = await page.evaluate(() => window.__clipsError ?? null);
    if (failed) throw new Error(`the page failed: ${failed}`);
    log("mounted:", JSON.stringify(await page.evaluate(() => window.__clips.counts())));
    // (FRIENDS-TOGETHER, development: `--probe <animal id>@<ISO time>` lists who is drawn near it then, and stops.)
    if (arg("probe", "")) {
        const [probeId, probeAt] = arg("probe", "").split("@");
        log("probe:", JSON.stringify(await page.evaluate(([i, t]) => window.__clips.near(i, t, 80), [probeId, Date.parse(probeAt || new Date().toISOString())])));
        process.exit(0);
    }

    // The Ark's light is the real clock's (UTC): at its night a clip is a dark screen. Then only moments that would
    // otherwise age out are filmed (with the camera's own lift of the dark); the rest wait for the next daylight run.
    const darkNow = await page.evaluate(() => window.__clips.darkNow());
    const night = darkNow > 0.5 && arg("night", "defer") !== "film" && !only.length;
    if (night) log(`the Ark is dark now (${darkNow}): only moments older than ${NIGHT_AGE_H} h are filmed this run`);
    for (const group of ordered) {
        if (made.length >= max || browserGone) break;
        if (group.death) continue;
        // (A cooperation moment is filmed at its own time, its own light: never deferred to daylight.)
        if (night && !group.friends && Date.now() - Date.parse(group.at) < NIGHT_AGE_H * 3_600_000) continue;
        const lead = group.rows[0];
        const name = `${lead.kind}-${lead.id.slice(0, 8)}`;
        // An earlier clip of this run may already have reached these rows (the setter shares a clip across its event).
        if (!only.length && !fixture) {
            const still = await rest(`ark_moments?select=id&video_url=is.null&id=in.(${group.rows.map((r) => r.id).join(",")})`);
            if (!still.length) continue;
        }
        log(`— ${name}: ${group.rows.length} row(s), ${group.rows.map((r) => `${r.kind}/${r.tier}`).join(", ")}, at ${lead.happened_at}`);
        const note = noteFor(group);
        try {
            if (group.friends) {
                await filmTogether(page, group, lead, name, note);
                continue;
            }
            const wide = WIDE.has(lead.kind);
            const withIds = !wide && lead.subject_animal_id && group.rows.some((r) => WITH_YOUNG.has(r.kind)) ? await youngOf(lead.subject_animal_id) : [];
            const target = {animalId: wide ? null : lead.subject_animal_id, withIds, speciesProfileId: lead.species_profile_id, zone: lead.zone, wide};
            const prepared = await page.evaluate(([t, secs]) => window.__clips.prepare(t, secs), [target, seconds]);
            const shot = prepared.shot;
            log(`  shot: ${shot.mode} (${shot.why}) ${shot.subject ? shot.subject.slice(0, 8) : ""} with ${shot.with.length} young, ${shot.zone ?? "-"} on the ${shot.island} island`);
            log(`  ready: fov ${prepared.fov}°, world ${prepared.world}, hour ${prepared.hour}, dark ${prepared.dark}${prepared.subject ? `, subject ${prepared.subject.length.toFixed(2)} m ${prepared.subject.act ?? "its day"}` : ""}`);
            const file = path.join(out, `${name}.mp4`);
            const encoder = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", "2400k", "-bufsize", "4800k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-movflags", "+faststart", file], {stdio: ["pipe", "ignore", "pipe"]});
            let encoderError = "";
            encoder.stderr.on("data", (chunk) => (encoderError += chunk));
            const encoded = new Promise((resolve, reject) => encoder.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${encoderError.slice(-300)}`)))));
            let frames = 0;
            let seen = 0;
            const seenAt = [];
            // (Samples of the picture's depth: how often at least half the subject's body was really drawn, not hidden.)
            let looked = 0;
            let clear = 0;
            let poster = null;
            const acts = new Map();
            const cams = [];
            for (;;) {
                const frame = await page.evaluate(() => window.__clips.frame(0.9));
                cams.push(frame.cam ?? null);
                const bytes = Buffer.from(frame.image.slice(frame.image.indexOf(",") + 1), "base64");
                if (!bytes.length) throw new Error(`frame ${frame.index} came back empty`);
                if (!encoder.stdin.write(bytes)) await new Promise((resolve) => encoder.stdin.once("drain", resolve));
                frames += 1;
                if (frame.seen) {
                    seen += 1;
                    seenAt.push(frame.index);
                }
                if (frame.hidden !== null && frame.hidden !== undefined) {
                    looked += 1;
                    if (frame.hidden <= 0.5) clear += 1;
                }
                if (frame.act) acts.set(frame.act, (acts.get(frame.act) ?? 0) + 1);
                if (frame.probe && flag("probe")) log(`    ${frame.index}: ${JSON.stringify(frame.probe)}`);
                // The poster: a frame a third of the way in with the subject in it (the last such before then otherwise).
                if (frame.seen && (!poster || frame.index <= Math.round(seconds * 30 * 0.35))) poster = bytes;
                if (frame.done) break;
            }
            encoder.stdin.end();
            await encoded;
            await page.evaluate(() => window.__clips.end());
            const share = frames ? seen / frames : 0;
            const visible = looked ? clear / looked : null;
            log(`  filmed ${frames} frames; subject in the picture ${(share * 100).toFixed(0)}%, seen (not hidden) ${visible === null ? "n/a" : `${(visible * 100).toFixed(0)}%`}${acts.size ? `; acts ${[...acts].map(([a, n]) => `${a} ${n}`).join(", ")}` : ""}`);
            if (shot.mode !== "zone" && (share < 0.6 || (visible !== null && visible < 0.7))) {
                note(`the subject was not seen well enough (in the picture ${(share * 100).toFixed(0)}%, not hidden ${visible === null ? "n/a" : `${(visible * 100).toFixed(0)}%`})`);
                continue;
            }
            const entry = await finish(group, name, file, path.join(out, `${name}.jpg`), poster, {camera: cameraShake(cams), shot: {mode: shot.mode, why: shot.why, subject: shot.subject, young: shot.with.length, zone: shot.zone, island: shot.island}, world: prepared.world, hour: prepared.hour, dark: prepared.dark, seen: Math.round(share * 100) / 100, visible: visible === null ? null : Math.round(visible * 100) / 100}, note);
            // (finish() records a kept clip: its ledger entry cleared, the clip in `made`.)
            if (!entry) continue;
        } catch (error) {
            note(error instanceof Error ? error.message.slice(0, 300) : String(error));
            await page.evaluate(() => window.__clips?.end?.()).catch(() => undefined);
        }
    }
} finally {
    await browser.close().catch(() => undefined);
    server.close();
}

// Storage kept small: day folders older than `keepDays` go (their moments expired days ago).
if (!dry) {
    try {
        const folders = await (await fetch(`${supabaseUrl}/storage/v1/object/list/${BUCKET}`, {method: "POST", headers: {...authHeaders, "Content-Type": "application/json"}, body: JSON.stringify({prefix: "", limit: 1000})})).json();
        const cutoff = new Date(Date.now() - keepDays * 86_400_000).toISOString().slice(0, 10);
        // Read first: a published public moment's files stay (its video page is indexed).
        const kept = await publishedClipUrls(supabaseUrl, authHeaders);
        for (const folder of Array.isArray(folders) ? folders : []) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(folder.name) || folder.name >= cutoff) continue;
            const files = await (await fetch(`${supabaseUrl}/storage/v1/object/list/${BUCKET}`, {method: "POST", headers: {...authHeaders, "Content-Type": "application/json"}, body: JSON.stringify({prefix: `${folder.name}/`, limit: 1000})})).json();
            const names = namesToDelete((Array.isArray(files) ? files : []).map((f) => `${folder.name}/${f.name}`), kept, BUCKET);
            if (!names.length) continue;
            await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}`, {method: "DELETE", headers: {...authHeaders, "Content-Type": "application/json"}, body: JSON.stringify({prefixes: names})});
            log(`pruned ${names.length} file(s) of ${folder.name}`);
        }
    } catch (error) {
        log(`prune failed: ${error instanceof Error ? error.message : error}`);
    }
}
if (!dry) writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
// FRIENDS-TOGETHER: the best cooperation film of the run, a candidate for the owner's approval (never posted automatically).
if (!dry) {
    try {
        holdFriendsForSocial(made, {log});
    } catch (error) {
        log(`social: not held (${error instanceof Error ? error.message : error})`);
    }
}
const wall = Math.round((Date.now() - started) / 1000);
writeFileSync(path.join(out, "summary.json"), JSON.stringify({at: new Date().toISOString(), dry, hours, max, seconds, wallSeconds: wall, made, skipped}, null, 2));
log(`${made.length} clip(s), ${skipped.length} skipped, ${wall} s. ${path.join(out, "summary.json")}`);
process.exit(0);
