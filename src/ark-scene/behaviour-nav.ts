/**
 * Navigation for walkers and swimmers (visual only), generated from the world
 * sampler: a grid over the island, each cell walkable (dry, not too steep, no
 * trunk, rock or wall in it) or swimmable (deep enough). Built from
 * `ArkWorldSampler`, never hand-placed, so it is rebuilt whenever the terrain
 * changes (`version`). Paths are A* over the grid, bounded to an animal's
 * home area, smoothed to straight runs where the line is clear, and follow
 * the ground's height (and so its slopes).
 *
 * Collisions (motion pass L5): every path is exact against the world's solid things as drawn (`collide/colliders.ts`:
 * fences, buildings, trunks, rocks, logs), for the body that walks it. Its radius picks a class (`NAV_RADII`); a cell
 * is a node for that class only where its middle is that far from everything solid, a step between two cells only
 * where the whole straight step is, the way onto the grid from where it starts and off it to its goal only where that
 * straight run is, and the smoothing only joins points whose straight run is. So a path never passes through a fence,
 * a trunk, a rock or a wall, and a big animal never squeezes between two trunks it would not fit between. Which
 * stretch of ground a point is on (`region`) joins cells the same way, so a goal on its stretch is one its path reaches.
 */

import {onHamletSwitch} from "@/ark-scene/no-hamlet";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";
import {colliderDistance, type Collider, type ColliderSet} from "@/ark-scene/collide/colliders";
import {chunked, SlicedBuild, type BuildTask} from "@/ark-scene/behaviour-build";
import {navGroundKey, takeNavGround, type NavGroundAnswer} from "@/ark-scene/nav-ground";
import {onArkWorld, TERRAIN_HALF} from "@/ark-scene/world";

export type NavPoint = {x: number; z: number};

const CELL = 2;
/** The walk grid's cell (m), for its prebuilt answers (`runtime/world-data.ts`). */
export const NAV_CELL = CELL;

/**
 * The grid's extent (Part C, one world: decision 141): the sampler's own square (another island's, `ArkWorldSampler.half`
 * and `centre`), else the wild island's terrain about (0, 0). Cells across, and the square's first corner in the world.
 */
/** The walk grid's cells over a sampler's square: how many a side, and its corner (`runtime/world-data.ts` keeps them). */
export function extentOf(sampler: ArkWorldSampler): {size: number; x0: number; z0: number} {
    const half = sampler.half ?? TERRAIN_HALF;
    return {size: Math.ceil((half * 2) / CELL), x0: (sampler.centre?.x ?? 0) - half, z0: (sampler.centre?.z ?? 0) - half};
}
/** Steeper than this (rise over run) is a cliff to a walker. */
export const MAX_SLOPE = 0.9;
/** A mountain animal's (goats, ibex, snow leopards): steep ground is theirs. */
export const MOUNTAIN_SLOPE = 2.4;
/**
 * The slopes placement asks the walk grid at (`map/walk-mask.ts` holds each prebuilt): a walker's and a mountain
 * animal's, twice each (`map/place.ts`: no home on ground twice as steep as it walks, p5 crater) and any slope (dry and
 * clear). A slope the mask lacks builds the whole behaviour world inside placement (2.5 s in the places worker).
 */
export const WALK_MASK_SLOPES: readonly number[] = [MAX_SLOPE, MOUNTAIN_SLOPE, MAX_SLOPE * 2, MOUNTAIN_SLOPE * 2, Infinity];
/**
 * The body radii paths are worked out for (m): a body is planned as the smallest class at least its radius (the
 * widest as the widest). A path's default (callers that give none): the walk grid's old clearance.
 */
export const NAV_RADII = [0.2, 0.35, 0.55, 0.8, 1.2, 2] as const;
export const NAV_DEFAULT_RADIUS = 0.2;
/** The class index for a body radius. */
export function navClass(radius: number): number {
    for (let c = 0; c < NAV_RADII.length; c++) if (radius <= NAV_RADII[c] + 1e-6) return c;
    return NAV_RADII.length - 1;
}
/** The 8 neighbours' offsets (di, dj), in the order edges are cached. */
const STEPS: ReadonlyArray<readonly [number, number]> = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** A binary min-heap of (priority, cell). */
class Heap {
    private readonly keys: number[] = [];
    private readonly values: number[] = [];
    get size(): number {
        return this.keys.length;
    }
    push(key: number, value: number) {
        const keys = this.keys;
        const values = this.values;
        let i = keys.length;
        keys.push(key);
        values.push(value);
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (keys[parent] <= key) break;
            keys[i] = keys[parent];
            values[i] = values[parent];
            i = parent;
        }
        keys[i] = key;
        values[i] = value;
    }
    pop(): number {
        const keys = this.keys;
        const values = this.values;
        const top = values[0];
        const lastKey = keys.pop()!;
        const lastValue = values.pop()!;
        if (keys.length) {
            let i = 0;
            for (;;) {
                const l = i * 2 + 1;
                if (l >= keys.length) break;
                const r = l + 1;
                const c = r < keys.length && keys[r] < keys[l] ? r : l;
                if (keys[c] >= lastKey) break;
                keys[i] = keys[c];
                values[i] = values[c];
                i = c;
            }
            keys[i] = lastKey;
            values[i] = lastValue;
        }
        return top;
    }
}

/** The grid's cells: walkable (1 dry ground with nothing in the way), steepness (rise over run), water depth, ground height. */
export type NavCells = {version: string; size: number; walk: Uint8Array; steep: Float32Array; depth: Float32Array; height: Float32Array; /** Each cell middle's clearance from everything solid (collisions; with colliders). */ clear?: Float32Array};

