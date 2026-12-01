/**
 * Load test for `ark-control` (lane PC-LIVE-SERVER; read-hosting.md §8): bots that control animals with the page's own
 * mover (so every pose is one a real client would send) and watchers that only receive, against a development server
 * (`ARK_CONTROL_DEV=1`: the memory store and `/dev/ticket`; `ARK_CONTROL_DEV_ENGINE=accept`: session checks pass, and no
 * act is sent, so no outcome is made up). Every socket says hello with protocol 2 first and sends the site's Origin, as
 * the page does. It samples the server's `/stats` (behind its token) every second and reports what the server spent
 * (CPU, RSS, tick lateness) and sent (bytes per second, per watcher and per controller, with the wire's framing).
 *
 *   node ark-control/build.mjs && ARK_CONTROL_DEV=1 ARK_CONTROL_DEV_ENGINE=accept ARK_CONTROL_ISLANDS=wild \
 *     ARK_CONTROL_STATS_TOKEN=t node ark-control/dist/server.mjs &
 *   npx tsx ark-control/bots.mts --controllers 10 --watchers 40 --seconds 60 --token t [--url ws://127.0.0.1:8787]
 *     [--tier high] [--origin https://animaldex.app] [--atlas ark-control/atlas] [--bake] [--out run.json] [--ramp 25]
 *     [--loss 0.2] [--jitter 80] [--smooth 20] [--seed 1] [--push] [--float] [--species red-fox:woodland,...] [--corrections log.jsonl]
 *
 * `--seed` fixes every bot's walk (a controller's choices come from its seed and its own step count, never the wall
 * clock), so two runs with the same seed steer the same way. `--push` (lane PC-EDGES) drives every controller INTO the
 * edges round its start, on purpose: the nearest shores, walls, solids, cliffs and steep banks, one after another,
 * leaning on each for a few seconds at a slant (so it slides along it), as a player who keeps steering into a shore
 * does. `--species` picks the kinds (`slug:zone`, comma separated; default the eight below). `--corrections` writes one
 * line per correction (what was sent, what the server kept) for the agreement work.
 *
 * `--loss` drops that share of each watcher's snapshots and `--jitter` delays each by up to that many ms (a lossy phone
 * link: over TCP, loss shows as late, bunched frames). The first `--smooth` watchers draw every animal they are sent as a
 * page does (`SmoothTrack`: `INTERP_DELAY_MS` behind, extrapolating at most `EXTRAPOLATE_MS`, any jump eased) at 60 fps,
 * and the report gives the largest move between two drawn frames against the animal's own speed: a jump on screen.
 *
 * `--bake` writes `atlas-wild.bin` (today's island, from the scene's sampler) into `--atlas` when it is missing, for a
 * development server; production atlases come from lane PC-LIVE-TERRAIN's bake.
 */

import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {abilitiesOf} from "@/ark-control/species";
import {Atlas, CELL, type Terrain} from "@/ark-control/terrain";
import {ISLANDS} from "@/ark-control/islands";
import {NO_INPUT, startMover, stepMover, type MoverState} from "@/ark-control/movement";
import {decodeBinary, encodePing, encodePose, PROTOCOL_VERSION, type StartPose, type TextToClient} from "@/ark-control/protocol";
import {interpDelayMs, SmoothTrack} from "@/ark-control/interp";
import {signals, type Signals} from "@/ark-control/meters";
import {worldSampler} from "@/ark-scene/world-sampler";
import {defaultHomePlots} from "@/ark-scene/props/home-layout";
import {ZONE_SITES} from "@/ark-scene/world";
import type {ArkZone} from "@/ark-scene/types";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i++) {
    const key = process.argv[i].replace(/^--/, "");
    const next = process.argv[i + 1];
    if (next === undefined || next.startsWith("--")) args.set(key, "1");
    else {
        args.set(key, next);
        i++;
    }
}
const URL_BASE = (args.get("url") ?? "ws://127.0.0.1:8787").replace(/\/+$/, "");
const HTTP_BASE = URL_BASE.replace(/^ws/, "http");
const CONTROLLERS = Number(args.get("controllers") ?? 10);
const WATCHERS = Number(args.get("watchers") ?? 10);
const SECONDS = Number(args.get("seconds") ?? 30);
const TIER = args.get("tier") ?? "high";
const ORIGIN = args.get("origin") ?? "https://animaldex.app";
const TOKEN = args.get("token") ?? process.env.ARK_CONTROL_STATS_TOKEN ?? "";
const ATLAS_DIR = args.get("atlas") ?? join(process.cwd(), "ark-control", "atlas");
const OUT = args.get("out") ?? "";
/** Sockets opened a second while ramping up (a real crowd arrives over time, not in one millisecond). */
const RAMP = Number(args.get("ramp") ?? 25);
const LOSS = Number(args.get("loss") ?? 0);
const JITTER_MS = Number(args.get("jitter") ?? 0);
const SMOOTH = Number(args.get("smooth") ?? 0);
/**
 * `--tickets <json file>`: a production-mode server (no /dev/ticket): controller i redeems the i-th ticket, minted by the
 * database's own `voyage_control_ticket_v1` for that animal's owner: [{ticket, animalId, slug, zone}] (lane PC-HOSTING).
 */
