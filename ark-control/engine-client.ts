/**
 * ark-control's client for engine-live (docs/ark/live-intents.md): HMAC v1 over plain HTTP inside the VPC, the common
 * envelope's `v` and `voyage` added here, and every failure (a non-200, a transport error, a timeout, an answer that is
 * not the endpoint's shape) turned into `{ok: false, code: "not_now"}`, so a player only ever sees the five codes.
 *
 * Timeouts: `/v1/session-check` waits at most 4 s (lane PC-LIVE-SERVER's scope; refusing a start is always safe). An act
 * (`/v1/hunt`, `/v1/bond`, `/v1/move`) waits until its `notAfter` (the room's deadline; engine-live starts no put at or
 * after it) plus `ACT_ANSWER_GRACE_MS`: a put engine-live began just before the deadline still needs its after-commit
 * sync (live-intents §6, about 4 s), and the room shows an act engine-live reports even after its own give-up
 * (`ACT_TIMEOUT_MS`), so this client outlasts that give-up rather than turn a put act into `not_now`. Every call
 * settles: the client aborts at that wait, never later than `MAX_ACT_WAIT_MS`.
 *
 * The room keeps one request in flight per session and a rising `seq` (live-intents §3.1). Logs carry the endpoint,
 * the status or the failure and the request id, never a user id, a pose or the key (rule book §12.3).
 */

import {createHash, createHmac, randomUUID} from "node:crypto";
import type {BondAnswer, BondRequest, EngineClient, EngineRefusal, HuntAct, HuntRequest, MoveAct, MoveRequest, SessionCheck, SessionCheckRequest} from "@/ark-control/engine";
import {ENGINE_MOVES, HUNT_RESULTS, REFUSAL_CODES, type EngineMove, type RefusalCode} from "@/ark-control/protocol";
import {ENGINE_DEADLINE_MS} from "@/ark-control/room";

export const CHECK_TIMEOUT_MS = 4_000;
/** How long past an act's `notAfter` its answer is still waited for (a put begun just before it, then its sync). */
export const ACT_ANSWER_GRACE_MS = 6_000;
/** The longest any act is waited for, whatever its `notAfter` says. */
export const MAX_ACT_WAIT_MS = 30_000;
/** engine-live's limit (live-intents §2.2): a bigger body is never sent. */
export const MAX_BODY_BYTES = 8 * 1024;

/** The canonical string of HMAC v1 (live-intents §2.2): six lines, no trailing newline. */
export function canonicalV1(method: string, path: string, ts: string, nonce: string, body: string | Uint8Array): string {
    const hash = createHash("sha256").update(body).digest("hex");
    return ["v1", method, path, ts, nonce, hash].join("\n");
}

/** `X-Ark-Sig`: base64url, no padding, of HMAC-SHA256 over the canonical string, keyed with the decoded key bytes. */
export function signV1(keyBase64: string, method: string, path: string, ts: string, nonce: string, body: string | Uint8Array): string {
    const key = Buffer.from(keyBase64, "base64");
    return createHmac("sha256", key).update(canonicalV1(method, path, ts, nonce, body)).digest("base64url");
}

export type EngineClientOptions = {
    /** engine-live's base URL on the engine VM's internal IP, e.g. `http://10.178.0.7:8790`. */
    url: string;
    /** `ARK_ENGINE_LIVE_KEY`: 32 random bytes, base64. */
    keyBase64: string;
    /** `X-Ark-Key` (rotation, live-intents §2.2). */
    keyId?: string;
    voyage?: string;
    checkTimeoutMs?: number;
    /** Overrides `ACT_ANSWER_GRACE_MS` (tests). */
    actGraceMs?: number;
    fetch?: typeof fetch;
    /** Unix ms (the `X-Ark-Ts` source). */
    now?: () => number;
    nonce?: () => string;
    log?: (line: string) => void;
};

type Endpoint = "/v1/session-check" | "/v1/hunt" | "/v1/bond" | "/v1/move";

