/**
 * DAILY-STORY-SAFE (owner 2026-12-22): the daily film clip's variety rules, homage title, the film's own words kept out, and the
 * short cut planned from the same render (`scripts/ark-story-director/auto/gate-rules.mjs`).
 */
import assert from "node:assert/strict";
import {test} from "node:test";
import {canonProblems, ENDINGS, GENRES, homageTitleProblems, LONG_CUT, SHORT_CUT, shortCutPlan, VARIETY_GAPS, varietyAvoid, varietyProblems} from "../../scripts/ark-story-director/auto/gate-rules.mjs";
import {ENDING_BEATS, FILM_BEATS, WRITER_SYSTEM} from "../../scripts/ark-story-director/auto/prompts.mjs";

const history = [
    {film: "Home Alone", genre: "comedy", zone: "woodland", ending: "triumph", leadGroup: "mammal", leadSpecies: "eastern-chipmunk"},
    {film: "Jaws", genre: "thriller", zone: "wetland", ending: "triumph", leadGroup: "bird", leadSpecies: "grey-heron"},
];

test("the cuts: TikTok's full film from 61 s, Shorts and Reels 30-45 s", () => {
    assert.deepEqual(LONG_CUT, {min: 61, max: 75});
    assert.deepEqual(SHORT_CUT, {min: 30, max: 45});
});

test("variety: a repeat of a recent genre, biome, ending, lead group or lead species is refused", () => {
    assert.deepEqual(varietyProblems({genre: "heist", zone: "river_lake", ending: "twist", leadGroup: "reptile", leadSpecies: "mugger-crocodile"}, history), []);
    const p = varietyProblems({genre: "comedy", zone: "wetland", ending: "triumph", leadGroup: "bird", leadSpecies: "eastern-chipmunk"}, history);
    for (const word of ["genre", "biome", "ending type", "lead animal group", "lead species"]) assert.ok(p.some((x) => x.startsWith(word)), word);
    // (the lead group only against the last clip: a mammal lead after a bird lead is fine)
    assert.deepEqual(varietyProblems({leadGroup: "mammal"}, history), []);
    // (an ending used three clips ago is allowed again)
    assert.deepEqual(varietyProblems({ending: "twist"}, [{ending: "twist"}, {ending: "comic"}, {ending: "open"}]), []);
    assert.equal(varietyProblems({ending: "comic"}, [{ending: "twist"}, {ending: "comic"}, {ending: "open"}]).length, 1);
});

test("variety: what to avoid today, and every gap leaves a choice", () => {
    const avoid = varietyAvoid(history);
    assert.deepEqual(avoid.genre, ["comedy", "thriller"]);
    assert.deepEqual(avoid.ending, ["triumph"]);
    assert.ok(VARIETY_GAPS.genre < GENRES.length && VARIETY_GAPS.ending < ENDINGS.length);
    // (three clips in a row never end the same way twice)
    assert.ok(VARIETY_GAPS.ending >= 2);
});

test("every ending type has its closing beat, and the beats exist", () => {
    const closing = ENDING_BEATS as Record<string, string[]>;
    for (const e of ENDINGS) {
        assert.ok(closing[e]?.length, e);
        for (const b of closing[e]) assert.ok(FILM_BEATS.includes(b), b);
    }
    for (const g of GENRES) assert.ok(WRITER_SYSTEM.includes(g), g);
    assert.ok(WRITER_SYSTEM.includes("But It's"));
});

test("homage title: '<Film>: But It's <animals>' only", () => {
    assert.deepEqual(homageTitleProblems("Finding Nemo: But It's Otters", "Finding Nemo"), []);
    assert.deepEqual(homageTitleProblems("Jaws: But It's a Heron and an Alligator", "Jaws"), []);
    assert.deepEqual(homageTitleProblems("Ocean's Eleven: But It's Squirrels", "Ocean’s Eleven"), []);
    assert.deepEqual(homageTitleProblems("Lion King: But It's Meerkats", "The Lion King"), []);
    assert.ok(homageTitleProblems("Jaws (in the marsh)", "Jaws").length);
    assert.ok(homageTitleProblems("Jaws", "Jaws").length);
    assert.ok(homageTitleProblems("Home Alone: But It's a Chipmunk", "Jaws").length);
    assert.ok(homageTitleProblems("Up: But It's " + "a very long list of many different animals".repeat(3), "Up").length);
});

test("the film's character names and famous lines are kept out", () => {
    const canon = {characterNames: ["Martin Brody", "Quint", "Matt Hooper"], famousLines: ["You're gonna need a bigger boat.", "Smile, you son of a"]};
    assert.deepEqual(canonProblems(["The log keeps moving.", "Nobody listens to a heron."], canon), []);
    assert.ok(canonProblems(["Hey Quint, look!"], canon).some((p) => p.includes("Quint")));
    assert.ok(canonProblems(["We're gonna need a bigger boat"], canon).some((p) => p.includes("famous line")));
    // (a cast species that shares a character's name is allowed: a marlin in a film with a Marlin)
    assert.deepEqual(canonProblems(["The marlin swims off."], {characterNames: ["Marlin", "Dory"], famousLines: ["Just keep swimming", "Fish are friends, not food"]}, ["Blue Marlin", "blue-marlin"]), []);
    assert.ok(canonProblems(["hi"], {characterNames: [], famousLines: []}).length >= 2);
});

test("short cut: the writer's beats, then nearest-to-the-middle drops; always the opening, turn, resolution and close", () => {
    // (a 67 s full film: 10 beats of ~6.3 s and a 4 s end card)
    const beats = Array.from({length: 10}, (_, i) => ({i, start: i * 6.3, seconds: 6.3}));
    const must = [0, 6, 8, 9];
    const writer = beats.map((b) => [0, 2, 6, 8, 9].includes(b.i));
    const a = shortCutPlan(beats, writer, must, 4);
    assert.equal(a.ok, true);
    assert.deepEqual(a.keep, [0, 2, 6, 8, 9]);
    assert.ok(a.seconds >= SHORT_CUT.min && a.seconds <= SHORT_CUT.max);
    assert.deepEqual(a.ranges[0], [0, 6.3]);
    // (the writer kept too much: beats dropped, never a must-keep one)
    const b = shortCutPlan(beats, beats.map(() => true), must, 4);
    assert.equal(b.ok, true);
    for (const m of must) assert.ok(b.keep.includes(m));
    // (too little: beats put back)
    const c = shortCutPlan(beats, beats.map(() => false), [0, 9], 4);
    assert.equal(c.ok, true);
    assert.ok(c.keep.length >= 5);
    // (adjacent kept beats are one range)
    assert.deepEqual(shortCutPlan(beats, writer, must, 4).ranges.at(-1), [8 * 6.3, +(10 * 6.3).toFixed(3)]);
});
