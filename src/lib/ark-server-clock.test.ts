import assert from "node:assert/strict";
import test from "node:test";
import {ARK_CLOCK_SLEW, ARK_CLOCK_STEP_OVER_MS, ArkServerClock, arkClockOffsetOf, arkSyncClock} from "@/ark-scene/shared-clock";

/** A fake device: its wall clock (settable, can jump) and its monotonic clock (only moves on). */
const device = (wall: number) => {
    const d = {wall, mono: 1000, hidden: false};
    const clock = new ArkServerClock(() => d.wall, () => d.mono, () => d.hidden);
    const run = (ms: number) => {
        d.wall += ms;
        d.mono += ms;
    };
    return {d, clock, run};
};
const SERVER = 1_800_000_000_000;

test("LOCATION clock: two devices 3 s apart read the same server time once measured", async () => {
    const a = device(SERVER);
    const b = device(SERVER + 3000);
    // Each asks the server (no network delay here): the server answers its own time.
    for (const x of [a, b]) {
        const serverNow = () => SERVER + (x.d.mono - 1000);
        await arkSyncClock({clock: x.clock, samples: 3, fetch: (async () => ({ok: true, json: async () => ({now: serverNow()})})) as unknown as typeof fetch});
    }
    assert.ok(Math.abs(a.clock.nowMs() - b.clock.nowMs()) < 1, `${a.clock.nowMs() - b.clock.nowMs()}`);
    a.run(60_000);
    b.run(60_000);
    assert.ok(Math.abs(a.clock.nowMs() - b.clock.nowMs()) < 1);
});

test("LOCATION clock: the quickest round trip wins (NTP's rule)", () => {
    const best = arkClockOffsetOf([
        {sent: 0, received: 400, server: 1000},
        {sent: 1000, received: 1020, server: 1510},
        {sent: 2000, received: 2300, server: 2900}
    ]);
    assert.deepEqual(best, {offset: 500, rtt: 20});
    assert.equal(arkClockOffsetOf([]), null);
});

test("LOCATION clock: a later correction while shown is slewed, never stepped, and the clock never runs back", () => {
    const {clock, run} = device(SERVER);
    assert.equal(clock.setOffset(0), "step");
    clock.markShown();
    // The device drifts 2 s: the new measure says the server is 2 s behind.
    assert.equal(clock.setOffset(-2000), "slew");
    let last = clock.nowMs();
    let biggest = 0;
    for (let i = 0; i < 2400; i++) {
        run(16);
        const now = clock.nowMs();
        const step = now - last;
        assert.ok(step > 0, "the world clock never runs back");
        biggest = Math.max(biggest, Math.abs(step - 16));
        last = now;
    }
    // At most the slew's share of a frame off real time; fully in after 2 s / 10%.
    assert.ok(biggest <= 16 * ARK_CLOCK_SLEW + 0.01, `${biggest}`);
    assert.equal(clock.offsetAt(), -2000);
});

test("LOCATION clock: hidden, or a broken clock, a correction lands at once", () => {
    const h = device(SERVER);
    h.clock.setOffset(0);
    h.clock.markShown();
    h.d.hidden = true;
    assert.equal(h.clock.setOffset(5000), "step");
    assert.equal(h.clock.offsetAt(), 5000);
    const w = device(SERVER);
    w.clock.setOffset(0);
    w.clock.markShown();
    assert.equal(w.clock.setOffset(ARK_CLOCK_STEP_OVER_MS + 1), "step");
});

test("LOCATION clock: the device's wall clock jumping mid-visit moves nothing (monotonic from one anchor)", () => {
    const {d, clock, run} = device(SERVER);
    clock.setOffset(0);
    const before = clock.nowMs();
    d.wall += 3_600_000; // the OS sets the clock an hour on
    run(16);
    assert.ok(Math.abs(clock.nowMs() - before - 16) < 0.01);
});

test("LOCATION clock: a measure within the noise changes nothing", () => {
    const {clock} = device(SERVER);
    clock.setOffset(100);
    clock.markShown();
    assert.equal(clock.setOffset(105), "same");
    assert.equal(clock.offsetAt(), 100);
});
