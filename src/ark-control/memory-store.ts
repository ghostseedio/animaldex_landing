/**
 * An in-memory `Store` for local runs and tests: M1's rules (`ark_live_start_v1`, `ark_live_heartbeat_v1`,
 * `ark_live_end_v1`; contract §3.1) without a database. Single-use tickets minted here, one lock per animal and one per
 * person with a 30 s expiry, D3 (20 min sessions, a 10 min cooldown after a full one, 60 min per animal per real day),
 * and the presence label each start and heartbeat answers. The start matches the ticket before it asks access, as M1
 * must: an unknown or spent ticket answers `used` whatever the switch, and a real ticket refused `off` stays unspent.
 * M2's behaviour put (`ark_live_behaviour_v1`: a live session holding its lock, one of each kind a real minute) too.
 *
 * Never used in production: `ark-control` talks to the database there (`ark-control/store-pg.ts`, lane PC-LIVE-SERVER),
 * and fails closed without it.
 */

import type {IslandId} from "@/ark-control/islands";
import type {AutopilotClaim, Beat, BehaviourResult, EndReason, HeartbeatResult, OrderClaim, SessionStats, StartResult, Store, StoreAnimal} from "@/ark-control/room";
import type {Behaviour, ClientKind, ControlDeniedReason, ReleaseReason} from "@/ark-control/protocol";
import {COOLDOWN_S, DAY_LIMIT_S, LOCK_TTL_S, SESSION_LIMIT_S} from "@/ark-control/session";
import {signTicket} from "@/ark-control/ticket";

/** `voyage_animals.status` as M1 reads it. */
export type MemoryStatus = "present" | "egg" | "recovering" | "moved_zoo" | "rehomed" | "to_market" | "dead";

export type MemoryAnimal = Omit<StoreAnimal, "label" | "named"> & {owners: string[]; status?: MemoryStatus; carried?: boolean};

export type MemorySession = {
    id: string;
    userId: string;
    animalId: string;
    island: IslandId;
    startedAt: number;
    endedAt: number | null;
    reason: ReleaseReason | null;
    stats: SessionStats | null;
    client: ClientKind | null;
    appVersion: string | null;
    /** Animal Bond: started from an autopilot claim's ticket (`voyage_control_sessions.autopilot`), with its intent. */
    autopilot?: {intentId: string};
    /** Orders (lane orders-scene): started from an order claim's ticket, with its order. */
    order?: {orderId: string};
};

type Lock = {sessionId: string; userId: string; island: IslandId; area: string | null; enclosure: string | null; expiresAt: number; pose: Omit<Beat, "session"> | null};

export class MemoryStore implements Store {
    readonly animals = new Map<string, MemoryAnimal>();
    /** By animal: one controller per animal (the user key is checked by scan). */
    readonly locks = new Map<string, Lock>();
    readonly sessions = new Map<string, MemorySession>();
    readonly tickets = new Map<string, {userId: string; animalId: string; island: IslandId; expiresAt: number; redeemed: boolean; /** Animal Bond: an autopilot claim's ticket. */ intentId?: string; /** Orders: an order claim's ticket. */ orderId?: string}>();
    /** Animal Bond autopilot (tests, development): app_feature_flags `ark_intent_autopilot`, and the intents waiting to be claimed. */
    autopilotOn = false;
    readonly autopilotWaiting: Array<Omit<AutopilotClaim, "nonce" | "slot" | "slotRank" | "speciesProfileId">> = [];
    /** Animal Bond: intents the engine voided (`intent_void`); a live autopilot session on one is told so by its next beat. */
    readonly autopilotVoided = new Set<string>();
    /** Orders (tests, development): app_feature_flags `ark_orders`, the judged orders waiting to be claimed, and those voided. */
    ordersOn = false;
    readonly ordersWaiting: Array<Omit<OrderClaim, "nonce" | "slot" | "slotRank" | "speciesProfileId">> = [];
    readonly ordersVoided = new Set<string>();
    /** Orders the room said it could not show (`ark_live_order_unshown_v1`). */
    readonly ordersUnshown: string[] = [];
    /** Each person's presence label (decision 531; `voyage_control_presence`). Absent: a bare "Voyager". */
    readonly presence = new Map<string, {label: string; named: boolean}>();
    /** `voyage_config.player_control`. */
    on = true;
    /** Fail every call (the store-down tests). */
    down = false;
    /** M2's behaviour acts as recorded (`voyage_player_acts` rows of kind `behaviour`; `kind` is the behaviour id). */
    readonly behaviours: Array<{sessionId: string; animalId: string; island: IslandId; kind: Behaviour; release: string; at: number}> = [];
    /** M2's `voyage_player_rests` (decision 554): each animal's lock pose when its lock went, overwritten by the next. */
    readonly rests = new Map<string, {x: number; z: number; y: number; mode: string; yaw?: number}>();

