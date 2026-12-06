/**
 * `ark-feed` (ROBLOX-SYNC, owner 12-06 "B & C"): the real Ark animals of the wild island and of the town (zoo residents,
 * pets, farm livestock, the town's own wildlife; owner 12-06), for Roblox game servers.
 * One cached frame a second, the same for every caller; docs/ark/roblox-feed.md is the contract.
 *
 *   node ark-control/dist/feed.mjs                     (the bundle from `node ark-control/build.mjs`; its own container)
 *   ARK_FEED_DEV=1 npx tsx ark-control/feed.mts        (development: no key needed, memory meter)
 *
 * Where the poses come from: the page's own schedule (`src/ark-feed/poses.ts`), worked out ahead in a worker thread
 * (`feed-worker.mts`) from the public snapshot (`/api/ark/voyage`, re-read every 45 s), with ark-control's steered
 * animals laid over (`/v1/steered`, every second). Nothing here talks to the engine VM: no load on it.
 *
 * Routes:
 *   GET /v1/feed?since=<t>&roster=<v>[&island=wild|town]   `X-Ark-Feed-Key: <key>` (else 404): the frame (a delta since
 *                                      `t` when that frame is still held, the roster only when `v` is not the current one;
 *                                      `island`: that island's rows only, so a server with no player in the town skips it). 503 while there is no
 *                                      fresh frame, past the month's byte cap, or when the snapshot's island is not ours.
 *   POST /v1/feed/kill                  `X-Ark-Feed-Key` (else 404): a Roblox server's claimed catch of a real Ark animal by a real
 *                                      predator (docs/ark/external-kills.md). Checked here (the animal in the frame, wild, not
 *                                      steered, the spot near where the feed had it, one per server per 2 min, a global
 *                                      rate), then asked of engine-live (/v1/external-kill, HMAC), which decides.
 *                                      {ok: true, result: "caught"|"escaped"} | {ok: false, code}
 *   GET /health                         {ok, world, animals, ageMs, roster} (no ids)
 *   GET /stats                          with `Authorization: Bearer <ARK_FEED_STATS_TOKEN>`: counters and the meter
 *
 * Environment (secrets read once, never logged):
 *   ARK_FEED_HOST, ARK_FEED_PORT        default 127.0.0.1:8789 (nginx proxies /live/v1/feed to it)
 *   ARK_FEED_KEYS                       the shared secret(s) Roblox sends, comma separated (rotation), each ≥ 32 chars
 *   ARK_FEED_VOYAGE_URL                 the snapshot (default http://127.0.0.1:3001/api/ark/voyage, the web container)
 *   ARK_FEED_STEERED_URL                default http://127.0.0.1:8787/v1/steered; ARK_FEED_STEERED_TOKEN = ark-control's
 *                                       ARK_CONTROL_STATS_TOKEN (absent: no steered overlay)
 *   ARK_FEED_WORLD                      v3 (default) or v2: the island the Roblox world is built from
 *   ARK_FEED_METER_FILE                 default /var/lib/ark-feed/meter.json; ARK_FEED_EGRESS_CAP_USD (default 10)
 *   ARK_FEED_STATS_TOKEN                /stats (absent: off)
 *   ARK_FEED_WORKER_HEAP_MB             the schedule worker's old-generation cap (default 900 with the town, 420 without)
 *   ARK_ENGINE_LIVE_URL, ARK_ENGINE_LIVE_KEY, ARK_ENGINE_LIVE_KEY_ID   engine-live, as ark-control has them (absent: no
 *                                       kills; every claimed catch escapes). ARK_FEED_VOYAGE_SLUG (default first)
 *   ARK_FEED_TOWN                       1 (default): the town's animals too; 0: the wild island only
 *   ARK_FEED_DEV=1                      development
 */

