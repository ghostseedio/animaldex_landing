/** Ark snaps, how often the queue is looked at: `scripts/ark-snaps/pace.mjs`. */
import assert from "node:assert/strict";
import {test} from "node:test";
import {BUSY_MS, MAX_POLL_S, napper, nextPause} from "../../scripts/ark-snaps/pace.mjs";

const pollMs = 3000, maxMs = MAX_POLL_S * 1000;

/** The watcher's loop with nobody asking, for `forMs`: the pauses it takes. */
function quiet(forMs: number) {
    const pauses: number[] = [];
    for (let t = 0, pauseMs = pollMs; t < forMs; t += pauseMs) {
        pauseMs = nextPause({pauseMs, quietMs: t, pollMs, maxMs});
        pauses.push(pauseMs);
    }
    return pauses;
}

test("the poll stays short for a while after a request", () => {
    assert.equal(nextPause({pauseMs: maxMs, quietMs: 0, pollMs, maxMs}), pollMs);
    assert.equal(nextPause({pauseMs: pollMs, quietMs: BUSY_MS - 1, pollMs, maxMs}), pollMs);
});

test("then the pause grows, and never past the longest", () => {
    const pauses = quiet(60 * 60_000);
    assert.equal(Math.max(...pauses), maxMs);
    assert.ok(pauses.every((p, i) => i === 0 || p >= pauses[i - 1]));
});

test("a quiet hour asks less than a quarter as often as every 3 s", () => {
    const asked = quiet(2 * 60 * 60_000).length - quiet(60 * 60_000).length;
    assert.ok(asked <= (60 * 60_000) / pollMs / 4, `${asked} looks`);
});

test("a request waits at most the longest pause to be noticed: under 20 s more than before", () => {
    assert.ok(maxMs - pollMs <= 20_000);
});

test("a queue that does not answer is left alone", () => {
    assert.equal(nextPause({pauseMs: pollMs, quietMs: 0, failed: true, pollMs, maxMs}), maxMs);
});

test("a longest pause under the poll never shortens the poll", () => {
    assert.equal(nextPause({pauseMs: 30_000, quietMs: BUSY_MS, pollMs: 30_000, maxMs}), 30_000);
});

test("a stop ends the pause at once", async () => {
    const nap = napper();
    const started = Date.now();
    const slept = nap.sleep(60_000);
    nap.wake();
    await slept;
    assert.ok(Date.now() - started < 1000);
});
