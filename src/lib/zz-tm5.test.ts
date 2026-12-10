/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-04: "'termite mound' tall props: check the label against what's
 * drawn, fix label and collider"): on world v3 the savanna's old termite mounds are solid as drawn to the walkers
 * (`rock-surfaces.ts` drawnMoundPlaces: stood on, walked round) and a circle to the page's own animals (`colliders.ts`
 * `mound:<k>`); they had nothing.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {moundTop, savannaMounds} from "@/ark-scene/mounds";
import {colliderSetFor} from "@/ark-scene/collide/colliders";

test("the savanna's old termite mounds are solid as drawn", {timeout: 600_000}, async () => {
    const mounds = savannaMounds();
    assert.ok(mounds.length >= 10, `${mounds.length} mounds`);
    const ids = new Set(colliderSetFor(null).list.map((c) => c.id));
    const t = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
    let near = 0;
    mounds.forEach((m, k) => {
        assert.ok(ids.has(`mound:${k}`), `mound ${k} has its collider`);
        const top = m.y + moundTop(m);
        // The walkers' rock top over the mound's middle: its drawn top (a slumped one's burrow or a spire's lean aside).
        const rock = t.rocks?.top(m.x, m.z, top + 1);
        assert.ok(rock, `mound ${k} at ${m.x.toFixed(1)}, ${m.z.toFixed(1)}: something to stand on`);
        if (Math.abs(rock!.y - top) < 0.6) near++;
    });
    console.log(`MOUNDS ${mounds.length} near ${near}`); assert.ok(near >= mounds.length * 0.8, `tops as drawn: ${near}/${mounds.length}`);
});
