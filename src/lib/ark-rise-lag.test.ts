/** An ordered animal at rest gets up before it turns, and then turns all the way the room turned it (`control/rise-lag.ts`). */
import assert from "node:assert/strict";
import test from "node:test";
import {RISE_LAG_MOST_S, RiseLag} from "@/ark-scene/control/rise-lag";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

test("a cat asleep at the order: no turning while it gets up, then its whole turn, caught up inside the order's settle", () => {
    const lag = new RiseLag();
    const dt = 1 / 60, rate = (2 * Math.PI) / 1.8, up = 1.2;
    let went = 0, before: number | null = null, whileUp = 0, fastest = 0;
    for (let t = 0; t <= 1.8 + 1; t += dt) {
        const spin = Math.min(t, 1.8);
        const yaw = lag.step({x: 0, z: 0, yaw: wrap(0.4 + rate * spin)}, 100 + t, t < up, t < 1.8).yaw;
        if (before !== null) {
            const d = wrap(yaw - before);
            went += d;
            if (t < up) whileUp += Math.abs(d);
            fastest = Math.max(fastest, Math.abs(d) / dt);
        }
        before = yaw;
    }
    assert.ok(whileUp < 0.08, `held while it gets up: ${whileUp.toFixed(3)} rad`);
    assert.ok(Math.abs(went - 2 * Math.PI) < 0.15, `one whole turn is drawn: ${went.toFixed(2)} rad`);
    assert.ok(fastest < rate * 1.55, "and never at a rush");
});

test("an animal on its feet is drawn exactly where the room has it", () => {
    const lag = new RiseLag();
    for (let i = 0; i < 100; i++) {
        const at = {x: i * 0.01, z: 2, yaw: i * 0.05, clip: "walk"};
        assert.equal(lag.step(at, i / 60, false, true), at);
    }
    assert.equal(lag.behind(), 0);
});

test("a get-up that never ends does not hold it for good", () => {
    const lag = new RiseLag();
    for (let i = 0; i < 600; i++) lag.step({x: 0, z: 0, yaw: 0}, i / 60, true, true);
    assert.equal(lag.behind(), RISE_LAG_MOST_S);
});
