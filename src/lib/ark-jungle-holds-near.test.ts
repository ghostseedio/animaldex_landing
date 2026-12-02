/**
 * WORLD-LAYOUT's heap pass: canopy travel reads the jungle's holds near one hold at a time (`jungleHoldsNear`), built
 * per tree as asked for, not the whole jungle's at once (v3 has 8 times v2's jungle trees). Near a point, it is exactly
 * `jungleHolds()` filtered there, in the same order, on v2 and on v3; and no tree's holds reach past `HOLD_REACH`.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {setArkWorld} from "@/ark-scene/world";
import {hostIndex} from "@/ark-scene/host-ids";

for (const world of ["v2", "v3"] as const) {
    test(`${world}: the jungle's holds near a point are jungleHolds() filtered there, in the same order`, async () => {
        setArkWorld(world);
        const {jungleHolds, jungleHoldsNear, jungleTrees} = await import("@/ark-scene/islands/wild/jungle");
        const trees = jungleTrees();
        assert.ok(trees.length > 50);
        const AROUND = 15;
        // Asked for first, before the whole list exists (the built-per-tree path).
        const probes = [0, 7, 31, Math.floor(trees.length / 2), trees.length - 1].map((j) => ({x: trees[j].x + 3, z: trees[j].z - 2}));
        const near = probes.map((p) => jungleHoldsNear(p.x, p.z, AROUND + 3).filter((h) => Math.abs(h.position.x - p.x) < AROUND + 3 && Math.abs(h.position.z - p.z) < AROUND + 3).map((h) => h.id));
        const all = jungleHolds();
        probes.forEach((p, i) => {
            const expected = all.filter((h) => Math.abs(h.position.x - p.x) < AROUND + 3 && Math.abs(h.position.z - p.z) < AROUND + 3).map((h) => h.id);
            assert.ok(expected.length > 0);
            assert.deepEqual(near[i], expected);
        });
        // No hold further from its trunk than the reach the cells are searched by.
        let far = 0;
        for (const h of all) {
            const t = trees[hostIndex(trees, Number(h.host.slice(6)))!];
            far = Math.max(far, Math.hypot(h.position.x - t.x, h.position.z - t.z));
        }
        assert.ok(far < 24, `a hold ${far.toFixed(1)} m from its trunk`);
        setArkWorld("v2");
    });
}
