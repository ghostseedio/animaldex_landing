import assert from "node:assert/strict";
import test from "node:test";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {abilitiesOf, controllable} from "@/ark-control/species";
import {DRAIN_PER_S, freshMeters, signals, stepMeters, regenPerS} from "@/ark-control/meters";
import {suitability} from "@/ark-control/habitat";
import {capFor, modesFor} from "@/ark-control/rules";
import {CELL, WATER_KIND, type TerrainCell} from "@/ark-control/terrain";

const near = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel + 0.02, `${what}: ${a.toFixed(3)} vs ${b} (±${rel * 100}%)`);

// The caps are the scene's own paces for each body (lane PC-LIVE-TERRAIN: L1's sprint, L2's swim and flight paces, the
// clips' ground speed); `ark-control-species.test.ts` holds every species in the data to them. The design's v1 table
// (red fox walk 1.18, cheetah run 7.83, a flat 8 m/s sprint cap) is gone with the invented caps.
test("species caps are the locomotion data's, with no flat 8 m/s sprint cap", () => {
    const cheetah = abilitiesOf("cheetah");
    const fox = abilitiesOf("red-fox");
    assert.ok(cheetah.sprint > 8 && cheetah.sprint >= cheetah.run, `cheetah sprint ${cheetah.sprint}`);
    assert.ok(fox.run > 2 * fox.walk && fox.sprint > fox.run, `fox ${fox.walk} ${fox.run} ${fox.sprint}`);
    near(abilitiesOf("atlantic-salmon").swim, 4.09, 0.05, "salmon burst (L2 subcarangiform)");
    near(abilitiesOf("golden-eagle").fly, 21.81, 0.05, "eagle burst (L2 soarer)");
});

test("species: who has which modes (no fish on land, no flying fox, sessile never controlled)", () => {
    assert.deepEqual(Array.from(modesFor(abilitiesOf("atlantic-salmon"))).sort(), ["swim"]);
    assert.ok(abilitiesOf("atlantic-salmon").gills);
    const fox = modesFor(abilitiesOf("red-fox"));
    assert.ok(fox.has("ground") && fox.has("paddle") && !fox.has("air") && !fox.has("swim"), "a fox walks, wades and paddles a little, never flies or dives");
    const eagle = modesFor(abilitiesOf("golden-eagle"));
    assert.ok(eagle.has("air") && eagle.has("ground") && !eagle.has("swim"));
    assert.ok(abilitiesOf("golden-eagle").diver, "an eagle stoops");
    const duck = modesFor(abilitiesOf("mallard"));
    assert.ok(duck.has("air") && duck.has("paddle") && duck.has("swim") && duck.has("ground"));
    assert.ok(!abilitiesOf("african-bush-elephant").canBurrow, "the elephant's listed burrow is a data quirk (§4.1)");
    assert.equal(abilitiesOf("red-fox").fovClass, "hunter");
    assert.equal(abilitiesOf("red-fox").fov, 80);
    assert.equal(abilitiesOf("roe-deer").fovClass, "prey");
    assert.equal(abilitiesOf("roe-deer").fov, 115);
    assert.ok(controllable("red-fox") && controllable("atlantic-salmon"));
});

test("species: sessile animals are watch-only (D16)", async () => {
    // The mover class is the behaviour profile's (the one M1's p_move reads), not the raw table's first field: since
    // decision 440 a table "sessile" limpet is a creeper (`creep` 0.15 mm/s) and moves.
    const table = (await import("@/ark-scene/behaviours.json")).default as {species: Record<string, string>};
    const sessile = Object.keys(table.species).filter((slug) => behaviourProfile(slug).move === "sessile");
    assert.ok(sessile.length > 0);
    for (const slug of sessile) assert.equal(controllable(slug), false, slug);
    assert.equal(behaviourProfile("common-limpet").move, "crawl", "decision 440's creeper");
});

