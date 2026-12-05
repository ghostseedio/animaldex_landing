/**
 * What ark-control asks engine-live (docs/ark/live-intents.md §3): the room's only way to an engine decision.
 *
 * The room calls an `EngineClient`; the HTTP one (HMAC v1, `ark-control/engine-client.ts`, lane PC-LIVE-SERVER) adds
 * the envelope's `v` and `voyage`, signs, and turns every non-200 or transport failure into `{ok: false, code: "not_now"}`.
 * `noEngine` is the stub: every check and act is refused `not_now`, so a room without engine-live can't start control.
 *
 * **Every call settles** (resolves or rejects): the HTTP client aborts at its own timeout. The room counts an act's
 * request in flight until it settles, so no second request for that session overlaps it (live-intents §3.1).
 *
 * **The act deadline.** Every act request (hunt, bond, move) carries `notAfter`, epoch ms. engine-live starts no put at
 * or after it and answers `not_now` instead (lane PC-ENGINE-LIVE), so nothing is put once ark-control has given up on
 * the request. An act put before it is the tick's to apply, so the room shows its answer even when it arrives after
 * the room's own give-up (`ACT_TIMEOUT_MS` in room.ts: `notAfter` plus a margin).
 *
 * Pure types and a stub: no Node, no DOM.
 */

import type {IslandId} from "@/ark-control/islands";
import type {ChallengeResult, ContestSystemName, EngineMove, HuntResult, RefusalCode, StrikeTarget} from "@/ark-control/protocol";
import type {ArkArea, ArkZone} from "@/ark-scene/types";

/** The common envelope (live-intents §3.1) less `v` and `voyage`, which the HTTP client adds. */
export type EngineEnvelope = {requestId: string; userId: string; animalId: string; island: IslandId};
/**
 * Every endpoint but the session check needs the live session, and carries the act deadline `notAfter` (epoch ms on
 * the web VM's clock; both VMs keep Google's NTP, far inside the room's margin). The session check writes nothing, so it
 * has none.
 */
export type SessionEnvelope = EngineEnvelope & {sessionId: string; seq: number; notAfter: number};

export type EngineRefusal = {ok: false; code: RefusalCode};

/** `/v1/session-check` (§3.3), asked before `ark_live_start_v1`. */
export type SessionCheckRequest = EngineEnvelope & {minutes: number};
/**
 * The animal's own facts, from the last committed world and with no user data (decision 548, ruling 1): what
 * ark-control's own checks run on BEFORE M1's start (rule book §6.3), so a refused start opens no session.
 * - `move`: the mover class (the shared atlas sheet's), passed to `ark_live_start_v1` as `p_move` (decision 546).
 * - `slug`, `zone`, `area`, `enclosure`: `controllable` and the start pose's check (`sessile`, `start_pose`).
 * - `kind`: the engine's own kind of the animal (`kindOf`), optional. A controlled prey's PvP lock-on needs it (the hunter's
 *   `preyKinds` must hold it); without it no lock-on is made.
 */
export type CheckFacts = {move: string; slug: string; zone: ArkZone; area: ArkArea | null; enclosure: string | null; kind?: string | null};
export type SessionCheck = CheckFacts & {
    ok: true;
    /** The Ark day the check covers (now plus `minutes`). */
    until: number;
    hunter: {preyKinds: string[]; dueFrom: number; townKind: string | null; /** ARK-FOOD: its kind's prey detection range (m); absent on the town pool path or from an older engine-live. */ searchM?: number; /** ARK-FOOD egg raids: the kinds whose eggs it may raid; absent: none. */ eggKinds?: string[]} | null;
    court: boolean;
    moves: EngineMove[];
    /** PC-FEEL item 4: the `player_pvp` switch as engine-live reads it (voyage_config): a hunter may lock on to a controlled prey. Absent: off. */
    pvp?: boolean;
    /** PLAY (ARK-FOOD 12-04): not grown yet, by the engine's `isAdult` (its birth and its kind's maturity). Absent: grown, or an older engine-live. */
    young?: true;
    /** CHALLENGE (ARK-FOOD, app DECISIONS 614): its kind's mating system where males contest for females, with player_mating on. Absent: none. */
    contest?: ContestSystemName;
    /** SENSES (owner 12-04; app DECISIONS 601-603): voyage_config wind_scent, scent_trails, long_calls as engine-live reads them. Absent: all off. */
    senses?: {wind?: boolean; trails?: boolean; calls?: boolean};
    /** BITE (app DECISIONS 639): its kind takes blood (Culicidae) with blood_meals and player_hunting on: a `female` bites, a `male` is told only females bite. Absent: neither. */
    bite?: "female" | "male";
    /** BITE: a female's host kinds (her kind's hosts and people), at most `MAX_HOST_KINDS`. Absent: none. */
    hosts?: string[];
    /** SWAT (app DECISIONS 641): a steered person with swatting, blood_meals and player_hunting on gets Swat. Absent: no Swat. */
    swat?: true;
    /** SWAT: the mosquito kinds on its island (at most `MAX_HOST_KINDS`): Swat glows near one. */
    swatKinds?: string[];
    /** D8 STAGE 2 (app DECISIONS 647): npc_threats and hunt_styles on and it is on the wild island: the room asks `/v1/threat`. Absent: off. */
    npcThreats?: true;
};

/** `/v1/hunt` (§3.4): a strike. `contact` is the hunter's validated pose at the press (island metres; `at` epoch ms). */
/**
 * PC-FEEL item 4 (ARK-FOOD's escape rule, coordinator 70): a controlled prey's chase, from the room's OWN poses (never the
 * client's word), sent with `pose` evidence. `startLead` (m): hunter to prey when the hunter's run began (or at contact,
 * with no run); speeds (m/s) at contact; `preyStamina` 0..1 (meters.ts). Absent: the odds as before.
 */
