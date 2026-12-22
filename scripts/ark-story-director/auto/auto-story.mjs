#!/usr/bin/env node
/**
 * AUTO-STORY (owner 2026-12-20: "post automatically", one story clip a day): the daily story clip, end to end, with no one
 * in the loop. Film first and staged, by the owner's method (memory social-clip-craft 2026-12-19, all ten rules):
 *
 *   0 guards     paused / already done today / machine load / ElevenLabs budget (a reserve kept for the app: the day is
 *                skipped and logged, never the quota exhausted)
 *   1 pool       real wild Ark individuals per land biome with their real story events of the last days, their kinds'
 *                sizes and stored lessons (public voyage snapshot + service-role reads)
 *   2 writer     one model call (claude -p, Opus 5.5): picks a strong film not used before (used-films.json), the owner's
 *                formula, an emotion map, natural eleven_v4 dialogue, the philosophical close, the end card; checked by
 *                code, repaired up to twice. CAST ROTATION (cast-rotation.mjs, owner 2026-12-22): at most one recurring cast
 *                member (repertory.json, on by default; about one clip in three has none), every other role a guest species
 *                chosen never-featured first from real chains; featured-species.json keeps the history and the coverage
 *   3 voice      render.mjs --prep-only: tts.py (ElevenLabs eleven_v4, one call a line, word timings), scene plan, shot list,
 *                sound kit; the length checked (40-60 s), the pauses retimed once if it is out
 *   4 probe      the stage opened with the cast: each rig's clips and size, a flat dry spot for the set
 *   5 director   one model call: the staged scene's direction (marks, moves, looks, light, slow motion, shots); checked by
 *                code (speaker on screen for every word, moves only for those that can, contiguous shots), repaired
 *   6 stage      stage.mjs (heavy.sh): filmed with every per-shot check and its own re-shoots; compose.py: captions, score,
 *                end card
 *   7 gate       the QUALITY GATE: the shot checks pass (drawn speaker, mouth, directed clip, no backwards/teleports,
 *                exposure), up to MAX_FRAMING_SHOTS (4) shots may fail on framing alone (speaker slightly small or off-centre,
 *                a foreground animal briefly undrawn; owner 2026-12-20, gate-rules.mjs), 40-60 s, captions in sync with the
 *                voice, no usernames, honest caption, no graphic words, motto and lesson on the end card. A fail is directed
 *                again from the failures and re-rendered once; a second fail is HELD with its reasons (never posted) and the
 *                owner is alerted (admin push)
 *   8 queue      social-queue/ark-story/NNN-<slug>/ (caption.json in the poster's format), posted by the 19:00 WIB job
 *
 *   node --env-file=<landing .env> scripts/ark-story-director/auto/auto-story.mjs [--dry] [--day YYYY-MM-DD] [--force]
 *        [--run <dir>] [--zone <zone>] [--cast auto|member|guests] [--repertory <file>|none] [--no-alert]
 *        [--until pool|write|voice|probe|direct]
 *   --dry: everything, but queued into social-queue/ark-story-dry/ (never posted) and no push.
 *   --regate --run <dir>: judge a finished run folder's film again with the current gate (no render, no queue, no state, no
 *        push); prints the verdict and writes <dir>/gate-regate.json.
 * Each step writes its file in the run folder and is skipped when the file is there, so a run can be resumed (--run).
 */
import {spawnSync} from "node:child_process";
import {appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {canonProblems, ENDINGS, GENRES, homageTitleProblems, judgeShotChecks, LEAD_GROUPS, LONG_CUT, MAX_FRAMING_SHOTS, SHORT_CUT, shortCutPlan, VARIETY_GAPS, varietyAvoid, varietyProblems} from "./gate-rules.mjs";
import {captionProblems, castProblems, CAST_RULES, coverage, emptyFeatured, groupOfClass, indexPool, planDay, recordClip, seriesLines} from "./cast-rotation.mjs";
import {ACT_STATES, ARCHETYPES, CAMERAS, CUES, DIRECTIONS, DIRECTOR_SYSTEM, ENDING_BEATS, FILM_BEATS, SFX, SHOT_KINDS, STAGE_ACTS, WRITER_SYSTEM} from "./prompts.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SD = path.resolve(here, "..");
const ROOT = path.resolve(SD, "..", "..");
const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const log = (...parts) => console.log(new Date().toLocaleString("sv-SE", {timeZone: "Asia/Jakarta"}).slice(11), "[auto-story]", ...parts);

const WORK = process.env.AUTO_STORY_WORK ?? "/Users/lennybeadle/AnimalDex-work/auto-story";
const SQ = "/Users/lennybeadle/AnimalDex-work/social-queue";
const HEAVY = "/Users/lennybeadle/AnimalDex-work/heavy.sh";
const ELEVEN = "/Users/lennybeadle/AnimalDex-work/.secrets/elevenlabs.env";
// The CLI moved to ~/.local/bin on 2026-12-21 (native install); the old nvm path stays as a fallback.
const CLAUDE = process.env.AUTO_STORY_CLAUDE
    ?? ["/Users/lennybeadle/.local/bin/claude", "/Users/lennybeadle/.nvm/versions/node/v22.13.0/bin/claude"].find((p) => existsSync(p))
    ?? "claude";
const MODEL = process.env.AUTO_STORY_MODEL ?? "claude-opus-5-5";
const RESERVE = Number(process.env.AUTO_STORY_TTS_RESERVE ?? 8000);
const OWNER = process.env.AUTO_STORY_ALERT_USER ?? "138bd2bc-af58-4e51-ac92-3df6161d53db"; // (the owner's main account: ark_talk_testers "owner main account", the existing alerts' target)
const LAND = ["woodland", "rainforest", "grassland", "wetland", "river_lake", "seashore", "desert", "mountains"];
const STORY_KINDS = ["hunt_abandoned", "alarm_raised", "friend_warned", "escaped", "peril", "peril_end", "eaten", "meal", "hunter_adapted", "rumoured", "gossiped", "befriended", "friend_lost", "cache_stolen", "cache_rehidden", "contest", "scuffle", "journey", "moved_to_mate", "signature", "starved", "revived", "returned_to_care", "mate_found", "blood_meal", "birth", "arrival"];
const GRAPHIC = /\b(blood\w*|bleed\w*|gore|gory|guts|entrails|corpse|carcass|dead body|kill(s|ed|ing)?|murder\w*|slaughter\w*|rip(ped)? apart|torn apart|maul\w*|dismember\w*|flesh|wound\w*|die[sd]?|dying|death)\b/i;
const MOTTO = "Every animal has a lesson.";
const DISCLOSURE = "Inspired by real Ark behaviour · voices imagined";
const HONEST = "Staged for the story; voices imagined.";
// DAILY-STORY-SAFE (owner 2026-12-22): every caption carries the homage line; the end card closes on talking to the animal
const HOMAGE = "An unofficial animal homage, not affiliated with the film. Inspired by real Ark behaviour; voices imagined.";
const END_CARD_SECONDS = 4.0;
// (the clips queued to post, oldest first: {day, film, genre, zone, ending, leadGroup, leadSpecies}; the variety rules read it)
const VARIETY_FILE = path.join(WORK, "variety-history.json");
// (CAST-ROTATION, owner 2026-12-22: the recurring cast, a JSON list [{individual, stageName, slug, zone, persona}], is ON by
// default: auto-story/repertory.json; --repertory <file> or AUTO_STORY_REPERTORY names another, "none" turns it off. A clip has
// at most one member, about one in three has none: cast-rotation.mjs)
const FEATURED_FILE = path.join(WORK, "featured-species.json");
const REPERTORY_ARG = arg("repertory", process.env.AUTO_STORY_REPERTORY ?? null);
const REPERTORY_FILE = ["none", "off"].includes(REPERTORY_ARG) ? null : REPERTORY_ARG ?? (existsSync(path.join(WORK, "repertory.json")) ? path.join(WORK, "repertory.json") : null);

const dry = flag("dry");
const day = arg("day", new Date().toLocaleDateString("sv-SE", {timeZone: "Asia/Jakarta"}));
const run = path.resolve(arg("run", path.join(WORK, "runs", `${day}${dry ? "-dry" : ""}`)));
const rd = path.join(run, "render");
mkdirSync(rd, {recursive: true});
mkdirSync(path.join(WORK, "state"), {recursive: true});
const stateFile = path.join(WORK, "state", `${day}${dry ? "-dry" : ""}.json`);
const readJSON = (f, fallback = null) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fallback);
const writeJSON = (f, v) => writeFileSync(f, JSON.stringify(v, null, 1));
const ledger = (row) => appendFileSync(path.join(WORK, "ledger.jsonl"), JSON.stringify({at: new Date().toISOString(), day, dry, ...row}) + "\n");

function sh(cmd, args, {timeout = 4 * 3600_000, env = {}, input, cwd = ROOT} = {}) {
    log("$", [cmd, ...args].map((a) => (String(a).length > 120 ? String(a).slice(0, 117) + "..." : a)).join(" "));
    const r = spawnSync(cmd, args, {cwd, env: {...process.env, ...env}, input, encoding: "utf8", timeout, maxBuffer: 1 << 28, stdio: input === undefined ? ["ignore", "inherit", "inherit"] : ["pipe", "pipe", "inherit"]});
    if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
    return r;
}

class Held extends Error {}
class Skipped extends Error {}

// ------------------------------------------------------------------ the end of a day: queued, held or skipped (state + alert)
async function finish(status, detail) {
    const st = {day, dry, status, ...detail, run, at: new Date().toISOString()};
    writeJSON(stateFile, st);
    ledger({kind: "day", status, reason: detail.reason ?? null});
    log(`DAY ${status.toUpperCase()}${detail.reason ? `: ${detail.reason}` : ""}`);
    if (status !== "queued" && !dry && !flag("no-alert")) await alert(status === "held" ? "Today's Ark story clip was held (not posted)" : "Today's Ark story clip was skipped", `${detail.reason ?? status}. Run log: social-queue/logs/auto-story-${day}.log`);
}

async function alert(title, body) {
    const url = process.env.SUPABASE_URL;
    const token = process.env.ADMIN_NOTIFICATION_TOKEN;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !token || !key) return log("alert: no admin push credentials in the env; not sent");
    try {
        const r = await fetch(`${url}/functions/v1/send-admin-notification`, {method: "POST", headers: {"Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}`, "x-admin-token": token},
            body: JSON.stringify({mode: "user", user_id: OWNER, title: title.slice(0, 120), body: body.slice(0, 400)})});
        log(`alert sent (${r.status})`);
    } catch (e) {
        log(`alert failed: ${e.message}`);
    }
}

