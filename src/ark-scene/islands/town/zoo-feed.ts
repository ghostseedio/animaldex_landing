/**
 * ZOO FEEDING TIME (owner via coordinator 70, 2026-12-05: "the zoo keeper just continuously walks into the fence and no
 * visual food is thrown into the enclosure, so I can't see the animals eat"): one plan, a pure function of the enclosure,
 * its residents and the island clock, that the keeper (`humans/carers.ts`), the food (`render/zoo-life.ts`) and the
 * residents' meal (the scene's `zooFeedAct`) all read, so all three agree for every viewer.
 *
 * - The keeper walks in along the keepers' path at a walking pace to the enclosure's feeding hatch (the hatch on its back
 *   fence, `solids.ts` zoo:<id>:hatch; a house's keeper door at the same place on its back wall), stands just outside the
 *   fence facing in, and throws the food in one piece at a time over it (a two-handed heave, the people rig's `chop` at
 *   its cycle, `THROW_SECONDS`); a house's keeper puts it down through the door (`placed`). Then they walk back out.
 * - The food is each resident's own by its diet (`residentFood`): meat for the carnivores (a whole rodent for a snake),
 *   fish for seals, penguins, otters and crocodiles, hay for the grazers, browse for the browsers, fruit and veg for the
 *   primates and the omnivores, seed for the seed eaters, insects for the insect eaters. Each piece flies an arc from
 *   the keeper's hands and lands on the drawn floor in a fan in front of the hatch (`feedStation`), and stays there.
 * - Each piece is its eater's (one a resident, `MAX_ITEMS` at most, the rest sharing): it walks to it once it has landed
 *   and eats it (head down, its eat clip; a big cat lying over it), the piece shrinking as it is eaten (`left`), gone
 *   when it is done. A piece's eating takes its food's time (`EAT_SECONDS`), within the feeding's half hour.
 *
 * The old station (`ZooEnclosure.feeding`, 1.4 m in from the back fence at 0.3 of its width) lay inside the keepers'
 * shed (`solids.ts` zoo:<id>:shed): the food was drawn inside the shed. It is kept for the world's samples (its hashes);
 * the feeding now goes to `feedStation`.
 *
 * Town frame (x east, z south). Times: seconds into the keeper's visit to this enclosure (`visitStart`, island hours).
 */

import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {hashText, inPoly, local, type Pt} from "@/ark-scene/islands/town/geom";
import {FAST_DAY, FEED_HOURS, WEEKLY_FEED_DAY} from "@/ark-scene/islands/town/zoo-life";
import {zooFeedingTimes, ZOO_TYPES, type ZooEnclosureType, type ZooRhythm} from "@/ark-scene/islands/town/zoo-types";

export {zooFeedingTimes};
import {behaviourProfile} from "@/ark-scene/behaviour-profile";

export type ZooFeedFood = "meat" | "prey" | "fish" | "hay" | "browse" | "fruit" | "seed" | "insects" | "pellets";

/** Staffing, as the server's `carers.ts` (keep the two the same; `ark-carers.test.ts` pins these values). */
export const ENCLOSURES_PER_KEEPER: Readonly<Record<string, number>> = {
    aquarium: 1, aviaries: 3, bears_wolves: 2, big_cats: 1, childrens_farm: 2, hoofstock_paddocks: 2, insect_house: 1,
    nocturnal_house: 1, penguin_seal_pools: 1, primate_house: 1, reptile_house: 1, savanna_paddocks: 2, small_mammals: 4
};

/** A keeper's section ('keeper:aviaries:0' covers aviaries 1-3). */
export function keeperOf(enclosure: string): string {
    const m = /^(.*)-(\d+)$/.exec(enclosure);
    const type = m ? m[1] : enclosure;
    const n = m ? Number(m[2]) : 1;
    return `keeper:${type}:${Math.floor((Math.max(1, n) - 1) / (ENCLOSURES_PER_KEEPER[type] ?? 2))}`;
}

