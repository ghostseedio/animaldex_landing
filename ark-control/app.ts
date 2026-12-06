/**
 * The HTTP side of `ark-control`: the door every socket comes through, the 10 Hz tick of every room, the sweep that
 * drops silent sockets, and the three HTTP routes (contract §5):
 *
 * - `GET /health`: public through nginx (`/live/health`); the build stamp and whether a start can succeed now. No
 *   counts, no ids.
 * - `GET /stats`: only with `Authorization: Bearer <ARK_CONTROL_STATS_TOKEN>` (else 404): CPU, memory, sockets, the
 *   rooms' counters, the tick's lateness, the byte meter. Never a user id, a pose or a ticket.
 * - `GET /v1/steered`: only with the stats token (else 404), not routed by nginx: every room's steered animals' poses for the
 *   Roblox feed (`feed.mts`, ROBLOX-SYNC). Animal ids and poses only.
 * - `GET /dev/ticket?user=&animal=` (and `slug`, `zone`, `island`, `area`, `enclosure`): development only (the memory store mints a ticket).
 *
 * The upgrade (`/v1/live?island=wild|town`): a URL that carries a ticket is refused 400 (the ticket comes in the control
 * frame, never in a URL); a foreign Origin 403; with the real IP trusted, one without nginx's `X-Real-IP` 400 (it did not
 * come through nginx, so its address is unknown); past the socket cap, or one address's, the socket is opened and closed
 * 4003. Past the month's byte cap (decisions 531 and 532) a new socket is let in only to control: it sees nothing until
 * it holds control, and is closed 4003 if it doesn't within `meteredGraceMs`.
 */

import type {CapAlert} from "./cap-alert";
import {createServer, type IncomingMessage, type Server, type ServerResponse} from "node:http";
import type {AddressInfo} from "node:net";
import type {Duplex} from "node:stream";
import {timingSafeEqual} from "node:crypto";
import {acceptUpgrade, addressOf, BACKPRESSURE_BYTES, Gate, IDLE_MS, realIpOf, refuseUpgrade, type WsConnection} from "./ws";
import {EgressMeter} from "./meter";
import {Room, type ClientLink} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {isIslandId, type IslandId} from "@/ark-control/islands";
import {CLOSE, FRAME_OVERHEAD_BYTES, MSG} from "@/ark-control/protocol";

export type AppOptions = {
    rooms: Map<IslandId, Room>;
    gate: Gate;
    meter: EgressMeter;
    /** The owner's warning at 80% of the month's cap (`cap-alert.ts`), checked with the meter's minute save. */
    capAlert?: CapAlert | null;
    trustRealIp: boolean;
    statsToken: string | null;
    stamp: string;
    /** Silence before a socket is dropped (contract §6.5: 150 s). */
    idleMs?: number;
    /** A socket must say hello this soon (else 4001). */
    helloMs?: number;
    /** A socket admitted past the byte cap must hold control this soon after its hello or its session's end (else 4003). */
    meteredGraceMs?: number;
    /** Development: the memory store that mints `/dev/ticket` tickets, and the key it signs them with. */
    dev?: {memory: MemoryStore; ticketKey: string} | null;
    /** Whether engine-live and the store can serve a start now (for /health). */
    health?: () => {engine: boolean; store: boolean};
    /** More for /stats (the engine client's and the store's counters). */
    extraStats?: () => Record<string, unknown>;
    log?: (line: string) => void;
};

type Socket = {
    conn: WsConnection;
    room: Room;
    clientId: number;
    address: string;
    openedAt: number;
    hello: boolean;
    /** Admitted past the month's byte cap: only to control. It sees the world only while it holds control. */
    metered: boolean;
    meteredSince: number;
    feeding: boolean;
};

const TICK_MS = 100;

