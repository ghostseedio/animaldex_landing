/**
 * WORLD-TOWN (v3, docs/ark/world-layout/PLAN.md §3.2): the zoo's grid. Five rows of enclosures between three visitor
 * paths running west from the spine (the old zoo's three, `zoo_a`, `zoo_b`, `zoo_c`, and a south walk `zoo_d` behind
 * the first row) and two keepers' paths behind the back-to-back rows (`zoo_keep_1`, `zoo_keep_2`), the spine on the
 * east, the west path on the zoo's new ground; every plot `w` along its path and `d` back from it.
 *
 *   z  11.0  the gardens' back fences (the high street's homes) ── zoo_d (5 m) ──
 *            R1  the aquarium's hall (8 m clear), the savanna paddocks, the first spare (fronts on zoo_a)
 *        ──  zoo_a (5 m) ──
 *            R2  bears and wolves, big cats (the raptor and owl flights), the second spare
 *        ──  zoo_keep_1 (3 m) ──
 *            R3  hoofstock (the walkabout row), the primate houses
 *        ──  zoo_b (5 m) ──
 *            R4  reptiles, penguins, nocturnal, insects, the children's farm
 *        ──  zoo_keep_2 (3 m) ──
 *            R5  the aviaries, small mammals (fronts on zoo_c)
 *        ──  zoo_c (5 m) ──  z -176.6; the safari's southern habitats from z -184
 *
 * Plots stand 0.4 m off a visitor path's edge and 0.55 m off a keepers' path's, so the two rows either side of a
 * keepers' path are 4.1 m apart, fence to fence; side by side along a row, 4 m (the hall: 8 m). Pure numbers, nothing
 * imported (`dome.ts` reads the south walk's line).
 */

export const ZOO_V3_PATH = {visitor: 5, keeper: 3, front: 0.4, back: 0.55} as const;
/** Along every row, fence to fence (m: 4, and a hair for rounding); the aquarium's hall keeps 8 m clear all round. */
export const ZOO_V3_GAP = 4.05;
export const ZOO_V3_HALL_CLEAR = 8;

/** The spine (x), the west path (x) and the zoo's south edge (the gardens' fences, z). */
export const ZOO_V3_FRAME = {spine: -66, west: -310, south: 11.0} as const;

/** Row depths (m), south to north. */
export const ZOO_V3_DEPTHS = [47, 32, 30, 26, 22] as const;

function stack() {
    const P = ZOO_V3_PATH;
    const [d1, d2, d3, d4, d5] = ZOO_V3_DEPTHS;
    const zooD = ZOO_V3_FRAME.south - P.visitor / 2;
    const r1Back = zooD - P.visitor / 2 - P.front;
    const r1Front = r1Back - d1;
    const zooA = r1Front - P.front - P.visitor / 2;
    const r2Front = zooA - P.visitor / 2 - P.front;
    const r2Back = r2Front - d2;
    const keep1 = r2Back - P.back - P.keeper / 2;
    const r3Back = keep1 - P.keeper / 2 - P.back;
    const r3Front = r3Back - d3;
    const zooB = r3Front - P.front - P.visitor / 2;
    const r4Front = zooB - P.visitor / 2 - P.front;
    const r4Back = r4Front - d4;
    const keep2 = r4Back - P.back - P.keeper / 2;
    const r5Back = keep2 - P.keeper / 2 - P.back;
    const r5Front = r5Back - d5;
    const zooC = r5Front - P.front - P.visitor / 2;
    return {zooD, zooA, keep1, zooB, keep2, zooC, north: zooC - P.visitor / 2, rows: {r1Back, r1Front, r2Front, r2Back, r3Back, r3Front, r4Front, r4Back, r5Back, r5Front}};
}

/** The paths' middle lines (z) and each row's front and back edges (z). */
export const ZOO_V3_Z = stack();
