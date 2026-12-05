import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {NO_INPUT} from "@/ark-control/movement";
import {CAUGHT_PRACTICE, PracticeRoom} from "@/ark-practice/room";
import {withPracticeMeal} from "@/ark-practice/practice-panel";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {carcassAtMouth} from "@/ark-scene/meal-acts";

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
    assert.match(scene, /practiceCaught: \(preyId: string, hunterId: string\) => \{[\s\S]{0,1600}e\.held = true;[\s\S]{0,200}return \{seconds: plan\.feedSeconds\};/);
    assert.match(scene, /practiceCaughtClear: \(\) => \{[\s\S]{0,300}alive\.held = false;/);
    assert.match(panel, /handle\.practiceCaught\?\.\(preyId, animal\.id\)[\s\S]{0,120}room\.eatCatch\(preyId, meal\.seconds/);
    assert.equal(panel.match(/practiceCaughtClear\?\.\(\)/g)?.length, 2, "on Stop and on leaving the page");
});

test("prey at the mouth (coordinator 70, 12-05): the carcass across the hunter's front, its middle under the mouth, its back to the hunter", () => {
    // A tiger at the origin facing +x (yaw π/2), its mouth 0.72 m ahead.
    const lie = carcassAtMouth({x: 0, z: 0, yaw: Math.PI / 2}, {forward: 0.72, side: 0}, 1.54);
    assert.ok(Math.abs(lie.x - 0.72) < 1e-9 && Math.abs(lie.z) < 1e-9, "under the mouth");
    // Across: its body's axis at right angles to the hunter's.
    assert.ok(Math.abs(Math.cos(lie.yaw - Math.PI / 2)) < 1e-9);
    // Rolled with lying -1 a body's legs go to its local -x: (−cos yaw, sin yaw) in the world, away from the hunter (+x).
    assert.equal(lie.lying, -1);
    const legs = {x: -Math.cos(lie.yaw), z: Math.sin(lie.yaw)};
    assert.ok(legs.x > 0.99, "legs away from the hunter");
    // No mouth known: 0.45 of its length ahead, as the meal script lays one.
    assert.ok(Math.abs(carcassAtMouth({x: 0, z: 0, yaw: 0}, null, 2).z - 0.9) < 1e-9);
});

test("practice's carcass is laid at the meal's start, under the hunter's mouth as drawn (or its mover's estimate)", () => {
    const room = readFileSync("src/ark-practice/room.ts", "utf8");
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const panel = readFileSync("src/ark-practice/practice-panel.tsx", "utf8");
    assert.match(room, /meal\.started = now;\s*this\.onMealStart\?\.\(meal\.preyId\);/);
    assert.match(panel, /room\.onMealStart = \(preyId\) => handle\.practiceMealAt\?\.\(preyId, animal\.id\);/);
    assert.match(scene, /practiceMealAt: \(preyId: string, hunterId: string\) => \{[\s\S]{0,900}carcassAtMouth\(at, mouthOfModel\(me\) \?\? null, me\.length\)/);
    assert.match(scene, /practiceEating\?\.hunterId === animal\.id\) && level === "near"/);
    assert.match(scene, /Math\.hypot\(m\.x - own\.x, m\.z - own\.z\) <= 2 \* entry\.length \+ 2\) layAtMouth/);
});