export class ControlApp {
    readonly server: Server;
    readonly counts = {upgrades: 0, badUpgrades: 0, refusedOrigin: 0, refusedNoRealIp: 0, refusedFull: 0, refusedAddress: 0, refusedMeter: 0, admittedMetered: 0, closedIdle: 0, closedHello: 0, skippedSnapshots: 0};
    private readonly sockets = new Set<Socket>();
    private stopping = false;
    private readonly lateness: number[] = [];
    private tickCount = 0;
    private slot = 0;
    private tickStart = 0;
    private tickTimer: ReturnType<typeof setTimeout> | null = null;
    private sweepTimer: ReturnType<typeof setInterval> | null = null;
    private saveTimer: ReturnType<typeof setInterval> | null = null;
    private readonly idleMs: number;
    private readonly helloMs: number;
    private readonly meteredGraceMs: number;

    constructor(private readonly o: AppOptions) {
        this.idleMs = o.idleMs ?? IDLE_MS;
        this.helloMs = o.helloMs ?? 10_000;
        this.meteredGraceMs = o.meteredGraceMs ?? 10_000;
        this.server = createServer((req, res) => this.onRequest(req, res));
        this.server.on("upgrade", (req: IncomingMessage, socket: Duplex) => this.onUpgrade(req, socket));
        this.server.on("clientError", (_error, socket) => socket.destroy());
        // (A slow request's headers are not waited on for long; nginx is in front, so this only bounds a stuck peer.)
        this.server.headersTimeout = 10_000;
        this.server.requestTimeout = 15_000;
    }

    listen(port: number, host: string): Promise<AddressInfo> {
        return new Promise((resolve, reject) => {
            this.server.once("error", reject);
            this.server.listen(port, host, () => resolve(this.server.address() as AddressInfo));
        });
    }

    /** Start the rooms' 10 Hz tick, the 1 s sweep and the meter's minute save. */
    start(sweepMs = 1000): void {
        this.tickStart = Date.now();
        this.scheduleTick();
        this.sweepTimer = setInterval(() => this.sweep(), sweepMs);
        this.saveTimer = setInterval(() => {
            this.o.meter.save();
            const state = this.o.meter.state();
            void this.o.capAlert?.check({month: state.month, usd: state.usd, capUsd: state.capUsd}).catch(() => false);
        }, 60_000);
    }

    socketCount(): number {
        return this.sockets.size;
    }

    // MARK: Sockets

    private sent = (payload: number) => this.o.meter.add(payload + FRAME_OVERHEAD_BYTES);

    private attach(conn: WsConnection, room: Room, address: string, metered: boolean): void {
        const link: ClientLink = {
            send: (data) => {
                if (typeof data === "string") return conn.sendText(data);
                // A slow viewer skips a snapshot rather than queueing it (the next one replaces it); nothing else is skipped.
                if (new Uint8Array(data, 0, 1)[0] === MSG.SNAPSHOT && conn.pending() > BACKPRESSURE_BYTES) {
                    this.counts.skippedSnapshots++;
                    return;
                }
                conn.sendBinary(data);
            },
            close: (code, reason) => conn.close(code ?? 1000, reason ?? "")
        };
        const clientId = room.connect(link);
        const now = Date.now();
        const socket: Socket = {conn, room, clientId, address, openedAt: now, hello: false, metered, meteredSince: now, feeding: !metered};
        this.sockets.add(socket);
        if (metered) {
            this.counts.admittedMetered++;
            room.setWatching(clientId, false);
        }
        conn.handlers = {
            onText: (text) => {
                socket.hello = true;
                room.message(clientId, text);
            },
            onBinary: (data) => room.message(clientId, data),
            onClose: () => {
                this.sockets.delete(socket);
                room.disconnect(clientId);
                this.o.gate.leave(address);
            }
        };
    }

