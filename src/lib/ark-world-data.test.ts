/**
 * PERF 12-05: the world's builds as data (`runtime/world-data.ts`). Made, written as the file's text, read back and
 * primed, they are what the modules build themselves: the jungle deep-equal, the v3 walk grid's answers cell for cell at
 * every slope placement asks. And a file of another code version, world or engine is never used.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {setArkWorld} from "@/ark-scene/world";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {wildJungle} from "@/ark-scene/islands/wild/jungle";
import {maskWalkable, primeWalkMask} from "@/ark-scene/map/walk-mask";
import {navGrid, WALK_MASK_SLOPES} from "@/ark-scene/behaviour-nav";
import {worldSampler} from "@/ark-scene/world-sampler";
import {arkWorldDataDecode, arkWorldDataEncode, arkWorldDataOutcome, arkWorldDataWorld, primeArkWorldData, produceArkWorldData} from "@/ark-scene/runtime/world-data";

test("world data: the v3 builds round-trip, prime, and answer as the modules do", () => {
    setArkWorld("v3");
    setNoHamlet(true);
    const made = produceArkWorldData("abc123");
    assert.ok(made.products.jungle && made.products.jungle.trees.length > 100);
    assert.ok(made.products.walkMask);
    const text = arkWorldDataEncode(made);
    const read = arkWorldDataDecode(text);
    assert.deepEqual(read, made);

    const before = wildJungle();
    // Guards: another version, world or engine is ignored.
    assert.equal(primeArkWorldData(read, "other").skipped, "version");
    assert.match(primeArkWorldData({...(read as object), world: "v3|town=v3|hamlet"}, "abc123").skipped ?? "", /^world/);
    assert.match(primeArkWorldData({...(read as object), world: "v2|town=v3|islands"}, "abc123").skipped ?? "", /^world/);
    // (Another town: the jungle still, the walk grid not; primed again below.)
    const [layout, , mode] = arkWorldDataWorld().split("|");
    assert.deepEqual(primeArkWorldData({...(read as object), world: `${layout}|town=elsewhere|${mode}`}, "abc123").primed, ["jungle"]);
    assert.equal(primeArkWorldData({...(read as object), math: "0"}, "abc123").skipped, "math");
    assert.equal(primeArkWorldData({...(read as object), format: 99}, "abc123").skipped, "format");

    assert.deepEqual(primeArkWorldData(read, "abc123").primed, ["jungle", "walkMask"]);
    const after = wildJungle();
    assert.notEqual(after, before, "the file's jungle is the one in use");
    assert.deepEqual(after, before);

    const grid = navGrid(worldSampler());
    let asked = 0;
    for (let x = -460; x <= 460; x += 3.7) {
        for (let z = -460; z <= 460; z += 3.3) {
            for (const slope of WALK_MASK_SLOPES) {
                assert.equal(maskWalkable(x, z, slope), grid.walkable(x, z, slope), `${x},${z} at ${slope}`);
                asked++;
            }
        }
    }
    assert.ok(asked > 100_000);
    // Islands mode switched: not the file's world, so the grid is asked again.
    setNoHamlet(false);
    assert.equal(maskWalkable(0, 0, WALK_MASK_SLOPES[0]), null);
    setNoHamlet(true);
    primeWalkMask(null);
});

test("world data: what a load came to, as the visitors' counts name it", () => {
    assert.equal(arkWorldDataOutcome({primed: ["jungle"]}), "primed");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "math"}), "skipped_math");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "version"}), "skipped_version");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "unversioned"}), "skipped_version");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "world v3|town=v3|islands"}), "skipped_world");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "format"}), "skipped_format");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "no data"}), "skipped_format");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "HTTP 404"}), "missing");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "HTTP 500"}), "failed");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "The operation was aborted."}), "failed");
    assert.equal(arkWorldDataOutcome({primed: [], skipped: "no file for this world"}), null);
});
