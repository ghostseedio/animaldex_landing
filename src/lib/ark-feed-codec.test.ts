import assert from "node:assert/strict";
import test from "node:test";
import {feedAge, feedClock} from "@/ark-feed/age";
import {growPlan, growthAt, speciesCare} from "@/lib/ark-age";
import {encodeRow, feedBody, FEED_CLIPS, FEED_DOINGS, foldYaw, steadyRow, type FeedFrame} from "@/ark-feed/codec";
import {CLIPS} from "@/ark-control/protocol";

/** ROBLOX-SYNC: the Roblox feed's wire format (docs/ark/roblox-feed.md; the Luau copy is animaldex-roblox src/shared/Sync/Protocol.luau). */

test("every schedule beat and steered clip has an index, and the lists only grow", () => {
    for (const c of CLIPS) assert.ok(FEED_CLIPS.includes(c as never) || c === "rest" || c === "climb", `steered clip ${c}`);
    // The first entries are pinned: the Roblox copy indexes them.
    assert.deepEqual(FEED_CLIPS.slice(0, 5), ["walk", "run", "fly", "glide", "swim"]);
    assert.equal(FEED_CLIPS.indexOf("plunge"), 43);
    assert.equal(FEED_DOINGS.indexOf("steered"), 26);
    assert.equal(new Set(FEED_CLIPS).size, FEED_CLIPS.length);
});

test("a row is whole decimetres, centiradians and indices", () => {
    const row = encodeRow(7, {id: "a", x: 12.34, y: -0.06, z: -5, yaw: Math.PI * 3, clip: "run", doing: "forage", speed: 3.25, flags: 1});
    assert.equal(row, "[7,123,-1,-50,314,1,5,33,1]");
    assert.equal(encodeRow(0, {id: "a", x: NaN, y: 0, z: 0, yaw: 0, clip: "nonsense", doing: "nonsense", speed: 0, flags: 0}), "[0,0,0,0,0,21,25,0,0]");
    assert.ok(Math.abs(foldYaw(-Math.PI * 3) - Math.PI) < 1e-9);
});

test("a delta carries changed rows and gone indices; a roster change forces a full frame", () => {
    const a: FeedFrame = {t: 100, rows: new Map([[0, "[0,1,1,1,0,17,3,0,0]"], [1, "[1,5,5,5,0,0,4,10,1]"], [2, "[2,9,9,9,0,17,3,0,0]"]])};
    const b: FeedFrame = {t: 101, rows: new Map([[0, "[0,1,1,1,0,17,3,0,0]"], [1, "[1,6,5,5,0,0,4,10,1]"]])};
    const roster = {v: 3, id: ["x", "y", "z"], slug: ["a", "b", "c"], name: ["", "", ""], zone: ["", "", ""], sex: [null, null, null], home: ["", "", "zoo:aviaries-1"], age: [null, [40.5, 140, 0.35], null], clock: [1762638321, 3312.329] as [number, number]};
    const delta = JSON.parse(feedBody({world: "v3", roster: 3, kills: false}, b, a, roster, 3));
    assert.equal(delta.full, 0);
    assert.deepEqual(delta.a, [[1, 6, 5, 5, 0, 0, 4, 10, 1]]);
    assert.deepEqual(delta.gone, [2]);
    assert.equal(delta.roster, undefined);
    const fresh = JSON.parse(feedBody({world: "v3", roster: 3, kills: false}, b, a, roster, 2));
    assert.equal(fresh.full, 1);
    assert.equal(fresh.a.length, 2);
    assert.equal(fresh.roster.v, 3);
    assert.equal(fresh.k, 0);
});

test("a one-island body says its island; an every-island body says none", () => {
    const f: FeedFrame = {t: 5, rows: new Map([[0, "[0,1,1,1,0,17,3,0,0]"]])};
    assert.equal(JSON.parse(feedBody({world: "v3", roster: 1, kills: false, island: "wild"}, f, null, null, 1)).i, "wild");
    assert.equal(JSON.parse(feedBody({world: "v3", roster: 1, kills: false, island: "town"}, f, null, null, 1)).i, "town");
    assert.equal(JSON.parse(feedBody({world: "v3", roster: 1, kills: false}, f, null, null, 1)).i, undefined);
});

test("a still animal keeps its text; a moving or re-clipped one does not", () => {
    const prev = "[4,100,10,200,50,17,3,0,0]";
    assert.equal(steadyRow(prev, "[4,101,10,199,52,17,3,0,0]"), prev);
    assert.equal(steadyRow(prev, "[4,104,10,200,50,17,3,0,0]"), "[4,104,10,200,50,17,3,0,0]");
    assert.equal(steadyRow(prev, "[4,100,10,200,50,18,3,0,0]"), "[4,100,10,200,50,18,3,0,0]");
    assert.equal(steadyRow("[4,0,0,0,313,17,3,0,0]", "[4,0,0,0,-313,17,3,0,0]"), "[4,0,0,0,313,17,3,0,0]");
});

test("the roster's age column: born animals only, and the reader's growth matches the web's own curve", () => {
    assert.equal(feedAge({origin: "arrived", born_ark_day: 77.077, model_slug: "platypus"}, "mammal"), null);
    assert.equal(feedAge({origin: "born", born_ark_day: null, model_slug: "red-fox"}, "mammal"), null);
    const a = feedAge({origin: "born", born_ark_day: 120.12345, model_slug: "red-fox"}, "mammal");
    assert.ok(a);
    const [born, growDays, birthScale] = a!;
    assert.equal(born, 120.123);
    const plan = growPlan("mammal", speciesCare("red-fox", "mammal"));
    assert.equal(growDays, Math.round(plan.growDays * 100) / 100);
    assert.equal(birthScale, plan.birthScale);
    // what the reader does: ageDays from the clock, then growthAt's curve (Roblox ArkSync.growthOf mirrors it)
    const clock = feedClock("2026-11-08T21:45:21Z")!;
    assert.equal(clock[0], Date.parse("2026-11-08T21:45:21Z") / 1000);
    assert.ok(Math.abs(clock[1] - (86400 * 14) / 365) < 1e-3);
    const t = clock[0] + (born + growDays / 2) * clock[1];
    const ageDays = (t - clock[0]) / clock[1] - born;
    const g = growthAt(ageDays, plan);
    assert.ok(Math.abs(g.growth - 0.75) < 1e-6, "half the grow days: 1 - 0.5^2");
    assert.ok(Math.abs(g.scale - (plan.birthScale + (1 - plan.birthScale) * 0.75)) < 1e-6);
    assert.deepEqual(growthAt(growDays * 2, plan), {growth: 1, scale: 1});
    assert.deepEqual(growthAt(0, plan), {growth: 0, scale: plan.birthScale});
});
