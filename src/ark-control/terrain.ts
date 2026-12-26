/**
 * The terrain as movement sees it (design §4.4): one cell a metre, each with its ground height, what may be done on it
 * (walk, blocked, soil, climbable up to a height, shore, a deck over it), its zone, the water over it (depth, surface and
 * kind), its slope, what a flight keeps above there (the ground, a drawn rock's top, a roof or a building's part, a
 * deck) and the crowns' top, and the pen it belongs to (a zoo enclosure, a farm's farmland, a household's ground: D4,
 * DECISIONS.md #9 and #10). Beside the cells, the island's solid things as drawn (`solids.ts`: walls, hedges, rails,
 * trunks, rocks, building parts, raised pools, the falls' cliff), checked exactly for a body (review finding 1).
 *
 * Each island in its own local frame (`islands.ts`), from the scene's own samplers for that island (`world-sampler.ts`:
 * `waterDepth`, `waterSurface`, `flightFloor`, `canopyTop`; the water's kind by the scene's own rule) and the island's
 * own data for what the samplers don't carry (the town's bridge decks and breakwater walkways, its zoo's raised pools,
 * every collider), through one function (`cellAt`), so the views agree exactly:
 * - `Atlas`: every cell of an island, baked once (`scripts/ark-control-bake-atlas.mjs`, one island per process) and read
 *   by the server, and by the page's practice mode through a lazy chunk (the same bytes: `Atlas.fromBytes`, `fetchAtlas`).
 * - `LazyTerrain`: cells worked out as they are asked for, the most recently asked kept (an LRU cap: the page asks only
 *   near its own animal).
 *
 * Pure: no Node, no DOM, nothing from the scene but types and the zone list (an island's samplers, water rule, decks,
 * pools, solids and pens come in a `CellSource`, `islands.ts` openIsland and islandSource).
 */

import {WalkTops} from "@/ark-control/walk-tops";
import type {ArkWorldSampler, AttachTag} from "@/ark-scene/world-sampler";
import {ARK_ZONES, type ArkZone} from "@/ark-scene/types";
import type {IslandId} from "@/ark-control/islands";
import {SolidIndex, solidDistance, solidWithin, type Solid} from "@/ark-control/solids";
import type {IndoorIndex} from "@/ark-control/indoors";
import type {TankIndex} from "@/ark-control/water-tanks";
import {RoofIndex, ROOF_OVER, roofMeshesOf, type RoofMesh, type RoofOutline, type StoredRoofMesh} from "@/ark-control/roofs";
import {TreeIndex, type StoredTrees} from "@/ark-control/trees";
import {limbLinesOf} from "@/ark-control/limb-lines";
import {seaLevelNow} from "@/ark-control/sea-level";
import {PoolIndex, type StoredPool} from "@/ark-control/pools";
import {isDrawnPart, RockSurfaces, tiltOnto, type StoredRocks} from "@/ark-control/rock-surfaces";

export const CELL_SIZE = 1;
/**
 * The stored form's version (`Atlas.toBytes`): 2 added the water's surface, the flight floor, the crowns and 16-bit
 * pens; 3 adds the decks (a plane and a flag), the solids and the zoo's open set in the header (no format-2 file has
 * shipped: review finding 1, 4).
 */
export const ATLAS_FORMAT = 3;

/**
 * What may be done on a cell. `ROOF`: what a flight keeps above stands over the ground here (a roof, a tower, a drawn
 * rock's top, a building's bay or porch, the falls' cliff: the cell's `floor`). `DECK`: a bridge's deck or a
 * breakwater's walkway spans the cell (`deck`, its walking height): a body on its feet walks on it, a swimmer swims under
 * it (the town's reach mask's DECK, `islands/town/reach-mask.ts`).
 */
export const CELL = {WALK: 1, BLOCKED: 2, SOIL: 4, CLIMB: 8, SHORE: 16, WATER: 32, ROOF: 64, DECK: 128} as const;
export const WATER_KIND = {NONE: 0, SALT: 1, FRESH: 2, BRACKISH: 3} as const;
export type WaterKindCode = (typeof WATER_KIND)[keyof typeof WATER_KIND];

/**
 * Pens: 0 none; 1–99 a zoo enclosure's plot (enclosures drawn on one plot share it); 100 + n a farm's farmland (a farm
 * plot's paddock, yard and run, or a countryside field); 1000 + n a household's ground (its garden, yard or courtyard).
 */
export const FARM_PEN_BASE = 100;
export const HOUSE_PEN_BASE = 1000;
export type PenKind = "zoo" | "farm" | "house";

export function penKind(pen: number): PenKind | null {
    if (!(pen > 0)) return null;
    if (pen < FARM_PEN_BASE) return "zoo";
    if (pen < HOUSE_PEN_BASE) return "farm";
    return "house";
}

/** A farm plot's parts (`plan.ts` FarmPlot: the paddock, the yard, the run), as the scene keeps its animals in them. */
export type PenPart = {part: "paddock" | "yard" | "run"; x: number; z: number; w: number; d: number; rot: number};

/** A pen as the atlas keeps it: its number, kind, the container ids it answers to, and its barrier. */
export type PenInfo = {
    pen: number;
    kind: PenKind;
    /**
     * The ids it answers to (`Terrain.penOf`): a zoo enclosure's keys (`<type>-<n>`, several when they share a plot), a
     * farm plot's or a field's id (`smallholding-2`, `rural-sheep-fold`), a household's (`house-3#0`; its displays and
     * rooms, `house-3#0:tank`, `house-40#0~room`, answer through it).
     */
    keys: string[];
    /** Its barrier's top over the ground (m): a zoo fence's 2.6, the big cats' 4.5, an aviary's net 8; 0 for none. */
    top: number;
    /** Closed above (an aviary's net, a zoo house, the dome). */
    roofed: boolean;
    /** A dome's shell (its middle, radius at the ground, drum, rise and floor level, m): its roof (`dome.ts` domeShell). */
    cap?: {x: number; z: number; r: number; drum: number; rise: number; floor: number};
    /**
     * Its raised pool's water (design §12.6, "water: {surface, floor}"): the surface its swimmers float at (`RAISED_POOL_WATER`
     * over the highest ground at the rim) and its bed (m). The cells inside the pool are that water.
     */
    water?: {surface: number; floor: number};
    /** A farm plot's paddock, yard and run (a field's whole: none), for the farm raid's contact (`inPenOf`). */
    parts?: PenPart[];
};

/**
 * The highest a pen's resident may be at a point (m): under a dome's shell, else under its net or roof or no higher than
 * its fence's top (§12.6: zoo flyers fly only in aviaries, under the roof); no bound for the farms' and homes' pens.
 */
export function penCeiling(info: PenInfo, x: number, z: number, ground: number, reach = 0): number {
    if (info.cap) {
        const c = info.cap;
        // (The cap's sphere through the drum's top at the rim and the crown `rise` over it: `dome.ts` domeShell; `reach`
        // m further out, for the lowest of the shell over a cell.)
        const sphere = (c.r * c.r + c.rise * c.rise) / (2 * c.rise);
        const q = Math.min(Math.max(Math.hypot(x - c.x, z - c.z) + reach, 0), c.r);
        return c.floor + c.drum + c.rise - sphere + Math.sqrt(sphere * sphere - q * q);
    }
    return info.kind === "zoo" ? ground + info.top : Infinity;
}

export type TerrainCell = {
    /** The ground (or the water's floor) at the cell's middle (m). */
    height: number;
    flags: number;
    zone: ArkZone;
    /** The water over it (m; 0 on land). */
    depth: number;
    water: WaterKindCode;
    /** Rise over run. */
    slope: number;
    pen: number;
    /** How high above the ground it can be climbed (m; 0 where it can't). */
    climbTop: number;
    /**
     * The water's surface where there is water (m: a lake's, a river's, the canal's or a pond's own level, else the
     * sea's 0); the ground where dry. Absent: the ground plus the depth.
     */
    surface?: number;
    /** What a flight keeps above here (m): the ground, a drawn rock's top or a roof. Absent: the ground. */
    floor?: number;
    /** The highest drawn crown's top over it (m); -Infinity where no crown reaches. Absent: not known. */
    canopy?: number;
    /**
     * Its pen's barrier (`PenInfo`): the fence's top over the ground (m), whether the pen is closed above, and the
     * highest its residents may be over this cell (m: `penCeiling` at the cell's far edge from a dome's middle). Absent:
     * no pen, or a farm's or a home's (no bound overhead).
     */
    penTop?: number;
    penRoofed?: boolean;
    penCeiling?: number;
    /** A deck's walking height over the cell (m: a bridge's, a breakwater's walkway), where `CELL.DECK` is set. */
    deck?: number;
    /**
     * The drawn roof's top at the point the cell was read at (m: `roofs.ts`, `cellAtPoint`), where a town building's roof
     * is drawn there; its flight floor is then that roof's, `PART_CLEAR` over it. Never stored.
     */
    roof?: number;
    /**
     * Lane SURFACES: the highest of the drawn trees' places within `PLACE_REACH` of the point, over the ground there (m:
     * `trees.ts`, `cellAtPoint`): a climber holds on up to it, a flyer perches there. Never stored.
     */
    perch?: number;
    /** On a town roof (`standingCell` with a height, for a body on its feet there): only a flyer may be. Never stored. */
    onRoof?: boolean;
    /** PC-FEEL: on the floor of a room indoors (`indoors.ts`: a home's storey, a garden room, an apartment), its id. Never stored. */
    indoor?: string;
    /** PC-FEEL: in a tank's water (`water-tanks.ts`: a home's display tank or garden pond, an aquarium's tank), its id. Never stored. */
    tank?: string;
    /**
     * PC-FEEL: in the air under a town roof's overhang, outside its walls (`standingCell` in the air with a height:
     * `underEave`): the highest a flyer there may be (m), under the drawn roof's underside. Never stored.
     */
    eaveCeiling?: number;
    /** On a rock's or a log's top on the wild island (`standingCell` with a height: `rockTopUnder`). Never stored. */
    onRock?: boolean;
    /** On a drawn rock (`rock-surfaces.ts`): the surface's normal under its feet (unit, world). Never stored. */
    rockNormal?: {x: number; y: number; z: number};
    /**
     * The water at a point (`waterAtPoint`): its surface and depth are the water's now, the tide's at sea, so `surfaceOf`
     * never moves it by the tide again. Never stored.
     */
    levelNow?: boolean;
    island?: IslandId;
};

