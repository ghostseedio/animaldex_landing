/**
 * Parity of player control's terrain with the scene's own samplers (lane PC-LIVE-TERRAIN), at random points of an
 * island: the tests run it on the lazy view, the bake script on the baked atlas (its numbers go in the atlas's report).
 *
 * - exact: `cellAt` at the point reads the samplers there (height, water depth and surface, its kind by the scene's
 *   rule, the flight floor, the crowns' top);
 * - stored: the view's cell is `cellAt` at the cell's middle, rounded as stored (to the byte);
 * - at the point: how far the stored 1 m cells are from the samplers at the point itself (the grid's own error).
 */

import {cellAt, cellAtPoint, storedCell, WATER_KIND, type CellSource, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {solidDistance} from "@/ark-control/solids";

export type ParityReport = {
    points: number;
    /** Fields where `cellAt` disagreed with the samplers at the point (must be 0). */
    exactMismatches: number;
    /** Points whose stored cell was not `cellAt` at its middle, as stored (must be 0). */
    storedMismatches: number;
    /** The stored view against the samplers at the point. */
    heightAbs: {p50: number; p95: number; max: number};
    waterAgree: number;
    waterKindAgree: number;
    floorAbsP95: number;
    floorAbsP99: number;
    /** Points whose flight floor a deck, a building's part or the cliff raised over the sampler's (each checked). */
    raised: number;
    canopyPresenceAgree: number;
    canopyAbsP95: number;
    /** The sampler's own `isWater` against a depth over 0 at the point. */
    isWaterAgree: number;
    counts: {water: number; fresh: number; canopy: number; roof: number; pens: number};
    firstMismatch: string | null;
};

/** A small fast seeded random (mulberry32). */
export function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pct = (list: number[], q: number) => {
    if (!list.length) return 0;
    const sorted = list.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

const FIELDS: Array<keyof TerrainCell> = ["height", "flags", "zone", "depth", "water", "slope", "pen", "climbTop", "surface", "floor", "canopy"];

export function parityReport(source: CellSource, view: Terrain, points: number, seed = 2026): ParityReport {
    const s = source.sampler;
    const random = seededRandom(seed);
    const half = source.half;
    let exactMismatches = 0;
    let raised = 0;
    let storedMismatches = 0;
    let firstMismatch: string | null = null;
    const heights: number[] = [];
    const floors: number[] = [];
    const canopies: number[] = [];
    let waterAgree = 0;
    let kindBoth = 0;
    let kindAgree = 0;
    let canopyAgree = 0;
    let isWaterAgree = 0;
    const counts = {water: 0, fresh: 0, canopy: 0, roof: 0, pens: 0};
    const miss = (what: string) => {
        firstMismatch ??= what;
    };
    for (let k = 0; k < points; k++) {
        const x = (random() * 2 - 1) * half * 0.999;
        const z = (random() * 2 - 1) * half * 0.999;
        // Exact, at the point.
        const c = cellAt(source, x, z);
        const h = s.heightAt(x, z);
        const d = s.waterDepth ? Math.max(s.waterDepth(x, z), 0) : 0;
        const kind = d > 0 ? source.waterKind(x, z) : WATER_KIND.NONE;
        const floor = s.flightFloor ? Math.max(h, s.flightFloor(x, z)) : h;
        const canopy = s.canopyTop ? s.canopyTop(x, z) : -Infinity;
        const surface = d > 0 ? (s.waterSurface ? s.waterSurface(x, z) : h + d) : h;
        const want: Partial<TerrainCell> = {height: h, depth: d, water: kind, canopy, surface, zone: s.zoneAt(x, z), slope: s.slope(x, z), pen: source.penAt(x, z)};
        // A raised pool stands on the ground: its own water over its bed (`raised-pool.ts`), fresh.
        const pool = source.poolAt?.(x, z) ?? null;
        if (pool) Object.assign(want, {height: pool.floor, depth: Math.max(pool.surface - pool.floor, 0), surface: pool.surface, water: WATER_KIND.FRESH, slope: 0});
        // The flight floor: the sampler's, or higher only where a deck, a building's part or the cliff stands (0.3 m
        // over its top, within 0.15 m of it), checked against those things themselves.
        const gotFloor = c.floor ?? c.height;
        // (Over a zoo pool its bed, not the sampler's ground: the penguins' basin is cut through the drawn ground, `pools.ts`.)
        const baseFloor = Math.max(want.height as number, pool ? (s.flightFloor ? s.flightFloor(x, z) : -Infinity) : floor);
        if (gotFloor < baseFloor - 1e-4) {
            exactMismatches++;
            miss(`exact floor at ${x.toFixed(2)},${z.toFixed(2)}: ${gotFloor} under ${baseFloor}`);
        } else if (gotFloor > baseFloor + 1e-4) {
            raised++;
            const deck = pool ? null : (source.deckAt?.(x, z) ?? null);
            const parts = (source.solids ?? []).filter((o) => (o.kind === "building" || o.kind === "cliff") && solidDistance(o, x, z) < 0.15).map((o) => o.y1 + 0.3);
            const explained = [deck, ...parts].some((v) => v !== null && Math.abs(Math.fround(v as number) - gotFloor) < 1e-3);
            if (!explained) {
                exactMismatches++;
                miss(`exact floor at ${x.toFixed(2)},${z.toFixed(2)}: ${gotFloor} raised over ${baseFloor} by nothing there`);
            }
        }
        for (const [key, value] of Object.entries(want)) {
            const got = c[key as keyof TerrainCell];
            // (Numbers to a millionth: v2's water lattice answers a point's first ask in doubles and later ones from its
            // float cache, a float's rounding apart; the atlas stores centimetres.)
            const same = typeof value === "number" && typeof got === "number" && Number.isFinite(value) ? Math.abs(got - value) <= Math.max(1e-6, Math.abs(value) * 1e-6) : Object.is(got, value);
            if (!same) {
                exactMismatches++;
                miss(`exact ${key} at ${x.toFixed(2)},${z.toFixed(2)}: ${String(c[key as keyof TerrainCell])} vs ${String(value)}`);
            }
        }
        if (s.isWater(x, z) === d > 0) isWaterAgree++;
        // Stored: the view's cell is cellAt at its middle, as stored.
        const i = Math.floor(x + half);
        const j = Math.floor(z + half);
        const mx = -half + i + 0.5;
        const mz = -half + j + 0.5;
        const cell = view.cell(x, z)!;
        const mid = cellAtPoint(view.solids, storedCell(cellAt(source, mx, mz)), x, z, view.roofs, view.trees);
        for (const key of FIELDS) {
            if (!Object.is(cell[key], mid[key])) {
                storedMismatches++;
                miss(`stored ${key} at ${mx},${mz}: ${String(cell[key])} vs ${String(mid[key])}`);
                break;
            }
        }
        // The grid against the point.
        heights.push(Math.abs(view.height(x, z) - h));
        if (cell.depth > 0 === d > 0) waterAgree++;
        if (cell.depth > 0 && d > 0) {
            kindBoth++;
            if (cell.water === kind) kindAgree++;
        }
        // (The grid against the exact floor at the point: its own error, the raises checked above. Both read at the point
        // as a view reads them, `cellAtPoint`: over a drawn town roof, its own height there.)
        const atPoint = cellAtPoint(view.solids, c, x, z, view.roofs, view.trees);
        floors.push(Math.abs((cell.floor ?? cell.height) - (atPoint.floor ?? atPoint.height)));
        const cellCanopy = cell.canopy ?? -Infinity;
        if (Number.isFinite(cellCanopy) === Number.isFinite(canopy)) canopyAgree++;
        if (Number.isFinite(cellCanopy) && Number.isFinite(canopy)) canopies.push(Math.abs(cellCanopy - canopy));
        if (d > 0) counts.water++;
        if (kind === WATER_KIND.FRESH) counts.fresh++;
        if (Number.isFinite(canopy)) counts.canopy++;
        if (floor > h + 0.05) counts.roof++;
        if (c.pen) counts.pens++;
    }
    return {
        points,
        exactMismatches,
        storedMismatches,
        heightAbs: {p50: pct(heights, 0.5), p95: pct(heights, 0.95), max: pct(heights, 1)},
        waterAgree: waterAgree / points,
        waterKindAgree: kindBoth ? kindAgree / kindBoth : 1,
        floorAbsP95: pct(floors, 0.95),
        floorAbsP99: pct(floors, 0.99),
        raised,
        canopyPresenceAgree: canopyAgree / points,
        canopyAbsP95: pct(canopies, 0.95),
        isWaterAgree: isWaterAgree / points,
        counts,
        firstMismatch
    };
}
