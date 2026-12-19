import assert from "node:assert/strict";
import test from "node:test";
import {
    arkAroundAllFar, arkAroundArtSlug, arkAroundDangers, arkAroundDirectionIndex, arkAroundDisplayName, arkAroundDotSize, arkAroundLegend, arkAroundPlace,
    arkAroundRadius, arkAroundSay, arkAroundScale, arkAroundSide, arkDayBands, arkDayHuntMark, arkDayMarkPercent, arkDayPercent, arkDayRows, arkLifeIsOld, arkLifeLeft,
    decodeArkAroundMe, type ArkAroundDot, type ArkDayPlan
} from "@/lib/ark-around-me";

// AROUND-ME on the web (2026-12-19): the decoder of `ark-around-me`'s answer and the radar's, the day track's and the life bar's rules.

const SPECIES = "0b1c2d3e-0000-4000-8000-000000000001";
const CARD = "0b1c2d3e-0000-4000-8000-000000000002";

const wire = {
    ok: true,
    as_of: "2026-12-19T05:00:00.000Z",
    locale: "en",
    species_profile_id: SPECIES,
    around: {
        view_m: 120,
        reach_m: 60,
        disc_m: 8,
        animals: [
            {key: "a1", species_profile_id: SPECIES, kind_name: "Red Fox", name: "Rusty", capture_id: CARD, own: true, relation: "family", tie: "friend", distance_m: 19.4, bearing_deg: 90, within_reach: true, far: false, count: 1},
            {key: "a2", species_profile_id: null, kind_name: "Golden Eagle", name: null, capture_id: null, own: false, relation: "predator", tie: "feared", distance_m: 80, bearing_deg: 200, within_reach: false, far: false, count: 2},
            {key: "a3", kind_name: "Bank Vole", relation: "prey", distance_m: 30, bearing_deg: 10, within_reach: true, far: true},
            {key: "bad", relation: "friendly-ghost", distance_m: 5, bearing_deg: 0},
            {relation: "prey", distance_m: 5, bearing_deg: 0},
            {key: "a4", relation: "mate", distance_m: "far", bearing_deg: 0}
        ]
    },
    around_reason: null,
    mentions: true,
    day: {
        now_hour: 13.5,
        now: "awake",
        now_word: "Awake",
        state: null,
        awake: [[6, 12], [12, 19.5], [20, 20], [22, 21]],
        hunt: {due: false, at: "2026-12-19T09:00:00.000Z", hour: 16},
        events: [
            {at: "2026-12-19T01:00:00.000Z", hour: 8, what: "ate", species_profile_id: SPECIES},
            {at: "2026-12-19T02:00:00.000Z", hour: 9, what: "got_away"},
            {at: "not a date", hour: 9, what: "ate"},
            {at: "2026-12-19T03:00:00.000Z", hour: 10}
        ],
        orders: [{act: "go_to_the_water", state: "open", at: "2026-12-19T04:00:00.000Z", hour: 11, eta_at: "2026-12-19T06:00:00.000Z", eta_hour: 13, outcome: null}]
    },
    life: {bar: {now: 0.3, from: 0.7}, left_real_days: {low: 3.2, high: 5.6}, age_real_days: 4.9, overdue: false, wild: true}
};

test("decodes the read: the radar, its day and its life", () => {
    const read = decodeArkAroundMe(wire);
    assert.ok(read);
    assert.equal(read.asOf, Date.parse("2026-12-19T05:00:00.000Z"));
    assert.equal(read.speciesProfileId, SPECIES);
    assert.equal(read.mentionsAllowed, true);
    assert.equal(read.aroundReason, null);
    assert.equal(read.around?.viewM, 120);
    assert.equal(read.around?.reachM, 60);
    assert.equal(read.around?.discM, 8);
    // A dot with no key, an unknown relation or a distance that is not a number is dropped, never guessed.
    assert.deepEqual(read.around?.dots.map((dot) => dot.id), ["a1", "a2", "a3"]);
    const [fox, eagle, vole] = read.around!.dots;
    assert.deepEqual({name: fox.name, kind: fox.kindName, own: fox.isOwn, tie: fox.tie, card: fox.captureId, distance: fox.distanceM, reach: fox.withinReach}, {name: "Rusty", kind: "Red Fox", own: true, tie: "friend", card: CARD, distance: 19, reach: true});
    assert.equal(eagle.count, 2);
    assert.equal(eagle.tie, "feared");
    assert.equal(eagle.speciesProfileId, null);
    assert.equal(vole.isFar, true);
    assert.equal(vole.count, 1);
    assert.equal(vole.tie, null);
    // Its day.
    assert.equal(read.day?.nowHour, 13.5);
    assert.equal(read.day?.nowWord, "Awake");
    // (An awake band that ends where it starts, or before, is not a band.)
    assert.deepEqual(read.day?.awake, [[6, 12], [12, 19.5]]);
    assert.equal(read.day?.huntDue, false);
    assert.equal(read.day?.huntHour, 16);
    assert.deepEqual(read.day?.events.map((event) => event.what), ["ate", "got_away"]);
    assert.equal(read.day?.orders[0]?.etaHour, 13);
    assert.equal(read.day?.orders[0]?.act, "go_to_the_water");
    // Its life.
    assert.deepEqual(read.life, {barNow: 0.3, barFrom: 0.7, leftLow: 3.2, leftHigh: 5.6, ageRealDays: 4.9, overdue: false, wild: true});
});

