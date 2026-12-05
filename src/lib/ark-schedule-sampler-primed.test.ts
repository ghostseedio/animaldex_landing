/**
 * PERF 12-05: the places worker works out the behaviour sampler's attach points after its places
 * (`scheduleSamplerPoints`), and the page primes them (`primeScheduleSamplerPoints`) so its sliced build of the schedule
 * world makes none of them. Points for another world (islands mode, the hamlet's plots) are never taken, nor once the
 * page's build has started. That the primed sampler is the unprimed one to the bit (version, every tag's points, the
 * lookups and the walk grid's cells) is checked by the lane's full build (minutes in Node; not run here). The walk grid's
 * cells, worked out by that worker (`navCellsNow`) and posted, are taken by the page's build for a sampler of their version.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {primeScheduleSamplerPoints, resetWorldSampler, scheduleSamplerKey, setBehaviourHomePlots, worldSamplerBuild, type ArkWorldSampler} from "@/ark-scene/world-sampler";
import {navCellsNow, navGridBuild, primeNavCells} from "@/ark-scene/behaviour-nav";

test("schedule sampler points: primed only for this world, and only before its build starts", () => {
    setNoHamlet(true);
    resetWorldSampler();
    const key = scheduleSamplerKey();
    assert.match(key, /\|islands\|$/);
    const points = {key, version: "v", points: []};
    // (Another world's: islands mode off, or other plots.)
    assert.equal(primeScheduleSamplerPoints({...points, key: key.replace("islands", "hamlet")}), "world");
    assert.equal(primeScheduleSamplerPoints(null), "none");
    assert.equal(primeScheduleSamplerPoints(points), "primed");
    // (The hamlet's plots change the key: points primed before are left for the build to refuse.)
    setNoHamlet(false);
    assert.match(scheduleSamplerKey(), /\|hamlet\|$/);
    assert.equal(primeScheduleSamplerPoints(points), "world");
    setNoHamlet(true);
    setBehaviourHomePlots(null);
    assert.equal(scheduleSamplerKey(), key);
    // (Once the page's build is under way, nothing more is taken.)
    worldSamplerBuild();
    assert.equal(primeScheduleSamplerPoints(points), "started");
    resetWorldSampler();
});

test("walk grid cells: the worker's, posted, are the grid's for a sampler of their version, once", () => {
    // (A small made-up island: a slope, a solid patch; no colliders.)
    const island = (version: string) =>
        ({version, half: 12, centre: {x: 0, z: 0}, heightAt: (x: number, z: number) => 1 + 0.05 * x + 0.02 * z, blocked: (x: number, z: number) => Math.abs(x - 3) < 2 && Math.abs(z) < 2, attachPoints: () => []}) as unknown as ArkWorldSampler;
    const worker = navCellsNow(island("primed-test"));
    const posted = structuredClone(worker);
    assert.equal(primeNavCells(null), "none");
    assert.equal(primeNavCells(posted), "primed");
    // (Another sampler's version: not taken, built here.)
    const other = navGridBuild(island("other-test"));
    assert.ok(!other.done);
    other.run();
    // (Its own: taken as it is, nothing left to build.)
    const build = navGridBuild(island("primed-test"));
    const grid = build.run();
    assert.equal(grid.cells.walk, posted.walk);
    assert.deepEqual(grid.cells, {version: worker.version, size: worker.size, walk: worker.walk, steep: worker.steep, depth: worker.depth, height: worker.height});
    assert.ok(grid.cells.walk.some((w) => w === 0) && grid.cells.walk.some((w) => w === 1));
    // (A grid built already is never replaced.)
    assert.equal(primeNavCells(structuredClone(worker)), "built");
});
