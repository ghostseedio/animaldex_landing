/**
 * WORLD-TOWN (v3, docs/ark/world-layout/PLAN.md §3.2; the owner's spacing, 2026-12-02): the zoo's grid, in the town's
 * spread frame (`spread.ts`). Five rows of enclosures between three visitor paths running west from the spine
 * (`zoo_a`, `zoo_b`, `zoo_c`, and a south walk `zoo_d` behind the first row) and two keepers' paths behind the
 * back-to-back rows (`zoo_keep_1`, `zoo_keep_2`), the spine on the east, the west path on the zoo's lobe; every plot
 * `w` along its path and `d` back from it.
 *
 *   z  13.5  the gardens' back fences (the high street's homes) ── zoo_d (5 m) ──
 *            R1  the aquarium's hall, the savanna paddocks, two spares (fronts on zoo_a)
 *        ──  zoo_a (5 m, winding) ──
 *            R2  bears and wolves, big cats (the raptor and owl flights), a spare
 *        ──  zoo_keep_1 (3 m) ──
 *            R3  hoofstock (the walkabout row), the primate houses
 *        ──  zoo_b (5 m, winding) ──
 *            R4  reptiles, penguins, nocturnal, insects, the children's farm
 *        ──  zoo_keep_2 (3 m) ──
 *            R5  the aviaries, small mammals (fronts on zoo_c)
 *        ──  zoo_c (5 m, winding) ──  z -214.5; the safari's southern habitats from z -225
 *
 * A row is a band: no plot's fence leaves it. A visitor path winds (`ZOO_V3_PATH.wind` either way) down a verge 5 m
 * wide each side, so two rows across it are 15 m apart, fence to fence, and never less than 3.2 m from its edge; a
 * keepers' path has 4.5 m of verge each side (12 m between the rows' backs). Along a row, 12 m and more between plots
 * (`plan.ts` MIN_APART.zoo), each gap a planted island. Pure numbers (the spread aside): `dome.ts` reads the south
 * walk's line.
 */

import {S} from "@/ark-scene/islands/town/spread";

export const ZOO_V3_PATH = {visitor: 5, keeper: 3, verge: 5, keeperVerge: 4.5, back: 4, wind: 1.8} as const;
/** Along every row, fence to fence (m). */
export const ZOO_V3_GAP = 12;

/** The spine (x), the west path (x) and the zoo's south edge (the gardens' fences, z). */
export const ZOO_V3_FRAME = {spine: S(-66), west: S(-322), south: S(11)} as const;

/**
 * Row depths (m), south to north. (The coordinator, 2026-12-02, "grow the zoo frame": 3 m deeper than the plots
 * need, for their setbacks and turns within the band; the safari moved 25 m north for it, `safari.ts` SAFARI_NORTH.)
 */
export const ZOO_V3_DEPTHS = [48, 33, 31, 27, 23] as const;

/**
 * Each corridor's verges this much wider each side (m) than the paths' own (`ZOO_V3_PATH`): what the rows either side
 * of it may bow towards each other (`zooWarp`), with the 12 m between plots and a path's 3.2 m off a fence kept.
 */
const EXTRA = {zooA: 1, keep1: 2, zooB: 1, keep2: 2} as const;
/** North of zoo_c, the margin its bow takes back to the straight edge (m). */
export const ZOO_V3_BOW_MARGIN = 8;

function stack() {
    const P = ZOO_V3_PATH;
    const [d1, d2, d3, d4, d5] = ZOO_V3_DEPTHS;
    const zooD = ZOO_V3_FRAME.south - P.visitor / 2 - 0.5;
    const r1Back = zooD - P.visitor / 2 - P.back;
    const r1Front = r1Back - d1;
    const zooA = r1Front - P.verge - EXTRA.zooA - P.visitor / 2;
    const r2Front = zooA - P.visitor / 2 - P.verge - EXTRA.zooA;
    const r2Back = r2Front - d2;
    const keep1 = r2Back - P.keeperVerge - EXTRA.keep1 - P.keeper / 2;
    const r3Back = keep1 - P.keeper / 2 - P.keeperVerge - EXTRA.keep1;
    const r3Front = r3Back - d3;
    const zooB = r3Front - P.verge - EXTRA.zooB - P.visitor / 2;
    const r4Front = zooB - P.visitor / 2 - P.verge - EXTRA.zooB;
    const r4Back = r4Front - d4;
    const keep2 = r4Back - P.keeperVerge - EXTRA.keep2 - P.keeper / 2;
    const r5Back = keep2 - P.keeper / 2 - P.keeperVerge - EXTRA.keep2;
    const r5Front = r5Back - d5;
    const zooC = r5Front - P.verge - P.visitor / 2;
    return {zooD, zooA, keep1, zooB, keep2, zooC, north: zooC - P.visitor / 2, rows: {r1Back, r1Front, r2Front, r2Back, r3Back, r3Front, r4Front, r4Back, r5Back, r5Front}};
}

