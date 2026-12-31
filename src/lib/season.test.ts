import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {SEASON_WORDS_EN, seasonWordsOf} from "./season-words";
import {
    around, called, eventSign, eventWord, FINAL_ROOM, finalSpot, finalStand, followedHall, furthestOut, hasNobody, isLast, isOut, isSeasonShowing, nobodyDidIt, onTheCircle, otherIn, readSeason, readSeasonCard,
    readSeasonHall, readSeasonStory, readSeasonTime, readSeasonWords, renewedHall, seasonCardRow, readSeasonHeart, seasonGotLine, seasonRewarded, seasonRules, seasonCircle, seasonDate, seasonLocale, seasonPlace, seasonShortWeekday, seasonStands, seasonTime, seasonWeek, seasonWeekday, toTeach,
    type SeasonAnimal, type SeasonEvent, type SeasonFinal, type SeasonReady, type SeasonStep
} from "./season";

/**
 * "Last one standing": what the server says is read whole or not at all, the closing circle is the same one as in the apps (the numbers
 * are theirs), and every made-up answer that the gallery shows is read with nothing left out.
 */

const STUB = "11111111-1111-4111-8111-111111111111";
/** Monday, 22 February 2027, 12:00 UTC. */
const MONDAY = 1_803_297_600_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WORDS = SEASON_WORDS_EN;

function animal(n: number, more: Partial<SeasonAnimal> = {}): SeasonAnimal {
    return {n, kind: "Red Fox", species: STUB, slug: "red-fox", photo: null, kg: 6, mine: false, captureId: null, name: null, hearts: null, place: null, backAt: null, titles: [], level: null, who: null, ...more};
}

function near(actual: number, expected: number, what: string) {
    assert.ok(Math.abs(actual - expected) < 0.00001, `${what}: ${actual} instead of ${expected}`);
}

test("a time is read however it is written", () => {
    const times: Array<[string, number]> = [
        ["2027-02-22T12:00:00+00:00", 0], ["2027-02-22T19:00:00+07:00", 0], ["2027-02-22T12:00:00.5+00:00", 500], ["2027-02-22T12:00:00.92+00:00", 920],
        ["2027-02-22T12:00:00.123456+00:00", 123.456], ["2027-02-22T12:00:00Z", 0], ["2027-02-22T06:30:00-05:30", 0], ["2027-02-22T19:00:00+07", 0]
    ];
    for (const [text, after] of times) assert.ok(Math.abs((readSeasonTime(text) ?? 0) - MONDAY - after) < 0.1, text);
    for (const none of ["", "Monday", "2027-02-22", "2027-13-22T12:00:00Z", "2027-02-22T12:00:00", null, 5]) assert.equal(readSeasonTime(none), null, String(none));
});

test("while the week runs it is asked again within a minute", () => {
    for (const state of ["starting", "running", "final"] as const) assert.deepEqual([seasonStands({state}), seasonStands({state}, true)], [60_000, 30_000], state);
    for (const state of ["before", "over"] as const) assert.deepEqual([seasonStands({state}), seasonStands({state}, true)], [300_000, 300_000], state);
    assert.equal(seasonStands(null), 3_600_000, "nothing for them: not again and again");
});

test("nothing for them is nothing", () => {
    for (const none of [null, undefined, "", 4, [], {}, {now: "2027-02-22T12:00:00+00:00"}, {now: "2027-02-22T12:00:00+00:00", state: "a new one", entered: 3}, {now: "soon", state: "running"}]) {
        assert.equal(readSeason(none), null, JSON.stringify(none));
    }
    assert.equal(readSeasonStory(null), null);
    assert.equal(readSeasonCard(null), null);
});

