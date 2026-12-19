import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {journeyItems, journeyMetres, journeysOf, journeyText, mateItems, mateText} from "@/ark-scene/live/mate-lines";
import {flightHeight, journeySeconds, journeyShare, JOURNEY_MAX, JOURNEY_MIN, LiveJourneys, moveSeconds, MOVE_MAX, MOVE_MIN} from "@/ark-scene/live-journeys";
import type {ActPose} from "@/ark-scene/acts";
import {ARK_SEEN_ENGLISH} from "@/ark-scene/seen/hooks";
import {ARK_LANGUAGES} from "@/lib/ark-languages";
import {ARK_LIVE_ENGLISH} from "@/lib/ark-live-words";
import {ARK_ACTIVITY_ENGLISH, ARK_ACTIVITIES} from "@/lib/ark-animal-status";
import type {ArkLiveText} from "@/lib/ark-live-log";

// MATE-FINDING (AnimalDex decision 432): the record's `mate_found` rows said in the log, their trips drawn, the card's lines.

const row = (over: Record<string, unknown> = {}) => ({
    id: 77,
    kind: "mate_found",
    at: "2026-11-20T10:00:00.000Z",
    animal: {id: "a1", name: "Geometer Moth", species_profile_id: "s1", model_slug: "geometer_moth", zone: "woodland"},
    journey: {kind: "k1", distance: 220.8, way: "air", from: {zone: "woodland", slot: 81, rank: 0, x: -62.1, z: -138.1}, to: {zone: "woodland", slot: 79, rank: 1, x: 127.8, z: -25.5}},
    ...over
});
const words = {live: ARK_LIVE_ENGLISH, replay: {a: "a {animal}", an: "an {animal}"}} as unknown as ArkLiveText;

test("mate-lines: a find is one line in plain words, metres rounded; nothing without a journey", () => {
    const items = mateItems({events: [row(), row({id: 78, journey: null}), row({id: 79, kind: "mated"})]}, 0, () => false);
    assert.equal(items.length, 1);
    assert.equal(items[0].count, 220);
    assert.equal(mateText(items[0], words), "A Geometer Moth travelled 220 m to find a mate");
    assert.equal(mateItems([row()], Date.parse("2026-11-21T00:00:00Z"), () => false).length, 0, "older than `from`");
    assert.equal(mateItems([row()], 0, (key) => key === "event:77").length, 0, "said already");
    assert.equal(mateText({animal: "x", count: 1}, words), null);
    assert.equal(journeyMetres(13.1), 15);
    assert.equal(journeyMetres(608), 610);
});

test("mate-lines: the trips, with the way and the row's time", () => {
    const [j] = journeysOf([row()]);
    assert.deepEqual(j, {key: "mate_found:77", id: "a1", from: {x: -62.1, z: -138.1}, to: {x: 127.8, z: -25.5}, distance: 220.8, way: "air", t0: Date.parse("2026-11-20T10:00:00.000Z") / 1000});
    assert.equal(journeysOf([row({journey: {...row().journey, way: "swim?"}})])[0].way, "ground");
});

test("live-journeys: duration by pace, bounded; the share runs 0..1 over it; a flier arcs up and comes down", () => {
    assert.equal(journeySeconds(1, 1), JOURNEY_MIN);
    assert.equal(journeySeconds(10000, 1), JOURNEY_MAX);
    assert.equal(journeySeconds(70, 1), 70);
    assert.equal(journeyShare(100, 50, 99), null);
    assert.equal(journeyShare(100, 50, 125), 0.5);
    assert.equal(journeyShare(100, 50, 151), null);
    assert.equal(flightHeight(0, 200), 0);
    assert.ok(flightHeight(0.5, 200) > 10);
    assert.ok(Math.abs(flightHeight(1, 200)) < 1e-9);
});

