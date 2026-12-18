#!/usr/bin/env node
/**
 * The Ark render worker (lane RENDER-CLOUD): a Cloud Run service that takes the Mac off the production render path.
 * It runs the repo's own render scripts, unchanged, at the image's pinned sha:
 *   snap_self | snap_pov | snap_clip | snap_replay -> scripts/ark-snaps/shoot.mjs --only <animal>:<capture>[:kind[:event]]
 *   moment_clip                                    -> scripts/ark-moment-clips/record.mjs --only <moment ids>
 *
 * Two queues, one runner (RENDER_QUEUE):
 *   mirror  (the 48 h shadow, no database writes): reads ark_snap_requests and the moment picks, read only, renders each
 *           job into the bucket's shadow/ prefix (never the served path) and keeps its own ledger in GCS
 *           (gs://$RENDER_BUCKET/shadow/...). One writer: max-instances 1.
 *   db      the queue table public.ark_render_jobs (migration 20270222100000): enqueue is idempotent, claims are SKIP LOCKED
 *           with a lease, 3 tries then dead + alert, seconds and dollars per job, a daily cost cap. RENDER_MODE=shadow|live.
 *
 * Two ways to run it:
 *   node render-worker/worker.mjs drain    a Cloud Run JOB: one cycle, then exit (billed only while it runs: no idle minutes;
 *                                          GPU jobs are started by Cloud Scheduler on a cron or by the dispatcher on an enqueue)
 *   node render-worker/worker.mjs          a Cloud Run SERVICE (below), for a database wake (pg_net) or a CPU tick
 * HTTP: GET /healthz; POST /wake (Authorization: Bearer $RENDER_WAKE_TOKEN) runs one cycle (until the queue is empty or
 * CYCLE_MAX_MS) and answers its summary. The request stays open for the whole cycle, so Cloud Run keeps the instance.
 * Logs are one JSON object per line (Cloud Logging); severity ERROR lines are the alerts (dead jobs, budget reached).
 * The cost per job is the batch's wall seconds (page mount included, shared by its jobs) x RENDER_PRICE_PER_SECOND.
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {existsSync, mkdirSync, readFileSync, rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = (name, fallback = "") => (process.env[name] ?? fallback).trim();
const QUEUE = env("RENDER_QUEUE", "mirror"); // mirror | db
const MODE = env("RENDER_MODE", "shadow"); // db queue only: shadow | live
const BUCKET = env("RENDER_BUCKET");
const PROJECT = env("GOOGLE_CLOUD_PROJECT", "animaldex-android");
const PRICE_PER_SECOND = Number(env("RENDER_PRICE_PER_SECOND", "0.000136")); // Cloud Run CPU 4 vCPU + 16 GiB; L4 4 vCPU + 16 GiB is 0.000306
const DAILY_BUDGET = Number(env("RENDER_DAILY_BUDGET_USD", "3"));
const HARD_CAP = Number(env("RENDER_HARD_CAP_USD", "6"));
const CYCLE_MAX_MS = Number(env("CYCLE_MAX_MS", String(25 * 60_000)));
const BATCH = Math.max(1, Number(env("RENDER_BATCH", "4")));
const LINGER_MS = Number(env("RENDER_LINGER_S", "0")) * 1000; // after the queue empties, look again this long (a burst of requests shares one page mount)
const MAX_TRIES = 3;
const WORKER = `${env("K_REVISION", "local")}:${os.hostname().slice(-8)}`;
const SB_URL = env("SUPABASE_URL").replace(/\/$/, "");
const SB_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const SNAP_KINDS = ["snap_self", "snap_pov", "snap_clip", "snap_replay"];
const VIDEO = new Set(["snap_clip", "snap_replay", "moment_clip", "order_mp4", "share_mp4"]);

const log = (severity, event, extra = {}) => console.log(JSON.stringify({severity, event, worker: WORKER, queue: QUEUE, ...extra}));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha = (text) => createHash("sha1").update(text).digest("hex").slice(0, 16);
const day = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- Google (metadata server token, plain REST)
let tokenCache = {value: "", until: 0};
async function gToken() {
    if (tokenCache.value && Date.now() < tokenCache.until) return tokenCache.value;
    const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {headers: {"Metadata-Flavor": "Google"}});
    if (!r.ok) throw new Error(`metadata token ${r.status}`);
    const body = await r.json();
    tokenCache = {value: body.access_token, until: Date.now() + (body.expires_in - 120) * 1000};
    return tokenCache.value;
}
const gcs = {
    async get(name) {
        const r = await fetch(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}?alt=media`, {headers: {Authorization: `Bearer ${await gToken()}`}});
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`gcs get ${name} ${r.status}`);
        return r.json();
    },
    async put(name, value) {
        const r = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`, {method: "POST", headers: {Authorization: `Bearer ${await gToken()}`, "Content-Type": "application/json"}, body: JSON.stringify(value) + "\n"});
        if (!r.ok) throw new Error(`gcs put ${name} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    }
};
async function alertTopic(message) {
    try {
        const r = await fetch(`https://pubsub.googleapis.com/v1/projects/${PROJECT}/topics/ark-render-alerts:publish`, {method: "POST", headers: {Authorization: `Bearer ${await gToken()}`, "Content-Type": "application/json"}, body: JSON.stringify({messages: [{data: Buffer.from(message).toString("base64")}]})});
        if (!r.ok) log("WARNING", "alert_publish_failed", {status: r.status});
    } catch (error) {
        log("WARNING", "alert_publish_failed", {error: String(error).slice(0, 200)});
    }
}

// ---------------------------------------------------------------- Supabase (service role, REST)
async function sb(pathAndQuery, init = {}) {
    const r = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, {...init, headers: {apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {})}});
    const text = await r.text();
    if (!r.ok) throw new Error(`rest ${pathAndQuery.split("?")[0]} ${r.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
}
const rpc = (fn, args) => sb(`rpc/${fn}`, {method: "POST", body: JSON.stringify(args)});

// ---------------------------------------------------------------- the runner: the repo's scripts, unchanged
function runNode(args, extraEnv, timeoutMs) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, args, {cwd: root, env: {...process.env, ...extraEnv}, stdio: ["ignore", "pipe", "pipe"]});
        let out = "";
        let err = "";
        child.stdout.on("data", (c) => (out = (out + c).slice(-20000)));
        child.stderr.on("data", (c) => (err = (err + c).slice(-4000)));
        const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
        child.on("close", (code) => { clearTimeout(timer); resolve({code, out, err}); });
        child.on("error", (e) => { clearTimeout(timer); resolve({code: -1, out, err: String(e)}); });
    });
}
const arkEnv = (shadow) => ({SUPABASE_URL: SB_URL, SUPABASE_SERVICE_ROLE_KEY: SB_KEY, ...(shadow ? {} : {})});

/** Snap jobs of one batch: one process, one page mount. Returns {outcomes: Map(job.id -> {ok, result|error}), wallS, mountS}. */
async function runSnaps(jobs, shadow) {
    const out = path.join("/work", "runs", `snaps-${Date.now()}`);
    mkdirSync(out, {recursive: true});
    const only = jobs.map((j) => {
        const p = j.payload;
        const kind = j.kind === "snap_pov" ? "pov" : j.kind === "snap_self" ? "self" : "clip";
        return `${p.voyage_animal_id}:${p.capture_id}:${kind}${kind === "clip" && p.event_id ? `:${p.event_id}` : ""}`;
    }).join(",");
    const t0 = Date.now();
    const {code, err} = await runNode(["scripts/ark-snaps/shoot.mjs", "--only", only, "--out", out, ...(shadow ? ["--shadow"] : [])], arkEnv(shadow), 25 * 60_000);
    const wallS = (Date.now() - t0) / 1000;
    const outcomes = new Map();
    let summary = null;
    try { summary = JSON.parse(readFileSync(path.join(out, "summary.json"), "utf8")); } catch { /* the script died before its summary */ }
    for (const j of jobs) {
        if (!summary) { outcomes.set(j.id, {ok: false, error: `shoot.mjs exit ${code}: ${err.trim().slice(-300)}`}); continue; }
        const kind = j.kind === "snap_pov" ? "pov" : j.kind === "snap_self" ? "self" : "clip";
        const made = summary.made.find((m) => m.voyage_animal_id === j.payload.voyage_animal_id && m.kind === kind && (kind !== "clip" || String(m.event_id ?? "") === String(j.payload.event_id ?? "")));
        const skipped = summary.skipped.find((s) => s.voyage_animal_id === j.payload.voyage_animal_id);
        if (made) outcomes.set(j.id, {ok: true, result: {url: made.url ?? null, bytes: made.bytes ?? null, seconds: made.seconds ?? null, seen: made.seen ?? null, visible: made.visible ?? null, state: made.state ?? null, shoot_ms: made.shoot_ms ?? null, taken_at: made.taken_at ?? null, angle: made.angle ?? null}});
        else outcomes.set(j.id, {ok: false, error: skipped?.why ?? "no result", permanent: Boolean(skipped)});
    }
    const mountS = summary?.mountMs?.[0] ? summary.mountMs[0] / 1000 : null;
    rmSync(out, {recursive: true, force: true});
    return {outcomes, wallS, mountS};
}