/**
 * The grid's cells as tasks, a row at a time (`behaviour-build.ts`): heights and depths first, then each inner
 * cell's slope and whether it can be walked. The same numbers in the same order as the build all at once.
 */
export function navCellTasks(sampler: ArkWorldSampler, fromWorker = true): {tasks: BuildTask[]; cells: NavCells} {
    const {size, x0, z0} = extentOf(sampler);
    const cells: NavCells = {version: sampler.version, size: size, walk: new Uint8Array(size * size), steep: new Float32Array(size * size), depth: new Float32Array(size * size), height: new Float32Array(size * size)};
    const {walk, steep, depth, height} = cells;
    // (Part C, v2: the sampler's own water depth, whose lake and river stand above the sea; absent: the sea's, below 0.)
    const waterDepth = sampler.waterDepth?.bind(sampler) ?? null;
    // PERF 12-04: the rows the heights worker has answered for are copied from it, once a check of it passes
    // (`nav-ground.ts`); the rows before its answer are worked out here, as all of them were.
    const key = fromWorker && sampler.half !== undefined ? navGroundKey(sampler.half, sampler.centre) : null;
    let worked: NavGroundAnswer | null = null;
    const cellGround = (i: number, j: number): [number, number] => {
        const x = x0 + (i + 0.5) * CELL;
        const z = z0 + (j + 0.5) * CELL;
        const h = sampler.heightAt(x, z);
        return [Math.fround(h), Math.fround(waterDepth ? Math.max(waterDepth(x, z), 0) : h < 0 ? -h : 0)];
    };
    const heights = chunked(() => size, 1, (j) => {
        if (key && !worked) worked = takeNavGround(key, size, cellGround);
        if (worked) {
            height.set(worked.height.subarray(j * size, (j + 1) * size), j * size);
            depth.set(worked.depth.subarray(j * size, (j + 1) * size), j * size);
            return;
        }
        for (let i = 0; i < size; i++) {
            const x = x0 + (i + 0.5) * CELL;
            const z = z0 + (j + 0.5) * CELL;
            const h = sampler.heightAt(x, z);
            const k = j * size + i;
            height[k] = h;
            depth[k] = waterDepth ? Math.max(waterDepth(x, z), 0) : h < 0 ? -h : 0;
        }
    });
    const walkable = chunked(() => size - 2, 1, (row) => {
        const j = row + 1;
        for (let i = 1; i < size - 1; i++) {
            const k = j * size + i;
            const h = height[k];
            if (h <= 0.05 || (waterDepth && depth[k] > 0)) continue;
            const slope = Math.max(Math.abs(height[k + 1] - height[k - 1]), Math.abs(height[k + size] - height[k - size])) / (2 * CELL);
            steep[k] = slope;
            const x = x0 + (i + 0.5) * CELL;
            const z = z0 + (j + 0.5) * CELL;
            if (sampler.blocked(x, z, 0.2)) continue;
            walk[k] = 1;
        }
    });
    // (Collisions: each cell middle's clearance from everything solid, a row at a time too: a phone's mount never waits on it.)
    const solid = sampler.colliders;
    if (!solid) return {tasks: [heights, walkable], cells};
    const clear = (cells.clear = new Float32Array(size * size));
    const clearance = chunked(() => size, 2, (j) => {
        for (let i = 0; i < size; i++) clear[j * size + i] = solid.distance(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL, CLEAR_CAP);
    });
    return {tasks: [heights, walkable, clearance], cells};
}

export class NavGrid {
    readonly version: string;
    /** 1 dry ground with nothing in the way, 0 not. */
    private readonly walk: Uint8Array;
    /** The ground's steepness per cell (rise over run). */
    private readonly steep: Float32Array;
    /** Water depth (m, 0 on land). */
    private readonly depth: Float32Array;
    private readonly height: Float32Array;
    /** The world's solid things as drawn (`collide/colliders.ts`); none: the cells alone, as before. */
    private readonly solid: ColliderSet | null;
    /** Each cell middle's distance to the nearest solid thing (m, at most CLEAR_CAP), worked out when first asked. */
    private clr: Float32Array | null = null;
    /** Cells across, and the square's first corner in the world (the sampler's island: Part C; else the wild island's). */
    private readonly size: number;
    private readonly x0: number;
    private readonly z0: number;
    /** Per body class: each cell's 8 steps (`STEPS`), 0 not yet known, 1 clear, 2 through something solid. */
    private readonly steps = new Map<number, Uint8Array>();

    /** Built now from the sampler, or from cells already worked out (`navGridBuild`, a slice at a time). */
    constructor(private readonly sampler: ArkWorldSampler, built?: NavCells) {
        let cells = built ?? null;
        if (!cells) {
            const job = navCellTasks(sampler);
            new SlicedBuild(job.tasks, () => job.cells).run();
            cells = job.cells;
        }
        this.version = sampler.version;
        ({size: this.size, x0: this.x0, z0: this.z0} = extentOf(sampler));
        this.walk = cells.walk;
        this.steep = cells.steep;
        this.depth = cells.depth;
        this.height = cells.height;
        this.solid = sampler.colliders ?? null;
        this.clr = cells.clear ?? null;
    }

    /** The cells (read only: for the determinism tests and the scene stats). */
    get cells(): NavCells {
        return {version: this.version, size: this.size, walk: this.walk, steep: this.steep, depth: this.depth, height: this.height};
    }

    /** The world's solid things the paths keep clear of (null: none known). */
    get colliders(): ColliderSet | null {
        return this.solid;
    }

    private cellOf(x: number, z: number): [number, number] {
        return [Math.min(Math.max(Math.floor((x - this.x0) / CELL), 0), this.size - 1), Math.min(Math.max(Math.floor((z - this.z0) / CELL), 0), this.size - 1)];
    }

