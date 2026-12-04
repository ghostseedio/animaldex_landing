import test from "node:test";
import assert from "node:assert/strict";
import {BufferAttribute, BufferGeometry, Matrix4} from "three";
import {BeetleWings, beetleColour, beetleOf, beetleOpen, beetleWingHz, shellGeometry, wingGeometry} from "@/ark-scene/beetle-wings";
import {insectPathOf, airTurnRateOf} from "@/ark-scene/locomotion/insect-paths";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import type {HeadBone} from "@/ark-scene/meal-mouth";

test("the ladybirds and the other flying beetles fly, heavy and direct; a flightless beetle does not", () => {
    for (const slug of ["seven-spot-ladybird", "multicolored-asian-lady-beetle", "red-lady-beetle", "firefly", "golden-stag-beetle", "hercules-beetle", "harlequin-beetle"]) {
        assert.ok(behaviourProfile(slug).moves.includes("fly"), `${slug} flies`);
        assert.equal(insectPathOf(slug), "heavy");
    }
    assert.ok(!behaviourProfile("namib-desert-beetle").moves.includes("fly"), "its own text says it is flightless");
    assert.ok(airTurnRateOf("heavy", 2) < airTurnRateOf("saccade", 2), "slow to turn");
});

test("its shells take its own model's colour; its wing beat falls with its size", () => {
    assert.match(beetleColour("seven-spot-ladybird") ?? "", /^#[0-9a-f]{6}$/);
    assert.equal(beetleColour("domestic-dog"), null);
    assert.ok(Math.abs(beetleWingHz(0.007) - 85) < 0.5 && Math.abs(beetleWingHz(0.05) - 43) < 1.5);
});

test("open over the take-off, full in flight, folded over the landing", () => {
    const at = (name: string, phase: number) => beetleOpen({now: {name, phase}, from: null, fade: 1});
    assert.deepEqual(at("idle", 0.5), {shells: 0, wings: 0});
    assert.deepEqual(at("flap", 0.3), {shells: 1, wings: 1});
    assert.ok(at("takeoff", 0.2).shells > at("takeoff", 0.2).wings, "the shells up before the wings unfold");
    assert.deepEqual(at("takeoff", 1), {shells: 1, wings: 1});
    assert.ok(at("land", 0.5).wings < at("land", 0.5).shells, "the wings folded before the shells close over them");
    assert.deepEqual(at("land", 1), {shells: 0, wings: 0});
});

test("measured from its rest mesh: the hinge at the elytra's front, closed shells on its back; drawn only while open", () => {
    const pos: number[] = [];
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 10; j++) pos.push(-0.4 + (j / 10) * 0.8, -0.3 + 0.6 * Math.sin((Math.PI * j) / 10), -0.5 + i / 20);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    const body = beetleOf("seven-spot-ladybird", {flap: {}}, ["hips", "chest"], g)!;
    assert.ok(body && Math.abs(body.hinge[2] - 0.22) < 1e-6 && Math.abs(body.length - 1) < 1e-6);
    assert.ok(Math.abs(body.hinge[1] + body.depth - 0.3) < 0.02, "closed, the shell's top is the body's");
    assert.equal(beetleOf("seven-spot-ladybird", {walk: {}}, ["hips"], g), null, "no flight clips: none");
    const wings = new BeetleWings();
    const still: HeadBone = {read: (_r, k) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0][k], a: [0, 0, 0, 1], b: [0, 0, 0, 0], rest: -1};
    wings.begin(0);
    wings.add(new Matrix4(), still, body, {shells: 0, wings: 0}, 0.007);
    wings.add(new Matrix4(), still, body, {shells: 1, wings: 1}, 0.007);
    wings.end();
    assert.deepEqual([wings.shells.count, wings.shellsR.count], [1, 1], "one beetle, two shells: the closed one is not drawn");
    assert.equal(wings.wings.count, 2);
    assert.ok(shellGeometry().index!.count > 100 && wingGeometry().getAttribute("wingK").count === 12);
    wings.dispose();
});
