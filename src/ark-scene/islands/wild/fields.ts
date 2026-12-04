/**
 * The wild island's landforms (Part C; islands plan §2.2–§2.3, decisions 21 and 54): the coast, the polar cove, the
 * mountain spine and its summits, the river from its spring to its estuary, the lake, the wetland's basin, the sea
 * floor (the reef lagoon in the south-west, the kelp off the cold north-west shore, the deep drop-off in the east),
 * and the three climate fields the biomes are read from (`biomes.ts`): elevation, temperature and moisture.
 *
 * Pure functions of (x, z) in metres, x east, z south, y up. Nothing here reads a clock or a random number: every
 * shape is a constant or a seeded noise (`world.ts` fbm), so every device, the server's slot atlas and player control
 * see the same island.
 *
 * Bearings (`bearingOf`) are compass bearings in radians: 0 north (−z), π/2 east, π south (the opening camera's side),
 * 3π/2 west.
 */

import {fbm, noise, smoothstep} from "@/ark-scene/world";
import {PLUNGE_POOL_LEVEL_V3, volcanoElevation} from "@/ark-scene/islands/wild/crater";
import {onWildLayout} from "@/ark-scene/islands/wild/layout";

/**
 * WORLD-LAYOUT v3 (docs/ark/world-layout/PLAN.md §3.1): the same fields on the v3 layout, 12 × 12 chunks. Every shape
 * below that differs is a live binding (`export let`) set by `islands/wild/layout.ts`, and the few functions whose rule
 * differs (the coast, the climate) answer from their `…V3` twin; on v2 every value and every sum is the one it was.
 * v3: the land about 250 m from the middle (21 ha), the spine across the north with the volcano its highest summit in the
 * middle (`crater.ts`), the cold side north of it (tundra, the polar cove), the wet west (the lowland jungle), the dry
 * east (savanna, the desert in the south-east), temperature falling with latitude in two gentle steps (never faster than
 * 0.06 in 10 m) so hot ground never lies within 120 m of cold.
 */
let V3 = false;

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// MARK: - Helpers

export function bearingOf(x: number, z: number): number {
    const b = Math.atan2(z, x) + Math.PI / 2;
    return b < 0 ? b + TAU : b >= TAU ? b - TAU : b;
}

/** The signed difference a − b of two bearings, in −π…π. */
export function bearingDiff(a: number, b: number): number {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
}

/** A smooth bump round a bearing (degrees), `width` radians to about 1/e. */
function bump(b: number, centreDeg: number, width: number): number {
    const d = bearingDiff(b, centreDeg * DEG) / width;
    return Math.exp(-d * d);
}

