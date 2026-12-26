/**
 * Orders (open-ended animal commands from chat; ~/AnimalDex-work/animal-commands/DESIGN.md §7, lane orders-scene): how an
 * animal ACTS OUT the Will engine's decision on the Ark, for every viewer. The chat judges the order (pure code, no model)
 * and stores it (`voyage_animal_orders`, its `plan`); ark-control claims it (`ark_live_order_claim_v1`) and runs it as an
 * autopilot session (the same room session as bond-live's intents: no socket, the page's own mover, the same
 * `validatePose`, the same quota, the anonymous "Voyager" label, a human's ticket always takes over).
 *
 * - **The script** (`orderScript`): the plan (lane will's `Plan`: goto | routine | stay | alarm | turn_back | own_way |
 *   display | none) turned into a short list of steps, each a stick the planner holds:
 *   - `walk` to a goal (the intents' goals: water, den, cover, high ground, open ground, its group), only where its kind gets
 *     there in time at its own pace; `me` has no goal the room knows (its owner's view is never sent to it): it comes a few
 *     steps and looks at whoever watches (`comeSteps`); the town's edge: none;
 *   - `fly` takes off, flies round once and lands again (`flySteps`), or over to a place too far for its feet (`flyTo`);
 *     `swim` goes in from the shore, out and back (`swimSteps`); `climb` up a trunk, a look, and down again (`climbSteps`);
 *   - `spin` turns on the spot no quicker than its legs step it round (`SPIN_STEP_RATE`: a dog a turn in ~1.8 s, a zebra
 *     in ~2.7 s; without legs its kind's full turn rate), counted from the server's accepted poses;
 *   - `jump` its kind's standing jump (`jump.ts`), counted by its landings;
 *   - `hold` stands where it is while every viewer plays the beat's clips (`orderClipsAt`), for a catalog act its steps
 *     (`behaviours.ts`), counted reps;
 *   - `turn` turns in place by an angle (a refusal's turn-away, a bored look-away, an alarm's look toward it);
 *   - `wobble` a dizzy stagger: it overruns its spin, then lurches either side (a misstep each), then stands;
 *   - `amble` a few slow steps on the way it faces (bored: it wanders off to do its own thing);
 *   - `back` walks back to where the order began (lost nerve).
 *   A counted routine stops at `give_up_at` EXACTLY (the will's number) with its give-up beat: dizzy (a stagger, a
 *   stumble or a sit, shaking it off), yawn (tired: a slump, a yawn, then dozing), bored (a look away, a wander off).
 * - **What viewers draw on top** (`orderLeanAt`, lane orders-polish): from the beat and its age alone, the body's lean
 *   (roll, pitch; nose down is +pitch), a drawn sway (in body lengths), and the head's look (`head`: yaw/pitch
 *   relative to the body, +pitch up; `camera` = toward the viewer's own camera, the one per-viewer part: a refusal looks
 *   at whoever watches). Every viewer's body pose is the same at the same shared moment.
 * - **The beats on the wire** (`OrderWire`, on the session's `joined` and `presence` frames): the order's id, kind, act,
 *   the step's beat, when it began (the room's clock, epoch ms) and its length and reps. Every viewer draws the beat's
 *   clips from these alone (`orderClipsAt`, `orderLeanAt`), so every viewer draws the same thing at the same moment;
 *   scene-only beats (the herd's bunch, a refusal's look) are keyed on the order id and that shared clock.
 *
 * **Deterministic:** the script is a pure function of the plan, the terrain, the start, the home and the order id (its
 * seeded choices: which way it turns, where a wander goes); the stepper a pure function of the script, the poses and the
 * tick count. No clock, no Math.random. Pure.
 */

import {AUTO_DT, ringSearch, standable, autopilotGoal, nestTarget, type AutoPlan, type GoalContext} from "@/ark-control/autopilot";
import {behavioursOf, contestDisplayOf, courtDisplayOf, PLAY_ID, type KindBehaviour} from "@/ark-control/behaviours";
import {jumpOf} from "@/ark-control/jump";
import {NO_INPUT, startMover, stepMover, type ControlInput} from "@/ark-control/movement";
import type {IslandId} from "@/ark-control/islands";
import {canSwitch, cellAllows, fishWater, flightFloorY, restingY, waterModeFor} from "@/ark-control/rules";
import {clearLine, footing, look, looked, remembered, swimY, walkInput, wayTo, type Spot, type Way} from "@/ark-control/order-way";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {CELL, type TerrainCell} from "@/ark-control/terrain";
import {newMotion, validatePose} from "@/ark-control/validate";
import {intelProfile} from "@/ark-scene/intelligence-profile";

// MARK: The will's plan (lane will, `_shared/ark-will/types.ts` Plan), as the claim hands it over

import {stepsRound, type Abilities} from "@/ark-control/species";
import {ORDER_ACT, ORDER_PLAN_KINDS, ORDER_STEP_BEATS, type OrderPlanKind, type OrderStepBeat, type OrderWire} from "@/ark-control/order-wire";
export {ORDER_ACT, ORDER_ID, ORDER_PLAN_KINDS, ORDER_STEP_BEATS, readOrderWire, type OrderPlanKind, type OrderStepBeat, type OrderWire} from "@/ark-control/order-wire";

export const ORDER_PLAN_BEATS = ["dizzy", "yawn", "bored", "look_at_owner", "alarm_call", "turn_back", "threat_display"] as const;
export type OrderPlanBeat = (typeof ORDER_PLAN_BEATS)[number];
export const ORDER_PLACES = ["water", "den", "shade", "cover", "high_ground", "open_ground", "group", "me", "town_edge", "home"] as const;
export type OrderPlace = (typeof ORDER_PLACES)[number];
export const ORDER_DECISIONS = ["accept", "partial", "own_way", "refuse", "cannot"] as const;
export type OrderDecision = (typeof ORDER_DECISIONS)[number];

export type OrderPlan = {
    kind: OrderPlanKind;
    /** The act it does (own_way: the act it chose instead): a builtin id or its kind's catalog id. */
    act: string;
    asked: number;
    count: number;
    give_up_at: number | null;
    beat?: OrderPlanBeat;
    place?: OrderPlace;
    zone?: string;
    target?: string;
    /**
     * (lane SERVER-MENTIONS, @mention orders) The one animal it acts toward (a mention; the will's `Plan.target_animal_id`). With the
     * room's `toward` (where that animal is) a goto walks up to it, a flight runs from it; absent, the plan is acted as before.
     */
    target_animal_id?: string;
    /**
     * (lane ORDER-DISTANCE, app voyage_config `order_reach`) The walk to that animal first (m), when the server measured it and judged it
     * within the animal's reach: the scene gives the walk the time to get there (`aimedWalk`). Absent: walks as before.
     */
    travel_m?: number;
    display?: "threaten" | "mock_charge" | "mob";
    turn_back?: boolean;
    engine: boolean;
};

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
const int = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null);

/** The will's `Plan` from the claim's JSON, or null when it is not one (nothing is acted on a malformed plan). */
export function readOrderPlan(raw: unknown): OrderPlan | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    if (!oneOf(ORDER_PLAN_KINDS, r.kind) || typeof r.act !== "string" || !ORDER_ACT.test(r.act)) return null;
    const asked = int(r.asked, 1, 50) ?? 1;
    const count = int(r.count, 0, 50) ?? 0;
    const giveUp = r.give_up_at === null || r.give_up_at === undefined ? null : int(r.give_up_at, 0, 50);
    const plan: OrderPlan = {kind: r.kind, act: r.act, asked, count, give_up_at: giveUp, engine: r.engine === true};
    if (oneOf(ORDER_PLAN_BEATS, r.beat)) plan.beat = r.beat;
    if (oneOf(ORDER_PLACES, r.place)) plan.place = r.place;
    if (typeof r.zone === "string" && /^[a-z_]{1,24}$/.test(r.zone)) plan.zone = r.zone;
    if (typeof r.target === "string" && /^[A-Za-z0-9][A-Za-z0-9 _'.-]{0,59}$/.test(r.target)) plan.target = r.target;
    if (typeof r.target_animal_id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.target_animal_id)) plan.target_animal_id = r.target_animal_id.toLowerCase();
    if (plan.target_animal_id && typeof r.travel_m === "number" && Number.isFinite(r.travel_m) && r.travel_m > 0 && r.travel_m <= 5000) plan.travel_m = Math.round(r.travel_m);
    if (r.display === "threaten" || r.display === "mock_charge" || r.display === "mob") plan.display = r.display;
    if (r.turn_back === true) plan.turn_back = true;
    return plan;
}

/**
 * One claimed order (`ark_live_order_claim_v1`, the orders-scene amendment for orders-db): its row id, who and which
 * animal (the user id stays in ark-control, as tickets already do: never on the wire), the ticket's nonce, and what to
 * act. `decision` refuse / cannot rows come too (born settled), for their short refusal beat.
 */
/**
 * `kept` / `reportUnshown` / `askedMs` / `origin` / `container`: only while `ark_kept_orders` lets this person in (the claim
 * adds no key otherwise). `kept`: a house, farm or zoo animal's order is acted; `reportUnshown`: an order the room cannot
 * show is said so (`ark_live_order_unshown_v1`); `askedMs`: when it was asked (epoch ms), for the timing log.
 */
export type OrderClaim = {kept?: true; reportUnshown?: true; askedMs?: number; origin?: string; container?: string; orderId: string; userId: string; animalId: string; island: IslandId; nonce: string; slot: number | null; slotRank: number | null; speciesProfileId: string | null; decision: OrderDecision; layer: "engine" | "scene"; plan: OrderPlan; target?: OrderClaimTarget; hunter?: OrderClaimHunter};

/**
 * (lane SERVER-MENTIONS; app migration 20270226130000) The animal a plan is aimed at, as the claim carries it while it is present on the
 * claim's island: its id and where its home is (slot, rank, zone, kind), for the room to find it. No user id.
 */
export type OrderClaimTarget = {animalId: string; speciesProfileId: string | null; slot: number | null; slotRank: number | null; zone: string | null; slug: string | null};

/**
 * (Owner 2026-12-26, app migration 20270298993000) Who hunts it: an order given in an open danger (flee, run, hide, fight, climb, dive...)
 * carries the hunter the engine's own peril names: what it is, where it comes from and how far that is, as the engine measured it.
 * Absent: no danger, and the order is acted and filmed exactly as before. It never decides anything: only what is seen.
 */
export type OrderClaimHunter = OrderClaimTarget & {d: number | null; x: number | null; z: number | null};

// MARK: The builtin acts (mirrors lane will's `vocab.ts` ACTS plan column; catalog ids are `stay`)

/** How a builtin act is carried out when it is the animal's own choice (own_way) or a goto without a place. */
const BUILTIN: Readonly<Record<string, {kind: OrderPlanKind; place?: OrderPlace; gait?: "walk" | "run" | "stalk"}>> = {
    go_to: {kind: "goto"}, go_to_biome: {kind: "goto", place: "home"}, follow_group: {kind: "goto", place: "group"}, stay: {kind: "stay"},
    come: {kind: "goto", place: "me"}, explore: {kind: "goto"}, wander_off: {kind: "goto"},
    run: {kind: "goto", gait: "run"}, climb: {kind: "goto", place: "high_ground"}, swim: {kind: "goto", place: "water"}, fly: {kind: "goto"},
    dig: {kind: "stay"}, dive: {kind: "goto", place: "water"},
    rest: {kind: "stay"}, sleep: {kind: "stay"}, hide: {kind: "goto", place: "cover"}, flee: {kind: "goto", place: "cover", gait: "run"},
    eat: {kind: "stay"}, drink: {kind: "goto", place: "water"}, groom: {kind: "stay"}, call: {kind: "routine"}, look_out: {kind: "stay"},
    warn_group: {kind: "alarm"}, join_group: {kind: "goto", place: "group"}, stay_apart: {kind: "stay"}, welcome: {kind: "stay"},
    seek_mate: {kind: "goto"}, not_now_mate: {kind: "stay"}, play: {kind: "stay"},
    spin: {kind: "routine"}, jump: {kind: "routine"}, roll: {kind: "routine"}, circle: {kind: "routine"},
    fight: {kind: "display"}, approach: {kind: "goto"}, befriend: {kind: "goto"}, follow: {kind: "goto"}, hunt: {kind: "goto", gait: "stalk"}, court: {kind: "display"}, challenge: {kind: "display"},
    build_nest: {kind: "stay"}, go_to_water: {kind: "goto", place: "water"}
};

/**
 * The clips a builtin act plays where it stands (the rig plays the first it has of each step; none: its idle), each
 * step's length (s). From the scene's own block states (`behaviour-blocks.ts`): never a clip no rig names.
 */
const BUILTIN_CLIPS: Readonly<Record<string, ReadonlyArray<{clips: readonly string[]; seconds: number}>>> = {
    rest: [{clips: ["lie_down", "lie", "rest"], seconds: 1.5}, {clips: ["rest", "lie"], seconds: 4.5}],
    sleep: [{clips: ["lie_down", "lie", "rest"], seconds: 1.5}, {clips: ["sleep", "rest", "lie"], seconds: 6.5}],
    groom: [{clips: ["groom", "scratch"], seconds: 4}],
    eat: [{clips: ["eat", "graze", "peck"], seconds: 5}],
    drink: [{clips: ["drink", "eat"], seconds: 3.5}],
    look_out: [{clips: ["scan", "alert", "look"], seconds: 5}],
    dig: [{clips: ["dig"], seconds: 3}],
    call: [{clips: ["call", "alarm", "display"], seconds: 2.2}],
    roll: [{clips: ["roll", "dust_bathe", "lie"], seconds: 2.6}],
    jump: [{clips: ["leap", "hop"], seconds: 1.2}],
    stay: [{clips: ["idle"], seconds: 4}],
    stay_apart: [{clips: ["scan", "idle"], seconds: 4}],
    welcome: [{clips: ["call", "idle"], seconds: 3}],
    not_now_mate: [{clips: ["display", "threat"], seconds: 3}],
    build_nest: [{clips: ["dig", "place", "pick_up"], seconds: 5}],
    hide: [{clips: ["crouch", "freeze", "rest"], seconds: 3}],
    hunt: [{clips: ["crouch", "scan"], seconds: 2.5}]
};

/**
 * How long a builtin act takes to begin (s), once however often it is done: it has to lie down before it rolls. (26 Dec 2026: of a
 * roll's 2 s the lying down took 1.2 and one roll takes 2.5, so no animal was ever seen to roll over.)
 */
const BUILTIN_LEAD: Readonly<Record<string, number | undefined>> = {roll: 1.4};

/** The gait a builtin act goes at (absent: a walk). */
export const BUILTIN_GAITS: Readonly<Record<string, "walk" | "run" | "stalk" | undefined>> = Object.fromEntries(Object.entries(BUILTIN).map(([act, b]) => [act, b.gait]));

