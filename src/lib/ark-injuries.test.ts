import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkAroundRadar, arkAroundDotSpoken} from "@/components/ark/ark-around-radar";
import {ArkInjuryChips} from "@/components/ark/ark-injuries";
import {ArkLifetimeBar} from "@/components/ark/ark-lifetime-bar";
import {
    arkInjuryCanSupport, arkInjuryTone, arkLifeSegments, decodeArkAroundMe, decodeArkInjuries, decodeArkInjurySupport, type ArkAround, type ArkAroundDot
} from "@/lib/ark-around-me";
import {MATCH_WORDS_EN} from "@/lib/match-words";

// INJURIES on the web (lane INJURIES, 2026-12-19): `ark-around-me`'s new optional keys (docs/ark/injuries.md) decoded and drawn.

(globalThis as {React?: typeof React}).React = React;
const words = MATCH_WORDS_EN;

const injuries = {
    title: "Injuries",
    radar_word: "Hurt",
    open: [
        {region: "leg", cause: "hunt", from: "escape", perm: false, band: "serious", by_species: "Red Fox", by_name: "Rusty", effects: {pace: 0.3, vision: 0, hunt: 0.02, life: 0}, heals_real_days: 2.6, chip: "Leg · healing", line: "Heals in about 3 real days"},
        {region: "eye", cause: "fought_back", from: null, perm: true, band: "severe", by_species: null, by_name: null, effects: {pace: 0, vision: 0.4, hunt: 0, life: 0.2}, heals_real_days: null, chip: "Eye · lasting", line: "Won't fully heal"},
        {region: "leg", chip: ""},
        {chip: "No region"},
        "junk"
    ],
    healed: [{region: "tail"}, {}],
    now: {pace: 0.3, vision: 0.4, hunt: 0.02, fear: 1.7},
    life_line: "Its injuries took about 2.4 real days off its life.",
    support: {can: true, done: false, button: "Look after it", done_text: "You looked after it today.", note: "Rest and care help it heal sooner."}
};

const base = {ok: true, as_of: "2026-12-19T05:00:00.000Z", species_profile_id: null, around: null, around_reason: "no_map", mentions: false, day: null};

test("decodes the injuries block: open ones with their chips and lines, the healed, the combined loads, the life line and Look after it", () => {
    const read = decodeArkInjuries(injuries);
    assert.ok(read);
    assert.equal(read.title, "Injuries");
    assert.equal(read.radarWord, "Hurt");
    assert.deepEqual(read.open.map((i) => [i.region, i.chip, i.perm, i.band]), [["leg", "Leg · healing", false, "serious"], ["eye", "Eye · lasting", true, "severe"]]);
    assert.equal(read.open[0].line, "Heals in about 3 real days");
    assert.equal(read.open[0].byName, "Rusty");
    assert.equal(read.open[0].healsRealDays, 2.6);
    assert.equal(read.open[1].healsRealDays, null);
    assert.deepEqual(read.open[1].effects, {pace: 0, vision: 0.4, hunt: 0, life: 0.2});
    assert.deepEqual(read.healed, ["tail"]);
    assert.deepEqual(read.now, {pace: 0.3, vision: 0.4, hunt: 0.02, fear: 1});
    assert.equal(read.lifeLine, "Its injuries took about 2.4 real days off its life.");
    assert.deepEqual(read.support, {can: true, done: false, button: "Look after it", doneText: "You looked after it today.", note: "Rest and care help it heal sooner."});
    assert.equal(arkInjuryTone(read.open[0]), "healing");
    assert.equal(arkInjuryTone(read.open[1]), "lasting");
});

test("nothing open and nothing healed, or no block: no injuries (an older server reads as before)", () => {
    assert.equal(decodeArkInjuries(null), null);
    assert.equal(decodeArkInjuries({title: "Injuries", open: [], healed: []}), null);
    assert.equal(decodeArkInjuries([injuries]), null);
    const old = decodeArkAroundMe({...base, life: {bar: {now: 0.3, from: 0.7}, left_real_days: {low: 1, high: 2}}});
    assert.ok(old);
    assert.equal("injuries" in old, false);
    assert.deepEqual(old.life, {barNow: 0.3, barFrom: 0.7, leftLow: 1, leftHigh: 2, ageRealDays: 0, overdue: false, wild: false});
    assert.deepEqual(arkLifeSegments(old.life!), {likely: {from: 0.7, to: 1}, taken: null});
});

