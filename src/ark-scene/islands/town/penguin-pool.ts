/**
 * ZOO-PENGUINS (the owner, 2026-12-01: "fix the penguin enclosure, the rocks have like 3 polygons, and overall looks
 * hideous, needs a full makeover and enrichment"): the penguin and seal pools as a modern naturalistic exhibit, laid out
 * here once (pure, in the enclosure's local frame: +z toward the visitors) so the drawing (`render/penguin-pool.ts`), the
 * solids and colliders (`solids.ts`) and the residents' spots (`areas.ts` zooSpotsOf) read the same exhibit.
 *
 * - **The pool** keeps the raised pool's box (`raised-pool.ts`: solid to walkers under its water, its swimmers float on
 *   it) but runs to the visitors' glass, its water sunk into the plot's slope (`raisedPoolLevel`: the plot falls about
 *   1 m along it), and its basin goes 1.6 m down through a cut in the drawn ground (`render/penguin-pool.ts` ZOO_POOLS),
 *   so the water is deep, clear and has a bed. At the front the path stands over the water (seen over the glass); at
 *   the back the water stands 0.6 m over the ground, held by a rock bank; between them a beach.
 * - **A beach**: a shallow sand-and-pebble shore on the land side at the front (the shallow entry), rising out of the
 *   water and running down to the ground.
 * - **Rockwork**: the zoo's instanced rocks (`rock-instances.ts`: the wild island's boulders and bedded crags) as a
 *   rim with flat haul-out ledges at the water, a stepped bank, a crag cliff along the fences, rocks on the pool floor.
 * - **Enrichment** (AZA Penguin TAG care manual 2014; ZSL Penguin Beach; Edinburgh's Penguins Rock: `NOTES.md` of the
 *   lane): nest burrows in the rock, timber nest boxes, pebble nest rings, tussock grass on the temperate side (none in the
 *   cold corner), a shade sail and misting posts over the cold corner, floating ice blocks, a keepers' feeding platform.
 *
 * Nothing that stands on the ground is within reach of a land spot (the spots are chosen after the items, clear of them).
 */

import {corners, hashText, local, rng, toLocal, type Box, type Pt} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {PENGUIN_POOL_BED, raisedPoolLevel} from "@/ark-scene/islands/town/raised-pool";
import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";

/** The pool's box in the plot (its share of the plot's width and depth, its middle's offset): `areas.ts` enclosureOn. */
export const PENGUIN_POOL_BOX = {x: -0.12, z: 0.149, w: 0.55, d: 0.596} as const;
/** The basin's depth under the water (m) where it is deepest. */
export const PENGUIN_POOL_DEPTH = PENGUIN_POOL_BED;

/** One rock, as `kit.ts` rock takes it (local x, z; `y` its base, world; half sizes; `crag`: bedded crag over 0.9 m). */
export type PoolRock = {lx: number; lz: number; y: number; sx: number; sy: number; sz: number; turn: number; variant: number; tone: number; kind: "rim" | "ledge" | "bank" | "cliff" | "floor" | "burrow" | "beach" | "scree"; solid: boolean};
/** A thing on the land (local, its radius and height for the colliders). */
export type PoolItem = {lx: number; lz: number; r: number; turn: number; h: number};

export type PenguinPool = {
    id: string;
    box: Box;
    /** The water box (local): x0..x1, z0..z1. */
    pool: {x0: number; x1: number; z0: number; z1: number};
    /** The water's level (world y). */
    level: number;
    /** The beach (local): the stretch of the land-side edge (`x1`) it runs along, and how far out over the land. */
    beach: {z0: number; z1: number; reach: number};
    rocks: PoolRock[];
    burrows: PoolItem[];
    boxes: PoolItem[];
    nests: PoolItem[];
    tussocks: PoolItem[];
    floes: Array<{lx: number; lz: number; w: number; d: number; turn: number}>;
    platform: {lx: number; lz: number; w: number; d: number};
    misters: Pt[];
    shade: Pt[];
    /** The land spots (local): where a resident stands on the ground (beach flats, the nesting ground, burrow mouths). */
    land: Pt[];
    /** The pool spots (local): on the open water. */
    water: Pt[];
    /** What stands on its land (local discs: rockwork, burrows, nest boxes, tussock, posts, the platform): a land spot's body clear of them. */
    obstacles: Array<{lx: number; lz: number; r: number}>;
};