/** The builtin acts' ids (`scripts/ark-order-seen.mts`). */
export const BUILTIN_ACTS: readonly string[] = Object.keys(BUILTIN_CLIPS);

/** Its kind's catalog act by id (signature, play, defence; courtship and contest displays), or null. */
export function catalogAct(slug: string, id: string): KindBehaviour | null {
    const court = courtDisplayOf(slug);
    if (court.id === id) return court;
    const contest = contestDisplayOf(slug);
    if (contest.id === id) return contest;
    return behavioursOf(slug).find((b) => b.id === id) ?? null;
}

/** An act's steps where it stands: its kind's own (catalog) first, then the builtin table; null: none known. `lead`: what it takes to begin. */
export function actSteps(slug: string, act: string): {steps: ReadonlyArray<{clips: readonly string[]; seconds: number}>; seconds: number; lead: number} | null {
    const own = catalogAct(slug, act) ?? (act === "play" ? catalogAct(slug, PLAY_ID) : null);
    if (own) return {steps: own.steps, seconds: own.seconds, lead: 0};
    const steps = BUILTIN_CLIPS[act];
    return steps ? {steps, seconds: steps.reduce((sum, s) => sum + s.seconds, 0), lead: BUILTIN_LEAD[act] ?? 0} : null;
}

/** Its threat display: its defence move where its data has one, else its kind's contest display (today's clips). */
export function threatSteps(slug: string): {steps: ReadonlyArray<{clips: readonly string[]; seconds: number}>; seconds: number} {
    const defence = behavioursOf(slug).find((b) => b.source === "defence");
    if (defence) return {steps: defence.steps, seconds: defence.seconds};
    const contest = contestDisplayOf(slug);
    const first = contest.steps[0];
    // (A contest's display hold, never its clash: a threat, not a fight.)
    return first ? {steps: [{clips: [...first.clips, "display"], seconds: Math.max(first.seconds, 3)}], seconds: Math.max(first.seconds, 3)} : {steps: [{clips: ["display", "threat"], seconds: 3}], seconds: 3};
}

// MARK: The steps

export type OrderStep =
    | {
          do: "walk";
          to: {x: number; z: number; r: number};
          gait: "walk" | "run" | "stalk";
          most: number;
          beat: OrderStepBeat;
          /** Sent to a place: not getting there ends the order, never told as done. */
          must?: true;
          /** Its kind's pace on it (m/s): how its progress is measured (`autopilot.ts` AutoPlan.pace). */
          pace?: number;
          /** The spots it goes by, round what stands between (`order-way.ts`); absent: straight there. */
          via?: readonly Spot[];
          /** A swimmer's burst, as long as it has one (`species.ts` swim): away from what hunts it. */
          dash?: true;
      }
    /**
     * Up, round once and down again at `to` (`up` m over where it took off; `pace` its cruise, m/s; `dir` which way round).
     * `over`: straight there instead of round. `stays`: nowhere to land (over the water): it ends in the air, back where it was.
     */
    | {do: "fly"; to: {x: number; z: number; r: number}; up: number; pace: number; dir: 1 | -1; most: number; beat: OrderStepBeat; over?: true; stays?: true; /** The way it takes off (yaw); absent: the way it faces. */ off?: number}
    /** Into the water from the shore at `by`, out to `off` and back (`under`: below the surface on its way out; `afloat`: it lives in it, `by` is in the water). */
    | {do: "swim"; by: {x: number; z: number}; off: {x: number; z: number}; under: boolean; most: number; beat: OrderStepBeat; afloat?: true}
    /** Up what it holds on to beside it (a trunk, its middle at `at`), `up` m high, a look from there, and down again. */
    | {do: "climb"; at: {x: number; z: number}; up: number; most: number; beat: OrderStepBeat}
    | {do: "spin"; turns: number; dir: 1 | -1; rate: number; amount: number; beat: "spin"; /** On the spot (a circle is not). */ pivot?: true}
    | {do: "jump"; reps: number; beat: "jump"}
    | {do: "hold"; s: number; reps: number; beat: OrderStepBeat; act?: string}
    | {do: "turn"; by: number; s: number; beat: OrderStepBeat}
    | {do: "wobble"; s: number; dir: 1 | -1; rate: number; beat: "dizzy"}
    | {do: "amble"; m: number; amount: number; most: number; beat: OrderStepBeat}
    | {do: "back"; most: number; beat: "walk_back"};

/** Seconds at most a counted routine runs in all (the session's own cap is `AUTOPILOT_MAX_S`). */
export const ORDER_ROUTINE_MOST_S = 120;
/** A spin's turn: never quicker than this (s) however small the animal, nor than its kind's full turn rate (the mover's own cap). */
export const SPIN_TURN_S = 1.0;
/**
 * A spin on legs goes no quicker than they step it round (the owner, 12-23: "use their legs, not glide-turn"): this over
 * the square root of its length (rad/s, m). Its feet then go round at a brisk walk whatever its size, by dynamic
 * similarity (Alexander & Jayes 1983: animals of any size move alike at the same v²/gh; a foot about 0.35 of its length
 * from its middle, a hip about 0.4 of its length up: a Froude number near 0.36, a walk's being under 0.5). A zebra turns in
 * ~2.7 s, an elephant in ~4.2; nothing on legs quicker than `SPIN_LEGS_TURN_S`, where a small one's steps are a blur (a cat's,
 * a hen's). Shaped from that, not measured on turning animals.
 */
export const SPIN_STEP_RATE = 3.4;
export const SPIN_LEGS_TURN_S = 1.8;
/** The stick a spin holds: just over the mover's "moving" bar, so it turns at its gait clip almost in place. */
export const SPIN_AMOUNT = 0.06;
/** A spin's own speed over the ground at least (m/s): its walk clip plays (the scene's "moving" bar is 0.05). */
export const SPIN_SPEED_M_S = 0.1;
/** A circle's stick: a slow walk round a small ring. */
export const CIRCLE_AMOUNT = 0.3;
/** A turn in place's stick (as `SPIN_AMOUNT`). */
const TURN_AMOUNT = 0.055;
/**
 * Dizzy (lane orders-polish): it overruns its spin (`DIZZY_OVERRUN_S`), lurches `DIZZY_LURCHES` times either side (each
 * `DIZZY_LURCH_S`, a misstep and a catch), goes down a moment (`DIZZY_DOWN_S`: a stumble, a sit or a flop where its rig
 * has one), then shakes it off (the rest of `DIZZY_S`).
 */
export const DIZZY_OVERRUN_S = 0.6;
export const DIZZY_LURCH_S = 0.8;
export const DIZZY_LURCHES = 3;
export const DIZZY_DOWN_AT = DIZZY_OVERRUN_S + DIZZY_LURCH_S * DIZZY_LURCHES;
export const DIZZY_DOWN_S = 1.4;
export const DIZZY_SHAKE_AT = DIZZY_DOWN_AT + DIZZY_DOWN_S;
export const DIZZY_S = DIZZY_SHAKE_AT + 1.2;
/** Its lurch's heading off its line (rad), and the stick a lurch holds for its first part. */
const LURCH_TURN = 0.6;
const LURCH_AMOUNT = 0.22;
/** Tired: a slump (`YAWN_SLUMP_S`), the yawn (to `YAWN_DOZE_AT`), then dozing off (to `YAWN_S`). */
export const YAWN_SLUMP_S = 1.2;
export const YAWN_DOZE_AT = 3.2;
export const YAWN_S = 6;
/** Bored: it looks away (`BORED_TURN_S`), wanders off a few steps, then stands doing its own thing (`BORED_HOLD_S`). */
export const BORED_TURN_S = 1.5;
export const BORED_HOLD_S = 2.5;
export const BORED_S = BORED_TURN_S + BORED_HOLD_S;
/** Bored's wander off: about this many body lengths, within these metres, at a slow walk. */
const WANDER_OFF_L = 1.6;
const WANDER_OFF_M = [2, 5] as const;
const WANDER_OFF_AMOUNT = 0.45;
/**
 * A refusal (lane orders-polish): it looks at you (`FACE_S`), turns deliberately away (`REFUSE_TURN` rad over
 * `REFUSE_TURN_S`), a sharp mind (intelligence stat at least `LOOK_BACK_STAT`) looks back over its shoulder
 * (`LOOK_BACK_S`), and it stands turned away (`REFUSE_HOLD_S`).
 */
export const FACE_S = 1.3;
export const REFUSE_TURN = 2.4;
export const REFUSE_TURN_S = 1.6;
export const LOOK_BACK_STAT = 55;
export const LOOK_BACK_S = 1.2;
export const REFUSE_HOLD_S = 0.7;
export const REFUSE_S = FACE_S + REFUSE_TURN_S + REFUSE_HOLD_S;
/** Cannot: a puzzled look down (`CANNOT_HOLD_S`), then round one way, the other way, and back. */
export const CANNOT_HOLD_S = 0.8;
/** The alarm: head snaps up and it freezes, the call, a turn to look, a stare, and back round. */
export const ALARM_ALERT_S = 1;
export const ALARM_CALL_S = 3;
export const ALARM_STARE_S = 2;
export const ALARM_LOOK_S = 0.9 + ALARM_STARE_S + 1;
export const LOST_NERVE_S = 2.2;
export const SETTLE_S = 1;
/** How far a wander goes (m), and a lost nerve's walk out at most. */
const WANDER_M = [12, 22] as const;
const NERVE_M = 10;
/** A walk's share of its kind's own pace (the stick `autopilot.ts` holds), and what its start, its turns and a way round things add to its time. */
const WALK_SHARE = 0.8;
const WALK_SLACK = 1.25;
/** The longest an order's walk may take (s). A walk to a place is only set out on when its kind gets there in `PLACE_MOST_S`. */
export const WALK_MOST_S = 120;
export const PLACE_MOST_S = 95;
/** A wander never takes a slow kind longer than this (s: it goes less far); a fast one's run is this long at least (s), up to `RUN_MOST_M`. */
const WANDER_S = 40;
const RUN_SEEN_S = [2.5, 4] as const;
const RUN_MOST_M = [40, 60] as const;
/** "Come": about four body lengths, within these metres and ten seconds of its pace, then it looks at you this long (s). */
const COME_M = [2, 7] as const;
const COME_S = 10;
export const COME_LOOK_S = 3;
/** A swim: this far off the shore at most (m), or this long out (s). */
const SWIM_OUT_M = 12;
const SWIM_OUT_S = 7;
/** A flight: once round takes this long (s); so far off at most it lands again (m); how high it goes (m). */
export const FLY_ROUND_S = 9;
const FLY_LAND_M = [6, 14] as const;
const FLY_UP_M = [2.5, 11] as const;
/** A flight over to a place: this long (s) and this far (m) at most; the open ground it comes down on is this near it (m). */
const FLY_OVER_S = 30;
const FLY_OVER_M = 250;
const FLY_BY_M = 12;
/** ... and a clearing to come down in after a round flight this far off at most (m). */
const FLY_CLEARING_M = 45;
/** A kind that walks slower than this (m/s) and flies goes everywhere by its wings: a butterfly's walk is nothing to see. */
const WINGS_BELOW = 0.15;
/** A climb: this high at least and at most (m), this long up (s), and a look from up there (s); as far as this to a trunk (m), or this long (s). */
const CLIMB_M = [0.4, 4] as const;
const CLIMB_UP_S = 9;
const CLIMB_LOOK_S = 3;
const CLIMB_FAR_M = 25;
const CLIMB_FAR_S = 50;

/** A unit in [0, 1) from text (FNV-1a): the order's seeded choices, the same on every server and every page. */
export function orderUnit(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h / 0x100000000;
}

export type ScriptContext = GoalContext & {
    slug: string;
    orderId: string;
    decision: OrderDecision;
    yaw: number;
    /**
     * (lane SERVER-MENTIONS) Where the animal the plan is aimed at is now (the room's: its live pose, else its home when the room knows it).
     * Absent: the plan is acted exactly as before.
     */
    toward?: {x: number; z: number} | null;
    /** (Owner 2026-12-26) Where its hunter is as the order begins (`order-hunter.ts` hunterStart). Absent: no danger, nothing changes. */
    hunter?: Spot | null;
    /** Whether an act done where it stands can be seen on its rig (`order-seen.ts` showsAct). Absent: taken as yes. */
    shows?: (act: string) => boolean;
    /** False: it is kept where it can't use its wings (a room, a pen). */
    wings?: false;
};

/** (lane SERVER-MENTIONS) How close an aimed walk stops short of the animal it goes to (body lengths, at least `TOWARD_MIN_M`). */
export const TOWARD_STOP_L = 1.5;
export const TOWARD_MIN_M = 1.2;
/** A flight from a mentioned animal: this far from it, on ground it can stand on. */
export const AWAY_M = 18;

/** (lane SERVER-MENTIONS) The acts that walk up to the animal they are aimed at; `flee` runs from it. */
const TOWARD_ACTS = new Set(["approach", "befriend", "follow", "play", "hunt", "fight", "challenge", "warn_group"]);

/** A goal next to the animal it is aimed at (short of it by its body), or away from it for a flight; null: no goal it can stand on. */
export function towardGoal(plan: OrderPlan, g: ScriptContext): {x: number; z: number; r: number} | null {
    const t = g.toward;
    if (!t || !plan.target_animal_id) return null;
    const dx = t.x - g.from.x, dz = t.z - g.from.z;
    const d = Math.hypot(dx, dz);
    const stand = (x: number, z: number) => standable(g.a, g.facts, g.terrain.cell(x, z));
    if (plan.act === "flee") {
        // (directly away from it; straight away when they stand on the same spot, by the order's seeded side)
        const ux = d > 1e-6 ? -dx / d : Math.sin(orderUnit(`flee|${g.orderId}`) * 2 * Math.PI), uz = d > 1e-6 ? -dz / d : Math.cos(orderUnit(`flee|${g.orderId}`) * 2 * Math.PI);
        const at = ringSearch({x: g.from.x + ux * AWAY_M, z: g.from.z + uz * AWAY_M}, 8, stand);
        return at ? {...at, r: 1.5} : null;
    }
    if (!TOWARD_ACTS.has(plan.act)) return null;
    const stop = Math.max(TOWARD_MIN_M, TOWARD_STOP_L * g.a.D);
    if (d <= stop) return {x: g.from.x, z: g.from.z, r: stop};
    const k = (d - stop) / d;
    const at = ringSearch({x: g.from.x + dx * k, z: g.from.z + dz * k}, 4, stand);
    return at ? {...at, r: 1} : null;
}

/** (lane ORDER-DISTANCE) The longest a measured aimed walk may take (s): inside the autopilot's 180 s session, its act and settle after. */
export const AIMED_MOST_S = 150;

