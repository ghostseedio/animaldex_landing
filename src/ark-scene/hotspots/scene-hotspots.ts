/**
 * HOTSPOT-STAGING: the scene's and the director's hotspot helper. It finds the hotspots of the animals aboard (`spots.ts`,
 * from the engine's own homes: the positions atlas), says which are in use now and who is drawn there, asks the server what
 * those animals really share (`/api/ark/pair-history`, `ark_pair_history_v1`), and picks the pair the camera should look at,
 * the beat they act (`hotspot-beats.ts`) and the line it says (`drama.ts`). **Scene only**: it moves nothing in the engine;
 * the scene's glue (`index.ts` `stageHotspot`) plays the beat on the drawn animals and lets them go.
 *
 * The camera prefers a fresh moment (the story detector's), then the hotspot with the most there, and a pair it has not
 * shown yet (`shown`).
 */

import type {ArkAnimal} from "@/ark-scene/types";
import type {ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {homeOf, mediumAt, type Atlas} from "@/ark-scene/positions/positions";
import {buildHotspots, hoursUntil, inUse, nearNow, waterholes, type DrawnNow, type Hotspot, type HotspotAnimal} from "@/ark-scene/hotspots/spots";
import {beatFor, decodePairHistory, pairCaption, pairKey, pickPair, type PairBeatKind, type PairHistoryRead, type PairSide} from "@/ark-scene/hotspots/drama";

/** The island the hotspots are found on: the wild one (the town's are pets' and a zoo's, kept by people). */
export const HOTSPOT_ISLAND = "wild";
/** The most hotspots a pick asks the server about, and the most animals of one it names. */
export const PICK_SPOTS = 4;
export const PICK_IDS = 12;

export type HotspotShot = {
    spot: {id: string; type: Hotspot["type"]; x: number; z: number};
    /** Who is drawn there now (ids, nearest first). */
    near: string[];
    a: string;
    b: string;
    beat: PairBeatKind;
    /** They may walk to each other: one kind, or a tie of goodwill between them; two strangers of two kinds only look. */
    walk: boolean;
    /** "At the waterhole": the place, in English (the recorder's caption label). */
    label: string;
    /** The pair's real history in one line, or null (no history read). */
    caption: string | null;
    score: number;
    fresh: boolean;
    /** In its hours now (false: picked out of them, `anyHour`). */
    inHours: boolean;
};

export const HOTSPOT_LABEL: Readonly<Record<Hotspot["type"], string>> = {
    water: "At the waterhole",
    fruit: "At the fruit tree",
    nectar: "At the flowers",
    roost: "At the roost",
    lek: "At the display ground"
};

export type SceneHotspotDeps = {
    atlas: () => Atlas | null;
    animals: () => readonly ArkAnimal[];
    profile: (slug: string) => ArkBehaviourProfile;
    /** Where the scene draws it now, or null (not drawn). */
    drawn: (id: string) => DrawnNow | null;
    /** The island's hour now (the scene's light). */
    hour: () => number;
    /** The shared clock (epoch ms). */
    nowMs: () => number;
    /** Either eats the other's kind (the food links' rule). */
    eats: (a: ArkAnimal, b: ArkAnimal) => boolean;
    /** It can lie down here (on the ground, a rig with a rest). */
    canRest: (id: string) => boolean;
    /** Whether the two can be staged now: 0 no (too far apart), 1 where they stand (water between), 2 they can come together. */
    fit?: (a: string, b: string) => 0 | 1 | 2;
    fetchHistory: (ids: readonly string[]) => Promise<unknown>;
};

export type SceneHotspots = {
    /** Every hotspot of the animals aboard (rebuilt when the animals change). */
    all: () => Hotspot[];
    /** The hotspots in use now (or all, `anyHour`), with who is drawn there, the busiest first. */
    now: (o?: {anyHour?: boolean}) => Array<{spot: Hotspot; near: string[]; inHours: boolean; inHoursIn: number}>;
    /** The camera's pick: the hotspot, the pair, the beat and the line. Null: none with two there. */
    pick: (o?: {anyHour?: boolean; shown?: ReadonlySet<string>; spot?: string | null}) => Promise<HotspotShot | null>;
};

export function hotspotAnimal(atlas: Atlas, a: ArkAnimal, profile: ArkBehaviourProfile): HotspotAnimal | null {
    const island = a.island ?? HOTSPOT_ISLAND;
    if (island !== HOTSPOT_ISLAND || a.area || a.enclosure) return null;
    const home = homeOf(atlas, {island, zone: a.zone, slug: a.model_slug, speciesId: a.species_profile_id, slot: a.slot ?? 0, rank: a.slot_rank ?? 0});
    if (!home) return null;
    return {
        id: a.id,
        island,
        zone: a.zone,
        kind: a.kind_species_profile_id ?? a.species_profile_id,
        x: home.x,
        z: home.z,
        activity: a.activity ?? home.sheet.activity ?? null,
        sociality: a.sociality ?? null,
        diet: profile.diet ?? null,
        drinks: (profile.weights.drink ?? 0) > 0 || profile.interactions.includes("drink_edge"),
        flies: home.sheet.flies,
        aquatic: home.sheet.aquatic,
        amphibious: home.sheet.amphibious,
        roost: home.sheet.roost,
        homeRange: home.sheet.hr
    };
}

export function createSceneHotspots(deps: SceneHotspotDeps): SceneHotspots {
    let built: {animals: readonly ArkAnimal[]; atlas: Atlas; spots: Hotspot[]} | null = null;
    const water = new Map<string, Array<{x: number; z: number}>>();

    const all = (): Hotspot[] => {
        const atlas = deps.atlas();
        const animals = deps.animals();
        if (!atlas) return [];
        if (built && built.animals === animals && built.atlas === atlas) return built.spots;
        const list: HotspotAnimal[] = [];
        for (const a of animals) {
            const h = hotspotAnimal(atlas, a, deps.profile(a.model_slug));
            if (h) list.push(h);
        }
        const waterOf = (island: string) => {
            let w = water.get(island);
            if (!w) {
                const isl = atlas.islands[island];
                w = isl ? waterholes(isl.mask, (x, z) => mediumAt(atlas, island, x, z)) : [];
                water.set(island, w);
            }
            return w;
        };
        built = {animals, atlas, spots: buildHotspots(list, waterOf)};
        return built.spots;
    };

    const now = (o: {anyHour?: boolean} = {}) => {
        const hour = deps.hour();
        const out: Array<{spot: Hotspot; near: string[]; inHours: boolean; inHoursIn: number}> = [];
        for (const spot of all()) {
            const inHours = inUse(spot, hour, 0.25);
            if (!inHours && !o.anyHour) continue;
            const drawn = new Map<string, DrawnNow>();
            for (const id of spot.members) {
                const d = deps.drawn(id);
                if (d) drawn.set(id, d);
            }
            const near = nearNow(spot, drawn).map((n) => n.id);
            if (near.length >= 2) out.push({spot, near, inHours, inHoursIn: hoursUntil(spot, hour)});
        }
        return out.sort((p, q) => Number(q.inHours) - Number(p.inHours) || q.near.length - p.near.length || (p.spot.id < q.spot.id ? -1 : 1));
    };

    const pick = async (o: {anyHour?: boolean; shown?: ReadonlySet<string>; spot?: string | null} = {}): Promise<HotspotShot | null> => {
        const byId = new Map(deps.animals().map((a) => [a.id, a]));
        const candidates = now({anyHour: o.anyHour || Boolean(o.spot)})
            .filter((c) => !o.spot || c.spot.id === o.spot)
            .slice(0, PICK_SPOTS);
        if (!candidates.length) return null;
        const nowMs = deps.nowMs();
        let best: HotspotShot | null = null;
        let bestRank = -Infinity;
        for (const c of candidates) {
            const ids = c.near.slice(0, PICK_IDS);
            let read: PairHistoryRead | null = null;
            try {
                read = decodePairHistory(await deps.fetchHistory(ids));
            } catch {
                read = null;
            }
            const sides = new Map<string, PairSide>();
            for (const id of ids) {
                const a = byId.get(id);
                if (a) sides.set(id, {id, name: a.kind_name || a.name, kind: a.kind_species_profile_id ?? a.species_profile_id, owned: Boolean(a.source)});
            }
            const pair = pickPair(ids, sides, read, nowMs, o.shown, deps.fit);
            if (!pair) continue;
            const rank = pair.score + 0.5 * Math.min(c.near.length, 6) + (c.inHours ? 1 : 0);
            if (rank <= bestRank) continue;
            const A = byId.get(pair.a)!;
            const B = byId.get(pair.b)!;
            const eats = deps.eats(A, B) || deps.eats(B, A);
            const beat = beatFor(pair.history, {eats, bothCanRest: deps.canRest(pair.a) && deps.canRest(pair.b)});
            bestRank = rank;
            best = {
                spot: {id: c.spot.id, type: c.spot.type, x: c.spot.x, z: c.spot.z},
                near: c.near,
                a: pair.a,
                b: pair.b,
                beat,
                walk: (A.kind_species_profile_id ?? A.species_profile_id) === (B.kind_species_profile_id ?? B.species_profile_id) || Math.max(pair.history?.tie?.ab ?? 0, pair.history?.tie?.ba ?? 0) > 0,
                label: HOTSPOT_LABEL[c.spot.type],
                caption: pairCaption(pair.history, sides.get(pair.a)!, sides.get(pair.b)!, nowMs, {arkDay: read?.ok ? read.arkDay : undefined, tiesKnown: Boolean(read?.ok)}),
                score: pair.score,
                fresh: pair.fresh,
                inHours: c.inHours
            };
        }
        return best;
    };

    return {all, now, pick};
}

/** The shown set's key for a shot's pair (the director keeps it, so the next pick prefers another). */
export const shotKey = (shot: Pick<HotspotShot, "a" | "b">) => pairKey(shot.a, shot.b);
