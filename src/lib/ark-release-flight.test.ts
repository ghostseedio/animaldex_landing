import assert from "node:assert/strict";
import test from "node:test";
import {releaseCruise, releaseFlight} from "@/ark-scene/positions/release-flight";

/**
 * A released flyer flies home (lane CALLS via coordinator 70, 2026-12-05: "a flyer should fly back: take off, fly the way
 * home, land"): over the shared way home (`release-path.ts`) its height takes off from the ground, holds a cruise and
 * comes down onto its spot, smoothly; the scene marks it flying meanwhile (`index.ts` poseDrawn, `releaseFlying`).
 */

test("a flyer's way home: off the ground, up to its cruise, down onto its spot, never a jump", () => {
    for (const [d, len] of [[40, 0.3], [6, 0.015], [120, 1.2], [2, 0.3]] as const) {
        assert.equal(releaseFlight(0, d, len), 0, "on the ground where it was let go");
        assert.equal(releaseFlight(1, d, len), 0, "on its spot at home");
        let top = 0;
        let prev = 0;
        // (Every 5 cm along: never steeper than about 45 degrees up or down, so never a jump.)
        const n = Math.round(d / 0.05);
        for (let i = 1; i < n; i++) {
            const h = releaseFlight(i / n, d, len);
            assert.ok(Math.abs(h - prev) <= 0.05 + 1e-9, `${d} m: smooth at ${(i / n).toFixed(3)} (${(h - prev).toFixed(3)} in 5 cm)`);
            top = Math.max(top, h);
            prev = h;
        }
        assert.ok(Math.abs(top - releaseCruise(d, len)) < 0.02, `${d} m: up to its cruise (${top.toFixed(2)})`);
        assert.ok(top >= Math.min(0.8, d / 3) - 1e-9 && top <= 6, `${d} m: a cruise a flyer keeps (${top.toFixed(2)})`);
    }
    // (A long way: at its cruise for most of it.)
    assert.ok(releaseFlight(0.5, 100, 0.3) === releaseCruise(100, 0.3) && releaseFlight(0.1, 100, 0.3) === releaseCruise(100, 0.3));
});