export function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): {d: number; t: number} {
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.min(Math.max(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0), 1);
    return {d: Math.hypot(px - ax - dx * t, pz - az - dz * t), t};
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Load-alloc: `distanceToSegment`'s `t` for the last `segmentDistance` (the same sums, no object a call). */
let segmentT = 0;
/** `distanceToSegment`'s distance, its `t` left in `segmentT`: for the fields' hot loops (sampled per ground point). */
function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.min(Math.max(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0), 1);
    segmentT = t;
    return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/**
 * PERF audit 12-05 (phone first animal): which of a polyline's segments can be the nearest anywhere in a 16 m cell, built
 * lazily per cell. A segment whose box is farther from the cell than the best segment's farthest corner (distance to a
 * segment is convex, so its most over the cell is at a corner), by more than a millimetre, is never the nearest there.
 * The nearest-segment loops (`nearestOn`, `spineDistance`) run over a cell's candidates only, in the same ascending order
 * with the same strict `<`, so the segment chosen, its distance and its `t` are the full loop's to the bit; ~80 box tests
 * a river call became a few (`riverAt` and the spine are asked at every ground point: ~5 s of a phone's prewarm).
 */
const SEGMENT_CELL = 16;
const SEGMENT_SLACK = 1e-3;
let segmentCellsOn = true;
/** Tests: the full loops, to hold the cells' answers to them. */
export function setSegmentCellsForTest(on: boolean) {
    segmentCellsOn = on;
}
class SegmentCells {
    private readonly cells = new Map<number, Int32Array>();
    private readonly box: Float64Array;
    constructor(private readonly xs: Float64Array, private readonly zs: Float64Array) {
        const n = Math.max(xs.length - 1, 0);
        this.box = new Float64Array(n * 4);
        for (let k = 0; k < n; k++) {
            this.box[k * 4] = Math.min(xs[k], xs[k + 1]);
            this.box[k * 4 + 1] = Math.max(xs[k], xs[k + 1]);
            this.box[k * 4 + 2] = Math.min(zs[k], zs[k + 1]);
            this.box[k * 4 + 3] = Math.max(zs[k], zs[k + 1]);
        }
    }
    /** The candidates (ascending) for the cell holding (x, z), or null where the cells do not reach (the loops do all). */
    at(x: number, z: number): Int32Array | null {
        if (!segmentCellsOn) return null;
        const cx = Math.floor(x / SEGMENT_CELL);
        const cz = Math.floor(z / SEGMENT_CELL);
        if (!(Math.abs(cx) < 30000 && Math.abs(cz) < 30000)) return null;
        const key = (cx + 30000) * 60000 + (cz + 30000);
        let list = this.cells.get(key);
        if (!list) {
            list = this.build(cx * SEGMENT_CELL, (cx + 1) * SEGMENT_CELL, cz * SEGMENT_CELL, (cz + 1) * SEGMENT_CELL);
            this.cells.set(key, list);
        }
        return list;
    }
    private build(x0: number, x1: number, z0: number, z1: number): Int32Array {
        const {xs, zs, box} = this;
        const n = Math.max(xs.length - 1, 0);
        let worst = Infinity;
        for (let k = 0; k < n; k++) {
            const far = Math.max(
                segmentDistance(x0, z0, xs[k], zs[k], xs[k + 1], zs[k + 1]),
                segmentDistance(x1, z0, xs[k], zs[k], xs[k + 1], zs[k + 1]),
                segmentDistance(x0, z1, xs[k], zs[k], xs[k + 1], zs[k + 1]),
                segmentDistance(x1, z1, xs[k], zs[k], xs[k + 1], zs[k + 1])
            );
            if (far < worst) worst = far;
        }
        const keep: number[] = [];
        for (let k = 0; k < n; k++) {
            const ox = Math.max(box[k * 4] - x1, 0, x0 - box[k * 4 + 1]);
            const oz = Math.max(box[k * 4 + 2] - z1, 0, z0 - box[k * 4 + 3]);
            if (Math.hypot(ox, oz) <= worst + SEGMENT_SLACK) keep.push(k);
        }
        return Int32Array.from(keep);
    }
}

// MARK: - The coast

/** How far the land reaches from the middle at a bearing (m), before the coast's small noise and the cove. */
export function coastRadius(b: number): number {
    if (V3) return coastRadiusV3(b);
    return 199
        + 5.5 * Math.sin(3 * b + 0.9)
        + 3.5 * Math.sin(5 * b - 1.4)
        + 2.2 * Math.sin(9 * b + 2.6)
        + 1.2 * Math.sin(14 * b + 0.3)
        // The savanna's shoulder in the south-east, the woodland's headland in the west, the north-east's bluff.
        + 16 * bump(b, 135, 0.42)
        + 12 * bump(b, 268, 0.3)
        + 9 * bump(b, 48, 0.28)
        // The rocky headland in the north-west (the kelp's shore).
        + 9 * bump(b, 318, 0.2)
        // p5 (crater): the old volcano's seaward flank (`crater.ts`): the land reaches further out behind its rim.
        + 36 * bump(b, 327, 0.27)
        // The beach's bay in the south, the reef lagoon's in the south-west, the desert's straight east coast.
        - 9 * bump(b, 178, 0.22)
        - 13 * bump(b, 224, 0.2)
        - 8 * bump(b, 88, 0.3);
}

/**
 * v3's coast: about 250 m out (the island 1.26 times v2's across), the same kind of shoreline. No volcano's bulge (the
 * volcano is inland on the spine now); the north reaches out a little for the tundra and the cove's shoulder.
 */
/**
 * WORLD-LAYOUT growth and shape (the coordinator, 2026-12-02: the size right, "a near-perfect round blob" wrong): v3's
 * coast as a real island's. An outline about 1.5 times as long as it is wide, its long axis north-north-west to
 * south-south-east (the polar land the north end, the desert's shore the south-east), asymmetric; headlands and bays at
 * three scales (the jungle's big headland in the south-west, the desert's deep bay in the south-east, the north-east's
 * rocky point, the beach's bay in the south, the lagoon's in the west), two narrow peninsulas (a spit in the
 * south-south-west, the kelp's rocky point in the north-west), and a fractal ragged edge (three octaves round the
 * coast). Scaled to `V3_LAND_M2` of land within the coast line. Tabulated by bearing once (`V3_COAST_N` steps).
 */
const V3_LAND_M2 = 350000;
const V3_AXIS = 135 * DEG;
const V3_ASPECT = 1.75;
const V3_COAST_N = 2048;
let v3Coast: Float32Array | null = null;

/** The outline before its scale (m, about 250 across the short axis). */
function coastShapeV3(b: number): number {
    const phi = b - V3_AXIS;
    const ellipse = V3_ASPECT / Math.hypot(Math.cos(phi), V3_ASPECT * Math.sin(phi));
    // (Asymmetric: the south end broad, the north end narrower, a polar peninsula.)
    let r = 250 * ellipse * (1 + 0.05 * Math.cos(b - 220 * DEG));
    // Headlands (+) and bays (−), big to small.
    r += 58 * bump(b, 252, 0.24) // the jungle's headland, south-west
        - 92 * bump(b, 118, 0.11) - 30 * bump(b, 118, 0.3) // the desert's deep bay, south-east
        + 46 * bump(b, 42, 0.16) // the rocky point north-east
        - 30 * bump(b, 182, 0.18) // the beach's bay, south
        - 34 * bump(b, 228, 0.1) // the lagoon's bay, west-south-west
        + 22 * bump(b, 84, 0.14) // the town-facing shoulder (shore, never cliff)
        - 36 * bump(b, 290, 0.16) // the kelp's bight, west-north-west, behind its point
        + 30 * bump(b, 148, 0.12) // the desert's cape, past its bay
        // The peninsulas: a sandy spit south-south-west, a rocky point north-west.
        + 70 * bump(b, 203, 0.045)
        + 58 * bump(b, 318, 0.05);
    // The fractal edge: three octaves round the coast (a circle through the noise, so the ends meet).
    const c = Math.cos(b);
    const s = Math.sin(b);
    r += 52 * (fbm(c * 1.6 + 11, s * 1.6 - 4) - 0.5) + 26 * (fbm(c * 4.2 - 7, s * 4.2 + 2) - 0.5) + 10 * (fbm(c * 11 + 3, s * 11 + 9) - 0.5);
    // (The east coast as broken as the rest, 2026-12-02: small coves and points, and a finer ragged edge there.)
    const east = bump(b, 82, 0.5);
    r += east * (80 * (fbm(c * 7 + 23, s * 7 - 31) - 0.5) + 14 * (fbm(c * 15 - 5, s * 15 + 7) - 0.5))
        - 26 * bump(b, 60, 0.09) + 24 * bump(b, 97, 0.1) - 20 * bump(b, 110, 0.07);
    return r;
}

function v3CoastTable(): Float32Array {
    if (v3Coast) return v3Coast;
    const t = new Float32Array(V3_COAST_N);
    let area = 0;
    for (let i = 0; i < V3_COAST_N; i++) {
        t[i] = coastShapeV3((i / V3_COAST_N) * TAU);
        area += 0.5 * t[i] * t[i] * (TAU / V3_COAST_N);
    }
    const k = Math.sqrt(V3_LAND_M2 / area);
    for (let i = 0; i < V3_COAST_N; i++) t[i] *= k;
    return (v3Coast = t);
}

function coastRadiusV3(b: number): number {
    const t = v3CoastTable();
    const f = (b / TAU) * V3_COAST_N;
    const i = Math.floor(f);
    const a = t[((i % V3_COAST_N) + V3_COAST_N) % V3_COAST_N];
    const c = t[(((i + 1) % V3_COAST_N) + V3_COAST_N) % V3_COAST_N];
    return a + (c - a) * (f - i);
}

/** The polar cove (decision of 2026-11-11: its ice reaches the sea): an inlet in the north shore between two massifs. */
export let COVE = {x: 22, z: -204, rx: 40, rz: 58};
/** The ice shelf: the cove's inner reach (z past this), a little above the sea, its front ragged. */
export let ICE_FRONT_Z = -168;
export const ICE_HEIGHT = 0.75;
/** v3: the shelf stands 3–4 m over the sea, a sheer front into the cove (WORLD-ART draws the front's face). */
export const ICE_HEIGHT_V3 = 3.5;

/** The cove's ellipse distance (1 on its rim). */
export function coveDistance(x: number, z: number): number {
    // (v3: the frozen inlet bends as it runs into the land, a fjord's dog-leg, not a straight slot.)
    const bend = V3 ? 16 * Math.sin((z - COVE.z) * 0.04 + 0.6) : 0;
    return Math.hypot((x - bend - COVE.x) / COVE.rx, (z - COVE.z) / COVE.rz);
}

/**
 * Metres inside the coast (negative at sea): the radial coast with a little noise, cut by the cove. Inside the cove the
 * ice shelf counts as land (`iceShelf`), so its animals stand on it as they did on today's cove ice.
 */
export function inlandOf(x: number, z: number): {inland: number; radial: number; cove: number} {
    const b = bearingOf(x, z);
    const radial = coastRadius(b) - Math.hypot(x, z) + 3 * (fbm(x * 0.05, z * 0.05) - 0.5);
    const c = coveDistance(x, z);
    // (v3: the frozen inlet's shore as ragged as the coast's.)
    const cove = (c - 1) * 36 + 2 * (fbm(x * 0.09 + 3, z * 0.09) - 0.5) + (V3 ? coveRagged(x, z) : 0);
    return {inland: Math.min(radial, cove), radial, cove};
}

/** v3: the frozen inlet's ragged shore (m added to the cove's own distance, `inlandOf`). */
function coveRagged(x: number, z: number): number {
    return 9 * (fbm(x * 0.05 - 5, z * 0.05 + 8) - 0.5) + 4 * (fbm(x * 0.16, z * 0.16 - 3) - 0.5);
}

/** How much of the ice shelf a point in the cove is (0…1). */
export function iceShelf(x: number, z: number): number {
    // (v3: tongues and bays 15–25 m deep along the front, not a wobble on a line.)
    const front = V3
        ? ICE_FRONT_Z - 9 * Math.sin(x * 0.22 + 1.3) - 24 * (fbm(x * 0.08 + 2, 4.1) - 0.5) - 4 * (fbm(x * 0.3 + 7, 1.3) - 0.5)
        : ICE_FRONT_Z - 5 * (fbm(x * 0.08 + 7, 1.3) - 0.5) - 3 * Math.sin(x * 0.21);
    // (v3: the shelf fills the inlet to its ragged shore, not to the ellipse's smooth round.)
    if (V3) return smoothstep(front - 1.2, front + 1.2, z) * smoothstep(1.12, 0.98, coveDistance(x, z) + coveRagged(x, z) / 36);
    return smoothstep(front - 1.2, front + 1.2, z) * (coveDistance(x, z) < 1.05 ? 1 : 0);
}

/**
 * The town island lies across the strait to the east-north-east (decision 141: both islands in one world, the town
 * about 250 m off this coast at the archipelago frame's 22.5° north of east, compass 67.5°). That coast faces it as
 * shore and beach, never cliffs: the rocky coast keeps to the north-west and west.
 */
export const TOWN_SIDE_BEARING = 67.5 * DEG;

/** How much of a cliff the coast is at a bearing (the north-west's rocky shore and the west's headland; none toward the town). */
export function cliffAt(b: number, x: number, z: number): number {
    // (v3: the rocky shore under the volcano's north-west flank, the jungle's headland in the west.)
    const rocky = V3 ? Math.min(1, 1.05 * bump(b, 318, 0.55) + 0.35 * bump(b, 268, 0.25)) : Math.min(1, 1.05 * bump(b, 312, 0.62) + 0.35 * bump(b, 262, 0.25));
    const broken = smoothstep(0.32, 0.62, noise(b * 3.1 + 4, 0.5));
    const cove = smoothstep(1.7, 1.15, coveDistance(x, z));
    const townSide = smoothstep(0.55, 1.0, Math.abs(bearingDiff(b, TOWN_SIDE_BEARING)));
    return rocky * (0.35 + 0.65 * broken) * (1 - cove) * townSide;
}

// MARK: - Mountains

/** The mountain spine along the north, west to east (islands plan §2.3). */
export let SPINE: ReadonlyArray<readonly [number, number]> = [[-176, -48], [-138, -80], [-96, -100], [-52, -112], [-12, -117], [30, -112], [72, -104], [114, -86], [150, -58]];
/** The crest's height between the summits (cols), at each spine vertex. */
let CREST: readonly number[] = [10, 26, 34, 40, 36, 32, 40, 30, 12];
/** The summits: horns above the crest. */
export let SUMMITS: ReadonlyArray<{x: number; z: number; h: number; r: number; name: string}> = [
    {x: -116, z: -104, h: 46, r: 44, name: "west"},
    // (p5, crater: the high summit that stood at −58, −126 is the old volcano now, `crater.ts`.)
    {x: -14, z: -134, h: 54, r: 36, name: "cove-west"},
    {x: 64, z: -124, h: 62, r: 46, name: "cove-east"},
    {x: 118, z: -98, h: 38, r: 40, name: "east"}
];

/** `spineDistance`'s crest for the last call (load-alloc: no object a call; it is asked for at every ground point). */
let spineCrest = 0;
/** The distance to the spine's line, its crest's height there left in `spineCrest`. */
function spineDistance(x: number, z: number): number {
    let best = Infinity;
    let crest = 0;
    const cells = spineCells(SPINE)?.at(x, z);
    if (cells) {
        for (let c = 0; c < cells.length; c++) {
            const i = cells[c] + 1;
            const d = segmentDistance(x, z, SPINE[i - 1][0], SPINE[i - 1][1], SPINE[i][0], SPINE[i][1]);
            if (d < best) {
                best = d;
                crest = lerp(CREST[i - 1], CREST[i], segmentT);
            }
        }
        spineCrest = crest;
        return best;
    }
    for (let i = 1; i < SPINE.length; i++) {
        const d = segmentDistance(x, z, SPINE[i - 1][0], SPINE[i - 1][1], SPINE[i][0], SPINE[i][1]);
        if (d < best) {
            best = d;
            crest = lerp(CREST[i - 1], CREST[i], segmentT);
        }
    }
    spineCrest = crest;
    return best;
}
/** The spine's cells (`SegmentCells`), by the spine in use (the world's switch sets another). */
const spineCellsOf = new WeakMap<object, SegmentCells>();
function spineCells(spine: ReadonlyArray<readonly [number, number]>): SegmentCells | null {
    if (spine.length < 2) return null;
    let cells = spineCellsOf.get(spine);
    if (!cells) {
        cells = new SegmentCells(Float64Array.from(spine, (p) => p[0]), Float64Array.from(spine, (p) => p[1]));
        spineCellsOf.set(spine, cells);
    }
    return cells;
}

/** The mountains' height above the lowland at a point (m), before the coast eases it down. */
function massifHeight(x: number, z: number, smooth = false): number {
    const d = spineDistance(x, z);
    const crest = spineCrest;
    // Ridged noise: arêtes and gullies, stronger higher up (none for the regional height the biomes read).
    const rough = smooth ? 0.5 : 1 - Math.abs(2 * fbm(x * 0.03 + 3.1, z * 0.03 - 1.7) - 1);
    const width = (V3 ? 88 : 76) + 16 * (fbm(x * 0.011 + 8, z * 0.011) - 0.5);
    const ridge = crest * Math.pow(Math.max(0, 1 - d / width), 1.5) * (0.85 + 0.3 * rough);
    let horns = 0;
    for (const s of SUMMITS) {
        const facing = smooth ? 0.5 : 0.5 + 0.5 * Math.cos(3 * Math.atan2(z - s.z, x - s.x) + s.x * 0.37);
        const q = Math.hypot(x - s.x, z - s.z) / (s.r * (0.72 + 0.42 * facing));
        if (q < 1) horns = Math.max(horns, (s.h - crest * 0.6) * Math.pow(1 - q, 1.65) * (0.84 + 0.32 * rough));
    }
    const base = ridge + horns;
    if (smooth) return base;
    const gully = 1 - Math.abs(2 * fbm(x * 0.07 + 9, z * 0.07 - 4) - 1);
    return Math.max(0, base - 4 * gully * gully * smoothstep(8, 30, base));
}

// MARK: - Fresh water

/** The lake, in the woodland's valley below the spine; its surface (m above the sea). */
export let LAKE = {x: -62, z: -14, r: 28, level: 6};

export type RiverPoint = {x: number; z: number; level: number; width: number; depth: number};

/** The upper river: from its spring below the snowline, down the woodland's valley, into the lake. */
export let RIVER_UPPER: readonly RiverPoint[] = [
    {x: -100, z: -76, level: 21, width: 1.1, depth: 0.4},
    {x: -94, z: -62, level: 17.5, width: 1.5, depth: 0.5},
    {x: -86, z: -48, level: 13.5, width: 1.8, depth: 0.55},
    {x: -78, z: -38, level: 10, width: 2.1, depth: 0.6},
    {x: -70, z: -30, level: 7.4, width: 2.4, depth: 0.65},
    {x: -64, z: -24, level: LAKE.level, width: 2.6, depth: 0.7}
];

/** The mouth: on the south-west coast between the rainforest and the beach. */
export let MOUTH_BEARING = 204 * DEG;

/** The lower river: out of the lake, through the wetland and the floodplain, to a mangrove estuary. */
export let RIVER_LOWER: readonly RiverPoint[] = (() => {
    const mouthR = coastRadius(MOUTH_BEARING) + 12;
    const mouth = {x: Math.sin(MOUTH_BEARING) * mouthR, z: -Math.cos(MOUTH_BEARING) * mouthR};
    return [
        {x: -52, z: 8, level: LAKE.level, width: 2.8, depth: 0.8},
        {x: -46, z: 24, level: 4.6, width: 3, depth: 0.85},
        {x: -38, z: 40, level: 2.8, width: 3.3, depth: 0.9},
        {x: -30, z: 55, level: 1.35, width: 3.6, depth: 1},
        {x: -26, z: 72, level: 1.0, width: 3.8, depth: 1},
        {x: -34, z: 94, level: 0.85, width: 4, depth: 1.05},
        {x: -46, z: 116, level: 0.62, width: 4.4, depth: 1.1},
        {x: -58, z: 136, level: 0.4, width: 5, depth: 1.2},
        {x: -66, z: 152, level: 0.2, width: 6, depth: 1.3},
        {x: mouth.x * 0.94, z: mouth.z * 0.94, level: 0.05, width: 7.5, depth: 1.4},
        {x: mouth.x, z: mouth.z, level: 0, width: 9, depth: 1.6}
    ];
})();

export type RiverHit = {d: number; level: number; width: number; depth: number; along: number; upper: boolean; dx: number; dz: number; /** How fast its surface falls there (m a metre downstream). */ fall: number; /** Its valley's level: its own profile's, before the mouth comes down to the lake (`toTheLake`). */ valley: number};

/**
 * The nearest point of a reach, as numbers (load-alloc: `riverAt` is asked at every ground point, twice a reach; a hit
 * object for every segment nearer than the last, and a `{d, t}` for every segment, were most of the load's garbage).
 * The same sums in the same order as the object version was: its segment, `t`, and the length before it.
 */
type Nearest = {d: number; i: number; t: number; before: number; seg: number; length: number};
const upperNearest: Nearest = {d: Infinity, i: 0, t: 0, before: 0, seg: 0, length: 0};
const lowerNearest: Nearest = {d: Infinity, i: 0, t: 0, before: 0, seg: 0, length: 0};
/**
 * Each reach's segments, once: their ends, lengths, the length before each (summed in order, as the walk below did) and
 * their boxes. A segment whose box is no nearer than the best so far cannot be the nearest (the choice is by a strict
 * `<`), so it is skipped: the same answer to the bit, at a fraction of the cost on v3's meandering reaches (WORLD-ART).
 */
type ReachTable = {length: number; n: number; seg: Float64Array; before: Float64Array; box: Float64Array; cells: SegmentCells};
const reachTables = new WeakMap<readonly RiverPoint[], ReachTable>();
function reachTable(list: readonly RiverPoint[]): ReachTable {
    let table = reachTables.get(list);
    if (table) return table;
    const n = Math.max(list.length - 1, 0);
    const seg = new Float64Array(n);
    const before = new Float64Array(n);
    const box = new Float64Array(n * 4);
    let length = 0;
    for (let i = 1; i < list.length; i++) length += Math.hypot(list[i].x - list[i - 1].x, list[i].z - list[i - 1].z);
    let sum = 0;
    for (let i = 1; i < list.length; i++) {
        const a = list[i - 1];
        const b = list[i];
        seg[i - 1] = Math.hypot(b.x - a.x, b.z - a.z);
        before[i - 1] = sum;
        sum += seg[i - 1];
        box[(i - 1) * 4] = Math.min(a.x, b.x);
        box[(i - 1) * 4 + 1] = Math.max(a.x, b.x);
        box[(i - 1) * 4 + 2] = Math.min(a.z, b.z);
        box[(i - 1) * 4 + 3] = Math.max(a.z, b.z);
    }
    table = {length, n, seg, before, box, cells: new SegmentCells(Float64Array.from(list, (p) => p.x), Float64Array.from(list, (p) => p.z))};
    reachTables.set(list, table);
    return table;
}

function nearestOn(list: readonly RiverPoint[], x: number, z: number, total: {length: number}, out: Nearest): Nearest {
    const {length, n, seg, before, box, cells} = reachTable(list);
    total.length = length;
    out.d = Infinity;
    out.i = 0;
    out.length = length;
    const only = cells.at(x, z);
    const count = only ? only.length : n;
    for (let c = 0; c < count; c++) {
        const k = only ? only[c] : c;
        const ox = Math.max(box[k * 4] - x, 0, x - box[k * 4 + 1]);
        const oz = Math.max(box[k * 4 + 2] - z, 0, z - box[k * 4 + 3]);
        // (A millimetre's margin: rounding never skips the true nearest.)
        const reach = out.d + 1e-3;
        if (ox > reach || oz > reach || ox * ox + oz * oz > reach * reach) continue;
        const a = list[k];
        const b = list[k + 1];
        const d = segmentDistance(x, z, a.x, a.z, b.x, b.z);
        if (d < out.d) {
            out.d = d;
            out.i = k + 1;
            out.t = segmentT;
            out.before = before[k];
            out.seg = seg[k];
        }
    }
    return out;
}

/** The hit at a reach's nearest point (`level` and `fall` given: the upper reach's come down to the lake, `toTheLake`). */
function hitOf(list: readonly RiverPoint[], n: Nearest, upper: boolean, level: number, fall: number): RiverHit {
    if (!n.i) return {d: Infinity, level: 0, width: 1, depth: 0.5, along: 0, upper, dx: 0, dz: 1, fall: 0, valley: 0};
    const a = list[n.i - 1];
    const b = list[n.i];
    const t = n.t;
    return {d: n.d, level, width: lerp(a.width, b.width, t), depth: lerp(a.depth, b.depth, t), along: (n.before + t * n.seg) / n.length, upper, dx: (b.x - a.x) / n.seg, dz: (b.z - a.z) / n.seg, fall, valley: lerp(a.level, b.level, t)};
}

const upperLength = {length: 0};
const lowerLength = {length: 0};

/** The nearest point of the river (either reach): distance to its line, its surface there, its width and depth. */
export function riverAt(x: number, z: number): RiverHit {
    const upper = nearestOn(RIVER_UPPER, x, z, upperLength, upperNearest);
    const lower = nearestOn(RIVER_LOWER, x, z, lowerLength, lowerNearest);
    if (upper.d <= lower.d) {
        // (`toTheLake` of the upper reach's hit, worked out from its numbers: one object, not three.)
        if (!upper.i) return toTheLake(hitOf(RIVER_UPPER, upper, true, 0, 0));
        const a = RIVER_UPPER[upper.i - 1];
        const b = RIVER_UPPER[upper.i];
        const level = lerp(a.level, b.level, upper.t);
        const fall = (a.level - b.level) / upper.seg;
        const mouth = upperRiverMouth();
        const along = ((upper.before + upper.t * upper.seg) / upper.length) * upperLength.length;
        if (along >= mouth.along) return hitOf(RIVER_UPPER, upper, true, LAKE.level, 0);
        const k = Math.max(along / mouth.along, 0);
        return hitOf(RIVER_UPPER, upper, true, level - mouth.drop * k, fall + mouth.drop / mouth.along);
    }
    if (!lower.i) return hitOf(RIVER_LOWER, lower, false, 0, 0);
    const a = RIVER_LOWER[lower.i - 1];
    const b = RIVER_LOWER[lower.i];
    return hitOf(RIVER_LOWER, lower, false, lerp(a.level, b.level, lower.t), (a.level - b.level) / lower.seg);
}

/**
 * The upper river's mouth (lane MA3, the river mouth): its points reach the lake's level only at the last, 15 m inside the
 * lake, so its last stretch across the lake's south-west was drawn 2 to 4 m above the lake, a raised tongue of water with
 * walls (and a goose's swims there read as perches). Its surface now comes down to the lake's level by the lake's shore:
 * what it still had to fall there, spread along its whole course from its spring (left where it is) to the shore, so it
 * falls a little faster all the way (about a third of a metre a metre at most) rather than in one cascade; inside the
 * lake it is the lake. Its banks stand clear of it by its fall (`ground.ts`).
 */
let upperMouth: {along: number; drop: number} | null = null;
/** Where the upper river crosses the lake's shore (m along it from its spring) and how far its own profile is above the lake there. */
export function upperRiverMouth(): {along: number; drop: number} {
    if (upperMouth) return upperMouth;
    let before = 0;
    for (let i = 1; i < RIVER_UPPER.length; i++) {
        const a = RIVER_UPPER[i - 1];
        const b = RIVER_UPPER[i];
        const seg = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.ceil(seg / 0.25);
        for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const x = lerp(a.x, b.x, t);
            const z = lerp(a.z, b.z, t);
            if (Math.hypot(x - LAKE.x, z - LAKE.z) < lakeEdge(x, z)) return (upperMouth = {along: before + t * seg, drop: Math.max(lerp(a.level, b.level, t) - LAKE.level, 0)});
        }
        before += seg;
    }
    return (upperMouth = {along: before, drop: 0});
}
function toTheLake(hit: RiverHit): RiverHit {
    const mouth = upperRiverMouth();
    const along = hit.along * upperLength.length;
    if (along >= mouth.along) return {...hit, level: LAKE.level, fall: 0};
    const k = Math.max(along / mouth.along, 0);
    return {...hit, level: hit.level - mouth.drop * k, fall: hit.fall + mouth.drop / mouth.along};
}

