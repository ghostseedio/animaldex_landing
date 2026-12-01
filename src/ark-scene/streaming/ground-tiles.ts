/**
 * The ground in tiles, one per chunk (Part B, docs/ark/streaming.md), cut from the ground's own arrays
 * (`terrain.ts` groundArrays): a tile is the ground's vertices inside its chunk (its edges shared with the next
 * tile's), with the same attributes, the same normals and the same triangles in the same order, so the tiled ground
 * draws what the single mesh drew. Each tile is its own mesh, so it is culled to the view on its own (the main pass
 * and the shadow pass), and the streamer draws it:
 *
 * - `in`: in full (every vertex);
 * - `map` (the map view, past the render distance): every 4th vertex, with a skirt down its edges so the coarser
 *   tiles never open a crack against their neighbours;
 * - `out`: not drawn; its geometry goes from the GPU after `RELEASE_SECONDS` hidden.
 *
 * A tile's full geometry is built when it is first drawn in full, and built again after it was let go. In a live view
 * (`spread` > 0) only that many are built a frame, the nearest to what the camera looks at first; the others are
 * drawn as the map (a sixteenth of the vertices: cheap) until theirs is. Before, every tile that came within the
 * render distance in a frame was built in that frame: a flight down from the island view crossed dozens at once
 * (frames of 80 to 260 ms on the phone profile; graphics and performance pass, 2026-11). A recording builds them at
 * once, as before.
 */

import {BufferAttribute, BufferGeometry, Group, Mesh, type Material} from "three";
import {chunkCount, chunkOf, STATE_IN, STATE_MAP, STATE_OUT, tileRange, type ChunkGrid} from "@/ark-scene/streaming/chunks";
import type {GroundArrays} from "@/ark-scene/terrain";

/** The map's level: every this many vertices. */
export const MAP_STRIDE = 4;
/** A coarse tile's skirt hangs this far below its edge (m). */
const SKIRT_DEPTH = 3;
/** A hidden tile's geometry is let go after this long (s). */
export const RELEASE_SECONDS = 6;
/** WORLD-LAYOUT's heap pass: a tile wholly below this (m) is open sea's floor, drawn as the map always (v3). */
export const DEEP_TILE_BELOW = -3;

const ATTRIBUTES: Array<{name: string; key: keyof GroundArrays; size: number}> = [
    {name: "position", key: "positions", size: 3},
    {name: "normal", key: "normals", size: 3},
    {name: "uv", key: "uvs", size: 2},
    {name: "arkRock", key: "rock", size: 3},
    {name: "color", key: "colors", size: 3},
    {name: "arkLayers", key: "layers", size: 4},
    {name: "arkLayers2", key: "layers2", size: 4},
    // (The v2 world only: the fresh water's surface over each vertex, for the ground shader's bed. Absent on v1.)
    {name: "arkFreshLevel", key: "freshBed", size: 1}
];

/** A tile's vertices and triangles as plain arrays (`tileArrays`): what a worker hands over, what a geometry wraps. */
export type TileArrays = {attributes: Array<{name: string; size: number; array: Float32Array}>; index: Uint16Array | Uint32Array; stride: number};

/** The arrays a tile is cut from: the whole ground's (`size` vertices a row), or a block's laid out the same way. */
export type TileSource = Pick<GroundArrays, "size" | "positions" | "normals" | "uvs" | "rock" | "colors" | "layers" | "layers2"> & {freshBed?: Float32Array};

/**
 * A tile's arrays at a stride (1: every vertex), from the ground's arrays (`range` in their rows and columns). Plain
 * typed arrays only, so a worker can cut them and hand them over. `skirt` (by default past stride 1): the edges' skirt.
 */
