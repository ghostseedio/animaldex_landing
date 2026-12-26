/**
 * The room core of `ark-control`: one room per island (docs/ark/player-control-contract.md §6). It holds the watchers
 * and the controllers, checks every pose (`validate.ts`), runs the meters and the limits, heartbeats the locks through
 * the store, sends each viewer the nearest controlled animals at its tier's rate, and routes the act channel (§6.3) to
 * engine-live (`EngineClient`). There is no release plan, no NPC world, no crossing and no Talk here: engine-live decides
 * every outcome, and a released body blends back to its schedule pose on the page (rule book §5.3).
 *
 * Transport-agnostic and runtime-agnostic: no Node APIs. The transport gives it `ClientLink`s and frames; the store
 * (`Store`, M1's three calls) and the engine (`EngineClient`) are its only ways out.
 */

import {momentBits} from "@/ark-control/moments";
import {ForestSurfaces, syncForest, type ForestNow} from "@/ark-control/forest";
import type {CanopyRange} from "@/ark-scene/positions/canopy-range";
import {abilitiesOf, controllable, type Abilities} from "@/ark-control/species";
import {behavioursOf, contestDisplayOf, courtDisplayOf, PLAY_ID, playOfKind} from "@/ark-control/behaviours";
import {ISLANDS, type IslandId} from "@/ark-control/islands";
import {nothingShows, showsAct} from "@/ark-control/order-seen";
import {bedGround, inTank, livesOnBed, penGround, tankGround, tankMargin} from "@/ark-control/order-ground";
import {swimY} from "@/ark-control/order-way";
import {
    CLOSE,
    CONTROL_DENIED_REASONS,
    decodeBinary,
    encodeCorrection,
    encodeMeter,
    encodePong,
    encodePose,
    encodeSnapshot,
    SNAPSHOT_FLAG,
    encodeText,
    ENTITY_FLAG,
    FRAME_OVERHEAD_BYTES,
    METER_FLAG,
    parseClientText,
    PROTOCOL_VERSION,
    unwrapMs,
    wrapAngle,
    type Behaviour,
    type ClientAct,
    type ClientKind,
    type Clip,
    type ControlDeniedReason,
    type CorrectionReason,
    type Mode,
    type NarrateRecipe,
    type PageReleaseReason,
    type RefusalCode,
    type ReleaseReason,
    type ServerAct,
    type SnapshotEntity,
    type StartPose,
    type TextToClient,
    type TextToServer,
    type VoidReason,
    type WirePose,
    MAX_EGG_KINDS,
    type HuntResult,
    type NpcEnd,
    type PoseMessage,
    type SenseSwitches
} from "@/ark-control/protocol";
import {verifyTicket, type Ticket} from "@/ark-control/ticket";
import {AUTO_DT, AUTOPILOT_CLAIM_LIMIT, AUTOPILOT_MAX_PER_ROOM, AUTOPILOT_POLL_MS, AUTOPILOT_ROOM_SHARE, autoInput, autopilotGoal, facingGoal, newPlan, ringSearch, standable, voidPlan, type AutoPlan} from "@/ark-control/autopilot";
import type {AutopilotIntent} from "@/ark-control/autopilot-intents";
import {keptOrderSteps, type KeptPlace} from "@/ark-control/kept-orders";
import {hunterStart, type OrderHunter} from "@/ark-control/order-hunter";
import {atALoss, dangerYaw, newOrderRun, orderInput, orderScript, stepOf, voidOrder, wireOrder, type OrderClaim, type OrderClaimHunter, type OrderClaimTarget, type OrderRun, type OrderWire} from "@/ark-control/order-plans";
import {allArrived, gatherInput, newGatherRun, ringRadius, slotPoint, type GatherClaim, type GatherRun, type GatherWord} from "@/ark-control/gathering-live";
import type {OrderRecorderHooks} from "@/ark-control/order-recorder";
import {startMover, stepMover, type ControlInput, type MoverState} from "@/ark-control/movement";
import {standingCell, type Terrain} from "@/ark-control/terrain";
import {cellAllows, standingStart, swimBand, type AnimalFacts, restingY} from "@/ark-control/rules";
import {zooPenAt} from "@/ark-control/zoo-pens";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import {canStrike, drainKind, freshMeters, payContestLoss, payStrike, restClip, signals, stepMeters, type Meters} from "@/ark-control/meters";
import {suitability, type AnimalHome} from "@/ark-control/habitat";
import {AOI_CAP, DISCONNECT_GRACE_S, HEARTBEAT_S, isTier, LOCK_TTL_S, MAX_CONTROLLERS_PER_ROOM, METER_HZ, SESSION_LIMIT_S, SNAPSHOT_HZ, StartLimiter, timeLeft, type Tier} from "@/ark-control/session";
import type {NpcStrikeAct, NpcThreatAnswer, SwatRequest, BiteRequest, CheckFacts, EngineClient, EngineEnvelope, EngineRefusal, HuntAct, HuntChase, HuntRequest, SessionCheck, SessionEnvelope} from "@/ark-control/engine";
import {AreaTracker, chooseArea, type Spot} from "@/ark-control/aoi";
import {CONTACT_HOLD_MS, inContact, penAttested, PoseTrail} from "@/ark-control/contact";
import {npcChaseOf, startNpcChase, stepNpcChase, type NpcChase} from "@/ark-control/npc-chase";
import {ZONE_SITES} from "@/ark-scene/world";
import {RELEASE_HOLD_S, RELEASE_WALK_MAX_S} from "@/ark-scene/positions/release-path";
import {ZONE_REGION, type ArkArea, type ArkZone} from "@/ark-scene/types";
import {arkDayEnergy} from "@/lib/ark-day-energy";
import type {ArkEnergy} from "@/lib/ark-animal-status";

export interface ClientLink {
    send(data: ArrayBuffer | string): void;
    close(code?: number, reason?: string): void;
}

/** The animal as `ark_live_start_v1` answers it (M1), with its controller's presence label (decision 531). */
export type StoreAnimal = {
    id: string;
    slug: string;
    species_profile_id?: string | null;
    kind_species_profile_id?: string | null;
    zone: ArkZone;
    area: ArkArea | null;
    island: IslandId;
    /** A zoo animal's enclosure key (`voyage_animals.enclosure`, `<type>-<n>`), or null. */
    enclosure: string | null;
    container?: string | null;
    slot?: number | null;
    slot_rank?: number | null;
    sex?: string | null;
    label: string;
    named: boolean;
};

export type StartResult =
    | {ok: true; animal: StoreAnimal; quota: {session_limit_s: number; day_used_s: number; day_limit_s: number}}
    | {ok: false; reason: ControlDeniedReason};

/**
 * One `ark_live_heartbeat_v1` beat: the session and its last accepted pose. `yaw` is the facing M2 keeps
 * (lane PC-RESTS-READ: `voyage_control_locks.pose_yaw`, then `voyage_player_rests.yaw` when the session ends), read by
 * LOCATION's release rule. M1 alone ignores the key. Sent wrapped to [0, 2π): M2 refuses a facing past ±1000 rad (it
 * keeps NULL then), and a client's yaw is taken as sent, so an unwrapped one could lose the facing. A non-finite yaw goes
 * as JSON null, which M2 also keeps as NULL.
 */
export type Beat = {session: string; x: number; z: number; y: number; mode: Mode; yaw: number};

/**
 * `ark_live_heartbeat_v1`'s answer. `gone` lists the sessions that must end, with the reason to end them with (`ended`:
 * no live lock is known, so the session is already closed); `live` the presence label of each one that goes on.
 */
export type HeartbeatResult = {
    ok: true;
    on: boolean;
    extended: number;
    gone: Array<{session: string; animal: string | null; reason: string}>;
    live: Array<{session: string; label: string; named: boolean}>;
};

/** What `voyage_control_sessions` keeps of a session (M1 reads these three). */
export type SessionStats = {distance_m: number; max_speed: number; rejections: number};

/** `ark_live_end_v1`'s reasons: every release reason but `lost`, which only the database sets (a lock past its expiry). */
export type EndReason = Exclude<ReleaseReason, "lost">;

/** M2's behaviour put's answer (`ark_live_behaviour_v1`): recorded, or why not (its `code`: `cooling_down`, one of each id a minute; `not_now`). */
export type BehaviourResult = {ok: true} | {ok: false; reason: string};

/** M1's three calls (role `ark_live`), and M2's behaviour put. */
export interface Store {
    start(args: {nonce: string; sessionId: string; userId: string; animalId: string; island: IslandId; client: ClientKind | null; appVersion: string | null; move: string | null}): Promise<StartResult>;
    heartbeat(beats: Beat[]): Promise<HeartbeatResult>;
    end(sessionId: string, reason: EndReason, stats: SessionStats): Promise<void>;
    /**
     * M2's `ark_live_behaviour_v1` (decision 538; rule book §10.3): records a behaviour act for a live session that holds
     * its lock, with the RELEASE engine-live last reported. Absent or failing (M2 not applied yet), nothing is recorded.
     */
    behaviour?(sessionId: string, behaviour: Behaviour, release: string): Promise<BehaviourResult>;
    /**
     * Animal Bond live autopilot (lane bond-live; CONTRACT amendment bond-live 02:30): `ark_live_autopilot_claim_v1`. It
     * claims this island's pending physical-goal intents (none while `ark_intent_autopilot` is off) and mints each a
     * ticket for `start`. Absent (an older store, or the function not applied): no autopilot.
     */
    autopilotClaim?(island: IslandId, limit: number): Promise<AutopilotClaim[]>;
    /**
     * Orders (lane orders-scene; DESIGN §7): `ark_live_order_claim_v1`. It claims this island's orders that were just
     * judged (none while the app switch `ark_orders` is off, or for a user it does not allow) and mints each a ticket for
     * `start`, as the autopilot claim does. Absent (an older store, or the function not applied): no orders acted.
     */
    orderClaim?(island: IslandId, limit: number): Promise<OrderClaim[]>;
    /** A claimed order nobody could be shown (only for a claim that says `reportUnshown`). */
    orderUnshown?(orderId: string): Promise<void>;
    /**
     * Live gatherings (lane GATHER-LIVE): `ark_live_gathering_claim_v1` (this island's fresh gatherings, each once),
     * `ark_live_gathering_report_v1` (arrivals, members that could not come, the end) and `ark_live_gathering_state_v1` (the
     * circle's times). Absent (an older store, or the functions not applied): no gatherings acted.
     */
    gatheringClaim?(island: IslandId, limit: number): Promise<GatherClaim[]>;
    gatheringReport?(gatheringId: string, report: GatherReport): Promise<void>;
    gatheringState?(ids: string[]): Promise<Array<{gatheringId: string; status: string | null; circleFrom: number | null; circleTo: number | null; waitS: number}>>;
}

/** What the room tells the database of a gathering (`ark_live_gathering_report_v1`). */
export type GatherReport = {placed?: Record<string, {from: [number, number]; slot: [number, number]}>; arrived?: Record<string, number>; missing?: Array<{animal_id: string; why: string}>; all_arrived?: boolean; ended?: boolean};

export type {OrderClaim} from "@/ark-control/order-plans";

/** One claimed intent, ready to start (its ticket's nonce, as a human's start redeems one). The user id stays in ark-control. */
export type AutopilotClaim = {intentId: string; intent: AutopilotIntent; userId: string; animalId: string; island: IslandId; nonce: string; slot: number | null; slotRank: number | null; speciesProfileId: string | null};

/**
 * An autopilot session's own state: the intent, the planner, the mover it steers and its last pose's fate. An Orders
 * session (lane orders-scene) has `order` (its script's run, its layer, when its beat began) in place of an intent's plan:
 * `intent` null, `plan` null.
 */
/** What `keptPlace` needs of a kept animal. */
export type KeptAnimal = {id: string; slug: string; zone: ArkZone; area: ArkArea | null; enclosure: string | null; speciesProfileId: string | null; slot: number | null; slotRank: number | null; origin?: string; container?: string};

/** An order's opening (`openAuto`): where it is drawn when only the page knows (`freePlace`), and, set by a start that failed, why, and whether a moment later may do better. */
type OrderOpening = {freeAt?: (check: SessionCheck) => {x: number; y: number; z: number} | null; not?: {why: string; later: boolean}};
/** A place an order may find its animal at, its home there; `guess`: nobody knows where it is, the middle of its zone. */
type OrderPlaceAt = {at: {x: number; y?: number; z: number}; home: HomeDisc; guess?: true};
/** An order that could not begin just now is tried again this often (ms) and this many times: its ticket lives two minutes. */
export const ORDER_AGAIN_MS = 2_500;
export const ORDER_AGAIN_MOST = 16;
/** Round a place its kind can't be at itself, the nearest it can is looked for this far out (m), on this many bearings. */
const NEAR_M = [0.4, 0.8, 1.5, 2.5, 4, 6, 9, 13, 18, 25];
const NEAR_BEARINGS = 12;

/** A claimed order's times (epoch ms), for the one log line that says how long it took to be seen. */
type OrderTiming = {orderId: string; asked: number; claimed: number; from: {x: number; z: number; yaw: number}; open?: number};

export type AutoState = {timing?: OrderTiming; intentId: string; intent: AutopilotIntent | null; plan: AutoPlan | null; mover: MoverState; seq: number; refused: boolean; order?: {run: OrderRun; layer: "engine" | "scene"; at: number}; gather?: GatherRun};

/** A live gathering being acted (lane GATHER-LIVE): its claim, its sessions, who arrived, who is missing, the database's word. */
type LiveGathering = {claim: GatherClaim; sessions: Set<string>; arrived: Set<string>; missing: Set<string>; allAt: number | null; word: GatherWord; ended: boolean};
/** How often the circle's times are read while a gathering is acted (ms), and a gathering session's bound (s). */
const GATHER_STATE_MS = 2_000;
const GATHER_LIMIT_S = 1_200;

/** The anonymous label every autopilot session carries (investigation §3): never the owner's. */
export const AUTOPILOT_LABEL = "Voyager";

/** A home disc (island metres). */
export type HomeDisc = {x: number; z: number; r: number};
export type HomeLookup = (facts: AnimalFacts, a: Abilities) => HomeDisc;

export type RoomOptions = {
    /**
     * Lane ARBOREAL: a tree-dweller's canopy range while `voyage_config.canopy_range` is on (`positions/canopy-range.ts`
     * canopyRange from its schedule home and display length), else null: its crossings to the next tree are checked
     * against it (`validate.ts` crossVerdict). Absent: none (a crossing's poses get the usual climb checks).
     */
    canopyRange?: ((s: Session) => CanopyRange | null) | null;
    /**
     * Lane SURFACES: the wild island's logging at a moment (`forest-live.ts` forestAt, from `voyage_config.forestry`), or
     * null: off. The terrain follows it each tick as the page's does (`forest.ts`: felled trees gone, stumps, logs and
     * limbs solid as drawn, saplings their drawn size). Absent: the terrain as built.
     */
    forestry?: ((nowMs: number) => ForestNow | null) | null;
    island: IslandId;
    terrain: Terrain;
    ticketKey: string;
    store: Store;
    engine: EngineClient;
    now: () => number;
    epochBase: number;
    /** One live session per person across every room in this process (D2; the database's user lock is the real one). */
    userSessions?: Map<string, {island: IslandId; sessionId: string}>;
    /** Where an animal's home disc is, for the loose start check (old row 64). Default: its zone's site. */
    homeOf?: HomeLookup;
    /** The Ark day at a moment (epoch ms), for the HUNGRY flag from the session check's `dueFrom`. Absent: never set. */
    arkDay?: (nowMs: number) => number;
    /**
     * Its kind's activity (diurnal, nocturnal, crepuscular, cathemeral, any) by slug on this island, as the engine reads it
     * when none is stored (the positions atlas sheet's, `awake.ts` activityOf): control-ok's `energy` is worked out from it.
     * Absent, or null for a kind: its energy is not sent (the page says not known).
     */
    activityOf?: (slug: string) => string | null;
    /** A watcher's snapshot rate cap (Hz; lane PC-LIVE-SERVER's scope says 5). Absent: its tier's rate (contract §6.5). */
    watcherHz?: number;
    /** The room's cap on controlled animals (contract §6.5: `MAX_CONTROLLERS_PER_ROOM`; tests set others). */
    maxControllers?: number;
    /**
     * PvP (rule book §8; the `player_pvp` switch): whether a strike at a controlled animal may lock on and warn its player.
     * Given, it decides (tests; a forced off). Absent (the server): engine-live's session check says (`SessionCheck.pvp`,
     * PC-FEEL item 4), off unless it says on: every such strike is then refused `not_now`, with no hold and no `threat`.
     */
    pvp?: boolean;
    /** engine-live's RELEASE as last read from its `/health` (live-intents §3.2), for the behaviour put. Absent: none. */
    release?: () => string | null;
    log?: (line: string) => void;
    /**
     * Animal Bond live autopilot (lane bond-live): on (`ARK_CONTROL_AUTOPILOT=1`), the room claims autopilot intents
     * through `Store.autopilotClaim` every `AUTOPILOT_POLL_MS`; the claim answers nothing while the app switch
     * `ark_intent_autopilot` is off. Absent or false: none, and the room is exactly as before (byte-identical frames).
     */
    autopilot?: boolean;
    /** Launches pause while this says no (the egress meter past 80 % of the month's cap). Absent: open. */
    autopilotOpen?: () => boolean;
    /**
     * (lane SERVER-MENTIONS) Where a claimed order's TARGET animal is drawn (an animal the room has no live session for: its atlas home from
     * the claim's `target`), or null. Absent: only a target live in this room is found; an order aimed at anyone else is acted as before.
     */
    orderTargetAt?: (target: OrderClaimTarget) => {x: number; z: number} | null;
    /** Where a kept animal is drawn and what holds it (`kept-place.ts`), or null. Absent: kept animals act no order. */
    keptPlace?: (terrain: Terrain, animal: KeptAnimal) => KeptPlace | null;
    /** Where the page draws an animal that lives free on the town's island (`kept-place.ts` townFreePlace), for an order to one with no atlas home there, or null. */
    freePlace?: (terrain: Terrain, animal: KeptAnimal) => {x: number; y: number; z: number} | null;
    /** How often the order claim is asked (ms); absent: `AUTOPILOT_POLL_MS`. */
    orderPollMs?: number;
    /** A claimed animal's atlas home (`positions.ts` homeOf from its slot), where viewers draw it, or null. Absent: none. */
    autopilotHome?: (claim: Pick<AutopilotClaim, "slot" | "slotRank" | "speciesProfileId">, facts: AnimalFacts) => {x: number; z: number} | null;
    /** Shared by the process's rooms (as `userSessions`): each live autopilot session's cancel, by session id. */
    autopilotCancels?: Map<string, (reason: EndReason) => Promise<void>>;
    /**
     * Orders (lane orders-scene): on (`ARK_CONTROL_ORDERS=1`), the room claims judged orders through `Store.orderClaim`
     * every `AUTOPILOT_POLL_MS` and acts each out as an autopilot session (`order-plans.ts`); the claim answers nothing
     * while the app switch `ark_orders` is off. Absent or false: none, and the room is exactly as before (byte-identical
     * frames). Shares the autopilot's gate (`autopilotOpen`), home and cancels.
     */
    orders?: boolean;
    /**
     * Live gatherings (lane GATHER-LIVE): on (`ARK_CONTROL_GATHERINGS=1`), the room claims this island's fresh gatherings every
     * `AUTOPILOT_POLL_MS` and walks their animals to the ring, holds them there while they talk, and walks them home
     * (`gathering-live.ts`). These sessions hold no database lock and no person's quota. Absent or false: none (byte-identical).
     */
    gatherings?: boolean;
    /** Order replays (lane R1, `order-recorder.ts`): watches order sessions' accepted poses and beats; never sends or changes anything. */
    orderRecorder?: OrderRecorderHooks;
};

