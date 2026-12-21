/**
 * HOTSPOT-STAGING (`src/ark-scene/hotspots/`, `src/ark-scene/hotspot-beats.ts`): the hotspots as a read model (the
 * HOTSPOTS-STUDY rules from the kinds' own data), the camera's pick from the pair's real history (story.py's drama score),
 * its line, and the three shared clips. Pure; the same for every viewer.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {buildHotspots, hoursUntil, inUse, nearNow, reachOf, waterholes, type DrawnNow, type HotspotAnimal} from "@/ark-scene/hotspots/spots";
import {beatFor, decodePairHistory, pairCaption, pairScore, pickPair, stakeOf, type PairHistory, type PairSide} from "@/ark-scene/hotspots/drama";
import {drinkPlan, HOTSPOT_BEAT_S, hotspotClips, hotspotPose, pairPlan, RELAX_S, STAGE_MAX_APART_M, STAGE_MAX_WALK_M} from "@/ark-scene/hotspot-beats";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const animal = (n: number, o: Partial<HotspotAnimal> = {}): HotspotAnimal => ({
    id: id(n),
    island: "wild",
    zone: "grassland",
    kind: `kind-${n}`,
    x: 0,
    z: 0,
    activity: "diurnal",
    sociality: "solitary",
    diet: "grazer",
    drinks: true,
    flies: false,
    aquatic: false,
    amphibious: false,
    roost: "ground_cover",
    homeRange: 10,
    ...o
});

test("waterholes: fresh water with land two cells off, one per 40 m cell", () => {
    // A 10 x 10 grid of 10 m cells: a pond (1) in the middle columns 4-5, land (0) elsewhere, a sea row (2) at the top.
    const nx = 10;
    const nz = 10;
    const data = Array.from({length: nx * nz}, (_, k) => {
        const i = k % nx;
        const j = Math.floor(k / nx);
        return j === 9 ? 2 : i >= 4 && i <= 5 && j <= 7 ? 1 : 0;
    });
    const mask = {x0: 0, z0: 0, cell: 10, nx, nz, data};
    const medium = (x: number, z: number) => {
        const i = Math.floor(x / 10);
        const j = Math.floor(z / 10);
        return i < 0 || j < 0 || i >= nx || j >= nz ? 3 : data[j * nx + i] & 3;
    };
    const w = waterholes(mask, medium);
    assert.ok(w.length >= 2, "a long pond has more than one waterhole");
    for (const p of w) assert.equal(medium(p.x, p.z), 1, "each is fresh water");
    const cells = new Set(w.map((p) => `${Math.floor(p.x / 40)}|${Math.floor(p.z / 40)}`));
    assert.equal(cells.size, w.length, "one per 40 m cell");
    assert.ok(!w.some((p) => p.z >= 90), "never the sea");
});

test("hotspots: water for drinkers in reach, centroid spots for fruit, roosts and leks, from the kinds' data only", () => {
    const holes = [{x: 50, z: 0}, {x: 400, z: 0}];
    const list = [
        animal(1, {x: 0, z: 0}),
        animal(2, {x: 30, z: 10}),
        animal(3, {x: 900, z: 0}), // out of every waterhole's reach: no water spot
        animal(4, {x: 10, z: 5, drinks: false, diet: "fruit"}),
        animal(5, {x: 20, z: -5, drinks: false, diet: "fruit"}),
        animal(6, {x: 0, z: 40, flies: true, sociality: "group", roost: "tree", drinks: false}),
        animal(7, {x: 5, z: 60, flies: true, sociality: "group", roost: "tree", drinks: false, activity: "nocturnal"}),
        animal(8, {x: 0, z: 0, aquatic: true}), // a water animal: never at the waterhole
        animal(9, {x: 2, z: 2, kind: "aaa0aa71-be0b-406d-a6c4-5035fcc22465", drinks: false}),
        animal(10, {x: 4, z: 1, kind: "aaa0aa71-be0b-406d-a6c4-5035fcc22465", drinks: false})
    ];
    const spots = buildHotspots(list, () => holes);
    const water = spots.filter((s) => s.type === "water");
    assert.equal(water.length, 1, "the far waterhole is in nobody's reach");
    assert.deepEqual(water[0].members, [id(1), id(2)]);
    const both = buildHotspots([animal(1, {x: 200, z: 0, flies: true})], () => holes).filter((s) => s.type === "water");
    assert.equal(both.length, 2, "a flier is counted at every waterhole in its reach");
    assert.deepEqual(water[0].windows, [
        [5.5, 7.5],
        [17.5, 19.5]
    ]);
    const fruit = spots.find((s) => s.type === "fruit")!;
    assert.deepEqual(fruit.members, [id(4), id(5)]);
    assert.deepEqual(fruit.windows, [[7, 10]]);
    const roost = spots.find((s) => s.type === "roost")!;
    assert.deepEqual(roost.members, [id(6), id(7)], "a mixed roost: a day and a night flier of one roost type");
    assert.equal(roost.windows.length, 2);
    const lek = spots.find((s) => s.type === "lek")!;
    assert.deepEqual(lek.members, [id(10), id(9)].sort());
    assert.deepEqual(buildHotspots([...list].reverse(), () => holes), spots, "the order the animals come in changes nothing");
    assert.equal(reachOf({flies: true, homeRange: 1}), 260);
    assert.equal(reachOf({flies: false, homeRange: 1}), 40);
    assert.equal(reachOf({flies: false, homeRange: 50}), 200);
});

test("hotspots: in use by the island's hour, and who is drawn there now", () => {
    const spot = {id: "water|wild|0|0", type: "water" as const, island: "wild", x: 0, z: 0, windows: [[5.5, 7.5] as const, [17.5, 19.5] as const], members: [id(1), id(2), id(3), id(4)]};
    assert.equal(inUse(spot, 6), true);
    assert.equal(inUse(spot, 12), false);
    assert.equal(inUse(spot, 5.3, 0.25), true);
    assert.equal(hoursUntil(spot, 12), 5.5);
    assert.equal(hoursUntil(spot, 20), 9.5);
    const drawn = new Map<string, DrawnNow>([
        [id(1), {id: id(1), x: 10, z: 0, awake: true, wet: false, aloft: false, island: "wild"}],
        [id(2), {id: id(2), x: 3, z: 0, awake: true, wet: false, aloft: false, island: "wild"}],
        [id(3), {id: id(3), x: 5, z: 0, awake: false, wet: false, aloft: false, island: "wild"}],
        [id(4), {id: id(4), x: 300, z: 0, awake: true, wet: false, aloft: false, island: "wild"}]
    ]);
    assert.deepEqual(nearNow(spot, drawn).map((n) => n.id), [id(2), id(1)], "awake, near, nearest first");
});

const NOW = Date.parse("2026-12-21T16:00:00Z");
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const EGRET: PairSide = {id: id(1), name: "Great Egret", kind: "egret"};
const GATOR: PairSide = {id: id(2), name: "American Alligator", kind: "gator", owned: true};

test("drama: story.py's stakes, each kind once, + kinds, + a person's animal, + 4 fresh", () => {
    assert.equal(stakeOf("eaten"), 5);
    assert.equal(stakeOf("peril_end", "caught"), 5);
    assert.equal(stakeOf("peril_end", "close_call"), 4);
    assert.equal(stakeOf("courting"), 1);
    const h: PairHistory = {
        a: id(1),
        b: id(2),
        tie: null,
        events: [
            {kind: "escaped", n: 1, last: ago(1), by: "a"},
            {kind: "hunt_abandoned", n: 40, last: ago(2), by: "b"}
        ],
        last: {kind: "escaped", at: ago(1), by: "a"}
    };
    const s = pairScore(h, EGRET, GATOR, NOW);
    // 4 (escaped) + 1 (hunt_abandoned) + 2 (a second kind) + 1 (two kinds of animal) + 2 (a person's) + 4 (fresh escape)
    assert.equal(s.score, 14);
    assert.equal(s.fresh?.kind, "escaped");
    const stale = pairScore({...h, events: h.events.map((e) => ({...e, last: ago(30)}))}, EGRET, GATOR, NOW);
    assert.equal(stale.fresh, null);
    assert.equal(stale.score, 10);
});

test("drama: the line says only what the record holds", () => {
    const h: PairHistory = {a: id(1), b: id(2), tie: null, events: [{kind: "escaped", n: 3, last: ago(1), by: "a"}], last: null};
    assert.equal(pairCaption(h, EGRET, GATOR, NOW), "The Great Egret has escaped the American Alligator 3 times this week.");
    const g: PairHistory = {a: id(1), b: id(2), tie: null, events: [{kind: "hunt_abandoned", n: 1, last: ago(2), by: "b"}], last: null};
    assert.equal(pairCaption(g, EGRET, GATOR, NOW), "The American Alligator gave up hunting the Great Egret 2 hours ago.");
    const friends: PairHistory = {a: id(1), b: id(3), tie: {ab: 100, ba: 100, since: 1058, origin: "neighbours", depth: 0, alarms: 218, saved: 218, esc: 0, befriends: 0, grudges: 0, neighbour_days: 6}, events: [], last: null};
    const other: PairSide = {id: id(3), name: "Great Egret", kind: "egret"};
    assert.equal(pairCaption(friends, EGRET, other, NOW, {arkDay: 1115}), "These two Great Egrets are friends: they have warned each other 218 times.");
    assert.equal(pairCaption(null, EGRET, GATOR, NOW, {tiesKnown: true}), "The Great Egret and the American Alligator don't know each other yet.");
    assert.equal(pairCaption(null, EGRET, GATOR, NOW, {tiesKnown: false}), null, "no read: no line");
});

test("drama: the pick prefers the fresh moment and one not shown; the beat follows the history", () => {
    const raw = {
        ok: true,
        ark_day: 1115,
        as_of: ago(0),
        pairs: [
            {a: id(1), b: id(2), tie: null, events: [{kind: "escaped", n: 1, last: ago(0.5), by: "a"}], last: {kind: "escaped", at: ago(0.5), by: "a"}},
            {a: id(1), b: id(3), tie: {ab: 30, ba: 30, since: 1100, depth: 0}, events: [{kind: "befriended", n: 2, last: ago(20), by: "a"}], last: null},
            {a: "bad", b: id(3), tie: null, events: [], last: null}
        ]
    };
    const read = decodePairHistory(raw);
    assert.equal(read.ok, true);
    assert.equal(read.ok && read.pairs.length, 2, "a row with a bad id is left out");
    const sides = new Map<string, PairSide>([
        [id(1), EGRET],
        [id(2), GATOR],
        [id(3), {id: id(3), name: "Little Egret", kind: "little"}]
    ]);
    const first = pickPair([id(1), id(2), id(3)], sides, read, NOW);
    assert.deepEqual([first?.a, first?.b], [id(1), id(2)]);
    assert.equal(first?.fresh, true);
    const next = pickPair([id(1), id(2), id(3)], sides, read, NOW, new Set([`${id(1)}|${id(2)}`]));
    assert.deepEqual([next?.a, next?.b], [id(1), id(3)], "once shown, the next pair");
    assert.equal(pickPair([id(1)], sides, read, NOW), null);
    const apart = pickPair([id(1), id(2), id(3)], sides, read, NOW, new Set(), (a, b) => (a === id(2) || b === id(2) ? 0 : 2));
    assert.deepEqual([apart?.a, apart?.b], [id(1), id(3)], "a pair too far apart to stage is never picked");
    assert.ok(read.ok);
    if (!read.ok) return;
    assert.equal(beatFor(read.pairs[0], {eats: true, bothCanRest: true}), "facing_hold", "a hunter and its prey: a stand-off");
    assert.equal(beatFor(read.pairs[1], {eats: false, bothCanRest: true}), "rest_side", "friends rest side by side");
    assert.equal(beatFor(read.pairs[1], {eats: false, bothCanRest: false}), "approach_face");
    assert.equal(beatFor(null, {eats: false, bothCanRest: true}), "approach_face");
});

const P = {id: "p", x: 0, z: 0, yaw: 0, length: 1.6};
const Q = {id: "q", x: 10, z: 0, yaw: Math.PI, length: 1.4};

test("approach and face: they meet a body's length apart, face to face, then are let go", () => {
    const plan = pairPlan("approach_face", P, Q, "k1")!;
    assert.equal(plan.length, 2);
    const total = HOTSPOT_BEAT_S.approach_face;
    const [a, b] = plan.map((m) => hotspotPose(m, total - RELAX_S - 0.1));
    const apart = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(apart > 1.4 && apart < 2.4, `a body's length apart, ${apart.toFixed(2)}`);
    assert.ok(Math.abs(wrap(a.yaw - Math.atan2(b.x - a.x, b.z - a.z))) < 0.15, "facing the other");
    assert.ok(Math.abs(wrap(b.yaw - Math.atan2(a.x - b.x, a.z - b.z))) < 0.15);
    for (const m of plan) {
        assert.equal(hotspotPose(m, total).done, true);
        assert.equal(hotspotClips(m, total), null, "let go once done");
        assert.ok(Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) <= STAGE_MAX_WALK_M + 1e-9);
        const start = hotspotPose(m, 0);
        assert.ok(Math.hypot(start.x - m.from.x, start.z - m.from.z) < 1e-9, "it starts where it is drawn: never a snap");
    }
    assert.deepEqual(pairPlan("approach_face", P, Q, "k1"), plan, "deterministic");
    assert.equal(pairPlan("approach_face", P, {...Q, x: STAGE_MAX_APART_M + 1}, "k1"), null, "too far apart to stage");
    assert.equal(pairPlan("approach_face", P, Q, "k1", {eats: true}), null, "never a greeting with a hunter");
});

test("rest side by side: both face the same way (out over the water), shoulder to shoulder, lying down", () => {
    const water = {x: 5, z: -20};
    const plan = pairPlan("rest_side", P, Q, "k2", {water})!;
    const t = HOTSPOT_BEAT_S.rest_side - RELAX_S - 1;
    const [a, b] = plan.map((m) => hotspotPose(m, t));
    assert.ok(Math.abs(wrap(a.yaw - b.yaw)) < 0.1, "the same way");
    const out = Math.atan2(water.x - (a.x + b.x) / 2, water.z - (a.z + b.z) / 2);
    assert.ok(Math.abs(wrap(a.yaw - out)) < 0.3, "facing the water");
    const across = Math.abs(Math.cos(a.yaw) * (b.x - a.x) - Math.sin(a.yaw) * (b.z - a.z));
    assert.ok(across > 0.8 && across < 3, `side by side, ${across.toFixed(2)} m`);
    assert.deepEqual(hotspotClips(plan[0], t), ["rest", "idle"]);
    assert.deepEqual(hotspotClips(plan[0], HOTSPOT_BEAT_S.rest_side - 1), ["idle"], "it gets up to relax");
});

test("facing hold: a hunter and its prey turn where they stand; rivals close to a stand-off", () => {
    const hold = pairPlan("facing_hold", P, Q, "k3", {eats: true})!;
    for (const m of hold) assert.ok(Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) < 1e-9, "no step toward a hunter");
    const [a, b] = hold.map((m) => hotspotPose(m, 6));
    assert.ok(Math.abs(wrap(a.yaw - Math.atan2(b.x - a.x, b.z - a.z))) < 0.1, "square on, eyes fixed");
    assert.ok((a.head?.pitch ?? 0) < 0, "low");
    const rivals = pairPlan("facing_hold", P, Q, "k3")!;
    const [ra, rb] = rivals.map((m) => hotspotPose(m, HOTSPOT_BEAT_S.facing_hold - RELAX_S - 0.1));
    const apart = Math.hypot(ra.x - rb.x, ra.z - rb.z);
    assert.ok(apart > 3 && apart < 5, `a stand-off's distance, ${apart.toFixed(2)}`);
});

test("drink: it steps to the edge in front of it and drinks (graze stands in), only when near", () => {
    const m = drinkPlan({id: "d", x: 0, z: 6, yaw: 0, length: 1}, {x: 0, z: 1}, {x: 0, z: -3}, "k4")!;
    assert.ok(m);
    const p = hotspotPose(m, HOTSPOT_BEAT_S.drink - RELAX_S - 0.5);
    assert.ok(Math.abs(wrap(p.yaw - Math.PI)) < 0.1, "facing the water");
    assert.ok(p.z > 1 && p.z < 2, "at the edge, not in the water");
    assert.deepEqual(hotspotClips(m, HOTSPOT_BEAT_S.drink - RELAX_S - 0.5), ["eat", "peck", "idle"]);
    assert.equal(drinkPlan({id: "d", x: 0, z: 40, yaw: 0, length: 1}, {x: 0, z: 1}, {x: 0, z: -3}, "k4"), null);
});

test("land only: two across water turn and look where they stand; a drink never wades in", () => {
    // (Water between x = 3 and x = 7: a river between the two.)
    const land = (x: number) => x < 3 || x > 7;
    const plan = pairPlan("rest_side", P, Q, "k5", {land: (x) => land(x)})!;
    for (const m of plan) {
        assert.ok(Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) < 1e-9, "nobody walks into the river");
        assert.equal(m.beat, "approach_face", "friends across the water greet from where they stand");
        assert.equal(m.still, true);
    }
    const [a, b] = plan.map((m) => hotspotPose(m, 8));
    assert.ok(Math.abs(wrap(a.yaw - Math.atan2(b.x - a.x, b.z - a.z))) < 0.15, "looking at each other across it");
    assert.ok((a.head?.pitch ?? 0) >= 0, "no sniff at a distance");
    assert.equal(drinkPlan({id: "d", x: 9, z: 0, yaw: 0, length: 1}, {x: 2, z: 0}, {x: 0, z: 0}, "k6", 0, (x) => land(x)), null);
});

test("each walks at its own pace: strangers of two kinds only look; a gap too wide for small legs is not crossed", () => {
    const look = pairPlan("approach_face", P, Q, "k7", {still: true})!;
    for (const m of look) assert.ok(Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) < 1e-9);
    const mouse = {id: "m", x: 0, z: 0, yaw: 0, length: 0.1};
    const vole = {id: "v", x: 8, z: 0, yaw: 0, length: 0.12};
    const far = pairPlan("approach_face", mouse, vole, "k8")!;
    for (const m of far) {
        assert.ok(Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) < 1e-9, "8 m is too far for a mouse's walk in a beat");
        assert.equal(m.still, true);
    }
    const near = pairPlan("approach_face", mouse, {...vole, x: 0.6}, "k8")!;
    const [a, b] = near.map((m) => hotspotPose(m, HOTSPOT_BEAT_S.approach_face - RELAX_S - 0.1));
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.4, "close ones meet nose to nose");
    for (const m of near) assert.ok(m.moveS <= 6.01, "at its own pace, within the beat's walk");
});
