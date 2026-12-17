/**
 * Orders (open-ended animal commands from chat; ~/AnimalDex-work/animal-commands/DESIGN.md §7, lane orders-scene): how an
 * animal ACTS OUT the Will engine's decision on the Ark, for every viewer. The chat judges the order (pure code, no model)
 * and stores it (`voyage_animal_orders`, its `plan`); ark-control claims it (`ark_live_order_claim_v1`) and runs it as an
 * autopilot session (the same room session as bond-live's intents: no socket, the page's own mover, the same
 * `validatePose`, the same quota, the anonymous "Voyager" label, a human's ticket always takes over).
 *
 * - **The script** (`orderScript`): the plan (lane will's `Plan`: goto | routine | stay | alarm | turn_back | own_way |
 *   display | none) turned into a short list of steps, each a stick the planner holds:
 *   - `walk` to a goal (the intents' goals: water, den, cover, high ground, open ground, its group; `me` and the town's
 *     edge have no goal the room knows: none);
 *   - `spin` turns in place in circles (a yaw ramp at its own gait clip, slow), counted from the server's accepted poses;
 *   - `jump` its kind's standing jump (`jump.ts`), counted by its landings;
 *   - `hold` stands where it is while every viewer plays the beat's clips (`orderClipsAt`), for a catalog act its steps
 *     (`behaviours.ts`), counted reps;
 *   - `turn` turns in place by an angle (a refusal's turn-away, a bored look-away, an alarm's look round);
 *   - `wobble` a dizzy stagger: short lurches either side;
 *   - `back` walks back to where the order began (lost nerve).
 *   A counted routine stops at `give_up_at` EXACTLY (the will's number) with its give-up beat: dizzy (a stagger),
 *   yawn (tired: a yawn, then down), bored (a look away).
 * - **The beats on the wire** (`OrderWire`, on the session's `joined` and `presence` frames): the order's id, kind, act,
 *   the step's beat, when it began (the room's clock, epoch ms) and its length and reps. Every viewer draws the beat's
 *   clips from these alone (`orderClipsAt`, `orderLeanAt`), so every viewer draws the same thing at the same moment;
 *   scene-only beats (the herd's bunch, a refusal's look) are keyed on the order id and that shared clock.
 *
 * **Deterministic:** the script is a pure function of the plan, the terrain, the start, the home and the order id (its
 * seeded choices: which way it turns, where a wander goes); the stepper a pure function of the script, the poses and the
 * tick count. No clock, no Math.random. Pure.
 */

import {AUTO_DT, autoInput, newPlan, ringSearch, standable, autopilotGoal, nestTarget, type AutoPlan, type GoalContext} from "@/ark-control/autopilot";
import {behavioursOf, contestDisplayOf, courtDisplayOf, PLAY_ID, type KindBehaviour} from "@/ark-control/behaviours";
import {jumpOf} from "@/ark-control/jump";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import type {IslandId} from "@/ark-control/islands";
import {CELL, type TerrainCell} from "@/ark-control/terrain";

// MARK: The will's plan (lane will, `_shared/ark-will/types.ts` Plan), as the claim hands it over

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
    if (r.display === "threaten" || r.display === "mock_charge" || r.display === "mob") plan.display = r.display;
    if (r.turn_back === true) plan.turn_back = true;
    return plan;
}

/**
 * One claimed order (`ark_live_order_claim_v1`, the orders-scene amendment for orders-db): its row id, who and which
 * animal (the user id stays in ark-control, as tickets already do: never on the wire), the ticket's nonce, and what to
 * act. `decision` refuse / cannot rows come too (born settled), for their short refusal beat.
 */
export type OrderClaim = {orderId: string; userId: string; animalId: string; island: IslandId; nonce: string; slot: number | null; slotRank: number | null; speciesProfileId: string | null; decision: OrderDecision; layer: "engine" | "scene"; plan: OrderPlan};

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
    fight: {kind: "display"}, approach: {kind: "goto"}, hunt: {kind: "goto", gait: "stalk"}, court: {kind: "display"}, challenge: {kind: "display"},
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
    roll: [{clips: ["roll", "dust_bathe", "lie"], seconds: 2}],
    jump: [{clips: ["leap", "hop"], seconds: 1.2}],
    stay: [{clips: ["idle"], seconds: 4}],
    stay_apart: [{clips: ["scan", "idle"], seconds: 4}],
    welcome: [{clips: ["call", "idle"], seconds: 3}],
    not_now_mate: [{clips: ["display", "threat"], seconds: 3}],
    build_nest: [{clips: ["dig", "place", "pick_up"], seconds: 5}],
    hide: [{clips: ["crouch", "freeze", "rest"], seconds: 3}],
    hunt: [{clips: ["crouch", "scan"], seconds: 2.5}]
};

