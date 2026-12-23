/**
 * What the behaviour system knows of the world: the ground's height, water,
 * slope and zone at any point, and the places animals go to (a branch to
 * perch on, a flower head, a rock face, a tide pool, the porch light, a
 * burrow mouth, a drinking spot at the water's edge), each with its position,
 * surface normal, heading, tag and size range.
 *
 * Everything comes from the graphics lane's scenery interface
 * (`sampler.ts`: `surfaceAt`, `attachPoints`, docs/ark/graphics-interface.md),
 * which owns the terrain and the scenery. Its attach points are used as they
 * are (mapped to the behaviour system's tags); the few places it does not
 * offer (water edges, grazing grass, rock tops, cliff ledges, cave mouths,
 * reeds, shade) are generated here from its `surfaceAt` and the scenery's own
 * items. Nothing is hand-placed, so when the graphics lane reworks the terrain
 * this all rebuilds (`version`).
 */

import {forestFill, worldDecor, type DecorItem} from "@/ark-scene/decor";
import {allAttachPoints, shoreRadius, surfaceAt, type AttachPoint as SceneryPoint, type AttachTag as SceneryTag} from "@/ark-scene/sampler";
import {COTTAGE, GARDEN_POND} from "@/ark-scene/micro-decor";
import {noHamlet, onHamletSwitch} from "@/ark-scene/no-hamlet";
import {coopSpot, paddockRect, paddockSegments, picketRuns, plotFrame, type HomePlot} from "@/ark-scene/props/home-layout";
import {floorObstacles} from "@/ark-scene/floor-assets";
import {drawnRocks, inRock, type DrawnRock} from "@/ark-scene/map/rocks";
import {perchHidden} from "@/ark-scene/grounding/perch";
import {treeBody, type TreeBody} from "@/ark-scene/tree-spacing";
import treeAttachFile from "@/ark-scene/tree-attach.json";
import type {ArkZone} from "@/ark-scene/types";
import {chunked, once, SlicedBuild, type BuildTask} from "@/ark-scene/behaviour-build";
import {arkWildWorld, arkWorld, hashString, heightAt as groundHeight, LAKE, onArkWorld, RIVER, RIVER_UPPER, TERRAIN_HALF} from "@/ark-scene/world";
import {wildWaterDepth, wildWaterSurface, wildWaterSurfaceSmooth} from "@/ark-scene/islands/wild/map-v2";
import {WETLAND} from "@/ark-scene/islands/wild/fields";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {colliderDistance, ColliderSet, colliderSetFor, colliderSetSteps} from "@/ark-scene/collide/colliders";
import {drawnColumnPlaces, drawnRockShape} from "@/ark-scene/collide/rock-surfaces";
import {RockSurfaces, type RockShape} from "@/ark-control/rock-surfaces";

/** The behaviour system's place tags. */
export const ATTACH_TAGS = [
    "leaf",
    "branch",
    "bark",
    "flower",
    "rock_face",
    "rock_top",
    "tide_pool",
    "house_wall",
    "porch_light",
    "worm_hole",
    "burrow_entrance",
    "water_edge",
    "pond_surface",
    "grass",
    "leaf_litter",
    "cliff_ledge",
    "cave_mouth",
    "reeds",
    "shade",
    // (2026-11-11, from the graphics lane's new points: the drawn hollows in tree trunks; fence posts and roof edges.)
    "tree_hollow",
    "post",
    // (Graphics batch 6: the top of a fallen log, where a small animal basks, perches or runs along.)
    "log_top",
    // (Behaviour recipes: the hanging points under thick limbs, where bats and sloths hang.)
    "canopy_hang"
] as const;
export type AttachTag = (typeof ATTACH_TAGS)[number];

export type AttachPoint = {
    id: string;
    tag: AttachTag;
    x: number;
    y: number;
    z: number;
    /** The surface normal (unit): up on the ground, out of a wall, down under the eaves. */
    nx: number;
    ny: number;
    nz: number;
    /** Heading round the normal (radians). */
    yaw: number;
    /** The body lengths (m) it suits. */
    size: [number, number];
    zone: ArkZone;
    /** Under a limb (`canopy_hang`): the clear drop below it (m), and the limb's radius there. */
    clearBelow?: number;
    radius?: number;
    /**
     * Part C (v2): inside a tree's crown (`grounding/perch.ts` perchHidden): a body no larger than its size, which is
     * already the crown's small one (the grounding audit's rule), never the half again a place otherwise allows.
     */
    hidden?: boolean;
};

export interface ArkWorldSampler {
    /** Changes whenever the terrain or scenery does: anything built from the sampler is rebuilt. */
    readonly version: string;
    /**
     * The attach points' counts by tag as they stand in `version` (taken before v3's column filter drops the places under
     * a butte's cliff): handed to the page with the places worker's points so the page's sampler gets the worker's very
     * version (ARK-SLOW 12-20). Absent on other islands' samplers.
     */
    readonly attachCounts?: string;
    /** Part C: half the island's square (m) the walk grid covers; absent: the wild island's terrain (`TERRAIN_HALF`). */
    readonly half?: number;
    /** Part C: the middle of that square in the world frame (another island across the strait); absent: (0, 0). */
    readonly centre?: {x: number; z: number};
    /**
     * Part C (v2, the bigger wild island): metres of water over a point, the sea's and the fresh water's (its lake and
     * river stand above the sea at their own level). Absent: the sea's alone, below the height 0 (today's island and the
     * town: their fresh water is at 0 too).
     */
    waterDepth?(x: number, z: number): number;
    /**
     * Part C (v2): the water's surface over a point (m): its lake's and river's own level where they stand, else the sea's
     * 0. Absent: 0 everywhere (today's island and the town: all their water's surface is at 0), so the schedule's water
     * is what it was.
     */
    waterSurface?(x: number, z: number): number;
    /** `waterSurface` blended across its lattice where all round is water (a river's slope; the steered swimmer's). */
    waterSurfaceSmooth?(x: number, z: number): number;
    /**
     * Part C (v2): what a flight keeps above (m): the ground, or a drawn rock's top where one stands (the bigger island's
     * mountain is rock-strewn). Absent: the ground alone, as before.
     */
    flightFloor?(x: number, z: number): number;
    /**
     * ZOO-FIX: a raised walkway's top over a point (m: the dome's boardwalk deck, `islands/town/dome-boardwalk.ts`), or
     * null off one. A steered walker walks it (`ark-practice/room.ts`): its deck's colliders (ids `…boardwalk:deck-…`) are
     * its floor there, not a wall.
     */
    walkTop?(x: number, z: number): number | null;
    /**
     * The woods (both wild islands; MA1 follow-up, decision 287): the highest drawn crown's top over a point (m), and the
     * lowest leaves of the crowns over it (their lowest slice, `tree-spacing.ts` treeBody), on a 2 m grid; -Infinity and
     * Infinity where no crown reaches. A flight at its cruise over a wood keeps above them (`behaviour-schedule.ts`).
     * Absent: no woods counted, as before.
     */
    canopyTop?(x: number, z: number): number;
    canopyBase?(x: number, z: number): number;
    /**
     * Part C (the town): on a road's carriageway there, where the cars drive and park (lane MA3). A bird that walks or
     * swims first ends no walk or swim on one (under a bridge too) and walks across none (`behaviour-schedule.ts`
     * walkable). Absent: no roads (the wild islands).
     */
    roadway?(x: number, z: number): boolean;
    /**
     * WORLD-TOWN (the town): its buildings' roofs alone (no rocks), where a flight up to a high roof from the foot of
     * its wall goes out from the wall first (`behaviour-schedule.ts` stepOut). Absent: the wild islands' flights as before.
     */
    roofTop?(x: number, z: number): number;
    heightAt(x: number, z: number): number;
    /**
     * ARK-CANOPY (the town): a tree host's drawn trunk (`town:tree:<i>`): its asset's bark fitted, leaning and tapering,
     * where the town draws it. Absent, or null: the schedule's stand-in behind its bark place.
     */
    treeTrunk?(host: string): import("@/ark-scene/tree-climb").Trunk | null;
    /** Under water there (the sea, the lake, the river, a pond). */
    isWater(x: number, z: number): boolean;
    /** The ground's steepness there (rise over run). */
    slope(x: number, z: number): number;
    zoneAt(x: number, z: number): ArkZone;
    /** Every place with this tag (optionally within r metres of a point). */
    attachPoints(tag: AttachTag, near?: {x: number; z: number; r: number}): readonly AttachPoint[];
    /** A solid obstacle there (a trunk, a rock, a wall) for something of this clearance. */
    blocked(x: number, z: number, clearance: number): boolean;
    /** The world's solid things as drawn, for exact checks (`collide/colliders.ts`; the same plots as `blocked`). */
    readonly colliders?: ColliderSet;
}