test("live-journeys: the traveller is drawn along the way from its old home to its new one, then let go", () => {
    type E = {id: string; act: ActPose | null};
    const e: E = {id: "a1", act: null};
    const asked: string[] = [];
    const lj = new LiveJourneys<E>({
        find: (id) => (id === "a1" ? e : null),
        path: (_e, a, b, way) => {
            asked.push(way);
            return [a, {x: a.x, z: b.z}, b];
        },
        ground: () => 0,
        water: () => 0,
        walk: () => 1,
        length: () => 0.5,
        setAct: (entry, pose) => {
            entry.act = pose;
        },
        busy: () => false
    });
    const t0 = 1000;
    lj.add([{key: "k", id: "a1", from: {x: 0, z: 0}, to: {x: 30, z: 40}, distance: 50, way: "ground", t0}], t0);
    lj.step(t0 + 1);
    assert.deepEqual(asked, ["ground"], "the nav grid's way, asked once");
    assert.ok(e.act && Math.abs(e.act.x) < 1e-9 && e.act.z > 0, "first along the path's first leg");
    assert.equal(e.act?.state, "walk");
    const total = 70; // 40 + 30 along the bent path, at 1.6 m/s: 43.75 s
    lj.step(t0 + total / 1.6 - 0.01);
    assert.ok(e.act && Math.hypot(e.act.x - 30, e.act.z - 40) < 0.1, "at the end: beside its partner");
    lj.step(t0 + total / 1.6 + 1);
    assert.equal(e.act, null, "let go");
    assert.equal(lj.size, 0);
    // A trip long over when read (a reload) is not drawn.
    lj.add([{key: "old", id: "a1", from: {x: 0, z: 0}, to: {x: 1, z: 1}, distance: 2, way: "air", t0: 0}], 10_000);
    assert.equal(lj.size, 0);
});

test("words: the find's line and the card's two lines in all 45 Ark languages, the same holes, not English, no dash", () => {
    const locales = path.join(__dirname, "..", "data", "locales");
    const read = (language: string) => JSON.parse(readFileSync(language === "en" || language === "id" ? path.join(locales, `${language}.json`) : path.join(locales, "ark", `${language}.json`), "utf8")).ark as {live: Record<string, string>; mate: Record<string, string>};
    const holes = (line: string) => (line.match(/\{\w+\}/g) ?? []).sort();
    const en = read("en");
    assert.equal(en.live.mateFound, ARK_LIVE_ENGLISH.mateFound);
    assert.equal(en.mate.nearest, ARK_SEEN_ENGLISH.mateNearest);
    assert.equal(en.mate.found, ARK_SEEN_ENGLISH.mateFound);
    assert.equal(ARK_LANGUAGES.length, 45);
    for (const language of ARK_LANGUAGES) {
        const ark = read(language);
        for (const [group, key, want] of [["live", "mateFound", ["{aAnimal}", "{distance}"]], ["mate", "nearest", ["{distance}"]], ["mate", "found", ["{distance}"]]] as const) {
            const line = ark[group][key];
            assert.ok(line?.trim(), `${language}.${group}.${key}`);
            assert.deepEqual(holes(line), [...want].sort(), `${language}.${group}.${key}: placeholders`);
            assert.ok(!/[—–]/.test(line), `${language}.${group}.${key}: a dash as punctuation`);
            if (language !== "en") assert.notEqual(line, en[group][key], `${language}.${group}.${key} is still English`);
        }
    }
});

// WILD-SURVIVE-2 (AnimalDex decision 691): the engine's `journey` rows (a wild animal that moved, hungry, to where its prey is) drawn as trips.

