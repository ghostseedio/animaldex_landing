import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkAroundRadar, arkAroundDotLine, arkAroundDotSpoken, arkAroundLegendWord} from "@/components/ark/ark-around-radar";
import {ArkDayTrack, arkDayEventWord} from "@/components/ark/ark-day-track";
import {ArkLifetimeBar} from "@/components/ark/ark-lifetime-bar";
import {decodeArkAroundMe, type ArkAround, type ArkAroundDot, type ArkDayPlan, type ArkLifetime} from "@/lib/ark-around-me";
import {MATCH_WORDS_EN} from "@/lib/match-words";

// AROUND-ME on the web: the radar, "My day" and the life bar drawn from English words (the shell hands the reader's language the same way).

// The components are written for Next's automatic JSX runtime; the test runner's transform wants React in scope.
(globalThis as {React?: typeof React}).React = React;

const words = MATCH_WORDS_EN;

function dot(id: string, over: Partial<ArkAroundDot> = {}): ArkAroundDot {
    return {id, speciesProfileId: null, kindName: "Red Fox", name: null, captureId: null, isOwn: false, relation: "prey", tie: null, bond: false, helpedCount: 0, distanceM: 19, bearingDeg: 90, withinReach: true, isFar: false, count: 1, ...over};
}

const around: ArkAround = {
    viewM: 120,
    reachM: 60,
    discM: 8,
    dots: [
        dot("a1", {kindName: "Bank Vole", relation: "prey", distanceM: 19, bearingDeg: 45}),
        dot("a2", {kindName: "Golden Eagle", relation: "predator", tie: "feared", distanceM: 80, bearingDeg: 200, withinReach: false, count: 2}),
        dot("a3", {kindName: "Red Fox", name: "Rusty", captureId: "0b1c2d3e-0000-4000-8000-000000000002", isOwn: true, relation: "family", tie: "friend", distanceM: 30, bearingDeg: 300})
    ]
};

test("the radar draws a keyboard button for each dot, its rings in metres, north, the legend and the 'as of' time", () => {
    const html = renderToStaticMarkup(createElement(ArkAroundRadar, {around, words, locale: "en", asOf: Date.parse("2026-12-19T05:00:00Z"), centreName: "Rusty"}));
    assert.equal((html.match(/data-testid="ark-around-dot"/g) ?? []).length, 3);
    assert.equal((html.match(/role="button"/g) ?? []).length, 3, "dots are buttons, the legend's are real <button>s");
    assert.match(html, /aria-label="Bank Vole, Its food, 19 m, north-east, Within reach"/);
    assert.match(html, /aria-label="Golden Eagle, Hunts its kind, It fears this one, ×2, 80 m, south, Too far for an order"/);
    assert.match(html, /aria-label="Rusty the Red Fox, Family, Friend, 30 m, north-west, Within reach"/);
    assert.match(html, />N</, "north");
    assert.match(html, /60 m|120 m/, "the rings say their metres");
    assert.match(html, /Order reach: 60 m/, "the order-reach ring is named");
    // The legend: dangers first, each with its count; colour is never the only signal.
    assert.ok(html.indexOf("Hunters 2") > -1 && html.indexOf("Hunters 2") < html.indexOf("Food 1"));
    assert.match(html, /Family 1/);
    assert.match(html, /As of /);
    assert.match(html, /aria-pressed="false"/);
});

test("a radar with nobody near says so; one with only far dots says they are the nearest", () => {
    assert.match(renderToStaticMarkup(createElement(ArkAroundRadar, {around: {...around, dots: []}, words, locale: "en"})), /No other animals live near it right now\./);
    const far = renderToStaticMarkup(createElement(ArkAroundRadar, {around: {...around, dots: [dot("f1", {isFar: true})]}, words, locale: "en"}));
    assert.match(far, /No one lives close by\. These are the nearest\./);
});

test("a dot's words: its line, what it is to it, and the legend's words", () => {
    const fox = around.dots[2];
    assert.equal(arkAroundDotLine(fox, words, "en"), "Family \u00b7 Friend \u00b7 30 m \u00b7 Within reach");
    assert.equal(arkAroundDotSpoken(around.dots[1], words, "en"), "Golden Eagle, Hunts its kind, It fears this one, ×2, 80 m, south, Too far for an order");
    assert.equal(arkAroundLegendWord("predator", words), "Hunters");
    assert.equal(arkAroundLegendWord("other", words), "Others");
});

const day: ArkDayPlan = {
    nowHour: 13,
    now: "awake",
    nowWord: "Awake",
    state: null,
    awake: [[6, 20]],
    huntDue: false,
    huntAt: Date.parse("2026-12-19T09:00:00Z"),
    huntHour: 16,
    events: [{id: "e0", at: Date.now() - 3_600_000, hour: 9, what: "ate", speciesProfileId: null}, {id: "e1", at: Date.now() - 600_000, hour: 12, what: "got_away", speciesProfileId: null}],
    orders: [{id: "o0", act: "go_to_the_water", state: "open", at: Date.now() - 1_200_000, hour: 11, etaAt: Date.parse("2026-12-19T07:00:00Z"), etaHour: 14, outcome: null}]
};

