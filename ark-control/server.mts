/**
 * `ark-control`: the Ark's live server for player control (rule book docs/ark/player-control-v2.md §2; contract
 * docs/ark/player-control-contract.md §5–§7). One room per island (wild, town) ticking at 10 Hz; it relays poses,
 * checks movement and contact, and decides nothing: engine-live decides every act, M1's three calls keep the locks.
 *
 *   node ark-control/dist/server.mjs                          (the bundle from `node ark-control/build.mjs`)
 *   ARK_CONTROL_DEV=1 npx tsx ark-control/server.mts          (development: memory store, GET /dev/ticket)
 *
 * It fails closed (config.ts): outside development it will not start without the ticket key, the database (the
 * `ark_live` LOGIN role through the pooler, its certificate verified), engine-live's URL and key, a byte meter file it can
 * read and write, an explicit real-IP setting, and an atlas for every island it serves. There is no memory fallback.
 *
 * Environment (secrets are read once and never logged):
 *   ARK_CONTROL_HOST, ARK_CONTROL_PORT     where it listens (default 127.0.0.1:8787; nginx proxies /live/v1/live to it)
 *   ARK_LIVE_TICKET_KEY                    base64 HMAC key shared with the database (contract §2)
 *   ARK_CONTROL_DATABASE_URL               postgres://ark_live.<ref>:<password>@<pooler>:6543/postgres
 *   ARK_CONTROL_DATABASE_CA                a PEM file to verify the pooler's certificate with (required outside development)
 *   ARK_CONTROL_DATABASE_POOL              connections (default 4; M1's role allows 12)
 *   ARK_ENGINE_LIVE_URL, ARK_ENGINE_LIVE_KEY, ARK_ENGINE_LIVE_KEY_ID   engine-live (live-intents §2)
 *   ARK_CONTROL_ATLAS_DIR                  where `atlas-<island>.bin` are (lane PC-LIVE-TERRAIN's bake; default ark-control/atlas)
 *   ARK_CONTROL_ISLANDS                    the rooms (default wild,town)
 *   ARK_CONTROL_ORIGINS                    allowed Origins (default https://animaldex.app,https://www.animaldex.app)
 *   ARK_CONTROL_MAX_SOCKETS (300), ARK_CONTROL_PER_IP (12)
 *   ARK_CONTROL_TRUST_REAL_IP              required outside development: 1 once nginx restores the real IP from
 *                                          CF-Connecting-IP into X-Real-IP (the per-address cap is on, and an upgrade
 *                                          without X-Real-IP is refused 400), or 0 (no per-address cap; said at startup)
 *   ARK_CONTROL_STATS_TOKEN                /stats answers only `Authorization: Bearer <token>` (absent: /stats is off)
 *   ARK_CONTROL_METER_FILE                 where the month's byte count is kept (default /var/lib/ark-control/meter.json)
 *   ARK_CONTROL_EGRESS_CAP_USD (25), ARK_CONTROL_EGRESS_USD_PER_GIB (0.19)
 *   ARK_CONTROL_ALERT_SUPABASE_URL, _KEY, _TOKEN, _USER   the owner's warning at 80% of the month's cap, once a month
 *                                          (`cap-alert.ts`: send-admin-notification, an inbox row and a push; unset: off)
 *   ARK_CONTROL_WATCHER_HZ                 a watcher's snapshot rate cap, 1-10 (default: its tier's, 10 Hz on high; decision 556)
 *   ARK_CANOPY_RANGE=0                     kill switch: no canopy ranges (lane ARBOREAL's tree crossings, PC-FEEL item 6;
 *                                          on by default, as voyage_config.canopy_range is: the page crosses only while it is)
 *   ARK_FORESTRY_FROM_DAY, ARK_VOYAGE_START  voyage_config's forestry_from_day and the voyage's start (ISO): the wild island's
 *                                          logging on the terrain as the page draws it (lane SURFACES); either unset: off
 *   ARK_CONTROL_ORDER_POLL_MS=1000         how often a room asks for judged orders (default 5000; at least 500)
 *   ARK_CONTROL_ORDER_REPLAYS=1            order replays (lane R1): with ARK_CONTROL_ORDERS=1, each order session's accepted poses
 *                                          and beats are recorded and its real result written (ark_live_order_result_v1); still
 *                                          nothing until the app switch ark_order_replays is on (the call answers off)
 *   ARK_CONTROL_STAMP                      the build stamp /health carries (default: the one baked in by build.mjs)
 *   ARK_CONTROL_DEV=1                      development only: memory store, GET /dev/ticket, no-Origin sockets, localhost
 *                                          origins; ARK_CONTROL_DEV_ENGINE=accept passes session checks and refuses every
 *                                          act not_now (no outcome is ever made up); ARK_CONTROL_IDLE_MS
 */