export type HuntChase = {startLead: number; hunterSpeed: number; preySpeed: number; preyStamina: number};
/** `stamina`: the hunter's own meters.ts stamina at the strike (0..1). */
export type HuntRequest = SessionEnvelope & {target: StrikeTarget; contact: {x: number; z: number; y: number; at: number}; evidence: "disc" | "pose" | "pen"; stamina?: number; chase?: HuntChase};
/** `ate: false`: a sated hunter's kill (owner 2026-12-04, ARK-FOOD): caught, not eaten, the carcass left. Absent: it ate (a replay leaves it out). */
export type HuntAct = {id: string; step: number; at: number; t: number; result: HuntResult; preyId: string | null; ate?: boolean};

/** `/v1/bond` (§3.5): `check` before an offer, `record` after consent (or at once for an offline partner). */
export type BondRequest = SessionEnvelope & {mode: "check" | "record"; partnerId: string; consent?: {partnerSessionId: string; acceptedAt: number}};
export type BondAnswer = {ok: true; offer: {partnerId: string; decidesAt: number}} | {ok: true; act: {id: string; kind: "bond"; decidesAt: number}} | EngineRefusal;

/** `/v1/move` (§3.6): an engine move. Narration-only moves never reach engine-live. */
export type MoveRequest = SessionEnvelope & {move: EngineMove};
export type MoveAct = {id: string; kind: "move"; move: EngineMove; step: number; at: number};

/** `/v1/challenge` (app DECISIONS 614): decided whole by engine-live (the wild contest rule) and put applied. */
export type ChallengeRequest = SessionEnvelope & {rivalId: string; femaleId: string};
export type ChallengeAct = {id: string; kind: "challenge"; result: ChallengeResult; rivalId: string; femaleId: string; step: number; at: number};

/**
 * `/v1/bite` (app DECISIONS 639): a steered female mosquito's bite, decided whole by engine-live and put applied (it also
 * writes the 'blood_meal' event every viewer's scene plays). `evidence` is the room's: `pose` a steered host in reach on
 * the room's own poses, `home` her pose indoors on the town (a house-kept host), else `disc` (engine-live's own discs).
 */
export type BiteRequest = SessionEnvelope & {hostId: string; contact: {x: number; z: number; y: number; at: number}; evidence: "disc" | "pose" | "home"};
export type BiteAct = {id: string; kind: "bite"; hostId: string; step: number; at: number};

/**
 * `/v1/swat` (app DECISIONS 641): a steered person's swat at a mosquito, decided whole by engine-live (the odds and one keyed
 * draw): `missed`, or `swatted` (the tick kills her at the act's step, a real death every viewer's log says). `evidence`
 * is the room's, as a bite's: `pose` a steered mosquito held in contact through her dodge window, `home` the person
 * indoors on the town, else `disc`.
 */
export type SwatRequest = SessionEnvelope & {mosquitoId: string; contact: {x: number; z: number; y: number; at: number}; evidence: "disc" | "pose" | "home"};
export type SwatAct = {id: string; kind: "swat"; mosquitoId: string; result: "swatted" | "missed"; step: number; at: number};

/**
 * D8 STAGE 2 (app DECISIONS 647): `/v1/threat`, the room's quiet ask once an Ark step whether a free-living predator meets
 * the steered animal where it is (`pose`); nothing is put. `/v1/npc-strike`: its chase reached contact, the predator
 * strikes (a hunt act, the predator its actor, the session's animal the prey).
 */
export type ThreatRequest = SessionEnvelope & {pose: {x: number; z: number}};
export type NpcThreatAnswer = {hunterId: string; slug: string | null; style: string | null; step: number; from: {x: number; z: number}; lead: number; giveUp: number; reach: {x: number; z: number; r: number}};
export type NpcStrikeRequest = SessionEnvelope & {pose: {x: number; z: number}; hunterId: string; threatStep: number; chase: HuntChase};
export type NpcStrikeAct = HuntAct & {hunterId: string};

export interface EngineClient {
    sessionCheck(request: SessionCheckRequest): Promise<SessionCheck | EngineRefusal>;
    hunt(request: HuntRequest): Promise<{ok: true; act: HuntAct} | EngineRefusal>;
    bond(request: BondRequest): Promise<BondAnswer>;
    move(request: MoveRequest): Promise<{ok: true; act: MoveAct} | EngineRefusal>;
    challenge(request: ChallengeRequest): Promise<{ok: true; act: ChallengeAct} | EngineRefusal>;
    bite(request: BiteRequest): Promise<{ok: true; act: BiteAct} | EngineRefusal>;
    swat(request: SwatRequest): Promise<{ok: true; act: SwatAct} | EngineRefusal>;
    threat(request: ThreatRequest): Promise<{ok: true; threat: NpcThreatAnswer | null} | EngineRefusal>;
    npcStrike(request: NpcStrikeRequest): Promise<{ok: true; act: NpcStrikeAct} | EngineRefusal>;
}

const NOT_NOW: EngineRefusal = {ok: false, code: "not_now"};

/** The stub: engine-live unreachable or not configured. Nothing starts and no act lands. */
export const noEngine: EngineClient = {
    sessionCheck: async () => NOT_NOW,
    hunt: async () => NOT_NOW,
    bond: async () => NOT_NOW,
    move: async () => NOT_NOW,
    challenge: async () => NOT_NOW,
    bite: async () => NOT_NOW,
    swat: async () => NOT_NOW,
    threat: async () => NOT_NOW,
    npcStrike: async () => NOT_NOW
};