// ------------------------------------------------------------------ service-role reads
const REST = () => `${process.env.SUPABASE_URL}/rest/v1`;
const H = () => ({apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`});
async function rest(q) {
    for (let attempt = 1; ; attempt++) {
        const r = await fetch(`${REST()}/${q}`, {headers: H()}).catch((e) => ({ok: false, status: e.message}));
        if (r.ok) return r.json();
        if (attempt >= 4) throw new Error(`rest ${q.slice(0, 80)}: ${r.status}`);
        await new Promise((ok) => setTimeout(ok, 5000 * attempt));
    }
}
const inList = (ids) => `(${ids.map((x) => `"${x}"`).join(",")})`;

// ------------------------------------------------------------------ ElevenLabs budget
// (the story lanes' account, .secrets/elevenlabs.env (memory elevenlabs-key-and-quota), never the landing .env's key, which is
// the web calls' account: the reserve is kept on the account the clip spends from)
function elevenKey() {
    const line = readFileSync(ELEVEN, "utf8").split("\n").find((l) => l.startsWith("ELEVENLABS_API_KEY="));
    return line.split("=", 2)[1].trim().replace(/^"|"$/g, "");
}
async function elevenLeft() {
    const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", {headers: {"xi-api-key": elevenKey()}});
    if (!r.ok) throw new Error(`ElevenLabs subscription ${r.status}`);
    const s = await r.json();
    return {left: Number(s.character_limit) - Number(s.character_count), limit: Number(s.character_limit), used: Number(s.character_count), reset: s.next_character_count_reset_unix};
}

// ------------------------------------------------------------------ the model (claude -p on session tokens, no paid API)
function model(what, system, user, effort = "high") {
    const env = {...process.env};
    delete env.ANTHROPIC_API_KEY;
    for (let attempt = 1; attempt <= 2; attempt++) {
        const t0 = Date.now();
        const r = spawnSync(CLAUDE, ["-p", "--model", MODEL, "--effort", effort, "--system-prompt", system, "--no-session-persistence", "--output-format", "json", "--tools", ""],
            {input: user, encoding: "utf8", env, cwd: "/tmp", timeout: 40 * 60_000, maxBuffer: 1 << 26});
        let d = null;
        try {
            d = JSON.parse(r.stdout);
        } catch {
            log(`model ${what} attempt ${attempt}: no JSON (${(r.stderr || r.stdout || "").slice(-300)})`);
        }
        if (d && !d.is_error && typeof d.result === "string") {
            ledger({kind: "llm", what, model: MODEL, backend: "session", seconds: Math.round((Date.now() - t0) / 1000), usd_list: d.total_cost_usd ?? null, usage: d.usage ? {in: d.usage.input_tokens, out: d.usage.output_tokens, cacheIn: d.usage.cache_read_input_tokens} : null});
            const text = d.result;
            const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
            const body = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
            try {
                return JSON.parse(body);
            } catch (e) {
                log(`model ${what}: unparsable JSON (${e.message})`);
                if (attempt === 2) throw new Held(`the ${what} model's answer was not JSON`);
                continue;
            }
        }
        if (d) log(`model ${what} attempt ${attempt}: ${d.subtype ?? "error"} ${String(d.result ?? "").slice(0, 300)}`);
    }
    throw new Skipped(`the ${what} model call failed twice (session usage limit or CLI error)`);
}

// ------------------------------------------------------------------ 1. the pool
async function buildPool() {
    const file = path.join(run, "pool.json");
    if (existsSync(file)) return readJSON(file);
    let snap = null;
    for (let attempt = 1; attempt <= 4 && !snap; attempt++) {
        const r = await fetch("https://animaldex.app/api/ark/voyage", {headers: {"User-Agent": "AnimalDex-auto-story"}}).catch(() => null);
        if (r?.ok) snap = (await r.json()).snapshot;
        else await new Promise((ok) => setTimeout(ok, 8000 * attempt));
    }
    if (!snap) throw new Skipped("the Ark snapshot (/api/ark/voyage) could not be read");
    const wild = snap.animals.filter((a) => a.island === "wild" && !a.area && !a.enclosure && LAND.includes(a.zone) && a.model_slug);
    const species = [...new Set(wild.map((a) => a.species_profile_id))];
    const traits = new Map();
    const lessons = new Map();
    const groups = new Map();
    for (let i = 0; i < species.length; i += 120) {
        const part = species.slice(i, i + 120);
        for (const t of await rest(`voyage_species_traits?select=species_profile_id,adult_mass_kg&species_profile_id=in.${inList(part)}`)) traits.set(t.species_profile_id, t.adult_mass_kg === null ? null : Number(t.adult_mass_kg));
        for (const p of await rest(`species_behavior_principles?select=species_profile_id,principle_name,short_motto,core_lesson&species_profile_id=in.${inList(part)}`)) lessons.set(p.species_profile_id, p);
        // (the animal group of each kind, for the lead group rule: mammal, bird, reptile, amphibian, fish, invertebrate)
        for (const t of await rest(`species_taxonomy?select=species_profile_id,phylum,class_name,order_name&species_profile_id=in.${inList(part)}`)) groups.set(t.species_profile_id, groupOfClass(t.class_name, t.phylum, t.order_name));
    }
    // (the screen needs bodies a camera can hold beside each other: insects and the like are left out)
    const filmable = wild.filter((a) => (traits.get(a.species_profile_id) ?? 0) >= 0.012 && lessons.get(a.species_profile_id)?.principle_name);
    const byId = new Map(filmable.map((a) => [a.id, a]));
    const allById = new Map(snap.animals.map((a) => [a.id, a]));
    const since = new Date(Date.now() - 6 * 86400_000).toISOString();
    const events = [];
    const ids = [...byId.keys()];
    for (let i = 0; i < ids.length; i += 60) {
        const part = ids.slice(i, i + 60);
        for (let from = 0; from < 6000; from += 1000) {
            const rows = await rest(`voyage_events?select=id,kind,at,animal_id,other_animal_id,payload&kind=in.(${STORY_KINDS.join(",")})&animal_id=in.${inList(part)}&at=gte.${since}&order=id.desc&limit=1000&offset=${from}`);
            events.push(...rows);
            if (rows.length < 1000) break;
        }
    }
    const per = new Map();
    for (const e of events) {
        for (const [who, role] of [[e.animal_id, "did"], [e.other_animal_id, "with"]]) {
            if (!who || !byId.has(who)) continue;
            if (!per.has(who)) per.set(who, []);
            per.get(who).push({...e, role});
        }
    }
    const zones = {};
    for (const a of filmable) {
        const evs = per.get(a.id) ?? [];
        if (!evs.length) continue;
        const z = (zones[a.zone] ??= {});
        const sp = (z[a.model_slug] ??= {slug: a.model_slug, speciesId: a.species_profile_id, name: a.name, massKg: traits.get(a.species_profile_id), group: groups.get(a.species_profile_id) ?? null, lesson: {name: lessons.get(a.species_profile_id).principle_name, motto: lessons.get(a.species_profile_id).short_motto, core: lessons.get(a.species_profile_id).core_lesson}, individuals: []});
        const counts = {};
        for (const e of evs) counts[e.kind] = (counts[e.kind] ?? 0) + 1;
        const examples = evs.slice(0, 8).map((e) => {
            const other = e.role === "did" ? e.other_animal_id : e.animal_id;
            const o = other ? allById.get(other) : null;
            const pl = e.payload ?? {};
            const facts = ["move", "food", "recipe", "reason", "prey", "outcome"].filter((k) => pl[k] !== undefined && typeof pl[k] !== "object").map((k) => `${k}=${pl[k]}`).join(" ");
            return {id: e.id, kind: e.kind, at: e.at.slice(0, 16), role: e.role, other: o ? o.name : null, otherId: other ?? null, facts};
        });
        sp.individuals.push({id: a.id, sex: a.sex, condition: a.condition, counts, examples, score: evs.length});
    }
    const out = {};
    const rep = repertory();
    const withMember = new Map();
    for (const e of events) {
        if (rep.has(e.animal_id) && e.other_animal_id) withMember.set(e.other_animal_id, (withMember.get(e.other_animal_id) ?? 0) + 1);
        if (rep.has(e.other_animal_id) && e.animal_id) withMember.set(e.animal_id, (withMember.get(e.animal_id) ?? 0) + 1);
    }
    for (const [z, spp] of Object.entries(zones)) {
        // (the three busiest individuals of a kind, and any repertory animal of it, under its stage name)
        // (CAST-ROTATION: and up to three more that really had events with a recurring member, so a member's own neighbours can be cast)
        const kept = (inds) => {
            const sorted = inds.sort((a, b) => b.score - a.score);
            const rest = sorted.slice(3);
            const partners = rest.filter((i) => !rep.has(i.id) && withMember.has(i.id)).sort((a, b) => withMember.get(b.id) - withMember.get(a.id)).slice(0, 3);
            return [...sorted.slice(0, 3), ...rest.filter((i) => rep.has(i.id)), ...partners];
        };
        const list = Object.values(spp).map((s) => ({...s, individuals: kept(s.individuals).map(({score, ...i}) => (rep.has(i.id) ? {...i, repertory: rep.get(i.id).stageName, persona: rep.get(i.id).persona ?? null} : i))}));
        out[z] = list.sort((a, b) => b.individuals.reduce((n, i) => n + Object.values(i.counts).reduce((x, y) => x + y, 0), 0) - a.individuals.reduce((n, i) => n + Object.values(i.counts).reduce((x, y) => x + y, 0), 0));
    }
    const bringers = Object.fromEntries(filmable.map((a) => [a.id, [...new Set([a.brought_by?.label, ...(a.bringers ?? []).map((b) => b.label)].filter(Boolean).map((l) => String(l).replace(/^@/, "")))]]));
    // (the live Ark's species, for the coverage number: the wild species, those that could ever be staged, those in a chain this week)
    const liveArk = {wild: new Set(snap.animals.filter((a) => a.island === "wild").map((a) => a.species_profile_id)).size, storyable: new Set(filmable.map((a) => a.species_profile_id)).size, withEvents: new Set(Object.values(out).flatMap((l) => l.map((s) => s.slug))).size, allIslands: new Set(snap.animals.map((a) => a.species_profile_id)).size};
    const pool = {at: new Date().toISOString(), liveArk, zones: out, bringers, events: Object.fromEntries(events.map((e) => [e.id, {kind: e.kind, at: e.at, animal: e.animal_id, other: e.other_animal_id}]))};
    writeJSON(file, pool);
    log(`pool: ${Object.entries(out).map(([z, l]) => `${z} ${l.length}`).join(", ")} species; ${events.length} events`);
    return pool;
}

