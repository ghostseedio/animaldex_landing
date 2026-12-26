import assert from "node:assert/strict";
import test from "node:test";
import {
    aroundAskWords, arkAroundAllFar, arkAroundArtSlug, arkAroundAsks, arkAroundDangerRows, arkSurvivalTone, decodeArkDangers, decodeArkSurvival, arkAroundBroodAsBrood, arkAroundSubjectKey, arkLiveRhythmAsleepAllDay, arkLiveRhythmGeometry, arkWaveformTransform, arkAroundDangers, arkAroundDirectionIndex, arkAroundDisplayName, arkAroundDotSize, arkAroundLegend, arkAroundPlace,
    arkAroundRadius, arkAroundSay, arkAroundScale, arkAroundSide, arkDayBands, arkDayHuntMark, arkDayMarkPercent, arkDayPercent, arkDayRows, arkLifeIsOld, arkLifeLeft,
    decodeArkAroundMe, type ArkAroundDot, type ArkDayPlan
} from "@/lib/ark-around-me";
import {MATCH_WORDS_EN} from "@/lib/match-words";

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
    return {id, speciesProfileId: null, kindName: id, name: null, captureId: null, isOwn: false, relation: "other", tie: null, bond: false, helpedCount: 0, distanceM: 40, bearingDeg: 0, withinReach: false, isFar: false, count: 1, ...over};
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

// -- FOCUS-GAPS: any animal, its last 24 hours, its practice and its broods ---------------------------------------------------

const half = Array.from({length: 48}, (_, i) => (i >= 12 && i < 36 ? 0.3 : 0));
const live = {
    ok: true, as_of: "2026-12-19T05:00:00.000Z", ark_day: 412.5,
    rhythm: {
        from: "2026-12-18T05:00:00.000Z", to: "2026-12-19T05:00:00.000Z", points: half.map((v, i) => (i === 20 ? 1 : v)), asleep: half.map((v) => (v > 0 ? 0 : 1)),
        marks: [{i: 20, what: "ate", at: "2026-12-18T15:00:00.000Z"}, {i: 99, what: "ate"}, {i: 3}, {i: 30, what: "got_away", at: "bad"}], awake_share: 0.5
    },
    step_skill: {xp: 2.5, hunts: true, hunted: false},
    broods: [
        {name: "Red Fox", species_profile_id: "0b1c2d3e-0000-4000-8000-000000000001", stage: "egg", outcome: null, way: "nest", care: "guard", start: 9, count: 7, stage_count: 9, recruited: null, laid_ark_day: 413, next_ark_day: 420,
            losses: [{at: "2026-12-19T01:00:00Z", ark_day: 412, cause: "taken", count: 2, left: 7, stage: "egg", hunter: {name: "Red Fox", species_profile_id: null}}, {cause: "nope", count: 0}]},
        {stage: "gone"},
        {stage: "young", outcome: "independent", start: 4, count: 0, stage_count: 4, recruited: 3, losses: []},
        {stage: "egg", start: 1}, {stage: "egg", start: 1}
    ]
};

test("decodes its last 24 hours, its practice, its broods and the Ark day", () => {
    const read = decodeArkAroundMe(live);
    assert.ok(read);
    assert.equal(read.arkDay, 412.5);
    assert.equal(read.rhythm?.points.length, 48);
    assert.equal(read.rhythm?.points[20], 1);
    assert.equal(read.rhythm?.asleep.length, 48);
    assert.equal(read.rhythm?.awakeShare, 0.5);
    // A mark outside the day, with no word, or whose time is not one: the first two are dropped, a bad time is just no time.
    assert.deepEqual(read.rhythm?.marks.map((mark) => [mark.index, mark.what, mark.at === null]), [[20, "ate", false], [30, "got_away", true]]);
    assert.deepEqual(read.stepSkill, {xp: 2.5, hunts: true, hunted: false});
    // Broods: two at most (the newest two), one that is neither live nor ended is dropped, a loss with no cause or count is dropped.
    assert.equal(read.broods.length, 2);
    assert.deepEqual(read.broods.map((brood) => brood.id), ["b0", "b2"]);
    assert.deepEqual(read.broods[0].losses, [{cause: "taken", count: 2, stage: "egg", arkDay: 412, hunter: "Red Fox"}]);
    assert.equal(read.broods[1].outcome, "independent");
    assert.equal(read.broods[1].recruited, 3);
});

