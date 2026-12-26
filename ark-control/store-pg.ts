/**
 * The production store of `ark-control` (docs/ark/player-control-contract.md §3.1): M1's three calls, made as the
 * `ark_live` LOGIN role through Supabase's Supavisor pooler with a bundled Postgres client (`postgres`, pinned).
 *
 * - `ark_live_start_v1` redeems the ticket's nonce and takes the lock; its answer carries the animal and its controller's
 *   presence label (decision 531, `voyage_control_presence`), never a user id.
 * - `ark_live_heartbeat_v1` extends the locks every 10 s, keeps each one's last pose, and says which sessions must end
 *   and why (the room releases animals that died, left, moved and so on) and every live session's label again.
 * - `ark_live_end_v1` closes a session with its reason and stats.
 * - `ark_live_behaviour_v1` (M2, decision 538) records a behaviour act; until M2 is applied the call fails, and the room
 *   answers the press `not_now`.
 *
 * Transaction pooling (port 6543) keeps no session state, so statements are never prepared by name (`prepare: false`).
 * The role's own settings bound each call (M1: `statement_timeout` 8 s), and a call that has no answer in `CALL_TIMEOUT_MS`
 * is cancelled and fails, so the room fails closed (a start is refused `store`; a heartbeat is skipped). There is no
 * memory fallback: without `ARK_CONTROL_DATABASE_URL` the server does not start (server.mts).
 *
 * Connections that have gone silent are replaced (`STALE_CALLS`, `STALE_MS`): on 2026-12-24 the database restarted behind
 * the pooler, the four old connections stayed open and answered nothing, and every call timed out for 28 minutes. The
 * rooms and their live sessions stay. A store that is still silent after `STORE_GIVE_UP_MS` ends the process (server.mts).
 *
 * The connection string carries the role's password: it is read from the environment once and never logged.
 */

import postgres from "postgres";
import type {AutopilotClaim, Beat, BehaviourResult, EndReason, GatherReport, HeartbeatResult, OrderClaim, SessionStats, StartResult, Store, StoreAnimal} from "@/ark-control/room";
import {readGatherClaims, type GatherClaim} from "@/ark-control/gathering-live";
import {isAutopilotIntent} from "@/ark-control/autopilot-intents";
import {ORDER_DECISIONS, readOrderPlan} from "@/ark-control/order-plans";
import {CONTROL_DENIED_REASONS, type Behaviour, type ClientKind, type ControlDeniedReason} from "@/ark-control/protocol";
import {isIslandId, type IslandId} from "@/ark-control/islands";
import type {LiveBeat, OrderResult, ReplaySink, ReplayUpload, SinkAnswer} from "@/ark-control/order-recorder";
import type {ArkArea, ArkZone} from "@/ark-scene/types";

/** A call with no answer by then is cancelled (above the role's 8 s statement timeout, so the server's answer comes first). */
export const CALL_TIMEOUT_MS = 10_000;
/** This many calls in a row with no answer: every connection is dropped and new ones are opened ... */
export const STALE_CALLS = 3;
/** ... and so does one call with no answer when nothing has been answered for this long. */
export const STALE_MS = 30_000;
/** A store silent for this long ends the process, and Docker starts it again. */
export const STORE_GIVE_UP_MS = 3 * 60_000;

/** A jsonb parameter: sent as the value itself (a JSON string would be encoded again and arrive as a jsonb string). */
export class Json {
    constructor(readonly value: unknown) {}
}

export type Param = string | number | boolean | null | Json;

/** The one thing store-pg asks of a client: run a statement with parameters and hand back its rows. */
export type Query = (text: string, params: Param[]) => Promise<Array<Record<string, unknown>>>;

/**
 * The parameters as the client takes them: a `Json` becomes the client's own jsonb parameter (`sql.json(value)`, typed
 * 3802, serialized once by the client); every other value goes as it is (a string stays text).
 */
export function pgArgs(params: Param[], json: (value: unknown) => unknown): unknown[] {
    return params.map((p) => (p instanceof Json ? json(p.value) : p));
}

