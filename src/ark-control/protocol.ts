/**
 * The `ark-control` wire protocol, version 2 (docs/ark/player-control-contract.md §6).
 *
 * Hot messages are binary, little-endian, one message per WebSocket frame, the first byte its type. **The binary codec is
 * v1's, unchanged:**
 *
 *   PING        C→S  [1][c0 u32]                                                                  5 B
 *   PONG        S→C  [2][c0 u32][s u32]                                                           9 B
 *   POSE        C→S  [3][seq u16][t u32][x i16][z i16][y i16][yaw u16][pitch i8][roll i8]
 *                    [mode u8][clip u8][speed u8][flags u8]                                       21 B
 *   SNAPSHOT    S→C  [4][tick u32][ack u16][n u8][flags u8] then n × 14 B:
 *                    [idx u16][x i16][z i16][y i16][yaw u8][roll i8][mode<<5|clip u8][phase u8][speed u8][flags u8]
 *                    With the header's `SNAPSHOT_FLAG.PITCH` (only to a socket whose hello said `pitch: true`), each
 *                    entity is 15 B: the same 14, then [pitch i8] (PC-FEEL 12-04: a remote dive or climb tilts).
 *   CORRECTION  S→C  [5][seq u16][reason u8][x i16][z i16][y i16][yaw u16][mode u8][clip u8]       14 B
 *   METER       S→C  [6][stamina u8][exposure u8][habitat u8][cause u8][flags u8][sessionLeft u16][dayLeft u16]  10 B
 *
 * Type 7 (v1's NPC frame) is reserved and never sent: there is no server NPC world. A type-7 frame is refused like any
 * unknown type.
 *
 * Times (`c0`, `s`, `t`, `tick`) are milliseconds; `s`, `t` and `tick` count from the server's `epochBase` (sent in
 * `welcome`), wrapping at 2^32 (`unwrapMs`). Positions are in the island's `unit` (1 or 2 cm); heights always in cm.
 * Yaw is radians about up (0 = +z), pitch and roll radians × 80.
 *
 * Rare messages are JSON text frames with a `t` field (`TextToServer`, `TextToClient`). New in v2: the act channel
 * (`{t: "act", act: <name>, ...}`, contract §6.3). Every text frame is read through `parseClientText` (server side) or
 * `parseServerText` (page side): each field is checked, unknown fields are dropped, and anything malformed is null,
 * never guessed.
 *
 * Pure: no Node, no DOM.
 */

import {isAutopilotIntent, type AutopilotIntent} from "@/ark-control/autopilot-intents";
import {readOrderWire, type OrderWire} from "@/ark-control/order-wire";
import {isIslandId, type IslandId} from "@/ark-control/islands";
import {isArkEnergy} from "@/lib/ark-day-energy";
import type {ArkEnergy} from "@/lib/ark-animal-status";

export const PROTOCOL_VERSION = 2;

/** The binary types. 7 is v1's NPC frame: reserved, never sent, refused on read. */
export const MSG = {PING: 1, PONG: 2, POSE: 3, SNAPSHOT: 4, CORRECTION: 5, METER: 6} as const;
export const MSG_RESERVED_NPC = 7;

/**
 * How a controlled animal moves now (3 bits on the wire, v1's list and indexes). `strait` (crossing between islands) is
 * never sent in v2: crossings are deferred, and the validator refuses the mode.
 */
export const MODES = ["ground", "wade", "paddle", "swim", "air", "climb", "burrow", "strait"] as const;
export type Mode = (typeof MODES)[number];

/**
 * What its rig plays (5 bits, v1's list and indexes). `strike` and `plunge` are relayed only after an engine outcome for
 * that animal's act (contract §6.1): until then the room shows a neutral clip.
 */
export const CLIPS = [
    "idle", "walk", "run", "sprint", "stalk", "swim", "paddle", "dive",
    "surface", "takeoff", "flap", "glide", "soar", "hover", "bank_l", "bank_r",
    "land", "perch", "climb", "leap", "hang", "burrow", "emerge", "slither",
    "hop", "enter_water", "exit_water", "shake_off", "lie", "strike", "plunge", "rest"
] as const;
export type Clip = (typeof CLIPS)[number];

/** Pose flags (client → server). MOMENT_DUNG and MOMENT_URINE (both: a mark): a moment holds it (resume14 item 5c, `moments.ts`). */
export const POSE_FLAG = {RUN: 1, STALK: 2, SPRINT: 4, FIRST_PERSON: 8, STILL: 16, MOMENT_DUNG: 32, MOMENT_URINE: 64} as const;
/** Snapshot flags per animal (server → everyone). v1's bits; `CROSSING` (4) and `TALKING` (16) are unused in v2. MOMENT_DUNG and MOMENT_URINE: in a moment the server accepted (resume14 item 5c). */
export const ENTITY_FLAG = {EXHAUSTED: 1, DISTRESSED: 2, CROSSING: 4, HELD: 8, TALKING: 16, YOURS: 32, MOMENT_DUNG: 64, MOMENT_URINE: 128} as const;
/** Meter flags (server → its controller). v1's bits; `CAN_CROSS` (64) is unused in v2. */
export const METER_FLAG = {EXHAUSTED: 1, DISTRESSED: 2, UNCOMFORTABLE: 4, IN_DANGER: 8, NO_RUN: 16, ONE_WAY_DROP: 32, CAN_CROSS: 64, HUNGRY: 128} as const;

/** Why the server corrected a pose (v1's list and indexes; `crossing` is unused in v2). */
export const CORRECTION_REASONS = ["none", "speed", "teleport", "terrain", "mode", "time", "turn", "bounds", "enclosure", "held", "depth", "altitude", "exhausted", "crossing"] as const;
export type CorrectionReason = (typeof CORRECTION_REASONS)[number];

/** What is behind the habitat meter (the HUD's line; v1's list and indexes). */
export const METER_CAUSES = ["none", "cold", "heat", "dry", "salt", "fresh", "deep", "shallow", "open_sea", "far_from_home", "other_island"] as const;
export type MeterCause = (typeof METER_CAUSES)[number];

export type WirePose = {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    mode: Mode;
    clip: Clip;
    /** m/s over the ground (or through the water or the air). */
    speed: number;
};