test("a refusal, an older server or anything else is nothing", () => {
    assert.equal(decodeArkAroundMe({ok: false, reason: "not_yours"}), null);
    assert.equal(decodeArkAroundMe(null), null);
    assert.equal(decodeArkAroundMe([]), null);
    assert.equal(decodeArkAroundMe("ok"), null);
    assert.equal(decodeArkAroundMe({error: "read_failed"}), null);
});

test("a read with only some of its pictures keeps those", () => {
    const kept = decodeArkAroundMe({ok: true, around: null, around_reason: "kept", mentions: false, day: {now_hour: 3}, life: null});
    assert.ok(kept);
    assert.equal(kept.around, null);
    assert.equal(kept.aroundReason, "kept");
    assert.equal(kept.life, null);
    assert.equal(kept.day?.awake, null);
    assert.deepEqual(kept.day?.events, []);
    // A day without its hour, a life without its bar: nothing of that picture.
    const broken = decodeArkAroundMe({ok: true, day: {now: "awake"}, life: {bar: {now: 0.2}}});
    assert.equal(broken?.day, null);
    assert.equal(broken?.life, null);
});

test("a life's shares stay inside the bar and its estimate never runs backwards", () => {
    const read = decodeArkAroundMe({ok: true, life: {bar: {now: 1.4, from: -0.2}, left_real_days: {low: 6, high: 2}, overdue: true}});
    assert.deepEqual(read?.life, {barNow: 1, barFrom: 0, leftLow: 6, leftHigh: 6, ageRealDays: 0, overdue: true, wild: false});
});

test("the radar's scale is a square root, so near ones are not crowded at the centre", () => {
    const radius = arkAroundRadius(arkAroundSide(false));
    assert.equal(radius, 125);
    assert.equal(arkAroundScale(0, 100, radius), 0);
    assert.equal(arkAroundScale(100, 100, radius), radius);
    assert.equal(arkAroundScale(25, 100, radius), radius / 2);
    // Past the outer ring it stays on the rim.
    assert.equal(arkAroundScale(500, 100, radius), radius);
    assert.equal(arkAroundScale(10, 0, radius), 0);
    assert.equal(arkAroundSide(true), 220);
    assert.equal(arkAroundDotSize(220), 28);
    assert.equal(arkAroundDotSize(290), 34);
});

function dot(id: string, over: Partial<ArkAroundDot> = {}): ArkAroundDot {
    return {id, speciesProfileId: null, kindName: id, name: null, captureId: null, isOwn: false, relation: "other", tie: null, distanceM: 40, bearingDeg: 0, withinReach: false, isFar: false, count: 1, ...over};
}

test("dots sit at their real bearing (north up, clockwise) and distance", () => {
    const side = 290;
    const radius = arkAroundRadius(side);
    const places = arkAroundPlace([dot("n", {bearingDeg: 0, distanceM: 100}), dot("e", {bearingDeg: 90, distanceM: 100}), dot("s", {bearingDeg: 180, distanceM: 100}), dot("w", {bearingDeg: 270, distanceM: 100})], 100, side);
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    assert.ok(near(places.n.x, 0) && near(places.n.y, -radius), "north is up");
    assert.ok(near(places.e.x, radius) && near(places.e.y, 0), "east is right");
    assert.ok(near(places.s.x, 0) && near(places.s.y, radius), "south is down");
    assert.ok(near(places.w.x, -radius) && near(places.w.y, 0), "west is left");
});

test("a dot nearer than a dot's own size is pushed out, and a far dot sits on the rim", () => {
    const side = 220;
    const radius = arkAroundRadius(side);
    const places = arkAroundPlace([dot("close", {distanceM: 0, bearingDeg: 90}), dot("rim", {isFar: true, distanceM: 10, bearingDeg: 90})], 100, side);
    assert.ok(Math.hypot(places.close.x, places.close.y) >= arkAroundDotSize(side) * 0.95 - 1e-9);
    assert.ok(Math.abs(Math.hypot(places.rim.x, places.rim.y) - radius) < 1e-9);
});