/**
 * (lane ORDER-DISTANCE) A walk to the animal an order is aimed at, when the server measured the distance and judged it within reach
 * (`plan.travel_m`): the engine decided it goes, so the scene gives the walk the time to arrive at its kind's walking pace, and runs
 * when walking would not make it in `AIMED_MOST_S`. A walk its usual cap already covers, or no measure: exactly as before.
 */
export function aimedWalk(plan: OrderPlan, g: ScriptContext, to: {x: number; z: number}, most: number, gait: "walk" | "run" | "stalk"): {most: number; gait: "walk" | "run" | "stalk"} {
    if (!plan.travel_m || !plan.target_animal_id) return {most, gait};
    const d = Math.hypot(to.x - g.from.x, to.z - g.from.z);
    const pace = (v: number) => (v > 0.05 ? v : Math.max(g.a.swim, g.a.fly, g.a.paddle, 0.05));
    const at = (v: number) => Math.ceil((d / pace(v)) * 1.2 + 4);
    const walking = at(gait === "stalk" ? g.a.walk * 0.5 : g.a.walk);
    if (walking <= most) return {most, gait};
    if (walking <= AIMED_MOST_S) return {most: walking, gait};
    if (gait !== "run" && g.a.run > g.a.walk) {
        const running = at(g.a.run);
        if (running <= AIMED_MOST_S) return {most: Math.max(most, running), gait: "run"};
    }
    return {most: AIMED_MOST_S, gait: g.a.run > g.a.walk ? "run" : gait};
}

/** Its kind's pace on an order's walk (m/s). */
export function orderPace(a: Abilities, gait: "walk" | "run" | "stalk" = "walk"): number {
    if (gait === "run" && a.run > 0) return a.run;
    return Math.max(a.walk * (gait === "stalk" ? 0.4 : gait === "run" ? 1 : WALK_SHARE), 1e-4);
}

/** How long an order's walk of this length takes its kind (s). */
export function walkSeconds(a: Abilities, metres: number, gait: "walk" | "run" | "stalk" = "walk"): number {
    return (Math.max(metres, 0) / orderPace(a, gait)) * WALK_SLACK + 1;
}

/** Its pace from where it is (m/s): its own swimming when that is in the water. */
function paceFrom(g: GoalContext, gait: "walk" | "run" | "stalk" = "walk"): number {
    return g.wet ? Math.max((g.a.gills ? g.a.swimCruise : g.a.paddle || g.a.swimCruise) * WALK_SHARE, 1e-4) : orderPace(g.a, gait);
}
const secondsFrom = (g: GoalContext, metres: number, gait: "walk" | "run" | "stalk" = "walk"): number => (Math.max(metres, 0) / paceFrom(g, gait)) * WALK_SLACK + 1;

/** Whether it starts in the water, swimming (a duck on its pond, a fish): not on its feet, not wading. */
function inWater(g: GoalContext): boolean {
    const mode = footing(g, g.terrain.cell(g.from.x, g.from.z));
    return mode === "paddle" || mode === "swim";
}

const uncovered = (cell: TerrainCell) => !(cell.canopy !== undefined && Number.isFinite(cell.canopy) && cell.canopy > cell.height + 1) && (cell.flags & CELL.CLIMB) === 0;

/** The highest ground it can stand on within reach of where it is (a look-out), sampled in a fixed order. */
function highGround(g: GoalContext, reach = Math.min(40, Math.max(4, paceFrom(g) * 60))): {x: number; z: number} | null {
    let best: {x: number; z: number; h: number} | null = null;
    for (let r = 4; r <= reach; r += 3) {
        const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 3));
        for (let k = 0; k < n; k++) {
            const ang = (k * 2 * Math.PI) / n;
            const x = g.from.x + Math.sin(ang) * r;
            const z = g.from.z + Math.cos(ang) * r;
            const cell = g.terrain.cell(x, z);
            if (!standable(g.a, g.facts, cell)) continue;
            if (!best || cell.height > best.h + 0.25) best = {x, z, h: cell.height};
        }
    }
    const here = g.terrain.cell(g.from.x, g.from.z);
    return best && (!here || best.h > here.height + 0.5) ? {x: best.x, z: best.z} : null;
}

/** The place an order's plan walks to (its own, else its act's), or null. */
export function orderPlace(plan: OrderPlan): OrderPlace | null {
    return plan.kind === "goto" || plan.kind === "own_way" ? plan.place ?? BUILTIN[plan.act]?.place ?? null : null;
}

/** Where a place is for this animal now (the intents' goals and their kin), or null: no goal the room knows. */
export function placeGoal(place: OrderPlace, g: GoalContext): {x: number; z: number; r: number} | null {
    const stand = (x: number, z: number) => standable(g.a, g.facts, g.terrain.cell(x, z));
    switch (place) {
        case "water":
            return autopilotGoal("go_to_water", g);
        case "den":
            return autopilotGoal("rest", g) ?? (nestTarget(g) ? {...nestTarget(g)!, r: 1.5} : null);
        case "home":
            return autopilotGoal("rest", g);
        case "group":
            return autopilotGoal("join_group", g);
        case "shade":
        case "cover":
            return autopilotGoal("hide", g);
        case "high_ground": {
            const at = highGround(g);
            return at ? {...at, r: 1.5} : null;
        }
        case "open_ground": {
            // (Clear of crowns and trees, a few metres off: where it can see round.)
            const at = ringSearch(g.from, Math.min(40, g.far ?? 40), (x, z) => {
                const cell = g.terrain.cell(x, z);
                return Math.hypot(x - g.from.x, z - g.from.z) >= 6 && stand(x, z) && uncovered(cell!);
            });
            return at ? {...at, r: 1.5} : null;
        }
        case "me":
        case "town_edge":
            // (No marker the room knows: the owner's view is never sent to it. No walk.)
            return null;
    }
}

/** The nearest of these places its kind gets to in time, and its way there; null: none. */
export function placeWay(place: OrderPlace, g: GoalContext, gait: "walk" | "run" | "stalk"): {to: {x: number; z: number; r: number}; way: Way} | null {
    const seen: Spot[] = [];
    // (Past here, its goal's own reach included, it is not there in time: no need to look.)
    const far = ((PLACE_MOST_S - 1) / WALK_SLACK) * paceFrom(g, gait) + 1.5;
    // (One at a time, each past the ones no way was found to: a shore behind a fence, then the next bit of shore.)
    for (let tries = 0; tries < PLACE_TRIES; tries++) {
        const to = placeGoal(place, {...g, far, ...(seen.length ? {terrain: without(g.terrain, seen)} : {})});
        if (!to) return null;
        const d = Math.hypot(to.x - g.from.x, to.z - g.from.z);
        if (d <= to.r) return {to, way: {via: [], m: 0}};
        if (secondsFrom(g, d - to.r, gait) > PLACE_MOST_S) return null;
        const way = wayTo(g, g.from, to);
        if (way && secondsFrom(g, way.m - to.r, gait) <= PLACE_MOST_S) return {to, way};
        seen.push(to);
    }
    return null;
}
const PLACE_TRIES = 4;
/** The terrain with nothing to stand on near these spots (goal picking only). */
function without(t: GoalContext["terrain"], spots: readonly Spot[], apart = 4): GoalContext["terrain"] {
    const rest = Object.create(t) as GoalContext["terrain"];
    Object.defineProperties(rest, {cell: {value: (x: number, z: number) => (spots.some((s) => Math.hypot(s.x - x, s.z - z) < apart) ? null : t.cell(x, z))}, depthAt: {value: undefined}});
    return rest;
}

/** How far a wander goes for its kind (m): `WANDER_M`, less for one too slow to walk that in `WANDER_S`, more for a fast one's run. */
export function wanderSpan(a: Abilities, gait: "walk" | "run" | "stalk" = "walk", pace = orderPace(a, gait)): [number, number] {
    let [least, most]: readonly [number, number] = WANDER_M;
    if (gait === "run") [least, most] = [Math.min(Math.max(least, pace * RUN_SEEN_S[0]), RUN_MOST_M[0]), Math.min(Math.max(most, pace * RUN_SEEN_S[1]), RUN_MOST_M[1])];
    const far = pace * WANDER_S;
    return most <= far ? [least, most] : [(far * least) / most, far];
}

/** The bearings a wander tries from its seeded one, nearest first (a share of a half turn), and how much of its length it settles for. */
const WANDER_TURNS = [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4, 0.55, -0.55, 0.7, -0.7, 0.85, -0.85, 1];
const WANDER_SHARES = [1, 0.7, 0.45, 0.2];

/**
 * A seeded wander from where it is: a bearing and a distance from the order id, onto ground it can stand on (water it swims in,
 * for one that is in it) with nothing between; none all round: as near that as it gets, round what stands there.
 */
function wanderGoal(g: ScriptContext, [least, most]: readonly [number, number] = wanderSpan(g.a, "walk", paceFrom(g)), key = "wander"): {x: number; z: number; r: number} | null {
    const u = orderUnit(`${key}|${g.orderId}`);
    const v = orderUnit(`far|${g.orderId}`);
    const bearing = u * 2 * Math.PI;
    const d = least + (most - least) * v;
    const wet = !standable(g.a, g.facts, g.terrain.cell(g.from.x, g.from.z));
    const stand = (x: number, z: number) => (wet ? footing(g, g.terrain.cell(x, z)) !== null : standable(g.a, g.facts, g.terrain.cell(x, z)));
    const round: Array<{x: number; z: number; r: number}> = [];
    let tries = 0;
    for (const share of WANDER_SHARES) {
        for (const turn of WANDER_TURNS) {
            const b = bearing + turn * Math.PI;
            const to = {x: g.from.x + Math.sin(b) * d * share, z: g.from.z + Math.cos(b) * d * share, r: Math.min(1.5, d * share * 0.25)};
            if (!stand(to.x, to.z)) continue;
            if (!clearLine(g, g.from, to)) round.push(to);
            else if (tries++ < WANDER_TRIES && wayTo(g, g.from, to)) return to;
        }
    }
    return round.slice(0, WANDER_TRIES).find((to) => wayTo(g, g.from, to)) ?? null;
}
const WANDER_TRIES = 4;

/** Its hold of an act where it stands, `reps` times, capped so the whole stays in `ORDER_ROUTINE_MOST_S`. */
export function holdAct(slug: string, act: string, reps: number): OrderStep | null {
    const steps = actSteps(slug, act);
    if (!steps || !(steps.seconds > 0)) return null;
    const most = Math.max(1, Math.floor((ORDER_ROUTINE_MOST_S - steps.lead) / steps.seconds));
    const n = Math.max(1, Math.min(reps, most));
    return {do: "hold", s: steps.seconds + steps.lead / n, reps: n, beat: "acts", act};
}

/** An act where it stands that its rig can show, or null. */
function shownAct(g: ScriptContext, act: string): OrderStep | null {
    return g.shows && !g.shows(act) ? null : holdAct(g.slug, act, 1);
}

/** It looks round with its whole body, one way and back: seen on every body, whatever clips its rig has (a snail's has none). */
export function lookRound(g: ScriptContext): OrderStep[] {
    const side = orderSide(g.orderId);
    return [{do: "turn", by: side * 0.8, s: 1.1, beat: "look"}, {do: "hold", s: 1.5, reps: 1, beat: "look"}, {do: "turn", by: -side * 0.8, s: 1.2, beat: "look"}];
}

/**
 * A look out: its head sweeps (`orderLeanAt`), and it turns to look the other way half through, so it is seen on a body whose
 * head hardly turns too (an insect's, a snail's).
 */
export function watchSteps(g: ScriptContext): OrderStep[] {
    const side = orderSide(g.orderId);
    const hold = holdAct(g.slug, "look_out", 1);
    if (!hold || (g.shows && !g.shows("look_out"))) return lookRound(g);
    return [{do: "turn", by: side * 0.6, s: 0.9, beat: "look"}, hold, {do: "turn", by: -side * 1.2, s: 1.4, beat: "look"}, hold];
}

/** What it does in the place it was sent to: the first of these its rig can show; in cover it freezes, anywhere else it looks round. */
const THERE: Readonly<Partial<Record<OrderPlace, readonly string[]>>> = {den: ["rest", "sleep"], home: ["rest", "sleep"], shade: ["rest", "sleep"], cover: ["hide"], water: ["drink"]};
export function thereSteps(place: OrderPlace, g: ScriptContext): OrderStep[] {
    if (place === "high_ground" || place === "open_ground") return watchSteps(g);
    for (const act of THERE[place] ?? []) {
        const hold = shownAct(g, act);
        if (hold) return [hold];
    }
    return place === "cover" ? [{do: "hold", s: 2.5, reps: 1, beat: "alert"}] : lookRound(g);
}

/** Acts that are something to be seen doing, not only somewhere to be: being there already is not doing them. */
const DONE_THERE: ReadonlySet<string> = new Set(["drink", "hide", "swim", "dive"]);

/** Its look at whoever watches (every viewer's page turns its head to its own camera). */
const LOOK_AT_YOU: OrderStep = {do: "hold", s: COME_LOOK_S, reps: 1, beat: "face"};

/**
 * "Come": the room never knows where its owner looks from. It comes a few steps, stops and looks at you. Nowhere to step to
 * (`to` null): it turns on the spot instead.
 */
export function comeSteps(g: ScriptContext, to: {x: number; z: number; r: number} | null = comeGoal(g)): OrderStep[] {
    if (!to) return [{do: "turn", by: orderSide(g.orderId) * 1.2, s: 1.3, beat: "look"}, LOOK_AT_YOU];
    return [{do: "walk", to, gait: "walk", most: 30, beat: "walk", pace: paceFrom(g)}, LOOK_AT_YOU];
}
function comeGoal(g: ScriptContext): {x: number; z: number; r: number} | null {
    const d = Math.min(Math.max(COME_M[0], Math.min(COME_M[1], 4 * g.a.D)), paceFrom(g) * COME_S);
    return wanderGoal(g, [d, d], "come");
}

/** Away from here at a run, wherever that is, then alert: a flight with no cover in reach. */
function fleeSteps(g: ScriptContext): OrderStep[] {
    const to = wanderGoal(g, wanderSpan(g.a, "run", paceFrom(g, "run")), "flee");
    const alert: OrderStep = {do: "hold", s: 2, reps: 1, beat: "alert"};
    return to ? [{do: "walk", to, gait: "run", most: 60, beat: "run", pace: paceFrom(g, "run")}, alert] : [alert];
}

/** Whether it can use its wings here. */
const flies = (g: ScriptContext): boolean => g.a.canFly && g.a.flyCruise > 0 && g.wings !== false;