/** How far along the whole river (0 at the spring, 1 at the mouth), for the rapids (the upper third) and the estuary. */
export function riverAlong(hit: RiverHit): number {
    const total = upperLength.length + lowerLength.length || 1;
    return hit.upper ? (hit.along * upperLength.length) / total : (upperLength.length + hit.along * lowerLength.length) / total;
}

/** The lake's shore (m from its middle), wandering. */
export function lakeEdge(x: number, z: number): number {
    return LAKE.r + 3 * (fbm(x * 0.07 + 2, z * 0.07 - 6) - 0.5) + 2 * Math.sin(Math.atan2(z - LAKE.z, x - LAKE.x) * 3 + 1);
}

/** The wetland's basin: a low floodplain round the lower river (0…1, 1 deep inside), its edge warped. */
export let WETLAND = {x: -30, z: 80, rx: 56, rz: 46, level: 0.95};
export function wetlandBasin(x: number, z: number, outer = 1.08, inner = 0.62): number {
    const wx = x + 16 * (fbm(x * 0.02 + 11, z * 0.02) - 0.5);
    const wz = z + 16 * (fbm(x * 0.02, z * 0.02 + 11) - 0.5);
    const e = Math.hypot((wx - WETLAND.x) / WETLAND.rx, (wz - WETLAND.z) / WETLAND.rz);
    return smoothstep(outer, inner, e);
}