export type PoseMessage = WirePose & {seq: number; t: number; flags: number};
export type SnapshotEntity = Omit<WirePose, "pitch"> & {idx: number; phase: number; flags: number; /** With `SNAPSHOT_FLAG.PITCH` only. */ pitch?: number};
export type SnapshotMessage = {tick: number; ack: number; flags: number; entities: SnapshotEntity[]};
export type CorrectionMessage = {seq: number; reason: CorrectionReason; x: number; y: number; z: number; yaw: number; mode: Mode; clip: Clip};
export type MeterMessage = {stamina: number; exposure: number; habitat: number; cause: MeterCause; flags: number; sessionLeft: number; dayLeft: number};

export const POSE_BYTES = 21;
export const SNAPSHOT_HEADER_BYTES = 9;
export const SNAPSHOT_ENTITY_BYTES = 14;
/** An entity with its pitch (`SNAPSHOT_FLAG.PITCH`): the 14 bytes, then pitch i8. */
export const SNAPSHOT_ENTITY_PITCH_BYTES = 15;
/** Snapshot header flags. PITCH: each entity carries its pitch (sent only to a socket that asked in its hello). */
export const SNAPSHOT_FLAG = {PITCH: 0x80} as const;

const TAU = Math.PI * 2;
const clampInt = (value: number, low: number, high: number) => Math.min(Math.max(Math.round(value), low), high);
const i16 = (value: number) => clampInt(value, -32768, 32767);
const i8 = (value: number) => clampInt(value, -128, 127);
const u8 = (value: number) => clampInt(value, 0, 255);
const u16 = (value: number) => clampInt(value, 0, 65535);

export function wrapAngle(angle: number): number {
    const a = angle % TAU;
    return a < 0 ? a + TAU : a;
}

/** The signed difference b − a, in (−π, π]. */
export function angleDelta(a: number, b: number): number {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d <= -Math.PI) d += TAU;
    return d;
}

export function modeIndex(mode: Mode): number {
    const i = MODES.indexOf(mode);
    return i < 0 ? 0 : i;
}

export function clipIndex(clip: Clip): number {
    const i = CLIPS.indexOf(clip);
    return i < 0 ? 0 : i;
}

/** A u32 millisecond stamp back to a full count, taking the one nearest `nearMs` (wraps every 49.7 days). */
export function unwrapMs(stamp: number, nearMs: number): number {
    const span = 2 ** 32;
    const base = nearMs - (nearMs % span);
    let best = base + stamp;
    for (const candidate of [best - span, best + span]) if (Math.abs(candidate - nearMs) < Math.abs(best - nearMs)) best = candidate;
    return best;
}

export function u32ms(ms: number): number {
    const span = 2 ** 32;
    const v = Math.floor(ms) % span;
    return v < 0 ? v + span : v;
}

// MARK: Binary (v1's codec)

export function encodePing(c0: number): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(5));
    view.setUint8(0, MSG.PING);
    view.setUint32(1, u32ms(c0), true);
    return view.buffer;
}

export function encodePong(c0: number, s: number): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(9));
    view.setUint8(0, MSG.PONG);
    view.setUint32(1, u32ms(c0), true);
    view.setUint32(5, u32ms(s), true);
    return view.buffer;
}

export function encodePose(pose: PoseMessage, unit: number): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(POSE_BYTES));
    view.setUint8(0, MSG.POSE);
    view.setUint16(1, pose.seq & 0xffff, true);
    view.setUint32(3, u32ms(pose.t), true);
    view.setInt16(7, i16(pose.x / unit), true);
    view.setInt16(9, i16(pose.z / unit), true);
    view.setInt16(11, i16(pose.y * 100), true);
    view.setUint16(13, Math.round((wrapAngle(pose.yaw) / TAU) * 65536) & 0xffff, true);
    view.setInt8(15, i8(pose.pitch * 80));
    view.setInt8(16, i8(pose.roll * 80));
    view.setUint8(17, modeIndex(pose.mode));
    view.setUint8(18, clipIndex(pose.clip));
    view.setUint8(19, u8(pose.speed * 10));
    view.setUint8(20, pose.flags & 0xff);
    return view.buffer;
}

export function encodeSnapshot(message: SnapshotMessage, unit: number): ArrayBuffer {
    const n = Math.min(message.entities.length, 255);
    const pitched = (message.flags & SNAPSHOT_FLAG.PITCH) !== 0;
    const size = pitched ? SNAPSHOT_ENTITY_PITCH_BYTES : SNAPSHOT_ENTITY_BYTES;
    const view = new DataView(new ArrayBuffer(SNAPSHOT_HEADER_BYTES + n * size));
    view.setUint8(0, MSG.SNAPSHOT);
    view.setUint32(1, u32ms(message.tick), true);
    view.setUint16(5, message.ack & 0xffff, true);
    view.setUint8(7, n);
    view.setUint8(8, message.flags & 0xff);
    for (let i = 0; i < n; i++) {
        const e = message.entities[i];
        const o = SNAPSHOT_HEADER_BYTES + i * size;
        view.setUint16(o, e.idx & 0xffff, true);
        view.setInt16(o + 2, i16(e.x / unit), true);
        view.setInt16(o + 4, i16(e.z / unit), true);
        view.setInt16(o + 6, i16(e.y * 100), true);
        view.setUint8(o + 8, Math.round((wrapAngle(e.yaw) / TAU) * 256) & 0xff);
        view.setInt8(o + 9, i8(e.roll * 80));
        view.setUint8(o + 10, ((modeIndex(e.mode) & 7) << 5) | (clipIndex(e.clip) & 31));
        view.setUint8(o + 11, u8(e.phase * 255));
        view.setUint8(o + 12, u8(e.speed * 10));
        view.setUint8(o + 13, e.flags & 0xff);
        if (pitched) view.setInt8(o + 14, i8((e.pitch ?? 0) * 80));
    }
    return view.buffer;
}

export function encodeCorrection(message: CorrectionMessage, unit: number): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(14));
    view.setUint8(0, MSG.CORRECTION);
    view.setUint16(1, message.seq & 0xffff, true);
    view.setUint8(3, Math.max(CORRECTION_REASONS.indexOf(message.reason), 0));
    view.setInt16(4, i16(message.x / unit), true);
    view.setInt16(6, i16(message.z / unit), true);
    view.setInt16(8, i16(message.y * 100), true);
    view.setUint16(10, Math.round((wrapAngle(message.yaw) / TAU) * 65536) & 0xffff, true);
    view.setUint8(12, modeIndex(message.mode));
    view.setUint8(13, clipIndex(message.clip));
    return view.buffer;
}

