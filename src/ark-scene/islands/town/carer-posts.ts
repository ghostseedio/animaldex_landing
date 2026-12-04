/**
 * Carers' posts (AnimalDex decision 418; `humans/carers.ts` draws them): where and when each carer works, from the town's
 * placements of the kept animals (loaded with the town). Mirrors the server's staffing (`_shared/ark-ecology/carers.ts`):
 * - a keeper per section of enclosures of a type (`ENCLOSURES_PER_KEEPER`, by the enclosure's number), at each one's
 *   keepers' hatch (just outside its back fence, facing in), at its residents' feeding times and on the morning round;
 * - a farmer per `PENS_PER_FARMER` pens (a farm, a countryside field), at the pen's trough (else by its residents);
 * - a home's owner at each of its pets' tanks, cages and vivaria (facing the glass) and by its garden pets.
 * Pets kept indoors in a room are left out (the room is the people's own, `home-rooms-host.ts`).
 */

import type {CarerPost} from "@/ark-scene/humans/carers";
import {roundVisits, WALK_IN} from "@/ark-scene/humans/carers";
import {solidDistance, townSolids, type TownSolid} from "@/ark-scene/islands/town/solids";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townTrees} from "@/ark-scene/islands/town/trees";
import {FEED_HOURS} from "@/ark-scene/islands/town/zoo-life";
import {zooFeedingTimes, type ZooEnclosureType, type ZooRhythm} from "@/ark-scene/islands/town/zoo-types";
import {townFarmProps} from "@/ark-scene/islands/town/farm";
import {RURAL_TROUGHS} from "@/ark-scene/islands/town/rural";
import {hashText, inBox, local, type Box} from "@/ark-scene/islands/town/geom";
import type {TownPlace} from "@/ark-scene/islands/town/placement";

/** Staffing, as the server's `carers.ts` (keep the two the same; `ark-carers.test.ts` pins these values). */
export const ENCLOSURES_PER_KEEPER: Readonly<Record<string, number>> = {
    aquarium: 1, aviaries: 3, bears_wolves: 2, big_cats: 1, childrens_farm: 2, hoofstock_paddocks: 2, insect_house: 1,
    nocturnal_house: 1, penguin_seal_pools: 1, primate_house: 1, reptile_house: 1, savanna_paddocks: 2, small_mammals: 4
};
export const PENS_PER_FARMER = 4;

/** The morning rounds (island hours) and how long each takes. */
const KEEPER_ROUND = [7.5, 1.2] as const;
const FARM_FEEDS = [7, 16.5] as const;
const FARM_ROUND = 1;
const HOME_ROUND = 0.25;

type Kept = {id: string; place: TownPlace; x: number; z: number};

/** A keeper's section ('keeper:aviaries:0' covers aviaries 1-3). */
export function keeperOf(enclosure: string): string {
    const m = /^(.*)-(\d+)$/.exec(enclosure);
    const type = m ? m[1] : enclosure;
    const n = m ? Number(m[2]) : 1;
    return `keeper:${type}:${Math.floor((Math.max(1, n) - 1) / (ENCLOSURES_PER_KEEPER[type] ?? 2))}`;
}

/** A carer's body's room (m) off a wall, fence, hedge, garden room, bed or trunk. */
const BODY = 0.25;

/**
 * SURFACES (owner, 2026-12-05: "humans don't walk into or towards walls"): whether a carer may stand at a point outdoors,
 * a body clear of the town's solids, its buildings and its trees' trunks. Built once per call of `carerPosts`.
 */