test("My day: the track says now, the list says what happened newest first, its orders carry their ETA", () => {
    const html = renderToStaticMarkup(createElement(ArkDayTrack, {day, words, locale: "en"}));
    assert.match(html, /role="img" aria-label="Now: Awake"/);
    assert.match(html, /Now · Awake/);
    assert.match(html, /Later today: its usual pattern/);
    assert.match(html, /Hungry again around /);
    assert.ok(html.indexOf("Got away from a hunter") < html.indexOf(">Ate<"), "newest first");
    assert.match(html, /Order: go to the water/);
    assert.match(html, /Due about /);
    assert.match(html, /data-ahead="true"/, "what lies ahead is drawn lighter");
    // The hunt mark is there (a hunter due at 16:00), the events and orders are marked on the track.
    assert.equal((html.match(/rounded-full bg-white\/15/g) ?? []).length, 2);
});

test("My day: asleep for the season, nothing happened yet, and a kind with no stored hours shows its events alone", () => {
    const quiet = renderToStaticMarkup(createElement(ArkDayTrack, {day: {...day, state: "dormant", awake: [], events: [], orders: [], huntAt: null, huntHour: null}, words, locale: "en"}));
    assert.match(quiet, /Asleep for the season/);
    assert.match(quiet, /Nothing has happened yet today\./);
    assert.doesNotMatch(quiet, /Later today/);
    const unknown = renderToStaticMarkup(createElement(ArkDayTrack, {day: {...day, awake: null, huntAt: null, huntHour: null}, words, locale: "en"}));
    assert.doesNotMatch(unknown, /Later today/);
    assert.doesNotMatch(unknown, /data-ahead/);
    assert.equal(arkDayEventWord("something_new", words), "Something happened");
    assert.equal(arkDayEventWord("laid", words), "Laid eggs");
});

const life: ArkLifetime = {barNow: 0.3, barFrom: 0.7, leftLow: 3.2, leftHigh: 5.6, ageRealDays: 4.9, overdue: false, wild: true};

test("its life: age and time left in real days, and an honest note", () => {
    const html = renderToStaticMarkup(createElement(ArkLifetimeBar, {life, words, locale: "en"}));
    assert.match(html, /4 real days old/);
    assert.match(html, /About 3–6 real days left/);
    assert.match(html, /In the wild, hunters or hunger can end it sooner\./);
    assert.match(html, /aria-label="Its life: 4 real days old\. About 3–6 real days left\./);
    const overdue = renderToStaticMarkup(createElement(ArkLifetimeBar, {life: {...life, overdue: true, wild: false}, words, locale: "en"}));
    assert.match(overdue, /Any day now/);
    assert.match(overdue, /An estimate from its kind&#x27;s lifespan\./);
    assert.match(renderToStaticMarkup(createElement(ArkLifetimeBar, {life: {...life, ageRealDays: 0.4, leftLow: 0.1, leftHigh: 0.3}, words, locale: "en"})), /Under a real day old[\s\S]*Less than a real day left/);
    assert.match(renderToStaticMarkup(createElement(ArkLifetimeBar, {life: {...life, leftLow: 4, leftHigh: 4.2}, words, locale: "en"})), /About 4 real days left/);
});

test("the three read together from one server answer", () => {
    const read = decodeArkAroundMe({
        ok: true, as_of: "2026-12-19T05:00:00.000Z", species_profile_id: "0b1c2d3e-0000-4000-8000-000000000001",
        around: {view_m: 100, reach_m: 50, disc_m: 5, animals: [{key: "a1", kind_name: "Bank Vole", relation: "prey", distance_m: 12, bearing_deg: 0, within_reach: true, far: false, count: 1}]},
        mentions: false, day: {now_hour: 8, now: "asleep", now_word: "Asleep", awake: [[10, 18]], hunt: {due: false}, events: [], orders: []},
        life: {bar: {now: 0.5, from: 0.9}, left_real_days: {low: 10, high: 14}, age_real_days: 12, overdue: false, wild: false}
    });
    assert.ok(read?.around && read.day && read.life);
    assert.match(renderToStaticMarkup(createElement(ArkAroundRadar, {around: read.around, words, locale: "en"})), /Bank Vole, Its food, 12 m, north, Within reach/);
    assert.match(renderToStaticMarkup(createElement(ArkDayTrack, {day: read.day, words, locale: "en"})), /Now · Asleep/);
    assert.match(renderToStaticMarkup(createElement(ArkLifetimeBar, {life: read.life, words, locale: "en"})), /About 10–14 real days left/);
});