// ------------------------------------------------------------------ the recurring cast (optional) and the variety history
function repertory() {
    if (!REPERTORY_FILE) return new Map();
    const list = readJSON(path.resolve(REPERTORY_FILE), []);
    return new Map(list.filter((r) => r?.individual && r?.stageName && !r.retired).map((r) => [r.individual, r]));
}
const varietyHistory = () => readJSON(VARIETY_FILE, []);
const featuredNow = () => readJSON(FEATURED_FILE, null) ?? emptyFeatured();
// (the clip's variety record: the rotated keys, plus who was in it: the recurring member's stage name and every kind cast)
const varietyOf = (s) => {
    const rep = repertory();
    return {genre: s.genre, zone: s.zone, ending: s.ending, leadGroup: s.leadGroup, leadSpecies: (s.cast ?? []).find((c) => c.key === "c0")?.slug ?? null,
        members: (s.cast ?? []).filter((c) => rep.has(c.individual)).map((c) => rep.get(c.individual).stageName), cast: (s.cast ?? []).map((c) => c.slug)};
};
// (CAST-ROTATION: today's plan from the pool, the repertory, the posted clips and the featured species; the same inputs give the
// same plan, so a resumed run and its checks agree. cast-plan.json in the run folder is the audit copy.)
function todaysPlan(pool) {
    const rep = repertory();
    const history = varietyHistory();
    const featured = featuredNow();
    const index = indexPool(pool);
    const plan = planDay({pool, rep, history, featured, day, mode: arg("cast", "auto"), zone: arg("zone", null), index});
    return {plan, ctx: {rep, featured, history, day, rules: CAST_RULES, index}};
}

// ------------------------------------------------------------------ used films
const usedFile = path.join(WORK, "used-films.json");
const norm = (t) => String(t ?? "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
function usedFilms() {
    const used = readJSON(usedFile, []);
    // (also any film already in the queues or the hand-made story folders, e.g. lane STORY-2's, once it writes caption.json)
    for (const dir of ["ark-story", "ark-story-posted", "ark-story-held", "ark-story-dry"]) {
        const d = path.join(SQ, dir);
        if (!existsSync(d)) continue;
        for (const n of readdirSync(d)) {
            const c = readJSON(path.join(d, n, "caption.json"), null);
            const m = c?.film ?? c?.format?.match(/\(([^)]+)\)\s*$/)?.[1];
            if (m && !used.some((u) => norm(u.film) === norm(m))) used.push({film: m, day: c.enqueuedAt?.slice(0, 10) ?? null, slug: c.slug, status: dir});
        }
    }
    return used;
}

// ------------------------------------------------------------------ 2. the writer
function checkScript(s, pool, used, history = [], castPlan = null) {
    const errs = [];
    const usedSet = new Set(used.map((u) => norm(u.film)));
    if (!s?.film?.title) errs.push("film.title missing");
    else if (usedSet.has(norm(s.film.title))) errs.push(`film "${s.film.title}" was already used: pick another`);
    const zone = pool.zones[s.zone];
    if (!zone) errs.push(`zone ${s.zone} is not in the pool (${Object.keys(pool.zones).join(", ")})`);
    const cast = s.cast ?? [];
    const keys = new Set(cast.map((c) => c.key));
    const speakers = cast.filter((c) => c.speaks);
    if (speakers.length < 2 || speakers.length > 3) errs.push(`2-3 speaking characters needed (${speakers.length})`);
    if (cast.filter((c) => !c.speaks).length > 1) errs.push("at most one silent extra");
    if (!cast.some((c) => c.key === "c0" && c.role === "lead" && c.speaks)) errs.push("c0 must be the speaking lead");
    for (const c of cast) {
        const sp = zone?.find((x) => x.slug === c.slug);
        if (!sp) errs.push(`${c.key}: ${c.slug} is not a species of ${s.zone} in the pool`);
        else if (!sp.individuals.some((i) => i.id === c.individual)) errs.push(`${c.key}: ${c.individual} is not a listed ${c.slug} individual`);
        if (!["lead", "foe", "ally", "extra"].includes(c.role)) errs.push(`${c.key}: role ${c.role}`);
        if (c.speaks && !ARCHETYPES.includes(c.archetype)) errs.push(`${c.key}: archetype ${c.archetype} unknown`);
        const ev = (c.realEvents ?? []).filter((id) => {
            const e = pool.events[id];
            return e && (e.animal === c.individual || e.other === c.individual);
        });
        if (!ev.length) errs.push(`${c.key}: realEvents must list at least one real event id of that individual`);
    }
    if (new Set(cast.map((c) => c.slug)).size !== cast.length) errs.push("one individual per species");
    // (CAST-ROTATION: at most one recurring member, guests from today's freshest-first lists, one real chain, a true lead group)
    if (castPlan) {
        errs.push(...castProblems(cast, s.zone, castPlan.plan, castPlan.ctx));
        const leadSp = zone?.find((x) => x.slug === cast.find((c) => c.key === "c0")?.slug);
        if (leadSp?.group && LEAD_GROUPS.includes(s.leadGroup) && s.leadGroup !== leadSp.group) errs.push(`leadGroup "${s.leadGroup}" is not c0's animal group (${leadSp.slug} is a ${leadSp.group}): set leadGroup "${leadSp.group}"`);
    }
    // (DAILY-STORY-SAFE: genre, ending and the lead's group rotate; the homage title; the film's own words kept out)
    if (!GENRES.includes(s.genre)) errs.push(`genre "${s.genre}": one of ${GENRES.join(", ")}`);
    if (!ENDINGS.includes(s.ending)) errs.push(`ending "${s.ending}": one of ${ENDINGS.join(", ")}`);
    if (!LEAD_GROUPS.includes(s.leadGroup)) errs.push(`leadGroup "${s.leadGroup}": one of ${LEAD_GROUPS.join(", ")}`);
    errs.push(...varietyProblems(varietyOf(s), history));
    if (s?.film?.title) errs.push(...homageTitleProblems(s.title, s.film.title));
    const castNames = cast.flatMap((c) => [c.slug, zone?.find((x) => x.slug === c.slug)?.name ?? ""]);
    errs.push(...canonProblems([s.hookText, s.logline, s.captionNote, s.end?.lessonLine, ...(s.beats ?? []).flatMap((b) => [b.whatHappens, b.marker, ...(b.lines ?? []).map((l) => l.text)])].filter(Boolean), s.filmCanon, castNames));
    const masses = cast.map((c) => zone?.find((x) => x.slug === c.slug)?.massKg).filter((m) => m);
    if (masses.length && Math.max(...masses) / Math.min(...masses) > 400) errs.push("the cast's sizes are too far apart to share a frame (mass ratio over 400)");
    const beats = s.beats ?? [];
    if (beats.length < 8 || beats.length > 11) errs.push(`8-11 beats (${beats.length})`);
    let words = 0;
    let chars = 0;
    let nLines = 0;
    let silent = 0;
    beats.forEach((b, i) => {
        if (!FILM_BEATS.includes(b.filmBeat)) errs.push(`beat ${i}: filmBeat ${b.filmBeat}`);
        if (!CUES.includes(b.cue)) errs.push(`beat ${i}: cue ${b.cue}`);
        if (!CAMERAS.includes(b.camera)) errs.push(`beat ${i}: camera ${b.camera}`);
        if (!keys.has(b.focus)) errs.push(`beat ${i}: focus ${b.focus}`);
        if (b.with && !keys.has(b.with)) errs.push(`beat ${i}: with ${b.with}`);
        for (const x of b.sfx ?? []) if (!SFX.includes(x)) errs.push(`beat ${i}: sfx ${x}`);
        if (!(b.lines ?? []).length) silent += 1;
        for (const l of b.lines ?? []) {
            nLines += 1;
            const w = String(l.text ?? "").split(/\s+/).filter(Boolean).length;
            words += w;
            chars += String(l.text ?? "").length;
            if (!speakers.some((c) => c.key === l.speaker)) errs.push(`beat ${i}: ${l.speaker} is not a speaking character`);
            if (w > 14) errs.push(`beat ${i}: a line over 14 words ("${l.text}")`);
            if ((l.direction ?? []).length > 1 || (l.direction ?? []).some((d) => !DIRECTIONS.includes(d))) errs.push(`beat ${i}: direction ${JSON.stringify(l.direction)} (one tag from the list)`);
            if (typeof l.pause !== "number" || l.pause < -0.3 || l.pause > 1.6) errs.push(`beat ${i}: pause ${l.pause}`);
        }
    });
    if (silent > 2) errs.push("at most two beats without words");
    const last = beats[beats.length - 1];
    const closes = ENDING_BEATS[s.ending] ?? [];
    if (last && closes.length && !closes.includes(last.filmBeat)) errs.push(`a "${s.ending}" ending closes on a ${closes.join(" or ")} beat (the last beat is "${last.filmBeat}")`);
    if (last && (!(last.lines ?? []).length || last.lines.length > 3)) errs.push("the last beat has 1-3 lines");
    if (last?.filmBeat === "reflection" && ((last.lines ?? []).some((l) => l.speaker !== "c0") || (last.lines ?? []).length > 2)) errs.push("a reflection is the lead alone, 1-2 quiet lines");
    if (!(s.turnBeat > 0 && s.turnBeat < beats.length - 1)) errs.push(`turnBeat ${s.turnBeat}`);
    if (nLines < 11 || nLines > 21) errs.push(`12-20 lines (${nLines})`);
    if (chars < 400 || chars > 900) errs.push(`450-850 characters of dialogue (${chars})`);
    // (the beat's estimated seconds: its words, a breath a line, a breath a beat; the opening's establishing shot)
    const beatEst = beats.map((b, i) => (b.lines ?? []).reduce((n, l) => n + String(l.text ?? "").split(/\s+/).filter(Boolean).length / 2.6 + 0.55, 0) + 0.9 + (i === 0 ? 3.0 : 0));
    const est = beatEst.reduce((a, b) => a + b, 0) + END_CARD_SECONDS;
    if (est < LONG_CUT.min - 1 || est > LONG_CUT.max + 1) errs.push(`estimated length ${est.toFixed(0)} s: aim for 64-72 s with the end card (the full film is ${LONG_CUT.min}-${LONG_CUT.max} s)`);
    // (the short cut: the beats marked inShort, always the opening, the turn, the resolving beat and the close)
    if (beats.some((b) => typeof b.inShort !== "boolean")) errs.push("every beat needs inShort: true or false");
    const must = [...new Set([0, s.turnBeat, beats.length - 2, beats.length - 1])].filter((i) => i >= 0 && i < beats.length);
    for (const i of must) if (beats[i] && beats[i].inShort !== true) errs.push(`beat ${i} must be inShort (the opening, the turn, the resolving beat and the close always stay)`);
    const shortEst = beats.reduce((n, b, i) => n + (b.inShort === true ? beatEst[i] : 0), 0) + END_CARD_SECONDS;
    if (shortEst < SHORT_CUT.min - 2 || shortEst > SHORT_CUT.max + 1) errs.push(`the short cut (beats marked inShort) is about ${shortEst.toFixed(0)} s: mark beats so it is ${SHORT_CUT.min + 3}-${SHORT_CUT.max - 3} s with the end card`);
    if (!/^so basically\b/i.test(s.logline ?? "") || !/the end\.?$/i.test(String(s.logline ?? "").trim())) errs.push('logline must be "So basically ..., the end."');
    if (!s.hookText || s.hookText.split(/\s+/).length > 8) errs.push("hookText: 3-8 words");
    if (!keys.has(s.end?.lessonOwner)) errs.push("end.lessonOwner must be a cast key");
    if (!s.end?.lessonLine || s.end.lessonLine.split(/\s+/).length > 14) errs.push("end.lessonLine: up to 14 words");
    if (!s.captionNote) errs.push("captionNote missing");
    const text = JSON.stringify([s.title, s.hookText, s.logline, s.captionNote, s.end?.lessonLine, beats.map((b) => [b.whatHappens, b.marker, (b.lines ?? []).map((l) => l.text)])]);
    if (/@\w/.test(text)) errs.push("no @handles or usernames");
    const g = text.match(GRAPHIC);
    if (g) errs.push(`no graphic words ("${g[0]}"): no death, wounds or kills, everyone ends alive`);
    return {errs, est, chars, shortEst};
}