export function encodeMeter(message: MeterMessage): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(10));
    view.setUint8(0, MSG.METER);
    view.setUint8(1, u8(message.stamina * 255));
    view.setUint8(2, u8(message.exposure * 255));
    view.setUint8(3, u8(message.habitat * 255));
    view.setUint8(4, Math.max(METER_CAUSES.indexOf(message.cause), 0));
    view.setUint8(5, message.flags & 0xff);
    view.setUint16(6, u16(message.sessionLeft), true);
    view.setUint16(8, u16(message.dayLeft), true);
    return view.buffer;
}

export type Decoded =
    | {type: "ping"; c0: number}
    | {type: "pong"; c0: number; s: number}
    | {type: "pose"; pose: PoseMessage}
    | {type: "snapshot"; snapshot: SnapshotMessage}
    | {type: "correction"; correction: CorrectionMessage}
    | {type: "meter"; meter: MeterMessage};

function viewOf(data: ArrayBuffer | ArrayBufferView): DataView {
    return data instanceof ArrayBuffer ? new DataView(data) : new DataView(data.buffer, data.byteOffset, data.byteLength);
}

/** A binary frame, or null when it is malformed (wrong length, unknown or reserved type): never guessed. */
export function decodeBinary(data: ArrayBuffer | ArrayBufferView, unit: number): Decoded | null {
    const view = viewOf(data);
    if (view.byteLength < 1) return null;
    const type = view.getUint8(0);
    const len = view.byteLength;
    switch (type) {
        case MSG.PING:
            return len === 5 ? {type: "ping", c0: view.getUint32(1, true)} : null;
        case MSG.PONG:
            return len === 9 ? {type: "pong", c0: view.getUint32(1, true), s: view.getUint32(5, true)} : null;
        case MSG.POSE: {
            if (len !== POSE_BYTES) return null;
            const mode = MODES[view.getUint8(17)];
            const clip = CLIPS[view.getUint8(18)];
            if (!mode || !clip) return null;
            return {
                type: "pose",
                pose: {
                    seq: view.getUint16(1, true),
                    t: view.getUint32(3, true),
                    x: view.getInt16(7, true) * unit,
                    z: view.getInt16(9, true) * unit,
                    y: view.getInt16(11, true) / 100,
                    yaw: (view.getUint16(13, true) / 65536) * TAU,
                    pitch: view.getInt8(15) / 80,
                    roll: view.getInt8(16) / 80,
                    mode,
                    clip,
                    speed: view.getUint8(19) / 10,
                    flags: view.getUint8(20)
                }
            };
        }
        case MSG.SNAPSHOT: {
            if (len < SNAPSHOT_HEADER_BYTES) return null;
            const n = view.getUint8(7);
            const pitched = (view.getUint8(8) & SNAPSHOT_FLAG.PITCH) !== 0;
            const size = pitched ? SNAPSHOT_ENTITY_PITCH_BYTES : SNAPSHOT_ENTITY_BYTES;
            if (len !== SNAPSHOT_HEADER_BYTES + n * size) return null;
            const entities: SnapshotEntity[] = [];
            for (let i = 0; i < n; i++) {
                const o = SNAPSHOT_HEADER_BYTES + i * size;
                const mc = view.getUint8(o + 10);
                entities.push({
                    idx: view.getUint16(o, true),
                    x: view.getInt16(o + 2, true) * unit,
                    z: view.getInt16(o + 4, true) * unit,
                    y: view.getInt16(o + 6, true) / 100,
                    yaw: (view.getUint8(o + 8) / 256) * TAU,
                    roll: view.getInt8(o + 9) / 80,
                    mode: MODES[(mc >> 5) & 7],
                    clip: CLIPS[mc & 31],
                    phase: view.getUint8(o + 11) / 255,
                    speed: view.getUint8(o + 12) / 10,
                    flags: view.getUint8(o + 13),
                    ...(pitched ? {pitch: view.getInt8(o + 14) / 80} : {})
                });
            }
            return {type: "snapshot", snapshot: {tick: view.getUint32(1, true), ack: view.getUint16(5, true), flags: view.getUint8(8), entities}};
        }
        case MSG.CORRECTION: {
            if (len !== 14) return null;
            const mode = MODES[view.getUint8(12)];
            const clip = CLIPS[view.getUint8(13)];
            const reason = CORRECTION_REASONS[view.getUint8(3)];
            if (!mode || !clip || !reason) return null;
            return {
                type: "correction",
                correction: {
                    seq: view.getUint16(1, true),
                    reason,
                    x: view.getInt16(4, true) * unit,
                    z: view.getInt16(6, true) * unit,
                    y: view.getInt16(8, true) / 100,
                    yaw: (view.getUint16(10, true) / 65536) * TAU,
                    mode,
                    clip
                }
            };
        }
        case MSG.METER: {
            if (len !== 10) return null;
            const cause = METER_CAUSES[view.getUint8(4)];
            if (!cause) return null;
            return {
                type: "meter",
                meter: {
                    stamina: view.getUint8(1) / 255,
                    exposure: view.getUint8(2) / 255,
                    habitat: view.getUint8(3) / 255,
                    cause,
                    flags: view.getUint8(5),
                    sessionLeft: view.getUint16(6, true),
                    dayLeft: view.getUint16(8, true)
                }
            };
        }
        default:
            // (MSG_RESERVED_NPC lands here: v1's NPC frame is never read in v2.)
            return null;
    }
}

// MARK: Text: vocabularies

export const TIERS = ["high", "medium", "low", "lite"] as const;
export type Tier = (typeof TIERS)[number];

/** Who the client is (M1 `voyage_control_sessions.client`). */
export const CLIENT_KINDS = ["web", "ios", "android"] as const;
export type ClientKind = (typeof CLIENT_KINDS)[number];

/**
 * Why a control start was refused: the ticket's and the start's reasons (M1 `voyage_control_ticket_v1`,
 * `ark_live_start_v1`; contract §3.1, plus `moved`, which the contract's §6.2 list lacks), then ark-control's own (§6.2),
 * `not_now` being engine-live's session check. `off` is the only access answer: there is no `canary` reason (decision
 * 541), so nothing on the wire reveals that an allow-list exists. The room sends nothing outside this list.
 */