export type PgStoreOptions = {
    /** postgres://ark_live.<project ref>:<password>@<pooler host>:6543/postgres (`ARK_CONTROL_DATABASE_URL`). */
    url: string;
    /** Connections (M1's role allows 12; two rooms need few). */
    max?: number;
    /** TLS (always outside development): with a CA certificate (PEM) the pooler's certificate is verified; without one, TLS
     * is required but unverified. */
    tls?: boolean;
    ca?: string;
    log?: (line: string) => void;
    now?: () => number;
    /** Overrides `CALL_TIMEOUT_MS` (tests). */
    callTimeoutMs?: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Give a call up: the client takes it off its queue, or asks the server to stop it over a connection of its own. It drops
 * that request's promise (3.4.9), and a refused one (the pooler gone) would end this process: so it is asked here.
 */
function cancelCall(pending: unknown): void {
    const call = pending as {canceller: ((call: unknown) => Promise<void>) | null};
    const cancel = call.canceller;
    call.canceller = null;
    void cancel?.(call)?.catch(() => undefined);
}

/**
 * The `postgres` client as a `Query`, for the pooler (no named statements, no type lookups, quiet notices). The client
 * behind it is replaced when it falls silent; whoever holds this `Query` never notices.
 */
export function pgQuery(o: PgStoreOptions): {query: Query; close: () => Promise<void>} {
    const now = o.now ?? Date.now;
    const callTimeoutMs = o.callTimeoutMs ?? CALL_TIMEOUT_MS;
    const open = () =>
        postgres(o.url, {
            max: o.max ?? 4,
            prepare: false,
            fetch_types: false,
            idle_timeout: 60,
            connect_timeout: 5,
            max_lifetime: 30 * 60,
            ssl: o.tls === false ? false : o.ca ? {ca: o.ca, rejectUnauthorized: true} : "require",
            onnotice: () => undefined,
            connection: {application_name: "ark-control"}
        });
    let sql = open();
    /** Calls in a row without an answer, when these connections were opened, and when the store last answered. */
    let unanswered = 0;
    let openedAt = now();
    let answeredAt = openedAt;

    /**
     * A call had no answer. Cancelling it does not free its connection: the client waits on it for good, and once every
     * connection waits, nothing gets through. So all of them go, with whatever is still waiting on them.
     */
    const noAnswer = (on: typeof sql) => {
        // (A call of the connections already dropped says nothing about the new ones.)
        if (on !== sql) return;
        unanswered++;
        if (unanswered < STALE_CALLS && now() - Math.max(answeredAt, openedAt) < STALE_MS) return;
        o.log?.(`store: no answer to ${unanswered} call(s) in a row, the last answer ${Math.round((now() - answeredAt) / 1000)} s ago: dropping every connection and opening new ones`);
        sql = open();
        unanswered = 0;
        openedAt = now();
        void on.end({timeout: 0}).catch(() => undefined);
    };

    const query: Query = async (text, params) => {
        const on = sql;
        // (The client serializes a jsonb parameter itself, from the statement's described type: hand it the value.)
        const args = pgArgs(params, (value) => on.json(value as never));
        const pending = on.unsafe(text, args as never[]);
        let timer: ReturnType<typeof setTimeout> | null = null;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
                cancelCall(pending);
                reject(new Error("store call timed out"));
            }, callTimeoutMs);
        });
        const answered = () => {
            if (on !== sql) return;
            unanswered = 0;
            answeredAt = now();
        };
        try {
            const rows = await Promise.race([pending.then((r) => r as unknown as Array<Record<string, unknown>>), timeout]);
            answered();
            return rows;
        } catch (error) {
            // (The database's own refusal is an answer. A FATAL one is the pooler giving up on the connection.)
            if (error instanceof postgres.PostgresError && error.severity === "ERROR") answered();
            else noAnswer(on);
            throw error;
        } finally {
            if (timer) clearTimeout(timer);
        }
    };
    return {query, close: () => sql.end({timeout: 5})};
}

/** The store's probes, one at a time: true once it has answered none for `STORE_GIVE_UP_MS`. */
export function storeSilence(limitMs: number = STORE_GIVE_UP_MS): (ok: boolean, now: number) => boolean {
    let since: number | null = null;
    return (ok, now) => {
        since = ok ? null : since ?? now;
        return since !== null && now - since >= limitMs;
    };
}

