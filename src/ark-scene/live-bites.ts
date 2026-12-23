/**
 * BLOOD MEALS acted in the live world (coordinator 70, mosquito brief items 4 and 6, the scene side; 12-05), from the
 * record's row (`live/bite-lines.ts`): the engine decided who bit whom and at which second (`t`); how it looks is here.
 *
 * - The female flies to her host from where her day has her (within `BITE_FROM` m of the host; farther, she comes in
 *   from that far along the same line), wavering as mosquitoes do, and lands on a low spot of its side or a leg
 *   (`biteSpot`: on the host's drawn coat, `riders.ts` hostSurface, then its own mesh as posed this frame).
 * - Probing, proboscis down: `BITE_PROBE` s (Chagas et al. 2014, PNAS 111:6946: probing 15-56 s, medians 29 and 40.5 s;
 *   skin penetration alone averages 6 s, Martin-Martin, Williams & Calvo 2023, Cold Spring Harb Protoc).
 * - Feeding: `BITE_FEED` s, her abdomen filling red (`engorged` 0 → 1: `look-state.ts`'s act look). AN ESTIMATE: the
 *   sources give "seconds to a few minutes" to repletion (2.5-4.2 µL, Boorman 1960); a minute and a bit holds it on the
 *   screen.
 * - She flies off heavier and lower, dipping first (engorged females "somersaulted downwards due to the weight of the
 *   blood", biostor 9144), back toward where her day has her.
 * - The host reacts once while she feeds (`hostReaction`): a person swats, a cow flicks its tail, a dog snaps round at
 *   its flank, a horse's skin twitches, a bird preens there. It never dislodges her here: a swat that kills is the
 *   engine's own record (ANIMATIONS' swatting).
 *
 * SWATTED (ANIMATIONS' `swatted` record; `SwatRecord`): her end in her host's blow. "feeding": the blow lands at the
 * record's moment (the bite's moment + 30 s; here `landed` + that, kept inside her meal) while she is on the coat;
 * "approach": as she comes in, just before she lands (no meal). The host's move is its kind's (`swatMove`: a person's
 * hand swat, a cow's tail, a horse's skin twitch, a dog's or a bird's snap), timed so its blow lands at the swat. She
 * comes off the coat and falls (`SWAT_FALL`), tumbling, wings still, to the ground under her host, and lies on her back
 * there (`SWAT_LIE`) for her body to be the record's death (`live-deaths.ts`) from then on.
 *
 * Pure in the record and the time (seeded by the row's key): the same for every viewer.
 */

import type {ActPose} from "@/ark-scene/acts";
import {swatByHand, type BiteRecord, type SwatRecord} from "@/ark-scene/live/bite-lines";
import {hash32} from "@/lib/ark-clock";
import type {FxSwat} from "@/lib/ark-footsteps";

/** Probing, s (Chagas et al. 2014: medians 29 and 40.5 s). */
export const BITE_PROBE: readonly [number, number] = [24, 40];
/** Feeding to repletion, s: an estimate ("seconds to a few minutes"), held a minute and more on the screen. */
export const BITE_FEED: readonly [number, number] = [65, 85];
/** Farthest she flies in to her host, m (a CO2 plume draws mosquitoes over metres; the act's flight is kept short). */
export const BITE_FROM = 6;
/** Her flight, m/s (mosquitoes fly at well under a metre a second); laden, slower. */
export const BITE_SPEED = 0.55;
export const BITE_SPEED_LADEN = 0.4;
/** How long the last of the approach is a landing (s): she settles from just off the coat onto it. */
export const BITE_LAND = 1.4;
/** How long the first of the leaving is a take-off from the coat (s). */
export const BITE_LIFT = 1.2;
/** Her fall from the blow to the ground (s): a few metres a second, tumbling. */
export const SWAT_FALL = 1.1;
/** She lies where she fell this long (s) in the act, before her body is the death record's. */
export const SWAT_LIE = 30;
/** A feeding swat's moment after her bite's (s) when the records do not say: ANIMATIONS' FEED_SECONDS. */
export const SWAT_AFTER = 30;

export type BiteBody = {x: number; y: number; z: number; yaw: number; length: number; height: number};
/** Where on the host she bites: along its body (s: -1 tail, 1 head) and round it (phi: 0 spine, ±π/2 flanks, π belly). */
export type BiteSpot = {s: number; phi: number};
export type HostReaction = {state: string; seconds: number; why: string};