const T0 = Date.parse("2026-12-19T10:00:00.000Z") / 1000;
const M0 = Date.parse(row().at) / 1000; // a mate row's time
const trip = (journey: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
    id: 90,
    kind: "journey",
    at: "2026-12-19T10:00:00.000Z",
    ark_day: 40,
    animal: {id: "a1", name: "Red Fox", species_profile_id: "s1", model_slug: "red_fox", zone: "grassland"},
    journey: {
        from: {zone: "woodland", slot: 1, rank: 0, x: 0, z: 0},
        to: {zone: "grassland", slot: 4, rank: 1, x: 30, z: 40},
        distance: 50,
        way: "ground",
        pace: 0.5,
        seconds: 100,
        days: 0.1,
        start: 40,
        reason: "hungry",
        food: "f1",
        risk: {hunters: 0, outcome: "safe"},
        ...journey
    },
    ...over
});
type E = {id: string; act: ActPose | null};
/** What its card says it is doing (read through a function, so an earlier `assert.equal(e.act, null)` does not narrow it to never). */
const mealOf = (entry: E) => entry.act?.meal;
const host = (e: E, over: {walk?: number} = {}) => {
    const lj = new LiveJourneys<E>({
        find: (id) => (id === e.id ? e : null),
        path: (_e, a, b) => [a, b],
        ground: () => 0,
        water: () => 0,
        walk: () => over.walk ?? 1,
        length: () => 0.5,
        setAct: (entry, pose) => {
            entry.act = pose;
        },
        busy: () => false
    });
    return lj;
};

test("journey rows: the trip is read, with the engine's seconds and why; other kinds, bad shapes and mate rows as before", () => {
    const [j] = journeysOf([trip()]);
    assert.deepEqual(j, {key: "journey:90", id: "a1", from: {x: 0, z: 0}, to: {x: 30, z: 40}, distance: 50, way: "ground", t0: T0, purpose: "food", seconds: 100});
    assert.equal(journeysOf([trip({reason: "fled"})])[0].purpose, "move");
    assert.equal(journeysOf([trip({reason: "flood"})])[0].purpose, "move");
    assert.equal(journeysOf([trip({reason: undefined})])[0].purpose, "move");
    // A row without a journey, with a bad one, an animal with no id, a placed_fair row (not a trip), or older than `from`: none.
    assert.equal(journeysOf([trip({}, {journey: null}), trip({}, {journey: {from: {x: 1}}}), trip({}, {animal: {name: "x"}}), trip({}, {kind: "placed_fair"}), trip({}, {id: 91, at: "nonsense"})]).length, 0);
    assert.equal(journeysOf([trip()], (T0 + 1) * 1000).length, 0, "older than `from`");
    assert.equal(journeysOf([trip({seconds: 0, pace: 0})]).length, 0, "no seconds and no pace: no trip");
    assert.equal(journeysOf([trip({seconds: "soon", pace: NaN})]).length, 0);
    assert.equal(journeysOf([trip({from: {x: 5, z: 5}, to: {x: 5, z: 5}, distance: 0})]).length, 0, "no way to go");
    // The seconds from the distance and the pace when the row has none.
    assert.equal(journeysOf([trip({seconds: undefined, pace: 0.25})])[0].seconds, 200);
    // A mate's row beside it is read as ever, with none of the new fields.
    const both = journeysOf({events: [row(), trip()]});
    assert.deepEqual(both.map((t) => t.key), ["mate_found:77", "journey:90"]);
    assert.deepEqual(Object.keys(both[0]).sort(), ["distance", "from", "id", "key", "t0", "to", "way"]);
});

test("journey rows: a catch on the way is drawn to its share; safe, escaped and wounded all the way", () => {
    const caught = (share: unknown) => journeysOf([trip({risk: {hunters: 1, outcome: "caught", at: {x: 12, z: 16, share}}})])[0];
    assert.equal(caught(0.4).endShare, 0.4);
    assert.equal(caught(7).endShare, 1, "held to the way");
    assert.equal(caught("late").endShare, undefined, "no usable share: all the way");
    assert.equal(journeysOf([trip({risk: {hunters: 1, outcome: "caught"}})])[0].endShare, undefined);
    for (const outcome of ["safe", "escaped", "wounded"]) assert.equal(journeysOf([trip({risk: {hunters: 1, outcome, at: {x: 1, z: 1, share: 0.5}}})])[0].endShare, undefined, outcome);
});

