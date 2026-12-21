/**
 * ark-control's client for engine-live (docs/ark/live-intents.md): HMAC v1 over plain HTTP inside the VPC, the common
 * envelope's `v` and `voyage` added here, and every failure (a non-200, a transport error, a timeout, an answer that is
 * not the endpoint's shape) turned into `{ok: false, code: "not_now"}`, so a player only ever sees the five codes.
 *
 * Timeouts: `/v1/session-check` waits at most `CHECK_TIMEOUT_MS` (14.5 s: past engine-live's cold-cache load; refusing a start is always safe). An act
 * (`/v1/hunt`, `/v1/bond`, `/v1/move`) waits until its `notAfter` (the room's deadline; engine-live starts no put at or
 * after it) plus `ACT_ANSWER_GRACE_MS`: a put engine-live began just before the deadline still needs its after-commit
 * sync (live-intents §6, about 4 s), and the room shows an act engine-live reports even after its own give-up
 * (`ACT_TIMEOUT_MS`), so this client outlasts that give-up rather than turn a put act into `not_now`. Every call
 * settles: the client aborts at that wait, never later than `MAX_ACT_WAIT_MS`.
 *
 * A lost call (no answer at all: the connection refused or reset before the answer came) is sent again with the SAME
 * `requestId` and body, freshly signed, while there is time before the act's `notAfter` (decision 548): engine-live's
 * put is unique on the request id, so a put that did go through answers that same act (`dup`) instead of putting a
 * second one. A timeout, a non-200 or a wrong answer is never sent again.
 *
 * The session check's answer must carry the animal's facts (decision 548: `move`, `slug`, `zone`, `area`, `enclosure`),
 * which the room's own start checks run on before M1's start. An answer without them is not its shape: `not_now`, so
 * control fails closed until engine-live answers them (lane PC-ENGINE-LIVE-BIND).
 *
 * The room keeps one request in flight per session and a rising `seq` (live-intents §3.1). Logs carry the endpoint,
 * the status or the failure and the request id, never a user id, a pose or the key (rule book §12.3).
 */

import {createHash, createHmac, randomUUID} from "node:crypto";
import type {NpcStrikeAct, NpcStrikeRequest, NpcThreatAnswer, ThreatRequest, SwatAct, SwatRequest, BiteAct, BiteRequest, BondAnswer, BondRequest, ChallengeAct, ChallengeRequest, CheckFacts, EngineClient, EngineRefusal, HuntAct, HuntRequest, MoveAct, MoveRequest, SessionCheck, SessionCheckRequest} from "@/ark-control/engine";
import {CHALLENGE_RESULTS, CONTEST_SYSTEMS, ENGINE_MOVES, HUNT_RESULTS, MAX_HOST_KINDS, REFUSAL_CODES, type ChallengeResult, type ContestSystemName, type EngineMove, type RefusalCode} from "@/ark-control/protocol";
import {ENGINE_DEADLINE_MS} from "@/ark-control/room";
import {ARK_ZONES, type ArkArea, type ArkZone} from "@/ark-scene/types";

/**
 * A session check waits this long: a check that finds engine-live's cache dropped (the first press after a quiet quarter hour)
 * waits there for the full world load, 8 to 10 s (engine-live COLD_CHECK_SYNC_MS, ends by its CHECK_DEADLINE_MS of 13 s). At 4 s the
 * first Guide press after idle always ended "Not just now", while the load it started finished moments later (2026-12-20).
 * Refusing a start is still always safe: an engine that does not answer ends the start at this wait.
 */
export const CHECK_TIMEOUT_MS = 14_500;
/** How long past an act's `notAfter` its answer is still waited for (a put begun just before it, then its sync). */
export const ACT_ANSWER_GRACE_MS = 6_000;
/** The longest any act is waited for, whatever its `notAfter` says. */
export const MAX_ACT_WAIT_MS = 30_000;
/** engine-live's limit (live-intents §2.2): a bigger body is never sent. */
export const MAX_BODY_BYTES = 8 * 1024;
/** A lost call is sent again after this long, doubling each time (250, 500, 1000 ms) ... */
export const RESEND_AFTER_MS = 250;
/** ... at most this many times. */
export const MAX_RESENDS = 3;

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

type Endpoint = "/v1/session-check" | "/v1/hunt" | "/v1/bond" | "/v1/move" | "/v1/challenge" | "/v1/bite" | "/v1/swat" | "/v1/threat" | "/v1/npc-strike";

