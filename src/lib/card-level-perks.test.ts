import assert from "node:assert/strict";
import test from "node:test";
import {
    CARD_FRAMES,
    CARD_LEVEL_PERKS,
    cardLevelPerkValues,
    cardLevelUp,
    decodeCardLevelPerks,
    nextCardFrame,
    nextPerkStep,
    noteSeenLevel,
    perkIsArk,
    perkText
} from "@/lib/card-level-perks";

test("the perk table gives what the apps' table gives", () => {
    assert.deepEqual(cardLevelPerkValues(1), {alonePct: 0, practiceTrials: 0, reachPct: 0, filmsPerDay: 3, photosPerDay: 10});
    assert.deepEqual(cardLevelPerkValues(20), {alonePct: 28, practiceTrials: 2, reachPct: 10, filmsPerDay: 4, photosPerDay: 14});
    assert.deepEqual(cardLevelPerkValues(100), {alonePct: 81, practiceTrials: 10, reachPct: 50, filmsPerDay: 8, photosPerDay: 30});
    assert.deepEqual(cardLevelPerkValues(500), cardLevelPerkValues(100), "capped at the top level");
});

test("the next step is the first level where the perk grows", () => {
    assert.deepEqual(nextPerkStep("practice_trials", 1), {level: 10, value: 1});
    assert.deepEqual(nextPerkStep("reach_pct", 12), {level: 20, value: 10});
    assert.deepEqual(nextPerkStep("films_per_day", 25), {level: 40, value: 5});
    assert.equal(nextPerkStep("photos_per_day", 100), null);
});

test("looks after itself: from its level alone, the next full ten next", () => {
    assert.deepEqual([1, 10, 20, 30, 50, 75, 100].map((level) => cardLevelPerkValues(level).alonePct), [0, 15, 28, 39, 57, 71, 81]);
    assert.deepEqual([1, 9, 10, 25, 99, 100].map((level) => nextPerkStep("alone_pct", level)), [{level: 10, value: 15}, {level: 10, value: 15}, {level: 20, value: 28}, {level: 30, value: 39}, {level: 100, value: 81}, null]);
    // Whatever the server's read says of it.
    const read = decodeCardLevelPerks({level: 30, perks: {alone_pct: 99, practice_trials: 3, reach_pct: 15, films_per_day: 4, photos_per_day: 16}, next: {}, switches: {ark: true}});
    assert.equal(read?.perks.alonePct, 39);
    assert.equal(CARD_LEVEL_PERKS[0], "alone_pct", "the first row");
    assert.equal(perkIsArk("alone_pct"), true);
    assert.equal(perkText("alone_pct", 39), "39%");
    // The moment says it when a full ten was crossed, not with every level.
    const said = (from: number, to: number) => cardLevelUp("abc", from, to).grown.filter((item) => item.perk === "alone_pct").map((item) => item.value);
    assert.deepEqual([said(20, 21), said(28, 29), said(29, 30), said(8, 23)], [[], [], [39], [32]]);
});

test("perk text", () => {
    assert.equal(perkText("practice_trials", 2), "+2");
    assert.equal(perkText("reach_pct", 15), "+15%");
    assert.equal(perkText("films_per_day", 4), "4");
});

test("the server's read decodes; a bad read does not", () => {
    const read = decodeCardLevelPerks({
        own: true, level: 21, aboard: true,
        perks: {practice_trials: 1, reach_pct: 10, films_per_day: 4, photos_per_day: 14},
        next: {practice_trials: {level: 40, value: 2}, bogus: {level: 1, value: 1}},
        switches: {ark: true, media: false},
        media_today: {films_left: 2, photos_left: 9}
    });
    assert.ok(read);
    assert.equal(read.level, 21);
    assert.deepEqual(read.next, {practice_trials: {level: 40, value: 2}});
    assert.equal(read.arkOn, true);
    assert.equal(read.mediaOn, false);
    assert.equal(read.filmsLeft, 2);
    assert.equal(decodeCardLevelPerks({level: 3}), null);
    assert.equal(decodeCardLevelPerks(null), null);
});

test("frames: ten, in unlock order, and the next one is the nearest locked", () => {
    assert.equal(CARD_FRAMES.length, 10);
    assert.deepEqual(CARD_FRAMES.map((frame) => frame.unlockLevel), [1, 5, 10, 20, 30, 40, 50, 65, 80, 100]);
    assert.equal(nextCardFrame(1)?.id, "bronze");
    assert.equal(nextCardFrame(20)?.id, "forestHolo");
    assert.equal(nextCardFrame(100), null);
});

test("the level-up lists the new frames and the perks that grew", () => {
    const up = cardLevelUp("abc", 19, 20);
    assert.deepEqual(up.newFrames.map((frame) => frame.id), ["gold"]);
    assert.deepEqual(up.grown.map((item) => item.perk).sort(), ["alone_pct", "films_per_day", "practice_trials", "reach_pct", "photos_per_day"].sort());
    assert.deepEqual(cardLevelUp("abc", 20, 21).grown, []);
});

test("a level seen before: the moment shows once when it rose; the first sight only remembers", () => {
    const store = new Map<string, string>();
    const storage = {getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value)};
    assert.equal(noteSeenLevel(storage, "ABC", 5), null, "first sight");
    assert.equal(noteSeenLevel(storage, "abc", 5), null, "same level");
    const up = noteSeenLevel(storage, "abc", 6);
    assert.equal(up?.from, 5);
    assert.equal(up?.to, 6);
    assert.equal(noteSeenLevel(storage, "abc", 6), null, "shown once");
});