test("an older server's read has none of it", () => {
    const read = decodeArkAroundMe({ok: true, day: {now_hour: 3}});
    assert.equal(read?.rhythm, null);
    assert.equal(read?.stepSkill, null);
    assert.deepEqual(read?.broods, []);
    assert.equal(read?.arkDay, null);
    // A rhythm that runs backwards, with too few points or no times is nothing.
    assert.equal(decodeArkAroundMe({ok: true, rhythm: {from: "2026-12-19T05:00:00Z", to: "2026-12-18T05:00:00Z", points: [0, 1]}})?.rhythm, null);
    assert.equal(decodeArkAroundMe({ok: true, rhythm: {from: "2026-12-18T05:00:00Z", to: "2026-12-19T05:00:00Z", points: [0.5]}})?.rhythm, null);
    assert.equal(decodeArkAroundMe({ok: true, rhythm: {points: [0, 1]}})?.rhythm, null);
    // Sleep shares that do not match the points are left out (the line is still drawn).
    const odd = decodeArkAroundMe({ok: true, rhythm: {from: "2026-12-18T05:00:00Z", to: "2026-12-19T05:00:00Z", points: [0, 1, 2], asleep: [1]}})?.rhythm;
    assert.deepEqual(odd?.points, [0, 1, 1]);
    assert.deepEqual(odd?.asleep, []);
});

test("a subject is a card or an animal, and a card's id and an animal's never meet in the store", () => {
    assert.equal(arkAroundSubjectKey({kind: "capture", id: "ABC"}, "en"), "c:abc|en");
    assert.equal(arkAroundSubjectKey({kind: "animal", id: "ABC"}, "en"), "a:abc|en");
    assert.notEqual(arkAroundSubjectKey({kind: "capture", id: "x"}), arkAroundSubjectKey({kind: "animal", id: "x"}));
});

test("its last 24 hours are drawn half hour by half hour: 0 at the foot, its record's moments on the line, now at the right", () => {
    const rhythm = decodeArkAroundMe(live)!.rhythm!;
    const g = arkLiveRhythmGeometry(rhythm, 480, 96);
    assert.equal(g.slot, 10);
    assert.equal(g.line.length, 48);
    assert.equal(g.line[0].x, 5);
    assert.equal(g.line[47].x, 475);
    assert.equal(g.line[0].y, 93, "asleep: the foot, three pixels in");
    assert.equal(g.line[20].y, 3, "a peak: the top, three pixels in");
    assert.equal(g.nowX, 479.5);
    // Sleep is a column as tall as the share asleep, only where it is more than a sliver.
    assert.equal(g.sleep.length, 24);
    assert.deepEqual(g.sleep[0], {x: 0, y: 0, width: 10.5, height: 96});
    // A mark sits on the line at its half hour.
    assert.deepEqual(g.marks.map((mark) => [mark.what, mark.x, mark.y]), [["ate", 205, 3], ["got_away", 305, g.line[30].y]]);
    assert.equal(arkLiveRhythmAsleepAllDay(rhythm), false);
    assert.equal(arkLiveRhythmAsleepAllDay({points: [0, 0, 0]}), true, "dormant or lying up: a flat line");
    assert.equal(arkWaveformTransform(300, 100), "scale(3 2)");
});

test("a brood from the any-animal read says what the card's own brood line says", () => {
    const brood = decodeArkAroundMe(live)!.broods[0];
    const mapped = arkAroundBroodAsBrood(brood);
    assert.equal(mapped.stage, "egg");
    assert.equal(mapped.start, 9);
    assert.equal(mapped.count, 7);
    assert.equal(mapped.laid_ark_day, 413);
    assert.equal(mapped.losses[0].hunter?.name, "Red Fox");
    assert.equal(mapped.losses[0].cause, "taken");
    assert.equal(mapped.outcome, null);
});

// -- SURVIVAL-ODDS (2026-12-19): `dangers` and `survival`, the server's two new keys, as iOS ArkSurvival.swift reads them ------------------------

const survivalWire = {
    now: 0.9991,
    with_trial: 0.9941,
    gain: 0.006,
    cut: 0.29,
    decimals: 1,
    reaching: 2,
    trial_counts: true,
    text: {
        title: "Chance of surviving the next Ark day",
        now: "About 99.9%",
        with_trial: "About 99.4% with a Trial today",
        reach: "Saltwater Crocodile, American Crocodile can reach it",
        cut: "A Trial today makes it about 29% harder for a hunter to catch it.",
        button: "Do a Trial \u00b7 29% safer",
        how: "Worked out from its stats and the hunters that can reach it.",
        ask: "Let's do a Trial together, so you're safer on the Ark."
    }
};

const dangersWire = {
    hunters: [
        {key: "a7", species_profile_id: SPECIES, kind_name: "Saltwater Crocodile", distance_m: 41.6, bearing_deg: 120, can_reach: true, leaning: true, due: true, live: false},
        {key: "a2", kind_name: "Golden Eagle", distance_m: 80, bearing_deg: 200},
        {kind_name: "No key", distance_m: 5, bearing_deg: 0},
        {key: "a9", distance_m: "near", bearing_deg: 0}
    ]
};