test("a week is read whole, and what this build does not know is left out, not the page", () => {
    const fox = {n: 7, kind: "Red Fox", species: STUB, slug: null};
    const season = readSeason({
        now: "2027-02-24T12:00:00.92+00:00", quiet: true, state: "running", season: 4, starts_at: "2027-02-22T12:00:00+00:00", final_at: "2027-02-28T12:00:00+00:00",
        ends_at: "2027-02-28T18:00:00+00:00", entered: 4000, left: 1086, mine_in: 1, mine_all: 2,
        next: {season: 5, starts_at: "2027-03-01T12:00:00+00:00", mine_all: 2, mine: [{capture_id: STUB, kind: "Red Fox", species: STUB, slug: null, level: 3, lesson: 9}]},
        mine: [
            {n: 417, kind: "Domestic Cat", species: STUB, slug: "domestic-cat", kg: 4, mine: true, capture_id: STUB, name: "Biscuit", hearts: 2, titles: ["cat", "one of tomorrow"], level: 7, back_at: "2027-02-24T15:00:00+00:00"},
            {n: 100, kind: "Red Fox", species: STUB, slug: "red-fox", kg: 6, mine: true, hearts: 0, place: 1781}
        ],
        tale: [
            {e: 9, at: "2027-02-24T09:00:00+00:00", what: "away", a: {...fox, n: 417}, b: fox},
            {e: 8, at: "2027-02-24T08:00:00+00:00", what: "learned to fly", a: {...fox, n: 417}},
            {e: 7, at: "2027-02-24T07:00:00+00:00", what: "friends", a: {...fox, n: 417}, b: {n: "somebody"}}
        ],
        moments: [], titles: [{title: "cat", left: 12}, {title: "bird", holder: {...fox, kind: "Snowy Owl"}}, {title: "of tomorrow", left: 3}], hall: "none"
    });
    assert.ok(season);
    assert.ok(season.quiet && isSeasonShowing(season) && season.id === 4 && season.left === 1086 && season.entered === 4000);
    assert.deepEqual(season.mine.map(called), ["Biscuit", "Red Fox"]);
    assert.deepEqual(season.mine.map(isOut), [false, true]);
    assert.deepEqual(season.mine[0].titles, ["cat"], "a title of tomorrow is left out, the animal is not");
    assert.notEqual(season.mine[0].backAt, null);
    assert.deepEqual(season.tale.map((event) => event.id), [9]);
    assert.deepEqual(season.prizes.map((prize) => prize.title), ["cat", "bird"]);
    assert.equal(season.prizes[1].holder?.kind, "Snowy Owl");
    assert.equal(season.next?.mine[0].lesson, 5, "never more dots than there are");
    assert.deepEqual(season.hall, []);
    assert.equal(season.choice, null);
});

test("the one to teach is the least ready one whose next part counts today", () => {
    const ready = (lesson: number, wait: number | null = null): SeasonReady => ({
        captureId: STUB, kind: "Red Fox", species: STUB, slug: null, photo: null, level: 1, name: null, lesson, waitUntil: wait === null ? null : MONDAY + wait
    });
    const waits = ready(2, HOUR), can = ready(3, -60_000), done = ready(5);
    const next = (mine: SeasonReady[]) => ({season: 1, startsAt: MONDAY, mineAll: mine.length, mine});
    assert.equal(toTeach(next([waits, can, done]), MONDAY), can);
    assert.equal(toTeach(next([waits, done]), MONDAY), null, "nothing to do today: no button");
    assert.equal(toTeach(null, MONDAY), null);
});

test("the circle is the same everywhere", () => {
    near(seasonCircle.light(4000, 4000, 148), 148, "light 4000");
    near(seasonCircle.light(1086, 4000, 148), 83.391242, "light 1086");
    near(seasonCircle.light(10, 4000, 148), 10.601207, "light 10");
    near(seasonCircle.light(1, 4000, 148), 3.849066, "light 1");
    assert.equal(seasonCircle.light(0, 4000, 148), 0);
    assert.equal(seasonCircle.light(5, 0, 148), 0);
    near(seasonCircle.nearness(1086, 4000, 148), 1, "nearness 1086");
    near(seasonCircle.nearness(10, 4000, 148), 5.848391, "nearness 10");
    near(seasonCircle.nearness(10, 4000, 226), 5.848391, "nearness 10 on a wide screen");
    near(seasonCircle.nearness(1, 4000, 148), 16.107805, "nearness 1");
    const dots: Array<[number, number, number, number]> = [
        [1, -2.092122, 1.916555, 2.134929], [2, 0.40223, -4.583206, 1.998739], [100, 9.592472, 27.509346, 1.554004], [4000, 97.200904, -111.595586, 1.245091]
    ];
    for (const [place, x, y, radius] of dots) {
        const dot = seasonCircle.dot(place, 4000, 148);
        near(dot.x, x, `dot ${place} x`);
        near(dot.y, y, `dot ${place} y`);
        near(dot.radius, radius, `dot ${place} radius`);
    }
    for (const [n, chance] of [[1, 0.24679], [100, 0.268851], [417, 0.559426], [1810, 0.832639], [4000, 0.15878]]) near(seasonCircle.chance(n), chance, `chance ${n}`);
});