// MARK: - The sea floor

/** The reef lagoon off the south-west coast: how much a bearing is the lagoon's. */
export function lagoonOf(b: number): number {
    return smoothstep(0.2, 0.75, bump(b, V3 ? 238 : 226, 0.3));
}

/** The east's drop-off (decision 53's room for whales, past the narrow shelf). */
export function dropOffOf(b: number): number {
    return bump(b, 94, 0.44);
}

/** The kelp's cold rocky shore in the north-west. */
export function kelpOf(b: number): number {
    return bump(b, V3 ? 312 : 302, 0.36);
}

/** Depth (m, positive down) of the sea floor `off` metres out from the coast. */
export function seaDepth(x: number, z: number, b: number, off: number): {depth: number; reef: number} {
    const shelf = 0.6 + 0.14 * off + 0.0026 * off * off;
    const east = dropOffOf(b);
    let depth = shelf + east * (22 * smoothstep(5, 24, off) + 52 * smoothstep(24, 72, off));
    // The lagoon: sheltered and shallow inside the reef's crest, the crest itself awash at low water, deep outside it.
    const lagoon = lagoonOf(b);
    let reef = 0;
    if (lagoon > 0) {
        const crestAt = (V3 ? 52 : 46) + 6 * (fbm(b * 9, 3.3) - 0.5) * 2;
        const inside = 1.1 + 2.9 * smoothstep(0, 18, off);
        const crest = 0.7 + 0.5 * fbm(x * 0.15, z * 0.15);
        const outside = 1.2 + 20 * smoothstep(crestAt + 4, crestAt + 22, off) + 0.002 * off * off;
        const reefDepth = off < crestAt - 6 ? inside : off < crestAt + 4 ? lerp(inside, crest, smoothstep(crestAt - 6, crestAt - 1, off)) : lerp(crest, outside, smoothstep(crestAt + 3, crestAt + 8, off));
        depth = lerp(depth, reefDepth, lagoon);
        reef = lagoon * smoothstep(1, 8, off) * (1 - smoothstep(crestAt + 10, crestAt + 20, off));
    }
    // The cove: cold water 3–12 m deep, deepest at its mouth.
    const c = coveDistance(x, z);
    if (c < 1.4) {
        const coveDepth = 2.5 + 8 * smoothstep(ICE_FRONT_Z, COVE.z - COVE.rz, z);
        depth = lerp(depth, Math.min(depth, coveDepth), smoothstep(1.4, 1, c));
    }
    depth += 0.7 * (fbm(x * 0.08, z * 0.08) - 0.5);
    return {depth: Math.min(Math.max(depth, 0.3), 110), reef};
}