    private onUpgrade(req: IncomingMessage, socket: Duplex): void {
        this.counts.upgrades++;
        let url: URL;
        try {
            url = new URL(req.url ?? "/", "http://ark-control");
        } catch {
            this.counts.badUpgrades++;
            return refuseUpgrade(socket, 400, "Bad Request");
        }
        if (url.pathname !== "/v1/live") return refuseUpgrade(socket, 404, "Not Found");
        // The ticket comes in the control frame, never in a URL (contract §6.2): a URL that carries one is refused.
        if (url.searchParams.has("ticket")) {
            this.counts.badUpgrades++;
            return refuseUpgrade(socket, 400, "Bad Request");
        }
        const island = url.searchParams.get("island") ?? "";
        const room = isIslandId(island) ? this.o.rooms.get(island) : undefined;
        if (!room) return refuseUpgrade(socket, 404, "Not Found");
        if (this.stopping) return refuseUpgrade(socket, 503, "Service Unavailable");
        const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
        if (!this.o.gate.originAllowed(origin)) {
            this.counts.refusedOrigin++;
            return refuseUpgrade(socket, 403, "Forbidden");
        }
        // With the real IP trusted every socket comes through nginx, which sets X-Real-IP: one without it is refused, not
        // counted against the peer's (loopback) address, which every visitor would then share.
        if (this.o.trustRealIp && !realIpOf(req)) {
            this.counts.refusedNoRealIp++;
            return refuseUpgrade(socket, 400, "Bad Request");
        }
        const verdict = this.o.gate.admit(origin, addressOf(req, this.o.trustRealIp));
        if (!verdict.ok && "status" in verdict) {
            this.counts.refusedOrigin++;
            return refuseUpgrade(socket, 403, "Forbidden");
        }
        // (Whether the month's cap is passed is read as the socket arrives, before its own handshake is counted.)
        const metered = this.o.meter.over();
        const conn = acceptUpgrade(req, socket, {onSent: this.sent});
        if (!conn) {
            this.counts.badUpgrades++;
            if (verdict.ok) this.o.gate.leave(verdict.address);
            return;
        }
        if (!verdict.ok) {
            // Full (the socket cap, or one address's): opened and closed at once, so the page can say so.
            if (verdict.reason === "full") this.counts.refusedFull++;
            else this.counts.refusedAddress++;
            conn.close(CLOSE.FULL, "full");
            return;
        }
        this.attach(conn, room, verdict.address, metered);
    }

    /** Sockets that never said hello, silent sockets, and metered sockets that hold no control. */
    sweep(now = Date.now()): void {
        for (const s of Array.from(this.sockets)) {
            if (!s.conn.isOpen()) continue;
            if (!s.hello && now - s.openedAt > this.helloMs) {
                this.counts.closedHello++;
                s.conn.close(CLOSE.NOT_HELLO, "hello first");
                continue;
            }
            if (s.conn.silentFor(now) > this.idleMs) {
                this.counts.closedIdle++;
                // A silent controller's session ends `silence` first (contract §5.4), before its socket closes: closed
                // first, it would wait out the 30 s disconnect grace and end `disconnect`.
                void s.room.releaseClient(s.clientId, "silence");
                s.conn.close(1000, "idle");
                continue;
            }
            if (s.metered) {
                const controlling = s.room.controls(s.clientId);
                // A controller keeps working (decision 531): while it holds control it sees what a controller sees.
                if (controlling !== s.feeding) {
                    s.feeding = controlling;
                    s.room.setWatching(s.clientId, controlling);
                }
                if (controlling) s.meteredSince = now;
                else if (now - s.meteredSince > this.meteredGraceMs) {
                    this.counts.refusedMeter++;
                    s.conn.close(CLOSE.FULL, "full");
                }
            }
        }
    }

    // MARK: The tick (10 Hz, each tick scheduled from the first so lateness never accumulates)