test("SURVIVAL-ODDS: the survival card decodes with every word the server sent", () => {
    const survival = decodeArkSurvival(survivalWire);
    assert.deepEqual(survival, {
        now: 0.9991, withTrial: 0.9941, trialCounts: true, reaching: 2,
        title: "Chance of surviving the next Ark day", nowText: "About 99.9%", withTrialText: "About 99.4% with a Trial today",
        reachText: "Saltwater Crocodile, American Crocodile can reach it",
        cutText: "A Trial today makes it about 29% harder for a hunter to catch it.",
        button: "Do a Trial \u00b7 29% safer", how: "Worked out from its stats and the hunters that can reach it.",
        ask: "Let's do a Trial together, so you're safer on the Ark."
    });
});

test("SURVIVAL-ODDS: words the server leaves out are null, numbers stay inside 0-1, and a card without its title, chance, button or message is nothing", () => {
    const bare = decodeArkSurvival({now: 1.4, text: {title: "T", now: " About 100% ", button: "Do a Trial", ask: "Let's do a Trial", with_trial: "", reach: null, cut: 3}});
    assert.equal(bare?.now, 1);
    assert.equal(bare?.withTrial, 1, "no with_trial: the same as now");
    assert.equal(bare?.nowText, "About 100%");
    assert.equal(bare?.withTrialText, null);
    assert.equal(bare?.reachText, null);
    assert.equal(bare?.cutText, null);
    assert.equal(bare?.how, null);
    assert.equal(bare?.trialCounts, false);
    assert.equal(bare?.reaching, 0);
    for (const gone of ["title", "now", "button", "ask"]) {
        const text = {...survivalWire.text, [gone]: gone === "now" ? "  " : undefined};
        assert.equal(decodeArkSurvival({...survivalWire, text}), null, `no ${gone}`);
    }
    assert.equal(decodeArkSurvival({...survivalWire, now: "high"}), null);
    assert.equal(decodeArkSurvival({now: 0.9}), null, "no text at all");
    assert.equal(decodeArkSurvival(null), null);
    assert.equal(decodeArkSurvival([]), null);
});

test("SURVIVAL-ODDS: the card's tint is green from 95%, amber from 80%, else red", () => {
    assert.equal(arkSurvivalTone(1), "good");
    assert.equal(arkSurvivalTone(0.95), "good");
    assert.equal(arkSurvivalTone(0.9499), "caution");
    assert.equal(arkSurvivalTone(0.8), "caution");
    assert.equal(arkSurvivalTone(0.79), "bad");
    assert.equal(arkSurvivalTone(0), "bad");
});

test("SURVIVAL-ODDS: the danger list keeps the server's order, drops a hunter with no key or distance, and none at all is not an empty list", () => {
    const hunters = decodeArkDangers(dangersWire);
    assert.deepEqual(hunters?.map((h) => h.id), ["a7", "a2"]);
    assert.deepEqual(hunters?.[0], {id: "a7", speciesProfileId: SPECIES, kindName: "Saltwater Crocodile", distanceM: 42, bearingDeg: 120, canReach: true, leaning: true, due: true, live: false});
    assert.deepEqual({reach: hunters?.[1].canReach, leaning: hunters?.[1].leaning, due: hunters?.[1].due, live: hunters?.[1].live}, {reach: false, leaning: false, due: false, live: false});
    // An older server: no `dangers`, so the old list is drawn. A server that says there are none: an empty list.
    assert.equal(decodeArkDangers(undefined), null);
    assert.equal(decodeArkDangers({}), null);
    assert.equal(decodeArkDangers({hunters: "a7"}), null);
    assert.deepEqual(decodeArkDangers({hunters: []}), []);
});

test("SURVIVAL-ODDS: the read carries dangers and survival, and an older server's read carries neither", () => {
    const read = decodeArkAroundMe({...wire, dangers: dangersWire, survival: survivalWire});
    assert.equal(read?.dangers?.length, 2);
    assert.equal(read?.survival?.nowText, "About 99.9%");
    const older = decodeArkAroundMe(wire);
    assert.equal(older?.dangers, null);
    assert.equal(older?.survival, null);
    // A hunter on the rim (`far: true`) is still a radar dot with its distance.
    const far = decodeArkAroundMe({...wire, around: {...wire.around, animals: [{key: "a7", kind_name: "Saltwater Crocodile", relation: "predator", distance_m: 520, bearing_deg: 120, within_reach: false, far: true}]}, dangers: dangersWire});
    assert.equal(far?.around?.dots[0].isFar, true);
    assert.equal(far?.around?.dots[0].distanceM, 520);
});