export function tileArrays(arrays: TileSource, range: {col0: number; col1: number; row0: number; row1: number}, stride: number, withSkirt = stride > 1): TileArrays {
    const size = arrays.size;
    const columns: number[] = [];
    for (let c = range.col0; c < range.col1; c += stride) columns.push(c);
    columns.push(range.col1);
    const rows: number[] = [];
    for (let r = range.row0; r < range.row1; r += stride) rows.push(r);
    rows.push(range.row1);
    const across = columns.length;
    const down = rows.length;
    const grid = across * down;
    const skirt = withSkirt ? 2 * (across + down) : 0;
    const count = grid + skirt;
    const out: Record<string, Float32Array> = {};
    const attributes = ATTRIBUTES.filter((attribute) => (arrays as Record<string, unknown>)[attribute.key] !== undefined);
    for (const attribute of attributes) out[attribute.name] = new Float32Array(count * attribute.size);
    let v = 0;
    const copy = (source: number, extraY = 0) => {
        for (const attribute of attributes) {
            const from = (arrays as Record<string, unknown>)[attribute.key] as Float32Array;
            const to = out[attribute.name];
            for (let k = 0; k < attribute.size; k++) to[v * attribute.size + k] = from[source * attribute.size + k];
        }
        if (extraY) out.position[v * 3 + 1] -= extraY;
        return v++;
    };
    for (const r of rows) for (const c of columns) copy(r * size + c);
    // The same two triangles per cell, in the same order and winding as the whole ground's index.
    const triangles = (across - 1) * (down - 1) * 2 + (skirt ? 2 * 2 * (2 * (across - 1) + 2 * (down - 1)) : 0);
    const index = count > 65535 ? new Uint32Array(triangles * 3) : new Uint16Array(triangles * 3);
    let k = 0;
    for (let row = 0; row < down - 1; row++) {
        for (let column = 0; column < across - 1; column++) {
            const a = column + across * row;
            const b = column + across * (row + 1);
            const c = column + 1 + across * (row + 1);
            const d = column + 1 + across * row;
            index[k++] = a;
            index[k++] = b;
            index[k++] = d;
            index[k++] = b;
            index[k++] = c;
            index[k++] = d;
        }
    }
    if (skirt) {
        // Each edge's vertices again, lowered; quads both ways round (the skirt is seen from either side).
        const edge = (list: number[]) => {
            const lowered = list.map((top) => {
                const r = rows[Math.floor(top / across)];
                const c = columns[top % across];
                return copy(r * size + c, SKIRT_DEPTH);
            });
            for (let i = 0; i < list.length - 1; i++) {
                const a = list[i];
                const b = list[i + 1];
                const c = lowered[i + 1];
                const d = lowered[i];
                index[k++] = a;
                index[k++] = d;
                index[k++] = b;
                index[k++] = b;
                index[k++] = d;
                index[k++] = c;
                index[k++] = a;
                index[k++] = b;
                index[k++] = d;
                index[k++] = b;
                index[k++] = c;
                index[k++] = d;
            }
        };
        edge(Array.from({length: across}, (_, i) => i));
        edge(Array.from({length: across}, (_, i) => (down - 1) * across + i));
        edge(Array.from({length: down}, (_, i) => i * across));
        edge(Array.from({length: down}, (_, i) => i * across + across - 1));
    }
    return {attributes: attributes.map((attribute) => ({name: attribute.name, size: attribute.size, array: out[attribute.name]})), index: index.subarray(0, k), stride};
}

/** A tile's arrays as a geometry (its stride in `userData.stride`). */
export function geometryOf(tile: TileArrays): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(tile.index, 1));
    for (const attribute of tile.attributes) geometry.setAttribute(attribute.name, new BufferAttribute(attribute.array, attribute.size));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.userData.stride = tile.stride;
    return geometry;
}

/** A tile's geometry at a stride (1: every vertex), from the ground's arrays. */
export function tileGeometry(arrays: GroundArrays, range: {col0: number; col1: number; row0: number; row1: number}, stride: number): BufferGeometry {
    return geometryOf(tileArrays(arrays, range, stride));
}

/** A released tile's stand-in (nothing to draw, nothing held). */
const EMPTY = new BufferGeometry();

/** `deep`: wholly deep sea (WORLD-LAYOUT's heap pass, v3): drawn as the map at every level, never in full. */
type Tile = {
    key: number;
    mesh: Mesh;
    full: BufferGeometry | null;
    coarse: BufferGeometry | null;
    state: number;
    changedAt: number;
    deep: boolean;
    /** Streaming (v3): the half-detail level (every 2nd vertex), the stride wanted now, when each level was last wanted, a build asked for. */
    mid?: BufferGeometry | null;
    want?: number;
    fullAt?: number;
    midAt?: number;
    pending?: boolean;
    cx?: number;
    cz?: number;
};

/** A tile's vertex range in the whole ground's rows and columns (both ends in). */
export type TileRange = {col0: number; col1: number; row0: number; row1: number};

