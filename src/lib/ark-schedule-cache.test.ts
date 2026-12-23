/**
 * NIGHT-5: the schedule world a returning visitor's places worker reads back (`runtime/world-data.ts`): what comes out is
 * what went in, the world data's text beside it stays, another code version's is let go, and a broken one is not used.
 * (IndexedDB stood in for by a map with its few calls: Node has none.)
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {setArkWorld} from "@/ark-scene/world";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {scheduleSamplerKey} from "@/ark-scene/world-sampler";
import {arkScheduleCacheGet, arkScheduleCachePut, arkWorldDataCacheGet, arkWorldDataCachePut, type ArkScheduleWorld} from "@/ark-scene/runtime/world-data";

const kept = new Map<string, unknown>();
type Request = {result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void};
const answer = (value: () => unknown): Request => {
    const request: Request = {};
    queueMicrotask(() => {
        request.result = value();
        request.onsuccess?.();
    });
    return request;
};
const store = {
    get: (key: string) => answer(() => structuredClone(kept.get(key))),
    getAllKeys: () => answer(() => Array.from(kept.keys())),
    put: (value: unknown, key: string) => answer(() => kept.set(key, structuredClone(value))),
    delete: (key: string) => answer(() => kept.delete(key))
};
const db = {
    close: () => undefined,
    transaction: () => {
        const tx: {objectStore: () => typeof store; oncomplete?: () => void} = {objectStore: () => store};
        setTimeout(() => tx.oncomplete?.(), 0);
        return tx;
    }
};
(globalThis as unknown as {indexedDB: unknown}).indexedDB = {open: () => answer(() => db)};

function world(size: number): ArkScheduleWorld {
    const list = () => Float32Array.from({length: size * size}, (_, i) => Math.fround(i * 0.37));
    return {
        points: {key: scheduleSamplerKey(), version: "sampler-1", points: []},
        cells: {version: "sampler-1", size, walk: Uint8Array.from({length: size * size}, (_, i) => i % 2), steep: list(), depth: list(), height: list(), clear: list()}
    };
}

test("the schedule world: kept, read back whole, let go with its code version", async () => {
    setArkWorld("v3");
    setNoHamlet(true);
    const made = world(8);
    assert.equal(await arkScheduleCacheGet("one"), null, "nothing kept yet");
    await arkWorldDataCachePut("one", "the world's text");
    await arkScheduleCachePut("one", made);
    assert.deepEqual(await arkScheduleCacheGet("one"), made);
    assert.equal(await arkWorldDataCacheGet("one"), "the world's text", "the two are kept side by side");
    assert.equal(await arkScheduleCacheGet("two"), null, "never another code version's");
    setNoHamlet(false);
    assert.equal(await arkScheduleCacheGet("one"), null, "nor another world's");
    setNoHamlet(true);

    await arkScheduleCachePut("two", world(4));
    assert.equal(await arkScheduleCacheGet("one"), null);
    assert.equal(await arkWorldDataCacheGet("one"), null, "the old version's are let go");
    assert.equal(kept.size, 1);
});

test("the schedule world: one cut short or mismatched is not used, and no version keeps nothing", async () => {
    const short = world(8);
    short.cells.height = short.cells.height.slice(0, 10);
    await arkScheduleCachePut("three", short);
    assert.equal(await arkScheduleCacheGet("three"), null);
    const other = world(8);
    other.cells.version = "sampler-2";
    await arkScheduleCachePut("three", other);
    assert.equal(await arkScheduleCacheGet("three"), null);
    kept.clear();
    await arkScheduleCachePut("", world(4));
    assert.equal(kept.size, 0);
});
