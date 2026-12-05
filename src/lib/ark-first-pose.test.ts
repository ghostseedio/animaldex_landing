import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {RAISED_HOME, firstAir, posedAtStep, remembersBeforeWiring} from "@/ark-scene/first-pose";

// PERF-WEB DRAG-3: an animal laid out after the mount is posed by its first step after its wiring, not when it is made.

test("only an entry made after the first mount, outside a recording, waits for its first step for its pose", () => {
    assert.equal(posedAtStep(false, true), true);
    // A recording (the golden shots, the director's clips) and the first mount are posed when they are made.
    assert.equal(posedAtStep(true, true), false);
    assert.equal(posedAtStep(false, false), false);
    assert.equal(posedAtStep(true, false), false);
});

test("its air on the step that first poses it is its pose's, whatever its hour's state had", () => {
    // An awake flyer made with no pose has the hour's air (1: in the air); its first pose wading sets it on the ground.
    assert.equal(firstAir({aloft: false}, 1), 0);
    assert.equal(firstAir({aloft: true}, 0), 1);
    assert.equal(firstAir({aloft: true}, 1), 1);
    // (No pose: the air it had.)
    assert.equal(firstAir(null, 0.4), 0.4);
});

const ground = {flies: false, homeY: 1.2, topY: 1.2, penMates: 0};

test("a walker, a swimmer or a flyer at home on the ground leaves nothing behind its wiring keeps", () => {
    assert.equal(remembersBeforeWiring(ground), false);
    assert.equal(remembersBeforeWiring({...ground, flies: true}), false);
    // (Its home under the water's surface, a diving duck's: the top there is the surface.)
    assert.equal(remembersBeforeWiring({flies: true, homeY: -0.6, topY: 0, penMates: 0}), false);
    // A climber up a tree: the schedule asks the raised home's perch of flyers only.
    assert.equal(remembersBeforeWiring({flies: false, homeY: 6, topY: 1.2, penMates: 0}), false);
});

test("a flyer placed up on a branch or a roof is posed when it is made: its home's perch is kept past the wiring", () => {
    assert.equal(remembersBeforeWiring({flies: true, homeY: 6, topY: 1.2, penMates: 0}), true);
    // The schedule's own test, `raised`: strictly over the top there by RAISED_HOME.
    assert.equal(remembersBeforeWiring({flies: true, homeY: 1.2 + RAISED_HOME, topY: 1.2, penMates: 0}), false);
    assert.equal(remembersBeforeWiring({flies: true, homeY: 1.2 + RAISED_HOME + 1e-6, topY: 1.2, penMates: 0}), true);
});

test("an animal with enclosure-mates is posed when it is made: its mates' beds are kept past the wiring", () => {
    assert.equal(remembersBeforeWiring({...ground, penMates: 1}), true);
    assert.equal(remembersBeforeWiring({...ground, flies: true, penMates: 3}), true);
});

// The schedule's side of the contract (`behaviour-schedule.ts`): what it remembers per animal past `forgetSchedules`.
// The skip is bit-identical only while these hold; one changed or added asks for `remembersBeforeWiring` to be looked at.
const schedule = readFileSync("src/ark-scene/behaviour-schedule.ts", "utf8");