/** Nothing over it there that a wing would touch, up from its feet or from the water it floats on (`flightFloorY`). */
function lifts(g: ScriptContext, x: number, z: number): boolean {
    const cell = g.terrain.cell(x, z);
    const mode = footing(g, cell);
    if (!cell || !mode) return false;
    // (From the ground as it is walked on, on a slope lower or higher than the middle of its cell.)
    const ground = mode === "ground" ? g.terrain.height(x, z) : cell.height;
    const y = ground + (mode === "ground" ? 0 : cell.depth);
    return canSwitch(g.a, mode, "air", cell, y, ground) && flightFloorY(cell, ground) <= y + 0.25;
}
/** Ground under open sky it can stand on, take off from and come down on. */
function openSky(g: ScriptContext, x: number, z: number): boolean {
    const cell = g.terrain.cell(x, z);
    return standable(g.a, g.facts, cell) && uncovered(cell) && lifts(g, x, z);
}
/** The same with room all round it: a bird comes down in a glide, not straight down. */
function roomy(g: ScriptContext, x: number, z: number): boolean {
    if (!openSky(g, x, z)) return false;
    const h = g.terrain.cell(x, z)!.height;
    for (let k = 0; k < 6; k++) {
        const c = g.terrain.cell(x + Math.sin((k * Math.PI) / 3) * 1.6, z + Math.cos((k * Math.PI) / 3) * 1.6);
        if (!c || flightFloorY(c, c.height) > h + 0.4) return false;
    }
    return true;
}
/** Where it comes down near a spot: with room round it, else any open ground; null: none that near. */
const landing = (g: ScriptContext, by: Spot, near: number): Spot | null => ringSearch(by, near, (x, z) => roomy(g, x, z)) ?? ringSearch(by, near, (x, z) => openSky(g, x, z));

/**
 * These steps gone through once beforehand, unseen, by its own mover, as `wayTo` does for a walk: whether it gets to the end of
 * them. (A crown it can't come down through, a bank it can't get out of the water by: found out here, not in front of everybody.)
 * `under`: and was a while under water on the way, a dive that anybody could see. `within`: and in so many seconds.
 */
function goesThrough(steps: readonly OrderStep[], g: ScriptContext, under = false, within = REHEARSAL_S): boolean {
    const cell = g.terrain.cell(g.from.x, g.from.z);
    if (!cell) return false;
    const mode = g.from.mode ?? footing(g, cell) ?? "ground";
    const y = g.from.y ?? (mode === "swim" ? swimY(g.a, cell) : mode === "air" ? flightFloorY(cell, cell.height) + 1 : restingY(g.a, mode, cell, cell.height, cell.height));
    const first = steps[0];
    const to = first.do === "walk" ? first.via?.[0] ?? first.to : first.do === "fly" ? first.to : null;
    const start = {x: g.from.x, y, z: g.from.z, yaw: to ? Math.atan2(to.x - g.from.x, to.z - g.from.z) : g.yaw, mode};
    const ctx = {a: g.a, facts: g.facts, terrain: looked(g.terrain), sig: null};
    let mover = startMover(start, ctx);
    let run = newOrderRun(g.orderId, REHEARSAL, steps, start);
    // (As the room's own tick, `stepAuto`: its poses are checked, one refused starts again from the last one kept. A way up through
    // twigs the room takes back again and again is none.)
    const motion = newMotion({...start, pitch: 0, roll: 0, clip: "idle", speed: 0}, 0);
    let refused = false, times = 0, dived = 0;
    for (let i = 1; i <= within / AUTO_DT && run.phase === "run"; i++) {
        if (!look(g.terrain)) return false;
        const r = orderInput(run, motion.last, refused);
        run = r.run;
        const next = stepMover(mover, r.input, AUTO_DT, stepOf(run)?.do === "fly" ? {...ctx, smooth: true} : ctx);
        const at = i * AUTO_DT * 1000;
        const ok = validatePose(motion, {...next, seq: i & 0xffff, t: at, flags: 0}, at, ctx).kind === "accept";
        refused = !ok || next.blocked !== null;
        if (!ok && ++times > REFUSED_MOST) return false;
        const {x, y, z, yaw, mode} = motion.last;
        if (mode === "swim") dived += AUTO_DT;
        mover = ok ? next : {...startMover({x, y, z, yaw, mode}, ctx), t: next.t, sprintTokens: next.sprintTokens};
    }
    return run.outcome === "done" && (!under || dived >= DIVED_S);
}

/** What is seen of an animal nothing of the order can be seen of (no way there, no movement for it): its being at a loss; null where even that is not, as of a fish in its tank. */
export function atALoss(asked: OrderPlan, from: ScriptContext): {plan: OrderPlan; steps: readonly OrderStep[]} | null {
    const plan: OrderPlan = {...asked, kind: "none"};
    const g: ScriptContext = {...from, terrain: remembered(from.terrain), decision: "cannot"};
    const steps = orderScript(plan, g);
    return steps && goesThrough(steps, g) ? {plan, steps} : null;
}

const DIVED_S = 1;
/** How many of its steps may be taken back before it counts as stuck. */
const REFUSED_MOST = 20;
const REHEARSAL: OrderPlan = {kind: "goto", act: "explore", count: 1, asked: 1, give_up_at: null, place: null} as unknown as OrderPlan;
const REHEARSAL_S = 170;

/** How high it flies for an order (m over where it takes off). */
const flightUp = (a: Abilities): number => Math.min(Math.max(a.fly * 0.9, FLY_UP_M[0]), FLY_UP_M[1], Math.max(a.flightCeiling * 0.6, 1));

/**
 * Where it takes off, and its few steps there: under open sky where it can be seen (from under a crown it walks out first, where
 * that isn't far for it), else where it is; a flyer over the water is on the wing already. Null: it doesn't fly, or can't here.
 */
function takeOff(g: ScriptContext): {at: Spot; walk: OrderStep[]} | null {
    if (!flies(g)) return null;
    const here = {x: g.from.x, z: g.from.z};
    if (openSky(g, here.x, here.z)) return {at: here, walk: []};
    const reach = Math.min(14, (paceFrom(g) * PLACE_MOST_S) / 2 / WALK_SLACK);
    const sky = ringSearch(g.from, reach, (x, z) => roomy(g, x, z)) ?? ringSearch(g.from, reach, (x, z) => openSky(g, x, z));
    const way = sky && wayTo(g, g.from, {...sky, r: 0.5});
    if (sky && way && secondsFrom(g, way.m) <= PLACE_MOST_S / 2) {
        const out = Math.hypot(sky.x - here.x, sky.z - here.z);
        return {at: sky, walk: [{do: "walk", to: {...sky, r: Math.min(0.5, out * 0.3)}, gait: "walk", most: PLACE_MOST_S / 2, beat: "walk", pace: paceFrom(g), ...(way.via.length ? {via: way.via} : {})}]};
    }
    if (lifts(g, here.x, here.z)) return {at: here, walk: []};
    const cell = g.terrain.cell(here.x, here.z);
    return cell && !footing(g, cell) && cellAllows(g.a, g.facts, "air", cell, flightFloorY(cell, cell.height) + 1, cell.height).ok ? {at: here, walk: []} : null;
}

/**
 * "Fly": it takes off, flies round once and comes down on open ground near where it began (its own wings, the mover a steered
 * bird flies by). Null: it doesn't fly, or not from here.
 */
export function flySteps(g: ScriptContext): OrderStep[] | null {
    const off = takeOff(g);
    if (!off) return null;
    const bearing = orderUnit(`fly|${g.orderId}`) * 2 * Math.PI;
    const d = Math.min(Math.max(g.a.flyCruise * 1.2, FLY_LAND_M[0]), FLY_LAND_M[1]);
    // (Under a wood's crowns the nearest clearing: it comes down through none of them.)
    const down = landing(g, {x: off.at.x + Math.sin(bearing) * d, z: off.at.z + Math.cos(bearing) * d}, 10) ?? landing(g, off.at, FLY_CLEARING_M);
    const dir = spinDir(g.orderId);
    const round = (way: 1 | -1, to: Spot | null): OrderStep[] => [...off.walk, {do: "fly", to: {...(to ?? off.at), r: 1.5}, up: flightUp(g.a), pace: g.a.flyCruise, dir: way, most: 45, beat: "walk", ...(to ? {} : {stays: true as const})}];
    // (One way round, the other, another clearing; over the water, or none it gets down in: it ends on the wing.)
    const other = down && ringSearch(down, 20, (x, z) => Math.hypot(x - down.x, z - down.z) > 5 && roomy(g, x, z));
    return [...(down ? [round(dir, down), round(dir === 1 ? -1 : 1, down)] : []), ...(other ? [round(dir, other)] : []), round(dir, null)].find((steps) => goesThrough(steps, g)) ?? null;
}

/** Over to a place too far for its feet: up, across and down on open ground by it, and the last steps on foot. Null: not by its wings either. */
function flyTo(g: ScriptContext, to: {x: number; z: number; r: number}): OrderStep[] | null {
    const off = takeOff(g);
    if (!off) return null;
    const far = Math.hypot(to.x - off.at.x, to.z - off.at.z);
    const seconds = far / g.a.flyCruise;
    if (far > FLY_OVER_M || seconds > Math.min(FLY_OVER_S, (g.a.airMost ?? Infinity) * 0.6)) return null;
    const down = landing(g, to, FLY_BY_M);
    if (!down) return null;
    const fly: OrderStep = {do: "fly", to: {...down, r: 1.5}, up: flightUp(g.a), pace: g.a.flyCruise, dir: spinDir(g.orderId), most: Math.ceil(seconds * 1.5 + 15), beat: "walk", over: true};
    const rest = Math.hypot(down.x - to.x, down.z - to.z);
    if (rest <= to.r) return goesThrough([...off.walk, fly], g) ? [...off.walk, fly] : null;
    const dry = {...g, from: down, wet: false};
    const way = wayTo(dry, down, to);
    if (!way || secondsFrom(dry, way.m) > PLACE_MOST_S / 2) return null;
    const steps: OrderStep[] = [...off.walk, fly, {do: "walk", to, gait: "walk", most: PLACE_MOST_S, beat: "walk", must: true, pace: orderPace(g.a), ...(way.via.length ? {via: way.via} : {})}];
    return goesThrough(steps, g) ? steps : null;
}

/**
 * "Swim" and "dive": from the shore into the water, out to where it swims, and back onto the shore (its own swimming, the
 * mover a steered swimmer paddles by); one that lives in the water: out from where it is and back. Null: it doesn't swim, or
 * no water it could swim in is near enough.
 */
export function swimSteps(g: ScriptContext, under: boolean): OrderStep[] | null {
    const {a, terrain} = g;
    // (A dog, a fox: they paddle, near the shore, and never under.)
    const dog = !a.canSwim && a.paddles && a.paddle > 0 && !under;
    if (!a.canSwim && !dog) return null;
    const at = g.wet ? {to: {x: g.from.x, z: g.from.z, r: 1}, way: {via: [], m: 0} as Way} : a.gills ? null : placeWay("water", g, "walk");
    if (!at) return null;
    const by = at.to;
    const out = Math.hypot(by.x - g.from.x, by.z - g.from.z);
    const pace = Math.max(a.gills ? a.swimCruise : a.paddle || a.swimCruise, 0.05);
    // (Under it goes where its body has room: `movement.ts`, a paddler's dive.)
    const least = under ? Math.max(Math.min(a.D, fishWater(a)), 0.6) + 0.1 : 0;
    const mode = a.gills ? "swim" : "paddle";
    const deep = (x: number, z: number) => {
        const c = terrain.cell(x, z);
        return c !== null && c.depth > least && (dog ? waterModeFor(a, c) === mode && cellAllows(a, g.facts, mode, c, restingY(a, mode, c, c.height, c.height), c.height).ok : footing(g, c) === mode);
    };
    // (Straight on out while the water stays deep enough, as far as it swims in a few seconds: toward the nearest deep water
    // from a shore, the way that goes farthest from its seeded bearing where it is in it already.)
    const far = Math.min(SWIM_OUT_M, Math.max(pace * SWIM_OUT_S, 1), dog ? a.paddleReach * 0.5 : Infinity);
    // (To dive: deeper still, where that is near enough; the first deep spot off a bank is only its edge.)
    const first = (under && ringSearch(by, SWIM_OUT_M, (x, z) => deep(x, z) && terrain.cell(x, z)!.depth > least + DIVE_MORE_M)) || ringSearch(by, SWIM_OUT_M, deep);
    if (!first) return null;
    const d = Math.hypot(first.x - by.x, first.z - by.z);
    const bearing = d > 0.5 ? Math.atan2(first.x - by.x, first.z - by.z) : orderUnit(`swim|${g.orderId}`) * 2 * Math.PI;
    let best = {x: first.x, z: first.z, m: d};
    for (const turn of d > 0.5 ? [0] : WANDER_TURNS) {
        const dir = {x: Math.sin(bearing + turn * Math.PI), z: Math.cos(bearing + turn * Math.PI)};
        let m = d;
        while (m + 0.25 <= Math.max(d, far) && deep(by.x + dir.x * (m + 0.25), by.z + dir.z * (m + 0.25))) m += 0.25;
        if (m > best.m + 0.5) best = {x: by.x + dir.x * m, z: by.z + dir.z * m, m};
        if (best.m >= far * 0.8) break;
    }
    if (best.m < Math.min(1, a.D * 2)) return null;
    // (Its slow start, the wade in and out, and the way back.)
    const most = Math.min(80, (2 * best.m * 1.6) / (g.wet ? pace : Math.min(pace, orderPace(a))) + 8);
    const steps: OrderStep[] = [
        ...(out > by.r ? [{do: "walk" as const, to: by, gait: "walk" as const, most: WALK_MOST_S, beat: "walk" as const, must: true as const, pace: orderPace(a), ...(at.way.via.length ? {via: at.way.via} : {})}] : []),
        {do: "swim", by: {x: by.x, z: by.z}, off: {x: best.x, z: best.z}, under, most, beat: "walk", ...(g.wet ? {afloat: true as const} : {})}
    ];
    return goesThrough(steps, g, under) ? steps : null;
}
const DIVE_MORE_M = 0.6;

/** "Dive", so many times (a few at most: each is out, under and back again). */
function diveSteps(g: ScriptContext, reps: number): OrderStep[] | null {
    const once = swimSteps(g, true);
    const dive = once?.at(-1);
    return once && dive ? [...once, ...Array<OrderStep>(Math.min(reps, DIVES_MOST) - 1).fill(dive)] : null;
}
const DIVES_MOST = 3;

/** What a climber climbs for an order. */
type Trunk = Extract<Solid, {shape: "circle"}>;
const CLIMBS_UP: ReadonlySet<string> = new Set(["trunk", "post"]);