test("two dots that would cover each other are nudged along their own bearing, never sideways", () => {
    const side = 290;
    const a = dot("a", {bearingDeg: 45, distanceM: 30});
    const b = dot("b", {bearingDeg: 45, distanceM: 31});
    const places = arkAroundPlace([a, b], 100, side);
    const size = arkAroundDotSize(side);
    assert.ok(Math.hypot(places.a.x - places.b.x, places.a.y - places.b.y) >= size * 0.9 - 1e-9, "they no longer overlap");
    // Both on the same ray: the bearing is true.
    const angleOf = (p: {x: number; y: number}) => (Math.atan2(p.x, -p.y) * 180) / Math.PI;
    assert.ok(Math.abs(angleOf(places.a) - 45) < 1e-6);
    assert.ok(Math.abs(angleOf(places.b) - 45) < 1e-6);
    // The same dots in the other order come out the same (nearest first).
    assert.deepEqual(arkAroundPlace([b, a], 100, side), places);
    // A nudge never leaves the rim.
    const radius = arkAroundRadius(side);
    for (const p of Object.values(arkAroundPlace(Array.from({length: 12}, (_, i) => dot(`d${i}`, {bearingDeg: 10, distanceM: 90 + i})), 100, side))) assert.ok(Math.hypot(p.x, p.y) <= radius + 1e-9);
});

test("directions: eight of them, north first, wrapping and negative bearings", () => {
    const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const pick = (deg: number) => names[arkAroundDirectionIndex(deg)];
    assert.equal(pick(0), "N");
    assert.equal(pick(22.4), "N");
    assert.equal(pick(22.5), "NE");
    assert.equal(pick(90), "E");
    assert.equal(pick(135), "SE");
    assert.equal(pick(180), "S");
    assert.equal(pick(225), "SW");
    assert.equal(pick(270), "W");
    assert.equal(pick(315), "NW");
    assert.equal(pick(359), "N");
    assert.equal(pick(360), "N");
    assert.equal(pick(-90), "W");
    assert.equal(pick(450), "E");
});

test("the legend lists what is there in legend order, a cluster counting all of it", () => {
    const legend = arkAroundLegend([dot("a", {relation: "prey", count: 3}), dot("b", {relation: "predator"}), dot("c", {relation: "prey"}), dot("d", {relation: "other"})]);
    assert.deepEqual(legend, [{relation: "predator", count: 1}, {relation: "prey", count: 4}, {relation: "other", count: 1}]);
    assert.deepEqual(arkAroundLegend([]), []);
});

test("dangers are the hunters of its kind and the animals it fears, nearest first", () => {
    const dangers = arkAroundDangers([
        dot("far hunter", {relation: "predator", distanceM: 90}),
        dot("feared neighbour", {relation: "other", tie: "feared", distanceM: 20}),
        dot("friend", {relation: "family", tie: "friend", distanceM: 5}),
        dot("near hunter", {relation: "predator", distanceM: 40})
    ]);
    assert.deepEqual(dangers.map((one) => one.id), ["feared neighbour", "near hunter", "far hunter"]);
    assert.deepEqual(arkAroundDangers([dot("prey", {relation: "prey"})]), []);
});

test("'nothing lives close by' is every dot on the rim, and never an empty radar", () => {
    assert.equal(arkAroundAllFar([dot("a", {isFar: true}), dot("b", {isFar: true})]), true);
    assert.equal(arkAroundAllFar([dot("a", {isFar: true}), dot("b")]), false);
    assert.equal(arkAroundAllFar([]), false);
});

test("a dot's name: its own and its kind, its kind alone, or 'an animal'", () => {
    const words = {named: "{name} the {kind}", animal: "An animal"};
    assert.equal(arkAroundDisplayName({name: "Rusty", kindName: "Red Fox"}, words), "Rusty the Red Fox");
    assert.equal(arkAroundDisplayName({name: "red fox", kindName: "Red Fox"}, words), "red fox");
    assert.equal(arkAroundDisplayName({name: null, kindName: "Red Fox"}, words), "Red Fox");
    assert.equal(arkAroundDisplayName({name: "Rusty", kindName: null}, words), "Rusty");
    assert.equal(arkAroundDisplayName({name: null, kindName: null}, words), "An animal");
});

test("words are filled by name, and a missing value stays as written", () => {
    assert.equal(arkAroundSay("About {low}–{high} real days left", {low: 3, high: "6"}), "About 3–6 real days left");
    assert.equal(arkAroundSay("As of {time}", {}), "As of {time}");
    assert.equal(arkAroundSay("×{count}", {count: 4}), "×4");
    assert.equal(arkAroundArtSlug("Grévy's Zebra"), "grevys-zebra");
    assert.equal(arkAroundArtSlug("  Red Fox  "), "red-fox");
});