const SEED = Number(args.get("seed") ?? 1);
const PUSH = args.has("push");
/**
 * `--float`: the mover keeps floats, off the wire's grid (`MoveContext.wire: false`, as before lane PC-EDGES): a page
 * whose mover still disagrees with the server at edges, to show that an edge is never a session's end.
 */
const FLOAT = args.has("float");
const CORRECTIONS_LOG = args.get("corrections") ?? "";
const correctionLines: string[] = [];
const TICKETS = args.get("tickets") ? (JSON.parse(readFileSync(args.get("tickets") as string, "utf8")) as Array<{ticket: string; animalId: string; slug: string; zone: ArkZone}>) : null;
/** Each controller's last pose sent before its release (the rest its session's end should keep), by animal id. */
const lastSent: Record<string, {x: number; z: number; y: number; yaw: number; mode: string; sinceCorrectionMs?: number}> = {};
/** When each controller was last corrected (a pose sent inside the server's resync window after it is dropped, not kept). */
const lastCorrection: Record<string, number> = {};
const ISLAND = "wild" as const;
const OVERHEAD = 66;

const ALL_SPECIES: Array<{slug: string; zone: ArkZone}> = [
    {slug: "red-fox", zone: "woodland"},
    {slug: "roe-deer", zone: "woodland"},
    {slug: "cheetah", zone: "grassland"},
    {slug: "golden-eagle", zone: "mountains"},
    {slug: "mallard", zone: "river_lake"},
    {slug: "european-otter", zone: "river_lake"},
    {slug: "dromedary-camel", zone: "desert"},
    {slug: "lar-gibbon", zone: "rainforest"}
];
const SPECIES: Array<{slug: string; zone: ArkZone}> = args.get("species")
    ? (args.get("species") as string).split(",").map((s) => {
          const [slug, zone] = s.split(":");
          return {slug, zone: (zone ?? ALL_SPECIES.find((k) => k.slug === slug)?.zone ?? "grassland") as ArkZone};
      })
    : ALL_SPECIES;

/** A small seeded generator (mulberry32): each controller's own. */
function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * The edges round a start (`--push`): cells within `r` m where a walker is stopped or changes how it moves: blocked
 * cells (walls, buildings, trunks), steep ground, water (the shore), and the cells the island's solids stand in; nearest
 * first, at most one a 3 m square so they spread round it.
 */
function edgesNear(x0: number, z0: number, r: number): Array<{x: number; z: number; kind: string}> {
    const out: Array<{x: number; z: number; kind: string; d: number}> = [];
    const seen = new Set<string>();
    for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
            const x = x0 + dx;
            const z = z0 + dz;
            const c = terrain.cell(x, z);
            if (!c) continue;
            const kind = c.flags & CELL.BLOCKED ? "wall" : c.depth > 0.05 ? "shore" : c.slope > 0.9 ? "steep" : terrain.solids?.touching(x, z, c.height, {radius: 0.3, height: 1}).length ? "solid" : null;
            if (!kind) continue;
            const key = `${Math.floor(x / 3)},${Math.floor(z / 3)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({x, z, kind, d: Math.hypot(dx, dz)});
        }
    }
    return out.sort((p, q) => p.d - q.d).slice(0, 24);
}

function loadTerrain(): Atlas {
    const file = join(ATLAS_DIR, `atlas-${ISLAND}.bin`);
    if (!existsSync(file)) {
        if (!args.has("bake")) throw new Error(`no atlas at ${file} (pass --bake to write today's island there)`);
        const t0 = Date.now();
        const atlas = Atlas.bake(ISLAND, ISLANDS[ISLAND].half, worldSampler(), {plots: defaultHomePlots()});
        mkdirSync(ATLAS_DIR, {recursive: true});
        writeFileSync(file, atlas.toBytes());
        console.error(`baked ${file} in ${Date.now() - t0} ms`);
        return atlas;
    }
    return Atlas.fromBytes(new Uint8Array(readFileSync(file)));
}