test("meters: drains by mode and habitat, regeneration at rest, exposure times (§5.2)", () => {
    const step = (kind: keyof typeof DRAIN_PER_S, s: number, seconds: number, start = freshMeters()) => {
        let m = start;
        for (let i = 0; i < seconds * 10; i++) m = stepMeters(m, {kind, s, dt: 0.1, nowS: i / 10});
        return m;
    };
    near(1 - step("walk", 1, 100).stamina, 0.1, 0.02, "walk 100 s at home: 10 %");
    near(1 - step("walk", 0.3, 100).stamina, 0.24, 0.02, "walk 100 s at S 0.3: 24 %");
    near(1 - step("sprint", 1, 10).stamina, 0.2, 0.02, "sprint 10 s: 20 %");
    near(regenPerS(1), 0.01, 0.001, "1 %/s at home");
    near(regenPerS(0.3), 0.003, 0.001, "0.3 %/s at S 0.3");
    assert.equal(regenPerS(0.15), 0);
    // Exposure: to 1 after about 33 min at S 0.3, 22 min at S 0.15.
    let m = freshMeters();
    let t = 0;
    while (m.exposure < 1 && t < 4000) {
        m = stepMeters(m, {kind: "idle", s: 0.3, dt: 1, nowS: t});
        t++;
    }
    near(t, 2000, 0.02, "seconds to full exposure at S 0.3");
    m = freshMeters();
    t = 0;
    while (m.exposure < 1 && t < 4000) {
        m = stepMeters(m, {kind: "idle", s: 0.15, dt: 1, nowS: t});
        t++;
    }
    near(t, 1333, 0.02, "seconds to full exposure at S 0.15");
    // Back home it falls.
    const down = stepMeters({stamina: 1, exposure: 0.5, lyingUntil: 0}, {kind: "idle", s: 1, dt: 60, nowS: 0});
    near(down.exposure, 0.4, 0.01, "falls 1/600 a second");
});

test("meters: the thresholds the player sees, and lying down at zero stamina", () => {
    assert.ok(signals({stamina: 0.5, exposure: 0, lyingUntil: 0}, 0).breathless);
    const tired = signals({stamina: 0.3, exposure: 0, lyingUntil: 0}, 0);
    assert.ok(tired.exhausted && tired.noRun && tired.walkFactor === 0.6);
    // Distressed: stopped for 3 s of every 10.
    const held = [0, 1, 2, 3, 5, 9].map((s) => signals({stamina: 0.1, exposure: 0, lyingUntil: 0}, 100 + s).held);
    assert.deepEqual(held, [true, true, true, false, false, false]);
    assert.ok(signals({stamina: 1, exposure: 0.35, lyingUntil: 0}, 0).uncomfortable);
    assert.ok(signals({stamina: 1, exposure: 0.95, lyingUntil: 0}, 0).inDanger);
    const lying = stepMeters({stamina: 0.0001, exposure: 0, lyingUntil: 0}, {kind: "sprint", s: 1, dt: 0.1, nowS: 50});
    assert.ok(lying.lyingUntil >= 69.9 && signals(lying, 55).lying && signals(lying, 55).held);
    // A woken sleeper starts at half stamina (D3).
    assert.equal(freshMeters(true).stamina, 0.5);
    // Exposure past 0.6 doubles the drain.
    const calm = stepMeters({stamina: 1, exposure: 0.5, lyingUntil: 0}, {kind: "walk", s: 1, dt: 10, nowS: 0});
    const bad = stepMeters({stamina: 1, exposure: 0.7, lyingUntil: 0}, {kind: "walk", s: 1, dt: 10, nowS: 0});
    near(1 - bad.stamina, 2 * (1 - calm.stamina), 0.01, "double drain");
});

const cell = (zone: TerrainCell["zone"], depth = 0, water: number = WATER_KIND.NONE): TerrainCell => ({height: depth ? -depth : 0.5, flags: depth ? CELL.WATER : CELL.WALK, zone, depth, water: water as TerrainCell["water"], slope: 0, pen: 0, climbTop: 0});