test("theirs are clear of each other and of the crown, however many are left", () => {
    for (const left of [4000, 1086, 90, 10, 1]) {
        for (const count of [1, 2, 3, 5, 8, 40]) {
            const numbers = Array.from({length: count}, (_, index) => index + 1);
            const still = numbers.map((i) => animal(((i * 97) % 4000) + 1, {mine: true, hearts: 3}));
            const out = numbers.map((i) => animal(5000 + i, {mine: true, hearts: 0, place: Math.min(4000, left + i * 211)}));
            const size = count === 1 ? 46 : 34;
            const marks = seasonCircle.marks([...still, ...out], left, 4000, 148, size, 19);
            const where = `${count} of theirs, ${left} left`;
            assert.ok(marks.length >= 1 && marks.length <= 14, where);
            assert.ok(marks.some((mark) => !isOut(mark.animal)), `${where}: one that is still in is always there`);
            marks.forEach((mark, index) => {
                assert.ok(Math.hypot(mark.x, mark.y) <= 148 + size / 2, where);
                assert.ok(Math.hypot(mark.x, mark.y) >= 19, `${where}: the crown stands free`);
                for (const other of marks.slice(index + 1)) assert.ok(Math.hypot(mark.x - other.x, mark.y - other.y) >= size, where);
            });
        }
    }
});

test("where one that is still in stands says nothing about how it will do", () => {
    const at = (more: Partial<SeasonAnimal>) => seasonCircle.marks([animal(417, {mine: true, ...more})], 1086, 4000, 148, 46, 19)[0];
    const {x, y} = at({hearts: 3});
    for (const more of [{hearts: 1}, {hearts: 2, backAt: MONDAY}, {titles: ["cat" as const]}, {level: 90, kg: 4000}]) assert.deepEqual([at(more).x, at(more).y], [x, y]);
});

test("the light closes, and the ones that are out lie outside it", () => {
    const lights = [4000, 2000, 500, 60, 10, 1].map((left) => seasonCircle.light(left, 4000, 148));
    assert.deepEqual(lights, [...lights].sort((a, b) => b - a));
    for (const place of [1200, 1781, 3012, 4000]) {
        const dot = seasonCircle.dot(place, 4000, 148);
        assert.ok(Math.hypot(dot.x, dot.y) > seasonCircle.light(1086, 4000, 148), String(place));
    }
});

test("before the start each of theirs keeps its place on the circle", () => {
    const ready: SeasonReady = {captureId: "0102ff00-0000-4000-8000-000000000000", kind: "Red Fox", species: STUB, slug: null, photo: null, level: 4, name: "Rusty", lesson: 2, waitUntil: null};
    assert.equal(onTheCircle(ready).n, (1 << 16) | (2 << 8) | 255);
    assert.equal(called(onTheCircle(ready)), "Rusty");
    assert.equal(isOut(onTheCircle(ready)), false);
});

