/**
 * Order replays, lane R1 (~/AnimalDex-work/audits/friendship/D-replays-rendering.md §2–§3): a recorder in the live server
 * that keeps what an order session REALLY did on the Ark, so the owner can watch it back later and the order's row
 * learns the truth (the real count, and whether it was cut short and by what).
 *
 * - **What is recorded** (per order session, in memory while it runs):
 *   - every pose the room ACCEPTED (`validatePose` said yes: the hook sits in the room's accept branch, so a refused pose
 *     can never reach a file), quantised and delta-coded, at the room's 10 Hz;
 *   - each beat the viewers were told, with its time (the joined frame's first beat, then each `presence`);
 *   - the cast: the other live animals (steered or acted) within `CAST_RADIUS_M` at the start, their start poses as every
 *     page drew them, and their accepted poses while near (`CAST_HZ`), at most `CAST_MAX`; never a label, never a user id;
 *   - the environment at the start (the Ark day and the weather, `envAt`; the same pure clock every page uses);
 *   - how it ended (`end`): ran to its end, or cut short (`by`: predator | other_animal | steered | superseded | quota |
 *     timeout | engine | gone | server | weather) and the real count (`did`).
 * - **The file** (`ark-order-replay`, v1): JSON, columnar, delta-coded integers (cm, mrad, cs), gzipped (`packReplay`), its
 *   SHA-256 kept beside it. A session longer than `REPLAY_MAX_MS` keeps its first `REPLAY_HEAD_MS` and its last
 *   `REPLAY_TAIL_MS` (the settle beat), the gap marked `cut`. Bounded: `REPLAY_MAX_BYTES` gzipped, else the cast's tracks
 *   are dropped first, then the cast, then the file (the result is still written).
 * - **Where it goes** (`ReplaySink`, store-pg's `ark_live_order_result_v1`): the real result and the file, through the
 *   ark_live role (the server holds no service key). The database writes nothing while the app switch `ark_order_replays`
 *   is off and answers `off`; the recorder then records nothing for `OFF_BACKOFF_MS`.
 * - **The viewer's side** (`readReplayFile`, `decodeReplay`, `replayPoseAt`): refuses a file whose SHA-256 is not the row's;
 *   decoding and sampling are pure, so the same file plays identically every time.
 *
 * Platform-neutral (Web APIs only: CompressionStream, crypto.subtle), so a page can read the same format. The recorder
 * only OBSERVES the room: it sends no frame and changes no session (switch-off identity, src/lib/ark-autopilot-off.test.ts).
 */

import {CLIPS, MODES, type Clip, type Mode, type ReleaseReason} from "@/ark-control/protocol";
import type {Accepted} from "@/ark-control/validate";
import {AUTO_DT} from "@/ark-control/autopilot";
import {hunterHow, hunterWay, type HunterHow, type HunterPose, type OrderHunter} from "@/ark-control/order-hunter";
import {wireOrder, type OrderPlan, type OrderRun, type OrderWire} from "@/ark-control/order-plans";
import {abilitiesOf} from "@/ark-control/species";
import type {Terrain} from "@/ark-control/terrain";

// MARK: The format

export const REPLAY_FORMAT = "ark-order-replay";
export const REPLAY_VERSION = 1;
/** A replay is at most this long; a longer session keeps its first `REPLAY_HEAD_MS` and its last `REPLAY_TAIL_MS`. */
export const REPLAY_MAX_MS = 20_000;
export const REPLAY_HEAD_MS = 3_000;
export const REPLAY_TAIL_MS = REPLAY_MAX_MS - REPLAY_HEAD_MS;
/** The gzipped file's bound (the database's CHECK is the same). */
export const REPLAY_MAX_BYTES = 32_768;
/** The cast: other live animals within this of the subject, at most `CAST_MAX`, their poses at most `CAST_HZ`. */
export const CAST_RADIUS_M = 40;
export const CAST_MAX = 8;
export const CAST_HZ = 2;
/** Beats kept at most (a script has a dozen). */
export const BEATS_MAX = 64;
/** After the database answers `off`, nothing is recorded for this long. */
export const OFF_BACKOFF_MS = 60_000;
/** Caught near a steered animal (within this, in the last `CONTACT_RECENT_MS`): another owner's animal, not a predator of the wild. */
export const CONTACT_M = 8;
export const CONTACT_RECENT_MS = 2_000;