test("the schedule's raised home and flyer are the ones remembersBeforeWiring asks in the same terms", () => {
    assert.ok(schedule.includes("const topAt = (world: ScheduleWorld, x: number, z: number) => topOf(world.sampler, x, z);"));
    assert.ok(schedule.includes(`const raised = (world: ScheduleWorld, p: Spot) => p.y > topAt(world, p.x, p.z) + ${RAISED_HOME};`));
    assert.ok(schedule.includes('const flies = (profile: ArkBehaviourProfile) => profile.move === "fly" || profile.moves.includes("fly");'));
    assert.ok(/function rawHomePerch\(world: ScheduleWorld, animal: ScheduleAnimal\): Spot \| null \{\n    const home = animal\.home;\n    if \(!raised\(world, \{\.\.\.home, nx: 0, ny: 1, nz: 0, point: null\}\)\) return null;/.test(schedule));
    assert.ok(/function matesBeds\(world: ScheduleWorld, animal: ScheduleAnimal\).*\{\n    if \(!animal\.mates\) return null;/.test(schedule));
});

test("what the schedule remembers per animal past forgetSchedules is a raised home's perch and the mates' beds alone", () => {
    const forget = /export function forgetSchedules\(\) \{\n([\s\S]*?)\n\}/.exec(schedule);
    assert.ok(forget, "forgetSchedules not found");
    const forgotten = new Set(Array.from(forget[1].matchAll(/^\s+([A-Za-z_]+) = new WeakMap\(\);$/gm), (m) => m[1]));
    assert.deepEqual(Array.from(forgotten).sort(), ["memos", "roosts"]);
    // Every cache by world and animal, or by animal: those not forgotten.
    const perAnimal = Array.from(schedule.matchAll(/^(?:let|const) ([A-Za-z_]+) = new WeakMap<(?:ScheduleWorld, WeakMap<)?(?:HoursAt, WeakMap<)?ScheduleAnimal\b/gm), (m) => m[1]);
    const kept = perAnimal.filter((name) => !forgotten.has(name)).sort();
    // (`bodies`: its width by its id, kind and length, which no wiring changes.)
    assert.deepEqual(kept, ["bodies", "homePerches", "matesBedsMemo"]);
});

test("a flock's feeding patch is remembered only once the wiring has made it a leader", () => {
    const group = readFileSync("src/ark-scene/behaviour-group.ts", "utf8");
    const from = group.indexOf("export function commuteCentre(");
    const early = group.indexOf("if (animal.group || (animal.led ?? 1) < 2 ||", from);
    const read = group.indexOf("let byAnimal = patches.get(world);", from);
    assert.ok(from > 0 && early > from && read > early);
});

// The scene's side (`index.ts`).
const scene = readFileSync("src/ark-scene/index.ts", "utf8");

test("the scene skips the cold trip only for a lay-out after the mount, outside a recording, and keeps it for ghosts", () => {
    // (The entrance is `entrances && !broods?.layer.isRecruit(animal.id) ? now : null` since BROODS 7ea511e5, merged with this
    // lane in fc307ddb: a recruit takes over from its stand-in with no entrance. The skip is the last argument, unchanged.)
    assert.ok(scene.includes("newEntry(animal, place, entrances && !broods?.layer.isRecruit(animal.id) ? now : null, posedAtStep(Boolean(options.recording), animalsIn))"));
    // Every other entry made (a departure's, a meal's or a death's ghost, a replay's, a carcass's ghost) is posed when it is made, as before.
    // (Seven calls since STRUGGLE 3f269287 added the carcass ghost, `setCarcassRows`; it takes no entrance and no skip like the rest.
    // Eight since PC-FEEL c4ef9385a: practice's catch, laid where it fell (`practiceCaught`), a ghost made the same way.)
    const calls = Array.from(scene.matchAll(/newEntry\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g), (m) => m[0]);
    assert.equal(calls.length, 8, `newEntry calls: ${calls.join(" | ")}`);
    assert.ok(calls.includes("newEntry(e.animal, {...e.place, x: carcass.x, z: carcass.z}, null)"), "practice's carcass: no entrance, no skip");
    assert.deepEqual(calls.filter((call) => !call.includes("posedAtStep(") && !call.includes("carcass.x")).map((call) => call.split(",").length), [3, 3, 3, 3, 3, 3]);
    assert.ok(/if \(atStep && !remembers\(\)\) sched\.fresh = true;\n\s+else \{\n\s+const trip = \(sched\.trip = tripAt\(/.test(scene));
    assert.ok(scene.includes('flies: sched.profile.move === "fly" || sched.profile.moves.includes("fly")'));
});

test("the scene poses it at its first step: the entrance waits for it, its air and rest start from its pose", () => {
    assert.ok(/if \(!sched\.pose\) \{\n[^\n]*\n\s+if \(sched\.fresh\) waitForArrival\(entry, now, false\);\n\s+entry\.middle = null;\n\s+continue;/.test(scene));
    assert.ok(scene.includes("const firstStep = sched !== null && sched.fresh === true && sched.warm === true;"));
    assert.ok(scene.includes("if (firstStep) entry.air = firstAir(sched!.pose, entry.air);"));
    assert.ok(scene.includes("if (firstStep) entry.rest = targets.rest;"));
});