/** The scenery's tags as the behaviour system uses them (the hanging points under limbs: hangers only, `recipeRoostTags`). */
const FROM_SCENERY: Partial<Record<SceneryTag, AttachTag>> = {
    leaf: "leaf",
    branch: "branch",
    canopy_perch: "branch",
    bark: "bark",
    canopy_climb: "bark",
    flower_head: "flower",
    rock_face: "rock_face",
    tide_pool: "tide_pool",
    house_wall: "house_wall",
    house_eave: "house_wall",
    porch_light: "porch_light",
    lamp: "porch_light",
    leaf_litter: "leaf_litter",
    worm_hole: "worm_hole",
    burrow: "burrow_entrance",
    pond_surface: "pond_surface",
    // (2026-11-11.) Shelves on cliffs and rocks are ledges; a thick limb is a branch (its size range says who it bears);
    // fence posts and roof edges are posts to perch on; the hanging points under limbs are where bats and sloths hang.
    ledge: "cliff_ledge",
    limb: "branch",
    tree_hollow: "tree_hollow",
    fence_post: "post",
    roof_edge: "post",
    canopy_hang: "canopy_hang",
    // (Graphics batch 6: the tops of the fallen logs, on the drawn bark.)
    log: "log_top"
};

/**
 * How far past a drawn rock's box (the map lane's `map/rocks.ts` drawnRocks, the shape its `inRock` tests, so the
 * walk and the map's placing agree on what is rock) a walker keeps: the walk grid tests its 2 m cells' centres, so
 * with 0.2 m of clearance a cell whose centre is outside the box widened by this much (1.45 m, over half a cell's
 * diagonal however the rock is turned) holds no point of the rock.
 */
export const ROCK_MARGIN = 1.25;
/** A drawn butte's, hoodoo's or stack's face this far over the ground (m) or more keeps walkers off (`columnAt`). */
export const COLUMN_STEP = 0.5;
/** A drawn column's top this far over the ground or less (m) is walked over (`columnRide`); a taller face is kept clear. */
export const COLUMN_RIDE = 1.5;
/** The ground at a point, or the top of a drawn column's rock there when that stands COLUMN_RIDE or less over it. */
function columnRide(columns: RockSurfaces, x: number, z: number, ground: number): number {
    let top = ground;
    columns.spans(x, z, (_id, lo, hi) => {
        if (lo <= ground + 0.05 && hi > top && hi <= ground + COLUMN_RIDE) top = hi;
    }, ground);
    return top;
}
/** The v3 desert's columns and their talus as drawn (`columnAt`), built once. */
let columnCache: RockSurfaces | null = null;
function columnSurfaces(): RockSurfaces {
    if (columnCache) return columnCache;
    const places = drawnColumnPlaces();
    const shapes = new Map<string, RockShape>();
    for (const p of places) {
        if (shapes.has(p.shape)) continue;
        const shape = drawnRockShape(p.shape);
        if (shape) shapes.set(p.shape, shape);
    }
    return (columnCache = new RockSurfaces(shapes, places));
}
onArkWorld(() => {
    columnCache = null;
});

/** The trees' attach points measure how open each is (`sampler.ts`'s and the grounding audit's own test). */
const OPEN_MEASURED = ((treeAttachFile as unknown as {generator?: number}).generator ?? 0) >= 7;

/** v2: a cave mouth stands this far out from its rock's drawn box (m): a roosting bat's body clear of the rock. */
const CAVE_MOUTH_OUT = 0.6;

/** How far the garden pond's ring of stones reaches past its water (m: `micro-scene.ts` stones at radius + 0.05, up to 0.3 across). */
export const POND_STONES = 0.3;

/** Is (x, z) within `widen` of a drawn rock's box (the test `inRock` makes, in the rock's own frame)? */
function nearDrawnRock(rock: DrawnRock, x: number, z: number, widen: number): boolean {
    const dx = x - rock.x;
    const dz = z - rock.z;
    const lx = dx * rock.cos - dz * rock.sin;
    const lz = dx * rock.sin + dz * rock.cos;
    return lx >= rock.hx0 - widen && lx <= rock.hx1 + widen && lz >= rock.hz0 - widen && lz <= rock.hz1 + widen;
}

class GridIndex {
    // (Numeric cell keys: the string keys were a large part of a cold schedule's cost. Same cells, same order.)
    private readonly cells = new Map<number, AttachPoint[]>();
    constructor(private readonly cell: number) {}
    private static key(i: number, j: number): number {
        return (i + 32768) * 65536 + (j + 32768);
    }
    add(point: AttachPoint) {
        const key = GridIndex.key(Math.floor(point.x / this.cell), Math.floor(point.z / this.cell));
        const list = this.cells.get(key);
        if (list) list.push(point);
        else this.cells.set(key, [point]);
    }
    near(x: number, z: number, r: number): AttachPoint[] {
        const out: AttachPoint[] = [];
        const span = Math.ceil(r / this.cell);
        const cx = Math.floor(x / this.cell);
        const cz = Math.floor(z / this.cell);
        for (let dx = -span; dx <= span; dx++) {
            for (let dz = -span; dz <= span; dz++) {
                const list = this.cells.get(GridIndex.key(cx + dx, cz + dz));
                if (!list) continue;
                for (const p of list) if (Math.hypot(p.x - x, p.z - z) <= r) out.push(p);
            }
        }
        return out;
    }
}