// MARK: - Elevation, temperature, moisture

/**
 * The land's elevation before the water is cut in (m): a coastal plain rising inland, rolling hills (higher in the
 * west), the mountain spine, the wetland's flat basin, eased to the coast.
 */
export function elevationOf(x: number, z: number, inland: number, regional = false): number {
    if (V3) return elevationOfV3(x, z, inland, regional);
    const d = Math.max(inland, 0);
    const coastal = 0.9 + 3 * smoothstep(0, 40, d) + 3.6 * smoothstep(30, 150, d);
    const west = smoothstep(60, -130, x);
    const hillAmp = 2.5 + 9 * west * (1 - smoothstep(60, 140, z) * 0.5);
    const hills = hillAmp * smoothstep(0.34, 0.8, fbm(x * 0.012 + 40, z * 0.012 - 12));
    const massif = massifHeight(x, z, regional) * smoothstep(0, 30, d);
    // p5 (crater): the old volcano's cone and caldera (`crater.ts`).
    let e = volcanoElevation(x, z, coastal + hills + massif, inland, regional);
    // The wetland lies low and flat.
    const basin = wetlandBasin(x, z);
    if (basin > 0) e = lerp(e, 0.85 + 0.6 * fbm(x * 0.06, z * 0.06), basin * 0.95);
    return e;
}

