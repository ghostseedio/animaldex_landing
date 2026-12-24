/** Ark films, what a pass keeps between passes: `scripts/ark-death-films/reads.mjs`. */
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {after, test} from "node:test";
import {CARDS_EVERY_MS, filmedMemory, kept} from "../../scripts/ark-death-films/reads.mjs";

const dir = mkdtempSync(path.join(os.tmpdir(), "films-reads-"));
after(() => rmSync(dir, {recursive: true, force: true}));
const PASS = 5 * 60_000;

test("a day of passes reads the cards every third one, at most 15 minutes apart", async () => {
    const file = path.join(dir, "cards.json");
    const readAt: number[] = [];
    for (let i = 0; i < 288; i += 1) {
        const now = 1_000_000 + i * PASS;
        await kept(file, CARDS_EVERY_MS, async () => (readAt.push(now), [{id: i}]), {now});
    }
    assert.equal(readAt.length, 96);
    assert.ok(readAt.every((t, i) => i === 0 || t - readAt[i - 1] <= 15 * 60_000));
});

test("the second run of one pass reuses the first one's read", async () => {
    const file = path.join(dir, "again.json");
    let reads = 0;
    const read = async () => [{id: (reads += 1)}];
    assert.deepEqual(await kept(file, CARDS_EVERY_MS, read, {now: 1000}), [{id: 1}]);
    assert.deepEqual(await kept(file, CARDS_EVERY_MS, read, {now: 9000}), [{id: 1}]);
    assert.equal(reads, 1);
});

test("a failed read, a broken file and a clock that went back are all read again", async () => {
    const file = path.join(dir, "bad.json");
    writeFileSync(file, "{half");
    await assert.rejects(kept(file, CARDS_EVERY_MS, async () => Promise.reject(new Error("520")), {now: 1000}));
    assert.deepEqual(await kept(file, CARDS_EVERY_MS, async () => [1], {now: 2000}), [1]);
    assert.deepEqual(await kept(file, CARDS_EVERY_MS, async () => [2], {now: 500}), [2]);
});

test("a film that is there is asked about once, across passes; a missing one every time", async () => {
    const file = path.join(dir, "filmed.json");
    const asked: number[] = [];
    const check = async (id: number) => (asked.push(id), id === 1);
    for (let pass = 0; pass < 3; pass += 1) {
        const filmed = filmedMemory(file, check);
        assert.equal(await filmed(1), true);
        assert.equal(await filmed(2), false);
    }
    assert.deepEqual(asked, [1, 2, 2, 2]);
});

test("a local run writes nothing", async () => {
    const file = path.join(dir, "local.json");
    let reads = 0;
    for (let i = 0; i < 2; i += 1) await kept(file, CARDS_EVERY_MS, async () => [(reads += 1)], {now: 1000, write: false});
    assert.equal(reads, 2);
});
