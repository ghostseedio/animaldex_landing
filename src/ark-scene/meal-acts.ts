/**
 * A meal acted out after the catch (`meals.ts` has the rules): where each of the two is, moment by moment, from the
 * catch to the predator's rest. Pure in the catch, the plan and the time since the catch, so every viewer sees the
 * same feeding bouts, the same glances up, the same walk to the water.
 *
 * Phases after the catch (u, seconds):
 *
 * 0. the subdue (STRUGGLE, `subdue.ts`): the prey held, fighting back and going still, by the hunter's way of killing
 *    (`plan.subdue`); none for a catch taken at once;
 * 1. carry (a raptor with a small catch, the strike over water or awkward ground): up with it under its feet, and
 *    down onto dry ground nearby;
 * 2. the meal: swallowed whole (`swallow`: picked up, lifted, down into the mouth; a snake slowly, head first) or fed
 *    on (`feed`: the prey lies on its side, head-down bouts and glances up);
 * 3. a drink when water is near (`drinkSeconds`): a walk to the water's edge, head down to drink;
 * 4. rest: a walk a few body lengths off (or back from the water), lying up.
 *
 * The prey never fades at the catch: it lies where it fell until the meal is over (and any scavengers have been), then
 * fades (`preyAt` with the carcass's end), or is gone into the mouth.
 */

import {bloodFresh} from "@/ark-scene/blood-setting";
import type {ActPose, ChaseKind, MealStage} from "@/ark-scene/acts";
import {feedBeatAt, feedBouts, mealRandom, type Handling, type MealPlan} from "@/ark-scene/meals";
import {downAt, heaveAt, kickAt, resistAt, smooth as ease, type KillMethod} from "@/ark-scene/subdue";

export type MealBody = {x: number; z: number; base: number; yaw: number; length: number; height: number};

export type MealCatch = {
    kind: ChaseKind;
    /** Both at the catch (the chase's last frame: `MealStage.predator(catchAt)`, `prey(catchAt)`). */
    predator: MealBody;
    prey: MealBody;
    /** The prey in the water at the catch (a fish). */
    preyInWater: boolean;
    /** The predator swims (a pike, an otter in the water): it eats where it is, in the water. */
    predatorSwims: boolean;
    /** The ground's height (never below the sea: `acts.ts` groundAt). */
    ground: (x: number, z: number) => number;
    /** Dry ground it may stand or lie on. */
    clear: (x: number, z: number) => boolean;
    /** The nearest water's edge it can drink at, within reach (`DRINK_REACH`), or null. */
    water: {x: number; z: number} | null;
    /** Its walking pace (m/s). */
    walk: number;
    /**
     * Held on a web (ARK-WEBS, `hunt-acts.ts` runWeb): the spider feeds at its hub where the catch ended, the bundle of
     * silk at its mouth (drawn by the webs: the prey itself stays hidden); no carry, no drink, its rest where it is.
     */
    web?: {surface: {nx: number; ny: number; nz: number; tx: number; ty: number; tz: number}; /** false: eaten unwrapped (a funnel weaver's), seen at its mouth. */ wrapped?: boolean} | null;
    /**
     * Where its mouth is on its drawn model (m from its origin: ahead, to its right, up), when the scene knows (the
     * model's foremost point: a coiled python's head is not half its length ahead). Absent: half its length ahead.
     */
    mouth?: {forward: number; side: number; up: number} | null;
    /**
     * EATING: a bird that floats (a pelican, a cormorant, a duck) eats a catch from the water afloat where it took it, at
     * this height (its float line on the water's surface): no carry to the shore, never stood on the bed under it.
     */
    float?: number;
    /**
     * Drawn water over the drawn ground there (a town canal's, a pond's, the sea's): no place to feed or lie for one that
     * does not swim. Absent: the ground's `clear` alone.
     */
    wet?: (x: number, z: number) => boolean;
};

/** How far it goes for a drink after a meal (m). */
export const DRINK_REACH = 25;

export type MealScript = {
    plan: MealPlan;
    c: MealCatch;
    /** Where it eats (a raptor's landing spot; else where it caught it). */
    feed: {x: number; z: number; base: number; yaw: number};
    /** Where the prey lies while it is eaten. */
    carcass: {x: number; z: number; base: number; yaw: number};
    /** The side it lies on (+1 or -1). */
    side: 1 | -1;
    /**
     * STRUGGLE: the subdue, u 0 to `to` (`to` 0: none), and where the hunter holds on (its place and heading while it
     * grips: at the prey's throat or neck, its rump, over it, its coils round it). Every later time is after it.
     */
    subdue: {method: KillMethod; to: number; large: boolean; blood: boolean; grip: {x: number; z: number; base: number; yaw: number}; drag: {x: number; z: number} | null};
    /** The carry runs from `carryFrom` (the subdue's end) to `carry`. */
    carryFrom: number;
    carry: number;
    feedFrom: number;
    feedTo: number;
    drink: {at: {x: number; z: number; yaw: number}; walkFrom: number; from: number; to: number} | null;
    rest: {at: {x: number; z: number; yaw: number}; walkFrom: number; from: number; to: number};
    /** When the predator leaves the carcass (scavengers may come from then), and when its rest is over. */
    leaves: number;
    ends: number;
    bouts: ReturnType<typeof feedBouts>;
    /**
     * A cached catch (SIG-EVENTS food_cache): picked up where it fell (to `pickTo`), carried in the mouth to its cache spot
     * (`walkTo`), a hole dug (`digTo`), the catch put in and covered (`coverTo`); then the rest from there. Null: eaten.
     */
    cache: {at: {x: number; z: number; base: number; yaw: number}; pickTo: number; walkTo: number; digTo: number; coverTo: number} | null;
    /** Taken up out of the water onto dry ground by one that does not swim (SURFACES): a walker carries it in its mouth. */
    ashore?: boolean;
};

const smooth = (t: number) => {
    const c = Math.min(Math.max(t, 0), 1);
    return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const heading = (dx: number, dz: number) => Math.atan2(dx, dz);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The nearest spot (round `want`'s bearing) that is clear, at about `distance` from `from`; else `from`. */
function clearSpot(from: {x: number; z: number}, bearing: number, distance: number, clear: (x: number, z: number) => boolean): {x: number; z: number} {
    for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
        for (const k of [1, 0.6]) {
            const x = from.x + Math.sin(bearing + off) * distance * k;
            const z = from.z + Math.cos(bearing + off) * distance * k;
            if (clear(x, z)) return {x, z};
        }
    }
    return {x: from.x, z: from.z};
}

/** The nearest dry ground round a point (rings of 12 a metre apart, out to 8 m), or null. */
function dryNear(from: {x: number; z: number}, clear: (x: number, z: number) => boolean, wet: (x: number, z: number) => boolean): {x: number; z: number} | null {
    if (clear(from.x, from.z) && !wet(from.x, from.z)) return {x: from.x, z: from.z};
    for (let r = 1; r <= 8; r++) {
        for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            const x = from.x + Math.sin(a) * r;
            const z = from.z + Math.cos(a) * r;
            if (clear(x, z) && !wet(x, z)) return {x, z};
        }
    }
    return null;
}

/** The meal's script from the catch (pure). */
/**
 * A practice catch's carcass and where its hunter eats it (PC-FEEL catch coherence, coordinator 70 12-05: "prey at the
 * mouth"; "the carcass FLOATS on the slope"; "move the HUNTER to the carcass"; a big cat lies or crouches at its kill,
 * forepaws on it, head down at the flank). The body lies where it fell, on its side across the way the hunter came at it,
 * its back to the hunter and its legs away (none under the hunter's forelegs); the hunter walks up to stand with its
 * muzzle over the body's middle: its mouth's reach (`mouth`, its model's foremost point, else 0.45 of its length, as
 * `mealScript` lays one) back from it, facing it. A body yawed a quarter turn to the hunter's left and rolled with `lying`
 * -1 has its legs (its local -x as it rolls) away from the hunter.
 */
