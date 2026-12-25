import assert from "node:assert/strict";
import test from "node:test";
import {createPublicFileMemory} from "@/lib/capture-file-rules";
import {createWorkQueue, settleWithin} from "@/lib/settle-within";

const never = <T>() => new Promise<T>(() => undefined);
const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

test("an answer in time is the answer, silence is the fallback, and an error stays an error", async () => {
    assert.equal(await settleWithin(after(5, "here"), 200, null), "here");
    assert.equal(await settleWithin(never<string>(), 20, null), null);
    await assert.rejects(settleWithin(Promise.reject(new Error("no")), 200, null), /no/);
});

test("two jobs that never end hold up the third for the time limit and no longer", async () => {
    const run = createWorkQueue(2, 60);
    const started = Date.now();
    const stuck = [run(() => never<string>()), run(() => never<string>())];
    assert.equal(await run(async () => "made"), "made");
    assert.ok(Date.now() - started < 1_000);
    assert.deepEqual(await Promise.all(stuck), [null, null]);
    assert.equal(await run(async () => "and the next at once"), "and the next at once");
});

test("never more than two at a time, in the order they came, also when some fail", async () => {
    const run = createWorkQueue(2, 1_000);
    let now = 0;
    let most = 0;
    const order: number[] = [];
    const results = await Promise.allSettled(Array.from({length: 12}, (_, index) => run(async () => {
        now += 1;
        most = Math.max(most, now);
        order.push(index);
        await after(3, null);
        now -= 1;
        if (index % 3 === 0) throw new Error("not an image");
        return index;
    })));
    assert.equal(most, 2);
    assert.deepEqual(order, Array.from({length: 12}, (_, index) => index));
    assert.equal(results.filter((result) => result.status === "rejected").length, 4);
    assert.equal(await run(async () => "still open"), "still open");
});

test("a question the database never answers is a no, and the next request asks again", async () => {
    let asked = 0;
    const isPublic = createPublicFileMemory(() => {
        asked += 1;
        return asked === 1 ? never<boolean>() : Promise.resolve(true);
    }, Date.now, 20);
    assert.deepEqual(await Promise.all([isPublic("captures", "a.jpg"), isPublic("captures", "a.jpg")]), [false, false]);
    assert.equal(asked, 1);
    assert.equal(await isPublic("captures", "a.jpg"), true);
    assert.equal(asked, 2);
});