    private centre(i: number, j: number): NavPoint {
        return {x: this.x0 + (i + 0.5) * CELL, z: this.z0 + (j + 0.5) * CELL};
    }

    /** A cell middle's clearance (m, at most CLEAR_CAP). */
    private clearanceOf(k: number): number {
        if (!this.solid) return CLEAR_CAP;
        if (!this.clr) {
            const clr = new Float32Array(this.size * this.size);
            for (let j = 0; j < this.size; j++) {
                for (let i = 0; i < this.size; i++) {
                    const c = this.centre(i, j);
                    clr[j * this.size + i] = this.solid.distance(c.x, c.z, CLEAR_CAP);
                }
            }
            this.clr = clr;
        }
        return this.clr[k];
    }

    /** How far a point is from everything solid (m, at most CLEAR_CAP): a body this wide fits there. */
    clearanceAt(x: number, z: number): number {
        return this.solid ? this.solid.distance(x, z, CLEAR_CAP) : CLEAR_CAP;
    }

    /** A straight run from a to b for a body of this radius touches nothing solid (none known: always); `skip`: what it may go over. */
    runClear(a: NavPoint, b: NavPoint, radius: number, skip?: (c: Collider) => boolean): boolean {
        return !this.solid || this.solid.sweepAll(a.x, a.z, b.x, b.z, radius, 0.01, skip) >= 1;
    }

    /** Is the step from cell k by STEPS[d] clear of everything solid for this class? (Cached; both ways at once.) */
    private stepClear(k: number, d: number, cls: number): boolean {
        if (!this.solid) return true;
        let cache = this.steps.get(cls);
        if (!cache) this.steps.set(cls, (cache = new Uint8Array(this.size * this.size * 8)));
        const known = cache[k * 8 + d];
        if (known) return known === 1;
        const [di, dj] = STEPS[d];
        const i = k % this.size;
        const j = (k - i) / this.size;
        const nk = (j + dj) * this.size + (i + di);
        const r = NAV_RADII[cls];
        const half = (di && dj ? Math.SQRT2 : 1) * CELL * 0.5;
        // (Distance is 1-Lipschitz: every point of the step is within half its length of one end.)
        let ok = Math.min(this.clearanceOf(k), this.clearanceOf(nk)) - half >= r;
        // (PERF 12-05: what the other classes found decides it when it can, exactly: a clear sweep leaves every point of
        // the step at least its radius less 0.03 m from anything solid (its slack and its 0.02 m least stride, distance
        // being 1-Lipschitz), and the classes are 0.15 m apart or more. So a wider class's clear step is clear for this
        // one, and a narrower class's blocked step is blocked for it: the region floods of the five classes that
        // followed the first animal (~0.55 s each on the mid phone) shared none of their sweeps.)
        let known2 = 0;
        if (!ok) {
            for (let other = 0; other < NAV_RADII.length && !known2; other++) {
                if (other === cls) continue;
                const seen = this.steps.get(other)?.[k * 8 + d];
                if (seen === 1 && other > cls) known2 = 1;
                else if (seen === 2 && other < cls) known2 = 2;
            }
            ok = known2 === 1;
        }
        if (!ok && !known2) ok = this.solid.sweepAll(this.x0 + (i + 0.5) * CELL, this.z0 + (j + 0.5) * CELL, this.x0 + (i + di + 0.5) * CELL, this.z0 + (j + dj + 0.5) * CELL, r) >= 1;
        cache[k * 8 + d] = ok ? 1 : 2;
        cache[nk * 8 + ((d + 4) % 8)] = ok ? 1 : 2;
        return ok;
    }

    /**
     * With colliders: a cell a body of class `cls` stands in, by the ground alone (dry land, an inner cell, no steeper
     * than the slope) and its middle's exact clearance; the walk grid's margins round obstacles (`walk`, which placement
     * reads) are not needed for it, so a path threads a paddock's gate and keeps to its body's width off a trunk.
     */
    private fitsCell(k: number, maxSlope: number, r: number): boolean {
        const i = k % this.size;
        const j = (k - i) / this.size;
        if (i < 1 || j < 1 || i >= this.size - 1 || j >= this.size - 1) return false;
        // (SURFACES, owner 2026-12-05: and dry, as `walk` is without colliders: a lake's, a river's or a pond's water
        // over the ground is no ground to walk. With colliders the grid asked only the sea's line, so on the bigger
        // islands walkers' paths ran across the ponds and the scene drew them on the water: a stag gliding over a pool.)
        return this.height[k] > 0.05 && !(this.depth[k] > 0) && this.steep[k] <= maxSlope && this.clearanceOf(k) >= r;
    }

    /** The ground's steepness right here (rise over run over half a metre each way, from the ground's own lattice: cheap). */
    localSlope(x: number, z: number): number {
        const h = (px: number, pz: number) => this.sampler.heightAt(px, pz);
        return Math.max(Math.abs(h(x + 0.5, z) - h(x - 0.5, z)), Math.abs(h(x, z + 0.5) - h(x, z - 0.5)));
    }

    /**
     * A body of this radius can stand exactly here (collisions): dry ground no steeper than its slope, nothing solid
     * within its radius. Without colliders: `walkable`.
     */
    fits(x: number, z: number, radius: number, maxSlope = MAX_SLOPE): boolean {
        if (!this.solid) return this.walkable(x, z, maxSlope);
        const [i, j] = this.cellOf(x, z);
        const k = j * this.size + i;
        if (i < 1 || j < 1 || i >= this.size - 1 || j >= this.size - 1 || this.height[k] <= 0.05 || this.steep[k] > maxSlope) return false;
        // (Nor on a cliff's face: the ground right there no steeper than its walk takes, a quarter again.)
        return this.clearanceAt(x, z) >= radius && this.sampler.heightAt(x, z) > 0.02 && this.localSlope(x, z) <= maxSlope * 1.25;
    }