export interface Terrain {
    readonly island: IslandId;
    readonly half: number;
    /** The cell under a point, or null outside the island's square. */
    cell(x: number, z: number): TerrainCell | null;
    /**
     * `cell(x, z)`'s depth alone (m; 0: dry, or outside), without the rest of it. Only on a plan's own copy of the ground
     * (`order-way.ts` remembered); whoever gives a ground other cells takes it away.
     */
    depthAt?(x: number, z: number): number;
    /** The ground's height at a point (m). */
    height(x: number, z: number): number;
    /** Whether `height` is the ground as drawn (`GroundMesh`), a deck's drawn surface included (the town's). */
    readonly drawnGround?: boolean;
    /**
     * The drawn ground without what is drawn on it (`GroundMesh.tops`: no road, pavement or bridge deck), or absent (then
     * `height`): the bed a swimmer under a bridge's deck has (lane SURFACES, the canal item, 12-05).
     */
    bedHeight?(x: number, z: number): number;
    /**
     * The pen a container answers to (`PenInfo.keys`: a zoo enclosure's key, a farm's or field's id, a household's or one
     * of its displays' or rooms'), or null when this island has none by that key.
     */
    penOf?(key: string): number | null;
    /** A pen's row (its kind, keys and barrier), or null. */
    penInfo?(pen: number): PenInfo | null;
    /** Every pen the island has, in pen order. */
    readonly pens?: readonly PenInfo[];
    /** The island's solid things (`solids.ts`), checked exactly for a body; absent or null: none known (as before). */
    readonly solids?: SolidIndex | null;
    /** The town zoo's open enclosures the pens were built for (`zoo-pens.ts` resolves a resident's drawn home in them). */
    readonly open?: readonly string[];
    /** The town's roofs as drawn (`roofs.ts`); absent or null: none known (a roof's top is its cell's flight floor). */
    readonly roofs?: RoofIndex | null;
    /** PC-FEEL: the town's rooms indoors (`indoors.ts`, `indoors-town.ts`); absent or null: none (a building's inside is blocked). */
    readonly indoors?: IndoorIndex | null;
    /** PC-FEEL: the town's tanks (`water-tanks.ts`, `water-tanks-town.ts`); absent or null: none. */
    readonly tanks?: TankIndex | null;
    /** The drawn trees' places (`trees.ts`: leaves, branches, bark); absent or null: none known. */
    readonly trees?: TreeIndex | null;
    /** The town zoo's pools as drawn (`pools.ts`): their water read at a point; absent or null: none known. */
    readonly pools?: PoolIndex | null;
    /** The wild island's rocks as drawn (`rock-surfaces.ts`): their triangles; absent or null: none known (each rock's solids' flat tops). */
    readonly rocks?: RockSurfaces | null;
    /** The square's middle where it is not (0, 0) (practice's town across the strait); absent: (0, 0). */
    readonly centre?: {x: number; z: number};
    /**
     * Its cells already have the water as it is at the point asked (practice's tanks and rooms, `room.ts` keptTerrain and
     * indoorTerrain: water inside the glass, none past it): read as they are, never blended with the cells round them.
     */
    readonly exactWater?: boolean;
}

/**
 * An island as the terrain reads it: the scene's own sampler for it, set up for that island (`islands.ts`), the water's
 * kind by the scene's own rule there, and its pens.
 */
export interface CellSource {
    readonly island: IslandId;
    readonly half: number;
    /** What the cells are built from (the atlas's version): the code's version, the sampler's and the zoo's open set. */
    readonly version: string;
    readonly sampler: ArkWorldSampler;
    /** The water's kind over a point that has water (salt or fresh). */
    waterKind(x: number, z: number): WaterKindCode;
    /** The pen a point lies in (0: none). */
    penAt(x: number, z: number): number;
    readonly pens: readonly PenInfo[];
    /** The island's solid things as drawn (`solids.ts`), in its frame; absent: none. */
    readonly solids?: readonly Solid[];
    /** A deck's walking height over a point (m), or null: the town's bridges and breakwaters. */
    deckAt?(x: number, z: number): number | null;
    /** A raised pool's water over a point (its surface and bed, m), or null: the town zoo's pools. */
    poolAt?(x: number, z: number): {surface: number; floor: number} | null;
    /** The town zoo's open set (the pens'). */
    readonly open?: readonly string[];
    /** The town's roofs as drawn, each building's grid made when first asked (`roofs.ts`); absent: none. */
    readonly roofs?: RoofIndex;
    /** PC-FEEL: the town's rooms indoors (`indoors-town.ts`); absent: none. */
    readonly indoors?: IndoorIndex;
    /** PC-FEEL: the town's tanks (`water-tanks-town.ts`); absent: none. */
    readonly tanks?: TankIndex;
    /** The drawn trees' places (`trees.ts`), as the atlas keeps them; absent: none. */
    readonly trees?: TreeIndex;
    /** The town zoo's pools as drawn (`pools.ts`; `poolAt` reads them); absent: none. */
    readonly pools?: PoolIndex;
    /** The ground as it is drawn (`GroundMesh`): the wild v3 island's; absent: the cells' bilinear ground. */
    readonly ground?: GroundMesh;
    /** The rocks as drawn (`rock-surfaces.ts`): the wild v3 island's; absent: each rock's solids' flat tops. */
    readonly rocks?: RockSurfaces;
}

/**
 * The ground's mesh as it is drawn (lane SURFACES, coordinator 70, 2026-12-03: the drawn-vs-collider gap ranked by p95
 * times how often animals touch it; the wild ground came first): a grid of `segments` cells a side over the square of
 * `half`, each vertex at its height (float32, as the mesh stores it), each cell cut along the diagonal from its
 * (column, row + 1) corner to its (column + 1, row) corner (`grounding/drawn-ground.ts`, the wild island's
 * `wildGroundArrays`). The cells' bilinear ground between their 1 m middles cut under the drawn triangles' creases and
 * bridged over their folds: a body stood on it was up to 23 cm off the drawn ground on a steep slope (p95 8 cm over
 * 20°). The atlas stores the vertices; the lazy view reads them from its source.
 */
export type GroundMesh = {
    readonly half: number;
    readonly segments: number;
    vertex(column: number, row: number): number;
    /**
     * What is drawn on it that feet stand on (`walk-tops.ts`: the town's roads, pavements, paths, fields, the zoo's
     * ground and floors): the highest of them where it is over the mesh. Absent: the mesh alone (the wild island's).
     */
    readonly tops?: WalkTops | null;
};

/** The drawn ground's height at a point (m), exactly as the mesh has it; null off the mesh (`drawnGroundHeight`'s rule). */
export function meshHeight(mesh: GroundMesh, x: number, z: number, withTops = true): number | null {
    const {half, segments} = mesh;
    if (x <= -half || z <= -half || x >= half || z >= half) return null;
    const segment = (half * 2) / segments;
    const fx = (x + half) / segment;
    const fz = (z + half) / segment;
    const c0 = Math.min(Math.floor(fx), segments - 1);
    const r0 = Math.min(Math.floor(fz), segments - 1);
    const u = Math.min(Math.max(fx - c0, 0), 1);
    const v = Math.min(Math.max(fz - r0, 0), 1);
    // a (c0, r0), b (c0, r1), c (c1, r1), d (c1, r0); triangles a-b-d (u + v ≤ 1) and b-c-d.
    let tile: number;
    if (u + v <= 1) {
        const a = mesh.vertex(c0, r0);
        tile = a + (mesh.vertex(c0 + 1, r0) - a) * u + (mesh.vertex(c0, r0 + 1) - a) * v;
    } else {
        const c = mesh.vertex(c0 + 1, r0 + 1);
        tile = c + (mesh.vertex(c0, r0 + 1) - c) * (1 - u) + (mesh.vertex(c0 + 1, r0) - c) * (1 - v);
    }
    if (!mesh.tops || !withTops) return tile;
    const top = mesh.tops.top(x, z);
    return top > tile ? top : tile;
}

/** A mesh's vertices in one array (row by row, float32), from a mesh that works them out. */
function meshPlane(mesh: GroundMesh): Float32Array {
    const size = mesh.segments + 1;
    const out = new Float32Array(size * size);
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) out[r * size + c] = mesh.vertex(c, r);
    return out;
}

/** A mesh over stored vertices (and what is drawn on it, `tops`'s triangles). */
function storedMesh(half: number, segments: number, plane: Float32Array, tops: Float32Array | null = null): GroundMesh {
    const size = segments + 1;
    return {half, segments, vertex: (c, r) => plane[r * size + c], tops: tops ? new WalkTops(tops, half) : null};
}

/**
 * A source from a sampler alone, for callers that have only the scene's live sampler: the water fresh where the
 * island's own water stands above the sea's level (the sea's surface is 0), salt elsewhere, and no pens. It misses the
 * lowest reach of a river that runs out at the sea's level (about 3 % of the wild island's fresh water); `islands.ts`
 * islandSource gives the scene's own rule and the pens.
 */
export function samplerSource(island: IslandId, half: number, sampler: ArkWorldSampler): CellSource {
    return {
        island,
        half,
        version: sampler.version,
        sampler,
        waterKind: (x, z) => (sampler.waterSurface && sampler.waterSurface(x, z) > 0.01 ? WATER_KIND.FRESH : WATER_KIND.SALT),
        penAt: () => 0,
        pens: []
    };
}

/** Tags a climber can hold on to, and how close (m) a cell's middle must be to one. */
const CLIMB_TAGS: AttachTag[] = ["bark", "branch", "canopy_hang", "tree_hollow", "cliff_ledge", "rock_face", "post"];
const CLIMB_REACH = 0.9;
const CLIMB_MAX = 25;
/** Zones whose ground can be dug. */
const SOIL_ZONES = new Set<ArkZone>(["grassland", "woodland", "rainforest", "farm_garden", "desert", "seashore", "wetland"]);
/** A shore: shallow water, or dry ground less than this over the sea's level (m). */
const SHORE_M = 0.6;

/** Over a raised pool, its water's kind: fresh. */
const POOL_WATER = 2 satisfies WaterKindCode;
/** A building's part or the cliff raises the flight floor this far over its top, this far round it (the town's roofs'). */
const PART_CLEAR = 0.3;
const PART_REACH = 0.15;
/**
 * A hard solid standing on the ground (its foot at most this over the cell's ground, no gap a body slips through) and at
 * least this tall blocks the cell its footprint covers the middle of: the cells' own coarse view (the exact check is a
 * body's against the solids themselves, `solids.ts`). Rails (their foot over the ground), hedges, pickets and bushes
 * (their gaps) never block a cell: the body decides.
 */
const STANDS_FOOT = 0.05;
const STANDS_TALL = 0.3;

/** A source's solids, indexed once (the same index for every cell of a source). */
const solidIndexes = new WeakMap<object, SolidIndex>();
function solidIndexOf(source: CellSource): SolidIndex | null {
    if (!source.solids?.length) return null;
    let index = solidIndexes.get(source.solids);
    if (!index) solidIndexes.set(source.solids, (index = new SolidIndex(source.solids)));
    return index;
}

/**
 * One cell from the island's samplers and data: the one rule every view uses. The older form (a sampler alone, then
 * anything: `cellAt(sampler, x, z, null)`, which practice's town terrain calls) reads the sampler alone (`samplerSource`).
 */
