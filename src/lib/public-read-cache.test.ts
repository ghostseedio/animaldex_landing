/** The public pages' process cache (`public-read-cache.ts`): one read per key per window, whatever the crawl's rate. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {cachedPublicRead, clearPublicReads, PUBLIC_READ_FAIL_MS, publicReadTtlMs} from "@/lib/public-read-cache";

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("public reads: a burst shares one read, then the answer is kept its time to live", async () => {
    clearPublicReads();
    let t = 0;
    let reads = 0;
    const load = async () => {
        reads++;
        await settle();
        return {n: reads};
    };
    const burst = await Promise.all(Array.from({length: 500}, () => cachedPublicRead("k", 300_000, load, () => false, () => t)));
    assert.equal(reads, 1);
    assert.ok(burst.every((value) => value.n === 1));
    t = 299_999;
    assert.deepEqual(await cachedPublicRead("k", 300_000, load, () => false, () => t), {n: 1});
    assert.equal(reads, 1);
});

test("public reads: stale answers are served at once while one read refreshes them", async () => {
    clearPublicReads();
    let t = 0;
    let reads = 0;
    const load = async () => {
        reads++;
        await settle();
        return reads;
    };
    assert.equal(await cachedPublicRead("s", 1000, load, () => false, () => t), 1);
    t = 5000;
    const stale = await Promise.all(Array.from({length: 50}, () => cachedPublicRead("s", 1000, load, () => false, () => t)));
    assert.ok(stale.every((value) => value === 1), "the stale answer, not a wait");
    await settle();
    await settle();
    assert.equal(reads, 2, "one refresh behind them");
    assert.equal(await cachedPublicRead("s", 1000, load, () => false, () => t), 2);
});

test("public reads: a failure never replaces a good answer, and is asked again after the short wait", async () => {
    clearPublicReads();
    let t = 0;
    let down = false;
    let reads = 0;
    const load = async () => {
        reads++;
        return down ? null : "good";
    };
    assert.equal(await cachedPublicRead("f", 1000, load, undefined, () => t), "good");
    down = true;
    t = 2000;
    assert.equal(await cachedPublicRead("f", 1000, load, undefined, () => t), "good");
    await settle();
    assert.equal(reads, 2);
    // Kept FAIL_MS: no read meanwhile, still the good answer.
    t = 2000 + PUBLIC_READ_FAIL_MS - 1;
    assert.equal(await cachedPublicRead("f", 1000, load, undefined, () => t), "good");
    assert.equal(reads, 2);
    // With no good answer, a failure is kept FAIL_MS too (a down database is not asked per page).
    let coldReads = 0;
    const cold = async () => {
        coldReads++;
        return null;
    };
    assert.equal(await cachedPublicRead("cold", 1000, cold, undefined, () => t), null);
    assert.equal(await cachedPublicRead("cold", 1000, cold, undefined, () => t + PUBLIC_READ_FAIL_MS - 1), null);
    assert.equal(coldReads, 1);
    assert.equal(await cachedPublicRead("cold", 1000, cold, undefined, () => t + PUBLIC_READ_FAIL_MS), null);
    assert.equal(coldReads, 2);
});

test("public reads: time to live from Next's revalidate, a minute to an hour", () => {
    assert.equal(publicReadTtlMs(30), 60_000);
    assert.equal(publicReadTtlMs(300), 300_000);
    assert.equal(publicReadTtlMs(86400), 3_600_000);
});
