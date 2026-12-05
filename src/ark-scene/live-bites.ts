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
 * Pure in the record and the time (seeded by the row's key): the same for every viewer.
 */

import type {ActPose} from "@/ark-scene/acts";
import type {BiteRecord} from "@/ark-scene/live/bite-lines";
import {hash32} from "@/lib/ark-clock";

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

export type BiteBody = {x: number; y: number; z: number; yaw: number; length: number; height: number};
/** Where on the host she bites: along its body (s: -1 tail, 1 head) and round it (phi: 0 spine, ±π/2 flanks, π belly). */
export type BiteSpot = {s: number; phi: number};
export type HostReaction = {state: string; seconds: number; why: string};

/**
 * The host's reaction to the bite (pure): by its kind. Host classes as the engine has them (`blood-meals.ts`): a person,
 * a mammal, a bird. States are the rig clips the recipes play (`behaviour-blocks.ts`).
 */
export function hostReaction(slug: string, body: string | null): HostReaction {
    if (slug === "human" || /(^|-)(human|person)(-|$)/.test(slug)) return {state: "swipe", seconds: 1.6, why: "swats at it"};
    if (/(cattle|cow|bison|buffalo|yak|zebu|gaur|banteng|ox$)/.test(slug)) return {state: "tail_wave", seconds: 2.6, why: "flicks its tail"};
    // (A horse's skin twitches where it is bitten, the panniculus: a short shiver.)
    if (/(horse|pony|donkey|zebra|mule|ass$|onager|kiang)/.test(slug)) return {state: "shake", seconds: 0.9, why: "twitches its skin"};
    if (/(dog|wolf|fox|coyote|jackal|dingo|terrier|retriever|spaniel|shepherd|hound|poodle|collie|cat$|-cat|lion|tiger|leopard|lynx)/.test(slug)) return {state: "groom", seconds: 2.2, why: "snaps round at its side"};
    if (body === "b") return {state: "groom", seconds: 2.8, why: "preens at the spot"};
    return {state: "shake", seconds: 1.2, why: "shakes"};
}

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

/** How full she is at `t` (0-1): nothing until she feeds, filling as she feeds, full after. */
export function biteEngorged(plan: BitePlan, t: number): number {
    if (t <= plan.probed) return 0;
    return Math.min((t - plan.probed) / Math.max(plan.fed - plan.probed, 1), 1);
}

export type BitePhase = "approach" | "land" | "probe" | "feed" | "lift" | "leave";

/** Her phase at `t` s into the act (null outside it). */
export function bitePhase(plan: BitePlan, t: number): BitePhase | null {
    if (t < 0 || t > plan.seconds) return null;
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
};

type Live<E> = {rec: BiteRecord; plan: BitePlan | null; acting: Map<E, string>; over: boolean};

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
            for (const x of this.acts) if (x.rec.mosquito === r.mosquito && !x.acting.size && x.rec.t0 < r.t0) x.over = true;
            this.acts.push({rec: r, plan: null, acting: new Map(), over: false});
        }
    }
    pins(): string[] {
        return this.acts.flatMap((x) => Array.from(x.acting.values()));
    }
    debug(): Array<{key: string; t0: number; mosquito: string; host: string; seconds: number | null; landed: number | null; probed: number | null; fed: number | null; react: BitePlan["react"]; spot: BiteSpot | null; over: boolean}> {
        return this.acts.map((x) => ({key: x.rec.key, t0: x.rec.t0, mosquito: x.rec.mosquito, host: x.rec.host, seconds: x.plan?.seconds ?? null, landed: x.plan?.landed ?? null, probed: x.plan?.probed ?? null, fed: x.plan?.fed ?? null, react: x.plan?.react ?? null, spot: x.plan?.spot ?? null, over: x.over}));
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
                    const pm = h.at(m, x.rec.t0);
                    const ph = h.at(host, x.rec.t0);
                    // (The two far apart on their days (another island): the line says it, nothing is acted.)
                    if (!pm || !ph || Math.hypot(pm.x - ph.x, pm.z - ph.z) > 60) {
                        x.over = true;
                        continue;
                    }
                    const slug = h.slug(host);
                    x.plan = bitePlan({seed: x.rec.key, mosquito: pm, host: ph, hostSlug: slug, hostBody: h.body(slug)});
                }
                const plan = x.plan;
                if (t > plan.seconds) x.over = true;
                else {
                    const now = h.at(host, epoch);
                    const pose = now ? bitePoseAt(plan, t, now, x.rec.host) : null;
                    if (pose && !h.busy(m)) {
                        h.setAct(m, pose);
                        acting.set(m, x.rec.mosquito);
                    }
                    // The host's reaction, where it is, on its own clip; then back to its day.
                    const r = plan.react;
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