export function practiceCarcass(hunter: {x: number; z: number; yaw: number}, fell: {x: number; z: number}, mouth: {forward: number} | null, hunterLength: number): {carcass: {x: number; z: number; yaw: number; lying: -1}; feed: {x: number; z: number; yaw: number}} {
    const dx = fell.x - hunter.x;
    const dz = fell.z - hunter.z;
    const way = Math.hypot(dx, dz) > 0.1 ? Math.atan2(dx, dz) : hunter.yaw;
    // (Its head down to the body: its mouth reaches a little short of where it is standing tall, `FEED_REACH`.)
    const reach = (mouth?.forward ?? hunterLength * 0.45) * FEED_REACH;
    return {
        carcass: {x: fell.x, z: fell.z, yaw: wrap(way + Math.PI / 2), lying: -1},
        feed: {x: fell.x - Math.sin(way) * reach, z: fell.z - Math.cos(way) * reach, yaw: way}
    };
}

/** Its mouth's reach with its head down at a kill, of its reach standing (its neck bent down and in). */
export const FEED_REACH = 0.9;

/**
 * A carcass on the ground as it slopes (coordinator 70, 12-05: "sample the ground under its whole body (head, middle,
 * rump), pitch and roll it to the slope, no gap over 3 cm, never through the ground"): its base the ground's plane under
 * its middle (never under the ground there), pitched along its length (head to rump, `length`) and rolled across its
 * lying depth (`depth`, its back to its legs) as the ground runs. Pitch as the scene's (`slopePitch`: + nose down) and
 * roll as its Euler's (YXZ, + its up toward its local -x), added to its lying roll.
 */
export function groundedCarcass(c: {x: number; z: number; yaw: number}, length: number, depth: number, ground: (x: number, z: number) => number): {base: number; pitch: number; roll: number} {
    const half = Math.max(length * 0.45, 0.05);
    const side = Math.max(depth * 0.5, 0.05);
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    // (Its local +x: the yaw's right-hand side, (cos, -sin).)
    const sx = Math.cos(c.yaw);
    const sz = -Math.sin(c.yaw);
    const head = ground(c.x + fx * half, c.z + fz * half);
    const rump = ground(c.x - fx * half, c.z - fz * half);
    const plusX = ground(c.x + sx * side, c.z + sz * side);
    const minusX = ground(c.x - sx * side, c.z - sz * side);
    const middle = ground(c.x, c.z);
    // (Up to 57°: steeper ground than that is a face nothing lies on.)
    const limit = 1;
    const pitch = Math.max(Math.min(Math.atan2(rump - head, half * 2), limit), -limit);
    const roll = Math.max(Math.min(Math.atan2(plusX - minusX, side * 2), limit), -limit);
    return {base: Math.max((head + rump + plusX + minusX) / 4, middle), pitch, roll};
}

