/**
 * PERF audit 12-04 (`runtime/prewarm.ts`): the world's cached builds done while the page waits for the places worker.
 * What it leaves built is what the mount would have built (the same modules' caches), and it stops when told; the
 * archipelago asks for it and `prepareArk` primes the scenery as soon as its worker answers.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prewarmWorld} from "@/ark-scene/runtime/prewarm";
import {resetWorldSampler, sceneSampler, worldSampler, worldSamplerReady} from "@/ark-scene/world-sampler";
import {allAttachPoints, resetAttachPoints} from "@/ark-scene/sampler";

test("told to stop first, it builds nothing", async () => {
    resetWorldSampler();
    resetAttachPoints();
    assert.deepEqual((await prewarmWorld(() => true)).done, []);
    assert.equal(worldSamplerReady(), false);
});

test("left to run, the attach points and the behaviour world's sampler are built, the same as built at once", async () => {
    resetWorldSampler();
    resetAttachPoints();
    const result = await prewarmWorld(() => false);
    assert.deepEqual(result.done, ["attach", "jungle", "sampler"]);
    assert.equal(worldSamplerReady(), true);
    const warmed = worldSampler();
    const points = allAttachPoints();
    resetWorldSampler();
    resetAttachPoints();
    const once = sceneSampler();
    assert.equal(warmed.version, once.version);
    assert.deepEqual(points, allAttachPoints());
    for (const tag of ["branch", "rock_top", "shade", "water_edge"] as const) assert.deepEqual(warmed.attachPoints(tag), once.attachPoints(tag), tag);
    for (let x = -60; x <= 60; x += 7) for (let z = -60; z <= 60; z += 7) assert.equal(warmed.blocked(x, z, 0.4), once.blocked(x, z, 0.4));
});

test("the archipelago asks for it; the scenery is primed when its worker answers, the places when theirs does", () => {
    const archipelago = readFileSync("src/ark-scene/islands/archipelago.ts", "utf8");
    assert.match(archipelago, /prepareArk\(\{snapshot: wild, prewarm: true,/);
    const prebuild = readFileSync("src/ark-scene/runtime/prebuild.ts", "utf8");
    assert.match(prebuild, /prewarm = prewarmWorld\(\(\) => placesIn\)/);
    assert.match(prebuild, /a\.data && !primedScenery \? a\.data : \{\}/);
});

test("a touch device asks up front for the herds' far models and the few kinds nearest the opening view", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(scene, /const PHONE_OPENING_KINDS = 6;/);
    assert.match(scene, /runtime\.upfrontFar\(byDistance, where, herds\.map\(\(herd\) => herd\.slug\), pacer \? PHONE_OPENING_KINDS : undefined\)/);
    const runtime = readFileSync("src/ark-scene/runtime/index.ts", "utf8");
    assert.match(runtime, /nearestOnly === undefined \? FAR_UPFRONT\[ctx\.animalTier\?\.\(\) \?\? ctx\.tier\(\)\] : new Set\(always\)\.size \+ nearestOnly/);
});
