#!/usr/bin/env node
/**
 * Backfill (lane CLIP-CAPTIONS, 2026-12-21): the voiced Ark moment clips whose word timings and captions never reached the
 * `ark-moment-clips` bucket (every upload of `<stem>.words.json` / `<stem>.vtt` came back 415 invalid_mime_type until the bucket
 * took application/json and text/vtt: migration 20270278100000). The files are still on disk, so they go up now beside their clip.
 * The clips' rows need nothing: they hold only the mp4 and poster URLs, and the captions sit under the SAME stem
 * (`<day>/<moment id>-<hash>.mp4` -> `.words.json`, `.vtt`).
 *
 * Two places keep them:
 *   - the hourly job (record.mjs): `<runs>/<run>/.voice-<name>/{words.json,voice.vtt}`, the stem from that run's summary.json
 *     (`made[].name` + `made[].url`)
 *   - the old-clip backfill (revoice.mjs): `<revoice>/<kind>-<id8>/voice/{words.json,voice.vtt}`, the stem from revoice-ledger.json
 *     (`url`; the latest entry when a clip was voiced twice)
 *
 * A clip is only given captions when a LIVE moment row still points at that mp4 (a clip re-voiced since, or expired, is skipped)
 * and its captions are not already in the bucket (never overwritten: x-upsert false, like every upload here). Safe to run again.
 *
 *   node --env-file=<.env> scripts/ark-moment-clips/backfill-captions.mjs [--dry] [--runs <dir>] [--revoice <dir>]
 */
import {existsSync, readFileSync, readdirSync} from "node:fs";
import path from "node:path";

const HOME = "/Users/lennybeadle/AnimalDex-work/c34r3-clips";
const BUCKET = "ark-moment-clips";
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const dry = process.argv.includes("--dry");
const RUNS = path.resolve(arg("runs", path.join(HOME, "runs")));
const REVOICE = path.resolve(arg("revoice", path.join(HOME, "revoice")));
const LEDGER = path.join(HOME, "revoice-ledger.json");
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (node --env-file=…)");
const authHeaders = {apikey: serviceKey, Authorization: `Bearer ${serviceKey}`};
const publicBase = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/`;
const stemOf = (url) => (typeof url === "string" && url.startsWith(publicBase) && url.endsWith(".mp4") ? url.slice(publicBase.length, -4) : null);
const readJson = (file) => {
    try {
        return JSON.parse(readFileSync(file, "utf8"));
    } catch {
        return null;
    }
};

/** Every (stem, words file, vtt file) the disk still holds. A stem found twice keeps the later source (revoice over the hourly job). */
function candidates() {
    const found = new Map();
    for (const run of existsSync(RUNS) ? readdirSync(RUNS) : []) {
        const summary = readJson(path.join(RUNS, run, "summary.json"));
        for (const made of summary?.made ?? []) {
            const stem = stemOf(made.url);
            const dir = path.join(RUNS, run, `.voice-${made.name}`);
            if (stem && existsSync(path.join(dir, "words.json")) && existsSync(path.join(dir, "voice.vtt"))) found.set(stem, {stem, source: `run ${run}/${made.name}`, words: path.join(dir, "words.json"), vtt: path.join(dir, "voice.vtt")});
        }
    }
    const ledger = existsSync(LEDGER) ? readJson(LEDGER) ?? {} : {};
    const entries = Object.values(ledger).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    for (const name of existsSync(REVOICE) ? readdirSync(REVOICE) : []) {
        const dir = path.join(REVOICE, name, "voice");
        if (!existsSync(path.join(dir, "words.json")) || !existsSync(path.join(dir, "voice.vtt"))) continue;
        const id8 = name.slice(name.lastIndexOf("-") + 1);
        const entry = entries.filter((e) => (e.ids ?? []).some((id) => String(id).startsWith(id8))).pop();
        const stem = stemOf(entry?.url);
        if (stem) found.set(stem, {stem, source: `revoice ${name}`, words: path.join(dir, "words.json"), vtt: path.join(dir, "voice.vtt")});
    }
    return [...found.values()];
}

async function liveClipUrls() {
    const urls = new Set();
    for (let from = 0; ; from += 1000) {
        const response = await fetch(`${supabaseUrl}/rest/v1/ark_moments?select=video_url&video_url=not.is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}`, {headers: {...authHeaders, Range: `${from}-${from + 999}`, "Range-Unit": "items"}});
        if (!response.ok) throw new Error(`ark_moments ${response.status}: ${(await response.text()).slice(0, 200)}`);
        const page = await response.json();
        for (const row of page) urls.add(row.video_url);
        if (page.length < 1000) return urls;
    }
}
const exists = async (url) => (await fetch(url, {method: "HEAD"})).ok;
async function upload(file, objectName, type) {
    const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectName}`, {method: "POST", headers: {...authHeaders, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "false"}, body: readFileSync(file)});
    if (!response.ok) throw new Error(`upload ${objectName} ${response.status}: ${(await response.text()).slice(0, 200)}`);
}

const live = await liveClipUrls();
const all = candidates();
const count = {onDisk: all.length, uploaded: 0, alreadyThere: 0, notLive: 0, clipGone: 0, badFile: 0, failed: 0};
log(`${all.length} voiced clip(s) with captions on disk, ${live.size} live clip row url(s)${dry ? " (dry)" : ""}`);
for (const item of all) {
    const clipUrl = `${publicBase}${item.stem}.mp4`;
    try {
        if (!live.has(clipUrl)) {
            count.notLive += 1;
            log(`  ${item.source}: no live moment row points at this clip any more (re-voiced or expired), skipped`);
            continue;
        }
        if (!(await exists(clipUrl))) {
            count.clipGone += 1;
            continue;
        }
        const words = readJson(item.words);
        if (!Array.isArray(words?.lines) || !readFileSync(item.vtt, "utf8").startsWith("WEBVTT")) {
            count.badFile += 1;
            log(`  ${item.source}: words/vtt file unreadable, skipped`);
            continue;
        }
        const [hasWords, hasVtt] = await Promise.all([exists(`${publicBase}${item.stem}.words.json`), exists(`${publicBase}${item.stem}.vtt`)]);
        if (hasWords && hasVtt) {
            count.alreadyThere += 1;
            continue;
        }
        if (dry) {
            log(`  would upload ${item.stem} (${item.source})`);
            count.uploaded += 1;
            continue;
        }
        if (!hasWords) await upload(item.words, `${item.stem}.words.json`, "application/json");
        if (!hasVtt) await upload(item.vtt, `${item.stem}.vtt`, "text/vtt");
        // Read back what the apps will read.
        const back = await (await fetch(`${publicBase}${item.stem}.words.json`)).json();
        const vttBack = await (await fetch(`${publicBase}${item.stem}.vtt`)).text();
        if (back.lines?.length !== words.lines.length || !vttBack.startsWith("WEBVTT")) throw new Error("read back differs");
        count.uploaded += 1;
        log(`  ${item.stem}: ${words.lines.length} line(s) (${item.source})`);
    } catch (error) {
        count.failed += 1;
        log(`  ${item.source}: ${error instanceof Error ? error.message.slice(0, 250) : error}`);
    }
}
log(`${count.uploaded} clip(s) given captions${dry ? " (dry)" : ""}; ${JSON.stringify(count)}`);
