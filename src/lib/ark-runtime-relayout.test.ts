import assert from "node:assert/strict";
import test from "node:test";
import {ARK_RELAYOUT_MOST_MS, ARK_RELAYOUT_REST_MS, ArkRelayoutQueue, ArkRelayouts, arkViewAtRest, type ArkRelayout} from "@/ark-scene/runtime/relayout";

type Read = {day: number};

test("relayout: the view is at rest with no pointer down, no flight and the last input a second ago", () => {
    assert.equal(ARK_RELAYOUT_REST_MS, 1000);
    assert.equal(ARK_RELAYOUT_MOST_MS, 20_000);
    assert.equal(arkViewAtRest(0, false, 1000), true);
    assert.equal(arkViewAtRest(0, false, Infinity), true, "no input yet");
    assert.equal(arkViewAtRest(1, false, 60_000), false, "a pointer down (a drag however long)");
    assert.equal(arkViewAtRest(2, false, 60_000), false, "a pinch");
    assert.equal(arkViewAtRest(0, true, 60_000), false, "the camera on a flight");
    assert.equal(arkViewAtRest(0, false, 999), false, "just let go: the glide is still on");
    assert.equal(arkViewAtRest(0, false, 400, 300), true, "its own rest time");
});

test("relayout queue: nothing waits until asked; what is asked is taken once", () => {
    const queue = new ArkRelayoutQueue<Read>();
    assert.equal(queue.pending, false);
    assert.equal(queue.due(0, true), false);
    assert.equal(queue.take(), null);
    queue.ask(null, false, 100);
    assert.equal(queue.pending, true);
    assert.equal(queue.read, null);
    assert.deepEqual(queue.take(), {whole: null, entrances: false});
    assert.equal(queue.pending, false);
    assert.equal(queue.take(), null, "never laid out twice");
});

test("relayout queue: due at rest, or once it has waited 20 s from its first ask", () => {
    const queue = new ArkRelayoutQueue<Read>();
    queue.ask(null, false, 1000);
    assert.equal(queue.due(1000, true), true, "at rest: at once");
    assert.equal(queue.due(1000, false), false);
    assert.equal(queue.due(20_999, false), false);
    assert.equal(queue.due(21_000, false), true, "20 s of dragging");
    // (Asked again and again meanwhile: the wait still counts from the first ask, not the last.)
    queue.ask(null, false, 15_000);
    queue.ask(null, true, 20_500);
    assert.equal(queue.due(20_999, false), false);
    assert.equal(queue.due(21_000, false), true);
    queue.take();
    // (Taken, the next ask waits afresh.)
    queue.ask(null, false, 30_000);
    assert.equal(queue.due(49_999, false), false);
    assert.equal(queue.due(50_000, false), true);
    // (Its own longest wait.)
    const short = new ArkRelayoutQueue<Read>(5000);
    short.ask(null, false, 0);
    assert.equal(short.due(4999, false), false);
    assert.equal(short.due(5000, false), true);
});

test("relayout queue: a read is never dropped by a later ask for the roster as it is, and the newest read wins", () => {
    const a: Read = {day: 1};
    const b: Read = {day: 2};
    const queue = new ArkRelayoutQueue<Read>();
    queue.ask(a, true, 0);
    queue.ask(null, false, 10);
    assert.equal(queue.read, a);
    assert.deepEqual(queue.take(), {whole: a, entrances: true});
    // The roster first, then a read: the read is what is laid out (the roster's pins with it).
    queue.ask(null, false, 0);
    queue.ask(a, true, 10);
    assert.deepEqual(queue.take(), {whole: a, entrances: true});
    // Two reads: the newer (each read is the whole Ark), however many asks between.
    queue.ask(a, true, 0);
    queue.ask(null, false, 5);
    queue.ask(b, true, 10);
    queue.ask(null, false, 15);
    const taken = queue.take();
    assert.equal(taken?.whole, b);
    assert.equal(taken?.entrances, true);
});

test("relayout queue: the entrances are kept if any merged ask had them", () => {
    const queue = new ArkRelayoutQueue<Read>();
    queue.ask(null, false, 0);
    queue.ask(null, false, 1);
    assert.deepEqual(queue.take(), {whole: null, entrances: false});
    queue.ask(null, true, 0); // the resting rotation
    queue.ask(null, false, 1); // a zoo enclosure brought out
    assert.deepEqual(queue.take(), {whole: null, entrances: true});
    queue.ask(null, false, 0);
    queue.ask(null, true, 1);
    assert.deepEqual(queue.take(), {whole: null, entrances: true});
});

test("relayout queue: a lay-out made another way meets a wait for the roster as it is, never a read's", () => {
    const queue = new ArkRelayoutQueue<Read>();
    queue.ask(null, true, 0);
    queue.laidOut();
    assert.equal(queue.pending, false);
    const a: Read = {day: 1};
    queue.ask(a, true, 0);
    queue.ask(null, false, 1);
    queue.laidOut();
    assert.equal(queue.pending, true);
    assert.deepEqual(queue.take(), {whole: a, entrances: true});
    queue.laidOut();
    assert.equal(queue.pending, false);
});

/** A scene: every lay-out recorded with its clock; `setSnapshot` lays out through `laying`, as index.ts does. */
function scene(mostMs?: number) {
    const laid: Array<ArkRelayout<Read> & {at: number}> = [];
    let now = 0;
    let during: (() => void) | null = null;
    const relayouts: ArkRelayouts<Read> = new ArkRelayouts<Read>((whole, entrances) => setSnapshot(whole, entrances), mostMs);
    const setSnapshot = (whole: Read | null, entrances: boolean) =>
        relayouts.laying(() => {
            laid.push({whole, entrances, at: now});
            const then = during;
            during = null;
            then?.();
        });
    return {
        relayouts,
        laid,
        setSnapshot,
        at: (ms: number) => (now = ms),
        now: () => now,
        /** Something asked for in the middle of the next lay-out. */
        during: (call: () => void) => (during = call)
    };
}