    /** Per body class and slope: each cell's steps through a fence's gate to a cell on its far side (`gateJumps`). */
    private readonly jumps = new Map<string, Map<number, Array<{to: number; cost: number; via: [NavPoint, NavPoint]}>>>();

    /**
     * The steps through the fences' gates for a body class (collisions): a gate is narrower than the walk grid's cells,
     * so a path goes through it by its own two points, GATE_REACH either side of its middle, from a cell beside one and
     * on to a cell beside the other, each run clear for its body (too narrow a gate for it: no step).
     */
    private gateJumps(cls: number, maxSlope: number): Map<number, Array<{to: number; cost: number; via: [NavPoint, NavPoint]}>> {
        const key = `${cls}|${maxSlope}`;
        let jumps = this.jumps.get(key);
        if (jumps) return jumps;
        jumps = new Map();
        this.jumps.set(key, jumps);
        const gates = this.solid?.gates ?? [];
        const r = NAV_RADII[cls];
        for (const gate of gates) {
            const a = {x: gate.x - gate.nx * GATE_REACH, z: gate.z - gate.nz * GATE_REACH};
            const b = {x: gate.x + gate.nx * GATE_REACH, z: gate.z + gate.nz * GATE_REACH};
            if (!this.fits(a.x, a.z, r, maxSlope) || !this.fits(b.x, b.z, r, maxSlope) || !this.runClear(a, b, r)) continue;
            const beside = (p: NavPoint) => {
                const [ci, cj] = this.cellOf(p.x, p.z);
                const out: Array<{k: number; d: number}> = [];
                for (let dj = -1; dj <= 1; dj++) {
                    for (let di = -1; di <= 1; di++) {
                        const k = (cj + dj) * this.size + (ci + di);
                        if (!this.fitsCell(k, maxSlope, r)) continue;
                        const c = this.centre(ci + di, cj + dj);
                        if (this.runClear(c, p, r)) out.push({k, d: Math.hypot(c.x - p.x, c.z - p.z) / CELL});
                    }
                }
                return out;
            };
            const near = beside(a);
            const far = beside(b);
            const through = (GATE_REACH * 2) / CELL;
            for (const one of near) {
                for (const two of far) {
                    if (one.k === two.k) continue;
                    const there = jumps.get(one.k) ?? [];
                    there.push({to: two.k, cost: one.d + through + two.d, via: [a, b]});
                    jumps.set(one.k, there);
                    const back = jumps.get(two.k) ?? [];
                    back.push({to: one.k, cost: one.d + through + two.d, via: [b, a]});
                    jumps.set(two.k, back);
                }
            }
        }
        return jumps;
    }

    /** Dry, clear and no steeper than `maxSlope` (a mountain goat's is higher than a cow's). */
    walkable(x: number, z: number, maxSlope = MAX_SLOPE): boolean {
        const [i, j] = this.cellOf(x, z);
        const k = j * this.size + i;
        return this.walk[k] === 1 && this.steep[k] <= maxSlope;
    }

    /**
     * A path can start or end here for a body of this radius: a cell round it (within SEED_RING) it fits in, joined to it
     * by a clear straight run. (Without colliders: always.)
     */
    attachable(x: number, z: number, radius: number, maxSlope = MAX_SLOPE, onto = false): boolean {
        if (!this.solid) return true;
        const skip = onto ? (c: Collider) => ONTO_KINDS.has(c.kind) && colliderDistance(c, x, z) < ONTO : undefined;
        const cls = navClass(radius);
        const r = NAV_RADII[cls];
        const [ci, cj] = this.cellOf(x, z);
        for (let dj = -SEED_RING; dj <= SEED_RING; dj++) {
            for (let di = -SEED_RING; di <= SEED_RING; di++) {
                const i = ci + di;
                const j = cj + dj;
                if (i < 1 || j < 1 || i >= this.size - 1 || j >= this.size - 1) continue;
                if (this.fitsCell(j * this.size + i, maxSlope, r) && this.runClear({x, z}, this.centre(i, j), r, skip)) return true;
            }
        }
        return false;
    }

    /** Walkable, and a body of this radius standing exactly there touches nothing solid. */
    standable(x: number, z: number, radius: number, maxSlope = MAX_SLOPE): boolean {
        return this.walkable(x, z, maxSlope) && this.clearanceAt(x, z) >= radius;
    }

    /** Water at least this deep there. */
    swimmable(x: number, z: number, minDepth: number): boolean {
        const [i, j] = this.cellOf(x, z);
        return this.depth[j * this.size + i] >= minDepth;
    }

    depthAt(x: number, z: number): number {
        const [i, j] = this.cellOf(x, z);
        return this.depth[j * this.size + i];
    }