test("the week is six days and the final's own bar", () => {
    const week = (hours: number) => seasonWeek({startsAt: MONDAY, finalAt: MONDAY + 6 * DAY, endsAt: MONDAY + 6.25 * DAY}, MONDAY + hours * HOUR, "en", "UTC");
    const days = week(36);
    assert.deepEqual(days.map((day) => day.letter), ["M", "T", "W", "T", "F", "S", ""]);
    assert.deepEqual(days.map((day) => day.gone), [1, 0.5, 0, 0, 0, 0, 0]);
    assert.deepEqual(days.map((day) => day.isNow), [false, true, false, false, false, false, false]);
    assert.deepEqual(days.map((day) => day.isFinal), [false, false, false, false, false, false, true]);
    assert.deepEqual(week(6 * 24 + 3).map((day) => day.gone), [1, 1, 1, 1, 1, 1, 0.5]);
    assert.equal(week(6 * 24 + 3)[6].isNow, true);
    assert.ok(week(-5).every((day) => day.gone === 0 && !day.isNow));
    assert.ok(week(400).every((day) => day.gone === 1 && !day.isNow));
});

test("the number stands large wherever a language puts its word", () => {
    assert.deepEqual(around("{n} left"), {before: "", after: "left"});
    assert.deepEqual(around("残り{n}匹"), {before: "残り", after: "匹"});
    assert.deepEqual(around("Noch {n}"), {before: "Noch", after: ""});
});

test("days, times and places are written in the reader's language", () => {
    assert.equal(seasonPlace(1781, "en-US"), "\u2066#1,781\u2069");
    assert.equal(seasonPlace(1781, "id-ID"), "\u2066#1.781\u2069");
    assert.equal(seasonWeekday(MONDAY, "fr", "UTC"), "Lundi", "it stands alone, so it starts large");
    assert.equal(seasonWeekday(MONDAY, "en", "UTC"), "Monday");
    assert.equal(seasonWeekday(MONDAY, "id-ID", "UTC"), "Senin");
    assert.equal(seasonShortWeekday(MONDAY, "en", "UTC"), "Mon");
    assert.equal(seasonTime(MONDAY + 7 * HOUR, "en-GB", "UTC"), "19:00");
    assert.equal(seasonTime(MONDAY - 12 * HOUR, "en-GB", "UTC"), "00:00");
    assert.equal(seasonTime(MONDAY + 7 * HOUR, "id-ID", "UTC"), "19.00");
    assert.equal(seasonDate(MONDAY, "en-GB", "UTC"), "22 Feb");
    assert.equal(seasonLocale("en", ["de-DE", "en-GB", "en-US"]), "en-GB", "the page's language, as this browser writes it");
    assert.equal(seasonLocale("en", ["de-DE"]), "en-US");
    assert.equal(seasonLocale("id", ["en-US"]), "id-ID");
});

test("nobody did it: a sign and a word stand where the other one would be", () => {
    for (const why of ["hunger", "thirst", "accident"] as const) assert.ok(WORDS[nobodyDidIt(why)!.word]);
    for (const why of ["caught", "fight", null] as const) assert.equal(nobodyDidIt(why), null);
});

test("saved is told from either side, and every event has words and a sign", () => {
    const owl = animal(1), fox = animal(2);
    const event = (what: SeasonEvent["what"], title: SeasonEvent["title"] = null): SeasonEvent => ({id: 1, at: MONDAY, what, why: null, title, place: null, a: owl, b: fox});
    const saved = event("saved");
    assert.equal(WORDS[eventWord(saved, 1)], "Saved by a friend");
    assert.equal(WORDS[eventWord(saved, 2)], "Saved a friend");
    assert.equal(otherIn(saved, 1), fox);
    assert.equal(otherIn(saved, 2), owl);
    const said = (["lost", "heart", "out", "away", "upset", "friends", "young"] as const).map((what) => [WORDS[eventWord(event(what), null)], eventSign(event(what))]);
    assert.deepEqual(said, [["Lost a heart", "broken"], ["Got a heart", "heart"], ["Out", "broken"], ["Got away", "away"], ["What a win", "hunt"], ["New friends", "friends"], ["Had young", "mate"]]);
    assert.deepEqual((["cat", "bird", "water", "kind"] as const).map((title) => WORDS[eventWord(event("title", title), null)]), ["Last cat", "Last bird", "Last swimmer", "Last of its kind"]);
});

