import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {clutchGroup, eatsEggsOf, eggGroupOf, raidOdds, raidOutcome, raidStep, readEggEaters, nestReach} from "@/ark-practice/egg-raid";
import {withEggButton} from "@/ark-control/behaviours";
import {NO_INPUT} from "@/ark-control/movement";
import {EGGS_WHY, PracticeRoom, RAID_WORDS} from "@/ark-practice/room";
import {abilitiesOf} from "@/ark-control/species";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const TABLE = readEggEaters(JSON.parse(readFileSync(join(process.cwd(), "public/ark/engine/egg-eaters.json"), "utf8")))!;

test("egg raids, practice: the engine's table is served and reads", () => {
    assert.ok(TABLE);
    assert.ok(Object.keys(TABLE.eaters).length > 50);
    for (const eats of Object.values(TABLE.eaters)) for (const g of eats) assert.ok(TABLE.classes?.[g], `group ${g} has classes`);
});

test("egg raids, practice: eatsEggsOf is the engine's rule (never its own kind, only its groups)", () => {
    const [eater, groups] = Object.entries(TABLE.eaters).find(([, g]) => g.includes("bird") && !g.includes("fish"))!;
    assert.equal(eatsEggsOf(TABLE, eater, "some-bird-kind", "bird"), true);
    assert.equal(eatsEggsOf(TABLE, eater, "some-fish-kind", "fish"), groups.includes("fish"));
    assert.equal(eatsEggsOf(TABLE, eater, eater, "bird"), false, "own kind");
    assert.equal(eatsEggsOf(TABLE, "not-an-eater", "k", "bird"), false);
    assert.equal(eatsEggsOf(TABLE, eater, "k", null), false, "no group, no raid");
});

test("egg raids, practice: a clutch's group from its model's plan; unsettled plans give none", () => {
    assert.equal(eggGroupOf("bird", "mallard"), "bird");
    assert.equal(eggGroupOf("snake", "grass-snake"), "reptile");
    assert.equal(eggGroupOf("turtle", "green-sea-turtle"), "reptile");
    assert.equal(eggGroupOf("frog", "common-frog"), "amphibian");
    assert.equal(eggGroupOf("reptile", "fire-salamander"), "amphibian");
    assert.equal(eggGroupOf("fish", "three-spined-stickleback"), "fish");
    assert.equal(eggGroupOf("arthropod", "garden-spider"), null);
    assert.equal(eggGroupOf(null, "x"), null);
});

test("egg raids, practice: odds are 1 − a parent's hold on the nest (sit 0.5, guard 0.8), 1 with none", () => {
    const sit = Object.entries(TABLE.guards ?? {}).find(([, g]) => g === "sit")?.[0];
    const guard = Object.entries(TABLE.guards ?? {}).find(([, g]) => g === "guard")?.[0];
    if (sit) assert.equal(raidOdds(TABLE, sit, true), 0.5);
    if (guard) assert.ok(Math.abs(raidOdds(TABLE, guard, true) - 0.2) < 1e-9);
    if (guard) assert.equal(raidOdds(TABLE, guard, false), 1);
    assert.equal(raidOdds(TABLE, "laid-and-left", true), 1);
    let caught = 0;
    for (let i = 0; i < 2000; i++) if (raidOutcome(0.2, `b${i}`, 100) === "caught") caught++;
    assert.ok(caught > 320 && caught < 480, `about a fifth: ${caught}`);
    assert.equal(raidOutcome(0.2, "b1", 100.4), raidOutcome(0.2, "b1", 100.9), "the same in the same second");
    assert.equal(raidOutcome(1, "b", 1), "caught");
    assert.equal(raidOutcome(0, "b", 1), "missed");
});

test("egg raids, practice: the walk runs far, walks near, stops at the nest, and the stick takes over", () => {
    const far = raidStep({x: 0, z: 0, D: 0.5}, {x: 20, z: 0}, NO_INPUT);
    assert.equal(far.input.run, true);
    assert.equal(far.input.dirX, 1);
    const near = raidStep({x: 0, z: 0, D: 0.5}, {x: 3, z: 0}, NO_INPUT);
    assert.equal(near.input.run, false);
    assert.equal(raidStep({x: 0, z: 0, D: 0.5}, {x: nestReach(0.5) - 0.01, z: 0}, NO_INPUT).at, true);
    assert.equal(raidStep({x: 0, z: 0, D: 0.5}, {x: 20, z: 0}, {...NO_INPUT, amount: 0.8, dirX: -1}).left, true);
});

const FOX = {id: "00000000-0000-4000-8000-0000000000f1", slug: "red-fox", zone: "grassland" as const, area: null};

function raid(odds: number) {
    const r = new PracticeRoom({animal: FOX, start: {x: 0, z: 0, yaw: 0}, terrain: new GridTerrain(), now: 0});
    r.setNest({broodId: "b-1", name: "Mallard", x: 12, z: 0, odds});
    const pressed = r.press({kind: "hunt"}, 0);
    let t = 0;
    let frame = r.step(NO_INPUT, 1 / 60, 0);
    for (let i = 0; i < 60 * 30 && r.huntLine === RAID_WORDS.going; i++) frame = r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    return {r, pressed, frame, t};
}