export function cellAt(source: CellSource, x: number, z: number): TerrainCell;
export function cellAt(sampler: ArkWorldSampler, x: number, z: number, pens?: unknown): TerrainCell;
export function cellAt(first: CellSource | ArkWorldSampler, x: number, z: number): TerrainCell {
    const legacy = !("sampler" in first);
    const source = legacy ? legacySource(first as ArkWorldSampler) : (first as CellSource);
    const s = source.sampler;
    // (Each number through a float, as stored: the same from a cold sampler and a warm one, `f` below.)
    let height = Math.fround(s.heightAt(x, z));
    // The island's own water over its bed, at its own surface (v2's lake and river, the town's canal and ponds); a
    // sampler without them has only the sea's, below 0.
    let depth = Math.fround(s.waterDepth ? Math.max(s.waterDepth(x, z), 0) : s.isWater(x, z) ? Math.max(-height, 0) : 0);
    let water: WaterKindCode = depth > 0 ? source.waterKind(x, z) : WATER_KIND.NONE;
    let surface = depth > 0 ? Math.fround(s.waterSurface ? s.waterSurface(x, z) : height + depth) : height;
    let slope = Math.fround(s.slope(x, z));
    // A raised pool (the town zoo's: `raised-pool.ts`) stands on the ground: its water over its bed, at its own level.
    const pool = source.poolAt?.(x, z) ?? null;
    if (pool) {
        height = Math.fround(pool.floor);
        depth = Math.fround(Math.max(pool.surface - pool.floor, 0));
        surface = Math.fround(pool.surface);
        water = POOL_WATER;
        slope = 0;
    }
    let floor = s.flightFloor ? Math.max(height, Math.fround(s.flightFloor(x, z))) : height;
    const canopy = s.canopyTop ? Math.fround(s.canopyTop(x, z)) : -Infinity;
    // The wild island with its solids (`islands.ts` islandSource: the atlas's, practice's) judges its solids exactly (the
    // body against the shapes, `rules.ts` pathVerdict): its cells are not blocked by the sampler's `blocked`, the walk
    // grid's (its 2 m cells keep walkers ROCK_MARGIN, 1.25 m, off every rock's box, and out of every bush), nor by any
    // solid over a cell's middle (a v3 landform's collider is its footprint's circle, its scree apron inside it). A stone
    // centipede on open sand in such a band was in a blocked cell and every step was refused ("It can't go there", the
    // owner 2026-12-02). A rock is its solid as drawn: a body is kept out of it, or stands on its top (`standingCell`).
    // The town keeps its cells as before (its buildings' insides are blocked cells under their roofs).
    const exact = source.island === "wild" && Boolean(source.solids?.length);
    let blocked = !pool && !exact && s.blocked(x, z, 0);
    // The solids as drawn: one that stands on the ground over the cell's middle blocks it (whatever body: its middle is
    // in it); a building's part or the falls' cliff is what a flight keeps above (the town's roofs' rule).
    const solids = solidIndexOf(source);
    if (solids) {
        for (const solid of solids.near(x, z, PART_REACH + 0.01)) {
            const d = solidDistance(solid, x, z);
            if ((solid.kind === "building" || solid.kind === "cliff") && d < PART_REACH) floor = Math.max(floor, Math.fround(solid.y1 + PART_CLEAR));
            if (!pool && !exact && d < 0 && solid.gap === 0 && solid.y0 <= height + STANDS_FOOT && solid.y1 >= height + STANDS_TALL) blocked = true;
        }
    }
    // A deck (the town's bridges and breakwaters): walked on at its own height, the water under it a swimmer's.
    const deckAt = pool ? null : source.deckAt?.(x, z) ?? null;
    const deck = deckAt === null ? null : Math.fround(Math.max(deckAt, height));
    if (deck !== null) floor = Math.max(floor, deck);
    const zone = s.zoneAt(x, z);
    let flags = 0;
    if (depth > 0) flags |= CELL.WATER;
    if (!blocked && depth <= 0) flags |= CELL.WALK;
    if (blocked) flags |= CELL.BLOCKED;
    if (!blocked && depth <= 0 && SOIL_ZONES.has(zone) && slope < 1) flags |= CELL.SOIL;
    if ((depth > 0 && depth < SHORE_M) || (depth <= 0 && height < SHORE_M)) flags |= CELL.SHORE;
    if (floor > height + 0.05) flags |= CELL.ROOF;
    if (deck !== null) flags |= CELL.DECK;
    let climbTop = 0;
    for (const tag of CLIMB_TAGS) {
        for (const p of s.attachPoints(tag, {x, z, r: CLIMB_REACH})) climbTop = Math.max(climbTop, Math.min(p.y - height, CLIMB_MAX));
    }
    if (climbTop > 0.2) flags |= CELL.CLIMB;
    else climbTop = 0;
    const pen = source.penAt(x, z);
    return {height, flags, zone, depth, water, slope, pen, climbTop, surface, floor, canopy, ...(deck !== null ? {deck} : {}), ...(legacy ? {} : {island: source.island})};
}

/**
 * A cell read at a point (lane SURFACES, the owner 2026-12-02: "house walls detection and accuracy", "i need accurate as
 * much as possible so i can walk on the very edge"). A cell is a metre: one a wall, a rock or a trunk covers the middle
 * of, or one the scene's walk grid keeps clear round them (the town's raster, the wild island's rock margins), is blocked
 * whole, so a steered animal stopped up to a metre short of the drawn wall (the town's houses: a fox a median 24 cm, p95
 * 72 cm; the wild rocks 103 cm and 249 cm). Where the island's solids are known (every thing on those grids is one, as
 * drawn: `solids.ts`), a blocked dry cell blocks only at a point inside a solid (any: a raised one, a hedge, as the
 * whole cell did before); elsewhere in it the body against the solids decides, exactly (`rules.ts` pathVerdict). The same
 * on the page and the server: both views read their cells through it (practice's town did so already:
 * `ark-practice/room.ts` drawnSolidTerrain).
 */
export function cellAtPoint(solids: SolidIndex | null | undefined, cell: TerrainCell, x: number, z: number, roofs?: RoofIndex | null, trees?: TreeIndex | null): TerrainCell {
    if (roofs) cell = withRoof(cell, roofs, x, z);
    // (Where logging felled a tree or a sapling grows in its place, the climb baked from the trees as built is not the
    // drawn tree's: the places and trunks there now give it, below. `forest.ts`.)
    if (trees && cell.flags & CELL.CLIMB && trees.cleared(x, z)) cell = {...cell, climbTop: 0, flags: cell.flags & ~CELL.CLIMB};
    // (By a drawn tree's places, its branches, leaves and bark: held on to and perched on up to the highest, `trees.ts`.)
    if (trees && cell.depth <= 0) {
        const top = trees.top(x, z) - cell.height;
        if (top > 0.2) cell = {...cell, perch: top, climbTop: Math.max(cell.climbTop, top), flags: cell.flags | CELL.CLIMB};
    }
    // (Along a drawn limb, from its places in to its trunk: climbable up to the limb's line, `limb-lines.ts`.)
    if (trees && solids && cell.depth <= 0) {
        const top = limbLinesOf(trees, solids).top(x, z, trees) - cell.height;
        if (top > 0.2 && (top > cell.climbTop || !(cell.flags & CELL.CLIMB))) cell = {...cell, climbTop: Math.max(top, cell.climbTop), flags: cell.flags | CELL.CLIMB};
    }
    // (By a drawn trunk: climbable up to its top, at the point, not as the cell's middle has it: `trunkClimbTop`.)
    if (solids && cell.depth <= 0) {
        const top = trunkClimbTop(solids, x, z, cell.height);
        if (top > 0.2 && (top > cell.climbTop || !(cell.flags & CELL.CLIMB))) cell = {...cell, climbTop: Math.max(top, cell.climbTop), flags: cell.flags | CELL.CLIMB};
    }
    if (!solids || !(cell.flags & CELL.BLOCKED) || cell.depth > 0) return cell;
    for (const solid of solids.near(x, z, 0.01, pointScratch)) {
        if (solidDistance(solid, x, z) < 0) return cell;
    }
    return {...cell, flags: (cell.flags & ~CELL.BLOCKED) | CELL.WALK};
}

/**
 * Lane SURFACES (the owner, 2026-12-02: "tree trunk ... detection and accuracy"): the top of the drawn trunk a climber at a
 * point holds on to, over the ground there (m; 0: none within `TRUNK_CLIMB_REACH` of its bark). The cells' climb ceiling
 * is measured at each 1 m cell's middle from the trees' attach points, so beside a trunk a climber was refused in 1 to 3
 * of 25 trunks, and a red squirrel stopped 1.2 m under the drawn top (median; 7.4 m at p95).
 */
export function trunkClimbTop(solids: SolidIndex, x: number, z: number, ground: number): number {
    let top = 0;
    for (const s of solids.near(x, z, TRUNK_CLIMB_REACH, trunkScratch)) {
        if (s.kind !== "trunk") continue;
        const up = Math.min(s.y1 - ground, CLIMB_MAX);
        // (No higher than one it holds on to already: how near it is changes nothing.)
        if (up > top && solidWithin(s, x, z, TRUNK_CLIMB_REACH)) top = up;
    }
    return top;
}
/** How far from a trunk's bark a climber's middle may be and still hold on (m): a black bear's half width and more. */
export const TRUNK_CLIMB_REACH = 0.6;
const trunkScratch: Solid[] = [];

/**
 * A town building's top at a point as the body check reads it (`SolidIndex.topAt`): its drawn roof over the nearest point
 * of its footprint (a pitched roof's eaves are lower than its ridge, the collider's flat top), else its collider's top.
 */
export function roofedTops(solids: SolidIndex | null, roofs: RoofIndex | null | undefined, rocks?: RockSurfaces | null): void {
    if (!solids || (!roofs && !rocks)) return;
    solids.topAt = (s, x, z) => {
        if (roofs && s.kind === "building" && s.id.startsWith(ROOF_SOLID)) return roofs.topOf(s.id.slice(ROOF_SOLID.length), x, z) ?? s.y1;
        // (A drawn rock's part: the rock's drawn top over the point, none past its drawn outline: lane SURFACES, `rockTopAt`.)
        if (isDrawnPart(rocks, s)) return rocks!.highest(s.id, x, z);
        return s.y1;
    };
}
/** A town building's collider id: `town:<building id>` (`islands/town/colliders.ts`). */
const ROOF_SOLID = "town:";

/**
 * A cell under a town roof as drawn, at the point (`roofs.ts`): its top there, and the flight floor `PART_CLEAR` over it,
 * not the plan's ridge over the whole footprint. At the point, not only where the cell's 1 m middle is by the building
 * (its `ROOF` from the solids): the eaves' overhang and the roofs' rims, outside that, refused a landing (lane SURFACES,
 * the owner 2026-12-03: "a pigeon can't land on them").
 */
export function withRoof(cell: TerrainCell, roofs: RoofIndex, x: number, z: number): TerrainCell {
    // (Already under a building's part, on a deck or over water too (the lighthouse on the breakwater's end, its plan top
    // 18.6 m over its drawn gallery: lane SURFACES 12-04): the drawn roof replaces the plan's top. Newly: only on dry
    // ground, and only a roof, not a step or a porch.)
    const under = (cell.flags & CELL.ROOF) !== 0;
    const wet = (cell.flags & (CELL.DECK | CELL.WATER)) !== 0 || cell.depth > 0;
    if (!under && wet) return cell;
    const roof = roofs.top(x, z);
    const deck = cell.flags & CELL.DECK ? (cell.deck ?? -Infinity) : -Infinity;
    // (There, nothing drawn over the point inside the plan's box, the lighthouse's slimmer tower: the deck, the water.)
    if (roof === null) return under && wet ? {...cell, floor: Math.max(cell.height, deck), flags: cell.flags & ~CELL.ROOF} : cell;
    if (under) return {...cell, roof, floor: Math.max(cell.height, deck, roof + PART_CLEAR)};
    if (roof < cell.height + ROOF_MIN_RISE) return cell;
    return {...cell, roof, floor: Math.max(cell.floor ?? cell.height, roof + PART_CLEAR), flags: cell.flags | CELL.ROOF};
}

/** The outline a stored mesh is for (its building's box). */
function outlineOf(g: RoofMesh): RoofOutline {
    return {id: g.id, x: g.x, z: g.z, w: 2 * (g.hx - ROOF_OVER), d: 2 * (g.hz - ROOF_OVER), rot: Math.atan2(g.sin, g.cos)};
}
const pointScratch: Solid[] = [];

/** The older form's source: the sampler alone (no island, no pens). */
function legacySource(sampler: ArkWorldSampler): CellSource {
    return samplerSource(undefined as unknown as IslandId, sampler.half ?? 0, sampler);
}

/**
 * The cell a body in this mode stands in at a point, and its ground there (m): on a deck, a walker's, a wader's, a
 * climber's or a digger's is the deck (dry, walkable, at the deck's height); a swimmer's and a flyer's is the cell as it
 * is (the water under the deck; the deck is in the flight floor). Both sides read every cell through it.
 */
/** The modes a body is in a tank's water in (`standingCell`). */
const TANK_MODES = new Set(["swim", "paddle"]);

