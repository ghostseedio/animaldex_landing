/**
 * PERF audit 12-05 (phone first animal): the wild island's nearest-segment loops (`riverAt`'s reaches, the spine under
 * `elevationOf`) run over a 16 m cell's candidate segments only (`SegmentCells` in islands/wild/fields.ts). The answers
 * must be the full loops' to the bit, in every world, everywhere: on cell edges and corners, on the river's own points,
 * far out at sea.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {setArkWorld, type ArkWorldId} from "@/ark-scene/world";
import {elevationOf, inlandOf, riverAt, RIVER_LOWER, RIVER_UPPER, setSegmentCellsForTest} from "@/ark-scene/islands/wild/fields";

function points(): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    let seed = 12345;
    const next = () => {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        return seed / 4294967296;
    };
    for (let i = 0; i < 6000; i++) out.push([(next() - 0.5) * 1400, (next() - 0.5) * 1400]);
    // Cell edges and corners (16 m), and halfway between.
    for (let x = -320; x <= 320; x += 8) for (let z = -320; z <= 320; z += 16) out.push([x, z]);
    // The river's own points, and just off them; the spine's region.
    for (const p of [...RIVER_UPPER, ...RIVER_LOWER]) out.push([p.x, p.z], [p.x + 1e-9, p.z - 1e-9], [p.x + 3.3, p.z - 7.1]);
    out.push([1e7, -1e7], [0, 0]);
    return out;
}

const answers = () =>
    points().map(([x, z]) => {
        const r = riverAt(x, z);
        const inland = inlandOf(x, z).inland;
        return [r.d, r.level, r.width, r.depth, r.along, r.dx, r.dz, r.fall, r.valley, r.upper, elevationOf(x, z, inland), elevationOf(x, z, inland, true)];
    });

for (const world of ["v1", "v2", "v3"] as ArkWorldId[]) {
    test(`segment cells: riverAt and the spine's heights the full loops' to the bit (${world})`, () => {
        setArkWorld(world);
        try {
            setSegmentCellsForTest(false);
            const full = answers();
            setSegmentCellsForTest(true);
            const cells = answers();
            assert.equal(cells.length, full.length);
            for (let i = 0; i < full.length; i++) {
                for (let k = 0; k < full[i].length; k++) if (!Object.is(cells[i][k], full[i][k])) assert.fail(`${world} point ${i} value ${k}: ${cells[i][k]} vs ${full[i][k]}`);
            }
        } finally {
            setSegmentCellsForTest(true);
        }
    });
}
