/**
 * The Ark's islands as player control sees them (docs/ark/player-control-contract.md §1; lane PC-LIVE-TERRAIN).
 *
 * Two islands, `wild` and `town`, each in its own local frame (1 cm a unit on the wire): the wild island is world v2's
 * (`setArkWorld("v2")`, which also sets `setNoHamlet`: no hamlet on it), 528 m square round its middle; the town is
 * Part C's, 633.6 m square round its own middle (`ARK_ISLANDS`). A session lives on one island (no crossings in v2).
 *
 * The table and its helpers are pure and light (the server, the page and the wire share them). `openIsland` and
 * `islandSource` bring in the scene's own samplers for an island, its water rule and its pens on demand, through
 * dynamic imports, so nothing of the scene comes with this module (the page's practice mode: its lazy chunk).
 */

import type {CellSource, GroundMesh, PenInfo, PenPart, WaterKindCode} from "@/ark-control/terrain";
import type {ColliderLike, Solid} from "@/ark-control/solids";
import type {RoofIndex} from "@/ark-control/roofs";
import type {TreeIndex} from "@/ark-control/trees";
import type {RockSurfaces} from "@/ark-control/rock-surfaces";
import type {PoolIndex, StoredPool} from "@/ark-control/pools";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

export const ISLAND_IDS = ["wild", "town"] as const;
export type IslandId = (typeof ISLAND_IDS)[number];

export function isIslandId(value: unknown): value is IslandId {
    return typeof value === "string" && (ISLAND_IDS as readonly string[]).includes(value);
}

export function islandIndex(id: IslandId): number {
    return ISLAND_IDS.indexOf(id);
}

export function islandFromIndex(index: number): IslandId | null {
    return ISLAND_IDS[index] ?? null;
}

export type IslandConfig = {
    id: IslandId;
    /** The terrain's half-width (m): the island fits in [-half, half] on x and z, in its own frame. */
    half: number;
    /** Metres per unit of the wire's i16 positions (1 cm covers ±327 m; 2 cm covers ±655 m). */
    unit: number;
};

/**
 * Each island's square and wire unit, as `ARK_ISLANDS` has them with world v2 (the tests hold them to it); an atlas's
 * header replaces an entry when the server loads it (`configureIsland`). 1 cm covers ±327 m: both islands fit.
 */
export const ISLANDS: Record<IslandId, IslandConfig> = {
    // World v2's wild island (`world.ts` TERRAIN_HALF with v2, decision #21's bigger island).
    wild: {id: "wild", half: 264, unit: 0.01},
    // The town (Part C, `islands/town/plan.ts` TOWN_HALF: a 12 × 12 grid of 52.8 m chunks).
    town: {id: "town", half: 316.8, unit: 0.01}
};

/** Replace an island's square from its own data (an atlas's header). */
export function configureIsland(id: IslandId, config: {half: number; unit?: number}): void {
    const unit = config.unit ?? (config.half <= 327 ? 0.01 : 0.02);
    ISLANDS[id] = {id, half: config.half, unit};
}

// MARK: The islands' own data (loaded on demand)

export type IslandOptions = {
    /**
     * The town zoo's open enclosures (`areas.ts` enclosuresIn of a snapshot's zoo animals); default its launch set. The
     * same set as the scene's, or the zoo's fences and pens differ from what viewers see.
     */
    open?: readonly string[];
    /** The code's version (the bake script's bundle hash): part of the source's version, so a code change re-bakes. */
    code?: string;
};

/**
 * Set this process up for one island the way the scene builds it and return its source (Node: the bake script and the
 * tests). The scene's samplers are process-wide (the world switch, the hamlet switch, the island's water, the installed
 * sampler), so a process opens one island:
 * - wild: world v2, chosen before the world module first loads (`globalThis.__ARK_WORLD__`, which `world.ts` reads as it
 *   loads); then `worldSampler()`.
 * - town: `setIslandWater` with the town's own water (as `islands/town/validate-animals.ts`, the scene's local-frame
 *   mirror), then `townWorldSampler(open, origin 0, townColliderSet(open, origin 0))`.
 */
export async function openIsland(id: IslandId, options: IslandOptions = {}): Promise<CellSource> {
    if (id === "wild") {
        const g = globalThis as {__ARK_WORLD__?: string};
        g.__ARK_WORLD__ ??= "v2";
        const world = await import("@/ark-scene/world");
        // (Already loaded as today's island: switched now, which warns if anything sampled it first.)
        if (!world.arkWildWorld()) world.setArkWorld("v2");
        // WORLD-LAYOUT's v3 (asked for before the world loaded): its bigger square.
        if (world.arkWorld() === "v3") configureIsland("wild", {half: (await import("@/ark-scene/islands/wild/frame")).WILD_HALF});
        const {worldSampler} = await import("@/ark-scene/world-sampler");
        return islandSource("wild", worldSampler(), options);
    }
    const open = await openSet(options.open);
    const {setIslandWater} = await import("@/ark-scene/water-level");
    const {townWaterLevel, townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    setIslandWater({level: townWaterLevel, surface: townWaterSurface});
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const sampler = townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0}));
    return islandSource("town", sampler, {...options, open});
}