/**
 * v3's elevation: v2's rule at v3's scale (the plain and the western hills a quarter wider, the features a quarter
 * larger), the spine and the volcano from their v3 shapes.
 */
function elevationOfV3(x: number, z: number, inland: number, regional: boolean): number {
    const d = Math.max(inland, 0);
    const coastal = 0.9 + 3 * smoothstep(0, 46, d) + 4.2 * smoothstep(36, 185, d);
    const west = smoothstep(75, -165, x);
    const hillAmp = 2.5 + 9 * west * (1 - smoothstep(75, 175, z) * 0.5);
    const hills = hillAmp * smoothstep(0.34, 0.8, fbm(x * 0.0096 + 40, z * 0.0096 - 12));
    const massif = massifHeight(x, z, regional) * smoothstep(0, 34, d);
    // The polar north's relief (2026-12-02): rocky ridges and knolls between snowfields, eased to the coast and the inlet.
    const north = smoothstep(-225, -275, z);
    let polar = 0;
    if (north > 0) {
        const ridge = 1 - Math.abs(2 * fbm(x * 0.017 + 13, z * 0.017 - 6) - 1);
        polar = north * smoothstep(0, 40, d) * (13 * ridge * ridge * ridge + 5 * fbm(x * 0.05 - 2, z * 0.05 + 4));
    }
    let e = volcanoElevation(x, z, coastal + hills + massif + polar, inland, regional);
    const basin = wetlandBasin(x, z);
    if (basin > 0) e = lerp(e, 0.85 + 0.6 * fbm(x * 0.05, z * 0.05), basin * 0.95);
    return e;
}

/** Temperature (about 0 icy, 1 tropical): cooler to the north and with height, coldest by the cove's ice. */
export function temperatureOf(x: number, z: number, elevation: number): number {
    if (V3) return temperatureOfV3(x, z, elevation);
    const north = smoothstep(200, -210, z);
    const cove = Math.exp(-((x - COVE.x) ** 2 + (z - (COVE.z + 44)) ** 2) / (100 * 100));
    return 1.02 - 0.4 * north - elevation / 95 - 0.45 * cove + 0.06 * (fbm(x * 0.018 + 5, z * 0.018 + 3) - 0.5);
}

/**
 * Moisture (0 dry, 1 wet): the wet west and south-west (the sea wind), the rain shadow east of the spine, wetter by the
 * river, the lake and the wetland.
 */
export function moistureOf(x: number, z: number, river: RiverHit): number {
    if (V3) return moistureOfV3(x, z, river);
    const westEast = 0.6 - 0.44 * Math.max(-1, Math.min(1, x / 175));
    const southWest = 0.1 * smoothstep(-20, -150, x) * smoothstep(-30, 120, z);
    const shadow = 0.2 * smoothstep(-20, 90, x) * smoothstep(30, -110, z) + 0.1 * smoothstep(95, 155, x);
    const lakeNear = 0.18 * Math.exp(-Math.max(Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r, 0) / 30);
    const riverNear = 0.2 * Math.exp(-river.d / 22) * (river.upper ? 0.6 : 1);
    const wet = 0.2 * wetlandBasin(x, z);
    return westEast + southWest - shadow + lakeNear + riverNear + wet + 0.08 * (fbm(x * 0.016 - 7, z * 0.016 + 2) - 0.5);
}

/**
 * v3's temperature: by latitude in two gentle steps, the south warm to z ≈ 0, a temperate belt (about 0.68) across the
 * middle from the lake to the spine's south face, the cold north past the spine (the tundra under about 0.36 north of
 * z ≈ −200); the warm south reaches up to 84 m further north in the wet west (the jungle's room: the west range is below the
 * snow). Its steepest
 * fall on land is under 0.06 in 10 m: a hot zone (the jungle, the savanna, the desert: t over about 0.72) and a cold one
 * (the tundra, the cove) are never nearer than the two steps' width, about 140 m.
 */
function temperatureOfV3(x: number, z: number, elevation: number): number {
    // (The warm south reaches further north in the wet west, where the volcano's snow is furthest: the jungle's room.)
    const west = -84 * smoothstep(-95, -205, x);
    const south = smoothstep(78 + west, -32 + west, z);
    // (And the cold edge further north there too, so the gap between them stays.)
    const north = smoothstep(-90 + 0.5 * west, -235 + 0.5 * west, z);
    const cove = Math.exp(-((x - COVE.x) ** 2 + (z - COVE.z) ** 2) / (70 * 70));
    // (No height term: the cold of the heights is the mountains' zone and the snow line's; a height term made an edge
    // wherever the ground is steep, the falls' headwall 0.08 in 10 m.)
    void elevation;
    // (The polar north past the tundra colder still: snow lies there, `render/ground.ts`, 2026-12-02. 6271528c deepened it
    // 0.17 → 0.27 over the same 70 m and the ragged edge steepened to 0.086 per 10 m; the same fall now over 110 m keeps
    // the rule above, under 0.06.)
    const polar = smoothstep(-250 + 0.5 * west, -360 + 0.5 * west, z + 18 * (fbm(x * 0.02 - 3, z * 0.02 + 5) - 0.5));
    return 0.98 - 0.3 * south - 0.36 * north - 0.05 * cove - 0.27 * polar + 0.03 * (fbm(x * 0.012 + 5, z * 0.012 + 3) - 0.5);
}