export const CONTROL_DENIED_REASONS = [
    "off", "not_yours", "age", "age_needed", "egg", "lying_up", "gone", "carried", "human", "sessile", "dormant",
    "cooldown", "daily_limit", "busy", "other_animal", "rate", "no_key", "moved",
    "bad_ticket", "expired", "used", "wrong_island", "start_pose", "full", "store", "slow", "not_now"
] as const;
export type ControlDeniedReason = (typeof CONTROL_DENIED_REASONS)[number];

/** Why control ended: M1's `end_reason` values (contract §3.1, §6.4). `lost` is the lock expiring (the database's own). */
export const RELEASE_REASONS = [
    "player", "session_limit", "daily_limit", "silence", "disconnect", "cover", "sign_out", "died", "lying_up", "left",
    "moved", "carried", "dormant", "island", "caught", "rejections", "slow", "replaced", "shutdown", "off", "lost"
] as const;
export type ReleaseReason = (typeof RELEASE_REASONS)[number];

/**
 * Why the page let go (`{t: "release", reason?}`; decision 540, contract §6.2): the page was covered or hidden, the person
 * signed out, the player's own release or X, or the page gave up a session it could not keep. Absent means `player`.
 * `lost` is recorded as `disconnect` (`ark_live_end_v1` takes every release reason but `lost`, which only the database
 * sets for a lock past its expiry; a page that gives up has gone away, as a dropped socket has).
 */
export const PAGE_RELEASE_REASONS = ["cover", "sign_out", "player", "lost"] as const;
export type PageReleaseReason = (typeof PAGE_RELEASE_REASONS)[number];

export const NOTICE_KEYS = ["slow", "stumble", "one_way_drop", "cant_climb", "cant_swim", "cant_fly", "enclosure"] as const;
export type NoticeKey = (typeof NOTICE_KEYS)[number];

/** The engine moves (contract §6.3; engine-live `/v1/move`). */
export const ENGINE_MOVES = ["food_cache", "tool_use", "display", "hunt_technique"] as const;
export type EngineMove = (typeof ENGINE_MOVES)[number];

/**
 * Narration-only moves (rule book §10.2): the species' recipes, and its defence move by name
 * (`src/ark-scene/defence-moves.ts` DefenceMove). Relayed, never logged, no engine effect.
 */
export const NARRATE_RECIPES = [
    "groom", "bathe", "bask", "dust_bathe", "wallow", "dig", "call_bout",
    "curl", "coil", "shell", "puff", "tail", "flash", "rear", "blur", "thump", "flag", "flat", "tuck", "beard", "spines"
] as const;
export type NarrateRecipe = (typeof NARRATE_RECIPES)[number];

/** engine-live's outcome of a strike (live-intents §3.4). */
export const HUNT_RESULTS = ["lost", "shelter", "spared", "wounded", "caught", "missed"] as const;
export type HuntResult = (typeof HUNT_RESULTS)[number];

/** The only refusals a player ever sees from an act (rule book §3.9; live-intents §3.1). */
export const REFUSAL_CODES = ["not_due", "cooling_down", "cap_reached", "not_here", "not_now"] as const;
export type RefusalCode = (typeof REFUSAL_CODES)[number];

/** Why the tick voided an act (contract §3.3; rule book §4.4). */
export const VOID_REASONS = ["off", "late", "hunter_gone", "prey_gone", "island_changed", "hunter_fed", "too_few"] as const;
export type VoidReason = (typeof VOID_REASONS)[number];

export const ACT_KINDS = ["hunt", "bond", "move", "challenge", "bite", "swat"] as const;
/** SWAT (app DECISIONS 641): a swat's result, the engine's (one keyed draw at the wild swat's odds). */
export const SWAT_RESULTS = ["swatted", "missed"] as const;
/** D8 STAGE 2: how an NPC predator's chase of a steered animal ended: its strike's result, or it gave up, the prey got out of its range, or the strike was refused. */
export const NPC_ENDS = [...HUNT_RESULTS, "gave_up", "away", "refused"] as const;
export type NpcEnd = (typeof NPC_ENDS)[number];
export type SwatResult = (typeof SWAT_RESULTS)[number];
/** BITE (app DECISIONS 639): a female's host kinds in `control-ok` (36-character ids: inside a text frame). */
export const MAX_HOST_KINDS = 16;
/** CHALLENGE (ARK-FOOD, app DECISIONS 614): its result, the engine's (the wild contest rule). */
export const CHALLENGE_RESULTS = ["won", "lost"] as const;
export type ChallengeResult = (typeof CHALLENGE_RESULTS)[number];
export type ActKind = (typeof ACT_KINDS)[number];
/** The mating systems whose males contest for females (app courtship-choice.ts SYSTEMS). */
export const CONTEST_SYSTEMS = ["contest", "rut", "lek", "harem"] as const;

/** SENSES (owner 12-04; app DECISIONS 601-603): the engine's switches for what an animal senses: the wind's scent cone, scent trails, long calls. */
export type SenseSwitches = {wind: boolean; trails: boolean; calls: boolean};
/** A text frame's `senses`, each switch a strict true. */
export function senseSwitchesOf(v: Record<string, unknown>): SenseSwitches {
    return {wind: v.wind === true, trails: v.trails === true, calls: v.calls === true};
}
export type ContestSystemName = (typeof CONTEST_SYSTEMS)[number];

/**
 * The behaviour act (decision 550, replacing 538's three fixed kinds; rule book §10.3): one of the steered kind's own
 * behaviours, by its stable id from `behaviours.ts` `behavioursOf(slug)` (a signature template's id such as `pounce`, or a
 * defence act's name such as `defence.rear_threat`). There is no list on the wire: here only the id's shape (M2's own
 * bound), and the room checks it against the steered kind's list. Narration that is also recorded, for CULTURE to read
 * later: no world effect, no engine read, no outcome. Relayed like `narrate` (sharing its 3 s cooldown) and put through
 * M2's `ark_live_behaviour_v1`. Nothing answers the press.
 */
export const BEHAVIOUR_ID = /^[a-z0-9_:.-]{1,64}$/;
export type Behaviour = string;
export const isBehaviourId = (v: unknown): v is Behaviour => typeof v === "string" && BEHAVIOUR_ID.test(v);

// MARK: Text: messages

export type StartPose = {x: number; y: number; z: number; yaw: number; mode: Mode};