/** Pieces thrown in one feeding at most (a bigger group shares them: a hay flake fed on by several). */
export const MAX_ITEMS = 8;
/** One throw: the people rig's `chop` (a two-handed heave over the shoulder), its cycle (s) and the moment it lets go. */
export const THROW_SECONDS = 1.6;
export const THROW_RELEASE = 0.6;
/** A piece's flight (s) from the hands to the floor. */
export const FLIGHT_SECONDS = 0.9;
/** The keeper's walking pace (m/s) and how long they stay watching after the last piece (s). */
export const KEEPER_PACE = 1.1;
export const WATCH_SECONDS = 20;
/** From a piece landing to its eater at it (s): a look, the few steps from where the feeding gathered it. */
export const COME_SECONDS = 6;
/** How long a piece takes to eat (s), by its food (an estimate from keepers' feeds: a flake of hay grazed through in about a quarter of an hour, a fish swallowed in seconds). */
export const EAT_SECONDS: Record<ZooFeedFood, number> = {meat: 600, prey: 150, fish: 60, hay: 900, browse: 720, fruit: 300, seed: 360, insects: 180, pellets: 300};

/** Where the keeper stands and where the food goes in, for an enclosure. */
export type KeeperSpot = {
    /** Where they stand (just outside the fence, facing in) and the way they face. */
    stand: Pt;
    yaw: number;
    /** Where the walk in starts (on the keepers' path behind; the post's own `walkIn` may shorten it). */
    back: number;
    /** The food's middle on the floor (the fan of pieces round it) and the hatch (in the fence) the pieces go over. */
    station: Pt;
    hatch: Pt;
    /** Put down through a keeper door (a house), not thrown over a fence. */
    placed: boolean;
};

const yawOf = (from: Pt, to: Pt) => Math.atan2(to.x - from.x, to.z - from.z);

/**
 * The enclosure's keeper spot: at the feeding hatch on its back fence (`solids.ts` zoo:<id>:hatch, local -w/2+2,
 * -d/2+1.2), the keeper 0.8 m outside the fence; a safari area's at its feeding point on its front fence (it has no
 * hatch); the dome's by its first feeding tray.
 */
export function keeperSpot(e: ZooEnclosure): KeeperSpot {
    const s = e.slot.at;
    const form = ZOO_TYPES[e.type].form;
    if (e.slot.annex === "dome") {
        const station = e.feeding;
        const stand = {x: station.x + 1.4, z: station.z};
        return {stand, yaw: yawOf(stand, station), back: 3.2, station, hatch: station, placed: true};
    }
    if (e.slot.safari) {
        const lx = s.w * 0.3;
        const stand = local(s, lx, s.d / 2 + 0.8);
        const hatch = local(s, lx, s.d / 2);
        const station = local(s, lx, s.d / 2 - 3.2);
        return {stand, yaw: yawOf(stand, station), back: 3.2, station, hatch, placed: false};
    }
    const lx = -s.w / 2 + 2;
    const stand = local(s, lx, -s.d / 2 - 0.8);
    const hatch = local(s, lx, -s.d / 2);
    // (In front of the hatch, clear of its box (1.2 m in, 0.3 m deep) and the keeper footprint the habitat keeps round it.)
    const station = local(s, lx + 0.6, -s.d / 2 + 3.2);
    return {stand, yaw: yawOf(stand, station), back: 3.2, station, hatch, placed: form === "house"};
}

/** The food's middle (town frame): where the residents gather at feeding time. */
export function feedStation(e: ZooEnclosure): Pt {
    return keeperSpot(e).station;
}

const CROC = /crocodile|alligator|caiman|gharial/;

/** A resident's food by its diet (its behaviour profile's) and its enclosure. */
export function residentFood(slug: string, type: ZooEnclosureType, plan?: string | null): ZooFeedFood {
    if (CROC.test(slug)) return "fish";
    const p = behaviourProfile(slug, plan);
    switch (p.diet) {
        case "meat":
        case "carrion":
            // (A snake is fed a whole prey animal, a rodent; every other carnivore meat on the bone.)
            return p.move === "slither" ? "prey" : "meat";
        case "fish":
            return "fish";
        case "grazer":
            return "hay";
        case "browser":
            return "browse";
        case "fruit":
        case "nectar":
            return "fruit";
        case "seeds":
            return "seed";
        case "insects":
            return "insects";
        case "detritus":
            return "pellets";
        default:
            // An omnivore: the keepers' mix by its house (a bear's meat and fish, a primate's fruit and veg, a farm's pellets).
            return type === "bears_wolves" || type === "big_cats" ? "meat" : type === "childrens_farm" || type === "hoofstock_paddocks" || type === "savanna_paddocks" ? "pellets" : type === "penguin_seal_pools" ? "fish" : type === "aviaries" ? "seed" : "fruit";
    }
}