export function mealScript(plan: MealPlan, c: MealCatch): MealScript {
    const random = mealRandom(`${plan.seed}#script`);
    const side: 1 | -1 = random() < 0.5 ? -1 : 1;
    const p = c.predator;
    const q = c.prey;
    // A raptor's small catch, or one struck over the water: carried a little way and brought down on dry ground.
    let feed = {x: p.x, z: p.z, base: p.base, yaw: p.yaw};
    let carry = 0;
    const struckAloft = p.base > c.ground(p.x, p.z) + 0.3;
    const afloat = c.float !== undefined && c.preyInWater;
    // (SEE-IT v6, coordinator 70: "the cottontail sitting up alive after the feeding": a kestrel lifted a rabbit
    // heavier than itself off the lawn after the subdue and set it down where it was, the rabbit hanging upright under
    // it. A raptor lifts only what is smaller than itself, as the chase's carry (`acts.ts` swoopChase); and a carry that
    // would end where it began is no carry: it mantles where it struck.)
    const lifts = c.preyInWater || q.length < p.length * 0.75;
    const land = c.kind === "swoop" && lifts && (plan.style === "swallow" || c.preyInWater || !c.clear(q.x, q.z)) ? (c.clear(q.x, q.z) && !c.preyInWater ? {x: q.x, z: q.z} : clearSpot(q, p.yaw, Math.max(p.length * 6, 5), c.clear)) : null;
    if (afloat) {
        // (Down onto the water from its strike, where it struck; at once where it took it swimming.)
        feed = {x: p.x, z: p.z, base: c.float!, yaw: p.yaw};
        carry = struckAloft ? 0.6 : 0;
    } else if (land && (c.preyInWater || Math.hypot(land.x - p.x, land.z - p.z) > Math.max(p.length, 0.5))) {
        const yaw = Math.hypot(land.x - p.x, land.z - p.z) > 0.2 ? heading(land.x - p.x, land.z - p.z) : p.yaw;
        feed = {x: land.x, z: land.z, base: c.ground(land.x, land.z), yaw};
        carry = Math.min(Math.max(Math.hypot(land.x - p.x, land.z - p.z) / 6, 1.2), 3);
    } else if (c.kind === "slither") {
        // A snake's jaws on its prey: its head (its mouth, `c.mouth`) brought up to it over the moment after the strike.
        const reach = (c.mouth?.forward ?? p.length * 0.5) + q.length * 0.45;
        const yaw = Math.hypot(q.x - p.x, q.z - p.z) > 0.05 ? heading(q.x - p.x, q.z - p.z) : p.yaw;
        const side = c.mouth?.side ?? 0;
        const x = q.x - Math.sin(yaw) * reach - Math.cos(yaw) * side;
        const z = q.z - Math.cos(yaw) * reach + Math.sin(yaw) * side;
        feed = {x, z, base: c.ground(x, z), yaw};
        carry = 0.5;
    } else if (c.kind === "swoop" && struckAloft) {
        // (Mantled on the ground where it struck.)
        feed = {x: p.x, z: p.z, base: c.ground(p.x, p.z), yaw: p.yaw};
        carry = 0.6;
    }
    // SURFACES (coordinator 70's canal item, 12-06: "a Red-tailed Hawk's meal drawn under the quay at the canal wall's
    // foot"): one that does not swim never feeds over the water, nor leaves its catch lying in it: it takes it up onto the
    // nearest dry ground (a canal's towpath, its quay), facing away from the water. Its ground there was the canal's bed.
    const wet = c.wet;
    let ashore = false;
    if (wet && !afloat && !c.predatorSwims && (wet(feed.x, feed.z) || (carry === 0 && wet(q.x, q.z)))) {
        const dry = dryNear(feed, c.clear, wet);
        if (dry) {
            const from = wet(feed.x, feed.z) ? feed : q;
            const away = Math.hypot(dry.x - from.x, dry.z - from.z) > 0.2 ? heading(dry.x - from.x, dry.z - from.z) : feed.yaw;
            carry = Math.max(carry, Math.min(Math.max(Math.hypot(dry.x - p.x, dry.z - p.z) / 6, 1.2), 3));
            feed = {x: dry.x, z: dry.z, base: c.ground(dry.x, dry.z), yaw: away};
            ashore = true;
        }
    }
    // The prey lies in front of it, at its mouth (a swallowed one is picked up from there).
    const mouth = p.length * 0.45 + q.length * (plan.style === "swallow" ? 0.1 : 0.3);
    const lies = carry > 0 ? {x: feed.x + Math.sin(feed.yaw) * mouth, z: feed.z + Math.cos(feed.yaw) * mouth} : {x: q.x, z: q.z};
    const carcass = {x: lies.x, z: lies.z, base: c.predatorSwims && c.preyInWater ? q.base : c.ground(lies.x, lies.z), yaw: carry > 0 ? feed.yaw + side * 1.2 : q.yaw};
    const walk = Math.max(c.walk, 0.2);
    // A cached catch: picked up, carried a few body lengths off (never back the way it came), dug in and covered.
    let cache: MealScript["cache"] = null;
    if (plan.cache) {
        const bearing = feed.yaw + side * (0.6 + 0.8 * random());
        const spot = clearSpot(feed, bearing, Math.max(p.length * 6, 3), c.clear);
        const d = Math.hypot(spot.x - feed.x, spot.z - feed.z);
        const pickTo = carry + 1.6;
        const walkTo = pickTo + Math.min(Math.max(d / walk, 2), 25);
        const digTo = walkTo + 7 + 4 * random();
        cache = {at: {x: spot.x, z: spot.z, base: c.ground(spot.x, spot.z), yaw: d > 0.1 ? heading(spot.x - feed.x, spot.z - feed.z) : feed.yaw}, pickTo, walkTo, digTo, coverTo: digTo + 4 + 2 * random()};
    }
    // STRUGGLE: the subdue first (none on a web, or where the plan has none), then everything after it, shifted.
    const S = c.web ? 0 : Math.max(plan.subdue?.seconds ?? 0, 0);
    const method: KillMethod = S > 0 ? plan.subdue.method : "none";
    const subdue = subdueGrip(c, method, S, Boolean(plan.subdue?.large), carry > 0 ? null : c.water);
    // (Where it feeds is where it held on, when it feeds where it caught it: no jump between the two.)
    if (S > 0 && carry === 0 && !plan.cache) feed = {x: subdue.grip.x, z: subdue.grip.z, base: c.float ?? (c.predatorSwims ? p.base : c.ground(subdue.grip.x, subdue.grip.z)), yaw: subdue.grip.yaw};
    if (S > 0 && subdue.drag && !ashore) {
        // (Dragged: it lies where it was dragged to.)
        carcass.x = subdue.drag.x;
        carcass.z = subdue.drag.z;
        carcass.base = c.predatorSwims && c.preyInWater ? q.base : c.ground(carcass.x, carcass.z);
    }
    carry += S;
    if (cache) {
        cache.pickTo += S;
        cache.walkTo += S;
        cache.digTo += S;
        cache.coverTo += S;
    }
    const feedFrom = carry;
    const feedTo = cache ? cache.coverTo : carry + plan.feedSeconds;
    let t = feedTo;
    // A drink, when water is near (it walks there).
    let drink: MealScript["drink"] = null;
    if (plan.drinkSeconds > 0 && c.water && !c.predatorSwims && !c.web && Math.hypot(c.water.x - feed.x, c.water.z - feed.z) <= DRINK_REACH) {
        const d = Math.hypot(c.water.x - feed.x, c.water.z - feed.z);
        const walkFor = Math.min(Math.max(d / walk, 1.5), 30);
        drink = {at: {x: c.water.x, z: c.water.z, yaw: d > 0.1 ? heading(c.water.x - feed.x, c.water.z - feed.z) : feed.yaw}, walkFrom: t, from: t + walkFor, to: t + walkFor + plan.drinkSeconds};
        t = drink.to;
    }
    // The rest: a few body lengths off to one side (back from the water when it drank, or from its cache), lying up.
    const from = drink ? drink.at : cache ? cache.at : feed;
    const bearing = drink ? drink.at.yaw + Math.PI + side * 0.6 : feed.yaw + side * (1.7 + 0.6 * random());
    const at = plan.restSeconds > 0 && !c.predatorSwims && !c.web ? clearSpot(from, bearing, Math.max(p.length * 2.5, 1.5), c.clear) : {x: from.x, z: from.z};
    const restWalk = Math.hypot(at.x - from.x, at.z - from.z) / walk;
    const restYaw = restWalk > 0.05 ? heading(at.x - from.x, at.z - from.z) + side * 0.8 : from.yaw;
    const rest = {at: {x: at.x, z: at.z, yaw: restYaw}, walkFrom: t, from: t + Math.min(restWalk, 20), to: t + Math.min(restWalk, 20) + plan.restSeconds};
    return {plan, c, feed, carcass, side, subdue: {method, to: S, large: Boolean(plan.subdue?.large), blood: S > 0 && Boolean(plan.subdue?.blood), grip: subdue.grip, drag: subdue.drag}, carryFrom: S, carry, feedFrom, feedTo, drink, rest, leaves: feedTo, ends: rest.to, bouts: feedBouts(plan.seed, plan.feedSeconds), cache, ...(ashore ? {ashore} : {})};
}

/** Where the bite is on the prey (m from its middle along its heading): the throat and neck ahead, the rump behind. */
function biteAlong(method: KillMethod, length: number): number {
    if (method === "pull_down") return -0.32 * length;
    if (method === "mantle_pin" || method === "constrict") return 0;
    return 0.36 * length;
}

/** The hunter's hold for the subdue (pure): where it stands (or lies, or coils) and its heading; a crocodilian's drag. */
function subdueGrip(c: MealCatch, method: KillMethod, S: number, large: boolean, water: {x: number; z: number} | null): {grip: {x: number; z: number; base: number; yaw: number}; drag: {x: number; z: number} | null} {
    const p = c.predator;
    const q = c.prey;
    const at = {x: p.x, z: p.z, base: p.base, yaw: p.yaw};
    if (S <= 0 || method === "none") return {grip: at, drag: null};
    const fq = {x: Math.sin(q.yaw), z: Math.cos(q.yaw)};
    const along = biteAlong(method, q.length);
    const bite = {x: q.x + fq.x * along, z: q.z + fq.z * along};
    const reach = c.mouth?.forward ?? p.length * 0.5;
    if (method === "constrict") return {grip: {x: q.x, z: q.z, base: c.ground(q.x, q.z), yaw: p.yaw}, drag: null};
    if (method === "venom_hold" || c.kind === "slither") return {grip: at, drag: null};
    if (method === "mantle_pin") {
        // (Its feet on its catch: standing over it, a little back.)
        const yaw = Math.hypot(q.x - p.x, q.z - p.z) > 0.05 ? heading(q.x - p.x, q.z - p.z) : p.yaw;
        const x = q.x - Math.sin(yaw) * p.length * 0.12;
        const z = q.z - Math.cos(yaw) * p.length * 0.12;
        return {grip: {x, z, base: c.ground(x, z), yaw}, drag: null};
    }
    // Across the prey at the bite: a big cat's throat hold from the side; a dog at the rump from behind and to one side.
    const from = Math.hypot(p.x - bite.x, p.z - bite.z) > 0.05 ? heading(bite.x - p.x, bite.z - p.z) : p.yaw;
    const yaw = method === "throat_hold" && large ? wrap(q.yaw + (wrap(from - q.yaw) > 0 ? 1 : -1) * (Math.PI / 2)) : from;
    const x = bite.x - Math.sin(yaw) * reach;
    const z = bite.z - Math.cos(yaw) * reach;
    let drag: {x: number; z: number} | null = null;
    if (method === "drag_roll") {
        // (Dragged back, towards the water when it is near: up to one and a half of its lengths, 2 m at most.)
        const way = water && Math.hypot(water.x - q.x, water.z - q.z) > 0.2 ? heading(water.x - q.x, water.z - q.z) : wrap(yaw + Math.PI);
        const d = Math.min(p.length * 1.5, 2, water ? Math.hypot(water.x - q.x, water.z - q.z) : 2);
        drag = {x: q.x + Math.sin(way) * d, z: q.z + Math.cos(way) * d};
    }
    return {grip: {x, z, base: c.ground(x, z), yaw}, drag};
}