async function write(pool, fix = null) {
    const file = path.join(run, "script.json");
    if (existsSync(file) && !fix) return readJSON(file);
    const used = usedFilms();
    const history = varietyHistory();
    const avoid = varietyAvoid(history);
    // (CAST-ROTATION: the biomes offered, the member of the day if any, the guest species freshest first, the real chains. The
    // biome rule stays the stage's: the recently used biomes rest while another can be filmed, the stage's favourite order.)
    const cast = todaysPlan(pool);
    const plan = cast.plan;
    writeJSON(path.join(run, "cast-plan.json"), {day, mode: plan.mode, reason: plan.reason, member: plan.member ? {stageName: plan.member.stageName, zone: plan.member.zone, slug: plan.member.slug} : null, zones: plan.zones, shape: plan.shape,
        perZone: Object.fromEntries(plan.zones.map((z) => [z, {guests: plan.perZone[z].offer.map((g) => `${g.slug}${g.status.new ? " (NEW)" : ` (${g.status.last})`}`), chains: (z === plan.member?.zone ? plan.perZone[z].memberChains : plan.perZone[z].chains).map((c) => c.cast.map((x) => x.stageName ?? x.slug).join(" + "))}]))});
    log(`cast plan: ${plan.mode}${plan.member ? ` (${plan.member.stageName})` : plan.reason ? ` (${plan.reason})` : ""}; biomes ${plan.zones.join(", ") || "none"}`);
    if (!plan.zones.length) throw new Skipped("no land biome has a real chain of filmable guest species this week");
    const zones = plan.zones;
    const brief = (sp) => ({slug: sp.slug, name: sp.name, group: sp.group ?? null, massKg: sp.massKg, lesson: sp.lesson, individuals: sp.individuals});
    const offer = Object.fromEntries(zones.map((z) => [z, plan.perZone[z].offer.map((s) => ({...brief({...s, lesson: `${s.lesson.name}: ${s.lesson.motto ?? s.lesson.core ?? ""}`}), status: s.status.new ? "NEW" : `featured ${s.status.last}`}))]));
    const chains = Object.fromEntries(zones.map((z) => [z, (z === plan.member?.zone ? plan.perZone[z].memberChains : plan.perZone[z].chains).slice(0, 8).map((c) => ({cast: c.cast, links: c.links}))]));
    const memberEntry = plan.member ? (() => {
        const sp = pool.zones[plan.member.zone].find((x) => x.slug === plan.member.slug);
        return {stageName: plan.member.stageName, biome: plan.member.zone, persona: plan.member.persona, species: brief({...sp, lesson: `${sp.lesson.name}: ${sp.lesson.motto ?? sp.lesson.core ?? ""}`, individuals: sp.individuals.filter((i) => i.id === plan.member.individual)})};
    })() : null;
    const castNote = plan.mode === "member" && memberEntry
        ? `TODAY'S CAST: the recurring cast member ${memberEntry.stageName} MAY be cast, only in the ${memberEntry.biome} biome and only if its real events fit a role in your film (otherwise cast none): ${JSON.stringify(memberEntry)}\nEvery other role is a guest species.\n`
        : `TODAY'S CAST: no recurring cast member today (every role is a guest species)${plan.reason ? `: ${plan.reason}` : ""}.\n`;
    const allowed = (all, recent) => all.filter((x) => !recent.includes(x));
    const example = readJSON(path.join(here, "examples", "home-alone-cut.json"));
    const user = `USED FILMS (never pick these): ${JSON.stringify(used.map((u) => u.film))}
TODAY'S ALLOWED GENRES: ${allowed(GENRES, avoid.genre).join(", ")}
TODAY'S ALLOWED ENDINGS: ${allowed(ENDINGS, avoid.ending).join(", ")}
LEAD ANIMAL GROUP: not ${avoid.leadGroup.join(" or ") || "(any)"}; LEAD SPECIES: not ${avoid.leadSpecies.join(", ") || "(any)"}
THE LAST CLIPS (oldest first; today's must differ): ${JSON.stringify(history.slice(-Math.max(...Object.values(VARIETY_GAPS))).map((h) => ({film: h.film, genre: h.genre, zone: h.zone, ending: h.ending, leadGroup: h.leadGroup, leadSpecies: h.leadSpecies})))}
${castNote}SUGGESTED SHAPE (follow it when the film you pick can; any allowed value is fine): genre ${plan.shape.genre}, ending ${plan.shape.ending}.
GUEST SPECIES by biome, freshest first (status NEW = never featured; then the species featured longest ago); their real individuals with their real story events of the last six days (kind, when, whom with; ids are event ids):
${JSON.stringify(offer)}

REAL CHAINS by biome (casts whose individuals really had events together this week, freshest first; cast one of them, or a cast of your own whose animals all have real events with each other):
${JSON.stringify(chains)}

A WORKED EXAMPLE the owner approved (Home Alone, posted 2026-12-20; its format, length, title and ending differ from yours: follow YOUR output format and today's rules):
${JSON.stringify({film: example.film, coreConflict: example.coreConflict, animalSwap: example.animalSwap, logline: example.logline, hookText: example.hookText, feeling: example.feeling, cast: example.cast.map((c) => ({key: c.key, name: c.name, role: c.role, performance: c.performance})), beats: example.beats.map((b) => ({filmBeat: b.filmBeat, feel: b.feel, cue: b.cue, whatHappens: b.whatHappens, camera: b.camera, focus: b.focus.key, with: b.with?.key ?? null, marker: b.marker, slowmo: b.slowmo, sfx: b.sfx, lines: b.lines})), turnBeat: example.turnBeat, end: example.end})}

Write today's clip. Answer with the JSON object only.`;
    // (a fix from a later step, e.g. the cast's drawn sizes: the last script sent back with what to change)
    let script = fix ? model("writer-fix", WRITER_SYSTEM, `${user}\n\nYOUR LAST ANSWER:\n${JSON.stringify(fix.script)}\n\nIt cannot be filmed as cast; fix this and answer with the whole corrected JSON object only:\n- ${fix.errs.join("\n- ")}`) : model("writer", WRITER_SYSTEM, user);
    for (let round = 1; ; round++) {
        const {errs, est, chars, shortEst} = checkScript(script, pool, used, history, cast);
        log(`writer round ${round}: "${script?.film?.title}" (${script?.genre}, ${script?.ending}) in ${script?.zone}, est ${est.toFixed(1)} s (short ${shortEst.toFixed(1)} s), ${chars} chars${errs.length ? `; problems: ${errs.join(" | ")}` : ": ok"}`);
        if (!errs.length) break;
        if (round > 2) throw new Held(`the script failed its checks three times: ${errs.slice(0, 4).join("; ")}`);
        script = model("writer-fix", WRITER_SYSTEM, `${user}\n\nYOUR LAST ANSWER:\n${JSON.stringify(script)}\n\nIt failed these checks; fix every one and answer with the whole corrected JSON object only:\n- ${errs.join("\n- ")}`);
    }
    writeJSON(file, script);
    return script;
}