test("SURVIVAL-ODDS: each listed hunter is drawn with its radar dot (found by key); one the radar does not hold is left out; at most four", () => {
    const read = decodeArkAroundMe({
        ...wire,
        around: {...wire.around, animals: ["a7", "a2", "a3", "a4", "a5", "a6"].map((key, i) => ({key, kind_name: key, relation: "predator", distance_m: 10 + i, bearing_deg: 0, far: false}))},
        dangers: {hunters: ["a7", "zz", "a2", "a3", "a4", "a5", "a6"].map((key) => ({key, distance_m: 5, bearing_deg: 0, can_reach: key === "a2"}))}
    });
    const rows = arkAroundDangerRows(read!.dangers!, read!.around!.dots);
    assert.deepEqual(rows.map((row) => row.dot.id), ["a7", "a2", "a3", "a4"]);
    assert.deepEqual(rows.map((row) => row.hunter.canReach), [false, true, false, false]);
    assert.deepEqual(arkAroundDangerRows([], read!.around!.dots), []);
});

// The map card's buttons (owner, 26 December 2026): "here it should show a 'mate' button shouldn't it?", "why is there no 'attack' button when clicking on prey".
test("a tapped dot's buttons are the server's, two at most, and an unknown one is left out", () => {
    const read = decodeArkAroundMe({
        ok: true, as_of: "2026-12-26T10:00:00Z", locale: "en", mentions: true,
        around: {view_m: 400, reach_m: 200, disc_m: 5, animals: [
            {key: "a1", kind_name: "Great Egret", relation: "mate", distance_m: 25, bearing_deg: 10, within_reach: true, count: 1,
             acts: [{id: "mate", order_act: "mate", mention: true, note: "If it works, both get a free heart."}, {id: "befriend", order_act: "act.befriend", mention: true}, {id: "flee", order_act: "act.flee", mention: true}]},
            {key: "a2", kind_name: "Bank Vole", relation: "prey", distance_m: 90, bearing_deg: 180, within_reach: true, count: 6, acts: [{id: "dance", order_act: "dance", mention: false}, {id: "attack", order_act: "hunt:bank_vole", mention: false}]}
        ]}
    });
    const [egret, vole] = read!.around!.dots;
    assert.deepEqual(arkAroundAsks(egret), [
        {action: "mate", orderAct: "mate", mentions: true, note: "If it works, both get a free heart."},
        {action: "befriend", orderAct: "act.befriend", mentions: true}
    ]);
    assert.deepEqual(arkAroundAsks(vole), [{action: "attack", orderAct: "hunt:bank_vole", mentions: false}]);
});

test("without the server's word the same rule holds for an animal whose card can be named", () => {
    const base: ArkAroundDot = {
        id: "a1", speciesProfileId: null, kindName: "Great Egret", name: null, captureId: "0b1c2d3e-0000-4000-8000-000000000002", isOwn: false, relation: "mate", tie: null,
        distanceM: 25, bearingDeg: 10, withinReach: true, isFar: false, count: 1
    };
    const ids = (over: Partial<ArkAroundDot>) => arkAroundAsks({...base, ...over}).map((ask) => ask.action);
    assert.deepEqual(ids({}), ["mate", "befriend"]);
    assert.deepEqual(ids({tie: "friend"}), ["mate"]);
    assert.deepEqual(ids({relation: "prey"}), ["attack", "befriend"]);
    assert.deepEqual(ids({relation: "prey", isOwn: true}), ["befriend"], "a person's own animal is never offered as food");
    assert.deepEqual(ids({relation: "predator"}), ["flee", "befriend"]);
    assert.deepEqual(ids({relation: "prey", captureId: null}), []);
    assert.deepEqual(ids({relation: "prey", count: 6}), []);
});

test("what a button puts in the message bar names the animal by its card, else its kind", () => {
    const words = MATCH_WORDS_EN;
    assert.equal(aroundAskWords("mate", "@GreatEgret", "Great Egret", words), "mate with @GreatEgret");
    assert.equal(aroundAskWords("mate", null, "Great Egret", words), "Find a mate");
    assert.equal(aroundAskWords("attack", "@BankVole", "Bank Vole", words), "hunt @BankVole");
    assert.equal(aroundAskWords("attack", null, "Bank Vole", words), "hunt Bank Vole");
    assert.equal(aroundAskWords("flee", null, "Lion", words), "run away from Lion");
    assert.equal(aroundAskWords("befriend", null, "Lion", words), null);
    assert.equal(aroundAskWords("attack", null, null, words), null);
});