    constructor(private readonly now: () => number) {}

    addAnimal(animal: MemoryAnimal): void {
        this.animals.set(animal.id, animal);
    }

    presenceOf(userId: string): {label: string; named: boolean} {
        return this.presence.get(userId) ?? {label: "Voyager", named: false};
    }

    /** Mint a ticket the way `voyage_control_ticket_v1` does (development and tests only). */
    async mint(userId: string, animalId: string, island: IslandId, keyBase64: string, nonce?: string): Promise<{ok: true; ticket: string} | {ok: false; reason: ControlDeniedReason}> {
        const refusal = this.refusal(userId, animalId);
        if (refusal) return {ok: false, reason: refusal};
        const n = nonce ?? (globalThis as {crypto: Crypto & {randomUUID: () => string}}).crypto.randomUUID();
        const exp = Math.floor(this.now() / 1000) + 120;
        this.tickets.set(n, {userId, animalId, island, expiresAt: exp * 1000, redeemed: false});
        return {ok: true, ticket: await signTicket({user: userId, animal: animalId, island, exp, nonce: n}, keyBase64)};
    }

    private dayStart(ms: number): number {
        return Math.floor(ms / 86_400_000) * 86_400_000;
    }

    /** Seconds used today on this animal, and whether a cooldown is on (after a full 20 min session, for 10 min). */
    quota(userId: string, animalId: string): {dayUsed: number; cooldown: boolean} {
        const now = this.now();
        const day = this.dayStart(now);
        let dayUsed = 0;
        let cooldown = false;
        for (const s of Array.from(this.sessions.values())) {
            if (s.animalId !== animalId) continue;
            const end = s.endedAt ?? now;
            const from = Math.max(s.startedAt, day);
            if (end > from) dayUsed += (end - from) / 1000;
            if (s.userId === userId && s.endedAt && s.reason === "session_limit" && now - s.endedAt < COOLDOWN_S * 1000) cooldown = true;
        }
        return {dayUsed, cooldown};
    }

    private lockOfUser(userId: string): [string, Lock] | null {
        for (const entry of Array.from(this.locks)) if (entry[1].userId === userId) return entry;
        return null;
    }

    /** `voyage_control_refusal`, in M1's order (the gate's off; then the animal's; then the quota; then the locks). */
    private refusal(userId: string, animalId: string, move: string | null = null): ControlDeniedReason | null {
        if (!this.on) return "off";
        const animal = this.animals.get(animalId);
        if (!animal || !animal.owners.includes(userId)) return "not_yours";
        const status = animal.status ?? "present";
        if (status === "egg") return "egg";
        if (status === "recovering") return "lying_up";
        if (status !== "present") return "gone";
        if (animal.carried) return "carried";
        if (move === "sessile") return "sessile";
        const quota = this.quota(userId, animalId);
        if (quota.cooldown) return "cooldown";
        if (quota.dayUsed >= DAY_LIMIT_S) return "daily_limit";
        const now = this.now();
        const lock = this.locks.get(animalId);
        // (Animal Bond: an autopilot's lock never refuses a human; ark-control ends the autopilot before the human's start.)
        if (lock && lock.expiresAt > now && lock.userId !== userId && !this.isAutopilot(lock.sessionId)) return "busy";
        const mine = this.lockOfUser(userId);
        if (mine && mine[0] !== animalId && mine[1].expiresAt > now && !this.isAutopilot(mine[1].sessionId)) return "other_animal";
        return null;
    }