const NOT_NOW: EngineRefusal = {ok: false, code: "not_now"};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MOVER = /^[a-z_]{1,24}$/;
/** An enclosure key (`voyage_animals.enclosure`, `<type>-<n>`): short, no spaces or control characters. */
const ENCLOSURE = /^[0-9A-Za-z][0-9A-Za-z_.:-]{0,63}$/;
const AREAS: ReadonlyArray<ArkArea | null> = [null, "house", "farm", "zoo"];

/** The animal's facts in a session check (decision 548): every one present (area and enclosure may be null), or null. */
function readFacts(b: Obj): CheckFacts | null {
    if (typeof b.move !== "string" || !MOVER.test(b.move) || typeof b.slug !== "string" || !SLUG.test(b.slug)) return null;
    if (!(ARK_ZONES as readonly unknown[]).includes(b.zone) || !("area" in b) || !AREAS.includes(b.area as ArkArea | null)) return null;
    if (!("enclosure" in b) || !(b.enclosure === null || (typeof b.enclosure === "string" && ENCLOSURE.test(b.enclosure)))) return null;
    const facts: CheckFacts = {move: b.move, slug: b.slug, zone: b.zone as ArkZone, area: b.area as ArkArea | null, enclosure: b.enclosure as string | null};
    if (b.kind !== undefined && b.kind !== null) {
        if (!isId(b.kind)) return null;
        facts.kind = b.kind;
    }
    return facts;
}

/** Wait, or stop at once when the call is given up (its timeout). */
function pause(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(new Error("aborted"));
        const timer = setTimeout(resolve, ms);
        signal.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new Error("aborted"));
        }, {once: true});
    });
}

/** A refusal with one of the five codes; anything else is `not_now`. */
function refusalOf(body: Obj): EngineRefusal {
    return (REFUSAL_CODES as readonly string[]).includes(body.code as string) ? {ok: false, code: body.code as RefusalCode} : NOT_NOW;
}

function readCheck(b: Obj): SessionCheck | null {
    if (!isNum(b.until) || typeof b.court !== "boolean" || !Array.isArray(b.moves)) return null;
    const facts = readFacts(b);
    if (!facts) return null;
    let hunter: SessionCheck["hunter"] = null;
    if (b.hunter !== null && b.hunter !== undefined) {
        const h = b.hunter;
        if (!isObj(h) || !Array.isArray(h.preyKinds) || !isNum(h.dueFrom) || !(h.townKind === null || typeof h.townKind === "string")) return null;
        hunter = {preyKinds: h.preyKinds.filter((k): k is string => typeof k === "string"), dueFrom: h.dueFrom, townKind: (h.townKind as string | null) ?? null, ...(isNum(h.searchM) && h.searchM > 0 && h.searchM <= 2000 ? {searchM: h.searchM} : {}), ...(Array.isArray(h.eggKinds) && h.eggKinds.length ? {eggKinds: h.eggKinds.filter((k): k is string => typeof k === "string" && k.length <= 64)} : {})};
    }
    const moves = b.moves.filter((m): m is EngineMove => (ENGINE_MOVES as readonly unknown[]).includes(m));
    // (PLAY's `young`, CHALLENGE's `contest` and SENSES' `senses`: an older engine-live sends none of them.)
    const contest = (CONTEST_SYSTEMS as readonly unknown[]).includes(b.contest) ? (b.contest as ContestSystemName) : null;
    // (BITE's `bite` and a female's `hosts`: an older engine-live sends neither.)
    const bite = b.bite === "female" || b.bite === "male" ? b.bite : null;
    const hosts = bite === "female" && Array.isArray(b.hosts) ? b.hosts.filter(isId).slice(0, MAX_HOST_KINDS) : [];
    // (SWAT's `swat` and its mosquito kinds: an older engine-live sends neither.)
    const swatKinds = b.swat === true && Array.isArray(b.swatKinds) ? b.swatKinds.filter(isId).slice(0, MAX_HOST_KINDS) : [];
    return {ok: true, until: b.until, ...facts, hunter, court: b.court, moves, ...(b.pvp === true ? {pvp: true} : {}), ...(b.young === true ? {young: true as const} : {}), ...(contest ? {contest} : {}), ...(isObj(b.senses) ? {senses: {wind: b.senses.wind === true, trails: b.senses.trails === true, calls: b.senses.calls === true}} : {}), ...(bite ? {bite} : {}), ...(hosts.length ? {hosts} : {}), ...(b.swat === true ? {swat: true as const, swatKinds} : {}), ...(b.npcThreats === true ? {npcThreats: true as const} : {})};
}