/** Moment jobs of one batch (payload {key, ids}): record.mjs --only the jobs' moment ids, grouped by it as it always does. */
async function runMoments(jobs, shadow) {
    const out = path.join("/work", "runs", `moments-${Date.now()}`);
    mkdirSync(out, {recursive: true});
    const ids = [...new Set(jobs.flatMap((j) => j.payload.ids))];
    const t0 = Date.now();
    const {code, err} = await runNode(["scripts/ark-moment-clips/record.mjs", "--only", ids.join(","), "--max", String(Math.min(12, Math.max(1, jobs.length))), "--out", out, ...(shadow ? ["--shadow"] : [])], arkEnv(shadow), 45 * 60_000);
    const wallS = (Date.now() - t0) / 1000;
    const outcomes = new Map();
    let summary = null;
    try { summary = JSON.parse(readFileSync(path.join(out, "summary.json"), "utf8")); } catch { /* no summary */ }
    for (const j of jobs) {
        if (!summary) { outcomes.set(j.id, {ok: false, error: `record.mjs exit ${code}: ${err.trim().slice(-300)}`}); continue; }
        const idset = new Set(j.payload.ids);
        const made = summary.made.find((m) => m.key === j.payload.key || m.ids?.some((x) => idset.has(x)));
        const skipped = summary.skipped.find((s) => s.key === j.payload.key || s.ids?.some((x) => idset.has(x)));
        if (made) outcomes.set(j.id, {ok: true, result: {url: made.url ?? null, posterUrl: made.posterUrl ?? null, bytes: made.bytes ?? null, seconds: made.seconds ?? null, seen: made.seen ?? null, visible: made.visible ?? null, shot: made.shot ?? null, clip_ms: made.ms ?? null, death: made.death ?? null, sound: made.sound ?? null}});
        else outcomes.set(j.id, skipped ? {ok: false, error: skipped.why ?? "skipped", permanent: true} : {ok: false, error: "not attempted in this run", requeue: true});
    }
    const mountS = summary?.mountMs ? summary.mountMs / 1000 : null;
    rmSync(out, {recursive: true, force: true});
    return {outcomes, wallS, mountS};
}