test("relayouts: a recording (or the mount) lays out at once and never queues", () => {
    const s = scene();
    const a: Read = {day: 1};
    s.relayouts.ask(a, true, 0, false, true);
    s.relayouts.ask(null, false, 1, false, true);
    assert.deepEqual(s.laid.map(({whole, entrances}) => ({whole, entrances})), [{whole: a, entrances: true}, {whole: null, entrances: false}]);
    assert.equal(s.relayouts.queue.pending, false);
    assert.equal(s.relayouts.frame(100_000, false), false);
});

test("relayouts: at rest a re-layout is laid out at once, as before", () => {
    const s = scene();
    const a: Read = {day: 1};
    s.relayouts.ask(a, true, 0, true, false);
    assert.equal(s.laid.length, 1);
    assert.equal(s.laid[0].whole, a);
    assert.equal(s.relayouts.queue.pending, false);
    assert.equal(s.relayouts.frame(16, true), false, "nothing left to lay out");
});

test("relayouts: while the reader drags, one merged re-layout waits; laid out at rest, once", () => {
    const s = scene();
    const a: Read = {day: 1};
    // Frames at 60 fps over a 12 s drag; asks come throughout (the read, the zoo's near-kept, the rotation).
    let pointers = 1;
    let inputAt = 0;
    const asks: Array<[number, Read | null, boolean]> = [[1000, null, false], [4000, a, true], [7000, null, false], [9000, null, true]];
    let next = 0;
    for (let t = 0; t <= 20_000; t += 1000 / 60) {
        const ms = Math.round(t);
        s.at(ms);
        if (ms >= 12_000 && pointers) {
            pointers = 0;
            inputAt = ms;
        }
        const atRest = arkViewAtRest(pointers, false, ms - inputAt);
        while (next < asks.length && ms >= asks[next][0]) {
            s.relayouts.ask(asks[next][1], asks[next][2], ms, atRest, false);
            next++;
        }
        s.relayouts.frame(ms, atRest);
    }
    assert.equal(next, asks.length);
    assert.equal(s.laid.length, 1, "one lay-out for the four asks");
    assert.equal(s.laid[0].whole, a, "the read");
    assert.equal(s.laid[0].entrances, true);
    assert.ok(s.laid[0].at >= 12_000 + ARK_RELAYOUT_REST_MS && s.laid[0].at < 12_000 + ARK_RELAYOUT_REST_MS + 50, `soon after the pointer was let go (${s.laid[0].at} ms)`);
    assert.equal(s.relayouts.queue.pending, false);
});

test("relayouts: 20 s of dragging lays out anyway, once, and what comes after waits its own 20 s", () => {
    const s = scene();
    const a: Read = {day: 1};
    const b: Read = {day: 2};
    for (let ms = 0; ms < 45_000; ms += 16) {
        s.at(ms);
        if (ms === 2000) s.relayouts.ask(a, true, ms, false, false);
        if (ms === 10_000 || ms === 25_008) s.relayouts.ask(null, false, ms, false, false);
        if (ms === 30_000) s.relayouts.ask(b, true, ms, false, false);
        s.relayouts.frame(ms, false); // the pointer never let go
    }
    assert.deepEqual(s.laid.map(({whole, at}) => ({whole, at})), [{whole: a, at: 22_000}], "20 s after the read was asked for, the roster's ask merged into it");
    assert.equal(s.relayouts.queue.pending, true, "the next waits its own 20 s, from 25 s");
    s.at(45_008);
    assert.equal(s.relayouts.frame(45_008, false), true);
    assert.deepEqual(s.laid.map(({whole, at}) => ({whole, at})), [{whole: a, at: 22_000}, {whole: b, at: 45_008}], "the newer read, with the roster's ask before it merged in");
    assert.equal(s.relayouts.queue.pending, false);
});

test("relayouts: a lay-out made at once meanwhile (the town's join) meets the roster's wait but not a read's", () => {
    const s = scene();
    const a: Read = {day: 1};
    s.relayouts.ask(null, true, 0, false, false);
    s.setSnapshot({day: 0}, false); // a join batch, at once
    assert.equal(s.relayouts.queue.pending, false, "nothing left to lay out again");
    s.relayouts.ask(a, true, 10, false, false);
    s.relayouts.ask(null, false, 20, false, false);
    s.setSnapshot({day: 0}, false);
    assert.equal(s.relayouts.queue.read, a, "the read still waits");
    assert.equal(s.relayouts.frame(30, true), true);
    assert.equal(s.laid[s.laid.length - 1].whole, a);
    assert.equal(s.relayouts.queue.pending, false);
});

test("relayouts: asked for in the middle of a lay-out, it waits for the next frame instead of starting inside it", () => {
    const s = scene();
    const a: Read = {day: 1};
    s.during(() => s.relayouts.ask(null, false, 0, true, false));
    s.relayouts.ask(a, true, 0, true, false);
    assert.equal(s.laid.length, 1, "not inside the read's lay-out");
    assert.equal(s.relayouts.queue.pending, true, "and not lost");
    assert.equal(s.relayouts.frame(16, true), true);
    assert.deepEqual(s.laid.map(({whole, entrances}) => ({whole, entrances})), [{whole: a, entrances: true}, {whole: null, entrances: false}]);
});