// ------------------------------------------------------------------ the cut (the renderer's contract) from the script
function cutOf(script, pool) {
    const zone = pool.zones[script.zone];
    const sp = (slug) => zone.find((x) => x.slug === slug);
    const evAt = (id) => (pool.events[id] ? Date.parse(pool.events[id].at) : null);
    const leadEv = script.cast[0].realEvents.map(evAt).find(Boolean) ?? Date.now();
    const owner = script.cast.find((c) => c.key === script.end.lessonOwner) ?? script.cast[0];
    const ownerSp = sp(owner.slug);
    const castOut = script.cast.map((c) => ({key: c.key, name: sp(c.slug).name, slug: c.slug, role: c.role, speciesId: sp(c.slug).speciesId, individual: c.individual, count: 1, owners: [], speaks: c.speaks,
        voice: c.speaks ? {provider: "elevenlabs", voiceId: null, archetype: c.archetype, fallbackGoogle: null} : null, performance: c.performance, realEvents: c.realEvents}));
    const ind = (key) => script.cast.find((c) => c.key === key)?.individual;
    // (CAST-ROTATION: the recurring member by its stage name with how often it was on before, every other kind a guest, new or not)
    const rep = repertory();
    const featured = featuredNow();
    const members = script.cast.filter((c) => rep.has(c.individual)).map((c) => ({stageName: rep.get(c.individual).stageName, individual: c.individual, slug: c.slug, name: sp(c.slug).name, times: featured.members?.[rep.get(c.individual).stageName]?.times ?? 0}));
    const guests = script.cast.filter((c) => !rep.has(c.individual)).map((c) => ({slug: c.slug, name: sp(c.slug).name, new: !featured.species?.[c.slug]}));
    return {
        version: 2,
        mode: "film-first",
        film: {title: script.film.title, why: script.film.why, year: script.film.year},
        filmCanon: script.filmCanon ?? null,
        genre: script.genre,
        ending: script.ending,
        leadGroup: script.leadGroup,
        variety: varietyOf(script),
        members,
        guests,
        endCardSeconds: END_CARD_SECONDS,
        cta: `Talk to this ${ownerSp.name} in AnimalDex`,
        feeling: script.feeling,
        coreConflict: script.coreConflict,
        animalSwap: script.animalSwap,
        episodeKey: `auto:${day}:${norm(script.film.title).replace(/ /g, "-")}`,
        shape: {id: "film-first", family: script.film.title},
        title: script.title,
        logline: script.logline,
        hookText: script.hookText,
        zone: script.zone,
        island: "wild",
        eventIds: [...new Set(script.cast.flatMap((c) => c.realEvents))],
        model: `auto-story (${MODEL}, film-first, owner's method)`,
        cast: castOut.filter((c) => c.speaks || c.role === "extra").map(({speaks, ...c}) => c),
        beats: script.beats.map((b) => ({filmBeat: b.filmBeat, feel: b.feel, cue: b.cue, whatHappens: b.whatHappens, eventId: script.cast.find((c) => c.key === b.focus)?.realEvents?.[0] ?? null, fn: "staged",
            worldMs: leadEv, light: null, camera: b.camera, focus: {key: b.focus, animalId: ind(b.focus)}, with: b.with && b.with !== b.focus ? {key: b.with, animalId: ind(b.with)} : null,
            marker: b.marker ?? null, slowmo: Boolean(b.slowmo), sfx: b.sfx ?? [], inShort: b.inShort === true, lines: b.lines.map((l) => ({speaker: l.speaker, text: l.text.trim(), direction: l.direction ?? [], pause: l.pause}))})),
        turnBeat: script.turnBeat,
        music: script.music,
        endCue: CUES.includes(script.endCue) ? script.endCue : "tender",
        end: {motto: MOTTO, species: ownerSp.name, lessonName: ownerSp.lesson.name, lessonLine: script.end.lessonLine},
        disclosure: DISCLOSURE,
        captionNote: script.captionNote,
    };
}

// ------------------------------------------------------------------ 3. voice, scene plan, shot list, sound kit
function prep(cut, {retime = false} = {}) {
    writeJSON(path.join(rd, "cut.in.json"), cut);
    const voiced = existsSync(path.join(rd, "voice", "timeline.json"));
    const r = sh("node", [path.join(SD, "render.mjs"), "--cut", path.join(rd, "cut.in.json"), "--out", rd, "--prep-only", ...(voiced ? ["--skip-voice"] : [])],
        {env: {STORY_TTS_PROVIDER: "elevenlabs_lines", STORY_EL_MODEL: "eleven_v4", STORY_TTS_RESERVE: String(RESERVE), ELEVENLABS_API_KEY: elevenKey()}, timeout: 40 * 60_000});
    if (r.status !== 0) throw (voiced || retime ? new Held("the scene plan failed") : new Skipped("the voice step failed (ElevenLabs refused, the reserve, or the network): see the log"));
    return readJSON(path.join(rd, "scene-plan.json"));
}

function retimePauses(cut, plan) {
    // (the length out of the full cut's 61-75 s: the script's pauses moved once, no new voice)
    const total = plan.total;
    const target = total > LONG_CUT.max - 0.5 ? 71 : 65;
    const pauses = cut.beats.flatMap((b) => b.lines.filter((l, i) => i > 0 || b !== cut.beats[0]));
    const delta = (target - total) / Math.max(pauses.length, 1);
    for (const l of pauses) l.pause = Math.round(Math.min(1.4, Math.max(0.1, (l.pause ?? 0.5) + delta)) * 100) / 100;
    return cut;
}

// ------------------------------------------------------------------ 5. the director
function speakerSegments(plan) {
    return plan.beats.flatMap((b) => b.lines.map((l) => ({k: l.k, speaker: l.speaker, t0: l.at, t1: l.at + l.seconds, beat: b.i})));
}
function checkDirection(d, cut, plan, probe) {
    const errs = [];
    const keys = cut.cast.map((c) => c.key);
    const marks = d.marks ?? {};
    const isMark = (m) => (typeof m === "string" ? Boolean(marks[m]) : m && typeof m.u === "number" && typeof m.v === "number");
    const canFly = (key) => {
        const clips = probe.clips[cut.cast.find((c) => c.key === key)?.slug] ?? [];
        return clips.includes("flap") || clips.includes("takeoff");
    };
    for (const k of keys) {
        const c = (d.cast ?? []).find((x) => x.key === k);
        if (!c || !isMark(c.mark)) errs.push(`cast ${k}: a mark {u, v} is needed`);
        const segs = d.blocking?.[k];
        if (!Array.isArray(segs) || !segs.length) {
            errs.push(`blocking.${k} missing`);
            continue;
        }
        if (segs[0].t !== 0) errs.push(`blocking.${k}: the first segment must be at t=0`);
        let last = -1;
        for (const s of segs) {
            if (!(s.t >= last)) errs.push(`blocking.${k}: times must not go back (t ${s.t})`);
            last = s.t;
            if (!STAGE_ACTS.includes(s.do)) errs.push(`blocking.${k} t ${s.t}: do "${s.do}" unknown`);
            if (["run", "hop", "walk", "fly"].includes(s.do)) {
                if (!isMark(s.to)) errs.push(`blocking.${k} t ${s.t}: ${s.do} needs "to" (a mark)`);
                if (!(s.dur >= 0.3 && s.dur <= 4.5)) errs.push(`blocking.${k} t ${s.t}: dur 0.3-4.5`);
                if (s.do === "fly" && !canFly(k)) errs.push(`blocking.${k}: ${k} cannot fly (no flap/takeoff clip)`);
            } else if (s.at !== undefined && !isMark(s.at)) errs.push(`blocking.${k} t ${s.t}: at ${JSON.stringify(s.at)} is not a mark`);
            const hAt = (m) => (typeof m === "string" ? marks[m]?.h : m?.h) ?? 0;
            if (!["run", "hop", "walk", "fly"].includes(s.do) && hAt(s.at) > 1.2 && s !== segs[segs.length - 1]) errs.push(`blocking.${k} t ${s.t}: "${s.do}" at ${JSON.stringify(s.at)} holds it ${hAt(s.at)} m up in the air: nothing hovers or stands in the sky; land it on the ground or a low perch (h <= 1) (only its last segment, after flying off, may be up in the air)`);
            if (s.do === "act") {
                const clips = probe.clips[cut.cast.find((c) => c.key === k)?.slug] ?? [];
                const shows = (ACT_STATES[s.state] ?? []).filter((c) => clips.includes(c));
                if (!shows.length) errs.push(`blocking.${k} t ${s.t}: act "${s.state}" is not a state ${k}'s rig can show (its clips: ${clips.join(", ")})`);
                else s.expect = (s.expect ?? []).filter((c) => shows.includes(c)).length ? s.expect.filter((c) => shows.includes(c)) : shows;
            }
            if (s.face !== undefined && typeof s.face !== "number" && !(typeof s.face === "string" && (keys.includes(s.face) || marks[s.face])) && !isMark(s.face)) errs.push(`blocking.${k} t ${s.t}: face ${JSON.stringify(s.face)}`);
        }
    }
    for (const [n, m] of Object.entries(marks)) if (!(Math.abs(m.u) <= 10 && Math.abs(m.v) <= 10 && (m.h ?? 0) <= 8)) errs.push(`mark ${n} out of the set (|u|,|v| <= 10, h <= 8)`);
    const shots = d.shots ?? [];
    if (!shots.length) errs.push("no shots");
    let t = 0;
    shots.forEach((s, i) => {
        if (Math.abs(s.t0 - t) > 0.02) errs.push(`shot ${i}: starts at ${s.t0}, the last ended at ${t} (contiguous shots)`);
        t = s.t1;
        if (!SHOT_KINDS.includes(s.kind)) errs.push(`shot ${i}: kind ${s.kind}`);
        const on = Array.isArray(s.on) ? s.on : [s.on];
        if (on.some((k) => !keys.includes(k))) errs.push(`shot ${i}: on ${JSON.stringify(s.on)}`);
        if (s.kind === "ots" && !keys.includes(s.over)) errs.push(`shot ${i}: an ots needs "over" (the listener)`);
        if (s.kind === "two" && on.length < 2) errs.push(`shot ${i}: a two-shot is on two actors`);
        if (!(s.t1 - s.t0 >= 0.6)) errs.push(`shot ${i}: under 0.6 s`);
    });
    if (shots.length && shots[0].kind !== "wide") errs.push("the first shot is the establishing wide");
    if (t < plan.body - 0.05) errs.push(`the shots end at ${t}, the body at ${plan.body}`);
    for (const l of speakerSegments(plan)) {
        for (const [i, s] of shots.entries()) {
            const overlap = Math.min(l.t1, s.t1) - Math.max(l.t0, s.t0);
            if (overlap <= 0.15) continue;
            const on = Array.isArray(s.on) ? s.on : [s.on];
            if (!on.includes(l.speaker)) errs.push(`shot ${i} (${s.t0}-${s.t1}) overlaps line ${l.k} (${l.t0.toFixed(2)}-${l.t1.toFixed(2)}) by ${l.speaker}, who is not in "on"`);
        }
        const to = d.to?.[l.k];
        if (to !== undefined && to !== null && (!keys.includes(to) || to === l.speaker)) errs.push(`to.${l.k}: whom line ${l.k} is said to must be another cast key (or left out for a line to itself)`);
    }
    for (const s of d.slowmo ?? []) if (!(s.to > s.from && s.to - s.from <= 3.5 && s.rate >= 0.3 && s.rate <= 0.8)) errs.push("slowmo: from < to, at most 3.5 s, rate 0.3-0.8");
    return errs;
}