/** A crocodilian's roll with its catch (drag_roll): whole turns (ANIM-PORT: its death roll is played in step with them, `fmove-pick.ts`). */
export const DRAG_ROLL_TURNS = 2;

/**
 * The subdue, `u` seconds after the catch (0 to `s.subdue.to`): the hunter holding on its way, the prey fighting back
 * (kicking, thrashing, heaving to rise) and going still. Pure in the script and the time.
 */
export function subdueAt(s: MealScript, u: number): {predator: MealPose; prey: ActPose} {
    const c = s.c;
    const p = c.predator;
    const q = c.prey;
    const S = Math.max(s.subdue.to, 1e-3);
    const k = Math.min(Math.max(u / S, 0), 1);
    const m = s.subdue.method;
    const seed = s.plan.seed;
    const E = resistAt(m, k);
    const kick = kickAt(seed, u);
    const heave = s.subdue.large && m !== "constrict" ? heaveAt(seed, u) * E : 0;
    const down = downAt(m, s.subdue.large, k);
    const g = s.subdue.grip;
    const ground = (x: number, z: number) => c.float ?? (c.predatorSwims ? p.base : c.ground(x, z));
    // (Into the hold over its first half second from where the catch left it; out of it into the meal's place at the end.)
    const into = ease(u / 0.5);
    let px = lerp(p.x, g.x, into);
    let pz = lerp(p.z, g.z, into);
    let pyaw = p.yaw + wrap(g.yaw - p.yaw) * into;
    let pState = "eat";
    let pPitch = 0.22;
    let pRoll = 0;
    let pBase = lerp(p.base, ground(g.x, g.z), into);
    let coil = 0;
    let qx = q.x;
    let qz = q.z;
    let qBase = q.base;
    let qYaw = q.yaw;
    let qRoll = 0;
    let qPitch = 0;
    // The prey's jerks against the hold, along the line between them.
    const toQ = heading(q.x - g.x + 1e-9, q.z - g.z);
    const jerk = E * Math.max(q.length, 0.1) * 0.05 * Math.sin(u * 9.1 + kick * 2);
    qx += Math.sin(toQ) * jerk;
    qz += Math.cos(toQ) * jerk;
    switch (m) {
        case "throat_hold":
            // Crouched low over the hold (its stalk crouch), swaying with the prey's kicks; down with it as it sinks.
            pState = s.subdue.large ? "stalk" : "eat";
            pPitch = 0.2 + 0.05 * E * kick;
            pyaw += 0.08 * E * Math.sin(u * 3.7);
            break;
        case "pull_down": {
            // (SEE-IT, coordinator 70: "real pull-downs look violent".) Braced, its weight back, pulling in tugs and
            // shaking its head in bouts at the rump hold; the prey lunges against the pull, twists, tosses its head and
            // stumbles to its knees and up again, then goes down kicking, its head up and dropping in stages.
            const up = 1 - down;
            const bout = Math.sin(u * 1.9 + 0.7) > 0.3 ? 1 : 0;
            const shake = E * bout * Math.sin(u * 17);
            const pull = Math.max(Math.sin(u * 3.2), 0);
            pPitch = 0.3 + 0.1 * E * pull;
            pyaw += 0.2 * shake;
            pRoll = 0.07 * shake;
            // (Its feet planted: the pull is its weight thrown back, not its body sliding back and forth on a standing clip.)
            const lunge = E * up * Math.sin(u * 3.2 + Math.PI) * q.length * 0.08;
            qx += Math.sin(q.yaw) * lunge;
            qz += Math.cos(q.yaw) * lunge;
            qYaw += (0.32 * up + 0.1 * down) * E * Math.sin(u * 2.3 + kick);
            qRoll += 0.14 * E * Math.sin(u * 5.3) * (0.4 + 0.6 * up);
            // (Standing: rearing and tossing its head; down: lifting it in bouts, lower at each stage.)
            qPitch -= E * (up * 0.16 * Math.max(Math.sin(u * 2.9), 0) + down * 0.12 * Math.max(Math.sin(u * 1.1), 0));
            break;
        }
        case "maul": {
            // Blows and bites in bursts while it still fights; then holding it down, head low.
            const burst = E > 0.25 && Math.sin(u * 2.6) > 0.55;
            pState = burst ? "strike" : "eat";
            pPitch = burst ? 0.45 : 0.3;
            break;
        }
        case "bite_shake": {
            // A bite and shakes of the head; a small catch held up in the jaws, limp, then put down.
            const shaking = E > 0.15 && Math.sin(u * 2.1) > -0.2;
            const shake = shaking ? 0.32 * E * Math.sin(u * 15) : 0;
            pyaw += shake * 0.6;
            pPitch = s.subdue.large ? 0.3 : 0.02;
            if (!s.subdue.large) {
                const mouth = c.mouth ?? {forward: p.length * 0.5, side: 0, up: p.height * 0.45};
                const reach = mouth.forward + q.length * 0.15;
                const lift = Math.min(mouth.up, p.height * 0.55) * (1 - ease((k - 0.85) / 0.15));
                qx = px + Math.sin(pyaw) * reach;
                qz = pz + Math.cos(pyaw) * reach;
                qYaw = pyaw + Math.PI / 2 + shake * 1.4;
                qBase = ground(qx, qz) + Math.max(lift - q.height * 0.4, 0);
            }
            break;
        }
        case "mantle_pin":
            // Over it, wings spread to cover it (mantling) while it fights; then the bite to the neck, head down.
            pState = k < 0.55 ? "land" : "eat";
            pPitch = k < 0.55 ? 0.12 : 0.4 + 0.08 * Math.max(Math.sin(u * 7), 0);
            pBase = ground(g.x, g.z) + q.height * 0.18 * into;
            break;
        case "drag_roll": {
            // Back towards the water with it in its jaws, then a roll (two turns) with it, then holding it still.
            const dragK = ease(k / 0.4);
            if (s.subdue.drag) {
                const dx = s.subdue.drag.x - q.x;
                const dz = s.subdue.drag.z - q.z;
                px += dx * dragK;
                pz += dz * dragK;
                qx += dx * dragK;
                qz += dz * dragK;
            }
            const spin = 2 * Math.PI * DRAG_ROLL_TURNS * ease((k - 0.42) / 0.33);
            pRoll = spin;
            qRoll = spin;
            pState = k < 0.42 ? "walk" : "eat";
            pPitch = 0.12;
            break;
        }
        case "constrict": {
            // The coils round it, tightening as it breathes out; loosened at the end, back where it struck from.
            const on = ease(k / 0.12) * (1 - ease((k - 0.88) / 0.12));
            coil = on * (0.88 + 0.12 * Math.max(Math.sin(u * 1.4), 0));
            px = lerp(p.x, g.x, on);
            pz = lerp(p.z, g.z, on);
            pBase = ground(px, pz);
            pyaw = p.yaw;
            pState = "rest";
            pPitch = 0;
            break;
        }
        case "venom_hold":
            // Jaws held on, pulling back a little against it now and then.
            pState = "strike";
            pPitch = 0.08 + 0.04 * E * Math.max(Math.sin(u * 4), 0);
            break;
        default:
            break;
    }
    // (Out of the hold into where it feeds or carries from, over the last tenth.)
    const out = ease((k - 0.9) / 0.1);
    const after = s.carry > s.carryFrom ? {x: p.x, z: p.z, yaw: p.yaw, base: p.base} : {x: s.feed.x, z: s.feed.z, yaw: s.feed.yaw, base: s.feed.base};
    if (m !== "constrict" && m !== "drag_roll") {
        px = lerp(px, after.x, out);
        pz = lerp(pz, after.z, out);
        pyaw += wrap(after.yaw - pyaw) * out;
        pBase = lerp(pBase, ground(after.x, after.z), out);
    }
    // The prey: down onto its side (but for a heave), its legs working (the rig's run at a kick's pace) until still.
    const lying = s.side * Math.max(down - 0.5 * heave, 0);
    const fighting = E > 0.12;
    if (m !== "bite_shake" || s.subdue.large) qBase = lerp(q.base, s.carcass.base, ease(u / 0.4));
    const prey: ActPose = {x: qx, z: qz, base: qBase, yaw: qYaw, pitch: qPitch, roll: qRoll, scale: 1, dim: 0, hidden: false, state: fighting ? (down < 0.3 ? "run" : "run") : "lie", speed: fighting ? E * (0.6 + 1.6 * kick) * Math.max(q.length, 0.3) : 0, lying};
    if (s.subdue.blood) prey.blood = {amount: ease(k / 0.3), bite: m === "pull_down" ? "rump" : "neck", fresh: 1};
    const predator: MealPose = {x: px, z: pz, base: pBase, yaw: pyaw, pitch: pPitch, roll: pRoll, scale: 1, dim: 0, hidden: false, state: pState, speed: 0, doing: "eating", ...(coil > 0.001 ? {coil} : {})};
    return {predator, prey};
}

