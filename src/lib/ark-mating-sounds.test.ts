/**
 * MATING ACTS, the sound side: real calls from the kind's own bank only where a vocalisation is documented, in its part
 * of the act and from the right animal; quiet with no bank, and for the kinds that make none.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {matingCalls, matingSoundFamily, matingSoundRule} from "@/lib/ark-mating-sounds";

test("families by kind: whole words in the right body class (a pigeon is not a pig, a sea lion not a lion, a frogfish not a frog)", () => {
    assert.equal(matingSoundFamily("american-bullfrog", "a"), "frog_toad");
    assert.equal(matingSoundFamily("smooth-newt", "a"), "quiet");
    assert.equal(matingSoundFamily("warty-frogfish", "f"), "quiet");
    assert.equal(matingSoundFamily("domestic-cat", "m"), "small_cat");
    assert.equal(matingSoundFamily("long-tailed-macaque", "m"), "primate");
    assert.equal(matingSoundFamily("red-deer", "m"), "deer");
    assert.equal(matingSoundFamily("killdeer", "b", false), "quiet");
    assert.equal(matingSoundFamily("asian-elephant", "m"), "elephant");
    assert.equal(matingSoundFamily("american-alligator", "r"), "crocodilian");
    assert.equal(matingSoundFamily("tokay-gecko", "r"), "gecko");
    assert.equal(matingSoundFamily("ball-python", "r"), "quiet");
    assert.equal(matingSoundFamily("mallard", "b"), "fowl");
    assert.equal(matingSoundFamily("common-blackbird", "b", true), "bird");
    assert.equal(matingSoundFamily("common-blackbird", "b", false), "quiet");
    assert.equal(matingSoundFamily("european-field-cricket", "i"), "singing_insect");
    assert.equal(matingSoundFamily("golden-tortoise-beetle", "i"), "quiet");
    assert.equal(matingSoundFamily("california-sea-lion", "m"), "quiet");
    assert.equal(matingSoundFamily("domestic-pigeon", "b"), "quiet");
});

test("the rule: only with the kind's own bank; who calls and in which part", () => {
    assert.equal(matingSoundRule("galapagos-tortoise", "r", false), null, "a tortoise: no bank, quiet");
    assert.equal(matingSoundRule("domestic-cat", "m", false), null);
    assert.deepEqual(matingSoundRule("domestic-cat", "m", true), {family: "small_cat", part: "after", who: "female"});
    assert.deepEqual(matingSoundRule("long-tailed-macaque", "m", true), {family: "primate", part: "act", who: "female"});
    assert.deepEqual(matingSoundRule("american-bullfrog", "a", true), {family: "frog_toad", part: "approach", who: "male"});
    assert.equal(matingSoundRule("atlantic-salmon", "f", true), null);
});

test("the calls: courtship's cadence on the approach, once or twice in the act, once after; none outside its part; seeded", () => {
    const parts = {approach: [0, 30], act: [30, 42], after: [42, 50]} as const;
    const frog = matingCalls(parts, matingSoundRule("american-bullfrog", "a", true), 0.3);
    assert.ok(frog.length >= 2 && frog.length <= 3, `${frog.length}`);
    assert.ok(frog.every((c) => c.at >= 1 && c.at < 29.5 && c.who === "male"));
    for (let i = 1; i < frog.length; i++) assert.ok(frog[i].at - frog[i - 1].at >= 10);
    const monkey = matingCalls(parts, matingSoundRule("long-tailed-macaque", "m", true), 0.3);
    assert.equal(monkey.length, 2);
    assert.ok(monkey.every((c) => c.at > 30 && c.at < 42 && c.who === "female"));
    const cat = matingCalls(parts, matingSoundRule("domestic-cat", "m", true), 0.3);
    assert.equal(cat.length, 1);
    assert.ok(cat[0].at >= 42.2 && cat[0].at <= 42.8);
    assert.deepEqual(matingCalls(parts, null, 0.3), []);
    assert.deepEqual(matingCalls({approach: [0, 30]}, matingSoundRule("domestic-cat", "m", true), 0.3), [], "its part absent: none");
    assert.deepEqual(matingCalls(parts, matingSoundRule("american-bullfrog", "a", true), 0.3), frog, "the same for every viewer");
});