import {createServer, type IncomingMessage, type ServerResponse} from "node:http";
import {gzipSync} from "node:zlib";
import {createHash, createHmac, randomUUID, timingSafeEqual} from "node:crypto";
import {Worker} from "node:worker_threads";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {existsSync} from "node:fs";
import {EgressMeter} from "./meter";
import {encodeRow, feedBody, FEED_FLAG, steadyRow, type FeedFrame, type FeedRoster} from "@/ark-feed/codec";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkIslandSnapshot} from "@/lib/ark-islands";
import {arkWildIslandFor} from "@/ark-scene/islands/wild-default";
import type {ArkAnimal} from "@/ark-scene/types";
import type {FeedRosterEntry} from "@/ark-feed/poses";
import {feedClock} from "@/ark-feed/age";

const log = (line: string) => process.stdout.write(`${new Date().toISOString()} ark-feed ${line}\n`);
const env = process.env;
const dev = env.ARK_FEED_DEV === "1";
const fail = (line: string): never => {
    log(`refusing to start: ${line}`);
    process.exit(2);
};

// MARK: Config

const keys = (env.ARK_FEED_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean);
if (!dev && !keys.length) fail("ARK_FEED_KEYS is required");
if (keys.some((k) => k.length < 32)) fail("each ARK_FEED_KEYS key must be at least 32 characters");
const world = env.ARK_FEED_WORLD === "v2" ? "v2" : "v3";
const withTown = env.ARK_FEED_TOWN !== "0";
const host = env.ARK_FEED_HOST || "127.0.0.1";
const port = Number(env.ARK_FEED_PORT || 8789);
const voyageUrl = env.ARK_FEED_VOYAGE_URL || "http://127.0.0.1:3001/api/ark/voyage";
const steeredUrl = env.ARK_FEED_STEERED_URL || "http://127.0.0.1:8787/v1/steered";
const steeredToken = env.ARK_FEED_STEERED_TOKEN || "";
const statsToken = env.ARK_FEED_STATS_TOKEN || "";
const capUsd = Number(env.ARK_FEED_EGRESS_CAP_USD || 10);
if (!Number.isFinite(capUsd) || capUsd < 0) fail("ARK_FEED_EGRESS_CAP_USD must be a number ≥ 0");
const meterFile = env.ARK_FEED_METER_FILE === "" ? null : env.ARK_FEED_METER_FILE || (dev ? null : "/var/lib/ark-feed/meter.json");
const meter = new EgressMeter({capUsd, file: meterFile, log: (l) => log(l)});
const engineUrl = (env.ARK_ENGINE_LIVE_URL || "").replace(/\/+$/, "");
const engineKey = env.ARK_ENGINE_LIVE_KEY || "";
const engineKeyId = env.ARK_ENGINE_LIVE_KEY_ID || "";
const voyageSlug = env.ARK_FEED_VOYAGE_SLUG || "first";
if (engineUrl || engineKey) {
    if (!/^https?:\/\/[^/?#]+$/.test(engineUrl)) fail("ARK_ENGINE_LIVE_URL must be scheme://host:port");
    if (Buffer.from(engineKey, "base64").length !== 32) fail("ARK_ENGINE_LIVE_KEY must be 32 bytes, base64");
}
if (meter.loadError && !dev) fail(`the byte meter's kept count is unreadable (${meter.loadError})`);

/** How many whole-second frames are kept behind the clock for deltas, and how far the worker works ahead. */
const KEEP_BEHIND_S = 20;
const AHEAD_S = 60;
const VOYAGE_EVERY_MS = 45_000;
/** A re-wire for arrivals at most this often (deaths are dropped at once, no re-wire needed). */
const REWIRE_MIN_MS = 10 * 60_000;
/** Past this without a fresh frame, the feed answers 503 (Roblox holds its animals). */
const STALE_MS = 5_000;
/** Header bytes a response costs on the wire (nginx + Cloudflare + TLS framing), for the meter. */
const RESPONSE_OVERHEAD_BYTES = 400;

// MARK: State

type Roster = {v: number; entries: FeedRosterEntry[]; index: Map<string, number>; wire: FeedRoster};
const rosters = new Map<number, Roster>();
let current: Roster | null = null;
/** Worked-out frames by whole second: the newest roster version's wins for a second. */
const ahead = new Map<number, {v: number; rows: string[]}>();
/** Served frames (after the steered overlay and the steady rule), by second, for deltas. */
const served = new Map<number, FeedFrame & {v: number}>();
let lastServed: (FeedFrame & {v: number}) | null = null;
/** Animals the last snapshot no longer holds (died, moved island): dropped from every frame at once. */
let gone = new Set<string>();
let worldOk = true;
let steered: Array<{animalId: string; x: number; y: number; z: number; yaw: number; mode: string; clip: string; speed: number}> = [];
let steeredAt = 0;
let lastWire = 0;
let wiredIds = "";
let pendingWire: {wild: ArkAnimal[]; town: ArkAnimal[] | null} | null = null;
const counts = {requests: 0, unauthorised: 0, full: 0, delta: 0, stale: 0, overCap: 0, voyageReads: 0, voyageErrors: 0, steeredErrors: 0, rewires: 0, workerErrors: 0, killAsks: 0, killRefused: 0, killCaught: 0, killEscaped: 0, killEngineErrors: 0};
const bodyCache = new Map<string, {body: Buffer; gz: Buffer | null}>();
let bodyCacheT = -1;

// MARK: The worker

const here = dirname(fileURLToPath(import.meta.url));
const workerFile = existsSync(join(here, "feed-worker.mjs")) ? join(here, "feed-worker.mjs") : join(here, "feed-worker.mts");
// (The schedule's live set is ~350 MB; a cap near it keeps V8 collecting rather than growing to the container's limit.)
const workerHeapMb = Math.max(360, Number(env.ARK_FEED_WORKER_HEAP_MB || (withTown ? 900 : 420)));
const worker = new Worker(workerFile, {workerData: {world}, resourceLimits: {maxOldGenerationSizeMb: workerHeapMb}, ...(workerFile.endsWith(".mts") ? {execArgv: ["--import", "tsx"]} : {})});
/** The town's local frame in the world frame (from the worker): ark-control's town room relays in the local frame. */
let townOrigin: {x: number; z: number} | null = null;
worker.on("message", (m: {type: string; townOrigin?: {x: number; z: number}; rosterVersion?: number; roster?: FeedRosterEntry[]; buildMs?: number; frames?: Array<{t: number; rows: string[]}>; message?: string}) => {
    if (m.type === "ready" && m.roster && m.rosterVersion) {
        const entries = m.roster;
        if (m.townOrigin) townOrigin = m.townOrigin;
        const r: Roster = {
            v: m.rosterVersion,
            entries,
            index: new Map(entries.map((e, i) => [e.id, i])),
            wire: {v: m.rosterVersion, id: entries.map((e) => e.id), slug: entries.map((e) => e.slug), name: entries.map((e) => e.name), zone: entries.map((e) => e.zone), sex: entries.map((e) => e.sex), home: entries.map((e) => e.home ?? ""), age: entries.map((e) => e.age ?? null), clock: voyageClock}
        };
        rosters.set(r.v, r);
        for (const v of Array.from(rosters.keys())) if (v < r.v - 1) rosters.delete(v);
        log(`roster ${r.v}: ${entries.length} animals (${entries.filter((e) => e.home).length} in the town) wired in ${m.buildMs} ms`);
    } else if (m.type === "frames" && m.frames && m.rosterVersion) {
        for (const f of m.frames) {
            const had = ahead.get(f.t);
            if (!had || had.v <= m.rosterVersion) ahead.set(f.t, {v: m.rosterVersion, rows: f.rows});
        }
    } else if (m.type === "error") {
        counts.workerErrors++;
        log(`worker: ${m.message}`);
    }
});
worker.on("error", (e) => {
    log(`worker died: ${e.message}`);
    process.exit(1);
});
worker.postMessage({type: "horizon", seconds: AHEAD_S});

// MARK: The snapshot (the page's own read)

let etag = "";
/** The roster's `clock` (`ark-feed/age.ts`): the voyage's Ark day 0 and an Ark day's length, for the young's ages. */
let voyageClock: [number, number] | null = null;

async function readVoyage(): Promise<void> {
    counts.voyageReads++;
    try {
        const res = await fetch(voyageUrl, {headers: {accept: "application/json", ...(etag ? {"if-none-match": etag} : {})}, signal: AbortSignal.timeout(15_000)});
        if (res.status === 304) return;
        if (!res.ok) throw new Error(`status ${res.status}`);
        etag = res.headers.get("etag") ?? "";
        const raw = (await res.json()) as {snapshot?: unknown};
        const rawSnap = (raw.snapshot ?? raw) as {world_layout?: Parameters<typeof arkWildIslandFor>[0]};
        const snap = decodeArkSnapshot(rawSnap);
        if (!snap) throw new Error("not a snapshot");
        voyageClock = feedClock((rawSnap as {voyage?: {started_at?: string | null}}).voyage?.started_at) ?? voyageClock;
        // The island the page draws now: the feed serves only when it is the one the Roblox world is built from.
        const island = arkWildIslandFor(rawSnap.world_layout ?? null, undefined, "");
        worldOk = island === world;
        if (!worldOk) log(`the page's wild island is ${island}, the feed's ${world}: serving 503 until they agree`);
        const wild = arkIslandSnapshot(snap, "wild").animals;
        const town = withTown ? arkIslandSnapshot(snap, "town").animals : null;
        const animals = town ? [...wild, ...town] : wild;
        const ids = new Set(animals.map((a) => a.id));
        const wired = current ? current.entries.map((e) => e.id) : [];
        gone = new Set(wired.filter((id) => !ids.has(id)));
        const key = Array.from(ids).sort().join(",");
        const arrivals = animals.some((a) => !current?.index.has(a.id));
        if (!current || (key !== wiredIds && arrivals)) pendingWire = {wild, town};
        maybeRewire();
    } catch (error) {
        counts.voyageErrors++;
        log(`voyage read failed: ${(error as Error).message}`);
    }
}

function maybeRewire(): void {
    if (!pendingWire) return;
    if (current && Date.now() - lastWire < REWIRE_MIN_MS) return;
    const next = pendingWire;
    pendingWire = null;
    lastWire = Date.now();
    wiredIds = [...next.wild, ...(next.town ?? [])].map((a) => a.id).sort().join(",");
    counts.rewires++;
    worker.postMessage({type: "roster", animals: next.wild, ...(next.town ? {town: next.town} : {})});
}

async function readSteered(): Promise<void> {
    if (!steeredToken) return;
    try {
        const res = await fetch(steeredUrl, {headers: {authorization: `Bearer ${steeredToken}`}, signal: AbortSignal.timeout(900)});
        if (!res.ok) throw new Error(`status ${res.status}`);
        const body = (await res.json()) as {rooms?: Record<string, typeof steered>};
        const wild = Array.isArray(body.rooms?.wild) ? body.rooms!.wild : [];
        // (The town room's poses in the world frame, as the feed's town rows: plus the town's origin.)
        const o = townOrigin;
        const town = withTown && o && Array.isArray(body.rooms?.town) ? body.rooms!.town.map((s) => ({...s, x: s.x + o.x, z: s.z + o.z})) : [];
        steered = [...wild, ...town];
        steeredAt = Date.now();
    } catch {
        counts.steeredErrors++;
        if (Date.now() - steeredAt > 3000) steered = [];
    }
}

// MARK: The frame each second

function cut(t: number): void {
    const w = ahead.get(t);
    if (!w) return;
    const r = rosters.get(w.v);
    if (!r) return;
    if (current !== r) current = r;
    const rows = new Map<number, string>();
    w.rows.forEach((row, i) => {
        if (row && !gone.has(r.entries[i].id)) rows.set(i, row);
    });
    // The steered animals as their players move them (ark-control's pose, its shown clip).
    for (const s of steered) {
        const i = r.index.get(s.animalId);
        if (i === undefined || gone.has(s.animalId)) continue;
        const aloft = s.mode === "air";
        rows.set(i, encodeRow(i, {id: s.animalId, x: s.x, y: s.y, z: s.z, yaw: s.yaw, clip: s.clip, doing: "steered", speed: s.speed, flags: FEED_FLAG.STEERED | (s.speed > 0.15 ? FEED_FLAG.MOVING : 0) | (aloft ? FEED_FLAG.ALOFT : 0)}));
    }
    // A still animal keeps its last text, so a resting one is not resent for jitter.
    if (lastServed && lastServed.v === r.v) for (const [i, row] of Array.from(rows)) rows.set(i, steadyRow(lastServed.rows.get(i), row));
    const frame = {t, rows, v: r.v};
    served.set(t, frame);
    lastServed = frame;
    for (const k of Array.from(served.keys())) if (k < t - KEEP_BEHIND_S) served.delete(k);
    for (const k of Array.from(ahead.keys())) if (k <= t) ahead.delete(k);
}

/** One island's rows of a served frame (the roster stays whole, so indices are the same for every island), memoised. */
const islandFrames = new Map<string, FeedFrame & {v: number}>();
function onlyIsland(frame: FeedFrame & {v: number}, island: "wild" | "town" | null, r: Roster): FeedFrame & {v: number} {
    if (!island) return frame;
    const key = `${frame.t}|${frame.v}|${island}`;
    let out = islandFrames.get(key);
    if (!out) {
        const rows = new Map<number, string>();
        const town = island === "town";
        frame.rows.forEach((row, i) => {
            if (Boolean(r.entries[i]?.home) === town) rows.set(i, row);
        });
        out = {t: frame.t, v: frame.v, rows};
        islandFrames.set(key, out);
        if (islandFrames.size > 4 * KEEP_BEHIND_S) for (const k of Array.from(islandFrames.keys()).slice(0, islandFrames.size - 2 * KEEP_BEHIND_S)) islandFrames.delete(k);
    }
    return out;
}

function body(sinceRaw: string | null, rosterRaw: string | null, islandRaw: string | null): {body: Buffer; gz: Buffer | null; full: boolean} | null {
    const f0 = lastServed;
    if (!f0) return null;
    const r = rosters.get(f0.v);
    if (!r) return null;
    const island = islandRaw === "wild" || islandRaw === "town" ? islandRaw : null;
    const f = onlyIsland(f0, island, r);
    const sinceT = sinceRaw !== null ? Math.round(Number(sinceRaw)) : NaN;
    const since0 = Number.isFinite(sinceT) ? served.get(sinceT) ?? null : null;
    const since = since0 ? onlyIsland(since0, island, r) : null;
    const sinceOk = since && since.v === f.v ? since : null;
    const asked = rosterRaw !== null && /^\d{1,9}$/.test(rosterRaw) ? Number(rosterRaw) : null;
    const key = `${sinceOk ? sinceOk.t : "-"}|${asked === f.v ? "same" : "new"}|${island ?? "all"}`;
    if (bodyCacheT !== f.t) {
        bodyCache.clear();
        bodyCacheT = f.t;
    }
    let hit = bodyCache.get(key);
    if (!hit) {
        const text = feedBody({world, roster: f.v, kills: killsOn, ...(island ? {island} : {})}, f, sinceOk, r.wire, asked);
        const buf = Buffer.from(text);
        hit = {body: buf, gz: buf.length > 1024 ? gzipSync(buf, {level: 6}) : null};
        bodyCache.set(key, hit);
    }
    return {...hit, full: !sinceOk || asked !== f.v};
}

// MARK: Kills (docs/ark/external-kills.md)

/** engine-live's switch and today's room under the cap (`k` in every frame): re-read every 30 s. */
let killsOn = false;
const KILL_STATUS_EVERY_MS = 30_000;
/** One claimed catch per Roblox server per this long, and at most KILL_GLOBAL_PER_MIN a minute from all of them. */
const KILL_PER_JOB_MS = 120_000;
const KILL_GLOBAL_PER_MIN = 20;
/** How far the Roblox body may be from the feed's own pose of it, over the frames just before the claim (metres). */
const KILL_REACH_M = 12;
const KILL_BODY_MAX = 4096;
const killJobs = new Map<string, number>();
const killTimes: number[] = [];

let lastEngineError = {line: "", at: 0};
/** HMAC v1 as ark-control signs (engine-client.ts signV1; live-intents §2.2). */
async function engineCall(path: string, payload: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown> | null> {
    if (!engineUrl) return null;
    const body = JSON.stringify({v: 1, voyage: voyageSlug, ...payload});
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = randomUUID();
    const canonical = ["v1", "POST", path, ts, nonce, createHash("sha256").update(body).digest("hex")].join("\n");
    const sig = createHmac("sha256", Buffer.from(engineKey, "base64")).update(canonical).digest("base64url");
    try {
        const res = await fetch(`${engineUrl}${path}`, {
            method: "POST",
            headers: {"content-type": "application/json", "x-ark-ts": ts, "x-ark-nonce": nonce, "x-ark-sig": sig, ...(engineKeyId ? {"x-ark-key": engineKeyId} : {})},
            body,
            signal: AbortSignal.timeout(timeoutMs)
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
        return (await res.json()) as Record<string, unknown>;
    } catch (error) {
        counts.killEngineErrors++;
        // (Once per change or per 10 minutes: before engine-live has the route, the status read 404s every 30 s.)
        const line = `engine-live ${path}: ${(error as Error).message}`;
        if (line !== lastEngineError.line || Date.now() - lastEngineError.at > 600_000) {
            log(line);
            lastEngineError = {line, at: Date.now()};
        }
        return null;
    }
}

async function readKillStatus(): Promise<void> {
    if (!engineUrl) return;
    const a = await engineCall("/v1/external-status", {}, 5000);
    const on = !!a && a.ok === true && a.on === true && Number(a.left) > 0;
    if (on !== killsOn) log(`kills ${on ? "on" : "off"}`);
    killsOn = on;
}

/** The feed's own pose of row i in the served frame at second t: [x, z] metres, flags. */
function poseAt(t: number, i: number): {x: number; z: number; flags: number} | null {
    const row = served.get(t)?.rows.get(i);
    if (!row) return null;
    const r = JSON.parse(row) as number[];
    return {x: r[1] / 10, z: r[3] / 10, flags: r[8]};
}

type KillAsk = {v: 1; animalId: string; hunter: string; x: number; z: number; at: number; job: string};
function killAskOf(raw: unknown): KillAsk | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const b = raw as Record<string, unknown>;
    const num = (v: unknown, lim: number) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim;
    if (b.v !== 1 || typeof b.animalId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(b.animalId)) return null;
    if (typeof b.hunter !== "string" || !/^[a-z0-9-]{1,80}$/.test(b.hunter) || !num(b.x, 1e5) || !num(b.z, 1e5) || !num(b.at, 1e14)) return null;
    if (typeof b.job !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(b.job)) return null;
    return {v: 1, animalId: b.animalId, hunter: b.hunter, x: b.x as number, z: b.z as number, at: b.at as number, job: b.job};
}

/** A claimed catch: the feed's own checks, then engine-live decides. Never throws. */
async function kill(ask: KillAsk): Promise<{ok: boolean; result?: string; code?: string}> {
    const no = (code: string) => {
        counts.killRefused++;
        return {ok: false, code};
    };
    if (!killsOn || !engineUrl) return no("off");
    const f = lastServed, r = f ? rosters.get(f.v) : null;
    if (!f || !r) return no("stale");
    const i = r.index.get(ask.animalId);
    if (i === undefined || gone.has(ask.animalId) || !f.rows.has(i)) return no("not_here");
    // (The town's animals (zoo, pets, farm, its own wildlife) are protected: never prey for a Roblox player.)
    if (r.entries[i].home) return no("protected");
    if (steered.some((s) => s.animalId === ask.animalId)) return no("steered");
    // The spot: near where the feed had it over the seconds the Roblox server drew it (it draws ~2 s behind).
    const sec = Math.floor(ask.at / 1000);
    let best = Infinity;
    for (let t = sec - 6; t <= sec + 1; t++) {
        const p = poseAt(t, i);
        if (!p) continue;
        if (p.flags & FEED_FLAG.STEERED) return no("steered");
        best = Math.min(best, Math.hypot(p.x - ask.x, p.z - ask.z));
    }
    if (!(best <= KILL_REACH_M)) return no("out_of_reach");
    const now = Date.now();
    if ((killJobs.get(ask.job) ?? 0) > now - KILL_PER_JOB_MS) return no("rate");
    while (killTimes.length && killTimes[0] < now - 60_000) killTimes.shift();
    if (killTimes.length >= KILL_GLOBAL_PER_MIN) return no("rate");
    killJobs.set(ask.job, now);
    killTimes.push(now);
    if (killJobs.size > 5000) for (const [j, at] of Array.from(killJobs)) if (at < now - KILL_PER_JOB_MS) killJobs.delete(j);
    const p0 = poseAt(f.t, i) ?? {x: ask.x, z: ask.z};
    const a = await engineCall("/v1/external-kill", {
        requestId: randomUUID(),
        animalId: ask.animalId,
        hunterSlug: ask.hunter,
        platform: "roblox",
        // (The game's real-predator table: its server checked it, and the key says it is the game's server.)
        vouched: true,
        contact: {x: p0.x, z: p0.z},
        steered: steered.map((s) => s.animalId).slice(0, 500)
    }, 20_000);
    if (!a) return no("not_now");
    if (a.ok === true && a.result === "caught") {
        counts.killCaught++;
        log(`kill: caught (step ${a.step})`);
        void readKillStatus();
        return {ok: true, result: "caught"};
    }
    if (a.ok === true) {
        counts.killEscaped++;
        return {ok: true, result: "escaped"};
    }
    return no(typeof a.code === "string" ? a.code : "not_now");
}

function readBody(req: IncomingMessage, max: number): Promise<string | null> {
    return new Promise((resolve) => {
        let size = 0;
        const parts: Buffer[] = [];
        req.on("data", (c: Buffer) => {
            size += c.length;
            if (size > max) {
                resolve(null);
                req.destroy();
            } else parts.push(c);
        });
        req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
        req.on("error", () => resolve(null));
    });
}

// MARK: HTTP

function keyOk(req: IncomingMessage): boolean {
    if (dev && !keys.length) return true;
    const given = Buffer.from(String(req.headers["x-ark-feed-key"] ?? ""));
    return keys.some((k) => {
        const want = Buffer.from(k);
        return given.length === want.length && timingSafeEqual(given, want);
    });
}

function send(res: ServerResponse, status: number, payload: unknown): void {
    const text = JSON.stringify(payload);
    res.writeHead(status, {"content-type": "application/json", "cache-control": "no-store", "content-length": Buffer.byteLength(text)});
    res.end(text);
}

const server = createServer((req, res) => {
    let url: URL;
    try {
        url = new URL(req.url ?? "/", "http://ark-feed");
    } catch {
        return send(res, 400, {ok: false});
    }
    const path = url.pathname.replace(/^\/live/, "");
    if (path === "/v1/feed/kill") {
        if (req.method !== "POST") return send(res, 405, {ok: false});
        counts.killAsks++;
        if (!keyOk(req)) {
            counts.unauthorised++;
            return send(res, 404, {ok: false});
        }
        void readBody(req, KILL_BODY_MAX).then(async (text) => {
            let ask: KillAsk | null = null;
            try {
                ask = text ? killAskOf(JSON.parse(text)) : null;
            } catch {
                ask = null;
            }
            if (!ask) return send(res, 400, {ok: false, code: "bad_request"});
            send(res, 200, await kill(ask));
        });
        return;
    }
    if (req.method !== "GET") return send(res, 405, {ok: false});
    if (path === "/health") return send(res, 200, {ok: Boolean(lastServed) && worldOk && Date.now() / 1000 - (lastServed?.t ?? 0) < STALE_MS / 1000 + 1, world, animals: lastServed?.rows.size ?? 0, ageMs: lastServed ? Math.round(Date.now() - lastServed.t * 1000) : null, roster: current?.v ?? 0});
    if (path === "/stats") {
        const given = String(req.headers.authorization ?? "");
        if (!statsToken || given !== `Bearer ${statsToken}`) return send(res, 404, {ok: false});
        const mem = process.memoryUsage();
        return send(res, 200, {counts, meter: meter.state(), ahead: ahead.size, steered: steered.length, rssMB: Math.round(mem.rss / 1e6), heapMB: Math.round(mem.heapUsed / 1e6), cpu: process.cpuUsage()});
    }
    if (path !== "/v1/feed") return send(res, 404, {ok: false});
    counts.requests++;
    if (!keyOk(req)) {
        counts.unauthorised++;
        return send(res, 404, {ok: false});
    }
    if (meter.over()) {
        counts.overCap++;
        return send(res, 503, {ok: false, code: "cap"});
    }
    if (!worldOk || !lastServed || Date.now() - lastServed.t * 1000 > STALE_MS + 1000) {
        counts.stale++;
        return send(res, 503, {ok: false, code: worldOk ? "stale" : "world"});
    }
    const b = body(url.searchParams.get("since"), url.searchParams.get("roster"), url.searchParams.get("island"));
    if (!b) return send(res, 503, {ok: false, code: "stale"});
    if (b.full) counts.full++;
    else counts.delta++;
    const gz = b.gz && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    const out = gz ? b.gz! : b.body;
    meter.add(out.length + RESPONSE_OVERHEAD_BYTES);
    res.writeHead(200, {"content-type": "application/json", "cache-control": "no-store", "content-length": out.length, ...(gz ? {"content-encoding": "gzip", vary: "accept-encoding"} : {})});
    res.end(out);
});
server.headersTimeout = 10_000;
server.requestTimeout = 15_000;

// MARK: Run

const tick = setInterval(() => {
    const t = Math.floor(Date.now() / 1000);
    void readSteered().then(() => cut(t));
    maybeRewire();
}, 1000);
const voyageTimer = setInterval(() => void readVoyage(), VOYAGE_EVERY_MS);
const saveTimer = setInterval(() => meter.save(), 60_000);
const killTimer = setInterval(() => void readKillStatus(), KILL_STATUS_EVERY_MS);
void readVoyage();
void readKillStatus();
server.listen(port, host, () => log(`on ${host}:${port}, world ${world}, ${keys.length} key(s), cap ${capUsd} USD a month, kills ${engineUrl ? "asked of engine-live" : "off (no engine-live)"}${dev ? " (development)" : ""}`));

function stop(signal: string): void {
    log(`${signal}: stopping`);
    clearInterval(tick);
    clearInterval(voyageTimer);
    clearInterval(saveTimer);
    clearInterval(killTimer);
    meter.save();
    server.close();
    void worker.terminate().then(() => process.exit(0));
}
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