export function standingCell(terrain: Terrain, x: number, z: number, mode: string, y?: number): {cell: TerrainCell | null; ground: number} {
    const cell = terrain.cell(x, z);
    // (PC-FEEL: in a tank's water, a swimmer or a paddler: its bed and its surface, `water-tanks.ts`.)
    const tank = cell && terrain.tanks && TANK_MODES.has(mode) ? terrain.tanks.tankAt(x, z, y) : null;
    if (cell && tank) {
        const flags = (cell.flags & ~(CELL.WALK | CELL.SHORE | CELL.SOIL | CELL.ROOF | CELL.CLIMB | CELL.BLOCKED | CELL.DECK)) | CELL.WATER;
        return {cell: {...cell, height: tank.floor, depth: tank.top - tank.floor, water: tank.salt ? WATER_KIND.SALT : WATER_KIND.FRESH, surface: tank.top, floor: tank.top, slope: 0, climbTop: 0, flags, tank: tank.id}, ground: tank.floor};
    }
    // (PC-FEEL: in the air in a room (`roomAir`), or under a roof's overhang outside its walls (`underEave`): its own
    // air there, the room's ceiling or the roof over it.)
    if (cell && y !== undefined && mode === "air") {
        const room = roomAir(terrain, cell, x, z, y);
        if (room) return room;
        const eave = underEave(terrain, cell, x, z, y);
        if (eave) return {cell: eave, ground: terrain.height(x, z)};
    }
    if (cell && y !== undefined && mode === "ground") {
        // (PC-FEEL: indoors, on its room's floor: a home's storey, a garden room, an apartment, `indoors.ts`.)
        const room = terrain.indoors ? terrain.indoors.roomAt(x, z, y) : null;
        if (room) {
            const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE | CELL.SOIL | CELL.ROOF | CELL.CLIMB | CELL.BLOCKED | CELL.DECK)) | CELL.WALK;
            return {cell: {...cell, height: room.floor, depth: 0, water: WATER_KIND.NONE, surface: room.floor, floor: room.floor, flags, slope: 0, climbTop: 0, indoor: room.id}, ground: room.floor};
        }
        const roof = roofTopOf(terrain, cell);
        if (roof !== null && y >= roof - ROOF_STAND_BELOW && y <= roof + ROOF_STAND_ABOVE) {
            const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE | CELL.SOIL | CELL.ROOF | CELL.CLIMB | CELL.BLOCKED)) | CELL.WALK;
            return {cell: {...cell, height: roof, depth: 0, water: WATER_KIND.NONE, surface: roof, floor: roof, flags, slope: 0, climbTop: 0, onRoof: true}, ground: roof};
        }
        // On a rock's top (the wild island's solids, exactly: its outline and its height), at the rock's height; on a drawn
        // rock, on its drawn surface at the point, its normal there (lane SURFACES: `rockStandAt`).
        // (Over the ground at the point as drawn, not the cell's middle's: on a slope that hid a rock's foot under the cell's
        // height, or stood a body on a rock's buried part.)
        const stand = rockStandAt(terrain, x, z, terrain.rocks ? terrain.height(x, z) : cell.height, y + ROCK_STAND_BELOW, y);
        if (stand !== null) {
            const rock = stand.y;
            const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE | CELL.SOIL | CELL.ROOF | CELL.BLOCKED)) | CELL.WALK;
            return {cell: {...cell, height: rock, depth: 0, water: WATER_KIND.NONE, surface: rock, floor: Math.max(cell.floor ?? rock, rock), flags, slope: 0, onRock: true, ...(stand.normal ? {rockNormal: stand.normal} : {})}, ground: rock};
        }
    }
    // (On its feet, wading, paddling or swimming: the water where it is drawn, its surface and its depth at the point,
    // not a whole metre at a time: a town zoo pool's (`poolAtPoint`), else the island's own (`waterAtPoint`).)
    if (cell && WATER_POINT_MODES.has(mode) && !(cell.flags & CELL.DECK) && !terrain.exactWater && ((terrain.island === "wild" && terrain.solids) || terrain.island === "town")) {
        const edge = (terrain.pools ? poolAtPoint(terrain, x, z, cell) : null) ?? waterAtPoint(terrain, x, z, cell, mode === "paddle" || mode === "swim");
        if (edge) return {cell: edge, ground: edge.height};
    }
    if (!cell || !(cell.flags & CELL.DECK) || cell.deck === undefined) return {cell, ground: terrain.height(x, z)};
    // (In the water under a deck, a swimmer's or a paddler's ground is the bed: the drawn ground there is the deck's own
    // surface (a bridge's road is one of the town's walk surfaces), and a duck paddling down the canal stopped at every
    // bridge, its ground 3.2 m up on the deck: "steep". Lane SURFACES, coordinator 70's canal item, 12-05.)
    if (!STANDS_ON_DECK.has(mode)) return {cell, ground: (mode === "paddle" || mode === "swim") && cell.depth > 0 ? (terrain.bedHeight ? Math.min(terrain.bedHeight(x, z), surfaceOf(cell)) : cell.height) : terrain.height(x, z)};
    // (Where the ground is known as drawn, the deck's drawn surface at the point (lane SURFACES: the town's bridges and
    // walkways are among its walk surfaces), not the cell's middle's; off its drawn surface, the cell's.)
    const drawn = terrain.drawnGround ? terrain.height(x, z) : NaN;
    const deck = Math.abs(drawn - cell.deck) <= DECK_DRAWN ? drawn : cell.deck;
    const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE | CELL.SOIL | CELL.ROOF | CELL.WALK)) | (cell.flags & CELL.BLOCKED ? 0 : CELL.WALK);
    return {cell: {...cell, height: deck, depth: 0, water: WATER_KIND.NONE, surface: deck, floor: Math.max(cell.floor ?? deck, deck), flags, slope: 0}, ground: deck};
}

/**
 * PC-FEEL (coordinator 70, 2026-12-04 item 4: "allow a perched bird under an overhang to drop and fly out; it may not fly
 * up through the roof"). A town roof overhangs its walls (`roofs.ts` ROOF_OVER: a gable's verge, a hip's eaves), and the
 * town draws small birds and insects there, in the air by the wall under it (`areas.ts` urbanSpots: an eave's place). The
 * cell's flight floor there was the roof's, `PART_CLEAR` over its top: a flyer under it was refused, and the only way
 * out of it was up through the roof. Here, under a drawn roof at a point outside every solid at that height (outside the
 * walls, over a garden room's roof below it), a flyer is in the air under the roof: its floor is what is under it (the
 * ground, a lower roof), its ceiling `EAVE_UNDER` under the roof's top. Over that ceiling the point is the roof's cell as
 * before, its floor over the roof: no flight goes up from under an eave through the roof (`rules.ts` cellAllows and
 * pathVerdict, `movement.ts` airStep). Just past the drawn roof's edge, in a cell flagged as roofed, it is in open air
 * (no `eaveCeiling`). Null where the point is not under an overhang or by one so.
 */
export function underEave(terrain: Terrain, cell: TerrainCell, x: number, z: number, y: number): TerrainCell | null {
    if (terrain.island !== "town" || !terrain.roofs || !(cell.flags & CELL.ROOF) || cell.depth > 0) return null;
    // (Past the drawn roof's edge, in a cell its building's footprint flags as roofed (its 1 m middle under the plan's
    // box): open air, no ceiling. Its floor was the plan's top there, a wall in the air a hand out from the overhang.)
    const roof = terrain.roofs.top(x, z);
    const ceiling = roof === null ? Infinity : roof - EAVE_UNDER;
    const ground = terrain.height(x, z);
    if (y > ceiling || y < ground) return null;
    let below = ground;
    const solids = terrain.solids;
    if (solids) {
        for (const s of solids.near(x, z, 0.01, eaveScratch)) {
            if (solidDistance(s, x, z) >= 0) continue;
            const top = solids.topAt ? solids.topAt(s, x, z) : s.y1;
            // (In a building's walls, under its roof: inside it, not under its eaves.)
            if (y >= s.y0 - 0.05 && y <= top + PART_CLEAR) return null;
            if (top < y) below = Math.max(below, top + PART_CLEAR);
        }
    }
    if (below > y) return null;
    const {roof: _roof, ...rest} = cell;
    return {...rest, flags: cell.flags & ~(CELL.BLOCKED | CELL.ROOF), floor: below, ...(roof === null ? {} : {eaveCeiling: ceiling})};
}
/**
 * PC-FEEL #10 (coordinator 70, 2026-12-04: "a bird starting indoors must not rise through floors"): in the air in a room
 * indoors (`indoors.ts`: a home's storey, a garden room, an apartment), a flyer flies between its floor and its ceiling,
 * `ROOM_AIR_UNDER` under it (in a doorway, under the door's head). Before, a flyer indoors read the building's cell (its
 * roof's): flapping up from a sill it rose through the storeys over it on the page, and the server corrected it. Its
 * ceiling is `eaveCeiling` (one ceiling for every flyer under something: `rules.ts` cellAllows, `movement.ts` airStep);
 * its walls are the room's, whole but for its doors (`rules.ts` pathVerdict). Null when the point is in no room.
 */
export function roomAir(terrain: Terrain, cell: TerrainCell, x: number, z: number, y: number): {cell: TerrainCell; ground: number} | null {
    const indoors = terrain.indoors;
    const room = indoors ? indoors.roomAt(x, z, y) : null;
    if (!indoors || !room) return null;
    const top = indoors.airTop(room, x, z) - ROOM_AIR_UNDER;
    const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE | CELL.SOIL | CELL.ROOF | CELL.CLIMB | CELL.BLOCKED | CELL.DECK)) | CELL.WALK;
    const {roof: _roof, ...rest} = cell;
    return {cell: {...rest, height: room.floor, depth: 0, water: WATER_KIND.NONE, surface: room.floor, floor: room.floor, flags, slope: 0, climbTop: 0, indoor: room.id, eaveCeiling: top}, ground: room.floor};
}
/** A flyer indoors keeps this far (m) under its room's ceiling (or its doorway's head): a hand. */
export const ROOM_AIR_UNDER = 0.15;

/** A flyer under an overhang keeps this far (m) under the drawn roof's top: its slab (the town's ~0.15 m, a ridge's cap) and a hand. */
export const EAVE_UNDER = 0.4;
const eaveScratch: Solid[] = [];

/** How far from a cell's deck its drawn surface at a point is still that deck (m): a hump's rise across a metre. */
const DECK_DRAWN = 0.3;

/** The modes whose cell is read with the water at its point (`waterAtPoint`). */
const WATER_POINT_MODES: ReadonlySet<string> = new Set(["ground", "wade", "paddle", "swim"]);

/**
 * A wet cell's water surface (m): its stored surface, or its ground and depth where the surface is under them (a v3
 * wetland pool's surface stored at the sea's 0 under its 0.96 m water; a river's or a lake's shallows where the drawn
 * level's nearest lattice corner is dry: 186 of 3,000 points in the wild island's fresh water, up to 5.7 m off).
 */
export const storedSurfaceOf = (cell: TerrainCell) => {
    const top = cell.height + cell.depth;
    return cell.surface !== undefined && cell.surface >= top - 0.05 ? cell.surface : top;
};

/** The sea's cells (salt water at its mean level, never a tank's): their surface is the tide's now. */
const SEA_MEAN_M = 0.05;

/**
 * A wet cell's water surface now (m): `storedSurfaceOf`, and at sea the tide's level (`sea-level.ts`, the sea as the
 * scene draws it: PC-FEEL, a duck landed on the sea sat under it at high water), never under its bed.
 */
export const surfaceOf = (cell: TerrainCell) => {
    const stored = storedSurfaceOf(cell);
    if (cell.levelNow || !tidal(cell, stored)) return stored;
    return Math.max(stored + seaLevelNow(), cell.height);
};

/** Whether a wet cell is the sea's (salt water at its mean level, never a tank's): it rises and falls with the tide. */
const tidal = (cell: TerrainCell, stored = storedSurfaceOf(cell)) => cell.water === WATER_KIND.SALT && cell.tank === undefined && Math.abs(stored) <= SEA_MEAN_M;

/**
 * How far over the tide a dry cell's middle may stand and still have points under it (m): the ground falls up to this
 * much across half a metre to a cell's edge on the steepest beach the sea floods.
 */
const FLOOD_REACH_M = 1;
/** The water at a point this deep (m) or less is its edge: dry land to a body on its feet (`waterAtPoint`). */
export const SHORE_DRY_M = 0.005;