const NOT_NOW: EngineRefusal = {ok: false, code: "not_now"};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** A refusal with one of the five codes; anything else is `not_now`. */
function refusalOf(body: Obj): EngineRefusal {
    return (REFUSAL_CODES as readonly string[]).includes(body.code as string) ? {ok: false, code: body.code as RefusalCode} : NOT_NOW;
}

function readCheck(b: Obj): SessionCheck | null {
    if (!isNum(b.until) || typeof b.court !== "boolean" || !Array.isArray(b.moves)) return null;
    let hunter: SessionCheck["hunter"] = null;
    if (b.hunter !== null && b.hunter !== undefined) {
        const h = b.hunter;
        if (!isObj(h) || !Array.isArray(h.preyKinds) || !isNum(h.dueFrom) || !(h.townKind === null || typeof h.townKind === "string")) return null;
        hunter = {preyKinds: h.preyKinds.filter((k): k is string => typeof k === "string"), dueFrom: h.dueFrom, townKind: (h.townKind as string | null) ?? null};
    }
    const moves = b.moves.filter((m): m is EngineMove => (ENGINE_MOVES as readonly unknown[]).includes(m));
    return {ok: true, until: b.until, hunter, court: b.court, moves};
}

function readHunt(b: Obj): {ok: true; act: HuntAct} | null {
    const a = b.act;
    if (!isObj(a) || !isId(a.id) || !isNum(a.step) || !isNum(a.at) || !isNum(a.t) || !(HUNT_RESULTS as readonly unknown[]).includes(a.result)) return null;
    if (!(a.preyId === null || isId(a.preyId))) return null;
    return {ok: true, act: {id: a.id, step: a.step, at: a.at, t: a.t, result: a.result as HuntAct["result"], preyId: (a.preyId as string | null) ?? null}};
}

function readBond(b: Obj): BondAnswer | null {
    if (isObj(b.offer) && isId(b.offer.partnerId) && isNum(b.offer.decidesAt)) return {ok: true, offer: {partnerId: b.offer.partnerId, decidesAt: b.offer.decidesAt}};
    if (isObj(b.act) && isId(b.act.id) && b.act.kind === "bond" && isNum(b.act.decidesAt)) return {ok: true, act: {id: b.act.id, kind: "bond", decidesAt: b.act.decidesAt}};
    return null;
}

function readMove(b: Obj): {ok: true; act: MoveAct} | null {
    const a = b.act;
    if (!isObj(a) || !isId(a.id) || a.kind !== "move" || !(ENGINE_MOVES as readonly unknown[]).includes(a.move) || !isNum(a.step) || !isNum(a.at)) return null;
    return {ok: true, act: {id: a.id, kind: "move", move: a.move as EngineMove, step: a.step, at: a.at}};
}

export class HttpEngine implements EngineClient {
    private readonly base: string;
    private readonly fetch: typeof fetch;
    private readonly now: () => number;
    private readonly nonce: () => string;
    /** Requests by outcome (for /stats): ok answers, refusals, and each kind of failure. */
    readonly counters = {ok: 0, refused: 0, status: 0, timeout: 0, transport: 0, badAnswer: 0};

    constructor(private readonly o: EngineClientOptions) {
        if (!/^https?:\/\/[^/]+$/.test(o.url.replace(/\/+$/, ""))) throw new Error("engine-live url must be scheme://host:port");
        if (Buffer.from(o.keyBase64, "base64").length !== 32) throw new Error("ARK_ENGINE_LIVE_KEY must be 32 bytes, base64");
        this.base = o.url.replace(/\/+$/, "");
        this.fetch = o.fetch ?? fetch;
        this.now = o.now ?? Date.now;
        this.nonce = o.nonce ?? randomUUID;
    }

    sessionCheck(request: SessionCheckRequest): Promise<SessionCheck | EngineRefusal> {
        return this.post("/v1/session-check", request, this.o.checkTimeoutMs ?? CHECK_TIMEOUT_MS, readCheck);
    }

    hunt(request: HuntRequest): Promise<{ok: true; act: HuntAct} | EngineRefusal> {
        return this.post("/v1/hunt", request, this.actWait(request), readHunt);
    }