/** Read M1's start answer into the room's shape; anything else is a store failure (the room refuses `store`). */
export function readStart(r: unknown, log?: (line: string) => void): StartResult {
    if (!isObj(r) || typeof r.ok !== "boolean") throw new Error("ark_live_start_v1: not its shape");
    if (!r.ok) {
        const reason = str(r.reason);
        if (reason && (CONTROL_DENIED_REASONS as readonly string[]).includes(reason)) return {ok: false, reason: reason as ControlDeniedReason};
        // Decision 541: 'off' is the only access answer, so a reason the wire does not carry (a stale M1's) is sent as 'off'.
        log?.(`start refused with a reason the wire does not know: ${String(reason).slice(0, 40)}`);
        return {ok: false, reason: "off"};
    }
    const a = r.animal;
    const q = r.quota;
    if (!isObj(a) || !isObj(q)) throw new Error("ark_live_start_v1: not its shape");
    const id = str(a.id);
    const slug = str(a.slug);
    const island = str(a.island);
    const zone = str(a.zone);
    const label = str(a.label);
    if (!id || !UUID.test(id) || !slug || !zone || !island || !isIslandId(island) || label === null || typeof a.named !== "boolean") throw new Error("ark_live_start_v1: animal not its shape");
    const sessionLimit = num(q.session_limit_s);
    const dayUsed = num(q.day_used_s);
    const dayLimit = num(q.day_limit_s);
    if (sessionLimit === null || dayUsed === null || dayLimit === null) throw new Error("ark_live_start_v1: quota not its shape");
    const animal: StoreAnimal = {
        id,
        slug,
        species_profile_id: str(a.species_profile_id),
        kind_species_profile_id: str(a.kind_species_profile_id),
        zone: zone as ArkZone,
        area: (str(a.area) as ArkArea | null) ?? null,
        island: island as IslandId,
        enclosure: str(a.enclosure),
        container: str(a.container),
        slot: num(a.slot),
        slot_rank: num(a.slot_rank),
        sex: str(a.sex),
        label,
        named: a.named
    };
    return {ok: true, animal, quota: {session_limit_s: sessionLimit, day_used_s: dayUsed, day_limit_s: dayLimit}};
}

/** Read M1's heartbeat answer; anything else is a failure (the room logs it and beats again in 10 s). */
export function readHeartbeat(r: unknown): HeartbeatResult {
    if (!isObj(r) || r.ok !== true || typeof r.on !== "boolean" || !Array.isArray(r.gone) || !Array.isArray(r.live)) throw new Error("ark_live_heartbeat_v1: not its shape");
    const gone: HeartbeatResult["gone"] = [];
    for (const g of r.gone) {
        if (!isObj(g) || !str(g.session) || !str(g.reason)) continue;
        gone.push({session: g.session as string, animal: str(g.animal), reason: g.reason as string});
    }
    const live: HeartbeatResult["live"] = [];
    for (const l of r.live) {
        if (!isObj(l) || !str(l.session) || str(l.label) === null || typeof l.named !== "boolean") continue;
        live.push({session: l.session as string, label: l.label as string, named: l.named});
    }
    return {ok: true, on: r.on, extended: num(r.extended) ?? 0, gone, live};
}

/**
 * Animal Bond (lane bond-live): `ark_live_autopilot_claim_v1`'s answer, `[{intent_id, intent, user_id, animal_id, island,
 * nonce, slot, slot_rank, species_profile_id}]` (CONTRACT amendment bond-live 02:30). Every row checked; a bad row is
 * dropped (its ticket expires unused). Anything that is not a list is no claims.
 */
export function readAutopilotClaims(r: unknown): AutopilotClaim[] {
    if (!Array.isArray(r)) return [];
    const out: AutopilotClaim[] = [];
    for (const row of r) {
        if (!isObj(row)) continue;
        const ids = [row.user_id, row.animal_id, row.nonce];
        if (!ids.every((v) => typeof v === "string" && UUID.test(v)) || !isAutopilotIntent(row.intent) || !isIslandId(row.island)) continue;
        // (bond-db's decision D20: voyage_chat_intents.id is a bigint identity, so the intent id is a JSON number; a
        // uuid string is read too, as the amendment first wrote it. Kept as text either way.)
        const intentId = typeof row.intent_id === "number" && Number.isSafeInteger(row.intent_id) && row.intent_id > 0 ? String(row.intent_id) : typeof row.intent_id === "string" && (UUID.test(row.intent_id) || /^[1-9][0-9]{0,18}$/.test(row.intent_id)) ? row.intent_id : null;
        if (!intentId) continue;
        const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);
        out.push({
            intentId,
            intent: row.intent,
            userId: row.user_id as string,
            animalId: row.animal_id as string,
            island: row.island,
            nonce: row.nonce as string,
            slot: int(row.slot),
            slotRank: int(row.slot_rank),
            speciesProfileId: typeof row.species_profile_id === "string" && UUID.test(row.species_profile_id) ? row.species_profile_id : null
        });
    }
    return out;
}

