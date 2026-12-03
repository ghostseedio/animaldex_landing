import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import {setArkWorld} from "@/ark-scene/world";
import {allAttachPoints, attachPointsNear, resetAttachPoints, v3GroundEligible, v3LedgeEligible} from "@/ark-scene/sampler";
import {HOST_CHUNK_STRIDE, worldCell} from "@/ark-scene/host-ids";

/**
 * WORLD-LAYOUT streaming (c): the attach points by chunk. A near query (`attachPointsNear`, the chunks round a point)
 * is a filter of every point, in the same order, on v2 and v3; on v3 the ground's finds and ledges are numbered by
 * the chunk they were searched in (`<cell × 100000 + rank>`), at the counts the one search gave (900 litter, 600 worm
 * holes, 360 burrows, about 270 ledges) on the 1× island (TERRAIN_HALF 316.8): the same density, so a bigger island
 * grows them by its eligible ground (31274bef grew v3 to 17 × 17 chunks, 34 ha: about 1280 litter, 800 worm holes, 480
 * burrows, 590 ledges, each at the 1× island's count × its looks that could hold one over the 1× island's).
 */

for (const world of ["v2", "v3"] as const) {
    test(`${world}: a near query is a filter of every attach point, in order`, () => {
        setArkWorld(world);
        const all = allAttachPoints();
        for (const [x, z, r] of [[0, 0, 18], [-40, -120, 25], [90, 60, 10], [-200, 150, 40]]) {
            const expected = all.filter((p) => Math.abs(p.position.x - x) < r && Math.abs(p.position.z - z) < r).map((p) => p.id);
            assert.deepEqual(attachPointsNear(x, z, r).map((p) => p.id), expected);
        }
        setArkWorld("v2");
    });
}

/** The 8 × 8 looks per chunk that could hold each find over the 1× island, and the counts that island gets (sampler.ts V3_GROUND_ELIGIBLE, V3_LEDGE_ELIGIBLE). */
const ONE_X = {leaf_litter: {looks: 2227, count: 900}, worm_hole: {looks: 688, count: 600}, burrow: {looks: 475, count: 360}, ledge: {looks: 425, count: 270}} as const;

test("v3: the ground's finds and ledges are searched and numbered chunk by chunk", () => {
    setArkWorld("v3");
    // (A build adds its looks to the sampler's tallies: start them from none on a fresh build.)
    resetAttachPoints();
    Object.assign(v3GroundEligible, {leaf_litter: 0, worm_hole: 0, burrow: 0});
    v3LedgeEligible.count = 0;
    const ground = allAttachPoints().filter((p) => p.host === "ground");
    const count = (tag: string) => ground.filter((p) => p.tag === tag).length;
    const looks = {leaf_litter: v3GroundEligible.leaf_litter, worm_hole: v3GroundEligible.worm_hole, burrow: v3GroundEligible.burrow, ledge: v3LedgeEligible.count};
    for (const tag of ["leaf_litter", "worm_hole", "burrow", "ledge"] as const) {
        // (The 1× island's count at its density over the grown island's eligible ground; the grown island has more of each.)
        const want = (ONE_X[tag].count * looks[tag]) / ONE_X[tag].looks;
        assert.ok(looks[tag] > ONE_X[tag].looks, `${tag}: ${looks[tag]} looks, the 1× island's ${ONE_X[tag].looks}`);
        assert.ok(Math.abs(count(tag) - want) <= want * 0.05, `${tag}: ${count(tag)} for ${want.toFixed(0)}`);
    }
    for (const p of ground) {
        const n = Number(p.id.split(":")[2]);
        assert.equal(Math.floor(n / HOST_CHUNK_STRIDE), worldCell(p.position.x, p.position.z), p.id);
    }
    setArkWorld("v2");
});