async function direct(cut, plan, probe, fixNote = null) {
    const file = path.join(run, fixNote ? "direction-2.json" : "direction.json");
    if (existsSync(file)) return readJSON(file);
    const ex = {cut: readJSON(path.join(here, "examples", "home-alone-cut.json")), plan: readJSON(path.join(here, "examples", "home-alone-plan.json")), direction: readJSON(path.join(here, "examples", "home-alone-direction.json"))};
    const brief = (c, p) => ({cast: c.cast.map((x) => ({key: x.key, name: x.name, role: x.role})), beats: c.beats.map((b, i) => ({i, filmBeat: b.filmBeat, feel: b.feel, whatHappens: b.whatHappens, camera: b.camera, focus: b.focus.key, with: b.with?.key ?? null, slowmo: b.slowmo, lines: b.lines.map((l) => `${l.speaker}: ${l.text}`)})), turnBeat: c.turnBeat, plan: p});
    const exDir = Object.fromEntries(Object.entries(ex.direction).filter(([k]) => !["about", "zone", "centre", "rot", "date"].includes(k)));
    const actors = cut.cast.map((c) => ({key: c.key, slug: c.slug, role: c.role, drawnLengthM: probe.lengths[c.slug], clips: probe.clips[c.slug], canFly: (probe.clips[c.slug] ?? []).some((x) => x === "flap" || x === "takeoff"),
        actStates: Object.entries(ACT_STATES).filter(([, cl]) => cl.some((x) => (probe.clips[c.slug] ?? []).includes(x))).map(([st]) => st)}));
    const user = `THE SCENE TO DIRECT:
${JSON.stringify(brief(cut, plan))}
THE ACTORS (drawn length in metres, rig clips, ACT STATES each can show with do: "act"):
${JSON.stringify(actors)}
The body (the film before the end card) is ${plan.body} s.

A WORKED EXAMPLE the owner approved (Home Alone in the woods): its scene and plan, then its direction.
${JSON.stringify(brief(ex.cut, ex.plan))}
${JSON.stringify(exDir)}

Direct today's scene. Answer with the JSON object only.${fixNote ? `\n\nTHE LAST TAKE FAILED THE QUALITY GATE. Its direction:\n${JSON.stringify(fixNote.direction)}\nIts failures (per shot, from what was drawn):\n- ${fixNote.problems.join("\n- ")}\nDirect it again so these pass: re-block or re-frame the failing shots (an actor whose directed clip did not play: give it an act its clips support; a speaker not drawn or too small: a closer or different shot kind on it; backwards or jumps: shorter, slower, forward moves; too dark: more gain).` : ""}`;
    let d = model(fixNote ? "director-fix" : "director", DIRECTOR_SYSTEM, user);
    for (let round = 1; ; round++) {
        const errs = checkDirection(d, cut, plan, probe);
        log(`director round ${round}: ${(d.shots ?? []).length} shots${errs.length ? `; problems: ${errs.slice(0, 8).join(" | ")}${errs.length > 8 ? ` (+${errs.length - 8})` : ""}` : ": ok"}`);
        if (!errs.length) break;
        if (round > 2) throw new Held(`the direction failed its checks three times: ${errs.slice(0, 4).join("; ")}`);
        d = model("director-fix", DIRECTOR_SYSTEM, `${user}\n\nYOUR LAST ANSWER:\n${JSON.stringify(d)}\n\nIt failed these checks; fix every one and answer with the whole corrected JSON object only:\n- ${errs.join("\n- ")}`);
    }
    const full = {about: `AUTO-STORY ${day}: ${cut.title}`, zone: cut.zone, centre: probe.centre, rot: probe.rot ?? 2.29, date: 1781107200,
        ...d, cast: cut.cast.map((c) => ({key: c.key, slug: c.slug, name: c.name, mark: (d.cast.find((x) => x.key === c.key) ?? {}).mark ?? {u: 0, v: 0}})), lumaFloor: d.lumaFloor ?? 55};
    writeJSON(file, full);
    return full;
}

// ------------------------------------------------------------------ 6. film and edit
function film(directionFile, passes) {
    rmSync(path.join(rd, "staged"), {recursive: true, force: true});
    const s = sh("bash", [HEAVY, "node", path.join(SD, "stage.mjs"), "--render", rd, "--direction", directionFile, "--out", path.join(rd, "staged"), "--passes", String(passes), "--quality", "high"], {timeout: 4 * 3600_000});
    if (s.status !== 0) return {ok: false, reason: `the stage render failed (exit ${s.status})`};
    const c = sh("bash", [HEAVY, "python3", path.join(SD, "compose.py"), rd], {timeout: 3600_000});
    if (c.status !== 0 || !existsSync(path.join(rd, "story.mp4"))) return {ok: false, reason: `the edit failed (exit ${c.status})`};
    const sc = shortCut();
    if (!sc.ok) return {ok: false, reason: sc.reason};
    return {ok: true};
}

// ------------------------------------------------------------------ 6b. the short cut (Shorts and Reels), from the same render
// (owner 2026-12-22: TikTok pays from 60 s, so the full film goes there; YouTube Shorts and Instagram Reels get a 30-45 s cut
// of the same edit: the beats the writer marked inShort, always the opening, the turn, the resolving beat and the close, then
// the end card; a 60 ms fade at each join so the sound never clicks)
function shortCut() {
    const cut = readJSON(path.join(rd, "cut.json"));
    const plan = readJSON(path.join(rd, "scene-plan.json"));
    const story = path.join(rd, "story.mp4");
    const out = path.join(rd, "story-short.mp4");
    rmSync(out, {force: true});
    const total = probeSeconds(story);
    const endCard = cut.endCardSeconds ?? plan.endCard ?? END_CARD_SECONDS;
    const body = total - endCard;
    const n = cut.beats.length;
    const sp = shortCutPlan(plan.beats, cut.beats.map((b) => b.inShort === true), [0, cut.turnBeat, n - 2, n - 1], endCard);
    if (!sp.ok) return {ok: false, reason: `the short cut is ${sp.seconds} s with the beats it may keep (${SHORT_CUT.min}-${SHORT_CUT.max} needed)`};
    const ranges = [...sp.ranges.map(([a, b]) => [a, Math.min(b, body)]).filter(([a, b]) => b - a > 0.2), [body, total]];
    // (a kept beat that runs into the end card is merged with it)
    const merged = [];
    for (const r of ranges) {
        const last = merged[merged.length - 1];
        if (last && r[0] - last[1] < 0.05) last[1] = r[1];
        else merged.push([...r]);
    }
    const parts = merged.map(([a, b], k) => `[0:v]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=PTS-STARTPTS[v${k}];[0:a]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.06,afade=t=out:st=${Math.max(0, b - a - 0.06).toFixed(3)}:d=0.06[a${k}]`);
    const graph = `${parts.join(";")};${merged.map((_, k) => `[v${k}][a${k}]`).join("")}concat=n=${merged.length}:v=1:a=1[v][a]`;
    const r = sh("bash", [HEAVY, "ffmpeg", "-y", "-v", "error", "-i", story, "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-profile:v", "high",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out], {timeout: 3600_000});
    if (r.status !== 0 || !existsSync(out)) return {ok: false, reason: `the short cut's edit failed (exit ${r.status})`};
    writeJSON(path.join(rd, "short-cut.json"), {keep: sp.keep, ranges: merged, planned: sp.seconds, seconds: +probeSeconds(out).toFixed(2)});
    log(`short cut: beats ${sp.keep.join(",")} + end card = ${probeSeconds(out).toFixed(1)} s (full ${total.toFixed(1)} s)`);
    return {ok: true};
}