test("a photo: of theirs the file, of everybody else's an address that says nothing, and else its drawing", () => {
    const photo = (more: Record<string, unknown>) => readSeasonStory({n: 7, kind: "Red Fox", species: STUB, slug: "red-fox", season: 4, entered: 10, starts_at: "2027-02-22T12:00:00Z", ...more})?.animal.photo;
    const key = "22222222-2222-4222-8222-222222222222", folder = `u/${STUB}/derived/${key}`;
    const own = {bucket: "captures", large: `${folder}/card_640.jpg`, small: `${folder}/thumb_320.jpg`};
    assert.deepEqual(photo({photo: key}), {small: `/api/season/photo/${key}/small`, large: `/api/season/photo/${key}/large`});
    const theirs = photo({mine: true, capture_id: STUB, own_photo: own}), file = new URL(theirs?.small ?? "", "https://example.test");
    assert.equal(file.pathname, `/api/capture-images/${STUB}`);
    assert.deepEqual([...file.searchParams], [["bucket", "captures"], ["path", own.small]]);
    assert.ok(theirs?.large.endsWith("card_640.jpg"));
    for (const none of [{}, {photo: null}, {photo: "../captures/x.jpg"}, {own_photo: own}, {capture_id: STUB, own_photo: {bucket: "captures"}}]) assert.equal(photo(none), null, JSON.stringify(none));
    const next = readSeason({now: "2027-02-20T12:00:00Z", state: "before", entered: 9, next: {season: 1, starts_at: "2027-02-22T12:00:00Z", mine: [{capture_id: STUB, kind: "Red Fox", species: STUB, own_photo: own}]}})?.next;
    assert.deepEqual(next?.mine[0].photo, theirs, "the ones of the next season, too");
    assert.deepEqual(onTheCircle(next!.mine[0]).photo, theirs, "and on the circle");
});

test("the final stands where the clock is, and from the start it is the same final step by step", () => {
    const steps: SeasonStep[] = [
        ...Array.from({length: 8}, (_, index): SeasonStep => ({at: MONDAY + (index + 3) * 600_000, what: "out", a: index + 3, b: 1, place: 10 - index})),
        {at: MONDAY + 7_200_000, what: "two", a: 1, b: 2, place: null},
        {at: MONDAY + 9_000_000, what: "crown", a: 2, b: null, place: null}
    ];
    const final: SeasonFinal = {ten: Array.from({length: 10}, (_, index) => animal(index + 1)), steps, friends: false};
    assert.equal(finalStand(final, MONDAY).left, 10);
    const half = finalStand(final, MONDAY + 3_000_000);
    assert.equal(half.left, 7);
    assert.deepEqual(Array.from(half.places), [[3, 10], [4, 9], [5, 8]]);
    assert.equal(half.step, null);
    const end = finalStand(final, MONDAY + 9_001_000);
    assert.equal(end.left, 1);
    assert.equal(end.places.get(2), 1);
    assert.equal(end.places.get(1), 2);
    assert.deepEqual(Array.from({length: steps.length + 1}, (_, shown) => finalStand(final, MONDAY + 90 * DAY, shown).left), [10, 9, 8, 7, 6, 5, 4, 3, 2, 2, 1]);
    assert.equal(finalStand(final, MONDAY, 1).step, steps[0]);
    assert.equal(finalStand(final, MONDAY, 0).step, null);
});