const terrain: Terrain = loadTerrain();

type Counter = {bytes: number; messages: number; snapshots: number; corrections: number; entities: number; started: number; denied: Record<string, number>; closes: Record<string, number>};
const counter = (): Counter => ({bytes: 0, messages: 0, snapshots: 0, corrections: 0, entities: 0, started: 0, denied: {}, closes: {}});

function uuid(prefix: number, i: number): string {
    return `00000000-0000-4000-${String(8000 + prefix).padStart(4, "0")}-${String(i).padStart(12, "0")}`;
}

function open(): WebSocket {
    // (Node's WebSocket takes headers: the Origin a browser would send, which the server's allow-list checks.)
    const ws = new WebSocket(`${URL_BASE}/v1/live?island=${ISLAND}`, {headers: {Origin: ORIGIN}} as never);
    ws.binaryType = "arraybuffer";
    return ws;
}

function hello(ws: WebSocket): void {
    ws.send(JSON.stringify({t: "hello", proto: PROTOCOL_VERSION, island: ISLAND, tier: TIER, client: "web"}));
}

function count(c: Counter, data: ArrayBuffer | string): void {
    c.bytes += (typeof data === "string" ? Buffer.byteLength(data) : data.byteLength) + OVERHEAD;
    c.messages++;
}

/** A start near its zone's site, on ground it can stand on (the room's loose start check: inside its home disc). */
function startFor(i: number, zone: ArkZone): StartPose {
    const site = ZONE_SITES[zone];
    for (let k = 0; k < 60; k++) {
        const x = site.x + ((i * 7 + k * 3) % 11) - 5;
        const z = site.z + ((i * 13 + k * 5) % 11) - 5;
        const c = terrain.cell(x, z);
        if (c && c.depth <= 0 && !(c.flags & CELL.BLOCKED) && c.flags & CELL.WALK) return {x, y: terrain.height(x, z), z, yaw: 0, mode: "ground"};
    }
    return {x: site.x, y: terrain.height(site.x, site.z), z: site.z, yaw: 0, mode: "ground"};
}