/**
 * WORLD-LAYOUT streaming (a), docs/ark/world-layout/PLAN.md: the ground by view, not held whole. Each tile at three
 * levels: in full (every vertex) where its square lies within `detail` of what the camera looks at or where it is
 * heading; every 2nd vertex elsewhere within the render distance; every 4th (the map, the far ground, held always: a
 * sixteenth of the vertices) past it. The whole ground's arrays are let go `holdWholeSeconds` after the first frame;
 * from then a tile's levels are built by `build` (the ground worker: the ground's own rule for that block, to the bit).
 */
export type GroundStream = {
    detail: number;
    /** At most this many tiles in full (the nearest): the ground's share of the heap's cap. */
    maxFull: number;
    holdWholeSeconds: number;
    build: (range: TileRange, stride: number) => Promise<TileArrays | null>;
};

/** Streaming: where the camera looks is projected this far ahead (s) along its motion, at most `PREFETCH_MAX_M` (m). */
const PREFETCH_SECONDS = 3;
const PREFETCH_MAX_M = 120;
/** Streaming: builds in flight at once. */
const IN_FLIGHT = 2;

/** A geometry's arrays read back as a tile source (`size` its columns), to cut a coarser level from a finer one. */
function sourceOf(geometry: BufferGeometry, across: number): TileSource {
    const get = (name: string) => (geometry.getAttribute(name) as BufferAttribute | undefined)?.array as Float32Array | undefined;
    return {size: across, positions: get("position")!, normals: get("normal")!, uvs: get("uv")!, rock: get("arkRock")!, colors: get("color")!, layers: get("arkLayers")!, layers2: get("arkLayers2")!, freshBed: get("arkFreshLevel")};
}

export class GroundTiles {
    readonly group = new Group();
    private readonly tiles: Tile[] = [];
    /** A live view: full tiles built at most this many a frame, nearest first (0: all at once, a recording or a still). */
    spread = 0;
    /** Tiles to be drawn in full whose full geometry is not built yet (drawn as the map meanwhile). */
    private readonly waiting = new Set<Tile>();
    private readonly byKey = new Map<number, Tile>();

    /**
     * `deepBelow` (WORLD-LAYOUT's heap pass: v3's outer ring of open sea): a tile whose every vertex lies below this height
     * is drawn as the map always (a sixteenth of the vertices: its seabed under metres of water, the water drawn from
     * its own depth map), so its full geometry is never built or held. Null (v1, v2): every tile as before.
     */
    /** Streaming (v3): the whole arrays until let go (null after), the grid's segments, where the camera looks and how it moves. */
    private whole: GroundArrays | null;
    private readonly segments: number;
    private firstAt: number | null = null;
    private focusX = 0;
    private focusZ = 0;
    private velocityX = 0;
    private velocityZ = 0;
    private focusAt: number | null = null;
    private inFlight = 0;
    private disposed = false;

    constructor(arrays: GroundArrays, private readonly grid: ChunkGrid, private readonly material: Material, groundSegments: number, deepBelow: number | null = null, private readonly stream: GroundStream | null = null) {
        this.whole = arrays;
        this.segments = arrays.size - 1;
        this.group.name = "ark-ground";
        for (let key = 0; key < chunkCount(grid); key++) {
            const range = tileRange(grid, key, groundSegments);
            if (range.col1 <= range.col0 || range.row1 <= range.row0) continue;
            let deep = false;
            if (deepBelow !== null) {
                let top = -Infinity;
                for (let row = range.row0; row <= range.row1; row++) for (let column = range.col0; column <= range.col1; column++) top = Math.max(top, arrays.positions[(row * arrays.size + column) * 3 + 1]);
                deep = top < deepBelow;
            }
            // (Streaming: every tile's map level now, held always; its finer levels as the view asks.)
            const full = deep || stream ? null : tileGeometry(arrays, range, 1);
            const coarse = deep || stream ? tileGeometry(arrays, range, MAP_STRIDE) : null;
            const mesh = new Mesh((full ?? coarse)!, material);
            mesh.name = `ark-ground-${key}`;
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            mesh.userData.chunk = key;
            this.group.add(mesh);
            const tile: Tile = {key, mesh, full, coarse, state: STATE_IN, changedAt: 0, deep};
            if (stream) {
                tile.mid = null;
                tile.want = MAP_STRIDE;
                tile.fullAt = -Infinity;
                tile.midAt = -Infinity;
                tile.pending = false;
                tile.cx = grid.originX + ((key % grid.columns) + 0.5) * grid.size;
                tile.cz = grid.originZ + (Math.floor(key / grid.columns) + 0.5) * grid.size;
            }
            this.tiles.push(tile);
            this.byKey.set(key, this.tiles[this.tiles.length - 1]);
        }
    }