/** The quantisation: metres in cm, yaw in mrad, pitch and roll in centi-radians, speed in cm/s. */
export const REPLAY_Q = {xz: 100, y: 100, yaw: 1000, tilt: 100, speed: 100} as const;

/** Why an order session stopped short (null: it ran to its end). */
export const INTERRUPT_CAUSES = ["predator", "other_animal", "steered", "superseded", "quota", "timeout", "engine", "gone", "server", "weather", "cant"] as const;
export type InterruptCause = (typeof INTERRUPT_CAUSES)[number];

/** One pose of a track, decoded (the room's accepted pose, at its quantisation). */
export type ReplayPose = {t: number; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; speed: number; mode: Mode; clip: Clip};

/** A track as stored: each column delta-coded from the one before (the first from 0); `mode` and `clip` are list indexes. */
export type ReplayTrack = {t: number[]; x: number[]; y: number[]; z: number[]; yaw: number[]; pitch: number[]; roll: number[]; speed: number[]; mode: number[]; clip: number[]};

export type ReplayBeat = {at: number; beat: OrderWire["beat"]; s?: number; n?: number; a?: string};
export type ReplayEnv = {ark_day: number; weather: {kind: string; cloud: number; rain: number; wind: number; fog: number; storm: number} | null};
export type ReplayEnd = {reason: ReleaseReason; ran_to_end: boolean; by: InterruptCause | null; did: number; planned: number};
export type ReplayCast = {animal: string; slug: string; steered: boolean; track: ReplayTrack | null};

/** The file (v1). Times are ms from `t0` (the order's first accepted pose, the room's clock, epoch ms). */
export type ReplayFile = {
    f: typeof REPLAY_FORMAT;
    v: typeof REPLAY_VERSION;
    order: string;
    island: string;
    animal: string;
    slug: string;
    layer: "engine" | "scene";
    plan: Pick<OrderPlan, "kind" | "act" | "asked" | "count" | "give_up_at"> & {beat?: string; place?: string; display?: string};
    t0: number;
    t1: number;
    q: typeof REPLAY_Q;
    track: ReplayTrack;
    /** Ms from t0 the file skips (a long session: its head and its tail kept), or null. */
    cut: {from: number; to: number} | null;
    beats: ReplayBeat[];
    cast: ReplayCast[];
    env: ReplayEnv | null;
    end: ReplayEnd;
    /**
     * (lane SERVER-MENTIONS, additive) The animal the order was aimed at (an @mention): its id and kind, so a viewer draws it and the
     * subject's beats read toward it (a live one is in `cast` too). Absent for every other order. (lane ORDER-DISTANCE) `x`, `z`: where it
     * was when the order began (m, cm-rounded; the room's live pose of it, else its atlas home), so a viewer draws an animal with no
     * live session (an NPC) where the subject walked to.
     */
    target?: {animal: string; slug?: string; x?: number; z?: number};
    /**
     * (Owner 2026-12-26, additive) Who hunted it, in an order given in an open danger: the engine's own hunter, how far off the engine measured
     * it (`d`, m) and how it hunts here. `track`: its way set out from that danger (`order-hunter.ts`: its poses were never recorded, it has no
     * session); null: it is live itself and its real poses are in `cast`. Absent: no danger, nobody is shown.
     */
    hunter?: {animal: string; slug: string; d: number | null; how: HunterHow; track: ReplayTrack | null};
};

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
const finite = (v: number) => (Number.isFinite(v) ? v : 0);

/** A track's columns from poses (each already the room's accepted pose; a hunter's, its way), delta-coded without drift. */
export function encodeTrack(poses: ReadonlyArray<{at: number; p: Omit<HunterPose, "t">}>, t0: number): ReplayTrack {
    const tr: ReplayTrack = {t: [], x: [], y: [], z: [], yaw: [], pitch: [], roll: [], speed: [], mode: [], clip: []};
    let t = 0, x = 0, y = 0, z = 0, pitch = 0, roll = 0, speed = 0;
    // (Yaw: the delta is taken on the circle from what the reader will have, so a spin never drifts.)
    let yaw = 0;
    for (const {at, p} of poses) {
        const qt = Math.round(at - t0);
        const qx = Math.round(finite(p.x) * REPLAY_Q.xz);
        const qy = Math.round(finite(p.y) * REPLAY_Q.y);
        const qz = Math.round(finite(p.z) * REPLAY_Q.xz);
        const dyaw = Math.round(wrap(finite(p.yaw) - yaw / REPLAY_Q.yaw) * REPLAY_Q.yaw);
        const qp = Math.round(finite(p.pitch) * REPLAY_Q.tilt);
        const qr = Math.round(finite(p.roll) * REPLAY_Q.tilt);
        const qs = Math.round(finite(p.speed) * REPLAY_Q.speed);
        tr.t.push(qt - t);
        tr.x.push(qx - x);
        tr.y.push(qy - y);
        tr.z.push(qz - z);
        tr.yaw.push(dyaw);
        tr.pitch.push(qp - pitch);
        tr.roll.push(qr - roll);
        tr.speed.push(qs - speed);
        tr.mode.push(Math.max(0, MODES.indexOf(p.mode)));
        tr.clip.push(Math.max(0, CLIPS.indexOf(p.clip)));
        t = qt; x = qx; y = qy; z = qz; yaw += dyaw; pitch = qp; roll = qr; speed = qs;
    }
    return tr;
}