/** What a strike aims at (contract §6.3): an owned animal, unowned prey at the hunter's pose, or a kind on one farm. */
export type StrikeTarget =
    | {kind: "animal"; id: string}
    | {kind: "contact"}
    | {kind: "farm"; container: string; speciesProfileId: string}
    /** PC-FEEL (egg raids, owner 12-04): a brood's eggs. `at` the nest where the page draws it (the town's pose attestation; never sent on to engine-live). */
    | {kind: "nest"; broodId: string; at?: {x: number; z: number}};

/** The act channel, client → server (only from the socket that holds control; `seq` rises per session). */
export type ClientAct =
    | {t: "act"; act: "strike"; seq: number; target: StrikeTarget}
    | {t: "act"; act: "court"; seq: number; partnerId: string}
    /** CHALLENGE (ARK-FOOD, app DECISIONS 614): a steered male's contest with a rival male for the female beside them. */
    | {t: "act"; act: "challenge"; seq: number; rivalId: string; femaleId: string}
    /** BITE (app DECISIONS 639): a steered female mosquito bites a host in reach (engine-live decides; harmless to the host). */
    | {t: "act"; act: "bite"; seq: number; hostId: string}
    /** SWAT (app DECISIONS 641): a steered person swats a mosquito in reach (engine-live decides; a steered one first gets her dodge window). */
    | {t: "act"; act: "swat"; seq: number; mosquitoId: string}
    | {t: "act"; act: "consent"; offerId: string; accept: boolean}
    | {t: "act"; act: "move"; seq: number; move: EngineMove}
    | {t: "act"; act: "narrate"; seq: number; recipe: NarrateRecipe}
    | {t: "act"; act: "behaviour"; seq: number; behaviour: Behaviour};

export type TextToServer =
    | {t: "hello"; proto: number; island: IslandId; tier?: Tier; client?: ClientKind; appVersion?: string; /** PC-FEEL 12-04: it reads snapshot pitch (`SNAPSHOT_FLAG.PITCH`). */ pitch?: true}
    | {t: "view"; x: number; z: number; r?: number}
    | {t: "control"; ticket: string; start: StartPose}
    | {t: "resume"; sessionId: string; token: string}
    | {t: "release"; reason?: PageReleaseReason}
    | ClientAct;

/** The act channel, server → client. */
export type ServerAct =
    /** A steered prey is warned of a hunter in contact (§8.5); `swat`: it is a person's hand coming at a steered mosquito ("Fly off!"). */
    | {t: "act"; act: "threat"; hunterIdx: number; swat?: true}
    /** SWAT: the steered mosquito left contact inside her dodge window: to her and to the swatter (whose press is then refused `not_here`). */
    | {t: "act"; act: "flew"; swatterIdx: number; mosquitoIdx: number}
    /**
     * D8 STAGE 2 (app DECISIONS 647), to the steered animal's player only: a free-living predator met it and comes for it
     * (`threat`: who, from where, its start's gap, how long it keeps at it, the range it hunts in; the page draws the chase
     * with `npc-chase.ts` on its own poses), then how it ended (`end`; a strike's act id and Ark day).
     */
    | {t: "act"; act: "npc"; phase: "threat"; hunterId: string; slug: string; style: string; from: {x: number; z: number}; lead: number; giveUp: number; reach: {x: number; z: number; r: number}}
    | {t: "act"; act: "npc"; phase: "end"; hunterId: string; end: NpcEnd; actId?: string; at?: number}
    | {
          t: "act";
          act: "outcome";
          /** Only to the actor. */
          seq?: number;
          actId: string;
          kind: ActKind;
          /** A hunt's result; `bond` for a bond; `made` for a move; `won` or `lost` for a challenge (the actor's); `bit` for a bite (`preyId` the host); `swatted` or `missed` for a swat (`preyId` the mosquito). */
          result: HuntResult | "bond" | "made" | ChallengeResult | "bit" | SwatResult;
          hunterIdx: number;
          preyIdx?: number;
          preyId?: string;
          /** The Ark day it happens (a bond: when the tick decides it). */
          at: number;
          /** A bond: the Ark day of the next daily breeding. */
          decidesAt?: number;
          /** A hunt `caught` by a sated hunter: false (it killed, didn't eat; the carcass stays). Absent: it ate. */
          ate?: boolean;
          /** A challenge: the female they contested (`preyId` is the rival). */
          femaleId?: string;
      }
    | {t: "act"; act: "void"; actId: string; reason: VoidReason}
    | {t: "act"; act: "refusal"; seq: number; code: RefusalCode}
    | {t: "act"; act: "court"; offerId: string; fromIdx: number; expiresIn: number}
    | {t: "act"; act: "narrate"; idx: number; recipe: NarrateRecipe}
    | {t: "act"; act: "behaviour"; idx: number; behaviour: Behaviour};

export type TextToClient =
    | {t: "welcome"; proto: number; island: IslandId; epochBase: number; unit: number; rate: number; aoi: number; tier: Tier}
    | {t: "joined"; idx: number; animalId: string; slug: string; island: IslandId; label: string; named: boolean; /** Animal Bond (lane bond-live): an autopilot session's intent ("Heading to water"); absent on every steered session (frames byte-identical). Its label is then always the anonymous "Voyager", named false. */ goal?: AutopilotIntent; /** Orders (lane orders-scene): an order session's beat (`order-wire.ts`); absent on every other session. Its label is the anonymous "Voyager" too. */ order?: OrderWire}
    | {t: "left"; idx: number}
    | {t: "presence"; idx: number; label: string; named: boolean; /** Animal Bond: as `joined`'s `goal`. */ goal?: AutopilotIntent; /** Orders: as `joined`'s `order` (sent again at each new beat). */ order?: OrderWire}
    | {t: "control-ok"; sessionId: string; resumeToken: string; idx: number; animalId: string; slug: string; start: StartPose; sessionLeft: number; dayLeft: number; stamina: number; /** PC-FEEL item 6: where its canopy range is built round (`canopy-live.ts`): its first start, kept over a resume. Optional (an older server sends none). */ rangeAt?: {x: number; z: number}; /** PC-FEEL (ARK-FOOD): its kind's prey detection range from the session check (m): Hunt glows only within it. Absent: none sent. */ searchM?: number; /** PC-FEEL: the server knows its hunger (a hunter's check and the Ark day): METER's HUNGRY flag is then its Fed, set or clear. Absent: not known (no "not hungry" claim). */ hunger?: true; /** Lane SURFACES: its energy over its day at the start (`lib/ark-day-energy.ts`, from its sleep and its kind's activity). Absent: not known. */ energy?: ArkEnergy; /** PLAY (ARK-FOOD 12-04): not grown yet (the session check's `young`): Play shows for a kind whose young play. Absent: grown or not known. */ young?: true; /** CHALLENGE (ARK-FOOD, app DECISIONS 614): its kind's males contest for females (engine-live's mating system), Court on. Absent: no Challenge. */ contest?: ContestSystemName; /** BITE (app DECISIONS 639): its kind takes blood: a `female` gets Bite, a `male` is told only females bite. Absent: neither. */ bite?: "female" | "male"; /** BITE: a female's host kinds (at most `MAX_HOST_KINDS`): Bite glows near one. */ hosts?: string[]; /** SWAT (app DECISIONS 641): a person with swatting on gets Swat. Absent: no Swat. */ swat?: true; /** SWAT: the mosquito kinds on its island (at most `MAX_HOST_KINDS`): Swat glows near one. */ swatKinds?: string[]; /** SENSES (owner 12-04): the engine's sense switches as engine-live reads them (voyage_config wind_scent, scent_trails, long_calls), so the page senses as the engine finds. Absent: all off. */ senses?: SenseSwitches}
    | {t: "control-denied"; reason: ControlDeniedReason}
    | {t: "released"; reason: ReleaseReason}
    | {t: "notice"; key: NoticeKey}
    /** PC-FEEL (egg raids): the kinds whose eggs this hunter may raid (the session check's `eggKinds`), after control-ok; at most `MAX_EGG_KINDS`. */
    | {t: "eggs"; kinds: string[]}
    | ServerAct;