import {townIndoors} from "@/ark-control/indoors-town";
import {townTanks} from "@/ark-control/water-tanks-town";
import {existsSync, readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {join, resolve} from "node:path";
import {Gate} from "./ws";
import {HttpEngine} from "./engine-client";
import {PgStore, pgQuery, storeSilence, STORE_GIVE_UP_MS} from "./store-pg";
import {EgressMeter} from "./meter";
import {CapAlert, capAlertConfig} from "./cap-alert";
import {readConfig} from "./config";
import {ControlApp} from "./app";
import {Room, type AutopilotClaim, type EndReason, type Store} from "@/ark-control/room";
import type {OrderClaimTarget} from "@/ark-control/order-plans";
import type {AnimalFacts} from "@/ark-control/rules";
import {MemoryStore} from "@/ark-control/memory-store";
import {noEngine, type EngineClient} from "@/ark-control/engine";
import {Atlas, type Terrain} from "@/ark-control/terrain";
import {configureIsland, type IslandId} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {sessionRanges, type CanopyRangeSource} from "@/ark-control/canopy-live";
import canopyGraphV2 from "@/ark-scene/positions/canopy-graph.json";
import canopyGraphV3 from "@/ark-scene/positions/canopy-graph-v3.json";
import canopyWays from "@/ark-scene/positions/canopy-ways.json";
import {forestAt} from "@/ark-control/forest-live";
import {arkDayAt, weatherAt} from "@/lib/ark-clock";
import {OrderRecorder, type ReplayEnv} from "@/ark-control/order-recorder";
import forestStands from "@/ark-scene/positions/forest-stands.json";
import type {StandTable} from "@/ark-scene/positions/forestry";
import {buildTownSpots, townFreePlace, townKeptPlace} from "@/ark-control/kept-place";
import {decodeAtlas, homeOf as atlasHomeOf, sheetOf} from "@/ark-scene/positions/positions";
import positionsAtlasV2 from "@/ark-scene/positions/atlas.json";
import positionsAtlasV3 from "@/ark-scene/positions/atlas-v3.json";

declare const __ARK_CONTROL_STAMP__: string | undefined;

const log = (line: string) => process.stdout.write(`${new Date().toISOString()} ${line}\n`);
const fail = (line: string): never => {
    log(`refusing to start: ${line}`);
    process.exit(1);
};

const read = readConfig(process.env, process.cwd());
if (!read.ok) fail(read.error);
const config = read.ok ? read.config : (null as never);
const STAMP = config.stamp || (typeof __ARK_CONTROL_STAMP__ === "string" ? __ARK_CONTROL_STAMP__ : "dev");
for (const warning of config.warnings) log(`warning: ${warning}`);

let ticketKey = config.ticketKey ?? "";
if (!ticketKey) {
    ticketKey = randomBytes(32).toString("base64");
    log("development: a fresh ticket key for this run (never printed)");
}

// MARK: The store (the ark_live role through the pooler; the memory store only in development)

let store: Store;
let memory: MemoryStore | null = null;
let pg: PgStore | null = null;
let closeStore: () => Promise<void> = async () => undefined;
if (config.database) {
    const caFile = config.database.caFile;
    if (caFile && !existsSync(caFile)) fail("ARK_CONTROL_DATABASE_CA names no file");
    const ca = caFile ? readFileSync(caFile, "utf8") : undefined;
    if (config.database.tls && !ca) log("development: store TLS without verifying the pooler's certificate (no ARK_CONTROL_DATABASE_CA)");
    const client = pgQuery({url: config.database.url, ca, tls: config.database.tls, max: config.database.pool, log});
    pg = new PgStore(client.query, log);
    store = pg;
    closeStore = client.close;
} else {
    memory = new MemoryStore(Date.now);
    store = memory;
    log("development: an in-memory store");
}

// MARK: engine-live

let engine: EngineClient = noEngine;
let http: HttpEngine | null = null;
if (config.engine) {
    try {
        http = new HttpEngine({url: config.engine.url, keyBase64: config.engine.key, keyId: config.engine.keyId ?? undefined, log});
    } catch (error) {
        fail(`engine-live: ${(error as Error).message}`);
    }
    engine = http as HttpEngine;
} else if (config.devEngine === "accept") {
    log("development: session checks pass for the memory store's animals; every act is refused not_now (no outcome is made up)");
    // (The check answers the animal's facts, as engine-live must (decision 548), from the memory store's own animal.)
    engine = {
        ...noEngine,
        sessionCheck: async (r) => {
            const a = memory?.animals.get(r.animalId);
            if (!a) return {ok: false, code: "not_now"};
            return {ok: true, until: 0, move: abilitiesOf(a.slug).move, slug: a.slug, zone: a.zone, area: a.area, enclosure: a.enclosure, hunter: null, court: false, moves: []};
        }
    };
} else {
    log("development: no engine-live (every start is refused not_now)");
}

// MARK: The byte meter (decisions 531, 532)

const meter = new EgressMeter({capUsd: config.capUsd, usdPerGib: config.usdPerGib, file: config.meterFile, log});
if (meter.loadError && !config.dev) fail(`the byte meter's kept count is unreadable (${meter.loadError}); fix or move the file, never zero it`);
if (config.meterFile && !config.dev && !meter.canKeep()) fail(`the byte meter cannot keep its count in ${config.meterFile} (mount a writable directory)`);
const alertSettings = capAlertConfig(process.env);
if (alertSettings.problem) log(alertSettings.problem);
else if (!alertSettings.config) log("cap alert: off (no ARK_CONTROL_ALERT_* settings)");
const capAlert = alertSettings.config ? new CapAlert({config: alertSettings.config, file: config.meterFile ? `${config.meterFile}.alert.json` : null, log}) : null;

// MARK: Rooms

function loadTerrain(island: IslandId): Terrain {
    // (WORLD-LAYOUT: with ARK_WORLD=v3, and ARK_TOWN_LAYOUT=v3 for the town's modules, the v3 atlases baked beside
    // today's: `node scripts/ark-control-bake-atlas.mjs --world v3` writes atlas-<island>-v3.bin.)
    const file = join(resolve(config.atlasDir), `atlas-${island}${process.env.ARK_WORLD === "v3" ? "-v3" : ""}.bin`);
    if (!existsSync(file)) return fail(`no atlas for ${island} (${file}); bake it with lane PC-LIVE-TERRAIN's script`);
    const atlas = Atlas.fromBytes(new Uint8Array(readFileSync(file)));
    if (atlas.island !== island) return fail(`${file} is the ${atlas.island} island's atlas`);
    configureIsland(island, {half: atlas.half});
    // (PC-FEEL: the town's rooms indoors, from its plan, as the page's terrain has them: `indoors-town.ts`.)
    if (island === "town") atlas.indoors = townIndoors();
    // (PC-FEEL: the town's tanks' water, for the atlas's open set, as the page's terrain has them: `water-tanks-town.ts`.)
    if (island === "town") atlas.tanks = townTanks(atlas.open);
    log(`atlas ${island}: ${atlas.n} × ${atlas.n} cells, version ${atlas.version.slice(0, 60)}`);
    return atlas;
}

// MARK: Health probes (engine-live's /health and its RELEASE, for the behaviour put; the store's round trip), every 30 s

let engineOk = !http;
let storeOk = !pg;
const silentTooLong = storeSilence();
let engineRelease: string | null = null;
async function probe(): Promise<void> {
    if (http) {
        const h = await http.health();
        engineOk = h.ok;
        if (h.release) engineRelease = h.release;
    }
    if (pg) {
        storeOk = await pg.ping();
        // (New connections did not bring it back either, `store-pg.ts`. No session lives past 30 s without the store.)
        if (silentTooLong(storeOk, Date.now())) {
            log(`the store has not answered for ${STORE_GIVE_UP_MS / 60_000} minutes: ending with code 1, for Docker to start this server again`);
            meter.save();
            process.exit(1);
        }
    }
}

// MARK: Canopy ranges (PC-FEEL item 6: the wild island's tree crossings, `canopy-live.ts`; the same graph as the page's world)

const canopySource: CanopyRangeSource = {world: ((process.env.ARK_WORLD === "v3" ? canopyGraphV3 : canopyGraphV2) as unknown as {worlds: Record<string, CanopyRangeSource["world"]>}).worlds[process.env.ARK_WORLD === "v3" ? "v3" : "v2"], ways: canopyWays as unknown as CanopyRangeSource["ways"]};
const canopyRanges = sessionRanges(canopySource, process.env.ARK_CANOPY_RANGE !== "0");
log(canopyRanges ? `canopy ranges on (${process.env.ARK_WORLD === "v3" ? "v3" : "v2"} graph)` : "canopy ranges off (ARK_CANOPY_RANGE=0)");

// MARK: Forestry (lane SURFACES: the wild island's felled trees, stumps, logs and saplings, as the page draws them, `forest.ts`)

const forestFrom = Number(process.env.ARK_FORESTRY_FROM_DAY ?? "");
const voyageStart = Date.parse(process.env.ARK_VOYAGE_START ?? "");
const forestOn = process.env.ARK_FORESTRY_FROM_DAY !== undefined && Number.isFinite(forestFrom) && Number.isFinite(voyageStart);
log(forestOn ? `forestry on from Ark day ${forestFrom}` : "forestry off (set ARK_FORESTRY_FROM_DAY and ARK_VOYAGE_START as voyage_config has them)");

// Lane SURFACES (control-ok `energy`): each kind's activity as the engine reads it when none is stored, the positions
// atlas sheet's (`awake.ts` activityOf), from the world's own atlas (its kind's wild sheet on the town: the atlas has the wild's).
const positionsAtlas = decodeAtlas(process.env.ARK_WORLD === "v3" ? positionsAtlasV3 : positionsAtlasV2);
const activityOn = (island: IslandId) => (slug: string): string | null => (sheetOf(positionsAtlas, slug, island) ?? sheetOf(positionsAtlas, slug, "wild"))?.activity || null;

// Animal Bond live autopilot (lane bond-live; CONTRACT amendment bond-live 02:30): off unless ARK_CONTROL_AUTOPILOT=1, and then
// still nothing until the app switch ark_intent_autopilot is on (the claim answers nothing while it is off). Launches pause
// past 80 % of the month's egress cap, so watchers of human play keep the last 20 %.
const autopilot = process.env.ARK_CONTROL_AUTOPILOT === "1";
const autopilotCancels = new Map<string, (reason: EndReason) => Promise<void>>();
const autopilotOpen = () => meter.bytes() < meter.capBytes() * 0.8;
const autopilotHome = (island: IslandId) => (claim: Pick<AutopilotClaim, "slot" | "slotRank" | "speciesProfileId">, facts: AnimalFacts): {x: number; z: number} | null => {
    if (claim.slot === null) return null;
    const home = atlasHomeOf(positionsAtlas, {island, zone: facts.zone, slug: facts.slug, speciesId: claim.speciesProfileId ?? "", slot: claim.slot, rank: claim.slotRank ?? 0});
    return home ? {x: home.x, z: home.z} : null;
};
log(autopilot ? "autopilot on (still gated by ark_intent_autopilot)" : "autopilot off (ARK_CONTROL_AUTOPILOT)");
// (lane ORDER-DISTANCE) Where the animal a claimed order is aimed at lives, for ANY target (an NPC too): its atlas home from the claim's
// `target` (slot, rank, zone, kind), the same positions module the engine measured the distance on; a live target's own pose wins (room.ts).
const orderTargetAt = (island: IslandId) => (t: OrderClaimTarget): {x: number; z: number} | null => {
    if (t.slot === null || !t.zone || !t.slug) return null;
    const home = atlasHomeOf(positionsAtlas, {island, zone: t.zone, slug: t.slug, speciesId: t.speciesProfileId ?? "", slot: t.slot, rank: t.slotRank ?? 0});
    return home ? {x: home.x, z: home.z} : null;
};
// Orders (lane orders-scene): off unless ARK_CONTROL_ORDERS=1, and then still nothing until the app switch ark_orders is on (the
// claim answers nothing while it is off, and only for the users ark_orders_allowed lets in). Shares the autopilot's egress gate,
// atlas home and cancels.
const orders = process.env.ARK_CONTROL_ORDERS === "1";
// (How often a room asks for judged orders, ms: default 5000; 1000 brings the start under 10 s. Never under 500.)
const orderPollMs = Number(process.env.ARK_CONTROL_ORDER_POLL_MS) >= 500 ? Number(process.env.ARK_CONTROL_ORDER_POLL_MS) : undefined;
log(orders ? "orders on (still gated by ark_orders)" : "orders off (ARK_CONTROL_ORDERS)");
// Live gatherings (lane GATHER-LIVE): off unless ARK_CONTROL_GATHERINGS=1, and then nothing to act until a person starts one
// (the chat function makes them only while the app switch ark_gatherings_live lets that person). Shares the egress gate and atlas home.
const gatherings = process.env.ARK_CONTROL_GATHERINGS === "1";
log(gatherings ? "gatherings on (still gated by ark_gatherings_live)" : "gatherings off (ARK_CONTROL_GATHERINGS)");

// Order replays (lane R1): off unless ARK_CONTROL_ORDER_REPLAYS=1 with orders on and a database (the result goes through the
// ark_live role), and then still nothing written until the app switch ark_order_replays is on. The recorder only observes the room.
const replays = orders && process.env.ARK_CONTROL_ORDER_REPLAYS === "1" && pg !== null;
const r2 = (v: number) => Math.round(v * 100) / 100;
const replayEnv = Number.isFinite(voyageStart)
    ? (ms: number): ReplayEnv => {
          const w = weatherAt(ms, {voyageStartMs: voyageStart, offsetHours: 0});
          return {ark_day: Math.round(arkDayAt(ms, voyageStart) * 1000) / 1000, weather: {kind: w.kind, cloud: r2(w.cloud), rain: r2(w.rain), wind: r2(w.wind), fog: r2(w.fog), storm: r2(w.storm)}};
      }
    : undefined;
log(replays ? `order replays on (still gated by ark_order_replays)${replayEnv ? "" : "; no ARK_VOYAGE_START: no weather in the files"}` : "order replays off (ARK_CONTROL_ORDER_REPLAYS)");

const epochBase = Date.now();
const userSessions = new Map<string, {island: IslandId; sessionId: string}>();
const rooms = new Map<IslandId, Room>();
for (const island of config.islands) {
    const terrain = loadTerrain(island);
    const forestry = island === "wild" && forestOn ? forestAt(forestStands as unknown as StandTable, forestFrom, (ms) => arkDayAt(ms, voyageStart), (x, z) => terrain.height(x, z)) : null;
    rooms.set(island, new Room({island, terrain, ticketKey, store, engine, now: Date.now, epochBase, userSessions, arkDay: (ms) => arkDayAt(ms, voyageStart), watcherHz: config.watcherHz, release: () => engineRelease, log, canopyRange: island === "wild" ? canopyRanges : null, forestry, activityOf: activityOn(island), ...(autopilot ? {autopilot, autopilotOpen, autopilotHome: autopilotHome(island), autopilotCancels} : {}), ...(orders ? {orders, autopilotOpen, autopilotHome: autopilotHome(island), autopilotCancels, orderTargetAt: orderTargetAt(island), keptPlace: townKeptPlace, freePlace: townFreePlace, ...(orderPollMs ? {orderPollMs} : {})} : {}), ...(gatherings ? {gatherings, autopilotOpen, autopilotHome: autopilotHome(island), autopilotCancels} : {}), ...(replays && pg ? {orderRecorder: new OrderRecorder({island, sink: pg, envAt: replayEnv, terrain, log})} : {})}));
}

// Before the port opens: the first order for a kept animal finds the town built.
if (orders && rooms.has("town")) {
    const from = performance.now();
    const spots = buildTownSpots();
    log(`town built for kept orders: ${spots} spots in ${Math.round(performance.now() - from)} ms`);
}

const app = new ControlApp({
    rooms,
    gate: new Gate({origins: config.origins, allowNoOrigin: config.allowNoOrigin, maxSockets: config.maxSockets, perAddress: config.perAddress}),
    meter,
    capAlert,
    trustRealIp: config.trustRealIp,
    statsToken: config.statsToken,
    stamp: STAMP,
    idleMs: config.idleMs,
    dev: memory ? {memory, ticketKey} : null,
    health: () => ({engine: engineOk, store: storeOk}),
    extraStats: () => ({engine: http ? {...http.counters, ok: engineOk} : {dev: true}, store: pg ? {...pg.counters, ok: storeOk} : {memory: true}}),
    log
});

const probeTimer = setInterval(() => void probe(), 30_000);

async function stop(signal: string): Promise<void> {
    log(`${signal}: ending every session`);
    const hard = setTimeout(() => {
        log("stop: not done in 20 s, exiting");
        process.exit(1);
    }, 20_000);
    clearInterval(probeTimer);
    await app.stop();
    await closeStore().catch(() => undefined);
    clearTimeout(hard);
    log("stopped");
    process.exit(0);
}
process.on("SIGTERM", () => void stop("SIGTERM"));
process.on("SIGINT", () => void stop("SIGINT"));

app.listen(config.port, config.host).then(
    (address) => {
        log(`ark-control ${STAMP} on ${address.address}:${address.port}: rooms ${config.islands.join(", ")}${config.dev ? " (development)" : ""}; meter ${meter.state().gib} GiB of ${config.capUsd} USD this month`);
        void probe();
        app.start();
    },
    (error: Error) => fail(`cannot listen on ${config.host}:${config.port}: ${error.message}`)
);