/**
 * An island's source from a sampler already built for it (the page: the scene's own, `practiceSampler`), with the
 * island's water rule, its solids and its pens. Sets nothing: the sampler must be that island's, in its own frame.
 * - wild: fresh where the scene draws the lake or the river (`water-level.ts` freshWaterAt ≥ 0.5), else the sea; no pens
 *   (world v2's wild island has no hamlet, farm or zoo); its solids the sampler's colliders (`collide/colliders.ts`:
 *   trunks, rocks, logs, bushes, the falls' cliff).
 * - town: fresh where the town has its own water's surface (`townWaterSurface`: the canal, the millpond, the farm and
 *   safari ponds), else the sea (the harbour's basin is the sea's); the zoo's raised pools' own water (`raisedPool`); the
 *   bridges' decks and the breakwaters' walkways (`bridgeHeight`, `HARBOUR_ARMS`); the zoo's, the farms' and the
 *   households' pens; its solids the sampler's colliders (`townColliderSet`), each raised pool's one box as its four rim
 *   walls, and the masonry the colliders leave out: the bridges' parapets and the breakwaters' stone (review finding 4).
 */
export async function islandSource(id: IslandId, sampler: ArkWorldSampler, options: IslandOptions = {}): Promise<CellSource> {
    const {WATER_KIND, ATLAS_FORMAT} = await import("@/ark-control/terrain");
    const {solidsFromColliders} = await import("@/ark-control/solids");
    const half = sampler.half ?? ISLANDS[id].half;
    const code = options.code ?? "dev";
    const colliders = (sampler.colliders?.list ?? []) as unknown as ColliderLike[];
    if (id === "wild") {
        const {freshWaterAt} = await import("@/ark-scene/water-level");
        const solids = solidsFromColliders(colliders);
        const trees = await treePlacesOf(sampler, half, true);
        // Lane SURFACES (coordinator 70, 2026-12-03): on world v3 the ground a body stands on is the drawn mesh's
        // triangles (`terrain.ts` GroundMesh), stored with the atlas; v2 keeps the cells' bilinear ground, to the byte.
        const {arkWorld} = await import("@/ark-scene/world");
        const ground = arkWorld() === "v3" ? (await import("@/ark-scene/grounding/drawn-ground")).drawnGroundMesh() : null;
        // (And the rocks a body stands on are the drawn rocks' triangles, `rock-surfaces.ts`: the owner 2026-12-03, a
        // lizard "sitting in mid air" on a rock's one flat top. v3 only, as the ground.)
        const rocks = arkWorld() === "v3" ? await (await import("@/ark-scene/collide/rock-surfaces")).drawnRockSurfacesWhenIn() : null;
        return {
            island: id,
            half,
            version: `atlas${ATLAS_FORMAT}|${id}|${code}|${sampler.version}|solids:${solidsKey(solids)}${trees ? `|trees:${trees.list.length}` : ""}${ground ? `|ground:${ground.segments}` : ""}${rocks ? `|rocks:${rocksKey(rocks.places)}` : ""}`,
            sampler,
            waterKind: (x, z): WaterKindCode => (freshWaterAt(x, z) >= 0.5 ? WATER_KIND.FRESH : WATER_KIND.SALT),
            penAt: () => 0,
            pens: [],
            solids,
            open: [],
            ...(trees ? {trees} : {}),
            ...(ground ? {ground} : {}),
            ...(rocks ? {rocks} : {})
        };
    }
    const open = await openSet(options.open);
    const {townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    const pens = await townPens(open);
    const extra = await townMasonry(open);
    const {arkWorld} = await import("@/ark-scene/world");
    // (Lane SURFACES 12-04: the garden rooms and raised garden ponds are drawn only for the households that keep pets in
    // them; 244 were invisible walls. On v3 they are not the island's: the page adds the ones it draws, `drawn-homes.ts`.)
    const homes = arkWorld() === "v3" ? (c: ColliderLike) => c.id.startsWith(GARDEN_ROOM_COLLIDER) : () => false;
    const built = solidsFromColliders([...colliders.filter((c) => !extra.replaced.has(c.id) && !homes(c)), ...extra.solids]);
    // (Lane SURFACES, coordinator 70 for the owner, 2026-12-04: "town rocks: solid as drawn". The zoo's rocks a body
    // stands on, walks round and climbs are its drawn rocks' triangles, as the wild island's (`rock-surfaces.ts`); the
    // rock solids they stand for are left out. World v3 only, as the wild island's.)
    const rocks = arkWorld() === "v3" ? await townRocks(open, built) : null;
    const solids = rocks ? built.filter((s) => !rocks.replaced.has(s.id)) : built;
    // (Lane SURFACES, coordinator 70, 2026-12-04: "the town ground: drawn roads, pavements and lawns in the control's
    // town ground, exact". The ground a body stands on is the town's drawn tile and every walk surface drawn on it, as the
    // wild island's is its drawn mesh. World v3 only.)
    const ground = arkWorld() === "v3" ? await townGround(open) : null;
    const roofs = await townRoofs();
    const trees = await treePlacesOf(sampler, half, false);
    // (PC-FEEL: its rooms indoors, from the plan, never stored: the server's atlas gets the same at its load.)
    const {townIndoors} = await import("@/ark-control/indoors-town");
    const indoors = townIndoors();
    // (PC-FEEL: its tanks' water, from the plan for its open set, never stored: the server's atlas gets the same at its load.)
    const {townTanks} = await import("@/ark-control/water-tanks-town");
    const tanks = townTanks(open);
    return {
        island: id,
        half,
        version: `atlas${ATLAS_FORMAT}|${id}|${code}|${sampler.version}|open:${open.join(",")}|solids:${solidsKey(solids)}${trees ? `|trees:${trees.list.length}` : ""}|pools:${poolsKey(extra.pools)}${rocks ? `|rocks:${rocksKey(rocks.surfaces.places)}` : ""}${ground ? `|ground:${ground.segments}:${ground.tops?.count ?? 0}` : ""}`,
        sampler,
        waterKind: (x, z): WaterKindCode => (townWaterSurface(x, z) !== null ? WATER_KIND.FRESH : WATER_KIND.SALT),
        penAt: pens.penAt,
        pens: pens.pens,
        solids,
        deckAt: extra.deckAt,
        poolAt: extra.poolAt,
        pools: extra.pools,
        open,
        roofs,
        indoors,
        tanks,
        ...(trees ? {trees} : {}),
        ...(rocks ? {rocks: rocks.surfaces} : {}),
        ...(ground ? {ground} : {})
    };
}

const townGrounds = new Map<string, GroundMesh>();
/**
 * The town's ground as drawn, in its own frame (`islands/town/drawn-ground.ts` townDrawnHeight): its tile's vertices and
 * the walk surfaces drawn on it for the open set (`validate-animals.ts` townSurfacesFor, without the households' display
 * floors, which only the page knows), built once a set.
 */
export async function townGround(open: readonly string[]): Promise<GroundMesh> {
    const key = open.join(",");
    const hit = townGrounds.get(key);
    if (hit) return hit;
    const [{townTileVertex}, {workTownControlWalk}, {TOWN_HALF, TOWN_SEGMENTS}, {WalkTops}] = await Promise.all([import("@/ark-scene/islands/town/drawn-ground"), import("@/ark-scene/islands/town/walk-sources"), import("@/ark-scene/islands/town/plan"), import("@/ark-control/walk-tops")]);
    // (On the page, the town worker's triangles for this set (`walk-sources.ts`): primed, or worked out off the main
    // thread now, any set; else built here, about 2 s of the scenery built again.)
    const tris = (await workTownControlWalk(open)) ?? (await import("@/ark-scene/islands/town/validate-animals")).townSurfacesFor(open, []).tris;
    const mesh: GroundMesh = {half: TOWN_HALF, segments: TOWN_SEGMENTS, vertex: townTileVertex, tops: new WalkTops(tris, TOWN_HALF)};
    townGrounds.set(key, mesh);
    return mesh;
}

/**
 * The town zoo's rocks as drawn (`islands/town/drawn-rocks.ts`), in a frame whose origin is at `centre` in the town's
 * (practice's) or the town's own, and the rock solids of `solids` they stand for (a pool's rim is kept: a wall a swimmer
 * climbs out over, `terrain.ts` standsOnTop).
 */
export async function townRocks(open: readonly string[], solids: readonly Solid[], centre: {x: number; z: number} | null = null): Promise<{surfaces: RockSurfaces; replaced: Set<string>}> {
    const {townDrawnRocks, replacedBy} = await import("@/ark-scene/islands/town/drawn-rocks");
    const own = townDrawnRocks(open);
    const surfaces = centre ? own.centred(centre) : own;
    return {surfaces, replaced: replacedBy(surfaces, solids, (s) => s.id.includes(":rim"))};
}

/**
 * The drawn trees' places on an island (lane SURFACES, `trees.ts`): every leaf, branch and bark attach point of a tree
 * (as `canopy-points.ts` reads them for practice: a leaf's patch about its size, wood round its point, bark a hand's
 * reach), in the island's frame, as the atlas keeps them. Null: the sampler has none.
 */
async function treePlacesOf(sampler: ArkWorldSampler, half: number, wild: boolean): Promise<TreeIndex | null> {
    const {treeIndexOf} = await import("@/ark-control/trees");
    const {treeHostOf} = await import("@/ark-scene/tree-climb");
    const {drawnTrunkOf} = await import("@/ark-scene/collide/colliders");
    return treeIndexOf(sampler as never, half, treeHostOf, drawnTrunkOf(sampler, wild));
}

/**
 * The town's roofs as drawn (lane SURFACES, `roofs.ts`): every building of the plan, its roof the very
 * triangles the town draws it with (`roof-perch.ts` buildingSolid), each the first time something asks near it.
 */
async function townRoofs(): Promise<RoofIndex> {
    const {townDrawnRoofs} = await import("@/ark-scene/islands/town/roof-perch");
    return townDrawnRoofs();
}

/** A short fingerprint of the drawn rocks' places (their count and a hash of their shapes and matrices). */
function rocksKey(places: readonly {id: string; shape: string; m: readonly number[]}[]): string {
    let h = 2166136261;
    const text = JSON.stringify(places);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return `${places.length}:${(h >>> 0).toString(36)}`;
}

/** A short fingerprint of a solids list (its count and a hash of its numbers), for the source's version. */
function solidsKey(solids: readonly Solid[]): string {
    let h = 2166136261;
    const text = JSON.stringify(solids);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return `${solids.length}:${(h >>> 0).toString(36)}`;
}

/** A garden room's collider id prefix (`islands/town/solids.ts` GARDEN_ROOM, as `colliders.ts` names it). */
const GARDEN_ROOM_COLLIDER = "town:garden-room:";

/** A body walks a breakwater's walkway at this height (m): its stone to the town's level, its slab 0.3 m over it. */
const BREAKWATER_DECK = 0.3;
/** The breakwater's stone body is this wide (m): `render/scenery.ts` draws it 6.5 m wide under the 4.2 m walkway. */
const BREAKWATER_BODY = 6.5;

/**
 * What the town's colliders leave out and the terrain needs (review findings 4 and 5), each from the town's own data:
 * - a raised pool (`raised-pool.ts` raisedPool) is one box over its rim's outside in the colliders (walkers kept out,
 *   swimmers floating over its top); here its four rim walls as drawn (`render/scenery.ts`: the long walls `pw + 0.7`
 *   long, the side walls `pd`, 0.35 thick, centred on the water's edges), to the box's top, and its water inside them
 *   (its level `RAISED_POOL_WATER` over the highest ground at its corners, its bed the drawn bed's top 0.1 m over it);
 * - a canal bridge's two parapets (`canal-bridges.ts`: `PARAPET.thick` thick outside the street's band, 1 m over the
 *   walking surface), in six lengths each as high as its highest part, from just under the town's level so a swimmer
 *   passes under the arch; its deck the street's own height (`bridgeHeight`) over the band;
 * - a breakwater's stone (`HARBOUR_ARMS`, drawn 6.5 m wide from the sea's bed to the town's level) and its walkway
 *   (`BREAKWATER_TOP` wide, 0.3 m over the town's level);
 * - the lock's gate leaves (`lock-gates.ts`), each a rim from under the water to its walkway's top.
 */
async function townMasonry(open: readonly string[]): Promise<{
    solids: ColliderLike[];
    replaced: Set<string>;
    deckAt: (x: number, z: number) => number | null;
    poolAt: (x: number, z: number) => {surface: number; floor: number} | null;
    pools: PoolIndex;
}> {
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {raisedPool, RAISED_POOL_WATER} = await import("@/ark-scene/islands/town/raised-pool");
    const {canalBridges, bridgeAt, bridgeHeight, PARAPET} = await import("@/ark-scene/islands/town/canal-bridges");
    const {HARBOUR_ARMS, BREAKWATER_TOP, TOWN_LEVEL, townPlan} = await import("@/ark-scene/islands/town/plan");
    const {lockGateLeaves, LEAF_FOOT, WALKWAY_TOP, WALKWAY_WIDTH} = await import("@/ark-scene/islands/town/lock-gates");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {local, toLocal} = await import("@/ark-scene/islands/town/geom");
    const {isPenguinPool, penguinPool, penguinFloorAt, plotGround} = await import("@/ark-scene/islands/town/penguin-pool");
    const {PENGUIN_POOL_BED} = await import("@/ark-scene/islands/town/raised-pool");
    const {PoolIndex, poolOf, pondOf} = await import("@/ark-control/pools");
    const {townWaterholes} = await import("@/ark-scene/islands/town/solids");
    const {POND_BANK, POND_BANK_SPAN, POND_BED, POND_DISC, POND_WATER} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const solids: ColliderLike[] = [];
    const replaced = new Set<string>();
    const pools: StoredPool[] = [];
    for (const e of zooLayout(open, townPlan()).enclosures) {
        const box = raisedPool(e);
        if (!box || !e.pool) continue;
        replaced.add(`town:${box.id}`);
        // ZOO-PENGUINS' exhibit as drawn (`penguin-pool.ts`): its water's box at its own level (sunk into the plot's slope),
        // its basin's bed on the drawing's own grid, its rim's walls outside the water (the colliders': `solids.ts`
        // penguinSolids). It was this raised pool's flat box, 0.93 m over the drawn water and 1.25 m off its bed.
        if (isPenguinPool(e)) {
            const p = penguinPool(e);
            const nx = Math.max(2, Math.ceil((p.pool.x1 - p.pool.x0) / 0.55));
            const nz = Math.max(2, Math.ceil((p.pool.z1 - p.pool.z0) / 0.55));
            pools.push(poolOf(p.box, p.pool, p.level, nx, nz, (lx, lz) => penguinFloorAt(p, lx, lz)));
            // Its rim's walls as drawn (`render/penguin-pool.ts`: outside the water, 0.32 m thick, their tops a hand over
            // the water or 3 cm over the ground where it stands higher; none along the beach), in 0.8 m pieces. The
            // colliders' walls (`solids.ts` penguinSolids: a metre over the ground all round, the beach too) kept the
            // penguins in their pool; coordinator 70, 2026-12-03: "every pool kind must be able to get out".
            const {x0, x1, z0, z1} = p.pool;
            const T = 0.32;
            const beachOpen = (lz: number) => lz > p.beach.z0 - 0.2 && lz < p.beach.z1 + 0.2;
            for (const [ax, az, bx, bz, ox, oz, name] of [[x0, z0, x1, z0, 0, -1, "back"], [x0, z0, x0, z1, -1, 0, "left"], [x1, z0, x1, z1, 1, 0, "right"], [x0, z1, x1, z1, 0, 1, "front"]] as const) {
                replaced.add(`town:zoo:${e.id}:rim-${name}`);
                const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8);
                for (let k = 0; k < n; k++) {
                    const at = (t: number) => ({x: ax + (bx - ax) * t + ox * (T / 2), z: az + (bz - az) * t + oz * (T / 2)});
                    const a = at(k / n);
                    const b = at((k + 1) / n);
                    if (name === "right" && beachOpen((a.z + b.z) / 2)) continue;
                    let top = -Infinity;
                    for (let i = 0; i <= 4; i++) {
                        const q = at((k + i / 4) / n);
                        top = Math.max(top, p.level + 0.04, plotGround(p.box, q.x + ox * (T / 2), q.z + oz * (T / 2)) + 0.03);
                    }
                    const wa = local(p.box, a.x, a.z);
                    const wb = local(p.box, b.x, b.z);
                    solids.push({kind: "pond", id: `zoo:${e.id}:rim-${name}:${k}`, shape: "segment", cx: (wa.x + wb.x) / 2, cz: (wa.z + wb.z) / 2, ax: wa.x, az: wa.z, bx: wb.x, bz: wb.z, r: T / 2, y0: p.level - PENGUIN_POOL_BED - 0.1, y1: top, gap: 0});
                }
            }
            continue;
        }
        let ground = -Infinity;
        for (const q of e.pool) ground = Math.max(ground, townHeight(q.x, q.z));
        const [p0, p1, , p3] = e.pool;
        const pw = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const pd = Math.hypot(p3.x - p0.x, p3.z - p0.z);
        const rot = e.slot.at.rot;
        // (The scene's box frame: `colliders.ts` turns a town solid's box by −rot.)
        const cos = Math.cos(-rot);
        const sin = Math.sin(-rot);
        const walls: Array<[number, number, number, number]> = [[0, pd / 2, pw + 0.7, 0.35], [0, -pd / 2, pw + 0.7, 0.35], [pw / 2, 0, 0.35, pd], [-pw / 2, 0, 0.35, pd]];
        // (Its rim as drawn, `render/scenery.ts` enclosure: 1.2 m of rockwork from 0.6 m under the ground, its top 0.15 m
        // over the water. Its box's top, under the water, let a swimmer float out over it: coordinator 70, 2026-12-03,
        // "match the drawn rim exactly"; out over it in a hop, `movement.ts` hopOut.)
        walls.forEach(([lx, lz, w, d], i) => {
            const x = box.x + lx * Math.cos(rot) - lz * Math.sin(rot);
            const z = box.z + lx * Math.sin(rot) + lz * Math.cos(rot);
            solids.push({kind: "pond", id: `${box.id}:rim:${i}`, shape: "box", cx: x, cz: z, cos, sin, hx0: -w / 2, hx1: w / 2, hz0: -d / 2, hz1: d / 2, y0: ground - 0.6, y1: ground + RAISED_POOL_RIM, gap: 0});
        });
        // (Its water's box in its plot's frame, over its flat bed: `render/scenery.ts` enclosure's floor box, 0.1 m up.)
        const q = e.pool.map((c) => toLocal(e.slot.at, c.x, c.z));
        const frame = {x0: Math.min(...q.map((c) => c.x)), x1: Math.max(...q.map((c) => c.x)), z0: Math.min(...q.map((c) => c.z)), z1: Math.max(...q.map((c) => c.z))};
        pools.push(poolOf(e.slot.at, frame, ground + RAISED_POOL_WATER, 1, 1, () => ground + 0.1));
    }
    // The waterholes as drawn (`render/zoo-habitat.ts` pool: the wetland's lagoon and pond, the waders' long pool, the
    // paddocks' waterholes and wallows): real water in their lobed outline, 15 cm over the floor, on the drawn bed, not
    // a solid circle 1.1 times as wide (lane SURFACES, coordinator 70, 2026-12-03: "the wetland waterholes and the
    // waders' aviary water become real water").
    for (const w of townWaterholes(open)) {
        replaced.add(`town:${w.id}`);
        const c = Math.cos(w.rot);
        const sn = Math.sin(w.rot);
        // (Its bank: its drawn rings out from the water, down to the ground the control stands on at the last (the
        // plot's paving, 6 cm over it there, is drawn and not stood on here, as everywhere in the zoo).)
        const bank = [[0, POND_BED[POND_BED.length - 1][1]] as const, ...POND_BANK.map(([ring, up], k) => [(ring - 1) * POND_BANK_SPAN, k === POND_BANK.length - 1 ? 0 : up] as const)];
        pools.push(pondOf(w, w.edges, POND_BED, POND_WATER, POND_DISC, bank, (lx, lz) => townHeight(w.x + lx * c - lz * sn, w.z + lx * sn + lz * c)));
    }
    const poolIndex = new PoolIndex(pools);
    for (const b of canalBridges()) {
        const pieces = 6;
        for (const side of [-1, 1] as const) {
            const u = side * (b.band + PARAPET.thick / 2);
            for (let k = 0; k < pieces; k++) {
                const v0 = -b.reach + (2 * b.reach * k) / pieces;
                const v1 = -b.reach + (2 * b.reach * (k + 1)) / pieces;
                const at = (v: number) => ({x: b.x + b.dx * v - b.dz * u, z: b.z + b.dz * v + b.dx * u});
                let top = -Infinity;
                for (let t = 0; t <= 4; t++) {
                    const p = at(v0 + ((v1 - v0) * t) / 4);
                    top = Math.max(top, (bridgeHeight(p.x, p.z, townHeight) ?? townHeight(p.x, p.z)) + 0.16 + PARAPET.high);
                }
                const a = at(v0);
                const c = at(v1);
                solids.push({kind: "fence", id: `town:bridge:${b.street}:${side > 0 ? "l" : "r"}:${k}`, shape: "segment", cx: (a.x + c.x) / 2, cz: (a.z + c.z) / 2, ax: a.x, az: a.z, bx: c.x, bz: c.z, r: PARAPET.thick / 2, y0: TOWN_LEVEL - 0.2, y1: top, gap: 0});
            }
        }
    }
    // The lock's gate leaves as drawn (`lock-gates.ts`), each from under the water to its walkway's top: stood on from the
    // towpath across the lock (a rim's top, `terrain.ts` standsOnTop), never swum through. Lane SURFACES, 12-05.
    for (const l of lockGateLeaves(townPlan())) {
        solids.push({kind: "pond", id: `town:lock:gate:${l.pair.end}:${l.side}:rim`, shape: "segment", cx: (l.hx + l.mx) / 2, cz: (l.hz + l.mz) / 2, ax: l.hx, az: l.hz, bx: l.mx, bz: l.mz, r: WALKWAY_WIDTH / 2, y0: LEAF_FOOT, y1: WALKWAY_TOP, gap: 0});
    }
    HARBOUR_ARMS.forEach(([a, e], i) => {
        solids.push({kind: "fence", id: `town:breakwater:${i}`, shape: "segment", cx: (a.x + e.x) / 2, cz: (a.z + e.z) / 2, ax: a.x, az: a.z, bx: e.x, bz: e.z, r: BREAKWATER_BODY / 2, y0: -6, y1: TOWN_LEVEL, gap: 0});
    });
    const along = (x: number, z: number, a: {x: number; z: number}, e: {x: number; z: number}) => {
        const vx = e.x - a.x;
        const vz = e.z - a.z;
        const t = Math.min(Math.max(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz), 0), 1);
        return Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t));
    };
    return {
        solids,
        replaced,
        deckAt: (x, z) => {
            const on = bridgeAt(x, z);
            if (on && Math.abs(on.u) < on.bridge.band) {
                const deck = bridgeHeight(x, z, townHeight);
                if (deck !== null && deck > townHeight(x, z) + 0.02) return deck;
            }
            for (const [a, e] of HARBOUR_ARMS) if (along(x, z, a, e) <= BREAKWATER_TOP / 2) return TOWN_LEVEL + BREAKWATER_DECK;
            return null;
        },
        poolAt: (x, z) => {
            const w = poolIndex.at(x, z);
            return w ? {surface: w.level, floor: w.bed} : null;
        },
        pools: poolIndex
    };
}