function outdoorFree(): {free: (x: number, z: number) => boolean; indoors: (x: number, z: number) => boolean} {
    const plan = townPlan();
    const cell = 8;
    const grid = new Map<number, TownSolid[]>();
    const key = (i: number, j: number) => i * 4096 + j;
    const solids: TownSolid[] = [...townSolids([], plan), ...townTrees(plan).filter((t) => !t.low).map((t): TownSolid => ({id: `tree-${t.seed}`, kind: "post", shape: "circle", x: t.x, z: t.z, r: Math.max(t.trunk, 0.12), base: 0, top: 0, gap: 0}))];
    for (const s of solids) {
        const r = s.shape === "circle" ? s.r : s.shape === "box" ? Math.hypot(s.hw, s.hd) : s.r + Math.hypot(s.bx - s.ax, s.bz - s.az) / 2;
        const cx = s.shape === "segment" ? (s.ax + s.bx) / 2 : s.x;
        const cz = s.shape === "segment" ? (s.az + s.bz) / 2 : s.z;
        for (let i = Math.floor((cx - r - BODY) / cell); i <= Math.floor((cx + r + BODY) / cell); i++) {
            for (let j = Math.floor((cz - r - BODY) / cell); j <= Math.floor((cz + r + BODY) / cell); j++) {
                const list = grid.get(key(i, j));
                if (list) list.push(s);
                else grid.set(key(i, j), [s]);
            }
        }
    }
    const indoors = (x: number, z: number) => plan.buildings.some((b) => inBox(b.at, x, z, 0));
    return {
        indoors,
        free: (x, z) => !plan.buildings.some((b) => inBox(b.at, x, z, BODY)) && !(grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []).some((s) => solidDistance(s, x, z) < BODY)
    };
}

/** How far back from a post its walk in may start (m): the way behind it clear (outdoors), or within its own building (indoors). */
function clearBack(x: number, z: number, yaw: number, room: ReturnType<typeof outdoorFree>): number {
    const home = townPlan().buildings.find((b) => inBox(b.at, x, z, 0));
    const ok = home ? (px: number, pz: number) => inBox(home.at, px, pz, -BODY) : room.free;
    for (let s = 0.1; s <= WALK_IN + 1e-6; s += 0.1) if (!ok(x - Math.sin(yaw) * s, z - Math.cos(yaw) * s)) return Math.max(0, Math.round((s - 0.1) * 10) / 10);
    return WALK_IN;
}

/** The way from `from` to `to` as a yaw (forward is (sin, cos)). */
function yawTo(fx: number, fz: number, tx: number, tz: number): number {
    return Math.atan2(tx - fx, tz - fz);
}