async function controller(i: number, c: Counter, stopAt: number): Promise<void> {
    const given = TICKETS ? TICKETS[i] : null;
    if (TICKETS && !given) {
        c.denied["ticket:none_left"] = (c.denied["ticket:none_left"] ?? 0) + 1;
        return;
    }
    const species = given ? {slug: given.slug, zone: given.zone} : SPECIES[i % SPECIES.length];
    const a = abilitiesOf(species.slug);
    const facts = {id: given ? given.animalId : uuid(1, i), slug: species.slug, zone: species.zone, area: null, enclosure: null};
    const start = startFor(i, species.zone);
    const user = uuid(2, i);
    const ticket: {ok: boolean; ticket?: string; reason?: string} = given
        ? {ok: true, ticket: given.ticket}
        : ((await (await fetch(`${HTTP_BASE}/dev/ticket?animal=${facts.id}&user=${user}&slug=${species.slug}&zone=${species.zone}&island=${ISLAND}`)).json()) as {ok: boolean; ticket?: string; reason?: string});
    if (!ticket.ok || !ticket.ticket) {
        c.denied[`ticket:${ticket.reason}`] = (c.denied[`ticket:${ticket.reason}`] ?? 0) + 1;
        return;
    }
    const ws = open();
    let unit = 0.01;
    let epochBase = 0;
    let state: MoverState | null = null;
    let seq = 0;
    let timer: ReturnType<typeof setInterval> | null = null;
    const ctx: {a: typeof a; facts: typeof facts; terrain: Terrain; sig: Signals | null; wire?: false} = {a, facts, terrain, sig: null, ...(FLOAT ? {wire: false as const} : {})};
    const rand = rng(SEED * 7919 + i);
    let heading = (i * 0.7 + SEED) % (Math.PI * 2);
    let tick = 0;
    const edges = PUSH ? edgesNear(Math.round(start.x) + 0.5, Math.round(start.z) + 0.5, 30) : [];
    let edge: {x: number; z: number; kind: string} | null = null;
    let slant = 0;
    const sent = new Map<number, Record<string, unknown>>();
    await new Promise<void>((resolve) => {
        ws.onopen = () => hello(ws);
        ws.onerror = () => undefined;
        ws.onclose = (event) => {
            c.closes[event.code] = (c.closes[event.code] ?? 0) + 1;
            if (timer) clearInterval(timer);
            resolve();
        };
        ws.onmessage = (event) => {
            const data = event.data as ArrayBuffer | string;
            count(c, data);
            if (typeof data === "string") {
                const m = JSON.parse(data) as TextToClient;
                if (m.t === "welcome") {
                    unit = m.unit;
                    epochBase = m.epochBase;
                    ws.send(JSON.stringify({t: "control", ticket: ticket.ticket, start}));
                    ws.send(encodePing(Date.now() - epochBase));
                } else if (m.t === "control-ok") {
                    c.started++;
                    state = startMover(m.start, ctx);
                    // (The mover steps by the time that really passed, as the page does by its frame time.)
                    let lastStep = Date.now();
                    timer = setInterval(() => {
                        if (Date.now() > stopAt || !state) {
                            if (timer) clearInterval(timer);
                            timer = null;
                            ws.send(JSON.stringify({t: "release"}));
                            if (lastSent[facts.id]) lastSent[facts.id].sinceCorrectionMs = lastCorrection[facts.id] ? Date.now() - lastCorrection[facts.id] : -1;
                            setTimeout(() => ws.close(), 300);
                            return;
                        }
                        // Its own clock: the steps it has taken (a tenth of a second each), never the wall's.
                        tick++;
                        const t = (tick / 10 + i) % 20;
                        if (PUSH) {
                            // Into the edges round it, one after another: at one for 4 s, leaning at a slant that swings
                            // slowly (so it slides along it), then the next; running every other one.
                            if (tick % 40 === 1 || !edge) {
                                edge = edges.length ? edges[Math.floor(rand() * Math.min(edges.length, 8))] : null;
                                slant = (rand() - 0.5) * 1.2;
                            }
                            heading = edge ? Math.atan2(edge.x - state.x, edge.z - state.z) + slant * Math.sin(tick / 15) : heading + (rand() - 0.5) * 0.3;
                        } else {
                            // A wandering walk: turn a little now and then, run sometimes.
                            heading += Math.sin(tick / 30 + i) * 0.04;
                        }
                        const run = PUSH ? Math.floor(tick / 40) % 2 === 1 : t > 12;
                        state = stepMover(state, {...NO_INPUT, dirX: Math.sin(heading), dirZ: Math.cos(heading), amount: 1, run, sprint: PUSH && run && tick % 120 > 100, takeoff: a.canFly && t > 5 && t < 5.1, vertical: a.canFly ? (t < 9 ? 0.5 : t > 16 ? -1 : 0) : 0, flap: t < 9}, Math.min((Date.now() - lastStep) / 1000, 0.25), ctx);
                        lastStep = Date.now();
                        seq = (seq + 1) & 0xffff;
                        ws.send(encodePose({...state, seq, t: Date.now() - epochBase, flags: 0}, unit));
                        if (CORRECTIONS_LOG) {
                            sent.set(seq, {x: state.x, y: state.y, z: state.z, yaw: state.yaw, mode: state.mode, clip: state.clip, speed: state.speed, blocked: state.blocked, edge: edge?.kind ?? null});
                            sent.delete((seq - 40) & 0xffff);
                        }
                        lastSent[facts.id] = {x: state.x, z: state.z, y: state.y, yaw: state.yaw, mode: state.mode};
                        if (seq % 100 === 0) ws.send(encodePing(Date.now() - epochBase));
                    }, 100);
                } else if (m.t === "released") {
                    // (The server ended it: a page shows its notice; `rejections` is what this lane rules out at edges.)
                    c.denied[`released:${m.reason}`] = (c.denied[`released:${m.reason}`] ?? 0) + 1;
                } else if (m.t === "control-denied") {
                    c.denied[m.reason] = (c.denied[m.reason] ?? 0) + 1;
                    ws.close();
                }
                return;
            }
            const d = decodeBinary(data, unit);
            if (d?.type === "snapshot") {
                c.snapshots++;
                c.entities += d.snapshot.entities.length;
            } else if (d?.type === "meter") {
                // (As the page does: the server's meters are the mover's signals: no run while exhausted, the stops.)
                ctx.sig = signals({stamina: d.meter.stamina, exposure: d.meter.exposure, lyingUntil: 0}, Date.now() / 1000);
            } else if (d?.type === "correction" && state) {
                c.corrections++;
                lastCorrection[facts.id] = Date.now();
                const k = d.correction;
                if (CORRECTIONS_LOG) correctionLines.push(JSON.stringify({bot: i, slug: species.slug, seq: k.seq, reason: k.reason, kept: {x: k.x, y: k.y, z: k.z, yaw: k.yaw, mode: k.mode, clip: k.clip}, sent: sent.get(k.seq) ?? null, prev: sent.get((k.seq - 1) & 0xffff) ?? null}));
                state = {...state, x: k.x, y: k.y, z: k.z, yaw: k.yaw, mode: k.mode, speed: 0};
            }
        };
    });
}