    /**
     * `ark_live_autopilot_claim_v1` (CONTRACT amendment bond-live 02:30), for tests and development: nothing while the
     * switch is off; else up to `limit` waiting intents on this island whose owner may control the animal now, each with
     * a fresh ticket.
     */
    async autopilotClaim(island: IslandId, limit: number): Promise<AutopilotClaim[]> {
        if (this.down) throw new Error("store down");
        if (!this.autopilotOn) return [];
        const out: AutopilotClaim[] = [];
        for (let i = 0; i < this.autopilotWaiting.length && out.length < limit; ) {
            const w = this.autopilotWaiting[i];
            if (w.island !== island) {
                i++;
                continue;
            }
            this.autopilotWaiting.splice(i, 1);
            if (this.refusal(w.userId, w.animalId)) continue;
            const nonce = (globalThis as {crypto: Crypto & {randomUUID: () => string}}).crypto.randomUUID();
            this.tickets.set(nonce, {userId: w.userId, animalId: w.animalId, island, expiresAt: this.now() + 120_000, redeemed: false, intentId: w.intentId});
            const animal = this.animals.get(w.animalId);
            out.push({...w, nonce, slot: animal?.slot ?? null, slotRank: animal?.slot_rank ?? null, speciesProfileId: animal?.species_profile_id ?? null});
        }
        return out;
    }

    /**
     * `ark_live_order_claim_v1` (the orders-scene amendment), for tests and development: nothing while `ark_orders` is
     * off; else up to `limit` waiting orders on this island whose owner may control the animal now (an order session of
     * the same person or animal does not stop it: the room replaces a scene-only one), each with a fresh ticket.
     */
    async orderClaim(island: IslandId, limit: number): Promise<OrderClaim[]> {
        if (this.down) throw new Error("store down");
        if (!this.ordersOn) return [];
        const out: OrderClaim[] = [];
        for (let i = 0; i < this.ordersWaiting.length && out.length < limit; ) {
            const w = this.ordersWaiting[i];
            if (w.island !== island) {
                i++;
                continue;
            }
            this.ordersWaiting.splice(i, 1);
            if (this.refusal(w.userId, w.animalId)) continue;
            const nonce = (globalThis as {crypto: Crypto & {randomUUID: () => string}}).crypto.randomUUID();
            this.tickets.set(nonce, {userId: w.userId, animalId: w.animalId, island, expiresAt: this.now() + 120_000, redeemed: false, orderId: w.orderId});
            const animal = this.animals.get(w.animalId);
            out.push({...w, nonce, slot: animal?.slot ?? null, slotRank: animal?.slot_rank ?? null, speciesProfileId: animal?.species_profile_id ?? null});
        }
        return out;
    }

    async orderUnshown(orderId: string): Promise<void> {
        if (this.down) throw new Error("store down");
        this.ordersUnshown.push(orderId);
    }

    /** Whether a session was started from an autopilot or an order claim. */
    private isAutopilot(sessionId: string): boolean {
        const s = this.sessions.get(sessionId);
        return Boolean(s?.autopilot || s?.order);
    }