const TREE_KINDS = new Set<DecorItem["kind"]>(["broadleaf", "rainforest", "conifer", "acacia", "palm", "orchard", "canopy"]);
const UP = {nx: 0, ny: 1, nz: 0};

/**
 * The ground's height on a 0.5 m lattice, each corner worked out the first time it is needed (`world.ts`
 * `heightAt`), and read between corners bilinearly: animals are posed every frame, and the analytic ground costs
 * tens of microseconds a point. Within a centimetre or two of the analytic ground on the island's slopes (finer
 * than the drawn terrain mesh).
 */
class HeightLattice {
    static readonly STEP = 0.5;
    private readonly n = latticeSize();
    // Doubles: a value read back must be the value first worked out (float32 would round only after the first read).
    private readonly cache = new Float64Array(this.n * this.n).fill(Number.NaN);
    private readonly corner = (i: number, j: number): number => {
        const k = j * this.n + i;
        let h = this.cache[k];
        if (Number.isNaN(h)) h = this.cache[k] = latticeCorner(i, j);
        return h;
    };
    readonly at = (x: number, z: number): number => latticeRead(x, z, this.n, this.corner);
}
const latticeSize = () => Math.ceil((TERRAIN_HALF * 2) / HeightLattice.STEP) + 2;
/** A lattice corner's ground height (`world.ts` heightAt). */
const latticeCorner = (i: number, j: number) => groundHeight(-TERRAIN_HALF + i * HeightLattice.STEP, -TERRAIN_HALF + j * HeightLattice.STEP);
/** The lattice's read: between the corners `corner` gives, bilinearly; off the lattice, the ground itself. */
function latticeRead(x: number, z: number, n: number, corner: (i: number, j: number) => number): number {
    const fx = (x + TERRAIN_HALF) / HeightLattice.STEP;
    const fz = (z + TERRAIN_HALF) / HeightLattice.STEP;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return groundHeight(x, z);
    const u = fx - i;
    const v = fz - j;
    // (PERF 12-04: on a corner the blend is the corner itself, to the bit, so its neighbours are not worked out for
    // it: the walk grid's cell middles all fall on corners. A ±0 corner takes the blend, whose sum may turn -0 to 0.)
    if (u === 0 && v === 0) {
        const at = corner(i, j);
        if (at !== 0) return at;
    }
    const a = corner(i, j);
    const b = corner(i + 1, j);
    const c = corner(i, j + 1);
    const d = corner(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * PERF 12-04: the wild island's ground as the walk grid reads it from the scene's sampler (its `heightAt`, the lattice's
 * read, here without the lattice's store; its `waterDepth` and square on v2), for the walk grid's heights worked out in
 * a worker (`nav-ground.ts`). Null on v1 (its sampler has no square of its own).
 */
export function wildNavGround(): {half: number; centre: {x: number; z: number}; heightAt: (x: number, z: number) => number; waterDepth: (x: number, z: number) => number} | null {
    if (!arkWildWorld()) return null;
    const n = latticeSize();
    return {half: TERRAIN_HALF, centre: {x: 0, z: 0}, heightAt: (x, z) => latticeRead(x, z, n, latticeCorner), waterDepth: wildWaterDepth};
}

/**
 * The trees' crowns as drawn (`tree-spacing.ts` treeBody: the measured lod0 crown, its middle, its reach, its lowest
 * leaves and its top) on a 2 m grid over the island's square: in each cell the highest top and the lowest leaves of
 * the crowns whose reach covers its middle. Two float32 planes, made only once a tree is added: about 0.56 MB on the
 * bigger island (528 m square), 0.14 MB on today's.
 */
class CanopyGrid {
    private static readonly STEP = 2;
    private readonly n = Math.ceil((TERRAIN_HALF * 2) / CanopyGrid.STEP);
    private top: Float32Array | null = null;
    private base: Float32Array | null = null;
    add(tree: TreeBody) {
        const n = this.n;
        if (!this.top || !this.base) {
            this.top = new Float32Array(n * n).fill(-Infinity);
            this.base = new Float32Array(n * n).fill(Infinity);
        }
        const step = CanopyGrid.STEP;
        const low = tree.bands.length ? Math.min(...tree.bands.map((band) => band[0])) : tree.y;
        const i0 = Math.max(Math.floor((tree.cx - tree.reach + TERRAIN_HALF) / step), 0);
        const i1 = Math.min(Math.floor((tree.cx + tree.reach + TERRAIN_HALF) / step), n - 1);
        const j0 = Math.max(Math.floor((tree.cz - tree.reach + TERRAIN_HALF) / step), 0);
        const j1 = Math.min(Math.floor((tree.cz + tree.reach + TERRAIN_HALF) / step), n - 1);
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const x = -TERRAIN_HALF + (i + 0.5) * step;
                const z = -TERRAIN_HALF + (j + 0.5) * step;
                if (Math.hypot(x - tree.cx, z - tree.cz) > tree.reach) continue;
                const k = j * n + i;
                if (tree.top > this.top[k]) this.top[k] = tree.top;
                if (low < this.base[k]) this.base[k] = low;
            }
        }
    }
    private cell(x: number, z: number): number {
        const i = Math.floor((x + TERRAIN_HALF) / CanopyGrid.STEP);
        const j = Math.floor((z + TERRAIN_HALF) / CanopyGrid.STEP);
        return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
    }
    readonly topAt = (x: number, z: number): number => {
        const k = this.top ? this.cell(x, z) : -1;
        return k < 0 ? -Infinity : this.top![k];
    };
    readonly baseAt = (x: number, z: number): number => {
        const k = this.base ? this.cell(x, z) : -1;
        return k < 0 ? Infinity : this.base![k];
    };
}

/** The sampler over the graphics lane's scenery interface, built now. */
export function sceneSampler(): ArkWorldSampler {
    const job = sceneSamplerTasks();
    return new SlicedBuild(job.tasks, job.finish).run();
}

/**
 * The sampler as tasks (`behaviour-build.ts`): the same work in the same order as building it all at once (so the
 * same points, ids and version), cut small so it can be built between frames. The graphics lane's
 * `allAttachPoints` is one task (it is theirs, and shared with the props); everything derived here is cut fine.
 */
export function sceneSamplerTasks(primed: ScheduleSamplerPoints | null = null): {tasks: BuildTask[]; finish: () => ArkWorldSampler} {
    const points = new Map<AttachTag, AttachPoint[]>();
    const indexes = new Map<AttachTag, GridIndex>();
    // PERF 12-05: the places worker's points for this world (`scheduleSamplerPoints`), in their order: the tasks below
    // that only make points (and their ground's lookups, ~3.9 s of the mid phone's main thread) are left out; the
    // obstacles, the canopy, the rocks and the colliders are built here as before.
    const skip = primed !== null;
    if (primed) {
        for (const [tag, list] of primed.points) {
            points.set(tag, list);
            const index = new GridIndex(8);
            for (const point of list) index.add(point);
            indexes.set(tag, index);
        }
    }
    const add = (point: Omit<AttachPoint, "id"> & {id?: string}) => {
        if (skip) return;
        const list = points.get(point.tag) ?? [];
        const full = {...point, id: point.id ?? `${point.tag}:${list.length}`} as AttachPoint;
        list.push(full);
        points.set(point.tag, list);
        let index = indexes.get(point.tag);
        if (!index) indexes.set(point.tag, (index = new GridIndex(8)));
        index.add(full);
    };
    const surface = (x: number, z: number) => surfaceAt(x, z);
    const lattice = new HeightLattice();
    // Part C (P4): the bigger wild island (v2), whose lake and river stand above the sea at their own level.
    const v2 = arkWildWorld();
    const waterOver = (x: number, z: number, s: {waterDepth: number}) => (v2 ? wildWaterDepth(x, z) : s.waterDepth);
    const tasks: BuildTask[] = [];

    // The scenery's own points (trees, flowers, rocks, the house, lamps, ponds, the ground's holes and litter).
    let scenery: SceneryPoint[] = [];
    tasks.push(once(() => {
        scenery = allAttachPoints();
    }));
    tasks.push(chunked(() => (skip ? 0 : scenery.length), 400, (i) => {
        const p = scenery[i];
        const tag = FROM_SCENERY[p.tag];
        if (!tag) return;
        add({id: p.id, tag, x: p.position.x, y: p.position.y, z: p.position.z, nx: p.normal.x, ny: p.normal.y, nz: p.normal.z, yaw: p.yaw, size: p.size, zone: (p.zone ?? surface(p.position.x, p.position.z).zone) as ArkZone, ...(tag === "canopy_hang" ? {clearBelow: p.clearBelow, radius: p.radius} : {}), ...(v2 && perchHidden(p.tag, p.open, OPEN_MEASURED) ? {hidden: true} : {})});
    }));

    // From the scenery's items: rock tops (basking, perching), shade under trees and shrubs, reeds, cave mouths; and the obstacles.
    const obstacles: Array<[number, number, number]> = [];
    const canopy = new CanopyGrid();
    let items: DecorItem[] = [];
    let rocks: DrawnRock[] = [];
    const rockOf = new Map<string, DrawnRock>();
    tasks.push(once(() => {
        // (WORLD-LAYOUT stage 5, v3: and the jungle band's own tall trees: their shade, trunks and crowns.)
        items = [...worldDecor(), ...forestFill(), ...(arkWildWorld() && wildV3() ? jungleTrees() : [])];
        rocks = drawnRocks();
        for (const rock of rocks) rockOf.set(`${rock.x},${rock.z}`, rock);
        // The mountain's crags and boulders (scenery lane, rock-layout.ts): their tops too, to bask and perch on.
        if (!skip) for (const rock of rocks) {
            if (!rock.source || rock.source === "decor") continue;
            add({tag: "rock_top", x: rock.x, y: rock.y1, z: rock.z, ...UP, yaw: 0, size: [0.02, Math.min(rock.hx1 - rock.hx0, rock.hz1 - rock.hz0) * 0.7], zone: surface(rock.x, rock.z).zone});
        }
    }));
    tasks.push(chunked(() => items.length, 60, (i) => {
        const item = items[i];
        if (TREE_KINDS.has(item.kind)) {
            const sx = item.x + 1.4 * item.scale;
            const sz = item.z + 1.1 * item.scale;
            if (!skip) {
                const s = surface(sx, sz);
                if (s.waterDepth <= 0 && i % 2 === 0) add({tag: "shade", x: sx, y: s.height, z: sz, ...UP, yaw: item.rotation, size: [0.05, 4], zone: s.zone});
            }
            obstacles.push([item.x, item.z, 0.35 * item.scale]);
            // (Its crown as drawn, for the flights over the woods: `canopyTop`.)
            const body = treeBody(item);
            if (body) canopy.add(body);
        } else if (item.kind === "rock") {
            if (skip) return;
            const s = surface(item.x, item.z);
            // The rock as drawn (the map lane's drawnRocks: graphics batch 5's asset rock, turned and scaled as the
            // renderer places it): its top is where a small animal basks or perches; its box keeps walkers out (blocked).
            const solid = rockOf.get(`${item.x},${item.z}`);
            add({tag: "rock_top", x: item.x, y: solid ? solid.y1 : item.y + 0.18 * item.scale + 0.53 * item.scale * 0.95, z: item.z, ...UP, yaw: item.rotation, size: [0.02, 1.4 * item.scale], zone: s.zone});
            if (item.scale > 1.3 && (s.zone === "mountains" || s.surface === "rock")) {
                if (v2 && solid) {
                    // (v2: the asset rock as drawn reaches further than today's rock of that scale: the mouth just outside
                    // its box on that bearing, and none where another rock stands there.)
                    const dx = Math.sin(item.rotation);
                    const dz = Math.cos(item.rotation);
                    const lx = dx * solid.cos - dz * solid.sin;
                    const lz = dx * solid.sin + dz * solid.cos;
                    const tx = lx > 1e-6 ? solid.hx1 / lx : lx < -1e-6 ? solid.hx0 / lx : Infinity;
                    const tz = lz > 1e-6 ? solid.hz1 / lz : lz < -1e-6 ? solid.hz0 / lz : Infinity;
                    const t = Math.min(tx, tz) + CAVE_MOUTH_OUT;
                    const mx = solid.x + dx * t;
                    const mz = solid.z + dz * t;
                    if (!inRock(mx, mz, 0.3)) add({tag: "cave_mouth", x: mx, y: surface(mx, mz).height, z: mz, nx: dx, ny: 0, nz: dz, yaw: item.rotation, size: [0.05, 2.5], zone: s.zone});
                } else add({tag: "cave_mouth", x: item.x + Math.sin(item.rotation) * item.scale, y: s.height, z: item.z + Math.cos(item.rotation) * item.scale, nx: Math.sin(item.rotation), ny: 0, nz: Math.cos(item.rotation), yaw: item.rotation, size: [0.05, 2.5], zone: s.zone});
            }
        } else if (item.kind === "reed") {
            if (!skip) add({tag: "reeds", x: item.x, y: item.y, z: item.z, ...UP, yaw: item.rotation, size: [0.02, 1.2], zone: surface(item.x, item.z).zone});
        } else if (item.kind === "shrub" || item.kind === "cactus") {
            if (i % 2 === 0 && !skip) {
                const s = surface(item.x + 0.7, item.z + 0.4);
                if (s.waterDepth <= 0) add({tag: "shade", x: item.x + 0.7, y: s.height, z: item.z + 0.4, ...UP, yaw: item.rotation, size: [0.02, 0.9], zone: s.zone});
            }
            obstacles.push([item.x, item.z, 0.5 * item.scale]);
        } else if (item.kind === "barn") obstacles.push([item.x, item.z, 5.5]);
    }));
    tasks.push(once(() => {
        // (Islands mode, `no-hamlet.ts`: no cottage.)
        if (!noHamlet()) obstacles.push([COTTAGE.x, COTTAGE.z, Math.max(COTTAGE.width, COTTAGE.depth) / 2]);
    }));
    // The fallen logs (graphics batch 6, `floor-assets.ts` floorObstacles: circles along each log): walkers go round them.
    // A small animal (up to 0.8 m) may climb onto one: its top is the scenery's `log` points on the drawn bark (log_top).
    let logs: Array<{x: number; z: number; radius: number}> = [];
    tasks.push(once(() => {
        logs = floorObstacles();
    }));
    tasks.push(chunked(() => logs.length, 60, (k) => {
        const log = logs[k];
        // (0.9 m more than the log, as for a fence: the walk grid's 2 m cells, whose centres are tested, never step through it.)
        obstacles.push([log.x, log.z, log.radius + 0.9]);
    }));
    // The hamlet's plots (`setBehaviourHomePlots`, the map lane's homePlots): their houses, barns and coops, and the
    // props' picket and paddock fences, so a wild walker's path goes round them. Doors are outside the walls and the
    // fences' gates are gaps, so a resident's door beat (the map's, off the schedule) passes.
    const plots = behaviourPlots;
    const solids: PlotSolid[] = [];
    const fences: FenceRun[] = [];
    tasks.push(chunked(() => (plots ? plots.length : 0), 1, (k) => {
        const plot = plots![k];
        const frame = plotFrame(plot);
        if (plot.kind === "house") {
            solids.push({frame, x0: -COTTAGE.width / 2, x1: COTTAGE.width / 2, z0: -COTTAGE.depth / 2, z1: COTTAGE.depth / 2});
            for (const [ax, az, bx, bz] of picketRuns()) fences.push({a: frame.toWorld(ax, az), b: frame.toWorld(bx, bz)});
        } else {
            if (plot.barn) solids.push({frame, x0: -3.2, x1: 3.2, z0: -2.2, z1: 2.2});
            const coop = coopSpot(plot);
            const c = Math.cos(coop.turn);
            const sn = Math.sin(coop.turn);
            // The coop (about 1.6 by 1.2 m), turned in the plot's frame: its corners' box.
            const corners = [[-0.8, -0.6], [0.8, -0.6], [0.8, 0.6], [-0.8, 0.6]].map(([lx, lz]) => ({x: coop.x + lx * c + lz * sn, z: coop.z - lx * sn + lz * c}));
            solids.push({frame, x0: Math.min(...corners.map((p) => p.x)), x1: Math.max(...corners.map((p) => p.x)), z0: Math.min(...corners.map((p) => p.z)), z1: Math.max(...corners.map((p) => p.z))});
            for (const segment of paddockSegments(paddockRect(plot))) if (!segment.gate) fences.push({a: frame.toWorld(segment.a.x, segment.a.z), b: frame.toWorld(segment.b.x, segment.b.z)});
        }
    }));

    // Water edges: just dry ground at the lake, along the river, round the garden pond, walked out from the water.
    const edge = (x: number, z: number, outward: number, zone?: ArkZone, reach = 6) => {
        for (let d = 0; d < reach; d += 0.25) {
            const px = x + Math.cos(outward) * d;
            const pz = z + Math.sin(outward) * d;
            const s = surface(px, pz);
            if (waterOver(px, pz, s) <= 0 && s.height > 0.05) {
                add({tag: "water_edge", x: px, y: s.height, z: pz, ...UP, yaw: outward + Math.PI, size: [0.02, 6], zone: zone ?? s.zone});
                return;
            }
        }
    };
    // (v2: the lake is 28 m across its middle with a wandering shore, so its edge is walked out to from halfway in, at
    // as many bearings as keep the spots about 4 m apart.)
    const lakeBearings = v2 ? Math.round((Math.PI * 2 * LAKE.r) / 4) : 28;
    tasks.push(chunked(() => (skip ? 0 : lakeBearings), 7, (k) => {
        const a = (k / lakeBearings) * Math.PI * 2;
        if (v2) edge(LAKE.x + Math.cos(a) * LAKE.r * 0.5, LAKE.z + Math.sin(a) * LAKE.r * 0.5, a, "river_lake", LAKE.r * 1.2);
        else edge(LAKE.x + Math.cos(a) * (LAKE.r - 1), LAKE.z + Math.sin(a) * (LAKE.r - 1), a, "river_lake");
    }));
    // The river's banks (v2: the lower river and the upper, spring to lake; its wider reaches walked out to further).
    const reaches = v2 ? [RIVER, RIVER_UPPER] : [RIVER];
    for (const river of reaches) {
        tasks.push(chunked(() => (skip ? 0 : Math.max(river.length - 1, 0)), 2, (seg) => {
            const [ax, az] = river[seg];
            const [bx, bz] = river[seg + 1];
            const normal = Math.atan2(bx - ax, -(bz - az));
            for (let t = 0.2; t < 1; t += 0.3) {
                edge(ax + (bx - ax) * t, az + (bz - az) * t, normal, undefined, v2 ? 12 : 6);
                edge(ax + (bx - ax) * t, az + (bz - az) * t, normal + Math.PI, undefined, v2 ? 12 : 6);
            }
        }));
    }
    // (v2: the wetland's pools, fresh water standing over its low ground: just dry ground at their edges on a 3 m lattice
    // over the basin, facing the pool, so a heron drinks and a caiman climbs out where it is, not at the river.)
    if (v2) {
        const xs: number[] = [];
        for (let x = WETLAND.x - WETLAND.rx * 1.1; x <= WETLAND.x + WETLAND.rx * 1.1; x += 3) xs.push(x);
        tasks.push(chunked(() => (skip ? 0 : xs.length), 4, (c) => {
            const x = xs[c];
            for (let z = WETLAND.z - WETLAND.rz * 1.1; z <= WETLAND.z + WETLAND.rz * 1.1; z += 3) {
                if (wildWaterDepth(x, z) > 0) continue;
                for (let k = 0; k < 8; k++) {
                    const a = (k / 8) * Math.PI * 2;
                    const wx = x + Math.cos(a) * 2;
                    const wz = z + Math.sin(a) * 2;
                    if (wildWaterDepth(wx, wz) <= 0.05 || wildWaterSurface(wx, wz) <= 0) continue;
                    const s = surface(x, z);
                    if (s.height > 0.05) add({tag: "water_edge", x, y: s.height, z, ...UP, yaw: Math.atan2(Math.cos(a), Math.sin(a)), size: [0.02, 6], zone: s.zone});
                    break;
                }
            }
        }));
    }
    // The garden pond (drawn water over dry ground, so `surfaceAt` has no water there): where to drink is just outside
    // its ring of stones, facing the water (2026-11-11: a dog drank standing in it, from points 0.8 m inside).
    tasks.push(chunked(() => (skip || noHamlet() ? 0 : 6), 6, (k) => {
        const a = (k / 6) * Math.PI * 2;
        const r = GARDEN_POND.radius + POND_STONES + 0.25;
        const x = GARDEN_POND.x + Math.cos(a) * r;
        const z = GARDEN_POND.z + Math.sin(a) * r;
        add({tag: "water_edge", x, y: surface(x, z).height, z, ...UP, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), size: [0.02, 2.5], zone: "farm_garden"});
    }));
    // The sea's shore: just dry ground at the waterline all round the island (where seals, penguins and turtles go in and out).
    tasks.push(chunked(() => (skip ? 0 : 120), 12, (k) => {
        const theta = (k / 120) * Math.PI * 2;
        const r = shoreRadius(theta);
        const s0 = surface(Math.cos(theta) * (r + 1.5), Math.sin(theta) * (r + 1.5));
        if (s0.cliff > 0.45) return;
        edge(Math.cos(theta) * (r + 2), Math.sin(theta) * (r + 2), theta + Math.PI);
    }));

    // A lattice over the land: grazing grass where the ground is grass, ledges where the coast is a cliff (a column of it a task).
    const step = 6;
    const columns: number[] = [];
    for (let x = -TERRAIN_HALF; x <= TERRAIN_HALF; x += step) columns.push(x);
    tasks.push(chunked(() => (skip ? 0 : columns.length), 1, (c) => {
        const x = columns[c];
        for (let z = -TERRAIN_HALF; z <= TERRAIN_HALF; z += step) {
            const jitter = hashString(`${x},${z}`);
            const px = x + ((jitter % 97) / 97 - 0.5) * step;
            const pz = z + (((jitter >> 7) % 97) / 97 - 0.5) * step;
            const s = surface(px, pz);
            if (waterOver(px, pz, s) > 0 || s.height <= 0.05) continue;
            if (s.cliff > 0.45 && s.normal.y > 0.6) add({tag: "cliff_ledge", x: px, y: s.height, z: pz, ...UP, yaw: Math.atan2(-px, -pz), size: [0.1, 1.5], zone: s.zone});
            if ((s.weights.grass ?? 0) > 0.45 && s.normal.y > 0.85) add({tag: "grass", x: px, y: s.height, z: pz, ...UP, yaw: 0, size: [0.05, 6], zone: s.zone});
        }
    }));

    // (ARK-SMOOTH: the world's solid things first, a piece at a time: `finish` below built them all in its one task,
    // seconds of it at a phone's speed. It finds them built.)
    // (And the ground under each place, a few at a time: `finish` asks it of every one to take out those inside a rock.)
    let under: AttachPoint[] | null = null;
    tasks.push(chunked(() => (under ??= arkWorld() === "v3" ? Array.from(points.values()).flat() : []).length, 64, (k) => {
        lattice.at(under![k].x, under![k].z);
    }));
    let colliderBuild: ReturnType<typeof colliderSetSteps> | null = null;
    tasks.push(() => {
        colliderBuild ??= colliderSetSteps(plots);
        return colliderBuild.next().done === true;
    });
    const finish = (): ArkWorldSampler => {
        const obstacleIndex = new Map<string, Array<[number, number, number]>>();
        for (const o of obstacles) {
            const key = `${Math.floor(o[0] / 6)},${Math.floor(o[1] / 6)}`;
            const list = obstacleIndex.get(key) ?? [];
            list.push(o);
            obstacleIndex.set(key, list);
        }
        // The drawn rocks, each in every 6 m cell its box reaches.
        const rockIndex = new Map<string, DrawnRock[]>();
        for (const rock of rocks) {
            for (let i = Math.floor((rock.x - rock.reach) / 6); i <= Math.floor((rock.x + rock.reach) / 6); i++) {
                for (let j = Math.floor((rock.z - rock.reach) / 6); j <= Math.floor((rock.z + rock.reach) / 6); j++) {
                    const key = `${i},${j}`;
                    const list = rockIndex.get(key) ?? [];
                    list.push(rock);
                    rockIndex.set(key, list);
                }
            }
        }
        /** The top of a drawn rock over a point (the highest), or -Infinity. */
        const rockTopAt = (x: number, z: number) => {
            let top = -Infinity;
            for (const rock of rockIndex.get(`${Math.floor(x / 6)},${Math.floor(z / 6)}`) ?? []) if (rock.y1 > top && nearDrawnRock(rock, x, z, 0.3)) top = rock.y1;
            return top;
        };
        const rockAt = (x: number, z: number, clearance: number) => {
            const widen = clearance + ROCK_MARGIN;
            // (A point within `widen` of a box, in the rock's frame, is within widen·√2 of it on the world's axes.)
            const reach = widen * Math.SQRT2;
            for (let i = Math.floor((x - reach) / 6); i <= Math.floor((x + reach) / 6); i++) {
                for (let j = Math.floor((z - reach) / 6); j <= Math.floor((z + reach) / 6); j++) {
                    for (const rock of rockIndex.get(`${i},${j}`) ?? []) if (nearDrawnRock(rock, x, z, widen)) return true;
                }
            }
            return false;
        };
        // (ARK-SLOW 12-20: primed, the worker's own counts. Its points come already through v3's column filter below, so
        // counting them here gave a smaller count than the worker's version holds: every v3 page then threw the worker's
        // points away and built the whole sampler again at once on the main thread, its walk grid's cells too.)
        const counts = primed?.counts ?? ATTACH_TAGS.map((tag) => points.get(tag)?.length ?? 0).join(".");
        // (The plots are in the version: a new plot rebuilds the walk grid.)
        const plotKey = plots ? `:${plots.map((p) => `${p.id}@${p.x.toFixed(2)},${p.z.toFixed(2)},${p.rotation.toFixed(3)}`).join(";")}` : "";
        // A building keeps walkers ROCK_MARGIN off its walls (a turned plot's corner is up to half a cell's diagonal from
        // the nearest cell's centre: with 0.8 m two corners of the grown hamlet's houses sat on walkable cells) and a fence
        // 0.9 m off its line, so the walk grid's 2 m cells (whose centres are tested) never cut a corner nor step between a
        // fence's posts; the gaps of gates stay what they are.
        const solidAt = (x: number, z: number, clearance: number) => {
            const margin = ROCK_MARGIN + clearance;
            for (const solid of solids) {
                const local = solid.frame.toLocal(x, z);
                if (local.x > solid.x0 - margin && local.x < solid.x1 + margin && local.z > solid.z0 - margin && local.z < solid.z1 + margin) return true;
            }
            for (const fence of fences) if (segmentDistance(x, z, fence.a, fence.b) < 0.9 + clearance) return true;
            return false;
        };
        // The world's solid things as drawn (`collide/colliders.ts`): exact checks for the walk grid's edges and paths.
        // What the walk grid's cells did not keep walkers off before (the farm's field fences, hay bales, lamp posts,
        // the plots' solid props: compost, water butts, the hay shelter, troughs, coops) is added to its cells here, with
        // the same margins as a fence (0.9 m off its line) and a building (ROCK_MARGIN off its sides).
        const colliders = colliderSetFor(plots);
        // (Islands mode, `no-hamlet.ts`: no garden pond to keep out of.)
        const pondStands = !noHamlet();
        const added = new ColliderSet(colliders.list.filter((c) => c.id.startsWith("field-fence") || c.id.startsWith("landform:") || c.kind === "hay" || c.id.startsWith("lamp") || (c.kind === "building" && !c.id.startsWith("house:") && !c.id.startsWith("barn:"))), "cells");
        // SURFACES (owner, 2026-12-05: "a flamingo goes through a rock before climbing onto it"): the v3 desert's buttes,
        // hoodoos and sea stacks and the blocks fallen round them, as drawn (`collide/rock-surfaces.ts` drawnColumnPlaces,
        // the walkers' and the server's own shapes). Their colliders are a circle each, and a butte's cliff stands up to
        // 3 m outside its circle (`landform:butte-a:18`: 15 m of rock over a bumblebee's resting place, a spotted hyena
        // stalking 1.3 m inside its foot). A cell is kept clear where, within its clearance and half the rocks' margin, a
        // drawn face stands more than COLUMN_STEP over the ground: a low apron is walked up (the seat stands it on it).
        const columns = arkWorld() === "v3" ? columnSurfaces() : null;
        // (And no place inside one: a flower, a patch of grass or shade under a butte's drawn cliff, more than a step
        // under the rock over it, is taken out; a place on a rock's top is over it and stays.)
        if (columns) {
            Array.from(points.entries()).forEach(([tag, list]) => {
                const kept = list.filter((point: AttachPoint) => {
                    let inside = false;
                    columns.spans(point.x, point.z, (_id, lo, hi) => (inside ||= lo < point.y + 0.05 && hi > point.y + COLUMN_STEP), lattice.at(point.x, point.z));
                    return !inside;
                });
                if (kept.length === list.length) return;
                points.set(tag, kept);
                const index = new GridIndex(8);
                for (const point of kept) index.add(point);
                indexes.set(tag, index);
            });
        }
        const columnAt = (x: number, z: number, clearance: number) => {
            if (!columns) return false;
            const r = clearance + ROCK_MARGIN * 0.5;
            for (let k = 0; k < 9; k++) {
                const a = (k * Math.PI) / 4;
                const px = k === 8 ? x : x + Math.cos(a) * r;
                const pz = k === 8 ? z : z + Math.sin(a) * r;
                const g = lattice.at(px, pz);
                let tall = false;
                columns.spans(px, pz, (_id, _lo, hi) => (tall ||= hi > g + COLUMN_STEP), g);
                if (tall) return true;
            }
            return false;
        };
        const addedAt = (x: number, z: number, clearance: number) => {
            for (const c of added.near(x, z, ROCK_MARGIN + clearance + 0.1)) {
                const margin = c.shape === "box" ? ROCK_MARGIN : 0.9 - (c.shape === "segment" ? c.r : 0);
                if (colliderDistance(c, x, z) < margin + clearance) return true;
            }
            return false;
        };
        return {
            colliders,
            attachCounts: counts,
            // (The drawn rocks are in it too: a new rock set rebuilds the walk grid; and the colliders, any change of them.)
            version: `${v2 ? "v2:" : ""}scene:${items.length}:${scenery.length}:${counts}:rocks${rocks.length}${plotKey}:${colliders.version}${columns ? `:columns${columns.places.length}` : ""}`,
            // Part C (P4): on v2 the walk grid covers the bigger island's own square (`behaviour-nav.ts` extentOf), and
            // knows its fresh water, which stands above the sea.
            ...(v2 ? {half: TERRAIN_HALF, centre: {x: 0, z: 0}, waterDepth: wildWaterDepth, waterSurface: wildWaterSurface, waterSurfaceSmooth: wildWaterSurfaceSmooth, flightFloor: (x: number, z: number) => Math.max(lattice.at(x, z), rockTopAt(x, z))} : {}),
            canopyTop: canopy.topAt,
            canopyBase: canopy.baseAt,
            // The ground's height (the same number `surfaceAt` gives), from a lattice of it filled as asked: it is asked every frame.
            // (SURFACES 12-05: on v3, a butte's, a hoodoo's or a stack's low apron, or a fallen block, COLUMN_RIDE or less
            // over the ground, is the ground there: a walker goes up over it, not through it (`columnRide`).)
            heightAt: columns ? (x: number, z: number) => columnRide(columns, x, z, lattice.at(x, z)) : lattice.at,
            isWater: v2 ? (x, z) => wildWaterDepth(x, z) > 0 : (x, z) => surface(x, z).waterDepth > 0,
            slope: (x, z) => {
                const n = surface(x, z).normal;
                return Math.sqrt(Math.max(1 - n.y * n.y, 0)) / Math.max(n.y, 0.05);
            },
            zoneAt: (x, z) => surface(x, z).zone,
            attachPoints: (tag, near) => (near ? indexes.get(tag)?.near(near.x, near.z, near.r) ?? [] : points.get(tag) ?? []),
            blocked: (x, z, clearance) => {
                const cx = Math.floor(x / 6);
                const cz = Math.floor(z / 6);
                for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [ox, oz, r] of obstacleIndex.get(`${cx + dx},${cz + dz}`) ?? []) if (Math.hypot(x - ox, z - oz) < r + clearance) return true;
                if (rockAt(x, z, clearance)) return true;
                // The garden pond and its stones, kept as clear as a rock (no walkable cell holds any of it): a land
                // animal drinks at its edge, never walks in.
                if (pondStands && Math.hypot(x - GARDEN_POND.x, z - GARDEN_POND.z) < GARDEN_POND.radius + POND_STONES + ROCK_MARGIN + clearance) return true;
                if (addedAt(x, z, clearance)) return true;
                if (columnAt(x, z, clearance)) return true;
                return solids.length || fences.length ? solidAt(x, z, clearance) : false;
            }
        };
    };
    return {tasks, finish};
}