/** Up a trunk near it and down again: a climber told to climb, or up high where no ground is higher. Null: it doesn't climb, or nothing near it to climb. */
export function climbSteps(g: ScriptContext): OrderStep[] | null {
    const {a, terrain} = g;
    if (!a.canClimb || !(a.climb > 0) || !(a.walk > 0) || g.wet || !terrain.solids) return null;
    const reach = Math.min(CLIMB_FAR_M, orderPace(a) * CLIMB_FAR_S);
    const trunks: Array<{s: Trunk; d: number}> = [];
    for (const s of terrain.solids.near(g.from.x, g.from.z, reach)) {
        if (s.shape !== "circle" || !CLIMBS_UP.has(s.kind)) continue;
        const d = Math.hypot(s.x - g.from.x, s.z - g.from.z) - s.r;
        if (d <= reach) trunks.push({s, d});
    }
    trunks.sort((p, q) => p.d - q.d || p.s.x - q.s.x || p.s.z - q.s.z);
    for (const {s} of trunks.slice(0, 10)) {
        const foot = footOf(g, s);
        if (!foot) continue;
        const up = Math.min(foot.top * 0.9, CLIMB_M[1], Math.max(a.climb * CLIMB_UP_S, CLIMB_M[0]), a.climbTopM ?? Infinity);
        if (up < CLIMB_M[0]) continue;
        const way = wayTo(g, g.from, {...foot.at, r: 0.3});
        if (!way || walkSeconds(a, way.m) > PLACE_MOST_S) continue;
        const climb: OrderStep = {do: "climb", at: {x: s.x, z: s.z}, up, most: Math.ceil((up / a.climb) * 2.5 + CLIMB_LOOK_S + 12), beat: "walk"};
        const far = Math.hypot(foot.at.x - g.from.x, foot.at.z - g.from.z);
        const steps: OrderStep[] = far <= 0.3 ? [climb] : [{do: "walk", to: {...foot.at, r: Math.min(0.3, far * 0.5)}, gait: "walk", most: WALK_MOST_S, beat: "walk", must: true, pace: orderPace(a), ...(way.via.length ? {via: way.via} : {})}, climb];
        if (goesThrough(steps, g)) return steps;
    }
    return null;
}

/** Where it stands to take hold of a trunk (its side at the bark, `movement.ts` holdAt), nearest its own side, and how high it goes there; null: nowhere. */
function footOf(g: ScriptContext, s: Trunk): {at: Spot; top: number} | null {
    const {a, terrain} = g;
    const toward = Math.atan2(g.from.x - s.x, g.from.z - s.z);
    for (const turn of WANDER_TURNS) {
        const b = toward + turn * Math.PI;
        for (let d = Math.max(s.r + a.radius - 0.1, 0.05); d < s.r + a.radius + 0.7; d += 0.04) {
            const at = {x: s.x + Math.sin(b) * d, z: s.z + Math.cos(b) * d};
            const cell = terrain.cell(at.x, at.z);
            if (!cell) break;
            const gap = solidDistance(s, at.x, at.z, cell.height, Math.max(a.height, 0.02)) - a.radius;
            if (gap < 0.07) continue;
            if (gap > 0.13) break;
            if (cell.flags & CELL.CLIMB && cell.climbTop >= CLIMB_M[0] && standable(a, g.facts, cell) && clearLine(g, at, at)) return {at, top: cell.climbTop};
        }
    }
    return null;
}

/** Which way its spin goes (+1: its yaw rises, a turn to its left), seeded by the order id: the room's and every viewer's. */
export function spinDir(orderId: string): 1 | -1 {
    return orderUnit(`spin|${orderId}`) < 0.5 ? -1 : 1;
}

/** Its seeded side (+1: its left) for a turn away, a look round, a wander: the room's and every viewer's. */
export function orderSide(orderId: string): 1 | -1 {
    return orderUnit(`side|${orderId}`) < 0.5 ? -1 : 1;
}

/**
 * A spin's rate (rad/s): its kind's full turn rate, never quicker than a turn in `SPIN_TURN_S`; on legs (`length` given,
 * m), never quicker than they step it round (`SPIN_STEP_RATE`).
 */
export function spinRate(turnRate: number, length?: number): number {
    const rate = Math.min(turnRate, (2 * Math.PI) / SPIN_TURN_S);
    return length === undefined ? rate : Math.min(rate, (2 * Math.PI) / SPIN_LEGS_TURN_S, SPIN_STEP_RATE / Math.sqrt(Math.max(length, 0.01)));
}

const spinRateOf = (a: Abilities): number => spinRate(a.turnRate, stepsRound(a) ? a.D : undefined);

/** The give-up beat at `give_up_at` (the will's): dizzy staggers, tired slumps, yawns and dozes, bored looks away and wanders off. */
function giveUpBeat(plan: OrderPlan, g: ScriptContext): OrderStep[] {
    const side = orderSide(g.orderId);
    switch (plan.beat) {
        case "dizzy":
            return [{do: "wobble", s: DIZZY_S, dir: spinDir(g.orderId), rate: spinRateOf(g.a), beat: "dizzy"}];
        case "yawn":
            return [{do: "hold", s: YAWN_S, reps: 1, beat: "yawn"}];
        case "bored": {
            const m = Math.min(WANDER_OFF_M[1], Math.max(WANDER_OFF_M[0], WANDER_OFF_L * g.a.D));
            return [{do: "turn", by: side * 1.6, s: BORED_TURN_S, beat: "bored"}, {do: "amble", m, amount: WANDER_OFF_AMOUNT, most: 8, beat: "wander_off"}, {do: "hold", s: BORED_HOLD_S, reps: 1, beat: "bored"}];
        }
        default:
            return [];
    }
}

/** A counted routine: spin (in place), circle (a small ring), jump (its standing jump), or any act's clips n times. */
function routineSteps(plan: OrderPlan, g: ScriptContext, act: string, n: number): OrderStep[] | null {
    const dir = spinDir(g.orderId);
    const rate = act === "circle" ? spinRate(g.a.turnRate) * 0.6 : spinRateOf(g.a);
    // (On legs it turns on the spot, `ControlInput.pivot`. Without: its stick just over what makes it move at its gait (~0.1 m/s, over the scene's 0.05 "moving" bar), so it turns at
    // its walk clip almost on the spot: a 0.03 m ring for an otter, 0.09 m for a zebra.)
    const amount = act === "circle" ? CIRCLE_AMOUNT : Math.min(0.5, Math.max(SPIN_AMOUNT, SPIN_SPEED_M_S / Math.max(g.a.walk, 0.05)));
    if (act === "spin" || act === "circle") return [{do: "spin", turns: n, dir, rate, amount, ...(act === "spin" ? {pivot: true as const} : {}), beat: "spin"}];
    if (act === "jump" && jumpOf(g.a)) return [{do: "jump", reps: n, beat: "jump"}];
    const hold = holdAct(g.slug, act, n);
    return hold ? [hold] : null;
}

/**
 * The plan as steps, or null: nothing this room can act for it (no goal it can reach, no clips its kind has). Pure:
 * the plan, the terrain, where it is and its home, and the order id's seeded choices.
 */
export function orderScript(plan: OrderPlan, from: ScriptContext): OrderStep[] | null {
    const terrain = remembered(from.terrain);
    const g = inWater(from) ? {...from, terrain, wet: true} : {...from, terrain};
    if (g.hunter) {
        const steps = dangerSteps(plan, g);
        if (steps) return withWays(steps, g);
        // (No way out it could find: what it does without one, looked for afresh, and never toward its hunter.)
        const near = Math.hypot(g.hunter.x - g.from.x, g.hunter.z - g.from.z);
        const calm = {...g, terrain: without(remembered(from.terrain), [g.hunter], near * 0.8)};
        const others = scriptOf(plan, calm);
        return others && withWays(others, calm);
    }
    const steps = scriptOf(plan, g);
    return steps && withWays(steps, g);
}

// MARK: In a danger (owner 2026-12-26: "the 'run away' order actually shows the animal running away from it")

/** It sees its hunter: its head snaps up this long (s), then it is off; and once away it turns to look back this long (s). */
export const SEEN_S = 0.8;
export const LOOKS_BACK_S = 2.2;
/** A flight from a hunter: this long at its run (s), so far at most (m); a slow kind's no longer than `ESCAPE_SLOW_S`. */
export const ESCAPE_S = 5;
const ESCAPE_MOST_M = 55;
const ESCAPE_LEAST_M = 10;
const ESCAPE_SLOW_S = 9;
/** ... on the wing (s, m). */
const ESCAPE_FLY_S = 4.5;
const ESCAPE_FLY_M = [8, 70] as const;
/** In cover while its hunter goes by (s); and cover so far off at most (s). */
export const HIDDEN_S = 7;
const HIDES_WITHIN_S = 9;
/** How far off "directly away" a flight may go (shares of a half turn), nearest first. */
const AWAY_TURNS = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.42, -0.42];
const SEES_IT: OrderStep = {do: "hold", s: SEEN_S, reps: 1, beat: "alert"};
/** One with wings lets it come nearer (s): gone in a moment, it is out of its reach at once. */
const WATCHES_S = 1.5;
const WATCHES_IT: OrderStep = {...SEES_IT, s: WATCHES_S};

/** Where it stops and turns round to look the way it came. */
const looksBack = (g: ScriptContext): OrderStep[] => [{do: "turn", by: orderSide(g.orderId) * 2.3, s: 0.9, beat: "alert"}, {do: "hold", s: LOOKS_BACK_S, reps: 1, beat: "alert"}];

/** The way it faces as its order begins: where it is off to, or its hunter when it stands up to it; null: as it stood. */
export function dangerYaw(steps: readonly OrderStep[], from: Spot, hunter: Spot): number | null {
    if (steps.some((s) => s.beat === "threat")) return Math.atan2(hunter.x - from.x, hunter.z - from.z);
    const off = steps.find((s) => s.do === "walk" || s.do === "fly");
    const to = off?.do === "walk" ? off.via?.[0] ?? off.to : off?.do === "fly" ? off.to : null;
    return to ? Math.atan2(to.x - from.x, to.z - from.z) : null;
}

/** What it does with its hunter there; null: as without one (up its tree, under water: the same way out). */
function dangerSteps(plan: OrderPlan, g: ScriptContext): OrderStep[] | null {
    const h = g.hunter!;
    const kind: OrderPlanKind = plan.kind === "own_way" ? BUILTIN[plan.act]?.kind ?? "stay" : plan.kind;
    const place = plan.place ?? BUILTIN[plan.act]?.place;
    if (kind === "display") {
        // (Facing it: a threat is made at somebody.)
        const steps = scriptOf({...plan, kind}, {...g, yaw: Math.atan2(h.x - g.from.x, h.z - g.from.z)});
        return steps && [SEES_IT, ...steps];
    }
    if (kind !== "goto") return null;
    if (plan.act === "flee" || plan.act === "run" || plan.act === "fly") return flyAway(g, h) ?? runAway(g, h);
    if (plan.act === "hide" || (plan.act === "go_to" && place === "cover")) {
        // (Never into the bush its hunter comes out of, and at a run where it has one.)
        const d = Math.hypot(h.x - g.from.x, h.z - g.from.z);
        const gait = g.a.run > g.a.walk && !g.wet ? "run" : "walk";
        const cover = placeWay("cover", {...g, terrain: without(g.terrain, [h], d * 0.7)}, gait);
        // (Cover it is not in within seconds is none: it ducks where it is.)
        const found = cover && secondsFrom(g, cover.way.m, gait) <= HIDES_WITHIN_S ? cover : null;
        const hold: OrderStep = shownAct(g, "hide") ? {do: "hold", s: HIDDEN_S, reps: 1, beat: "acts", act: "hide"} : {do: "hold", s: HIDDEN_S, reps: 1, beat: "alert"};
        if (!found) return [SEES_IT, hold];
        if (Math.hypot(found.to.x - g.from.x, found.to.z - g.from.z) <= found.to.r) return [SEES_IT, hold];
        const into = (c: {to: {x: number; z: number; r: number}; way: Way}): OrderStep[] | null => {
            const steps: OrderStep[] = [SEES_IT, {do: "walk", to: c.to, gait, most: WALK_MOST_S, beat: gait, must: true, pace: paceFrom(g, gait), ...(c.way.via.length ? {via: c.way.via} : {})}, hold];
            return goesThrough(steps, {...g, yaw: dangerYaw(steps, g.from, h) ?? g.yaw}) ? steps : null;
        };
        const behind = behindCover(g, h, found.to, gait);
        return (behind && into(behind)) ?? into(found);
    }
    return null;
}

/** The far side of its cover, with something solid (a rock, a trunk) between it and its hunter. Null: nothing solid there, or no way to it. */
function behindCover(g: ScriptContext, h: Spot, cover: Spot, gait: "walk" | "run"): {to: Spot & {r: number}; way: Way} | null {
    if (g.wet) return null;
    const away = Math.atan2(cover.x - h.x, cover.z - h.z);
    for (const m of [0.8, 1.6, 2.6, 3.8]) {
        for (const turn of [0, 0.5, -0.5, 1, -1]) {
            const to = {x: cover.x + Math.sin(away + turn) * m, z: cover.z + Math.cos(away + turn) * m, r: 0.35};
            if (!standable(g.a, g.facts, g.terrain.cell(to.x, to.z))) continue;
            const back = Math.atan2(h.x - to.x, h.z - to.z);
            if (clearLine(g, to, {x: to.x + Math.sin(back) * 3.5, z: to.z + Math.cos(back) * 3.5})) continue;
            const way = wayTo(g, g.from, to);
            if (way && secondsFrom(g, way.m, gait) <= HIDES_WITHIN_S) return {to, way};
        }
    }
    return null;
}

/** Away from its hunter at a run (in the water at a swim), as far as it goes in a few seconds, then a look back. Null: no way out. */
function runAway(g: ScriptContext, h: Spot): OrderStep[] | null {
    const gait = !g.wet && g.a.run > g.a.walk ? "run" : "walk";
    const dash = Boolean(g.wet && g.a.gills && g.a.swim > g.a.swimCruise);
    const pace = dash ? (g.a.swim + g.a.swimCruise) / 2 : paceFrom(g, gait);
    const span = Math.min(Math.max(pace * ESCAPE_S, Math.min(ESCAPE_LEAST_M, pace * ESCAPE_SLOW_S)), ESCAPE_MOST_M);
    const away = Math.atan2(g.from.x - h.x, g.from.z - h.z);
    const stand = (x: number, z: number) => (g.wet ? footing(g, g.terrain.cell(x, z)) !== null : standable(g.a, g.facts, g.terrain.cell(x, z)));
    let tries = 0;
    const steps = (to: {x: number; z: number; r: number}, way: Way): OrderStep[] | null => {
        const s: OrderStep[] = [SEES_IT, {do: "walk", to, gait, most: Math.ceil((way.m / pace) * 2 + 5), beat: gait, pace: dash ? paceFrom(g, gait) : pace, ...(dash ? {dash: true as const} : {}), ...(way.via.length ? {via: way.via} : {})}, ...looksBack(g)];
        return tries++ < ESCAPE_TRIES && goesThrough(s, {...g, yaw: dangerYaw(s, g.from, h)!}) ? s : null;
    };
    // (Straight out as far as it can; else round what stands there; else less far.)
    for (const [shares, round] of [[[1, 0.8, 0.6], false], [[0.7], true], [[0.4], false], [[0.4], true], [[0.2], false]] as const) {
        for (const share of shares) {
            for (const turn of AWAY_TURNS) {
                const b = away + turn * Math.PI;
                const to = {x: g.from.x + Math.sin(b) * span * share, z: g.from.z + Math.cos(b) * span * share, r: Math.min(1.5, span * share * 0.2)};
                if (!stand(to.x, to.z) || clearLine(g, g.from, to) === round) continue;
                const way = wayTo(g, g.from, to);
                const s = way && steps(to, way);
                if (s) return s;
            }
        }
    }
    return null;
}
const ESCAPE_TRIES = 4;
const ESCAPE_UP_M = 5;