test("journey rows: the log line, hungry or not, in plain words; mate rows say theirs, journey rows only theirs", () => {
    const rows = {events: [trip(), trip({reason: "fled", distance: 183}, {id: 91}), trip({}, {id: 92, journey: null}), row()]};
    const items = journeyItems(rows, 0, () => false);
    assert.equal(items.length, 2);
    assert.equal(items[0].count, 50);
    assert.equal(journeyText(items[0], words), "A Red Fox was hungry and moved 50 m to where its food is");
    assert.equal(journeyText(items[1], words), "A Red Fox moved 180 m to a new home");
    assert.equal(journeyText(mateItems(rows, 0, () => false)[0], words), null, "a find is not a move");
    assert.equal(mateItems(rows, 0, () => false).length, 1, "mateItems keeps to mate_found");
    assert.equal(journeyItems(rows, Date.parse("2027-01-01T00:00:00Z"), () => false).length, 0, "older than `from`");
    assert.equal(journeyItems(rows, 0, (key) => key === "event:90").length, 1, "said already");
    assert.equal(journeyText({animal: "x", count: 1}, words), null);
});

test("live-journeys: a journey row's trip lasts the engine's seconds, not the scene's paces; its card says toFood, or travelling", () => {
    const e: E = {id: "a1", act: null};
    const lj = host(e);
    // 50 m on the ground in 100 s (0.5 m/s): the scene's own pace would be 12 s at least and about 31 s at walk 1 x 1.6.
    lj.add(journeysOf([trip()]), T0);
    lj.step(T0 + 50);
    assert.ok(e.act && Math.abs(e.act.x - 15) < 1e-6 && Math.abs(e.act.z - 20) < 1e-6, "half way at half the seconds");
    assert.equal(mealOf(e), "toFood");
    lj.step(T0 + 99);
    assert.ok(e.act && Math.hypot(e.act.x - 30, e.act.z - 40) < 1, "still on its way near the end");
    lj.step(T0 + 101);
    assert.equal(e.act, null, "let go");
    assert.equal(lj.size, 0);
    // Not hungry: the generic card.
    lj.add(journeysOf([trip({reason: "flood"}, {id: 93})]), T0);
    lj.step(T0 + 10);
    assert.equal(mealOf(e), "travelling");
});

test("live-journeys: the seconds have a floor and a cap; a trip long over when read is judged by its own length", () => {
    assert.equal(moveSeconds(0.5), MOVE_MIN);
    assert.equal(MOVE_MIN, 3);
    assert.equal(moveSeconds(5000), MOVE_MAX);
    assert.equal(MOVE_MAX, 1800);
    assert.equal(moveSeconds(600), 600);
    const e: E = {id: "a1", act: null};
    // A 2 s trip is drawn over 3 s.
    let lj = host(e);
    lj.add(journeysOf([trip({seconds: 2})]), T0);
    lj.step(T0 + 2.5);
    assert.ok(e.act, "still drawn at 2.5 s");
    lj.step(T0 + 3.5);
    assert.equal(e.act, null);
    // A 20 min trip read 10 min in is drawn (a mate's trip is never longer than JOURNEY_MAX); one read 21 min in is not.
    lj = host(e);
    lj.add(journeysOf([trip({seconds: 1200})]), T0 + 600);
    assert.equal(lj.size, 1);
    lj.add(journeysOf([trip({seconds: 1200}, {id: 94})]), T0 + 1201);
    assert.equal(lj.size, 1, "long over");
    // A 3 h trip is capped at 30 min.
    lj = host(e);
    lj.add(journeysOf([trip({seconds: 10_800})]), T0 + 1801);
    assert.equal(lj.size, 0);
    lj.add(journeysOf([trip({seconds: 10_800})]), T0 + 1700);
    assert.equal(lj.size, 1);
    // A mate's trip is dropped by JOURNEY_MAX as before.
    lj = host(e);
    lj.add(journeysOf([row()]), M0 + JOURNEY_MAX + 1);
    assert.equal(lj.size, 0);
    lj.add(journeysOf([row()]), M0 + JOURNEY_MAX - 1);
    assert.equal(lj.size, 1);
});