// ---------------------------------------------------------------- queue 1: mirror (no database writes, ledger in GCS)
const mirror = {
    state: null,
    async load() {
        this.state ??= (await gcs.get("shadow/state.json")) ?? {snapCursor: new Date(Date.now() - 30 * 60_000).toISOString(), momentsPassAt: 0, queue: []};
    },
    async save() { await gcs.put("shadow/state.json", this.state); },
    async budget() { const c = (await gcs.get(`shadow/cost/${day()}.json`)) ?? {usd: 0, jobs: 0}; return {spent: c.usd, cost: c}; },
    async enqueueNew() {
        const s = this.state;
        const known = new Set(s.queue.map((j) => j.id));
        let added = 0;
        const add = async (kind, key, payload) => {
            const id = sha(`${kind}|${key}`);
            if (known.has(id) || (await gcs.get(`shadow/jobs/${id}.json`))) return;
            s.queue.push({id, kind, key, payload, attempts: 0, runAfter: 0, createdAt: new Date().toISOString()});
            known.add(id);
            added += 1;
        };
        // 1. snap requests the Mac has, read only (production has none today: the cursor still moves)
        const since = s.snapCursor;
        const requests = await sb(`ark_snap_requests?select=id,capture_id,voyage_animal_id,kind,event_id,requested_at,source&requested_at=gt.${encodeURIComponent(since)}&order=requested_at.asc&limit=100`);
        for (const r of requests) {
            const kind = r.kind === "pov" ? "snap_pov" : r.kind === "clip" ? (r.event_id ? "snap_replay" : "snap_clip") : "snap_self";
            await add(kind, `req:${r.id}`, {voyage_animal_id: r.voyage_animal_id, capture_id: r.capture_id, event_id: r.event_id, requested_at: r.requested_at, source: r.source});
            s.snapCursor = r.requested_at;
        }
        // 2. moment picks (record.mjs's own picker), once an hour
        if (Date.now() - s.momentsPassAt > 55 * 60_000) {
            const {code, out, err} = await runNode(["scripts/ark-moment-clips/record.mjs", "--plan-json", "--hours", "48"], arkEnv(true), 120_000);
            s.momentsPassAt = Date.now();
            if (code === 0) {
                const plan = JSON.parse(out.trim().split("\n").pop());
                for (const pick of plan.picks.slice(0, 12)) await add("moment_clip", `moment:${pick.key}`, {key: pick.key, ids: pick.ids, kinds: pick.kinds, band: pick.band, death: pick.death, at: pick.at});
            } else log("WARNING", "plan_failed", {err: err.slice(-200)});
        }
        if (added) log("INFO", "enqueued", {added});
        await this.save();
    },
    async next(max) {
        await this.load();
        await this.enqueueNew();
        const {spent} = await this.budget();
        const now = Date.now();
        const out = [];
        for (const job of this.state.queue) {
            if (out.length >= max) break;
            if (job.runAfter > now) continue;
            if (spent >= HARD_CAP || (spent >= DAILY_BUDGET && VIDEO.has(job.kind))) { job.skip = spent >= HARD_CAP ? "budget_hard" : "budget"; continue; }
            if (out.length && (out[0].kind === "moment_clip") !== (job.kind === "moment_clip")) continue; // one script per batch
            out.push(job);
        }
        const skipped = this.state.queue.filter((j) => j.skip);
        for (const job of skipped) await gcs.put(`shadow/jobs/${job.id}.json`, {...job, status: "skipped", reason: job.skip, finishedAt: new Date().toISOString()});
        if (skipped.length) { this.state.queue = this.state.queue.filter((j) => !j.skip); log("ERROR", "budget_reached", {skipped: skipped.length, spent}); }
        for (const job of out) job.attempts += 1;
        return out;
    },
    async finish(job, outcome, seconds, cost) {
        const s = this.state;
        const row = {...job, status: outcome.ok ? "done" : "failed", result: outcome.result ?? null, error: outcome.error ?? null, renderSeconds: seconds, costUsd: cost, finishedAt: new Date().toISOString(), day: day()};
        const c = (await gcs.get(`shadow/cost/${day()}.json`)) ?? {usd: 0, jobs: 0};
        await gcs.put(`shadow/cost/${day()}.json`, {usd: Math.round((c.usd + cost) * 1e5) / 1e5, jobs: c.jobs + 1});
        if (outcome.ok) {
            s.queue = s.queue.filter((j) => j.id !== job.id);
            await gcs.put(`shadow/jobs/${job.id}.json`, row);
        } else if (outcome.requeue) {
            job.attempts = Math.max(0, job.attempts - 1);
            job.runAfter = Date.now() + 10_000;
        } else if (outcome.permanent || job.attempts >= MAX_TRIES) {
            s.queue = s.queue.filter((j) => j.id !== job.id);
            await gcs.put(`shadow/jobs/${job.id}.json`, {...row, status: job.attempts >= MAX_TRIES && !outcome.permanent ? "dead" : "failed"});
            if (job.attempts >= MAX_TRIES && !outcome.permanent) { log("ERROR", "render_job_dead", {kind: job.kind, key: job.key, error: outcome.error}); await alertTopic(`dead render job ${job.kind} ${job.key}: ${outcome.error}`); }
        } else {
            job.runAfter = Date.now() + 30_000 * 4 ** (job.attempts - 1);
        }
        await this.save();
    }
};