    /**
     * The nearest cell of the kind (walkable, or water this deep) to a point, searched outwards in rings. With a body
     * radius, a point (the point itself, or a cell's middle) that body fits at.
     */
    nearest(x: number, z: number, kind: "walk" | "swim", minDepth = 0.5, maxRing = 12, maxSlope = MAX_SLOPE, radius = 0): NavPoint | null {
        const [ci, cj] = this.cellOf(x, z);
        const r = radius > 0 && this.solid ? radius : 0;
        const ok = (k: number) => (kind === "walk" ? (r ? this.fitsCell(k, maxSlope, r) : this.walk[k] === 1 && this.steep[k] <= maxSlope) : this.depth[k] >= minDepth && (!r || this.clearanceOf(k) >= r));
        const k0 = cj * this.size + ci;
        if (kind === "walk" ? (r ? this.fits(x, z, r, maxSlope) : this.walk[k0] === 1 && this.steep[k0] <= maxSlope) : this.depth[k0] >= minDepth && (!r || this.clearanceAt(x, z) >= r)) return {x, z};
        if (ok(k0)) return this.centre(ci, cj);
        for (let ring = 1; ring <= maxRing; ring++) {
            let best: NavPoint | null = null;
            let bestD = Infinity;
            for (let dj = -ring; dj <= ring; dj++) {
                for (let di = -ring; di <= ring; di++) {
                    if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
                    const i = ci + di;
                    const j = cj + dj;
                    if (i < 0 || j < 0 || i >= this.size || j >= this.size || !ok(j * this.size + i)) continue;
                    const c = this.centre(i, j);
                    const d = Math.hypot(c.x - x, c.z - z);
                    if (d < bestD) {
                        bestD = d;
                        best = c;
                    }
                }
            }
            if (best) return best;
        }
        return null;
    }

    /** Dry ground no steeper than the slope (an inner cell): the ground's own rule, colliders aside. */
    private groundAt(x: number, z: number, maxSlope: number): boolean {
        const [i, j] = this.cellOf(x, z);
        const k = j * this.size + i;
        return i >= 1 && j >= 1 && i < this.size - 1 && j < this.size - 1 && this.height[k] > 0.05 && !(this.depth[k] > 0) && this.steep[k] <= maxSlope;
    }

