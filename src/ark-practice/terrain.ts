/**
 * Practice on the town island: the core's terrain (`src/ark-control/terrain.ts` `cellAt`, the one cell rule the server
 * uses) over the town's own sampler (`islands/town/sampler.ts`), in the world frame round the town's centre across the
 * strait. The core's `LazyTerrain` assumes an island centred on (0, 0); the town is not, and its water level is read in
 * world coordinates (`water-level.ts`), so this keeps world coordinates and only offsets the square. Pure; no DOM.
 *
 * Its pens are the core's (`islands.ts` islandSource: the zoo's plots, the farms' and the fields' land, the homes'
 * gardens), in the town's own frame round (0, 0): each point is read there. Without them every cell was pen 0, so a farm
 * animal found no farm land anywhere and was refused every step ("That's another pen", the owner 2026-12-01).
 */

/**
 * An island's pens in its own frame (a `CellSource`'s `penAt` and `pens`), and its zoo's pools as drawn (`pools.ts`: the
 * source's, the server's; lane SURFACES: practice's town had none, a penguin's pool was dry ground).
 */
export type IslandPens = {
    penAt(x: number, z: number): number;
    readonly pens: readonly PenInfo[];
    readonly pools?: PoolIndex | null;
    /**
     * The scene's colliders as the server's solids have them, in practice's frame (`islands.ts` townCollidersFor: each
     * raised pool's rim as drawn, the bridges' parapets, the breakwaters), and those as the core's solids: practice's
     * town reads the same solid things as live (it had none, so a swimmer went through a pool's rim).
     */
    readonly colliders?: ColliderSet | null;
    readonly solids?: SolidIndex | null;
    /** The town's roofs as drawn (`roofs.ts`), read in practice's frame: a flyer lands on them as on the server's. */
    readonly roofs?: RoofIndex | null;
    /** The zoo's rocks as drawn (`islands.ts` townRocks), in practice's frame: stood on and walked round as the server's. */
    readonly rocks?: RockSurfaces | null;
    /** The town's ground as drawn (`islands.ts` townGround), in the town's own frame: the server's, to the bit. */
    readonly ground?: GroundMesh | null;
};