/** Up and away on its wings, down again far from its hunter, then a look back. Null: it doesn't fly, or not from here. */
function flyAway(g: ScriptContext, h: Spot): OrderStep[] | null {
    if (!flies(g)) return null;
    const here = {x: g.from.x, z: g.from.z};
    const away = Math.atan2(here.x - h.x, here.z - h.z);
    const near = Math.hypot(here.x - h.x, here.z - h.z);
    const d = Math.min(Math.max(g.a.flyCruise * ESCAPE_FLY_S, ESCAPE_FLY_M[0]), ESCAPE_FLY_M[1]);
    const walked = takeOff(g);
    // (From where it is, even up through a gap; else its few steps to open sky first, at its quickest.)
    const offs = [...(lifts(g, here.x, here.z) || (walked && !walked.walk.length) ? [{at: here, walk: [] as OrderStep[]}] : []), ...(walked?.walk.length ? [walked] : [])];
    let tries = 0;
    for (const off of offs) {
        for (const share of [1, 0.7, 0.45]) {
            for (const turn of AWAY_TURNS) {
                const b = away + turn * Math.PI;
                const down = landing(g, {x: off.at.x + Math.sin(b) * d * share, z: off.at.z + Math.cos(b) * d * share}, FLY_BY_M);
                if (!down || Math.hypot(down.x - h.x, down.z - h.z) < near + d * share * 0.4) continue;
                const far = Math.hypot(down.x - off.at.x, down.z - off.at.z);
                // (Low over the ground: away at once, down again soon, and in one picture with what hunts it.)
                const fly: OrderStep = {do: "fly", to: {...down, r: 1.5}, up: Math.min(flightUp(g.a), ESCAPE_UP_M), pace: g.a.flyCruise, dir: spinDir(g.orderId), most: Math.ceil((far / g.a.flyCruise) * 1.5 + 15), beat: "walk", over: true, off: Math.atan2(down.x - off.at.x, down.z - off.at.z)};
                const steps = [WATCHES_IT, ...off.walk, fly, ...looksBack(g)];
                // (Held up under a crown, hovering, it gets nowhere: that is no way out.)
                if (goesThrough(steps, {...g, yaw: dangerYaw(steps, g.from, h)!}, false, WATCHES_S + LOOKS_BACK_S + 1 + (off.walk.length ? 6 : 0) + (far / g.a.flyCruise) * 1.8 + 5)) return steps;
                if (++tries >= ESCAPE_TRIES) return null;
            }
        }
    }
    return null;
}

/** Each walk's way round what stands between (one that already has its way keeps it; none found: straight on, by its detours). */
function withWays(steps: OrderStep[], g: ScriptContext): OrderStep[] {
    let at: Spot = g.from;
    return steps.map((step) => {
        if (step.do !== "walk") return step;
        const via = step.via ?? wayTo(g, at, step.to)?.via ?? [];
        at = step.to;
        return via.length && !step.via ? {...step, via} : step;
    });
}

function scriptOf(plan: OrderPlan, g: ScriptContext): OrderStep[] | null {
    // (By its feet, its wings or its fins; a kind with none of them is moved by nobody.)
    if (!(g.a.walk > 0) && !flies(g) && !g.wet) return null;
    const side = orderSide(g.orderId);
    const reps = Math.max(1, plan.count || 1);
    switch (plan.kind) {
        case "none": {
            // (A refusal: no walking. Tired, it slumps, yawns and dozes. Else a clear "no": it looks at you (every viewer's
            // page turns its head to its own camera: the owner's marker is not the room's to know), turns deliberately
            // away, a sharp mind looks back over its shoulder, and it stands turned away. Cannot: a puzzled look down,
            // then round one way and the other, at a loss. The turns' lengths tell a viewer which way its head leads.)
            if (g.decision === "cannot") return [{do: "hold", s: CANNOT_HOLD_S, reps: 1, beat: "cannot"}, {do: "turn", by: side * 0.6, s: 0.8, beat: "cannot"}, {do: "turn", by: -side * 1.2, s: 1.3, beat: "cannot"}, {do: "turn", by: side * 0.6, s: 0.8, beat: "cannot"}];
            if (plan.beat === "yawn") return [{do: "hold", s: YAWN_S, reps: 1, beat: "yawn"}];
            const sharp = intelProfile(g.slug).stat >= LOOK_BACK_STAT;
            return [{do: "hold", s: FACE_S, reps: 1, beat: "face"}, {do: "turn", by: side * REFUSE_TURN, s: REFUSE_TURN_S, beat: "refuse"}, ...(sharp ? [{do: "hold", s: LOOK_BACK_S, reps: 1, beat: "look_back"} as const] : []), {do: "hold", s: REFUSE_HOLD_S, reps: 1, beat: "refuse"}];
        }
        case "routine": {
            // (It does `count` reps (the will's: at most its give-up point), then its give-up beat when it stopped short.)
            const steps = plan.act === "dive" ? diveSteps(g, reps) : routineSteps(plan, g, plan.act, reps);
            if (!steps) return null;
            const stopped = plan.give_up_at !== null && plan.give_up_at < plan.asked;
            return [...steps, ...(stopped ? giveUpBeat(plan, g) : [])];
        }
        case "stay": {
            if (plan.act === "build_nest") {
                const nest = nestTarget(g);
                const walk: OrderStep[] = nest && Math.hypot(nest.x - g.from.x, nest.z - g.from.z) > 2 ? [{do: "walk", to: {...nest, r: 1}, gait: "walk", most: 90, beat: "walk"}] : [];
                const hold = holdAct(g.slug, "build_nest", 1);
                return hold ? [...walk, hold] : null;
            }
            // (Insects caught on the wing: it flies for them.)
            if (plan.act === "hawk_insects" && g.shows && !g.shows("hawk_insects")) return flySteps(g);
            // (Its rig has no clip for one: the head's turn alone is little to see, so the whole body looks. Tests and golden pictures give no `shows`.)
            if (plan.act === "look_out" && g.shows) return watchSteps(g);
            const hold = holdAct(g.slug, plan.act, reps);
            // (lane SERVER-MENTIONS: play with a mentioned animal: it walks up to it first)
            const near = plan.act === "play" ? towardGoal(plan, g) : null;
            if (near && hold && Math.hypot(near.x - g.from.x, near.z - g.from.z) > near.r) {
                // (lane ORDER-DISTANCE: a measured walk gets the time to arrive)
                const w = aimedWalk(plan, g, near, 90, "walk");
                return [{do: "walk", to: near, gait: w.gait, most: w.most, beat: w.gait === "run" ? "run" : "walk"}, hold];
            }
            return hold ? [hold] : null;
        }
        case "alarm": {
            // (lane SERVER-MENTIONS: "warn @Duck": it goes over to it first, then calls)
            const near = towardGoal(plan, g);
            const walk: OrderStep[] = near && Math.hypot(near.x - g.from.x, near.z - g.from.z) > near.r ? [{do: "walk", to: near, gait: "run", most: aimedWalk(plan, g, near, 60, "run").most, beat: "run"}] : [];
            // (Head snaps up and it freezes, its kind's call to the others, a turn to look, a stare, and back round: the
            // herd's bunch is the scene's, keyed on the call. Where the scene knows the danger, every head turns to it.)
            return [...walk, {do: "hold", s: ALARM_ALERT_S, reps: 1, beat: "alert"}, {do: "hold", s: ALARM_CALL_S, reps: 1, beat: "alarm_call"}, {do: "turn", by: side * 0.8, s: 0.9, beat: "look"}, {do: "hold", s: ALARM_STARE_S, reps: 1, beat: "look"}, {do: "turn", by: -side * 0.8, s: 1, beat: "look"}];
        }
        case "display": {
            const threat = threatSteps(g.slug);
            const hold: OrderStep = {do: "hold", s: threat.seconds, reps: 1, beat: "threat"};
            if (plan.display === "mock_charge") {
                const bearing = g.yaw;
                const at = ringSearch({x: g.from.x + Math.sin(bearing) * 5, z: g.from.z + Math.cos(bearing) * 5}, 3, (x, z) => standable(g.a, g.facts, g.terrain.cell(x, z)));
                return at ? [{do: "walk", to: {...at, r: 0.8}, gait: "run", most: 6, beat: "run"}, hold] : [hold];
            }
            if (plan.display === "mob") return [{do: "hold", s: ALARM_CALL_S, reps: 1, beat: "alarm_call"}, hold];
            return [hold];
        }
        case "turn_back": {
            // (Lost nerve: out toward it, short of it at the first danger beat, a freeze, then back where it began.)
            const goal = towardGoal(plan, g) ?? (g.hunter ? {...g.hunter, r: 1} : null) ?? (plan.place ? placeGoal(plan.place, g) : null) ?? wanderGoal(g);
            if (!goal) return [{do: "hold", s: LOST_NERVE_S, reps: 1, beat: "lost_nerve"}];
            const d = Math.hypot(goal.x - g.from.x, goal.z - g.from.z);
            const k = Math.min(1, Math.min(NERVE_M, d * (g.hunter ? 0.3 : 0.5)) / Math.max(d, 1e-6));
            const out = {x: g.from.x + (goal.x - g.from.x) * k, z: g.from.z + (goal.z - g.from.z) * k, r: 1.2};
            return [{do: "walk", to: out, gait: "walk", most: 12, beat: "walk"}, {do: "hold", s: LOST_NERVE_S, reps: 1, beat: "lost_nerve"}, {do: "back", most: 20, beat: "walk_back"}];
        }
        case "goto":
        case "own_way": {
            // (own_way: the act of its choice, as its own kind of plan.)
            const kind: OrderPlanKind = plan.kind === "own_way" ? BUILTIN[plan.act]?.kind ?? "stay" : "goto";
            if (plan.kind === "own_way" && kind !== "goto") return scriptOf({...plan, kind, count: 1, give_up_at: null}, g);
            return gotoSteps(plan, g);
        }
    }
}

/**
 * There, then what it does there; or null: nowhere it gets to in time, and nothing that would be true of it where it stands (no
 * drinking without water). Only ever what a viewer sees happen: an order that ends here ends as "didn't work out".
 */
function gotoSteps(plan: OrderPlan, g: ScriptContext): OrderStep[] | null {
    const act = plan.act;
    const known = BUILTIN[act];
    const place = plan.place ?? known?.place;
    const gait = known?.gait ?? "walk";
    // (lane SERVER-MENTIONS: aimed at a mentioned animal the room can find: up to it, or away from it for a flight; else as before)
    const aimed = plan.kind === "goto" ? towardGoal(plan, g) : null;
    if (!aimed && act === "fly") return flySteps(g);
    if (!aimed && act === "swim") return swimSteps(g, false);
    if (!aimed && act === "dive") return diveSteps(g, Math.max(1, plan.count || 1));
    if (!aimed && act === "climb") return climbSteps(g);
    // (A butterfly, a dragonfly: everywhere by its wings.)
    const winged = flies(g) && !g.wet && g.a.walk < WINGS_BELOW;
    if (!aimed && winged && (!place || place === "me" || act === "flee")) {
        const steps = flySteps(g);
        if (steps) return place === "me" ? [...steps, LOOK_AT_YOU] : steps;
    }
    if (!aimed && place === "me") return comeSteps(g);
    const found = !aimed && place ? placeWay(place, g, gait) : null;
    const goal = aimed ?? (place ? found?.to ?? null : wanderGoal(g, wanderSpan(g.a, gait, paceFrom(g, gait))));
    const there = goal !== null && Math.hypot(goal.x - g.from.x, goal.z - g.from.z) <= goal.r;
    if (!aimed && act === "flee" && (!goal || there)) return fleeSteps(g);
    const hold = shownAct(g, act);
    if (there) return hold ? [hold] : place && !aimed && !DONE_THERE.has(act) ? thereSteps(place, g) : null;
    if (!goal && place) {
        // (No cover it could get to: it ducks where it is. In the open already, too slow for a better spot: it looks round
        // from there. Any other place out of its reach: nothing.)
        if (place === "open_ground") {
            const here = g.terrain.cell(g.from.x, g.from.z);
            if (standable(g.a, g.facts, here) && uncovered(here)) return watchSteps(g);
        }
        // (Too far for its feet, not for its wings.)
        const there = flies(g) ? placeGoal(place, g.a.walk > 0 ? g : {...g, a: {...g.a, walk: 0.01}}) : null;
        const over = there && flyTo(g, there);
        if (over) return [...over, ...(shownAct(g, act) ? [shownAct(g, act)!] : thereSteps(place, g))];
        // (No ground higher near by: up a tree, or up on its wings.)
        if (place === "high_ground") return climbSteps(g) ?? flySteps(g);
        const duck = place === "cover" ? shownAct(g, "hide") : null;
        return duck ? [duck] : null;
    }
    if (!goal) return hold ? [hold] : null;
    // (lane ORDER-DISTANCE: a measured walk to the animal it is aimed at gets the time to arrive, running if it must)
    const w = aimed ? aimedWalk(plan, g, goal, WALK_MOST_S, gait) : {most: WALK_MOST_S, gait};
    const walk: OrderStep = {do: "walk", to: goal, gait: w.gait, most: w.most, beat: w.gait === "run" ? "run" : w.gait === "stalk" ? "stalk" : "walk", ...(place && !aimed ? {must: true as const} : {}), pace: paceFrom(g, w.gait), ...(found?.way.via.length ? {via: found.way.via} : {})};
    return [walk, ...(hold ? [hold] : place && !aimed ? thereSteps(place, g) : act === "explore" ? lookRound(g) : [])];
}

/** The script's whole length when nothing stops it short (s; walks at their cap): its bound. */
export function scriptMostS(steps: readonly OrderStep[]): number {
    let s = 0;
    for (const step of steps) {
        if (step.do === "walk" || step.do === "back" || step.do === "amble" || step.do === "fly" || step.do === "swim" || step.do === "climb") s += step.most;
        else if (step.do === "spin") s += (step.turns * 2 * Math.PI) / step.rate + 2;
        else if (step.do === "jump") s += step.reps * 2.5;
        else if (step.do === "hold") s += step.s * step.reps;
        else s += step.s;
    }
    return s;
}

// MARK: The stepper