test("ten of the greatest size around the water: nobody stands on a number, and nobody leaves the page", () => {
    for (const width of [320, 360, 402, 460]) {
        const wide = FINAL_ROOM.widest, tall = wide * 0.86, high = tall + 4 + FINAL_ROOM.under;
        const spots = Array.from({length: 10}, (_, index) => finalSpot(index, 10, width));
        const animals = spots.map(({x, y}) => ({left: x - wide / 2, right: x + wide / 2, top: y - high / 2, bottom: y - high / 2 + tall}));
        const numbers = spots.map(({x}, index) => ({left: x - 22, right: x + 22, top: animals[index].bottom + 4, bottom: animals[index].bottom + 26}));
        numbers.forEach((number, one) => animals.forEach((animal, other) => {
            const touches = number.left < animal.right && number.right > animal.left && number.top < animal.bottom && number.bottom > animal.top;
            assert.ok(one === other || !touches, `${width}: ${other} stands on the number of ${one}`);
        }));
        assert.ok(animals.every(({left, right}) => left >= -width / 2 && right <= width / 2), `${width}: across`);
        assert.ok(spots.every(({y}) => Math.abs(y) + high / 2 + 9 <= FINAL_ROOM.height / 2), `${width}: above and below`);
        // The first stands above, right of the middle; the others follow clockwise.
        assert.ok(spots[0].x > 0 && spots[0].y < 0 && spots[2].y === 0 && spots[5].x < 0 && spots[5].y > 0 && spots[9].y < 0);
    }
    assert.ok(Math.abs(finalSpot(2, 10, 402).x - 402 * 0.375) < 1e-9 && Math.abs(finalSpot(1, 10, 402).x - 402 * 0.375 * 0.86) < 1e-9);
});

test("fewer than ten stand evenly around the water", () => {
    const spots = Array.from({length: 4}, (_, index) => finalSpot(index, 4, 402));
    assert.ok(Math.abs(spots[0].x + spots[3].x) < 0.01 && Math.abs(spots[0].y + spots[1].y) < 0.01);
    assert.ok(Math.abs(finalSpot(0, 1, 402).x) < 0.01);
});

test("the end of theirs is told by the one that came furthest, and only once all of them are out", () => {
    const sample = (name: string) => readSeason(read(name));
    assert.equal(furthestOut(sample("running")), null, "one of them is still in");
    assert.equal(furthestOut(sample("before")), null);
    assert.equal(furthestOut(sample("running-none")), null);
    const out = sample("out");
    const best = furthestOut(out);
    assert.ok(best && out);
    assert.equal(best.place, Math.min(...out.mine.map((one) => one.place ?? Infinity)));
});

test("a card's row follows the week", () => {
    const card = (more: Record<string, unknown>) => seasonCardRow(readSeasonCard(more), WORDS, "en-US", "UTC");
    const next = {season: 2, starts_at: "2027-02-22T12:00:00+00:00", level: 7, lesson: 2};
    assert.deepEqual(card({next}), {title: "Next season", detail: "Monday", hearts: null, lesson: 2, isOut: false});
    assert.deepEqual(card({state: "in", season: 1, n: 4, left: 1086, entered: 4000, hearts: 2, next}), {title: "1,086 left", detail: null, hearts: 2, lesson: null, isOut: false});
    assert.deepEqual(card({state: "out", season: 1, n: 4, left: 1086, entered: 4000, hearts: 0, place: 1781, next}), {
        title: "\u2066#1,781\u2069 of 4,000", detail: "Next season · Monday", hearts: null, lesson: 2, isOut: true
    });
    assert.equal(card({state: "crown", season: 1, n: 4})?.title, "Last one standing");
    assert.equal(card({}), null, "nothing to say: no row");
    assert.equal(card({state: "one of tomorrow"}), null);
});

// The made-up answers -----------------------------------------------------------------------------------------------------------------

const SAMPLES = path.join(__dirname, "..", "app", "[locale]", "(composited)", "dev", "season", "samples");
const read = (name: string) => JSON.parse(readFileSync(path.join(SAMPLES, `${name}.json`), "utf8")) as Record<string, any>;
const names = readdirSync(SAMPLES).map((file) => file.replace(/\.json$/, ""));