/** A building's footprint in its plot's frame (local x0..x1, z0..z1); a fence run (world). */
type PlotSolid = {frame: ReturnType<typeof plotFrame>; x0: number; x1: number; z0: number; z1: number};
type FenceRun = {a: {x: number; z: number}; b: {x: number; z: number}};

function segmentDistance(x: number, z: number, a: {x: number; z: number}, b: {x: number; z: number}): number {
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const length = vx * vx + vz * vz;
    const t = length > 0 ? Math.min(Math.max(((x - a.x) * vx + (z - a.z) * vz) / length, 0), 1) : 0;
    return Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t));
}

/** The hamlet's plots the behaviour world keeps walkers out of (null: none beyond today's cottage and barn). */
let behaviourPlots: HomePlot[] | null = null;
/** The plots the behaviour world is built for now (`collide/` builds its colliders for the same ones). */
export function behaviourHomePlots(): HomePlot[] | null {
    return behaviourPlots;
}
let behaviourPlotsKey = "";

/**
 * Give the behaviour world the hamlet's plots (the map lane's `hamletPlotsFor`, set beside `setAttachHomePlots`).
 * Returns true when they changed: the shared sampler is dropped, and the scene builds its world again (sliced).
 */
export function setBehaviourHomePlots(plots: HomePlot[] | null): boolean {
    const key = plots ? plots.map((p) => `${p.id}@${p.x},${p.z},${p.rotation},${p.kind},${p.barn ? 1 : 0}`).join(";") : "";
    if (key === behaviourPlotsKey) return false;
    behaviourPlotsKey = key;
    behaviourPlots = plots ? plots.map((p) => ({...p})) : null;
    resetWorldSampler();
    return true;
}