/** What the smoothing watchers saw on screen (60 fps): frames, and moves between two frames. */
type Screen = {frames: number; maxStepM: number; maxStepOverSpeed: number; jumps: number; held: number; eased: number; lateFrames: number};
const screen: Screen = {frames: 0, maxStepM: 0, maxStepOverSpeed: 0, jumps: 0, held: 0, eased: 0, lateFrames: 0};
/** A drawn move bigger than this many frames of the animal's own speed (plus 5 cm) is a jump on screen. */
const JUMP_FRAMES = 4;

/** A page's drawing of what one watcher is sent: each animal through `SmoothTrack` at 60 fps. */
type Drawer = {
    push: (tick: number, entities: Array<{idx: number; x: number; y: number; z: number; yaw: number; roll: number; speed: number; mode: never; clip: never; phase: number; flags: number}>) => void;
    /** `left`: that idx is no longer this animal (the page drops its track, keyed by animal). */
    drop: (idx: number) => void;
    /** The welcome's rate (Hz): the buffer is sized from it, as the page's is. */
    rate: (hz: number) => void;
};

function drawer(stopAt: number): Drawer {
    const tracks = new Map<number, {track: SmoothTrack; prev: {x: number; z: number; t: number} | null; prevSpeed?: number}>();
    // Server time from the snapshots' own ticks: the least-delayed one fixes the offset (as the page's clock sync would).
    let offset = -Infinity;
    let delay = interpDelayMs(TIER as never, null);
    let lastFrameAt = 0;
    const frame = setInterval(() => {
        if (Date.now() > stopAt) {
            clearInterval(frame);
            return;
        }
        if (offset === -Infinity) return;
        const t = Date.now() + offset - delay;
        if (lastFrameAt && Date.now() - lastFrameAt > 50) screen.lateFrames++;
        lastFrameAt = Date.now();
        for (const entry of Array.from(tracks.values())) {
            const before = entry.track.eased;
            const d = entry.track.draw(t);
            if (!d) continue;
            screen.frames++;
            if (d.stale) screen.held++;
            screen.eased += entry.track.eased - before;
            if (entry.prev) {
                const step = Math.hypot(d.x - entry.prev.x, d.z - entry.prev.z);
                screen.maxStepM = Math.max(screen.maxStepM, step);
                // (Against the drawn time that really passed since the last frame: a busy host's late timer is a dropped
                // frame, not a jump; at least one 60 fps frame.)
                const frameMove = (Math.max(d.speed, 0.5) * Math.max(1000 / 60, t - entry.prev.t)) / 1000;
                screen.maxStepOverSpeed = Math.max(screen.maxStepOverSpeed, step / frameMove);
                if (step > frameMove * JUMP_FRAMES + 0.05) {
                    screen.jumps++;
                    if (process.env.BOTS_JUMP_LOG && screen.jumps <= 25) console.error(`jump ${JSON.stringify({step: Math.round(step * 100) / 100, speed: d.speed, prevSpeed: entry.prevSpeed, dtMs: Math.round(t - entry.prev.t), stale: d.stale, extrapolated: d.extrapolated, eased: entry.track.eased, mode: d.mode, newestAgeMs: Math.round(t - (entry.track.track.latest()?.t ?? t)), samples: entry.track.track.size(), cause: entry.track.lastJump})}`);
                }
            }
            entry.prev = {x: d.x, z: d.z, t};
            entry.prevSpeed = d.speed;
        }
    }, 1000 / 60);
    return {drop: (idx) => tracks.delete(idx), rate: (hz) => (delay = interpDelayMs(TIER as never, hz)), push: (tick, entities) => {
        offset = Math.max(offset, tick - Date.now());
        for (const e of entities) {
            let entry = tracks.get(e.idx);
            if (!entry) tracks.set(e.idx, (entry = {track: new SmoothTrack(), prev: null}));
            entry.track.push({t: tick, x: e.x, y: e.y, z: e.z, yaw: e.yaw, roll: e.roll, speed: e.speed, mode: e.mode, clip: e.clip, phase: e.phase, flags: e.flags});
        }
    }};
}

