/**
 * The death films' job (lane DEATH-FILM, 2026-12-23): one pass. Films what happened to people's own animals (each death,
 * and the event behind each living one's `last_event`) and what someone asked for on the moment page, asked first, then
 * newest first; skips what is filmed; stops at the day's cap.
 *
 *   node --env-file=<landing>/.env scripts/ark-death-films/job.mjs [--dry] [--local] [--only <event id>,…] [--runs 3] [--cap 40] [--work <folder>]
 *
 * People: those with `survival_flow` on (`survival_flow_testers_only`: the testers' list). `--dry` says what it would film; `--local` films, but
 * uploads and deletes nothing;
 * `--only` films just those and nothing else. Films go to the public bucket `ark-moment-clips` under `deaths/v1/<event id>`
 * (.jpg first, then .mp4: the page takes the .mp4 as "filmed"), event ids only. Requests are `deaths/requests/<id>.json`,
 * written by /api/ark/moment/film. What failed twice is not tried again (state.json in the
 * work folder), and `deaths/none/<id>.json` tells the page so. Between passes it keeps what it need not read again
 * (`reads.mjs`): the cards' events for a quarter of an hour, and which films are already there.
 */
import {execFileSync} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";
import {filmEvent} from "./film.mjs";
import {battleMomentEvents, deathEventKind, inOrder, LAST_KINDS, lastEventOf, newestEach} from "./queue.mjs";
import {CARDS_EVERY_MS, filmedMemory, kept} from "./reads.mjs";
import {openDeathStage} from "./stage.mjs";

const BUCKET = "ark-moment-clips";
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const DRY = process.argv.includes("--dry");
const LOCAL = process.argv.includes("--local");
const ONLY = arg("only", "").split(",").filter(Boolean);
const WORK = path.resolve(arg("work", `${process.env.HOME}/AnimalDex-work/death-films`));
const PER_RUN = Number(arg("runs", 3)), CAP = Number(arg("cap", 40)), DAYS = Number(arg("days", 7));
const LAST_HOURS = 48;
const base = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!base || !key) throw new Error("SUPABASE_URL and the service key are needed");
const auth = {apikey: key, Authorization: `Bearer ${key}`};
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function rows(query) {
    const out = [];
    for (let from = 0; ; from += 1000) {
        const r = await fetch(`${base}/rest/v1/${query}`, {headers: {...auth, Range: `${from}-${from + 999}`}});
        if (!r.ok) throw new Error(`${query.split("?")[0]}: ${r.status}`);
        const part = await r.json();
        out.push(...part);
        if (part.length < 1000) return out;
    }
}
const chunks = (list, n) => Array.from({length: Math.ceil(list.length / n)}, (_, i) => list.slice(i * n, i * n + n));

async function people() {
    const flags = Object.fromEntries((await rows("app_feature_flags?select=key,enabled&key=in.(survival_flow,survival_flow_testers_only)")).map((f) => [f.key, f.enabled]));
    if (!flags.survival_flow) return [];
    return flags.survival_flow_testers_only === false ? null : (await rows("ark_talk_testers?select=user_id")).map((t) => t.user_id);
}

/** The events the cards of these people's animals point at: [{id, at}]. `who` null: everyone with an animal aboard. */
async function cardEvents(who) {
    if (who && !who.length) return [];
    const owned = who ? `owner_user_id=in.(${who.join(",")})` : "owner_user_id=not.is.null";
    const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
    const gone = await rows(`voyage_animals?select=id,status,recover_cause&${owned}&or=(died_at.gte.${since},status.eq.recovering)&order=id`);
    const alive = await rows(`voyage_animals?select=id&${owned}&status=eq.present&order=id`);
    const found = [];
    for (const part of chunks(gone, 80)) {
        const events = await rows(`voyage_events?select=id,at,kind,animal_id&animal_id=in.(${part.map((a) => a.id)})&kind=in.(eaten,starved,swatted,death_old)&at=gte.${since}&order=id`);
        const kinds = new Map(part.map((a) => [a.id, deathEventKind(a.status, a.recover_cause)]));
        found.push(...newestEach(events.filter((e) => !kinds.get(e.animal_id) || kinds.get(e.animal_id) === e.kind), (e) => [e.animal_id]));
    }
    const recent = new Date(Date.now() - LAST_HOURS * 3_600_000).toISOString();
    for (const part of chunks(alive, 80)) {
        const ids = part.map((a) => a.id);
        const events = await rows(`voyage_events?select=id,at,kind,animal_id,other_animal_id,fight:payload->fight,encounter:payload->encounter&kind=in.(${LAST_KINDS})&at=gte.${recent}&or=(animal_id.in.(${ids}),other_animal_id.in.(${ids}))&order=id`);
        found.push(...newestEach(events, (e) => lastEventOf(e).filter((id) => ids.includes(id))));
    }
    return found;
}