test("egg raids, practice: Hunt with no prey near walks to the nest and raids it by the odds; held off, the guard plays", () => {
    const ate = raid(1);
    assert.deepEqual(ate.pressed, {kind: "raid", line: RAID_WORDS.going});
    assert.equal(ate.r.huntLine, RAID_WORDS.ate);
    assert.ok(Math.hypot(ate.frame.x - 12, ate.frame.z) <= nestReach(abilitiesOf("red-fox").D) + 0.3, "at the nest");
    assert.equal(ate.r.takeDroveOff(), null);
    const drove = raid(0);
    assert.equal(drove.r.huntLine, RAID_WORDS.drove);
    assert.equal(drove.r.takeDroveOff(), "b-1");
    assert.equal(drove.r.takeDroveOff(), null, "once");
});

test("egg raids, practice: prey near comes first; Hunt again calls a raid off", () => {
    const r = new PracticeRoom({animal: FOX, start: {x: 0, z: 0, yaw: 0}, terrain: new GridTerrain(), now: 0});
    r.setNest({broodId: "b-1", name: "Mallard", x: 12, z: 0, odds: 1});
    r.setPrey({id: "p", name: "Rabbit", length: 0.4, flight: 15}, () => ({x: 6, z: 0}));
    assert.equal(r.press({kind: "hunt"}, 0).kind, "hunt");
    const q = new PracticeRoom({animal: FOX, start: {x: 0, z: 0, yaw: 0}, terrain: new GridTerrain(), now: 0});
    assert.equal(q.press({kind: "hunt"}, 0).kind, "refused", "nothing near");
    q.setNest({broodId: "b-1", name: "Mallard", x: 12, z: 0, odds: 1});
    assert.equal(q.press({kind: "hunt"}, 0).kind, "raid");
    assert.deepEqual(q.press({kind: "hunt"}, 10), {kind: "hunt_off", line: RAID_WORDS.left});
});

test("egg raids: a walk that gets no nearer in 4 s gives up (a trunk it climbed); one that closes in doesn't", () => {
    const progress = {best: Infinity, since: 0};
    assert.equal(raidStep({x: 0, z: 0, D: 0.5}, {x: 11, z: 0}, NO_INPUT, progress, 0).stuck, false);
    assert.equal(raidStep({x: 0.2, z: 0, D: 0.5}, {x: 11, z: 0}, NO_INPUT, progress, 3).stuck, false);
    assert.equal(raidStep({x: 0.3, z: 0, D: 0.5}, {x: 11, z: 0}, NO_INPUT, progress, 4.5).stuck, true);
    const moving = {best: Infinity, since: 0};
    for (let t = 0; t < 20; t++) assert.equal(raidStep({x: t, z: 0, D: 0.5}, {x: 30, z: 0}, NO_INPUT, moving, t).stuck, false);
});

test("egg raids: a clutch's group from the table's kind class where it has one (an arthropod's too), else the plan", () => {
    const t = {...TABLE, kindClass: {spider: "Arachnida", beetle: "Insecta", gull: "Aves"}};
    assert.equal(clutchGroup(t, "beetle", "arthropod", "stag-beetle"), "insect");
    assert.equal(clutchGroup(t, "gull", null, "herring-gull"), "bird");
    assert.equal(clutchGroup(t, "spider", "arthropod", "garden-spider"), null, "a class no group lists: none");
    assert.equal(clutchGroup(TABLE, "x", "bird", "mallard"), "bird", "no kind class: the plan");
});

test("Eat eggs: an egg eater with no Hunt gets it (before Court, within the six); a hunter doesn't", () => {
    const b = (id: string) => ({kind: "behaviour" as const, behaviour: {id} as never});
    assert.deepEqual(withEggButton([b("a"), {kind: "court"}], true).map((x) => x.kind), ["behaviour", "eggs", "court"]);
    assert.deepEqual(withEggButton([b("a"), {kind: "hunt"}], true).map((x) => x.kind), ["behaviour", "hunt"]);
    assert.equal(withEggButton([b("a"), b("b"), b("c"), b("d"), b("e"), {kind: "court"}], true).length, 6);
    const no = [b("a")];
    assert.equal(withEggButton(no, false), no);
});

test("Eat eggs, practice: the button comes with the table's word, greyed with why till a nest is near, then raids", () => {
    const boar = {id: "00000000-0000-4000-8000-0000000000b1", slug: "wild-boar", zone: "grassland" as const, area: null};
    const r = new PracticeRoom({animal: boar, start: {x: 0, z: 0, yaw: 0}, terrain: new GridTerrain(), now: 0});
    assert.equal(r.buttons.some((x) => x.kind === "hunt"), false, "a boar has no Hunt");
    assert.equal(r.setEatsEggs(true), true);
    const eggs = r.buttons.find((x) => x.kind === "eggs")!;
    assert.ok(eggs);
    assert.equal(r.refusal(eggs), EGGS_WHY);
    r.setNest({broodId: "b-2", name: "Red-eared Slider", x: 12, z: 0, odds: 1});
    assert.equal(r.refusal(eggs), null);
    assert.equal(r.press(eggs, 0).kind, "raid");
    let t = 0;
    for (let i = 0; i < 60 * 30 && r.huntLine === RAID_WORDS.going; i++) r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.equal(r.huntLine, RAID_WORDS.ate);
});