/** A raised pool's rim's top over the highest ground at its corners (m): `render/scenery.ts` enclosure's rim boxes. */
const RAISED_POOL_RIM = 0.6;

/**
 * Practice's town (lane SURFACES, coordinator 70, 2026-12-03: one model on both sides): the scene's colliders as the
 * server's solids have them, in practice's frame round `centre`: each raised pool's box (its top under the water, a
 * swimmer passed over it) as its four rim walls as drawn, and the masonry the colliders leave out (the bridges'
 * parapets, the breakwaters' stone), each moved by `centre`.
 */
export async function townCollidersFor<C extends {id: string}>(list: readonly C[], open: readonly string[], centre: {x: number; z: number}): Promise<C[]> {
    const extra = await townMasonry(await openSet(open));
    const moved = extra.solids.map((c) => {
        const out: Record<string, unknown> = {...c, cx: c.cx + centre.x, cz: c.cz + centre.z};
        if (c.shape === "segment") Object.assign(out, {ax: c.ax! + centre.x, az: c.az! + centre.z, bx: c.bx! + centre.x, bz: c.bz! + centre.z});
        out.reach = c.shape === "circle" ? c.r! : c.shape === "box" ? Math.hypot(Math.max(-c.hx0!, c.hx1!), Math.max(-c.hz0!, c.hz1!)) : Math.hypot(c.bx! - c.ax!, c.bz! - c.az!) / 2 + c.r!;
        return out as unknown as C;
    });
    // (A waterhole's soft circle, paths only (`colliders.ts` habitat items), is its water now, `pools.ts` pondAt: the
    // server's solids never had it; practice's body check counted it, and stopped a heron a metre short of the water.)
    const water = (c: C) => (c as unknown as {kind?: string; soft?: boolean}).kind === "pond" && Boolean((c as unknown as {soft?: boolean}).soft);
    // (And on v3 no garden room nor raised garden pond: the island's have none, `islandSource`.)
    const {arkWorld} = await import("@/ark-scene/world");
    const home = (c: C) => arkWorld() === "v3" && c.id.startsWith(GARDEN_ROOM_COLLIDER);
    return [...list.filter((c) => !extra.replaced.has(c.id) && !water(c) && !home(c)), ...moved];
}