/**
 * v3's moisture: wet in the west and south-west (the jungle), the rain shadow in the east, driest in the south-east by
 * the sea (the desert), wetter by the river, the lake and the wetland.
 */
function moistureOfV3(x: number, z: number, river: RiverHit): number {
    const westEast = 0.62 - 0.36 * Math.max(-1, Math.min(1, x / 200));
    const jungle = 0.12 * smoothstep(-40, -180, x) * smoothstep(-20, 120, z);
    const desert = 0.36 * smoothstep(10, 150, x) * smoothstep(10, 160, z);
    const lakeNear = 0.18 * Math.exp(-Math.max(Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r, 0) / 36);
    const riverNear = 0.2 * Math.exp(-river.d / 26) * (river.upper ? 0.6 : 1);
    const wet = 0.2 * wetlandBasin(x, z);
    // (Broad wandering noise at two scales: the biomes' borders irregular, never a straight diagonal, 2026-12-02.)
    return westEast + jungle - desert + lakeNear + riverNear + wet + 0.08 * (fbm(x * 0.013 - 7, z * 0.013 + 2) - 0.5) + 0.2 * (fbm(x * 0.0065 + 21, z * 0.0065 - 13) - 0.5) + 0.08 * (fbm(x * 0.03 - 2, z * 0.03 + 17) - 0.5);
}

// MARK: - The layouts

const V2_SHAPES = {COVE, ICE_FRONT_Z, SPINE, CREST, SUMMITS, LAKE, RIVER_UPPER, MOUTH_BEARING, RIVER_LOWER, WETLAND};

/** v3's lake, in the central valley below the volcano's falls; its river from the plunge pool (`crater.ts`). */
const V3_LAKE = {x: -50, z: -10, r: 31, level: 6};
const V3_SHAPES: typeof V2_SHAPES = {
    // (The shape, 2026-12-02: a frozen inlet in the polar north-west, a long narrow arm of the sea running south into
    // the land, its inner half the ice shelf.)
    COVE: {x: -84, z: -300, rx: 26, rz: 64},
    ICE_FRONT_Z: -298,
    // The spine, west to east across the north; its middle is the volcano (`crater.ts` CRATER at −20, −172).
    SPINE: [[-236, -66], [-196, -104], [-146, -136], [-88, -160], [-20, -172], [46, -166], [106, -150], [162, -124], [214, -88]],
    // (The west range below the snow line, ≤ 47 m: the jungle comes up to its foot.)
    CREST: [8, 20, 28, 34, 52, 46, 42, 30, 12],
    SUMMITS: [
        // (The west summit below the snow: the jungle's side of the range is alpine meadow, not snow.)
        {x: -150, z: -140, h: 20, r: 48, name: "west"},
        {x: 112, z: -156, h: 58, r: 50, name: "east"},
        {x: 176, z: -122, h: 34, r: 42, name: "far-east"}
    ],
    LAKE: V3_LAKE,
    // (Made by `meanderV3` from `UPPER_COURSE_V3` as the layout is chosen: it needs v3's ground.)
    RIVER_UPPER: [],
    MOUTH_BEARING: 212 * DEG,
    RIVER_LOWER: [],
    WETLAND: {x: -80, z: 104, rx: 62, rz: 50, level: 0.95}
};

/**
 * WORLD-ART (the owner, 2026-12-02: "bottom of waterfall looks real bad"; WORLD-WILD: "the river from the lake to the
 * south-west coast is a dead-straight line"). v3's river is drawn from a course (its line through the valley, its
 * half-width, its depth, how far it may swing and how long its bends are) by `meanderV3`: the line is bent into
 * meanders (none at the ends, so it leaves the pool and enters the lake and the sea where the course says), and every
 * point's water stands a little under the ground's own height there, falling all the way: the channel is cut into the
 * valley floor, never carried on banks over it (v3 first drew the upper river 3–6 m over its valley, on walls).
 *
 * The upper river leaves the plunge pool as wide as the stream that comes over the lip at the breach (about 12 m), runs
 * a short rapid where it narrows, then swings down the valley to the lake. The lower river swings wider through the
 * floodplain, with a wide slow reach before the wetland and gravel bars on the inside of two bends (`RIVER_BARS`).
 */
type CoursePoint = {x: number; z: number; width: number; depth: number; /** Its bends' swing either side (m). */ swing: number; /** A bend's length, crest to crest (m). */ wave: number; /** m under the ground. */ cut: number};

const UPPER_COURSE_V3: readonly CoursePoint[] = [
    {x: -36.6, z: -115.6, width: 6, depth: 0.7, swing: 0, wave: 50, cut: 0.6},
    {x: -35.2, z: -106, width: 4, depth: 0.6, swing: 2, wave: 50, cut: 0.9},
    {x: -34, z: -94, width: 3.4, depth: 0.6, swing: 5, wave: 52, cut: 1.1},
    {x: -36, z: -80, width: 3.4, depth: 0.62, swing: 7, wave: 56, cut: 1.1},
    {x: -42, z: -64, width: 3.6, depth: 0.65, swing: 7, wave: 56, cut: 1},
    {x: -47, z: -50, width: 4.2, depth: 0.7, swing: 3, wave: 56, cut: 0.9},
    {x: -49, z: -38, width: 4.4, depth: 0.72, swing: 0, wave: 56, cut: 0.8}
];

function lowerCourseV3(): CoursePoint[] {
    const mouthR = coastRadiusV3(V3_SHAPES.MOUTH_BEARING) + 12;
    const mouth = {x: Math.sin(V3_SHAPES.MOUTH_BEARING) * mouthR, z: -Math.cos(V3_SHAPES.MOUTH_BEARING) * mouthR};
    return [
        {x: -44, z: 24, width: 3.4, depth: 0.8, swing: 0, wave: 70, cut: 0.6},
        {x: -48, z: 40, width: 3.4, depth: 0.85, swing: 6, wave: 70, cut: 0.8},
        // The wide slow reach: a long straight pool before the floodplain.
        {x: -54, z: 54, width: 6.5, depth: 1.25, swing: 2, wave: 90, cut: 0.7},
        {x: -61, z: 66, width: 6.5, depth: 1.25, swing: 2, wave: 90, cut: 0.7},
        {x: -72, z: 86, width: 4, depth: 1, swing: 14, wave: 84, cut: 0.6},
        {x: -84, z: 108, width: 4.2, depth: 1.05, swing: 17, wave: 88, cut: 0.5},
        {x: -96, z: 132, width: 4.6, depth: 1.1, swing: 15, wave: 88, cut: 0.4},
        {x: -108, z: 156, width: 5.2, depth: 1.2, swing: 9, wave: 80, cut: 0.35},
        {x: -118, z: 180, width: 6.2, depth: 1.3, swing: 3, wave: 80, cut: 0.25},
        // (The growth: on through the new coastal ring, swinging still.)
        {x: (-118 + mouth.x * 0.94) / 2, z: (180 + mouth.z * 0.94) / 2, width: 6.8, depth: 1.35, swing: 8, wave: 84, cut: 0.2},
        {x: mouth.x * 0.94, z: mouth.z * 0.94, width: 7.8, depth: 1.4, swing: 0, wave: 80, cut: 0.1},
        {x: mouth.x, z: mouth.z, width: 9.5, depth: 1.6, swing: 0, wave: 80, cut: 0}
    ];
}