    /**
     * ARK-CONTACT (decision 447: safari animals sinking, giraffes jumping as the camera zoomed): the stride the ground is
     * drawn at under a point now: `MAP_STRIDE` where its tile is drawn as the map (past the render distance, or waiting
     * for its full geometry in a live view), else 1. A big animal is still drawn as a model over a map tile, and it
     * stood on the full ground's triangles, not these: in a hollow the coarse ones bridged over its feet, on a ridge they
     * cut under them, and as the tile came in full on zooming in the ground under it changed (`grounding/drawn-ground.ts`).
     */
    strideAt(x: number, z: number): number {
        const key = chunkOf(this.grid, x, z);
        const tile = key >= 0 ? this.byKey.get(key) : undefined;
        if (this.stream) return tile && tile.mesh.visible ? ((tile.mesh.geometry.userData.stride as number | undefined) ?? 1) : 1;
        return tile && tile.mesh.visible && tile.coarse && (tile.deep || tile.mesh.geometry === tile.coarse) ? MAP_STRIDE : 1;
    }

    /** The streamer's states: a tile drawn in full, as the map, or not; hidden ones let go after a while. */
    apply(states: ArrayLike<number>, now: number) {
        if (this.stream) return this.applyStream(states, now);
        for (const tile of this.tiles) {
            const state = states[tile.key] ?? STATE_IN;
            if (state === tile.state) continue;
            tile.state = state;
            tile.changedAt = now;
            this.waiting.delete(tile);
            if (state === STATE_OUT) {
                tile.mesh.visible = false;
                continue;
            }
            tile.mesh.visible = true;
            const range = tileRange(this.grid, tile.key, this.segments);
            if (tile.deep) {
                tile.coarse ??= tileGeometry(this.whole!, range, MAP_STRIDE);
                tile.mesh.geometry = tile.coarse;
                continue;
            }
            if (state === STATE_MAP) {
                tile.coarse ??= tileGeometry(this.whole!, range, MAP_STRIDE);
                tile.mesh.geometry = tile.coarse;
            } else if (!tile.full && this.spread > 0) {
                // (A live view: as the map until its turn comes, `release`.)
                tile.coarse ??= tileGeometry(this.whole!, range, MAP_STRIDE);
                tile.mesh.geometry = tile.coarse;
                this.waiting.add(tile);
            } else {
                tile.full ??= tileGeometry(this.whole!, range, 1);
                tile.mesh.geometry = tile.full;
            }
        }
    }

    /**
     * Every frame: the waiting tiles' full geometry, `spread` of them, the nearest to `focus` (world x and z: what the
     * camera looks at) first; and a level not drawn for `RELEASE_SECONDS` let go.
     */
    release(now: number, focus?: {x: number; z: number}) {
        if (this.stream) return this.releaseStream(this.stream, now, focus);
        if (this.waiting.size) {
            const centre = (tile: Tile) => {
                const column = tile.key % this.grid.columns;
                const row = Math.floor(tile.key / this.grid.columns);
                return {x: this.grid.originX + (column + 0.5) * this.grid.size, z: this.grid.originZ + (row + 0.5) * this.grid.size};
            };
            for (let n = 0; n < Math.max(this.spread, 1) && this.waiting.size; n++) {
                let next: Tile | null = null;
                let least = Infinity;
                this.waiting.forEach((tile) => {
                    const at = centre(tile);
                    const d = focus ? (at.x - focus.x) ** 2 + (at.z - focus.z) ** 2 : 0;
                    if (d < least) {
                        least = d;
                        next = tile;
                    }
                });
                const tile = next as Tile | null;
                if (!tile) break;
                this.waiting.delete(tile);
                if (tile.state !== STATE_IN) continue;
                tile.full ??= tileGeometry(this.whole!, tileRange(this.grid, tile.key, this.segments), 1);
                tile.mesh.geometry = tile.full;
                tile.changedAt = now;
            }
        }
        for (const tile of this.tiles) {
            if (now - tile.changedAt <= RELEASE_SECONDS || this.waiting.has(tile)) continue;
            if (tile.state !== STATE_IN && tile.full) {
                if (tile.mesh.geometry === tile.full) tile.mesh.geometry = EMPTY;
                tile.full.dispose();
                tile.full = null;
            }
            if (tile.state !== STATE_MAP && tile.coarse && !(tile.deep && tile.state === STATE_IN)) {
                if (tile.mesh.geometry === tile.coarse) tile.mesh.geometry = EMPTY;
                tile.coarse.dispose();
                tile.coarse = null;
            }
        }
    }