/**
 * The water at a point (the owner, 2026-12-02: "banks or slopes ... so i can walk on the very edge"; coordinator 70,
 * 2026-12-03: "the surface line exactly at the drawn water ... getting out onto banks ... at the drawn edge ... waders
 * stand to their leg depth ... fish stay ... inside the drawn water"). A cell is wet or dry by its middle and holds one
 * level, so the shore moved in metre steps (up to half a metre either side of the water as drawn) and a river's surface
 * in stairs. At a point the water's level is the wet cells round it (the four whose middles the ground's bilinear height
 * reads) blended as the ground is, each by its bilinear weight, the dry ones left out; its depth that level over the
 * ground there: dry where the ground stands over it, wet (that deep) where it is under. Null where the cell is already
 * right (dry land away from the water).
 *
 * The sea's level is the tide's now (`sea-level.ts`), as the scene draws it (lane SURFACES, coordinator 70 after PC-FEEL's
 * afa325bb4, 12-05: "at high tide, beach cells the scene shows flooded are still dry ground to the mover, so walkers wade
 * up to 0.35 m under the drawn sea"): the scene's sea is one plane at the tide's level over all the ground under it
 * (`animal-look.ts`, the town's `groundUnder`: no fresh water there, the ground under the tide is the sea's), so a dry
 * cell low enough with no fresh water beside it is the sea's at high water, and a sea cell's bed over the tide at low
 * water is dry: the wet line is where the drawn ground meets the tide, live, in practice and on the server alike.
 */
export function waterAtPoint(terrain: Terrain, x: number, z: number, cell: TerrainCell, inWater = false): TerrainCell | null {
    const o = terrain.centre ?? ORIGIN;
    // (A town zoo pool's water is its own, `poolAtPoint`: never blended with the ground or the water beside its rim.)
    if (poolCell(terrain, x, z)) return null;
    const fx = (x - o.x + terrain.half) / CELL_SIZE - 0.5;
    const fz = (z - o.z + terrain.half) / CELL_SIZE - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fz);
    const tx = fx - i0;
    const tz = fz - j0;
    const sea = seaLevelNow();
    // (The four cells round the point: each its water's level now and its kind, else null where it is dry.)
    const levels: (number | null)[] = [null, null, null, null];
    const kinds: WaterKindCode[] = [WATER_KIND.NONE, WATER_KIND.NONE, WATER_KIND.NONE, WATER_KIND.NONE];
    const used = [false, false, false, false];
    const dryAt = [false, false, false, false];
    let fresh = false;
    let dry = false;
    for (let k = 0; k < 4; k++) {
        const di = k & 1;
        const dj = k >> 1;
        const mx = o.x - terrain.half + (i0 + di + 0.5) * CELL_SIZE;
        const mz = o.z - terrain.half + (j0 + dj + 0.5) * CELL_SIZE;
        const c = terrain.cell(mx, mz);
        if (!c || c.flags & CELL.DECK || poolCell(terrain, mx, mz)) continue;
        used[k] = true;
        if (c.depth > 0) {
            const stored = storedSurfaceOf(c);
            const sealike = tidal(c, stored);
            levels[k] = sealike ? stored + sea : stored;
            kinds[k] = c.water;
            if (!sealike) fresh = true;
        } else {
            dry = true;
            dryAt[k] = true;
            // (Low enough for the tide to reach: the sea's, unless fresh water is beside it.)
            if (c.tank === undefined && c.height < sea + FLOOD_REACH_M) {
                levels[k] = sea;
                kinds[k] = WATER_KIND.SALT;
            }
        }
    }
    let wet: WaterKindCode | null = null;
    let top = -Infinity;
    let sum = 0;
    let weight = 0;
    for (let k = 0; k < 4; k++) {
        const level = levels[k];
        if (!used[k] || level === null) continue;
        // (A dry cell by fresh water keeps that water's bank: the sea does not flood it.)
        if (fresh && dryAt[k]) continue;
        const w = (k & 1 ? tx : 1 - tx) * (k >> 1 ? tz : 1 - tz);
        sum += w * level;
        weight += w;
        if (level > top) {
            top = level;
            wet = kinds[k];
        }
    }
    // (Dry land away from the water: as the cell has it.)
    if (wet === null || (cell.depth <= 0 && !dry)) return null;
    const level = weight > 1e-9 ? sum / weight : top;
    // (In the water, a swimmer's or a paddler's: the bed, not a bridge's deck drawn over it, `bedHeight`; on foot, what is
    // drawn there: a fox on the deck's edge over a wet cell stands on the deck.)
    const ground = inWater && terrain.bedHeight ? terrain.bedHeight(x, z) : terrain.height(x, z);
    const depth = level - ground;
    if (depth <= SHORE_DRY_M) {
        if (cell.depth <= 0) return null;
        const flags = (cell.flags & ~CELL.WATER) | (cell.flags & CELL.BLOCKED ? 0 : CELL.WALK);
        return {...cell, height: ground, depth: 0, water: WATER_KIND.NONE, surface: ground, flags};
    }
    // (Shallow where the ground rises inside a wet cell, deeper where it falls: the point's own depth.)
    const d = Math.max(Math.round(depth * 100) / 100, 0.01);
    if (cell.depth > 0) return {...cell, height: ground, depth: d, surface: level, levelNow: true};
    // (A dry cell's point under the water beside it, or under the tide: wet there, that deep.)
    const flags = (cell.flags & ~(CELL.WALK | CELL.SOIL)) | CELL.WATER | (d < SHORE_M ? CELL.SHORE : 0);
    return {...cell, height: ground, depth: d, water: wet, surface: level, flags, levelNow: true};
}

const ORIGIN = {x: 0, z: 0};

/** Whether the cell holding a point is a town zoo pool's (its middle in a pool's drawn box: `cellAt` reads `poolAt` there). */
function poolCell(terrain: Terrain, x: number, z: number): boolean {
    if (!terrain.pools) return false;
    const o = terrain.centre ?? ORIGIN;
    const mx = o.x - terrain.half + (Math.floor((x - o.x + terrain.half) / CELL_SIZE) + 0.5) * CELL_SIZE;
    const mz = o.z - terrain.half + (Math.floor((z - o.z + terrain.half) / CELL_SIZE) + 0.5) * CELL_SIZE;
    return terrain.pools.at(mx, mz) !== null;
}

/**
 * A town zoo pool's water at a point (lane SURFACES, coordinator 70, 2026-12-03: "point water on TOWN too (the zoo pools:
 * penguins, sea lions, otters, ducks, flamingos)"): inside a pool's drawn box its water, at its level over its drawn bed
 * there (`pools.ts`), whatever the cell's middle has; in a pool's cell outside its box the ground beside the pool (the
 * cells round the point that are not a pool's, blended as the ground is). Null where no pool is concerned.
 */
export function poolAtPoint(terrain: Terrain, x: number, z: number, cell: TerrainCell): TerrainCell | null {
    const pool = terrain.pools?.at(x, z) ?? null;
    if (pool) {
        const d = Math.max(Math.round((pool.level - pool.bed) * 100) / 100, 0.01);
        const flags = (cell.flags & ~(CELL.WALK | CELL.SOIL | CELL.SHORE | CELL.BLOCKED | CELL.CLIMB)) | CELL.WATER | (d < SHORE_M ? CELL.SHORE : 0);
        return {...cell, height: pool.bed, depth: d, water: POOL_WATER, surface: pool.level, slope: 0, flags};
    }
    // (On a waterhole's bank, out of its water: the drawn bank's ground, `pools.ts` groundAt.)
    const bank = terrain.pools?.groundAt(x, z) ?? null;
    if (bank !== null) {
        const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE)) | (cell.flags & CELL.BLOCKED ? 0 : CELL.WALK);
        return {...cell, height: bank, depth: 0, water: WATER_KIND.NONE, surface: bank, flags};
    }
    if (!(cell.depth > 0) || !poolCell(terrain, x, z)) return null;
    const o = terrain.centre ?? ORIGIN;
    const fx = (x - o.x + terrain.half) / CELL_SIZE - 0.5;
    const fz = (z - o.z + terrain.half) / CELL_SIZE - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fz);
    let sum = 0;
    let weight = 0;
    for (let dj = 0; dj <= 1; dj++) {
        for (let di = 0; di <= 1; di++) {
            const mx = o.x - terrain.half + (i0 + di + 0.5) * CELL_SIZE;
            const mz = o.z - terrain.half + (j0 + dj + 0.5) * CELL_SIZE;
            const c = terrain.cell(mx, mz);
            if (!c || c.flags & CELL.DECK || poolCell(terrain, mx, mz)) continue;
            const w = (di ? fx - i0 : 1 - (fx - i0)) * (dj ? fz - j0 : 1 - (fz - j0));
            sum += w * c.height;
            weight += w;
        }
    }
    const ground = weight > 1e-9 ? sum / weight : terrain.height(x, z);
    const flags = (cell.flags & ~(CELL.WATER | CELL.SHORE)) | (cell.flags & CELL.BLOCKED ? 0 : CELL.WALK);
    return {...cell, height: ground, depth: 0, water: WATER_KIND.NONE, surface: ground, slope: 0, flags};
}

/**
 * The precise surface (the owner, 2026-12-02: "we need better rock collision and angled ground ... i need accurate as
 * much as possible so i can walk on the very edge"). On the wild island a rock is a solid as drawn (`collide/rock-parts.ts`:
 * the circles covering what stands out of its ground, each to the top of what it covers; a landform's footprint; a log),
 * and a body on its feet stands on its top: anywhere over its outline, at its height, to its very edge. Feet down to
 * `ROCK_STAND_BELOW` under a top stand on it (a step along a rock from one part to the next); a body climbs onto one
 * only by `rockStepUp` (`rules.ts`).
 */
export const ROCK_STAND_BELOW = 0.25;
/**
 * On the town island, the zoo pools' rims (`islands.ts` townMasonry: rockwork as drawn, a raised pool's 0.35 m, the
 * penguins' 0.32 m) are what a body stands on the top of: out of the water onto the rim and down off it (coordinator 70,
 * 2026-12-03: "every pool kind must be able to get out").
 */
const TOWN_RIM = ":rim";
/** The solids a body stands on the top of. */
const STAND_ON_KINDS = new Set<Solid["kind"]>(["rock", "log"]);

/** Whether a body stands on this solid's top (and steps onto it, `rules.ts` rockStepUp): a wild rock or log, a town pool's rim. */
export function standsOnTop(terrain: Pick<Terrain, "island">, s: Pick<Solid, "kind" | "id">): boolean {
    return terrain.island === "wild" ? STAND_ON_KINDS.has(s.kind) : terrain.island === "town" && s.id.includes(TOWN_RIM);
}

/**
 * The top (m) of the highest rock or log at a point whose top is at most `ROCK_STAND_BELOW` over feet at `y`, standing
 * over the ground there; null where there is none (the wild island's solids only: the town keeps its roofs).
 */
export function rockTopUnder(terrain: Pick<Terrain, "island" | "solids" | "rocks">, x: number, z: number, y: number, ground: number): number | null {
    return rockStandAt(terrain, x, z, ground, y + ROCK_STAND_BELOW, y)?.y ?? null;
}

/**
 * The highest rock or log over a point whose top is over the ground there and at most `most`; null where none. A drawn
 * rock's parts (`rock-surfaces.ts`) are left to `rockStandAt`: their one flat top is the highest of what they cover.
 */
export function rockTopAt(terrain: Pick<Terrain, "island" | "solids" | "rocks">, x: number, z: number, ground: number, most = Infinity): Solid | null {
    if (!terrain.solids) return null;
    let best: Solid | null = null;
    for (const solid of terrain.solids.near(x, z, 0.01)) {
        if (!standsOnTop(terrain, solid) || solid.gap > 0 || solid.y1 <= ground + 0.05 || solid.y1 > most || solidDistance(solid, x, z) >= 0) continue;
        if (isDrawnPart(terrain.rocks, solid)) continue;
        if (!best || solid.y1 > best.y1) best = solid;
    }
    return best;
}

