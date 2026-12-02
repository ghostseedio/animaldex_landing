import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import {setArkWorld} from "@/ark-scene/world";
import {allAttachPoints, attachPointsNear} from "@/ark-scene/sampler";
import {HOST_CHUNK_STRIDE, worldCell} from "@/ark-scene/host-ids";

/**
 * WORLD-LAYOUT streaming (c): the attach points by chunk. A near query (`attachPointsNear`, the chunks round a point)
 * is a filter of every point, in the same order, on v2 and v3; on v3 the ground's finds and ledges are numbered by
 * the chunk they were searched in (`<cell × 100000 + rank>`), at the counts the one search gave (900 litter, 600 worm
 * holes, 360 burrows, about 270 ledges).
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

test("v3: the ground's finds and ledges are searched and numbered chunk by chunk", () => {
    setArkWorld("v3");
    const ground = allAttachPoints().filter((p) => p.host === "ground");
    const count = (tag: string) => ground.filter((p) => p.tag === tag).length;
    for (const [tag, want] of [["leaf_litter", 900], ["worm_hole", 600], ["burrow", 360], ["ledge", 270]] as const) assert.ok(Math.abs(count(tag) - want) <= want * 0.05, `${tag}: ${count(tag)} for ${want}`);
    for (const p of ground) {
        const n = Number(p.id.split(":")[2]);
        assert.equal(Math.floor(n / HOST_CHUNK_STRIDE), worldCell(p.position.x, p.position.z), p.id);
    }
    setArkWorld("v2");
});