    private clear(a: NavPoint, b: NavPoint, kind: "walk" | "swim", minDepth: number, maxSlope = MAX_SLOPE, radius = 0): boolean {
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.ceil(span / (CELL * 0.5));
        // On foot, the ground along the line itself is never a cliff either (2026-11-11: a straight run between two
        // gentle cells stepped 8.7 m up a cliff in between, which the cells' own slope, over 4 m, did not see): the rise
        // between samples a metre apart, ends included, is at most half as steep again as its walk allows.
        let last = kind === "walk" ? this.sampler.heightAt(a.x, a.z) : 0;
        for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const x = a.x + (b.x - a.x) * t;
            const z = a.z + (b.z - a.z) * t;
            if (s < steps && (kind === "walk" ? !(radius > 0 ? this.groundAt(x, z, maxSlope) : this.walkable(x, z, maxSlope)) : !this.swimmable(x, z, minDepth))) return false;
            if (kind === "walk") {
                const h = this.sampler.heightAt(x, z);
                if (Math.abs(h - last) > maxSlope * 1.5 * (span / steps) + 0.05) return false;
                last = h;
            }
        }
        // And nothing solid on the way, for its body (collisions: a fence between two samples, a trunk beside the line).
        return radius <= 0 || this.runClear(a, b, radius);
    }

    /**
     * A path from a to b (A*, 8 neighbours, uphill costs more) for a body of `radius` (its class: `NAV_RADII`), at most
     * `maxNodes` cells expanded, smoothed to straight runs. Every run of it is clear of everything solid for that body
     * (a start already inside something gets out by the shortest step). Unreachable: as far as it got towards b. Always
     * starts at a and ends at a reachable point; it ends at b itself only when b is reached.
     */
    path(a: NavPoint, b: NavPoint, kind: "walk" | "swim" = "walk", minDepth = 0.5, maxNodes = 900, maxSlope = MAX_SLOPE, radius = NAV_DEFAULT_RADIUS, onto = false): NavPoint[] {
        const cls = navClass(radius);
        const r = this.solid ? NAV_RADII[cls] : 0;
        // (`onto`: b is on something's surface, a crevice in a rock's face, a burrow's mouth by a log: the last run goes
        // onto it, over what it is on, within ONTO of b.)
        // (Only what such a place is on: a rock, a log, a trunk; never a fence or a wall beside it: 2026-11-12, an
        // albatross walked through a garden's pickets to a rock's top 0.57 m off them.)
        const ontoSkip = onto && this.solid ? (c: Collider) => ONTO_KINDS.has(c.kind) && colliderDistance(c, b.x, b.z) < ONTO : undefined;
        // A start closer to something than its body (a duck's stay by a lake rock, a placement in a rock): its runs from a
        // need come no closer to anything than a already is (2026-11-12, L7: a mallard folded back on the move).
        const startClear = r > 0 ? this.clearanceAt(a.x, a.z) : Infinity;
        const inside = r > 0 && startClear < r - 0.01;
        const insideR = Math.max(startClear - 0.02, 0);
        const fromA = inside ? insideR : r;
        if (this.clear(a, b, kind, minDepth, maxSlope, fromA)) return [a, b];
        // A short way with something just in its line (a trunk beside a heron's step): one gentle bend round it, out to the
        // side at its middle, the least bend that clears (a grid route there turns sharply at a cell's middle, on the move).
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        if (r && span > 0.3 && span < 8) {
            const nx = -(b.z - a.z) / span;
            const nz = (b.x - a.x) / span;
            const mx = (a.x + b.x) / 2;
            const mz = (a.z + b.z) / 2;
            for (const d of [0.25, 0.5, 0.8, 1.2, 1.8]) {
                for (const side of [1, -1]) {
                    const w = {x: mx + nx * d * side, z: mz + nz * d * side};
                    if (this.clear(a, w, kind, minDepth, maxSlope, fromA) && this.clear(w, b, kind, minDepth, maxSlope, r)) return [a, w, b];
                }
            }
        }
        const ok = (k: number) => (kind === "walk" ? (r ? this.fitsCell(k, maxSlope, r) : this.walk[k] === 1 && this.steep[k] <= maxSlope) : this.depth[k] >= minDepth && (!r || this.clearanceOf(k) >= r));
        const [si, sj] = this.cellOf(a.x, a.z);
        const [gi, gj] = this.cellOf(b.x, b.z);
        const start = sj * this.size + si;
        const goal = gj * this.size + gi;
        // Off the grid to b: from a cell next to b's (or b's own) whose straight run to b is clear. Without colliders, as
        // before: b's own cell, which may be blocked (a drinking spot by a pond, a rock's top), entered from open ground.
        const exits = (k: number) => {
            const i = k % this.size;
            const j = (k - i) / this.size;
            if (!r) return k === goal;
            return Math.max(Math.abs(i - gi), Math.abs(j - gj)) <= SEED_RING && this.runClear(this.centre(i, j), b, r, ontoSkip);
        };
        const g = new Map<number, number>();
        const from = new Map<number, number>();
        const open = new Heap();
        // Onto the grid from a: its own cell, or (colliders) any round it within SEED_RING whose straight run from a is
        // clear. From a start inside its body's clearance: any of them whose run comes no closer to anything than a is,
        // each at its distance, so the search takes the one towards b (the nearest alone lay behind the mallard); none:
        // the nearest of them, whatever is in the way.
        let seeded = false;
        if (!r) {
            g.set(start, 0);
            open.push(Math.hypot(gi - si, gj - sj), start);
        } else {
            let nearest = -1;
            let nearestD = Infinity;
            for (let dj = -SEED_RING; dj <= SEED_RING; dj++) {
                for (let di = -SEED_RING; di <= SEED_RING; di++) {
                    const i = si + di;
                    const j = sj + dj;
                    if (i < 0 || j < 0 || i >= this.size || j >= this.size) continue;
                    const k = j * this.size + i;
                    if (!ok(k) && k !== goal) continue;
                    const c = this.centre(i, j);
                    const d = Math.hypot(c.x - a.x, c.z - a.z) / CELL;
                    if (inside) {
                        if (!ok(k)) continue;
                        if (d < nearestD) {
                            nearestD = d;
                            nearest = k;
                        }
                        if (!this.runClear(a, c, insideR)) continue;
                        g.set(k, d);
                        open.push(d + Math.hypot(gi - i, gj - j), k);
                        seeded = true;
                        continue;
                    }
                    if (!ok(k) || !this.runClear(a, c, r)) continue;
                    g.set(k, d);
                    open.push(d + Math.hypot(gi - i, gj - j), k);
                }
            }
            if (inside && !seeded && nearest >= 0) {
                g.set(nearest, nearestD);
                open.push(nearestD, nearest);
            }
        }
        let best = -1;
        let bestH = Infinity;
        let reached = -1;
        let expanded = 0;
        // (Through a gate: the step's two points, by the cell it lands on.)
        const jumps = r && kind === "walk" ? this.gateJumps(cls, maxSlope) : null;
        const via = new Map<number, [NavPoint, NavPoint]>();
        while (open.size && expanded < maxNodes) {
            const k = open.pop();
            expanded++;
            const i = k % this.size;
            const j = (k - i) / this.size;
            const h = Math.hypot(gi - i, gj - j);
            if (h < bestH) {
                bestH = h;
                best = k;
            }
            if (exits(k)) {
                reached = k;
                break;
            }
            for (let d = 0; d < 8; d++) {
                const [di, dj] = STEPS[d];
                const ni = i + di;
                const nj = j + dj;
                if (ni < 0 || nj < 0 || ni >= this.size || nj >= this.size) continue;
                const nk = nj * this.size + ni;
                // (Without colliders: the goal's cell may be blocked, a drinking spot by a pond, a rock's top: it is entered
                // from open ground, never straight from a blocked start, across whatever blocks them both: a dog crossed
                // the garden pond from one drinking spot to the next.)
                if (!ok(nk) && (r || nk !== goal || (k === start && !ok(start)))) continue;
                if (r && ok(k) && !this.stepClear(k, d, cls)) continue;
                const climb = kind === "walk" ? Math.max(this.height[nk] - this.height[k], 0) * 2 : 0;
                const cost = (g.get(k) ?? 0) + Math.hypot(di, dj) + climb;
                if (cost >= (g.get(nk) ?? Infinity)) continue;
                g.set(nk, cost);
                from.set(nk, k);
                via.delete(nk);
                open.push(cost + Math.hypot(gi - ni, gj - nj), nk);
            }
            for (const jump of jumps?.get(k) ?? []) {
                const cost = (g.get(k) ?? 0) + jump.cost;
                if (cost >= (g.get(jump.to) ?? Infinity)) continue;
                g.set(jump.to, cost);
                from.set(jump.to, k);
                via.set(jump.to, jump.via);
                const ti = jump.to % this.size;
                open.push(cost + Math.hypot(gi - ti, gj - (jump.to - ti) / this.size), jump.to);
            }
        }
        const end = reached >= 0 ? reached : best;
        const cells: number[] = [];
        for (let k: number | undefined = end; k !== undefined && k >= 0; k = from.get(k)) cells.push(k);
        cells.reverse();
        // (The start's own cell is a's, and is left out, as before: a stands for it. With colliders, when the way from a to
        // the next cell is clear too: never a step to its own cell's middle and back the way it came, a turn on the move.)
        if (!r && cells.length && cells[0] === start) cells.shift();
        else if (r && cells.length >= 2 && cells[0] === start) {
            const next = cells[1];
            if (!via.has(next) && this.runClear(a, this.centre(next % this.size, Math.floor(next / this.size)), fromA)) cells.shift();
        }
        const raw: NavPoint[] = [a];
        for (const k of cells) {
            const through = via.get(k);
            if (through) raw.push(through[0], through[1]);
            raw.push(this.centre(k % this.size, Math.floor(k / this.size)));
        }
        // Reached: it ends at b itself (and still starts at a when both are in one cell: it used to lose a, and jump).
        if (reached >= 0) {
            if (!r && raw.length > 1) raw[raw.length - 1] = b;
            else raw.push(b);
        }
        // Smooth: from each point, jump to the furthest one in a clear straight line.
        const out: NavPoint[] = [raw[0]];
        let at = 0;
        while (at < raw.length - 1) {
            // (With colliders, each try is a swept run: no more than SMOOTH_AHEAD points ahead, a path's corners a few cells apart.)
            let next = r ? Math.min(raw.length - 1, at + SMOOTH_AHEAD) : raw.length - 1;
            while (next > at + 1 && !this.clear(raw[at], raw[next], kind, minDepth, maxSlope, at === 0 ? fromA : r)) next--;
            out.push(raw[next]);
            at = next;
        }
        // Its first corner pulled along the run after it: the furthest point of that run it reaches by a clear straight
        // run from a (a grid route round a rock turns sharply at a cell's middle a step or two after it sets off, on the
        // move: 2026-11-12, L7's mallard turned 1.8 rad as it swam off from beside a lake rock).
        if (r && out.length >= 3) {
            const c = out[1];
            const n = out[2];
            for (const f of [0.75, 0.5, 0.25]) {
                const p = {x: c.x + (n.x - c.x) * f, z: c.z + (n.z - c.z) * f};
                if (this.clear(a, p, kind, minDepth, maxSlope, fromA) && this.clear(p, n, kind, minDepth, maxSlope, r)) {
                    out[1] = p;
                    break;
                }
            }
        }
        return out;
    }

    heightAt(x: number, z: number): number {
        return this.sampler.heightAt(x, z);
    }

    /** Each swim cell's connected water (at least the depth), per depth. */
    private readonly waters = new Map<number, Int32Array>();

    /**
     * Which connected water a point is in, for a swimmer that needs water this deep (cells joined as the swim search
     * joins them: the 8 round each): -1 in none. A point on a dry cell is in its wet neighbours' water (the lowest number
     * of them). Two points in different waters (the upper river above the falls and the plunge pool below it) are never
     * joined by a swim.
     */
    waterRegion(x: number, z: number, minDepth = 0.3): number {
        let ids = this.waters.get(minDepth);
        if (!ids) {
            ids = new Int32Array(this.size * this.size).fill(-1);
            const stack: number[] = [];
            let next = 0;
            for (let k0 = 0; k0 < this.size * this.size; k0++) {
                if (ids[k0] >= 0 || !(this.depth[k0] >= minDepth)) continue;
                ids[k0] = next;
                stack.push(k0);
                while (stack.length) {
                    const k = stack.pop()!;
                    const i = k % this.size;
                    const j = (k - i) / this.size;
                    for (const [di, dj] of STEPS) {
                        const ni = i + di;
                        const nj = j + dj;
                        if (ni < 0 || nj < 0 || ni >= this.size || nj >= this.size) continue;
                        const nk = nj * this.size + ni;
                        if (ids[nk] >= 0 || !(this.depth[nk] >= minDepth)) continue;
                        ids[nk] = next;
                        stack.push(nk);
                    }
                }
                next++;
            }
            this.waters.set(minDepth, ids);
        }
        const [ci, cj] = this.cellOf(x, z);
        const own = ids[cj * this.size + ci];
        if (own >= 0) return own;
        let best = -1;
        for (const [di, dj] of STEPS) {
            const i = ci + di;
            const j = cj + dj;
            if (i < 0 || j < 0 || i >= this.size || j >= this.size) continue;
            const id = ids[j * this.size + i];
            if (id >= 0 && (best < 0 || id < best)) best = id;
        }
        return best;
    }

    /** Each walk cell's connected stretch of ground (no steeper than the slope), per slope and body class. */
    private readonly regions = new Map<string, Int32Array>();

    /**
     * Which connected stretch of walkable ground a point is on, for a walker that takes slopes up to `maxSlope` and is
     * `radius` wide (cells joined as the path search joins them: the 8 round each, by a step clear of everything solid
     * for its class): -1 off any. A point on a blocked cell (a drinking spot by the pond, the foot of a rock) is on its
     * walkable neighbours' stretch (the lowest number of them). Anything on one stretch can walk to anything else on it.
     */
    region(x: number, z: number, maxSlope = MAX_SLOPE, radius = NAV_DEFAULT_RADIUS): number {
        const cls = navClass(radius);
        const r = this.solid ? NAV_RADII[cls] : 0;
        const key = `${maxSlope}|${r ? cls : -1}`;
        let ids = this.regions.get(key);
        if (!ids) {
            ids = new Int32Array(this.size * this.size).fill(-1);
            const ok = (k: number) => (r ? this.fitsCell(k, maxSlope, r) : this.walk[k] === 1 && this.steep[k] <= maxSlope);
            const jumps = r ? this.gateJumps(cls, maxSlope) : null;
            const stack: number[] = [];
            let next = 0;
            for (let k0 = 0; k0 < this.size * this.size; k0++) {
                if (ids[k0] >= 0 || !ok(k0)) continue;
                ids[k0] = next;
                stack.push(k0);
                while (stack.length) {
                    const k = stack.pop()!;
                    const i = k % this.size;
                    const j = (k - i) / this.size;
                    for (let d = 0; d < 8; d++) {
                        const [di, dj] = STEPS[d];
                        const ni = i + di;
                        const nj = j + dj;
                        if (ni < 0 || nj < 0 || ni >= this.size || nj >= this.size) continue;
                        const nk = nj * this.size + ni;
                        if (ids[nk] >= 0 || !ok(nk)) continue;
                        if (r && !this.stepClear(k, d, cls)) continue;
                        ids[nk] = next;
                        stack.push(nk);
                    }
                    for (const jump of jumps?.get(k) ?? []) {
                        if (ids[jump.to] >= 0) continue;
                        ids[jump.to] = next;
                        stack.push(jump.to);
                    }
                }
                next++;
            }
            this.regions.set(key, ids);
        }
        const [ci, cj] = this.cellOf(x, z);
        const own = ids[cj * this.size + ci];
        if (own >= 0) return own;
        let best = -1;
        for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
                const i = ci + di;
                const j = cj + dj;
                if (i < 0 || j < 0 || i >= this.size || j >= this.size) continue;
                const id = ids[j * this.size + i];
                if (id >= 0 && (best < 0 || id < best)) best = id;
            }
        }
        return best;
    }
}