/** Close codes new in v2 (contract §6.5): the first message was not a valid hello; its `proto` was not 2; full. */
export const CLOSE = {SHUTDOWN: 1001, NOT_HELLO: 4001, WRONG_PROTO: 4002, FULL: 4003} as const;

/** A text frame's limit (ws.ts `MAX_MESSAGE_BYTES` is 4 KB; a text frame here is at most 2,000 characters). */
export const MAX_TEXT_CHARS = 2000;
/** The egg kinds one `eggs` message carries (36-character ids: inside a text frame). */
export const MAX_EGG_KINDS = 45;

// MARK: Text: reading (every field checked; unknown fields dropped)

type Obj = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** M1's `p_app_version` rule. */
const APP_VERSION = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,39}$/;
const TOKEN = /^[0-9a-f]{32}$/;
/** A farm container id (`voyage_animals.container`): short, no spaces or control characters. */
const CONTAINER = /^[0-9A-Za-z][0-9A-Za-z_.:-]{0,63}$/;
const LABEL_CHARS = 80;
/** Positions on the wire are island metres; nothing real lies past this (both islands are under 330 m half-width). */
const COORD_LIMIT = 5000;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isCoord = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT;
const isFiniteNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A per-session sequence number: a positive integer. */
const isSeq = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isIdx = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffff;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

function readJson(text: unknown): Obj | null {
    if (typeof text !== "string" || text.length > MAX_TEXT_CHARS) return null;
    try {
        const value = JSON.parse(text) as unknown;
        return isObj(value) && typeof value.t === "string" ? value : null;
    } catch {
        return null;
    }
}

function readStartPose(v: unknown): StartPose | null {
    if (!isObj(v)) return null;
    if (!isCoord(v.x) || !isCoord(v.y) || !isCoord(v.z) || !isFiniteNum(v.yaw) || !oneOf(MODES, v.mode)) return null;
    return {x: v.x, y: v.y, z: v.z, yaw: v.yaw, mode: v.mode};
}

function readTarget(v: unknown): StrikeTarget | null {
    if (!isObj(v)) return null;
    if (v.kind === "contact") return {kind: "contact"};
    if (v.kind === "animal") return isUuid(v.id) ? {kind: "animal", id: v.id} : null;
    if (v.kind === "farm") return typeof v.container === "string" && CONTAINER.test(v.container) && isUuid(v.speciesProfileId) ? {kind: "farm", container: v.container, speciesProfileId: v.speciesProfileId} : null;
    if (v.kind === "nest") {
        if (!isUuid(v.broodId)) return null;
        const at = isObj(v.at) && isCoord(v.at.x) && isCoord(v.at.z) ? {x: v.at.x, z: v.at.z} : null;
        return at ? {kind: "nest", broodId: v.broodId, at} : {kind: "nest", broodId: v.broodId};
    }
    return null;
}

function readClientAct(m: Obj): ClientAct | null {
    switch (m.act) {
        case "strike": {
            const target = readTarget(m.target);
            return isSeq(m.seq) && target ? {t: "act", act: "strike", seq: m.seq, target} : null;
        }
        case "court":
            return isSeq(m.seq) && isUuid(m.partnerId) ? {t: "act", act: "court", seq: m.seq, partnerId: m.partnerId} : null;
        case "challenge":
            return isSeq(m.seq) && isUuid(m.rivalId) && isUuid(m.femaleId) && m.rivalId !== m.femaleId ? {t: "act", act: "challenge", seq: m.seq, rivalId: m.rivalId, femaleId: m.femaleId} : null;
        case "bite":
            return isSeq(m.seq) && isUuid(m.hostId) ? {t: "act", act: "bite", seq: m.seq, hostId: m.hostId} : null;
        case "swat":
            return isSeq(m.seq) && isUuid(m.mosquitoId) ? {t: "act", act: "swat", seq: m.seq, mosquitoId: m.mosquitoId} : null;
        case "consent":
            return isUuid(m.offerId) && typeof m.accept === "boolean" ? {t: "act", act: "consent", offerId: m.offerId, accept: m.accept} : null;
        case "move":
            return isSeq(m.seq) && oneOf(ENGINE_MOVES, m.move) ? {t: "act", act: "move", seq: m.seq, move: m.move} : null;
        case "narrate":
            return isSeq(m.seq) && oneOf(NARRATE_RECIPES, m.recipe) ? {t: "act", act: "narrate", seq: m.seq, recipe: m.recipe} : null;
        case "behaviour":
            return isSeq(m.seq) && isBehaviourId(m.behaviour) ? {t: "act", act: "behaviour", seq: m.seq, behaviour: m.behaviour} : null;
        default:
            return null;
    }
}