/** The paths' middle lines (z) and each row's front and back edges (z). */
export const ZOO_V3_Z = stack();

/**
 * WORLD-TOWN (the coordinator, 2026-12-02: "S-curves, not one gentle arch: alternate the bow per row, up to ±15 m"):
 * the zoo's grid bent, none at the west path and the spine (their junctions square). Each row moves north by its own
 * curve, an arch and an S across the zoo (`ROW_BOW`: the arch's crown, the S's swing, m), as a whole: its plots moved
 * and turned with it, never sheared. Between two rows the bend changes across the corridor only, and two rows come
 * nearer than their straight places by at most their corridor's extra verges (`EXTRA`) and the paths' own slack:
 * every plot still 12 m from the next, every path 3.2 m and more off a fence. The south walk and the north margin's
 * edge stay straight; only northwards from the gardens (the first row stays straight).
 */
const ROW_BOW: ReadonlyArray<{arch: number; swing: number}> = [
    {arch: 0, swing: 0},
    {arch: 8, swing: 5},
    {arch: 12, swing: -1},
    {arch: 14, swing: 4},
    {arch: 12, swing: 2}
];

const SPAN = ZOO_V3_FRAME.spine - ZOO_V3_FRAME.west;
const along = (x: number) => Math.min(Math.max((x - ZOO_V3_FRAME.west) / SPAN, 0), 1);
/** A row's move north at `x` (m). */
function rowBow(row: number, x: number): number {
    // (Both flat at the ends, so the plots at a row's ends stand square to the spine and the west path: the arch
    // sin²(πt), the S sin(2πt)·sin(πt) scaled to a swing of 1.)
    const t = along(x);
    const s = Math.sin(Math.PI * t);
    return ROW_BOW[row].arch * s * s + (ROW_BOW[row].swing * Math.sin(2 * Math.PI * t) * s) / 0.7698;
}

/** The bend's anchors, south to north: each row's front and back (its own curve), the straight south walk and north edge. */
const ANCHORS: ReadonlyArray<{z: number; row: number}> = (() => {
    const R = ZOO_V3_Z.rows;
    return [
        {z: ZOO_V3_Z.zooD, row: -1},
        {z: R.r1Back, row: 0},
        {z: R.r1Front, row: 0},
        {z: R.r2Front, row: 1},
        {z: R.r2Back, row: 1},
        {z: R.r3Back, row: 2},
        {z: R.r3Front, row: 2},
        {z: R.r4Front, row: 3},
        {z: R.r4Back, row: 3},
        {z: R.r5Back, row: 4},
        {z: R.r5Front, row: 4},
        {z: ZOO_V3_Z.north, row: 4},
        {z: ZOO_V3_Z.north - ZOO_V3_BOW_MARGIN, row: -1}
    ];
})();

/** The bend at a point of the grid's frame (m north): its row's own, or between two rows' across a corridor. */
function bend(x: number, z: number): number {
    const at = (a: {row: number}) => (a.row < 0 ? 0 : rowBow(a.row, x));
    if (z >= ANCHORS[0].z) return 0;
    for (let i = 1; i < ANCHORS.length; i++) {
        const a = ANCHORS[i - 1];
        const b = ANCHORS[i];
        if (z >= b.z) {
            const t = a.z === b.z ? 1 : (z - a.z) / (b.z - a.z);
            return at(a) + (at(b) - at(a)) * t;
        }
    }
    return 0;
}

/** A point of the grid's frame where the bent zoo puts it (z; x stays). */
export function zooWarp(x: number, z: number): number {
    return z - bend(x, z);
}

/** The bent rows' heading at a point (rad, added to a plot's turn). */
export function zooWarpTurn(x: number, z: number): number {
    const h = 0.5;
    return Math.atan((zooWarp(x + h, z) - zooWarp(x - h, z)) / (2 * h));
}
