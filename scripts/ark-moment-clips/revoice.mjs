#!/usr/bin/env node
/**
 * Backfill (lane CLIP-VOICES, owner 2026-12-20: every clip has dialogue, no shaking): the live Ark moment clips filmed
 * before voice.mjs get their animals' lines, newest first. resound.mjs's pattern: each live clip is downloaded, checked
 * for camera shake (`shake.py`), its picture kept (copied, not re-encoded) and its sound made again with the lines on
 * top (`sound.mjs` + `voice.mjs`), uploaded under a NEW object name with its word timings beside it
 * (`<stem>.words.json`, `<stem>.vtt`), and the moment's rows re-pointed with ark_moment_set_clip_v1 (poster and length
 * kept). A shaky clip is not voiced: it goes on the re-film list (`revoice-refilm.json`; record.mjs --only films it again
 * with the steady camera, voiced). One clip at a time; waits while the Mac's load is above 40. Resumable: done clips are
 * kept in revoice-ledger.json beside the runs.
 *
 *   node --env-file=<.env> scripts/ark-moment-clips/revoice.mjs [--dry] [--max <n>] [--only <video url,...>] [--out <dir>]
 *        [--google] [--keep-shaky]
 *
 *   --dry         nothing uploaded, no row changed: the voiced mp4, its lines and timings are left in --out (samples)
 *   --google      Google Chirp 3 HD only (no ElevenLabs characters spent)
 *   --keep-shaky  voice a shaky clip anyway (a sample of the voice; never with uploads)
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {addSound} from "./sound.mjs";
import {momentScene, voiceClip} from "./voice.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const HOME = "/Users/lennybeadle/AnimalDex-work/c34r3-clips";
const RUNS = path.join(HOME, "runs");
const LEDGER = path.join(HOME, "revoice-ledger.json");
const REFILM = path.join(HOME, "revoice-refilm.json");
const BUCKET = "ark-moment-clips";
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const dry = process.argv.includes("--dry");
const keepShaky = dry && process.argv.includes("--keep-shaky");
const force = process.argv.includes("--google") ? "google" : null;
const max = Number(arg("max", "1000")) || 1000;
const only = new Set(arg("only", "").split(",").map((s) => s.trim()).filter(Boolean));
const WORK = path.resolve(arg("out", path.join(HOME, "revoice")));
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
function run(command, args) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {stdio: ["ignore", "pipe", "pipe"]});
        let out = "";
        let err = "";
        child.stdout.on("data", (c) => (out += c));
        child.stderr.on("data", (c) => (err += c));
        child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} exited ${code}: ${err.trim().slice(-300)}`))));
    });
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitForLoad() {
    let waited = 0;
    while (os.loadavg()[0] > 40) {
        if (waited % 300 === 0) log(`  load ${os.loadavg()[0].toFixed(1)} > 40: waiting`);
        await sleep(30_000);
        waited += 30;
    }
}

/** What record.mjs knew when it filmed the clip (its summary entry: the death's replay window, a friends film's beats). */
function filmedEntry(videoUrls) {
    for (const runDir of existsSync(RUNS) ? readdirSync(RUNS) : []) {
        const summaryFile = path.join(RUNS, runDir, "summary.json");
        if (!existsSync(summaryFile)) continue;
        try {
            const summary = JSON.parse(readFileSync(summaryFile, "utf8"));
            const entry = (summary.made ?? []).find((m) => videoUrls.includes(m.url));
            if (entry) return {entry, runDir: path.join(RUNS, runDir)};
        } catch {
            // a torn summary is skipped
        }
    }
    return null;
}