/** What the card says it is doing in each phase (`ark.activity.*`). */
// (On its walk to the water it is heading there, "drinking" only at the edge, head down: owner, 2026-11-16, a line said
// "is drinking" of an animal nowhere near the water.)
export type MealDoing = "eating" | "caching" | "toWater" | "drinking" | "resting";

export type MealPose = ActPose & {doing: MealDoing};

/** The predator `u` seconds after the catch (u up to `script.ends`; after that its schedule has it again). */
export function predatorAt(s: MealScript, u: number): MealPose {
    const c = s.c;
    const p = c.predator;
    const base = (x: number, z: number) => (c.web ? p.base : c.float ?? (c.predatorSwims ? p.base : c.ground(x, z)));
    const pose = (x: number, z: number, yaw: number, state: string, pitch: number, speed: number, doing: MealDoing, y?: number): MealPose => ({x, z, base: y ?? base(x, z), yaw, pitch: c.web ? 0 : pitch, roll: 0, scale: 1, dim: 0, hidden: false, state, speed, doing, ...(c.web ? {surface: c.web.surface} : {})});
    if (u < s.subdue.to) return subdueAt(s, u).predator;
    if (u < s.carry) {
        // Up with it (or down from its strike) and onto dry ground.
        const span = Math.max(s.carry - s.carryFrom, 1e-3);
        const k = smooth((u - s.carryFrom) / span);
        const lift = c.kind === "swoop" && c.float === undefined ? Math.sin(Math.PI * k) * Math.max(p.length * 2, 1.2) : 0;
        // (Afloat: down onto the water from no lower than its float line.)
        const y = lerp(c.float !== undefined && c.preyInWater ? Math.max(p.base, c.float) : p.base, s.feed.base, k) + lift;
        if (c.kind !== "swoop") return pose(lerp(p.x, s.feed.x, k), lerp(p.z, s.feed.z, k), s.feed.yaw, "eat", 0.03, Math.hypot(s.feed.x - p.x, s.feed.z - p.z) / Math.max(span, 0.1), "eating");
        return pose(lerp(p.x, s.feed.x, k), lerp(p.z, s.feed.z, k), s.feed.yaw, k < 0.85 ? "fly" : "land", -0.2 * Math.sin(Math.PI * k), Math.hypot(s.feed.x - p.x, s.feed.z - p.z) / Math.max(span, 0.1), "eating", y);
    }
    if (s.cache && u < s.cache.coverTo) {
        const k = s.cache;
        // Head down to pick it up; carrying it, head up; digging and covering, head down with a bob.
        if (u < k.pickTo) return pose(s.feed.x, s.feed.z, s.feed.yaw, "eat", 0.14 * smooth((u - s.carry) / 0.6), 0, "caching");
        if (u < k.walkTo) {
            const w = smooth((u - k.pickTo) / (k.walkTo - k.pickTo));
            return pose(lerp(s.feed.x, k.at.x, w), lerp(s.feed.z, k.at.z, w), k.at.yaw, "walk", 0, Math.hypot(k.at.x - s.feed.x, k.at.z - s.feed.z) / Math.max(k.walkTo - k.pickTo, 0.1), "caching");
        }
        // Digging and covering: nose to the ground and the front low (the rig's dig clip where it has one, its forepaws
        // scraping), a quick scratching rhythm while it digs and a slower push of earth back over it while it covers.
        const v = u - k.walkTo;
        const covering = u >= k.digTo;
        const into = smooth(Math.min(v / 0.8, 1));
        const scratch = covering ? 0.04 * Math.sin(v * 4) : 0.06 * Math.abs(Math.sin(v * 9));
        return pose(k.at.x, k.at.z, k.at.yaw, "dig", (0.36 + scratch) * into, 0, "caching");
    }
    if (u < s.feedTo) {
        const v = u - s.feedFrom;
        if (s.plan.style === "swallow" && !c.web) return {...swallowPose(s, v), doing: "eating"};
        const beat = feedBeatAt(s.bouts, v);
        // (EATING: the head at work in a head-down bout: a raptor tearing, a carnivore's jaws tearing and chewing.)
        const head = beat.state === "eat" ? feedHead(s.plan.handling, v) : null;
        // A big cat lies prone over it, the prey between its forepaws (its rig's lying pose), looking up now and then.
        // (EATING stage 2: on its rig's own feed clip where it has one, the big-cat remakes' (`rig-player.ts` feed_prone),
        // else lying; never sitting up over it.)
        if (s.plan.posture.feed === "prone") return {...pose(s.feed.x, s.feed.z, s.feed.yaw + beat.look * 0.6, "feed_prone", 0, 0, "eating"), ...(head ? {head: {pitch: head.pitch - 0.25, atFood: head.atFood}} : {})};
        return {...pose(s.feed.x, s.feed.z, s.feed.yaw + beat.look, beat.state, beat.pitch, 0, "eating"), ...(head ? {head} : {})};
    }
    const walkTo = (from: {x: number; z: number}, to: {x: number; z: number; yaw?: number}, a: number, b: number, w: number, doing: MealDoing): MealPose => {
        const k = b > a ? Math.min(Math.max((w - a) / (b - a), 0), 1) : 1;
        const yaw = Math.hypot(to.x - from.x, to.z - from.z) > 0.05 ? heading(to.x - from.x, to.z - from.z) : to.yaw ?? s.feed.yaw;
        return pose(lerp(from.x, to.x, k), lerp(from.z, to.z, k), yaw, "walk", 0, k < 1 ? Math.hypot(to.x - from.x, to.z - from.z) / Math.max(b - a, 0.1) : 0, doing);
    };
    const restFrom = s.drink ? s.drink.at : s.feed;
    if (s.drink && u < s.drink.to) {
        if (u < s.drink.from) return walkTo(s.feed, s.drink.at, s.drink.walkFrom, s.drink.from, u, "toWater");
        // Head down at the edge, lapping (a small bob), looking up now and then.
        const v = u - s.drink.from;
        const up = Math.sin(v * 0.9) > 0.92;
        return pose(s.drink.at.x, s.drink.at.z, s.drink.at.yaw, up ? "scan" : "eat", up ? 0 : 0.16 + 0.02 * Math.sin(v * 7), 0, "drinking");
    }
    if (u < s.rest.from) return walkTo(restFrom, s.rest.at, s.rest.walkFrom, s.rest.from, u, "resting");
    // Lying up, digesting; a slow look round now and then.
    const v = u - s.rest.from;
    const look = Math.sin(v * 0.21 + s.side) > 0.85 ? s.side * 0.25 : 0;
    return pose(s.rest.at.x, s.rest.at.z, s.rest.at.yaw + look, s.plan.posture.rest === "bask" ? "bask" : "rest", 0, 0, "resting");
}