export type OrderOutcome = "done" | "void" | "timeout";

export type OrderRun = {
    orderId: string;
    plan: OrderPlan;
    steps: readonly OrderStep[];
    i: number;
    tick: number;
    /** When the step began (tick), and where the order began (for `back`). */
    stepFrom: number;
    start: {x: number; z: number};
    /** Where the step began (an amble's few steps are measured from it). */
    stepAt: {x: number; z: number};
    /** The yaw at the step's start, the last pose's yaw (a spin counts its turning from the accepted poses). */
    yaw0: number;
    yawPrev: number;
    spun: number;
    /** Reps done in this step (spin: whole turns; jump: landings). */
    done: number;
    /** A jump: in its arc, and when it landed (tick). A flight: on the wing, and when it took off (tick); how high that was (m). A swim: it was in the water. A climb: it has hold; how high its foot was. */
    aloft: boolean;
    landedAt: number;
    y0?: number;
    /** A flight: until when it goes up over what stopped it (tick). */
    hopTill?: number;
    walk: AutoPlan | null;
    phase: "run" | "settle" | "done";
    settleFrom: number;
    outcome: OrderOutcome | null;
    /** True the tick its step changed (the room then tells the viewers the new beat). */
    changed: boolean;
    /** Each finished step's reps done (a spin's whole turns, jumps landed; a hold's reps): what it really did. */
    did: number[];
    /** (lane ORDER-DISTANCE) Where the animal it is aimed at was when the order began (the room's `toward`), for the replay; absent otherwise. */
    toward?: {x: number; z: number};
    /** (Owner 2026-12-26) Who hunts it and where that was when the order began (`order-hunter.ts`), for the film; absent: no danger. */
    hunter?: {animal: string; slug: string; zone: string; d: number | null; x: number; z: number; shut?: true};
    /** A kept animal's order: a walk that does not arrive ends it, never counted as done. */
    strict?: true;
    /** Nothing of the order could be acted where it is: these are its beats of being at a loss, and it is told as not done. */
    cant?: true;
    /** `OrderWire.q`. */
    quick?: true;
};

export function newOrderRun(orderId: string, plan: OrderPlan, steps: readonly OrderStep[], from: {x: number; z: number; yaw: number}, toward?: {x: number; z: number} | null): OrderRun {
    return {orderId, plan, steps, i: 0, tick: 0, stepFrom: 0, start: {x: from.x, z: from.z}, stepAt: {x: from.x, z: from.z}, yaw0: from.yaw, yawPrev: from.yaw, spun: 0, done: 0, aloft: false, landedAt: -1, walk: null, phase: "run", settleFrom: 0, outcome: null, changed: true, did: [], ...(toward && plan.target_animal_id ? {toward: {x: toward.x, z: toward.z}} : {})};
}

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const toward = (yaw: number, amount: number): ControlInput => ({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount});

/** The step in force (null once the script is over). */
export function stepOf(run: OrderRun): OrderStep | null {
    return run.phase === "run" ? run.steps[run.i] ?? null : null;
}

/** Its wire beat now: the step's, "settle" while it settles, or "look" after a void. */
export function beatOf(run: OrderRun): {beat: OrderStepBeat; s?: number; n?: number; act?: string} {
    const step = stepOf(run);
    if (!step) return run.outcome === "void" ? {beat: "look", s: VOID_LOOK_S} : {beat: "settle", s: SETTLE_S};
    if (step.do === "hold") return {beat: step.beat, s: step.s, n: step.reps, ...(step.act ? {act: step.act} : {})};
    if (step.do === "spin") return {beat: "spin", n: step.turns};
    if (step.do === "jump") return {beat: "jump", n: step.reps};
    if (step.do === "turn" || step.do === "wobble") return {beat: step.beat, s: step.s};
    return {beat: step.beat};
}

/** Stopped by something in the air it goes up over it this long (ticks); a climber that has no hold after this long (s) won't get one. */
const FLY_HOP_TICKS = 10;
const CLIMB_ON_S = 6;
/** A flight that isn't off the ground after this long (s) won't be; it turns for home this far round its circle. */
const FLY_OFF_S = 4;
const FLY_TURN_HOME = 0.72;

/** After a void it looks round this long (s), where it is, before it is let go. */
export const VOID_LOOK_S = 2.5;

function nextStep(p: OrderRun, pose: {x: number; z: number; yaw: number}): void {
    const step = p.steps[p.i];
    p.did = [...p.did, step && step.do === "hold" ? step.reps : p.done];
    p.i++;
    p.stepFrom = p.tick;
    p.stepAt = {x: pose.x, z: pose.z};
    p.yaw0 = pose.yaw;
    p.yawPrev = pose.yaw;
    p.spun = 0;
    p.done = 0;
    p.aloft = false;
    p.landedAt = -1;
    p.walk = null;
    delete p.y0;
    delete p.hopTill;
    p.changed = true;
    if (p.i >= p.steps.length) {
        p.phase = "settle";
        p.settleFrom = p.tick;
        p.outcome = p.outcome ?? "done";
    }
}

/**
 * One tick's stick (`AUTO_DT` s) and the run after it. `pose` is the server's last accepted pose (after any correction);
 * `refused` the last pose was refused or stopped short. Pure.
 */
