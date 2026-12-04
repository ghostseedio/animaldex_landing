import assert from "node:assert/strict";
import test from "node:test";
import {BEE_HOME_FORM, beeFlies, beeHomeOf, beeTripPose, setBeeHomes, type BeeHome} from "@/ark-scene/bee-colonies";
import {COLONY_BEES, colonyBee} from "@/ark-scene/bee-colony-bees";
import {allotmentShedsOf, townAllotmentBeds} from "@/ark-scene/islands/town/allotments";
import {HIVE, PAPER_COMB, townBeeHomes, worldBeeHomes} from "@/ark-scene/islands/town/bee-homes";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {inBox} from "@/ark-scene/islands/town/geom";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townTrees} from "@/ark-scene/islands/town/trees";

/**
 * BEE HOMES (the owner, 12-05: "do bees have hives?"): each bee kind aboard has a real home of its form, its bees on
 * foraging trips from it to real flowers and back, the same for every viewer.
 */

const NOON = Date.UTC(2026, 11, 5, 12) / 1000;
const home: BeeHome = {
    slug: "western-honey-bee",
    form: "hives",
    island: "town",
    entrances: [{x: 0, y: 0.4, z: 0, nx: 0, nz: 1}, {x: 1, y: 0.4, z: 0, nx: 0, nz: 1}],
    flowers: [{x: 30, y: 0.4, z: 20}, {x: -25, y: 0.5, z: 35}]
};

test("bee homes: a forager goes out to the flowers, works them and comes back; at its entrance at night", () => {
    const phases = new Set<string>();
    let farthest = 0;
    let atFlower = 0;
    for (let t = 0; t < 3600; t += 2) {
        const p = beeTripPose("bee-1", home, NOON + t, 12);
        phases.add(p.phase);
        farthest = Math.max(farthest, Math.hypot(p.x, p.z));
        if (p.phase === "flower" && home.flowers.some((f) => Math.hypot(p.x - f.x, p.z - f.z) < 1.5)) atFlower++;
        // (Never far from its home and its flowers' line: within the flowers' reach plus a hop.)
        assert.ok(Math.hypot(p.x, p.z) < 50, `${p.x},${p.z}`);
    }
    for (const phase of ["home", "out", "flower", "back"]) assert.ok(phases.has(phase), phase);
    assert.ok(farthest > 30, "reaches the flowers");
    assert.ok(atFlower > 100, `${atFlower} samples at a flower`);
    // Night: every one at its entrance, on it within a few centimetres.
    for (let t = 0; t < 600; t += 37) {
        const p = beeTripPose(`bee-${t}`, home, NOON + t, 23);
        assert.equal(p.phase, "home");
        assert.ok(home.entrances.some((e) => Math.hypot(p.x - e.x, p.z - e.z) < 0.15));
    }
    assert.ok(beeFlies("western-honey-bee", 9) && !beeFlies("western-honey-bee", 21) && beeFlies("tropical-carpenter-bee", 6.5));
});

test("bee homes: the same pose for every viewer (pure in the id, the home and the clock), and a trip runs on across its cell", () => {
    for (const t of [0, 239.9, 240, 481.5, 1999]) assert.deepEqual(beeTripPose("bee-7", home, NOON + t, 12), beeTripPose("bee-7", {...home}, NOON + t, 12));
    // Continuous: no jump of more than a flight's step between frames.
    let last = beeTripPose("bee-7", home, NOON, 12);
    for (let t = 0.1; t < 1800; t += 0.1) {
        const p = beeTripPose("bee-7", home, NOON + t, 12);
        assert.ok(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) < 1.2, `jump at ${t.toFixed(1)}: ${p.phase} from ${last.phase}`);
        last = p;
    }
});

test("bee homes: a colony is in one place (its bees share its entrances); the registry is per island", () => {
    setBeeHomes("town", [home]);
    assert.equal(beeHomeOf("western-honey-bee", "town"), home);
    assert.equal(beeHomeOf("western-honey-bee", "wild"), null);
    setBeeHomes("town", []);
    assert.equal(beeHomeOf("western-honey-bee", "town"), null);
});

