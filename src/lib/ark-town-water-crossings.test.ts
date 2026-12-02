import assert from "node:assert/strict";
import test from "node:test";
import {waterCrossingProblems} from "@/lib/ark-town-water-crossings";

/**
 * Today's town (the owner, 2026-12-02: "fix this broken bridge by the dock"): every road over water is a bridge whose
 * deck spans its water and carries its whole street, or a culvert with nothing drawn across the street; no lock gate
 * or beam on a road. The checks: `ark-town-water-crossings.ts`; the v3 town's: `ark-town-water-crossings-v3.test.ts`.
 */
test("today's town: every road over water fits it (bridges, the quay's culvert, the lock's gates off the roads)", () => {
    const r = waterCrossingProblems();
    assert.deepEqual(r.problems, []);
    assert.deepEqual({bridges: r.bridges, culverts: r.culverts, lockPairs: r.lockPairs}, {bridges: 4, culverts: 1, lockPairs: 1});
});
