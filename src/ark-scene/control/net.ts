/**
 * The page's side of ark-control (lane PC-SCENE-MODULES; contract §5–6, protocol v2): the socket, the shared clock's
 * offset, the controlled animals everyone sees (interpolated behind the server: `interpDelayMs`, by tier and the rate it is sent), the viewer's
 * own session (its poses out at 10 Hz, 1 Hz when still; the server's corrections back), and the act channel.
 *
 * v1's `live-layer.ts`, renamed (the scene has `live/` and `live-*.ts` for other things) and moved onto the core's
 * protocol v2 (`src/ark-control/protocol.ts`):
 * - the socket reconnects after 1, 2, 4 … 30 s, each wait jittered (half to all of it), so a room's restart is not met
 *   by every page at once; it closes while the page is hidden and opens again when it shows (a session resumes with its
 *   token within the server's grace);
 * - no NPC frames, crossing, talk or hunt messages (all dropped from v2);
 * - the act channel: `strike`, `court`, `consent`, `move`, `narrate`, `behaviour` out, each with a rising `seq`;
 *   `threat`, `outcome`, `void`, `refusal`, `court`, `narrate` and `behaviour` in, handed to the page as they come. **An outcome is shown
 *   whenever it comes** (decision 544): after a `not_now` refusal for the same `seq`, or after a release.
 *
 * No DOM beyond the socket and the page's visibility (both injectable for tests). Positions on the wire are in the
 * island's own frame; the caller moves them into the world's (`mover.ts` ControlWorld).
 */

import type {AutopilotIntent} from "@/ark-control/autopilot-intents";
import type {OrderWire} from "@/ark-control/order-wire";
import {momentBits} from "@/ark-control/moments";
import type {MomentKind} from "@/ark-scene/dung";
import {ClockSync} from "@/ark-control/clock";
import {interpDelayMs, SmoothTrack, type Drawn} from "@/ark-control/interp";
import {
    type ContestSystemName,
    decodeBinary,
    encodePing,
    encodePose,
    encodeText,
    isBehaviourId,
    parseServerText,
    POSE_FLAG,
    PROTOCOL_VERSION,
    u32ms,
    unwrapMs,
    type ClientAct,
    type ClientKind,
    type ControlDeniedReason,
    type CorrectionMessage,
    type EngineMove,
    type MeterMessage,
    type NarrateRecipe,
    type NoticeKey,
    type PageReleaseReason,
    type ReleaseReason,
    type ServerAct,
    type StartPose,
    type StrikeTarget,
    type TextToClient,
    type TextToServer,
    type Tier,
    type WirePose
} from "@/ark-control/protocol";
import type {IslandId} from "@/ark-control/islands";
import type {ControlInput} from "@/ark-control/movement";
import type {ArkEnergy} from "@/lib/ark-animal-status";

export const POSE_HZ = 10;
export const STILL_HZ = 1;
/** The clock's first pings (eight, this far apart), then one every `PING_EVERY_MS`. */
export const FIRST_PINGS = 8;
export const FIRST_PING_GAP_MS = 100;
export const PING_EVERY_MS = 10_000;
export const RETRY_MIN_MS = 1000;
export const RETRY_MAX_MS = 30_000;

/** What the socket needs of a WebSocket (the browser's; a fake in tests). */
export type SocketLike = {
    readyState: number;
    binaryType: string;
    send(data: string | ArrayBuffer): void;
    close(): void;
    onopen: ((event: unknown) => void) | null;
    onmessage: ((event: {data: unknown}) => void) | null;
    onclose: ((event: unknown) => void) | null;
    onerror?: ((event: unknown) => void) | null;
};

/** The page's visibility (the document; a fake in tests). */
export type VisibilityLike = {hidden: boolean; addEventListener(type: "visibilitychange", fn: () => void): void; removeEventListener(type: "visibilitychange", fn: () => void): void};

export type Timers = {
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
    setInterval(fn: () => void, ms: number): unknown;
    clearInterval(handle: unknown): void;
};