test("live-journeys: a trip that ended in a catch is drawn only to where it was met", () => {
    const e: E = {id: "a1", act: null};
    const lj = host(e);
    lj.add(journeysOf([trip({risk: {hunters: 1, outcome: "caught", at: {x: 12, z: 16, share: 0.4}}})]), T0);
    lj.step(T0 + 39);
    assert.ok(e.act && Math.hypot(e.act.x - 12, e.act.z - 16) < 0.7, "at the meeting");
    lj.step(T0 + 41);
    assert.equal(e.act, null, "let go where it was met; the catch row draws the rest");
    assert.equal(lj.size, 0);
    // A catch read long after it: nothing to draw (its own drawn length, 40 s).
    const late = host({id: "a1", act: null});
    late.add(journeysOf([trip({risk: {hunters: 1, outcome: "caught", at: {x: 12, z: 16, share: 0.4}}})]), T0 + 41);
    assert.equal(late.size, 0);
    // An escaped one is drawn all the way.
    const safe = host(e);
    safe.add(journeysOf([trip({risk: {hunters: 2, outcome: "escaped", at: {x: 12, z: 16, share: 0.4}}})]), T0);
    safe.step(T0 + 60);
    assert.ok(e.act, "past the share, still on its way");
});

test("live-journeys: the camera director's travellers are mate trips only; a mate's trip card and pace are as before", () => {
    const e: E = {id: "a1", act: null};
    const lj = host(e);
    lj.add(journeysOf([trip()]), T0);
    lj.step(T0 + 5);
    assert.deepEqual(lj.travellers(), [], "a hungry animal's move is not a shot");
    const mate = host(e);
    mate.add(journeysOf([row()]), M0);
    mate.step(M0 + 5);
    assert.equal(mealOf(e), "toMate");
    assert.equal(mate.travellers().length, 1);
});

test("words: the journey lines and the card's two in all 45 Ark languages, the same holes, not English, no dash", () => {
    const locales = path.join(__dirname, "..", "data", "locales");
    const read = (language: string) => JSON.parse(readFileSync(language === "en" || language === "id" ? path.join(locales, `${language}.json`) : path.join(locales, "ark", `${language}.json`), "utf8")).ark as {live: Record<string, string>; activity: Record<string, string>};
    const holes = (line: string) => (line.match(/\{\w+\}/g) ?? []).sort();
    const en = read("en");
    assert.equal(en.live.foodJourney, ARK_LIVE_ENGLISH.foodJourney);
    assert.equal(en.live.homeJourney, ARK_LIVE_ENGLISH.homeJourney);
    assert.equal(en.activity.toFood, ARK_ACTIVITY_ENGLISH.toFood);
    assert.equal(en.activity.travelling, ARK_ACTIVITY_ENGLISH.travelling);
    assert.ok((ARK_ACTIVITIES as readonly string[]).includes("toFood") && (ARK_ACTIVITIES as readonly string[]).includes("travelling"));
    for (const language of ARK_LANGUAGES) {
        const ark = read(language);
        for (const [group, key, want] of [["live", "foodJourney", ["{aAnimal}", "{distance}"]], ["live", "homeJourney", ["{aAnimal}", "{distance}"]], ["activity", "toFood", []], ["activity", "travelling", []]] as const) {
            const line = ark[group][key];
            assert.ok(line?.trim(), `${language}.${group}.${key}`);
            assert.deepEqual(holes(line), [...want].sort(), `${language}.${group}.${key}: placeholders`);
            assert.ok(!/[—–]/.test(line), `${language}.${group}.${key}: a dash as punctuation`);
            if (language !== "en") assert.notEqual(line, en[group][key], `${language}.${group}.${key} is still English`);
        }
    }
});