async function watcher(i: number, c: Counter, stopAt: number): Promise<void> {
    const ws = open();
    const draw = i < SMOOTH ? drawer(stopAt) : null;
    // One queue per socket, in arrival order (TCP keeps order: a late frame holds back the ones behind it, never passes
    // them), drained by one timer: separate timers of different lengths may fire out of order.
    const queue: Array<{at: number; fn: () => void}> = [];
    let pumping: ReturnType<typeof setTimeout> | null = null;
    const pump = (): void => {
        pumping = null;
        while (queue.length && queue[0].at <= Date.now()) queue.shift()!.fn();
        if (queue.length) pumping = setTimeout(pump, Math.max(0, queue[0].at - Date.now()));
    };
    const deliver = (lateMs: number, fn: () => void): void => {
        const at = Math.max(Date.now() + lateMs, queue.length ? queue[queue.length - 1].at : 0);
        if (!queue.length && at <= Date.now()) return fn();
        queue.push({at, fn});
        if (!pumping) pumping = setTimeout(pump, Math.max(0, queue[0].at - Date.now()));
    };
    // Watchers look where the bots play, as the page's camera would: each at one of the zones' sites.
    const site = ZONE_SITES[SPECIES[i % SPECIES.length].zone];
    let epochBase = 0;
    await new Promise<void>((resolve) => {
        const timer = setInterval(() => {
            if (Date.now() > stopAt) ws.close();
            else if (epochBase && ws.readyState === 1 && (Date.now() / 1000 + i) % 10 < 0.21) ws.send(encodePing(Date.now() - epochBase));
        }, 200);
        ws.onopen = () => hello(ws);
        ws.onerror = () => undefined;
        ws.onclose = (event) => {
            c.closes[event.code] = (c.closes[event.code] ?? 0) + 1;
            clearInterval(timer);
            resolve();
        };
        ws.onmessage = (event) => {
            const data = event.data as ArrayBuffer | string;
            count(c, data);
            if (typeof data === "string") {
                const m = JSON.parse(data) as TextToClient;
                if (m.t === "left" && draw) {
                    // (In order with the frames before it, as on the one socket: never ahead of a delayed snapshot.)
                    const idx = m.idx;
                    deliver(0, () => draw.drop(idx));
                }
                if (m.t === "welcome") {
                    c.started++;
                    epochBase = m.epochBase;
                    draw?.rate(m.rate);
                    ws.send(JSON.stringify({t: "view", x: site.x, z: site.z, r: 200}));
                }
                return;
            }
            const d = decodeBinary(data, 0.01);
            if (d?.type === "snapshot") {
                c.snapshots++;
                c.entities += d.snapshot.entities.length;
                if (!draw || Math.random() < LOSS) return;
                const snap = d.snapshot;
                deliver(JITTER_MS > 0 ? Math.random() * JITTER_MS : 0, () => draw.push(snap.tick, snap.entities as never));
            }
        };
    });
}

