import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

import {smallTalkByWords} from "@/lib/ask-animaldex/small-talk";
import {startTurnReads} from "@/lib/ask-animaldex/turn-reads";

// Small talk by its words never starts its kind's verdict (2026-11-07): a "hi"
// has no side to take, the turn never waits for it, and a verdict nobody
// awaits must never become an unhandled rejection. Checked against a local
// run of the route with a stubbed model: "hi" makes the crisis check and the
// reply only; a real problem still gets its verdict.

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const route = readFileSync(join(root, "src/app/api/ask/stream/route.ts"), "utf8");

test("small talk is known before the verdict would start", () => {
    const smallTalkAt = route.indexOf("const smallTalk = ");
    const verdictAt = route.indexOf("const {kindVerdict: firstRead, planRead} = startTurnReads({");
    assert.ok(smallTalkAt > 0 && verdictAt > 0);
    assert.ok(smallTalkAt < verdictAt, "smallTalk must be decided before kindVerdict starts");
});

test("the route hands small talk to the one place that starts a turn's reads", () => {
    const start = route.indexOf("startTurnReads({");
    const call = route.slice(start, route.indexOf("});", start));
    assert.match(call, /canRead: canReadKind,\s+smallTalk,/);
    // Nothing else starts the read.
    assert.equal((route.match(/startKindVerdict\(/g) ?? []).length, 1);
});

/** Model reads started for a message, waited out. */
async function reads(message: string, on: {orders: boolean | null; survival: boolean; skips?: boolean}) {
    let calls = 0;
    const turn = startTurnReads({
        canRead: true,
        smallTalk: smallTalkByWords({message, names: ["Dog"], lastAnimalMessage: null}),
        skipsRead: on.skips === true,
        chip: false,
        ordersGate: on.orders === null ? null : Promise.resolve(on.orders),
        survivalTalk: Promise.resolve(on.survival ? {plan: null} : null),
        plainReadOn: true,
        start: async () => ++calls
    });
    await Promise.all([turn.kindVerdict, turn.planRead]);
    return calls;
}

test("hi and thanks cost no read, with every switch off and on", async () => {
    for (const message of ["hi", "Hi!", "hello", "thanks", "thank you"]) {
        for (const orders of [null, false, true]) {
            for (const survival of [false, true]) {
                for (const skips of [false, true]) assert.equal(await reads(message, {orders, survival, skips}), 0, `${message} ${orders} ${survival} ${skips}`);
            }
        }
    }
});

test("a real message is read once; a plain order only for a survival person", async () => {
    const problem = "my boss keeps taking credit for my work, what should I do?";
    assert.equal(await reads(problem, {orders: null, survival: false}), 1);
    assert.equal(await reads(problem, {orders: true, survival: true}), 1);
    // "stay home": words already say the order.
    assert.equal(await reads("stay home", {orders: true, survival: false, skips: true}), 0);
    assert.equal(await reads("stay home", {orders: true, survival: true, skips: true}), 1);
    // Orders off: read as always, once.
    assert.equal(await reads("stay home", {orders: false, survival: false, skips: true}), 1);
});

test("a failure inside the read is no verdict", async () => {
    const turn = startTurnReads({
        canRead: true, smallTalk: false, skipsRead: true, chip: false, ordersGate: Promise.resolve(true),
        survivalTalk: Promise.resolve({}), plainReadOn: true, start: () => Promise.reject(new Error("down"))
    });
    assert.equal(await turn.planRead, null);
    const read = startTurnReads({
        canRead: true, smallTalk: false, skipsRead: false, chip: false, ordersGate: null,
        survivalTalk: Promise.resolve(null), plainReadOn: true, start: () => Promise.reject(new Error("down"))
    });
    assert.equal(await read.kindVerdict, null);
});

test("the turn still reads small talk as chat without waiting for a verdict", () => {
    assert.match(route, /const messageRead = smallTalk \? null : await kindVerdict;/);
});
