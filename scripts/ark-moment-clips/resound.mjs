#!/usr/bin/env node
/**
 * Backfill (owner 12-11): give the live Ark moment clips filmed before sound.mjs their real sound. For every clip still
 * live (a moment with a video_url that has not expired), the silent mp4 is downloaded, its sound is muxed in (sound.mjs;
 * the video is copied, not re-encoded), uploaded under a NEW object name (public URLs are cached, never written over),
 * and the moment's rows are re-pointed with ark_moment_set_clip_v1 (service role, as record.mjs does; the poster and
 * length are kept). A clip that already has an audio track is left. One clip at a time; waits while the Mac's load is
 * above 40. Resumable: done clips are kept in resound-ledger.json beside the runs.
 *
 *   node --env-file=<.env with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY> scripts/ark-moment-clips/resound.mjs [--dry] [--max <n>] [--only <video url>]
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {addSound} from "./sound.mjs";

const HOME = "/Users/lennybeadle/AnimalDex-work/c34r3-clips";
const RUNS = path.join(HOME, "runs");
const LEDGER = path.join(HOME, "resound-ledger.json");
const WORK = path.join(HOME, "resound");
const BUCKET = "ark-moment-clips";
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const dry = process.argv.includes("--dry");
const max = Number(arg("max", "1000")) || 1000;
const only = arg("only", "");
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

/** What record.mjs knew when it filmed a death: the replay window (a hunt?) and the hunter's slug, from the runs folder. */
function deathFacts(videoUrl, eventId) {
    for (const runDir of existsSync(RUNS) ? readdirSync(RUNS) : []) {
        const summaryFile = path.join(RUNS, runDir, "summary.json");
        if (!existsSync(summaryFile)) continue;
        let summary;
        try {
            summary = JSON.parse(readFileSync(summaryFile, "utf8"));
        } catch {
            continue;
        }
        const entry = (summary.made ?? []).find((m) => m.url === videoUrl);
        if (!entry?.death) continue;
        let predatorSlug = null;
        const replay = path.join(RUNS, runDir, `.replay-${eventId}`, `summary-${eventId}.json`);
        if (entry.death.window?.hunt && existsSync(replay)) {
            const events = JSON.parse(readFileSync(replay, "utf8")).events ?? [];
            predatorSlug = events.find((e) => e.kind === "extinct")?.plan?.cast?.find((c) => c.role === "predator")?.slug ?? null;
        }
        return {hunt: Boolean(entry.death.window?.hunt), source: entry.death.source, predatorSlug};
    }
    return null;
}

const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : {};
mkdirSync(WORK, {recursive: true});
const rows = await rest(`ark_moments?select=id,kind,tier,event_ids,species_profile_id,zone,video_url,poster_url,video_seconds&video_url=not.is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=happened_at.desc&limit=2000`);
const groups = new Map();
for (const row of rows) {
    if (only && row.video_url !== only) continue;
    if (!groups.has(row.video_url)) groups.set(row.video_url, []);
    groups.get(row.video_url).push(row);
}
log(`${groups.size} live clip(s), ${Object.keys(ledger).length} already in the ledger`);
let done = 0;
let skipped = 0;
for (const [videoUrl, group] of groups) {
    if (done >= max) break;
    if (ledger[videoUrl]) continue;
    const lead = group.find((r) => r.kind === "extinction") ?? group[0];
    const name = `${lead.kind}-${lead.id.slice(0, 8)}`;
    try {
        await waitForLoad();
        const silent = path.join(WORK, `${name}-silent.mp4`);
        const response = await fetch(videoUrl);
        if (!response.ok) throw new Error(`download ${response.status}`);
        writeFileSync(silent, Buffer.from(await response.arrayBuffer()));
        const probe = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "json", silent]));
        if (probe.streams.some((s) => s.codec_type === "audio")) {
            log(`— ${name}: already has sound, left`);
            skipped += 1;
            continue;
        }
        let death = null;
        let other = null;
        if (lead.kind === "extinction") {
            const eventId = (lead.event_ids ?? []).map(Number).find(Number.isFinite);
            death = deathFacts(videoUrl, eventId);
            if (death?.predatorSlug) other = (await rest(`species_profiles?select=id&landing_page_slug=eq.${encodeURIComponent(death.predatorSlug)}&limit=1`))[0]?.id ?? null;
            if (death) death.hunt = death.hunt && Boolean(other);
        }
        log(`— ${name}: ${group.length} row(s), ${lead.zone}${death ? `, death ${death.source}${other ? ` (hunter ${death.predatorSlug})` : ""}` : ""}`);
        const file = path.join(WORK, `${name}.mp4`);
        const sound = await addSound({file: silent, out: file, kind: lead.kind, zone: lead.zone, featured: lead.species_profile_id, other, death, seed: lead.id, log});
        const check = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,codec_type,width,height", "-of", "json", file]));
        const video = check.streams.find((s) => s.codec_type === "video");
        const audio = check.streams.find((s) => s.codec_type === "audio");
        if (video?.codec_name !== "h264" || video.width !== 1080 || video.height !== 1920 || audio?.codec_name !== "aac") throw new Error(`off-brief after sound: ${JSON.stringify(check.streams)}`);
        const bytes = readFileSync(file);
        if (bytes.length > 3 * 1024 * 1024) throw new Error(`${(bytes.length / 1048576).toFixed(2)} MB with sound`);
        if (dry) {
            log(`  dry: ${file}`);
            done += 1;
            continue;
        }
        const day = new Date().toISOString().slice(0, 10);
        const objectName = `${day}/${lead.id}-${createHash("sha1").update(`${videoUrl}|sound|${Date.now()}`).digest("hex").slice(0, 8)}.mp4`;
        const upload = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": "video/mp4", "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: bytes});
        if (!upload.ok) throw new Error(`upload ${upload.status}: ${(await upload.text()).slice(0, 200)}`);
        const newUrl = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${objectName}`;
        const changed = await rest("rpc/ark_moment_set_clip_v1", {method: "POST", body: JSON.stringify({p_moment_ids: group.map((r) => r.id), p_video_url: newUrl, p_poster_url: lead.poster_url, p_video_seconds: Number(lead.video_seconds)})});
        ledger[videoUrl] = {at: new Date().toISOString(), url: newUrl, rows: changed, ids: group.map((r) => r.id), sound};
        writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
        log(`  ${newUrl} (${changed} row(s))`);
        done += 1;
    } catch (error) {
        log(`  failed: ${error instanceof Error ? error.message.slice(0, 300) : error}`);
        skipped += 1;
    }
}
log(`${done} clip(s) with sound${dry ? " (dry)" : ""}, ${skipped} left`);