/**
 * A client's text frame (the server reads it), or null when anything in it is malformed. A `hello` reads whatever its
 * `proto` (an integer), so the room can tell a stale page (4002) from a socket that never said hello (4001); its
 * optional fields are dropped when they don't fit.
 */
export function parseClientText(text: unknown): TextToServer | null {
    const m = readJson(text);
    if (!m) return null;
    switch (m.t) {
        case "hello": {
            if (typeof m.proto !== "number" || !Number.isSafeInteger(m.proto) || !isIslandId(m.island)) return null;
            const out: Extract<TextToServer, {t: "hello"}> = {t: "hello", proto: m.proto, island: m.island};
            if (oneOf(TIERS, m.tier)) out.tier = m.tier;
            if (oneOf(CLIENT_KINDS, m.client)) out.client = m.client;
            if (typeof m.appVersion === "string" && APP_VERSION.test(m.appVersion)) out.appVersion = m.appVersion;
            if (m.pitch === true) out.pitch = true;
            return out;
        }
        case "view": {
            if (!isCoord(m.x) || !isCoord(m.z)) return null;
            if (m.r !== undefined && !isFiniteNum(m.r)) return null;
            return m.r === undefined ? {t: "view", x: m.x, z: m.z} : {t: "view", x: m.x, z: m.z, r: m.r};
        }
        case "control": {
            const start = readStartPose(m.start);
            return typeof m.ticket === "string" && m.ticket.length <= 400 && start ? {t: "control", ticket: m.ticket, start} : null;
        }
        case "resume":
            return isUuid(m.sessionId) && typeof m.token === "string" && TOKEN.test(m.token) ? {t: "resume", sessionId: m.sessionId, token: m.token} : null;
        case "release":
            // (An absent reason is `player`, as v1's release was; a reason the contract doesn't name refuses the message.)
            if (m.reason === undefined) return {t: "release"};
            return oneOf(PAGE_RELEASE_REASONS, m.reason) ? {t: "release", reason: m.reason} : null;
        case "act":
            return readClientAct(m);
        default:
            return null;
    }
}

/** BITE: a female's host kinds, uuids only, at most `MAX_HOST_KINDS`; none: no field. */
function hostsField(v: unknown[]): {hosts?: string[]} {
    const hosts = v.filter(isUuid).slice(0, MAX_HOST_KINDS);
    return hosts.length ? {hosts} : {};
}

/** SWAT: the island's mosquito kinds, uuids only, at most `MAX_HOST_KINDS`; none: no field. */
function swatKindsField(v: unknown[]): {swatKinds?: string[]} {
    const swatKinds = v.filter(isUuid).slice(0, MAX_HOST_KINDS);
    return swatKinds.length ? {swatKinds} : {};
}

const NPC_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const NPC_STYLE = /^[a-z_]{1,24}$/;
const isLabel = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= LABEL_CHARS;

function readServerAct(m: Obj): ServerAct | null {
    switch (m.act) {
        case "threat":
            return isIdx(m.hunterIdx) ? {t: "act", act: "threat", hunterIdx: m.hunterIdx, ...(m.swat === true ? {swat: true as const} : {})} : null;
        case "npc": {
            if (!isUuid(m.hunterId)) return null;
            if (m.phase === "end") {
                if (!oneOf(NPC_ENDS, m.end)) return null;
                if (m.actId !== undefined && !isUuid(m.actId)) return null;
                if (m.at !== undefined && !isFiniteNum(m.at)) return null;
                return {t: "act", act: "npc", phase: "end", hunterId: m.hunterId, end: m.end, ...(m.actId !== undefined ? {actId: m.actId as string} : {}), ...(m.at !== undefined ? {at: m.at as number} : {})};
            }
            if (m.phase !== "threat" || typeof m.slug !== "string" || !NPC_SLUG.test(m.slug) || typeof m.style !== "string" || !NPC_STYLE.test(m.style)) return null;
            const pt = (v: unknown): v is {x: number; z: number} => typeof v === "object" && v !== null && isFiniteNum((v as Obj).x) && isFiniteNum((v as Obj).z);
            const r = (typeof m.reach === "object" && m.reach !== null ? m.reach : {}) as Obj;
            const rx = r.x, rz = r.z, rr = r.r;
            if (!pt(m.from) || !isFiniteNum(rx) || !isFiniteNum(rz) || !isFiniteNum(rr) || rr <= 0 || !isFiniteNum(m.lead) || m.lead < 0 || !isFiniteNum(m.giveUp) || m.giveUp <= 0 || m.giveUp > 600) return null;
            return {t: "act", act: "npc", phase: "threat", hunterId: m.hunterId, slug: m.slug, style: m.style, from: {x: m.from.x, z: m.from.z}, lead: m.lead, giveUp: m.giveUp, reach: {x: rx, z: rz, r: rr}};
        }
        case "flew":
            return isIdx(m.swatterIdx) && isIdx(m.mosquitoIdx) ? {t: "act", act: "flew", swatterIdx: m.swatterIdx, mosquitoIdx: m.mosquitoIdx} : null;
        case "outcome": {
            if (!isUuid(m.actId) || !oneOf(ACT_KINDS, m.kind) || !isIdx(m.hunterIdx) || !isFiniteNum(m.at)) return null;
            const resultOk = m.kind === "hunt" ? oneOf(HUNT_RESULTS, m.result) : m.kind === "bond" ? m.result === "bond" : m.kind === "challenge" ? oneOf(CHALLENGE_RESULTS, m.result) : m.kind === "bite" ? m.result === "bit" : m.kind === "swat" ? oneOf(SWAT_RESULTS, m.result) : m.result === "made";
            if (!resultOk) return null;
            const out: Extract<ServerAct, {act: "outcome"}> = {t: "act", act: "outcome", actId: m.actId, kind: m.kind, result: m.result as HuntResult | "bond" | "made" | ChallengeResult | "bit" | SwatResult, hunterIdx: m.hunterIdx, at: m.at};
            if (m.femaleId !== undefined) {
                if (m.kind !== "challenge" || !isUuid(m.femaleId)) return null;
                out.femaleId = m.femaleId;
            }
            if (m.seq !== undefined) {
                if (!isSeq(m.seq)) return null;
                out.seq = m.seq;
            }
            if (m.preyIdx !== undefined) {
                if (!isIdx(m.preyIdx)) return null;
                out.preyIdx = m.preyIdx;
            }
            if (m.preyId !== undefined) {
                if (!isUuid(m.preyId)) return null;
                out.preyId = m.preyId;
            }
            if (m.decidesAt !== undefined) {
                if (!isFiniteNum(m.decidesAt)) return null;
                out.decidesAt = m.decidesAt;
            }
            if (m.ate !== undefined) {
                if (m.ate !== false || out.result !== "caught") return null;
                out.ate = false;
            }
            return out;
        }
        case "void":
            return isUuid(m.actId) && oneOf(VOID_REASONS, m.reason) ? {t: "act", act: "void", actId: m.actId, reason: m.reason} : null;
        case "refusal":
            return isSeq(m.seq) && oneOf(REFUSAL_CODES, m.code) ? {t: "act", act: "refusal", seq: m.seq, code: m.code} : null;
        case "court":
            return isUuid(m.offerId) && isIdx(m.fromIdx) && isFiniteNum(m.expiresIn) && m.expiresIn >= 0 ? {t: "act", act: "court", offerId: m.offerId, fromIdx: m.fromIdx, expiresIn: m.expiresIn} : null;
        case "narrate":
            return isIdx(m.idx) && oneOf(NARRATE_RECIPES, m.recipe) ? {t: "act", act: "narrate", idx: m.idx, recipe: m.recipe} : null;
        case "behaviour":
            return isIdx(m.idx) && isBehaviourId(m.behaviour) ? {t: "act", act: "behaviour", idx: m.idx, behaviour: m.behaviour} : null;
        default:
            return null;
    }
}