    private scheduleTick(): void {
        const due = this.tickStart + (this.slot + 1) * TICK_MS;
        this.tickTimer = setTimeout(() => {
            this.slot++;
            this.tickCount++;
            this.lateness.push(Date.now() - due);
            if (this.lateness.length > 600) this.lateness.shift();
            for (const room of Array.from(this.o.rooms.values())) {
                try {
                    room.tick();
                } catch (error) {
                    this.o.log?.(`tick ${room.island}: ${(error as Error).message}`);
                }
            }
            // A stall longer than a second starts the schedule again rather than running the missed ticks back to back.
            if (Date.now() - due > 1000) {
                this.tickStart = Date.now();
                this.slot = 0;
            }
            if (!this.stopping) this.scheduleTick();
        }, Math.max(0, due - Date.now()));
    }

    /** How late the ticks fired (ms past their slot): over the last minute, and over the last second. */
    lateStats(): {late_ms: {mean: number; p95: number; max: number}; late_1s: {mean: number; max: number}} {
        const all = this.lateness;
        if (!all.length) return {late_ms: {mean: 0, p95: 0, max: 0}, late_1s: {mean: 0, max: 0}};
        const sorted = all.slice().sort((a, b) => a - b);
        const mean = (values: number[]) => Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10;
        const last = all.slice(-10);
        return {
            late_ms: {mean: mean(sorted), p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))], max: sorted[sorted.length - 1]},
            late_1s: {mean: mean(last), max: Math.max(...last)}
        };
    }

    // MARK: HTTP

    private json(res: ServerResponse, status: number, body: unknown): void {
        const text = JSON.stringify(body);
        res.writeHead(status, {"content-type": "application/json", "cache-control": "no-store", "content-length": Buffer.byteLength(text)});
        res.end(text);
    }

    private authorised(req: IncomingMessage): boolean {
        const token = this.o.statsToken;
        if (!token) return false;
        const header = req.headers.authorization ?? "";
        const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
        const want = Buffer.from(token);
        return given.length === want.length && timingSafeEqual(given, want);
    }

    health(): {ok: boolean; stamp: string; islands: IslandId[]; available: boolean; watchers: boolean} {
        const h = this.o.health?.() ?? {engine: true, store: true};
        return {
            ok: !this.stopping,
            stamp: this.o.stamp,
            islands: Array.from(this.o.rooms.keys()),
            available: !this.stopping && h.engine && h.store,
            watchers: !this.stopping && !this.o.meter.over() && this.o.gate.count() < this.o.gate.capacity()
        };
    }

    stats(): Record<string, unknown> {
        const cpu = process.cpuUsage();
        const mem = process.memoryUsage();
        const rooms: Record<string, unknown> = {};
        let controllers = 0;
        let watchers = 0;
        for (const [island, room] of Array.from(this.o.rooms)) {
            const clients = room.clientBytes();
            const ctl = clients.filter((c) => c.controlling);
            const wat = clients.filter((c) => !c.controlling);
            controllers += ctl.length;
            watchers += wat.length;
            rooms[island] = {
                ...room.counters,
                clients: clients.length,
                sessions: room.sessionCount(),
                controllers: ctl.length,
                watchers: wat.length,
                controllerBytesOut: ctl.reduce((s, c) => s + c.out, 0),
                watcherBytesOut: wat.reduce((s, c) => s + c.out, 0),
                // Why poses were corrected (reason:species:mode change), the 20 commonest: what an operator asks when
                // players say their animal jumps back. A species and a reason, never who.
                corrections_by_reason: topCounts(room.correctionReasons, 20),
                // Why sessions ended (released, limits, `rejections`...).
                ends: {...room.endReasons}
            };
        }
        return {
            at: Date.now(),
            stamp: this.o.stamp,
            uptime_s: Math.round(process.uptime()),
            cpu_user_ms: Math.round(cpu.user / 1000),
            cpu_system_ms: Math.round(cpu.system / 1000),
            rss_mb: Math.round((mem.rss / 1048576) * 10) / 10,
            heap_used_mb: Math.round((mem.heapUsed / 1048576) * 10) / 10,
            sockets: this.sockets.size,
            gate: {open: this.o.gate.count(), addresses: this.o.gate.addresses()},
            controllers,
            watchers,
            rooms,
            tick: {count: this.tickCount, ...this.lateStats()},
            meter: this.o.meter.state(),
            refusals: this.counts,
            ...(this.o.extraStats?.() ?? {})
        };
    }

    private async devTicket(url: URL, res: ServerResponse): Promise<void> {
        const dev = this.o.dev;
        if (!dev) return this.json(res, 404, {ok: false});
        const user = url.searchParams.get("user") ?? "";
        const animal = url.searchParams.get("animal") ?? "";
        const island = url.searchParams.get("island") ?? "wild";
        const slug = url.searchParams.get("slug") ?? "red-fox";
        const zone = url.searchParams.get("zone") ?? "grassland";
        // (A town animal's area and its stored enclosure, as engine-live answers them: a zoo resident's pen is bound by them.)
        const area = url.searchParams.get("area");
        const enclosure = url.searchParams.get("enclosure");
        const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
        if (!isIslandId(island) || !uuid.test(user) || !uuid.test(animal) || !/^[a-z0-9-]{1,60}$/.test(slug) || (area !== null && !/^(zoo|farm|house)$/.test(area)) || (enclosure !== null && !/^[a-z_]+-[0-9]{1,3}$/.test(enclosure))) return this.json(res, 400, {ok: false, reason: "bad_request"});
        if (!dev.memory.animals.has(animal)) dev.memory.addAnimal({id: animal, slug, zone: zone as never, area: (area as never) ?? null, island, enclosure, owners: [user]});
        this.json(res, 200, await dev.memory.mint(user, animal, island, dev.ticketKey));
    }

    private onRequest(req: IncomingMessage, res: ServerResponse): void {
        let url: URL;
        try {
            url = new URL(req.url ?? "/", "http://ark-control");
        } catch {
            return this.json(res, 400, {ok: false});
        }
        if (req.method !== "GET") return this.json(res, 405, {ok: false});
        if (url.pathname === "/health") return this.json(res, 200, this.health());
        if (url.pathname === "/stats") return this.authorised(req) ? this.json(res, 200, this.stats()) : this.json(res, 404, {ok: false});
        // ROBLOX-SYNC: the steered animals' poses for the Roblox feed (`ark-control/feed.mts`, on this host). Behind the stats
        // token like /stats (nginx routes neither): animal ids and poses only, never a user, a session or a label.
        if (url.pathname === "/v1/steered") {
            if (!this.authorised(req)) return this.json(res, 404, {ok: false});
            const now = Date.now();
            const rooms: Record<string, unknown> = {};
            this.o.rooms.forEach((room, island) => {
                rooms[island] = room.steeredPoses(now);
            });
            return this.json(res, 200, {ok: true, at: now, rooms});
        }
        if (url.pathname === "/dev/ticket" && this.o.dev) {
            this.devTicket(url, res).catch(() => this.json(res, 500, {ok: false}));
            return;
        }
        this.json(res, 404, {ok: false});
    }

    // MARK: Stop

    /** SIGTERM: no new sockets; every session released (`shutdown`) and ended through the store; every socket closed 1001. */
    async stop(): Promise<void> {
        if (this.stopping) return;
        this.stopping = true;
        this.server.close();
        if (this.tickTimer) clearTimeout(this.tickTimer);
        if (this.sweepTimer) clearInterval(this.sweepTimer);
        if (this.saveTimer) clearInterval(this.saveTimer);
        await Promise.all(Array.from(this.o.rooms.values(), (room) => room.shutdown()));
        this.o.meter.save();
    }
}

/** The `n` largest counts, largest first. */
export function topCounts(counts: Record<string, number>, n: number): Record<string, number> {
    return Object.fromEntries(
        Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, n)
    );
}
