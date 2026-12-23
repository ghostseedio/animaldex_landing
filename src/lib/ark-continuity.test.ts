import assert from "node:assert/strict";
import test from "node:test";
import {continuityLimit, continuityStep, continuityTakenOver, faceGap, type ContinuityState} from "@/ark-scene/continuity";

const DONKEY = {top: 13, walk: 1.2, length: 2};
const DT = 1 / 60;

/** Runs a pose track through the guard (drawn on screen every frame); returns the drawn track and the most it moved in a frame. */
const run = (track: (t: number) => {x: number; z: number}, seconds: number, limits = DONKEY) => {
    let state: ContinuityState | null = null;
    const drawn: Array<{x: number; z: number; t: number; yaw: number | null}> = [];
    let most = 0;
    let caught = 0;
    for (let i = 0; i <= seconds / DT; i++) {
        const t = i * DT;
        const p = track(t);
        const out = continuityStep(state, p.x, 0, p.z, t, limits);
        state = out.state;
        state.seen = true;
        if (out.step.caught) caught++;
        const last = drawn[drawn.length - 1];
        if (last) most = Math.max(most, Math.hypot(out.step.x - last.x, out.step.z - last.z));
        drawn.push({x: out.step.x, z: out.step.z, t, yaw: out.step.yaw});
    }
    return {drawn, most, caught};
};

test("LOCATION guard: a walk at its pace is never touched", () => {
    const {drawn, caught} = run((t) => ({x: 1.2 * t, z: 0}), 5);
    assert.equal(caught, 0);
    for (const d of drawn) assert.ok(Math.abs(d.x - 1.2 * d.t) < 1e-9);
});

test("LOCATION guard: a 6 m leap (the selected donkey's new trip) is walked, never snapped", () => {
    const {drawn, most, caught} = run((t) => ({x: t < 1 ? 0 : 6, z: 0}), 8);
    assert.equal(caught, 1);
    assert.ok(most <= continuityLimit(DONKEY.top, DT) + 1e-9, `most ${most}`);
    // Walked: no faster than its catch-up pace (6 m / 3 s = 2 m/s), facing the way it goes, there in about 3 s.
    const speeds = drawn.slice(1).map((d, i) => Math.hypot(d.x - drawn[i].x, d.z - drawn[i].z) / DT);
    assert.ok(Math.max(...speeds) <= 2.0 + 1e-6, `${Math.max(...speeds)}`);
    const walking = drawn.filter((d) => d.t > 1.05 && d.t < 3.5);
    assert.ok(walking.every((d) => d.yaw !== null && Math.abs(d.yaw - Math.PI / 2) < 1e-6));
    const there = drawn.find((d) => Math.abs(d.x - 6) < 0.02)!;
    assert.ok(there.t > 3.5 && there.t < 6, `${there.t}`); // (2 m/s, slowing to a walk as it gets there)
    assert.ok(Math.abs(drawn[drawn.length - 1].x - 6) < 1e-9);
});

test("LOCATION guard: a small leap eases out (critically damped: no overshoot, in within 0.5 s)", () => {
    const {drawn, caught} = run((t) => ({x: t < 1 ? 0 : 0.4, z: 0}), 3);
    assert.equal(caught, 1);
    assert.ok(drawn.every((d) => d.x <= 0.4 + 1e-9), "no overshoot");
    const at = drawn.find((d) => d.t >= 1.5)!;
    assert.ok(0.4 - at.x < 0.01, `${at.x}`);
});

test("LOCATION guard: a path that moves on while the gap closes is followed (drawn = pose + a shrinking offset)", () => {
    // Walking on at 1.2 m/s, its pose leaps 5 m ahead at 2 s.
    const {drawn} = run((t) => ({x: 1.2 * t + (t < 2 ? 0 : 5), z: 0}), 10);
    const end = drawn[drawn.length - 1];
    assert.ok(Math.abs(end.x - (1.2 * end.t + 5)) < 1e-6);
    for (let i = 1; i < drawn.length; i++) assert.ok(drawn[i].x >= drawn[i - 1].x - 1e-9, "never goes back");
});

test("LOCATION guard: not on screen the frame before, it is where its pose is (nobody saw)", () => {
    let state: ContinuityState | null = null;
    state = continuityStep(state, 0, 0, 0, 0, DONKEY).state;
    state.seen = false;
    const out = continuityStep(state, 50, 0, 0, DT, DONKEY);
    assert.equal(out.step.x, 50);
    assert.equal(out.step.caught, 0);
});

test("taken over by a press or an order: the gap is over, drawn on from where it was, facing as it was", () => {
    // Walking a gap of 3 m back to its place, then taken over where it is drawn.
    let s = continuityStep(null, 0, 0, 0, 0, {top: 6, walk: 1, length: 0.5}).state;
    s.seen = true;
    s = continuityStep(s, 3, 0, 0, 1 / 60, {top: 6, walk: 1, length: 0.5}).state;
    s.seen = true;
    assert.ok(s.walking && s.ox < -2);
    const drawn = s.x;
    continuityTakenOver(s);
    for (let i = 2; i < 60; i++) {
        const {step, state} = continuityStep(s, drawn, 0, 0, i / 60, {top: 6, walk: 1, length: 0.5});
        assert.equal(step.caught, 0);
        assert.equal(step.yaw, null, "it does not face an old gap");
        assert.ok(Math.abs(step.x - drawn) < 1e-9);
        s = state;
        s.seen = true;
    }
});

test("the guard's facing turns at its legs' pace, there and back, and arrives", () => {
    for (const length of [0.05, 0.4, 2.4, 6]) {
        let off = 0;
        let most = 0;
        const go = (want: number | null, frames: number) => {
            for (let i = 0; i < frames; i++) {
                const next = faceGap(off, want, length, 1 / 60);
                most = Math.max(most, Math.abs(Math.atan2(Math.sin(next - off), Math.cos(next - off))) * 60);
                off = next;
            }
        };
        go(3, 240);
        assert.ok(Math.abs(off - 3) < 1e-9, `${length}: faces its gap`);
        go(null, 240);
        assert.equal(off, 0, `${length}: back to its own heading`);
        assert.ok(most <= 3.5 + 1e-6 && most >= 1, `${length}: ${most} rad/s`);
    }
});
