/**
 * Orders for a kept animal (house, farm, zoo; switch `ark_kept_orders`, decided by the server's claim): its script, held
 * inside its real walls. `facts.keep` is the bound (`rules.ts` pathVerdict refuses any step past it); a goal outside it
 * is never walked to. Where an honest version exists (a roam, or going as near a named animal as the wall allows) it is
 * acted; where none does (no water inside to go to), null: the order is told as not shown, never as done. Pure.
 */
import {standable} from "@/ark-control/autopilot";
import {orderScript, orderPlace, placeGoal, type OrderPlan, type OrderStep, type ScriptContext} from "@/ark-control/order-plans";
import {pathVerdict, type AnimalFacts} from "@/ark-control/rules";
import type {Terrain} from "@/ark-control/terrain";

/** Where a kept animal is, and what holds it there. */
export type KeptPlace = {
    x: number;
    y: number;
    z: number;
    /** How far from there it can be (m): its session's home disc. */
    reach: number;
    bound: "room" | "display" | "fenced" | "enclosure" | "nearby";
    keep: (x: number, z: number) => boolean;
};

/** A walk shorter than this (m) is nothing a person would see as going somewhere. */
export const KEPT_MIN_WALK_M = 0.8;
const ROAM_M = [6, 4, 2.5, 1.5, 1];
const BEARINGS = 16;

/** The terrain with nothing outside the bound (goal picking only). */
function inside(t: Terrain, keep: NonNullable<AnimalFacts["keep"]>): Terrain {
    const bounded = Object.create(t) as Terrain;
    Object.defineProperty(bounded, "cell", {value: (x: number, z: number) => (keep(x, z) ? t.cell(x, z) : null)});
    return bounded;
}

/** Whether it can walk straight there, on its feet, without leaving its bound or passing through anything. */
function clear(g: ScriptContext, y: number, to: {x: number; z: number}): boolean {
    const t = g.terrain;
    if (!standable(g.a, g.facts, t.cell(to.x, to.z))) return false;
    return pathVerdict(g.a, g.facts, t, {x: g.from.x, y, z: g.from.z, mode: "ground"}, {x: to.x, y: t.height(to.x, to.z), z: to.z, mode: "ground"}) === null;
}

/** The farthest point on the way there it can walk to, or null when that is no walk at all. */
function asFarAs(g: ScriptContext, y: number, to: {x: number; z: number; r: number}): {x: number; z: number; r: number} | null {
    const d = Math.hypot(to.x - g.from.x, to.z - g.from.z);
    if (clear(g, y, to)) return to;
    for (let k = 0.9; k > 0.05; k -= 0.1) {
        const at = {x: g.from.x + (to.x - g.from.x) * k, z: g.from.z + (to.z - g.from.z) * k};
        if (d * k < KEPT_MIN_WALK_M) break;
        if (clear(g, y, at)) return {...at, r: Math.min(to.r, 0.4)};
    }
    return null;
}

/** A walk about inside its walls: the longest of a few lengths, from a bearing seeded by the order. */
function roam(g: ScriptContext, y: number): {x: number; z: number; r: number} | null {
    let seed = 0;
    for (const c of g.orderId) seed = (seed * 31 + c.charCodeAt(0)) % BEARINGS;
    for (const d of ROAM_M) {
        for (let k = 0; k < BEARINGS; k++) {
            const a = (((seed + k * 7) % BEARINGS) / BEARINGS) * 2 * Math.PI;
            const at = {x: g.from.x + Math.sin(a) * d, z: g.from.z + Math.cos(a) * d};
            if (clear(g, y, at)) return {...at, r: 0.4};
        }
    }
    return null;
}

/** The order's steps for a kept animal standing at `g.from` (height `y`), or null: nothing honest to show inside. */
export function keptOrderSteps(plan: OrderPlan, g: ScriptContext, y: number): OrderStep[] | null {
    const keep = g.facts.keep;
    if (!keep || plan.kind === "none") return orderScript(plan, g);
    const place = orderPlace(plan);
    const aimed = Boolean(plan.target_animal_id && g.toward);
    // (A named place must really be inside its walls. Its home is where it already is.)
    const strict = place !== null && place !== "home" && place !== "den" && !aimed;
    const bounded = {...g, terrain: inside(g.terrain, keep)};
    if (strict && !placeGoal(place, bounded)) return null;
    // (An order to go or explore, with nowhere picked: it walks about inside, whatever the free script found.)
    const roams = !aimed && place === null && (plan.kind === "goto" || (plan.kind === "own_way" && (plan.act === "explore" || plan.act === "wander_off")));
    const steps = orderScript(plan, strict || (!aimed && plan.kind !== "display") ? bounded : g) ?? (roams ? [] : null);
    if (!steps) return null;
    const out: OrderStep[] = [];
    let walks = 0;
    for (const step of steps) {
        if (step.do !== "walk") {
            out.push(step);
            continue;
        }
        const to = strict ? (clear(g, y, step.to) ? step.to : null) : asFarAs(g, y, step.to) ?? (aimed ? null : roam(g, y));
        if (!to) return null;
        walks++;
        out.push({...step, to});
    }
    if (!walks && roams) {
        const to = roam(g, y);
        if (!to) return null;
        out.unshift({do: "walk", to, gait: "walk", most: 30, beat: "walk"});
    }
    return out.length ? out : null;
}