/** A track's poses (pure; the same file decodes to the same poses every time). Null: not a track. */
export function decodeTrack(tr: unknown): ReplayPose[] | null {
    if (!tr || typeof tr !== "object") return null;
    const c = tr as Record<string, unknown>;
    const cols = ["t", "x", "y", "z", "yaw", "pitch", "roll", "speed", "mode", "clip"] as const;
    const n = Array.isArray(c.t) ? c.t.length : -1;
    for (const k of cols) if (!Array.isArray(c[k]) || (c[k] as unknown[]).length !== n || !(c[k] as unknown[]).every((v) => Number.isInteger(v))) return null;
    const col = (k: (typeof cols)[number]) => c[k] as number[];
    const out: ReplayPose[] = [];
    let t = 0, x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, speed = 0;
    for (let i = 0; i < n; i++) {
        t += col("t")[i];
        x += col("x")[i];
        y += col("y")[i];
        z += col("z")[i];
        yaw += col("yaw")[i];
        pitch += col("pitch")[i];
        roll += col("roll")[i];
        speed += col("speed")[i];
        const mode = MODES[col("mode")[i]];
        const clip = CLIPS[col("clip")[i]];
        if (!mode || !clip) return null;
        out.push({t, x: x / REPLAY_Q.xz, y: y / REPLAY_Q.y, z: z / REPLAY_Q.xz, yaw: wrap(yaw / REPLAY_Q.yaw), pitch: pitch / REPLAY_Q.tilt, roll: roll / REPLAY_Q.tilt, speed: speed / REPLAY_Q.speed, mode, clip});
    }
    return out;
}

/** A replay file's JSON checked and its tracks decoded, or null: not one this version reads. */
export function decodeReplay(raw: unknown): (ReplayFile & {poses: ReplayPose[]; castPoses: Array<ReplayPose[] | null>; hunterPoses?: ReplayPose[] | null}) | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as ReplayFile;
    if (r.f !== REPLAY_FORMAT || r.v !== REPLAY_VERSION || typeof r.order !== "string" || !Number.isFinite(r.t0) || !Number.isFinite(r.t1) || !Array.isArray(r.beats) || !Array.isArray(r.cast) || !r.end) return null;
    const poses = decodeTrack(r.track);
    if (!poses) return null;
    const castPoses = r.cast.map((c) => (c && c.track ? decodeTrack(c.track) : null));
    return {...r, poses, castPoses, ...(r.hunter && typeof r.hunter === "object" ? {hunterPoses: r.hunter.track ? decodeTrack(r.hunter.track) : null} : {})};
}

/**
 * Where the subject is `ms` after t0 (pure): between two accepted poses, the straight line and the short way round; before
 * the first, the first; after the last, the last; across a `cut`, the pose after it (the viewer jumps).
 */
export function replayPoseAt(poses: readonly ReplayPose[], ms: number): ReplayPose | null {
    if (!poses.length) return null;
    if (ms <= poses[0].t) return poses[0];
    const last = poses[poses.length - 1];
    if (ms >= last.t) return last;
    let lo = 0, hi = poses.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (poses[mid].t <= ms) lo = mid;
        else hi = mid;
    }
    const a = poses[lo], b = poses[hi];
    const span = b.t - a.t;
    // (A gap longer than a second is a cut or a pause: no gliding across it.)
    if (span > 1000) return ms - a.t < 150 ? a : b;
    const k = span > 0 ? (ms - a.t) / span : 0;
    const lerp = (u: number, v: number) => u + (v - u) * k;
    return {t: ms, x: lerp(a.x, b.x), y: lerp(a.y, b.y), z: lerp(a.z, b.z), yaw: wrap(a.yaw + wrap(b.yaw - a.yaw) * k), pitch: lerp(a.pitch, b.pitch), roll: lerp(a.roll, b.roll), speed: lerp(a.speed, b.speed), mode: k < 0.5 ? a.mode : b.mode, clip: k < 0.5 ? a.clip : b.clip};
}