/** Dogs (and their breeds by name: the models are named for them) and cats: a snap round at the spot. */
const DOGS_CATS = /(dog|wolf|fox|coyote|jackal|dingo|terrier|retriever|spaniel|shepherd|hound|poodle|doodle|collie|samoyed|husky|malamute|labrador|beagle|bulldog|pug|chihuahua|dachshund|corgi|rottweiler|doberman|boxer|schnauzer|akita|shiba|pinscher|setter|pointer|mastiff|great-dane|dalmatian|cat$|-cat|lion|tiger|leopard|lynx)/;

/**
 * The host's reaction to the bite (pure): by its kind. Host classes as the engine has them (`blood-meals.ts`): a person,
 * a mammal, a bird. States are the rig clips the recipes play (`behaviour-blocks.ts`).
 */
export function hostReaction(slug: string, body: string | null): HostReaction {
    if (slug === "human" || /(^|-)(human|person)(-|$)/.test(slug)) return {state: "swipe", seconds: 1.6, why: "swats at it"};
    if (/(cattle|cow|bison|buffalo|yak|zebu|gaur|banteng|ox$)/.test(slug)) return {state: "tail_wave", seconds: 2.6, why: "flicks its tail"};
    // (A horse's skin twitches where it is bitten, the panniculus: a short shiver.)
    if (/(horse|pony|donkey|zebra|mule|ass$|onager|kiang)/.test(slug)) return {state: "shake", seconds: 0.9, why: "twitches its skin"};
    if (DOGS_CATS.test(slug)) return {state: "groom", seconds: 2.2, why: "snaps round at its side"};
    if (body === "b") return {state: "groom", seconds: 2.8, why: "preens at the spot"};
    return {state: "shake", seconds: 1.2, why: "shakes"};
}

/**
 * The host's blow (pure), by its kind as the engine has them: a person's hand swat; a mammal's tail flick or skin twitch
 * or a snap round at its side; a bird's snap. `hit`: how far into the move the blow lands (0-1).
 */
export function swatMove(slug: string, body: string | null): HostReaction & {hit: number} {
    if (swatByHand(slug)) return {state: "swipe", seconds: 1.2, why: "swats her", hit: 0.45};
    if (/(cattle|cow|bison|buffalo|yak|zebu|gaur|banteng|ox$)/.test(slug)) return {state: "tail_wave", seconds: 1.6, why: "flicks its tail at her", hit: 0.5};
    if (/(horse|pony|donkey|zebra|mule|ass$|onager|kiang)/.test(slug)) return {state: "shake", seconds: 0.9, why: "twitches its skin", hit: 0.3};
    if (DOGS_CATS.test(slug)) return {state: "strike", seconds: 1, why: "snaps at her", hit: 0.4};
    if (body === "b") return {state: "strike", seconds: 0.9, why: "snaps at her", hit: 0.4};
    return {state: "shake", seconds: 1, why: "shakes", hit: 0.3};
}

export type SwatPlan = {
    /** When the blow lands (s from the act's start), how full she was then, and the host's move. */
    at: number;
    phase: "approach" | "feeding";
    engorged: number;
    move: {at: number; seconds: number; state: string};
    /** Which way she is knocked (world, unit) and how far she drifts as she falls (m). */
    dx: number;
    dz: number;
    drift: number;
    key: string;
};

export type BitePlan = {
    /** Phase ends, s from the act's start. */
    landed: number;
    probed: number;
    fed: number;
    seconds: number;
    spot: BiteSpot;
    /** Where she comes in from (world), and the way home at the end (where her day had her at the start). */
    from: {x: number; y: number; z: number};
    home: {x: number; y: number; z: number};
    react: {at: number; seconds: number; state: string} | null;
    seed: string;
    /** Swatted (null: she flies home). With one, `seconds` ends after her fall and `SWAT_LIE`. */
    swat?: SwatPlan | null;
};

