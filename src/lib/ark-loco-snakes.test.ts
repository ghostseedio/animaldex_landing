/**
 * The snakes on the ground (PETS-RIG lean stage 9; the owner, 2026-12-01: "also improve blender animations for
 * snakes"). Lateral undulation is laid on the head's own trail: every point of the body lies where the head was, so
 * nothing slips sideways and a turn is traced by the whole body; the numbers are measured ones (Hu et al. 2009,
 * Marvi et al. 2013); the strike draws the front into an S and lunges while the rear half stays where it lies.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {Vector3} from "three";
import {headWeave, LEGLESS, leglessShape, leglessSlip, newSnakeTrail, pushSnakeTrail, rectilinearAdvance, RECTILINEAR_STEP_M, rectilinearShift, seedSnakeTrail, trailAt} from "@/ark-scene/locomotion/legless";
import {COIL_THICKNESS, drapedOverLimb, laidOnCoil, raisedFront, strikeFront} from "@/ark-scene/locomotion/l2-drivers";

test("snakes: lateral undulation and rectilinear creeping from the measured numbers", () => {
    // Hu et al. 2009 (milk snakes): wavelength 0.4 L, amplitude 0.1 L; a cycle carries it one wavelength (no slip).
    assert.equal(LEGLESS.lateral.waves, 2.5);
    assert.equal(LEGLESS.lateral.side, 0.1);
    assert.ok(Math.abs(LEGLESS.lateral.advance - 1 / LEGLESS.lateral.waves) < 1e-9);
    assert.ok(leglessSlip("lateral") < 0.02, `slip ${leglessSlip("lateral")}`);
    // Marvi et al. 2013: V/f = 0.0275 L / 0.0028 L cm, about 9.8 cm a cycle; wavelength 0.35 L; strain 0.18.
    assert.ok(Math.abs(RECTILINEAR_STEP_M - 0.0982) < 0.001);
    assert.ok(Math.abs(rectilinearAdvance(1) - 0.0982) < 0.001);
    assert.equal(rectilinearAdvance(0.3), 0.2);
    assert.equal(rectilinearAdvance(5), 0.05);
    const creep = leglessShape("rectilinear", 0, 1.5);
    assert.ok(Math.abs(1 / creep.waves - 0.35) < 1e-9);
    assert.equal(creep.side, 0);
    assert.ok(Math.abs(creep.advance - 0.0982 / 1.5) < 0.001);
    // The stretch wave's strain (its displacement's slope along the body) peaks at the measured 0.18.
    let most = 0;
    for (let i = 0; i < 200; i++) {
        const s = i / 200;
        most = Math.max(most, Math.abs(rectilinearShift(creep, s + 0.001, 0.3) - rectilinearShift(creep, s, 0.3)) / 0.001);
    }
    assert.ok(Math.abs(most - 0.18) < 0.01, `strain ${most}`);
});

test("snakes: the body lies on the head's trail, with no sideways slip, and traces a turn", () => {
    const L = 1;
    const amp = 0.1 * L;
    const lambda = 0.4 * L;
    const trail = newSnakeTrail();
    // Laid straight back along +z's opposite, then the head crawls 3 lengths along +z, weaving.
    seedSnakeTrail(trail, [0, 0], [0, -L], L);
    const step = 0.002;
    for (let z = step; z <= 3 * L; z += step) pushSnakeTrail(trail, headWeave(z, amp, lambda), z);
    // Every point within the body lies on the head's path: its sideways offset is the weave where the head was then.
    const at = {x: 0, z: 0};
    let worst = 0;
    for (let k = 0; k <= 20; k++) {
        trailAt(trail, (k / 20) * L, at);
        worst = Math.max(worst, Math.abs(at.x - headWeave(at.z, amp, lambda)));
    }
    assert.ok(worst < 0.005 * L, `off the head's path by ${worst}`);
    // A turn: the head on a quarter circle of radius 0.6 L; the body behind it on that circle, not swung round.
    const turn = newSnakeTrail();
    const R = 0.6 * L;
    seedSnakeTrail(turn, [0, 0], [0, -L], L);
    for (let a = 0; a <= Math.PI / 2; a += 0.002) pushSnakeTrail(turn, R - R * Math.cos(a), R * Math.sin(a));
    for (let k = 1; k <= 8; k++) {
        trailAt(turn, (k / 8) * R * 0.9 * (Math.PI / 2) * 0.99, at);
        assert.ok(Math.abs(Math.hypot(at.x - R, at.z) - R) < 0.01 * L, `point ${k} off the arc`);
    }
});

test("snakes: the strike draws the front into an S and lunges; the rear half stays where it lies", () => {
    const n = 25;
    const arc: number[] = [];
    const lying = (): Vector3[] => Array.from({length: n}, (_, k) => new Vector3(0, 0.02, -k / (n - 1)));
    for (let k = 0; k < n; k++) arc.push(k / (n - 1));
    const rest = lying();
    const ready = lying();
    strikeFront(ready, arc, 0.32);
    const lunge = lying();
    strikeFront(lunge, arc, 0.55);
    for (let k = 0; k < n; k++) {
        if (arc[k] < 0.46) continue;
        assert.ok(ready[k].distanceTo(rest[k]) < 1e-9 && lunge[k].distanceTo(rest[k]) < 1e-9, `rear point ${k} moved`);
    }
    // Ready: the snout drawn back (no more than half the front's length ahead of the anchor), raised, the neck in an S.
    const anchor = rest.findIndex((_, k) => arc[k] >= 0.45);
    const a = arc[anchor];
    const ahead = (p: Vector3) => p.z - rest[anchor].z;
    assert.ok(ahead(ready[0]) < 0.55 * a, `ready snout ${ahead(ready[0])}`);
    assert.ok(ready[0].y > rest[0].y + 0.04, "the head is raised");
    assert.ok(Math.max(...ready.slice(0, anchor).map((p) => Math.abs(p.x))) > 0.05, "the neck is in an S");
    // Lunge: nearly straight out to full reach.
    assert.ok(ahead(lunge[0]) > 0.85 * a, `lunge snout ${ahead(lunge[0])}`);
    // The front keeps its length (each part within a quarter of its own).
    for (const pose of [ready, lunge]) {
        for (let k = 0; k < anchor; k++) {
            const part = pose[k].distanceTo(pose[k + 1]);
            assert.ok(part > 0.75 / (n - 1) && part < 1.25 / (n - 1), `part ${k} ${part}`);
        }
    }
});

test("snakes at rest: an awake coil holds its neck up; on a limb the coils drape over it, keeping the body's length (stage 10)", () => {
    // A straight 1 m body along z, 25 chain points, lying 2 cm high (its half-thickness).
    const n = 25;
    const rest = Array.from({length: n}, (_, k) => new Vector3(0, 0.02, 0.5 - k / (n - 1)));
    const arc = rest.map((_, k) => k / (n - 1));
    const coil = rest.map((p) => p.clone());
    laidOnCoil(rest, 0.5, COIL_THICKNESS, coil);
    const lengthOf = (pts: Vector3[]) => pts.slice(1).reduce((sum, p, k) => sum + p.distanceTo(pts[k]), 0);
    const flat = lengthOf(coil);
    // Awake: the head lifted (7% of a length, plus the coil's own), the rear untouched.
    const awake = coil.map((p) => p.clone());
    raisedFront(awake, arc, 1, 0, 0);
    assert.ok(awake[0].y - coil[0].y > 0.06, `head up ${awake[0].y - coil[0].y}`);
    for (let k = 5; k < n; k++) assert.ok(awake[k].distanceTo(coil[k]) < 1e-9, `rear moved at ${k}`);
    // Draped over a 6 cm limb: nothing inside the limb, the length kept within 3%, and a loop hanging below its top.
    const rb = 0.06;
    const draped = coil.map((p) => p.clone());
    drapedOverLimb(draped, rest, rb);
    for (const p of draped) assert.ok(Math.hypot(p.x, p.y + rb) >= rb - 1e-9, `inside the limb at ${p.x.toFixed(3)},${p.y.toFixed(3)}`);
    assert.ok(Math.abs(lengthOf(draped) - flat) / flat < 0.03, `length ${lengthOf(draped)} vs ${flat}`);
    assert.ok(Math.min(...draped.map((p) => p.y)) < -0.02, "no coil hangs down the limb's side");
});

test("snakes: the tongue flick from the measured numbers (Ryerson & Schwenk 2022, 2014)", async () => {
    const {tongueAt, tongueOscillations, tongueReach, TONGUE_PERIOD} = await import("@/ark-scene/snake-tongue");
    // A full oscillation under 0.1 s; 7.2 oscillations a bout on a 0.8 m water snake, 10 on the smallest, 3-4 on the biggest.
    assert.ok(TONGUE_PERIOD < 0.1);
    assert.equal(tongueOscillations(0.8), 7);
    assert.equal(tongueOscillations(0.3), 10);
    assert.ok(tongueOscillations(1.2) <= 4 && tongueOscillations(4.4) === 3);
    // Reach 3.3 cm at 0.8 m; relatively smaller on a big python.
    assert.ok(Math.abs(tongueReach(0.8) - 0.033) < 1e-9);
    assert.ok(tongueReach(4.4) / 4.4 < tongueReach(0.8) / 0.8);
    // Over 60 s on the move: bouts about every 1.5 s, each out to full reach by the third oscillation, the tip swinging.
    let bouts = 0;
    let was = false;
    let full = 0;
    let swing = 0;
    for (let t = 0; t < 60; t += 0.005) {
        const f = tongueAt(t, 0.37, 0.8, 1.5);
        if (f.out > 0.001 && !was) bouts++;
        was = f.out > 0.001;
        full = Math.max(full, f.out);
        swing = Math.max(swing, Math.abs(f.swing));
    }
    assert.ok(bouts >= 38 && bouts <= 41, `bouts ${bouts}`);
    assert.ok(full > 0.99 && swing > 0.4 && swing <= 0.48 + 1e-9);
    // None when asleep or striking.
    assert.equal(tongueAt(12.3, 0.37, 0.8, 0).out, 0);
});

test("snakes: swimming at the surface from Fosseries et al. 2025 (rat snake), head up, the wave growing to the tail", () => {
    const {SNAKE_SWIM, snakeSwimAmplitude, surfaceSwim} = require("@/ark-scene/locomotion/l2-drivers") as typeof import("@/ark-scene/locomotion/l2-drivers");
    // Table 2, Zamenis longissimus, per SVL; SVL 0.84 L: wavelength 0.82 SVL, amplitudes 0.108 / 0.120 / 0.204 SVL.
    assert.ok(Math.abs(SNAKE_SWIM.wavelength - 0.82 * 0.84) < 0.005);
    assert.ok(Math.abs(snakeSwimAmplitude(0) - 0.108 * 0.84) < 0.002);
    assert.ok(Math.abs(snakeSwimAmplitude(1) - 0.204 * 0.84) < 0.002);
    // A beat carries it 0.67 / 1.09 SVL: the wave runs back faster than the body goes forward (slip).
    assert.ok(Math.abs(SNAKE_SWIM.stride - (0.67 / 1.09) * 0.84) < 0.01);
    assert.ok(SNAKE_SWIM.wavelength > SNAKE_SWIM.stride);
    const rest = Array.from({length: 25}, (_, k) => new Vector3(0, 0, 1 - k / 24));
    const out = rest.map((p) => p.clone());
    surfaceSwim(out, rest, 1, 1, 0.3, 1);
    assert.ok(out[0].y > 0.03 && out[24].y === 0, "head up, tail at the surface");
    let tailMost = 0;
    let headMost = 0;
    for (let c = 0; c < 1; c += 0.01) {
        const o = rest.map((p) => p.clone());
        surfaceSwim(o, rest, 1, 1, c, 1);
        tailMost = Math.max(tailMost, Math.abs(o[24].x));
        headMost = Math.max(headMost, Math.abs(o[0].x));
    }
    assert.ok(tailMost > headMost * 1.7);
});

test("snakes: up a trunk the S is wrapped round the bark, keeping its length along it", () => {
    const {wrappedOnTrunk} = require("@/ark-scene/locomotion/l2-drivers") as typeof import("@/ark-scene/locomotion/l2-drivers");
    const r = 0.23;
    const pts = [new Vector3(0.12, 0.015, 0), new Vector3(-0.3, 0.015, 0.1), new Vector3(0, 0.015, 0.2)];
    const out = pts.map((p) => p.clone());
    wrappedOnTrunk(out, 0, r);
    for (let k = 0; k < pts.length; k++) {
        // On the bark: the same height over it as before, at the trunk's axis (0, -r).
        assert.ok(Math.abs(Math.hypot(out[k].x, out[k].y + r) - (r + 0.015)) < 1e-9);
        // Round it by the arc it lay out to the side.
        assert.ok(Math.abs(Math.atan2(out[k].x, out[k].y + r) * (r + 0.015) - pts[k].x) < 1e-9);
        assert.equal(out[k].z, pts[k].z);
    }
});

test("snakes: a swallowed catch's bulge goes from the jaws down to the middle of the body", () => {
    const {swallowAt} = require("@/ark-scene/locomotion/l2-drivers") as typeof import("@/ark-scene/locomotion/l2-drivers");
    assert.equal(swallowAt(0.2).show, 0);
    assert.equal(swallowAt(0.5).show, 0);
    assert.ok(swallowAt(0.75).s > 0.05 && swallowAt(0.75).s < swallowAt(0.9).s && swallowAt(0.75).show === 1);
    assert.ok(Math.abs(swallowAt(0.95).s - 0.35) < 1e-9 && swallowAt(0.95).show === 1);
    assert.equal(swallowAt(1).show, 0);
});