/**
 * An act request's deadline (`SessionEnvelope.notAfter` = the press plus this): engine-live starts no put at or after it
 * and answers `not_now` instead. It covers live-intents §6's lease waits and retries (about 12 s); a press that would
 * also need the after-commit sync on top is answered `not_now`, with nothing put.
 */
export const ENGINE_DEADLINE_MS = 13_000;
/** D8 STAGE 2: the room's `/v1/threat` ask, once an Ark step (1/96 of an Ark day, `ARK_DAY_MS` = 14 real days / 365: 34.52 s). */
export const NPC_THREAT_EVERY_MS = Math.round((14 * 86_400_000) / 365 / 96);
/** How long past `notAfter` the room still waits for the answer of a put engine-live began just before it. */
export const ANSWER_MARGIN_MS = 2_000;
/**
 * ark-control's own wait for an engine answer (live-intents §6): then the actor is told `not_now`. The request still
 * counts as in flight until it settles, and an act it then reports is shown all the same (the tick applies it).
 */
export const ACT_TIMEOUT_MS = ENGINE_DEADLINE_MS + ANSWER_MARGIN_MS;
/** A town nest raid (egg raids): the hunter's search where the check gave none (m; the page's own default, `practicePrey`), and the slack for a nest's own size and the page's drawing. */
export const NEST_REACH_M = 80;
export const NEST_SLACK_M = 3;
/** How long a strike or plunge clip is relayed after its outcome (before one, the room shows the animal's last other clip). */
export const STRIKE_CLIP_MS = 2_000;
/** PC-FEEL item 4: a pause in running shorter than this is the same run (its lead stays the one from its start). */
export const RUN_GAP_MS = 1_500;
/** PC-FEEL item 4: how far off (m) another controlled animal's lead is noted at a run's start. */
export const CHASE_LEAD_MAX_M = 150;
/** One narration relay per session this often; more are dropped quietly (they have no engine effect). */
export const NARRATE_COOLDOWN_MS = 3_000;
/** `ark_live_heartbeat_v1` takes at most this many beats a call (M1 raises past it): more sessions go in more calls. */
export const HEARTBEAT_BATCH = 200;
/** M2's behaviour put records one act of each id per session a real minute (rule book §10.3): the room asks no more often. */
export const BEHAVIOUR_EVERY_MS = 60_000;
/** And at most this many behaviour acts of one session a minute in all (M2's bound, as the ids are open text). */
export const BEHAVIOUR_MOST = 20;
/** After a behaviour put fails (M2 not applied yet, say), presses are answered `not_now` this long without asking again. */
const BEHAVIOUR_RETRY_MS = 60_000;
/** A socket's area of interest is chosen again at most this often (ms; 5 Hz): its poses still go out at its full rate. */
export const AREA_EVERY_MS = 200;
/** The room ends a session or day limit this long (s) before M1 would, so its closing beat still writes the pose. */
export const LIMIT_MARGIN_S = 2;
/** The session check's allowance (live-intents §3.3: at most `sessionMin`). */
const CHECK_MINUTES = SESSION_LIMIT_S / 60;
/** An order's: it is over in seconds. The engine lets a parent leave its eggs or young that long, and no longer (live-intents §3.3). */
const ORDER_CHECK_MINUTES = 1;
const ACT_CLIPS: ReadonlySet<Clip> = new Set<Clip>(["strike", "plunge"]);
/** A Court offer to a controlled partner's player stands this long (rule book §9 `consentSeconds`). */
export const CONSENT_MS = 30_000;
/** ...and is withdrawn once the pair is this much (m) further apart than at the offer: walking away refuses. */
export const OFFER_WALK_AWAY_M = 10;
/** engine-live requests per session: this many at once, then one more every `ACT_REFILL_MS` (more are `not_now`). */
export const ACT_BURST = 3;
export const ACT_REFILL_MS = 5_000;
/** Acts remembered (by id: their animals) so a later void reaches the same area; at most this many, this long. */
const ACT_MEMORY_MAX = 2000;
const ACT_MEMORY_MS = 30 * 60_000;

/** A PvP strike being held (rule book §7.6): the press's seq and the hunter's pose at it, the prey's session, since when. */
type Hold = {seq: number; prey: string; since: number; contact: HuntRequest["contact"]; /** SWAT: a swat's dodge window, not a strike's. */ swat?: true};

/**
 * SWAT (app DECISIONS 641): a steered mosquito's dodge window, from the warning to the hand landing. An ESTIMATE, not a
 * cited value: a game allowance for the player's own reaction (a simple visual reaction is ~200-250 ms) plus a move out of
 * contact, so a player who sees "Fly off!" has a fair chance. Whether she escapes is the player's; whether a swat that
 * lands kills is the engine's draw (the wild odds). Tune it on play.
 */
export const SWAT_DODGE_MS = 600;
/** A Court offer to a controlled partner's player (rule book §9). `apart`: the pair's distance at the offer (m). */
type Offer = {id: string; from: string; to: string; seq: number; expiresAt: number; apart: number};
/** One pass's view of the room's controlled animals, shared by every socket's area. */
type Pass = {spots: Spot[]; byIdx: Map<number, Session>};

/** A session's one engine request, from the press until the call settles. */
type Inflight = {seq: number; since: number; notAfter: number; gaveUp: boolean};

type Client = {
    id: number;
    link: ClientLink;
    /** The first message was a valid hello (until then the socket gets nothing). */
    hello: boolean;
    tier: Tier;
    view: {x: number; z: number; r: number} | null;
    sessionId: string | null;
    lastSnapAt: number;
    bytesOut: number;
    bytesIn: number;
    messagesOut: number;
    client: ClientKind | null;
    /** It reads snapshot pitch (its hello's `pitch`): its snapshots carry it (`SNAPSHOT_FLAG.PITCH`). */
    pitch?: boolean;
    appVersion: string | null;
    starting: boolean;
    /** Its area as last chosen (`refreshArea`), and when: snapshots between two choices reuse it (`AREA_EVERY_MS`). */
    chosen: number[] | null;
    areaAt: number;
};

export type Session = {
    id: string;
    userId: string;
    animalId: string;
    slug: string;
    idx: number;
    label: string;
    named: boolean;
    facts: AnimalFacts;
    /** An order's own ground where the island's cells don't have it (its tank, the bed it lives on: `order-ground.ts`). */
    ground?: Terrain;
    home: AnimalHome;
    a: Abilities;
    motion: Motion;
    meters: Meters;
    /** engine-live's session check (live-intents §3.3). */
    check: SessionCheck;
    startedAt: number;
    dayUsedAtStart: number;
    dayLimit: number;
    sessionLimit: number;
    clientId: number | null;
    disconnectedAt: number | null;
    resumeToken: string;
    /**
     * The act channel: the last client `seq`, the engine's own `seq` (strikes, bonds and moves share it), the one request
     * in flight until it settles (`notAfter` its deadline; `gaveUp` once the actor was told `not_now` for it).
     */
    lastSeq: number;
    engineSeq: number;
    inflight: Inflight | null;
    strikeClipUntil: number;
    /** PC-FEEL item 4: when its current run began (server ms) and where the other controlled animals were then. */
    run: {at: number; leads: Map<string, number>} | null;
    /** The last moment it was running (server ms). */
    ranAt: number;
    plainClip: Clip;
    narrateAt: number;
    lastMeterAt: number;
    flags: number;
    /**
     * When the lock was last known extended: the start's call, then the send of each heartbeat whose answer lists this
     * session as live. Past `LOCK_TTL_S` the lock may have expired in the database, so control ends `lost` (`tick`).
     */
    lastBeatOkAt: number;
    /** PC-FEEL item 6: where its canopy range is built round (its first start, `canopy-live.ts`); sent in `control-ok`. */
    rangeAt?: {x: number; z: number};
    /** Its kind for PvP's lock-on (the session check's `kind`, else M1's kind, else its species), or null. */
    kind: string | null;
    /** When each behaviour act was last put (M2 records one of each kind a minute). */
    behaviourAt: Record<string, number>;
    /** When this session's last behaviour puts were made (M2 records at most `BEHAVIOUR_MOST` a minute). */
    behaviourPuts: number[];
    /** What its energy over its day is worked out from (`lib/ark-day-energy.ts`): its ids and its kind's activity; null: not known. */
    sleeper: {id: string; species: string | null; kind: string | null; activity: string} | null;
    /** Animal Bond: a server-driven autopilot session (no socket ever), or absent: a player's. */
    auto?: AutoState;
};

