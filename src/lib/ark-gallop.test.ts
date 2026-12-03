/**
 * STRUGGLE (coordinator 70, 2026-12-03): a rig's `gallop` (a real stride with a suspension, struggle/gallop/gallop.py)
 * plays above its run's pace, by the distance covered, so a chase's 15-19 m/s turns its legs 3-4 times a second.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {cyclesFor, paceClip, type RigClipData} from "@/ark-scene/rig-player";
import {gaitHzMax} from "@/ark-scene/gait-cadence";

// The wolf staged 2026-12-03 (drawn 1.369 m, model a unit long): its run 0.518 a stride at 2.94 lengths a second; its
// gallop 4.6 m a stride at 18.8 m/s.
const wolf = 1.369;
const run = {name: "run", ground_speed: 2.938, seconds: 0.176, frames: 16, loop: true} as unknown as RigClipData;
const gallop = {name: "gallop", ground_speed: 18.82 / wolf, seconds: 4.598 / 18.82, frames: 24, loop: true} as unknown as RigClipData;
const walk = {name: "walk", ground_speed: 1.469, seconds: 0.279, frames: 24, loop: true} as unknown as RigClipData;

test("the gallop is picked above the run's pace, the run below", () => {
    assert.equal(paceClip(3.5, [walk, run, gallop])?.name, "run");
    assert.equal(paceClip(15 / wolf, [walk, run, gallop])?.name, "gallop");
    assert.equal(paceClip(18.82 / wolf, [run, gallop], "run")?.name, "gallop");
});

test("at a chase's pace the gallop's legs turn under the cadence cap: the paws keep up with the ground", () => {
    for (const ms of [12, 15, 18.82]) {
        const hz = cyclesFor(gallop, ms / wolf);
        assert.ok(hz < gaitHzMax(1.325), `${ms} m/s: ${hz.toFixed(2)} Hz`);
        assert.ok(hz > 2 && hz < 4.5, `${ms} m/s: ${hz.toFixed(2)} Hz`);
    }
    // the run would need 3.9 times the cap at 18.8 m/s: its paws slid most of the way
    assert.ok(cyclesFor(run, 18.82 / wolf) > 3.5 * gaitHzMax(1.325));
});