/** Its kind's catalog act by id (signature, play, defence; courtship and contest displays), or null. */
export function catalogAct(slug: string, id: string): KindBehaviour | null {
    const court = courtDisplayOf(slug);
    if (court.id === id) return court;
    const contest = contestDisplayOf(slug);
    if (contest.id === id) return contest;
    return behavioursOf(slug).find((b) => b.id === id) ?? null;
}

/** An act's steps where it stands: its kind's own (catalog) first, then the builtin table; null: none known. */
export function actSteps(slug: string, act: string): {steps: ReadonlyArray<{clips: readonly string[]; seconds: number}>; seconds: number} | null {
    const own = catalogAct(slug, act) ?? (act === "play" ? catalogAct(slug, PLAY_ID) : null);
    if (own) return {steps: own.steps, seconds: own.seconds};
    const steps = BUILTIN_CLIPS[act];
    return steps ? {steps, seconds: steps.reduce((sum, s) => sum + s.seconds, 0)} : null;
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
    | {do: "walk"; to: {x: number; z: number; r: number}; gait: "walk" | "run" | "stalk"; most: number; beat: OrderStepBeat}
    | {do: "spin"; turns: number; dir: 1 | -1; rate: number; amount: number; beat: "spin"}
    | {do: "jump"; reps: number; beat: "jump"}
    | {do: "hold"; s: number; reps: number; beat: OrderStepBeat; act?: string}
    | {do: "turn"; by: number; s: number; beat: OrderStepBeat}
    | {do: "wobble"; s: number; beat: "dizzy"}
    | {do: "back"; most: number; beat: "walk_back"};

/** Seconds at most a counted routine runs in all (the session's own cap is `AUTOPILOT_MAX_S`). */
export const ORDER_ROUTINE_MOST_S = 120;
/** A spin's turn: about this long a turn at most (s), never faster than its kind's turn rate allows. */
export const SPIN_TURN_S = 1.4;
/** The stick a spin holds: just over the mover's "moving" bar, so it turns at its gait clip almost in place. */
export const SPIN_AMOUNT = 0.06;
/** A spin's own speed over the ground at least (m/s): its walk clip plays (the scene's "moving" bar is 0.05). */
export const SPIN_SPEED_M_S = 0.1;
/** A circle's stick: a slow walk round a small ring. */
export const CIRCLE_AMOUNT = 0.3;
/** A turn in place's stick (as `SPIN_AMOUNT`). */
const TURN_AMOUNT = 0.055;
export const DIZZY_S = 3.2;
export const YAWN_S = 4.5;
export const BORED_S = 3.5;
export const REFUSE_S = 3;
export const ALARM_ALERT_S = 1.2;
export const ALARM_CALL_S = 3;
export const ALARM_LOOK_S = 3;
export const LOST_NERVE_S = 2.2;
export const SETTLE_S = 1;
/** How far a wander goes (m), and a lost nerve's walk out at most. */
const WANDER_M = [12, 22] as const;
const NERVE_M = 10;

/** A unit in [0, 1) from text (FNV-1a): the order's seeded choices, the same on every server and every page. */
export function orderUnit(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h / 0x100000000;
}

export type ScriptContext = GoalContext & {slug: string; orderId: string; decision: OrderDecision; yaw: number};

const uncovered = (cell: TerrainCell) => !(cell.canopy !== undefined && Number.isFinite(cell.canopy) && cell.canopy > cell.height + 1) && (cell.flags & CELL.CLIMB) === 0;

/** The highest ground it can stand on within reach of where it is (a look-out), sampled in a fixed order. */
function highGround(g: GoalContext, reach = 40): {x: number; z: number} | null {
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
            const at = ringSearch(g.from, 40, (x, z) => {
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

/** A seeded wander from where it is: a bearing and a distance from the order id, onto ground it can stand on. */
function wanderGoal(g: ScriptContext, most = WANDER_M[1], least = WANDER_M[0]): {x: number; z: number; r: number} | null {
    const u = orderUnit(`wander|${g.orderId}`);
    const v = orderUnit(`far|${g.orderId}`);
    const bearing = u * 2 * Math.PI;
    const d = least + (most - least) * v;
    const at = {x: g.from.x + Math.sin(bearing) * d, z: g.from.z + Math.cos(bearing) * d};
    const stand = (x: number, z: number) => standable(g.a, g.facts, g.terrain.cell(x, z));
    const near = ringSearch(at, 8, stand);
    return near ? {...near, r: 1.5} : null;
}

/** Its hold of an act where it stands, `reps` times, capped so the whole stays in `ORDER_ROUTINE_MOST_S`. */
function holdAct(slug: string, act: string, reps: number): OrderStep | null {
    const steps = actSteps(slug, act);
    if (!steps || !(steps.seconds > 0)) return null;
    const most = Math.max(1, Math.floor(ORDER_ROUTINE_MOST_S / steps.seconds));
    const n = Math.max(1, Math.min(reps, most));
    return {do: "hold", s: steps.seconds, reps: n, beat: "acts", act};
}

/** The give-up beat at `give_up_at` (the will's): dizzy staggers, tired yawns and goes down, bored looks away. */
function giveUpBeat(plan: OrderPlan, g: ScriptContext): OrderStep[] {
    const side = orderUnit(`side|${g.orderId}`) < 0.5 ? -1 : 1;
    switch (plan.beat) {
        case "dizzy":
            return [{do: "wobble", s: DIZZY_S, beat: "dizzy"}];
        case "yawn":
            return [{do: "hold", s: YAWN_S, reps: 1, beat: "yawn"}];
        case "bored":
            return [{do: "turn", by: side * 1.6, s: 1.5, beat: "bored"}, {do: "hold", s: BORED_S - 1.5, reps: 1, beat: "bored"}];
        default:
            return [];
    }
}

/** A counted routine: spin (in place), circle (a small ring), jump (its standing jump), or any act's clips n times. */
function routineSteps(plan: OrderPlan, g: ScriptContext, act: string, n: number): OrderStep[] | null {
    const dir: 1 | -1 = orderUnit(`spin|${g.orderId}`) < 0.5 ? -1 : 1;
    const rate = Math.min(g.a.turnRate * 0.85, (2 * Math.PI) / SPIN_TURN_S);
    // (Its stick just over what makes it move at its gait (~0.1 m/s, over the scene's 0.05 "moving" bar), so it turns at
    // its walk clip almost on the spot: a 0.03 m ring for an otter, 0.09 m for a zebra.)
    const amount = act === "circle" ? CIRCLE_AMOUNT : Math.min(0.5, Math.max(SPIN_AMOUNT, SPIN_SPEED_M_S / Math.max(g.a.walk, 0.05)));
    if (act === "spin" || act === "circle") return [{do: "spin", turns: n, dir, rate: act === "circle" ? rate * 0.6 : rate, amount, beat: "spin"}];
    if (act === "jump" && jumpOf(g.a)) return [{do: "jump", reps: n, beat: "jump"}];
    const hold = holdAct(g.slug, act, n);
    return hold ? [hold] : null;
}

/**
 * The plan as steps, or null: nothing this room can act for it (no goal it can reach, no clips its kind has). Pure:
 * the plan, the terrain, where it is and its home, and the order id's seeded choices.
 */
export function orderScript(plan: OrderPlan, g: ScriptContext): OrderStep[] | null {
    if (g.a.canFly && !g.a.walk) return null;
    if (!(g.a.walk > 0)) return null;
    const side = orderUnit(`side|${g.orderId}`) < 0.5 ? -1 : 1;
    const reps = Math.max(1, plan.count || 1);
    switch (plan.kind) {
        case "none": {
            // (A refusal: no walking. Tired, it yawns; else it turns away from the one asking (the owner's marker is not
            // the room's to know), holds, and looks back a little. Cannot: it looks round, at a loss.)
            if (g.decision === "cannot") return [{do: "turn", by: side * 0.6, s: 0.8, beat: "cannot"}, {do: "turn", by: -side * 1.2, s: 1.2, beat: "cannot"}, {do: "turn", by: side * 0.6, s: 0.8, beat: "cannot"}];
            if (plan.beat === "yawn") return [{do: "hold", s: YAWN_S, reps: 1, beat: "yawn"}];
            return [{do: "turn", by: side * 1.7, s: 1.2, beat: "refuse"}, {do: "hold", s: REFUSE_S - 1.2, reps: 1, beat: "refuse"}, {do: "turn", by: -side * 0.5, s: 0.8, beat: "refuse"}];
        }
        case "routine": {
            // (It does `count` reps (the will's: at most its give-up point), then its give-up beat when it stopped short.)
            const steps = routineSteps(plan, g, plan.act, reps);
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
            const hold = holdAct(g.slug, plan.act, reps);
            return hold ? [hold] : null;
        }
        case "alarm":
            // (Alert, its kind's call to the others, a look round: the herd's bunch is the scene's, keyed on this beat.)
            return [{do: "hold", s: ALARM_ALERT_S, reps: 1, beat: "alert"}, {do: "hold", s: ALARM_CALL_S, reps: 1, beat: "alarm_call"}, {do: "turn", by: side * 0.9, s: ALARM_LOOK_S / 2, beat: "look"}, {do: "turn", by: -side * 0.9, s: ALARM_LOOK_S / 2, beat: "look"}];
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
            const goal = (plan.place ? placeGoal(plan.place, g) : null) ?? wanderGoal(g);
            if (!goal) return [{do: "hold", s: LOST_NERVE_S, reps: 1, beat: "lost_nerve"}];
            const d = Math.hypot(goal.x - g.from.x, goal.z - g.from.z);
            const k = Math.min(1, Math.min(NERVE_M, d * 0.5) / Math.max(d, 1e-6));
            const out = {x: g.from.x + (goal.x - g.from.x) * k, z: g.from.z + (goal.z - g.from.z) * k, r: 1.2};
            return [{do: "walk", to: out, gait: "walk", most: 12, beat: "walk"}, {do: "hold", s: LOST_NERVE_S, reps: 1, beat: "lost_nerve"}, {do: "back", most: 20, beat: "walk_back"}];
        }
        case "goto":
        case "own_way": {
            const act = plan.act;
            const known = BUILTIN[act];
            // (own_way: the act of its choice, as its own kind of plan.)
            const kind: OrderPlanKind = plan.kind === "own_way" ? known?.kind ?? "stay" : "goto";
            if (plan.kind === "own_way" && kind !== "goto") return orderScript({...plan, kind, count: 1, give_up_at: null}, g);
            const place = plan.place ?? known?.place;
            const gait = known?.gait ?? "walk";
            const goal = place ? placeGoal(place, g) : wanderGoal(g);
            if (!goal || Math.hypot(goal.x - g.from.x, goal.z - g.from.z) <= goal.r) {
                // (Nowhere to walk: an act it can do where it stands is still done; else nothing.)
                const hold = holdAct(g.slug, act, 1);
                return hold && place !== "me" && place !== "town_edge" ? [hold] : null;
            }
            const arrive = holdAct(g.slug, act, 1);
            return [{do: "walk", to: goal, gait, most: 120, beat: gait === "run" ? "run" : gait === "stalk" ? "stalk" : "walk"}, ...(arrive ? [arrive] : [])];
        }
    }
}

/** The script's whole length when nothing stops it short (s; walks at their cap): its bound. */
export function scriptMostS(steps: readonly OrderStep[]): number {
    let s = 0;
    for (const step of steps) {
        if (step.do === "walk" || step.do === "back") s += step.most;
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
    /** The yaw at the step's start, the last pose's yaw (a spin counts its turning from the accepted poses). */
    yaw0: number;
    yawPrev: number;
    spun: number;
    /** Reps done in this step (spin: whole turns; jump: landings). */
    done: number;
    /** A jump: in its arc, and when it landed (tick). */
    aloft: boolean;
    landedAt: number;
    walk: AutoPlan | null;
    phase: "run" | "settle" | "done";
    settleFrom: number;
    outcome: OrderOutcome | null;
    /** True the tick its step changed (the room then tells the viewers the new beat). */
    changed: boolean;
    /** Each finished step's reps done (a spin's whole turns, jumps landed; a hold's reps): what it really did. */
    did: number[];
};

export function newOrderRun(orderId: string, plan: OrderPlan, steps: readonly OrderStep[], from: {x: number; z: number; yaw: number}): OrderRun {
    return {orderId, plan, steps, i: 0, tick: 0, stepFrom: 0, start: {x: from.x, z: from.z}, yaw0: from.yaw, yawPrev: from.yaw, spun: 0, done: 0, aloft: false, landedAt: -1, walk: null, phase: "run", settleFrom: 0, outcome: null, changed: true, did: []};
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

/** After a void it looks round this long (s), where it is, before it is let go. */
export const VOID_LOOK_S = 2.5;

function nextStep(p: OrderRun, pose: {x: number; z: number; yaw: number}): void {
    const step = p.steps[p.i];
    p.did = [...p.did, step && step.do === "hold" ? step.reps : p.done];
    p.i++;
    p.stepFrom = p.tick;
    p.yaw0 = pose.yaw;
    p.yawPrev = pose.yaw;
    p.spun = 0;
    p.done = 0;
    p.aloft = false;
    p.landedAt = -1;
    p.walk = null;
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
export function orderInput(run: OrderRun, pose: {x: number; z: number; yaw: number; clip?: string; mode?: string}, refused: boolean): {input: ControlInput; run: OrderRun} {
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
            const to = step.do === "walk" ? step.to : {...p.start, r: 1.2};
            p.walk ??= newPlan({intent: "order", x: to.x, z: to.z, r: to.r}, pose);
            const r = autoInput(p.walk, pose, refused);
            p.walk = r.plan;
            if (r.plan.outcome !== null || age >= step.most) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            input = r.input;
            if (step.do === "walk" && step.gait === "run") input = {...input, amount: Math.min(1, input.amount / 0.8), run: true};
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
            input = toward(pose.yaw + step.dir * step.rate * AUTO_DT, step.amount);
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
            if (Math.abs(wrap(want - pose.yaw)) > 0.01) input = toward(want, TURN_AMOUNT);
            break;
        }
        case "wobble": {
            if (age >= step.s) {
                nextStep(p, pose);
                return {input: NO_INPUT, run: p};
            }
            // (Lurches either way, each ~0.6 s, slower as it comes out of it; the last 0.8 s it stands.)
            if (age < step.s - 0.8) {
                const k = Math.floor(age / 0.6);
                const side = k % 2 === 0 ? 1 : -1;
                const amount = 0.16 * (1 - age / step.s) + 0.06;
                input = toward(wrap(p.yaw0 + side * 0.55), amount);
            }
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
    return {id: run.orderId, kind: run.plan.kind, act: run.plan.act, beat: b.beat, at, ...(b.s !== undefined ? {s: Math.round(b.s * 100) / 100} : {}), ...(b.n !== undefined ? {n: b.n} : {}), ...(b.act !== undefined && b.act !== run.plan.act ? {a: b.act} : {})};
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
 * that lacks one falls back gracefully), or null: its gait from the pose (walks, spins, jumps). Pure: the wire, the
 * kind and the age. Every viewer draws the same.
 */
export function orderClipsAt(w: Pick<OrderWire, "beat" | "act" | "s" | "n" | "a">, slug: string, age: number): readonly string[] | null {
    if (age < 0) return null;
    const n = Math.max(1, w.n ?? 1);
    switch (w.beat) {
        case "acts": {
            const steps = actSteps(slug, w.a ?? w.act);
            if (!steps || age >= steps.seconds * n) return null;
            return cycle(steps.steps, steps.seconds, age);
        }
        case "threat": {
            const t = threatSteps(slug);
            return age < t.seconds ? cycle(t.steps, t.seconds, age) : null;
        }
        case "dizzy":
            // (A stagger where the rig has one; the last of it a shake: shaking it off.)
            return age < (w.s ?? DIZZY_S) * 0.72 ? ["stagger", "wobble"] : ["shake", "shake_off"];
        case "yawn":
            return age < 1.8 ? ["yawn", "stretch", "rest"] : ["lie_down", "lie", "rest"];
        case "bored":
            return ["scan", "look", "idle"];
        case "refuse":
            return ["scan", "look", "idle"];
        case "cannot":
            return ["scan", "look"];
        case "alert":
            return ["alert", "scan", "freeze"];
        case "alarm_call":
            return ["alarm", "call", "display"];
        case "look":
            return ["scan", "alert", "look"];
        case "lost_nerve":
            return ["freeze", "crouch", "scan"];
        default:
            return null;
    }
}

/**
 * Its body's lean `age` seconds into the beat (rad, added to the drawn pose): a dizzy one sways side to side, less as it
 * comes out of it; a refusal drops its head a little. Zero otherwise. Pure.
 */
export function orderLeanAt(w: Pick<OrderWire, "beat" | "s">, age: number): {roll: number; pitch: number} {
    if (age < 0) return {roll: 0, pitch: 0};
    if (w.beat === "dizzy") {
        const s = w.s ?? DIZZY_S;
        if (age >= s) return {roll: 0, pitch: 0};
        const fade = 1 - ease(age / s);
        return {roll: Math.sin(age * 2 * Math.PI * 0.85) * 0.22 * fade, pitch: Math.sin(age * 2 * Math.PI * 0.6 + 1) * 0.06 * fade};
    }
    if (w.beat === "refuse" || w.beat === "bored") return {roll: 0, pitch: -0.08 * ease(age / 0.8)};
    if (w.beat === "alert" || w.beat === "alarm_call") return {roll: 0, pitch: 0.12 * ease(age / 0.5)};
    return {roll: 0, pitch: 0};
}

/** The scene-only herd bunch lasts this long from the alarm call (s). */
export const BUNCH_S = 20;