export type NetOptions = {
    /** The room's URL (`wss://<origin>/live/v1/live`; contract §5), without the island. */
    url: string;
    island: IslandId;
    tier: Tier;
    client?: ClientKind;
    appVersion?: string;
    socket?: (url: string) => SocketLike;
    visibility?: VisibilityLike | null;
    timers?: Timers;
    /** The device's clock (ms) and the jitter's randomness (0–1). */
    now?: () => number;
    random?: () => number;
};

export type NetStatus = "connecting" | "open" | "closed" | "slow" | "hidden";

/** The viewer's own session, as the server started it. */
export type OwnSession = {animalId: string; slug: string; sessionId: string; idx: number; start: StartPose; sessionLeft: number; dayLeft: number; stamina: number; /** PC-FEEL item 6: where its canopy range is built round (the server's `rangeAt`; absent from an older server). */ rangeAt?: {x: number; z: number}; /** PC-FEEL (ARK-FOOD): its prey detection range (m), from the session check. */ searchM?: number; /** The server knows its hunger (control-ok's `hunger`): the METER's HUNGRY flag is its Fed. */ hunger?: boolean; /** Lane SURFACES: its energy on the island clock when the server knows its kind's activity (control-ok's `energy`). */ energy?: ArkEnergy; /** PLAY: not grown yet (control-ok's `young`). */ young?: boolean; /** CHALLENGE: its kind's males contest for females (control-ok's `contest`). */ contest?: ContestSystemName; /** SENSES (owner 12-04): the engine's sense switches (control-ok's `senses`); absent: all off. */ senses?: {wind: boolean; trails: boolean; calls: boolean}; /** BITE (app DECISIONS 639): control-ok's `bite` and a female's `hosts`. */ bite?: "female" | "male"; hosts?: string[]; /** SWAT (app DECISIONS 641): control-ok's `swat` and the island's mosquito kinds. */ swat?: boolean; swatKinds?: string[]};

/** A controlled animal in this socket's area of interest, and who is exploring with it (contract §7). */
export type ControlledAnimal = {idx: number; animalId: string; slug: string; island: IslandId; label: string; named: boolean; /** Animal Bond: an autopilot session's intent ("Heading to water"); absent: a player steers it. */ goal?: AutopilotIntent; /** Orders (lane orders-scene): an order session's beat now (`order-wire.ts`); absent: none. */ order?: OrderWire};

export type NetEvents = {
    onStatus?: (status: NetStatus) => void;
    /** The shared clock's offset (ms; server ≈ device + offset): the scene's `setArkClockOffset`. */
    onClock?: (offsetMs: number) => void;
    /** Control began (or resumed): the page starts its mover from `start`. */
    onControl?: (session: OwnSession) => void;
    onDenied?: (reason: ControlDeniedReason) => void;
    onReleased?: (reason: ReleaseReason) => void;
    onCorrection?: (correction: CorrectionMessage) => void;
    onMeter?: (meter: MeterMessage) => void;
    onNotice?: (key: NoticeKey) => void;
    /** The controlled animals in view changed (joined, left, a presence label changed). */
    onControlled?: (animals: ReadonlyMap<string, ControlledAnimal>) => void;
    /** The act channel, as it comes (the page decides what to show). */
    onAct?: (act: ServerAct) => void;
};

const OPEN = 1;

export class ControlNet {
    private ws: SocketLike | null = null;
    private readonly clock = new ClockSync();
    private epochBase = 0;
    private unit = 0.01;
    private status: NetStatus = "connecting";
    private readonly byIdx = new Map<number, ControlledAnimal>();
    private readonly byId = new Map<string, ControlledAnimal>();
    private readonly tracks = new Map<string, SmoothTrack>();
    /** The snapshot rate the room's welcome said (Hz): the buffer is sized from it (`interpDelayMs`). */
    private rate: number | null = null;
    private retry = 0;
    private retryTimer: unknown = null;
    private pingTimer: unknown = null;
    private readonly firstPings: unknown[] = [];
    private disposed = false;
    private pendingStart: {ticket: string; start: StartPose} | null = null;
    private own: (OwnSession & {resumeToken: string; seq: number; lastSent: number}) | null = null;
    /** PC-FEEL (egg raids): the kinds whose eggs its animal may raid (the room's `eggs`), or none. */
    private eggs: readonly string[] = [];