// MARK: Packing (gzip + SHA-256, Web APIs: the server and a page alike)

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

/** A gzip stream of the platform (Node 18+, every current browser); typed here, as the project's TypeScript lib has none. */
type ByteStream = {readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>};
function gzipStream(kind: "CompressionStream" | "DecompressionStream"): ByteStream {
    const Make = (globalThis as unknown as Record<string, (new (format: string) => ByteStream) | undefined>)[kind];
    if (!Make) throw new Error(`no ${kind} here`);
    return new Make("gzip");
}

async function streamBytes(input: Uint8Array, stream: ByteStream): Promise<Uint8Array> {
    const body = new Blob([input as BlobPart]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(body).arrayBuffer());
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
    return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

/**
 * The file's bytes (gzip of its JSON) and their SHA-256. The gzip header's OS byte is set to 255 ("unknown"), so the same
 * file gives the same bytes on any machine's zlib (its mtime is already 0).
 */
export async function packReplay(file: ReplayFile): Promise<{bytes: Uint8Array; sha256: string}> {
    const bytes = await streamBytes(new TextEncoder().encode(JSON.stringify(file)), gzipStream("CompressionStream"));
    if (bytes.length > 9) bytes[9] = 0xff;
    return {bytes, sha256: await sha256Hex(bytes)};
}

/** The viewer's read: refuses bytes whose SHA-256 is not the row's (`bad_hash`), or that are not a replay (`bad_file`). */
export async function readReplayFile(bytes: Uint8Array, sha256: string): Promise<{ok: true; replay: NonNullable<ReturnType<typeof decodeReplay>>} | {ok: false; code: "bad_hash" | "bad_file"}> {
    if (!/^[0-9a-f]{64}$/.test(sha256) || (await sha256Hex(bytes)) !== sha256) return {ok: false, code: "bad_hash"};
    try {
        const json = new TextDecoder().decode(await streamBytes(bytes, gzipStream("DecompressionStream")));
        const replay = decodeReplay(JSON.parse(json));
        return replay ? {ok: true, replay} : {ok: false, code: "bad_file"};
    } catch {
        return {ok: false, code: "bad_file"};
    }
}

/** Base64 of bytes (the store sends the file as text: no bytea typing through the pooler). */
export function toBase64(bytes: Uint8Array): string {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
    const s = atob(text);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
}

// MARK: What it really did

/** The steps whose reps are the order's count: a spin's turns, a jump's landings, an act's holds. */
const COUNTED = new Set(["spin", "jump", "acts"]);

/**
 * The order's real count from its run (pure): the counted step's reps (finished: its recorded reps; under way: whole turns
 * or landings so far, or the holds begun and finished); an alarm, 1 once its call was made; any other plan, 1 once every
 * step was done; a refusal or a cannot, 0.
 */
export function realDid(run: OrderRun): number {
    const clamp = (n: number) => Math.max(0, Math.min(50, Math.floor(n)));
    if (run.plan.kind === "none") return 0;
    const repsOf = (i: number): number => {
        if (i < run.did.length) return run.did[i];
        if (i !== run.i || run.phase !== "run") return 0;
        const step = run.steps[i];
        if (step.do === "hold") return Math.min(step.reps, Math.floor(((run.tick - run.stepFrom) * AUTO_DT + 1e-6) / step.s));
        return run.done;
    };
    const counted = run.steps.findIndex((s) => COUNTED.has(s.beat));
    if (counted >= 0) return clamp(repsOf(counted));
    if (run.plan.kind === "alarm") {
        const call = run.steps.findIndex((s) => s.beat === "alarm_call");
        return call >= 0 && call < run.did.length ? 1 : 0;
    }
    return run.outcome === "done" ? 1 : 0;
}

/**
 * Why it stopped short, from the run and the room's release reason (pure). `superseded`: the room replaced it with its
 * owner's newer order; `replaced` otherwise is a person taking over (live steering always wins). Caught or spared near a
 * steered animal is another owner's animal; else the wild's predator.
 */
export function interruptCause(run: OrderRun, reason: ReleaseReason, o: {superseded: boolean; steeredNear: boolean}): InterruptCause | null {
    if (run.cant) return "cant";
    if (run.outcome === "done") return null;
    if (run.outcome === "void") return "engine";
    if (run.outcome === "timeout") return "timeout";
    switch (reason) {
        case "replaced":
            return o.superseded ? "superseded" : "steered";
        case "caught":
        case "lying_up":
            return o.steeredNear ? "other_animal" : "predator";
        case "session_limit":
        case "daily_limit":
            return "quota";
        case "died":
        case "left":
        case "moved":
        case "carried":
        case "dormant":
        case "island":
            return "gone";
        default:
            return "server";
    }
}

// MARK: The recorder

/** What the recorder reads of a room session (structural: the room's `Session`). */
export type RecSession = {id: string; animalId: string; slug: string; motion: {last: Accepted}; auto?: {order?: {run: OrderRun; layer: "engine" | "scene"}} | null};

/** The room's calls (each one line in room.ts; every one a no-op for a session it does not record). */
export interface OrderRecorderHooks {
    /** An order session started (its first pose is the room's accepted start); `roster`: the room's sessions now. */
    begin(s: RecSession, now: number, roster: Iterable<RecSession>): void;
    /** A pose the room accepted (any session: the subject's, or a cast member's). */
    pose(s: RecSession, now: number): void;
    /** A new beat told to the viewers. */
    beat(s: RecSession, wire: OrderWire, now: number): void;
    /** The room is replacing this order session with its owner's newer order. */
    superseded(sessionId: string): void;
    /** A session is released (the subject's: its file is made and sent; a cast member's: it left). */
    end(s: RecSession, reason: ReleaseReason, now: number): void;
}

/** The result written to the order row (`ark_live_order_result_v1`'s `p_result`). */
export type OrderResult = {did: number; planned: number; ran_to_end: boolean; end: ReleaseReason; by: InterruptCause | null; t0: number; t1: number};
export type ReplayUpload = {base64: string; sha256: string; bytes: number};
/** The database's answer: `off` (the switch), or what it did. */
export type SinkAnswer = {ok: true; outcome?: string | null; replay?: string | null} | {ok: false; code: string};

export interface ReplaySink {
    orderResult(sessionId: string, orderId: string, result: OrderResult, replay: ReplayUpload | null): Promise<SinkAnswer>;
    /**
     * (lane ORDER-EXPERIENCE, optional) One beat as it happens (`ark_live_order_beat_v1`): the owner's order card says it live, in the
     * animal's own voice. `off` while the app switch `ark_order_story` is off. A sink without it gets no beats.
     */
    liveBeat?(sessionId: string, orderId: string, beat: LiveBeat): Promise<SinkAnswer>;
}

/** (lane ORDER-EXPERIENCE) A beat sent live: its kind, when (the recorder's clock, epoch ms: the file's t0 clock), its reps, a hold's act. */
export type LiveBeat = {k: OrderWire["beat"]; at: number; n?: number; a?: string};
/** Beats that say nothing on a card (a refusal's look, the settle) are not sent; at most `LIVE_BEATS_MAX` per order. */
export const LIVE_BEAT_SKIP: ReadonlySet<string> = new Set(["settle", "face", "look_back"]);
export const LIVE_BEATS_MAX = 24;

export type OrderRecorderOptions = {
    island: string;
    sink: ReplaySink;
    /** The environment at a moment (the Ark day, the weather), or null: not known (no voyage start). */
    envAt?: (ms: number) => ReplayEnv | null;
    /** The room's ground, for the way of a hunter (`order-hunter.ts`); absent: no hunter is written. */
    terrain?: Terrain;
    log?: (line: string) => void;
    /** Tests: every file made, with its result, after it is sent. */
    onWritten?: (w: {file: ReplayFile | null; packed: {bytes: Uint8Array; sha256: string} | null; result: OrderResult; answer: SinkAnswer | null}) => void;
};

type Frame = {at: number; p: Accepted};
type CastRec = {animal: string; slug: string; steered: boolean; frames: Frame[]; lastAt: number};
type Rec = {
    /** (Live beats) the last kind sent, how many, and the send chain (one at a time, in order). */
    live: {last: string | null; sent: number; chain: Promise<void>};
    sessionId: string;
    orderId: string;
    animal: string;
    slug: string;
    layer: "engine" | "scene";
    plan: OrderPlan;
    t0: number;
    head: Frame[];
    tail: Frame[];
    beats: ReplayBeat[];
    cast: Map<string, CastRec>;
    env: ReplayEnv | null;
    superseded: boolean;
    /** The subject's last accepted pose (for the cast's distance). */
    at: Accepted;
    /** (lane ORDER-DISTANCE) Where the animal the order is aimed at was at the start (the run's `toward`), or absent. */
    toward?: {x: number; z: number};
    /** Who hunts it (the run's `hunter`), or absent. */
    hunter?: OrderHunter;
};

const copy = (p: Accepted): Accepted => ({...p});

export class OrderRecorder implements OrderRecorderHooks {
    private readonly recs = new Map<string, Rec>();
    private offUntil = -Infinity;
    /** (Live beats) after the database answers `off`, none are sent for `OFF_BACKOFF_MS`. */
    private liveOffUntil = -Infinity;
    /** Files made, results sent, sends that failed (for /stats). */
    readonly counters = {recorded: 0, written: 0, failed: 0, off: 0, tooBig: 0};

    constructor(private readonly o: OrderRecorderOptions) {}

    /** How many order sessions it is recording now. */
    get recording(): number {
        return this.recs.size;
    }

    begin(s: RecSession, now: number, roster: Iterable<RecSession>): void {
        const order = s.auto?.order;
        if (!order || this.recs.has(s.id) || now < this.offUntil) return;
        const rec: Rec = {
            live: {last: null, sent: 0, chain: Promise.resolve()},
            sessionId: s.id,
            orderId: order.run.orderId,
            animal: s.animalId,
            slug: s.slug,
            layer: order.layer,
            plan: order.run.plan,
            t0: now,
            head: [{at: now, p: copy(s.motion.last)}],
            tail: [],
            beats: [],
            cast: new Map(),
            env: this.o.envAt?.(now) ?? null,
            superseded: false,
            at: copy(s.motion.last),
            ...(order.run.toward ? {toward: {...order.run.toward}} : {}),
            ...(order.run.hunter ? {hunter: {...order.run.hunter}} : {})
        };
        this.recs.set(s.id, rec);
        this.counters.recorded++;
        this.addBeat(rec, wireOrder(order.run, now), now);
        for (const other of roster) {
            if (other.id === s.id) continue;
            this.castPose(rec, other, now, true);
        }
    }

    pose(s: RecSession, now: number): void {
        if (!this.recs.size) return;
        const rec = this.recs.get(s.id);
        if (rec) {
            const f = {at: now, p: copy(s.motion.last)};
            rec.at = f.p;
            if (now - rec.t0 <= REPLAY_HEAD_MS) rec.head.push(f);
            else {
                rec.tail.push(f);
                // (Anything older than the last `REPLAY_TAIL_MS` and after the head can never be kept: dropped now, so a
                // long walk holds at most ~20 s of poses.)
                let drop = 0;
                while (drop < rec.tail.length && rec.tail[drop].at < now - REPLAY_TAIL_MS) drop++;
                if (drop) rec.tail.splice(0, drop);
            }
        }
        // (Any live animal, another order's subject too, is the cast of the recordings it is near.)
        for (const r of this.recs.values()) if (r !== rec) this.castPose(r, s, now, false);
    }

    beat(s: RecSession, wire: OrderWire, now: number): void {
        const rec = this.recs.get(s.id);
        if (rec) this.addBeat(rec, wire, now);
    }

    superseded(sessionId: string): void {
        const rec = this.recs.get(sessionId);
        if (rec) rec.superseded = true;
    }

    end(s: RecSession, reason: ReleaseReason, now: number): void {
        const rec = this.recs.get(s.id);
        // (A cast member leaving: its last pose, where every page last drew it.)
        for (const r of this.recs.values()) if (r !== rec) r.cast.get(s.id)?.frames.push({at: now, p: copy(s.motion.last)});
        if (!rec) return;
        this.recs.delete(s.id);
        const run = s.auto?.order?.run;
        if (!run) return;
        const steeredNear = [...rec.cast.values()].some((c) => c.steered && now - c.lastAt <= CONTACT_RECENT_MS && c.frames.length > 0 && Math.hypot(c.frames[c.frames.length - 1].p.x - rec.at.x, c.frames[c.frames.length - 1].p.z - rec.at.z) <= CONTACT_M);
        const by = interruptCause(run, reason, {superseded: rec.superseded, steeredNear});
        const result: OrderResult = {did: realDid(run), planned: Math.max(0, Math.min(50, run.plan.count)), ran_to_end: by === null, end: reason, by, t0: rec.t0, t1: now};
        void this.write(rec, result);
    }

    /** The file of a finished recording (pure): with or without the cast's tracks, with or without the cast. */
    private fileOf(rec: Rec, result: OrderResult, castTracks = true, cast = true, hunt: ReplayFile["hunter"] | null = null): ReplayFile {
        const t1 = result.t1;
        const frames = [...rec.head, ...rec.tail];
        const long = t1 - rec.t0 > REPLAY_MAX_MS;
        const keep = (f: Frame) => !long || f.at - rec.t0 <= REPLAY_HEAD_MS || f.at >= t1 - REPLAY_TAIL_MS;
        const kept = frames.filter(keep);
        const plan = rec.plan;
        return {
            f: REPLAY_FORMAT,
            v: REPLAY_VERSION,
            order: rec.orderId,
            island: this.o.island,
            animal: rec.animal,
            slug: rec.slug,
            layer: rec.layer,
            plan: {kind: plan.kind, act: plan.act, asked: plan.asked, count: plan.count, give_up_at: plan.give_up_at, ...(plan.beat ? {beat: plan.beat} : {}), ...(plan.place ? {place: plan.place} : {}), ...(plan.display ? {display: plan.display} : {})},
            t0: rec.t0,
            t1,
            q: REPLAY_Q,
            track: encodeTrack(kept, rec.t0),
            cut: long ? {from: REPLAY_HEAD_MS, to: Math.round(t1 - REPLAY_TAIL_MS - rec.t0)} : null,
            beats: rec.beats,
            cast: cast
                ? [...rec.cast.values()].map((c) => ({animal: c.animal, slug: c.slug, steered: c.steered, track: castTracks ? encodeTrack(c.frames.filter(keep), rec.t0) : encodeTrack(c.frames.slice(0, 1), rec.t0)}))
                : [],
            env: rec.env,
            end: {reason: result.end, ran_to_end: result.ran_to_end, by: result.by, did: result.did, planned: result.planned},
            ...(plan.target_animal_id
                ? {target: {animal: plan.target_animal_id, ...(plan.target ? {slug: plan.target} : {}), ...(rec.toward ? {x: Math.round(rec.toward.x * 100) / 100, z: Math.round(rec.toward.z * 100) / 100} : {})}}
                : {}),
            ...(hunt ? {hunter: hunt} : {})
        };
    }

    /** Who hunted it and its way (`order-hunter.ts`), over the poses this file keeps; null: no danger, or no ground to set it out on. Never throws. */
    private huntOf(rec: Rec, result: OrderResult): ReplayFile["hunter"] | null {
        const h = rec.hunter;
        if (!h) return null;
        const how = hunterHow(rec.plan);
        // (One with a session here is filmed as it really went.)
        if ([...rec.cast.values()].some((c) => c.animal === h.animal && c.frames.length > 1)) return {animal: h.animal, slug: h.slug, d: h.d, how, track: null};
        if (!this.o.terrain) return null;
        try {
            const end = result.t1 - rec.t0;
            const trail = [...rec.head, ...rec.tail].map((f) => ({t: f.at - rec.t0, x: f.p.x, y: f.p.y, z: f.p.z, mode: f.p.mode}));
            const long = end > REPLAY_MAX_MS;
            const way = hunterWay({terrain: this.o.terrain, hunter: h, how, prey: abilitiesOf(rec.slug), trail, end, reason: result.end}).filter((p) => !long || p.t <= REPLAY_HEAD_MS || p.t >= end - REPLAY_TAIL_MS);
            return way.length ? {animal: h.animal, slug: h.slug, d: h.d, how, track: encodeTrack(way.map((p) => ({at: rec.t0 + p.t, p})), rec.t0)} : null;
        } catch (error) {
            this.o.log?.(`replay ${rec.orderId}: no hunter in it (${(error as Error).message.slice(0, 80)})`);
            return null;
        }
    }

    private addBeat(rec: Rec, wire: OrderWire, now: number): void {
        if (rec.beats.length >= BEATS_MAX) return;
        rec.beats.push({at: Math.round(now - rec.t0), beat: wire.beat, ...(wire.s !== undefined ? {s: wire.s} : {}), ...(wire.n !== undefined ? {n: wire.n} : {}), ...(wire.a !== undefined ? {a: wire.a} : {})});
        this.sendLive(rec, wire, now);
    }

    /**
     * (lane ORDER-EXPERIENCE) The beat, sent live for the owner's card: a new kind only (a repeat says nothing new), in order, one call
     * at a time, at most `LIVE_BEATS_MAX`. It only observes: a failure or `off` changes nothing in the room or the file.
     */
    private sendLive(rec: Rec, wire: OrderWire, now: number): void {
        const sink = this.o.sink;
        if (!sink.liveBeat || now < this.liveOffUntil || LIVE_BEAT_SKIP.has(wire.beat) || rec.live.last === wire.beat || rec.live.sent >= LIVE_BEATS_MAX) return;
        rec.live.last = wire.beat;
        rec.live.sent++;
        const beat: LiveBeat = {k: wire.beat, at: Math.round(now), ...(wire.n !== undefined ? {n: wire.n} : {}), ...(wire.a !== undefined ? {a: wire.a} : {})};
        rec.live.chain = rec.live.chain.then(async () => {
            if (now < this.liveOffUntil) return;
            try {
                const answer = await sink.liveBeat!(rec.sessionId, rec.orderId, beat);
                if (!answer.ok && answer.code === "off") this.liveOffUntil = now + OFF_BACKOFF_MS;
            } catch (error) {
                this.o.log?.(`beat ${rec.orderId}: not sent (${(error as Error).message.slice(0, 80)})`);
            }
        });
    }

    /** Another live animal's accepted pose: kept while it is within `CAST_RADIUS_M` (its start always), at `CAST_HZ`. */
    private castPose(rec: Rec, other: RecSession, now: number, start: boolean): void {
        const p = other.motion.last;
        const near = Math.hypot(p.x - rec.at.x, p.z - rec.at.z) <= CAST_RADIUS_M;
        let c = rec.cast.get(other.id);
        if (!c) {
            if (!near || rec.cast.size >= CAST_MAX) return;
            c = {animal: other.animalId, slug: other.slug, steered: !other.auto, frames: [], lastAt: -Infinity};
            rec.cast.set(other.id, c);
        }
        if (!near && !start) return;
        if (!start && now - c.lastAt < 1000 / CAST_HZ - 1) return;
        c.lastAt = now;
        c.frames.push({at: now, p: copy(p)});
        // (The same head-and-tail rule as the subject's, so a long session's cast stays bounded.)
        if (now - rec.t0 > REPLAY_MAX_MS) c.frames = c.frames.filter((f) => f.at - rec.t0 <= REPLAY_HEAD_MS || f.at >= now - REPLAY_TAIL_MS);
    }

    /** The file packed (within `REPLAY_MAX_BYTES`: the cast's tracks dropped first, then the cast), and the result sent. Never throws. */
    private async write(rec: Rec, result: OrderResult): Promise<void> {
        let file: ReplayFile | null = null;
        let packed: {bytes: Uint8Array; sha256: string} | null = null;
        try {
            const hunt = this.huntOf(rec, result);
            for (const [tracks, cast] of [[true, true], [false, true], [false, false]] as const) {
                const f = this.fileOf(rec, result, tracks, cast, hunt);
                const p = await packReplay(f);
                if (p.bytes.length <= REPLAY_MAX_BYTES) {
                    file = f;
                    packed = p;
                    break;
                }
            }
            if (!packed) this.counters.tooBig++;
        } catch (error) {
            this.o.log?.(`replay ${rec.orderId}: not packed (${(error as Error).message.slice(0, 80)})`);
        }
        let answer: SinkAnswer | null = null;
        try {
            answer = await this.o.sink.orderResult(rec.sessionId, rec.orderId, result, packed ? {base64: toBase64(packed.bytes), sha256: packed.sha256, bytes: packed.bytes.length} : null);
            if (!answer.ok && answer.code === "off") {
                this.counters.off++;
                this.offUntil = result.t1 + OFF_BACKOFF_MS;
            } else if (answer.ok) this.counters.written++;
            else {
                this.counters.failed++;
                this.o.log?.(`replay ${rec.orderId}: result refused (${String(answer.code).slice(0, 40)})`);
            }
        } catch (error) {
            this.counters.failed++;
            this.o.log?.(`replay ${rec.orderId}: result not written (${(error as Error).message.slice(0, 120)})`);
        }
        this.o.onWritten?.({file, packed, result, answer});
    }
}