/**
 * Where a body on its feet stands on a rock at a point (lane SURFACES, the owner 2026-12-03: "a small lizard trying to
 * walk around one doesn't work; again it appears sitting in mid air"): the highest of a drawn rock's surface facing up
 * there (`rock-surfaces.ts`: its triangles as drawn, over the ground and at most `most`), with its normal, and of the
 * flat tops of the other solids a body stands on (a landform's, a log's: `rockTopAt`). Null where there is none.
 */
export function rockStandAt(terrain: Pick<Terrain, "island" | "solids" | "rocks">, x: number, z: number, ground: number, most = Infinity, feet?: number): {y: number; normal: {x: number; y: number; z: number} | null} | null {
    const flat = rockTopAt(terrain, x, z, ground, most);
    // (With its feet known, only what rises from under them: never up through an overhang onto its top.)
    const drawn = terrain.rocks ? (feet === undefined ? terrain.rocks.top(x, z, most, ground + ROCK_PROUD) : terrain.rocks.reach(x, z, Math.max(feet, ground), most, ground + ROCK_PROUD, ground)) : null;
    if (drawn && (!flat || drawn.y >= flat.y1)) return {y: drawn.y, normal: {x: drawn.nx, y: drawn.ny, z: drawn.nz}};
    return flat ? {y: flat.y1, normal: null} : null;
}
/** A drawn rock's surface stands a body on it where it is this much over the ground (m); under that, the ground. */
export const ROCK_PROUD = 0.005;

/** How far round a body a rock face it clings to is looked for (m): a step or two of the wire's grid (1 cm). */
const FACE_RINGS = [0.015, 0.03];
/** Over what it stands on by more than this (m), a climber on its feet is on a face, not on a top. */
export const FACE_OVER = 0.005;

/**
 * A drawn rock face a climber on its feet at `y` clings to at (x, z) (lane SURFACES, the owner 2026-12-03: climbers
 * "stick to all its sides"): up or down a face too steep to go a wire-grid step at a time without jumping, it goes a
 * pace at a time, held at its height beside the face. Held where it is in no rock itself, and a drawn rock beside it
 * (within `FACE_RINGS`) is solid at its feet' height, from no higher than them: the face's normal out of
 * the rock, level (its body turned onto the face, `rockTiltAt`). Null where there is none: on the wild island's drawn
 * rocks only, and for a climber only (`rules.ts` cellAllows never sees it: the mover and the validator ask for it).
 */
export function rockFaceAt(terrain: Pick<Terrain, "island" | "rocks" | "height">, x: number, z: number, y: number): {x: number; y: number; z: number} | null {
    const rocks = terrain.rocks;
    if (!rocks) return null;
    // (Each point's own ground, so a log's round underside is solid to it: `rock-surfaces.ts` LIP_FILL.)
    const groundAt = (px: number, pz: number) => terrain.height(px, pz);
    let inside = false;
    rocks.spans(x, z, (_id, lo, hi) => (inside ||= y > lo + 0.01 && y < hi - 0.01), groundAt(x, z));
    if (inside) return null;
    let sx = 0;
    let sz = 0;
    for (const r of FACE_RINGS) {
        for (let k = 0; k < 8; k++) {
            const dx = Math.sin((k * Math.PI) / 4);
            const dz = Math.cos((k * Math.PI) / 4);
            let held = false;
            rocks.spans(x + dx * r, z + dz * r, (_id, lo, hi) => (held ||= lo <= y + 0.02 && hi >= y - FACE_OVER), groundAt(x + dx * r, z + dz * r));
            if (held) {
                sx -= dx;
                sz -= dz;
            }
        }
    }
    const l = Math.hypot(sx, sz);
    if (l < 1e-6) return null;
    const nx = sx / l;
    const nz = sz / l;
    // (Its lean: how far in the face is a little over and under its feet, toward it, `FACE_LEAN`. Leaning back, its
    // normal looks up; leaning out over it, down.)
    const into = (h: number): number | null => {
        for (let r = 0; r <= FACE_LEAN.reach + 1e-9; r += FACE_LEAN.step) {
            let solid = false;
            rocks.spans(x - nx * r, z - nz * r, (_id, lo, hi) => (solid ||= lo <= h && hi >= h), groundAt(x - nx * r, z - nz * r));
            if (solid) return r;
        }
        return null;
    };
    const over = into(y + FACE_LEAN.h);
    const under = into(y - FACE_LEAN.h);
    const lean = over !== null && under !== null ? Math.max(-3, Math.min(3, (over - under) / (2 * FACE_LEAN.h))) : 0;
    const k = Math.hypot(1, lean);
    return {x: nx / k, y: lean / k, z: nz / k};
}
/** The face's lean: measured this much over and under the feet, toward it to this far, at this step (m). */
const FACE_LEAN = {h: 0.03, reach: 0.12, step: 0.005};

/**
 * How a body on its feet on a drawn rock is turned (rad, the scene's pitch and roll: `rock-surfaces.ts` tiltOnto): its
 * body normal to the rock's surface under it, facing `yaw`; null when it is not on a drawn rock.
 */
export function rockTiltAt(terrain: Terrain, x: number, z: number, y: number, yaw: number): {pitch: number; roll: number} | null {
    if (!terrain.rocks) return null;
    const stand = standingCell(terrain, x, z, "ground", y);
    // (Over what it stands on, a climber held on a face: turned onto the face, `rockFaceAt`.)
    const n = y > stand.ground + FACE_OVER ? rockFaceAt(terrain, x, z, y) : stand.cell?.rockNormal;
    return n ? tiltOnto(n.x, n.y, n.z, yaw) : null;
}

/** The modes a body is on its feet in (a deck holds them up); a swimmer, a paddler and a flyer are under or over it. */
const STANDS_ON_DECK = new Set(["ground", "wade", "climb", "burrow"]);

/**
 * A town building's roof (the owner, 2026-12-02: "when im a bird flying, i'm unable to land on rooves of houses"). A
 * flyer comes down onto it, stands and walks there on its feet, and takes off again; a body on its feet (`ground`) is
 * on the roof when it is at the roof's height (from `ROOF_STAND_BELOW` under it to `ROOF_STAND_ABOVE` over it: a step
 * down onto a lower roof), else on the ground under it (inside the building: blocked, as before). Only flyers may be
 * there (`rules.ts` cellAllows: `onRoof`), so a walker, a climber or a jumper never gets onto a roof this way.
 *
 * The roof's top is the cell's flight floor less the clearance a flight keeps over a building's part (`PART_CLEAR`, the
 * town sampler's own `ROOF_CLEAR`): the plan's top of the building, which its solids stand to. Only the town's, and only
 * a roof at least `ROOF_MIN_RISE` over the ground (not a porch's step, not a deck, not over water): the wild island's
 * rocks keep their flight floor as before.
 */
export const ROOF_STAND_BELOW = 0.25;
export const ROOF_STAND_ABOVE = 1.5;
export const ROOF_MIN_RISE = 1;

/**
 * How a body standing on a drawn town roof is pitched (rad, the scene's: nose down positive, the pose's `pitch`) facing `yaw`: the roof's
 * own slope under it, along its heading, over its length (`roofs.ts`); null when it is not on such a roof.
 */
export function roofPitchAt(terrain: Terrain, x: number, z: number, y: number, yaw: number, length: number): number | null {
    if (!terrain.roofs || !standingCell(terrain, x, z, "ground", y).cell?.onRoof) return null;
    const half = Math.min(Math.max(length / 2, 0.05), 0.5);
    const fx = Math.sin(yaw) * half;
    const fz = Math.cos(yaw) * half;
    const ahead = terrain.roofs.top(x + fx, z + fz);
    const behind = terrain.roofs.top(x - fx, z - fz);
    if (ahead === null || behind === null) return null;
    // (The scene's pitch: nose down positive, `rock-surfaces.ts` tiltOnto; up the slope, nose up.)
    return Math.atan2(behind - ahead, 2 * half);
}

/** The top of the town roof over a cell (m), or null where there is none to stand on. */
export function roofTopOf(terrain: Pick<Terrain, "island">, cell: TerrainCell): number | null {
    if (terrain.island !== "town" || !(cell.flags & CELL.ROOF) || cell.floor === undefined) return null;
    // (On a deck or over water, only a drawn roof (the lighthouse on the breakwater's end: lane SURFACES 12-04), over the deck.)
    const wet = (cell.flags & (CELL.DECK | CELL.WATER)) !== 0 || cell.depth > 0;
    if (wet && cell.roof === undefined) return null;
    // (The drawn roof at the point where it is known, `cellAtPoint`; else the plan's top, its flight floor's.)
    const top = cell.roof ?? cell.floor - PART_CLEAR;
    const foot = cell.flags & CELL.DECK && cell.deck !== undefined ? Math.max(cell.height, cell.deck) : wet ? Math.max(cell.height, cell.surface ?? cell.height) : cell.height;
    return top >= foot + ROOF_MIN_RISE ? top : null;
}

// MARK: Storage

const ZONE_INDEX = new Map<string, number>(ARK_ZONES.map((zone, i) => [zone, i]));
/** The crowns' none (-Infinity), as stored. */
const NO_CANOPY = -32768;

const i16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const u16 = (v: number) => Math.max(0, Math.min(0xffff, Math.round(v)));
const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
/**
 * A sampler's number as a float before it is rounded for storage: the scene's water lattice answers a point's first
 * ask in doubles and later asks from its float cache, so a value on a centimetre's edge rounded either way (16 of
 * 9,216 cells' surfaces in one test). Through a float, a cold bake, a warm page and a second bake store the same.
 */
const f = Math.fround;

/** The planes in stored order: name and bytes a cell. */
const PLANES = [
    ["height", 4],
    ["flags", 1],
    ["zone", 1],
    ["depth", 2],
    ["water", 1],
    ["slope", 1],
    ["pen", 2],
    ["climbTop", 1],
    ["surface", 2],
    ["floor", 2],
    ["canopy", 2],
    ["deck", 2]
] as const;
/** Bytes a cell takes when stored. */
export const BYTES_PER_CELL = PLANES.reduce((sum, [, size]) => sum + size, 0);

/** The stored header (the first line of `Atlas.toBytes`). */
export type AtlasHeader = {
    v: number;
    island: IslandId;
    half: number;
    n: number;
    /** What the cells are built from (`CellSource.version`). */
    version: string;
    /** The planes in stored order (`name:bytes`). */
    planes: string[];
    pens: PenInfo[];
    /** The island's solid things (`solids.ts`), as stored (to the centimetre). */
    solids: Solid[];
    /** The town zoo's open enclosures its pens were built for (none on the wild island). */
    open: string[];
    /** The town's roofs as drawn (`roofs.ts`), every building's grid; absent: none. */
    roofs?: StoredRoofMesh[];
    /** The drawn trees' places (`trees.ts`); absent: none. */
    trees?: StoredTrees;
    /** The town zoo's pools as drawn (`pools.ts`); absent: none. */
    pools?: StoredPool[];
    /** The rocks as drawn (`rock-surfaces.ts`): each shape's triangles and each rock's matrix; absent: none. */
    rocks?: StoredRocks;
    /** The ground as drawn (`GroundMesh`): its square and cells, its vertices (float32) after the cells' planes; absent: none. */
    ground?: {half: number; segments: number; /** Its walk surfaces' triangles (`walk-tops.ts`): float32 after its vertices. */ tops?: number};
};

/**
 * A cell as the atlas stores it: heights as 32-bit floats; depth, surface, floor and crowns to the centimetre; slope to
 * a fortieth; climbable heights to the decimetre. The lazy view rounds the same way, so the views agree to the byte.
 */
