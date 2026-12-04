/**
 * PERF 12-05: the town's prebuild worker works out the walkers' pavement graph with the rest of the town
 * (`islands/town/prebuild-worker.ts`), and the page primes it (`primePavementGraph`) instead of building it on its main
 * thread at a walker's first trip. The graph as the worker posts it (a structured clone) is the page's own, and once
 * primed it is the one in use; one built already is never replaced.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {pavementGraph, primePavementGraph} from "@/ark-scene/humans/pavements";

test("town pavements: the worker's graph, primed, is the page's to the bit", () => {
    const plan = townPlan();
    // (Built for clones of the plan, as a worker's own plan is another object: each is built afresh, and the same.)
    const worker = pavementGraph(structuredClone(plan));
    const again = pavementGraph(structuredClone(plan));
    assert.notEqual(worker, again);
    assert.deepEqual(worker, again);
    assert.ok(worker.nodes.length > 100 && worker.dist.length === worker.nodes.length ** 2);
    // (As posted, a structured clone; primed, the one in use for the page's plan.)
    const posted = structuredClone(worker);
    primePavementGraph(plan, posted);
    assert.equal(pavementGraph(plan), posted);
    // (One already in use for the plan is never replaced.)
    primePavementGraph(plan, again);
    assert.equal(pavementGraph(plan), posted);
});