let shared: ArkWorldSampler | null = null;
/**
 * Part C: another island's sampler (`islands/town/sampler.ts`), installed while that island is the one loaded (one at a
 * time): the schedule, the walk grid and everything that asks `worldSampler()` read it. Null: the wild island's.
 */
let installed: ArkWorldSampler | null = null;
export function installWorldSampler(sampler: ArkWorldSampler | null): void {
    if (installed === sampler) return;
    installed = sampler;
    resetWorldSampler();
}
/** The shared sampler being built a slice at a time (`worldSamplerBuild`); asked for before it is done, it is finished at once. */
let building: SlicedBuild<ArkWorldSampler> | null = null;
/** The sampler in use, built once from the scenery (and again whenever `resetWorldSampler` is called after a terrain change). */
export function worldSampler(): ArkWorldSampler {
    if (installed) return installed;
    if (!shared) shared = building ? building.run() : sceneSampler();
    return shared;
}
/** Built already (`worldSampler` would return at once). */
export function worldSamplerReady(): boolean {
    return installed !== null || shared !== null;
}
/** The shared sampler built a slice at a time (`SlicedBuild.step`); it becomes `worldSampler`'s once done. */
export function worldSamplerBuild(): SlicedBuild<ArkWorldSampler> {
    if (installed) {
        const island = installed;
        return new SlicedBuild<ArkWorldSampler>([], () => island);
    }
    if (shared) {
        const built = shared;
        return new SlicedBuild<ArkWorldSampler>([], () => built);
    }
    if (building) return building;
    // (PERF 12-05: the places worker's points, when they are this world's; taken once.)
    const given = primedPoints && primedPoints.key === scheduleSamplerKey() ? primedPoints : null;
    primedPoints = null;
    const job = sceneSamplerTasks(given);
    const build: SlicedBuild<ArkWorldSampler> = new SlicedBuild(job.tasks, () => {
        let made = job.finish();
        if (given && made.version !== given.version) {
            // (Never expected: the worker's sampler was another. Built here as before, all at once.)
            console.warn("[ark] the places worker's behaviour points were for another sampler; built here");
            made = sceneSampler();
        }
        shared = made;
        if (building === build) building = null;
        return made;
    });
    building = build;
    return build;
}
export function resetWorldSampler() {
    shared = null;
    building = null;
}