function readHunt(b: Obj): {ok: true; act: HuntAct} | null {
    const a = b.act;
    if (!isObj(a) || !isId(a.id) || !isNum(a.step) || !isNum(a.at) || !isNum(a.t) || !(HUNT_RESULTS as readonly unknown[]).includes(a.result)) return null;
    if (!(a.preyId === null || isId(a.preyId))) return null;
    return {ok: true, act: {id: a.id, step: a.step, at: a.at, t: a.t, result: a.result as HuntAct["result"], preyId: (a.preyId as string | null) ?? null, ...(a.ate === false ? {ate: false} : {})}};
}

function readBond(b: Obj): BondAnswer | null {
    if (isObj(b.offer) && isId(b.offer.partnerId) && isNum(b.offer.decidesAt)) return {ok: true, offer: {partnerId: b.offer.partnerId, decidesAt: b.offer.decidesAt}};
    if (isObj(b.act) && isId(b.act.id) && b.act.kind === "bond" && isNum(b.act.decidesAt)) return {ok: true, act: {id: b.act.id, kind: "bond", decidesAt: b.act.decidesAt}};
    return null;
}

function readChallenge(b: Obj): {ok: true; act: ChallengeAct} | null {
    const a = b.act;
    if (!isObj(a) || !isId(a.id) || a.kind !== "challenge" || !(CHALLENGE_RESULTS as readonly unknown[]).includes(a.result) || !isId(a.rivalId) || !isId(a.femaleId) || !isNum(a.step) || !isNum(a.at)) return null;
    return {ok: true, act: {id: a.id, kind: "challenge", result: a.result as ChallengeResult, rivalId: a.rivalId, femaleId: a.femaleId, step: a.step, at: a.at}};
}

function readSwat(b: Obj): {ok: true; act: SwatAct} | null {
    const a = b.act;
    if (!isObj(a) || !isId(a.id) || a.kind !== "swat" || !isId(a.mosquitoId) || (a.result !== "swatted" && a.result !== "missed") || !isNum(a.step) || !isNum(a.at)) return null;
    return {ok: true, act: {id: a.id, kind: "swat", mosquitoId: a.mosquitoId, result: a.result, step: a.step, at: a.at}};
}

const isPoint = (v: unknown): v is {x: number; z: number} => isObj(v) && isNum(v.x) && isNum(v.z);

/** D8 STAGE 2: the threat, or none now (`threat: null`). */
function readThreat(b: Obj): {ok: true; threat: NpcThreatAnswer | null} | null {
    if (!("threat" in b)) return null;
    const t = b.threat;
    if (t === null) return {ok: true, threat: null};
    if (!isObj(t) || !isId(t.hunterId) || !isNum(t.step) || !isPoint(t.from) || !isNum(t.lead) || !isNum(t.giveUp) || !isObj(t.reach)) return null;
    const reach = t.reach;
    if (!isNum(reach.x) || !isNum(reach.z) || !isNum(reach.r)) return null;
    if (!(t.slug === null || (typeof t.slug === "string" && SLUG.test(t.slug))) || !(t.style === null || (typeof t.style === "string" && MOVER.test(t.style)))) return null;
    if (t.lead < 0 || t.giveUp <= 0 || t.giveUp > 600 || reach.r <= 0) return null;
    return {ok: true, threat: {hunterId: t.hunterId, slug: (t.slug as string | null) ?? null, style: (t.style as string | null) ?? null, step: t.step, from: {x: t.from.x, z: t.from.z}, lead: t.lead, giveUp: t.giveUp, reach: {x: reach.x, z: reach.z, r: reach.r}}};
}

/** D8 STAGE 2: the predator's strike, a hunt act with its actor. */
function readNpcStrike(b: Obj): {ok: true; act: NpcStrikeAct} | null {
    const h = readHunt(b);
    const a = b.act;
    if (!h || !isObj(a) || !isId(a.hunterId)) return null;
    return {ok: true, act: {...h.act, hunterId: a.hunterId}};
}

