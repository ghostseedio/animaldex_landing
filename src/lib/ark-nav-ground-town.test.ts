/**
 * PERF 12-04 round 3 (coordinator 70): the town's walk grid's heights from the nav worker too. The town's water
 * (`islands/town/drawn-ground.ts` waterCell) answered a cell's first ask unrounded and float32 after, so a worker that
 * asked a cell first got another depth than the page (475 of the grid's 100,489 cells): it now answers as stored every
 * time, and the worker's grid passes the page's bit check.
 */
import {test} from "node:test";
import assert from "node:assert/strict";

test("the town's water answers a cell's first ask as every later one", async () => {
    const {setArkWorld} = await import("@/ark-scene/world");
    setArkWorld("v3");
    const {townWaterSurface, townStillWater, townWaterLevel} = await import("@/ark-scene/islands/town/drawn-ground");
    const {TOWN_HALF} = await import("@/ark-scene/islands/town/plan");
    let wet = 0;
    // (Every 1 m cell's first ask, by each of the three readers in turn, then asked again.)
    const readers = [townWaterSurface, townStillWater, townWaterLevel];
    for (let z = -TOWN_HALF + 0.3, k = 0; z < TOWN_HALF; z += 3) {
        for (let x = -TOWN_HALF + 0.7; x < TOWN_HALF; x += 3, k++) {
            const read = readers[k % 3];
            const first = read(x, z);
            const again = read(x, z);
            assert.ok(Object.is(first, again), `${x.toFixed(1)}, ${z.toFixed(1)}: ${first} then ${again}`);
            const surface = townWaterSurface(x, z);
            if (surface !== null) {
                wet++;
                assert.equal(surface + 2, Math.fround(surface + 2), "the stored float32");
            }
        }
    }
    assert.ok(wet > 50, `the canal, millpond and ponds met (${wet} cells)`);
});

test("the town's grid worked out cold (as the worker does) passes the page's check and is the page's to the bit", async () => {
    const {setArkWorld} = await import("@/ark-scene/world");
    setArkWorld("v3");
    const {navCellTasks} = await import("@/ark-scene/behaviour-nav");
    const {SlicedBuild} = await import("@/ark-scene/behaviour-build");
    const {navGroundKey, primeNavGround, resetNavGround} = await import("@/ark-scene/nav-ground");
    const {townNavGround} = await import("@/ark-scene/islands/town/sampler");
    const {townWorldOrigin} = await import("@/ark-scene/islands/index");
    const origin = townWorldOrigin();
    const source = townNavGround(origin);
    const sampler = {version: "t", half: source.half, centre: source.centre, heightAt: source.heightAt, waterDepth: source.waterDepth} as never;
    // The worker's: its own task, nothing asked before it in its module (here: whatever the first test asked).
    const worker = navCellTasks(sampler, false);
    new SlicedBuild(worker.tasks.slice(0, 1), () => true).run();
    // The page's: every row its own, then with the worker's answer taken.
    const page = navCellTasks(sampler, false);
    new SlicedBuild(page.tasks.slice(0, 1), () => true).run();
    assert.deepEqual(Buffer.from(page.cells.depth.buffer), Buffer.from(worker.cells.depth.buffer));
    assert.deepEqual(Buffer.from(page.cells.height.buffer), Buffer.from(worker.cells.height.buffer));
    resetNavGround();
    // (Marked in a cell the check does not read, the corner: a grid that took the answer carries the mark.)
    const depth = worker.cells.depth.slice();
    depth[0] = 123;
    primeNavGround({key: navGroundKey(source.half, source.centre), size: worker.cells.size, height: worker.cells.height.slice(), depth});
    const taken = navCellTasks(sampler, true);
    new SlicedBuild(taken.tasks.slice(0, 1), () => true).run();
    assert.equal(taken.cells.depth[0], 123, "the worker's answer was taken");
    taken.cells.depth[0] = page.cells.depth[0];
    assert.deepEqual(Buffer.from(taken.cells.depth.buffer), Buffer.from(page.cells.depth.buffer));
    // (Taken: the answer is used once, then gone.)
    const {takeNavGround} = await import("@/ark-scene/nav-ground");
    assert.equal(takeNavGround(navGroundKey(source.half, source.centre), worker.cells.size, () => [0, 0]), null);
});