/**
 * PERF 12-05: the behaviour sampler's attach points as a second places worker works them out (`scheduleSamplerPoints`,
 * `prebuild.ts` askScheduleWorld, in its own thread on this very engine), so the page's sliced build makes none of them: about 3.9 s of the
 * mid phone's main thread before the first animal (the shade, the water's edges, the grass and ledge lattice, and their
 * ground's lookups). `key`: the world they are for; `version`: the sampler's they came from (checked when it is done).
 */
export type ScheduleSamplerPoints = {key: string; version: string; points: Array<[AttachTag, AttachPoint[]]>; counts?: string};

/** The world the behaviour sampler's points belong to: the world and its wild layout, islands mode, the hamlet's plots. */
export function scheduleSamplerKey(): string {
    return `${arkWorld()}|${arkWildWorld() && wildV3() ? "v3" : "-"}|${noHamlet() ? "islands" : "hamlet"}|${behaviourPlotsKey}`;
}

let primedPoints: ScheduleSamplerPoints | null = null;
let pointsPending = false;
/** The worker's points are on their way (`prebuild.ts` askScheduleWorld): the page's sliced builds wait for them, not build them. */
export function expectScheduleSamplerPoints(on: boolean): void {
    pointsPending = on;
}
/** Points are expected and nothing is built nor under way yet: a sliced build waits (`ScheduleWorldBuild`, the prewarm). */
export function scheduleSamplerPointsPending(): boolean {
    return pointsPending && !shared && !building && !installed;
}

