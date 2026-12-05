import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {NO_INPUT} from "@/ark-control/movement";
import {CAUGHT_PRACTICE, PracticeRoom} from "@/ark-practice/room";
import {withPracticeMeal} from "@/ark-practice/practice-panel";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {FEED_REACH, groundedCarcass, practiceCarcass} from "@/ark-scene/meal-acts";
import {Euler, Vector3} from "three";

/**
 * PC-FEEL catch coherence (the owner via coordinator 70, 12-05, angry: a practice tiger "caught" a limpkin that walked on
 * and was offered again). Practice's catch is dead for that practice: never its prey again, its body laid where it fell
 * (the scene's `practiceCaught`), the hunter eats it for the engine's feed seconds, Fed rising; the line says it is
 * practice's.
 */

const TIGER = {id: "00000000-0000-4000-8000-0000000000c1", slug: "bengal-tiger", zone: "rainforest" as const, area: null};
const PREY = {id: "prey-1", name: "Limpkin", length: 0.6, flight: 8};

function caughtRoom() {
    const r = new PracticeRoom({animal: TIGER, start: {x: 0, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
    r.setClips((name) => ["idle", "walk", "run", "pounce", "bite", "eat"].includes(name));
    const caught: string[] = [];
    const lines: string[] = [];
    r.onCaught = (id) => caught.push(id);
    let at = {x: 6, z: 0};
    r.setPrey(PREY, () => at);
    let t = 0;
    assert.equal(r.press({kind: "hunt"}, t).kind, "hunt");
    for (let i = 0; i < 60 * 20 && !caught.length; i++) {
        r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
        if (r.huntLine) lines.push(r.huntLine);
        // (A still prey: it is reached.)
        at = {x: 6, z: 0};
    }
    return {r, caught, lines, t};
}

test("practice: the catch is its own: the line says so; that individual is never offered or hunted again", () => {
    const {r, caught, lines} = caughtRoom();
    assert.deepEqual(caught, ["prey-1"]);
    assert.ok(lines.some((l) => /^Caught the Limpkin \(practice\): steer live for real catches$/.test(l)), lines.slice(-3).join(" | "));
    assert.ok(r.caught.has("prey-1"));
    r.setPrey(PREY, () => ({x: 3, z: 0}));
    assert.equal(r.press({kind: "hunt"}, 1e6).kind, "refused", "its catch is not its prey again");
    assert.match(CAUGHT_PRACTICE, /steer live for real catches/);
});

test("practice: it eats its catch for the engine's feed, after the catch moment; Fed rises; steered off, it keeps what it ate", () => {
    const {r} = caughtRoom();
    let t = 0;
    const step = (input = NO_INPUT) => r.step(input, 1 / 60, (t += 1000 / 60));
    t = 1e5;
    step();
    r.eatCatch("prey-1", 30, t);
    assert.equal(r.eating, null, "not before the catch moment's end");
    let f = step();
    for (let i = 0; i < 120 && r.eating === null; i++) f = step();
    assert.ok(r.eating !== null, "eating");
    for (let i = 0; i < 60 * 10; i++) f = step();
    assert.ok(f.clips?.includes("eat"), `its eat clip: ${JSON.stringify(f.clips)}`);
    const u = r.eating!;
    assert.ok(Math.abs(u - 10 / 30) < 0.05, `a third through its 30 s: ${u}`);
    const bars = withPracticeMeal({fed: {value: 0.4, tone: "warn", state: "hungry"}, health: null, energy: null, age: null}, r);
    assert.ok(bars!.fed!.value > 0.55 && bars!.fed!.state === "eating", JSON.stringify(bars!.fed));
    // (Steered off: a new push ends the meal; Fed keeps what it ate.)
    for (let i = 0; i < 30; i++) step({...NO_INPUT, dirX: 1, amount: 1});
    assert.equal(r.eating, null);
    assert.ok(Math.abs(r.ateShare - u) < 0.05, `kept ${r.ateShare}`);
    const after = withPracticeMeal({fed: {value: 0.4, tone: "warn", state: "hungry"}, health: null, energy: null, age: null}, r);
    assert.equal(after!.fed!.state, "fed");
    assert.ok(Math.abs(after!.fed!.value - bars!.fed!.value) < 0.05);
    // (Eaten to the end, it is full.)
    const whole = caughtRoom().r;
    let w = 1e5;
    whole.step(NO_INPUT, 1 / 60, w);
    whole.eatCatch("prey-1", 5, w);
    for (let i = 0; i < 60 * 8; i++) whole.step(NO_INPUT, 1 / 60, (w += 1000 / 60));
    assert.equal(whole.eating, null);
    assert.equal(withPracticeMeal({fed: {value: 0.2, tone: "bad", state: "hungry"}, health: null, energy: null, age: null}, whole)!.fed!.value, 1);
});

test("the scene: a practice catch held (not drawn, no one's prey), its body laid down; all back when practice stops", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const panel = readFileSync("src/ark-practice/practice-panel.tsx", "utf8");
    assert.match(scene, /practiceCaught: \(preyId: string, hunterId: string\) => \{[\s\S]{0,3400}e\.held = true;[\s\S]{0,600}return \{seconds: plan\.feedSeconds, feed, mantle\};/);
    assert.match(scene, /practiceCaughtClear: \(\) => \{[\s\S]{0,300}alive\.held = false;/);
    assert.match(panel, /handle\.practiceCaught\?\.\(preyId, animal\.id\)[\s\S]{0,120}room\.eatCatch\(preyId, meal\.seconds/);
    assert.equal(panel.match(/practiceCaughtClear\?\.\(\)/g)?.length, 2, "on Stop and on leaving the page");
});

test("prey at the mouth (coordinator 70, 12-05): it lies where it fell, across the way its hunter came, back to it; the hunter stands with its muzzle over its middle", () => {
    // A tiger at the origin, its kill fallen 2 m off along +x; its mouth 0.72 m ahead of its middle.
    const {carcass, feed} = practiceCarcass({x: 0, z: 0, yaw: 0}, {x: 2, z: 0}, {forward: 0.72}, 1.54);
    assert.deepEqual([carcass.x, carcass.z], [2, 0], "where it fell");
    assert.ok(Math.abs(Math.cos(carcass.yaw - Math.PI / 2)) < 1e-9, "across the way it came");
    // Rolled with lying -1 a body's legs go to its local -x, (−cos yaw, sin yaw) in the world: away from the hunter (+x).
    assert.equal(carcass.lying, -1);
    assert.ok(-Math.cos(carcass.yaw) > 0.99, "legs away from the hunter");
    // Its feed spot: its mouth's reach (head down) back from the middle, facing it.
    assert.ok(Math.abs(feed.x - (2 - 0.72 * FEED_REACH)) < 1e-9 && Math.abs(feed.z) < 1e-9 && Math.abs(feed.yaw - Math.PI / 2) < 1e-9, JSON.stringify(feed));
    // No mouth known: 0.45 of its length, as the meal script lays one.
    assert.ok(Math.abs(practiceCarcass({x: 0, z: 0, yaw: 0}, {x: 0, z: 3}, null, 2).feed.z - (3 - 0.9 * FEED_REACH)) < 1e-9);
});

test("on a slope the carcass lies on the ground: head, middle, rump and both sides within 3 cm of it, none under it", () => {
    // A hillside rising 0.5 m a metre to +x and 0.25 m a metre to +z (27° and 14°), and a deer 1.85 m long lying 0.5 m deep.
    const ground = (x: number, z: number) => 10 + 0.5 * x + 0.25 * z;
    for (const yaw of [0, 0.7, Math.PI / 2, 2.4, -1.2]) {
        const c = {x: 3, z: -2, yaw};
        const lie = groundedCarcass(c, 1.85, 0.5, ground);
        const euler = new Euler(lie.pitch, yaw, lie.roll, "YXZ");
        // Its body's points as it lies (its own frame: +z its head, ±x its back and legs side), turned as drawn.
        for (const [px, pz] of [[0, 0.8325], [0, -0.8325], [0.25, 0], [-0.25, 0], [0, 0]]) {
            const p = new Vector3(px, 0, pz).applyEuler(euler);
            const gap = lie.base + p.y - ground(c.x + p.x, c.z + p.z);
            assert.ok(Math.abs(gap) <= 0.03, `yaw ${yaw}: point (${px}, ${pz}) ${gap.toFixed(3)} m off the ground`);
        }
    }
    // Over a crest the middle stands highest: never under the ground there.
    const crest = (x: number, z: number) => 5 - 0.3 * Math.abs(x);
    assert.ok(groundedCarcass({x: 0, z: 0, yaw: Math.PI / 2}, 1.8, 0.5, crest).base >= 5);
});

test("practice: after the catch it walks up to its kill and turns to face it, then eats; a new push takes it off", () => {
    const {r} = caughtRoom();
    let t = 1e5;
    let f = r.step(NO_INPUT, 1 / 60, t);
    const feed = {x: f.x - 1.2, z: f.z + 0.9, yaw: Math.PI};
    r.eatCatch("prey-1", 30, t, feed);
    for (let i = 0; i < 60 * 6 && r.eating === null; i++) f = r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.ok(r.eating !== null, "it eats once there");
    assert.ok(Math.hypot(f.x - feed.x, f.z - feed.z) < 0.2, `at its spot: ${Math.hypot(f.x - feed.x, f.z - feed.z).toFixed(2)} m`);
    assert.ok(Math.abs(Math.atan2(Math.sin(f.yaw - feed.yaw), Math.cos(f.yaw - feed.yaw))) < 0.15, `facing its kill: ${f.yaw}`);
    // A key held from the hunt does not stop the walk up; a new push does.
    const again = caughtRoom().r;
    let u = 1e5;
    let g = again.step(NO_INPUT, 1 / 60, u);
    again.eatCatch("prey-1", 30, u, {x: g.x + 2, z: g.z, yaw: Math.PI / 2});
    for (let i = 0; i < 20; i++) g = again.step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 1 / 60, (u += 1000 / 60));
    for (let i = 0; i < 5; i++) g = again.step(NO_INPUT, 1 / 60, (u += 1000 / 60));
    for (let i = 0; i < 5; i++) g = again.step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 1 / 60, (u += 1000 / 60));
    for (let i = 0; i < 60 * 8; i++) again.step(NO_INPUT, 1 / 60, (u += 1000 / 60));
    assert.equal(again.eating, null, "steered off: no meal");
});

test("the page lays practice's carcass where it fell, grounded, and hands the room its feed spot; stuck, at its mouth", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const panel = readFileSync("src/ark-practice/practice-panel.tsx", "utf8");
    assert.match(scene, /practiceCaught: \(preyId: string, hunterId: string\) => \{[\s\S]{0,1600}practiceCarcass\(from, \{x: there\.x, z: there\.z\}[\s\S]{0,900}layCarcass\(ghost, carcass, arkBloodOn\(\) \? practiceBlood\(preySide, plan\.subdue\) : null\);/);
    assert.match(scene, /const layCarcass = [\s\S]{0,400}groundedCarcass\(carcass, ghost\.length, 0\.4 \* ghost\.length/);
    assert.match(scene, /practiceCarcassAtMouth: [\s\S]{0,700}layCarcass\(ghost, practiceCarcass\(at, fell/);
    assert.match(panel, /room\.eatCatch\(preyId, meal\.seconds, performance\.now\(\), meal\.feed, \{mantle: meal\.mantle === true\}\)/);
    assert.match(panel, /room\.onMealStuck = \(preyId\) => handle\.practiceCarcassAtMouth\?\.\(preyId, animal\.id\)/);
});

test("practice: a kill it cannot walk up to (too far, or in its way) is eaten where it stands, the page told to lay it at its mouth", () => {
    const {r} = caughtRoom();
    let t = 1e5;
    const f = r.step(NO_INPUT, 1 / 60, t);
    const stuck: string[] = [];
    r.onMealStuck = (id) => stuck.push(id);
    r.eatCatch("prey-1", 30, t, {x: f.x + 60, z: f.z, yaw: Math.PI / 2});
    for (let i = 0; i < 60 * 9 && r.eating === null; i++) r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.deepEqual(stuck, ["prey-1"]);
    assert.ok(r.eating !== null, "it eats");
});

test("practice: sated while it walks up to its kill and eats it, and 8 s after (no prey pointed out)", async () => {
    const {SATED_PROMPT_MS} = await import("@/ark-practice/hunt");
    const {r} = caughtRoom();
    let t = 1e5;
    r.step(NO_INPUT, 1 / 60, t);
    assert.equal(r.sated(t), false);
    r.eatCatch("prey-1", 5, t);
    assert.equal(r.sated(t), true, "its meal begun");
    for (let i = 0; i < 60 * 8 && (r.eating === null || r.eating < 1); i++) r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.equal(r.eating, null, "eaten");
    assert.equal(r.sated(t), true, "just done");
    assert.equal(r.sated(t + SATED_PROMPT_MS + 1), false);
});

/**
 * The owner, 12-05 (via coordinator 70): a steered common buzzard's Hunt and kill, then "nothing happens, it just keeps on
 * flying". A flyer has its prey only down on it (talons first), comes down at its kill and lands, mantles over it (a
 * raptor: wings spread, `subdue.ts` mantle_pin), then tears at it; a take-off ends the meal.
 */
test("practice: a buzzard's kill: down on it to catch it, lands at it, mantles, then eats; a take-off ends it", () => {
    const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000b7", slug: "common-buzzard", zone: "grassland", area: null}, start: {x: -8, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
    r.setClips((name) => ["idle", "walk", "run", "eat", "peck", "land", "takeoff", "flap", "glide", "pounce"].includes(name));
    const mover = () => (r as unknown as {mover: {mode: string; y: number; x: number; z: number}}).mover;
    let t = 0;
    const step = (input = NO_INPUT) => r.step(input, 1 / 60, (t += 1000 / 60));
    step({...NO_INPUT, takeoff: true, flap: true});
    for (let i = 0; i < 60 * 3; i++) step({...NO_INPUT, flap: true, vertical: 1});
    assert.equal(mover().mode, "air");
    assert.ok(mover().y > 5, `up: ${mover().y}`);
    const vole = {id: "vole-1", name: "Field Vole", length: 0.12, flight: 3};
    const at = {x: 6, z: 0};
    r.setPrey(vole, () => at);
    const caught: Array<{y: number; mode: string}> = [];
    r.onCaught = (id) => {
        caught.push({y: mover().y, mode: mover().mode});
        r.eatCatch(id, 30, t, {x: at.x - 0.25, z: at.z, yaw: Math.PI / 2}, {mantle: true});
    };
    assert.equal(r.press({kind: "hunt"}, t).kind, "hunt");
    for (let i = 0; i < 60 * 30 && !caught.length; i++) step();
    assert.equal(caught.length, 1, r.huntLine ?? "");
    assert.ok(caught[0].y - 0.5 < 0.6, `down on it, not over it: ${caught[0].y.toFixed(2)} m (${caught[0].mode})`);
    const clips: string[] = [];
    for (let i = 0; i < 60 * 25 && !(r.eating !== null && r.eating > 0.15); i++) {
        const f = step();
        if (r.eating !== null && f.clips?.length) clips.push(f.clips[0]);
    }
    assert.equal(mover().mode, "ground", "landed at its kill");
    assert.ok(Math.hypot(mover().x - (at.x - 0.25), mover().z - at.z) < 0.4, `at its kill: ${mover().x.toFixed(2)}, ${mover().z.toFixed(2)}`);
    assert.equal(clips[0], "land", `mantles first (no display clip here): ${clips.slice(0, 3).join(",")}`);
    assert.ok(clips.includes("eat"), `then tears at it: ${Array.from(new Set(clips)).join(",")}`);
    for (let i = 0; i < 30; i++) step({...NO_INPUT, takeoff: true, flap: true});
    assert.equal(r.eating, null, "a take-off ends the meal");
});

test("practice: blood on the kill (always on): the scene lays the bite mark on its coat and a stain under it; the mantle is the engine's mantle_pin", () => {
    const src = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(src, /layCarcass\(ghost, carcass, arkBloodOn\(\) \? practiceBlood\(preySide, plan\.subdue\) : null\)/);
    assert.match(src, /practiceDead\.size \? practiceTraces\(\) : \[\]/);
    assert.match(src, /stain: 1, bloodFresh: fresh\}\);/);
    assert.match(src, /const fresh = bloodFresh\(now - \(practiceKilledAt\.get\(id\) \?\? now\)\);\s*act\.blood = \{\.\.\.act\.blood, fresh\};/);
    assert.match(src, /const mantle = plan\.subdue\.method === "mantle_pin";[\s\S]{0,300}carcass\.x - Math\.sin\(laid\.feed\.yaw\) \* me\.length \* 0\.12/);
    const panel = readFileSync("src/ark-practice/practice-panel.tsx", "utf8");
    assert.match(panel, /room\.eatCatch\(preyId, meal\.seconds, performance\.now\(\), meal\.feed, \{mantle: meal\.mantle === true\}\)/);
});

test("practice: a buzzard's own rig (no eat clip): it mantles with its display (wings spread) and tears with its strike, the meal not over at once", () => {
    const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000b8", slug: "common-buzzard", zone: "grassland", area: null}, start: {x: 0, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
    // (The rig's clips as the page has them, 12-05.)
    const rig = ["bank_l", "bank_r", "call", "dig", "display", "dust_bathe", "flap", "get_up", "get_up_fast", "glide", "groom", "hop", "idle", "land", "lie", "lie_down", "perch", "plunge", "sleep", "sleep_tuck", "soar", "strike", "takeoff", "walk", "paddle"];
    r.setClips((name) => rig.includes(name));
    const at = {x: 1, z: 0};
    let t = 0;
    r.onCaught = (id) => r.eatCatch(id, 30, t, null, {mantle: true});
    r.setPrey({id: "vole-2", name: "Field Vole", length: 0.12, flight: 3}, () => at);
    assert.equal(r.press({kind: "hunt"}, t).kind, "hunt");
    const clips: string[] = [];
    for (let i = 0; i < 60 * 12; i++) {
        const f = r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
        if (r.eating !== null && f.clips?.length && clips.at(-1) !== f.clips[0]) clips.push(f.clips[0]);
    }
    assert.ok(r.eating !== null && r.eating > 0.2, `still eating: ${r.eating}`);
    assert.deepEqual(clips.slice(0, 2), ["display", "strike"], clips.join(","));
});

test("the catch's sound (lane CALLS' strikeSound): practice's catch and a steered one's live catch, once, the prey's own cry and the strike", () => {
    const src = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(src, /const catchSound = \(prey: Entry, hunter: Entry\) => \{[\s\S]{0,200}liveliness\.strikeSound\(\{x: at\.x, y: at\.y, z: at\.z\}, strikeAnimal\(prey\), strikeAnimal\(hunter\)\)/);
    assert.match(src, /practiceCaught: \(preyId: string, hunterId: string\) => \{[\s\S]{0,400}practiceDead\.has\(preyId\)\) return null;\s*catchSound\(e, me\);/);
    assert.match(src, /steeredAct: \(r: SteeredActIn\) => \{[\s\S]{0,1400}if \(r\.act\.kind === "hunt" && r\.otherId\) \{[\s\S]{0,200}catchSound\(prey, hunter\)/);
});

test("practice: a big cat whose rig bakes feed_lie (no feed clip, de0b2f070) lies over its kill to eat, never strikes at it", () => {
    const r = new PracticeRoom({animal: TIGER, start: {x: 0, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
    r.setClips((name) => ["idle", "walk", "run", "pounce", "strike", "feed_lie"].includes(name));
    let t = 0;
    r.onCaught = (id) => r.eatCatch(id, 20, t, null);
    r.setPrey(PREY, () => ({x: 1.2, z: 0}));
    assert.equal(r.press({kind: "hunt"}, t).kind, "hunt");
    let clip: string | undefined;
    for (let i = 0; i < 60 * 6; i++) {
        const f = r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
        if (r.eating !== null) clip = f.clips?.[0];
    }
    assert.equal(clip, "feed_lie");
});

test("blood reads at a normal distance: fresh red at the kill, darkening over two minutes; the mark up to 9% of the body; the stain 0.8 opaque", async () => {
    const {bloodFresh, BLOOD_DRIES_S, BLOOD_FRESH_HEX} = await import("@/ark-scene/blood-setting");
    assert.equal(bloodFresh(0), 1);
    assert.equal(bloodFresh(30), 1);
    assert.ok(bloodFresh(75) > 0.4 && bloodFresh(75) < 0.6);
    assert.equal(bloodFresh(BLOOD_DRIES_S), 0);
    assert.equal(bloodFresh(600), 0);
    assert.ok(((BLOOD_FRESH_HEX >> 16) & 0xff) > 0x90, "a fresh red");
    const marks = readFileSync("src/ark-scene/blood-marks.ts", "utf8");
    assert.match(marks, /const cap = length \* 0\.09;/);
    assert.match(marks, /\.lerp\(FRESH, Math\.min\(Math\.max\(blood\.fresh \?\? 0, 0\), 1\)\)/);
    const traces = readFileSync("src/ark-scene/meal-traces.ts", "utf8");
    assert.match(traces, /const STAIN_OPACITY = 0\.8;/);
    assert.match(traces, /this\.stains\.setColorAt\(ns, this\.stainColor\.copy\(STAIN_DRIED\)\.lerp\(STAIN_FRESH/);
    // (Engine kills too: the subdue's mark fresh, the meal's mark by its age, the live stain by its age.)
    const acts = readFileSync("src/ark-scene/meal-acts.ts", "utf8");
    assert.match(acts, /bite: m === "pull_down" \? "rump" : "neck", fresh: 1\}/);
    assert.match(acts, /fresh: bloodFresh\(u\)\}\}/);
    assert.match(readFileSync("src/ark-scene/live-meals.ts", "utf8"), /\{stain, bloodFresh: bloodFresh\(u\)\}/);
});

test("practice auto-eat: steered off its kill part eaten, walked back by it and still half a second, it eats on from where it left off; not once all eaten", async () => {
    const {AUTO_EAT_STILL_MS} = await import("@/ark-practice/room");
    const {r} = caughtRoom();
    let t = 1e5;
    const step = (input = NO_INPUT) => r.step(input, 1 / 60, (t += 1000 / 60));
    step();
    const feed = {x: (r as unknown as {mover: {x: number}}).mover.x, z: 0, yaw: Math.PI / 2};
    r.eatCatch("prey-1", 20, t, feed);
    for (let i = 0; i < 60 * 8; i++) step();
    const was = r.eating!;
    assert.ok(was > 0.2, `eating ${was}`);
    // (Steered off 3 m, then back.)
    for (let i = 0; i < 40; i++) step({...NO_INPUT, dirX: -1, amount: 1});
    assert.equal(r.eating, null);
    assert.ok(r.leftover && Math.abs(r.leftover.share - was) < 0.05, JSON.stringify(r.leftover));
    for (let i = 0; i < 40; i++) step({...NO_INPUT, dirX: 1, amount: 1});
    // (Still: not before half a second.)
    for (let i = 0; i < Math.floor((AUTO_EAT_STILL_MS / 1000) * 60) - 5; i++) step();
    assert.equal(r.eating, null, "not yet");
    for (let i = 0; i < 20; i++) step();
    assert.equal(r.huntLine, "Eating");
    // (It turns to face its kill, then eats.)
    for (let i = 0; i < 60 * 6 && r.eating === null; i++) step();
    assert.ok(r.eating !== null && r.eating >= was - 0.01, `eats on from ${was}: ${r.eating}`);
    // (Eaten to the end: no leftover, never again.)
    for (let i = 0; i < 60 * 20; i++) step();
    assert.equal(r.eating, null);
    assert.equal(r.leftover, null);
    for (let i = 0; i < 60; i++) step();
    assert.equal(r.eating, null);
});

test("practice auto-strike: a prey it eats right by it is struck by itself, its kind's strike (cat on a mouse, heron on a fish, frog on a cricket, croc at a length); not steered away, not too far; a miss waits", async () => {
    const {strikeRange, AUTO_STRIKE_COOLDOWN_MS} = await import("@/ark-practice/hunt");
    const run = (slug: string, prey: {id: string; name: string; length: number; flight: number}, at: () => {x: number; z: number}, input = NO_INPUT, seconds = 3) => {
        const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000a1", slug, zone: "grassland", area: null}, start: {x: 0, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
        r.setClips((n) => ["idle", "walk", "run", "pounce", "bite", "eat", "strike"].includes(n));
        let caught = 0;
        r.onCaught = () => caught++;
        let t = 0;
        r.setPrey(prey, at);
        const lines: string[] = [];
        for (let i = 0; i < 60 * seconds && !caught; i++) {
            r.step(input, 1 / 60, (t += 1000 / 60));
            if (r.huntLine && lines.at(-1) !== r.huntLine) lines.push(r.huntLine);
        }
        return {caught, lines};
    };
    for (const [slug, prey, d] of [["wildcat", {id: "m", name: "House Mouse", length: 0.08, flight: 1.5}, 0.6], ["grey-heron", {id: "f", name: "Roach", length: 0.2, flight: 1}, 0.5], ["common-frog", {id: "i", name: "Cricket", length: 0.02, flight: 0.3}, 0.09], ["nile-crocodile", {id: "z", name: "Impala", length: 1.3, flight: 8}, 0.85]] as const) {
        const {caught, lines} = run(slug, prey, () => ({x: d, z: 0}));
        assert.equal(caught, 1, `${slug}: ${lines.join(" | ")}`);
        assert.equal(lines[0], "Strike!", slug);
    }
    // (Too far for a strike: nothing by itself, Hunt is the player's.)
    assert.deepEqual(run("bengal-tiger", {id: "d", name: "Chital", length: 1.3, flight: 12}, () => ({x: 6, z: 0})).lines, []);
    // (Steered away from it: no strike.)
    assert.deepEqual(run("wildcat", {id: "m", name: "House Mouse", length: 0.08, flight: 1.5}, () => ({x: 0.6, z: 0}), {...NO_INPUT, dirX: -1, amount: 1}, 1).lines, []);
    // (A mouse that is off at once: a miss, then it waits before striking again.)
    // (It bolts at the strike: one look at it by it, then it is off out of reach.)
    let looks = 0;
    const missed = run("wildcat", {id: "m", name: "House Mouse", length: 0.08, flight: 1.5}, () => ({x: looks++ < 1 ? 0.6 : 20, z: 0}), NO_INPUT, 2);
    assert.equal(missed.caught, 0);
    assert.ok(missed.lines.includes("Strike!") && missed.lines.some((l) => /got away/.test(l)), missed.lines.join(" | "));
    assert.ok(AUTO_STRIKE_COOLDOWN_MS >= 3000);
    assert.ok(strikeRange("stalk", "bengal-tiger", 1.95) < 2 && strikeRange("wade", "grey-heron", 0.84) < 0.6);
    assert.ok(strikeRange("ambush", "veiled-chameleon", 0.3) >= 0.6, "a chameleon's tongue, twice its body");
});

test("a raptor's kill reads (coordinator 70, 12-05): it stands astride it mantled, never riding it; the stain spreads past the body; no raptor its size as prey", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const room = readFileSync("src/ark-practice/room.ts", "utf8");
    // A kill (held, dead or practice-caught) is no host to land on: on its back it was a rider, eating from beside it.
    assert.match(scene, /practiceHost: \(id: string\) => \{[\s\S]{0,600}if \(!which \|\| which\.held \|\| which\.act\?\.dead \|\| practiceKilledAt\.has\(id\)\) return null;/);
    assert.match(room, /if \(this\.meal\?\.preyId === hostId\) continue;/);
    // The posed mantle plays through the whole meal, practice and live (eat and scan beats of a raptor's meal).
    assert.match(room, /this\.mantleFeed = has\("react_mantle"\)/);
    assert.match(room, /const steps = cloak \? cloak\.steps\.map\(\(st\) => \(\{\.\.\.st, seconds: rest\}\)\)/);
    assert.match(scene, /\(mealState === "eat" \|\| mealState === "scan"\) && !recipeAct && entry\.act\?\.meal === "eating" && clip\("react_mantle"\)/);
    // No raptor over half its weight (Sergio & Hiraldo 2008).
    assert.match(scene, /hasRole\(me\.animal\.model_slug, "raptor"\) && hasRole\(e\.animal\.model_slug, "raptor"\) && mealSideOf\(e, true\)\.massKg > 0\.5 \* mealSideOf\(me, true\)\.massKg/);
    // The stain at its full is longer and wider than the body it lay under (size is 0.9 of its length).
    assert.match(readFileSync("src/ark-scene/meal-traces.ts", "utf8"), /t\.size \* \(1\.15 \+ 0\.25 \* r\(\)\) \* \(0\.4 \+ 0\.6 \* k\), 1, t\.size \* \(0\.8 \+ 0\.2 \* r\(\)\)/);
});