/** How far a cell's clearance is measured (m): enough for the widest class and a step's half. */
const CLEAR_CAP = 4;
/** How far round a surface goal what it is on reaches (m): a rock's face, the log under its top (`collide/attach.ts`). */
const ONTO = 0.6;
/** What a surface place can be on (its rock, its log, its tree): a path's last run may go over these, nothing else. */
const ONTO_KINDS: ReadonlySet<string> = new Set(["rock", "log", "trunk"]);
/** How many rings of cells round a path's start and its goal it may join the grid from (by a clear straight run). */
const SEED_RING = 2;
/** How many of a path's points ahead its smoothing tries to join in one straight run (with colliders). */
const SMOOTH_AHEAD = 10;
/** A gate's two points, either side of its middle (m). */
const GATE_REACH = 1.1;

/**
 * The grids built, by sampler version (Part C: the wild island's and another island's, both in the one world, decision
 * 141; at most a few kept), and the ones being built a slice at a time (`navGridBuild`), finished at once if asked for
 * before they are done.
 */
const grids = new Map<string, NavGrid>();
const building = new Map<ArkWorldSampler, SlicedBuild<NavGrid>>();
function keep(made: NavGrid) {
    grids.delete(made.version);
    grids.set(made.version, made);
    while (grids.size > 3) grids.delete(grids.keys().next().value as string);
}
// Islands mode flips (`no-hamlet.ts`): built from the other world's scenery.
onHamletSwitch(() => {
    grids.clear();
    building.clear();
});
// The world's switch (Part C, `world.ts` setArkWorld): the same.
onArkWorld(() => {
    grids.clear();
    building.clear();
});
/** The grid for this sampler, built once (and again when the sampler's version changes). */
export function navGrid(sampler: ArkWorldSampler): NavGrid {
    const known = grids.get(sampler.version);
    if (known) return known;
    const pending = building.get(sampler);
    const made = pending ? pending.run() : new NavGrid(sampler);
    keep(made);
    return made;
}