// ------------------------------------------------------------------ 7. the quality gate
function probeSeconds(file) {
    const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], {encoding: "utf8"});
    return Number(r.stdout.trim());
}
function lumaAt(file, t) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=54:96,format=gray", "-f", "rawvideo", "-"], {maxBuffer: 1 << 24});
    if (r.status !== 0 || !r.stdout.length) return null;
    let s = 0;
    for (const b of r.stdout) s += b;
    return s / r.stdout.length;
}
function rmsWindows(wav, windows) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-i", wav, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"], {maxBuffer: 1 << 30});
    const a = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
    return windows.map(([t0, t1]) => {
        let q = 0;
        let n = 0;
        for (let i = Math.max(0, Math.floor(t0 * 16000)); i < Math.min(a.length, Math.floor(t1 * 16000)); i++) {
            q += a[i] * a[i];
            n += 1;
        }
        return n ? Math.sqrt(q / n) : 0;
    });
}
function gate(cut, caption) {
    const problems = [];
    const qc = readJSON(path.join(rd, "staged", "stage-qc.json"));
    // (shots that failed on framing alone are let through up to MAX_FRAMING_SHOTS: gate-rules.mjs; any other shot problem fails)
    const shotJudgement = qc ? judgeShotChecks(qc.shots) : null;
    if (!qc) problems.push("no stage QC");
    else problems.push(...shotJudgement.failures);
    const story = path.join(rd, "story.mp4");
    const seconds = probeSeconds(story);
    if (!(seconds >= LONG_CUT.min && seconds <= LONG_CUT.max)) problems.push(`length ${seconds.toFixed(1)} s (the full cut, for TikTok: ${LONG_CUT.min}-${LONG_CUT.max})`);
    const shortFile = path.join(rd, "story-short.mp4");
    const shortSeconds = existsSync(shortFile) ? probeSeconds(shortFile) : 0;
    if (!(shortSeconds >= SHORT_CUT.min && shortSeconds <= SHORT_CUT.max)) problems.push(shortSeconds ? `short cut ${shortSeconds.toFixed(1)} s (Shorts and Reels: ${SHORT_CUT.min}-${SHORT_CUT.max})` : "no short cut");
    // (DAILY-STORY-SAFE: the title's homage form, the film's own words kept out, and the variety against the posted clips)
    if (cut.film?.title) problems.push(...homageTitleProblems(cut.title, cut.film.title));
    if (cut.filmCanon) problems.push(...canonProblems([cut.hookText, cut.logline, cut.captionNote, cut.end?.lessonLine, ...cut.beats.flatMap((b) => [b.whatHappens, b.marker, ...b.lines.map((l) => l.text)])].filter(Boolean), cut.filmCanon, cut.cast.flatMap((c) => [c.slug, c.name])));
    else problems.push("no filmCanon (the film's names and lines to keep out)");
    if (cut.variety) problems.push(...varietyProblems(cut.variety, varietyHistory().filter((h) => h.slug !== caption.slug)));
    else problems.push("no variety record (genre, biome, ending)");
    // (CAST-ROTATION: at most one recurring member; the caption names it by its stage name, the guests by species, and no one else)
    if ((cut.members ?? []).length > 1) problems.push(`cast: ${cut.members.length} recurring members in one clip (at most one)`);
    const stageNames = [...repertory().values()].map((r) => r.stageName);
    for (const [p, text] of Object.entries(caption.captions)) problems.push(...captionProblems(text, cut.members ?? [], cut.guests ?? [], stageNames).map((x) => `${p} ${x}`));
    const plan = readJSON(path.join(rd, "scene-plan.json"));
    const lum = [];
    for (let i = 0; i < 10; i++) lum.push(lumaAt(story, (plan.body * (i + 0.5)) / 10));
    const ok = lum.filter((x) => x !== null);
    const mean = ok.reduce((a, b) => a + b, 0) / Math.max(ok.length, 1);
    if (mean < 50 || mean > 215 || ok.some((x) => x < 30)) problems.push(`exposure: mean luma ${mean.toFixed(0)}, darkest ${Math.min(...ok).toFixed(0)}`);
    // captions in sync: every line placed in the edit with real word timings, and the final mix carries a voice under each caption
    const tl = readJSON(path.join(rd, "voice", "timeline.json"));
    const shots = readJSON(path.join(rd, "shots.json")).shots;
    const lineAt = Object.fromEntries(shots.flatMap((s) => s.lines ?? []).map((l) => [l.k, l.at]));
    const missing = tl.lines.filter((l) => lineAt[l.k] === undefined).map((l) => l.k);
    if (missing.length) problems.push(`captions: lines ${missing.join(",")} not placed`);
    const unaligned = tl.lines.filter((l) => l.aligned === false).length;
    for (const l of tl.lines) {
        const ws = l.words ?? [];
        if (ws.some((w, i) => w.t1 < w.t0 || (i && w.t0 < ws[i - 1].t0 - 0.01)) || (ws.length && ws[ws.length - 1].t1 > l.t1 + 0.3)) problems.push(`captions: line ${l.k}'s word times are out of order`);
    }
    const mix = path.join(rd, "edit", "mix.wav");
    if (existsSync(mix)) {
        const lines = tl.lines.filter((l) => lineAt[l.k] !== undefined).map((l) => [lineAt[l.k] + 0.05, lineAt[l.k] + (l.t1 - l.t0) - 0.05]);
        const gaps = [];
        const sorted = [...lines].sort((a, b) => a[0] - b[0]);
        for (let i = 1; i < sorted.length; i++) if (sorted[i][0] - sorted[i - 1][1] > 0.6) gaps.push([sorted[i - 1][1] + 0.15, sorted[i][0] - 0.15]);
        const on = rmsWindows(mix, lines);
        const off = gaps.length ? rmsWindows(mix, gaps) : [];
        const med = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)] ?? 0;
        const quiet = on.filter((x) => x < med(on) * 0.35).length;
        if (off.length && med(on) < med(off) * 1.25) problems.push(`captions: the voice is not clearly under the captions (speech ${med(on).toFixed(3)} vs gaps ${med(off).toFixed(3)})`);
        if (quiet) problems.push(`captions: ${quiet} caption window(s) with no voice under them`);
    } else problems.push("no final mix to check the captions against");
    // words: usernames, graphic, honesty, end card
    const allText = JSON.stringify([cut.title, cut.hookText, cut.logline, cut.beats.map((b) => b.lines.map((l) => l.text)), caption.captions, caption.title]);
    if (/@\w/.test(allText)) problems.push("a username or @handle in the words or captions");
    for (const name of caption._bringers ?? []) if (name && new RegExp(`\\b${name.replace(/[^A-Za-z0-9_]/g, "\\$&")}\\b`, "i").test(allText)) problems.push(`a bringer's username (${name}) appears`);
    const g = allText.match(GRAPHIC);
    if (g) problems.push(`graphic word "${g[0]}"`);
    for (const [p, text] of Object.entries(caption.captions)) if (!text.includes("Inspired by real Ark behaviour") || !text.includes(HONEST)) problems.push(`${p} caption is missing the honest label`);
    for (const [p, text] of Object.entries(caption.captions)) if (!text.includes(HOMAGE)) problems.push(`${p} caption is missing the homage line`);
    if (caption.syntheticMedia !== true || caption.madeForKids !== false || caption.tiktok?.madeWithAi !== true) problems.push("labels: syntheticMedia true, madeForKids false and TikTok madeWithAi true are required");
    if (cut.end.motto !== MOTTO || !cut.end.lessonLine || !cut.end.species) problems.push("end card: motto, species or lesson line missing");
    if (!/voices imagined/.test(cut.disclosure)) problems.push("end card disclosure missing");
    const result = {ok: !problems.length, problems, framingAccepted: shotJudgement?.accepted ?? [], framingLimit: MAX_FRAMING_SHOTS, seconds: +seconds.toFixed(2), shortSeconds: +shortSeconds.toFixed(2), luma: +mean.toFixed(1), unalignedLines: unaligned, shots: qc?.shots?.length ?? 0, at: new Date().toISOString()};
    return result;
}

const framingNote = (v) => (v.framingAccepted?.length ? ` (${v.framingAccepted.length} of ${MAX_FRAMING_SHOTS} allowed framing-only shots let through)\n  - ${v.framingAccepted.join("\n  - ")}` : "");

// ------------------------------------------------------------------ 8. the queue
const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
const tag = (s) => "#" + String(s).replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
function captionOf(cut, slug, bringers) {
    const species = cut.cast.filter((c) => c.role !== "extra").map((c) => c.name);
    const tags = [...new Set(species.map(tag))].join(" ");
    const series = seriesLines(cut.members ?? [], cut.guests ?? []);
    const body = `${cut.logline}\n\n${series.length ? `${series.join(" ")}\n\n` : ""}${cut.end.species}: ${cut.end.lessonName}. ${cut.end.lessonLine}\n\nInspired by real Ark behaviour: in the AnimalDex Ark ${cut.captionNote.replace(/^in the animaldex ark\s*/i, "").replace(/\.$/, "")}. ${HONEST}\n${HOMAGE}\n${MOTTO}`;
    const cta = `Talk to this ${cut.end.species} in AnimalDex`;
    const seconds = (f) => (existsSync(path.join(rd, f)) ? +probeSeconds(path.join(rd, f)).toFixed(1) : null);
    // (two cuts of one render: the short one for YouTube Shorts and Instagram Reels, the full one for TikTok)
    const short = {video: `${slug}_9x16.mp4`, uploadName: `${slug}-9x16.mp4`, durationSeconds: seconds("story-short.mp4")};
    const full = {video: `${slug}_9x16_full.mp4`, uploadName: `${slug}-9x16-full.mp4`, durationSeconds: seconds("story.mp4")};
    return {
        slug, kind: "ark-story-director", format: `a story from real Ark events (${cut.film.title})`, film: cut.film.title, story: cut.title, logline: cut.logline, species: cut.end.species,
        video: short.video, poster: `${slug}_9x16_poster.jpg`, durationSeconds: short.durationSeconds, uploadName: short.uploadName,
        videos: {youtube: short, instagram: short, tiktok: full},
        rowTitle: `${cut.title} (Ark story)`, title: `${cut.title} #shorts`.slice(0, 100),
        captions: {
            tiktok: `${body}\n\n${cta} (link in bio).\n\n${tags} #AnimalStory #AnimalDex`,
            instagram: `${cut.title} 🐾\n\n${body}\n\n${cta}. Link in bio.\n\n${tags} #AnimalStory #AnimalDex #animals #nature`,
            youtube: `${body}\n\n${cta}: https://animaldex.app\n\n${tags} #AnimalStory #AnimalDex #shorts`,
        },
        // (labels on every upload: YouTube's altered or synthetic content, TikTok's AI-generated, never made for kids; the
        // audience is general, ~/AnimalDex-work/reports/audience-rationale.md)
        syntheticMedia: true, madeForKids: false, audience: "general",
        genre: cut.genre ?? null, ending: cut.ending ?? null, variety: cut.variety ?? null,
        members: (cut.members ?? []).map((m) => m.stageName), guests: (cut.guests ?? []).map((g) => g.slug), newSpecies: (cut.guests ?? []).filter((g) => g.new).map((g) => g.slug),
        tiktok: {privacyLevel: "PUBLIC_TO_EVERYONE", madeWithAi: true, allowComment: true, allowDuet: true, allowStitch: true, brandContent: false, brandOrganic: false},
        cutId: null, uploaded: null, end: cut.end, eventIds: cut.eventIds,
        approved: dry ? null : `automatic quality gate ${day} (owner 2026-12-20: story clips post automatically)`, heldFor: null, enqueuedAt: new Date().toISOString(),
        auto: {run, model: MODEL}, _bringers: bringers,
    };
}
function nextNumber() {
    let max = 0;
    for (const dir of ["ark-story", "ark-story-posted", "ark-story-held"]) {
        const d = path.join(SQ, dir);
        if (!existsSync(d)) continue;
        for (const n of readdirSync(d)) {
            const m = n.match(/^(\d{3})-/);
            if (m) max = Math.max(max, Number(m[1]));
        }
    }
    return String(max + 1).padStart(3, "0");
}
function place(dirName, name, caption) {
    const tmp = path.join(SQ, dirName, `.${name}.tmp`);
    rmSync(tmp, {recursive: true, force: true});
    mkdirSync(tmp, {recursive: true});
    copyFileSync(path.join(rd, existsSync(path.join(rd, "story-short.mp4")) ? "story-short.mp4" : "story.mp4"), path.join(tmp, caption.video));
    if (caption.videos?.tiktok && caption.videos.tiktok.video !== caption.video) copyFileSync(path.join(rd, "story.mp4"), path.join(tmp, caption.videos.tiktok.video));
    copyFileSync(path.join(rd, "story.jpg"), path.join(tmp, caption.poster));
    const {_bringers, ...clean} = caption;
    writeJSON(path.join(tmp, "caption.json"), clean);
    const final = path.join(SQ, dirName, name);
    renameSync(tmp, final);
    return final;
}

// ------------------------------------------------------------------ the day
// --regate --run <dir>: a finished run's film judged again by today's gate (nothing is rendered, queued or recorded)
function regate() {
    const cut = readJSON(path.join(run, "cut.json"));
    const pool = readJSON(path.join(run, "pool.json"), {});
    if (!cut || !existsSync(path.join(rd, "story.mp4"))) throw new Error(`${run} has no cut.json / render/story.mp4 to judge`);
    const bringers = cut.cast.flatMap((c) => pool.bringers?.[c.individual] ?? []).filter((n) => n.length >= 4);
    const verdict = gate(cut, captionOf(cut, slugify(cut.title) + "-" + day, bringers));
    writeJSON(path.join(run, "gate-regate.json"), verdict);
    log(`REGATE ${cut.film.title}: ${verdict.ok ? "PASS" : "FAIL"}${verdict.ok ? framingNote(verdict) : `\n  - ${verdict.problems.join("\n  - ")}`}`);
}

