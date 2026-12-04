/**
 * PERF audit 12-05: the wild map sampler keeps its placement lattice's grounds by lattice index
 * (`islands/wild/map-sampler.ts` ground). Only a point exactly on the 2.5 m lattice may share a kept answer: a point
 * an ulp off it is its own, and every answer is the one worked out afresh.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {setArkWorld} from "@/ark-scene/world";
import {wildMapSampler} from "@/ark-scene/islands/wild/map-sampler";

/** The next double away from zero (the low word's last bit up; no carry for these values). */
const nextUp = (x: number) => {
    const bits = new Float64Array([x]);
    const words = new Uint32Array(bits.buffer);
    words[0] += 1;
    return bits[0];
};

test("map lattice: kept by index only on the lattice, the same answers as afresh", () => {
    setArkWorld("v3");
    const sampler = wildMapSampler();
    for (const [i, j] of [[0, 0], [1, -3], [-40, 17], [101, -88], [3, 3]]) {
        const x = i * 2.5;
        const z = j * 2.5;
        const on = sampler.ground(x, z);
        assert.equal(sampler.ground(x, z), on, "the lattice's answer is kept");
        const off = sampler.ground(nextUp(x), z);
        assert.notEqual(off, on, `an ulp off the lattice at ${x},${z} is its own point`);
        // (A fresh sampler, through the world's switch, works each out again: the same answers.)
        setArkWorld("v2");
        setArkWorld("v3");
        const fresh = wildMapSampler();
        assert.notEqual(fresh, sampler);
        assert.deepEqual(fresh.ground(nextUp(x), z), off);
        assert.deepEqual(fresh.ground(x, z), on);
    }
});
