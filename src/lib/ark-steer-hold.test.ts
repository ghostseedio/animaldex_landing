/**
 * PC-FEEL, the owner's report (coordinator 70, 2026-12-04): pressing Steer keeps the animal exactly as it was drawn
 * (asleep, lying, perched, afloat, mid-behaviour) until the first move; then it rises over `RISE_S`, never a snap.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {holdsAtPress, RISE_S, STEER_PEEK_S, steerPeekDone, SteerHold, TURN_RELEASE} from "@/ark-scene/steer-hold";

test("held at the press: asleep, resting, preening, afloat; never on the move or in the air", () => {
    assert.equal(holdsAtPress("sleep", true, false), true);
    assert.equal(holdsAtPress(null, true, false), true, "asleep on a rig with no clip");
    for (const clip of ["idle", "lie", "rest", "sit", "preen", "groom", "graze", "eat", "paddle", "perch"]) assert.equal(holdsAtPress(clip, false, false), true, clip);
    for (const clip of ["walk", "run", "swim", "fly", "glide", "hop", "climb", "leap", "takeoff"]) assert.equal(holdsAtPress(clip, false, false), false, clip);
    assert.equal(holdsAtPress("idle", false, true), false, "in the air");
    assert.equal(holdsAtPress(null, false, false), false, "no rig and awake: nothing to hold");
});

test("held exactly until a move; a turn in place is a move; then it rises over RISE_S and is let go", () => {
    const lying = {x: 3, z: 4, base: 1, yaw: 0.5, pitch: 0, roll: 1.2};
    const steered = {x: 3.1, z: 4, base: 1.05, yaw: 0.5, pitch: 0, roll: 0, afloat: false};
    const h = new SteerHold(lying, "sleep", true);
    // (Still: held however long, its mover's small settling not counted.)
    for (let t = 0; t < 10; t += 0.5) assert.deepEqual(h.step({moving: false, yaw: 0.5 + (t ? 0.01 : 0)}, t), {phase: "held", k: 0});
    assert.ok(h.held());
    // (A turn in place lets it go.)
    assert.equal(h.step({moving: false, yaw: 0.5 + TURN_RELEASE * 1.5}, 10).phase, "rising");
    assert.ok(!h.held());
    const mid = h.step({moving: true, yaw: 0.6}, 10 + RISE_S / 2);
    assert.equal(mid.phase, "rising");
    assert.ok(mid.k > 0.3 && mid.k < 0.7, `half way: ${mid.k}`);
    const drawn = h.mix(steered, mid.k);
    assert.ok(drawn.roll > 0 && drawn.roll < lying.roll, "coming up off its side, not snapped");
    assert.equal(drawn.afloat, false, "its steered pose's flags");
    assert.deepEqual(h.mix(steered, 0), {...steered, ...lying}, "k 0: as held");
    assert.deepEqual(h.mix(steered, 1), steered, "k 1: as steered");
    assert.equal(h.step({moving: true, yaw: 0.6}, 10 + RISE_S + 0.01).phase, "done");
});

test("moving, taking off or jumping lets it go at once", () => {
    const pose = {x: 0, z: 0, base: 0, yaw: 0, pitch: 0, roll: 0};
    assert.equal(new SteerHold(pose, "idle", false).step({moving: true, yaw: 0}, 0).phase, "rising");
    assert.equal(new SteerHold(pose, "idle", false).step({moving: false, yaw: 0, aloft: true}, 0).phase, "rising");
    assert.equal(new SteerHold(pose, "idle", false).step({moving: false, yaw: 0, leaping: true}, 0).phase, "rising");
    const waiting = new SteerHold(pose, "idle", false);
    assert.equal(waiting.step(null, 0).phase, "held", "no pose yet: held");
    assert.equal(waiting.step({moving: false, yaw: 0.5}, 0.1).phase, "held", "its heading settling at first is no turn");
    assert.equal(waiting.step({moving: false, yaw: 0.5}, 1).phase, "held");
    assert.equal(waiting.step({moving: false, yaw: 0.7}, 1.1).phase, "rising", "then a turn is");
});

test("another animal's card tapped while steering closes after a few seconds or on the next move", () => {
    const still = {at: 10, x: 0, z: 0, moving: false};
    assert.equal(steerPeekDone(still, {x: 0, z: 0, moving: false}, 10 + STEER_PEEK_S - 0.1), false, "still: shown");
    assert.equal(steerPeekDone(still, {x: 0, z: 0, moving: false}, 10 + STEER_PEEK_S), true, "its few seconds up");
    assert.equal(steerPeekDone(still, {x: 0.05, z: 0, moving: true}, 11), true, "it sets off");
    const going = {at: 10, x: 0, z: 0, moving: true};
    assert.equal(steerPeekDone(going, {x: 0.5, z: 0, moving: true}, 10.5), false, "tapped on the move: not closed at once");
    assert.equal(steerPeekDone(going, {x: 1.2, z: 0, moving: true}, 11), true, "gone on a metre");
});

test("let go by a spin, it turns at the spin's own pace while it eases up, never the quicker for having been held", () => {
    const hold = new SteerHold({x: 0, z: 0, base: 0, yaw: 0.3, pitch: 0, roll: 0}, "idle", false);
    const rate = 3.49, dt = 1 / 60;
    let last = 0.3, most = 0;
    for (let f = 0; f <= 120; f++) {
        const t = f * dt;
        const yaw = 0.5 + rate * Math.max(t - 0.5, 0);
        const step = hold.step({moving: false, yaw}, t);
        const to = {x: 0, z: 0, base: 0, yaw, pitch: 0, roll: 0};
        const drawn = step.phase === "held" ? 0.3 : step.phase === "done" ? yaw : hold.mix(to, step.k).yaw;
        if (step.phase !== "held") most = Math.max(most, (drawn - last) / dt);
        last = drawn;
    }
    // (Its offset at the release, 0.2 and the turn that let it go, is eased in on top.)
    assert.ok(most < rate + (0.34 * 1.5) / RISE_S + 0.05, `${most.toFixed(2)} rad/s`);
    assert.ok(Math.abs(last - (0.5 + rate * 1.5)) < 1e-6, "and ends where its mover has it");
});
