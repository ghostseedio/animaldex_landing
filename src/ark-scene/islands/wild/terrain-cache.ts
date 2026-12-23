/**
 * The wild island's ground on a grid, sampled once (lazily) and read back by bilinear lookup: the slope for the
 * scenery and the map, without re-sampling the fields at every question. Pure: the same grid on every device.
 */

import {realWildGround, sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {arkPatchSet} from "@/ark-scene/world-patch";
import {WILD_HALF} from "@/ark-scene/islands/wild/frame";
import {onWildLayout} from "@/ark-scene/islands/wild/layout";

const STEP = 2;
let SIZE = Math.round((WILD_HALF * 2) / STEP) + 1;
let heights: Float32Array | null = null;
/**
 * REPLAY-FAST (`world-patch.ts`): with the replay page's patch set the grid is the real ground's (never the patch's open
 * sea: the reserves' choice over the whole island reads its slopes, `reserves.ts`), sampled a tile at a time as it is
 * first read, so only the ground something asks about is sampled. Which tiles are in (null: no patch, the whole grid).
 */
let tiles: Uint8Array | null = null;
const TILE = 32;

function grid(): Float32Array {
    if (heights) return heights;
    if (arkPatchSet()) {
        heights = new Float32Array(SIZE * SIZE);
        tiles = new Uint8Array(Math.ceil(SIZE / TILE) ** 2);
        return heights;
    }
    const out = new Float32Array(SIZE * SIZE);
    for (let row = 0; row < SIZE; row++) sampleRow(out, row);
    heights = out;
    return out;
}

function sampleRow(out: Float32Array, row: number): void {
    for (let col = 0; col < SIZE; col++) out[row * SIZE + col] = sampleWildGround(-WILD_HALF + col * STEP, -WILD_HALF + row * STEP).height;
}

/**
 * The same whole grid sampled with a pause between rows (ARK-SMOOTH: the first question of it was one task of 2 s at a
 * phone's speed while the Ark loaded). Nothing to do with the replay page's patch (tiles, as first read).
 */
export function* gridSteps(): Generator<void, void> {
    if (heights || arkPatchSet()) return;
    const size = SIZE;
    const out = new Float32Array(size * size);
    for (let row = 0; row < size; row++) {
        yield;
        // (Asked for at once meanwhile, or the layout changed: that grid, or none.)
        if (heights || SIZE !== size) return;
        sampleRow(out, row);
    }
    heights = out;
}

/** REPLAY-FAST: the tile holding grid point (row, column) sampled, if it is not yet (the real ground, as the whole grid's). */
function tileIn(row: number, column: number): void {
    const across = Math.ceil(SIZE / TILE);
    const t = Math.floor(row / TILE) * across + Math.floor(column / TILE);
    if (tiles![t]) return;
    tiles![t] = 1;
    const h = heights!;
    const r0 = Math.floor(row / TILE) * TILE;
    const c0 = Math.floor(column / TILE) * TILE;
    for (let r = r0; r < Math.min(r0 + TILE, SIZE); r++) {
        for (let c = c0; c < Math.min(c0 + TILE, SIZE); c++) h[r * SIZE + c] = realWildGround(-WILD_HALF + c * STEP, -WILD_HALF + r * STEP).height;
    }
}

/** The ground's height from the 2 m grid (bilinear). */
export function gridHeight(x: number, z: number): number {
    const h = grid();
    const fx = Math.min(Math.max((x + WILD_HALF) / STEP, 0), SIZE - 1.001);
    const fz = Math.min(Math.max((z + WILD_HALF) / STEP, 0), SIZE - 1.001);
    const c = Math.floor(fx);
    const r = Math.floor(fz);
    const tx = fx - c;
    const tz = fz - r;
    if (tiles) {
        tileIn(r, c);
        tileIn(r, c + 1);
        tileIn(r + 1, c);
        tileIn(r + 1, c + 1);
    }
    const a = h[r * SIZE + c];
    const b = h[r * SIZE + c + 1];
    const d = h[(r + 1) * SIZE + c];
    const e = h[(r + 1) * SIZE + c + 1];
    return a + (b - a) * tx + (d - a) * tz + (a - b - d + e) * tx * tz;
}

/** The ground's slope (rise over run) from the 2 m grid. */
export function gridSlope(x: number, z: number): number {
    const e = STEP;
    return Math.hypot(gridHeight(x + e, z) - gridHeight(x - e, z), gridHeight(x, z + e) - gridHeight(x, z - e)) / (2 * e);
}

// WORLD-LAYOUT: the grid follows the layout (v3's square is 633.6 m).
onWildLayout(() => {
    SIZE = Math.round((WILD_HALF * 2) / STEP) + 1;
    heights = null;
    tiles = null;
});