/** A resident as the feeding reads it: its id, kind and drawn body length (m). */
/** A resident: `times`, its own rhythm's feeding times (island hours): it has a piece only at those (as the engine feeds it). */
export type FeedResident = {id: string; slug: string; length: number; plan?: string | null; times?: readonly number[]};

/** One piece of food: its eaters, what it is, where it lands (town frame) and how big; its times (s into the visit). */
export type FeedItem = {
    k: number;
    eaters: string[];
    food: ZooFeedFood;
    x: number;
    z: number;
    /** Its size (m across) when whole. */
    size: number;
    from: Pt;
    throwAt: number;
    landAt: number;
    eatFrom: number;
    eatTo: number;
};

/** The keeper's visit (s into it): walking in, throwing (or putting down), watching, walking out, gone. */
export type KeeperTimeline = {walkTo: number; throwTo: number; watchTo: number; outTo: number};

/** The keeper's way in from the keepers' path (m, the most: a post's own may be shorter, walked in the same time's end). */
export const KEEPER_WALK = 3.2;

export function keeperTimeline(pieces: number): KeeperTimeline {
    const walk = KEEPER_WALK / KEEPER_PACE;
    const throwTo = walk + Math.max(pieces, 1) * THROW_SECONDS;
    const watchTo = throwTo + WATCH_SECONDS;
    return {walkTo: walk, throwTo, watchTo, outTo: watchTo + walk};
}

/** A piece's size by its food and its eater's length (m across): a lion's joint of meat, a meerkat's dish of insects. */
function sizeOf(food: ZooFeedFood, length: number): number {
    const by: Record<ZooFeedFood, number> = {meat: 0.28, prey: 0.25, fish: 0.3, hay: 0.35, browse: 0.45, fruit: 0.3, seed: 0.35, insects: 0.4, pellets: 0.3};
    const max: Record<ZooFeedFood, number> = {meat: 0.55, prey: 0.2, fish: 0.4, hay: 0.9, browse: 1.4, fruit: 0.5, seed: 0.35, insects: 0.25, pellets: 0.5};
    return Math.min(Math.max(by[food] * Math.max(length, 0.1), 0.08), max[food]);
}

const unit = (key: string) => hashText(key) / 4294967296;

/**
 * The pieces of one feeding: one for each resident fed (`MAX_ITEMS` at most; more residents share them in turn), in a
 * fan in front of the hatch, inside the fence and out of the pool; their times from the keeper's (`keeperTimeline`).
 * `windowLeft`: seconds from the visit's start to the feeding's end (nothing is eaten past it).
 */
export function feedItems(e: ZooEnclosure, residents: readonly FeedResident[], windowLeft: number, key: string): FeedItem[] {
    if (!residents.length || e.type === "aquarium") return [];
    const spot = keeperSpot(e);
    const sorted = residents.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const n = Math.min(sorted.length, MAX_ITEMS);
    const timeline = keeperTimeline(n);
    const inward = yawOf(spot.hatch, spot.station);
    const fx = Math.sin(inward), fz = Math.cos(inward);
    const reach = Math.hypot(spot.station.x - spot.hatch.x, spot.station.z - spot.hatch.z);
    const items: FeedItem[] = [];
    for (let k = 0; k < n; k++) {
        const eaters = sorted.filter((_, i) => i % n === k);
        const lead = eaters[0];
        const food = residentFood(lead.slug, e.type, lead.plan);
        const size = sizeOf(food, Math.max(...eaters.map((r) => r.length)));
        // A fan: each piece its own bearing and its own distance in, spread so the eaters do not stand on each other.
        const bigGap = Math.max(...eaters.map((r) => r.length), 0.3) * 0.9 + 0.4;
        const spread = (k - (n - 1) / 2) * 0.32 + (unit(`${key}:${k}:a`) - 0.5) * 0.18;
        const dist = reach - 0.8 + (k % 2) * Math.min(bigGap, 2.2) + unit(`${key}:${k}:d`) * 0.8;
        let x = spot.hatch.x + Math.sin(inward + spread) * dist;
        let z = spot.hatch.z + Math.cos(inward + spread) * dist;
        // (Inside the fence and on dry ground: drawn in toward the station until it is.)
        for (let t = 0; t < 8 && (!inPoly(e.mask, x, z) || (e.pool && inPoly(e.pool, x, z))); t++) {
            x = (x + spot.station.x) / 2;
            z = (z + spot.station.z) / 2;
        }
        const from = spot.placed ? {x: x - fx * 0.4, z: z - fz * 0.4} : {x: spot.stand.x - fx * 0.15, z: spot.stand.z - fz * 0.15};
        const throwAt = timeline.walkTo + k * THROW_SECONDS + THROW_RELEASE * THROW_SECONDS;
        const landAt = throwAt + (spot.placed ? 0.35 : FLIGHT_SECONDS);
        const eatFrom = landAt + COME_SECONDS + unit(`${key}:${k}:c`) * 4;
        const eatTo = Math.min(eatFrom + EAT_SECONDS[food] * (0.8 + 0.4 * unit(`${key}:${k}:e`)), Math.max(windowLeft, eatFrom + 1));
        items.push({k, eaters: eaters.map((r) => r.id), food, x, z, size, from, throwAt, landAt, eatFrom, eatTo});
    }
    return items;
}