/** The pools' key in the atlas's version (their levels and beds to the centimetre). */
function poolsKey(pools: PoolIndex): string {
    let h = 0;
    for (const p of pools.list) for (const v of [p.x, p.z, p.level, ...p.bed, ...(p.edges ?? [])]) h = (Math.imul(h, 31) + Math.round(v * 100)) | 0;
    return `${pools.list.length}:${(h >>> 0).toString(36)}`;
}

/** The zoo's open set, in name order (the scene's `enclosuresIn` order), the launch set by default. */
async function openSet(open: readonly string[] | undefined): Promise<string[]> {
    if (open) return [...open].sort();
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    return launchEnclosures().sort();
}

type Region = {pen: number; x0: number; x1: number; z0: number; z1: number; inside: (x: number, z: number) => boolean};
/** To the centimetre, as the atlas's header keeps a pen's numbers. */
const round = (v: number) => Math.round(v * 100) / 100;
/** The pens' lookup grid (m a bucket). */
const BUCKET = 8;

/**
 * The town's pens (D4; DECISIONS.md #9, #10): where its kept animals live, by the town's own data, in this order (the
 * first that holds a point is its pen):
 * - the zoo's open enclosures, one pen a plot (`zooLayout`: enclosures drawn on one plot share it), inside the fence
 *   (`mask`; the free-flight dome also inside its drum), with the fence's or net's height from the town's own barriers
 *   (`townObstacles`), roofed for an aviary, a zoo house and the dome (whose shell is its roof: `domeShell` over
 *   `domeFloor`);
 * - the farms: a farm plot whole (its paddock, run and yard are one container, `containers.ts`) and each countryside
 *   field (`RURAL_PENS`);
 * - the households: a house's or a block of flats' gardens (back and front: the flats' share one), a terrace home's
 *   quarter of the back yard, and the terrace's shared front (as `placement.ts` homePen draws them).
 */
