/**
 * Lane perf-ark-frame (2026-12-18): the ground's heights by the exact point, the same numbers to the bit.
 *
 * - The wild island: `heightAt`'s memo and the fresh water's (`water-level.ts`) share the last whole samples
 *   (`world.ts` sampleGroundShared): they asked the same new point one after the other and each made it again.
 * - The town: its height by the exact point (`islands/town/ground.ts` townHeight): its resting animals, parked cars and
 *   perches ask the same points every frame.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {heightAt, sampleGround, sampleGroundShared, setArkWorld} from "@/ark-scene/world";
import {waterLevelAt} from "@/ark-scene/water-level";
import {sampleTownGround, townHeight} from "@/ark-scene/islands/town/ground";
import {exactPointMemo} from "@/ark-scene/point-memo";

function random(seed: number) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
        return s / 2 ** 32;
    };
}

/** Points as the scene asks them: new ones, the same ones again (an animal at rest), a grid (the rain's mask), 0 and -0. */
function points(seed: number, n: number, span: number): Array<[number, number]> {
    const rand = random(seed);
    const out: Array<[number, number]> = [[0, 5], [-0, 5], [5, -0], [0, 0]];
    for (let i = 0; i < n; i++) {
        const r = rand();
        if (r < 0.3 && out.length) out.push(out[Math.floor(rand() * out.length)]);
        else if (r < 0.5) {
            const x0 = (rand() - 0.5) * span;
            const z0 = (rand() - 0.5) * span;
            for (let k = 0; k < 9; k++) out.push([x0 + (k % 3) * 0.958, z0 + Math.floor(k / 3) * 0.958]);
        } else out.push([(rand() - 0.5) * span, (rand() - 0.5) * span]);
    }
    return out;
}

const same = (a: number, b: number) => Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b));

test("wild island: heightAt and the water's level are the whole sample's, to the bit, however the points come", () => {
    for (const world of ["v3", "v2", "v1"] as const) {
        setArkWorld(world);
        for (const [x, z] of points(7, 2500, 700)) {
            const fresh = sampleGround(x, z);
            // (The order the rain's mask asks them in, then the order an animal's pose does.)
            const water = waterLevelAt(x, z, Number.NaN);
            const height = heightAt(x, z);
            assert.ok(same(height, fresh.height), `${world} heightAt(${x}, ${z}) ${height} != ${fresh.height}`);
            assert.ok(same(heightAt(x, z), fresh.height));
            assert.ok(same(waterLevelAt(x, z, Number.NaN), water));
        }
    }
    setArkWorld("v3");
});

test("wild island: the shared sample is the very sample of that point, and only of that point", () => {
    setArkWorld("v3");
    const a = sampleGroundShared(12.5, -40.25);
    assert.equal(sampleGroundShared(12.5, -40.25), a, "the same point again: the same object");
    assert.deepEqual(a, sampleGround(12.5, -40.25));
    assert.notEqual(sampleGroundShared(12.5, -40.250001), a);
    assert.notEqual(sampleGroundShared(0, 3), sampleGroundShared(0, 3), "0 is never kept (its sign is read)");
    // Four kept: a fifth point pushes the oldest out.
    const kept = [1, 2, 3, 4].map((k) => sampleGroundShared(k * 1.5, 7.25));
    assert.equal(sampleGroundShared(1.5, 7.25), kept[0]);
    sampleGroundShared(99.5, 7.25);
    sampleGroundShared(98.5, 7.25);
    assert.notEqual(sampleGroundShared(3, 7.25), kept[1]);
});

test("wild island: a world switch forgets the shared samples with the memos", () => {
    setArkWorld("v3");
    const v3 = heightAt(41.75, -12.5);
    setArkWorld("v1");
    assert.ok(same(heightAt(41.75, -12.5), sampleGround(41.75, -12.5).height));
    setArkWorld("v3");
    assert.ok(same(heightAt(41.75, -12.5), v3));
});

test("town: its height by the exact point is its sample's height, to the bit", () => {
    for (const [x, z] of points(11, 3000, 480)) {
        assert.ok(same(townHeight(x, z), sampleTownGround(x, z).height), `townHeight(${x}, ${z})`);
    }
});

test("the memo's table: a hit only for the very same coordinates; 0 and -0 never kept", () => {
    let calls = 0;
    const memo = exactPointMemo(8, (x, z) => {
        calls++;
        return Object.is(x, -0) ? -1 : x * 1000 + z;
    });
    assert.equal(memo.at(1.5, 2), 1502);
    assert.equal(memo.at(1.5, 2), 1502);
    assert.equal(calls, 1);
    assert.equal(memo.at(-0, 2), -1);
    assert.equal(memo.at(0, 2), 2);
    assert.equal(memo.at(-0, 2), -1);
    assert.equal(calls, 4);
    memo.forget();
    memo.at(1.5, 2);
    assert.equal(calls, 5);
});
