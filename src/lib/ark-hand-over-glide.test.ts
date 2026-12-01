/**
 * The hand-over glide (`src/ark-scene/hand-over-glide.ts`): a jump faster than an animal's kind can go is drawn as a
 * glide within its pace (no frame of it a jump to the teleport watch), a jump across the island is taken at once, and
 * an animal moving at its own pace is drawn exactly where it is.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {glideStep, GLIDE_SNAP, paceLimit, type Glide} from "@/ark-scene/hand-over-glide";

const DT = 1 / 60;

test("moving at its own pace: drawn where it is, no offset", () => {
    let g: Glide | null = null;
    for (let i = 0; i <= 120; i++) {
        const r = glideStep(g, {x: i * 0.03, y: 0, z: 0}, i * DT, 2);
        g = r.glide;
        assert.equal(r.x, i * 0.03);
        assert.equal(r.jumped, 0);
    }
});

test("a re-layout's 4.75 m jump: drawn where it was, then eased there, no frame faster than the watch allows", () => {
    const fastest = 1.2; // a tortoise's kind: the watch's floor of 3 m/s
    let g: Glide | null = null;
    let last = {x: 0, y: 0, z: 0};
    let frames = 0;
    let arrived = -1;
    for (let i = 0; i < 240; i++) {
        const raw = {x: i < 30 ? 0 : 4.75, y: 0, z: 0};
        const r = glideStep(g, raw, i * DT, fastest);
        g = r.glide;
        if (i === 30) assert.ok(r.jumped > 4.7, "the jump is seen");
        if (i > 0) {
            const step = Math.hypot(r.x - last.x, r.y - last.y, r.z - last.z);
            assert.ok(step <= paceLimit(fastest, DT) + 1e-9, `frame ${i}: ${step} m`);
            frames++;
        }
        if (arrived < 0 && i > 30 && Math.abs(r.x - 4.75) < 1e-3) arrived = i;
        last = r;
    }
    assert.ok(frames > 0);
    // (Within its pace's allowance, 4.75 m at about 4.3 m/s: in a little over a second.)
    assert.ok(arrived > 30 && (arrived - 30) * DT < 1.6, `arrived after ${((arrived - 30) * DT).toFixed(2)} s`);
});

test("a gap wider than its pace allows in GLIDE_MOST_S closes faster, still within the time", () => {
    let g: Glide | null = null;
    let r = glideStep(g, {x: 0, y: 0, z: 0}, 0, 1);
    g = r.glide;
    r = glideStep(g, {x: 20, y: 0, z: 0}, DT, 1);
    g = r.glide;
    for (let i = 2; i < 200; i++) {
        r = glideStep(g, {x: 20, y: 0, z: 0}, i * DT, 1);
        g = r.glide;
    }
    assert.ok(Math.abs(r.x - 20) < 0.05, `closed: ${r.x}`);
});

test("a jump across the island is taken at once; a frame long after the last starts afresh", () => {
    let g: Glide | null = glideStep(null, {x: 0, y: 0, z: 0}, 0, 2).glide;
    const far = glideStep(g, {x: GLIDE_SNAP + 1, y: 0, z: 0}, DT, 2);
    assert.equal(far.x, GLIDE_SNAP + 1);
    g = far.glide;
    const later = glideStep(g, {x: 0, y: 0, z: 0}, 5, 2);
    assert.equal(later.x, 0);
    const reset = glideStep(later.glide, {x: 9, y: 0, z: 0}, 5 + DT, 2, true);
    assert.equal(reset.x, 9);
});