    /** Tiles drawn now, by level, and (streaming) the levels held and their bytes, and whether the whole arrays are. */
    stats(): {full: number; map: number; hidden: number; held?: {full: number; mid: number; coarse: number; MB: number; whole: boolean; pending: number}} {
        let full = 0;
        let map = 0;
        let hidden = 0;
        for (const tile of this.tiles) {
            if (tile.state === STATE_OUT) hidden++;
            else if (tile.state === STATE_MAP) map++;
            else full++;
        }
        if (!this.stream) return {full, map, hidden};
        const held = {full: 0, mid: 0, coarse: 0, MB: 0, whole: this.whole !== null, pending: this.inFlight};
        let bytes = 0;
        const count = (geometry: BufferGeometry | null | undefined) => {
            if (!geometry) return false;
            for (const name of Object.keys(geometry.attributes)) bytes += (geometry.attributes[name] as BufferAttribute).array.byteLength;
            bytes += geometry.index?.array.byteLength ?? 0;
            return true;
        };
        for (const tile of this.tiles) {
            if (count(tile.full)) held.full++;
            if (count(tile.mid)) held.mid++;
            if (count(tile.coarse)) held.coarse++;
        }
        held.MB = Math.round((bytes / 1048576) * 10) / 10;
        return {full, map, hidden, held};
    }

    /** The whole ground's heights (`size` × `size`), while its arrays are held (the mount's chunk spans); else null. */
    heights(): {size: number; heights: Float32Array} | null {
        const whole = this.whole;
        if (!whole) return null;
        const heights = new Float32Array(whole.size * whole.size);
        for (let i = 0; i < heights.length; i++) heights[i] = whole.positions[i * 3 + 1];
        return {size: whole.size, heights};
    }

    // MARK: Streaming (v3)

    private applyStream(states: ArrayLike<number>, now: number) {
        for (const tile of this.tiles) {
            const state = states[tile.key] ?? STATE_IN;
            if (state === tile.state) continue;
            tile.state = state;
            tile.changedAt = now;
            tile.mesh.visible = state !== STATE_OUT;
        }
        this.relevel(now);
    }

    /** The square's distance (m) from a point (0 inside it). */
    private reach(tile: Tile, x: number, z: number): number {
        const half = this.grid.size / 2;
        return Math.hypot(Math.max(Math.abs(x - tile.cx!) - half, 0), Math.max(Math.abs(z - tile.cz!) - half, 0));
    }

    /** Each tile's wanted level from its state and where the camera looks (and is heading); each drawn at the best it has. */
    private relevel(now: number) {
        const stream = this.stream!;
        const lead = Math.min(Math.hypot(this.velocityX, this.velocityZ) * PREFETCH_SECONDS, PREFETCH_MAX_M);
        const speed = Math.hypot(this.velocityX, this.velocityZ) || 1;
        const aheadX = this.focusX + (this.velocityX / speed) * lead;
        const aheadZ = this.focusZ + (this.velocityZ / speed) * lead;
        const near: Array<{tile: Tile; d: number}> = [];
        for (const tile of this.tiles) {
            if (tile.state === STATE_OUT) tile.want = 0;
            else if (tile.state === STATE_MAP || tile.deep) tile.want = MAP_STRIDE;
            else {
                tile.want = 2;
                const d = Math.min(this.reach(tile, this.focusX, this.focusZ), this.reach(tile, aheadX, aheadZ));
                if (d <= stream.detail) near.push({tile, d});
            }
        }
        near.sort((a, b) => a.d - b.d);
        for (let i = 0; i < Math.min(near.length, stream.maxFull); i++) near[i].tile.want = 1;
        for (const tile of this.tiles) {
            if (tile.want === 1) tile.fullAt = now;
            else if (tile.want === 2) tile.midAt = now;
            // (Half detail wanted and only the full held: cut from it, a copy of every 2nd vertex, no build.)
            if (tile.want === 2 && !tile.mid && tile.full) {
                const range = tileRange(this.grid, tile.key, this.segments);
                const across = range.col1 - range.col0;
                const down = range.row1 - range.row0;
                tile.mid = geometryOf(tileArrays(sourceOf(tile.full, across + 1), {col0: 0, col1: across, row0: 0, row1: down}, 2));
            }
            this.draw(tile);
        }
    }