async function requests() {
    const r = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {method: "POST", headers: {...auth, "Content-Type": "application/json"}, body: JSON.stringify({prefix: "deaths/requests", limit: 200, sortBy: {column: "created_at", order: "desc"}})});
    if (!r.ok) throw new Error(`requests: ${r.status}`);
    const ids = (await r.json()).map((o) => /^(\d{1,18})\.json$/.exec(o.name)?.[1]).filter(Boolean);
    return ids.length ? rows(`voyage_events?select=id,at,kind&id=in.(${ids})`) : [];
}
/** (BATTLE) The events of ordered battles (20270294100000; none before that migration is applied). */
async function orderedBattles() {
    const r = await fetch(`${base}/rest/v1/rpc/ark_battle_film_queue_v1`, {method: "POST", headers: {...auth, "Content-Type": "application/json"}, body: "{}"});
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`battle queue: ${r.status}`);
    return r.json();
}
/** (BATTLE) A Discover battle moment takes the film of its event: the feed shows it only from then. */
async function setClip(e) {
    if (LOCAL || !e.momentIds) return;
    const url = (ext) => `${base}/storage/v1/object/public/${BUCKET}/deaths/v1/${e.id}.${ext}`;
    // (A film already up: its length is read off the file itself.)
    const length = Number(e.seconds) > 0 ? Number(e.seconds)
        : Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", url("mp4")]));
    const r = await fetch(`${base}/rest/v1/rpc/ark_moment_set_clip_v1`, {method: "POST", headers: {...auth, "Content-Type": "application/json"},
        body: JSON.stringify({p_moment_ids: e.momentIds, p_video_url: url("mp4"), p_poster_url: url("jpg"), p_video_seconds: Math.min(30, Math.max(1, length))})});
    if (!r.ok) throw new Error(`clip ${e.id}: ${r.status}`);
}
const onStorage = async (id) => (await fetch(`${base}/storage/v1/object/public/${BUCKET}/deaths/v1/${id}.mp4`, {method: "HEAD", cache: "no-store"})).ok;
async function put(name, file, type) {
    if (LOCAL) return;
    const r = await fetch(`${base}/storage/v1/object/${BUCKET}/${name}`, {method: "POST", headers: {...auth, "Content-Type": type, "Cache-Control": "max-age=31536000", "x-upsert": "true"}, body: readFileSync(file)});
    if (!r.ok) throw new Error(`upload ${name}: ${r.status}`);
}
const answered = async (id) => LOCAL || fetch(`${base}/storage/v1/object/${BUCKET}`, {method: "DELETE", headers: {...auth, "Content-Type": "application/json"}, body: JSON.stringify({prefixes: [`deaths/requests/${id}.json`]})});

mkdirSync(WORK, {recursive: true});
const stateFile = path.join(WORK, "state.json");
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {failed: {}, days: {}};
const save = () => LOCAL || writeFileSync(stateFile, JSON.stringify(state, null, 1));
const day = new Date().toISOString().slice(0, 10);
const filmed = filmedMemory(path.join(WORK, "filmed.json"), onStorage, {write: !LOCAL});