/** Where the mouth is: the front of the body, low with its head down, high with it up. */
function mouthOf(s: MealScript, up: number): {x: number; z: number; y: number} {
    const p = s.c.predator;
    const m = s.c.mouth;
    const reach = m ? m.forward : p.length * 0.5;
    const side = m ? m.side : 0;
    const low = m ? Math.min(m.up, p.height * 0.5) : p.height * 0.15;
    const yaw = s.feed.yaw;
    return {x: s.feed.x + Math.sin(yaw) * reach + Math.cos(yaw) * side, z: s.feed.z + Math.cos(yaw) * reach - Math.sin(yaw) * side, y: s.feed.base + lerp(low, p.height * 0.8, up)};
}

/**
 * EATING: the head at work over a carcass, `v` s into the meal (radians, + up): a raptor tearing (head down, a tug up
 * and back about every 1.4 s), a carnivore's jaws (chewing about twice a second, a tearing pull now and then). Null:
 * nothing more than its bout's own.
 */
export function feedHead(handling: Handling, v: number): {pitch: number; atFood: number} | null {
    if (handling === "talons") {
        const c = (v / 1.4) % 1;
        const tug = c < 0.18 ? Math.sin((c / 0.18) * Math.PI) : 0;
        return {pitch: -0.35 + 0.45 * tug, atFood: 0.45 * tug};
    }
    if (handling === "jaws") {
        const c = (v / 3.1) % 1;
        const tear = c < 0.12 ? Math.sin((c / 0.12) * Math.PI) : 0;
        const chew = 0.07 * Math.sin(v * 2 * Math.PI * 2);
        return {pitch: -0.08 + chew + 0.3 * tear, atFood: chew + 0.3 * tear};
    }
    return null;
}

/**
 * EATING: a swallow's beats by how it handles its catch (`meals.ts` handlingOf), `w` the share of the swallow (0–1):
 * the eater's head (radians, + up) and its body's state, and the catch at its mouth (`ActPose.atMouth`), its size and
 * whether it is gone. The same for the eater's pose and its catch's, so the two stay together.
 *
 * - pouch (a pelican): scooped (head down), held in the pouch while it drains (head coming up, bill down), the head
 *   tipped right back, gulped down;
 * - toss (a heron, a kingfisher...): picked up across the bill, tossed twice and turned head first, swallowed head up;
 * - snap (a mouthful): snapped up at the tip of the mouth and chewed down;
 * - jaws or talons (a mammal's or a raptor's small catch gulped): taken up in the mouth, chewed, head a little up.
 */
export function swallowBeat(handling: Handling, w: number, v: number): {head: number; state: string; body: number; prey: {k: number; along: number; drop: number; turn: number; scale: number; hidden: boolean} | null} {
    const pulse = (a: number, b: number) => (w > a && w < b ? Math.sin(((w - a) / (b - a)) * Math.PI) : 0);
    const gulps = (a: number, b: number, n: number) => (w > a && w < b ? Math.max(Math.sin(((w - a) / (b - a)) * Math.PI * 2 * n), 0) : 0);
    if (handling === "pouch") {
        const grab = smooth(w / 0.08);
        if (w < 0.15) return {head: -0.5 * smooth(w / 0.05), state: "eat", body: 0.12, prey: {k: grab, along: 0.1, drop: 0.35, turn: Math.PI, scale: 1, hidden: false}};
        if (w < 0.45) {
            // (Draining: the bill held down a little, the pouch shaken now and then.)
            const up = smooth((w - 0.15) / 0.3);
            return {head: -0.5 + 0.35 * up + 0.05 * Math.sin(v * 9), state: "freeze", body: 0.12 * (1 - up), prey: {k: 1, along: 0.1, drop: 0.35 * (1 - 0.3 * up), turn: Math.PI, scale: 1, hidden: false}};
        }
        const back = smooth((w - 0.45) / 0.1);
        const down = smooth((w - 0.58) / 0.27);
        const level = smooth((w - 0.88) / 0.12);
        return {head: (-0.15 + 1.05 * back) * (1 - level) + 0.12 * gulps(0.58, 0.85, 3), state: "freeze", body: -0.1 * back * (1 - level), prey: w >= 0.85 ? null : {k: 1, along: 0.1 - 1.3 * down, drop: 0.25 * (1 - down), turn: Math.PI, scale: Math.max(1 - 0.85 * down, 0.05), hidden: false}};
    }
    if (handling === "toss") {
        if (w < 0.12) return {head: -0.35 * smooth(w / 0.05), state: "eat", body: 0.1, prey: {k: smooth((w - 0.06) / 0.06), along: 0.75, drop: 0, turn: Math.PI / 2, scale: 1, hidden: false}};
        if (w < 0.45) {
            // (Two tosses: the head flicked up, the catch thrown and caught again; after the second it lies head first.)
            const flick = pulse(0.18, 0.26) + pulse(0.3, 0.38);
            const turned = smooth((w - 0.3) / 0.08);
            return {head: -0.1 + 0.55 * flick, state: "freeze", body: 0.05, prey: {k: 1, along: 0.75 + 0.15 * flick, drop: -0.25 * flick, turn: Math.PI / 2 + (Math.PI / 2) * turned, scale: 1, hidden: false}};
        }
        const up = smooth((w - 0.45) / 0.08);
        const down = smooth((w - 0.5) / 0.32);
        const level = smooth((w - 0.85) / 0.15);
        return {head: 0.6 * up * (1 - level) + 0.1 * gulps(0.5, 0.82, 3), state: "freeze", body: -0.05 * up * (1 - level), prey: w >= 0.82 ? null : {k: 1, along: 0.75 - 1.75 * down, drop: 0, turn: Math.PI, scale: Math.max(1 - 0.85 * down, 0.05), hidden: false}};
    }
    // snap, jaws, talons: taken up, chewed down.
    const quick = handling === "snap";
    const take = quick ? 0.08 : 0.15;
    const gone = quick ? 0.55 : 0.8;
    if (w < take) return {head: -0.3 * smooth(w / (take * 0.6)), state: "eat", body: 0.1, prey: {k: smooth((w - take * 0.5) / (take * 0.5)), along: 0.6, drop: 0, turn: Math.PI / 2, scale: 1, hidden: false}};
    const chew = Math.sin(v * 2 * Math.PI * 2);
    const down = smooth((w - take) / (gone - take));
    const level = smooth((w - gone) / (1 - gone));
    return {head: (0.15 + 0.06 * chew) * (1 - level), state: "freeze", body: 0, prey: w >= gone ? null : {k: 1, along: 0.6 - 1.2 * down, drop: 0, turn: Math.PI / 2 + (Math.PI / 2) * down, scale: Math.max(1 - 0.9 * down, 0.05), hidden: false}};
}