/** How much of a piece is left at `s` (s into the visit): whole until its eater starts, then eaten down to nothing. */
export function itemLeft(item: FeedItem, s: number): number {
    if (s < item.eatFrom) return 1;
    if (s >= item.eatTo) return 0;
    return 1 - (s - item.eatFrom) / Math.max(item.eatTo - item.eatFrom, 1e-3);
}

/** A thrown piece in the air at `s`: its point on the arc (town frame, `y` over its landing floor `floor`), or null when not flying. */
export function itemFlight(item: FeedItem, s: number, handY: number, floor: number): {x: number; y: number; z: number} | null {
    if (s < item.throwAt || s >= item.landAt) return null;
    const u = (s - item.throwAt) / Math.max(item.landAt - item.throwAt, 1e-3);
    const top = Math.max(handY, floor) + 1.6;
    // A parabola from the hands, over the fence's top, down onto the floor.
    const y0 = handY, y1 = floor;
    const y = (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * (top + 0.6) + u * u * y1;
    return {x: item.from.x + (item.x - item.from.x) * u, y, z: item.from.z + (item.z - item.from.z) * u};
}

/**
 * Each enclosure's keeper visit within a feeding (hours after the feeding's start, and its length): the section's
 * keeper goes round its enclosures with residents in turn (`ENCLOSURES_PER_KEEPER`, `carer-posts.ts` keeperOf), the
 * feeding's half hour shared between them.
 */
export function visitOffsets(ids: readonly string[]): Map<string, {offset: number; span: number}> {
    const sections = new Map<string, string[]>();
    for (const id of ids.slice().sort()) {
        const k = keeperOf(id);
        sections.set(k, [...(sections.get(k) ?? []), id]);
    }
    const out = new Map<string, {offset: number; span: number}>();
    sections.forEach((list) => {
        const each = FEED_HOURS / list.length;
        list.forEach((id, i) => out.set(id, {offset: i * each, span: each}));
    });
    return out;
}

/** A feeding in an enclosure now: its pieces, and where in its keeper's visit the clock is (s), or null when none. */
export type FeedNow = {items: FeedItem[]; s: number; key: string};

/**
 * The enclosure's feeding at the island clock (`fed`: `zooFeedingAt`'s window, its start and end in island hours, on
 * island day `day`), its keeper's visit `offset` hours into it (`visitOffsets`), for these residents. `cache` keeps one
 * plan a feeding.
 */
export function feedNow(e: ZooEnclosure, fed: {start: number; end: number} | null, hours: number, day: number, offset: number, residents: readonly FeedResident[], cache: Map<string, FeedItem[]>): FeedNow | null {
    if (!fed) return null;
    // (Only those fed at this feeding: its rhythm's times; zoo_feeding_times, the engine's own meals.)
    const eating = residents.filter((r) => !r.times || r.times.includes(fed.start));
    if (!eating.length) return null;
    const visit = fed.start + offset;
    const s = (hours - visit) * 3600;
    if (s < 0) return null;
    const key = `${e.id}:${day}:${fed.start}:${eating.length}`;
    let items = cache.get(key);
    if (!items) {
        if (cache.size > 64) cache.clear();
        items = feedItems(e, eating, (fed.end - visit) * 3600, key);
        cache.set(key, items);
    }
    return {items, s, key};
}

/** A resident's length (m) for its food's size, from its behaviour profile's size index (an estimate: a lion about 2 m, a meerkat half a metre). */
export function residentLength(slug: string, plan?: string | null): number {
    const size = behaviourProfile(slug, plan).size;
    return Math.min(Math.max((size ?? 30) / 30, 0.2), 3);
}

// MARK: How fed a resident is (zoo_feeding_times: the engine's `zoo-feeding.ts`, the same numbers)

/**
 * Its Fed (0-1) just before a regular feeding, and how far past its longest regular gap it goes hungry: the engine's
 * ZOO_FED_DUE and ZOO_HUNGRY_AFTER (`supabase/functions/_shared/ark-ecology/zoo-feeding.ts`; `ark-zoo-feed.test.ts` pins
 * them). A meal is the keeper's ration, the kind's daily one over its meals a day, so it lasts until the next feeding.
 */
export const ZOO_FED_DUE = 0.45;
export const ZOO_HUNGRY_AFTER = 1.25;
/** How far back a meal is looked for (island days): past a weekly feeder's week (the engine's LOOK_BACK_DAYS). */
const LOOK_BACK_DAYS = 16;

/** Its type fed at all on a weekday (Sunday 0): the reptile house weekly, the big cats' fast day. */
export function fedOnWeekday(type: ZooEnclosureType, weekday: number): boolean {
    if (ZOO_TYPES[type].weekly) return weekday === WEEKLY_FEED_DAY;
    return !(type === "big_cats" && weekday === FAST_DAY);
}

/** Its longest gap between regular feedings (hours): a week for a weekly feeder, else the day's longest. */
export function regularGapHours(type: ZooEnclosureType, rhythm: ZooRhythm): number {
    const times = [...zooFeedingTimes(type, rhythm)].sort((a, b) => a - b);
    if (!times.length) return 24;
    if (ZOO_TYPES[type].weekly) return 7 * 24;
    let most = times[0] + 24 - times[times.length - 1];
    for (let i = 1; i < times.length; i++) most = Math.max(most, times[i] - times[i - 1]);
    return most;
}

/** Its Fed `since` hours after its last meal ended: 1 down to ZOO_FED_DUE at its longest regular gap, on down after. */
export function zooFedLevel(sinceHours: number, gapHours: number): number {
    return Math.min(1, Math.max(0, 1 - (Math.max(0, sinceHours) / gapHours) * (1 - ZOO_FED_DUE)));
}

/** When its last meal ended at or before `nowHours` (island hours since 1970, UTC + offset): a feeding's end. */
export function lastFeedingEnd(type: ZooEnclosureType, rhythm: ZooRhythm, nowHours: number): number | null {
    const times = [...zooFeedingTimes(type, rhythm)].sort((a, b) => b - a);
    const today = Math.floor(nowHours / 24);
    for (let k = 0; k <= LOOK_BACK_DAYS; k++) {
        const d = today - k;
        if (!fedOnWeekday(type, (((d + 4) % 7) + 7) % 7)) continue;
        for (const t of times) {
            const end = d * 24 + t + FEED_HOURS;
            if (end <= nowHours) return end;
        }
    }
    return null;
}

/**
 * How fed a zoo resident is now (the card's Fed, card truth for zoo_feeding_times): it falls from its last meal's end
 * as the engine counts it, and in a feeding it rises only as its own piece is eaten (`piece`: `left`, 1 to 0), from
 * where it was to full; eating while it eats. Null with no meal in the look back (the schedule's reading then).
 */
export function zooFed(type: ZooEnclosureType, rhythm: ZooRhythm, nowHours: number, piece: {s: number; eatFrom: number; eatTo: number; left: number} | null): {value: number; eating: boolean} | null {
    const last = lastFeedingEnd(type, rhythm, nowHours);
    if (last === null) return null;
    const before = zooFedLevel(nowHours - last, regularGapHours(type, rhythm));
    if (!piece) return {value: round2(before), eating: false};
    return {value: round2(before + (1 - before) * (1 - Math.min(Math.max(piece.left, 0), 1))), eating: piece.s >= piece.eatFrom && piece.s < piece.eatTo};
}

function round2(v: number): number {
    return Math.round(v * 100) / 100;
}