/**
 * PERF 12-05: the wild walk grid's cells as the places worker's second instance works them out (`prebuild.ts`, after the
 * behaviour sampler's points, on this very engine from the same sampler), so the page's sliced build makes none of them
 * (~2.2 s of the mid phone's main thread). Taken by the build for a sampler of their version (and size), once.
 */
let primedCells: NavCells | null = null;
let cellsPending = false;
/** The worker's cells are on their way: the schedule world's build waits for them (`ScheduleWorldBuild`), not builds them. */
export function expectNavCells(on: boolean): void {
    cellsPending = on;
}
export function navCellsPending(): boolean {
    return cellsPending;
}
export function primeNavCells(cells: NavCells | null | undefined): "primed" | "none" | "built" {
    if (!cells) return "none";
    if (grids.has(cells.version)) return "built";
    primedCells = cells;
    return "primed";
}
/** The cells for the worker's answer: every task run here (the heights its own, not the heights worker's), clearances too. */
export function navCellsNow(sampler: ArkWorldSampler): NavCells {
    const job = navCellTasks(sampler, false);
    return new SlicedBuild(job.tasks, () => job.cells).run();
}

/** The grid for this sampler built a row at a time (`SlicedBuild.step`); it becomes `navGrid`'s once done. */
export function navGridBuild(sampler: ArkWorldSampler): SlicedBuild<NavGrid> {
    const known = grids.get(sampler.version);
    if (known) return new SlicedBuild<NavGrid>([], () => known);
    const pending = building.get(sampler);
    if (pending) return pending;
    const given = primedCells;
    if (given && given.version === sampler.version && given.size === extentOf(sampler).size) {
        primedCells = null;
        return new SlicedBuild<NavGrid>([], () => {
            const made = new NavGrid(sampler, given);
            keep(made);
            return made;
        });
    }
    const job = navCellTasks(sampler);
    const build = new SlicedBuild<NavGrid>(job.tasks, () => {
        const made = new NavGrid(sampler, job.cells);
        keep(made);
        if (building.get(sampler) === build) building.delete(sampler);
        return made;
    });
    building.set(sampler, build);
    return build;
}

export function pathLength(path: NavPoint[]): number {
    let length = 0;
    for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    return length;
}

/** The point a fraction (0–1) of the way along a path, and the heading there. */
export function alongPath(path: NavPoint[], fraction: number, total = pathLength(path)): {x: number; z: number; yaw: number} {
    if (path.length === 1 || total <= 0) return {x: path[0].x, z: path[0].z, yaw: 0};
    let remaining = Math.min(Math.max(fraction, 0), 1) * total;
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const b = path[i];
        const segment = Math.hypot(b.x - a.x, b.z - a.z);
        if (remaining <= segment || i === path.length - 1) {
            const t = segment > 0 ? Math.min(remaining / segment, 1) : 1;
            return {x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(b.x - a.x, b.z - a.z)};
        }
        remaining -= segment;
    }
    const last = path[path.length - 1];
    return {x: last.x, z: last.z, yaw: 0};
}