export function orderInput(run: OrderRun, pose: {x: number; z: number; yaw: number; y?: number; clip?: string; mode?: string}, refused: boolean): {input: ControlInput; run: OrderRun} {
    const p: OrderRun = {...run, tick: run.tick + 1, changed: false};
    if (p.phase === "settle") {
        const most = p.outcome === "void" ? VOID_LOOK_S : SETTLE_S;
        if ((p.tick - p.settleFrom) * AUTO_DT >= most) p.phase = "done";
        return {input: NO_INPUT, run: p};
    }
    if (p.phase === "done") return {input: NO_INPUT, run: p};
    // (The session's own bound, whatever the script says.)
    if (p.tick * AUTO_DT >= 180) {
        p.phase = "settle";
        p.settleFrom = p.tick;
        p.outcome = "timeout";
        p.changed = true;
        return {input: NO_INPUT, run: p};
    }
    const step = p.steps[p.i];
    const age = (p.tick - p.stepFrom) * AUTO_DT;
    let input: ControlInput = NO_INPUT;
    switch (step.do) {
        case "walk":
        case "back": {
            const goal = step.do === "walk" ? step.to : {...p.start, r: 1.2};
            const r = walkInput(p.walk, p.done, step.do === "walk" ? step.via ?? [] : [], goal, step.do === "walk" ? step.pace : undefined, pose, refused);
            p.walk = r.walk;
            p.done = r.at;
            if (r.walk.outcome !== null || age >= step.most) {
                if (step.do === "walk" && (p.strict || step.must) && Math.hypot(pose.x - step.to.x, pose.z - step.to.z) > step.to.r + 0.8) {
                    p.phase = "settle";
                    p.settleFrom = p.tick;
                    p.outcome = "timeout";
                    p.walk = null;
                    p.changed = true;
                    return {input: NO_INPUT, run: p};
                }
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            input = r.input;
            if (step.do === "walk" && step.gait === "run") input = {...input, amount: Math.min(1, input.amount / 0.8), run: true};
            if (step.do === "walk" && step.dash) input = {...input, amount: Math.min(1, input.amount / 0.8), sprint: true};
            if (step.do === "walk" && step.gait === "stalk") input = {...input, amount: Math.min(input.amount, 0.6), stalk: true};
            break;
        }
        case "spin": {
            // (Counted from the poses the server kept: a turn refused is no turn.)
            p.spun += step.dir * wrap(pose.yaw - p.yawPrev);
            p.yawPrev = pose.yaw;
            p.done = Math.floor(Math.max(p.spun, 0) / (2 * Math.PI) + 1e-6);
            const most = (step.turns * 2 * Math.PI) / step.rate * 2 + 5;
            if (p.done >= step.turns || age >= most) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            input = {...toward(pose.yaw + step.dir * step.rate * AUTO_DT, step.amount), ...(step.pivot ? {pivot: true} : {})};
            break;
        }
        case "jump": {
            const leaping = pose.clip === "leap";
            if (leaping) p.aloft = true;
            else if (p.aloft) {
                p.aloft = false;
                p.done++;
                p.landedAt = p.tick;
            }
            if (p.done >= step.reps || age >= step.reps * 4 + 3) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            // (Up again once it has stood a moment since it landed: a standing jump each time.)
            const ready = !p.aloft && (p.landedAt < 0 ? p.tick - p.stepFrom >= 3 : (p.tick - p.landedAt) * AUTO_DT >= 0.6);
            input = ready && (p.tick % 2 === 0) ? {...NO_INPUT, jump: true} : NO_INPUT;
            break;
        }
        case "fly": {
            const flying = pose.mode === "air";
            if (flying && !p.aloft) {
                p.aloft = true;
                p.y0 = pose.y ?? 0;
                p.landedAt = p.tick;
            }
            // (Down again: that was its flight. Never off the ground, or not down in time: it didn't work out.)
            if (!flying && p.aloft) {
                p.done = 1;
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            if (age >= (flying ? step.most + 20 : FLY_OFF_S)) {
                p.phase = "settle";
                p.settleFrom = p.tick;
                p.outcome = "timeout";
                p.changed = true;
                return {input: flying ? {...NO_INPUT, land: true} : NO_INPUT, run: p};
            }
            if (!flying) {
                input = {...toward(step.off ?? p.yaw0, 1), vertical: 1, takeoff: true};
                break;
            }
            const air = (p.tick - p.landedAt) * AUTO_DT;
            const far = Math.hypot(step.to.x - pose.x, step.to.z - pose.z);
            const high = (pose.y ?? 0) - (p.y0 ?? 0);
            const home = far > 0.5 ? Math.atan2(step.to.x - pose.x, step.to.z - pose.z) : pose.yaw;
            // (Stopped short in the air: up over what stands there first, then on.)
            if (refused) p.hopTill = p.tick + FLY_HOP_TICKS;
            const over = p.hopTill !== undefined && p.tick < p.hopTill;
            const round = !step.over && air < FLY_ROUND_S * FLY_TURN_HOME;
            // (As far as its glide carries it from this high: it comes down on the spot it picked, not on its way there.)
            const glide = Math.min(step.pace, 12) * 0.5 * (Math.max(high - 3, 0) / 2.5 + 1.5);
            if (!round && step.stays && far <= Math.max(1.5, step.pace * 0.3)) {
                p.done = 1;
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            if (round || (!p.done && (step.stays || far > glide))) {
                // (Up and round: the stick leads its heading round one circle. Then home, or straight over.)
                const lead = round ? wrap(p.yaw0 + step.dir * ((2 * Math.PI) / FLY_ROUND_S) * (air + 0.6)) : home;
                input = {...toward(lead, 1), vertical: over || high < step.up ? 1 : high > step.up + 2 ? -0.5 : 0, flap: true};
            } else {
                // (Down in a glide onto the open ground it picked, slower as it nears it.)
                p.done = 1;
                input = over ? {...toward(home, 0.5), vertical: 1, flap: true} : {...toward(home, Math.min(1, Math.max(0.3, far / Math.max(step.pace * 1.5, 1)))), land: true};
            }
            break;
        }
        case "climb": {
            const on = pose.mode === "climb";
            if (on && !p.aloft) {
                p.aloft = true;
                p.y0 = pose.y ?? 0;
            }
            const high = (pose.y ?? 0) - (p.y0 ?? 0);
            // (At its foot again: that was its climb.)
            if (!on && p.aloft) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            if (age >= (p.aloft ? step.most : CLIMB_ON_S)) {
                p.phase = "settle";
                p.settleFrom = p.tick;
                // (Up there past its time: it climbed. Never got hold: it didn't work out.)
                p.outcome = p.aloft ? "done" : "timeout";
                p.changed = true;
                return {input: NO_INPUT, run: p};
            }
            if (!on) {
                input = {...toward(Math.atan2(step.at.x - pose.x, step.at.z - pose.z), 0.35), feet: true, climb: p.tick % 3 === 0};
                break;
            }
            // (Up; a look from there; down.)
            if (p.done === 0 && (high >= step.up || age >= step.most * 0.45)) {
                p.done = 1;
                p.landedAt = p.tick;
            }
            if (p.done === 1 && (p.tick - p.landedAt) * AUTO_DT >= CLIMB_LOOK_S) p.done = 2;
            input = p.done === 1 ? NO_INPUT : {...NO_INPUT, vertical: p.done === 0 ? 1 : -1};
            break;
        }
        case "swim": {
            const wet = pose.mode === "paddle" || pose.mode === "swim";
            if (wet) p.aloft = true;
            const goal = p.done ? step.by : step.off;
            const far = Math.hypot(goal.x - pose.x, goal.z - pose.z);
            // (A small one's whole swim is a metre: there is nearer for it.)
            const near = Math.min(0.8, Math.hypot(step.off.x - step.by.x, step.off.z - step.by.z) * 0.25);
            if (!p.done && wet && far < near) p.done = 1;
            // (Out of the water again, by the shore it went in from: that was its swim.)
            else if (p.done && (step.afloat ? far < near : !wet && far < 1.5)) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            if (age >= step.most) {
                // (It swam, and is still in: told as done. It never got in: it didn't work out.)
                if (p.aloft) {
                    p.done = 1;
                    nextStep(p, pose);
                } else {
                    p.phase = "settle";
                    p.settleFrom = p.tick;
                    p.outcome = "timeout";
                    p.changed = true;
                }
                return {input: NO_INPUT, run: p};
            }
            input = {...toward(Math.atan2(goal.x - pose.x, goal.z - pose.z), 1), vertical: step.under && wet ? (p.done ? 1 : -1) : 0, dive: step.under && !p.done && wet};
            break;
        }
        case "hold":
            if (age >= step.s * step.reps) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            break;
        case "turn": {
            if (age >= step.s) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            const want = wrap(p.yaw0 + step.by * ease((age + AUTO_DT) / step.s));
            if (Math.abs(wrap(want - pose.yaw)) > 0.01) input = {...toward(want, TURN_AMOUNT), pivot: true};
            break;
        }
        case "wobble": {
            if (age >= step.s) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            // (It cannot stop at once: the spin runs on, slowing, for `DIZZY_OVERRUN_S`. Then lurches: the first out of the
            // turn (flung wide), each a misstep off its line and a catch, smaller as it comes out of it. Then it stands:
            // the stumble or the sit and the shake are drawn, `orderLeanAt`.)
            if (age < DIZZY_OVERRUN_S) {
                const u = age / DIZZY_OVERRUN_S;
                input = {...toward(wrap(pose.yaw + step.dir * step.rate * AUTO_DT * (1 - u)), 0.08), pivot: true};
            } else if (age < DIZZY_DOWN_AT) {
                const k = Math.floor((age - DIZZY_OVERRUN_S) / DIZZY_LURCH_S);
                const u = (age - DIZZY_OVERRUN_S) / DIZZY_LURCH_S - k;
                const lurch = k % 2 === 0 ? -step.dir : step.dir;
                const line = p.yaw0 + step.dir * step.rate * DIZZY_OVERRUN_S * 0.5;
                if (u < 0.55) input = toward(wrap(line + lurch * LURCH_TURN), LURCH_AMOUNT * (1 - 0.2 * k));
            }
            break;
        }
        case "amble": {
            // (A few slow steps the way it faces now: measured from where the step began; a refused step ends it.)
            const gone = Math.hypot(pose.x - p.stepAt.x, pose.z - p.stepAt.z);
            if (gone >= step.m || age >= step.most || (refused && age > 0.5)) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            input = toward(p.yaw0, step.amount);
            break;
        }
    }
    return {input, run: p};
}

/** A void from the engine (its order no longer stands): it stops where it is and looks round, then is let go. */
export function voidOrder(run: OrderRun): OrderRun {
    if (run.phase !== "run") return run;
    return {...run, phase: "settle", settleFrom: run.tick, outcome: "void", walk: null, changed: true};
}

// MARK: The wire (joined / presence `order`), and what viewers draw from it

export function wireOrder(run: OrderRun, at: number): OrderWire {
    const b = beatOf(run);
    return {id: run.orderId, kind: run.plan.kind, act: run.plan.act, beat: b.beat, at, ...(b.s !== undefined ? {s: Math.round(b.s * 100) / 100} : {}), ...(b.n !== undefined ? {n: b.n} : {}), ...(b.act !== undefined && b.act !== run.plan.act ? {a: b.act} : {}), ...(run.quick ? {q: 1 as const} : {})};
}

const cycle = (steps: ReadonlyArray<{clips: readonly string[]; seconds: number}>, total: number, age: number): readonly string[] | null => {
    if (!(total > 0) || age < 0) return null;
    let at = age % total;
    for (const step of steps) {
        if (at < step.seconds) return step.clips;
        at -= step.seconds;
    }
    return steps[steps.length - 1]?.clips ?? null;
};

/**
 * What its rig plays `age` seconds into the beat (the first clip it has of the list; none: its gait and idle, so a rig
 * that lacks one falls back gracefully), or null: its gait from the pose (walks, spins, turns, lurches, jumps). Pure:
 * the wire, the kind and the age. Every viewer draws the same. (The scene's rigs have few of these: a zebra `call`,
 * `scan`, `graze`, `sleep_stand`; an otter `lie`, `shake_off`; a dog or a lion `sit`, `lie`; a lion `yawn`. The rest
 * of each beat is drawn by `orderLeanAt`, on every rig.)
 */
export function orderClipsAt(w: Pick<OrderWire, "beat" | "act" | "s" | "n" | "a">, slug: string, age: number): readonly string[] | null {
    if (age < 0) return null;
    const n = Math.max(1, w.n ?? 1);
    switch (w.beat) {
        case "acts": {
            const steps = actSteps(slug, w.a ?? w.act);
            if (!steps || age >= steps.seconds * n + steps.lead) return null;
            return cycle(steps.steps, steps.seconds, age);
        }
        case "threat": {
            const t = threatSteps(slug);
            return age < t.seconds ? cycle(t.steps, t.seconds, age) : null;
        }
        case "dizzy":
            // (Its stagger is its gait under the lurches; then down a moment (a sit or a flop where its rig has one),
            // then shaking it off (a wet-dog shake where it has one).)
            if (age < DIZZY_DOWN_AT) return ["stagger", "wobble"];
            if (age < DIZZY_SHAKE_AT) return ["stumble", "sit", "lie"];
            return ["shake_off", "shake"];
        case "yawn":
            if (age < YAWN_SLUMP_S) return null;
            if (age < YAWN_DOZE_AT) return ["yawn", "stretch"];
            return ["lie", "sleep_stand", "rest", "sleep"];
        case "bored":
            // (The look away is its turn; once it has wandered off, it gets on with its own day: grazing, grooming.)
            return w.n !== undefined ? ["graze", "browse", "eat", "groom", "idle"] : null;
        case "cannot":
            return w.n !== undefined ? ["idle"] : null;
        case "alert":
        case "look":
            // (Frozen, head up: its idle under the head's look, never a scan that would wag the head about.)
            return ["alert", "idle"];
        case "alarm_call":
            return ["alarm", "call"];
        case "lost_nerve":
            return ["freeze", "crouch", "scan"];
        default:
            return null;
    }
}

/**
 * A head's look for an order beat: yaw (+ its left) and pitch (+ up) relative to its body, its weight; `camera`: at the
 * viewer. The scene eases the look at its head's rate (no snap between beats); `shake` (rad of yaw) is added on top
 * unsmoothed: a head shake is quicker than any look.
 */
export type OrderHead = {yaw: number; pitch: number; weight: number; camera?: boolean; shake?: number};

/**
 * What a viewer draws on the body for an order beat: its roll (rad, + its right side down), pitch (rad, + nose down),
 * a drawn sway to its side (body lengths, + its left), and its head's look (null: its own).
 */
/** `settle`: ordered to sleep, it takes its sleep posture though it is awake to the hour (`sleep.ts`). */
export type OrderLean = {roll: number; pitch: number; side: number; head: OrderHead | null; settle?: "sleep"; over?: OrderOver};

/**
 * It rolls on the ground: how far its body is turned over (`k`, 0 to 1) and for how long it has been at it (`t`, s). Its rig's clip
 * only pedals the legs as it lies; the scene turns the body over by the wild one's own numbers (`behaviour-blocks.ts` roll,
 * dust_bathe, wallow), and only on that clip, never on its feet. (26 Dec 2026: told to roll over, an animal lay down and got up again.)
 */
export type OrderOver = {k: number; t: number};

/** The clips a body turns over on. */
const ROLLS: ReadonlySet<string> = new Set(["roll", "dust_bathe", "wallow"]);
/** Lying first (s), then over in this long, and back on its belly before it gets up. */
const OVER_AFTER_S = 1.4;
const OVER_IN_S = 0.7;
const OVER_OUT_S = 0.5;

/** How far over it is `age` seconds into its beat; null: nothing it does now rolls. Pure, as `orderClipsAt`. */
export function orderOverAt(w: Pick<OrderWire, "beat" | "act" | "n" | "a">, slug: string, age: number): OrderOver | null {
    if (w.beat !== "acts" || age < 0) return null;
    const act = actSteps(slug, w.a ?? w.act);
    if (!act || !act.steps.some((step) => ROLLS.has(step.clips[0]))) return null;
    const end = act.seconds * Math.max(1, w.n ?? 1) + act.lead;
    if (age >= end) return null;
    // (One that only rolls goes on from one time to the next; with more to do, each roll by itself.)
    let from = 0;
    let to = end;
    if (act.steps.length > 1) {
        from = Math.floor(age / act.seconds) * act.seconds;
        const step = act.steps.find((s) => age < from + s.seconds || ((from += s.seconds), false));
        if (!step || !ROLLS.has(step.clips[0])) return null;
        to = Math.min(from + step.seconds, end);
    }
    const t = age - from - OVER_AFTER_S;
    return {k: ease(t / OVER_IN_S) * ease((to - age) / OVER_OUT_S), t: Math.max(t, 0)};
}

/** A look out, where it stands: its head sweeps from side to side (rad, and seconds a sweep there and back). */
export const LOOK_OUT_YAW = 1;
export const LOOK_OUT_SWEEP_S = 3.2;

const STILL: OrderLean = Object.freeze({roll: 0, pitch: 0, side: 0, head: null}) as OrderLean;
const bump = (t: number) => (t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t));
const lean = (roll: number, pitch: number, head: OrderHead | null, side = 0): OrderLean => ({roll, pitch, side, head});

/** Spin: its lean into the turn (rad) and its head's turn into it (rad, a tail chase's look). */
export const SPIN_LEAN = 0.1;
export const SPIN_HEAD = 0.5;

/**
 * Its body's lean and head `age` seconds into the beat (added to the drawn pose), from the wire alone (its id seeds which
 * way it spins and turns, as the room's script). Pure; every viewer draws the same body (a `camera` look is the head's
 * only per-viewer part).
 * - spin: leaning into the turn, head turned in and a little down;
 * - dizzy: the spin's lean running out, then a lurch each side (rolled toward it, swayed out, head low and swinging the
 *   other way), a stumble (the forequarters buckle: nose down, rolled), head hanging, then a head shake;
 * - yawn: a slump (nose down, a sag), the head lifted for the yawn, then down for a doze;
 * - face: looks at you; refuse: head leads the turn away, then low; look_back: over its shoulder (the scene clamps it);
 * - cannot: a puzzled tilt looking down, then its head leading each look round;
 * - bored: head away further than the body; wander_off: head low;
 * - alert: head snaps up (in ~0.15 s), nose up; alarm_call, look: head up.
 */
export function orderLeanAt(w: Pick<OrderWire, "beat" | "s" | "n"> & {id?: string; act?: string; a?: string}, age: number): OrderLean {
    if (age < 0) return STILL;
    const id = w.id ?? "";
    // (The beat's own act: a look out at the end of a walk up high is one too.)
    const act = w.a ?? w.act;
    if (w.beat === "acts" && act === "look_out") return lean(0, 0, {yaw: orderSide(id) * LOOK_OUT_YAW * Math.sin((age / LOOK_OUT_SWEEP_S) * 2 * Math.PI), pitch: 0.12 * ease(age / 0.4), weight: ease(age / 0.4)});
    if (w.beat === "acts" && act === "sleep") return {...STILL, settle: "sleep"};
    switch (w.beat) {
        case "spin": {
            const dir = spinDir(id);
            const k = ease(age / 0.6);
            return lean(-dir * SPIN_LEAN * k, 0.04 * k, {yaw: dir * SPIN_HEAD * k, pitch: -0.12 * k, weight: 1});
        }
        case "dizzy": {
            const s = w.s ?? DIZZY_S;
            if (age >= s) return STILL;
            const dir = spinDir(id);
            if (age < DIZZY_OVERRUN_S) {
                const u = age / DIZZY_OVERRUN_S;
                return lean(-dir * SPIN_LEAN * (1 - u), 0.04 + 0.02 * u, {yaw: dir * SPIN_HEAD * (1 - u), pitch: -0.12 - 0.18 * u, weight: 1});
            }
            if (age < DIZZY_DOWN_AT) {
                const k = Math.floor((age - DIZZY_OVERRUN_S) / DIZZY_LURCH_S);
                const u = (age - DIZZY_OVERRUN_S) / DIZZY_LURCH_S - k;
                const side = k % 2 === 0 ? -dir : dir;
                const fall = bump(Math.min(u / 0.8, 0.999));
                const amp = 1 - 0.18 * k;
                return lean(-side * 0.24 * amp * fall, 0.06, {yaw: -side * 0.32 * fall, pitch: -0.3, weight: 1}, side * 0.07 * amp * fall);
            }
            if (age < DIZZY_SHAKE_AT) {
                // (The last lurch's side: the stumble goes down that way.)
                const last = (DIZZY_LURCHES - 1) % 2 === 0 ? -dir : dir;
                const t = age - DIZZY_DOWN_AT;
                const b = bump(t / 0.7);
                return lean(-last * 0.18 * b, 0.06 + 0.16 * b, {yaw: -last * 0.2 * b, pitch: -0.25, weight: 1}, last * 0.05 * b);
            }
            const t = age - DIZZY_SHAKE_AT;
            const f = 1 - ease(t / Math.max(s - DIZZY_SHAKE_AT, 0.1));
            const osc = Math.sin(t * 2 * Math.PI * 3.5);
            return lean(0.05 * osc * f, 0.04 * f, {yaw: 0, pitch: -0.2 * f, weight: 1, shake: 0.4 * osc * f});
        }
        case "yawn": {
            const s = w.s ?? YAWN_S;
            if (age >= s) return STILL;
            if (age < YAWN_SLUMP_S) {
                const k = ease(age / 0.8);
                return lean(0, 0.08 * k, {yaw: 0, pitch: -0.35 * k, weight: 1});
            }
            if (age < YAWN_DOZE_AT) {
                const up = bump((age - YAWN_SLUMP_S) / (YAWN_DOZE_AT - YAWN_SLUMP_S));
                return lean(0, 0.08 - 0.12 * up, {yaw: 0, pitch: -0.35 + 0.8 * up, weight: 1});
            }
            const k = ease((age - YAWN_DOZE_AT) / 1.2);
            return lean(0, 0.06 * k + 0.08 * (1 - k), {yaw: 0, pitch: -0.35 - 0.1 * k, weight: 1});
        }
        case "face":
            return lean(0, -0.03 * ease(age / 0.35), {yaw: 0, pitch: 0.05, weight: ease(age / 0.35), camera: true});
        case "refuse": {
            const side = orderSide(id);
            if (w.n !== undefined) return lean(0, 0.04, {yaw: side * 0.2, pitch: -0.15, weight: 1});
            return lean(0, 0.03, {yaw: side * 0.5 * ease(age / 0.5), pitch: -0.12, weight: 1});
        }
        case "look_back": {
            const side = orderSide(id);
            const s = w.s ?? LOOK_BACK_S;
            const e = ease(age / 0.35) * (1 - ease((age - (s - 0.35)) / 0.35));
            return lean(0, 0.02, {yaw: -side * 1.5 * e, pitch: 0.05, weight: 1});
        }
        case "cannot": {
            const side = orderSide(id);
            if (w.n !== undefined) return lean(side * 0.07 * ease(age / 0.4), 0.02, {yaw: 0, pitch: -0.3, weight: 1});
            const way = (w.s ?? 1) < 1 ? side : -side;
            return lean(way * 0.05, 0, {yaw: way * 0.55, pitch: 0.05, weight: 1});
        }
        case "bored": {
            const side = orderSide(id);
            if (w.n !== undefined) return STILL;
            return lean(0, 0.02, {yaw: side * 0.45 * ease(age / 0.6), pitch: -0.05, weight: 1});
        }
        case "wander_off": {
            const side = orderSide(id);
            return lean(0, 0.03, {yaw: side * 0.2, pitch: -0.12, weight: 1});
        }
        case "alert": {
            const snap = Math.min(age / 0.15, 1);
            return lean(0, -0.06 * snap, {yaw: 0, pitch: 0.4 * snap, weight: 1});
        }
        case "alarm_call":
            return lean(0, -0.05, {yaw: 0, pitch: 0.3, weight: 0.7});
        case "look":
            return lean(0, -0.04, {yaw: 0, pitch: 0.2, weight: 1});
        case "lost_nerve":
            return lean(0, 0.05 * ease(age / 0.3), {yaw: 0, pitch: -0.1, weight: 1});
        default:
            return STILL;
    }
}

/** The scene-only herd bunch lasts this long from the alarm call (s). */
export const BUNCH_S = 20;