// ---------------------------------------------------------------- queue 2: the table
const dbq = {
    async next(max) {
        const rows = await rpc("ark_render_claim_v1", {p_worker: WORKER, p_kinds: [...SNAP_KINDS, "moment_clip"], p_mode: MODE, p_max: max});
        if (!rows.length) return [];
        // one script per batch: the kind of the first job decides; the rest go back through their lease (they expire and retry)
        const first = rows[0].kind === "moment_clip";
        const keep = rows.filter((r) => (r.kind === "moment_clip") === first);
        for (const r of rows.filter((x) => !keep.includes(x))) await rpc("ark_render_fail_v1", {p_job: r.id, p_worker: WORKER, p_error: "released: other kind in the batch", p_seconds: 0, p_cost: 0, p_final: false});
        return keep.map((r) => ({id: r.id, kind: r.kind, key: r.job_key, payload: r.payload, attempts: r.attempts}));
    },
    async finish(job, outcome, seconds, cost) {
        if (outcome.ok) { await rpc("ark_render_complete_v1", {p_job: job.id, p_worker: WORKER, p_result: outcome.result ?? {}, p_seconds: seconds, p_cost: cost}); return; }
        const status = await rpc("ark_render_fail_v1", {p_job: job.id, p_worker: WORKER, p_error: outcome.error ?? "failed", p_seconds: seconds, p_cost: cost, p_final: Boolean(outcome.permanent)});
        if (status === "dead") { log("ERROR", "render_job_dead", {kind: job.kind, key: job.key, error: outcome.error}); await alertTopic(`dead render job ${job.kind} ${job.key}: ${outcome.error}`); }
    }
};