import {treeIndexOf} from "@/ark-control/trees";
import type {PoolIndex} from "@/ark-control/pools";
import type {RoofIndex} from "@/ark-control/roofs";
import {ColliderSet, drawnTrunkOf} from "@/ark-scene/collide/colliders";
import {treeHostOf} from "@/ark-scene/tree-climb";
import {CELL_SIZE, cellAt, keyIndex, meshHeight, penOfKey, roofedTops, samplerSource, withPen, withRoof, type CellSource, type GroundMesh, type PenInfo, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import type {IslandId} from "@/ark-control/islands";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";
import {SolidIndex, solidsFromColliders, type ColliderLike} from "@/ark-control/solids";
import {drawnRockSurfaces} from "@/ark-scene/collide/rock-surfaces";
import type {RockSurfaces} from "@/ark-control/rock-surfaces";
import {freshWaterAt} from "@/ark-scene/water-level";
import {arkWorld} from "@/ark-scene/world";
import {drawnGroundMesh} from "@/ark-scene/grounding/drawn-ground";
import {WATER_KIND, type WaterKindCode} from "@/ark-control/terrain";

/** Practice's town as the server has it (its pens, its pools, its solids), for a sampler in practice's frame round `centre`. */
export async function practiceTownPens(sampler: ArkWorldSampler, open: readonly string[], centre: {x: number; z: number}): Promise<IslandPens> {
    const {islandSource, townCollidersFor, townRocks} = await import("@/ark-control/islands");
    const source = await islandSource("town", sampler, {open});
    const set = sampler.colliders as ColliderSet | undefined;
    const all = set ? await townCollidersFor(set.list, open, centre) : null;
    // (Lane SURFACES: the zoo's rocks as drawn, in practice's frame, and without the rock solids they stand for, as the
    // server's: `islands.ts` townRocks.)
    const rocks = all && source.rocks ? await townRocks(source.open ?? open, solidsFromColliders(all as unknown as ColliderLike[]), centre) : null;
    const list = all && rocks ? all.filter((c) => !rocks.replaced.has(c.id)) : all;
    const colliders = set && list ? new ColliderSet(list, `${set.version}:core`, [...set.gates]) : null;
    const solids = list ? solidsFromColliders(list as unknown as ColliderLike[]) : [];
    // (Lane SURFACES, the owner 2026-12-03: "a pigeon can't land on them": practice's town had no roofs, so a bird landed
    // at the plan's ridge over the whole footprint, in mid-air over a pitch; now the server's, as drawn.)
    const roofs = source.roofs ? source.roofs.centred(centre) : null;
    const index = solids.length ? new SolidIndex(solids) : null;
    roofedTops(index, roofs, rocks?.surfaces);
    return {penAt: source.penAt, pens: source.pens, pools: source.pools ?? null, colliders, solids: index, roofs, rocks: rocks?.surfaces ?? null, ground: source.ground ?? null};
}

/**
 * Practice on the wild island: the cells the live server's atlas has (`islands.ts` islandSource for "wild": the lake's
 * and the river's fresh water by `freshWaterAt`, no pens, and the island's solids from the scene's colliders, judged
 * exactly), built at once from the scene's own sampler. The bare sampler (`samplerSource`) had no solids, so practice's
 * cells were blocked by the walk grid's margins round every rock where the server's are not (the owner, 2026-12-02: a
 * stone centipede on open sand, "It can't go there").
 */
export function practiceWildSource(half: number, sampler: ArkWorldSampler): CellSource {
    const solids = solidsFromColliders((sampler.colliders?.list ?? []) as unknown as ColliderLike[]);
    const trees = treeIndexOf(sampler as never, half, treeHostOf, drawnTrunkOf(sampler, true));
    return {
        island: "wild",
        half,
        version: `practice|wild|${sampler.version}`,
        sampler,
        waterKind: (x, z): WaterKindCode => (freshWaterAt(x, z) >= 0.5 ? WATER_KIND.FRESH : WATER_KIND.SALT),
        penAt: () => 0,
        pens: [],
        solids,
        open: [],
        // (The drawn trees' places, as the server's source has them: lane SURFACES, `trees.ts`.)
        ...(trees ? {trees} : {}),
        // (The drawn ground and the drawn rocks, as the server's atlas has them on world v3: lane SURFACES, `terrain.ts`
        // GroundMesh, `rock-surfaces.ts`.)
        ...(arkWorld() === "v3" ? {ground: drawnGroundMesh(), rocks: drawnRockSurfaces()} : {})
    };
}

export class CentredTerrain implements Terrain {
    private readonly cells = new Map<number, TerrainCell>();
    readonly n: number;
    /** The core's cell rule reads a source (the sampler, the water's kind, the pens), not the bare sampler. */
    private readonly source: CellSource;

    private readonly byPen: Map<number, PenInfo>;
    private readonly byKey: Map<string, number>;
    /** The zoo's pools as drawn, read in this square's frame (the server's: `pools.ts`); null: none known. */
    readonly pools: PoolIndex | null;
    /** The island's solid things as the server's are (`practiceTownPens`); null: none known. */
    readonly solids: SolidIndex | null;
    /** The scene's colliders with them (practice's body checks); null: the sampler's own. */
    readonly colliders: ColliderSet | null;
    /** The town's roofs as drawn, read in this square's frame (the server's: `roofs.ts`); null: none known. */
    readonly roofs: RoofIndex | null;
    /** The zoo's rocks as drawn, in this square's frame (the server's: `rock-surfaces.ts`); null: none known. */
    readonly rocks: RockSurfaces | null;
    /** The town's ground as drawn, in the town's own frame (the server's: `terrain.ts` meshHeight); null: the cells'. */
    readonly ground: GroundMesh | null;

    constructor(readonly island: IslandId, readonly half: number, sampler: ArkWorldSampler, readonly centre: {x: number; z: number}, islandPens: IslandPens | null = null) {
        this.n = Math.round((half * 2) / CELL_SIZE);
        const bare = samplerSource(island, half, sampler);
        const pools = islandPens?.pools ? islandPens.pools.centred(centre) : null;
        this.pools = pools;
        this.solids = islandPens?.solids ?? null;
        this.colliders = islandPens?.colliders ?? null;
        this.roofs = islandPens?.roofs ?? null;
        this.rocks = islandPens?.rocks ?? null;
        this.ground = islandPens?.ground ?? null;
        const poolAt = pools
            ? (x: number, z: number) => {
                  const w = pools.at(x, z);
                  return w ? {surface: w.level, floor: w.bed} : null;
              }
            : undefined;
        this.source = islandPens ? {...bare, penAt: (x, z) => islandPens.penAt(x - centre.x, z - centre.z), pens: islandPens.pens, ...(poolAt ? {poolAt} : {})} : bare;
        this.byPen = new Map(this.source.pens.map((p) => [p.pen, p]));
        this.byKey = keyIndex(this.source.pens);
    }

    /** The pen a world point lies in (0: none): its polygon at the point itself, not its cell's middle. */
    penAt(x: number, z: number): number {
        return this.source.penAt(x, z);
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

    private ij(x: number, z: number): [number, number] {
        return [Math.floor((x - this.centre.x + this.half) / CELL_SIZE), Math.floor((z - this.centre.z + this.half) / CELL_SIZE)];
    }

    private middle(i: number, j: number): [number, number] {
        return [this.centre.x - this.half + (i + 0.5) * CELL_SIZE, this.centre.z - this.half + (j + 0.5) * CELL_SIZE];
    }

    cell(x: number, z: number): TerrainCell | null {
        const [i, j] = this.ij(x, z);
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) return null;
        const k = j * this.n + i;
        let c = this.cells.get(k);
        if (!c) {
            const [mx, mz] = this.middle(i, j);
            c = cellAt(this.source, mx, mz);
            // (Rounded as the core's atlas stores it.)
            c = {...c, depth: Math.round(c.depth * 100) / 100, slope: Math.min(255, Math.round(c.slope * 40)) / 40, climbTop: Math.min(255, Math.round(c.climbTop * 10)) / 10, height: Math.fround(c.height)};
            // (Its pen's fence, net or dome over it, read in the pens' own frame.)
            if (c.pen) c = withPen(c, this.byPen.get(c.pen), mx - this.centre.x, mz - this.centre.z);
            this.cells.set(k, c);
        }
        // (Under a town roof as drawn, at the point: the server's rule, `terrain.ts` withRoof.)
        return this.roofs ? withRoof(c, this.roofs, x, z) : c;
    }

    get drawnGround(): boolean {
        return Boolean(this.ground);
    }

    /** The drawn ground without its tops (no bridge deck): the server's `bedHeight`, a swimmer's under a deck. */
    bedHeight(x: number, z: number): number {
        const drawn = this.ground ? meshHeight(this.ground, x - this.centre.x, z - this.centre.z, false) : null;
        return drawn ?? this.cellsHeight(x, z);
    }

    /** The ground's height: the drawn ground's where it is known (as the server's), else bilinear between cell middles. */
    height(x: number, z: number): number {
        const drawn = this.ground ? meshHeight(this.ground, x - this.centre.x, z - this.centre.z) : null;
        return drawn ?? this.cellsHeight(x, z);
    }

    private cellsHeight(x: number, z: number): number {
        const fx = (x - this.centre.x + this.half) / CELL_SIZE - 0.5;
        const fz = (z - this.centre.z + this.half) / CELL_SIZE - 0.5;
        const i = Math.max(0, Math.min(this.n - 2, Math.floor(fx)));
        const j = Math.max(0, Math.min(this.n - 2, Math.floor(fz)));
        const u = Math.max(0, Math.min(1, fx - i));
        const v = Math.max(0, Math.min(1, fz - j));
        const h = (a: number, b: number) => {
            const [mx, mz] = this.middle(a, b);
            return this.cell(mx, mz)?.height ?? 0;
        };
        const a = h(i, j);
        const b = h(i + 1, j);
        const c = h(i, j + 1);
        const d = h(i + 1, j + 1);
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
}
