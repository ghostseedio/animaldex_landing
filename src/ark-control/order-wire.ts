/**
 * Orders (lane orders-scene; `order-plans.ts`): the order beat a session's `joined` and `presence` frames carry, and its
 * reader. Kept apart from the planner so the wire (`protocol.ts`) loads nothing more. Pure.
 */

export const ORDER_PLAN_KINDS = ["goto", "routine", "stay", "alarm", "turn_back", "own_way", "display", "none"] as const;
export type OrderPlanKind = (typeof ORDER_PLAN_KINDS)[number];
/** An act id as the orders table holds it (`^[a-z][a-z0-9_]{0,39}$`), or a catalog id with its dot (`defence.rear_threat`). */
export const ORDER_ACT = /^[a-z][a-z0-9_.]{0,47}$/;
/** A step's beat on the wire: what every viewer draws (its clips: `orderClipsAt`; its card words: the scene's). */
// (orders-polish: `face` (a refusal's look at you before it turns away), `look_back` (a sharp mind's look back over its
// shoulder), `wander_off` (bored: a few steps off to do its own thing).)
export const ORDER_STEP_BEATS = ["walk", "run", "stalk", "spin", "jump", "acts", "dizzy", "yawn", "bored", "refuse", "cannot", "alert", "alarm_call", "look", "lost_nerve", "walk_back", "threat", "settle", "face", "look_back", "wander_off"] as const;
export type OrderStepBeat = (typeof ORDER_STEP_BEATS)[number];

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

export type OrderWire = {
    /** The order's row id (text): the scene-only beats' key. Never a user or capture id. */
    id: string;
    kind: OrderPlanKind;
    act: string;
    beat: OrderStepBeat;
    /** When this beat began (the room's clock, epoch ms: the shared clock every viewer reads). */
    at: number;
    /** The beat's step length (s), where it has one. */
    s?: number;
    /** Its reps (an act's holds, a spin's turns, jumps). */
    n?: number;
    /** A hold's act when it is not the order's (an own-way pick's hold, a goto's arrival). */
    a?: string;
    /** 1: a watcher joins it quickly, so a short act is seen from its start (only where the claim asks to be told what was shown). */
    q?: 1;
};

export const ORDER_ID = /^[0-9]{1,19}$/;

/** A frame's `order`, or undefined when absent or malformed (dropped: the page draws its gait as for any session). */
export function readOrderWire(v: unknown): OrderWire | undefined {
    if (!v || typeof v !== "object") return undefined;
    const r = v as Record<string, unknown>;
    if (typeof r.id !== "string" || !ORDER_ID.test(r.id) || !oneOf(ORDER_PLAN_KINDS, r.kind) || typeof r.act !== "string" || !ORDER_ACT.test(r.act) || !oneOf(ORDER_STEP_BEATS, r.beat)) return undefined;
    if (typeof r.at !== "number" || !Number.isFinite(r.at)) return undefined;
    const out: OrderWire = {id: r.id, kind: r.kind, act: r.act, beat: r.beat, at: r.at};
    if (typeof r.s === "number" && Number.isFinite(r.s) && r.s >= 0 && r.s <= 600) out.s = r.s;
    if (typeof r.n === "number" && Number.isInteger(r.n) && r.n >= 0 && r.n <= 50) out.n = r.n;
    if (typeof r.a === "string" && ORDER_ACT.test(r.a)) out.a = r.a;
    if (r.q === 1) out.q = 1;
    return out;
}