/**
 * A swallow, `v` seconds into it, by how it handles its catch (`swallowBeat`). A snake keeps its head on the ground and
 * takes it in slowly.
 */
function swallowPose(s: MealScript, v: number): ActPose {
    const S = s.plan.feedSeconds;
    const snake = s.c.kind === "slither";
    const at = (state: string, pitch: number): ActPose => ({x: s.feed.x, z: s.feed.z, base: s.c.float ?? (s.c.predatorSwims ? s.c.predator.base : s.c.ground(s.feed.x, s.feed.z)), yaw: s.feed.yaw, pitch, roll: 0, scale: 1, dim: 0, hidden: false, state, speed: 0});
    // (PETS-RIG stage 11: and how far through, with the catch's girth over the snake's own (its body as drawn lying is its
    // model's height; the catch's trunk about 0.8 of its standing height), for the bulge down its body: `l2-drivers.ts`.)
    if (snake) return {...at("eat", 0.03 + 0.015 * Math.sin(v * 1.7)), swallow: {u: Math.min(Math.max(v / Math.max(S, 0.1), 0), 1), girth: Math.min((0.8 * s.c.prey.height) / Math.max(s.c.predator.height, 1e-3), 2.2)}};
    const b = swallowBeat(s.plan.handling, v / Math.max(S, 0.1), v);
    return {...at(b.state, b.body), head: {pitch: b.head}};
}

/**
 * Whether a body down on its flank (`lying`: a catch going over, a carcass) lies in its rig's own side pose instead of
 * its standing pose rolled over as one piece (coordinator 70, 2026-12-03: "a fresh carcass lies limp"): once it is
 * half way over, when the rig has a side pose (`sleep_side`), and not in the water (a body afloat keeps the roll).
 */
export function limpSide(act: {lying?: number} | null | undefined, hasSide: boolean, water: boolean): boolean {
    return Boolean(act?.lying && Math.abs(act.lying) >= 0.5 && hasSide && !water);
}

/**
 * The prey `u` seconds after the catch: at the predator's feet while it is carried; lying on its side where it is fed
 * on, until `carcassEnd` (the predator gone and any scavengers too), then fading; or picked up and gone into the mouth.
 * `atCatch` is its pose at the catch (from the chase).
 */
export function preyAt(s: MealScript, u: number, atCatch: ActPose, carcassEnd: number): ActPose {
    const pose = preyPose(s, u, atCatch, carcassEnd);
    // (SEE-IT: dead once its subdue is over, or from the catch when there is none.)
    return u >= s.subdue.to ? {...pose, dead: true} : pose;
}

function preyPose(s: MealScript, u: number, atCatch: ActPose, carcassEnd: number): ActPose {
    const q = s.c.prey;
    // (On a web: wrapped in silk, the bundle the webs draw; the prey itself is not seen again.)
    if (s.c.web) return {...atCatch, hidden: s.c.web.wrapped !== false || u >= s.ends - 2, dim: 0, scale: 1, state: "lie", speed: 0};
    // (STRUGGLE: the bite's mark stays on it once made, `blood` behind the scene's setting.)
    // (Fresh red at the bite, darkening over two minutes from the catch, `bloodFresh`: the owner 12-05.)
    const mark = s.subdue.blood ? {blood: {amount: 1, bite: s.subdue.method === "pull_down" ? ("rump" as const) : ("neck" as const), fresh: bloodFresh(u)}} : {};
    const lying = (k: number): ActPose => ({x: s.carcass.x, z: s.carcass.z, base: s.carcass.base, yaw: s.carcass.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "lie", speed: 0, lying: s.side * k, ...mark});
    if (u < s.subdue.to) return subdueAt(s, u).prey;
    // (After a subdue it is already down: no getting up to lie down again.)
    const downFrom = s.subdue.to > 0 || s.plan.fallen ? 1 : 0;
    const v0 = u - s.carryFrom;
    if (u < s.carry && s.c.kind !== "swoop" && s.ashore && u >= s.carryFrom) {
        // (Taken up out of the water in its mouth, held off the ground, as a cached catch is carried.)
        const pred = predatorAt(s, u);
        const reach = s.c.mouth ? s.c.mouth.forward : s.c.predator.length * 0.5;
        const up = s.c.mouth ? Math.min(s.c.mouth.up, s.c.predator.height * 0.6) : s.c.predator.height * 0.45;
        return {x: pred.x + Math.sin(pred.yaw) * (reach + q.length * 0.1), z: pred.z + Math.cos(pred.yaw) * (reach + q.length * 0.1), base: pred.base + up - q.height * 0.5, yaw: pred.yaw + Math.PI / 2, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "lie", speed: 0, lying: 0.9, ...mark};
    }
    if (u < s.carry && s.c.kind !== "swoop") return {...lying(Math.max(Math.min(v0 / 0.4, 1), downFrom)), x: s.subdue.drag?.x ?? s.c.prey.x, z: s.subdue.drag?.z ?? s.c.prey.z, lying: s.side * 0.9 * Math.max(Math.min(v0 / 0.4, 1), downFrom)};
    if (u < s.carry) {
        // Under its feet as it goes.
        const pred = predatorAt(s, u);
        return {...atCatch, x: pred.x, z: pred.z, base: pred.base - q.height * 0.4, yaw: pred.yaw, dim: 0, scale: 1, hidden: false, state: "lie", speed: 0};
    }
    if (s.cache) {
        const k = s.cache;
        if (u < k.pickTo) return lying(1);
        if (u < k.walkTo) {
            // In its mouth, held up off the ground, carried along with it.
            const pred = predatorAt(s, u);
            const reach = s.c.mouth ? s.c.mouth.forward : s.c.predator.length * 0.5;
            const up = s.c.mouth ? Math.min(s.c.mouth.up, s.c.predator.height * 0.6) : s.c.predator.height * 0.45;
            return {x: pred.x + Math.sin(pred.yaw) * (reach + q.length * 0.1), z: pred.z + Math.cos(pred.yaw) * (reach + q.length * 0.1), base: pred.base + up - q.height * 0.5, yaw: pred.yaw + Math.PI / 2, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "lie", speed: 0, lying: 0.9};
        }
        // Dropped beside it while it digs (the hole in front of its nose), then pushed into the hole and covered: sunk and
        // gone by the cover's end.
        if (u < k.digTo) {
            const aside = s.c.predator.length * 0.25 + q.length * 0.6;
            return {...lying(1), x: k.at.x + Math.cos(k.at.yaw) * aside * s.side, z: k.at.z - Math.sin(k.at.yaw) * aside * s.side, base: s.c.ground(k.at.x + Math.cos(k.at.yaw) * aside * s.side, k.at.z - Math.sin(k.at.yaw) * aside * s.side), yaw: k.at.yaw + s.side * 1.2, lying: s.side};
        }
        const hole = {x: k.at.x + Math.sin(k.at.yaw) * (s.c.predator.length * 0.5 + q.length * 0.4), z: k.at.z + Math.cos(k.at.yaw) * (s.c.predator.length * 0.5 + q.length * 0.4)};
        const sink = smooth((u - k.digTo) / Math.max(k.coverTo - k.digTo, 0.1));
        return {x: hole.x, z: hole.z, base: s.c.ground(hole.x, hole.z) - q.height * 1.2 * sink, yaw: k.at.yaw + s.side * 1.2, pitch: 0, roll: 0, scale: 1, dim: 0.4 * sink, hidden: u >= k.coverTo, state: "lie", speed: 0, lying: s.side};
    }
    if (s.plan.style === "swallow") {
        const v = u - s.feedFrom;
        const S = s.plan.feedSeconds;
        const snake = s.c.kind === "slither";
        if (snake) {
            // Held at the jaw, in full view, for the first third (the snake's jaws working round its head); then head first
            // into the jaws: it slides along the snake's way, smaller as it goes in.
            const k = smooth((v / S - 0.35) / 0.6);
            const mouth = mouthOf(s, 0);
            const out = q.length * 0.5 * (1 - k) - q.length * 0.3 * k;
            // (Upright in the jaws, held up off the ground a little: a small catch lying flat is lost in the grass.)
            return {...lying(1), x: mouth.x + Math.sin(s.feed.yaw) * out, z: mouth.z + Math.cos(s.feed.yaw) * out, base: s.feed.base + Math.max(q.height * 0.5, 0.05), yaw: s.feed.yaw + Math.PI, pitch: 0.25, lying: 0, scale: Math.max(1 - 0.92 * k, 0.05), hidden: k >= 0.99};
        }
        // EATING: at its eater's mouth as the eater is drawn (`atMouth`: the scene puts it there), by how it is handled
        // (`swallowBeat`); its own place here is where it would be without the drawn mouth (the far level, no model yet).
        const w = v / S;
        const b = swallowBeat(s.plan.handling, w, v);
        if (!b.prey) return {...lying(1), hidden: true, scale: 0.05};
        const lift = b.prey.k;
        const mouth = mouthOf(s, Math.max(b.head, 0) * lift);
        const yaw = s.feed.yaw + b.prey.turn;
        return {x: mouth.x, z: mouth.z, base: lift > 0.5 ? mouth.y - q.height * 0.5 : s.feed.base, yaw, pitch: 0, roll: 0, scale: b.prey.scale, dim: 0, hidden: b.prey.hidden, state: "lie", speed: 0, lying: lift > 0.5 ? 0 : s.side * (1 - lift), atMouth: {k: lift, along: b.prey.along, drop: b.prey.drop, turn: b.prey.turn}};
    }
    // Fed on: down onto its side over the first moment after the catch (from the height it was caught at), and it stays.
    const down = Math.max(smooth((u - s.carry) / 0.8), downFrom);
    const pose = lying(down);
    if (s.carry === s.carryFrom) pose.base = lerp(atCatch.base, s.carcass.base, smooth((u - s.carry) / 0.4));
    if (u >= carcassEnd) {
        const k = smooth((u - carcassEnd) / 2.5);
        pose.dim = 0.6 * k;
        pose.scale = 1 - 0.35 * k;
        pose.base -= q.height * 0.3 * k;
        pose.hidden = u >= carcassEnd + 2.5;
    }
    return pose;
}