test("the read carries injuries, the life bar's cut and the radar's hurt marks", () => {
    const read = decodeArkAroundMe({
        ...base,
        around: {view_m: 100, animals: [
            {key: "a1", relation: "prey", distance_m: 10, bearing_deg: 0, hurt: true},
            {key: "a2", relation: "prey", distance_m: 20, bearing_deg: 90, hurt: "yes"},
            {key: "a3", relation: "kind", distance_m: 30, bearing_deg: 180}
        ]},
        around_reason: null,
        life: {bar: {now: 0.3, from: 0.55, end: 0.8}, left_real_days: {low: 1, high: 2}, cut: {lost_real_days: 2.4, was_from: 0.7}},
        injuries
    });
    assert.ok(read);
    assert.equal(read.injuries?.open.length, 2);
    assert.deepEqual(read.around?.dots.map((dot) => dot.hurt ?? false), [true, false, false]);
    assert.equal(read.life?.barEnd, 0.8);
    assert.deepEqual(read.life?.cut, {lostRealDays: 2.4, wasFrom: 0.7});
    assert.deepEqual(arkLifeSegments(read.life!), {likely: {from: 0.55, to: 0.8}, taken: {from: 0.8, to: 1}});
    // An end of 1 (no cut) or one before `from` never draws a taken part past the likely end's start.
    const whole = decodeArkAroundMe({...base, life: {bar: {now: 0.3, from: 0.55, end: 1}, left_real_days: {low: 1, high: 2}}});
    assert.equal(whole?.life?.barEnd, undefined);
    const odd = decodeArkAroundMe({...base, life: {bar: {now: 0.3, from: 0.55, end: 0.2}, left_real_days: {low: 1, high: 2}}});
    assert.deepEqual(arkLifeSegments(odd!.life!), {likely: {from: 0.55, to: 0.55}, taken: {from: 0.55, to: 1}});
});

test("Look after it: offered only while the server says it can, not done today, with its words; the RPC's answer", () => {
    const read = decodeArkInjuries(injuries)!;
    assert.equal(arkInjuryCanSupport(read), true);
    assert.equal(arkInjuryCanSupport({support: {...read.support!, done: true}}), false);
    assert.equal(arkInjuryCanSupport({support: {...read.support!, can: false}}), false);
    assert.equal(arkInjuryCanSupport({support: {...read.support!, button: null}}), false);
    assert.equal(arkInjuryCanSupport({support: null}), false);
    assert.equal(arkInjuryCanSupport(null), false);
    assert.deepEqual(decodeArkInjurySupport({ok: true, new: true}), {ok: true, code: null});
    assert.deepEqual(decodeArkInjurySupport({ok: false, code: "nothing_to_heal"}), {ok: false, code: "nothing_to_heal"});
    assert.deepEqual(decodeArkInjurySupport(null), {ok: false, code: null});
});

