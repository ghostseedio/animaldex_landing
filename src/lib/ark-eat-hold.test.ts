/**
 * EATING gap A (owner 12-05, lane RIG-FIX, coordinator 70): a hand-feeder's rig with `eat_hold` (made on the live rig by
 * rigfix/eat/hold/eat_hold.py) sits up and eats at its forage pecks and its recipe meals; a rig without one keeps its
 * graze; the sit it starts from is reached through the rig's own sit_down.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {baseStep, beatClip, clipBase, recipeClip} from "@/ark-scene/rig-player";
import {chewNow} from "@/ark-scene/chew";

const squirrel = new Set(["idle", "walk", "graze", "browse", "sit", "sit_down", "sit_up", "eat_hold"]);
const has = (n: string) => squirrel.has(n);
const deer = (n: string) => ["idle", "walk", "graze", "browse"].includes(n);

test("a forage peck: a hand-feeder sits up and eats held; anyone else grazes", () => {
    assert.equal(beatClip("peck", "forage", has), "eat_hold");
    assert.equal(beatClip("peck", "forage", deer), "graze");
    // (Cropping grass and browsing are its mouth's: a groundhog grazes with its mouth.)
    assert.equal(beatClip("bite", "graze", has), "graze");
    assert.equal(beatClip("chew", "graze", has), "graze");
    assert.equal(beatClip("bite", "browse", has), "browse");
});

test("a recipe meal (eat): eat_hold where the rig has it, else graze", () => {
    assert.equal(recipeClip("eat", has)?.name, "eat_hold");
    assert.equal(recipeClip("eat", deer)?.name, "graze");
});

test("eat_hold made on the sit: the rig sits down into it and up out of it", () => {
    assert.equal(clipBase({base: "sitting"}), "sitting");
    assert.deepEqual(baseStep("stand", "sitting", has), {clip: "sit_down", ends: "sitting"});
    assert.deepEqual(baseStep("sitting", "stand", has), {clip: "sit_up", ends: "stand"});
    // (One made from its idle, with no sit in its file: a standing base, cross-faded into.)
    assert.equal(clipBase({}), "stand");
});

test("held to its mouth, it gnaws", () => {
    const base = {slug: "eastern-gray-squirrel", plan: "quadruped", beat: "peck", doing: "forage", asleep: false, meal: null, t: 3, seed: 0.2};
    assert.deepEqual(chewNow({...base, clip: "eat_hold"}), {style: "gnaw", gain: 1});
    assert.equal(chewNow({...base, clip: "graze"}), null);
});

test("EATING gap G: a flamingo's sweep is its filter_feed (head upside down at its feet); a spoonbill's its graze, as before", () => {
    const flamingo = (n: string) => ["idle", "walk", "filter_feed", "rest_one_leg"].includes(n);
    const spoonbill = (n: string) => ["idle", "walk", "graze"].includes(n);
    assert.deepEqual(recipeClip("sweep", flamingo), {name: "filter_feed", play: "loop"});
    assert.deepEqual(recipeClip("sweep", spoonbill), {name: "graze", play: "loop"});
    assert.equal(recipeClip("sweep", (n) => n === "idle"), null);
});
