/**
 * ANIMATIONS (the owner's swamp eel, 2026-12-05: a wild Asian swamp eel on the wild island's wetland "glitching all over
 * the place and under the ground after coming from the water"). The continuity guard as the scene runs it
 * (`index.ts` guardContinuity): in the water its height is not judged and its drawn height is the pose's; on land the
 * drawn height is the pose's plus the guard's offset. The eel's way out of a lake whose surface is 6 m up (a lake above
 * the sea, as the wild island's), with the edge flipping between its water pose and the bank's for half a second.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {continuityHeight, continuityStep, type ContinuityState} from "@/ark-scene/continuity";

const EEL = {top: 0.6, walk: 0.15, length: 0.6};
const DT = 1 / 60;
const LAKE_TOP = 6;
/** The bank: the bed rises to the surface at x = 0 and on to 6.2 m by x = 2. */
const groundAt = (x: number) => LAKE_TOP + 0.1 * x;

/** The eel's pose: on the bed in the water, on the ground on land; around x = 0 the pose flips wet and dry each frame. */
const poseAt = (i: number) => {
    const x = -1 + i * DT * 0.15;
    const flip = Math.abs(x) < 0.04 ? i % 2 === 0 : x < 0;
    return {x, wet: flip, base: flip ? Math.min(groundAt(x), LAKE_TOP - 0.01) + 0.005 : groundAt(x)};
};

/** Each frame as `guardContinuity` draws it, with the old height rule (`old`: 0 in the water) or `continuityHeight`. */
const replay = (old: boolean, frames: number) => {
    let state: ContinuityState | null = null;
    let most = 0;
    let under = 0;
    let last: number | null = null;
    for (let i = 0; i < frames; i++) {
        const p = poseAt(i);
        const ry = old ? (p.wet ? 0 : p.base) : continuityHeight(state, p.base, p.wet);
        const out = continuityStep(state, p.x, ry, 0, i * DT, EEL);
        state = out.state;
        state.seen = true;
        const dy = out.step.y - ry;
        const drawn = p.wet ? p.base : p.base + dy;
        if (last !== null) most = Math.max(most, Math.abs(drawn - last));
        last = drawn;
        if (!p.wet && drawn < groundAt(p.x) - 0.01) under++;
    }
    return {most, under};
};

test("out of a lake above the sea, the eel is never drawn under the bank and never jumps (no step over 5 cm a frame)", () => {
    // (10 Ark seconds of the way out at 60 frames a second: in the water, the flipping edge, then up the bank.)
    const frames = Math.round(14 / 0.15 / DT / 10);
    const now = replay(false, frames);
    assert.ok(now.most < 0.05, `largest step ${(now.most * 100).toFixed(1)} cm a frame`);
    assert.equal(now.under, 0, "frames under the bank");
    // (The rule before: the first frame out read as a 6 m leap, the eel held under the bank and walked back up.)
    const before = replay(true, frames);
    assert.ok(before.under > 30, `before: ${before.under} frames under the bank`);
    assert.ok(before.most > 1, `before: a step of ${before.most.toFixed(2)} m a frame`);
});

test("in the water nothing is judged: a dive or a breath of any size moves the eel as the water layer says", () => {
    let state: ContinuityState | null = null;
    for (let i = 0; i < 60; i++) {
        const y = 5 + (i === 30 ? -0.8 : 0);
        const out = continuityStep(state, 0, continuityHeight(state, y, true), 0, i * DT, EEL);
        state = out.state;
        state.seen = true;
        assert.equal(out.step.caught, 0);
    }
});