test("habitat: S by zone, region, climate and water (§5.1)", () => {
    const camel = abilitiesOf("dromedary-camel");
    assert.equal(suitability(camel, {zone: "desert", area: null}, cell("desert")).s, 1);
    assert.equal(suitability(camel, {zone: "desert", area: null}, cell("grassland")).s, 0.6, "same region");
    const snow = suitability(camel, {zone: "desert", area: null}, cell("polar"));
    assert.equal(snow.s, 0.3, "a desert animal in the snow");
    assert.equal(snow.cause, "cold");
    const salmon = abilitiesOf("atlantic-salmon");
    assert.equal(suitability(salmon, {zone: "open_ocean", area: null}, cell("river_lake", 2, WATER_KIND.FRESH)).s, 0.15, "a sea fish in the lake");
    assert.equal(suitability(salmon, {zone: "open_ocean", area: null}, cell("open_ocean", 6, WATER_KIND.SALT)).s, 1);
    assert.equal(suitability(salmon, {zone: "open_ocean", area: null}, cell("open_ocean", 0.4, WATER_KIND.SALT)).s, 0.6, "out of its band");
    assert.equal(suitability(salmon, {zone: "open_ocean", area: null}, cell("grassland")).s, 0, "never out of water");
    const dog = abilitiesOf("domestic-dog");
    assert.equal(suitability(dog, {zone: "farm_garden", area: "house"}, cell("farm_garden")).s, 1, "a pet at home");
    assert.equal(suitability(dog, {zone: "farm_garden", area: "house"}, cell("woodland")).s, 0.6, "a pet out in the woods");
    const eagle = abilitiesOf("golden-eagle");
    assert.equal(suitability(eagle, {zone: "mountains", area: null}, null, {openSea: true}).s, 0.6, "a raptor over the open sea: another flyer (§12.2's table)");
    assert.equal(suitability(abilitiesOf("atlantic-puffin"), {zone: "seashore", area: null}, null, {openSea: true}).s, 1, "a seabird at home at sea");
    const kestrel = abilitiesOf("common-kestrel");
    assert.equal(suitability(kestrel, {zone: "grassland", area: null}, null, {openSea: true}).s, 0.6);
});

test("caps: the meters cut the run and hold the animal still", () => {
    const fox = abilitiesOf("red-fox");
    assert.ok(capFor(fox, "ground", "run", null) > capFor(fox, "ground", "walk", null) * 2);
    assert.equal(capFor(fox, "ground", "run", {walkFactor: 0.6, noRun: true, held: false}), fox.walk * 0.6, "exhausted: no running, walk × 0.6");
    assert.equal(capFor(fox, "ground", "walk", {walkFactor: 1, noRun: false, held: true}), 0);
    assert.equal(capFor(fox, "air", "flap", null), 0, "a fox never flies");
});

test("lane SURFACES trunks: a climber holds a drawn trunk at its bark and climbs to its top; under a branch with nothing to hold, no climb", async () => {
    const {SolidIndex} = await import("@/ark-control/solids");
    const {cellAtPoint} = await import("@/ark-control/terrain");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    // (A 9 m trunk, r 0.3, at the origin; every cell climbable to 2 m, as a cell's middle might have it: the branches overhead.)
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:t", y0: -0.2, y1: 9, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}]);
    const base: TerrainCell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK | CELL.CLIMB, climbTop: 2, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: 0} as unknown as TerrainCell;
    const terrain = {half: 50, solids, height: () => 0, cell: (x: number, z: number) => cellAtPoint(solids, base, x, z)} as never;
    const a = abilitiesOf("pine-marten");
    const ctx = {a, facts: {id: "00000000-0000-4000-8000-00000000e001", slug: "pine-marten", zone: "woodland" as const, area: null, enclosure: null}, terrain, sig: null};
    const climb = (x: number) => {
        let s = startMover({x, y: 0, z: 0, yaw: 0, mode: "ground"} as never, ctx);
        s = stepMover(s, {...NO_INPUT, climb: true}, 1 / 60, ctx);
        for (let i = 0; i < 60 * 120 && s.mode === "climb"; i++) s = stepMover(s, {...NO_INPUT, vertical: 1}, 1 / 60, ctx);
        return s;
    };
    const at = climb(0.3 + a.radius + 0.02);
    assert.equal(at.mode, "climb");
    assert.ok(Math.abs(at.y - 9) < 0.01, `up to the drawn top (${at.y.toFixed(2)} m)`);
    assert.equal(climb(3).mode, "ground", "nothing to hold 3 m out");
});

