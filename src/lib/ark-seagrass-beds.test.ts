// The seagrass beds (ARK-FOOD resume18 item 1, app DECISIONS 593): the page draws v3's seagrass only on the beds the
// engine feeds its grazers from, and the bed file is what seagrassBedAt says (re-run scripts/ark-seagrass-beds.mts if not).
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {reefGrowth, seagrassBedAt, SEAGRASS_CELL} from "@/ark-scene/reef";
import beds from "@/ark-scene/seagrass-beds-v3.json";

const cells = new Set<string>();
for (let n = 0; n < beds.cells.length; n += 2) cells.add(`${beds.cells[n]},${beds.cells[n + 1]}`);

test("v3 seagrass grows only on the bed cells, as a meadow (about two clumps a square metre)", () => {
    assert.equal(beds.cell, SEAGRASS_CELL);
    const grass = reefGrowth().filter((i) => i.kind === "seagrass");
    for (const i of grass) assert.ok(cells.has(`${Math.floor(i.x / SEAGRASS_CELL)},${Math.floor(i.z / SEAGRASS_CELL)}`), `off-bed clump at ${i.x},${i.z}`);
    const perM2 = grass.length / (cells.size * SEAGRASS_CELL ** 2);
    assert.ok(perM2 > 1.7 && perM2 < 2.25, `clumps a square metre ${perM2}`);
});

test("the bed file is seagrassBedAt's answer (every 7th cell, and its four neighbours' edges)", () => {
    let n = 0;
    for (const key of Array.from(cells)) {
        if (n++ % 7) continue;
        const [cx, cz] = key.split(",").map(Number);
        assert.ok(seagrassBedAt((cx + 0.5) * SEAGRASS_CELL, (cz + 0.5) * SEAGRASS_CELL), `bed ${key}`);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (cells.has(`${cx + dx},${cz + dz}`)) continue;
            assert.ok(!seagrassBedAt((cx + dx + 0.5) * SEAGRASS_CELL, (cz + dz + 0.5) * SEAGRASS_CELL), `not a bed ${cx + dx},${cz + dz}`);
        }
    }
});