// ---------------------------------------------------------------- the cycle
let running = false;
async function cycle() {
    const q = QUEUE === "db" ? dbq : mirror;
    const shadow = QUEUE === "mirror" || MODE === "shadow";
    const t0 = Date.now();
    const summary = {done: 0, failed: 0, batches: 0, spentUsd: 0};
    let idleSince = 0;
    while (Date.now() - t0 < CYCLE_MAX_MS) {
        const jobs = await q.next(BATCH);
        if (!jobs.length) {
            if (!LINGER_MS) break;
            idleSince ||= Date.now();
            if (Date.now() - idleSince >= LINGER_MS) break;
            await sleep(5000);
            continue;
        }
        idleSince = 0;
        summary.batches += 1;
        const moments = jobs[0].kind === "moment_clip";
        const {outcomes, wallS, mountS} = await (moments ? runMoments(jobs, shadow) : runSnaps(jobs, shadow));
        const costBatch = wallS * PRICE_PER_SECOND;
        for (const job of jobs) {
            const outcome = outcomes.get(job.id) ?? {ok: false, error: "no outcome"};
            const share = wallS / jobs.length;
            const cost = Math.round(share * PRICE_PER_SECOND * 1e5) / 1e5;
            await q.finish(job, outcome, Math.round(share * 100) / 100, cost);
            if (outcome.ok) summary.done += 1; else summary.failed += 1;
            log(outcome.ok ? "INFO" : "WARNING", "job", {kind: job.kind, key: job.key, ok: outcome.ok, attempts: job.attempts, error: outcome.error ?? undefined, seconds: Math.round(share), costUsd: cost, bytes: outcome.result?.bytes ?? undefined, seen: outcome.result?.seen ?? undefined});
        }
        summary.spentUsd += costBatch;
        log("INFO", "batch", {jobs: jobs.length, wallS: Math.round(wallS), mountS: mountS === null ? null : Math.round(mountS), costUsd: Math.round(costBatch * 1e4) / 1e4});
    }
    summary.seconds = Math.round((Date.now() - t0) / 1000);
    return summary;
}

if (process.argv[2] === "drain") {
    try {
        const summary = await cycle();
        log("INFO", "drained", summary);
        process.exit(0);
    } catch (error) {
        log("ERROR", "drain_failed", {error: String(error).slice(0, 400)});
        process.exit(1);
    }
}

createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(body)); };
    if (req.method === "GET" && req.url === "/healthz") return send(200, {ok: true, sha: env("GIT_SHA"), queue: QUEUE, mode: MODE, gl: env("ARK_GL")});
    if (req.method === "POST" && req.url?.startsWith("/wake")) {
        const token = env("RENDER_WAKE_TOKEN");
        if (!token || req.headers.authorization !== `Bearer ${token}`) return send(401, {error: "no"});
        if (running) return send(200, {busy: true});
        running = true;
        try {
            send(200, {ok: true, ...(await cycle())});
        } catch (error) {
            log("ERROR", "cycle_failed", {error: String(error).slice(0, 400)});
            send(500, {error: "cycle failed"});
        } finally {
            running = false;
        }
        return;
    }
    send(404, {error: "not found"});
}).listen(Number(env("PORT", "8080")), () => log("INFO", "listening", {sha: env("GIT_SHA"), gl: env("ARK_GL"), price: PRICE_PER_SECOND, bucket: BUCKET || null}));