const asked = ONLY.length ? await rows(`voyage_events?select=id,at,kind&id=in.(${ONLY})`) : await requests();
const cards = ONLY.length ? [] : await kept(path.join(WORK, "cards.json"), CARDS_EVERY_MS, async () => cardEvents(await people()), {write: !LOCAL});
const moments = ONLY.length ? [] : battleMomentEvents(await rows(`ark_moments?select=id,happened_at,facts&kind=eq.battle&video_url=is.null&expires_at=gt.${new Date().toISOString()}&order=id`));
const battles = ONLY.length ? [] : await orderedBattles();
const todo = [];
const wantsClip = new Map(moments.map((m) => [Number(m.id), m]));
for (const e of inOrder(asked, [...cards, ...moments], battles).map((e) => ({...e, momentIds: wantsClip.get(Number(e.id))?.momentIds}))) {
    if (!ONLY.length && (state.failed[e.id] ?? 0) >= 2) continue;
    if (!ONLY.length && await filmed(e.id)) { if (!DRY) { await setClip(e); if (asked.some((a) => a.id === e.id)) await answered(e.id); } continue; }
    todo.push(e);
}
const left = Math.max(CAP - (state.days[day] ?? 0), 0);
log(`battles ${battles.length}+${moments.length}, asked ${asked.length}, on cards ${cards.length}, to film ${todo.length}, left today ${left}`);
const now = ONLY.length ? todo : todo.slice(0, Math.min(PER_RUN, left));
if (DRY || !now.length) {
    for (const e of todo) log("would film", e.id, e.kind, e.at);
    process.exit(0);
}

// The Ark as it is now (the cast is cut out of it; a dead one stands in from its own row).
const site = arg("site", "https://animaldex.app");
const voyage = await (await fetch(`${site}/api/ark/voyage`, {headers: {"User-Agent": "AnimalDex-ark-death-films"}})).json();
const out = path.join(WORK, "runs", day);
mkdirSync(out, {recursive: true});
process.env.ARK_CLIPS_SOUND_CACHE ??= path.join(WORK, "sound-cache");
const {addSound} = await import("../ark-moment-clips/sound.mjs");
const stage = await openDeathStage({log});
let bad = 0;
try {
    for (const e of now) {
        const id = String(e.id);
        try {
            const film = await filmEvent({stage, event: id, at: e.at, voyage, out, size: {width: 1080, height: 1920}, log});
            if (!film.ok) throw new Error(`no film: ${film.why}`);
            const file = path.join(out, `${id}.mp4`);
            // (The place's own quiet sound; no calls, no music, no voice.)
            await addSound({file: film.silent, out: file, kind: "death_film", zone: film.cast[0]?.zone, featured: null, other: null, death: null, seed: id, log});
            await put(`deaths/v1/${id}.jpg`, path.join(out, `${id}.jpg`), "image/jpeg");
            await put(`deaths/v1/${id}.mp4`, file, "video/mp4");
            if (!LOCAL) rmSync(film.silent);
            await answered(id);
            await setClip({...e, seconds: film.seconds});
            state.days[day] = (state.days[day] ?? 0) + 1;
            log(LOCAL ? "filmed" : "up", id, film.kind, `${film.seconds} s, filmed in ${film.took} s, ${Math.round((Date.now() - Date.parse(e.at)) / 60_000)} min after it happened`);
        } catch (error) {
            bad++;
            state.failed[id] = (state.failed[id] ?? 0) + 1;
            log("failed", id, String(error.message).slice(0, 300));
            // (Given up: the page then stops saying that it is being filmed.)
            if (!LOCAL && state.failed[id] >= 2) {
                await fetch(`${base}/storage/v1/object/${BUCKET}/deaths/none/${id}.json`, {method: "POST", headers: {...auth, "Content-Type": "application/json", "x-upsert": "true"}, body: JSON.stringify({id})}).catch(() => undefined);
                await answered(id);
            }
        }
        save();
    }
} finally {
    await stage.close();
}
process.exitCode = bad ? 1 : 0;