export function storedCell(c: TerrainCell): TerrainCell {
    const height = f(c.height);
    const depth = i16(f(c.depth) * 100) / 100;
    const canopy = c.canopy !== undefined && Number.isFinite(c.canopy) ? Math.max(-32767, i16(f(c.canopy) * 100)) / 100 : -Infinity;
    return {
        height,
        flags: c.flags,
        zone: c.zone,
        depth,
        water: c.water,
        slope: u8(f(c.slope) * 40) / 40,
        pen: u16(c.pen),
        climbTop: u8(f(c.climbTop) * 10) / 10,
        surface: depth > 0 ? i16(f(c.surface ?? c.height + c.depth) * 100) / 100 : height,
        floor: height + u16((f(c.floor ?? c.height) - height) * 100) / 100,
        canopy,
        ...(c.flags & CELL.DECK && c.deck !== undefined ? {deck: height + u16((f(c.deck) - height) * 100) / 100} : {}),
        ...(c.island ? {island: c.island} : {})
    };
}

/** Every cell of an island, in typed arrays (`BYTES_PER_CELL` a cell when stored). */
export class Atlas implements Terrain {
    /** PC-FEEL: the town's rooms indoors, set by its loader from the plan (`indoors-town.ts`); not stored. */
    indoors: IndoorIndex | null = null;
    /** PC-FEEL: the town's tanks, set by its loader from the plan for its open set (`water-tanks-town.ts`); not stored. */
    tanks: TankIndex | null = null;
    readonly n: number;
    readonly height_: Float32Array;
    readonly flags: Uint8Array;
    readonly zone: Uint8Array;
    readonly depthCm: Int16Array;
    readonly water: Uint8Array;
    readonly slope: Uint8Array;
    readonly pen: Uint16Array;
    readonly climbTop: Uint8Array;
    /** The water's surface (cm; 0 where dry), the flight floor over the ground (cm) and the crowns' top (cm, or none). */
    readonly surfaceCm: Int16Array;
    readonly floorCm: Uint16Array;
    readonly canopyCm: Int16Array;
    /** A deck's walking height over the ground (cm) where `CELL.DECK` is set, else 0. */
    readonly deckCm: Uint16Array;
    /** The island's solid things (`solids.ts`), indexed; null: none. */
    solids: SolidIndex | null = null;
    /** The town zoo's open set its pens were built for. */
    open: readonly string[] = [];
    /** The town's roofs as drawn (every grid, from the bake or the header); null: none. */
    roofs: RoofIndex | null = null;
    /** The drawn trees' places (from the bake or the header); null: none. */
    trees: TreeIndex | null = null;
    /** The town zoo's pools as drawn (from the bake or the header); null: none. */
    pools: PoolIndex | null = null;
    /** The rocks as drawn (from the bake or the header); null: none. */
    rocks: RockSurfaces | null = null;
    /** The ground as drawn (`GroundMesh`: its vertices from the bake or after the cells); null: the cells' bilinear ground. */
    ground: {half: number; segments: number; plane: Float32Array; tops: Float32Array | null; mesh: GroundMesh} | null = null;
    private pensList: PenInfo[] = [];
    private byPen = new Map<number, PenInfo>();
    private byKey = new Map<string, number>();

    constructor(readonly island: IslandId, readonly half: number, readonly version: string) {
        this.n = Math.round((half * 2) / CELL_SIZE);
        const size = this.n * this.n;
        this.height_ = new Float32Array(size);
        this.flags = new Uint8Array(size);
        this.zone = new Uint8Array(size);
        this.depthCm = new Int16Array(size);
        this.water = new Uint8Array(size);
        this.slope = new Uint8Array(size);
        this.pen = new Uint16Array(size);
        this.climbTop = new Uint8Array(size);
        this.surfaceCm = new Int16Array(size);
        this.floorCm = new Uint16Array(size);
        this.canopyCm = new Int16Array(size);
        this.deckCm = new Uint16Array(size);
    }

    /**
     * Bake every cell from an island's source (`onRow` reports progress). The older form (an island, its half and a
     * sampler) bakes from the sampler alone (`samplerSource`: no pens), for development tools.
     */
    static bake(source: CellSource, onRow?: (row: number, of: number) => void): Atlas;
    static bake(island: IslandId, half: number, sampler: ArkWorldSampler, pens?: unknown, onRow?: (row: number, of: number) => void): Atlas;
    static bake(first: CellSource | IslandId, ...rest: unknown[]): Atlas {
        const legacy = typeof first === "string";
        const source = legacy ? samplerSource(first, rest[0] as number, rest[1] as ArkWorldSampler) : first;
        const onRow = (legacy ? rest[3] : rest[0]) as ((row: number, of: number) => void) | undefined;
        const atlas = new Atlas(source.island, source.half, source.version);
        atlas.setPens(source.pens);
        atlas.setSolids(source.solids ?? []);
        atlas.open = source.open ?? [];
        if (source.roofs) atlas.setRoofs(source.roofs.all());
        atlas.trees = source.trees ?? null;
        atlas.pools = source.pools ?? null;
        if (source.rocks) atlas.setRocks(source.rocks);
        if (source.ground) atlas.setGround(source.ground.half, source.ground.segments, meshPlane(source.ground), source.ground.tops ? Float32Array.from(source.ground.tops.tris) : null);
        for (let j = 0; j < atlas.n; j++) {
            for (let i = 0; i < atlas.n; i++) atlas.set(j * atlas.n + i, cellAt(source, atlas.middle(i), atlas.middle(j)));
            onRow?.(j, atlas.n);
        }
        return atlas;
    }

    /** A cell's middle along x or z (m), by its index. */
    middle(i: number): number {
        return -this.half + (i + 0.5) * CELL_SIZE;
    }

    get pens(): readonly PenInfo[] {
        return this.pensList;
    }

    setPens(pens: readonly PenInfo[]): void {
        this.pensList = pens.map((p) => ({...p, keys: p.keys.slice()}));
        this.byPen = new Map(this.pensList.map((p) => [p.pen, p]));
        this.byKey = keyIndex(this.pensList);
    }

    setSolids(solids: readonly Solid[]): void {
        this.solids = solids.length ? new SolidIndex(solids) : null;
        roofedTops(this.solids, this.roofs, this.rocks);
    }

    setRocks(rocks: RockSurfaces | null): void {
        this.rocks = rocks;
        roofedTops(this.solids, this.roofs, this.rocks);
    }

    get drawnGround(): boolean {
        return Boolean(this.ground);
    }

    setGround(half: number, segments: number, plane: Float32Array, tops: Float32Array | null = null): void {
        this.ground = {half, segments, plane, tops, mesh: storedMesh(half, segments, plane, tops)};
    }

    setRoofs(grids: readonly RoofMesh[]): void {
        this.roofs = grids.length ? new RoofIndex(grids.map(outlineOf), null, grids) : null;
        roofedTops(this.solids, this.roofs, this.rocks);
    }

    private set(k: number, raw: TerrainCell): void {
        const c = storedCell(raw);
        this.height_[k] = c.height;
        this.flags[k] = c.flags;
        this.zone[k] = ZONE_INDEX.get(c.zone) ?? 0;
        this.depthCm[k] = i16(c.depth * 100);
        this.water[k] = c.water;
        this.slope[k] = u8(c.slope * 40);
        this.pen[k] = c.pen;
        this.climbTop[k] = u8(c.climbTop * 10);
        this.surfaceCm[k] = c.depth > 0 ? i16(c.surface! * 100) : 0;
        this.floorCm[k] = u16((c.floor! - c.height) * 100);
        this.canopyCm[k] = Number.isFinite(c.canopy!) ? i16(c.canopy! * 100) : NO_CANOPY;
        this.deckCm[k] = c.deck !== undefined ? u16((c.deck - c.height) * 100) : 0;
    }

    penOf(key: string): number | null {
        return penOfKey(this.byKey, key);
    }

    penInfo(pen: number): PenInfo | null {
        return this.byPen.get(pen) ?? null;
    }

    index(x: number, z: number): number {
        const i = Math.floor((x + this.half) / CELL_SIZE);
        const j = Math.floor((z + this.half) / CELL_SIZE);
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
        return j * this.n + i;
    }

    /** The cell at a point (`cellAtPoint`: blocked only inside a solid). */
    cell(x: number, z: number): TerrainCell | null {
        const k = this.index(x, z);
        return k < 0 ? null : cellAtPoint(this.solids, this.cellAtIndex(k), x, z, this.roofs, this.trees);
    }

    /** The depth stored for the cell at a point (m). */
    storedDepth(x: number, z: number): number {
        const k = this.index(x, z);
        return k < 0 ? 0 : this.depthCm[k] / 100;
    }

    cellAtIndex(k: number): TerrainCell {
        const height = this.height_[k];
        const depth = this.depthCm[k] / 100;
        const pen = this.pen[k];
        const canopy = this.canopyCm[k];
        const cell: TerrainCell = {
            height,
            flags: this.flags[k],
            zone: ARK_ZONES[this.zone[k]] ?? "grassland",
            depth,
            water: this.water[k] as WaterKindCode,
            slope: this.slope[k] / 40,
            pen,
            climbTop: this.climbTop[k] / 10,
            surface: depth > 0 ? this.surfaceCm[k] / 100 : height,
            floor: height + this.floorCm[k] / 100,
            canopy: canopy === NO_CANOPY ? -Infinity : canopy / 100,
            ...(this.flags[k] & CELL.DECK ? {deck: height + this.deckCm[k] / 100} : {}),
            island: this.island
        };
        return withPen(cell, pen ? this.byPen.get(pen) : undefined, this.middle(k % this.n), this.middle(Math.floor(k / this.n)));
    }

    /** The ground's height: the drawn mesh's where the atlas has it, else bilinear between cell middles. */
    height(x: number, z: number): number {
        const drawn = this.ground ? meshHeight(this.ground.mesh, x, z) : null;
        return drawn ?? bilinear(this.n, this.half, x, z, (i, j) => this.height_[j * this.n + i]);
    }

    bedHeight(x: number, z: number): number {
        const drawn = this.ground ? meshHeight(this.ground.mesh, x, z, false) : null;
        return drawn ?? bilinear(this.n, this.half, x, z, (i, j) => this.height_[j * this.n + i]);
    }

    /** The stored form: a header line (JSON), then the planes, little-endian, in `PLANES` order. */
    toBytes(): Uint8Array {
        const header: AtlasHeader = {v: ATLAS_FORMAT, island: this.island, half: this.half, n: this.n, version: this.version, planes: PLANES.map(([name, size]) => `${name}:${size}`), pens: this.pensList, solids: this.solids ? this.solids.list.slice() : [], open: this.open.slice(), ...(this.roofs ? {roofs: this.roofs.stored()} : {}), ...(this.trees ? {trees: this.trees.stored()} : {}), ...(this.pools ? {pools: this.pools.stored()} : {}), ...(this.rocks ? {rocks: this.rocks.stored()} : {}), ...(this.ground ? {ground: {half: this.ground.half, segments: this.ground.segments, ...(this.ground.tops ? {tops: this.ground.tops.length / 9} : {})}} : {})};
        const head = new TextEncoder().encode(JSON.stringify(header) + "\n");
        const size = this.n * this.n;
        const out = new Uint8Array(head.length + size * BYTES_PER_CELL + (this.ground ? this.ground.plane.byteLength + (this.ground.tops?.byteLength ?? 0) : 0));
        out.set(head, 0);
        let o = head.length;
        for (const plane of this.planes()) {
            out.set(littleEndian(new Uint8Array(plane.buffer, plane.byteOffset, plane.byteLength), plane.BYTES_PER_ELEMENT), o);
            o += plane.byteLength;
        }
        if (this.ground) {
            out.set(littleEndian(new Uint8Array(this.ground.plane.buffer, this.ground.plane.byteOffset, this.ground.plane.byteLength), 4), o);
            o += this.ground.plane.byteLength;
            const tops = this.ground.tops;
            if (tops) out.set(littleEndian(new Uint8Array(tops.buffer, tops.byteOffset, tops.byteLength), 4), o);
        }
        return out;
    }