function readBite(b: Obj): {ok: true; act: BiteAct} | null {
    const a = b.act;
    if (!isObj(a) || !isId(a.id) || a.kind !== "bite" || !isId(a.hostId) || !isNum(a.step) || !isNum(a.at)) return null;
    return {ok: true, act: {id: a.id, kind: "bite", hostId: a.hostId, step: a.step, at: a.at}};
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
    readonly counters = {ok: 0, refused: 0, status: 0, timeout: 0, transport: 0, badAnswer: 0, resent: 0};

    constructor(private readonly o: EngineClientOptions) {
        if (!/^https?:\/\/[^/]+$/.test(o.url.replace(/\/+$/, ""))) throw new Error("engine-live url must be scheme://host:port");
        if (Buffer.from(o.keyBase64, "base64").length !== 32) throw new Error("ARK_ENGINE_LIVE_KEY must be 32 bytes, base64");
        this.base = o.url.replace(/\/+$/, "");
        this.fetch = o.fetch ?? fetch;
        this.now = o.now ?? Date.now;
        this.nonce = o.nonce ?? randomUUID;
    }

    sessionCheck(request: SessionCheckRequest): Promise<SessionCheck | EngineRefusal> {
        const wait = this.o.checkTimeoutMs ?? CHECK_TIMEOUT_MS;
        return this.post("/v1/session-check", request, wait, readCheck, this.now() + wait);
    }

    hunt(request: HuntRequest): Promise<{ok: true; act: HuntAct} | EngineRefusal> {
        return this.post("/v1/hunt", request, this.actWait(request), readHunt, this.resendUntil(request));
    }

    bond(request: BondRequest): Promise<BondAnswer> {
        return this.post("/v1/bond", request, this.actWait(request), readBond, this.resendUntil(request));
    }

    move(request: MoveRequest): Promise<{ok: true; act: MoveAct} | EngineRefusal> {
        return this.post("/v1/move", request, this.actWait(request), readMove, this.resendUntil(request));
    }

    challenge(request: ChallengeRequest): Promise<{ok: true; act: ChallengeAct} | EngineRefusal> {
        return this.post("/v1/challenge", request, this.actWait(request), readChallenge, this.resendUntil(request));
    }

    bite(request: BiteRequest): Promise<{ok: true; act: BiteAct} | EngineRefusal> {
        return this.post("/v1/bite", request, this.actWait(request), readBite, this.resendUntil(request));
    }

    swat(request: SwatRequest): Promise<{ok: true; act: SwatAct} | EngineRefusal> {
        return this.post("/v1/swat", request, this.actWait(request), readSwat, this.resendUntil(request));
    }

    threat(request: ThreatRequest): Promise<{ok: true; threat: NpcThreatAnswer | null} | EngineRefusal> {
        return this.post("/v1/threat", request, this.actWait(request), readThreat, this.resendUntil(request));
    }

    npcStrike(request: NpcStrikeRequest): Promise<{ok: true; act: NpcStrikeAct} | EngineRefusal> {
        return this.post("/v1/npc-strike", request, this.actWait(request), readNpcStrike, this.resendUntil(request));
    }

    /** An act is sent again only before its `notAfter` (engine-live starts no put at or after it, live-intents §3.1). */
    private resendUntil(request: {notAfter?: number}): number {
        return isNum(request.notAfter) ? request.notAfter : this.now() + ENGINE_DEADLINE_MS;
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

    /** The headers of one send: a fresh `X-Ark-Ts` and nonce each time (engine-live refuses a nonce it has seen). */
    private signed(path: Endpoint, body: string): Record<string, string> {
        const ts = String(Math.floor(this.now() / 1000));
        const nonce = this.nonce().toLowerCase();
        const headers: Record<string, string> = {
            "content-type": "application/json",
            "x-ark-ts": ts,
            "x-ark-nonce": nonce,
            "x-ark-sig": signV1(this.o.keyBase64, "POST", path, ts, nonce, body)
        };
        if (this.o.keyId) headers["x-ark-key"] = this.o.keyId;
        return headers;
    }

    private async post<T>(path: Endpoint, request: object & {requestId: string}, timeoutMs: number, read: (body: Obj) => T | null, resendUntil: number): Promise<T | EngineRefusal> {
        const body = JSON.stringify({v: 1, voyage: this.o.voyage ?? "first", ...request});
        if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
            this.o.log?.(`engine ${path} ${request.requestId}: body too big`);
            return NOT_NOW;
        }
        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, timeoutMs);
        try {
            let text = "";
            for (let attempt = 0; ; attempt++) {
                try {
                    const res = await this.fetch(`${this.base}${path}`, {method: "POST", headers: this.signed(path, body), body, signal: controller.signal});
                    if (res.status !== 200) {
                        this.counters.status++;
                        this.o.log?.(`engine ${path} ${request.requestId}: status ${res.status}`);
                        await res.body?.cancel().catch(() => undefined);
                        return NOT_NOW;
                    }
                    // (Read as text: a body cut off by a reset is a lost answer; one that is not JSON is a wrong answer.)
                    text = await res.text();
                    break;
                } catch (error) {
                    const wait = RESEND_AFTER_MS * 2 ** attempt;
                    if (timedOut || attempt >= MAX_RESENDS || this.now() + wait >= resendUntil) throw error;
                    this.counters.resent++;
                    this.o.log?.(`engine ${path} ${request.requestId}: ${(error as Error).name}, sent again in ${wait} ms`);
                    await pause(wait, controller.signal);
                }
            }
            let answer: unknown;
            try {
                answer = JSON.parse(text);
            } catch {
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