    /** A tile drawn at the level it wants, else the nearest finer one held, else the coarser. */
    private draw(tile: Tile) {
        const best = tile.want === 1 ? (tile.full ?? tile.mid ?? tile.coarse) : tile.want === 2 ? (tile.mid ?? tile.full ?? tile.coarse) : tile.coarse;
        const geometry = best ?? EMPTY;
        if (tile.mesh.geometry !== geometry) tile.mesh.geometry = geometry;
    }

    private releaseStream(stream: GroundStream, now: number, focus?: {x: number; z: number}) {
        if (this.disposed) return;
        this.firstAt ??= now;
        if (focus) {
            if (this.focusAt !== null && now > this.focusAt) {
                const dt = now - this.focusAt;
                const k = Math.min(dt * 2, 1);
                this.velocityX += ((focus.x - this.focusX) / dt - this.velocityX) * k;
                this.velocityZ += ((focus.z - this.focusZ) / dt - this.velocityZ) * k;
            }
            this.focusX = focus.x;
            this.focusZ = focus.z;
            this.focusAt = now;
        }
        this.relevel(now);
        // The levels wanted and not held, nearest first.
        const missing: Array<{tile: Tile; d: number}> = [];
        for (const tile of this.tiles) {
            if (tile.pending || !tile.mesh.visible) continue;
            if ((tile.want === 1 && !tile.full) || (tile.want === 2 && !tile.mid && !tile.full)) missing.push({tile, d: this.reach(tile, this.focusX, this.focusZ)});
        }
        missing.sort((a, b) => a.d - b.d);
        if (this.whole) {
            const whole = this.whole;
            const n = this.spread > 0 ? Math.min(this.spread, missing.length) : missing.length;
            for (let i = 0; i < n; i++) this.place(missing[i].tile, geometryOf(tileArrays(whole, tileRange(this.grid, missing[i].tile.key, this.segments), missing[i].tile.want!)));
        } else {
            for (let i = 0; i < missing.length && this.inFlight < IN_FLIGHT; i++) {
                const tile = missing[i].tile;
                const stride = tile.want!;
                tile.pending = true;
                this.inFlight++;
                void stream.build(tileRange(this.grid, tile.key, this.segments), stride).then(
                    (arrays) => {
                        this.inFlight--;
                        tile.pending = false;
                        if (arrays && !this.disposed) this.place(tile, geometryOf(arrays));
                    },
                    () => {
                        this.inFlight--;
                        tile.pending = false;
                    }
                );
            }
        }
        // A level not wanted for `RELEASE_SECONDS` let go (the map's level never: the far ground is always there).
        for (const tile of this.tiles) {
            let changed = false;
            if (tile.full && now - tile.fullAt! > RELEASE_SECONDS) {
                tile.full.dispose();
                tile.full = null;
                changed = true;
            }
            if (tile.mid && now - tile.midAt! > RELEASE_SECONDS) {
                tile.mid.dispose();
                tile.mid = null;
                changed = true;
            }
            if (changed) this.draw(tile);
        }
        // The whole arrays let go once the opening is drawn (a recording keeps them: its tiles are built at once).
        if (this.whole && this.spread > 0 && now - this.firstAt > stream.holdWholeSeconds) this.whole = null;
    }

    /** A built level put on its tile (and drawn, if it is the one wanted). */
    private place(tile: Tile, geometry: BufferGeometry) {
        const stride = geometry.userData.stride as number;
        if (stride === 1) {
            tile.full?.dispose();
            tile.full = geometry;
        } else {
            tile.mid?.dispose();
            tile.mid = geometry;
        }
        this.draw(tile);
    }

    dispose() {
        this.disposed = true;
        this.whole = null;
        for (const tile of this.tiles) {
            tile.full?.dispose();
            tile.mid?.dispose();
            tile.coarse?.dispose();
        }
        this.tiles.length = 0;
    }
}