const memo = new Map<string, PenguinPool>();

const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
};

/** The ground's height at a local point of the plot (world y). */
export function plotGround(box: Box, lx: number, lz: number): number {
    const p = local(box, lx, lz);
    return townHeight(p.x, p.z);
}

/** Whether an enclosure is drawn as the penguin exhibit (its raised pool has four corners). */
export function isPenguinPool(e: Pick<ZooEnclosure, "type" | "pool" | "slot">): boolean {
    return e.type === "penguin_seal_pools" && Boolean(e.pool && e.pool.length === 4) && !e.slot.safari && !e.slot.annex;
}

/**
 * The basin's floor and the beach's surface at a local point (world y): under the water the floor (deep, rising to a
 * shelf along the beach), on the beach the sand's top (never under the ground); NaN elsewhere.
 */
export function penguinFloorAt(p: PenguinPool, lx: number, lz: number): number {
    const {x0, x1, z0, z1} = p.pool;
    const inPool = lx >= x0 - 1e-6 && lx <= x1 + 1e-6 && lz >= z0 - 1e-6 && lz <= z1 + 1e-6;
    const along = smooth(p.beach.z0 - 0.6, p.beach.z0 + 0.9, lz) * (1 - smooth(p.beach.z1 - 0.6, p.beach.z1 + 0.3, lz));
    if (inPool) {
        const fromShore = x1 - lx;
        const shelf = 0.04 + fromShore * fromShore * 0.35 + fromShore * 0.3;
        const bumps = 0.12 * Math.sin(lx * 1.3 + lz * 0.7) * Math.cos(lz * 0.9 - lx * 0.4);
        const depth = Math.min(PENGUIN_POOL_DEPTH, PENGUIN_POOL_DEPTH + (shelf - PENGUIN_POOL_DEPTH) * along) - Math.max(bumps, 0) * (1 - along);
        return p.level - Math.max(depth, 0.04);
    }
    if (lx > x1 && lx <= x1 + p.beach.reach && along > 0) {
        const g = plotGround(p.box, lx, lz);
        // (A sand bank holding the water: flat a metre out over the water's line, then down to the ground behind.)
        const top = p.level + 0.05 - Math.max(0, lx - x1 - 1.1) * 0.45;
        return Math.max(g + 0.02, g + (top - g) * along);
    }
    return Number.NaN;
}

