/**
 * TOWN-FILM: the piece of the town an order's replay builds (`film.ts`): the chunks its camera can see close up. Only the
 * replay page asks for one, in its worker and on the page, before anything of the town is built; everywhere else it is
 * never set, and every module answers exactly as before.
 *
 * What stands in the piece is the live town's own, vertex for vertex: the builders walk the whole plan as ever and write
 * into a chunk that keeps nothing wherever the piece does not reach (`render/scenery.ts` chunkFor), so no seeded choice
 * moves (src/lib/ark-town-film.test.ts holds the two against each other).
 *
 * Imports the chunk grid alone, so the town's lowest modules can ask it without a cycle.
 */

import {TOWN_CHUNK_COUNT, TOWN_GRID, townChunkOf, townChunkRect} from "@/ark-scene/islands/town/chunks";

// (On the global object, as the wild island's patch (`world-patch.ts`): a script's loader may hold two copies of the
// scene's modules, and both must see one piece.)
const STATE_KEY = "__arkTownPiece";
type PieceState = {keys: ReadonlySet<number> | null};
const state: PieceState = (((globalThis as Record<string, unknown>)[STATE_KEY] as PieceState | undefined) ??= {keys: null});

/** The chunks in force, or null (the whole town: the default, and every page but the replay's). */
export function townPiece(): ReadonlySet<number> | null {
    return state.keys;
}

/** Set the piece (null: the whole town). Before anything of the town is built: what was built before keeps what it had. */
export function setTownPiece(keys: Iterable<number> | null): void {
    if (!keys) {
        state.keys = null;
        return;
    }
    const kept = Array.from(keys).filter((key) => Number.isInteger(key) && key >= 0 && key < TOWN_CHUNK_COUNT);
    state.keys = kept.length ? new Set(kept) : null;
}

/** Whether a chunk is built (always, without a piece). */
export function inTownPiece(key: number): boolean {
    return state.keys === null || state.keys.has(key);
}

/** The chunks within `reach` metres of any of the points (the town's own frame), nearest edge counted. */
export function townChunksNear(points: ReadonlyArray<{x: number; z: number}>, reach: number): number[] {
    const out: number[] = [];
    for (let key = 0; key < TOWN_CHUNK_COUNT; key++) {
        const [x0, z0, x1, z1] = townChunkRect(key);
        const near = points.some((p) => {
            const dx = p.x < x0 ? x0 - p.x : p.x > x1 ? p.x - x1 : 0;
            const dz = p.z < z0 ? z0 - p.z : p.z > z1 ? p.z - z1 : 0;
            return dx * dx + dz * dz <= reach * reach;
        });
        if (near) out.push(key);
    }
    return out;
}

/** A chunk's place in the grid (column, row), for its neighbours. */
export function townChunkAt(key: number): {column: number; row: number} {
    return {column: key % TOWN_GRID.columns, row: Math.floor(key / TOWN_GRID.columns)};
}

/** Whether a point is within `margin` metres of the piece (null: no piece, every point is). A chunk's test a point, no more. */
export function townPieceReach(margin: number): ((x: number, z: number) => boolean) | null {
    const keys = state.keys;
    if (!keys) return null;
    const near = new Uint8Array(TOWN_CHUNK_COUNT);
    // (By chunk: every chunk that has a point within the margin of one of the piece's.)
    const rects = Array.from(keys, (key) => townChunkRect(key));
    for (let key = 0; key < TOWN_CHUNK_COUNT; key++) {
        const [x0, z0, x1, z1] = townChunkRect(key);
        near[key] = rects.some(([a0, b0, a1, b1]) => Math.hypot(Math.max(a0 - x1, x0 - a1, 0), Math.max(b0 - z1, z0 - b1, 0)) <= margin) ? 1 : 0;
    }
    return (x, z) => near[townChunkOf(x, z)] === 1;
}
