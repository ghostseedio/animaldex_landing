import assert from "node:assert/strict";
import test from "node:test";
import {DropFall, FALL_MIN_M, RIGHT_S} from "@/ark-scene/locomotion/drop-fall";
import {GRAVITY} from "@/ark-control/jump";
import {huntStep, rushDistance, type Hunt} from "@/ark-practice/hunt";
import {NO_INPUT} from "@/ark-control/movement";

test("cats (11): off a 3 m roof edge, drawn falling under gravity over sqrt(2h/g), upright within ~0.3 m of fall, on its feet at the bottom", () => {
    const f = new DropFall();
    assert.equal(f.step(3, 10, 0.3).falling, false);
    const start = f.step(0, 10.016, 0.3);
    assert.equal(start.falling, true);
    assert.equal(start.y, 3, "from where it was");
    const time = Math.sqrt((2 * 3) / GRAVITY);
    const mid = f.step(0, 10.016 + time / 2, 0.3);
    assert.ok(Math.abs(mid.y - (3 - 0.5 * GRAVITY * (time / 2) ** 2)) < 1e-9 && mid.falling);
    assert.ok(Math.abs(mid.u - 0.5) < 1e-9);
    assert.equal(f.step(0, 10.016 + RIGHT_S + 0.001, 0.3).k, 1, "upright by then");
    assert.ok(Math.abs(3 - 0.5 * GRAVITY * RIGHT_S ** 2 - 2.7) < 1e-9, "a quarter of a second: 0.3 m of fall");
    const down = f.step(0, 10.016 + time + 0.01, 0.3);
    assert.deepEqual([down.y, down.falling], [0, false], "on its feet where its pose is");
});

test("cats (11): a step down is no fall; nor a climb down; off a wall's top it falls", () => {
    const f = new DropFall();
    f.step(1, 0, 0.3);
    assert.equal(f.step(1 - FALL_MIN_M * 0.8, 0.02, 0.3).falling, false, "a step down");
    let y = 4;
    f.hold(y);
    for (let t = 0; t < 40; t++) f.hold((y -= 0.1)); // down the face a pace at a time
    assert.equal(f.step(0, 1, 0.3).falling, false, "at the foot of the wall");
    f.hold(2.4);
    assert.equal(f.step(0, 2, 0.3).falling, true, "off the wall's top");
    f.reset();
    assert.equal(f.step(0, 3, 0.3).falling, false, "after the water or the air: nothing to fall from");
});

const HUNT: Hunt = {target: {id: "m", name: "Wood Mouse", length: 0.09, flight: 2}, style: "pounce", phase: "approach", since: 0, rushAt: null, rushFrom: rushDistance("pounce", 0.46, {id: "m", name: "", length: 0.09, flight: 2}), takenOver: true, jumped: false};
const ME = {x: 0, z: 0, y: 0, length: 0.46, mode: "ground", canJump: true, stamina: 1};

test("cats (11): steered in at close prey, a pouncer pounces once; steered away, or too far, it doesn't", () => {
    const at = huntStep(HUNT, ME, {x: 1.1, z: 0}, {...NO_INPUT, dirX: 1, amount: 1}, 5);
    assert.equal(at.input.jump, true);
    assert.equal(at.hunt?.jumped, true);
    assert.match(at.line ?? "", /Pouncing/);
    assert.notEqual(huntStep(at.hunt!, ME, {x: 1.0, z: 0}, {...NO_INPUT, dirX: 1, amount: 1}, 5.1).input.jump, true, "once");
    assert.notEqual(huntStep(HUNT, ME, {x: 1.1, z: 0}, {...NO_INPUT, dirX: -1, amount: 1}, 5).input.jump, true, "away from it");
    assert.notEqual(huntStep(HUNT, ME, {x: 6, z: 0}, {...NO_INPUT, dirX: 1, amount: 1}, 5).input.jump, true, "too far");
    assert.notEqual(huntStep({...HUNT, style: "stalk"}, ME, {x: 1.1, z: 0}, {...NO_INPUT, dirX: 1, amount: 1}, 5).input.jump, true, "a stalker rushes");
});
