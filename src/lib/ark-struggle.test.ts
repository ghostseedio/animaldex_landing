/**
 * STRUGGLE (lane STRUGGLE, 2026-12-02): the subdue between the catch and the meal (`subdue.ts`, `meal-acts.ts`
 * subdueAt): the method by the hunter's real way of killing, its length on the Ark's clock, the prey fighting back and
 * going still, never breaking away on a caught record, blood only where it shows.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {mealScript, predatorAt, preyAt, subdueAt, type MealCatch} from "@/ark-scene/meal-acts";
import {bodyMassKg, mealPlan, type MealSide} from "@/ark-scene/meals";
import {killMethodOf, killMethodRow, KILL_METHODS, subdueOf} from "@/ark-scene/subdue";

const side = (slug: string, plan: string, length: number, extra: Partial<MealSide> = {}): MealSide => ({slug, plan, length, massKg: bodyMassKg({slug, plan, flies: extra.flies}, length), ...extra});

const LION = side("african-lion", "mammal", 2.5);
const WOLF = side("eurasian-wolf", "mammal", 1.3);
const HYENA = side("spotted-hyena", "mammal", 1.4);
const BEAR = side("brown-bear", "mammal", 2.2);
const FOX = side("red-fox", "mammal", 0.7);
const DEER = side("red-deer", "mammal", 2.0);
const VOLE = side("field-vole", "mammal", 0.1);
const RABBIT = side("european-rabbit", "mammal", 0.42);
const RAT = side("brown-rat", "mammal", 0.25);
const PYTHON = side("african-rock-python", "snake", 4.5);
const COBRA = side("indian-cobra", "snake", 1.5);
const CROC = side("nile-crocodile", "reptile", 4.5);
const HAWK = side("red-tailed-hawk", "bird", 0.55, {flies: true});
const HERON = side("grey-heron", "bird", 0.95, {flies: true});
const TROUT = side("rainbow-trout", "fish", 0.5, {water: true});
const TOAD = side("common-toad", "frog", 0.1);
const FLY = side("house-fly", "arthropod", 0.01);
const KOMODO = side("komodo-dragon", "reptile", 2.6);

const flat = {ground: () => 0, clear: () => true, water: null, walk: 1};

function scriptFor(predator: MealSide, prey: MealSide, kind: MealCatch["kind"] = "glide", extra: Partial<MealCatch> = {}) {
    const plan = mealPlan(predator, prey, `${predator.slug}>${prey.slug}`);
    const c: MealCatch = {kind, predator: {x: 0, z: 0, base: 0, yaw: 0, length: predator.length, height: predator.length * 0.45}, prey: {x: 0, z: predator.length * 0.5 + prey.length * 0.45, base: 0, yaw: 0.6, length: prey.length, height: prey.length * 0.6}, preyInWater: Boolean(prey.water), predatorSwims: false, ...flat, ...extra};
    return mealScript(plan, c);
}

test("each hunter kills its own way (kill-methods.json, cited)", () => {
    const style = (p: MealSide, q: MealSide) => mealPlan(p, q, "s").style;
    const cases: Array<[MealSide, MealSide, string]> = [
        [LION, DEER, "throat_hold"],
        [LION, RABBIT, "throat_hold"],
        [WOLF, DEER, "pull_down"],
        [HYENA, DEER, "pull_down"],
        [FOX, VOLE, "bite_shake"],
        [BEAR, DEER, "maul"],
        [PYTHON, RAT, "constrict"],
        [COBRA, RAT, "venom_hold"],
        [CROC, DEER, "drag_roll"],
        [HAWK, RABBIT, "mantle_pin"],
        [KOMODO, DEER, "bite_shake"],
        [HERON, TROUT, "none"],
        [TOAD, FLY, "none"]
    ];
    for (const [p, q, want] of cases) assert.equal(killMethodOf(p, q, style(p, q)), want, `${p.slug} on ${q.slug}`);
    // Every method but none is sourced.
    for (const m of KILL_METHODS) if (m !== "none") assert.ok(killMethodRow(m).sources.length > 0, m);
});

test("its length follows nature's minutes and the mass ratio, on the Ark's clock, held to 1.2–40 s", () => {
    const lionDeer = subdueOf(LION, DEER, "feed");
    const lionRabbit = subdueOf(LION, RABBIT, "feed");
    const foxVole = subdueOf(FOX, VOLE, "swallow");
    const python = subdueOf(PYTHON, RAT, "swallow");
    assert.ok(lionDeer.large && lionDeer.seconds > 15 && lionDeer.seconds <= 40, `lion on a deer ${lionDeer.seconds}`);
    assert.ok(lionRabbit.seconds < lionDeer.seconds / 3, `a nape bite on small prey is quick ${lionRabbit.seconds}`);
    assert.ok(foxVole.seconds >= 1.2 && foxVole.seconds < 3, `a fox's vole ${foxVole.seconds}`);
    // (Boback et al. 2015: boas constricting rats about 6.5 min: about 9–15 s here.)
    assert.ok(python.seconds > 8 && python.seconds < 16, `python on a rat ${python.seconds}`);
    assert.equal(subdueOf(HERON, TROUT, "swallow").seconds, 0, "a heron's fish: none drawn");
    for (const [p, q] of [[WOLF, DEER], [BEAR, DEER], [CROC, DEER], [HAWK, RABBIT], [COBRA, RAT]] as const) {
        const s = subdueOf(p, q, "feed");
        assert.ok(s.seconds >= 1.2 && s.seconds <= 40, `${p.slug} ${s.seconds}`);
    }
});

test("the record's subdue wins when the engine sends one", () => {
    const s = subdueOf(LION, DEER, "feed", {m: "throat_hold", s: 12.5});
    assert.equal(s.from, "record");
    assert.equal(s.seconds, 12.5);
    const bad = subdueOf(LION, DEER, "feed", {m: "explode", s: 3});
    assert.equal(bad.from, "table", "an unknown method is not drawn");
});

test("blood only where it shows: never constricted, envenomed, swallowed, an insect or a fish in the water", () => {
    assert.equal(subdueOf(LION, DEER, "feed").blood, true);
    assert.equal(subdueOf(WOLF, DEER, "feed").blood, true);
    assert.equal(subdueOf(PYTHON, RAT, "swallow").blood, false);
    assert.equal(subdueOf(COBRA, RAT, "swallow").blood, false);
    assert.equal(subdueOf(HAWK, side("house-mouse", "mammal", 0.09), "swallow").blood, false, "a mouse gulped");
    assert.equal(subdueOf(HERON, TROUT, "swallow").blood, false);
    assert.equal(subdueOf(TOAD, FLY, "swallow").blood, false);
    assert.equal(subdueOf(CROC, side("nile-tilapia", "fish", 0.4, {water: true}), "feed").blood, false);
});

test("the prey fights back and goes still, held where it was caught: never a breakaway on a caught record", () => {
    for (const [p, q, kind] of [[LION, DEER, "glide"], [WOLF, DEER, "glide"], [BEAR, DEER, "glide"], [CROC, DEER, "dart"], [PYTHON, RAT, "slither"], [COBRA, RAT, "slither"], [HAWK, RABBIT, "swoop"]] as const) {
        const s = scriptFor(p, q, kind);
        const S = s.subdue.to;
        assert.ok(S > 0, `${p.slug}: a subdue`);
        const q0 = s.c.prey;
        let moving = 0;
        let maxOff = 0;
        let lastLying = 0;
        for (let u = 0; u < S; u += 0.05) {
            const pose = subdueAt(s, u).prey;
            if ((pose.speed ?? 0) > 0.05) moving++;
            const anchor = s.subdue.drag ? {x: (q0.x + s.subdue.drag.x) / 2, z: (q0.z + s.subdue.drag.z) / 2} : q0;
            maxOff = Math.max(maxOff, Math.hypot(pose.x - anchor.x, pose.z - anchor.z));
            lastLying = Math.abs(pose.lying ?? 0);
        }
        const reach = s.subdue.drag ? Math.hypot(s.subdue.drag.x - q0.x, s.subdue.drag.z - q0.z) / 2 + q0.length * 0.2 : q0.length * 0.2;
        assert.ok(maxOff <= reach + 1e-6, `${p.slug}: held (off ${maxOff.toFixed(2)} of ${reach.toFixed(2)})`);
        assert.ok(moving > 3, `${p.slug}: it kicks and thrashes`);
        const end = subdueAt(s, S - 0.01).prey;
        assert.equal(end.state, "lie", `${p.slug}: still at the end`);
        assert.equal(end.speed, 0);
        assert.ok(lastLying > 0.5, `${p.slug}: down`);
        // (After the subdue it stays down: no standing up to lie down again.)
        if (s.plan.style === "feed") assert.ok(Math.abs(preyAt(s, S + 0.05, subdueAt(s, 0).prey, s.leaves).lying ?? 0) > 0.95, `${p.slug}: stays down`);
    }
});

test("large prey heaves to rise; the hunter's hold ends where its meal begins (no jump)", () => {
    const s = scriptFor(LION, DEER);
    let heaved = false;
    let prev = 1;
    for (let u = 0; u < s.subdue.to * 0.6; u += 0.05) {
        const l = Math.abs(subdueAt(s, u).prey.lying ?? 0);
        if (u > s.subdue.to * 0.4 && l < prev - 0.05) heaved = true;
        prev = l;
    }
    assert.ok(heaved, "a heave off its side");
    for (const [p, q] of [[LION, DEER], [WOLF, DEER], [BEAR, DEER], [FOX, VOLE]] as const) {
        const t = scriptFor(p, q);
        const a = predatorAt(t, t.subdue.to - 1e-3);
        const b = predatorAt(t, t.subdue.to + 1e-3);
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.05, `${p.slug}: ${Math.hypot(a.x - b.x, a.z - b.z)}`);
    }
});

test("a constrictor coils round its catch, tightening, then lets go to swallow; a crocodile rolls", () => {
    const s = scriptFor(PYTHON, RAT, "slither");
    const mid = subdueAt(s, s.subdue.to * 0.5).predator;
    assert.ok((mid.coil ?? 0) > 0.8, `coiled ${mid.coil}`);
    assert.ok(!subdueAt(s, s.subdue.to * 0.5).prey.blood, "no blood");
    assert.equal(subdueAt(s, s.subdue.to - 1e-3).predator.coil ?? 0, 0, "uncoiled by the end");
    assert.equal(s.plan.style, "swallow");
    const croc = scriptFor(CROC, DEER, "dart");
    const rolled = subdueAt(croc, croc.subdue.to * 0.6);
    assert.ok(Math.abs(rolled.predator.roll) > 0.5 && Math.abs(rolled.prey.roll) > 0.5, "rolling together");
});

test("the mark at the bite builds during the hold and stays on the carcass while it is fed on", () => {
    const s = scriptFor(LION, DEER);
    assert.equal(subdueAt(s, 0).prey.blood?.amount ?? 0, 0);
    assert.ok((subdueAt(s, s.subdue.to * 0.5).prey.blood?.amount ?? 0) > 0.9);
    const fed = preyAt(s, s.feedFrom + 5, subdueAt(s, 0).prey, s.leaves);
    assert.equal(fed.blood?.amount, 1);
    assert.equal(fed.blood?.bite, "neck");
    const wolf = scriptFor(WOLF, DEER);
    assert.equal(preyAt(wolf, wolf.feedFrom + 5, subdueAt(wolf, 0).prey, wolf.leaves).blood?.bite, "rump", "a dog seizes the rump");
});

test("pure: the same pair and seed, the same struggle for every viewer", () => {
    const a = scriptFor(WOLF, DEER);
    const b = scriptFor(WOLF, DEER);
    for (let u = 0; u < a.subdue.to; u += 0.37) assert.deepEqual(subdueAt(a, u), subdueAt(b, u));
});