    /** `voyage_control_close`: ends a session at a moment (never later than its lock's expiry); its lock goes with it. */
    private close(sessionId: string, reason: ReleaseReason, at: number, stats: SessionStats | null): boolean {
        const s = this.sessions.get(sessionId);
        const entry = Array.from(this.locks).find(([, l]) => l.sessionId === sessionId);
        if (entry) {
            this.locks.delete(entry[0]);
            // (M2's AFTER DELETE trigger on the lock: its last heartbeat pose becomes the animal's rest.)
            if (entry[1].pose) this.rests.set(entry[0], {...entry[1].pose});
        }
        if (!s || s.endedAt !== null) return false;
        s.endedAt = Math.max(Math.min(at, entry ? entry[1].expiresAt : at), s.startedAt);
        s.reason = reason;
        s.stats = stats;
        return true;
    }

    async start(args: {nonce: string; sessionId: string; userId: string; animalId: string; island: IslandId; client: ClientKind | null; appVersion: string | null; move: string | null}): Promise<StartResult> {
        if (this.down) throw new Error("store down");
        const now = this.now();
        // Single use: redeemed once, for exactly the user, animal and island it was minted for, before it expires. The
        // ticket is matched FIRST (M1's required order): asked before it, `off` against `used` would let whoever holds
        // ark_live's password test any uuid against the allow-list (decision 541).
        const ticket = this.tickets.get(args.nonce);
        if (!ticket || ticket.redeemed || ticket.expiresAt <= now || ticket.userId !== args.userId || ticket.animalId !== args.animalId || ticket.island !== args.island) return {ok: false, reason: "used"};
        // Then access: refused `off`, the ticket stays unspent until it expires.
        if (!this.on) return {ok: false, reason: "off"};
        ticket.redeemed = true;
        if (this.sessions.has(args.sessionId)) return {ok: false, reason: "used"};
        const refusal = this.refusal(args.userId, args.animalId, args.move);
        if (refusal) return {ok: false, reason: refusal};
        const animal = this.animals.get(args.animalId)!;
        if (animal.island !== args.island) return {ok: false, reason: "moved"};
        // Locks left by lost sessions are ended first; the same person on the same animal again replaces the older.
        for (const [key, lock] of Array.from(this.locks)) {
            if ((key === args.animalId || lock.userId === args.userId) && lock.expiresAt <= now) this.close(lock.sessionId, "lost", lock.expiresAt, null);
        }
        const same = this.locks.get(args.animalId);
        if (same && same.userId === args.userId) this.close(same.sessionId, "replaced", now, null);
        if (this.locks.has(args.animalId)) return {ok: false, reason: "busy"};
        if (this.lockOfUser(args.userId)) return {ok: false, reason: "other_animal"};
        const quota = this.quota(args.userId, args.animalId);
        this.sessions.set(args.sessionId, {id: args.sessionId, userId: args.userId, animalId: args.animalId, island: args.island, startedAt: now, endedAt: null, reason: null, stats: null, client: args.client, appVersion: args.appVersion, ...(ticket.intentId ? {autopilot: {intentId: ticket.intentId}} : {}), ...(ticket.orderId ? {order: {orderId: ticket.orderId}} : {})});
        this.locks.set(args.animalId, {sessionId: args.sessionId, userId: args.userId, island: animal.island, area: animal.area, enclosure: animal.enclosure, expiresAt: now + LOCK_TTL_S * 1000, pose: null});
        const {owners, status, carried, ...rest} = animal;
        void owners;
        void status;
        void carried;
        return {ok: true, animal: {...rest, ...this.presenceOf(args.userId)}, quota: {session_limit_s: SESSION_LIMIT_S, day_used_s: quota.dayUsed, day_limit_s: DAY_LIMIT_S}};
    }