/**
 * Orders (lane orders-scene): `ark_live_order_claim_v1`'s answer, `[{order_id, user_id, animal_id, island, nonce, slot,
 * slot_rank, species_profile_id, decision, layer, plan}]` (the orders-scene amendment for orders-db). The order id is the
 * table's bigint (a JSON number or its text). `plan` is lane will's Plan, checked (`readOrderPlan`). Every row checked; a
 * bad row is dropped (its ticket expires unused). Anything that is not a list is no claims.
 */
export function readOrderClaims(r: unknown): OrderClaim[] {
    if (!Array.isArray(r)) return [];
    const out: OrderClaim[] = [];
    const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);
    for (const row of r) {
        if (!isObj(row)) continue;
        const ids = [row.user_id, row.animal_id, row.nonce];
        if (!ids.every((v) => typeof v === "string" && UUID.test(v)) || !isIslandId(row.island)) continue;
        const orderId = typeof row.order_id === "number" && Number.isSafeInteger(row.order_id) && row.order_id > 0 ? String(row.order_id) : typeof row.order_id === "string" && /^[1-9][0-9]{0,18}$/.test(row.order_id) ? row.order_id : null;
        const plan = readOrderPlan(row.plan);
        const decision = (ORDER_DECISIONS as readonly unknown[]).includes(row.decision) ? (row.decision as OrderClaim["decision"]) : null;
        if (!orderId || !plan || !decision || (row.layer !== "engine" && row.layer !== "scene")) continue;
        out.push({
            orderId,
            userId: row.user_id as string,
            animalId: row.animal_id as string,
            island: row.island,
            nonce: row.nonce as string,
            slot: int(row.slot),
            slotRank: int(row.slot_rank),
            speciesProfileId: typeof row.species_profile_id === "string" && UUID.test(row.species_profile_id) ? row.species_profile_id : null,
            decision,
            layer: row.layer,
            plan,
            // (switch ark_kept_orders: these keys are there only while it lets this person in)
            ...(row.kept === true ? {kept: true as const} : {}),
            ...(row.report_unshown === true ? {reportUnshown: true as const} : {}),
            ...(typeof row.asked_ms === "number" && Number.isFinite(row.asked_ms) ? {askedMs: row.asked_ms} : {}),
            ...(typeof row.origin === "string" && /^[a-z_]{1,24}$/.test(row.origin) ? {origin: row.origin} : {}),
            ...(typeof row.container === "string" && row.container.length <= 80 ? {container: row.container} : {}),
            // (lane SERVER-MENTIONS, app 20270226130000: where the animal the plan is aimed at lives; absent on every other row)
            ...(readClaimTarget(row.target) ? {target: readClaimTarget(row.target)!} : {}),
            // (Owner 2026-12-26, app 20270298993000: in an open danger, who hunts it; absent on every other row)
            ...(readClaimHunter(row.hunter) ? {hunter: readClaimHunter(row.hunter)!} : {})
        });
    }
    return out;
}

/** (lane SERVER-MENTIONS) A claim row's `target` ({animal_id, species_profile_id, slot, slot_rank, zone, slug}), or null when absent or bad. */
export function readClaimTarget(t: unknown): OrderClaim["target"] | null {
    if (!isObj(t) || typeof t.animal_id !== "string" || !UUID.test(t.animal_id)) return null;
    const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);
    const word = (v: unknown, re: RegExp) => (typeof v === "string" && re.test(v) ? v : null);
    return {
        animalId: t.animal_id.toLowerCase(),
        speciesProfileId: typeof t.species_profile_id === "string" && UUID.test(t.species_profile_id) ? t.species_profile_id : null,
        slot: int(t.slot),
        slotRank: int(t.slot_rank),
        zone: word(t.zone, /^[a-z_]{1,24}$/),
        slug: word(t.slug, /^[a-z0-9][a-z0-9_-]{0,59}$/)
    };
}

