/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.1; PC-FEEL resume8 item 1): the rig's clip changes gait by speed
 * at the Froude numbers its legs change at (`locomotion/gait-clip.ts` over `gaits.ts` gaitLadder: Alexander and Jayes
 * 1983, walk to trot about Fr 0.5, trot to gallop 2 to 3). One pure rule for steered and wild animals.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {gaitLadder} from "@/ark-scene/locomotion/gaits";
import {froudeGaitClip, froudeOf, gaitTier, ladderGallops} from "@/ark-scene/locomotion/gait-clip";
import type {LocoRig} from "@/ark-scene/locomotion/types";

const four = (slug: string, plan = "quadruped") => gaitLadder({slug, plan, legs: new Array(4).fill({})} as unknown as LocoRig);
const has = (...names: string[]) => (name: string) => names.includes(name);

test("a horse (hip 1 m, baked walk, trot, canter, run, gallop) walks, trots, canters and gallops at Fr 0.5, 1.4 and 2.6", () => {
    const ladder = four("domestic-horse");
    const clips = has("stroll", "walk", "trot", "canter", "run", "gallop");
    const at = (v: number, current: Parameters<typeof froudeGaitClip>[0]["current"] = null) => froudeGaitClip({froude: froudeOf(v, 1), ladder, current, has: clips, baked: true});
    // v = sqrt(Fr · g · h): 2.2 m/s at Fr 0.5, 3.7 at 1.4, 5.05 at 2.6 (horses: walk to trot near 2 m/s, gallop past 5;
    // Hoyt and Taylor 1981).
    assert.deepEqual([1.5, 3, 4.5, 6].map((v) => at(v).clip), [null, "trot", "canter", "gallop"]);
    assert.equal(at(1.5).tier, "slow", "its walk: the pace picker's stroll or walk");
    // Held near the edges: galloping, it keeps the gallop down to 0.8 of the gallop's Fr.
    assert.equal(at(4.8, "gallop").clip, "gallop");
    assert.equal(at(4.8).clip, "canter");
});

test("an unbaked rig's legs trot on its walk or run (the legged driver); its baked gallop only at the ladder's gallop", () => {
    const wolf = four("gray-wolf");
    const pick = (v: number, clips = has("walk", "run", "gallop")) => froudeGaitClip({froude: froudeOf(v, 0.6), ladder: wolf, current: null, has: clips, baked: false});
    assert.equal(pick(1.2).gait, "walk");
    assert.equal(pick(2.5).gait, "trot");
    assert.equal(pick(2.5).clip, null, "a trot: the pace picker's walk or run, never the gallop");
    // Fr 2.2 (dogs' rotary gallop) at sqrt(2.2 · 9.81 · 0.6) = 3.6 m/s.
    assert.equal(pick(3.4).clip, null);
    assert.equal(pick(4).clip, "gallop");
    assert.equal(pick(4, has("walk", "run")).clip, null, "no gallop clip: its run");
});

test("only four legs that reach a gallop choose their clip by it; a rabbit's half-bound is its hop, its bound its gallop", () => {
    for (const ladder of [four("green-iguana", "lizard"), four("greek-tortoise", "turtle"), four("african-bush-elephant")]) assert.equal(ladderGallops(ladder), false);
    for (const ladder of [four("plains-zebra"), four("lion"), four("red-fox"), four("european-rabbit"), four("long-tailed-macaque", "primate")]) assert.equal(ladderGallops(ladder), true);
    const rabbit = four("european-rabbit");
    const clips = has("walk", "hop", "bound");
    const at = (v: number) => froudeGaitClip({froude: froudeOf(v, 0.12), ladder: rabbit, current: null, has: clips, baked: true}).clip;
    assert.equal(at(0.3), null);
    assert.equal(at(0.9), "hop");
    assert.equal(at(2), "bound");
    assert.equal(gaitTier("rotary"), "fast");
    assert.equal(gaitTier("ds_walk"), "slow");
});