/** Orders: a frame's order beat, as a field to spread (none when absent or malformed). */
const orderField = (v: unknown): {order?: OrderWire} => {
    const order = readOrderWire(v);
    return order ? {order} : {};
};

/** A server's text frame (the page reads it), or null when anything in it is malformed. */
export function parseServerText(text: unknown): TextToClient | null {
    const m = readJson(text);
    if (!m) return null;
    switch (m.t) {
        case "welcome":
            return typeof m.proto === "number" && Number.isSafeInteger(m.proto) && isIslandId(m.island) && isFiniteNum(m.epochBase) && isFiniteNum(m.unit) && m.unit > 0 && isFiniteNum(m.rate) && isFiniteNum(m.aoi) && oneOf(TIERS, m.tier)
                ? {t: "welcome", proto: m.proto, island: m.island, epochBase: m.epochBase, unit: m.unit, rate: m.rate, aoi: m.aoi, tier: m.tier}
                : null;
        case "joined":
            return isIdx(m.idx) && isUuid(m.animalId) && typeof m.slug === "string" && m.slug.length <= 120 && isIslandId(m.island) && isLabel(m.label) && typeof m.named === "boolean"
                ? {t: "joined", idx: m.idx, animalId: m.animalId, slug: m.slug, island: m.island, label: m.label, named: m.named, ...(isAutopilotIntent(m.goal) ? {goal: m.goal} : {}), ...orderField(m.order)}
                : null;
        case "left":
            return isIdx(m.idx) ? {t: "left", idx: m.idx} : null;
        case "presence":
            return isIdx(m.idx) && isLabel(m.label) && typeof m.named === "boolean" ? {t: "presence", idx: m.idx, label: m.label, named: m.named, ...(isAutopilotIntent(m.goal) ? {goal: m.goal} : {}), ...orderField(m.order)} : null;
        case "control-ok": {
            const isRangeAt = (v: unknown): v is {x: number; z: number} => typeof v === "object" && v !== null && isFiniteNum((v as {x: unknown}).x) && isFiniteNum((v as {z: unknown}).z);
            const start = readStartPose(m.start);
            return isUuid(m.sessionId) && typeof m.resumeToken === "string" && TOKEN.test(m.resumeToken) && isIdx(m.idx) && isUuid(m.animalId) && typeof m.slug === "string" && m.slug.length <= 120 && start && isFiniteNum(m.sessionLeft) && isFiniteNum(m.dayLeft) && isFiniteNum(m.stamina)
                ? {t: "control-ok", sessionId: m.sessionId, resumeToken: m.resumeToken, idx: m.idx, animalId: m.animalId, slug: m.slug, start, sessionLeft: m.sessionLeft, dayLeft: m.dayLeft, stamina: m.stamina, ...(isRangeAt(m.rangeAt) ? {rangeAt: {x: m.rangeAt.x, z: m.rangeAt.z}} : {}), ...(typeof m.searchM === "number" && Number.isFinite(m.searchM) && m.searchM > 0 && m.searchM <= 2000 ? {searchM: m.searchM} : {}), ...(m.hunger === true ? {hunger: true as const} : {}), ...(isArkEnergy(m.energy) ? {energy: {value: m.energy.value, awake: m.energy.awake, since: m.energy.since}} : {}), ...(m.young === true ? {young: true as const} : {}), ...(oneOf(CONTEST_SYSTEMS, m.contest) ? {contest: m.contest} : {}), ...(m.senses && typeof m.senses === "object" ? {senses: senseSwitchesOf(m.senses as Record<string, unknown>)} : {}), ...(m.bite === "female" || m.bite === "male" ? {bite: m.bite} : {}), ...(m.bite === "female" && Array.isArray(m.hosts) ? hostsField(m.hosts) : {}), ...(m.swat === true ? {swat: true as const, ...(Array.isArray(m.swatKinds) ? swatKindsField(m.swatKinds) : {})} : {})}
                : null;
        }
        case "control-denied":
            return oneOf(CONTROL_DENIED_REASONS, m.reason) ? {t: "control-denied", reason: m.reason} : null;
        case "released":
            return oneOf(RELEASE_REASONS, m.reason) ? {t: "released", reason: m.reason} : null;
        case "notice":
            return oneOf(NOTICE_KEYS, m.key) ? {t: "notice", key: m.key} : null;
        case "eggs":
            return Array.isArray(m.kinds) && m.kinds.length <= MAX_EGG_KINDS && m.kinds.every((k) => typeof k === "string" && k.length <= 64) ? {t: "eggs", kinds: m.kinds as string[]} : null;
        case "act":
            return readServerAct(m);
        default:
            return null;
    }
}

/** The text frame for a message (the server's and the page's one way out). */
export function encodeText(message: TextToServer | TextToClient): string {
    return JSON.stringify(message);
}

/** The bytes a binary message costs on the wire, with TLS, WebSocket and TCP/IP framing (design §2.3: about 66 B). */
export const FRAME_OVERHEAD_BYTES = 66;