test("bee homes: the town's apiary, comb, cavity and hollow (the plan's own allotments and trees), with flowers in reach", () => {
    const plan = townPlan();
    const {homes, hives} = townBeeHomes(plan);
    const by = new Map(homes.map((h) => [h.slug, h]));
    for (const slug of ["western-honey-bee", "giant-honey-bee", "asian-honey-bee", "australian-stingless-bee"]) assert.ok(by.get(slug), slug);
    // The apiary: four hives, in the allotments, clear of the sheds and the beds, entrances at the boxes' foot.
    assert.equal(hives.length, 4);
    const plot = plan.greens.find((g) => g.kind === "allotments")!;
    const {area, sheds} = allotmentShedsOf(plot);
    const beds = townAllotmentBeds(plan);
    for (const h of hives) {
        assert.ok(inBox(area, h.x, h.z, -0.3), "inside the allotments");
        for (const s of sheds) assert.ok(Math.hypot(h.x - s.x, h.z - s.z) > 1.3, "clear of a shed");
        for (const b of beds) assert.ok(!inBox(b.box, h.x, h.z, 0.35), "clear of a bed");
    }
    assert.equal(by.get("western-honey-bee")!.entrances.length, 4);
    for (const e of by.get("western-honey-bee")!.entrances) assert.ok(Math.abs(e.y - (hives[0].y + HIVE.entrance)) < 0.5);
    // The giant honey bees' combs: side by side under one limb of one tree, high up, along the limb (faces across it).
    const giant = by.get("giant-honey-bee")!;
    assert.equal(giant.form, "open_comb");
    const combs = giant.combs!;
    assert.ok(combs.length >= 1 && combs.length <= 3, `${combs.length} combs`);
    for (let i = 1; i < combs.length; i++) assert.ok(Math.hypot(combs[i].x - combs[i - 1].x, combs[i].z - combs[i - 1].z) > combs[i].half * 2, "side by side, clear");
    const tree = townTrees(plan).find((t) => combs.every((c) => Math.hypot(c.x - t.x, c.z - t.z) < 12))!;
    assert.ok(tree, "one tree");
    for (const c of combs) {
        assert.ok(c.y - c.drop - tree.y > 3, "high over the ground");
        const radial = Math.atan2(c.x - tree.x, c.z - tree.z);
        assert.ok(Math.abs(Math.sin(Math.atan2(c.nx, c.nz) - radial)) > 0.99, "faces across its limb");
    }
    assert.equal(giant.entrances.length, combs.length);
    // The cavities are in trunks (on a drawn tree's bark, at climbing height).
    const trees = townTrees(plan);
    for (const slug of ["asian-honey-bee", "australian-stingless-bee"]) {
        const door = by.get(slug)!.entrances[0];
        const tree = trees.find((t) => Math.hypot(t.x - door.x, t.z - door.z) < t.trunk + 0.6);
        assert.ok(tree, `${slug}: on a trunk`);
        assert.ok(door.y - tree!.y > 0.5 && door.y - tree!.y < 3, `${slug}: at ${(door.y - tree!.y).toFixed(2)} m`);
    }
    // Every colony has flowers, the nearest within a forager's easy reach.
    for (const h of homes) {
        assert.ok(h.flowers.length >= 3, `${h.slug}: ${h.flowers.length} flowers`);
        const d = Math.min(...h.flowers.map((f) => Math.hypot(f.x - h.entrances[0].x, f.z - h.entrances[0].z)));
        assert.ok(d < 120, `${h.slug}: nearest flower ${d.toFixed(0)} m`);
    }
    // In the world: moved by the origin, nothing else.
    const moved = worldBeeHomes(homes, {x: 900, z: -400});
    assert.equal(moved[0].entrances[0].x, homes[0].entrances[0].x + 900);
    assert.equal(moved[0].flowers[0].z, homes[0].flowers[0].z - 400);
});