test("drawn: the chips (amber healing, red lasting) with their lines, the life bar's taken part, the radar's plaster and legend word", () => {
    const read = decodeArkInjuries(injuries)!;
    const chips = renderToStaticMarkup(createElement(ArkInjuryChips, {injuries: read}));
    assert.match(chips, /data-tone="healing"[^>]*data-region="leg"[\s\S]*Leg · healing[\s\S]*Heals in about 3 real days/);
    assert.match(chips, /data-tone="lasting"[\s\S]*Eye · lasting[\s\S]*Won&#x27;t fully heal/);
    assert.equal(renderToStaticMarkup(createElement(ArkInjuryChips, {injuries: {...read, open: []}})), "");

    const life = {barNow: 0.3, barFrom: 0.55, leftLow: 1, leftHigh: 2, ageRealDays: 3, overdue: false, wild: true};
    assert.doesNotMatch(renderToStaticMarkup(createElement(ArkLifetimeBar, {life, words, locale: "en"})), /ark-lifetime-taken/);
    assert.match(renderToStaticMarkup(createElement(ArkLifetimeBar, {life: {...life, barEnd: 0.8}, words, locale: "en"})), /data-testid="ark-lifetime-taken" style="left:80%/);

    const dot = (id: string, over: Partial<ArkAroundDot> = {}): ArkAroundDot => ({id, speciesProfileId: null, kindName: "Bank Vole", name: null, captureId: null, isOwn: false, relation: "prey", tie: null, distanceM: 19, bearingDeg: 90, withinReach: true, isFar: false, count: 1, ...over});
    const around: ArkAround = {viewM: 120, reachM: 60, discM: 8, dots: [dot("a1", {hurt: true}), dot("a2", {bearingDeg: 200})]};
    const radar = renderToStaticMarkup(createElement(ArkAroundRadar, {around, words, locale: "en", hurtWord: "Hurt"}));
    assert.equal((radar.match(/data-testid="ark-around-hurt"/g) ?? []).length, 2); // the dot's and the legend's
    assert.match(radar, /data-testid="ark-around-legend-hurt"[\s\S]*Hurt 1/);
    assert.match(arkAroundDotSpoken(around.dots[0], words, "en", "Hurt"), /Hurt/);
    assert.doesNotMatch(arkAroundDotSpoken(around.dots[1], words, "en", "Hurt"), /Hurt/);
    // No word from the server: the plaster still marks the dot, with no legend entry.
    const quiet = renderToStaticMarkup(createElement(ArkAroundRadar, {around, words, locale: "en"}));
    assert.equal((quiet.match(/data-testid="ark-around-hurt"/g) ?? []).length, 1);
    assert.doesNotMatch(quiet, /ark-around-legend-hurt/);
});

test("match-3: the drawer's chips say what the lasting ones took off its life; a lasting chip is a cross, a healing one a plaster; the bar names its cut", () => {
    const read = decodeArkInjuries(injuries)!;
    const chips = renderToStaticMarkup(createElement(ArkInjuryChips, {injuries: read}));
    assert.match(chips, /data-testid="ark-injury-chips-life"[^>]*>Its injuries took about 2\.4 real days off its life\./);
    assert.doesNotMatch(renderToStaticMarkup(createElement(ArkInjuryChips, {injuries: {...read, lifeLine: null}})), /ark-injury-chips-life/);
    // The cross (lasting) draws no stroke; the plaster (healing) does.
    assert.match(chips, /data-tone="lasting"[^>]*><svg[^>]*fill="currentColor"/);
    assert.match(chips, /data-tone="healing"[^>]*><svg[^>]*fill="none"/);

    const life = {barNow: 0.3, barFrom: 0.55, barEnd: 0.8, leftLow: 1, leftHigh: 2, ageRealDays: 3, overdue: false, wild: true, cut: {lostRealDays: 2.4, wasFrom: 0.9}};
    const bar = renderToStaticMarkup(createElement(ArkLifetimeBar, {life, words, locale: "en", cutLine: "Its injuries took about 2.4 real days off its life."}));
    assert.match(bar, /data-testid="ark-lifetime-was" style="left:90%/);
    assert.match(bar, /aria-label="[^"]*Its injuries took about 2\.4 real days off its life\."/);
    // The tick only where the old end lies inside the taken stretch; no cut line spoken without a taken stretch.
    assert.doesNotMatch(renderToStaticMarkup(createElement(ArkLifetimeBar, {life: {...life, cut: {lostRealDays: 2.4, wasFrom: 0.7}}, words, locale: "en"})), /ark-lifetime-was/);
    assert.doesNotMatch(renderToStaticMarkup(createElement(ArkLifetimeBar, {life: {...life, barEnd: undefined}, words, locale: "en", cutLine: "X cut"})), /X cut/);
});

test("match-3: the radar's hurt word may come alone (the focused animal itself is unhurt), and the hurt mark is a cross at the dot's bottom left", () => {
    const read = decodeArkAroundMe({...base, radar_word: "Hurt"});
    assert.ok(read);
    assert.equal(read.radarWord, "Hurt");
    assert.equal(read.injuries, undefined);
    assert.equal(decodeArkAroundMe(base)?.radarWord, undefined);
    const dot: ArkAroundDot = {id: "a1", speciesProfileId: null, kindName: "Bank Vole", name: null, captureId: null, isOwn: false, relation: "prey", tie: null, distanceM: 19, bearingDeg: 90, withinReach: true, isFar: false, count: 1, hurt: true};
    const html = renderToStaticMarkup(createElement(ArkAroundRadar, {around: {viewM: 120, reachM: 60, discM: 8, dots: [dot]}, words, locale: "en", hurtWord: read.radarWord ?? null}));
    assert.match(html, /data-testid="ark-around-hurt"[^>]*><circle[^>]*fill="#E0533F"/);
});
