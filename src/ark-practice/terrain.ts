/**
 * Practice on the town island: the core's terrain (`src/ark-control/terrain.ts` `cellAt`, the one cell rule the server
 * uses) over the town's own sampler (`islands/town/sampler.ts`), in the world frame round the town's centre across the
 * strait. The core's `LazyTerrain` assumes an island centred on (0, 0); the town is not, and its water level is read in
 * world coordinates (`water-level.ts`), so this keeps world coordinates and only offsets the square. Pure; no DOM.
 */

import {CELL_SIZE, cellAt, samplerSource, type CellSource, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import type {IslandId} from "@/ark-control/islands";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

export class CentredTerrain implements Terrain {
    private readonly cells = new Map<number, TerrainCell>();
    readonly n: number;
    /** The core's cell rule reads a source (the sampler, the water's kind, the pens), not the bare sampler. */
    private readonly source: CellSource;

    constructor(readonly island: IslandId, readonly half: number, sampler: ArkWorldSampler, readonly centre: {x: number; z: number}) {
        this.n = Math.round((half * 2) / CELL_SIZE);
        this.source = samplerSource(island, half, sampler);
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
            this.cells.set(k, c);
        }
        return c;
    }

    /** The ground's height, bilinear between cell middles (as the core's terrains). */
    height(x: number, z: number): number {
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