    async heartbeat(beats: Beat[]): Promise<HeartbeatResult> {
        if (this.down) throw new Error("store down");
        if (beats.length > 200) throw new Error("ark_live_heartbeat_bad_beats");
        const now = this.now();
        const gone: HeartbeatResult["gone"] = [];
        const live: HeartbeatResult["live"] = [];
        let extended = 0;
        for (const beat of beats) {
            const entry = Array.from(this.locks).find(([, l]) => l.sessionId === beat.session);
            if (!entry) {
                gone.push({session: beat.session, animal: null, reason: "ended"});
                continue;
            }
            const [animalId, lock] = entry;
            // A lock that already expired is over: a late beat does not revive it.
            if (lock.expiresAt <= now) {
                this.close(beat.session, "lost", lock.expiresAt, null);
                gone.push({session: beat.session, animal: animalId, reason: "ended"});
                continue;
            }
            const animal = this.animals.get(animalId);
            const session = this.sessions.get(beat.session);
            if (!animal || !session) {
                gone.push({session: beat.session, animal: animalId, reason: "ended"});
                continue;
            }
            const reason = this.goneReason(animal, lock, session, now);
            if (reason) {
                gone.push({session: beat.session, animal: animalId, reason});
                continue;
            }
            const poseOk = Math.abs(beat.x) <= 5000 && Math.abs(beat.z) <= 5000;
            this.locks.set(animalId, {...lock, expiresAt: now + LOCK_TTL_S * 1000, pose: poseOk ? {x: beat.x, z: beat.z, y: beat.y, mode: beat.mode, yaw: beat.yaw} : lock.pose});
            extended++;
            // (Animal Bond: an autopilot whose intent was voided is named `intent_void`, but its lock is kept: the room
            // settles it where it is, then ends it. CONTRACT amendment bond-live.)
            if ((session.autopilot && this.autopilotVoided.has(session.autopilot.intentId)) || (session.order && this.ordersVoided.has(session.order.orderId))) {
                gone.push({session: beat.session, animal: animalId, reason: "intent_void"});
                continue;
            }
            live.push({session: beat.session, ...this.presenceOf(lock.userId)});
        }
        return {ok: true, on: this.on, extended, gone, live};
    }

    /** Why a beat's session must end (M1's order), or null: it goes on. */
    private goneReason(animal: MemoryAnimal, lock: Lock, session: MemorySession, now: number): string | null {
        const status = animal.status ?? "present";
        if (!this.on) return "off";
        if (status === "recovering") return "lying_up";
        if (status === "moved_zoo" || status === "rehomed" || status === "to_market") return "left";
        if (status !== "present") return "died";
        if (animal.carried) return "carried";
        if (animal.island !== lock.island || animal.area !== lock.area || animal.enclosure !== lock.enclosure) return "moved";
        if ((now - session.startedAt) / 1000 >= SESSION_LIMIT_S) return "session_limit";
        if (this.quota(lock.userId, animal.id).dayUsed >= DAY_LIMIT_S) return "daily_limit";
        return null;
    }

    async end(sessionId: string, reason: EndReason, stats: SessionStats): Promise<void> {
        if (this.down) throw new Error("store down");
        this.close(sessionId, reason, this.now(), stats);
    }

    /** M2's `ark_live_behaviour_v1`: a live session holding its lock; at most one of each id per session a real minute, 20 in all. */
    async behaviour(sessionId: string, kind: Behaviour, release: string): Promise<BehaviourResult> {
        if (this.down) throw new Error("store down");
        const now = this.now();
        const entry = Array.from(this.locks).find(([, l]) => l.sessionId === sessionId && l.expiresAt > now);
        if (!entry) return {ok: false, reason: "not_live"};
        if (!/^[a-z0-9_:.-]{1,64}$/.test(kind)) return {ok: false, reason: "not_now"};
        const recent = this.behaviours.filter((b) => b.sessionId === sessionId && now - b.at < 60_000);
        if (recent.some((b) => b.kind === kind) || recent.length >= 20) return {ok: false, reason: "cooling_down"};
        this.behaviours.push({sessionId, animalId: entry[0], island: entry[1].island, kind, release, at: now});
        return {ok: true};
    }
}