/** Every carer's posts for the kept animals placed now (town frame). `rhythms`: each enclosure's residents' rhythms. */
export function carerPosts(kept: readonly Kept[], rhythms: ReadonlyMap<string, readonly ZooRhythm[]>): CarerPost[] {
    const posts: CarerPost[] = [];
    let built: ReturnType<typeof outdoorFree> | null = null;
    const room = () => (built ??= outdoorFree());
    // Zoo: one post per enclosure with residents; the section's keeper goes round its enclosures in turn.
    const enclosures = new Map<string, NonNullable<TownPlace["enclosure"]>>();
    for (const a of kept) if (a.place.area === "zoo" && a.place.enclosure) enclosures.set(a.place.enclosure.id, a.place.enclosure);
    const sections = new Map<string, string[]>();
    for (const id of Array.from(enclosures.keys()).sort()) {
        const k = keeperOf(id);
        sections.set(k, [...(sections.get(k) ?? []), id]);
    }
    sections.forEach((ids, keeper) => {
        ids.forEach((id, i) => {
            const e = enclosures.get(id)!;
            const at = e.slot.at;
            // The hatch: the feeding station, 1.4 m in from the back fence; the keeper just outside it, facing in.
            const dx = e.feeding.x - at.x, dz = e.feeding.z - at.z;
            const len = Math.hypot(dx, dz) || 1;
            const x = e.feeding.x + (dx / len) * 2.3, z = e.feeding.z + (dz / len) * 2.3;
            const times = new Set<number>();
            for (const r of rhythms.get(id) ?? ["day"]) for (const t of zooFeedingTimes(e.type as ZooEnclosureType, r)) times.add(t);
            const each = FEED_HOURS / ids.length;
            const visits: Array<readonly [number, number]> = Array.from(times).sort((a, b) => a - b).map((t) => [t + i * each, each] as const);
            visits.push([KEEPER_ROUND[0] + (i * KEEPER_ROUND[1]) / ids.length, KEEPER_ROUND[1] / ids.length]);
            const yaw = yawTo(x, z, at.x, at.z);
            posts.push({carer: keeper, kind: "keeper", x, z, yaw, near: null, visits, walkIn: clearBack(x, z, yaw, room())});
        });
    });
    // Farms: a pen per farm or field with residents, at its trough; a farmer per PENS_PER_FARMER pens.
    const pens = new Map<string, Kept[]>();
    for (const a of kept) if (a.place.area === "farm") pens.set(a.place.place, [...(pens.get(a.place.place) ?? []), a]);
    const troughs = [...townFarmProps().filter((p) => p.kind === "trough").map((p) => ({at: p.at, farm: p.farm as string | null})), ...RURAL_TROUGHS.map((at) => ({at, farm: null}))];
    const penIds = Array.from(pens.keys()).sort();
    const rounds: string[][] = [];
    penIds.forEach((id, i) => (rounds[Math.floor(i / PENS_PER_FARMER)] ??= []).push(id));
    rounds.forEach((round, r) => {
        const visits = roundVisits(round.length, FARM_FEEDS, FARM_ROUND);
        round.forEach((id, i) => {
            const residents = pens.get(id)!;
            const pen = residents.find((a) => a.place.pen)?.place.pen ?? null;
            const cx = pen ? pen.x : residents[0].x, cz = pen ? pen.z : residents[0].z;
            let best: Box | null = null;
            let bestD = Infinity;
            for (const t of troughs) {
                if (t.farm !== null && t.farm !== id) continue;
                const d = Math.hypot(t.at.x - cx, t.at.z - cz);
                if (d < bestD && d < (pen ? Math.max(pen.w, pen.d) : 12)) {
                    bestD = d;
                    best = t.at;
                }
            }
            // At the trough's long side, facing it; else a step from the first resident's spot.
            const spot = best ? local(best, 0, best.d / 2 + 0.55) : {x: residents[0].x + 1.2, z: residents[0].z + 0.6};
            const look = best ? {x: best.x, z: best.z} : {x: residents[0].x, z: residents[0].z};
            const yaw = yawTo(spot.x, spot.z, look.x, look.z);
            posts.push({carer: `farmer:${r}`, kind: "farmer", x: spot.x, z: spot.z, yaw, near: null, visits: visits[i], walkIn: clearBack(spot.x, spot.z, yaw, room())});
        });
    });
    // Homes: the owner at each display (tank, cage, vivarium, pond) and by each garden pet, at the home's own hours.
    const homes = new Map<string, Kept[]>();
    for (const a of kept) if (a.place.area === "house" && a.place.where !== "indoor") homes.set(a.place.place, [...(homes.get(a.place.place) ?? []), a]);
    homes.forEach((pets, home) => {
        const u = hashText(`carer|${home}`) / 4294967296;
        const seen = new Set<string>();
        const spots: Array<{x: number; z: number; yaw: number; near: number | null; walkIn: number}> = [];
        for (const a of pets.sort((p, q) => (p.id < q.id ? -1 : 1))) {
            const d = a.place.display;
            if (d) {
                if (seen.has(d.id)) continue;
                seen.add(d.id);
                const box: Box = {x: d.x, z: d.z, w: d.w, d: d.d, rot: d.rot};
                const front = local(box, 0, d.d / 2 + 0.55);
                const yaw = yawTo(front.x, front.z, d.x, d.z);
                spots.push({x: front.x, z: front.z, yaw, near: d.form === "pond" ? null : d.floor, walkIn: clearBack(front.x, front.z, yaw, room())});
            } else if (spots.length < 3) {
                // (By a garden pet: a step from it (1 m, from the south-east round), on a free spot, the way in clear:
                // the longest; was always (0.9, 0.5) off, in a garden room, a bed or a house's wall for 11 of 53.)
                let best: {x: number; z: number; yaw: number; back: number} | null = null;
                for (let k = 0; k < 12 && (!best || best.back < WALK_IN); k++) {
                    const turn = Math.atan2(0.9, 0.5) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
                    const x = a.x + Math.sin(turn) * 1.03;
                    const z = a.z + Math.cos(turn) * 1.03;
                    if (!room().free(x, z)) continue;
                    const yaw = yawTo(x, z, a.x, a.z);
                    const back = clearBack(x, z, yaw, room());
                    if (!best || back > best.back) best = {x, z, yaw, back};
                }
                if (best) spots.push({x: best.x, z: best.z, yaw: best.yaw, near: null, walkIn: best.back});
            }
        }
        const visits = roundVisits(spots.length, [7 + u * 1.2, 18 + u * 1.5], HOME_ROUND * Math.min(3, spots.length));
        spots.forEach((s, i) => posts.push({carer: `owner:${home}`, kind: "owner", ...s, visits: visits[i]}));
    });
    return posts;
}