async function townPens(open: readonly string[]): Promise<{pens: PenInfo[]; penAt: (x: number, z: number) => number}> {
    const {FARM_PEN_BASE, HOUSE_PEN_BASE} = await import("@/ark-control/terrain");
    const {zooLayout, townHouseholds} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {RURAL_PENS} = await import("@/ark-scene/islands/town/rural");
    const {corners, inBox, inPoly, sub} = await import("@/ark-scene/islands/town/geom");
    const {townObstacles} = await import("@/ark-scene/islands/town/obstacles");
    const {DOME} = await import("@/ark-scene/islands/town/dome");
    const {domeFloor} = await import("@/ark-scene/islands/town/placement");
    const {raisedPool, RAISED_POOL_WATER} = await import("@/ark-scene/islands/town/raised-pool");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    type Box = import("@/ark-scene/islands/town/geom").Box;
    type Poly = import("@/ark-scene/islands/town/geom").Poly;
    const plan = townPlan();
    const pens: PenInfo[] = [];
    const regions: Region[] = [];
    const polyRegion = (pen: number, poly: Poly, inside: (x: number, z: number) => boolean): Region => ({
        pen,
        x0: Math.min(...poly.map((p) => p.x)),
        x1: Math.max(...poly.map((p) => p.x)),
        z0: Math.min(...poly.map((p) => p.z)),
        z1: Math.max(...poly.map((p) => p.z)),
        inside
    });
    const boxRegion = (pen: number, b: Box) => polyRegion(pen, corners(b), (x, z) => inBox(b, x, z));

    // The zoo.
    const fences = new Map<string, number>();
    for (const o of townObstacles(plan, open)) if (o.kind === "barrier") fences.set(o.id, o.height);
    const byPlace = new Map<string, PenInfo>();
    for (const e of zooLayout(open, plan).enclosures) {
        const known = byPlace.get(e.place);
        const poolBox = raisedPool(e);
        let water: PenInfo["water"];
        if (poolBox && e.pool) {
            let ground = -Infinity;
            for (const q of e.pool) ground = Math.max(ground, townHeight(q.x, q.z));
            water = {surface: round(ground + RAISED_POOL_WATER), floor: round(ground + 0.1)};
        }
        if (known) {
            known.keys.push(e.id);
            if (water && !known.water) known.water = water;
            continue;
        }
        const pen = byPlace.size + 1;
        if (pen >= FARM_PEN_BASE) throw new Error(`islands: more than ${FARM_PEN_BASE - 1} zoo plots`);
        const dome = e.slot.annex === "dome";
        const info: PenInfo = {
            pen,
            kind: "zoo",
            keys: [e.id],
            top: fences.get(`${e.slot.id}-fence`) ?? 0,
            roofed: dome || e.type === "aviaries" || e.indoor,
            ...(dome ? {cap: {x: DOME.x, z: DOME.z, r: DOME.r, drum: DOME.drum, rise: DOME.rise, floor: domeFloor()}} : {}),
            ...(water ? {water} : {})
        };
        byPlace.set(e.place, info);
        pens.push(info);
        const mask = e.mask;
        const inside = dome ? (x: number, z: number) => inPoly(mask, x, z) && Math.hypot(x - DOME.x, z - DOME.z) <= DOME.r - 0.5 : (x: number, z: number) => inPoly(mask, x, z);
        regions.push(polyRegion(pen, mask, inside));
    }

    // The farms and the fields.
    let farm = FARM_PEN_BASE;
    for (const f of plan.farms) {
        const part = (name: PenPart["part"], b: Box): PenPart => ({part: name, x: round(b.x), z: round(b.z), w: round(b.w), d: round(b.d), rot: Math.round(b.rot * 10000) / 10000});
        const parts = [part("paddock", f.paddock), part("yard", f.yard), ...(f.run ? [part("run", f.run)] : [])];
        pens.push({pen: farm, kind: "farm", keys: [f.id], top: 0, roofed: false, parts});
        regions.push(boxRegion(farm++, f.at));
    }
    for (const field of RURAL_PENS) {
        pens.push({pen: farm, kind: "farm", keys: [field.id], top: 0, roofed: false});
        regions.push(boxRegion(farm++, field.at));
    }
    if (farm >= HOUSE_PEN_BASE) throw new Error(`islands: more than ${HOUSE_PEN_BASE - FARM_PEN_BASE} farm pens`);

    // The households, by building.
    const parcels = new Map(plan.parcels.map((p) => [p.building, p]));
    const homes = new Map<string, ReturnType<typeof townHouseholds>>();
    for (const h of townHouseholds(plan)) homes.set(h.building, [...(homes.get(h.building) ?? []), h]);
    let house = HOUSE_PEN_BASE;
    const addHouse = (keys: string[], boxes: Box[]) => {
        if (!boxes.length) return;
        pens.push({pen: house, kind: "house", keys, top: 0, roofed: false});
        for (const b of boxes) regions.push(boxRegion(house, b));
        house++;
    };
    for (const [building, list] of Array.from(homes.entries())) {
        const parcel = parcels.get(building);
        if (!parcel) continue;
        const ids = list.map((h) => h.id);
        if (list[0].kind === "terrace_home") {
            const back = parcel.back;
            if (back) for (const h of list) addHouse([h.id], [sub(back, -back.w / 2 + (back.w * (h.index + 0.5)) / 4, 0, back.w / 4, back.d)]);
            if (parcel.front) addHouse(ids, [parcel.front]);
        } else {
            addHouse(ids, [parcel.back, parcel.front].filter((b): b is Box => b !== null));
        }
    }
    if (house > 0xffff) throw new Error("islands: too many household pens");

    // A coarse grid of the regions over each bucket, in their order.
    const grid = new Map<number, Region[]>();
    const key = (i: number, j: number) => i * 4096 + j;
    for (const r of regions) {
        for (let i = Math.floor(r.x0 / BUCKET); i <= Math.floor(r.x1 / BUCKET); i++) {
            for (let j = Math.floor(r.z0 / BUCKET); j <= Math.floor(r.z1 / BUCKET); j++) {
                const k = key(i, j);
                const list = grid.get(k);
                if (list) list.push(r);
                else grid.set(k, [r]);
            }
        }
    }
    const penAt = (x: number, z: number): number => {
        const list = grid.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET)));
        if (!list) return 0;
        for (const r of list) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && r.inside(x, z)) return r.pen;
        return 0;
    };
    return {pens, penAt};
}
