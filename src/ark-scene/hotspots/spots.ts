/**
 * HOTSPOT-STAGING (owner 2026-12-21: "yes build the hotspot staging and animation clips"): the places that pull animals
 * together at the right hour of their day, as a READ model. Nothing here moves an animal or reaches the engine: it only says
 * where the camera could look, and who could be there.
 *
 * The rules are the HOTSPOTS-STUDY's (AnimalDex `~/AnimalDex-work/hotspots/hotspots-engine.patch`, `hotspots.ts`, never merged),
 * read from each kind's own data, never a named pair or a script:
 *
 *   WATER   a land animal that drinks (its behaviour profile drinks; its atlas sheet neither aquatic nor amphibious) drinks at
 *           dawn (05:30-07:30) and dusk (17:30-19:30) island time, at the fresh-water shore points within its reach (fliers
 *           260 m, walkers 10x home range, 40-200 m; the study sent it to the nearest, a read counts it at each it could come
 *           to). Shore points: the island's fresh-water cells with land 2 cells off, one per 40 m cell (waterholes).
 *   FRUIT / NECTAR  a fruit or nectar eater feeds at its zone's tree (the eaters' home nearest their centroid in that zone) in
 *           its morning (07:00-10:00) or, nocturnal, its evening (20:00-23:00), within its reach.
 *   ROOST   a social flier (sociality group, flies) gathers before sleep (diurnal 17:00-19:00, nocturnal 04:30-06:30) at its
 *           zone's communal roost of its roost type (the same centroid rule): mixed-species roosts happen, as in life.
 *   LEK     a kind whose courtship system is a lek (the engine's `courtship-choice.ts` SYSTEMS) displays at dawn (05:00-08:00)
 *           at its island's display ground (its homes' centroid rule).
 *
 * Who is near one NOW is not this file's guess: it is where the scene draws each member (the shared clock's layout, the
 * engine's own positions module), within `NEAR_M`, awake, on its feet. Pure (the scene's glue passes the atlas and the drawn).
 */

export type HotspotType = "water" | "fruit" | "nectar" | "roost" | "lek";

export type HotspotWindow = readonly [number, number];

export type Hotspot = {
    id: string;
    type: HotspotType;
    island: string;
    x: number;
    z: number;
    /** Island hours it is used (from, to), as the members' windows say. */
    windows: HotspotWindow[];
    /** The animals whose rule brings them here (ids, sorted). */
    members: string[];
};

/** One animal as the rules read it: its home (the engine's `homeOf`) and its kind's data. */
export type HotspotAnimal = {
    id: string;
    island: string;
    zone: string;
    /** Its kind (species profile id): the lek rule's key. */
    kind: string;
    x: number;
    z: number;
    activity: string | null;
    sociality: string | null;
    diet: string | null;
    /** Its behaviour profile drinks (a drink weight or a water-edge interaction). */
    drinks: boolean;
    flies: boolean;
    aquatic: boolean;
    amphibious: boolean;
    /** Its roost kind (the atlas sheet's). */
    roost: string;
    /** Its everyday home range's radius (m). */
    homeRange: number;
};

export type WaterMask = {x0: number; z0: number; cell: number; nx: number; nz: number; data: ArrayLike<number>};

/**
 * The kinds whose courtship system is a lek: the engine's SYSTEMS (`_shared/ark-ecology/courtship-choice.ts`, from the Ark's
 * own signature behaviours), the species profile ids whose `system` is "lek". A water kind among them (Nile Tilapia) is left
 * to its water; the rule asks for a land display ground.
 */
export const LEK_KINDS: ReadonlySet<string> = new Set([
    "aaa0aa71-be0b-406d-a6c4-5035fcc22465", // Domestic Turkey
    "f17b4330-317e-46ae-9441-c1eb92048b05", // Nile Tilapia
    "36369500-5e4f-43bc-9543-ae2ed7080681" // Raggiana Bird-of-paradise
]);

export const WATER_WINDOWS: readonly HotspotWindow[] = [
    [5.5, 7.5],
    [17.5, 19.5]
];
/** One waterhole per this many metres (a cell of the grid the shore points are thinned on). */
export const WATERHOLE_CELL_M = 40;
/** Drawn within this of the spot (m), a member is "there" for the camera. */
export const NEAR_M = 45;