/**
 * Give the next sliced build the worker's points: "primed", or why they are ignored ("none"; "world": another world's;
 * "started": the sampler is built or under way; "island": another island's sampler is in use).
 */
export function primeScheduleSamplerPoints(data: ScheduleSamplerPoints | null | undefined): "primed" | "none" | "world" | "started" | "island" {
    if (!data) return "none";
    if (data.key !== scheduleSamplerKey()) return "world";
    if (installed) return "island";
    if (shared || building) return "started";
    primedPoints = data;
    return "primed";
}

/** The behaviour sampler's points, by tag in the tags' order (the places worker's answer; built here when not yet). */
export function scheduleSamplerPoints(): ScheduleSamplerPoints {
    const sampler = worldSampler();
    const points: Array<[AttachTag, AttachPoint[]]> = [];
    for (const tag of ATTACH_TAGS) {
        const list = sampler.attachPoints(tag);
        if (list.length) points.push([tag, list.slice()]);
    }
    return {key: scheduleSamplerKey(), version: sampler.version, points, ...(sampler.attachCounts !== undefined ? {counts: sampler.attachCounts} : {})};
}

// Islands mode flips (`no-hamlet.ts`): the behaviour world is the other world's, its plots back to the default (the
// mount sets its own again: none in islands mode).
onHamletSwitch(() => {
    behaviourPlots = null;
    behaviourPlotsKey = "";
    resetWorldSampler();
});
// The world's switch (Part C, `world.ts` setArkWorld): the behaviour world is the other world's.
onArkWorld(() => {
    behaviourPlots = null;
    behaviourPlotsKey = "";
    resetWorldSampler();
});