/** The exhibit of one penguin enclosure (memoised by its id and plot). */
export function penguinPool(e: Pick<ZooEnclosure, "id" | "pool" | "slot" | "capacity">): PenguinPool {
    const s = e.slot.at;
    const key = `${e.id}|${s.x.toFixed(2)},${s.z.toFixed(2)},${s.w.toFixed(2)},${s.d.toFixed(2)},${s.rot.toFixed(3)}`;
    const hit = memo.get(key);
    if (hit) return hit;
    const q = e.pool!.map((c) => toLocal(s, c.x, c.z));
    const pool = {x0: Math.min(...q.map((c) => c.x)), x1: Math.max(...q.map((c) => c.x)), z0: Math.min(...q.map((c) => c.z)), z1: Math.max(...q.map((c) => c.z))};
    const level = raisedPoolLevel({pool: e.pool, slot: e.slot, type: "penguin_seal_pools"})!;
    const r = rng(hashText(`${e.id}:penguin-pool`));
    const W = s.w / 2;
    const D = s.d / 2;
    // The beach: where the land side's ground comes down to the water (the longest such stretch of that edge), a metre
    // wider each way; the front half of the edge if the ground never meets it.
    let run: [number, number] | null = null;
    let from: number | null = null;
    for (let lz = pool.z0 + 0.5; lz <= pool.z1 - 0.4 + 1e-6; lz += 0.25) {
        const near = Math.abs(plotGround(s, pool.x1 + 0.8, lz) - level) < 0.25;
        if (near && from === null) from = lz;
        if ((!near || lz + 0.25 > pool.z1 - 0.4) && from !== null) {
            const end = near ? lz : lz - 0.25;
            if (!run || end - from > run[1] - run[0]) run = [from, end];
            from = null;
        }
    }
    const span = run && run[1] - run[0] > 1.5 ? run : [pool.z1 - (pool.z1 - pool.z0) * 0.5, pool.z1 - 0.5];
    const beach = {z0: Math.max(pool.z0 + 1.5, span[0] - 0.6), z1: Math.min(pool.z1 - 0.6, span[1] + 0.4), reach: 2.4};
    const p: PenguinPool = {id: e.id, box: s, pool, level, beach, rocks: [], burrows: [], boxes: [], nests: [], tussocks: [], floes: [], platform: {lx: 0, lz: 0, w: 0, d: 0}, misters: [], shade: [], land: [], water: [], obstacles: []};
    const G = (lx: number, lz: number) => plotGround(s, lx, lz);
    const rock = (kind: PoolRock["kind"], lx: number, lz: number, y: number, sx: number, sy: number, sz: number, solid: boolean) => {
        // (Never through the plot's wall onto the lawn outside: its widest half inside the boundary, whatever its turn.)
        const room = Math.min(W - Math.abs(lx), D - Math.abs(lz)) - 0.05;
        const k = Math.max(sx, sz) > room ? Math.max(room, 0.25) / Math.max(sx, sz) : 1;
        p.rocks.push({lx, lz, y, sx: sx * k, sy, sz: sz * k, turn: r() * Math.PI * 2, variant: Math.floor(r() * 997), tone: r(), kind, solid});
    };
    const onBeach = (lz: number) => lz > beach.z0 - 0.3 && lz < beach.z1 + 0.3;
    // The keepers' feeding platform: a timber deck over the water at the pool's back corner on the land side (no rock
    // under it).
    p.platform = {lx: pool.x1 - 0.2, lz: pool.z0 + 0.95, w: 2.2, d: 1.6};
    const underDeck = (lx: number, lz: number) => Math.abs(lx - p.platform.lx) < p.platform.w / 2 + 0.6 && Math.abs(lz - p.platform.lz) < p.platform.d / 2 + 0.5;

    // The rim: rocks along the water's edge set into the water, every third a flat haul-out ledge just over it. Along the
    // front a low coping in front of the acrylic (its glass is the visitors' window); the beach's stretch left open.
    const edges: Array<{a: Pt; b: Pt; out: Pt; side: string}> = [
        {a: {x: pool.x0, z: pool.z0}, b: {x: pool.x1, z: pool.z0}, out: {x: 0, z: -1}, side: "back"},
        {a: {x: pool.x0, z: pool.z0}, b: {x: pool.x0, z: pool.z1}, out: {x: -1, z: 0}, side: "left"},
        {a: {x: pool.x1, z: pool.z0}, b: {x: pool.x1, z: pool.z1}, out: {x: 1, z: 0}, side: "right"}
    ];
    for (const edge of edges) {
        const length = Math.hypot(edge.b.x - edge.a.x, edge.b.z - edge.a.z);
        for (let t = 0.4 + r() * 0.4; t < length - 0.2; t += 1.05 + r() * 0.6) {
            const lx = edge.a.x + ((edge.b.x - edge.a.x) * t) / length + edge.out.x * (r() - 0.35) * 0.4;
            const lz = edge.a.z + ((edge.b.z - edge.a.z) * t) / length + edge.out.z * (r() - 0.35) * 0.4;
            if ((edge.side === "right" && onBeach(lz)) || underDeck(lx, lz)) continue;
            // (None buried: where the ground stands over the water the cut's own wall is the edge.)
            if (lz > pool.z1 - 0.6 || G(lx + edge.out.x * 0.5, lz + edge.out.z * 0.5) > level + 0.2) continue;
            const ledge = r() < 0.3;
            if (ledge) rock("ledge", lx, lz, level - 0.3, 1.0 + r() * 0.5, 0.38, 0.65 + r() * 0.3, false);
            else rock("rim", lx, lz, level - 0.45, 0.7 + r() * 0.45, 0.6 + r() * 0.35, 0.55 + r() * 0.3, false);
        }
    }
    // (WORLD-TOWN: three haul-out ledges at the least: where the plot's ground left few rim rocks (v3's plot, on other
    // ground) its draw gave two; rim rocks evenly along the rim made ledges, just over the water. Today's pools all have
    // three and more, so none changes.)
    const ledgesNow = p.rocks.filter((k) => k.kind === "ledge").length;
    if (ledgesNow < 3) {
        const rims = p.rocks.filter((k) => k.kind === "rim");
        const need = Math.min(3 - ledgesNow, rims.length);
        for (let k = 0; k < need; k++) {
            const q = rims[Math.floor(((k + 0.5) * rims.length) / need)];
            Object.assign(q, {kind: "ledge", y: level - 0.3, sy: 0.38, sx: Math.max(q.sx, 1.0)});
        }
    }
    // The bank: where the ground outside the rim lies under the water, rows of crags stepping down from it (the back, the
    // land side behind the beach, the narrow left strip).
    for (const edge of edges) {
        const length = Math.hypot(edge.b.x - edge.a.x, edge.b.z - edge.a.z);
        for (let row = 0; row < 2; row++) {
            const out = 0.75 + row * 1.2;
            for (let t = 0.2 + r() * 0.5; t < length + (row ? 0.8 : 0); t += 1.3 + r() * 0.6 + row * 0.9) {
                const lx = edge.a.x + ((edge.b.x - edge.a.x) * t) / length + edge.out.x * (out + (r() - 0.5) * 0.4);
                const lz = edge.a.z + ((edge.b.z - edge.a.z) * t) / length + edge.out.z * (out + (r() - 0.5) * 0.4);
                if (Math.abs(lx) > W - 0.5 || Math.abs(lz) > D - 0.5) continue;
                if (edge.side === "right" && lz > beach.z0 - 1.0) continue;
                if (lz > pool.z1 - 0.5 || underDeck(lx, lz)) continue;
                const g = Math.min(G(lx, lz), G(lx - edge.out.x * 0.6, lz - edge.out.z * 0.6));
                const rise = level - g;
                // (Each row lower than the one inside it; none where the ground is at the water already.)
                const top = rise * (row === 0 ? 1.0 : 0.45) + 0.12 + r() * 0.2;
                if (top < 0.4 || (row === 1 && r() < 0.35)) continue;
                const sx = 0.85 + r() * 0.5 - row * 0.15;
                // (The narrow side's strip is one rock mass: bigger crags, overlapping, leaning on the wall behind.)
                const narrow = edge.side === "left";
                rock("bank", lx, lz, g - 0.2, narrow ? sx * 1.35 : sx, (narrow ? Math.max(top, 0.7 + r() * 0.6) : top) + 0.2, narrow ? 0.8 + r() * 0.3 : 0.6 + r() * 0.3, true);
            }
        }
    }
    // The floor's rocks: a few boulders on the bed, two breaking the surface as islets the birds dive off.
    for (let k = 0; k < 7; k++) {
        const lx = pool.x0 + 1.2 + r() * (pool.x1 - pool.x0 - 3.2);
        const lz = pool.z0 + 1.2 + r() * (pool.z1 - pool.z0 - 3.0);
        const islet = k < 1;
        const sy = islet ? PENGUIN_POOL_DEPTH + 0.25 : 0.3 + r() * 0.45;
        rock("floor", lx, lz, level - PENGUIN_POOL_DEPTH - 0.15, 0.5 + r() * 0.5, sy, 0.45 + r() * 0.4, false);
    }
    // The beach's own stones: a scatter of rounded boulders at its sides, where it ends.
    for (const lz of [beach.z0 - 0.4, beach.z1 + 0.2]) {
        for (let k = 0; k < 3; k++) {
            const lx = pool.x1 + 0.4 + k * 0.85 + r() * 0.3;
            const g = penguinFloorAt(p, lx, lz + (lz < beach.z0 ? 0.6 : -0.6));
            rock("beach", lx, lz + (r() - 0.5) * 0.4, (Number.isFinite(g) ? Math.min(g, G(lx, lz)) : G(lx, lz)) - 0.15, 0.4 + r() * 0.3, 0.4 + r() * 0.3, 0.35 + r() * 0.2, true);
        }
    }
    // The cliff: bedded crags along the back and side fences (in front of the barrier's backing wall), taller at the back.
    const cliff = (ax: number, az: number, bx: number, bz: number, low: number, high: number, gapEvery: number, nx: number, nz: number) => {
        const length = Math.hypot(bx - ax, bz - az);
        let i = 0;
        for (let t = 0.4; t < length - 0.2; t += 1.05 + r() * 0.55) {
            i++;
            if (gapEvery && i % gapEvery === 0) continue;
            const lx = ax + ((bx - ax) * t) / length;
            const lz = az + ((bz - az) * t) / length;
            const g = G(lx, lz);
            const h = low + r() * (high - low);
            rock("cliff", lx, lz, g - 0.25, 0.75 + r() * 0.55, h + 0.25, 0.55 + r() * 0.3, true);
            // A second, smaller crag on its shoulder: a ragged skyline.
            if (r() < 0.55) rock("cliff", lx + (r() - 0.5) * 0.6, lz + (r() - 0.5) * 0.3, g + h * 0.55, 0.45 + r() * 0.35, h * 0.45 + 0.2, 0.4 + r() * 0.2, false);
            // Scree at its foot: a cobble or two fallen off it (small, too low to stop a bird).
            for (let c = r() < 0.7 ? 1 + Math.floor(r() * 2) : 0; c > 0; c--) {
                const out = 0.95 + r() * 0.5;
                const sx = 0.13 + r() * 0.15;
                const cx = lx + nx * out + (r() - 0.5) * 0.7 * (1 - Math.abs(nx));
                const cz = lz + nz * out + (r() - 0.5) * 0.7 * (1 - Math.abs(nz));
                rock("scree", cx, cz, G(cx, cz) - sx * 0.35, sx, sx * (0.6 + r() * 0.4), sx * (0.7 + r() * 0.3), false);
            }
        }
    };
    const inset = 0.75;
    cliff(-W + inset, -D + inset, W - inset, -D + inset, 1.5, 2.6, 0, 0, 1);
    cliff(-W + inset, -D + inset, -W + inset, pool.z1 - 1.2, 1.2, 2.0, 0, 1, 0);
    cliff(W - inset, -D + inset, W - inset, D - 1.6, 0.9, 1.6, 3, -1, 0);

    // The nesting ground at the back: burrows in the rock's foot (the cold corner's left, the temperate right), pebble
    // nest rings in the open between them, the shade sail and the misting posts over the cold corner (back left).
    const nestZ = Math.max(-D + 2.6, (pool.z0 - 2.9 - D + 0.9) / 2);
    for (const lx of [-W * 0.62, -W * 0.15, W * 0.4]) {
        const lz = -D + 1.75 + r() * 0.3;
        const turn = (r() - 0.5) * 0.4;
        p.burrows.push({lx, lz, r: 0.95, turn, h: 0.8});
        rock("burrow", lx, lz - 0.15, G(lx, lz) - 0.15, 1.15, 0.95, 0.85, false);
    }
    for (const [lx, lz] of [[-W * 0.42, nestZ], [-W * 0.72, nestZ + 0.6], [-W * 0.05, nestZ + 0.3], [W * 0.2, nestZ - 0.4]] as const) p.nests.push({lx, lz, r: 0.38, turn: r() * 6.28, h: 0.08});
    p.shade.push({x: -W + 1.2, z: -D + 1.4}, {x: -W * 0.05, z: -D + 1.6}, {x: -W * 0.55, z: nestZ + 1.9});
    p.misters.push({x: -W + 1.4, z: nestZ + 1.4}, {x: -W * 0.25, z: -D + 2.4});
    // Timber nest boxes along the land side's fence, half sunk in sand (the temperate birds' burrows); tussock between.
    for (let k = 0; k < 3; k++) {
        const lz = pool.z0 + 0.6 + k * 2.3;
        p.boxes.push({lx: W - 1.75, lz, r: 0.55, turn: -Math.PI / 2 + (r() - 0.5) * 0.3, h: 0.6});
    }
    for (let k = 0; k < 9; k++) {
        const lz = -D + 2.6 + k * ((D * 2 - 5) / 8) + (r() - 0.5) * 0.8;
        const lx = W - 1.3 - r() * 0.5;
        if (p.boxes.some((b) => Math.hypot(b.lx - lx, b.lz - lz) < 1.1)) continue;
        if (lz > pool.z1 - 1.5) continue;
        p.tussocks.push({lx, lz, r: 0.45, turn: r() * 6.28, h: 0.75 + r() * 0.3});
    }
    for (let k = 0; k < 3; k++) p.tussocks.push({lx: W * (0.15 + k * 0.22) + r() * 0.3, lz: -D + 2.3 + r() * 0.4, r: 0.4, turn: r() * 6.28, h: 0.7 + r() * 0.3});
    // Ice blocks afloat: two by the deep end, one by the islet.
    for (let k = 0; k < 3; k++) p.floes.push({lx: pool.x0 + 1.4 + r() * (pool.x1 - pool.x0 - 3.2), lz: pool.z0 + 2 + k * ((pool.z1 - pool.z0 - 5) / 2), w: 0.3 + r() * 0.18, d: 0.24 + r() * 0.16, turn: r() * 3});

    // The land spots, clear of everything that stands on the ground: the beach's flat foot and the land side's open
    // ground, the nesting ground, and one at each burrow's and nest box's mouth.
    const items: PenguinPool["obstacles"] = [
        ...p.rocks.filter((k) => k.kind === "bank" || k.kind === "cliff" || k.kind === "beach").map((k) => ({lx: k.lx, lz: k.lz, r: Math.max(k.sx, k.sz)})),
        ...p.burrows.map((b) => ({lx: b.lx, lz: b.lz - 0.15, r: 1.05})),
        ...p.boxes,
        ...p.tussocks,
        ...p.misters.map((m) => ({lx: m.x, lz: m.z, r: 0.2})),
        ...p.shade.map((m) => ({lx: m.x, lz: m.z, r: 0.2})),
        {lx: p.platform.lx + 0.5, lz: p.platform.lz, r: 1.2}
    ];
    p.obstacles = items;
    const clear = (lx: number, lz: number, margin: number) =>
        Math.abs(lx) < W - 0.9 && Math.abs(lz) < D - 0.9 &&
        // (Off the pool's rim box with a body's room, and off the beach's raised sand.)
        !(lx > pool.x0 - 0.35 - margin && lx < pool.x1 + 0.35 + margin && lz > pool.z0 - 0.175 - margin && lz < pool.z1 + 0.175 + margin) &&
        !(Number.isFinite(penguinFloorAt(p, lx, lz)) && penguinFloorAt(p, lx, lz) > G(lx, lz) + 0.05) &&
        items.every((i) => Math.hypot(i.lx - lx, i.lz - lz) > i.r + margin);
    for (const b of p.burrows) {
        const m = {x: b.lx + Math.sin(b.turn) * 1.35, z: b.lz + Math.cos(b.turn) * 1.35};
        if (clear(m.x, m.z, 0.2)) p.land.push(m);
    }
    for (const b of p.boxes) {
        const m = {x: b.lx - 0.95, z: b.lz};
        if (clear(m.x, m.z, 0.15)) p.land.push(m);
    }
    const want = Math.max(6, Math.round(Math.min(e.capacity, 40) * 0.45));
    const rs = rng(e.slot.seed);
    for (let tries = 0; tries < 400 && p.land.length < want; tries++) {
        const lx = (rs() - 0.5) * (2 * W - 1.8);
        const lz = (rs() - 0.5) * (2 * D - 1.8);
        if (!clear(lx, lz, 0.45)) continue;
        if (p.land.some((m) => Math.hypot(m.x - lx, m.z - lz) < 0.9)) continue;
        p.land.push({x: lx, z: lz});
    }
    // The water spots: a jittered grid over the open water, clear of the islet.
    const islet = p.rocks.find((k) => k.kind === "floor" && k.sy > PENGUIN_POOL_DEPTH);
    const waterWant = Math.max(8, Math.min(e.capacity, 40) - p.land.length);
    const cols = Math.max(2, Math.round(Math.sqrt((waterWant * (pool.x1 - pool.x0)) / (pool.z1 - pool.z0))));
    const rows = Math.ceil(waterWant / cols);
    for (let i = 0; i < cols * rows && p.water.length < waterWant; i++) {
        const lx = pool.x0 + 1.0 + ((pool.x1 - pool.x0 - 2.0) * ((i % cols) + 0.2 + rs() * 0.6)) / cols;
        const lz = pool.z0 + 1.0 + ((pool.z1 - pool.z0 - 2.0) * (Math.floor(i / cols) + 0.2 + rs() * 0.6)) / rows;
        if (islet && Math.hypot(islet.lx - lx, islet.lz - lz) < Math.max(islet.sx, islet.sz) + 0.5) continue;
        p.water.push({x: lx, z: lz});
    }
    memo.set(key, p);
    return p;
}