function seeded(seed: string) {
    let n = 0;
    return () => (hash32(`${seed}#${n++}`) >>> 0) / 4294967296;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => {
    const c = Math.min(Math.max(t, 0), 1);
    return c * c * (3 - 2 * c);
};

/** The plan (pure): her approach from where she is, the spot, the probe and feed, the reaction, the flight home. */
export function bitePlan(input: {seed: string; mosquito: BiteBody; host: BiteBody; hostSlug: string; hostBody: string | null; react?: boolean}): BitePlan {
    const random = seeded(input.seed);
    const {mosquito: m, host: h} = input;
    // A low spot: a leg's top or the lower flank, either side, toward the front or the back (exposed skin; a bird's leg).
    const side = random() < 0.5 ? -1 : 1;
    const spot: BiteSpot = {s: (random() < 0.5 ? -0.45 : 0.35) + (random() - 0.5) * 0.2, phi: side * (1.75 + random() * 0.45)};
    const above = {x: h.x, y: h.y + h.height * 0.6, z: h.z};
    const dx = m.x - h.x;
    const dz = m.z - h.z;
    const d = Math.hypot(dx, dz);
    // (Farther than BITE_FROM: she comes in from that far along the same line, at about her flying height.)
    const from = d <= BITE_FROM ? {x: m.x, y: m.y, z: m.z} : {x: h.x + (dx / d) * BITE_FROM, y: Math.max(h.y + 0.6, Math.min(m.y, h.y + 1.6)), z: h.z + (dz / d) * BITE_FROM};
    const run = Math.hypot(from.x - above.x, from.y - above.y, from.z - above.z);
    const approach = Math.min(Math.max(run / BITE_SPEED, 3), 14) + BITE_LAND;
    const probe = lerp(BITE_PROBE[0], BITE_PROBE[1], random());
    const feed = lerp(BITE_FEED[0], BITE_FEED[1], random());
    const back = Math.hypot(m.x - h.x, m.y - above.y, m.z - h.z);
    const leave = Math.min(Math.max(back / BITE_SPEED_LADEN, 5), 22);
    const landed = approach;
    const probed = landed + probe;
    const fed = probed + feed;
    const reaction = input.react === false ? null : hostReaction(input.hostSlug, input.hostBody);
    // (Once, while she feeds: felt as the probe ends and the meal begins, or a while into it.)
    const react = reaction ? {at: probed - 4 + random() * (feed * 0.6), seconds: reaction.seconds, state: reaction.state} : null;
    return {landed, probed, fed, seconds: fed + leave, spot, from, home: {x: m.x, y: m.y, z: m.z}, react, seed: input.seed};
}

/**
 * The plan with her swat (pure): the blow `after` s after she lands (a feeding swat; kept inside her meal), or just before
 * she lands (an approach swat). The host's own reaction to the bite gives way to the blow.
 */
export function swatPlan(plan: BitePlan, swat: {key: string; phase: "approach" | "feeding"; after?: number | null}, hostSlug: string, hostBody: string | null): BitePlan {
    const random = seeded(`${swat.key}|swat`);
    const at = swat.phase === "approach" ? plan.landed - BITE_LAND * 0.6 : Math.min(Math.max(plan.landed + (swat.after ?? SWAT_AFTER), plan.landed + 3), plan.fed - 1);
    const move = swatMove(hostSlug, hostBody);
    const a = random() * Math.PI * 2;
    const base: BitePlan = {...plan, swat: null};
    const swatted: SwatPlan = {at, phase: swat.phase, engorged: biteEngorged(base, at), move: {at: at - move.seconds * move.hit, seconds: move.seconds, state: move.state}, dx: Math.sin(a), dz: Math.cos(a), drift: 0.08 + random() * 0.2, key: swat.key};
    // (A reaction to the bite before the blow stays; one after it would be at nothing.)
    const react = plan.react && plan.react.at + plan.react.seconds < swatted.move.at ? plan.react : null;
    return {...plan, react, seconds: at + SWAT_FALL + SWAT_LIE, swat: swatted};
}

/** How full she is at `t` (0-1): nothing until she feeds, filling as she feeds, full after (a swatted one: as she was). */
export function biteEngorged(plan: BitePlan, t: number): number {
    if (plan.swat && t > plan.swat.at) return plan.swat.engorged;
    if (t <= plan.probed) return 0;
    return Math.min((t - plan.probed) / Math.max(plan.fed - plan.probed, 1), 1);
}

export type BitePhase = "approach" | "land" | "probe" | "feed" | "lift" | "leave" | "fall" | "dead";

/** Her phase at `t` s into the act (null outside it). */
export function bitePhase(plan: BitePlan, t: number): BitePhase | null {
    if (t < 0 || t > plan.seconds) return null;
    if (plan.swat && t >= plan.swat.at) return t < plan.swat.at + SWAT_FALL ? "fall" : "dead";
    if (t < plan.landed - BITE_LAND) return "approach";
    if (t < plan.landed) return "land";
    if (t < plan.probed) return "probe";
    if (t < plan.fed) return "feed";
    if (t < plan.fed + BITE_LIFT) return "lift";
    return "leave";
}

/**
 * Her pose at `t` (pure): in flight a world point (her `x`, `z`, `base`); on the host `bite.k` 1 (the scene draws her on
 * the host's coat at `bite`'s spot as the host is drawn: the point here is only a stand-in). `host`: where the host's day
 * has it now. Between, `bite.k` blends the flight's point onto the coat (the landing, the take-off).
 */
export function bitePoseAt(plan: BitePlan, t: number, host: BiteBody, hostId: string): ActPose | null {
    const phase = bitePhase(plan, t);
    if (!phase) return null;
    if ((phase === "fall" || phase === "dead") && plan.swat) return swatPoseAt(plan, plan.swat, t, host, hostId);
    const engorged = biteEngorged(plan, t);
    const random = seeded(`${plan.seed}|wobble`);
    const w1 = 0.6 + random() * 0.5;
    const w2 = 1.1 + random() * 0.7;
    const w3 = random() * 6.28;
    const above = {x: host.x, y: host.y + host.height * 0.6, z: host.z};
    const pose = (x: number, y: number, z: number, yaw: number, k: number, state: string, speed: number): ActPose => ({x, z, base: y, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state, speed, with: hostId, bite: {host: hostId, s: plan.spot.s, phi: plan.spot.phi, k, engorged}});
    if (phase === "approach" || phase === "land") {
        // A wavering line in toward the host, slowing as she nears; the landing from just over it onto the coat.
        const span = plan.landed - BITE_LAND;
        const u = phase === "approach" ? Math.min(t / Math.max(span, 0.1), 1) : 1;
        const e = 1 - (1 - u) * (1 - u);
        const fade = 1 - e;
        const x = lerp(plan.from.x, above.x, e) + Math.sin(t * w1 * 3 + w3) * 0.16 * fade;
        const y = lerp(plan.from.y, above.y, e) + Math.sin(t * w2 * 2.3 + w3) * 0.07 * fade + 0.04;
        const z = lerp(plan.from.z, above.z, e) + Math.cos(t * w1 * 2.6 + w3) * 0.16 * fade;
        const yaw = Math.atan2(above.x - plan.from.x, above.z - plan.from.z) + Math.sin(t * w2) * 0.4 * fade;
        const k = phase === "land" ? ease((t - span) / BITE_LAND) : 0;
        return pose(x, y, z, yaw, k, "fly", phase === "approach" ? BITE_SPEED : 0.1);
    }
    if (phase === "probe" || phase === "feed") return pose(above.x, above.y, above.z, host.yaw, 1, "eat", 0);
    // Off again: a dip under the weight first, then away low and slow toward where her day had her.
    const lt = t - plan.fed;
    const span = Math.max(plan.seconds - plan.fed, 0.1);
    const u = Math.min(lt / span, 1);
    const e = u * u * (3 - 2 * u);
    const dip = -0.14 * Math.sin(Math.min(lt / 2.2, 1) * Math.PI);
    // (Her waver, none at either end: off the coat, and settled where her day has her.)
    const waver = 0.08 * Math.sin(Math.PI * u);
    const x = lerp(above.x, plan.home.x, e) + Math.sin(lt * w1 * 2.4 + w3) * waver;
    const y = lerp(above.y, plan.home.y, e) + dip;
    const z = lerp(above.z, plan.home.z, e) + Math.cos(lt * w1 * 2.1 + w3) * waver;
    const yaw = Math.atan2(plan.home.x - above.x, plan.home.z - above.z);
    const k = phase === "lift" ? 1 - ease(lt / BITE_LIFT) : 0;
    return pose(x, y, z, yaw, k, "fly", BITE_SPEED_LADEN);
}

/** Near where her spot on the host's coat is (world; pure): the fall starts here as the drawn spot hands over to it. */
export function spotNear(host: BiteBody, spot: BiteSpot): {x: number; y: number; z: number} {
    const along = spot.s * host.length * 0.5;
    const side = Math.sin(spot.phi) * host.height * 0.3;
    const up = host.height * (0.5 + Math.cos(spot.phi) * 0.45);
    const fx = Math.sin(host.yaw);
    const fz = Math.cos(host.yaw);
    return {x: host.x + fx * along + fz * side, y: host.y + Math.max(up, 0.01), z: host.z + fz * along - fx * side};
}

/** Where her body comes to lie (world; pure in the plan and her host's place at the blow): the ground the act stands her on. */
export function swatRest(plan: BitePlan, swat: SwatPlan, host: BiteBody): {x: number; z: number; base: number; yaw: number} {
    const start = swatStart(plan, swat, host);
    return {x: start.x + swat.dx * swat.drift, z: start.z + swat.dz * swat.drift, base: host.y, yaw: Math.atan2(swat.dx, swat.dz)};
}

function swatStart(plan: BitePlan, swat: SwatPlan, host: BiteBody): {x: number; y: number; z: number; k: number} {
    if (swat.phase === "approach") {
        const before = bitePoseAt({...plan, swat: null}, swat.at, host, "");
        return before ? {x: before.x, y: before.base, z: before.z, k: before.bite?.k ?? 0} : {...spotNear(host, plan.spot), k: 0};
    }
    return {...spotNear(host, plan.spot), k: 1};
}

/** Her fall from the blow, tumbling with her wings still, and then on her back where she lies (dead from the blow). */
function swatPoseAt(plan: BitePlan, swat: SwatPlan, t: number, host: BiteBody, hostId: string): ActPose {
    const start = swatStart(plan, swat, host);
    const rest = swatRest(plan, swat, host);
    const u = Math.min(Math.max((t - swat.at) / SWAT_FALL, 0), 1);
    // (Knocked a little up and out by the blow, then down under her own weight.)
    const y = start.y + (rest.base - start.y) * u * u + Math.sin(Math.PI * Math.min(u * 2, 1)) * 0.04 * (1 - u);
    const x = start.x + (rest.x - start.x) * ease(u);
    const z = start.z + (rest.z - start.z) * ease(u);
    const spin = u * Math.PI * 3;
    // (Off the coat in the first quarter second: the drawn spot hands over to the fall's point.)
    const k = start.k * (1 - ease((t - swat.at) / 0.25));
    const roll = u < 1 ? Math.PI * ease(u) + Math.sin(spin) * 0.6 * (1 - u) : Math.PI;
    return {x, z, base: y, yaw: rest.yaw + spin * 0.4 * (1 - u), pitch: Math.sin(spin * 0.7) * 0.5 * (1 - u), roll, scale: 1, dim: 0, hidden: false, state: "lie", speed: 0, with: hostId, dead: true, bite: {host: hostId, s: plan.spot.s, phi: plan.spot.phi, k: Math.max(k, 0), engorged: swat.engorged}};
}

export type BiteHost<E> = {
    find: (id: string) => E | null;
    /** Where its day has it at `epoch` (a micro animal: its spot), its body as drawn; null: not to be acted (far off, held). */
    at: (entry: E, epoch: number) => BiteBody | null;
    slug: (entry: E) => string;
    body: (slug: string) => string | null;
    /** Whether the host can react where it is (on the ground or a perch of its own day: not in a tank, a burrow, aloft). */
    canReact: (entry: E) => boolean;
    setAct: (entry: E, pose: ActPose | null) => void;
    busy: (entry: E) => boolean;
    /** SWATTED: the blow's sound (`ark-footsteps.ts` "swat"), at its moment (epoch ms) where it lands; absent: none. */
    sound?: (blow: {id: string; at: number; x: number; y: number; z: number; swat: FxSwat}) => void;
};

/** The blow's sound by the host's move: a hand's slap, a tail's swish, a snap's click; a skin twitch none. */
export function swatSound(state: string): FxSwat | null {
    return state === "swipe" ? "slap" : state === "tail_wave" ? "swish" : state === "strike" ? "snap" : null;
}

type SwatAt = {key: string; phase: "approach" | "feeding"; after: number | null};
type Live<E> = {rec: BiteRecord; plan: BitePlan | null; acting: Map<E, string>; over: boolean; swat: SwatAt | null; blowHost: BiteBody | null; heard?: boolean};

/** A feeding swat's bite: the same mosquito and host, bitten up to two minutes before the swat's moment. */
const swatsBite = (bite: BiteRecord, swat: SwatRecord) => bite.mosquito === swat.mosquito && bite.host === swat.host && (typeof bite.moment !== "number" || typeof swat.moment !== "number" || (swat.moment - bite.moment >= 0 && swat.moment - bite.moment <= 120));

/** The blood meals acted from their records (one at a time per mosquito: a newer record ends an older one not begun). */
export class LiveBites<E> {
    private acts: Live<E>[] = [];
    constructor(private host: BiteHost<E>) {}
    get size(): number {
        return this.acts.length;
    }
    addBites(list: BiteRecord[]): void {
        for (const r of [...list].sort((a, b) => a.t0 - b.t0)) {
            if (this.acts.some((x) => x.rec.key === r.key)) continue;
            // (A swat already here for this bite, acted alone and not begun: it becomes this bite's end.)
            const lone = this.acts.find((x) => x.swat?.key === x.rec.key && x.swat.phase === "feeding" && !x.acting.size && !x.over && swatsBite(r, x.rec as SwatRecord));
            if (lone) {
                lone.over = true;
                this.acts.push({rec: r, plan: null, acting: new Map(), over: false, swat: {...lone.swat!, after: typeof r.moment === "number" && typeof lone.rec.moment === "number" ? lone.rec.moment - r.moment : null}, blowHost: null});
                continue;
            }
            for (const x of this.acts) if (x.rec.mosquito === r.mosquito && !x.acting.size && x.rec.t0 < r.t0 && !x.swat) x.over = true;
            this.acts.push({rec: r, plan: null, acting: new Map(), over: false, swat: null, blowHost: null});
        }
    }
    /**
     * Her swats (SWATTED): a feeding one ends its bite's act (the same mosquito and host); one with no bite here (an
     * approach, or its bite's row older than the read) is an act of its own, a flight in cut short by the blow.
     */
    addSwats(list: SwatRecord[]): void {
        for (const r of [...list].sort((a, b) => a.t0 - b.t0)) {
            if (this.acts.some((x) => x.swat?.key === r.key)) continue;
            const bite = r.phase === "feeding" ? this.acts.filter((x) => !x.over && !x.swat && swatsBite(x.rec, r)).sort((a, b) => b.rec.t0 - a.rec.t0)[0] : undefined;
            if (bite) {
                bite.swat = {key: r.key, phase: "feeding", after: typeof r.moment === "number" && typeof bite.rec.moment === "number" ? r.moment - bite.rec.moment : null};
                // (Begun already: the same flight and spot, ended by the blow; its host's kind for the move.)
                const host = bite.plan ? this.host.find(bite.rec.host) : null;
                const slug = host ? this.host.slug(host) : null;
                if (bite.plan) bite.plan = slug ? swatPlan(bite.plan, bite.swat, slug, this.host.body(slug)) : null;
                continue;
            }
            // (Her own act: an older bite of hers not yet begun gives way to it.)
            for (const x of this.acts) if (x.rec.mosquito === r.mosquito && !x.acting.size && !x.swat && x.rec.t0 <= r.t0) x.over = true;
            this.acts.push({rec: r, plan: null, acting: new Map(), over: false, swat: {key: r.key, phase: r.phase, after: r.phase === "feeding" ? SWAT_AFTER : null}, blowHost: null});
        }
    }
    /** Where a swatted mosquito's act leaves her body (world) and when (epoch s): for her death's body to begin from. */
    swatRestOf(mosquito: string): {x: number; z: number; base: number; yaw: number; at: number} | null {
        for (const x of this.acts) {
            const sw = x.plan?.swat;
            if (x.rec.mosquito !== mosquito || !sw || !x.blowHost) continue;
            return {...swatRest(x.plan!, sw, x.blowHost), at: x.rec.t0 + sw.at + SWAT_FALL};
        }
        return null;
    }
    pins(): string[] {
        return this.acts.flatMap((x) => Array.from(x.acting.values()));
    }
    debug(): Array<{key: string; t0: number; mosquito: string; host: string; seconds: number | null; landed: number | null; probed: number | null; fed: number | null; react: BitePlan["react"]; spot: BiteSpot | null; over: boolean; swatKey: string | null; swatAt: number | null; swatMove: SwatPlan["move"] | null}> {
        return this.acts.map((x) => ({key: x.rec.key, t0: x.rec.t0, mosquito: x.rec.mosquito, host: x.rec.host, seconds: x.plan?.seconds ?? null, landed: x.plan?.landed ?? null, probed: x.plan?.probed ?? null, fed: x.plan?.fed ?? null, react: x.plan?.react ?? null, spot: x.plan?.spot ?? null, over: x.over, swatKey: x.swat?.key ?? null, swatAt: x.plan?.swat?.at ?? null, swatMove: x.plan?.swat?.move ?? null}));
    }
    clear(): void {
        for (const x of this.acts) x.acting.forEach((_, e) => this.host.setAct(e, null));
        this.acts = [];
    }
    step(epoch: number): void {
        const h = this.host;
        for (const x of this.acts) {
            const t = epoch - x.rec.t0;
            if (t < 0 || x.over) continue;
            const m = h.find(x.rec.mosquito);
            const host = h.find(x.rec.host);
            const acting = new Map<E, string>();
            if (m && host) {
                if (!x.plan) {
                    let pm = h.at(m, x.rec.t0);
                    const ph = h.at(host, x.rec.t0);
                    // (A film of the record: she comes from close by, since that she reached this host is the record's.)
                    if (x.rec.near && pm && ph && Math.hypot(pm.x - ph.x, pm.z - ph.z) > 12) pm = {...pm, x: ph.x + 5, y: ph.y + 1.5, z: ph.z + 3};
                    // (The two far apart on their days (another island): the line says it, nothing is acted.)
                    if (!pm || !ph || Math.hypot(pm.x - ph.x, pm.z - ph.z) > 60) {
                        x.over = true;
                        continue;
                    }
                    const slug = h.slug(host);
                    const plan = bitePlan({seed: x.rec.key, mosquito: pm, host: ph, hostSlug: slug, hostBody: h.body(slug)});
                    x.plan = x.swat ? swatPlan(plan, x.swat, slug, h.body(slug)) : plan;
                }
                const plan = x.plan;
                if (t > plan.seconds) x.over = true;
                else {
                    const sw = plan.swat;
                    // (From the blow on, where the host was at it: her fall and her body keep to that, not to its walk on.)
                    if (sw && t >= sw.at && !x.blowHost) x.blowHost = h.at(host, x.rec.t0 + sw.at);
                    // (The blow heard once, as it lands: not when the act is first seen long after.)
                    if (sw && t >= sw.at && !x.heard) {
                        x.heard = true;
                        const kind = swatSound(sw.move.state);
                        const at = x.blowHost;
                        if (kind && at && t - sw.at < 0.5) h.sound?.({id: x.rec.key, at: (x.rec.t0 + sw.at) * 1000, x: at.x, y: at.y + at.height * 0.5, z: at.z, swat: kind});
                    }
                    const now = h.at(host, epoch);
                    const ref = sw && t >= sw.at ? x.blowHost : now;
                    const pose = ref ? bitePoseAt(plan, t, ref, x.rec.host) : null;
                    if (pose && !h.busy(m)) {
                        h.setAct(m, pose);
                        acting.set(m, x.rec.mosquito);
                    }
                    // The host's reaction, where it is, on its own clip; then back to its day.
                    const r = sw && t >= sw.move.at - 0.5 ? sw.move : plan.react;
                    if (now && r && t >= r.at && t < r.at + r.seconds && h.canReact(host) && !h.busy(host)) {
                        h.setAct(host, {x: now.x, z: now.z, base: now.y, yaw: now.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: r.state, speed: 0, with: x.rec.mosquito, court: true});
                        acting.set(host, x.rec.host);
                    }
                }
            } else if (t > 600) x.over = true;
            x.acting.forEach((_, e) => {
                if (!acting.has(e)) h.setAct(e, null);
            });
            x.acting = acting;
        }
        this.acts = this.acts.filter((x) => !x.over || x.acting.size);
    }
}
