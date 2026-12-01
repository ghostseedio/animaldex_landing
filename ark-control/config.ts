/**
 * `ark-control`'s configuration, read from the environment and checked before anything starts (fail closed: outside
 * development the server will not start without the ticket key, the database, engine-live, a byte meter it can keep and
 * a sane door). Pure: `server.mts` reads `process.env` through it and exits on an error; the tests call it directly.
 * No secret is ever part of an error message.
 */

import {join} from "node:path";
import {isIslandId, type IslandId} from "@/ark-control/islands";

export type ControlConfig = {
    dev: boolean;
    host: string;
    port: number;
    /** `ARK_CONTROL_STAMP`: overrides the stamp build.mjs bakes in. */
    stamp: string | null;
    islands: IslandId[];
    /** null only in development: a fresh key for the run. */
    ticketKey: string | null;
    /** null only in development: the memory store. */
    database: {url: string; caFile: string | null; pool: number; tls: boolean} | null;
    /** null only in development. */
    engine: {url: string; key: string; keyId: string | null} | null;
    /** Development without engine-live: `accept` passes session checks (every act is still refused `not_now`). */
    devEngine: "none" | "accept";
    atlasDir: string;
    origins: string[];
    /** Development: an upgrade with no Origin (a bot, curl) is let in. */
    allowNoOrigin: boolean;
    maxSockets: number;
    /** Sockets per address; 0 is off (until nginx restores the real IP into X-Real-IP). */
    perAddress: number;
    /** nginx sets `X-Real-IP` from `CF-Connecting-IP`: the per-address cap is on, and an upgrade without the header is refused. */
    trustRealIp: boolean;
    statsToken: string | null;
    meterFile: string | null;
    capUsd: number;
    usdPerGib: number;
    /** A watcher's snapshot rate cap (Hz); undefined: its tier's. */
    watcherHz: number | undefined;
    idleMs: number;
    /** Said once at startup (a setting that is allowed but weakens something). */
    warnings: string[];
};

export const DEFAULT_ORIGINS = ["https://animaldex.app", "https://www.animaldex.app"];
const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

type Env = Record<string, string | undefined>;

function bytesOf(base64: string): number {
    return BASE64.test(base64) ? Buffer.from(base64, "base64").length : 0;
}

function number(env: Env, name: string, fallback: number, low: number, high: number): number | string {
    const raw = env[name];
    if (raw === undefined || raw === "") return fallback;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < low || value > high) return `${name} must be a number from ${low} to ${high}`;
    return value;
}

/** An Origin as browsers send it: scheme://host[:port], lower case, no path. */
export function normaliseOrigin(origin: string): string | null {
    const s = origin.trim().toLowerCase().replace(/\/+$/, "");
    return /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(s) ? s : null;
}

