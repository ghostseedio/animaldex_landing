import "./__fixtures__/ark-town-v3";
import assert from "node:assert/strict";
import test from "node:test";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {waterCrossingProblems} from "@/lib/ark-town-water-crossings";

/** The v3 town: the same checks as today's (`ark-town-water-crossings.ts`). */
test("the v3 town: every road over water fits it", () => {
    assert.equal(TOWN_V3, true);
    const r = waterCrossingProblems();
    assert.deepEqual(r.problems, []);
    assert.ok(r.bridges >= 4 && r.culverts >= 1 && r.lockPairs >= 1, JSON.stringify(r));
});