/** A claim row's `hunter` (a `target`, and `d`, `x`, `z`: how far off the engine measured it and where it hunts), or null when absent or bad. */
export function readClaimHunter(h: unknown): OrderClaim["hunter"] | null {
    const who = readClaimTarget(h);
    if (!who || !isObj(h)) return null;
    const metres = (v: unknown, most: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= most ? v : null);
    const d = metres(h.d, 1000);
    return {...who, d: d !== null && d >= 0 ? d : null, x: metres(h.x, 5000), z: metres(h.z, 5000)};
}

/**
 * Order replays (lane R1): `ark_live_order_result_v1`'s answer, `{ok: true, outcome, replay}` or `{ok: false, code}` (`off`
 * while the app switch `ark_order_replays` is off: nothing was written). Anything else throws.
 */
export function readOrderResult(r: unknown): SinkAnswer {
    if (!isObj(r) || typeof r.ok !== "boolean") throw new Error("ark_live_order_result_v1: not its shape");
    if (!r.ok) return {ok: false, code: (str(r.code) ?? "refused").slice(0, 40)};
    return {ok: true, outcome: str(r.outcome), replay: str(r.replay)};
}

export class PgStore implements Store, ReplaySink {
    /** Calls by outcome, and when one last answered (for /health and /stats). */
    readonly counters = {starts: 0, heartbeats: 0, ends: 0, behaviours: 0, failures: 0};
    lastAnswerAt = 0;

    constructor(private readonly query: Query, private readonly log?: (line: string) => void, private readonly now: () => number = Date.now) {}

    private async one(name: string, text: string, params: Param[]): Promise<unknown> {
        try {
            const rows = await this.query(text, params);
            this.lastAnswerAt = this.now();
            return rows[0]?.r ?? null;
        } catch (error) {
            this.counters.failures++;
            // (The message is the driver's: a code and a sentence, never the connection string or the parameters.)
            throw new Error(`${name}: ${String((error as Error).message).slice(0, 160)}`);
        }
    }

    async start(args: {nonce: string; sessionId: string; userId: string; animalId: string; island: IslandId; client: ClientKind | null; appVersion: string | null; move: string | null}): Promise<StartResult> {
        this.counters.starts++;
        const r = await this.one(
            "ark_live_start_v1",
            "select public.ark_live_start_v1($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text, $7::text, $8::text) as r",
            [args.nonce, args.sessionId, args.userId, args.animalId, args.island, args.client, args.appVersion, args.move]
        );
        return readStart(r, this.log);
    }

    async heartbeat(beats: Beat[]): Promise<HeartbeatResult> {
        this.counters.heartbeats++;
        const r = await this.one("ark_live_heartbeat_v1", "select public.ark_live_heartbeat_v1($1::jsonb) as r", [new Json(beats)]);
        return readHeartbeat(r);
    }

    /** One round trip (for /health): whether the pooler answers as the role. Never throws. */
    async ping(): Promise<boolean> {
        try {
            const rows = await this.query("select 1 as r", []);
            this.lastAnswerAt = this.now();
            return rows[0]?.r === 1;
        } catch {
            this.counters.failures++;
            return false;
        }
    }

    async end(sessionId: string, reason: EndReason, stats: SessionStats): Promise<void> {
        this.counters.ends++;
        const r = await this.one("ark_live_end_v1", "select public.ark_live_end_v1($1::uuid, $2::text, $3::jsonb) as r", [sessionId, reason, new Json(stats)]);
        if (!isObj(r) || r.ok !== true) this.log?.(`end ${sessionId}: ${isObj(r) ? String(r.reason).slice(0, 40) : "no answer"}`);
    }

    /** Animal Bond: claim this island's autopilot intents (none while `ark_intent_autopilot` is off). A failed call throws. */
    async autopilotClaim(island: IslandId, limit: number): Promise<AutopilotClaim[]> {
        const r = await this.one("ark_live_autopilot_claim_v1", "select public.ark_live_autopilot_claim_v1($1::text, $2::int) as r", [island, Math.max(1, Math.min(20, Math.floor(limit)))]);
        return readAutopilotClaims(r);
    }

    /** Orders: claim this island's newly judged orders (none while `ark_orders` is off). A failed call throws. */
    async orderClaim(island: IslandId, limit: number): Promise<OrderClaim[]> {
        const r = await this.one("ark_live_order_claim_v1", "select public.ark_live_order_claim_v1($1::text, $2::int) as r", [island, Math.max(1, Math.min(20, Math.floor(limit)))]);
        return readOrderClaims(r);
    }