/**
 * Whether a body (`radius`, town frame) on the exhibit's land stands clear of its rockwork, burrows, boxes and posts and off
 * its water: a land resident's step off its spot (`placement.ts`) is kept only where it is.
 */
export function penguinLandClear(e: Pick<ZooEnclosure, "id" | "pool" | "slot" | "capacity">, x: number, z: number, radius: number): boolean {
    const p = penguinPool(e);
    const l = toLocal(p.box, x, z);
    const {x0, x1, z0, z1} = p.pool;
    if (l.x > x0 - 0.35 - radius && l.x < x1 + 0.35 + radius && l.z > z0 - 0.175 - radius && l.z < z1 + 0.175 + radius) return false;
    return p.obstacles.every((i) => Math.hypot(i.lx - l.x, i.lz - l.z) > i.r + radius);
}

/** The exhibit's spots in the town's frame (land first, then water): `areas.ts` zooSpotsOf. */
export function penguinSpots(e: Pick<ZooEnclosure, "id" | "pool" | "slot" | "capacity">): Pt[] {
    const p = penguinPool(e);
    return [...p.land, ...p.water].map((q) => local(p.box, q.x, q.z));
}

/** A land spot's ground in the town's frame: the ground (the spots are on it, never on the beach's raised sand). */
export function penguinGround(p: PenguinPool, x: number, z: number): number {
    const l = toLocal(p.box, x, z);
    const top = penguinFloorAt(p, l.x, l.z);
    const g = townHeight(x, z);
    return Number.isFinite(top) && top > g ? top : g;
}

/** The water box's corners in the town's frame (the ground's cut under the basin). */
export function penguinHole(p: PenguinPool): Pt[] {
    return corners({x: local(p.box, (p.pool.x0 + p.pool.x1) / 2, (p.pool.z0 + p.pool.z1) / 2).x, z: local(p.box, (p.pool.x0 + p.pool.x1) / 2, (p.pool.z0 + p.pool.z1) / 2).z, w: p.pool.x1 - p.pool.x0, d: p.pool.z1 - p.pool.z0, rot: p.box.rot});
}