    /** A stored atlas's header, without reading its planes. */
    static headerOf(bytes: Uint8Array): AtlasHeader {
        const nl = bytes.indexOf(10);
        if (nl < 0) throw new Error("atlas: no header line");
        return JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl))) as AtlasHeader;
    }

    static fromBytes(bytes: Uint8Array): Atlas {
        const meta = Atlas.headerOf(bytes);
        if (meta.v !== ATLAS_FORMAT) throw new Error(`atlas: stored as format ${meta.v}; this code reads ${ATLAS_FORMAT} (bake it again)`);
        const atlas = new Atlas(meta.island, meta.half, meta.version);
        if (atlas.n !== meta.n) throw new Error(`atlas: ${meta.n} cells a side, its half gives ${atlas.n}`);
        atlas.setPens(meta.pens ?? []);
        atlas.setSolids(meta.solids ?? []);
        atlas.open = meta.open ?? [];
        atlas.setRoofs(roofMeshesOf(meta.roofs ?? []));
        atlas.trees = meta.trees ? TreeIndex.fromStored(meta.trees) : null;
        atlas.pools = meta.pools?.length ? new PoolIndex(meta.pools) : null;
        if (meta.rocks) atlas.setRocks(RockSurfaces.fromStored(meta.rocks));
        let o = bytes.indexOf(10) + 1;
        const vertices = meta.ground ? (meta.ground.segments + 1) ** 2 : 0;
        const tops = (meta.ground?.tops ?? 0) * 9;
        const want = atlas.n * atlas.n * BYTES_PER_CELL + vertices * 4 + tops * 4;
        if (bytes.length - o !== want) throw new Error(`atlas: ${bytes.length - o} bytes of cells, want ${want}`);
        for (const plane of atlas.planes()) {
            const len = plane.byteLength;
            new Uint8Array(plane.buffer, plane.byteOffset, len).set(littleEndian(bytes.subarray(o, o + len), plane.BYTES_PER_ELEMENT));
            o += len;
        }
        if (meta.ground) {
            const plane = new Float32Array(vertices);
            new Uint8Array(plane.buffer).set(littleEndian(bytes.subarray(o, o + vertices * 4), 4));
            o += vertices * 4;
            const drawn = tops ? new Float32Array(tops) : null;
            if (drawn) new Uint8Array(drawn.buffer).set(littleEndian(bytes.subarray(o, o + tops * 4), 4));
            atlas.setGround(meta.ground.half, meta.ground.segments, plane, drawn);
        }
        return atlas;
    }

    private planes(): Array<Float32Array | Uint8Array | Int16Array | Uint16Array> {
        return [this.height_, this.flags, this.zone, this.depthCm, this.water, this.slope, this.pen, this.climbTop, this.surfaceCm, this.floorCm, this.canopyCm, this.deckCm];
    }
}

/** Where in a pen a pose must be for `inPenOf` (review finding 9). */
export type InPenOptions = {
    /** The pose's height (m): it must be on or just over the pen's ground, from 0.2 under it to `max(2 m, height)` over it. */
    y?: number;
    /** The body's height (m) for that band. */
    height?: number;
    /** Its mode: under the ground (`burrow`) is never in a pen. */
    mode?: string;
    /**
     * A farm plot's part the raided kind lives in (the scene's own rule, `placement.ts`: poultry the run, grazers and the
     * large the paddock, the rest the yard): the pose must be inside it. A field has no parts: its whole.
     */
    part?: PenPart["part"];
};

/**
 * Whether a pose lies in the pen a container answers to (`Terrain.penOf`): the farm raid's attestation (rule book §7:
 * "the hunter's pose lies inside that farm's pen", in the town's atlas). False when the island has no such pen. With a
 * height, only on or just over the pen's ground (a flyer high over a farm is not in it); with a part, only in that part
 * of a farm plot (a fox in the farmyard is not in the hens' run).
 */
export function inPenOf(terrain: Terrain, key: string, x: number, z: number, options: InPenOptions = {}): boolean {
    const pen = terrain.penOf?.(key) ?? null;
    if (pen === null || pen <= 0) return false;
    if (terrain.cell(x, z)?.pen !== pen) return false;
    if (options.mode === "burrow") return false;
    if (options.y !== undefined) {
        const {ground} = standingCell(terrain, x, z, "ground");
        if (options.y < ground - 0.2 || options.y > ground + Math.max(2, options.height ?? 0)) return false;
    }
    if (options.part) {
        const parts = terrain.penInfo?.(pen)?.parts;
        if (parts?.length) {
            const box = parts.find((p) => p.part === options.part);
            if (!box || !inPart(box, x, z)) return false;
        }
    }
    return true;
}

/** Whether a point is inside a farm plot's part (its box, turned about its middle: `geom.ts` inBox). */
function inPart(b: PenPart, x: number, z: number): boolean {
    const c = Math.cos(b.rot);
    const s = Math.sin(b.rot);
    const dx = x - b.x;
    const dz = z - b.z;
    return Math.abs(dx * c + dz * s) <= b.w / 2 && Math.abs(-dx * s + dz * c) <= b.d / 2;
}

/** An atlas from a URL (the page's practice mode, the server's local file served over HTTP): fetch, then read. */
export async function fetchAtlas(url: string, init?: RequestInit): Promise<Atlas> {
    const response = await fetch(url, init);
    if (!response.ok) throw new Error(`atlas: ${url} answered ${response.status}`);
    return Atlas.fromBytes(new Uint8Array(await response.arrayBuffer()));
}

/** Typed arrays are in the machine's order; the stored form is little-endian (a copy only on a big-endian machine). */
const LITTLE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
function littleEndian(bytes: Uint8Array, width: number): Uint8Array {
    if (LITTLE || width === 1) return bytes;
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += width) for (let b = 0; b < width; b++) out[i + b] = bytes[i + width - 1 - b];
    return out;
}

function bilinear(n: number, half: number, x: number, z: number, h: (i: number, j: number) => number): number {
    const fx = (x + half) / CELL_SIZE - 0.5;
    const fz = (z + half) / CELL_SIZE - 0.5;
    const i = Math.max(0, Math.min(n - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(n - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i));
    const v = Math.max(0, Math.min(1, fz - j));
    const a = h(i, j);
    const b = h(i + 1, j);
    const c = h(i, j + 1);
    const d = h(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Half a cell's diagonal (m): a cell's far edge from a point beside it. */
const HALF_DIAGONAL = (CELL_SIZE * Math.SQRT2) / 2;

/** A cell with its pen's barrier (`TerrainCell.penTop` etc.; x, z in the pen's own frame). */
export function withPen(cell: TerrainCell, info: PenInfo | undefined, x: number, z: number): TerrainCell {
    if (!info) return cell;
    const ceiling = penCeiling(info, x, z, cell.height, HALF_DIAGONAL);
    return {...cell, penTop: info.top, penRoofed: info.roofed, ...(Number.isFinite(ceiling) ? {penCeiling: ceiling} : {})};
}

export function keyIndex(pens: readonly PenInfo[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const p of pens) for (const key of p.keys) if (!out.has(key)) out.set(key, p.pen);
    return out;
}

/** A container's pen: its own key, else (a household's display or room: `<home>:tank`, `<home>~room`) its home's. */
export function penOfKey(byKey: Map<string, number>, key: string): number | null {
    const own = byKey.get(key);
    if (own !== undefined) return own;
    const home = /^([^:~]+#\d+)[:~]/.exec(key);
    return home ? byKey.get(home[1]) ?? null : null;
}

/** How many cells the lazy view keeps by default: the most recently asked, 192 m square round its animal. */
export const LAZY_CELLS = 36_864;

/**
 * Cells worked out on demand from an island's source, the most recently asked kept (the page: only near its animal).
 * The older form (an island, its half and a sampler) reads the sampler alone (`samplerSource`: no pens).
 */
export class LazyTerrain implements Terrain {
    private readonly cells = new Map<number, TerrainCell>();
    private readonly source: CellSource;
    private readonly cap: number;
    private readonly byPen: Map<number, PenInfo>;
    private readonly byKey: Map<string, number>;
    readonly n: number;
    readonly island: IslandId;
    readonly half: number;
    readonly solids: SolidIndex | null;
    readonly open: readonly string[];
    readonly roofs: RoofIndex | null;
    readonly trees: TreeIndex | null;
    readonly pools: PoolIndex | null;
    readonly rocks: RockSurfaces | null;
    readonly indoors: IndoorIndex | null;
    readonly tanks: TankIndex | null;

    constructor(source: CellSource, cap?: number);
    constructor(island: IslandId, half: number, sampler: ArkWorldSampler, pens?: unknown);
    constructor(first: CellSource | IslandId, ...rest: unknown[]) {
        const legacy = typeof first === "string";
        this.source = legacy ? samplerSource(first, rest[0] as number, rest[1] as ArkWorldSampler) : first;
        this.cap = !legacy && typeof rest[0] === "number" ? Math.max(Math.floor(rest[0]), 16) : LAZY_CELLS;
        this.island = this.source.island;
        this.half = this.source.half;
        this.n = Math.round((this.half * 2) / CELL_SIZE);
        this.byPen = new Map(this.source.pens.map((p) => [p.pen, p]));
        this.byKey = keyIndex(this.source.pens);
        this.solids = solidIndexOf(this.source);
        this.open = this.source.open ?? [];
        this.roofs = this.source.roofs ?? null;
        this.trees = this.source.trees ?? null;
        this.pools = this.source.pools ?? null;
        this.rocks = this.source.rocks ?? null;
        this.indoors = this.source.indoors ?? null;
        this.tanks = this.source.tanks ?? null;
        roofedTops(this.solids, this.roofs, this.rocks);
    }

    cell(x: number, z: number): TerrainCell | null {
        const i = Math.floor((x + this.half) / CELL_SIZE);
        const j = Math.floor((z + this.half) / CELL_SIZE);
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) return null;
        return cellAtPoint(this.solids, this.cellOf(i, j), x, z, this.roofs, this.trees);
    }

    private cellOf(i: number, j: number): TerrainCell {
        const k = j * this.n + i;
        const hit = this.cells.get(k);
        if (hit) {
            // (The most recently asked last: the first is the next to go.)
            this.cells.delete(k);
            this.cells.set(k, hit);
            return hit;
        }
        const x = -this.half + (i + 0.5) * CELL_SIZE;
        const z = -this.half + (j + 0.5) * CELL_SIZE;
        const raw = storedCell(cellAt(this.source, x, z));
        const c = withPen(raw, raw.pen ? this.byPen.get(raw.pen) : undefined, x, z);
        this.cells.set(k, c);
        if (this.cells.size > this.cap) this.cells.delete(this.cells.keys().next().value as number);
        return c;
    }

    penOf(key: string): number | null {
        return penOfKey(this.byKey, key);
    }

    penInfo(pen: number): PenInfo | null {
        return this.byPen.get(pen) ?? null;
    }

    get pens(): readonly PenInfo[] {
        return this.source.pens;
    }

    /** The ground's height (the drawn mesh's, else bilinear between cell middles): exactly the atlas's, so the page and the server agree. */
    get drawnGround(): boolean {
        return Boolean(this.source.ground);
    }

    height(x: number, z: number): number {
        const drawn = this.source.ground ? meshHeight(this.source.ground, x, z) : null;
        return drawn ?? bilinear(this.n, this.half, x, z, (i, j) => this.cellOf(i, j).height);
    }

    bedHeight(x: number, z: number): number {
        const drawn = this.source.ground ? meshHeight(this.source.ground, x, z, false) : null;
        return drawn ?? bilinear(this.n, this.half, x, z, (i, j) => this.cellOf(i, j).height);
    }

    size(): number {
        return this.cells.size;
    }
}