async function main() {
    if (flag("regate")) return regate();
    log(`== ${day}${dry ? " (DRY: queued into ark-story-dry, never posted, no push)" : ""}; run ${run}`);
    if (existsSync(path.join(WORK, "PAUSED"))) throw new Skipped("paused (auto-story/PAUSED)");
    const prev = readJSON(stateFile);
    if (prev && ["queued", "held"].includes(prev.status) && !flag("force")) {
        log(`already ${prev.status} today (${prev.slug ?? prev.reason ?? ""}); nothing to do`);
        return;
    }
    // load: wait for the machine (up to 2 h), else skip
    for (let i = 0; ; i++) {
        const load = Number((spawnSync("sysctl", ["-n", "vm.loadavg"], {encoding: "utf8"}).stdout.match(/[\d.]+/) ?? ["0"])[0]);
        if (load <= 40) break;
        if (i >= 12) throw new Skipped(`machine load stayed above 40 for 2 hours (${load})`);
        log(`load ${load} > 40: waiting 10 min`);
        await new Promise((ok) => setTimeout(ok, 600_000));
    }
    // budget (before anything is spent)
    const budget = await elevenLeft();
    log(`ElevenLabs: ${budget.left} of ${budget.limit} characters left this period (reserve ${RESERVE} kept for the app)`);
    if (budget.left - 900 < RESERVE) throw new Skipped(`ElevenLabs budget: ${budget.left} characters left, a clip needs ~900 and ${RESERVE} stay for the app`);

    const until = arg("until", null); // (development: stop after pool | write | voice | probe | direct)
    const pool = await buildPool();
    if (until === "pool") return log("stopped after the pool");
    let script = await write(pool);
    if (until === "write") return log("stopped after the writer");
    // (a resumed run keeps its cast: its voice and plan are made for it)
    const resumed = existsSync(path.join(run, "cut.json"));
    let cut = readJSON(path.join(run, "cut.json")) ?? cutOf(script, pool);
    // the stage probe: each actor's rig and drawn size, the set's spot; a cast too far apart in size to share a frame (a
    // speaker over 3.2 times another's drawn length: the small one vanishes in the grass) goes back to the writer
    const probeFile = path.join(run, "probe.json");
    let probe = null;
    for (let round = 1; ; round++) {
        if (!existsSync(probeFile)) {
            const p = sh("bash", [HEAVY, "node", path.join(here, "probe.mjs"), "--zone", cut.zone, "--cast", cut.cast.map((c) => c.slug).join(","), "--out", probeFile], {timeout: 30 * 60_000});
            if (p.status !== 0 || !existsSync(probeFile)) throw new Held("the stage probe failed");
        }
        probe = readJSON(probeFile);
        const sizes = cut.cast.map((c) => ({key: c.key, slug: c.slug, m: probe.lengths[c.slug] ?? 0}));
        const big = Math.max(...sizes.map((x) => x.m));
        const small = sizes.filter((x) => x.m > 0 && big / x.m > 3.2);
        const errs = [...(sizes.some((x) => !x.m) ? [`no model on the set for ${sizes.filter((x) => !x.m).map((x) => x.slug).join(", ")}: cast another kind`] : []),
            ...(small.length ? [`the cast is too far apart in size to share a frame (drawn lengths ${sizes.map((x) => `${x.slug} ${x.m} m`).join(", ")}): keep every cast member within 3x of the biggest one's length; recast ${small.map((x) => x.slug).join(", ")} (or the big one) with kinds of a similar size`] : []),
            ...(!probe.centre ? [`no dry, flat spot for the set in ${cut.zone}: pick another biome`] : [])];
        if (!errs.length || (resumed && probe.centre)) break;
        log(`cast check round ${round}: ${errs.join(" | ")}`);
        if (round > 2) throw new Held(`the cast could not be staged: ${errs.join("; ")}`);
        script = await write(pool, {script, errs});
        cut = cutOf(script, pool);
        rmSync(probeFile, {force: true});
    }
    writeJSON(path.join(run, "cut.json"), cut);
    if (until === "probe") return log("stopped after the probe");
    const chars = cut.beats.reduce((n, b) => n + b.lines.reduce((m, l) => m + l.text.length + (l.direction?.[0] ? l.direction[0].length + 3 : 0), 0), 0);
    if (!existsSync(path.join(rd, "voice", "timeline.json")) && budget.left - chars < RESERVE) throw new Skipped(`ElevenLabs budget: ${budget.left} left, the take needs ${chars}, ${RESERVE} stay for the app`);
    let plan = prep(cut);
    if (!(plan.total >= LONG_CUT.min + 0.5 && plan.total <= LONG_CUT.max - 0.5)) {
        log(`length ${plan.total} s out of ${LONG_CUT.min}-${LONG_CUT.max}: retiming the pauses`);
        cut = retimePauses(cut, plan);
        writeJSON(path.join(run, "cut.json"), cut);
        plan = prep(cut, {retime: true});
        if (!(plan.total >= LONG_CUT.min && plan.total <= LONG_CUT.max)) throw new Held(`the voiced scene is ${plan.total} s (${LONG_CUT.min}-${LONG_CUT.max} needed) even with the pauses moved`);
    }
    const tl = readJSON(path.join(rd, "voice", "timeline.json"));
    ledger({kind: "voice", model: tl.model, characters: tl.characters ?? chars});
    log(`voiced: ${tl.lines.length} lines, ${tl.characters ?? chars} characters, scene ${plan.total} s`);
    if (until === "voice") return log("stopped after the voice");


    const direction = await direct(cut, plan, probe);
    if (until === "direct") return log("stopped after the director");
    // (who brought the cast to the Ark: their names must never show)
    const bringers = cut.cast.flatMap((c) => pool.bringers?.[c.individual] ?? []).filter((n) => n.length >= 4);
    const slug = `${slugify(cut.title)}-${day}`;
    // (a resumed run whose first take already failed its gate goes straight to the second)
    const first = readJSON(path.join(run, "gate-1.json"));
    let take = first && !first.ok ? {ok: false, reason: "resumed"} : film(path.join(run, "direction.json"), 2);
    let caption = take.ok ? captionOf(cut, slug, bringers) : null;
    let verdict = first && !first.ok ? first : take.ok ? gate(cut, caption) : {ok: false, problems: [take.reason]};
    writeJSON(path.join(run, "gate-1.json"), verdict);
    log(`GATE 1: ${verdict.ok ? "PASS" : "FAIL"}${verdict.ok ? framingNote(verdict) : `\n  - ${verdict.problems.join("\n  - ")}`}`);
    if (!verdict.ok) {
        // re-rendered once: directed again from the failures, filmed with an extra re-shoot pass
        const second = readJSON(path.join(run, "gate-2.json"));
        const d2 = second ? null : await direct(cut, plan, probe, {direction, problems: verdict.problems});
        take = second ? {ok: existsSync(path.join(rd, "story.mp4"))} : film(path.join(run, "direction-2.json"), 3);
        caption = take.ok ? captionOf(cut, slug, bringers) : null;
        verdict = second ?? (take.ok ? gate(cut, caption) : {ok: false, problems: [take.reason]});
        writeJSON(path.join(run, "gate-2.json"), verdict);
        log(`GATE 2: ${verdict.ok ? "PASS" : "FAIL"}${verdict.ok ? framingNote(verdict) : `\n  - ${verdict.problems.join("\n  - ")}`}`);
        void d2;
    }
    if (dry && flag("accept-gate") && !verdict.ok) {
        // (development only: the queue path tested on a film that failed its gate; never in a real run)
        log(`--accept-gate: queueing the dry film anyway to test the queue path (it failed: ${verdict.problems.length} problems)`);
        verdict = {...verdict, ok: true, acceptedForPathTest: true};
    }
    const used = readJSON(usedFile, []);
    used.push({film: cut.film.title, day, zone: cut.zone, slug, status: verdict.ok ? (dry ? "dry" : "queued") : "held"});
    writeJSON(usedFile, used);
    const name = `${nextNumber()}-${slug}`;
    if (!verdict.ok) {
        const held = existsSync(path.join(rd, "story.mp4")) && caption ? place(dry ? "ark-story-dry" : "ark-story-held", `${dry ? "HELD" : "A"}-${slug}`, {...caption, heldFor: verdict.problems}) : null;
        if (held) writeJSON(path.join(held, "gate.json"), verdict);
        throw new Held(`failed the quality gate twice: ${verdict.problems.slice(0, 3).join("; ")}${held ? ` (held at ${held})` : ""}`);
    }
    const queued = place(dry ? "ark-story-dry" : "ark-story", dry ? `DRY-${slug}` : name, caption);
    writeJSON(path.join(queued, "gate.json"), verdict);
    // (the variety history and the featured species count the clips that will post: who was on, what is new, the coverage)
    let cov = null;
    if (!dry) {
        const rep = repertory();
        const rec = recordClip(varietyHistory(), featuredNow(), {day, film: cut.film.title, slug, ...cut.variety,
            cast: cut.cast.map((c) => ({slug: c.slug, name: c.name, speciesId: c.speciesId, ...(rep.has(c.individual) ? {stageName: rep.get(c.individual).stageName} : {})}))});
        cov = coverage(rec.featured, pool.liveArk, new Date().toISOString());
        rec.featured.coverage = cov;
        writeJSON(VARIETY_FILE, rec.history);
        writeJSON(FEATURED_FILE, rec.featured);
        ledger({kind: "cast", members: cut.variety.members, newSpecies: rec.newSpecies, coverage: cov});
        log(`featured: ${rec.newSpecies.length} new species today (${rec.newSpecies.join(", ") || "none"}); coverage ${cov.featured} of ${cov.liveArk ?? "?"} live Ark species${cov.pct !== null ? ` (${cov.pct}%)` : ""}`);
    }
    await finish("queued", {slug, film: cut.film.title, zone: cut.zone, path: queued, seconds: verdict.seconds, members: cut.variety.members, guests: (cut.guests ?? []).map((g) => g.slug), coverage: cov});
    log(`QUEUED ${queued}`);
}

try {
    await main();
} catch (e) {
    if (e instanceof Skipped) await finish("skipped", {reason: e.message});
    else if (e instanceof Held) await finish("held", {reason: e.message});
    else {
        log(e.stack ?? String(e));
        await finish("held", {reason: `error: ${e.message}`});
    }
    process.exitCode = 1;
}