    bond(request: BondRequest): Promise<BondAnswer> {
        return this.post("/v1/bond", request, this.actWait(request), readBond);
    }

    move(request: MoveRequest): Promise<{ok: true; act: MoveAct} | EngineRefusal> {
        return this.post("/v1/move", request, this.actWait(request), readMove);
    }

    /** An act's wait: the time left to its `notAfter` (the room's deadline when it has none), plus the grace. */
    actWait(request: {notAfter?: number}): number {
        const left = isNum(request.notAfter) ? request.notAfter - this.now() : ENGINE_DEADLINE_MS;
        return Math.min(Math.max(left, 0) + (this.o.actGraceMs ?? ACT_ANSWER_GRACE_MS), MAX_ACT_WAIT_MS);
    }

    /** GET /health (unauthenticated, live-intents §3.2): whether engine-live says it can decide now. */
    async health(timeoutMs = 2000): Promise<{ok: boolean; release: string | null}> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await this.fetch(`${this.base}/health`, {signal: controller.signal});
            if (res.status !== 200) return {ok: false, release: null};
            const body = (await res.json()) as unknown;
            if (!isObj(body)) return {ok: false, release: null};
            return {ok: body.ok === true, release: typeof body.release === "string" ? body.release.slice(0, 40) : null};
        } catch {
            return {ok: false, release: null};
        } finally {
            clearTimeout(timer);
        }
    }

    private async post<T>(path: Endpoint, request: object & {requestId: string}, timeoutMs: number, read: (body: Obj) => T | null): Promise<T | EngineRefusal> {
        const body = JSON.stringify({v: 1, voyage: this.o.voyage ?? "first", ...request});
        if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
            this.o.log?.(`engine ${path} ${request.requestId}: body too big`);
            return NOT_NOW;
        }
        const ts = String(Math.floor(this.now() / 1000));
        const nonce = this.nonce().toLowerCase();
        const headers: Record<string, string> = {
            "content-type": "application/json",
            "x-ark-ts": ts,
            "x-ark-nonce": nonce,
            "x-ark-sig": signV1(this.o.keyBase64, "POST", path, ts, nonce, body)
        };
        if (this.o.keyId) headers["x-ark-key"] = this.o.keyId;
        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, timeoutMs);
        try {
            const res = await this.fetch(`${this.base}${path}`, {method: "POST", headers, body, signal: controller.signal});
            if (res.status !== 200) {
                this.counters.status++;
                this.o.log?.(`engine ${path} ${request.requestId}: status ${res.status}`);
                await res.body?.cancel().catch(() => undefined);
                return NOT_NOW;
            }
            let answer: unknown;
            try {
                answer = await res.json();
            } catch (error) {
                // (A body that is not JSON is a wrong answer; one cut off by the timeout is the timeout.)
                if (timedOut) throw error;
                throw new BadAnswer();
            }
            if (!isObj(answer) || typeof answer.ok !== "boolean") throw new BadAnswer();
            if (!answer.ok) {
                this.counters.refused++;
                const refusal = refusalOf(answer);
                if (refusal.code !== answer.code) this.o.log?.(`engine ${path} ${request.requestId}: a refusal code the wire does not know`);
                return refusal;
            }
            const ok = read(answer);
            if (!ok) throw new BadAnswer();
            this.counters.ok++;
            return ok;
        } catch (error) {
            if (error instanceof BadAnswer) {
                this.counters.badAnswer++;
                this.o.log?.(`engine ${path} ${request.requestId}: not its shape`);
            } else if (timedOut) {
                this.counters.timeout++;
                this.o.log?.(`engine ${path} ${request.requestId}: no answer in ${timeoutMs} ms`);
            } else {
                this.counters.transport++;
                this.o.log?.(`engine ${path} ${request.requestId}: ${(error as Error).name}`);
            }
            return NOT_NOW;
        } finally {
            clearTimeout(timer);
        }
    }
}

class BadAnswer extends Error {}
