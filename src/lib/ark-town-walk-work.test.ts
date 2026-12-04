/**
 * Lane SURFACES (the owner 12-04, "the zoo open-set slow path: make it fast too"): the walkers' town ground for an open
 * set the town's worker did not prime is worked out by a worker (`walk-sources.ts` workTownControlWalk, the page's
 * source `prebuild.ts`), asked once a set, primed when it answers; without a source (the server) the caller builds.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {primeTownControlWalk, primedTownControlWalk, setTownControlWalkSource, workTownControlWalk} from "@/ark-scene/islands/town/walk-sources";

test("a set not primed is worked out once by the page's worker, then primed; none without a source", async () => {
    setTownControlWalkSource(null);
    assert.equal(workTownControlWalk(["b", "a"]), null);
    let asked = 0;
    const tris = new Float32Array(9).fill(1);
    setTownControlWalkSource(async () => {
        asked++;
        return tris;
    });
    const one = workTownControlWalk(["a", "b"]);
    const two = workTownControlWalk(["b", "a"]);
    assert.equal(one, two, "the same set in another order waits on the same answer");
    assert.equal(await one, tris);
    assert.equal(asked, 1);
    assert.equal(primedTownControlWalk(["b", "a"]), tris);
    // The first answer's set stays primed beside it (a few sets kept).
    const first = new Float32Array(9);
    primeTownControlWalk(["x"], first);
    await workTownControlWalk(["y"]);
    assert.equal(primedTownControlWalk(["x"]), first);
    // A worker that fails: null (the caller builds), and asked again next time.
    setTownControlWalkSource(async () => {
        throw new Error("no worker");
    });
    assert.equal(await workTownControlWalk(["z"]), null);
    assert.equal(primedTownControlWalk(["z"]), null);
    setTownControlWalkSource(null);
});
