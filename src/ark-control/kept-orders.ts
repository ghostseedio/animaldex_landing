/**
 * Orders for a kept animal (house, farm, zoo; switch `ark_kept_orders`, decided by the server's claim): its script, held
 * inside its real walls. `facts.keep` is the bound (`rules.ts` pathVerdict refuses any step past it); a goal outside it
 * is never walked to. Where an honest version exists it is acted: a roam; going as near a named animal as the wall allows;
 * told to hide with nothing inside to hide behind, it ducks where it is; told to drink, it drinks where it is kept, as it eats
 * there; told to flee, it runs as far as its walls let it.
 * Where none does (no water inside to go to), null: the order is told as not shown, never as done. Pure.
 */
import {standable} from "@/ark-control/autopilot";
import {BUILTIN_GAITS, comeSteps, holdAct, orderPace, orderScript, orderPlace, placeWay, thereSteps, walkSeconds, PLACE_MOST_S, type OrderPlan, type OrderStep, type ScriptContext} from "@/ark-control/order-plans";
import {clearLine, remembered, wayTo, type Spot} from "@/ark-control/order-way";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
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

/** A walk shorter than this (m) is nothing a person would see as going somewhere; for a small body, three of its lengths. */
export const KEPT_MIN_WALK_M = 0.8;
export const seenWalk = (a: Abilities): number => Math.min(KEPT_MIN_WALK_M, Math.max(0.1, 3 * a.D));
/** A roam's length (m): the longest of these that fits inside, that its kind walks in `ROAM_S`. */
const ROAM_M = [6, 4, 2.5, 1.5, 1, 0.6, 0.3, 0.15];
const ROAM_S = 25;
const BEARINGS = 16;

/** The terrain with nothing outside the bound (goal picking only). */
function inside(t: Terrain, keep: NonNullable<AnimalFacts["keep"]>): Terrain {
    const bounded = Object.create(t) as Terrain;
    Object.defineProperties(bounded, {cell: {value: (x: number, z: number) => (keep(x, z) ? t.cell(x, z) : null)}, depthAt: {value: undefined}});
    return bounded;
}

/** Where it stands, at its own height (a room's floor, a shelf). */
const stand = (g: ScriptContext, y: number): Spot & {y: number} => ({x: g.from.x, y, z: g.from.z});

/** Whether it can go straight there, on its feet (a fish in its tank: swimming), without leaving its bound or passing through anything. */
const clear = (g: ScriptContext, y: number, to: Spot): boolean => (!g.a.land || standable(g.a, g.facts, g.terrain.cell(to.x, to.z))) && clearLine(g, stand(g, y), to);

/** The farthest point on the way there it can walk to, or null when that is no walk at all. */
function asFarAs(g: ScriptContext, y: number, to: {x: number; z: number; r: number}): {x: number; z: number; r: number} | null {
    const d = Math.hypot(to.x - g.from.x, to.z - g.from.z);
    if (clear(g, y, to)) return to;
    for (let k = 0.9; k > 0.05; k -= 0.1) {
        const at = {x: g.from.x + (to.x - g.from.x) * k, z: g.from.z + (to.z - g.from.z) * k};
        if (d * k < seenWalk(g.a)) break;
        if (clear(g, y, at)) return {...at, r: Math.min(to.r, 0.4)};
    }
    return null;
}

/** A walk about inside its walls: the longest of a few lengths (`most` at most), from a bearing seeded by the order. */
function roam(g: ScriptContext, y: number, most = ROAM_M[0], gait: "walk" | "run" = "walk"): {x: number; z: number; r: number} | null {
    let seed = 0;
    for (const c of g.orderId) seed = (seed * 31 + c.charCodeAt(0)) % BEARINGS;
    for (const d of ROAM_M) {
        if (d > most || d < seenWalk(g.a) || (walkSeconds(g.a, d, gait) > ROAM_S && d > seenWalk(g.a) * 1.6)) continue;
        for (let k = 0; k < BEARINGS; k++) {
            const a = (((seed + k * 7) % BEARINGS) / BEARINGS) * 2 * Math.PI;
            const at = {x: g.from.x + Math.sin(a) * d, z: g.from.z + Math.cos(a) * d};
            if (clear(g, y, at)) return {...at, r: Math.min(0.4, d * 0.25)};
        }
    }
    return null;
}