const randomToken = (): string => {
    const bytes = new Uint8Array(16);
    (globalThis as {crypto: Crypto}).crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

const uuid = (): string => {
    const c = (globalThis as {crypto: Crypto & {randomUUID?: () => string}}).crypto;
    if (c.randomUUID) return c.randomUUID();
    const h = randomToken();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

/** A start this close (m) to a cell of its own zone or region counts as in it (`plausibleStart`). */
export const ZONE_EDGE_M = 15;

/** The distance from p to the segment a-b (metres, x/z). */
function segmentDistance(p: {x: number; z: number}, a: {x: number; z: number}, b: {x: number; z: number}): number {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
    return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

/** A home disc's radius for the start check (v1's `homeRadius`): wider for flyers and swimmers, wider for bigger bodies. */
export function homeRadius(a: Abilities): number {
    const base = a.canFly ? 18 : a.gills || (a.canSwim && !a.land) ? 14 : 6;
    return Math.min(base + 5 * a.D, a.canFly ? 40 : 26);
}

/** The default home disc: its zone's site (a kept farm, house or zoo animal: the farm garden's). */
export function defaultHomeOf(facts: AnimalFacts, a: Abilities): HomeDisc {
    const site = facts.area ? ZONE_SITES.farm_garden : ZONE_SITES[facts.zone] ?? ZONE_SITES.grassland;
    return {x: site.x, z: site.z, r: Math.max(site.clearing, homeRadius(a))};
}

/** What its energy is worked out from: its ids and its kind's activity (null without one). */
function sleeperOf(animal: Pick<StoreAnimal, "id" | "species_profile_id" | "kind_species_profile_id">, activity: string | null): Session["sleeper"] {
    return activity ? {id: animal.id, species: animal.species_profile_id ?? null, kind: animal.kind_species_profile_id ?? null, activity} : null;
}

/**
 * control-ok's `energy` (lane SURFACES, coordinator 70, 12-04: the steering panel's Energy "not known"): its energy over
 * its day now, from its sleep and its kind's activity on the island's clock (`lib/ark-day-energy.ts`, the engine's own
 * awake rule); nothing when it is not known (no activity, or it never sleeps in a day).
 */
/** BITE (app DECISIONS 639): control-ok's `bite` and a female's `hosts`, from the session check; absent: neither. SWAT: its `swat` and `swatKinds`. */
function biteFields(check: SessionCheck): {bite?: "female" | "male"; hosts?: string[]; swat?: true; swatKinds?: string[]} {
    const swat = check.swat ? {swat: true as const, ...(check.swatKinds?.length ? {swatKinds: check.swatKinds} : {})} : {};
    if (!check.bite) return swat;
    return {...(check.bite === "female" && check.hosts?.length ? {bite: "female" as const, hosts: check.hosts} : {bite: check.bite}), ...swat};
}

/** SENSES: control-ok's `senses` from the session check's (each switch a strict true), absent when engine-live sent none. */
export function sensesField(senses: SessionCheck["senses"]): {senses?: SenseSwitches} {
    return senses ? {senses: {wind: senses.wind === true, trails: senses.trails === true, calls: senses.calls === true}} : {};
}

function energyField(s: Pick<Session, "sleeper">, nowMs: number): {energy?: ArkEnergy} {
    if (!s.sleeper) return {};
    const energy = arkDayEnergy({id: s.sleeper.id, species_profile_id: s.sleeper.species, kind_species_profile_id: s.sleeper.kind}, s.sleeper.activity, nowMs / 1000);
    return energy ? {energy} : {};
}

export class Room {
    readonly island: IslandId;
    readonly unit: number;
    private readonly clients = new Map<number, Client>();
    private readonly sessions = new Map<string, Session>();
    private readonly byAnimal = new Map<string, string>();
    private readonly limiter = new StartLimiter();
    private readonly freeIdx: number[] = [];
    private nextIdx = 1;
    private nextClient = 1;
    private lastHeartbeat = 0;
    readonly counters = {posesIn: 0, accepted: 0, corrections: 0, snapshots: 0, bytesOut: 0, bytesIn: 0, messagesOut: 0, tickMs: 0, ticks: 0, releases: 0, starts: 0, denied: 0, acts: 0, refusals: 0, outcomes: 0, npcAsks: 0, npcThreats: 0, npcStrikes: 0};
    /** Corrections by reason and species (the audit; a pattern of rejected sprints shows here). */
    readonly correctionReasons: Record<string, number> = {};
    /** Why sessions ended, by reason (the operator's view: `rejections` should be a cheat's, never an edge's). */
    readonly endReasons: Record<string, number> = {};
    private readonly userSessions: Map<string, {island: IslandId; sessionId: string}>;
    /** Each socket's area of interest (`aoi.ts`): what it was told `joined` about. */
    private readonly area = new AreaTracker();
    /** Sockets with no watcher feed (the byte meter past the month's cap): their area is their own animal only. */
    private readonly blind = new Set<number>();
    /** The act channel's own state, by session id: each animal's last second of poses, PvP holds, engine request buckets. */
    private readonly trails = new Map<string, PoseTrail>();
    private readonly holds = new Map<string, Hold>();
    /** D8 STAGE 2: an NPC predator's chase of a session's animal (by session id), the pose its threat was met at, its strike out. */
    private readonly npc = new Map<string, {chase: NpcChase; pose: {x: number; z: number}; at: number; striking: boolean}>();
    /** D8 STAGE 2: when each session last asked `/v1/threat` (its start counts as one). */
    private readonly threatAskAt = new Map<string, number>();
    /**
     * PC-FEEL (coordinator 70: a harbor seal's start refused "no start after 3 tries"): where each animal's last session
     * here left it (its last accepted pose) and when (ms). Every viewer draws a released animal exactly there for
     * RELEASE_HOLD_S, then walks it back over at most RELEASE_WALK_MAX_S (`positions/release-path.ts`), so a start from
     * it, or from its way back, is where the world shows the animal (`plausibleStart`), however far from its zone's site.
     */
    private readonly rests = new Map<string, {x: number; z: number; at: number}>();
    private readonly askBuckets = new Map<string, {tokens: number; at: number}>();
    /** A released session whose engine request is still out: the sockets that knew it, for that request's outcome. */
    private readonly lateAudience = new Map<string, number[]>();
    /** Court offers waiting for the partner's player, by offer id. */
    private readonly offers = new Map<string, Offer>();
    /** Recent acts' animals (by act id), so a void reaches the area that saw the outcome. */
    private readonly actAnimals = new Map<string, {hunter: string; prey: string | null; at: number}>();
    /** Starts not yet settled, by their session id: each holds its person, its animal and a room slot (decision 544). */
    private readonly pending = new Map<string, {user: string; animal: string}>();
    private readonly maxControllers: number;
    /** A heartbeat round is out: at most one per room, its calls one after another. */
    private beating = false;
    /** Until then a behaviour press is answered `not_now` without a put (the last one failed). */
    private behaviourDownUntil = 0;
    /** Orders: when the store was last asked for claims, and whether a claim is out. */
    private orderPolledAt = 0;
    /** Orders that could not begin just now (its person live elsewhere, the engine between two steps), each with its next try. */
    private ordersAgain: Array<{c: OrderClaim; at: number; tried: number}> = [];
    private orderClaiming = false;
    /** Live gatherings: the claim's clock, a claim or state read out, and the gatherings being acted (by id). */
    private gatherPolledAt = 0;
    private gatherClaiming = false;
    private gatherStatedAt = 0;
    private gatherStating = false;
    private readonly gatherings = new Map<string, LiveGathering>();
    /** Animal Bond autopilot: when the store was last asked for claims, whether a claim is out, and the cancels. */
    private autoPolledAt = 0;
    private autoClaiming = false;
    private readonly autoCancels: Map<string, (reason: EndReason) => Promise<void>>;

    /** The terrain's logging (lane SURFACES), made at the first tick with `forestry`. */
    private forest: ForestSurfaces | null = null;

    constructor(private readonly o: RoomOptions) {
        this.island = o.island;
        this.unit = ISLANDS[o.island].unit;
        this.userSessions = o.userSessions ?? new Map();
        this.maxControllers = o.maxControllers ?? MAX_CONTROLLERS_PER_ROOM;
        this.autoCancels = o.autopilotCancels ?? new Map();
    }

    // MARK: Clients

    /** A new socket. It gets nothing until its first message, a valid `hello` (else it is closed 4001, or 4002). */
    connect(link: ClientLink): number {
        const id = this.nextClient++;
        this.clients.set(id, {id, link, hello: false, tier: "high", view: null, sessionId: null, lastSnapAt: 0, bytesOut: 0, bytesIn: 0, messagesOut: 0, client: null, appVersion: null, starting: false, chosen: null, areaAt: 0});
        this.area.open(id);
        return id;
    }

    disconnect(clientId: number): void {
        const client = this.clients.get(clientId);
        if (!client) return;
        this.clients.delete(clientId);
        this.area.close(clientId);
        this.blind.delete(clientId);
        if (client.sessionId) {
            const s = this.sessions.get(client.sessionId);
            if (s && s.clientId === clientId) {
                s.clientId = null;
                s.disconnectedAt = this.o.now();
            }
        }
    }

    clientCount(): number {
        return this.clients.size;
    }

    /** End a socket's session at once, with this reason (the app's silence drop, just before it closes the socket). */
    async releaseClient(clientId: number, reason: EndReason): Promise<void> {
        const client = this.clients.get(clientId);
        const s = client?.sessionId ? this.sessions.get(client.sessionId) : null;
        if (s && s.clientId === clientId) await this.release(s, reason);
    }

    sessionCount(): number {
        return this.sessions.size;
    }

    sessionFor(animalId: string): Session | null {
        const id = this.byAnimal.get(animalId);
        return id ? this.sessions.get(id) ?? null : null;
    }

    clientBytes(): Array<{id: number; tier: Tier; out: number; in: number; controlling: boolean}> {
        return Array.from(this.clients.values(), (c) => ({id: c.id, tier: c.tier, out: c.bytesOut, in: c.bytesIn, controlling: Boolean(c.sessionId)}));
    }

    /** Whether a socket holds a session (the byte meter: a socket admitted past the month's cap must). */
    controls(clientId: number): boolean {
        const c = this.clients.get(clientId);
        if (!c || !c.sessionId) return false;
        return this.sessions.get(c.sessionId)?.clientId === clientId;
    }

    /** A socket's watcher feed on or off (the byte meter): off, its area holds only its own animal. */
    setWatching(clientId: number, on: boolean): void {
        const c = this.clients.get(clientId);
        if (!c) return;
        if (on) this.blind.delete(clientId);
        else this.blind.add(clientId);
        if (c.hello) this.refreshArea(c);
    }

    /** PC-FEEL (egg raids): the kinds whose eggs it may raid, from the session check, after control-ok (its own message: control-ok stays inside a text frame). */
    private sendEggs(client: Client, s: Session): void {
        const kinds = s.check.hunter?.eggKinds;
        if (kinds?.length) this.sendText(client, {t: "eggs", kinds: kinds.slice(0, MAX_EGG_KINDS)});
    }

    private sendText(client: Client, message: TextToClient): void {
        const text = encodeText(message);
        client.link.send(text);
        const bytes = text.length + FRAME_OVERHEAD_BYTES;
        client.bytesOut += bytes;
        client.messagesOut++;
        this.counters.bytesOut += bytes;
        this.counters.messagesOut++;
    }

    private sendBinary(client: Client, data: ArrayBuffer): void {
        client.link.send(data);
        const bytes = data.byteLength + FRAME_OVERHEAD_BYTES;
        client.bytesOut += bytes;
        client.messagesOut++;
        this.counters.bytesOut += bytes;
        this.counters.messagesOut++;
    }

    /** To every socket whose area of interest holds any of these animals (`aoi.ts`), but `except`. */
    private toArea(idxs: ReadonlyArray<number | null | undefined>, message: TextToClient, except: Client | null = null, also: ReadonlyArray<number> | null = null): void {
        const ids = this.area.audience(idxs);
        if (also) for (const id of also) if (!ids.includes(id)) ids.push(id);
        for (const id of ids) {
            const c = this.clients.get(id);
            if (c && c.hello && c !== except) this.sendText(c, message);
        }
    }

    private pass(): Pass {
        const byIdx = new Map<number, Session>();
        const spots: Spot[] = [];
        for (const s of Array.from(this.sessions.values())) {
            byIdx.set(s.idx, s);
            spots.push({idx: s.idx, x: s.motion.last.x, z: s.motion.last.z});
        }
        return {spots, byIdx};
    }

    /** Work out a socket's area again and tell it what left and what joined. Its area's animals, its own first. */
    private refreshArea(client: Client, pass: Pass = this.pass()): number[] {
        const own = client.sessionId ? this.sessions.get(client.sessionId) ?? null : null;
        const mine = own && own.clientId === client.id ? own : null;
        const ownSpot = mine ? {idx: mine.idx, x: mine.motion.last.x, z: mine.motion.last.z} : null;
        const chosen = chooseArea(ownSpot, client.view, this.blind.has(client.id) ? [] : pass.spots, this.area.known(client.id), AOI_CAP[client.tier]);
        client.chosen = chosen;
        client.areaAt = this.o.now();
        const {entered, left} = this.area.set(client.id, chosen);
        for (const idx of left) this.sendText(client, {t: "left", idx});
        for (const idx of entered) {
            const s = pass.byIdx.get(idx);
            if (s) this.sendText(client, this.joinedOf(s));
        }
        return chosen;
    }

    private refreshAreas(): void {
        const pass = this.pass();
        for (const c of Array.from(this.clients.values())) if (c.hello) this.refreshArea(c, pass);
    }

    /** A socket's snapshot rate: its tier's; a watcher's no faster than `watcherHz` when that is set. */
    private rateOf(client: Client, controlling: boolean): number {
        const tier = SNAPSHOT_HZ[client.tier];
        return controlling || !this.o.watcherHz ? tier : Math.min(tier, this.o.watcherHz);
    }

    private clientOf(s: Session): Client | null {
        return s.clientId !== null ? this.clients.get(s.clientId) ?? null : null;
    }

    private closeClient(client: Client, code: number, reason: string): void {
        this.disconnect(client.id);
        client.link.close(code, reason);
    }

    // MARK: Frames

    /** A frame from a client: binary (ping, pose) or text (the rare messages and the act channel). */
    message(clientId: number, data: ArrayBuffer | ArrayBufferView | string): void {
        const client = this.clients.get(clientId);
        if (!client) return;
        const size = typeof data === "string" ? data.length : data.byteLength;
        client.bytesIn += size + FRAME_OVERHEAD_BYTES;
        this.counters.bytesIn += size + FRAME_OVERHEAD_BYTES;
        if (typeof data === "string") {
            const message = parseClientText(data);
            if (!client.hello) {
                this.hello(client, message);
                return;
            }
            if (message) void this.onText(client, message);
            return;
        }
        if (!client.hello) {
            this.closeClient(client, CLOSE.NOT_HELLO, "hello first");
            return;
        }
        const decoded = decodeBinary(data, this.unit);
        if (!decoded) return;
        const now = this.o.now();
        if (decoded.type === "ping") {
            this.sendBinary(client, encodePong(decoded.c0, now - this.o.epochBase));
            return;
        }
        if (decoded.type === "pose") {
            this.counters.posesIn++;
            const s = client.sessionId ? this.sessions.get(client.sessionId) : null;
            if (!s || s.clientId !== client.id) return;
            this.takePose(s, decoded.pose, now, client);
        }
    }

    /**
     * A decoded pose for a session, checked by `validatePose` (the one path: a player's socket, and an autopilot session's
     * own mover through the same codec). Accepted, refused with a correction (to its socket, if it has one), or the
     * session ended for too many refusals. Answers whether it was accepted.
     */
    private takePose(s: Session, wire: PoseMessage, now: number, client: Client | null): boolean {
        const pose = {...wire, t: unwrapMs(wire.t, now - this.o.epochBase) + this.o.epochBase};
        const verdict = validatePose(s.motion, pose, now, this.ctx(s, now));
        if (verdict.kind === "accept") {
            this.counters.accepted++;
            s.flags = pose.flags;
            if (!ACT_CLIPS.has(pose.clip)) s.plainClip = pose.clip;
            const p = s.motion.last;
            this.trails.get(s.id)?.push({x: p.x, y: p.y, z: p.z, at: now});
            this.o.orderRecorder?.pose(s, now);
            return true;
        }
        if (verdict.kind === "reject") {
            this.counters.corrections++;
            const key = `${verdict.reason}:${s.slug}:${s.motion.last.mode}>${pose.mode}`;
            this.correctionReasons[key] = (this.correctionReasons[key] ?? 0) + 1;
            if (client) {
                this.correct(client, s, verdict.reason, pose.seq);
                if (verdict.stumble) this.sendText(client, {t: "notice", key: "stumble"});
            }
            if (verdict.end) void this.release(s, "rejections");
        }
        return false;
    }

    /** The first message: a valid hello for this room, with `proto` 2 (contract §6.2, §6.5). */
    private hello(client: Client, message: TextToServer | null): void {
        if (!message || message.t !== "hello" || message.island !== this.island) {
            this.closeClient(client, CLOSE.NOT_HELLO, "hello first");
            return;
        }
        if (message.proto !== PROTOCOL_VERSION) {
            this.closeClient(client, CLOSE.WRONG_PROTO, "reload");
            return;
        }
        client.hello = true;
        if (isTier(message.tier)) client.tier = message.tier;
        client.client = message.client ?? null;
        client.appVersion = message.appVersion ?? null;
        client.pitch = message.pitch === true;
        const tier = client.tier;
        this.sendText(client, {t: "welcome", proto: PROTOCOL_VERSION, island: this.island, epochBase: this.o.epochBase, unit: this.unit, rate: this.rateOf(client, false), aoi: AOI_CAP[tier], tier});
        // Who is in its area now (no view yet: the whole island, nearest the middle first, up to its cap).
        this.refreshArea(client);
    }

    private joinedOf(s: Session): TextToClient {
        return {t: "joined", idx: s.idx, animalId: s.animalId, slug: s.slug, island: this.island, label: s.label, named: s.named, ...(s.auto?.intent ? {goal: s.auto.intent} : {}), ...(s.auto?.order ? {order: this.orderWireOf(s)} : {})};
    }

    private ctx(s: Session, now: number) {
        return {a: s.a, facts: s.facts, terrain: s.ground ?? this.o.terrain, sig: signals(s.meters, now / 1000), range: this.o.canopyRange?.(s) ?? null};
    }

    private correct(client: Client, s: Session, reason: CorrectionReason, seq: number): void {
        const p = s.motion.last;
        this.sendBinary(client, encodeCorrection({seq, reason, x: p.x, y: p.y, z: p.z, yaw: p.yaw, mode: p.mode, clip: p.clip}, this.unit));
    }

    private async onText(client: Client, m: TextToServer): Promise<void> {
        switch (m.t) {
            case "hello":
                return;
            case "view":
                client.view = {x: m.x, z: m.z, r: Math.min(Math.max(m.r ?? 200, 10), 1000)};
                // (A new view is chosen from at its next snapshot, not up to `AREA_EVERY_MS` later.)
                client.chosen = null;
                return;
            case "control":
                await this.startControl(client, m.ticket, m.start);
                return;
            case "resume": {
                const s = this.sessions.get(m.sessionId);
                if (!s || s.resumeToken !== m.token) {
                    this.sendText(client, {t: "control-denied", reason: "bad_ticket"});
                    return;
                }
                const old = this.clientOf(s);
                if (old && old.id !== client.id) old.sessionId = null;
                s.clientId = client.id;
                s.disconnectedAt = null;
                client.sessionId = s.id;
                const left = timeLeft(s.startedAt, this.o.now(), s.dayUsedAtStart, s.dayLimit, s.sessionLimit);
                const p = s.motion.last;
                this.sendText(client, {t: "control-ok", sessionId: s.id, resumeToken: s.resumeToken, idx: s.idx, animalId: s.animalId, slug: s.slug, start: {x: p.x, y: p.y, z: p.z, yaw: p.yaw, mode: p.mode}, sessionLeft: left.sessionLeft, dayLeft: left.dayLeft, stamina: s.meters.stamina, ...(s.rangeAt ? {rangeAt: s.rangeAt} : {}), ...(s.check.hunter?.searchM ? {searchM: s.check.hunter.searchM} : {}), ...(s.check.hunter && this.o.arkDay ? {hunger: true as const} : {}), ...energyField(s, this.o.now()), ...(s.check.young ? {young: true as const} : {}), ...(s.check.contest ? {contest: s.check.contest} : {}), ...sensesField(s.check.senses), ...biteFields(s.check)});
                this.sendEggs(client, s);
                return;
            }
            case "release": {
                const s = client.sessionId ? this.sessions.get(client.sessionId) : null;
                if (s && s.clientId === client.id) await this.release(s, pageReleaseReason(m.reason));
                return;
            }
            case "act":
                this.onAct(client, m);
                return;
            default:
                return;
        }
    }

    // MARK: Control

    private deny(client: Client, reason: ControlDeniedReason): void {
        this.counters.denied++;
        this.sendText(client, {t: "control-denied", reason});
    }

    private envelope(userId: string, animalId: string): EngineEnvelope {
        return {requestId: uuid(), userId, animalId, island: this.island};
    }

    /**
     * A control frame (rule book §6.3; decisions 544, 546 and 548). Every refusal comes BEFORE M1's start, so a refused
     * start opens no session and spends no ticket: the ticket, then the room's own checks (one animal per person, one
     * controller per animal, the room's cap), then engine-live's session check, whose answer carries the animal's facts,
     * then the sessile gate (the mover class and the core's `controllable`; decision 440's creeper limpets pass) and the
     * start pose on those facts. Only then `ark_live_start_v1`, with the mover class as `p_move`.
     *
     * From the frame until the start settles the socket is marked (`starting`, set before the first await, so a second
     * frame is refused at once), and the person (in every room of this process), the animal and a room slot are held
     * (`pending`), so neither a second socket nor a crowd of starts slips past a check made before an await.
     */
    private async startControl(client: Client, ticketText: string, start: StartPose): Promise<void> {
        if (client.starting || client.sessionId) return this.deny(client, "other_animal");
        client.starting = true;
        let held: string | null = null;
        try {
            const now = this.o.now();
            const check = await verifyTicket(ticketText, this.o.ticketKey, Math.floor(now / 1000));
            if (!check.ok) return this.deny(client, check.reason);
            const ticket = check.ticket;
            if (ticket.island !== this.island) return this.deny(client, "wrong_island");
            if (!this.limiter.allow(ticket.user, now)) return this.deny(client, "rate");
            // (Animal Bond: a live human session always takes over. Its person's or its animal's autopilot ends first.)
            await this.takeOverAutopilot(ticket.user, ticket.animal);
            if (this.userSessions.has(ticket.user)) return this.deny(client, "other_animal");
            if (this.byAnimal.has(ticket.animal) || this.isPending(ticket.animal)) return this.deny(client, "busy");
            if (this.sessions.size + this.pending.size >= this.maxControllers) return this.deny(client, "full");
            const sessionId = uuid();
            held = sessionId;
            this.pending.set(sessionId, {user: ticket.user, animal: ticket.animal});
            this.userSessions.set(ticket.user, {island: this.island, sessionId});
            await this.openSession(client, ticket, sessionId, start);
        } finally {
            client.starting = false;
            if (held) this.letGo(held);
        }
    }

    private isPending(animalId: string): boolean {
        for (const p of Array.from(this.pending.values())) if (p.animal === animalId) return true;
        return false;
    }

    /** A start settled: its hold on the person, the animal and the slot ends (a session it opened holds them itself). */
    private letGo(sessionId: string): void {
        const p = this.pending.get(sessionId);
        if (!p) return;
        this.pending.delete(sessionId);
        if (!this.sessions.has(sessionId) && this.userSessions.get(p.user)?.sessionId === sessionId) this.userSessions.delete(p.user);
    }

    /** The animal's facts for the rules, as the session check answers them (decision 548). */
    /**
     * Its facts for a session starting at (x, z). A zoo resident's pen is the one the town draws it in (`zoo-pens.ts`
     * zooPenAt: its drawn home for the atlas's open set; of the aquarium hall's plots or the children's farm's fields,
     * the one it starts in), never its stored enclosure's.
     */
    private factsOf(animalId: string, c: CheckFacts, at: {x: number; z: number}): AnimalFacts {
        const t = this.o.terrain;
        const pen = !c.enclosure ? null : c.area === "zoo" ? zooPenAt(t, {model_slug: c.slug, enclosure: c.enclosure, area: c.area}, at.x, at.z) : t.penOf?.(c.enclosure) ?? null;
        return {id: animalId, slug: c.slug, zone: c.zone, area: c.area, enclosure: c.enclosure, pen};
    }

    /** The rest of a start (`startControl`), with its person, animal and slot held. */
    private async openSession(client: Client, ticket: Ticket, sessionId: string, start: StartPose): Promise<void> {
        // engine-live first (rule book §6.3): a watch-only animal, a death inside the session, the edge ticking or a switch off.
        let engineCheck: SessionCheck | EngineRefusal;
        try {
            engineCheck = await this.o.engine.sessionCheck({...this.envelope(ticket.user, ticket.animal), minutes: CHECK_MINUTES});
        } catch (error) {
            this.o.log?.(`session-check failed: ${(error as Error).message}`);
            engineCheck = {ok: false, code: "not_now"};
        }
        if (!engineCheck.ok) return this.deny(client, "not_now");
        // The sessile gate (decision 546): the mover class M1 is told, and the core's own `controllable`.
        if (engineCheck.move === "sessile" || !controllable(engineCheck.slug)) return this.deny(client, "sessile");
        const a = abilitiesOf(engineCheck.slug);
        const facts = this.factsOf(ticket.animal, engineCheck, start);
        const startPose = this.plausibleStart(start, a, facts, (this.o.homeOf ?? defaultHomeOf)(facts, a), this.keptRest(ticket.animal));
        if (!startPose) return this.deny(client, "start_pose");
        // A socket gone meanwhile starts nothing (its ticket stays unspent). The cap again, after the awaits (the holds keep
        // it, so this only guards a path that forgets one).
        if (!this.clients.has(client.id)) return;
        if (this.sessions.size >= this.maxControllers) return this.deny(client, "full");
        const calledAt = this.o.now();
        let result: StartResult;
        try {
            result = await this.o.store.start({nonce: ticket.nonce, sessionId, userId: ticket.user, animalId: ticket.animal, island: this.island, client: client.client, appVersion: client.appVersion, move: engineCheck.move});
        } catch (error) {
            this.o.log?.(`store.start failed: ${(error as Error).message}`);
            return this.deny(client, "store");
        }
        if (!this.clients.has(client.id)) {
            if (result.ok) await this.endQuietly(sessionId, "disconnect");
            return;
        }
        if (!result.ok) {
            // Only the wire's own reasons go out: anything else (a stale M1's 'canary', say) is the access answer 'off'
            // (decision 541: nothing may reveal that an allow-list exists).
            if (isDeniedReason(result.reason)) return this.deny(client, result.reason);
            this.o.log?.(`start refused with a reason the wire does not carry: ${String(result.reason).slice(0, 40)}`);
            return this.deny(client, "off");
        }
        const animal = result.animal;
        // M1 answers the animal as it is now. One that changed between the check and the start (carried into a pen, a new
        // zone) was checked on facts that no longer hold: that session ends `moved` at once, and the page may ask again.
        if (animal.id !== ticket.animal || animal.slug !== facts.slug || animal.zone !== facts.zone || (animal.area ?? null) !== facts.area || (animal.enclosure ?? null) !== facts.enclosure) {
            this.o.log?.("start: the animal changed between the session check and the start (ended moved)");
            await this.endQuietly(sessionId, "moved");
            return this.deny(client, "moved");
        }
        const now = this.o.now();
        const idx = this.freeIdx.pop() ?? this.nextIdx++;
        const s: Session = {
            id: sessionId,
            userId: ticket.user,
            animalId: animal.id,
            slug: animal.slug,
            idx,
            label: animal.label,
            named: animal.named,
            facts,
            home: {zone: animal.zone, area: animal.area},
            a,
            motion: newMotion(startPose, now),
            rangeAt: {x: startPose.x, z: startPose.z},
            meters: freshMeters(),
            check: engineCheck,
            startedAt: calledAt,
            dayUsedAtStart: result.quota.day_used_s,
            dayLimit: result.quota.day_limit_s,
            sessionLimit: result.quota.session_limit_s,
            clientId: client.id,
            disconnectedAt: null,
            resumeToken: randomToken(),
            lastSeq: 0,
            engineSeq: 0,
            inflight: null,
            strikeClipUntil: 0,
            run: null,
            ranAt: 0,
            plainClip: "idle",
            narrateAt: 0,
            lastMeterAt: 0,
            flags: 0,
            lastBeatOkAt: calledAt,
            kind: engineCheck.kind ?? animal.kind_species_profile_id ?? animal.species_profile_id ?? null,
            behaviourAt: {},
            behaviourPuts: [],
            sleeper: sleeperOf(animal, this.o.activityOf?.(animal.slug) ?? null)
        };
        this.sessions.set(s.id, s);
        this.byAnimal.set(s.animalId, s.id);
        this.userSessions.set(s.userId, {island: this.island, sessionId: s.id});
        const trail = new PoseTrail();
        trail.push({x: startPose.x, y: startPose.y, z: startPose.z, at: now});
        this.trails.set(s.id, trail);
        client.sessionId = s.id;
        this.counters.starts++;
        const left = timeLeft(s.startedAt, now, s.dayUsedAtStart, s.dayLimit, s.sessionLimit);
        this.sendText(client, {t: "control-ok", sessionId: s.id, resumeToken: s.resumeToken, idx, animalId: s.animalId, slug: s.slug, start: {x: startPose.x, y: startPose.y, z: startPose.z, yaw: startPose.yaw, mode: startPose.mode}, sessionLeft: left.sessionLeft, dayLeft: left.dayLeft, stamina: s.meters.stamina, rangeAt: {x: startPose.x, z: startPose.z}, ...(s.check.hunter?.searchM ? {searchM: s.check.hunter.searchM} : {}), ...(s.check.hunter && this.o.arkDay ? {hunger: true as const} : {}), ...energyField(s, this.o.now()), ...(s.check.young ? {young: true as const} : {}), ...(s.check.contest ? {contest: s.check.contest} : {}), ...sensesField(s.check.senses), ...biteFields(s.check)});
        this.sendEggs(client, s);
        // Told `joined` only where its area of interest holds it (decision 531's label stays near the animal).
        this.refreshAreas();
    }

    /**
     * The pose control starts from, or null (old row 64, loose): on ground its mode allows, and within its home disc
     * plus max(homing range, 60 m), or anywhere in its own zone or region (or within ZONE_EDGE_M of it); or, just released, as near to where its last
     * session left it or its way home from there (PC-FEEL).
     */
    /** Where this animal's last session left it, while the world still draws it there or on its way back (else null). */
    private keptRest(animalId: string): {x: number; z: number} | null {
        const kept = this.rests.get(animalId);
        if (!kept) return null;
        if (this.o.now() - kept.at > (RELEASE_HOLD_S + RELEASE_WALK_MAX_S) * 1000) {
            this.rests.delete(animalId);
            return null;
        }
        return kept;
    }

    private keepRest(animalId: string, p: {x: number; z: number}): void {
        const now = this.o.now();
        // (Bounded: the stale ones go whenever there are many; each is a few numbers.)
        if (this.rests.size >= 4096) this.rests.forEach((kept, id) => {
            if (now - kept.at > (RELEASE_HOLD_S + RELEASE_WALK_MAX_S) * 1000) this.rests.delete(id);
        });
        this.rests.set(animalId, {x: p.x, z: p.z, at: now});
    }

    private plausibleStart(start: StartPose, a: Abilities, facts: AnimalFacts, home: HomeDisc, kept: {x: number; z: number} | null = null): WirePose | null {
        const terrain = this.o.terrain;
        // (PC-FEEL: drawn in a tank, in its water: `water-tanks.ts`.)
        const inTank = terrain.tanks?.tankAt(start.x, start.z, start.y) ? standingCell(terrain, start.x, start.z, "swim", start.y) : null;
        const cell = inTank ? inTank.cell : terrain.cell(start.x, start.z);
        if (!cell) return null;
        const ground = inTank ? inTank.ground : terrain.height(start.x, start.z);
        const asked: Mode = ["ground", "wade", "paddle", "swim", "air", "climb"].includes(start.mode) ? start.mode : "ground";
        // The ground's own mode where the asked one doesn't fit (a perched bird asked as air near the ground).
        // (In the air, the cell at its height: under a roof's overhang, its air there: `terrain.ts` underEave.)
        const fits = (m: Mode, y: number) => cellAllows(a, facts, m, m === "air" && !inTank ? standingCell(terrain, start.x, start.z, "air", y).cell : cell, y, ground).ok;
        const yFor = (m: Mode) => (m === "ground" || m === "wade" ? ground : m === "air" ? Math.max(start.y, ground + 1) : start.y);
        let mode: Mode = asked;
        let y = asked === "ground" || asked === "wade" ? ground : start.y;
        // (PC-FEEL: drawn indoors, on a roof or on a wall's face, it starts on its feet there: `rules.ts` standingStart.)
        const stood = standingStart(a, facts, terrain, start.x, start.z, start.y);
        let at = {x: start.x, z: start.z};
        if (stood && (stood.indoor || !fits(mode, y))) {
            mode = "ground";
            y = stood.y;
            at = {x: stood.x, z: stood.z};
        } else if (!fits(mode, y)) {
            const fallback: Mode[] = cell.depth > 0 ? (a.gills ? ["swim"] : ["wade", "paddle", "swim", "air"]) : ["ground", "air", "climb"];
            const found = fallback.find((m) => fits(m, yFor(m)));
            if (!found) return null;
            mode = found;
            y = yFor(found);
        }
        const slack = Math.max(a.homingRange, 60);
        // Its home disc, or (just released) where the player left it and its way back home from there (`keptRest`).
        const near = Math.hypot(start.x - home.x, start.z - home.z) <= home.r + slack || (kept !== null && segmentDistance(start, kept, home) <= home.r + slack);
        const ownZone = (zone: ArkZone) => (facts.area ? zone === "farm_garden" : zone === facts.zone || ZONE_REGION[zone] === ZONE_REGION[facts.zone]);
        // (PC-FEEL: or at its zone's edge: a harbor seal of the shore whose day has it at the river's mouth roams a few
        // metres up into the river's cells, 120 m from the shore's site, and was refused there.)
        const atEdge = () => {
            for (const r of [ZONE_EDGE_M / 3, (ZONE_EDGE_M * 2) / 3, ZONE_EDGE_M]) {
                for (let k = 0; k < 8; k++) {
                    const c = terrain.cell(start.x + Math.cos((k * Math.PI) / 4) * r, start.z + Math.sin((k * Math.PI) / 4) * r);
                    if (c && ownZone(c.zone)) return true;
                }
            }
            return false;
        };
        if (!near && !ownZone(cell.zone) && !atEdge()) return null;
        return {x: at.x, y, z: at.z, yaw: start.yaw, pitch: 0, roll: 0, mode, clip: "idle", speed: 0};
    }

    /**
     * Where an order finds its animal: at the first of these places it can be at, else at the nearest spot round them that it can.
     * On its feet, afloat, on the wing over the water its home is in; in its tank, in the tank's water or on its bed; on the bed
     * of the lake or the sea, for a kind that lives there. (A player's own start is `plausibleStart` alone.)
     */
    private orderStart(places: readonly OrderPlaceAt[], a: Abilities, facts: AnimalFacts, kept: {x: number; z: number} | null, penless: Terrain | null): {start: WirePose; ground: Terrain | null} | null {
        const t = this.o.terrain;
        const still = {yaw: 0, pitch: 0, roll: 0, clip: "idle" as const, speed: 0};
        const at = (x: number, z: number, y: number, home: HomeDisc, drawn: boolean): {start: WirePose; ground: Terrain | null} | null => {
            const tank = drawn ? t.tanks?.tankAt(x, z, y) ?? null : null;
            if (tank && (a.canSwim || a.land)) {
                const margin = tankMargin(tank, a.radius);
                const p = inTank(tank, x, z, margin);
                const ground = tankGround(t, tank, a.canSwim, margin, facts.pen ?? null);
                const band = swimBand(a, tank.top, tank.top - tank.floor, tank.floor);
                return {start: {...still, ...p, y: a.canSwim ? (band.floor + band.top) / 2 : tank.floor, mode: a.canSwim ? "swim" : "ground"}, ground};
            }
            const cell = t.cell(x, z);
            if (penless) return a.land && cell ? {start: {...still, x, y: t.height(x, z), z, mode: "ground"}, ground: penless} : null;
            if (drawn && cell && livesOnBed(a, cell.depth)) return {start: {...still, x, y: t.height(x, z), z, mode: "ground"}, ground: bedGround(t)};
            const pose = this.plausibleStart({x, y, z, yaw: 0, mode: "ground"}, a, facts, home, kept);
            if (!pose) return null;
            // (As its first step is checked: the water where it is drawn at that point, not its whole metre's. By the shore the two differ.)
            for (const mode of new Set<Mode>([pose.mode, "ground", "paddle", "swim", "wade"])) {
                const {cell: here, ground} = standingCell(t, pose.x, pose.z, mode, pose.y);
                if (!here) continue;
                const level = mode === "swim" ? swimY(a, here) : mode === "ground" && pose.mode === "ground" ? pose.y : restingY(a, mode, here, ground, pose.y);
                if (cellAllows(a, facts, mode, here, level, ground).ok) return {start: {...pose, y: level, mode}, ground: null};
            }
            return null;
        };
        for (const p of places) {
            const found = at(p.at.x, p.at.z, p.at.y ?? t.height(p.at.x, p.at.z), p.home, !p.guess);
            if (found) return found;
        }
        for (const p of places) for (const r of NEAR_M) for (let k = 0; k < NEAR_BEARINGS; k++) {
            const x = p.at.x + Math.sin((k * 2 * Math.PI) / NEAR_BEARINGS) * r;
            const z = p.at.z + Math.cos((k * 2 * Math.PI) / NEAR_BEARINGS) * r;
            if (facts.keep && !facts.keep(x, z)) continue;
            const found = at(x, z, facts.keep && p.at.y !== undefined ? p.at.y : t.height(x, z), p.home, false);
            if (found) return found;
        }
        return null;
    }

    /** End a session the room never ran (its socket gone during the start, or its animal changed meanwhile). */
    private async endQuietly(sessionId: string, reason: EndReason): Promise<void> {
        try {
            await this.o.store.end(sessionId, reason, {distance_m: 0, max_speed: 0, rejections: 0});
        } catch (error) {
            this.o.log?.(`store.end failed for ${sessionId}: ${(error as Error).message}`);
        }
    }

    /**
     * Release a session: its controller and every watcher told, its span closed through the store. `lost` (the
     * heartbeat found no live lock: the database already closed it) skips the store. With an engine request still out,
     * its idx is kept until that request settles (`ask`), so a late outcome never names the next session's animal.
     * Before the end call a closing beat writes its last accepted pose to the lock (decision 555); `beaten`: already sent.
     */
    async release(s: Session, reason: ReleaseReason, beaten = false): Promise<void> {
        if (!this.sessions.has(s.id)) return;
        this.o.orderRecorder?.end(s, reason, this.o.now());
        this.sessions.delete(s.id);
        this.byAnimal.delete(s.animalId);
        if (s.auto) this.autoCancels.delete(s.id);
        if (this.userSessions.get(s.userId)?.sessionId === s.id) this.userSessions.delete(s.userId);
        if (!s.inflight) this.freeIdx.push(s.idx);
        this.counters.releases++;
        this.endReasons[reason] = (this.endReasons[reason] ?? 0) + 1;
        this.keepRest(s.animalId, s.motion.last);
        const client = this.clientOf(s);
        if (client) {
            client.sessionId = null;
            this.sendText(client, {t: "released", reason});
        }
        // Every socket that knew it (and only those) is told, so its idx can be given to the next session; with a request
        // still out, those sockets get its late outcome too (`sendOutcome`), and the idx waits for the answer (`ask`).
        const knew = this.area.drop(s.idx);
        for (const id of knew) {
            const c = this.clients.get(id);
            if (c && c.hello) this.sendText(c, {t: "left", idx: s.idx});
        }
        if (s.inflight) this.lateAudience.set(s.id, knew);
        this.trails.delete(s.id);
        this.holds.delete(s.id);
        this.askBuckets.delete(s.id);
        this.npc.delete(s.id);
        this.threatAskAt.delete(s.id);
        if (reason === "lost") return;
        // (A gathering's session: no lock, no row. It walked home first, so viewers join its schedule again.)
        if (s.auto?.gather) {
            this.gatherLeft(s);
            return;
        }
        // The closing beat (decision 554): M2 keeps the lock's pose as the animal's rest when the session ends, and the
        // heartbeat writes that pose only every 10 s. So the last accepted pose goes to the lock just before the end, and
        // the kept rest is exactly where the player left it. (It cannot block the end: a failed beat is only logged.)
        if (!beaten) {
            try {
                await this.o.store.heartbeat([this.beatOf(s)]);
            } catch (error) {
                this.o.log?.(`closing beat failed for ${s.id}: ${(error as Error).message}`);
            }
        }
        try {
            await this.o.store.end(s.id, reason, this.statsOf(s));
        } catch (error) {
            this.o.log?.(`store.end failed for ${s.id}: ${(error as Error).message}`);
        }
    }

    // MARK: Animal Bond live autopilot (lane bond-live; `autopilot.ts`)

    /** Ends the autopilot session of this person (in any room of the process) or on this animal: a human's ticket came. */
    private async takeOverAutopilot(user: string, animal: string): Promise<void> {
        const ids: string[] = [];
        const mine = this.userSessions.get(user)?.sessionId;
        if (mine) ids.push(mine);
        const onAnimal = this.byAnimal.get(animal);
        if (onAnimal && onAnimal !== mine) ids.push(onAnimal);
        for (const id of ids) {
            const cancel = this.autoCancels.get(id);
            if (cancel) await cancel("replaced");
        }
    }

    /** How many more autopilot sessions this room takes now: at most `AUTOPILOT_MAX_PER_ROOM`, never into the humans' share. */
    private autoRoom(): number {
        let autos = 0;
        this.sessions.forEach((s) => {
            if (s.auto) autos++;
        });
        const share = Math.floor(this.maxControllers * AUTOPILOT_ROOM_SHARE) - this.sessions.size - this.pending.size;
        return Math.max(0, Math.min(AUTOPILOT_MAX_PER_ROOM - autos, share));
    }

    /** Every `AUTOPILOT_POLL_MS`: the store's new claims, each started (one call out at a time). */
    private pollAutopilot(now: number): void {
        const store = this.o.store;
        if (!store.autopilotClaim || this.autoClaiming || now - this.autoPolledAt < AUTOPILOT_POLL_MS) return;
        this.autoPolledAt = now;
        if (this.o.autopilotOpen && !this.o.autopilotOpen()) return;
        const room = this.autoRoom();
        if (room <= 0) return;
        this.autoClaiming = true;
        void store
            .autopilotClaim(this.island, Math.min(room, AUTOPILOT_CLAIM_LIMIT))
            .then(async (claims) => {
                for (const c of Array.isArray(claims) ? claims : []) await this.startAutopilot(c);
            })
            .catch((error) => this.o.log?.(`autopilot claim failed: ${(error as Error).message}`))
            .finally(() => {
                this.autoClaiming = false;
            });
    }

    /**
     * Start one claimed intent's autopilot session: the same holds, engine-live session check, start-pose check and
     * `ark_live_start_v1` as a player's start, with no socket. Answers whether it started. Skipped (and logged) while its
     * person or animal is live, for an animal in a pen, on a farm or not on its feet, or with no goal it can reach.
     */
    async startAutopilot(c: AutopilotClaim): Promise<boolean> {
        if (c.island !== this.island) return false;
        if (this.userSessions.has(c.userId) || this.byAnimal.has(c.animalId) || this.isPending(c.animalId) || this.autoRoom() <= 0) {
            this.o.log?.("autopilot: skipped (its person or animal is live, or the room is full)");
            return false;
        }
        const sessionId = uuid();
        this.pending.set(sessionId, {user: c.userId, animal: c.animalId});
        this.userSessions.set(c.userId, {island: this.island, sessionId});
        try {
            return await this.openAutopilot(c, sessionId);
        } finally {
            this.letGo(sessionId);
        }
    }

    private async openAutopilot(c: AutopilotClaim, sessionId: string): Promise<boolean> {
        return this.openAuto(c, sessionId, ({start, a, facts, home}) => {
            const goal = autopilotGoal(c.intent, {terrain: this.o.terrain, a, facts, from: start, home});
            if (!goal || Math.hypot(goal.x - start.x, goal.z - start.z) <= goal.r) return null;
            const yaw = facingGoal(start, goal);
            return {yaw, auto: (from) => ({intentId: c.intentId, intent: c.intent, plan: newPlan(goal, from), order: undefined})};
        });
    }

    /**
     * An autopilot session's start, for an intent's walk or an order's script (`make`: its start yaw and its state, or
     * null: nothing to act here): the same engine-live session check, start-pose check and `ark_live_start_v1` as a
     * player's start, with no socket.
     */
    private async openAuto(
        c: Pick<AutopilotClaim, "userId" | "animalId" | "nonce" | "slot" | "slotRank" | "speciesProfileId">,
        sessionId: string,
        make: (g: {start: WirePose; a: Abilities; facts: AnimalFacts; home: HomeDisc; kept: KeptPlace | null; terrain: Terrain}) => {yaw: number; auto: (from: WirePose) => Pick<AutoState, "intentId" | "intent" | "plan" | "order">} | null,
        /** An order for a kept animal (the claim's `kept`): where it is. Absent: kept animals are skipped. */
        keptAt?: (check: SessionCheck) => KeptPlace | null,
        /** An order: it may begin in the water its home is in, on the wing over it, in its tank or on the bed it lives on. `not`: why it did not open. */
        order?: OrderOpening
    ): Promise<boolean> {
        const no = (why: string, later = false): false => {
            if (order) order.not = {why, later};
            return false;
        };
        let check: SessionCheck | EngineRefusal;
        try {
            check = await this.o.engine.sessionCheck({...this.envelope(c.userId, c.animalId), minutes: order ? ORDER_CHECK_MINUTES : CHECK_MINUTES});
        } catch (error) {
            this.o.log?.(`autopilot session-check failed: ${(error as Error).message}`);
            return no("the engine did not answer", true);
        }
        // (`not_now`: the engine is between two steps, or busy. A moment later it says yes.)
        if (!check.ok) return no(`the engine says ${check.code}`, check.code === "not_now");
        if (check.move === "sessile" || !controllable(check.slug)) return no(`${check.slug} goes nowhere`);
        // (A pen's or a farm's walls make most goals meaningless: only an order for a kept animal is acted, inside them.)
        const isKept = check.enclosure !== null || check.area !== null;
        const held = isKept ? keptAt?.(check) ?? null : null;
        if (isKept && !held) return no(`${check.slug} is kept (${check.area ?? check.enclosure}) and ${keptAt ? "its place is not known" : "the claim does not say so"}`);
        const a = abilitiesOf(check.slug);
        const facts: AnimalFacts = held ? {...this.factsOf(c.animalId, check, held), keep: held.keep} : this.factsOf(c.animalId, check, {x: 0, z: 0});
        // (An order to one whose enclosure this ground has no pen for, opened since it was made: the floor it is drawn on, as far as its fence.)
        let penless: Terrain | null = null;
        if (order && held && facts.enclosure !== null && facts.pen === null) {
            facts.pen = this.o.terrain.cell(held.x, held.z)?.pen ?? 0;
            penless = penGround(this.o.terrain, held.keep, facts.pen);
        }
        const home = held ? {x: held.x, z: held.z, r: held.reach} : (this.o.homeOf ?? defaultHomeOf)(facts, a);
        // (Where viewers draw it: where its last session here left it, else its atlas home, else its home disc's middle.)
        const kept = this.keptRest(c.animalId);
        const drawn = held ? null : this.o.autopilotHome?.(c, facts) ?? null;
        let start: WirePose | null = null;
        let own: Terrain | null = null;
        if (order) {
            const free = held || drawn ? null : order.freeAt?.(check) ?? null;
            const at = held ?? drawn ?? free;
            const disc = at && !held ? {x: at.x, z: at.z, r: home.r} : home;
            // (Where it is drawn first; the middle of its zone, wherever that is, only for one nobody can place.)
            const found = this.orderStart([
                ...(kept && (!held || held.keep(kept.x, kept.z)) ? [{at: kept, home}] : []),
                ...(at ? [{at, home: disc}] : []),
                ...(at ? [] : [{at: home, home, guess: true as const}])
            ], a, facts, kept, penless);
            if (found) {
                start = found.start;
                own = found.ground;
            }
            // (The town's own places: the zones' middles are the wild island's.)
            if (this.island === "town" && at && !held) Object.assign(home, {x: at.x, z: at.z});
        } else {
            for (const at of held ? [kept && held.keep(kept.x, kept.z) ? kept : null, held] : [kept, drawn, home]) {
                if (!at) continue;
                const pose = this.plausibleStart({x: at.x, y: at === held ? held.y : this.o.terrain.height(at.x, at.z), z: at.z, yaw: 0, mode: "ground"}, a, facts, home, kept);
                if (pose && pose.mode === "ground") {
                    start = pose;
                    break;
                }
            }
        }
        if (!start) return no(`no spot for ${check.slug} (${check.area ?? check.zone})`);
        const terrain = own ?? this.o.terrain;
        const made = make({start, a, facts, home, kept: held, terrain});
        if (!made) return no(`nothing to see of it on ${check.slug} (${check.area ?? check.zone})`);
        start = {...start, yaw: made.yaw};
        const calledAt = this.o.now();
        let result: StartResult;
        try {
            result = await this.o.store.start({nonce: c.nonce, sessionId, userId: c.userId, animalId: c.animalId, island: this.island, client: null, appVersion: null, move: check.move});
        } catch (error) {
            this.o.log?.(`autopilot store.start failed: ${(error as Error).message}`);
            return no("the store did not answer");
        }
        if (!result.ok) {
            this.o.log?.(`autopilot start refused: ${String(result.reason).slice(0, 40)}`);
            return no(`its start was refused (${String(result.reason).slice(0, 40)})`);
        }
        const animal = result.animal;
        if (animal.id !== c.animalId || animal.slug !== facts.slug || animal.zone !== facts.zone || (animal.area ?? null) !== check.area || (animal.enclosure ?? null) !== check.enclosure) {
            await this.endQuietly(sessionId, "moved");
            return no("it has moved");
        }
        const now = this.o.now();
        const idx = this.freeIdx.pop() ?? this.nextIdx++;
        const ctx = {a, facts, terrain, sig: null};
        const s: Session = {
            id: sessionId,
            ...(own ? {ground: own} : {}),
            userId: c.userId,
            animalId: animal.id,
            slug: animal.slug,
            idx,
            // (Never the store's presence label: the anonymous one, named false.)
            label: AUTOPILOT_LABEL,
            named: false,
            facts,
            home: {zone: animal.zone, area: animal.area},
            a,
            motion: newMotion(start, now),
            rangeAt: {x: start.x, z: start.z},
            meters: freshMeters(),
            check,
            startedAt: calledAt,
            dayUsedAtStart: result.quota.day_used_s,
            dayLimit: result.quota.day_limit_s,
            sessionLimit: result.quota.session_limit_s,
            clientId: null,
            disconnectedAt: null,
            resumeToken: randomToken(),
            lastSeq: 0,
            engineSeq: 0,
            inflight: null,
            strikeClipUntil: 0,
            run: null,
            ranAt: 0,
            plainClip: "idle",
            narrateAt: 0,
            lastMeterAt: 0,
            flags: 0,
            lastBeatOkAt: calledAt,
            kind: check.kind ?? animal.kind_species_profile_id ?? animal.species_profile_id ?? null,
            behaviourAt: {},
            behaviourPuts: [],
            sleeper: sleeperOf(animal, this.o.activityOf?.(animal.slug) ?? null),
            auto: {...made.auto(start), mover: startMover(start, ctx), seq: 0, refused: false}
        };
        if (s.auto?.order) s.auto.order.at = now;
        else if (s.auto) delete s.auto.order;
        this.sessions.set(s.id, s);
        this.byAnimal.set(s.animalId, s.id);
        this.userSessions.set(s.userId, {island: this.island, sessionId: s.id});
        this.autoCancels.set(s.id, (reason) => this.release(s, reason));
        const trail = new PoseTrail();
        trail.push({x: start.x, y: start.y, z: start.z, at: now});
        this.trails.set(s.id, trail);
        if (s.auto?.order) this.o.orderRecorder?.begin(s, now, this.sessions.values());
        this.counters.starts++;
        this.refreshAreas();
        return true;
    }

    // MARK: Live gatherings (lane GATHER-LIVE; `gathering-live.ts`)

    /** Every `AUTOPILOT_POLL_MS`: this island's fresh gatherings, each started; every 2 s the circle's times of those being acted. */
    private pollGatherings(now: number): void {
        const store = this.o.store;
        if (store.gatheringState && this.gatherings.size && !this.gatherStating && now - this.gatherStatedAt >= GATHER_STATE_MS) {
            this.gatherStatedAt = now;
            this.gatherStating = true;
            void store
                .gatheringState(Array.from(this.gatherings.keys()))
                .then((rows) => {
                    for (const r of Array.isArray(rows) ? rows : []) this.gatherWord(r, this.o.now());
                })
                .catch((error) => this.o.log?.(`gathering state failed: ${(error as Error).message}`))
                .finally(() => {
                    this.gatherStating = false;
                });
        }
        if (!store.gatheringClaim || this.gatherClaiming || now - this.gatherPolledAt < AUTOPILOT_POLL_MS) return;
        this.gatherPolledAt = now;
        if (this.o.autopilotOpen && !this.o.autopilotOpen()) return;
        if (this.autoRoom() < 2) return;
        this.gatherClaiming = true;
        void store
            .gatheringClaim(this.island, 2)
            .then(async (claims) => {
                for (const c of Array.isArray(claims) ? claims : []) await this.startGathering(c);
            })
            .catch((error) => this.o.log?.(`gathering claim failed: ${(error as Error).message}`))
            .finally(() => {
                this.gatherClaiming = false;
            });
    }

    /** The database's word on one gathering: the circle's end once set; called off if it failed, or the words never came. */
    private gatherWord(r: {gatheringId: string; status: string | null; circleFrom: number | null; circleTo: number | null; waitS: number}, now: number): void {
        const g = this.gatherings.get(r.gatheringId);
        if (!g) return;
        if (r.circleTo !== null && Number.isFinite(r.circleTo)) g.word = {circleTo: r.circleTo, off: false};
        else if (r.status === "failed" || r.status === "done") g.word = {circleTo: null, off: true};
        else if (g.allAt !== null && now - g.allAt > Math.max(10, r.waitS) * 1000) g.word = {circleTo: null, off: true};
    }

    /** One claimed gathering: every member that can be walked gets a session; the rest are reported missing at once. */
    async startGathering(c: GatherClaim): Promise<void> {
        if (c.island !== this.island || this.gatherings.has(c.gatheringId)) return;
        const g: LiveGathering = {claim: c, sessions: new Set(), arrived: new Set(), missing: new Set(), allAt: null, word: {circleTo: null, off: false}, ended: false};
        this.gatherings.set(c.gatheringId, g);
        // The ring is sized from the bodies the room will draw: each member's kind checked first.
        const checks = await Promise.all(c.members.map(async (m) => {
            if (this.byAnimal.has(m.animalId) || this.isPending(m.animalId)) return {m, why: "busy" as const};
            try {
                const check = await this.o.engine.sessionCheck({...this.envelope(c.gatheringId, m.animalId), minutes: CHECK_MINUTES});
                if (!check.ok || check.move === "sessile" || !controllable(check.slug) || check.enclosure !== null || check.area !== null) return {m, why: "cannot" as const};
                return {m, check, a: abilitiesOf(check.slug)};
            } catch {
                return {m, why: "cannot" as const};
            }
        }));
        const able = checks.filter((x): x is {m: GatherClaim["members"][number]; check: SessionCheck; a: Abilities} => "check" in x && !!x.check);
        const r = ringRadius(able.map((x) => x.a.D), able.length);
        const missing: Array<{animal_id: string; why: string}> = checks.filter((x) => !("check" in x)).map((x) => ({animal_id: x.m.animalId, why: (x as {why: string}).why}));
        const placed: NonNullable<GatherReport["placed"]> = {};
        const r2 = (v: number) => Math.round(v * 100) / 100;
        for (const x of able) {
            const at = await this.openGatherSession(c, x.m, x.check, x.a, r);
            if (!at) missing.push({animal_id: x.m.animalId, why: "cannot"});
            else placed[x.m.animalId] = {from: [r2(at.from.x), r2(at.from.z)], slot: [r2(at.slot.x), r2(at.slot.z)]};
        }
        for (const one of missing) g.missing.add(one.animal_id);
        // Your animal could not come: nothing to gather round. Everyone already walking goes home.
        const host = c.members.find((m) => m.isYou);
        if ((host && g.missing.has(host.animalId)) || g.sessions.size < 2) g.word = {circleTo: null, off: true};
        if (missing.length || Object.keys(placed).length) this.gatherSend(c.gatheringId, {placed, ...(missing.length ? {missing} : {})});
        if (g.sessions.size === 0) this.gatherEnd(g);
    }

    /** A gathering member's session: the engine's check passed; no lock, no ticket, no person's quota (`gathering-live.ts`). */
    private async openGatherSession(c: GatherClaim, m: GatherClaim["members"][number], check: SessionCheck, a: Abilities, ringR: number): Promise<{from: {x: number; z: number}; slot: {x: number; z: number}} | null> {
        const facts = this.factsOf(m.animalId, check, {x: 0, z: 0});
        const home = (this.o.homeOf ?? defaultHomeOf)(facts, a);
        const kept = this.keptRest(m.animalId);
        const claim = {slot: m.slot, slotRank: m.slotRank, speciesProfileId: m.speciesProfileId};
        let start: WirePose | null = null;
        for (const at of [kept, this.o.autopilotHome?.(claim, facts) ?? null, home]) {
            if (!at) continue;
            const pose = this.plausibleStart({x: at.x, y: this.o.terrain.height(at.x, at.z), z: at.z, yaw: 0, mode: "ground"}, a, facts, home, kept);
            if (pose && pose.mode === "ground") {
                start = pose;
                break;
            }
        }
        if (!start) return null;
        const want = slotPoint(c.meet, m.angle, ringR);
        const slot = ringSearch(want, 6, (x, z) => standable(a, facts, this.o.terrain.cell(x, z))) ?? want;
        start = {...start, yaw: facingGoal(start, slot)};
        const now = this.o.now();
        const idx = this.freeIdx.pop() ?? this.nextIdx++;
        const ctx = {a, facts, terrain: this.o.terrain, sig: null};
        const sessionId = uuid();
        const kind = check.kind ?? null;
        const s: Session = {
            id: sessionId,
            // (No person: the gathering's id stands in, so no person's one-session rule or quota is touched.)
            userId: `gathering:${c.gatheringId}:${m.animalId}`,
            animalId: m.animalId,
            slug: check.slug,
            idx,
            label: AUTOPILOT_LABEL,
            named: false,
            facts,
            home: {zone: check.zone, area: check.area},
            a,
            motion: newMotion(start, now),
            rangeAt: {x: start.x, z: start.z},
            meters: freshMeters(),
            check,
            startedAt: now,
            dayUsedAtStart: 0,
            dayLimit: GATHER_LIMIT_S,
            sessionLimit: GATHER_LIMIT_S,
            clientId: null,
            disconnectedAt: null,
            resumeToken: randomToken(),
            lastSeq: 0,
            engineSeq: 0,
            inflight: null,
            strikeClipUntil: 0,
            run: null,
            ranAt: 0,
            plainClip: "idle",
            narrateAt: 0,
            lastMeterAt: 0,
            flags: 0,
            lastBeatOkAt: now,
            kind,
            behaviourAt: {},
            behaviourPuts: [],
            sleeper: sleeperOf({id: m.animalId, species_profile_id: m.speciesProfileId, kind_species_profile_id: kind}, this.o.activityOf?.(check.slug) ?? null),
            auto: {intentId: c.gatheringId, intent: null, plan: null, mover: startMover(start, ctx), seq: 0, refused: false, gather: newGatherRun(c.gatheringId, m.animalId, start, slot, c.meet, a.walk)},
        };
        this.sessions.set(s.id, s);
        this.byAnimal.set(s.animalId, s.id);
        this.autoCancels.set(s.id, (reason) => this.release(s, reason));
        const trail = new PoseTrail();
        trail.push({x: start.x, y: start.y, z: start.z, at: now});
        this.trails.set(s.id, trail);
        this.gatherings.get(c.gatheringId)?.sessions.add(s.id);
        this.counters.starts++;
        this.refreshAreas();
        return {from: {x: start.x, z: start.z}, slot};
    }

    /** A member reached its place: told once; when every member still in it has, the database is told all are there. */
    private gatherArrived(g: LiveGathering, animalId: string, now: number): void {
        g.arrived.add(animalId);
        const report: GatherReport = {arrived: {[animalId]: now}};
        const runs = Array.from(g.sessions, (id) => this.sessions.get(id)?.auto?.gather).filter((r): r is GatherRun => !!r);
        if (g.allAt === null && allArrived(runs)) {
            g.allAt = now;
            report.all_arrived = true;
        }
        this.gatherSend(g.claim.gatheringId, report);
    }

    /** A member's session ended: before the circle ended, it is missing (a person took it, its walk failed); the last one ends it. */
    private gatherLeft(s: Session): void {
        const id = s.auto?.gather?.gatheringId;
        const g = id ? this.gatherings.get(id) : undefined;
        if (!g) return;
        g.sessions.delete(s.id);
        const run = s.auto!.gather!;
        if (run.phase !== "done" && run.phase !== "back" && !g.word.off) {
            g.missing.add(s.animalId);
            this.gatherSend(g.claim.gatheringId, {missing: [{animal_id: s.animalId, why: "left"}]});
            const host = g.claim.members.find((m) => m.isYou);
            if ((host && host.animalId === s.animalId) || g.sessions.size < 2) g.word = {circleTo: null, off: true};
        }
        if (g.sessions.size === 0) this.gatherEnd(g);
    }

    private gatherEnd(g: LiveGathering): void {
        if (g.ended) return;
        g.ended = true;
        this.gatherings.delete(g.claim.gatheringId);
        this.gatherSend(g.claim.gatheringId, {ended: true});
    }

    private gatherSend(gatheringId: string, report: GatherReport): void {
        const send = this.o.store.gatheringReport;
        if (!send) return;
        void send.call(this.o.store, gatheringId, report).catch((error: Error) => this.o.log?.(`gathering report failed: ${error.message}`));
    }

    // MARK: Orders (lane orders-scene; `order-plans.ts`)

    /** An order session's wire beat (its run's step, from when it began). */
    private orderWireOf(s: Session): OrderWire {
        const o = s.auto!.order!;
        return wireOrder(o.run, o.at);
    }

    /**
     * (lane SERVER-MENTIONS) Where the animal an order is aimed at is now: its live pose when it has a session in this room (steered or
     * acting an order of its own), else `orderTargetAt` from the claim's `target`; null: not known (the plan is acted as before).
     */
    private orderToward(c: OrderClaim): {x: number; z: number} | null {
        const id = c.plan.target_animal_id;
        if (!id || id === c.animalId) return null;
        const sid = this.byAnimal.get(id);
        const s = sid ? this.sessions.get(sid) : undefined;
        if (s) return {x: s.motion.last.x, z: s.motion.last.z};
        return c.target && this.o.orderTargetAt ? this.o.orderTargetAt(c.target) : null;
    }

    /**
     * (Owner 2026-12-26) Its hunter as the order begins: where the engine measured it (`hunterStart`); one with a session of its own here,
     * where that one really is. Null: nowhere to put it. A film's fault never stops an order.
     */
    private orderHunter(h: OrderClaimHunter, from: {x: number; z: number}, prey: Abilities, orderId: string): OrderHunter | null {
        try {
            const sid = this.byAnimal.get(h.animalId);
            const live = sid ? this.sessions.get(sid)?.motion.last : undefined;
            return hunterStart(this.o.terrain, from, prey, live ? {...h, x: live.x, z: live.z} : h, orderId);
        } catch (error) {
            this.o.log?.(`order ${orderId}: no hunter in its film (${(error as Error).message.slice(0, 80)})`);
            return null;
        }
    }

    /** Every `AUTOPILOT_POLL_MS`: the store's newly judged orders, each started (one call out at a time). */
    private pollOrders(now: number): void {
        const store = this.o.store;
        const due = this.ordersAgain.filter((o) => now >= o.at);
        if (due.length) this.ordersAgain = this.ordersAgain.filter((o) => now < o.at);
        for (const o of due) void this.startOrder(o.c, o.tried).catch((error) => this.o.log?.(`order ${o.c.orderId} failed: ${(error as Error).message}`));
        if (!store.orderClaim || this.orderClaiming || now - this.orderPolledAt < (this.o.orderPollMs ?? AUTOPILOT_POLL_MS)) return;
        this.orderPolledAt = now;
        if (this.o.autopilotOpen && !this.o.autopilotOpen()) return;
        const room = this.autoRoom();
        if (room <= 0) return;
        this.orderClaiming = true;
        void store
            .orderClaim(this.island, Math.min(room, AUTOPILOT_CLAIM_LIMIT))
            .then(async (claims) => {
                for (const c of Array.isArray(claims) ? claims : []) await this.startOrder(c);
            })
            .catch((error) => this.o.log?.(`order claim failed: ${(error as Error).message}`))
            .finally(() => {
                this.orderClaiming = false;
            });
    }

    /**
     * Act one claimed order (DESIGN §7): an autopilot session that runs its script. A new order on an animal whose
     * scene-only order is still playing replaces it (that session ends `replaced` first; an engine walk in progress is
     * left to finish: the claim leaves the new one for later). Never while a person steers it or its owner is live
     * elsewhere: live steering always wins. Answers whether it started.
     */
    async startOrder(c: OrderClaim, tried = 0): Promise<boolean> {
        if (c.island !== this.island) return false;
        // (One that waited for another try gives way to a newer one on the same animal.)
        for (const old of this.ordersAgain.filter((o) => o.c.animalId === c.animalId && o.c.orderId !== c.orderId)) this.unshown(old.c);
        this.ordersAgain = this.ordersAgain.filter((o) => o.c.animalId !== c.animalId);
        /** Tried again in a moment, a few times; answers whether it is. */
        const again = (why: string): boolean => {
            const more = tried < ORDER_AGAIN_MOST;
            if (!tried || !more) this.o.log?.(`order ${c.orderId}: ${more ? "again in a moment" : "not shown"} (${why})`);
            if (more) this.ordersAgain.push({c, at: this.o.now() + ORDER_AGAIN_MS, tried: tried + 1});
            return more;
        };
        const replaceable = (id: string | undefined) => {
            const s = id ? this.sessions.get(id) : undefined;
            return s?.auto?.order && (s.auto.order.layer === "scene" || s.auto.order.run.plan.kind === "none") ? s : null;
        };
        for (const old of [replaceable(this.byAnimal.get(c.animalId)), replaceable(this.userSessions.get(c.userId)?.sessionId)]) {
            const cancel = old ? this.autoCancels.get(old.id) : undefined;
            if (old && cancel) this.o.orderRecorder?.superseded(old.id);
            if (cancel) await cancel("replaced");
        }
        const claimed = this.o.now();
        if (this.userSessions.has(c.userId) || this.byAnimal.has(c.animalId) || this.isPending(c.animalId) || this.autoRoom() <= 0) {
            if (!again("its person or animal is live, or the room is full")) this.unshown(c);
            return false;
        }
        const sessionId = uuid();
        this.pending.set(sessionId, {user: c.userId, animal: c.animalId});
        this.userSessions.set(c.userId, {island: this.island, sessionId});
        let timing: OrderTiming | null = null;
        const {freePlace} = this.o;
        const opening: OrderOpening = freePlace
            ? {freeAt: (check) => freePlace(this.o.terrain, {id: c.animalId, slug: check.slug, zone: check.zone, area: null, enclosure: null, speciesProfileId: c.speciesProfileId, slot: c.slot, slotRank: c.slotRank, ...(c.origin ? {origin: c.origin} : {})})}
            : {};
        const keptAt = c.kept
            ? (check: SessionCheck) => this.o.keptPlace?.(this.o.terrain, {id: c.animalId, slug: check.slug, zone: check.zone, area: check.area, enclosure: check.enclosure, speciesProfileId: c.speciesProfileId, slot: c.slot, slotRank: c.slotRank, ...(c.origin ? {origin: c.origin} : {}), ...(c.container ? {container: c.container} : {})}) ?? null
            : undefined;
        try {
            const opened = await this.openAuto(c, sessionId, ({start, a, facts, home, kept, terrain}) => {
                const toward = this.orderToward(c);
                // (In an open danger: its hunter, where the engine has it. Never of a kept animal, nothing hunts in a house.)
                const hunter = c.hunter && !kept ? this.orderHunter(c.hunter, start, a, c.orderId) : null;
                const context = {terrain, a, facts, from: start, home, slug: facts.slug, orderId: c.orderId, decision: c.decision, yaw: start.yaw, shows: (act: string) => showsAct(facts.slug, act), ...(toward ? {toward} : {}), ...(hunter ? {hunter} : {})};
                const found = kept ? keptOrderSteps(c.plan, context, start.y, kept.bound) : orderScript(c.plan, context);
                const can = found !== null && found.length > 0 && !(c.reportUnshown && nothingShows(facts.slug, found));
                if (!can) this.o.log?.(`order: ${found?.length ? "nothing its rig can show" : "nothing to act"} (${c.plan.kind})`);
                // (Nothing of it can be seen here: it is seen at a loss instead, and the order is told as not done. Only where the recorder
                // tells that, and never of an order the engine still acts its own part of.)
                const cant = !can && c.layer === "scene" && c.reportUnshown && this.o.orderRecorder ? atALoss(c.plan, context) : null;
                const steps = can ? found : cant?.steps;
                if (!steps) return null;
                // (A walk or a flight starts facing where it goes; anything else turns from where it stands.)
                const first = steps[0];
                const yaw = first.do === "walk" ? facingGoal(start, first.via?.[0] ?? first.to) : first.do === "fly" ? facingGoal(start, first.to) : (hunter && !cant ? dangerYaw(steps, start, hunter) : null) ?? start.yaw;
                if (c.askedMs !== undefined) timing = {orderId: c.orderId, asked: c.askedMs, claimed, from: {x: start.x, z: start.z, yaw}};
                return {yaw, auto: (from) => ({intentId: c.orderId, intent: null, plan: null, order: {run: {...newOrderRun(c.orderId, cant?.plan ?? c.plan, steps, from, toward), ...(cant ? {cant: true as const} : {}), ...(kept ? {strict: true as const} : {}), ...(c.reportUnshown ? {quick: true as const} : {}), ...(hunter ? {hunter} : {})}, layer: c.layer, at: 0}})};
            }, keptAt, opening);
            if (!opened) {
                const {why, later} = opening.not ?? {why: "unknown", later: false};
                if (later && again(why)) return false;
                if (!later) this.o.log?.(`order ${c.orderId}: not shown (${why})`);
                this.unshown(c);
            } else {
                const s = this.sessions.get(sessionId);
                const t = timing as OrderTiming | null;
                if (s?.auto && t) {
                    s.auto.timing = {...t, open: this.o.now()};
                    // (A held act, a jump: every viewer starts its clip on the joining frame. A walk or a turn: at its first pose that moves.)
                    const first = s.auto.order?.run.steps[0]?.do;
                    if (first === "hold" || first === "jump") this.logSeen(s);
                }
            }
            return opened;
        } finally {
            this.letGo(sessionId);
        }
    }

    /** A claimed order that cannot be shown is said so, never left to be told as done. */
    private unshown(c: OrderClaim): void {
        const store = this.o.store;
        if (!c.reportUnshown || !store.orderUnshown) return;
        void store.orderUnshown(c.orderId).catch((error: Error) => this.o.log?.(`order unshown failed: ${error.message}`));
    }

    /** The one timing line of an order (its id and its times; nothing about anyone). */
    private logSeen(s: Session): void {
        const t = s.auto?.timing;
        if (!t) return;
        delete s.auto!.timing;
        const now = this.o.now();
        this.o.log?.(`order-timing id=${t.orderId} claim_ms=${t.claimed - t.asked} open_ms=${(t.open ?? now) - t.asked} visible_ms=${now - t.asked}`);
    }

    /**
     * One tick of an autopilot session: the planner's stick, the page's mover, then the pose through the same codec and
     * `takePose` as a player's. Answers true when the session ended here (arrived and settled, or gave up and settled).
     */
    private stepAuto(s: Session, now: number): boolean {
        const auto = s.auto!;
        let input: ControlInput;
        if (auto.gather) {
            const g = this.gatherings.get(auto.gather.gatheringId);
            const word: GatherWord = g ? g.word : {circleTo: null, off: true};
            const step = gatherInput(auto.gather, s.motion.last, auto.refused, now, word);
            auto.gather = step.run;
            input = step.input;
            if (g && step.run.arrivedTick !== null && !g.arrived.has(s.animalId)) this.gatherArrived(g, s.animalId, now);
            if (step.run.phase === "done") {
                void this.release(s, "player");
                return true;
            }
        } else if (auto.order) {
            const step = orderInput(auto.order.run, s.motion.last, auto.refused);
            auto.order.run = step.run;
            input = step.input;
            if (step.run.phase === "done") {
                void this.release(s, "player");
                return true;
            }
            // (A new beat: every viewer of it is told, so each draws the same beat from the same moment.)
            if (step.run.changed) {
                auto.order.at = now;
                this.toArea([s.idx], {t: "presence", idx: s.idx, label: s.label, named: s.named, order: this.orderWireOf(s)});
                this.o.orderRecorder?.beat(s, this.orderWireOf(s), now);
            }
        } else {
            const step = autoInput(auto.plan!, s.motion.last, auto.refused);
            auto.plan = step.plan;
            input = step.input;
            if (step.plan.phase === "done") {
                void this.release(s, "player");
                return true;
            }
        }
        // (In flight the page's own steering: a bird glides down onto the ground as a steered one does, never dropped onto it.)
        const ctx = {a: s.a, facts: s.facts, terrain: s.ground ?? this.o.terrain, sig: signals(s.meters, now / 1000), ...(auto.order && stepOf(auto.order.run)?.do === "fly" ? {smooth: true} : {})};
        const next = stepMover(auto.mover, input, AUTO_DT, ctx);
        auto.seq = (auto.seq + 1) & 0xffff;
        const wire = decodeBinary(encodePose({...next, seq: auto.seq, t: now - this.o.epochBase, flags: 0}, this.unit), this.unit);
        if (!wire || wire.type !== "pose") return false;
        this.counters.posesIn++;
        const ok = this.takePose(s, wire.pose, now, null);
        if (!this.sessions.has(s.id)) return true;
        auto.refused = !ok || next.blocked !== null;
        // (Refused: the mover starts again from the pose the server kept, so the two never drift apart.)
        if (ok) {
            auto.mover = next;
            const t = auto.timing;
            if (t && (Math.hypot(next.x - t.from.x, next.z - t.from.z) > 0.05 || Math.abs(Math.atan2(Math.sin(next.yaw - t.from.yaw), Math.cos(next.yaw - t.from.yaw))) > 0.05)) this.logSeen(s);
        } else {
            const last = s.motion.last;
            auto.mover = {...startMover({x: last.x, y: last.y, z: last.z, yaw: last.yaw, mode: last.mode}, ctx), t: next.t, sprintTokens: next.sprintTokens};
        }
        return false;
    }

    /** A session's heartbeat: its last accepted pose (the server's own, after any correction). */
    private beatOf(s: Session): Beat {
        const p = s.motion.last;
        return {session: s.id, x: round2(p.x), z: round2(p.z), y: round2(p.y), mode: p.mode, yaw: Math.round(wrapAngle(p.yaw) * 1000) / 1000};
    }

    private statsOf(s: Session): SessionStats {
        return {distance_m: round2(s.motion.distance), max_speed: round2(s.motion.maxSpeed), rejections: s.motion.rejected};
    }

    // MARK: The act channel (contract §6.3; live-intents §3)

    /** A refusal, to the actor only (none once its session is released: that socket may hold another session's seqs). */
    private refuse(s: Session, seq: number, code: RefusalCode): void {
        this.counters.refusals++;
        const client = this.sessions.has(s.id) ? this.clientOf(s) : null;
        if (client) this.sendText(client, {t: "act", act: "refusal", seq, code});
    }

    /**
     * Only from the socket that holds control; `seq` rises per session; one engine request in flight per session (a PvP
     * hold and a Court offer waiting for its answer count as one); at most `ACT_BURST` requests at once per session.
     */
    private onAct(client: Client, m: ClientAct): void {
        const s = client.sessionId ? this.sessions.get(client.sessionId) : null;
        if (!s || s.clientId !== client.id) return;
        this.counters.acts++;
        // Consent answers an offer this session's player was sent (it has no seq of its own).
        if (m.act === "consent") return this.consent(s, m);
        if (m.seq <= s.lastSeq) return;
        s.lastSeq = m.seq;
        if (m.act === "narrate") return this.narrate(s, m.recipe);
        if (m.act === "behaviour") return this.behaviour(s, m.seq, m.behaviour);
        if (this.busy(s)) return this.refuse(s, m.seq, "not_now");
        if (m.act === "strike") return this.strike(s, m);
        if (m.act === "court") return this.court(s, m);
        if (m.act === "challenge") return this.challenge(s, m);
        if (m.act === "bite") return this.bite(s, m);
        if (m.act === "swat") return this.swat(s, m);
        if (m.act === "move") return this.move(s, m);
    }

    /** An engine request in flight (until it settles), a PvP hold, or a Court offer of its own waiting for the partner. */
    private busy(s: Session): boolean {
        if (s.inflight || this.holds.has(s.id)) return true;
        for (const o of Array.from(this.offers.values())) if (o.from === s.id) return true;
        return false;
    }

    /** The session's engine request bucket (`ACT_BURST` at once, one more every `ACT_REFILL_MS`): a token, or none left. */
    private takeAsk(s: Session): boolean {
        const now = this.o.now();
        let b = this.askBuckets.get(s.id);
        if (!b) this.askBuckets.set(s.id, (b = {tokens: ACT_BURST, at: now}));
        b.tokens = Math.min(ACT_BURST, b.tokens + Math.max(now - b.at, 0) / ACT_REFILL_MS);
        b.at = now;
        if (b.tokens < 1) return false;
        b.tokens -= 1;
        return true;
    }

    /**
     * Send one engine request for a session, at most one at a time, while its bucket has a token (else `not_now`, no
     * request). It counts as in flight until the call settles, even past the tick's give-up (`ACT_TIMEOUT_MS`: the actor
     * is told `not_now` then), so no second request overlaps it (live-intents §3.1). A refusal or a failure after the
     * give-up is dropped: nothing was put for the tick to apply. An act engine-live reports is always shown (`done`),
     * late or not, and even when the session was released meanwhile: engine-live put it, so the tick applies it, and the
     * tick applies exactly what was shown (rule book §1.3, condition 3). `late` (after the give-up or the release) lets
     * `done` drop an answer that put nothing (a Court `check`). `paid`: the press already took its token (a PvP hold).
     */
    private ask<T extends {ok: boolean}>(s: Session, seq: number, call: (engineSeq: number) => Promise<T>, done: (answer: T, late: boolean) => void, paid = false): void {
        if (!paid && !this.takeAsk(s)) return this.refuse(s, seq, "not_now");
        const since = this.o.now();
        const token: Inflight = {seq, since, notAfter: since + ENGINE_DEADLINE_MS, gaveUp: false};
        s.inflight = token;
        s.engineSeq++;
        const settled = (answer: T | null): void => {
            if (s.inflight === token) s.inflight = null;
            const live = this.sessions.has(s.id);
            try {
                if (answer?.ok) {
                    if (token.gaveUp || !live) this.o.log?.(`engine act shown late (${this.o.now() - since} ms, ${live ? "after not_now" : "released"})`);
                    done(answer, token.gaveUp || !live);
                } else if (live && !token.gaveUp) {
                    this.refuse(s, seq, answer ? (answer as unknown as EngineRefusal).code : "not_now");
                }
            } finally {
                // A session released while this was out kept its idx, and the sockets that knew it, until now (`release`).
                if (!live) {
                    this.freeIdx.push(s.idx);
                    this.lateAudience.delete(s.id);
                }
            }
        };
        call(s.engineSeq).then(settled, (error: Error) => {
            this.o.log?.(`engine failed: ${error.message}`);
            settled(null);
        });
    }

    /** The envelope of the session's request in flight: its engine seq, and its deadline from `ask`. */
    private sessionEnvelope(s: Session, engineSeq: number): SessionEnvelope {
        return {...this.envelope(s.userId, s.animalId), sessionId: s.id, seq: engineSeq, notAfter: s.inflight?.notAfter ?? this.o.now() + ENGINE_DEADLINE_MS};
    }

    /**
     * An outcome to the actor (with its `seq`) and, without it, to every socket whose area holds either animal
     * (contract §6.3); remembered by its act id, so a later void reaches the same area. A session released meanwhile has
     * no actor any more: the sockets that knew it when it left get it instead (its idx stays its own until the answer).
     */
    private sendOutcome(s: Session, seq: number, outcome: Extract<ServerAct, {act: "outcome"}>, preyAnimal: string | null = outcome.preyId ?? null): void {
        this.counters.outcomes++;
        this.remember(outcome.actId, s.animalId, preyAnimal);
        const live = this.sessions.has(s.id);
        const client = live ? this.clientOf(s) : null;
        if (client) this.sendText(client, {...outcome, seq});
        this.toArea([outcome.hunterIdx, outcome.preyIdx], outcome, client, live ? null : this.lateAudience.get(s.id) ?? null);
    }

    private remember(actId: string, hunter: string, prey: string | null): void {
        const now = this.o.now();
        this.actAnimals.delete(actId);
        this.actAnimals.set(actId, {hunter, prey, at: now});
        for (const [id, a] of Array.from(this.actAnimals)) {
            if (this.actAnimals.size <= ACT_MEMORY_MAX && now - a.at <= ACT_MEMORY_MS) break;
            this.actAnimals.delete(id);
        }
    }

    private strike(s: Session, m: Extract<ClientAct, {act: "strike"}>): void {
        const target = m.target;
        const p = s.motion.last;
        // Hunting costs stamina (meters.ts `canStrike`/`payStrike`, the engine's own gate): spent, it rests first; each
        // strike, hit or miss, is paid at the press.
        if (!canStrike(s.meters, this.o.now() / 1000)) return this.refuse(s, m.seq, "cooling_down");
        s.meters = payStrike(s.meters, suitability(s.a, s.home, this.o.terrain.cell(p.x, p.z)).s);
        const contact = {x: round2(p.x), z: round2(p.z), y: round2(p.y), at: p.received};
        if (target.kind === "farm") {
            // A farm raid (rule book §8.4): only on the town island, with the hunter inside that farm's pen.
            if (!penAttested(this.o.terrain, this.island, p, target.container)) return this.refuse(s, m.seq, "not_here");
            return this.hunt(s, m.seq, target, contact, "pen");
        }
        if (target.kind === "nest") {
            // Egg raids (ARK-FOOD, owner 12-04): the wild island's nests are engine-live's own (its disc check, from this
            // pose); the town's it has no atlas for, so the room attests on its own pose that the hunter is within its
            // search of the nest the page drew. engine-live re-checks everything else (egg eater, guard, switches).
            const nest = {kind: "nest" as const, broodId: target.broodId};
            if (this.island !== "town") return this.hunt(s, m.seq, nest, contact, "disc");
            const reach = (s.check.hunter?.searchM ?? NEST_REACH_M) + NEST_SLACK_M;
            if (!target.at || Math.hypot(target.at.x - p.x, target.at.z - p.z) > reach) return this.refuse(s, m.seq, "not_here");
            return this.hunt(s, m.seq, nest, contact, "pose");
        }
        if (target.kind === "animal") {
            if (target.id === s.animalId) return this.refuse(s, m.seq, "not_here");
            const prey = this.sessionFor(target.id);
            if (prey) {
                // PvP (rule book §8), on the room's own poses (old row 80, §7.6). Off until ark-control has the `player_pvp`
                // switch (`pvp`): refused `not_now`, with no hold and no threat. On: only a hunter with a link to the prey's
                // kind (the session check's `preyKinds`) locks on, in contact at the press, and the press takes its engine
                // request token there, so threats are bounded as requests are. Then the prey's player is warned (§8.5),
                // and the contact must hold `CONTACT_HOLD_MS` (what fleeing beats; `stepHolds`).
                // (The switch: the room's own option where given (tests, a forced off), else engine-live's session check.)
                if (!(this.o.pvp ?? s.check.pvp === true)) return this.refuse(s, m.seq, "not_now");
                if (!s.check.hunter || !prey.kind || !s.check.hunter.preyKinds.includes(prey.kind)) return this.refuse(s, m.seq, "not_here");
                if (!this.touching(s, prey, this.o.now())) return this.refuse(s, m.seq, "not_here");
                if (!this.takeAsk(s)) return this.refuse(s, m.seq, "not_now");
                this.holds.set(s.id, {seq: m.seq, prey: prey.id, since: this.o.now(), contact});
                const preyClient = this.clientOf(prey);
                if (preyClient) this.sendText(preyClient, {t: "act", act: "threat", hunterIdx: s.idx});
                return;
            }
        }
        // An NPC or offline target: the hunter's validated pose, which engine-live checks against its own discs.
        this.hunt(s, m.seq, target, contact, "disc");
    }

    private touching(hunter: Session, prey: Session, now: number): boolean {
        const trail = this.trails.get(prey.id);
        return trail ? inContact(hunter.motion.last, hunter.a.D, trail, prey.a.D, now) : false;
    }

    /** PvP holds, each tick: contact lost is `not_here`; held `CONTACT_HOLD_MS`, the strike goes to engine-live as `pose`. */
    /**
     * D8 STAGE 2: an engine request the room makes on its own (no press: no `seq` of the player's, no bucket token), one
     * at a time with the session's acts: it holds `inflight` (a press meanwhile is not_now, as any act's), and its give-up
     * refuses nothing. `done` runs on any answer (null: a failure), with whether the session is still live.
     */
    private askQuiet<T extends {ok: boolean}>(s: Session, call: (engineSeq: number) => Promise<T>, done: (answer: T | null, live: boolean) => void): void {
        const since = this.o.now();
        const token: Inflight = {seq: 0, since, notAfter: since + ENGINE_DEADLINE_MS, gaveUp: true};
        s.inflight = token;
        s.engineSeq++;
        const settled = (answer: T | null): void => {
            if (s.inflight === token) s.inflight = null;
            const live = this.sessions.has(s.id);
            try {
                done(answer, live);
            } finally {
                if (!live) {
                    this.freeIdx.push(s.idx);
                    this.lateAudience.delete(s.id);
                }
            }
        };
        call(s.engineSeq).then(settled, (error: Error) => {
            this.o.log?.(`engine failed: ${error.message}`);
            settled(null);
        });
    }

    /**
     * D8 STAGE 2 (app DECISIONS 647): with the session check's `npcThreats` (the wild island), once an Ark step the room
     * asks engine-live whether a free-living predator meets the steered animal where it is. One that does chases it on
     * the room's accepted poses (`npc-chase.ts`; the page draws the same on its own); at contact the predator strikes
     * (`/v1/npc-strike`, at the threat's own pose and step), a hunt act whose result ends the chase (caught: control
     * ends `caught`; spared: `lying_up`). It gives up, or the prey gets out of its range: the chase ends, nothing put.
     */
    private stepNpc(now: number): void {
        if (this.island !== "wild") return;
        for (const s of Array.from(this.sessions.values())) {
            if (!s.check.npcThreats) continue;
            const p = s.motion.last;
            const c = this.npc.get(s.id);
            if (!c) {
                const last = this.threatAskAt.get(s.id) ?? s.startedAt;
                if (now - last < NPC_THREAT_EVERY_MS || this.busy(s)) continue;
                this.threatAskAt.set(s.id, now);
                const pose = {x: round2(p.x), z: round2(p.z)};
                this.counters.npcAsks++;
                this.askQuiet(
                    s,
                    (engineSeq) => this.o.engine.threat({...this.sessionEnvelope(s, engineSeq), pose}),
                    (answer, live) => {
                        if (!live || !answer?.ok || !answer.threat || this.npc.has(s.id)) return;
                        this.startNpc(s, answer.threat, pose);
                    }
                );
                continue;
            }
            if (c.striking) continue;
            const dt = Math.min(Math.max((now - c.at) / 1000, 0), 1);
            c.at = now;
            const step = stepNpcChase(c.chase, {x: p.x, z: p.z, mode: p.mode, D: s.a.D}, dt);
            if (step.kind === "chasing") continue;
            if (step.kind !== "contact") {
                this.npc.delete(s.id);
                this.endNpc(s, c.chase.threat.hunterId, step.kind);
                continue;
            }
            // Contact: its strike, once the session's own request (if any) has settled.
            if (this.busy(s)) continue;
            c.striking = true;
            const hunterId = c.chase.threat.hunterId;
            const chase = npcChaseOf(c.chase, {speed: p.speed, stamina: s.meters.stamina});
            this.counters.npcStrikes++;
            this.askQuiet(
                s,
                (engineSeq) => this.o.engine.npcStrike({...this.sessionEnvelope(s, engineSeq), pose: c.pose, hunterId, threatStep: c.chase.threat.step, chase}),
                (answer, live) => {
                    this.npc.delete(s.id);
                    if (answer?.ok) return this.npcOutcome(s, answer.act, live);
                    if (live) this.endNpc(s, hunterId, "refused");
                }
            );
        }
    }

    /** D8 STAGE 2: a threat met: its chase starts, and the player is told (only them: the known limit, DECISIONS 647). */
    private startNpc(s: Session, threat: NpcThreatAnswer, pose: {x: number; z: number}): void {
        if (!threat.slug) return;
        let a: Abilities;
        try {
            a = abilitiesOf(threat.slug);
        } catch {
            return;
        }
        const style = threat.style ?? "none";
        const t = {hunterId: threat.hunterId, slug: threat.slug, style, step: threat.step, from: threat.from, lead: threat.lead, giveUp: threat.giveUp, reach: threat.reach};
        this.npc.set(s.id, {chase: startNpcChase(t, a, s.motion.last), pose, at: this.o.now(), striking: false});
        this.counters.npcThreats++;
        const client = this.clientOf(s);
        if (client) this.sendText(client, {t: "act", act: "npc", phase: "threat", hunterId: t.hunterId, slug: t.slug, style, from: t.from, lead: t.lead, giveUp: t.giveUp, reach: t.reach});
    }

    private endNpc(s: Session, hunterId: string, end: Exclude<NpcEnd, HuntResult>): void {
        const client = this.clientOf(s);
        if (client) this.sendText(client, {t: "act", act: "npc", phase: "end", hunterId, end});
    }

    /** D8 STAGE 2: the predator's strike put: the player is told; caught, control ends `caught`; spared, `lying_up`. */
    private npcOutcome(s: Session, act: NpcStrikeAct, live: boolean): void {
        this.counters.outcomes++;
        this.remember(act.id, act.hunterId, s.animalId);
        if (!live) return;
        const client = this.clientOf(s);
        if (client) this.sendText(client, {t: "act", act: "npc", phase: "end", hunterId: act.hunterId, end: act.result, actId: act.id, at: act.at});
        if (act.result === "caught") void this.release(s, "caught");
        else if (act.result === "spared") void this.release(s, "lying_up");
    }

    private stepHolds(now: number): void {
        for (const [id, hold] of Array.from(this.holds)) {
            const s = this.sessions.get(id);
            if (!s) {
                this.holds.delete(id);
                continue;
            }
            const prey = this.sessions.get(hold.prey);
            if (!prey || !this.touching(s, prey, now)) {
                this.holds.delete(id);
                // SWAT: she flew off inside her window: both players are told, then the press is refused.
                if (hold.swat && prey) {
                    const flew = {t: "act" as const, act: "flew" as const, swatterIdx: s.idx, mosquitoIdx: prey.idx};
                    const mine = this.clientOf(s);
                    const hers = this.clientOf(prey);
                    if (mine) this.sendText(mine, flew);
                    if (hers) this.sendText(hers, flew);
                }
                this.refuse(s, hold.seq, "not_here");
                continue;
            }
            if (now - hold.since < (hold.swat ? SWAT_DODGE_MS : CONTACT_HOLD_MS)) continue;
            this.holds.delete(id);
            if (hold.swat) this.swatAsk(s, hold.seq, prey.animalId, hold.contact, "pose", true);
            else this.hunt(s, hold.seq, {kind: "animal", id: prey.animalId}, hold.contact, "pose", true);
        }
    }

    /**
     * PC-FEEL item 4: a run starts when it goes from not running to running (a pause under `RUN_GAP_MS` is the same run):
     * the distance to each other controlled animal then is its lead, for the chase an escape is judged on.
     */
    private noteRun(s: Session, running: boolean, now: number): void {
        if (!running) {
            if (s.run && now - s.ranAt > RUN_GAP_MS) s.run = null;
            return;
        }
        if (!s.run) {
            const me = s.motion.last;
            const leads = new Map<string, number>();
            for (const o of Array.from(this.sessions.values())) {
                if (o === s) continue;
                const d = Math.hypot(o.motion.last.x - me.x, o.motion.last.z - me.z);
                if (d <= CHASE_LEAD_MAX_M) leads.set(o.id, d);
            }
            s.run = {at: now, leads};
        }
        s.ranAt = now;
    }

    /** The chase on the room's own poses: its run's lead (or the gap now, with no run), both speeds, the prey's stamina. */
    chaseOf(hunter: Session, prey: Session): HuntChase {
        const h = hunter.motion.last;
        const p = prey.motion.last;
        const lead = hunter.run?.leads.get(prey.id) ?? Math.hypot(p.x - h.x, p.z - h.z);
        const r2 = (v: number) => Math.round(v * 100) / 100;
        return {startLead: r2(lead), hunterSpeed: r2(h.speed), preySpeed: r2(p.speed), preyStamina: r2(prey.meters.stamina)};
    }

    private hunt(s: Session, seq: number, target: HuntRequest["target"], contact: HuntRequest["contact"], evidence: HuntRequest["evidence"], paid = false): void {
        // The hunter's stamina always; a controlled prey's chase with pose evidence (ARK-FOOD's escape odds).
        const preySession = evidence === "pose" && target.kind === "animal" ? this.sessionFor(target.id) : null;
        const extra: Pick<HuntRequest, "stamina" | "chase"> = {stamina: Math.round(s.meters.stamina * 100) / 100, ...(preySession ? {chase: this.chaseOf(s, preySession)} : {})};
        this.ask(
            s,
            seq,
            (engineSeq) => this.o.engine.hunt({...this.sessionEnvelope(s, engineSeq), target, contact, evidence, ...extra}),
            (answer) => {
                if (!answer.ok) return;
                this.huntOutcome(s, seq, answer.act);
            },
            paid
        );
    }

    private huntOutcome(s: Session, seq: number, act: HuntAct): void {
        s.strikeClipUntil = this.o.now() + STRIKE_CLIP_MS;
        const prey = act.preyId ? this.sessionFor(act.preyId) : null;
        const outcome: Extract<ServerAct, {act: "outcome"}> = {t: "act", act: "outcome", actId: act.id, kind: "hunt", result: act.result, hunterIdx: s.idx, at: act.at};
        if (prey) outcome.preyIdx = prey.idx;
        if (act.preyId) outcome.preyId = act.preyId;
        // A sated hunter's kill (ARK-FOOD): caught, not eaten; the page says it leaves the carcass.
        if (act.result === "caught" && act.ate === false) outcome.ate = false;
        this.sendOutcome(s, seq, outcome);
        // A controlled prey caught or spared loses control at once (live-intents §3.4); a bite leaves it.
        if (prey && act.result === "caught") void this.release(prey, "caught");
        else if (prey && act.result === "spared") void this.release(prey, "lying_up");
    }

    private court(s: Session, m: Extract<ClientAct, {act: "court"}>): void {
        if (m.partnerId === s.animalId) return this.refuse(s, m.seq, "not_here");
        const partner = this.sessionFor(m.partnerId);
        if (partner) return this.offerCourt(s, m.seq, partner);
        // An offline partner: recorded at once (live-intents §3.5; `record` re-validates every gate).
        this.ask(
            s,
            m.seq,
            (engineSeq) => this.o.engine.bond({...this.sessionEnvelope(s, engineSeq), mode: "record", partnerId: m.partnerId}),
            (answer) => {
                if (!answer.ok) return;
                if (!("act" in answer)) return this.refuse(s, m.seq, "not_now");
                const act = answer.act;
                this.sendOutcome(s, m.seq, {t: "act", act: "outcome", actId: act.id, kind: "bond", result: "bond", hunterIdx: s.idx, preyId: m.partnerId, at: act.decidesAt, decidesAt: act.decidesAt});
            }
        );
    }

    /**
     * Court with a controlled partner (rule book §9): engine-live checks the gates (`check`), then the partner's player is
     * sent the offer, which stands `CONSENT_MS`. One offer per partner at a time; a partner with no socket can't answer.
     */
    private offerCourt(s: Session, seq: number, partner: Session): void {
        if (!this.clientOf(partner) || this.offerTo(partner.id)) return this.refuse(s, seq, "not_now");
        this.ask(
            s,
            seq,
            (engineSeq) => this.o.engine.bond({...this.sessionEnvelope(s, engineSeq), mode: "check", partnerId: partner.animalId}),
            (answer, late) => {
                // A check puts nothing: after the give-up (the courter was told not_now) or the release, it is dropped.
                if (!answer.ok || late) return;
                const target = this.sessions.get(partner.id);
                const partnerClient = target ? this.clientOf(target) : null;
                if (!("offer" in answer) || !target || !partnerClient || this.offerTo(target.id)) return this.refuse(s, seq, "not_now");
                const offer: Offer = {id: uuid(), from: s.id, to: target.id, seq, expiresAt: this.o.now() + CONSENT_MS, apart: this.apart(s, target)};
                this.offers.set(offer.id, offer);
                this.sendText(partnerClient, {t: "act", act: "court", offerId: offer.id, fromIdx: s.idx, expiresIn: CONSENT_MS / 1000});
            }
        );
    }

    private offerTo(sessionId: string): Offer | null {
        for (const o of Array.from(this.offers.values())) if (o.to === sessionId) return o;
        return null;
    }

    private apart(a: Session, b: Session): number {
        return Math.hypot(a.motion.last.x - b.motion.last.x, a.motion.last.z - b.motion.last.z);
    }

    /** The partner's player answers an offer: declined is `not_now` to the courter; accepted, the bond is recorded. */
    private consent(s: Session, m: Extract<ClientAct, {act: "consent"}>): void {
        const offer = this.offers.get(m.offerId);
        if (!offer || offer.to !== s.id) return;
        this.offers.delete(offer.id);
        const from = this.sessions.get(offer.from);
        if (!from) return;
        if (!m.accept || from.inflight) return this.refuse(from, offer.seq, "not_now");
        const consent = {partnerSessionId: s.id, acceptedAt: this.o.now()};
        this.ask(
            from,
            offer.seq,
            (engineSeq) => this.o.engine.bond({...this.sessionEnvelope(from, engineSeq), mode: "record", partnerId: s.animalId, consent}),
            (answer) => {
                if (!answer.ok) return;
                if (!("act" in answer)) return this.refuse(from, offer.seq, "not_now");
                const act = answer.act;
                const outcome: Extract<ServerAct, {act: "outcome"}> = {t: "act", act: "outcome", actId: act.id, kind: "bond", result: "bond", hunterIdx: from.idx, preyId: s.animalId, at: act.decidesAt, decidesAt: act.decidesAt};
                const partner = this.sessions.get(s.id);
                if (partner) outcome.preyIdx = partner.idx;
                this.sendOutcome(from, offer.seq, outcome);
            }
        );
    }

    /** Offers, each tick: past `CONSENT_MS`, either session gone, or the pair walked apart, the courter is told `not_now`. */
    private stepOffers(now: number): void {
        for (const offer of Array.from(this.offers.values())) {
            const from = this.sessions.get(offer.from);
            const to = this.sessions.get(offer.to);
            const away = from && to ? this.apart(from, to) > offer.apart + OFFER_WALK_AWAY_M : true;
            if (!away && now <= offer.expiresAt) continue;
            this.offers.delete(offer.id);
            if (from) this.refuse(from, offer.seq, "not_now");
        }
    }

    /**
     * CHALLENGE (ARK-FOOD, app DECISIONS 614): a steered male's contest with a rival for the female beside them. engine-live
     * decides it whole (its kind, the three adult and wild, his disc touching both, the wild contest rule) and puts it
     * applied; here, only that he is fit to fight (a spent one rests first, as for a strike), and the loser's stamina
     * (`payContestLoss`), the rival's too when another player steers it. The outcome goes to both and their area.
     */
    private challenge(s: Session, m: Extract<ClientAct, {act: "challenge"}>): void {
        if (m.rivalId === s.animalId || m.femaleId === s.animalId) return this.refuse(s, m.seq, "not_here");
        if (!s.check.contest) return this.refuse(s, m.seq, "not_here");
        if (!canStrike(s.meters, this.o.now() / 1000)) return this.refuse(s, m.seq, "cooling_down");
        this.ask(
            s,
            m.seq,
            (engineSeq) => this.o.engine.challenge({...this.sessionEnvelope(s, engineSeq), rivalId: m.rivalId, femaleId: m.femaleId}),
            (answer) => {
                if (!answer.ok) return;
                const act = answer.act;
                const rival = this.sessionFor(act.rivalId);
                if (act.result === "lost") s.meters = payContestLoss(s.meters);
                else if (rival) rival.meters = payContestLoss(rival.meters);
                this.sendOutcome(s, m.seq, {t: "act", act: "outcome", actId: act.id, kind: "challenge", result: act.result, hunterIdx: s.idx, preyId: act.rivalId, ...(rival ? {preyIdx: rival.idx} : {}), femaleId: act.femaleId, at: act.at});
            }
        );
    }

    /**
     * BITE (app DECISIONS 639): a steered female mosquito's bite. engine-live decides it whole (her kind and sex, grown, the
     * host one of her kind's, once a gonotrophic cycle) and puts it applied with its 'blood_meal' event. Here, the reach on
     * the room's own poses: a steered host in contact (`pose`); her pose in a room indoors on the town (`home`, a house-kept
     * host); else her pose for engine-live's discs (`disc`). The outcome goes to her and the area (the host's player sees it
     * was bitten). Harmless: no stamina is paid or taken.
     */
    private bite(s: Session, m: Extract<ClientAct, {act: "bite"}>): void {
        if (s.check.bite !== "female" || m.hostId === s.animalId) return this.refuse(s, m.seq, "not_here");
        const p = s.motion.last;
        const contact = {x: round2(p.x), z: round2(p.z), y: round2(p.y), at: p.received};
        const host = this.sessionFor(m.hostId);
        let evidence: BiteRequest["evidence"] = "disc";
        if (host) {
            if (!this.touching(s, host, this.o.now())) return this.refuse(s, m.seq, "not_here");
            evidence = "pose";
        } else if (this.island === "town" && this.o.terrain.indoors?.roomAt(p.x, p.z, p.y)) evidence = "home";
        this.ask(
            s,
            m.seq,
            (engineSeq) => this.o.engine.bite({...this.sessionEnvelope(s, engineSeq), hostId: m.hostId, contact, evidence}),
            (answer) => {
                if (!answer.ok) return;
                const act = answer.act;
                const bitten = this.sessionFor(act.hostId);
                this.sendOutcome(s, m.seq, {t: "act", act: "outcome", actId: act.id, kind: "bite", result: "bit", hunterIdx: s.idx, preyId: act.hostId, ...(bitten ? {preyIdx: bitten.idx} : {}), at: act.at});
            }
        );
    }

    /**
     * SWAT (app DECISIONS 641): a steered person's swat at a mosquito. engine-live decides it whole (a person, the mosquito a
     * blood feeder present on its island, the odds by her phase, one keyed draw). Here the reach on the room's own poses:
     * a steered mosquito must be in contact at the press, and is then warned ("Fly off!") and must stay in contact through
     * `SWAT_DODGE_MS` (else both are told she flew off and the press is refused `not_here`), then goes as `pose`; a free one
     * goes as `home` from a room indoors on the town (a town mosquito keeps to the houses), else `disc`. A steered mosquito
     * another person steers is PvP: off with the room's `pvp` switch, as a strike. No stamina: a swat is a slap. A hit ends
     * no session here: the tick kills her at the act's step, and her session ends as a death.
     */
    private swat(s: Session, m: Extract<ClientAct, {act: "swat"}>): void {
        if (!s.check.swat || m.mosquitoId === s.animalId) return this.refuse(s, m.seq, "not_here");
        const p = s.motion.last;
        const contact = {x: round2(p.x), z: round2(p.z), y: round2(p.y), at: p.received};
        const mosquito = this.sessionFor(m.mosquitoId);
        if (mosquito) {
            if (!(this.o.pvp ?? s.check.pvp === true)) return this.refuse(s, m.seq, "not_now");
            if (!this.touching(s, mosquito, this.o.now())) return this.refuse(s, m.seq, "not_here");
            if (!this.takeAsk(s)) return this.refuse(s, m.seq, "not_now");
            this.holds.set(s.id, {seq: m.seq, prey: mosquito.id, since: this.o.now(), contact, swat: true});
            const hers = this.clientOf(mosquito);
            if (hers) this.sendText(hers, {t: "act", act: "threat", hunterIdx: s.idx, swat: true});
            return;
        }
        const home = this.island === "town" && !!this.o.terrain.indoors?.roomAt(p.x, p.z, p.y);
        this.swatAsk(s, m.seq, m.mosquitoId, contact, home ? "home" : "disc");
    }

    private swatAsk(s: Session, seq: number, mosquitoId: string, contact: SwatRequest["contact"], evidence: SwatRequest["evidence"], paid = false): void {
        this.ask(
            s,
            seq,
            (engineSeq) => this.o.engine.swat({...this.sessionEnvelope(s, engineSeq), mosquitoId, contact, evidence}),
            (answer) => {
                if (!answer.ok) return;
                const act = answer.act;
                const hers = this.sessionFor(act.mosquitoId);
                this.sendOutcome(s, seq, {t: "act", act: "outcome", actId: act.id, kind: "swat", result: act.result, hunterIdx: s.idx, preyId: act.mosquitoId, ...(hers ? {preyIdx: hers.idx} : {}), at: act.at});
            },
            paid
        );
    }

    private move(s: Session, m: Extract<ClientAct, {act: "move"}>): void {
        this.ask(
            s,
            m.seq,
            (engineSeq) => this.o.engine.move({...this.sessionEnvelope(s, engineSeq), move: m.move}),
            (answer) => {
                if (!answer.ok) return;
                const act = answer.act;
                this.sendOutcome(s, m.seq, {t: "act", act: "outcome", actId: act.id, kind: "move", result: "made", hunterIdx: s.idx, at: act.at});
            }
        );
    }

    /** A narration-only move: relayed to the sockets whose area holds the animal, never logged, no engine call (§10.2). */
    private narrate(s: Session, recipe: NarrateRecipe): void {
        const now = this.o.now();
        if (now - s.narrateAt < NARRATE_COOLDOWN_MS) return;
        s.narrateAt = now;
        this.toArea([s.idx], {t: "act", act: "narrate", idx: s.idx, recipe}, this.clientOf(s));
    }

    /**
     * A behaviour act (decision 550): one of the steered kind's own behaviours (`behavioursOf(slug)`, the list the page's
     * buttons come from; never a fixed list), narration that is also recorded for CULTURE. An id its kind does not have is
     * refused `not_now`, never relayed nor put. Relayed to the area like a narration-only move (sharing its one per 3 s),
     * and put through M2's `ark_live_behaviour_v1` (the actor, its kind and island come from the session's lock) with the
     * RELEASE engine-live last reported, within M2's own limits (one of each id a minute, `BEHAVIOUR_MOST` a minute in
     * all; more are dropped, as M2 drops them). Nothing answers the press, unless nothing can be recorded: no put (M2 not
     * applied), no RELEASE, M2 refusing it (`not_now`: this press only), or the call failing (then for a minute every
     * press is answered `not_now` without asking again).
     */
    private behaviour(s: Session, seq: number, behaviour: Behaviour): void {
        // (PC-FEEL, owner 12-04: Court's display, its kind's courtship (`behaviours.ts` courtDisplayOf), to every watcher
        // as it plays; shown only, never recorded: the courtship itself is the court act's.)
        // (CHALLENGE: its kind's contest display, the same, for a kind whose males contest.)
        if (behaviour === courtDisplayOf(s.slug).id || (s.check.contest && behaviour === contestDisplayOf(s.slug).id)) {
            const at = this.o.now();
            if (at - s.narrateAt >= NARRATE_COOLDOWN_MS) {
                s.narrateAt = at;
                this.toArea([s.idx], {t: "act", act: "behaviour", idx: s.idx, behaviour}, this.clientOf(s));
            }
            return;
        }
        if (!behavioursOf(s.slug).some((b) => b.id === behaviour)) return this.refuse(s, seq, "not_now");
        // (PLAY: where only its kind's young play, a grown one doesn't: the session check's life stage.)
        if (behaviour === PLAY_ID && playOfKind(s.slug)?.youngOnly && !s.check.young) return this.refuse(s, seq, "not_now");
        const now = this.o.now();
        if (now - s.narrateAt >= NARRATE_COOLDOWN_MS) {
            s.narrateAt = now;
            this.toArea([s.idx], {t: "act", act: "behaviour", idx: s.idx, behaviour}, this.clientOf(s));
        }
        const store = this.o.store;
        const release = this.o.release?.() ?? null;
        if (!store.behaviour || !release || now < this.behaviourDownUntil) return this.refuse(s, seq, "not_now");
        const last = s.behaviourAt[behaviour];
        if (last !== undefined && now - last < BEHAVIOUR_EVERY_MS) return;
        s.behaviourPuts = s.behaviourPuts.filter((at) => now - at < BEHAVIOUR_EVERY_MS);
        if (s.behaviourPuts.length >= BEHAVIOUR_MOST) return;
        s.behaviourAt[behaviour] = now;
        s.behaviourPuts.push(now);
        store.behaviour(s.id, behaviour, release).then(
            (r) => {
                if (r.ok || r.reason === "cooling_down") return;
                this.o.log?.(`behaviour put refused: ${r.reason.slice(0, 40)}`);
                this.refuse(s, seq, "not_now");
            },
            (error: Error) => {
                this.behaviourDownUntil = this.o.now() + BEHAVIOUR_RETRY_MS;
                this.o.log?.(`behaviour put: ${error.message.slice(0, 80)}`);
                this.refuse(s, seq, "not_now");
            }
        );
    }

    /**
     * The tick's `act_void` event reached the log (contract §6.3): the sockets whose area holds the act's animals are told,
     * so the scene says its line. The animals are the outcome's (remembered by act id), else the event's own ids.
     */
    relayVoid(actId: string, reason: VoidReason, animals: {hunter?: string | null; prey?: string | null} = {}): void {
        const known = this.actAnimals.get(actId);
        const ids = [known?.hunter ?? animals.hunter ?? null, known?.prey ?? animals.prey ?? null];
        this.toArea(ids.map((id) => (id ? this.sessionFor(id)?.idx : undefined)), {t: "act", act: "void", actId, reason});
    }

    // MARK: Tick

    /** One server tick (10 Hz): meters, limits, act timeouts, heartbeats, meters out, snapshots out. */
    tick(): void {
        const started = typeof performance !== "undefined" ? performance.now() : Date.now();
        const now = this.o.now();
        if (this.o.forestry) syncForest((this.forest ??= new ForestSurfaces(this.o.terrain)), this.o.forestry(now));
        const dt = 0.1;
        for (const s of Array.from(this.sessions.values())) {
            if (s.auto && this.stepAuto(s, now)) continue;
            // (A gathering's session has no lock and no person's quota: the room's own bound ends it, `gathering-live.ts`.)
            if (s.auto?.gather) continue;
            const p = s.motion.last;
            const cell = this.o.terrain.cell(p.x, p.z);
            const suit = suitability(s.a, s.home, cell);
            const still = now - p.received > 400 || p.speed < 0.05;
            const kind = still && p.mode !== "air" ? "idle" : drainKind(p.mode, p.clip, p.speed, s.a);
            s.meters = stepMeters(s.meters, {kind, s: suit.s, dt, nowS: now / 1000});
            this.noteRun(s, kind === "run" || kind === "sprint" || kind === "leap", now);
            const sig = signals(s.meters, now / 1000);
            // Limits. (Exposure no longer ends control: M1 has no end reason for it. The HUD shows IN_DANGER.)
            const left = timeLeft(s.startedAt, now, s.dayUsedAtStart, s.dayLimit, s.sessionLimit);
            // A limit ends here `LIMIT_MARGIN_S` before M1's own (counted from before the start call, so never after M1's):
            // M1's heartbeat writes no pose once it answers a limit, so only then does the closing beat keep the exact pose.
            if (left.sessionLeft <= LIMIT_MARGIN_S) {
                void this.release(s, "session_limit");
                continue;
            }
            if (left.dayLeft <= LIMIT_MARGIN_S) {
                void this.release(s, "daily_limit");
                continue;
            }
            if (s.clientId === null && s.disconnectedAt !== null && now - s.disconnectedAt > DISCONNECT_GRACE_S * 1000) {
                void this.release(s, "disconnect");
                continue;
            }
            // Its lock not known extended for `LOCK_TTL_S` (the store down, or no heartbeat answer listing it): the lock may
            // have expired in the database, so the animal is no longer this player's. Released `lost`, with no end call.
            if (now - s.lastBeatOkAt > LOCK_TTL_S * 1000) {
                this.o.log?.("heartbeat: a lock not extended for 30 s (released lost)");
                void this.release(s, "lost");
                continue;
            }
            // The give-up (`notAfter` plus the margin): the actor hears `not_now`, but the request stays in flight until it
            // settles, and an act it then reports is still shown (`ask`).
            if (s.inflight && !s.inflight.gaveUp && now > s.inflight.notAfter + ANSWER_MARGIN_MS) {
                s.inflight.gaveUp = true;
                this.refuse(s, s.inflight.seq, "not_now");
            }
            // Meters to the controller (2 Hz).
            const client = this.clientOf(s);
            if (client && now - s.lastMeterAt >= 1000 / METER_HZ) {
                s.lastMeterAt = now;
                let flags = 0;
                if (sig.exhausted) flags |= METER_FLAG.EXHAUSTED;
                if (sig.distressed || sig.distressedByPlace) flags |= METER_FLAG.DISTRESSED;
                if (sig.uncomfortable) flags |= METER_FLAG.UNCOMFORTABLE;
                if (sig.inDanger) flags |= METER_FLAG.IN_DANGER;
                if (sig.noRun) flags |= METER_FLAG.NO_RUN;
                if (s.check.hunter && this.o.arkDay && this.o.arkDay(now) >= s.check.hunter.dueFrom) flags |= METER_FLAG.HUNGRY;
                this.sendBinary(client, encodeMeter({stamina: s.meters.stamina, exposure: s.meters.exposure, habitat: suit.s, cause: suit.cause, flags, sessionLeft: left.sessionLeft, dayLeft: left.dayLeft}));
            }
        }
        this.stepHolds(now);
        this.stepNpc(now);
        this.stepOffers(now);
        if (this.o.autopilot) this.pollAutopilot(now);
        if (this.o.orders) this.pollOrders(now);
        if (this.o.gatherings) this.pollGatherings(now);
        if (!this.beating && now - this.lastHeartbeat >= HEARTBEAT_S * 1000) {
            this.lastHeartbeat = now;
            if (this.sessions.size) void this.heartbeatRound();
        }
        this.sendSnapshots(now);
        const ended = typeof performance !== "undefined" ? performance.now() : Date.now();
        this.counters.tickMs += ended - started;
        this.counters.ticks++;
    }

    /**
     * One heartbeat round: every session's lock and last pose, in calls of at most `HEARTBEAT_BATCH` (M1 refuses more), one
     * call at a time, and one round at a time (the tick starts none while one is out; store-pg ends a call with no answer
     * in 10 s). A failed call is logged, and its sessions' locks are not known extended: past `LOCK_TTL_S` the tick
     * releases them `lost`.
     */
    private async heartbeatRound(): Promise<void> {
        this.beating = true;
        try {
            const ids = Array.from(this.sessions.keys());
            for (let i = 0; i < ids.length; i += HEARTBEAT_BATCH) {
                const beats: Beat[] = [];
                for (const id of ids.slice(i, i + HEARTBEAT_BATCH)) {
                    const s = this.sessions.get(id);
                    if (s && !s.auto?.gather) beats.push(this.beatOf(s));
                }
                if (!beats.length) continue;
                const sentAt = this.o.now();
                try {
                    this.afterHeartbeat(await this.o.store.heartbeat(beats), sentAt);
                } catch (error) {
                    this.o.log?.(`heartbeat failed: ${(error as Error).message}`);
                }
            }
        } finally {
            this.beating = false;
        }
    }

    /**
     * The heartbeat's answer: the sessions that must end, and each live one's presence label (shown at once if it changed).
     * A session it lists as live had its lock extended no earlier than `sentAt`.
     */
    private afterHeartbeat(result: HeartbeatResult, sentAt: number): void {
        for (const g of result.gone ?? []) {
            const s = this.sessions.get(g.session);
            if (!s) continue;
            // (Animal Bond, bond-live step 4: the engine voided an autopilot's intent. It stops where it is and settles,
            // then is let go there: never a snap. CONTRACT amendment bond-live: the heartbeat names it `intent_void`.)
            if (s.auto && g.reason === "intent_void") {
                // (Orders: the engine voided its order (the heartbeat names it the same way): it stops and looks round.)
                if (s.auto.order) s.auto.order.run = voidOrder(s.auto.order.run);
                else if (s.auto.plan) s.auto.plan = voidPlan(s.auto.plan);
                continue;
            }
            const reason: ReleaseReason = g.reason === "ended" ? "lost" : isEndReason(g.reason) ? g.reason : "off";
            void this.release(s, reason);
        }
        for (const l of result.live ?? []) {
            const s = this.sessions.get(l.session);
            if (!s) continue;
            s.lastBeatOkAt = Math.max(s.lastBeatOkAt, sentAt);
            // (An autopilot session's label is the anonymous one, whatever the store says: never its owner's name.)
            if (s.auto) continue;
            if (s.label === l.label && s.named === l.named) continue;
            s.label = l.label;
            s.named = l.named;
            this.toArea([s.idx], {t: "presence", idx: s.idx, label: s.label, named: s.named});
        }
    }

    /** The clip watchers see: a strike or plunge only just after an outcome for that animal's act. */
    private shownClip(s: Session, clip: Clip, now: number, lying: boolean, mode: Mode): Clip {
        // (PC-FEEL: worn out in the water, resting where it floats, never lying down: `restClip`.)
        if (lying) return restClip(mode);
        if (ACT_CLIPS.has(clip) && now > s.strikeClipUntil) return s.plainClip;
        return clip;
    }

    /**
     * Snapshots to each socket at its rate: the controlled animals in its area of interest (`aoi.ts`: its own first, then
     * nearest inside its view, at most its tier's cap), each told `joined` before its first pose and `left` after its last.
     */
    private sendSnapshots(now: number): void {
        const pass = this.pass();
        const entities = new Map<number, SnapshotEntity>();
        const entityOf = (s: Session): SnapshotEntity => {
            let e = entities.get(s.idx);
            if (!e) {
                const p = s.motion.last;
                const sig = signals(s.meters, now / 1000);
                let flags = 0;
                if (sig.exhausted) flags |= ENTITY_FLAG.EXHAUSTED;
                if (sig.distressed || sig.distressedByPlace) flags |= ENTITY_FLAG.DISTRESSED;
                if (sig.held || s.motion.heldUntil > now) flags |= ENTITY_FLAG.HELD;
                // (Resume14 item 5c: in a moment it took, the watchers see the same stance and mark: `moments.ts`.)
                const moment = s.motion.moment && now < s.motion.moment.until ? momentBits(s.motion.moment.kind) : null;
                if (moment?.dung) flags |= ENTITY_FLAG.MOMENT_DUNG;
                if (moment?.urine) flags |= ENTITY_FLAG.MOMENT_URINE;
                e = {idx: s.idx, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, roll: p.roll, mode: p.mode, clip: this.shownClip(s, p.clip, now, sig.lying, p.mode), phase: 0, speed: p.speed, flags};
                entities.set(s.idx, e);
            }
            return e;
        };
        for (const client of Array.from(this.clients.values())) {
            if (!client.hello) continue;
            const own = client.sessionId ? this.sessions.get(client.sessionId) ?? null : null;
            const mine = own && own.clientId === client.id ? own : null;
            if (now - client.lastSnapAt < 1000 / this.rateOf(client, Boolean(mine)) - 5) continue;
            client.lastSnapAt = now;
            // (The area is chosen again at most every `AREA_EVERY_MS`, a sort over every controlled animal; between, the
            // poses of the animals it holds go out at the socket's full rate. A release drops its idx from every area.)
            const chosen = !client.chosen || now - client.areaAt >= AREA_EVERY_MS - 5 ? this.refreshArea(client, pass) : client.chosen.filter((idx) => this.area.knows(client.id, idx));
            if (!chosen.length) continue;
            const list: SnapshotEntity[] = [];
            for (const idx of chosen) {
                const s = pass.byIdx.get(idx);
                if (!s) continue;
                const e = entityOf(s);
                list.push(s === mine ? {...e, flags: e.flags | ENTITY_FLAG.YOURS} : e);
            }
            this.counters.snapshots++;
            this.sendBinary(client, encodeSnapshot({tick: now - this.o.epochBase, ack: mine ? mine.motion.last.seq : 0, flags: client.pitch ? SNAPSHOT_FLAG.PITCH : 0, entities: list}, this.unit));
        }
    }

    /** Release everything (a shutdown), then close every socket 1001. */
    async shutdown(): Promise<void> {
        // The closing beats in batches first (one call per 200, not one per session), then the ends.
        const all = Array.from(this.sessions.values());
        for (let i = 0; i < all.length; i += HEARTBEAT_BATCH) {
            try {
                await this.o.store.heartbeat(all.slice(i, i + HEARTBEAT_BATCH).map((s) => this.beatOf(s)));
            } catch (error) {
                this.o.log?.(`closing beats failed: ${(error as Error).message}`);
            }
        }
        await Promise.all(all.map((s) => this.release(s, "shutdown", true)));
        for (const c of Array.from(this.clients.values())) c.link.close(CLOSE.SHUTDOWN, "shutdown");
        this.clients.clear();
    }
}

const END_REASONS: ReadonlySet<string> = new Set<EndReason>([
    "player", "session_limit", "daily_limit", "silence", "disconnect", "cover", "sign_out", "died", "lying_up", "left",
    "moved", "carried", "dormant", "island", "caught", "rejections", "slow", "replaced", "shutdown", "off"
]);

function isEndReason(value: string): value is EndReason {
    return END_REASONS.has(value);
}

/**
 * What a page's release is recorded as (`{t: "release", reason}`; decision 540, contract §6.2): its own reason, `player`
 * when it gives none, and `disconnect` for `lost`. Only the database ends a session `lost` (a lock past its expiry; M1's
 * end call refuses that reason), and a page that gives up a session it cannot keep has gone away, as a dropped socket has.
 */
export function pageReleaseReason(reason: PageReleaseReason | undefined): EndReason {
    if (reason === "cover" || reason === "sign_out") return reason;
    if (reason === "lost") return "disconnect";
    return "player";
}

const DENIED_REASONS: ReadonlySet<string> = new Set<string>(CONTROL_DENIED_REASONS);

/** A reason the wire carries in `control-denied` (protocol.ts `CONTROL_DENIED_REASONS`). */
function isDeniedReason(value: unknown): value is ControlDeniedReason {
    return typeof value === "string" && DENIED_REASONS.has(value);
}
