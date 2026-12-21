import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkFocusLiveRhythm, arkAwakeShareText} from "@/components/ark/ark-focus-live-rhythm";
import {FocusBroodSection, FocusGainsRow, FocusRarityNote} from "@/components/ark/ark-focus-extras";
import {decodeArkAroundMe} from "@/lib/ark-around-me";
import {MATCH_WORDS_EN} from "@/lib/match-words";

// FOCUS-GAPS on the web: its last 24 hours over its kind's waveform, the rarity note, its brood and what its card earned, drawn from English words.

// The components are written for Next's automatic JSX runtime; the test runner's transform wants React in scope.
(globalThis as {React?: typeof React}).React = React;

const words = MATCH_WORDS_EN;
const half = Array.from({length: 48}, (_, i) => (i >= 12 && i < 36 ? 0.3 : 0));
const read = decodeArkAroundMe({
    ok: true, ark_day: 420,
    rhythm: {
        from: "2026-12-18T05:00:00.000Z", to: "2026-12-19T05:00:00.000Z", points: half.map((v, i) => (i === 20 ? 1 : v)), asleep: half.map((v) => (v > 0 ? 0 : 1)),
        marks: [{i: 20, what: "ate", at: "2026-12-18T15:00:00.000Z"}, {i: 30, what: "got_away", at: "2026-12-18T20:00:00.000Z"}], awake_share: 0.5
    },
    broods: [{stage: "egg", outcome: null, start: 9, count: 7, stage_count: 9, laid_ark_day: 413, losses: [{cause: "taken", count: 2, stage: "egg", hunter: {name: "Red Fox"}}]}]
})!;

test("its last 24 hours: its line, its sleep, its moments as dots and as words, and how much of the day it was awake", () => {
    const html = renderToStaticMarkup(createElement(ArkFocusLiveRhythm, {rhythm: read.rhythm!, speciesProfileId: null, words, locale: "en"}));
    assert.match(html, /data-testid="ark-focus-live-line"/);
    assert.equal((html.match(/data-testid="ark-focus-live-mark"/g) ?? []).length, 2);
    assert.match(html, /aria-label="Its last 24 hours\. Awake 50% of the day\. Ate\. Got away from a hunter"/);
    assert.match(html, />24 h ago</);
    assert.match(html, />Now</);
    assert.match(html, />Ate</);
    assert.match(html, />Got away from a hunter</);
    // (No waveform read yet: only its own line is named in the legend.)
    assert.doesNotMatch(html, /System Dynamics/);
    assert.equal(arkAwakeShareText(0.62, words, "en"), "Awake 62% of the day");
});

test("asleep the whole day says so, with no awake share", () => {
    const flat = {...read.rhythm!, points: read.rhythm!.points.map(() => 0), marks: [], awakeShare: 0};
    const html = renderToStaticMarkup(createElement(ArkFocusLiveRhythm, {rhythm: flat, speciesProfileId: null, words, locale: "en"}));
    assert.match(html, /Asleep the whole day/);
    assert.doesNotMatch(html, /of the day</);
});

test("the last of its kind and a lone founder say so, and say what it means; anything else says nothing", () => {
    const last = renderToStaticMarkup(createElement(FocusRarityNote, {lastOfKind: true, lone: false, words}));
    assert.match(last, /The last of its kind aboard/);
    assert.match(last, /Its kind ends with it unless another one is caught\./);
    const lone = renderToStaticMarkup(createElement(FocusRarityNote, {lastOfKind: false, lone: true, words}));
    assert.match(lone, /Lone founder/);
    assert.match(lone, /The only one of its kind that came aboard: no mate yet\./);
    assert.equal(renderToStaticMarkup(createElement(FocusRarityNote, {lastOfKind: false, lone: false, words})), "");
});

test("its brood, from the any-animal read, in iOS's words: what is there now ('Eggs: 7', not a nest) and who took them ('Taken by Red Fox: 2')", () => {
    const html = renderToStaticMarkup(createElement(FocusBroodSection, {broods: read.broods, arkDay: read.arkDay, locale: "en", words}));
    assert.match(html, /Its brood/);
    // IOS-PANEL: a live brood says its stage with what is there now ("Eggs: 7": not a nest, so iOS's count words, PARITY-GAPS), then what became of the others.
    assert.match(html, /Eggs: 7/);
    assert.doesNotMatch(html, /7 eggs/);
    assert.match(html, /Taken by Red Fox: 2/);
    // A clutch whose laying day is still ahead is "Carrying eggs", with the time to the laying (3 Ark days at 14/365 of a real day each is about 3 hours).
    const expecting = renderToStaticMarkup(createElement(FocusBroodSection, {broods: read.broods, arkDay: 410, locale: "en", words}));
    assert.match(expecting, /Carrying eggs \u00b7 laying in about 3 hours/);
    assert.doesNotMatch(expecting, /Expecting eggs/);
    assert.equal(renderToStaticMarkup(createElement(FocusBroodSection, {broods: [], arkDay: 1, locale: "en", words})), "");
});

test("what its card earned on the Ark: the total, and which stats", () => {
    const life = {stat_gains: {total: 2, dominance: 0, speed: 1, size: 1, intelligence: 0, lines: []}} as never;
    const html = renderToStaticMarkup(createElement(FocusGainsRow, {life, bundle: null, locale: "en"}));
    assert.match(html, /\+2 from the Ark/);
    assert.match(html, /Earned by its animal on the Ark: \+1 Speed · \+1 Size/);
    assert.equal(renderToStaticMarkup(createElement(FocusGainsRow, {life: {stat_gains: null} as never, bundle: null, locale: "en"})), "");
});
