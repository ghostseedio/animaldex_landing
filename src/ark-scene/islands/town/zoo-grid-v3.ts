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

/** Row depths (m), south to north. */
export const ZOO_V3_DEPTHS = [47, 32, 30, 26, 22] as const;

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
    const keep2 = r4Back - P.keeperVerge - P.keeper / 2;
    const r5Back = keep2 - P.keeper / 2 - P.keeperVerge;
    const r5Front = r5Back - d5;
    const zooC = r5Front - P.verge - P.visitor / 2;
    return {zooD, zooA, keep1, zooB, keep2, zooC, north: zooC - P.visitor / 2, rows: {r1Back, r1Front, r2Front, r2Back, r3Back, r3Front, r4Front, r4Back, r5Back, r5Front}};
}

/** The paths' middle lines (z) and each row's front and back edges (z). */
export const ZOO_V3_Z = stack();