test("every made-up page is read with nothing left out", () => {
    const pages = names.filter((name) => !/^(story|card|hall)/.test(name));
    assert.equal(pages.length, 14);
    for (const name of pages) {
        const raw = read(name), season = readSeason(raw);
        assert.ok(season, name);
        const count = (key: string) => (raw[key] as unknown[] | undefined)?.length ?? 0;
        assert.deepEqual(
            [season.mine.length, season.tale.length, season.moments.length, season.prizes.length, season.hall.length],
            [count("mine"), count("tale"), count("moments"), count("titles"), count("hall")], name
        );
        assert.ok(season.next, name);
        assert.equal(season.next.mine.length, raw.next.mine?.length ?? 0, name);
        assert.equal(season.final === null, raw.final === undefined, name);
        if (raw.final) assert.deepEqual([season.final?.ten.length, season.final?.steps.length], [10, raw.final.steps.length], name);
        assert.equal(season.winner === null, raw.winner === undefined, name);
        assert.equal(season.choice === null, raw.choice === undefined, name);
        if (season.state === "over") assert.ok(season.winner && isLast(season.winner.animal), name);
        assert.equal(season.mineIn, season.mine.length >= season.mineAll ? season.mine.filter((one) => !isOut(one)).length : season.mineIn, name);
    }
    assert.equal(hasNobody(readSeason(read("before-nobody"))!), true);
    assert.equal(hasNobody(readSeason(read("before"))!), false);
});

test("every made-up story is read", () => {
    const stories = names.filter((name) => name.startsWith("story-"));
    assert.equal(stories.length, 4);
    for (const name of stories) {
        const raw = read(name), story = readSeasonStory(raw);
        assert.ok(story, name);
        assert.deepEqual([story.hurts.length, story.fed.length, story.tale.length], [raw.hurts.length, raw.fed.length, raw.tale.length], name);
        assert.equal(story.animal.mine, name !== "story-other", name);
        // Whose it is stands there only where the server names somebody, and never on their own.
        assert.equal(story.animal.who?.username ?? null, name === "story-other" ? "wild_ann" : null, name);
        assert.deepEqual(story.fed.map(({who}) => who?.username ?? null), raw.fed.map((one: any) => one.who?.username ?? null), name);
        assert.notEqual(story.nextAt, null, name);
    }
});

test("what cannot be read of a person costs the name, never the story", () => {
    for (const who of [undefined, null, "somebody", {username: "no id"}]) assert.equal(readSeasonStory({...read("story-other"), who})?.animal.who, null);
});

test("every made-up card is read and has something to say", () => {
    const cards: Record<string, string | null> = {"card-next": null, "card-in": "in", "card-out": "out", "card-crown": "crown"};
    assert.deepEqual(names.filter((name) => name.startsWith("card-")).sort(), Object.keys(cards).sort());
    for (const [name, standing] of Object.entries(cards)) {
        const card = readSeasonCard(read(name));
        assert.equal(card?.standing, standing, name);
        assert.equal(card?.next?.lesson, 2, name);
        assert.ok(seasonCardRow(card, WORDS, "en-US"), name);
    }
});

test("every made-up hall is read, and a person stands there only where the server names one", () => {
    const halls = names.filter((name) => name.startsWith("hall"));
    assert.deepEqual(halls.sort(), ["hall", "hall-none", "hall-one"]);
    for (const name of halls) {
        const raw = read(name), hall = readSeasonHall(raw);
        assert.ok(hall, name);
        assert.deepEqual(hall.winners.map(({season, who}) => [season, who !== null]), raw.winners.map((one: any) => [one.season, one.who !== undefined]), name);
        assert.deepEqual(hall.winners.filter(({animal}) => animal.mine).map(({animal}) => called(animal)), name === "hall" ? ["Biscuit"] : [], name);
    }
    const [first] = read("hall").winners;
    const odd = readSeasonHall({winners: [{...first, who: {id: first.who.id, username: "@wild_ann"}}, {...first, season: 6, who: {username: "no id"}}, {season: 5, animal: "of another time"}], more: true});
    assert.deepEqual(odd?.winners.map(({season, who}) => [season, who?.username ?? null]), [[7, "wild_ann"], [6, null]], "what this build cannot read is left out, the hall is not");
    assert.equal(odd?.more, true);
    for (const nothing of [null, undefined, {}, [], "no"]) assert.equal(readSeasonHall(nothing), null);
});