function day(over: Partial<ArkDayPlan> = {}): ArkDayPlan {
    return {nowHour: 13, now: "awake", nowWord: "Awake", state: null, awake: [[6, 12], [12, 20]], huntDue: false, huntAt: null, huntHour: null, events: [], orders: [], ...over};
}

test("the day's awake bands: behind now in full, ahead of now lighter", () => {
    assert.deepEqual(arkDayBands(day({awake: [[6, 12], [14, 20]], nowHour: 13})), [{from: 6, to: 12, ahead: false}, {from: 14, to: 20, ahead: true}]);
    // A band that holds now is two pieces.
    assert.deepEqual(arkDayBands(day({awake: [[6, 20]], nowHour: 13})), [{from: 6, to: 13, ahead: false}, {from: 13, to: 20, ahead: true}]);
    // Its kind's hours are not known: nothing is drawn; asleep all day: an empty list.
    assert.deepEqual(arkDayBands(day({awake: null})), []);
    assert.deepEqual(arkDayBands(day({awake: []})), []);
    // Not yet awake today: all of it ahead.
    assert.deepEqual(arkDayBands(day({awake: [[18, 24]], nowHour: 3})), [{from: 18, to: 24, ahead: true}]);
});

test("track positions are shares of 24 hours, kept on the track", () => {
    assert.equal(arkDayPercent(0), 0);
    assert.equal(arkDayPercent(12), 50);
    assert.equal(arkDayPercent(24), 100);
    assert.equal(arkDayPercent(30), 100);
    assert.equal(arkDayPercent(-2), 0);
    // A mark never sits so near the end that its icon is cut off.
    assert.equal(arkDayMarkPercent(0), 4);
    assert.equal(arkDayMarkPercent(24), 96);
    assert.equal(arkDayMarkPercent(12), 50);
});

test("the hunt mark is only for a hunter due later today", () => {
    assert.equal(arkDayHuntMark(day({huntHour: 16, huntDue: false, nowHour: 13})), 16);
    assert.equal(arkDayHuntMark(day({huntHour: 16, huntDue: true, nowHour: 13})), null, "due now says so in words");
    assert.equal(arkDayHuntMark(day({huntHour: 9, huntDue: false, nowHour: 13})), null, "already past");
    assert.equal(arkDayHuntMark(day({huntHour: null})), null);
});

test("the list under the track: its orders, then what happened newest first (the last three when compact)", () => {
    const events = [1, 2, 3, 4, 5].map((n) => ({id: `e${n}`, at: n, hour: n, what: "ate", speciesProfileId: null}));
    assert.deepEqual(arkDayRows({events, orders: []}, true).events.map((event) => event.id), ["e5", "e4", "e3"]);
    assert.deepEqual(arkDayRows({events, orders: []}, false).events.map((event) => event.id), ["e5", "e4", "e3", "e2", "e1"]);
    const order = {id: "o0", act: "go_to_the_water", state: "open", at: 1, hour: 1, etaAt: null, etaHour: null, outcome: null};
    assert.deepEqual(arkDayRows({events: [], orders: [order]}, true).orders, [order]);
});

test("its life: 'any day now' once overdue, 'less than a day', or the middle half in whole days", () => {
    assert.deepEqual(arkLifeLeft({overdue: true, leftLow: 3, leftHigh: 6}), {kind: "anyDay"});
    assert.deepEqual(arkLifeLeft({overdue: false, leftLow: 0.1, leftHigh: 0.4}), {kind: "underDay"});
    assert.deepEqual(arkLifeLeft({overdue: false, leftLow: 3.2, leftHigh: 5.6}), {kind: "range", low: 3, high: 6});
    assert.deepEqual(arkLifeLeft({overdue: false, leftLow: 4, leftHigh: 4.2}), {kind: "range", low: 4, high: 4});
    assert.deepEqual(arkLifeLeft({overdue: false, leftLow: 0.2, leftHigh: 2}), {kind: "range", low: 0, high: 2});
});

test("its life bar turns amber when it is old, or nearly", () => {
    assert.equal(arkLifeIsOld({overdue: true, barNow: 0.1, barFrom: 0.9}), true);
    assert.equal(arkLifeIsOld({overdue: false, barNow: 0.8, barFrom: 0.9}), true);
    assert.equal(arkLifeIsOld({overdue: false, barNow: 0.5, barFrom: 0.9}), false);
    assert.equal(arkLifeIsOld({overdue: false, barNow: 1, barFrom: 0}), false, "no likely end is known");
});