test("PC-FEEL walk-in climb (owner 12-03): a climber walked into a trunk climbs it, no button; back brings it down and off; a non-climber is blocked; brushing past is no climb", async () => {
    const {SolidIndex} = await import("@/ark-control/solids");
    const {cellAtPoint} = await import("@/ark-control/terrain");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:t", y0: -0.2, y1: 9, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}]);
    const base: TerrainCell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: 0} as unknown as TerrainCell;
    const terrain = {half: 50, solids, height: () => 0, cell: (x: number, z: number) => cellAtPoint(solids, base, x, z)} as never;
    const ctxOf = (slug: string) => ({a: abilitiesOf(slug), facts: {id: "00000000-0000-4000-8000-00000000e002", slug, zone: "woodland" as const, area: null, enclosure: null}, terrain, sig: null});
    const push = (dirX: number, dirZ: number) => ({...NO_INPUT, dirX, dirZ, amount: 1});
    const run = (ctx: ReturnType<typeof ctxOf>, s: ReturnType<typeof startMover>, input: ReturnType<typeof push>, secs: number, until?: (s: ReturnType<typeof startMover>) => boolean) => {
        for (let i = 0; i < secs * 60 && !(until && until(s)); i++) s = stepMover(s, input, 1 / 60, ctx);
        return s;
    };
    // A northern pig-tailed macaque 3 m west of the trunk walks east into it.
    const mac = ctxOf("northern-pig-tailed-macaque");
    assert.ok(mac.a.canClimb);
    let s = startMover({x: -3, y: 0, z: 0, yaw: Math.PI / 2, mode: "ground"} as never, mac);
    s = run(mac, s, push(1, 0), 8, (q) => q.mode === "climb");
    assert.equal(s.mode, "climb", "walked into the trunk, it holds on");
    assert.ok(Math.hypot(s.x, s.z) < 0.3 + mac.a.radius + 0.2, `at the bark (${Math.hypot(s.x, s.z).toFixed(2)} m out)`);
    s = run(mac, s, push(1, 0), 30);
    assert.equal(s.mode, "climb");
    assert.ok(s.y > 8.9, `forward goes up the trunk, to its top (${s.y.toFixed(2)} m)`);
    s = run(mac, s, push(-1, 0), 30, (q) => q.mode === "ground");
    assert.equal(s.mode, "ground", "back comes down and steps off at the foot");
    assert.ok(Math.abs(s.y) < 0.01);
    s = run(mac, s, push(-1, 0), 1);
    assert.equal(s.mode, "ground", "and walks away");
    assert.ok(s.x < -0.6, "away from the trunk");
    // Brushing past the trunk (walking north beside it): no climb.
    let by = startMover({x: -(0.3 + mac.a.radius + 0.05), y: 0, z: -3, yaw: 0, mode: "ground"} as never, mac);
    by = run(mac, by, push(0, 1), 5);
    assert.equal(by.mode, "ground", "a trunk it brushes past is not one it walks into");
    assert.ok(by.z > 1, `it went on past (${by.z.toFixed(2)})`);
    // A domestic pig walked into it is blocked, as before.
    const pig = ctxOf("domestic-pig");
    assert.ok(!pig.a.canClimb);
    let p = startMover({x: -3, y: 0, z: 0, yaw: Math.PI / 2, mode: "ground"} as never, pig);
    p = run(pig, p, push(1, 0), 6);
    assert.equal(p.mode, "ground");
    assert.ok(Math.hypot(p.x, p.z) >= 0.3 + pig.a.radius - 0.05, "it stops at the bark");
});

test("PC-FEEL walk-in climb, live mover: no word of going round, up at its climbing pace, no self-check correction", async () => {
    const {SolidIndex} = await import("@/ark-control/solids");
    const {cellAtPoint} = await import("@/ark-control/terrain");
    const {NO_INPUT} = await import("@/ark-control/movement");
    const {ControlMover, ControlWorld} = await import("@/ark-scene/control/mover");
    // (Its ground 2 m up: at 0 m it stood on the wet line since SURFACES' tide shore, 5a4f994b9, and waded.)
    const G = 2;
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:t", y0: G - 0.2, y1: G + 9, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}]);
    const base: TerrainCell = {height: G, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: 0} as unknown as TerrainCell;
    const terrain = {island: "wild", half: 50, solids, trees: null, height: () => G, cell: (x: number, z: number) => cellAtPoint(solids, base, x, z)} as never;
    let clock = 0;
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000c2", slug: "northern-pig-tailed-macaque", zone: "woodland", area: null}, {x: -3, y: G, z: 0, yaw: Math.PI / 2, mode: "ground"}, {selfCheck: true, now: () => clock, autoJump: true, autoPerch: true});
    const words = new Set<string>();
    let pose = m.pose();
    let at = -1;
    for (let i = 0; i < 60 * 12; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60);
        if (m.hurdleWord) words.add(m.hurdleWord);
        if (pose.mode === "climb" && at < 0) at = i;
    }
    assert.ok(at >= 0 && at < 60 * 6, "walked in and climbing");
    const climbed = 12 - at / 60;
    assert.ok(pose.y - G > Math.min(8.9, abilitiesOf("northern-pig-tailed-macaque").climb * (climbed - 0.5)), `at its climbing pace (${(pose.y - G).toFixed(2)} m in ${climbed.toFixed(1)} s)`);
    assert.deepEqual(Array.from(words).filter((w) => /round/.test(w)), [], "no 'going round the tree'");
    assert.equal(m.corrections, 0);
});