export function readConfig(env: Env, cwd: string): {ok: true; config: ControlConfig} | {ok: false; error: string} {
    const dev = env.ARK_CONTROL_DEV === "1";
    const fail = (error: string) => ({ok: false as const, error});

    const islands: IslandId[] = [];
    for (const raw of (env.ARK_CONTROL_ISLANDS || "wild,town").split(",")) {
        const id = raw.trim();
        if (!id) continue;
        if (!isIslandId(id)) return fail(`ARK_CONTROL_ISLANDS: unknown island ${JSON.stringify(id.slice(0, 20))}`);
        if (!islands.includes(id)) islands.push(id);
    }
    if (!islands.length) return fail("ARK_CONTROL_ISLANDS names no island");

    const key = env.ARK_LIVE_TICKET_KEY || "";
    if (!key && !dev) return fail("ARK_LIVE_TICKET_KEY is required");
    if (key && bytesOf(key) < 32) return fail("ARK_LIVE_TICKET_KEY must be at least 32 bytes, base64");

    let database: ControlConfig["database"] = null;
    const url = env.ARK_CONTROL_DATABASE_URL || "";
    if (!url) {
        if (!dev) return fail("ARK_CONTROL_DATABASE_URL is required (the ark_live role through the pooler); there is no memory fallback");
    } else {
        let parsed: URL;
        try {
            parsed = new URL(url);
        } catch {
            return fail("ARK_CONTROL_DATABASE_URL is not a URL");
        }
        if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return fail("ARK_CONTROL_DATABASE_URL must be a postgres:// URL");
        // The pooler's user is `ark_live.<project ref>`; anything else (a superuser, service_role) is refused.
        const user = decodeURIComponent(parsed.username);
        if (user !== "ark_live" && !user.startsWith("ark_live.")) return fail("ARK_CONTROL_DATABASE_URL must log in as the ark_live role");
        const pool = number(env, "ARK_CONTROL_DATABASE_POOL", 4, 1, 10);
        if (typeof pool === "string") return fail(pool);
        const tlsOff = env.ARK_CONTROL_DATABASE_TLS === "off";
        if (tlsOff && !dev) return fail("ARK_CONTROL_DATABASE_TLS=off is for development only");
        const caFile = env.ARK_CONTROL_DATABASE_CA || null;
        // TLS without a CA is TLS without verification (anyone on the path can answer as the pooler): production verifies.
        if (!caFile && !dev) return fail("ARK_CONTROL_DATABASE_CA is required outside development (a PEM file to verify the pooler's certificate with)");
        database = {url, caFile, pool, tls: !tlsOff};
    }

    let engine: ControlConfig["engine"] = null;
    const engineUrl = (env.ARK_ENGINE_LIVE_URL || "").replace(/\/+$/, "");
    const engineKey = env.ARK_ENGINE_LIVE_KEY || "";
    if (engineUrl || engineKey) {
        if (!/^https?:\/\/[^/?#]+$/.test(engineUrl)) return fail("ARK_ENGINE_LIVE_URL must be scheme://host:port");
        if (bytesOf(engineKey) !== 32) return fail("ARK_ENGINE_LIVE_KEY must be 32 bytes, base64");
        engine = {url: engineUrl, key: engineKey, keyId: env.ARK_ENGINE_LIVE_KEY_ID || null};
    } else if (!dev) {
        return fail("ARK_ENGINE_LIVE_URL and ARK_ENGINE_LIVE_KEY are required");
    }
    const devEngine = env.ARK_CONTROL_DEV_ENGINE === "accept" ? "accept" : "none";
    if (devEngine === "accept" && !dev) return fail("ARK_CONTROL_DEV_ENGINE is for development only");

    const origins: string[] = [];
    for (const raw of (env.ARK_CONTROL_ORIGINS || DEFAULT_ORIGINS.join(",")).split(",")) {
        if (!raw.trim()) continue;
        const origin = normaliseOrigin(raw);
        if (!origin) return fail(`ARK_CONTROL_ORIGINS: not an origin: ${JSON.stringify(raw.trim().slice(0, 60))}`);
        if (!dev && !origin.startsWith("https://")) return fail("ARK_CONTROL_ORIGINS must be https outside development");
        origins.push(origin);
    }
    if (dev) for (const o of DEV_ORIGINS) if (!origins.includes(o)) origins.push(o);
    if (!origins.length) return fail("ARK_CONTROL_ORIGINS names no origin");

    const port = number(env, "ARK_CONTROL_PORT", 8787, 1, 65535);
    if (typeof port === "string") return fail(port);
    const maxSockets = number(env, "ARK_CONTROL_MAX_SOCKETS", 300, 1, 5000);
    if (typeof maxSockets === "string") return fail(maxSockets);
    const perIp = number(env, "ARK_CONTROL_PER_IP", 12, 1, 1000);
    if (typeof perIp === "string") return fail(perIp);
    // Said outright outside development: 1 once nginx restores the real IP into X-Real-IP (the per-address cap is on), or
    // 0 while it does not (the cap is off, said at startup). Absent, a deploy would silently run without the cap.
    const warnings: string[] = [];
    const trust = env.ARK_CONTROL_TRUST_REAL_IP;
    if (!dev && trust !== "1" && trust !== "0") return fail("ARK_CONTROL_TRUST_REAL_IP must be 1 (nginx sets X-Real-IP from CF-Connecting-IP) or 0 (no per-address cap) outside development");
    const trustRealIp = trust === "1";
    if (!dev && !trustRealIp) warnings.push(`ARK_CONTROL_TRUST_REAL_IP=0: no per-address socket cap (${perIp} per address once nginx sets X-Real-IP and this is 1)`);

    const statsToken = env.ARK_CONTROL_STATS_TOKEN || null;
    if (statsToken && !dev && statsToken.length < 24) return fail("ARK_CONTROL_STATS_TOKEN must be at least 24 characters");

    const meterFile = env.ARK_CONTROL_METER_FILE === "" ? null : env.ARK_CONTROL_METER_FILE || "/var/lib/ark-control/meter.json";
    if (!meterFile && !dev) return fail("ARK_CONTROL_METER_FILE is required (the month's byte count must survive a restart)");
    const capUsd = number(env, "ARK_CONTROL_EGRESS_CAP_USD", 25, 0, 10000);
    if (typeof capUsd === "string") return fail(capUsd);
    const usdPerGib = number(env, "ARK_CONTROL_EGRESS_USD_PER_GIB", 0.19, 0.001, 10);
    if (typeof usdPerGib === "string") return fail(usdPerGib);

    // A watcher gets its tier's rate (10 Hz on high and medium: the owner's 150 ms buffer of the 10 Hz poses, decision 556)
    // unless this caps it (an egress lever; the page sizes its buffer from the rate its welcome says, so a cap never jumps).
    let watcherHz: number | undefined;
    if (env.ARK_CONTROL_WATCHER_HZ && env.ARK_CONTROL_WATCHER_HZ !== "tier") {
        const hz = number(env, "ARK_CONTROL_WATCHER_HZ", 10, 1, 10);
        if (typeof hz === "string") return fail(`${hz}, or tier`);
        watcherHz = hz;
    }

    let idleMs = 150_000;
    if (env.ARK_CONTROL_IDLE_MS) {
        if (!dev) return fail("ARK_CONTROL_IDLE_MS is for development only (the contract's 150 s holds in production)");
        const idle = number(env, "ARK_CONTROL_IDLE_MS", 150_000, 100, 600_000);
        if (typeof idle === "string") return fail(idle);
        idleMs = idle;
    }

    return {
        ok: true,
        config: {
            dev,
            host: env.ARK_CONTROL_HOST || "127.0.0.1",
            port,
            stamp: env.ARK_CONTROL_STAMP || null,
            islands,
            ticketKey: key || null,
            database,
            engine,
            devEngine,
            atlasDir: env.ARK_CONTROL_ATLAS_DIR || join(cwd, "ark-control", "atlas"),
            origins,
            allowNoOrigin: dev,
            maxSockets,
            perAddress: trustRealIp ? perIp : 0,
            trustRealIp,
            statsToken,
            meterFile,
            capUsd,
            usdPerGib,
            watcherHz,
            idleMs,
            warnings
        }
    };
}