type RoomStats = {bytesOut: number; corrections: number; accepted: number; posesIn: number; tickMs: number; ticks: number; controllers: number; watchers: number; controllerBytesOut: number; watcherBytesOut: number; corrections_by_reason?: Record<string, number>; ends?: Record<string, number>};
type Stats = {
    at: number;
    cpu_user_ms: number;
    cpu_system_ms: number;
    rss_mb: number;
    heap_used_mb: number;
    sockets: number;
    rooms: Record<string, RoomStats>;
    tick: {count: number; late_ms: {mean: number; p95: number; max: number}; late_1s: {mean: number; max: number}};
    meter: {bytes: number};
};

async function serverStats(): Promise<Stats> {
    const res = await fetch(`${HTTP_BASE}/stats`, {headers: {authorization: `Bearer ${TOKEN}`}});
    if (res.status !== 200) throw new Error(`/stats answered ${res.status} (pass --token)`);
    return (await res.json()) as Stats;
}

type Sample = {t: number; cpu: number; rss: number; heap: number; sockets: number; controllers: number; watchers: number; bytesPerS: number; lateMean: number; lateMax: number; tickMs: number};

const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const pct = (values: number[], p: number) => {
    if (!values.length) return 0;
    const s = values.slice().sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

async function main(): Promise<void> {
    const idle = await serverStats();
    const t0 = Date.now();
    const total = CONTROLLERS + WATCHERS;
    const rampMs = (total / RAMP) * 1000;
    const warm = rampMs + 5000;
    const stopAt = t0 + warm + SECONDS * 1000;
    const control = counter();
    const watch = counter();
    const jobs: Array<Promise<void>> = [];
    // Controllers and watchers interleaved over the ramp.
    let k = 0;
    for (let i = 0; i < Math.max(CONTROLLERS, WATCHERS); i++) {
        if (i < CONTROLLERS) {
            const at = (k++ / RAMP) * 1000;
            jobs.push(new Promise((r) => setTimeout(r, at)).then(() => controller(i, control, stopAt)).catch((e: Error) => console.error(e.message)));
        }
        if (i < WATCHERS) {
            const at = (k++ / RAMP) * 1000;
            jobs.push(new Promise((r) => setTimeout(r, at)).then(() => watcher(i, watch, stopAt)));
        }
    }
    // Sample the server every second; the report is over the steady part (everyone in and moving).
    const samples: Sample[] = [];
    let prev = idle;
    const sampleTimer = setInterval(() => {
        void serverStats().then((s) => {
            const dt = (s.at - prev.at) / 1000;
            if (dt <= 0) return;
            const room = s.rooms[ISLAND];
            const prevRoom = prev.rooms[ISLAND];
            samples.push({
                t: round((s.at - t0) / 1000, 2),
                cpu: round((s.cpu_user_ms + s.cpu_system_ms - prev.cpu_user_ms - prev.cpu_system_ms) / 1000 / dt, 3),
                rss: s.rss_mb,
                heap: s.heap_used_mb,
                sockets: s.sockets,
                controllers: room.controllers,
                watchers: room.watchers,
                bytesPerS: Math.round((s.meter.bytes - prev.meter.bytes) / dt),
                lateMean: s.tick.late_1s.mean,
                lateMax: s.tick.late_1s.max,
                tickMs: round((room.tickMs - prevRoom.tickMs) / Math.max(room.ticks - prevRoom.ticks, 1), 3)
            });
            prev = s;
        }, () => undefined);
    }, 1000);
    await new Promise((r) => setTimeout(r, warm));
    const mid0 = await serverStats();
    await new Promise((r) => setTimeout(r, SECONDS * 1000 - 300));
    const mid1 = await serverStats();
    clearInterval(sampleTimer);
    await Promise.all(jobs);
    const wall = (mid1.at - mid0.at) / 1000;
    const r0 = mid0.rooms[ISLAND];
    const r1 = mid1.rooms[ISLAND];
    const steady = samples.filter((s) => s.t * 1000 >= warm && s.t * 1000 <= warm + SECONDS * 1000);
    const bytesPerS = (mid1.meter.bytes - mid0.meter.bytes) / wall;
    const watchers = Math.max(r1.watchers, 1);
    const controllers = Math.max(r1.controllers, 1);
    const report = {
        sockets: total,
        controllers: CONTROLLERS,
        watchers: WATCHERS,
        tier: TIER,
        seconds: Math.round(wall),
        started: {controllers: control.started, watchers: watch.started},
        denied: {...control.denied, ...watch.denied},
        closes: {controllers: control.closes, watchers: watch.closes},
        server_cpu_cores_mean: round((mid1.cpu_user_ms + mid1.cpu_system_ms - mid0.cpu_user_ms - mid0.cpu_system_ms) / 1000 / wall, 3),
        server_cpu_cores_p95: pct(steady.map((s) => s.cpu), 0.95),
        server_rss_mb_max: Math.max(mid1.rss_mb, ...steady.map((s) => s.rss)),
        server_rss_mb_idle: idle.rss_mb,
        tick_work_ms_mean: round((r1.tickMs - r0.tickMs) / Math.max(r1.ticks - r0.ticks, 1), 3),
        tick_late_ms: {mean: round(steady.reduce((sum, s) => sum + s.lateMean, 0) / Math.max(steady.length, 1)), p95_of_1s_max: pct(steady.map((s) => s.lateMax), 0.95), max: Math.max(0, ...steady.map((s) => s.lateMax)), window: mid1.tick.late_ms},
        egress_bytes_per_s: Math.round(bytesPerS),
        egress_per_watcher_bytes_per_s: Math.round((r1.watcherBytesOut - r0.watcherBytesOut) / wall / watchers),
        egress_per_controller_bytes_per_s: Math.round((r1.controllerBytesOut - r0.controllerBytesOut) / wall / controllers),
        usd_per_month_if_sustained: round((bytesPerS * 30 * 86400 / 1024 ** 3) * 0.19, 2),
        received_per_watcher_bytes_per_s: Math.round(watch.bytes / ((stopAt - t0) / 1000) / Math.max(WATCHERS, 1)),
        received_per_controller_bytes_per_s: Math.round(control.bytes / ((stopAt - t0) / 1000) / Math.max(CONTROLLERS, 1)),
        watcher_snapshots_per_s: round(watch.snapshots / ((stopAt - t0) / 1000) / Math.max(WATCHERS, 1)),
        mean_entities_per_watcher_snapshot: round(watch.entities / Math.max(watch.snapshots, 1)),
        poses_in: r1.posesIn - r0.posesIn,
        poses_accepted: r1.accepted - r0.accepted,
        seed: SEED,
        push: PUSH,
        float: FLOAT,
        species: SPECIES.map((k) => k.slug),
        // (Sessions the server ended, by why: 'rejections' is the one this lane rules out at edges.)
        session_ends: r1.ends ?? {},
        corrections: r1.corrections - r0.corrections,
        // (Over the whole run, the ramp included: reason:species:mode change.)
        corrections_by_reason: r1.corrections_by_reason ?? {},
        // (What the first --smooth watchers drew at 60 fps, after --loss and --jitter.)
        screen: SMOOTH ? {watchers: Math.min(SMOOTH, WATCHERS), loss: LOSS, jitter_ms: JITTER_MS, frames: screen.frames, held_frames: screen.held, eased_jumps: screen.eased, max_frame_step_m: round(screen.maxStepM, 3), max_step_over_own_speed: round(screen.maxStepOverSpeed, 2), jumps_on_screen: screen.jumps, frame_timer_late_over_50ms: screen.lateFrames} : null
    };
    console.log(JSON.stringify(report, null, 2));
    if (CORRECTIONS_LOG) writeFileSync(CORRECTIONS_LOG, correctionLines.join("\n") + (correctionLines.length ? "\n" : ""));
    if (OUT) writeFileSync(OUT, JSON.stringify({report, samples, warmS: warm / 1000, lastSent}, null, 1));
}

main().then(
    () => process.exit(0),
    (error: Error) => {
        console.error(error);
        process.exit(1);
    }
);
