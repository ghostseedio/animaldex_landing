/**
 * The contact guard (`src/ark-scene/contact-guard.ts`, lane CONTACT): the layers after the collisions (an act's walk,
 * keepApart's push) never carry a grounded body into anything solid; held at a rock's face it slides along it and
 * catches up at its own pace, never jumping; one laid out inside a rock goes out; water is not solid to it; a body
 * moving freely is drawn exactly where the layers have it.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {ColliderSet, type Collider} from "@/ark-scene/collide/colliders";
import {bodyClear, type ResolveBody, type ResolvePose} from "@/ark-scene/collide/resolve";
import {guardColliders, guardStep, type GuardState} from "@/ark-scene/contact-guard";

const DT = 1 / 60;
const rock: Collider = {shape: "box", kind: "rock", id: "rock:pile", cx: 0, cz: 0, cos: 1, sin: 0, hx0: -2, hx1: 2, hz0: -2, hz1: 2, y0: -0.3, y1: 2.5, reach: 2.9, gap: 0};
const pool: Collider = {shape: "circle", kind: "pond", id: "zoo:pool", cx: 10, cz: 0, r: 3, reach: 3, y0: -1, y1: 0.5, gap: 0};
const set = new ColliderSet([rock, pool], "t");
/** What the scene hands the guard: the set without its waters. */
const solid = guardColliders(set);
const body: ResolveBody = {id: "eland", radius: 0.4, half: 0.9, height: 1.6};
const at = (x: number, z: number, yaw = Math.PI / 2): ResolvePose => ({x, y: 0, z, yaw, aloft: false, still: false, attached: null, fixed: false});

test("moving freely: drawn exactly where the layers have it", () => {
    let s: GuardState | null = null;
    for (let i = 0; i < 120; i++) {
        const r = guardStep(set, body, at(-10 + i * 0.02, 6), s, i, DT, 2);
        s = r.state;
        assert.equal(r.x, -10 + i * 0.02);
        assert.equal(r.z, 6);
        assert.equal(r.clipped, false);
    }
});

test("an act walking it through a rock pile: never in it, slid round its face, caught up at its pace with no jump", () => {
    let s: GuardState | null = null;
    let last: {x: number; z: number} | null = null;
    let clipped = 0;
    // (Along z = 0.3, slightly off the middle so the face's slide has a way: from x = -6 to x = 8 at 1.2 m/s.)
    for (let i = 0; i < 760; i++) {
        const tx = Math.min(-6 + i * 1.2 * DT, 8);
        const r = guardStep(solid, body, at(tx, 0.3), s, i, DT, 2.5);
        s = r.state;
        if (r.clipped) clipped++;
        assert.ok(bodyClear(solid, body, at(r.x, r.z), r.x, r.z), `frame ${i}: in the rock at ${r.x.toFixed(2)}, ${r.z.toFixed(2)}`);
        if (last) assert.ok(Math.hypot(r.x - last.x, r.z - last.z) <= (1.2 + 2.5) * DT + 0.01, `frame ${i}: jumped ${Math.hypot(r.x - last.x, r.z - last.z).toFixed(3)} m`);
        last = {x: r.x, z: r.z};
    }
    assert.ok(clipped > 30, `held at the rock for ${clipped} frames`);
    // (Round it and caught up: where the act has it.)
    assert.ok(Math.hypot(last!.x - 8, last!.z - 0.3) < 0.01, `caught up: ${last!.x.toFixed(2)}, ${last!.z.toFixed(2)}`);
});

test("one laid out inside something is the collisions' (a pet indoors, a cat on its wall): followed, not pushed; walking out, it goes", () => {
    const first = guardStep(solid, body, at(0.5, 0.2), null, 1, DT, 2);
    assert.equal(first.x, 0.5);
    assert.equal(first.clipped, false);
    let s: GuardState | null = first.state;
    // Walking out of it eastwards (the collisions easing it out): it follows.
    for (let i = 2; i < 200; i++) {
        const r = guardStep(solid, body, at(0.5 + i * 0.03, 0.2), s, i, DT, 2);
        s = r.state;
        assert.ok(Math.abs(r.x - (0.5 + i * 0.03)) < 1e-9, `frame ${i}: ${r.x} for ${0.5 + i * 0.03}`);
    }
});

test("water is not solid to it: a wader walks into the pool; a jump across the island is not walked", () => {
    assert.equal(guardColliders(set).list.some((c) => c.kind === "pond"), false);
    const g = guardColliders(set);
    let s: GuardState | null = null;
    for (let i = 0; i < 300; i++) {
        const r = guardStep(g, body, at(4 + i * 0.03, 0.1), s, i, DT, 2);
        s = r.state;
        assert.equal(r.clipped, false);
    }
    const far = guardStep(g, body, at(-40, 30), s, 300, DT, 2);
    assert.equal(far.x, -40);
});

// CROWD (the owner, 2026-12-01, at the farm's donkey: "glitching", "moving backwards around it, or sideways"): the chosen
// donkey's pose, pushed against the pen's trough where its body cannot stand, was walked along the trough past the
// nearest place, then turned back by the guard's way round, and back again: 0.2 to 1 m a frame for as long as it stood
// (its rig read it as a run, played in reverse).
test("CROWD: a pose it cannot reach, standing still: it stops at the nearest place it gets to, never walks back and forth", () => {
    const trough: Collider = {shape: "box", kind: "rock", id: "trough", cx: 0, cz: 0, cos: 1, sin: 0, hx0: -2, hx1: 2, hz0: -0.4, hz1: 0.4, y0: -0.3, y1: 1, reach: 2.1, gap: 0};
    const pen = new ColliderSet([trough], "pen");
    const donkey: ResolveBody = {id: "donkey", radius: 0.35, half: 0.7, height: 1.3};
    for (const [name, tx, tz, yaw] of [["just past it, its length across", 0.3, 0.9, 0], ["in it, side on", 0.3, 0.1, Math.PI / 2], ["at its end", 2.1, 0.2, 0]] as const) {
        let s: GuardState | null = guardStep(pen, donkey, at(0.3, -1.6, yaw), null, 0, DT, 2).state;
        let flips = 0;
        let last = {x: 0.3, z: -1.6};
        let step = {x: 0, z: 0};
        for (let i = 1; i < 600; i++) {
            const r = guardStep(pen, donkey, at(tx, tz, yaw), s, i, DT, 2);
            s = r.state;
            assert.ok(bodyClear(pen, donkey, at(r.x, r.z, yaw), r.x, r.z), `${name}, frame ${i}: in the trough`);
            const v = {x: r.x - last.x, z: r.z - last.z};
            const lv = Math.hypot(v.x, v.z);
            const lu = Math.hypot(step.x, step.z);
            if (lv > 0.005 && lu > 0.005 && (v.x * step.x + v.z * step.z) / (lu * lv) < -0.5) flips++;
            if (lv > 1e-6) step = v;
            last = {x: r.x, z: r.z};
        }
        assert.equal(flips, 0, `${name}: walked back and forth ${flips} times`);
    }
});