/** A walk's cap for a roam of this kind (s). */
const roamMost = (g: ScriptContext, to: {x: number; z: number}, gait: "walk" | "run" = "walk"): number =>
    Math.min(PLACE_MOST_S, Math.max(30, walkSeconds(g.a, Math.hypot(to.x - g.from.x, to.z - g.from.z), gait) * 1.5));

/** Sent to a place with no way to it inside its walls: what is still true of it where it is, or null. */
function instead(act: string, place: string, g: ScriptContext, y: number, indoors: boolean): OrderStep[] | null {
    if (act === "flee") {
        const to = roam(g, y, ROAM_M[0], "run");
        const alert: OrderStep = {do: "hold", s: 2, reps: 1, beat: "alert"};
        return to ? [{do: "walk", to, gait: "run", most: roamMost(g, to, "run"), beat: "run", pace: orderPace(g.a, "run")}, alert] : [alert];
    }
    // (Nothing to hide behind: it ducks where it is, where its rig can show that. In a house it is out of the sun already.)
    if (place === "cover" && (!g.shows || g.shows("hide"))) return thereSteps("cover", g);
    if (place === "shade" && indoors) return thereSteps("shade", g);
    if (act === "drink" && (!g.shows || g.shows("drink"))) {
        const hold = holdAct(g.slug, "drink", 1);
        return hold ? [hold] : null;
    }
    return null;
}

/** The order's steps for a kept animal standing at `g.from` (height `y`), or null: nothing honest to show inside. `bound`: what holds it. */
export function keptOrderSteps(plan: OrderPlan, from: ScriptContext, y: number, bound: KeptPlace["bound"] = "fenced"): OrderStep[] | null {
    const g = {...from, terrain: remembered(from.terrain)};
    const keep = g.facts.keep;
    if (!keep || plan.kind === "none") return orderScript(plan, g);
    const place = orderPlace(plan);
    const aimed = Boolean(plan.target_animal_id && g.toward);
    const indoors = bound === "room" || bound === "display";
    if (!aimed && place === "me") {
        const to = roam(g, y, Math.max(seenWalk(g.a), Math.min(3, 4 * g.a.D)));
        return comeSteps(g, to);
    }
    // (A flight over its walls is none: its kind's wings are the zoo's and the farm's to keep in.)
    if (!aimed && plan.act === "fly" && (plan.kind === "goto" || plan.kind === "own_way")) return null;
    // (A named place must really be inside its walls, with a way to it there. Its home is where it already is.)
    const strict = place !== null && place !== "home" && place !== "den" && !aimed;
    const here = {...g, from: stand(g, y), wings: false as const};
    const bounded = {...here, terrain: inside(g.terrain, keep)};
    if (strict) {
        const found = placeWay(place, bounded, BUILTIN_GAITS[plan.act] ?? "walk");
        if (!found || (plan.act === "flee" && found.way.m === 0)) return instead(plan.act, place, g, y, indoors);
    }
    // (An order to go or explore, with nowhere picked: it walks about inside, whatever the free script found.)
    const roams = !aimed && place === null && (plan.kind === "goto" || (plan.kind === "own_way" && (plan.act === "explore" || plan.act === "wander_off")));
    const steps = orderScript(plan, strict || (!aimed && plan.kind !== "display") ? bounded : here) ?? (roams ? [] : null);
    if (!steps) return null;
    const out: OrderStep[] = [];
    let walks = 0;
    for (const step of steps) {
        // (A named place's walks were found inside its walls, with their way.)
        if (step.do !== "walk" || strict) {
            out.push(step);
            continue;
        }
        const {via: _, ...plain} = step;
        const way = wayTo(g, stand(g, y), step.to);
        const to = way ? step.to : asFarAs(g, y, step.to) ?? (aimed ? null : roam(g, y));
        if (!to) return null;
        walks++;
        // (A roam its kind gets round in its own time: `roam` picked it for that.)
        out.push({...plain, to, most: aimed ? step.most : roamMost(g, to, step.gait === "run" ? "run" : "walk"), ...(way?.via.length ? {via: way.via} : {})});
    }
    if (!walks && roams) {
        const to = roam(g, y);
        if (!to) return null;
        out.unshift({do: "walk", to, gait: "walk", most: roamMost(g, to), beat: "walk", pace: orderPace(g.a)});
    }
    return out.length ? out : null;
}