    /** The kinds whose eggs its animal may raid, as the server said (empty: none, or not said). */
    eggKinds(): readonly string[] {
        return this.eggs;
    }
    private actSeq = 0;
    readonly timers: Timers;
    private readonly now: () => number;
    private readonly random: () => number;
    private readonly onVisibility = () => this.visibilityChanged();

    constructor(private readonly o: NetOptions, private readonly events: NetEvents = {}) {
        this.timers = o.timers ?? {setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>)};
        this.now = o.now ?? (() => Date.now());
        this.random = o.random ?? Math.random;
        o.visibility?.addEventListener("visibilitychange", this.onVisibility);
        if (o.visibility?.hidden) this.setStatus("hidden");
        else this.connect();
    }

    // MARK: The socket

    private connect(): void {
        if (this.disposed || this.ws) return;
        const url = `${this.o.url.replace(/\/+$/, "")}?island=${this.o.island}`;
        let ws: SocketLike;
        try {
            ws = this.o.socket ? this.o.socket(url) : (new WebSocket(url) as unknown as SocketLike);
        } catch {
            this.setStatus("closed");
            this.scheduleRetry();
            return;
        }
        ws.binaryType = "arraybuffer";
        this.ws = ws;
        this.setStatus("connecting");
        ws.onopen = () => {
            this.retry = 0;
            this.sendText({t: "hello", proto: PROTOCOL_VERSION, island: this.o.island, tier: this.o.tier, client: this.o.client, appVersion: this.o.appVersion, pitch: true});
            for (let i = 0; i < FIRST_PINGS; i++) this.firstPings.push(this.timers.setTimeout(() => this.ping(), i * FIRST_PING_GAP_MS));
            this.pingTimer = this.timers.setInterval(() => this.ping(), PING_EVERY_MS);
        };
        ws.onmessage = (event) => this.onMessage(event.data);
        ws.onclose = () => this.closed(ws);
    }

    private closed(ws: SocketLike): void {
        if (this.ws !== ws) return;
        this.stopTimers();
        this.ws = null;
        // (The controlled animals fade back to their own lives meanwhile: nothing stale is drawn.)
        this.byIdx.clear();
        this.byId.clear();
        this.tracks.clear();
        this.events.onControlled?.(this.byId);
        if (this.disposed) return;
        if (this.o.visibility?.hidden) {
            this.setStatus("hidden");
            return;
        }
        this.setStatus("closed");
        this.scheduleRetry();
    }

    /** The next try: 1, 2, 4 … 30 s, each jittered between half and all of it. */
    retryDelay(attempt: number): number {
        const full = Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** Math.min(attempt, 5));
        return Math.round(full * (0.5 + 0.5 * this.random()));
    }

    private scheduleRetry(): void {
        if (this.disposed || this.retryTimer !== null) return;
        const wait = this.retryDelay(this.retry++);
        this.retryTimer = this.timers.setTimeout(() => {
            this.retryTimer = null;
            if (!this.o.visibility?.hidden) this.connect();
        }, wait);
    }

    private stopTimers(): void {
        if (this.pingTimer !== null) this.timers.clearInterval(this.pingTimer);
        this.pingTimer = null;
        for (const t of this.firstPings) this.timers.clearTimeout(t);
        this.firstPings.length = 0;
    }

    /** Hidden: the socket closes (a session resumes on return, within the server's grace); shown: it opens again. */
    private visibilityChanged(): void {
        if (this.disposed) return;
        if (this.o.visibility?.hidden) {
            if (this.retryTimer !== null) this.timers.clearTimeout(this.retryTimer);
            this.retryTimer = null;
            const ws = this.ws;
            this.setStatus("hidden");
            if (ws) {
                try {
                    ws.close();
                } catch {
                    // (Already closing.)
                }
                this.closed(ws);
            }
            return;
        }
        this.retry = 0;
        this.connect();
    }

    private setStatus(status: NetStatus): void {
        if (status === this.status) return;
        this.status = status;
        this.events.onStatus?.(status);
    }

    statusNow(): NetStatus {
        return this.status;
    }

    /** Open and its clock good enough to steer by. */
    available(): boolean {
        return this.status === "open";
    }

    private sendText(message: TextToServer): boolean {
        if (this.ws?.readyState !== OPEN) return false;
        this.ws.send(encodeText(message));
        return true;
    }

    private ping(): void {
        if (this.ws?.readyState === OPEN) this.ws.send(encodePing(u32ms(this.now())));
    }

    // MARK: In

    private onMessage(data: unknown): void {
        if (typeof data === "string") {
            const m = parseServerText(data);
            if (m) this.onText(m);
            return;
        }
        if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) return;
        const d = decodeBinary(data as ArrayBuffer | ArrayBufferView, this.unit);
        if (!d) return;
        const nowClient = this.now();
        switch (d.type) {
            case "pong": {
                const c0 = unwrapMs(d.c0, nowClient);
                const sAbs = this.epochBase + unwrapMs(d.s, nowClient - this.epochBase);
                this.clock.add(c0, sAbs, nowClient);
                const offset = this.clock.offset(nowClient);
                if (offset !== null) this.events.onClock?.(offset);
                if (this.status === "open" || this.status === "slow") this.setStatus(this.clock.tooSlow(nowClient) ? "slow" : "open");
                return;
            }
            case "snapshot": {
                const tick = this.epochBase + unwrapMs(d.snapshot.tick, this.serverNow() - this.epochBase);
                for (const e of d.snapshot.entities) {
                    const who = this.byIdx.get(e.idx);
                    if (!who) continue;
                    let track = this.tracks.get(who.animalId);
                    if (!track) this.tracks.set(who.animalId, (track = new SmoothTrack()));
                    track.push({t: tick, x: e.x, y: e.y, z: e.z, yaw: e.yaw, roll: e.roll, speed: e.speed, mode: e.mode, clip: e.clip, phase: e.phase, flags: e.flags, ...(e.pitch !== undefined ? {pitch: e.pitch} : {})});
                }
                return;
            }
            case "correction":
                if (this.own) this.events.onCorrection?.(d.correction);
                return;
            case "meter":
                this.events.onMeter?.(d.meter);
                return;
            default:
                return;
        }
    }

    private onText(m: TextToClient): void {
        switch (m.t) {
            case "welcome":
                this.epochBase = m.epochBase;
                this.unit = m.unit;
                this.rate = m.rate;
                this.setStatus("open");
                // A controller back from a drop resumes its session; a start asked before the socket opened goes now.
                if (this.own) this.sendText({t: "resume", sessionId: this.own.sessionId, token: this.own.resumeToken});
                else if (this.pendingStart) this.sendText({t: "control", ticket: this.pendingStart.ticket, start: this.pendingStart.start});
                return;
            case "joined": {
                const animal: ControlledAnimal = {idx: m.idx, animalId: m.animalId, slug: m.slug, island: m.island, label: m.label, named: m.named, ...(m.goal ? {goal: m.goal} : {}), ...(m.order ? {order: m.order} : {})};
                this.byIdx.set(m.idx, animal);
                this.byId.set(m.animalId, animal);
                this.events.onControlled?.(this.byId);
                return;
            }
            case "left": {
                const who = this.byIdx.get(m.idx);
                this.byIdx.delete(m.idx);
                if (who) {
                    this.byId.delete(who.animalId);
                    this.tracks.delete(who.animalId);
                    this.events.onControlled?.(this.byId);
                }
                return;
            }
            case "presence": {
                const who = this.byIdx.get(m.idx);
                if (!who) return;
                const next = {...who, label: m.label, named: m.named, ...(m.goal ? {goal: m.goal} : {}), ...(m.order ? {order: m.order} : {})};
                this.byIdx.set(m.idx, next);
                this.byId.set(next.animalId, next);
                this.events.onControlled?.(this.byId);
                return;
            }
            case "control-ok": {
                this.pendingStart = null;
                const resumed = this.own?.sessionId === m.sessionId;
                this.own = {animalId: m.animalId, slug: m.slug, sessionId: m.sessionId, idx: m.idx, start: m.start, sessionLeft: m.sessionLeft, dayLeft: m.dayLeft, stamina: m.stamina, rangeAt: m.rangeAt, searchM: m.searchM, hunger: m.hunger === true, energy: m.energy, young: m.young === true, contest: m.contest, senses: m.senses, bite: m.bite, hosts: m.hosts, swat: m.swat === true, swatKinds: m.swatKinds, resumeToken: m.resumeToken, seq: resumed ? this.own!.seq : 0, lastSent: 0};
                this.events.onControl?.(this.ownSession()!);
                return;
            }
            case "control-denied":
                if (this.pendingStart) {
                    this.pendingStart = null;
                    this.events.onDenied?.(m.reason);
                } else if (this.own) {
                    // The resume failed: the session ended while away.
                    this.own = null;
                    this.events.onReleased?.("lost");
                }
                return;
            case "released":
                this.own = null;
                this.events.onReleased?.(m.reason);
                return;
            case "notice":
                this.events.onNotice?.(m.key);
                return;
            case "eggs":
                // (PC-FEEL egg raids: the kinds whose eggs it may raid, the session check's, just after control-ok.)
                this.eggs = m.kinds;
                return;
            case "act":
                this.events.onAct?.(m);
                return;
            default:
                return;
        }
    }

    // MARK: Clock

    /** Server epoch ms now (the device's clock until the first pong). */
    serverNow(): number {
        const now = this.now();
        return this.clock.serverNow(now) ?? now;
    }

    rtt(): number | null {
        return this.clock.rtt();
    }

    // MARK: Control

    /** Ask to control an animal with a ticket (`/api/ark/control-ticket`), from where it is now (the island's frame). */
    startControl(ticket: string, start: StartPose): void {
        this.pendingStart = {ticket, start};
        this.sendText({t: "control", ticket, start});
    }

    /** Let go (decision 540: `reason` is the page's, absent = `player`). */
    release(reason?: PageReleaseReason): void {
        this.pendingStart = null;
        this.sendText(reason && reason !== "player" ? {t: "release", reason} : {t: "release"});
    }

    ownSession(): OwnSession | null {
        const own = this.own;
        return own ? {animalId: own.animalId, slug: own.slug, sessionId: own.sessionId, idx: own.idx, start: own.start, sessionLeft: own.sessionLeft, dayLeft: own.dayLeft, stamina: own.stamina, ...(own.rangeAt ? {rangeAt: own.rangeAt} : {}), ...(own.searchM ? {searchM: own.searchM} : {}), ...(own.hunger ? {hunger: true} : {}), ...(own.energy ? {energy: own.energy} : {}), ...(own.young ? {young: true} : {}), ...(own.contest ? {contest: own.contest} : {}), ...(own.senses ? {senses: own.senses} : {}), ...(own.bite ? {bite: own.bite} : {}), ...(own.hosts ? {hosts: own.hosts} : {}), ...(own.swat ? {swat: true} : {}), ...(own.swatKinds ? {swatKinds: own.swatKinds} : {})} : null;
    }

    /** One frame of the own animal (the island's frame): its pose goes out at 10 Hz, 1 Hz when still. True when sent. */
    sendOwn(state: WirePose, input: ControlInput | null, moment: MomentKind | null = null): boolean {
        const own = this.own;
        if (!own || this.ws?.readyState !== OPEN) return false;
        const now = this.now();
        const still = state.speed < 0.05 && state.mode !== "air";
        if (now - own.lastSent < 1000 / (still ? STILL_HZ : POSE_HZ)) return false;
        own.lastSent = now;
        own.seq = (own.seq + 1) & 0xffff;
        let flags = 0;
        if (input?.run) flags |= POSE_FLAG.RUN;
        if (input?.stalk) flags |= POSE_FLAG.STALK;
        if (input?.sprint) flags |= POSE_FLAG.SPRINT;
        if (still) flags |= POSE_FLAG.STILL;
        // (Resume14 item 5c: held for a moment; the server takes it only when one is due for it now: `moments.ts`.)
        const bits = momentBits(moment);
        if (bits.dung) flags |= POSE_FLAG.MOMENT_DUNG;
        if (bits.urine) flags |= POSE_FLAG.MOMENT_URINE;
        this.ws.send(encodePose({...state, seq: own.seq, t: this.serverNow() - this.epochBase, flags}, this.unit));
        return true;
    }

    /** The camera's area of interest (the island's frame). */
    setView(x: number, z: number, r?: number): void {
        this.sendText(r === undefined ? {t: "view", x, z} : {t: "view", x, z, r});
    }

    // MARK: Acts

    private act(message: ClientAct): number | null {
        return this.sendText(message) ? ("seq" in message ? message.seq : 0) : null;
    }

    private nextSeq(): number {
        this.actSeq += 1;
        return this.actSeq;
    }

    /** A strike (the page shows nothing of it until the outcome comes: rule book §1.4). The seq, or null unsent. */
    strike(target: StrikeTarget): number | null {
        return this.own ? this.act({t: "act", act: "strike", seq: this.nextSeq(), target}) : null;
    }

    court(partnerId: string): number | null {
        return this.own ? this.act({t: "act", act: "court", seq: this.nextSeq(), partnerId}) : null;
    }

    /** CHALLENGE (app DECISIONS 614): a contest with a rival male for the female beside them. */
    challenge(rivalId: string, femaleId: string): number | null {
        return this.own ? this.act({t: "act", act: "challenge", seq: this.nextSeq(), rivalId, femaleId}) : null;
    }

    /** BITE (app DECISIONS 639): a steered female's bite of a host in reach. */
    bite(hostId: string): number | null {
        return this.own ? this.act({t: "act", act: "bite", seq: this.nextSeq(), hostId}) : null;
    }

    /** SWAT (app DECISIONS 641): a steered person's swat at a mosquito in reach. */
    swat(mosquitoId: string): number | null {
        return this.own ? this.act({t: "act", act: "swat", seq: this.nextSeq(), mosquitoId}) : null;
    }

    consent(offerId: string, accept: boolean): boolean {
        return this.own ? this.act({t: "act", act: "consent", offerId, accept}) !== null : false;
    }

    move(move: EngineMove): number | null {
        return this.own ? this.act({t: "act", act: "move", seq: this.nextSeq(), move}) : null;
    }

    narrate(recipe: NarrateRecipe): number | null {
        return this.own ? this.act({t: "act", act: "narrate", seq: this.nextSeq(), recipe}) : null;
    }

    /** One of the steered kind's own behaviours (decision 550: an id from `behavioursOf(slug)`, the buttons' list). */
    behaviour(id: string): number | null {
        return this.own && isBehaviourId(id) ? this.act({t: "act", act: "behaviour", seq: this.nextSeq(), behaviour: id}) : null;
    }

    // MARK: What the scene draws

    /** The controlled animals in view, by animal id (the own one too once the server sends it). */
    controlled(): ReadonlyMap<string, ControlledAnimal> {
        return this.byId;
    }

    /** A controlled animal's pose to draw now (the island's frame), interpolated behind the server, any jump eased (`SmoothTrack`); null with none. */
    remotePose(animalId: string): (Drawn & {island: IslandId}) | null {
        const who = this.byId.get(animalId);
        const track = who ? this.tracks.get(animalId) : null;
        if (!who || !track) return null;
        const at = track.draw(this.serverNow() - interpDelayMs(this.o.tier, this.rate));
        return at ? {...at, island: who.island} : null;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.o.visibility?.removeEventListener("visibilitychange", this.onVisibility);
        if (this.retryTimer !== null) this.timers.clearTimeout(this.retryTimer);
        this.retryTimer = null;
        this.stopTimers();
        const ws = this.ws;
        this.ws = null;
        try {
            ws?.close();
        } catch {
            // (Already closed.)
        }
        this.events.onClock?.(0);
    }
}
