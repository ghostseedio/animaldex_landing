/**
 * EATING stage 1 (coordinator 70 for the owner, 2026-12-04: "EATING MUST LOOK REAL"): the mouth where it is drawn
 * (`meal-mouth.ts`), the catch held there, and how each eater handles its catch (`meals.ts` handlingOf, `meal-acts.ts`
 * swallowBeat and feedHead).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Matrix4, Quaternion, Vector3} from "three";
import {heldAt, mouthOf, mouthWorld, setMouths} from "@/ark-scene/meal-mouth";
import {feedHead, swallowBeat} from "@/ark-scene/meal-acts";
import {handlingOf, mealPlan, type MealSide} from "@/ark-scene/meals";
import type {RigLookChain} from "@/ark-scene/rig-player";

const PELICAN = [0, 0.3, 0.235, 0.03, 0.03, 0.19, 0, 0.32, 0.029, 30];

test("the table gives each model's mouth; none for a model without one", () => {
    setMouths({"brown-pelican": PELICAN});
    const m = mouthOf("brown-pelican");
    assert.deepEqual(m, {centre: [0, 0.3, 0.235], radii: [0.03, 0.03, 0.19], hinge: [0, 0.32, 0.029], openDeg: 30});
    assert.equal(mouthOf("great-white-shark"), null);
    setMouths(null);
    assert.equal(mouthOf("brown-pelican"), null);
});

test("the built table covers the pelicans and the herons, in the model's own space (+z forward)", () => {
    const file = JSON.parse(readFileSync("src/ark-scene/mouths.json", "utf8")) as {species: Record<string, number[]>};
    const slugs = Object.keys(file.species);
    assert.ok(slugs.length > 1000, String(slugs.length));
    for (const slug of slugs.filter((s) => /pelican|heron/.test(s)).slice(0, 6)) {
        const r = file.species[slug];
        assert.equal(r.length, 10, slug);
        // (The cavity ahead of the hinge: a bill reaches forward.)
        assert.ok(r[2] > r[8], slug);
    }
});

test("no look drawn: the mouth is the model's, placed by the instance's matrix", () => {
    setMouths({"brown-pelican": PELICAN});
    const mouth = mouthOf("brown-pelican")!;
    const instance = new Matrix4().compose(new Vector3(10, 2, -4), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2), new Vector3(2, 2, 2));
    const w = mouthWorld(mouth, instance, null, null);
    // (Turned a quarter to face +x, scaled 2: 0.235 forward is 0.47 along +x.)
    assert.ok(Math.abs(w.x - 10.47) < 1e-6 && Math.abs(w.y - 2.6) < 1e-6 && Math.abs(w.z + 4) < 1e-6, JSON.stringify(w));
    assert.ok(Math.abs(w.fx - 1) < 1e-6 && Math.abs(w.fy) < 1e-6, "forward along +x");
    assert.ok(Math.abs(w.dy + 1) < 1e-6, "down is down");
    assert.ok(Math.abs(w.half - 0.38) < 1e-6, "half length scaled");
});

test("the head tipped back carries the mouth up and points it up, within the chain's limits, as the shader turns it", () => {
    setMouths({"brown-pelican": PELICAN});
    const mouth = mouthOf("brown-pelican")!;
    const chain: RigLookChain = {neck: 3, head: 4, neckPivot: [0, 0.2, 0.0], headPivot: [0, 0.3, 0.03], yaw: 0.5, up: 0.6, down: 0.6, neckShare: 0.5};
    const rest = mouthWorld(mouth, new Matrix4(), null, chain);
    const up = mouthWorld(mouth, new Matrix4(), [0, 1.2, 1], chain);
    assert.ok(up.y > rest.y + 0.05, `${up.y} vs ${rest.y}`);
    assert.ok(up.fy > 0.4, "the bill points up");
    // (Clamped at the chain's 0.6 rad: tipped as far as it goes.)
    assert.ok(Math.abs(Math.asin(up.fy) - 0.6) < 1e-6, String(Math.asin(up.fy)));
    const down = mouthWorld(mouth, new Matrix4(), [0, -0.3, 1], chain);
    assert.ok(down.fy < 0 && down.y < rest.y, "head down");
    // (A look to its left turns the bill to +x: the model's left, facing +z.)
    const left = mouthWorld(mouth, new Matrix4(), [0.4, 0, 1], chain);
    assert.ok(left.fx > 0.3, String(left.fx));
    // (Weight 0: no look.)
    assert.deepEqual(mouthWorld(mouth, new Matrix4(), [0.4, 0.4, 0], chain), rest);
});

test("a catch held at the mouth: eased there from its own place, along the bill and under it", () => {
    const m = {x: 1, y: 2, z: 3, fx: 0, fy: 0, fz: 1, dx: 0, dy: -1, dz: 0, half: 0.2};
    const own = {x: 5, y: 0, z: 5};
    assert.deepEqual(heldAt(m, {k: 0, along: 0.5, drop: 0.5}, own), own);
    const at = heldAt(m, {k: 1, along: 0.5, drop: 0.35}, own);
    assert.ok(Math.abs(at.x - 1) < 1e-9 && Math.abs(at.y - (2 - 0.07)) < 1e-9 && Math.abs(at.z - 3.1) < 1e-9, JSON.stringify(at));
    const half = heldAt(m, {k: 0.5, along: 0, drop: 0}, own);
    assert.deepEqual(half, {x: 3, y: 1, z: 4});
});

const side = (slug: string, plan: string, massKg: number, length: number, extra: Partial<MealSide> = {}): MealSide => ({slug, plan, massKg, length, ...extra});

test("how each handles its catch: a pelican's pouch, a heron's toss, a raptor's talons, a wolf's jaws, a snake whole, a mouthful snapped", () => {
    const fish = side("atlantic-herring", "fish", 0.2, 0.25, {water: true});
    assert.equal(handlingOf(side("brown-pelican", "bird", 3.5, 1.2, {flies: true}), fish, "swallow"), "pouch");
    assert.equal(handlingOf(side("grey-heron", "bird", 1.5, 0.95, {flies: true}), fish, "swallow"), "toss");
    assert.equal(handlingOf(side("golden-eagle", "bird", 4.5, 0.85, {flies: true}), side("european-rabbit", "mammal", 1.5, 0.4), "feed"), "talons");
    assert.equal(handlingOf(side("grey-wolf", "mammal", 40, 1.3), side("red-deer", "mammal", 120, 2), "feed"), "jaws");
    assert.equal(handlingOf(side("grey-wolf", "mammal", 40, 1.3), side("field-vole", "mammal", 0.03, 0.1), "swallow"), "snap");
});

test("a pelican's swallow: scooped head down, drained with the bill held down, tipped right back and gulped; the fish gone before the end", () => {
    const at = (w: number) => swallowBeat("pouch", w, w * 8);
    assert.ok(at(0.06).head < -0.4, "scooped: head down");
    assert.equal(at(0.1).prey?.k, 1);
    assert.ok(at(0.1).prey!.drop > 0.3, "in the pouch, under the bill");
    assert.ok(at(0.3).head < 0, "draining: bill still down");
    assert.ok(at(0.6).head > 0.75, "tipped back");
    assert.ok(at(0.75).prey!.along < at(0.3).prey!.along, "going down the throat");
    assert.ok(at(0.75).prey!.scale < 1);
    assert.equal(at(0.9).prey, null);
    assert.ok(Math.abs(at(1).head) < 0.02, "level again");
    // (No snaps: the head's beat moves smoothly.)
    let last = at(0).head;
    for (let w = 0.002; w <= 1; w += 0.002) {
        const h = at(w).head;
        assert.ok(Math.abs(h - last) < 0.08, `head jumps at ${w.toFixed(3)}: ${last} to ${h}`);
        last = h;
    }
});

test("a heron's swallow: across the bill, tossed and turned head first, swallowed head up", () => {
    const at = (w: number) => swallowBeat("toss", w, w * 5);
    assert.ok(Math.abs(at(0.1).prey!.turn - Math.PI / 2) < 1e-9, "across the bill");
    assert.ok(at(0.22).head > 0.2, "a toss");
    assert.ok(Math.abs(at(0.44).prey!.turn - Math.PI) < 1e-6, "head first");
    assert.ok(at(0.6).head > 0.5, "head up to swallow");
    assert.equal(at(0.83).prey, null);
});

test("over a carcass: a raptor tears with tugs up, a carnivore chews; the rest have nothing more", () => {
    const tugs = Array.from({length: 140}, (_, i) => feedHead("talons", i * 0.02)!.pitch);
    assert.ok(Math.min(...tugs) < -0.3 && Math.max(...tugs) > 0.05, "head down, tugged up");
    const chews = Array.from({length: 160}, (_, i) => feedHead("jaws", i * 0.02)!.pitch);
    assert.ok(Math.max(...chews) - Math.min(...chews) > 0.1);
    assert.equal(feedHead("pouch", 1), null);
});

test("a pelican's meal lasts long enough to see it drain and swallow (at least 6 s)", () => {
    const plan = mealPlan(side("brown-pelican", "bird", 3.5, 1.2, {flies: true, diet: "fish"}), side("atlantic-herring", "fish", 0.05, 0.2, {water: true}), "seed");
    assert.equal(plan.handling, "pouch");
    assert.equal(plan.style, "swallow");
    assert.ok(plan.feedSeconds >= 6, String(plan.feedSeconds));
});

test("a pelican eats a fish from the water afloat where it took it, at its float line: never carried ashore or stood on the bed", async () => {
    const {mealScript, predatorAt} = await import("@/ark-scene/meal-acts");
    const plan = mealPlan(side("great-white-pelican", "bird", 9, 1.6, {flies: true, diet: "fish"}), side("european-perch", "fish", 0.3, 0.3, {water: true}), "float");
    const lake = {preyInWater: true, predatorSwims: true, ground: () => -0.3, clear: () => false, water: null, walk: 0.6};
    // (Struck from the air 2 m up: down onto the water where it struck, no hop up first.)
    const s = mealScript(plan, {...lake, kind: "swoop", float: -0.12, predator: {x: 4, z: 1, base: 2, yaw: 0.3, length: 1.6, height: 1}, prey: {x: 4.6, z: 1.2, base: -0.2, yaw: 1, length: 0.3, height: 0.1}});
    assert.deepEqual([s.feed.x, s.feed.z, s.feed.base], [4, 1, -0.12]);
    for (let u = 0; u < s.carry; u += 0.05) assert.ok(predatorAt(s, u).base <= 2 + 1e-9, `no hop up at ${u}`);
    const eating = predatorAt(s, s.feedFrom + plan.feedSeconds * 0.5);
    assert.equal(eating.base, -0.12);
    assert.ok(Math.hypot(eating.x - 4, eating.z - 1) < 1e-9);
    // (Taken swimming: eaten there at once.)
    const swim = mealScript(plan, {...lake, kind: "glide", float: -0.12, predator: {x: 0, z: 0, base: -0.4, yaw: 0, length: 1.6, height: 1}, prey: {x: 0.5, z: 0, base: -0.3, yaw: 0, length: 0.3, height: 0.1}});
    assert.equal(swim.carry, 0);
    assert.equal(predatorAt(swim, swim.feedFrom + 1).base, -0.12);
});