test("bee homes: the colony's own bees: guards on the landing, the curtain's shimmering wave, dancers on the comb", () => {
    const comb: BeeHome = {slug: "giant-honey-bee", form: "open_comb", island: "town", entrances: [{x: 0, y: 9.6, z: 0.06, nx: 0, nz: 1}], flowers: [], combs: [{x: 0, y: 10, z: 0, half: 0.55, drop: 0.75, nx: 0, nz: 1}]};
    // The curtain covers the comb's face, out of the sheet; a wave lifts a band of it, then it settles.
    let lifted = 0;
    let most = 0;
    for (let t = 0; t < 32; t += 0.1) {
        let up = 0;
        for (let i = 0; i < COLONY_BEES.open_comb.curtain; i++) {
            const b = colonyBee(comb, "curtain", i, t);
            // (On either face, out of the sheet: a layer or two over its drawn face.)
            assert.ok(Math.abs(b.z) > 0.005 && Math.abs(b.z) < 0.14 && b.y <= 10.01 && b.y >= 10 - 0.76 && Math.abs(b.x) <= 0.56);
            assert.equal(Math.sign(b.z), Math.sign(b.nz));
            if (b.lift > 0.5) up++;
        }
        if (up) lifted++;
        most = Math.max(most, up);
    }
    assert.ok(lifted > 5 && lifted < 160, `${lifted} of 320 frames with a wave`);
    assert.ok(most > 20 && most < COLONY_BEES.open_comb.curtain * 0.6, `${most} up at once`);
    // A dancer's waggle run: a straight run with a side-to-side shake, then the loop back (it moves, on the comb).
    const path = Array.from({length: 26}, (_, k) => colonyBee(comb, "dancer", 0, k * 0.1));
    assert.ok(Math.max(...path.map((p) => p.y)) - Math.min(...path.map((p) => p.y)) > 0.01);
    // Guards stand on a hive's landing, facing out.
    const g = colonyBee(home, "guard", 0, 5);
    assert.ok(home.entrances.some((e) => Math.hypot(g.x - e.x, g.z - e.z) < 0.15));
    assert.ok(Math.abs(Math.cos(g.yaw)) > 0.5, "facing out (+z), more or less");
});

test("wasp homes: paper wasps' combs under drawn eaves on two buildings; yellowjackets' holes in the ground, with traffic", () => {
    const plan = townPlan();
    const {homes} = townBeeHomes(plan);
    const by = new Map(homes.map((h) => [h.slug, h]));
    for (const slug of ["paper-wasp", "red-paper-wasp", "mexican-paper-wasp"]) assert.equal(BEE_HOME_FORM[slug], "paper_comb");
    for (const slug of ["german-yellowjacket", "eastern-yellowjacket", "yellowjacket-hornet"]) assert.equal(BEE_HOME_FORM[slug], "ground_nest");
    // Paper wasps: one or two combs, high under an eave (a wall's normal level), each on its own building, a stalk and a comb.
    const paper = by.get("paper-wasp")!;
    assert.ok(paper, "paper wasps have a home");
    const combs = paper.combs!;
    assert.ok(combs.length >= 1 && combs.length <= 2);
    for (const c of combs) {
        assert.equal(c.half, PAPER_COMB.radius);
        assert.ok(c.y - townHeight(c.x, c.z) > 2.2, `under an eave, ${(c.y - townHeight(c.x, c.z)).toFixed(2)} m up`);
        assert.ok(Math.abs(Math.hypot(c.nx, c.nz) - 1) < 1e-6);
    }
    if (combs.length === 2) assert.ok(Math.hypot(combs[0].x - combs[1].x, combs[0].z - combs[1].z) > 3, "two buildings");
    // Its workers rest on the comb's open cells, under it.
    for (let i = 0; i < COLONY_BEES.paper_comb.guards; i++) {
        const w = colonyBee(paper, "guard", i, 12);
        assert.ok(combs.some((c) => Math.hypot(w.x - c.x, w.z - c.z) <= c.half && Math.abs(w.y - (c.y - c.drop)) < 0.01));
    }
    // Yellowjackets: one hole each, on the ground (not in a bed or a shed: outside the allotments), a stream of traffic.
    const plot = plan.greens.find((g) => g.kind === "allotments")!;
    const {area} = allotmentShedsOf(plot);
    for (const slug of ["german-yellowjacket", "yellowjacket-hornet"]) {
        const h = by.get(slug)!;
        assert.ok(h, `${slug} has a home`);
        assert.equal(h.entrances.length, 1);
        const e = h.entrances[0];
        assert.ok(Math.abs(e.y - townHeight(e.x, e.z)) < 0.35, `${slug}: on the ground`);
        assert.ok(!inBox(area, e.x, e.z, 0), `${slug}: not in the allotments`);
        assert.ok(h.flowers.length >= 3, `${slug}: a foraging round`);
    }
    assert.ok(COLONY_BEES.ground_nest.traffic >= 20);
    // Traffic leaves the hole and comes back to it.
    const yj = by.get("german-yellowjacket")!;
    const door = yj.entrances[0];
    const out = Array.from({length: 40}, (_, k) => colonyBee(yj, "traffic", 3, k * 0.5)).map((b) => Math.hypot(b.x - door.x, b.z - door.z));
    assert.ok(Math.max(...out) > 1 && Math.min(...out) < 0.3);
});
