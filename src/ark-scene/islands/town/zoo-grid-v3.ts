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
export const ZOO_V3_DEPTHS = [50, 35, 33, 29, 25] as const;

/** keep_2's verges this much wider each side (m): the rows either side of it bow apart by 4 m less (`zooWarp`). */
const KEEP2_EXTRA = 2;
/** North of zoo_c, the margin its bow takes back to the straight edge (m). */
export const ZOO_V3_BOW_MARGIN = 6;

function stack() {
    const P = ZOO_V3_PATH;
    const [d1, d2, d3, d4, d5] = ZOO_V3_DEPTHS;
    const zooD = ZOO_V3_FRAME.south - P.visitor / 2 - 0.5;
    const r1Back = zooD - P.visitor / 2 - P.back;
    const r1Front = r1Back - d1;
    const zooA = r1Front - P.verge - P.visitor / 2;
    const r2Front = zooA - P.visitor / 2 - P.verge;
    const r2Back = r2Front - d2;
    const keep1 = r2Back - P.keeperVerge - P.keeper / 2;
    const r3Back = keep1 - P.keeper / 2 - P.keeperVerge;
    const r3Front = r3Back - d3;
    const zooB = r3Front - P.verge - P.visitor / 2;
    const r4Front = zooB - P.visitor / 2 - P.verge;
    const r4Back = r4Front - d4;
    const keep2 = r4Back - P.keeperVerge - KEEP2_EXTRA - P.keeper / 2;
    const r5Back = keep2 - P.keeper / 2 - P.keeperVerge - KEEP2_EXTRA;
    const r5Front = r5Back - d5;
    const zooC = r5Front - P.verge - P.visitor / 2;
    return {zooD, zooA, keep1, zooB, keep2, zooC, north: zooC - P.visitor / 2, rows: {r1Back, r1Front, r2Front, r2Back, r3Back, r3Front, r4Front, r4Back, r5Back, r5Front}};
}

/** The paths' middle lines (z) and each row's front and back edges (z). */
export const ZOO_V3_Z = stack();

/**
 * WORLD-TOWN (the coordinator, 2026-12-02: "bow the rows ±10 m into real curving paths"): the zoo's grid bowed north
 * in one long arch, none at the west path and the spine (the paths there straight, their junctions square). Each row
 * bows as a whole by its own amount (`BOW` m at the arch's crown), so its plots are moved and turned with it, never
 * sheared; the amount changes only across the paths' corridors, each corridor wider by what it gives up (keep_2's
 * verges, the north margin) or wider still: zoo_a 3, keep_1 8, zoo_b 10, keep_2 8, zoo_c 6.
 */
const BOW: ReadonlyArray<[number, number]> = (() => {
    const R = ZOO_V3_Z.rows;
    const out: Array<[number, number]> = [
        [R.r1Back, 0],
        [R.r1Front, 0],
        [R.r2Front, 6],
        [R.r2Back, 6],
        [R.r3Back, 10],
        [R.r3Front, 10],
        [R.r4Front, 10],
        [R.r4Back, 10],
        [R.r5Back, 6],
        [R.r5Front, 6],
        [ZOO_V3_Z.north, 6],
        [ZOO_V3_Z.north - ZOO_V3_BOW_MARGIN, 0]
    ];
    return out.sort((a, b) => a[0] - b[0]);
})();

/** The bow's amount at `z` (m, the grid's own frame): constant across a row, linear across a corridor. */
function bowAmount(z: number): number {
    if (z <= BOW[0][0]) return BOW[0][1];
    for (let i = 1; i < BOW.length; i++) {
        if (z <= BOW[i][0]) {
            const [z0, a0] = BOW[i - 1];
            const [z1, a1] = BOW[i];
            return z1 === z0 ? a1 : a0 + ((a1 - a0) * (z - z0)) / (z1 - z0);
        }
    }
    return BOW[BOW.length - 1][1];
}

const SPAN = ZOO_V3_FRAME.spine - ZOO_V3_FRAME.west;
const along = (x: number) => Math.min(Math.max((x - ZOO_V3_FRAME.west) / SPAN, 0), 1);

/** A point of the grid's frame where the bowed zoo puts it (z; x stays). */
export function zooWarp(x: number, z: number): number {
    return z - bowAmount(z) * Math.sin(Math.PI * along(x));
}

/** The bowed rows' heading at a point (rad, added to a plot's turn): their slope there. */
export function zooWarpTurn(x: number, z: number): number {
    const t = along(x);
    if (t <= 0 || t >= 1) return 0;
    return Math.atan(-bowAmount(z) * (Math.PI / SPAN) * Math.cos(Math.PI * t));
}