    async orderUnshown(orderId: string): Promise<void> {
        await this.one("ark_live_order_unshown_v1", "select public.ark_live_order_unshown_v1($1::bigint) as r", [orderId]);
    }

    /** Live gatherings (lane GATHER-LIVE): claim this island's fresh gatherings (each once). A failed call throws. */
    async gatheringClaim(island: IslandId, limit: number): Promise<GatherClaim[]> {
        const r = await this.one("ark_live_gathering_claim_v1", "select public.ark_live_gathering_claim_v1($1::text, $2::int) as r", [island, Math.max(1, Math.min(10, Math.floor(limit)))]);
        return readGatherClaims(r);
    }

    /** Live gatherings: arrivals, members that could not come, the end (`ark_live_gathering_report_v1`). A failed call throws. */
    async gatheringReport(gatheringId: string, report: GatherReport): Promise<void> {
        await this.one("ark_live_gathering_report_v1", "select public.ark_live_gathering_report_v1($1::uuid, $2::jsonb) as r", [gatheringId, new Json(report)]);
    }

    /** Live gatherings: the circle's times of those being acted (`ark_live_gathering_state_v1`). A failed call throws. */
    async gatheringState(ids: string[]): Promise<Array<{gatheringId: string; status: string | null; circleFrom: number | null; circleTo: number | null; waitS: number}>> {
        const r = await this.one("ark_live_gathering_state_v1", "select public.ark_live_gathering_state_v1(array(select jsonb_array_elements_text($1::jsonb))::uuid[]) as r", [new Json(ids.slice(0, 20))]);
        const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && Number.isFinite(Number(v)) ? Number(v) : null);
        return (Array.isArray(r) ? r : []).flatMap((x) => (isObj(x) && typeof x.gathering_id === "string" ? [{gatheringId: x.gathering_id, status: str(x.status) ?? null, circleFrom: n(x.circle_from), circleTo: n(x.circle_to), waitS: n(x.wait_s) ?? 90}] : []));
    }

    /**
     * Order replays (lane R1): the order session's real result (did, how it ended) and its replay file (base64 of the
     * gzip, its SHA-256) for the order row. The database checks the session holds this order. A failed call throws.
     */
    async orderResult(sessionId: string, orderId: string, result: OrderResult, replay: ReplayUpload | null): Promise<SinkAnswer> {
        const r = await this.one("ark_live_order_result_v1", "select public.ark_live_order_result_v1($1::uuid, $2::bigint, $3::jsonb, $4::text, $5::text) as r", [sessionId, orderId, new Json(result), replay?.base64 ?? null, replay?.sha256 ?? null]);
        return readOrderResult(r);
    }

    /**
     * (lane ORDER-EXPERIENCE) One beat of an order session as it happens, for the owner's card (`ark_live_order_beat_v1`; `off` while
     * the app switch `ark_order_story` is off). The database checks the session holds this order. A failed call throws.
     */
    async liveBeat(sessionId: string, orderId: string, beat: LiveBeat): Promise<SinkAnswer> {
        const r = await this.one("ark_live_order_beat_v1", "select public.ark_live_order_beat_v1($1::uuid, $2::bigint, $3::jsonb) as r", [sessionId, orderId, new Json(beat)]);
        if (!isObj(r) || typeof r.ok !== "boolean") throw new Error("ark_live_order_beat_v1: not its shape");
        return r.ok ? {ok: true} : {ok: false, code: (str(r.code) ?? "refused").slice(0, 40)};
    }

    /** M2's behaviour put (contract §3.2): `{ok}` or `{ok: false, code}` (M2's field; `reason` read too); anything else, or a failed call, throws. */
    async behaviour(sessionId: string, behaviour: Behaviour, release: string): Promise<BehaviourResult> {
        this.counters.behaviours++;
        const r = await this.one("ark_live_behaviour_v1", "select public.ark_live_behaviour_v1($1::uuid, $2::text, $3::text) as r", [sessionId, behaviour, release]);
        if (!isObj(r) || typeof r.ok !== "boolean") throw new Error("ark_live_behaviour_v1: not its shape");
        return r.ok ? {ok: true} : {ok: false, reason: (str(r.code) ?? str(r.reason) ?? "refused").slice(0, 40)};
    }
}