/** How far it goes to a hotspot (m): a flier 260, a walker ten times its home range, 40-200. */
export function reachOf(a: Pick<HotspotAnimal, "flies" | "homeRange">): number {
    return a.flies ? 260 : Math.max(40, Math.min(200, 10 * a.homeRange));
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The island's waterholes: fresh-water cells (medium 1) with land (medium 0) two cells off in one of 8 directions, one per
 * `WATERHOLE_CELL_M` cell, in the mask's order. `medium` is the atlas's `mediumAt` for the island.
 */
export function waterholes(mask: WaterMask, medium: (x: number, z: number) => number): Array<{x: number; z: number}> {
    const out: Array<{x: number; z: number}> = [];
    const seen = new Set<string>();
    const cell = mask.cell;
    for (let j = 0; j < mask.nz; j++)
        for (let i = 0; i < mask.nx; i++) {
            if ((mask.data[j * mask.nx + i] & 3) !== 1) continue;
            const x = mask.x0 + (i + 0.5) * cell;
            const z = mask.z0 + (j + 0.5) * cell;
            let shore = false;
            for (let a = 0; a < 8 && !shore; a++) if (medium(x + 2 * cell * Math.cos((a * Math.PI) / 4), z + 2 * cell * Math.sin((a * Math.PI) / 4)) === 0) shore = true;
            if (!shore) continue;
            const key = `${Math.floor(x / WATERHOLE_CELL_M)}|${Math.floor(z / WATERHOLE_CELL_M)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({x, z});
        }
    return out;
}

/** Whether its rule makes it a drinker at the water (a land animal that drinks). */
export function isDrinker(a: HotspotAnimal): boolean {
    return a.drinks && !a.aquatic && !a.amphibious;
}

/**
 * Every hotspot of these animals: the water spots (each drinker's nearest waterhole within its reach), and the centroid
 * spots (fruit, nectar, roost, lek: the member's home nearest the group's middle, for a group of 2 or more; a member out of
 * its reach of it is not one). `waterOf(island)`: the island's waterholes. Deterministic (ids sorted), the same for every viewer.
 */
export function buildHotspots(animals: readonly HotspotAnimal[], waterOf: (island: string) => ReadonlyArray<{x: number; z: number}>): Hotspot[] {
    const spots = new Map<string, Hotspot>();
    const join = (spot: Omit<Hotspot, "members" | "windows">, id: string, win: HotspotWindow) => {
        let s = spots.get(spot.id);
        if (!s) spots.set(spot.id, (s = {...spot, windows: [], members: []}));
        if (!s.members.includes(id)) s.members.push(id);
        if (!s.windows.some((w) => w[0] === win[0] && w[1] === win[1])) s.windows.push(win);
    };
    const groups = new Map<string, Array<{a: HotspotAnimal; win: HotspotWindow}>>();
    const group = (key: string, a: HotspotAnimal, win: HotspotWindow) => {
        let g = groups.get(key);
        if (!g) groups.set(key, (g = []));
        g.push({a, win});
    };
    const sorted = [...animals].sort((p, q) => cmp(p.id, q.id));
    for (const a of sorted) {
        const noct = a.activity === "nocturnal";
        if (isDrinker(a)) {
            // (Every waterhole within its reach: the study's visit went to the nearest; a read of who could be at a water's
            // edge now counts it at each it could come to, so one drinking at another of them is seen there.)
            const R = reachOf(a);
            for (const w of waterOf(a.island)) if (Math.hypot(w.x - a.x, w.z - a.z) <= R) for (const win of WATER_WINDOWS) join({id: `water|${a.island}|${w.x}|${w.z}`, type: "water", island: a.island, x: w.x, z: w.z}, a.id, win);
        }
        if (a.diet === "fruit" || a.diet === "nectar") group(`${a.diet}|${a.island}|${a.zone}`, a, noct ? [20, 23] : [7, 10]);
        if (a.sociality === "group" && a.flies) group(`roost|${a.island}|${a.zone}|${a.roost}`, a, noct ? [4.5, 6.5] : [17, 19]);
        if (LEK_KINDS.has(a.kind) && !a.aquatic) group(`lek|${a.island}|${a.kind}`, a, [5, 8]);
    }
    for (const key of [...groups.keys()].sort(cmp)) {
        const g = groups.get(key)!;
        if (g.length < 2) continue;
        const cx = g.reduce((s, m) => s + m.a.x, 0) / g.length;
        const cz = g.reduce((s, m) => s + m.a.z, 0) / g.length;
        let c = g[0];
        let cd = Infinity;
        for (const m of g) {
            const d = Math.hypot(m.a.x - cx, m.a.z - cz);
            if (d < cd) {
                cd = d;
                c = m;
            }
        }
        const spot = {id: `${key}|${c.a.id}`, type: key.split("|")[0] as HotspotType, island: c.a.island, x: c.a.x, z: c.a.z};
        const inReach = g.filter((m) => Math.hypot(m.a.x - spot.x, m.a.z - spot.z) <= reachOf(m.a));
        if (inReach.length < 2) continue;
        for (const m of inReach) join(spot, m.a.id, m.win);
    }
    const out = [...spots.values()];
    for (const s of out) {
        s.members.sort(cmp);
        s.windows.sort((p, q) => p[0] - q[0]);
    }
    return out.sort((p, q) => cmp(p.id, q.id));
}

/** Hours from `hour` to a window's start (0 inside it), round the clock. */
export function hoursUntil(spot: Pick<Hotspot, "windows">, hour: number): number {
    let best = Infinity;
    for (const [from, to] of spot.windows) {
        if (hour >= from && hour < to) return 0;
        best = Math.min(best, (((from - hour) % 24) + 24) % 24);
    }
    return best;
}

/** In use at this island hour (inside one of its windows, give or take `slackH`). */
export function inUse(spot: Pick<Hotspot, "windows">, hour: number, slackH = 0): boolean {
    return spot.windows.some(([from, to]) => {
        const h = ((hour % 24) + 24) % 24;
        return (h >= from - slackH && h < to + slackH) || (h + 24 >= from - slackH && h + 24 < to + slackH);
    });
}

/** One animal as the scene draws it now. */
export type DrawnNow = {id: string; x: number; z: number; awake: boolean; wet: boolean; aloft: boolean; island: string};

/** A hotspot's members drawn within `radius` of it now, awake, on their feet (not swimming, not in the air): nearest first. */
export function nearNow(spot: Hotspot, drawn: ReadonlyMap<string, DrawnNow>, radius = NEAR_M): Array<{id: string; d: number}> {
    const out: Array<{id: string; d: number}> = [];
    for (const id of spot.members) {
        const a = drawn.get(id);
        if (!a || a.island !== spot.island || !a.awake || a.wet || a.aloft) continue;
        const d = Math.hypot(a.x - spot.x, a.z - spot.z);
        if (d <= radius) out.push({id, d});
    }
    return out.sort((p, q) => p.d - q.d || cmp(p.id, q.id));
}