/** A gravel bar: an ellipse of shingle a hand over the water, on the inside of a bend (m; `along` its long axis). */
export type RiverBar = {x: number; z: number; long: number; short: number; dx: number; dz: number; level: number};
/** v3's gravel bars (none on v2), and which reach's bends hold one (index of the bend's crest, counted from the source). */
export let RIVER_BARS: readonly RiverBar[] = [];

/**
 * A course bent into meanders and levelled to its ground: points every 4 m, each swung off the course's line by a sine
 * of its swing and wave (eased to nothing at both ends), its level the ground's height there less the course's cut,
 * never rising downstream, from `top` at the source to `bottom` at the end. Returns the bends' crests too (for bars).
 */
function meanderV3(course: readonly CoursePoint[], top: number, bottom: number, phase: number, maxFall: number): {points: RiverPoint[]; crests: Array<{i: number; side: number}>} {
    // The course's line resampled every 4 m (its fields lerped).
    const line: Array<CoursePoint & {s: number; nx: number; nz: number}> = [];
    let total = 0;
    const lengths: number[] = [0];
    for (let i = 1; i < course.length; i++) lengths.push((total += Math.hypot(course[i].x - course[i - 1].x, course[i].z - course[i - 1].z)));
    const steps = Math.max(2, Math.round(total / 4));
    let seg = 1;
    for (let k = 0; k <= steps; k++) {
        const s = (k / steps) * total;
        while (seg < course.length - 1 && lengths[seg] < s) seg++;
        const a = course[seg - 1];
        const b = course[seg];
        const t = Math.min(Math.max((s - lengths[seg - 1]) / Math.max(lengths[seg] - lengths[seg - 1], 1e-6), 0), 1);
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        line.push({x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), width: lerp(a.width, b.width, t), depth: lerp(a.depth, b.depth, t), swing: lerp(a.swing, b.swing, t), wave: lerp(a.wave, b.wave, t), cut: lerp(a.cut, b.cut, t), s, nx: -(b.z - a.z) / l, nz: (b.x - a.x) / l});
    }
    // The bends: the phase advances by the local wave, so a bend's length follows the course's.
    const points: RiverPoint[] = [];
    const crests: Array<{i: number; side: number}> = [];
    let angle = phase;
    let last = 0;
    for (let k = 0; k < line.length; k++) {
        const p = line[k];
        if (k) angle += ((p.s - line[k - 1].s) / p.wave) * Math.PI * 2;
        const ease = smoothstep(0, 14, p.s) * smoothstep(total, total - 14, p.s);
        const off = p.swing * ease * Math.sin(angle);
        const x = p.x + p.nx * off;
        const z = p.z + p.nz * off;
        const ground = elevationOfV3(x, z, inlandOf(x, z).inland, false);
        const level = k === 0 ? top : k === line.length - 1 ? bottom : Math.max(Math.min(ground - p.cut, points[k - 1].level), bottom);
        points.push({x, z, level, width: p.width, depth: p.depth});
        // A crest: where the swing turns back (the sine's peak), on a reach that swings far enough to hold a bar.
        const s = Math.sin(angle);
        if (Math.abs(s) > 0.98 && p.swing * ease > 8 && k - last > 4) {
            crests.push({i: k, side: Math.sign(s)});
            last = k;
        }
    }
    // No step steeper than `maxFall` (m a metre): where the ground drops faster (the wetland basin's rim, the pool's
    // bank) the river cuts back into the ground above it, a gully easing down to the step, not a cliff in its bed.
    for (let k = points.length - 2; k > 0; k--) {
        const run = Math.hypot(points[k + 1].x - points[k].x, points[k + 1].z - points[k].z);
        points[k] = {...points[k], level: Math.min(points[k].level, points[k + 1].level + maxFall * run)};
    }
    return {points, crests};
}

function riverV3(): void {
    const upper = meanderV3(UPPER_COURSE_V3, PLUNGE_POOL_LEVEL_V3 - 0.2, V3_LAKE.level, 0.6, 0.4);
    const lower = meanderV3(lowerCourseV3(), V3_LAKE.level, 0, 2.1, 0.09);
    V3_SHAPES.RIVER_UPPER = upper.points;
    V3_SHAPES.RIVER_LOWER = lower.points;
    // Bars on the inside of the lower river's first two big bends: the side the line swings away from. The river is
    // widened there (the bar takes the inside of its bed; the water keeps the outside, the deep pool of the bend).
    const bars: RiverBar[] = [];
    for (const {i, side} of lower.crests.slice(0, 2)) {
        const p = lower.points[i];
        const a = lower.points[i - 1];
        const b = lower.points[i + 1];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const dx = (b.x - a.x) / l;
        const dz = (b.z - a.z) / l;
        // (The line's normal, toward the side it swung to; the inside of the bend is the other side.)
        const inside = -side;
        const nx = -dz * inside;
        const nz = dx * inside;
        for (let k = i - 3; k <= i + 3; k++) {
            const q = lower.points[k];
            if (q) lower.points[k] = {...q, width: q.width * (1 + 0.7 * (1 - Math.abs(k - i) / 4))};
        }
        bars.push({x: p.x + nx * p.width * 0.85, z: p.z + nz * p.width * 0.85, long: p.width * 3.2, short: p.width * 0.95, dx, dz, level: p.level});
    }
    V3_BARS = bars;
}
let V3_BARS: readonly RiverBar[] = [];

onWildLayout((layout) => {
    V3 = layout === "v3";
    const shapes = V3 ? V3_SHAPES : V2_SHAPES;
    // (v3's river is levelled to v3's ground: worked out once the rest of v3's shapes are in place.)
    ({COVE, ICE_FRONT_Z, SPINE, CREST, SUMMITS, LAKE, MOUTH_BEARING, WETLAND} = shapes);
    if (V3 && !V3_SHAPES.RIVER_LOWER.length) riverV3();
    ({RIVER_UPPER, RIVER_LOWER} = shapes);
    RIVER_BARS = V3 ? V3_BARS : [];
    upperMouth = null;
});