test("the older winners stay until somebody new stands in front of them", () => {
    const all = readSeasonHall(read("hall"))!.winners, hall = (from: number, to: number, more = false) => ({winners: all.slice(from, to), more});
    const whole = followedHall(hall(1, 3, true), hall(2, 5));
    assert.deepEqual(whole, hall(1, 5));
    assert.equal(renewedHall(whole, hall(1, 3, true)), whole);
    assert.deepEqual(renewedHall(whole, hall(0, 2, true)), hall(0, 2, true));
    assert.deepEqual(renewedHall(whole, hall(1, 3)), hall(1, 3), "a whole answer counts as it is");
    assert.deepEqual(renewedHall(null, hall(0, 2)), hall(0, 2));
});

test("a language's missing words are the English ones, and the rules name hearts for Credits and prizes only where the server does", () => {
    assert.equal(seasonWordsOf({title: "Hewan terakhir", left: "  "}).title, "Hewan terakhir");
    assert.equal(seasonWordsOf({title: "Hewan terakhir", left: "  "}).left, WORDS.left);
    assert.deepEqual(seasonWordsOf(null), WORDS);
    const plain = seasonRules(WORDS, {}, "en");
    assert.equal(plain.length, 8);
    assert.doesNotMatch(plain.join(" "), /Credits|\{/);
    const all = seasonRules(WORDS, {gives: {credits: [30, 20, 10], xp: [100, 75, 50], day: 5}, sale: {price: 5, most: 5, crownOnly: true}}, "en").join(" ");
    for (const said of [/From the age of 18/, /not for Credits/, /30, 20 and 10 Credits/, /100, 75 and 50 XP/]) assert.match(all, said);
    assert.doesNotMatch(all, /\{/);
    assert.equal(readSeasonWords(seasonWordsOf(null))?.title, WORDS.title);
    assert.equal(readSeasonWords(undefined), null);
});

test("nothing that runs in the browser carries the words: they come with an answer or not at all", () => {
    const folder = path.join(__dirname, "..", "components", "season");
    for (const file of [...readdirSync(folder).map((name) => path.join(folder, name)), path.join(__dirname, "season.ts")]) {
        for (const [line] of readFileSync(file, "utf8").matchAll(/^import .*season-words";$/gm)) assert.match(line, /^import type /, file);
    }
});

// Hearts and prizes -------------------------------------------------------------------------------------------------------------------

test("the offer of a heart and the prizes are read only as the server says them", () => {
    const story = readSeasonStory({...read("story-in"), heart: {price: 5, most: 5, left: 4}, got: {xp: 15}});
    assert.deepEqual(story?.heart, {price: 5, most: 5, reason: null});
    assert.deepEqual(story?.got, {credits: 0, xp: 15});
    assert.equal(readSeasonStory({...read("story-in"), heart: undefined})?.heart, undefined, "no offer: nothing is said about buying");
    assert.equal(readSeasonStory({...read("story-in"), heart: {price: 5, most: 5, reason: "final"}})?.heart?.reason, "final");
    assert.deepEqual(readSeasonHeart({ok: false, reason: "credits", price: 5, credits: 2}), {ok: false, reason: "credits", price: 5, credits: 2});
    assert.equal(readSeasonHeart(null), null);
    const season = readSeason({...read("running"), prizes: {credits: [30, 20, 10], xp: [100, 75, 50], day: 5}, sale: {price: 5, most: 5, crown_only: true}});
    assert.deepEqual(season?.gives?.credits, [30, 20, 10]);
    assert.equal(season?.sale?.crownOnly, true);
    assert.equal(seasonGotLine(WORDS, {credits: 30, xp: 135}, "en"), "30 Credits · +135 XP");
    const ten = [4, 1, 3, 2, 5].map((place) => animal(place, {place, xp: 10, ...(place <= 3 ? {credits: 40 - place * 10} : {})}));
    assert.deepEqual(seasonRewarded(ten).map((one) => one.place), [1, 2, 3]);
    assert.deepEqual(seasonRewarded([animal(1, {place: 1})]), [], "a week that gave nothing");
});