const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : {};
const refilm = existsSync(REFILM) ? JSON.parse(readFileSync(REFILM, "utf8")) : {};
// (A clip re-pointed by resound.mjs keeps its first film's summary under the old URL: both are looked up.)
const resound = existsSync(path.join(HOME, "resound-ledger.json")) ? JSON.parse(readFileSync(path.join(HOME, "resound-ledger.json"), "utf8")) : {};
const firstUrlOf = (url) => Object.entries(resound).find(([, v]) => v.url === url)?.[0] ?? null;
mkdirSync(WORK, {recursive: true});
const rows = await rest(`ark_moments?select=id,kind,tier,event_ids,species_profile_id,subject_animal_id,zone,happened_at,video_url,poster_url,video_seconds,facts&video_url=not.is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=happened_at.desc&limit=2000`);
const groups = new Map();
for (const row of rows) {
    if (only.size && !only.has(row.video_url)) continue;
    if (!groups.has(row.video_url)) groups.set(row.video_url, []);
    groups.get(row.video_url).push(row);
}
log(`${groups.size} live clip(s), ${Object.keys(ledger).length} already voiced, ${Object.keys(refilm).length} on the re-film list`);
let done = 0;
let skipped = 0;
const samples = [];
for (const [videoUrl, group] of groups) {
    if (done >= max) break;
    if (!dry && (ledger[videoUrl] || refilm[videoUrl])) continue;
    const lead = group.find((r) => r.kind === "extinction") ?? group.find((r) => r.facts?.helper_id) ?? group[0];
    const name = `${lead.kind}-${lead.id.slice(0, 8)}`;
    try {
        await waitForLoad();
        const dir = path.join(WORK, name);
        mkdirSync(dir, {recursive: true});
        const original = path.join(dir, "original.mp4");
        if (!existsSync(original)) {
            const response = await fetch(videoUrl);
            if (!response.ok) throw new Error(`download ${response.status}`);
            writeFileSync(original, Buffer.from(await response.arrayBuffer()));
        }
        const silent = path.join(dir, "silent.mp4");
        await run("ffmpeg", ["-v", "error", "-y", "-i", original, "-map", "0:v:0", "-c:v", "copy", "-an", "-movflags", "+faststart", silent]);
        const shake = JSON.parse(await run(process.env.ARK_CLIPS_PYTHON || "python3", [path.join(root, "scripts/ark-moment-clips/shake.py"), silent]));
        if (shake.shaky && !keepShaky) {
            log(`— ${name}: camera shake (${Math.round(shake.jerk_share * 100)}% of frames): on the re-film list`);
            if (!dry) {
                refilm[videoUrl] = {at: new Date().toISOString(), ids: group.map((r) => r.id), kind: lead.kind, happened: lead.happened_at, shake};
                writeFileSync(REFILM, JSON.stringify(refilm, null, 2));
            }
            skipped += 1;
            continue;
        }
        const seconds = Number(JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", silent])).format.duration);
        // What the filming knew: its summary entry (record.mjs), under this URL or the one resound.mjs replaced.
        const found = filmedEntry([videoUrl, firstUrlOf(videoUrl)].filter(Boolean));
        const about = found?.entry ?? {};
        let featured = lead.species_profile_id;
        let other = null;
        let death = null;
        if (lead.kind === "extinction" && about.death) {
            const eventId = (lead.event_ids ?? []).map(Number).find(Number.isFinite);
            const replay = found ? path.join(found.runDir, `.replay-${eventId}`, `summary-${eventId}.json`) : null;
            const slug = about.death.predatorSlug ?? (about.death.window?.hunt && replay && existsSync(replay) ? (JSON.parse(readFileSync(replay, "utf8")).events ?? []).find((e) => e.kind === "extinct")?.plan?.cast?.find((c) => c.role === "predator")?.slug ?? null : null);
            const predator = slug ? (await rest(`species_profiles?select=id,display_name&landing_page_slug=eq.${encodeURIComponent(slug)}&limit=1`))[0] ?? null : null;
            other = predator?.id ?? null;
            death = {hunt: Boolean(about.death.window?.hunt && other), source: about.death.source};
            about.death = {...about.death, predator: predator?.display_name ?? null};
        }
        const facts = lead.facts ?? {};
        let together = null;
        if (facts.helper_id) {
            featured = facts.helper_species ?? featured;
            other = facts.helped_species ?? null;
            const t = about.together;
            together = t ? {warnAt: t.warnAt, call: t.call, after: t.after} : {warnAt: 2.5, call: facts.signal === "call", after: 6};
        }
        const scene = await momentScene({rows: group, about, seconds});
        const speech = await voiceClip({seconds, scene, out: path.join(dir, "voice"), log, clip: `revoice:${name}`, force});
        if (!speech) throw new Error("no voice could speak");
        const file = path.join(dir, "voiced.mp4");
        log(`— ${name}: ${group.length} row(s), ${lead.zone}, ${seconds.toFixed(1)} s, shake ${shake.jerk_share}`);
        const sound = await addSound({file: silent, out: file, kind: lead.kind, zone: lead.zone, featured, other, death, together, seed: lead.id, speech, log});
        const check = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,codec_type,width,height", "-of", "json", file]));
        const video = check.streams.find((s) => s.codec_type === "video");
        const audio = check.streams.find((s) => s.codec_type === "audio");
        if (video?.codec_name !== "h264" || video.width !== 1080 || video.height !== 1920 || audio?.codec_name !== "aac") throw new Error(`off-brief: ${JSON.stringify(check.streams)}`);
        const bytes = readFileSync(file);
        if (bytes.length > 3 * 1024 * 1024) throw new Error(`${(bytes.length / 1048576).toFixed(2)} MB with sound`);
        const sample = {name, kind: lead.kind, file, seconds, shake: shake.jerk_share, provider: speech.provider, voices: speech.voices, characters: speech.characters, lines: speech.lines.map((l) => ({speaker: `${l.speaker.role} (${l.speaker.name})`, text: l.text, t0: l.t0, t1: l.t1})), words: speech.wordsFile, vtt: speech.vttFile, source: speech.source};
        samples.push(sample);
        if (dry) {
            log(`  dry: ${file}`);
            done += 1;
            continue;
        }
        const day = new Date().toISOString().slice(0, 10);
        const stem = `${day}/${lead.id}-${createHash("sha1").update(`${videoUrl}|voice|${Date.now()}`).digest("hex").slice(0, 8)}`;
        const put = async (body, objectName, type) => {
            const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body});
            if (!response.ok) throw new Error(`upload ${objectName} ${response.status}: ${(await response.text()).slice(0, 200)}`);
            return `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${objectName}`;
        };
        const newUrl = await put(bytes, `${stem}.mp4`, "video/mp4");
        // The captions are a bonus beside the clip: a failed upload is logged (backfill-captions.mjs puts them later), never fatal
        // (it used to throw here after the mp4 was up, leaving an orphan file and the row unpointed: the 12-21 bucket mime 415).
        await put(readFileSync(speech.wordsFile), `${stem}.words.json`, "application/json").catch((error) => log(`  words not uploaded: ${error.message}`));
        await put(readFileSync(speech.vttFile), `${stem}.vtt`, "text/vtt").catch((error) => log(`  vtt not uploaded: ${error.message}`));
        const changed = await rest("rpc/ark_moment_set_clip_v1", {method: "POST", body: JSON.stringify({p_moment_ids: group.map((r) => r.id), p_video_url: newUrl, p_poster_url: lead.poster_url, p_video_seconds: Number(lead.video_seconds)})});
        ledger[videoUrl] = {at: new Date().toISOString(), url: newUrl, rows: changed, ids: group.map((r) => r.id), provider: speech.provider, characters: speech.characters, lines: sample.lines, shake: shake.jerk_share, sound: {habitat: sound.habitat, calls: sound.calls.length}};
        writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
        log(`  ${newUrl} (${changed} row(s))`);
        done += 1;
    } catch (error) {
        log(`  failed: ${error instanceof Error ? error.message.slice(0, 300) : error}`);
        skipped += 1;
    }
}
writeFileSync(path.join(WORK, "samples.json"), JSON.stringify(samples, null, 2));
log(`${done} clip(s) voiced${dry ? " (dry)" : ""}, ${skipped} left. ${path.join(WORK, "samples.json")}`);