/** How long the meal holds the predator, catch to the end of its rest (s). */
export function mealSeconds(s: MealScript): number {
    return s.ends;
}

/** The angle a heading turns through (for tests). */
export const turnOf = (a: number, b: number) => Math.abs(wrap(b - a));

// MARK: Scavengers

export type ScavengeVisit = {
    id: string;
    flies: boolean;
    length: number;
    height: number;
    /** Where its schedule had it when it set off (u = `start`). */
    from: {x: number; z: number; base: number; yaw: number};
    /** Where it feeds: at the carcass's edge, on its side away from the way it came. */
    at: {x: number; z: number; base: number; yaw: number};
    start: number;
    arrive: number;
    leave: number;
    bouts: ReturnType<typeof feedBouts>;
};

/** A scavenger's visit (pure): on its way (walking, or flying in and landing), feeding with glances up, then off. */
export function scavengeVisit(input: {id: string; seed: string; flies: boolean; length: number; height: number; walk: number; from: {x: number; z: number; base: number; yaw: number}; carcass: {x: number; z: number; base: number}; carcassLength: number; start: number; feedSeconds: number; ground: (x: number, z: number) => number}): ScavengeVisit {
    const dx = input.carcass.x - input.from.x;
    const dz = input.carcass.z - input.from.z;
    const d = Math.max(Math.hypot(dx, dz), 0.01);
    const towards = heading(dx, dz);
    // Short of the carcass by half of each (it feeds at its edge, facing it).
    const stop = input.carcassLength * 0.5 + input.length * 0.45;
    const at = {x: input.carcass.x - Math.sin(towards) * stop, z: input.carcass.z - Math.cos(towards) * stop, yaw: towards};
    const pace = input.flies ? Math.max(input.walk * 6, 6) : Math.max(input.walk, 0.4);
    const travel = Math.min(Math.max(Math.max(d - stop, 0) / pace, 3), 25);
    return {id: input.id, flies: input.flies, length: input.length, height: input.height, from: input.from, at: {...at, base: input.ground(at.x, at.z)}, start: input.start, arrive: input.start + travel, leave: input.start + travel + input.feedSeconds, bouts: feedBouts(`${input.seed}:${input.id}`, input.feedSeconds)};
}

/** A scavenger `u` seconds after the catch, from its start to `leave` (then the scene walks it back to its schedule). */
export function scavengerAt(v: ScavengeVisit, u: number): ActPose {
    if (u < v.arrive) {
        const k = smooth((u - v.start) / Math.max(v.arrive - v.start, 0.1));
        const x = lerp(v.from.x, v.at.x, k);
        const z = lerp(v.from.z, v.at.z, k);
        const yaw = heading(v.at.x - v.from.x + 1e-9, v.at.z - v.from.z);
        // A flyer comes in high and glides down to land; a walker walks.
        const y = lerp(v.from.base, v.at.base, k) + (v.flies ? Math.sin(Math.PI * Math.min(k * 1.1, 1)) * Math.max(6, v.length * 8) * (1 - k * 0.3) : 0);
        const speed = Math.hypot(v.at.x - v.from.x, v.at.z - v.from.z) / Math.max(v.arrive - v.start, 0.1);
        return {x, z, base: y, yaw, pitch: v.flies ? 0.1 * (k > 0.8 ? -1 : 1) : 0, roll: 0, scale: 1, dim: 0, hidden: false, state: v.flies ? (k > 0.88 ? "land" : k > 0.55 ? "glide" : "fly") : "walk", speed};
    }
    const beat = feedBeatAt(v.bouts, u - v.arrive);
    return {x: v.at.x, z: v.at.z, base: v.at.base, yaw: v.at.yaw + beat.look, pitch: beat.pitch, roll: 0, scale: 1, dim: 0, hidden: false, state: beat.state, speed: 0};
}

// MARK: On the stage

/** The doing a hunter's pose says (the card), from the chase into the meal. */
const DOING_KEY: Record<MealDoing, NonNullable<ActPose["meal"]>> = {eating: "eating", caching: "caching", toWater: "toWater", drinking: "drinking", resting: "resting"};

/**
 * The chase and the meal as one stage: the chase (`acts.ts` mealStage with `meal: true`) up to the catch, then the
 * script. `carcassEnd` is when the prey goes (u after the catch); a stage played in a replay shows `show` seconds of
 * the meal (it is a summary); the live world plays it all.
 */
export function mealOnStage(stage: MealStage, script: MealScript, show: number, carcassEnd: number): MealStage {
    const at = stage.catchAt ?? stage.seconds;
    const catchPrey = stage.prey(at);
    return {
        ...stage,
        seconds: at + show,
        predator: (t) => {
            if (t < at) {
                const p = stage.predator(t);
                return p ? {...p, meal: "hunting"} : p;
            }
            const pose = predatorAt(script, t - at);
            return {...pose, meal: DOING_KEY[pose.doing]};
        },
        prey: (t) => (t < at ? stage.prey(t) : preyAt(script, t - at, catchPrey, carcassEnd))
    };
}
