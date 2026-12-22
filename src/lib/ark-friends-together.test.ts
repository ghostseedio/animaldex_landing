import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkAroundRadar, arkAroundDotLine, arkAroundDotSpoken, arkBondLineStyle} from "@/components/ark/ark-around-radar";
import {ArkDayTrack, arkDayEventText} from "@/components/ark/ark-day-track";
import {decodeArkAroundMe, decodeTrips, type ArkAround, type ArkAroundDot, type ArkDayPlan} from "@/lib/ark-around-me";
import {arkPerilFocusIcon} from "@/lib/ark-peril-focus";
import {MATCH_WORDS_EN} from "@/lib/match-words";

// Friends together on the web (iOS app 9717c9a58): the radar's bond line to each friend (thicker with helps), "Helped each other this
// week", friend-tinted trips, the day track's words and glyphs by `how`, and the focus rows' heart. Absent fields read exactly as before.

(globalThis as {React?: typeof React}).React = React;
const words = MATCH_WORDS_EN;

function dot(id: string, over: Partial<ArkAroundDot> = {}): ArkAroundDot {
    return {id, speciesProfileId: null, kindName: "Grey Heron", name: null, captureId: null, isOwn: false, relation: "other", tie: null, bond: false, helpedCount: 0, distanceM: 20, bearingDeg: 90, withinReach: true, isFar: false, count: 1, ...over};
}

test("decode: bond, helped_count, a trip's why and a day event's how; absent or unknown, as before", () => {
    const read = decodeArkAroundMe({
        ok: true,
        around: {
            view_m: 120, reach_m: 60, disc_m: 8,
            animals: [
                {key: "a1", kind_name: "Grey Heron", relation: "other", tie: "friend", bond: true, helped_count: 3, distance_m: 20, bearing_deg: 90},
                {key: "a2", kind_name: "Red Fox", relation: "predator", distance_m: 50, bearing_deg: 10}
            ],
            trips: [
                {reason: "settle", why: "friend", from: {distance_m: 40, bearing_deg: 0}, to: {distance_m: 0, bearing_deg: 0}},
                {reason: "fled", why: "magic", from: {distance_m: 40, bearing_deg: 0}, to: {distance_m: 0, bearing_deg: 0}}
            ]
        },
        day: {
            now_hour: 12,
            events: [
                {at: "2026-12-19T05:00:00Z", hour: 5, what: "saved_by_friend", how: "guard"},
                {at: "2026-12-19T06:00:00Z", hour: 6, what: "saved_friend", how: "teleport"},
                {at: "2026-12-19T07:00:00Z", hour: 7, what: "ate"}
            ]
        }
    });
    const [heron, fox] = read?.around?.dots ?? [];
    assert.deepEqual([heron.bond, heron.helpedCount, fox.bond, fox.helpedCount], [true, 3, false, 0]);
    assert.deepEqual(read?.around?.trips?.map((t) => t.why), ["friend", undefined]);
    assert.deepEqual(read?.day?.events.map((e) => e.how), ["guard", undefined, undefined]);
    assert.equal(decodeTrips([{reason: "fled", why: "with_friend", from: {distance_m: 1, bearing_deg: 0}, to: {distance_m: 2, bearing_deg: 0}}])[0].why, "with_friend");
});

test("the radar draws a bond line to each friend only, thicker the more they helped each other; trips with a friend are pink", () => {
    const around: ArkAround = {
        viewM: 120, reachM: 60, discM: 8,
        dots: [dot("a1", {tie: "friend", bond: true, helpedCount: 2}), dot("a2", {tie: "friend", bond: true}), dot("a3", {relation: "prey"})],
        trips: [
            {reason: "settle", why: "friend", from: {distanceM: 40, bearingDeg: 0}, to: {distanceM: 0, bearingDeg: 0}, at: null},
            {reason: "flood", from: {distanceM: 40, bearingDeg: 90}, to: {distanceM: 0, bearingDeg: 0}, at: null}
        ]
    };
    const html = renderToStaticMarkup(createElement(ArkAroundRadar, {around, words, locale: "en"}));
    assert.equal((html.match(/data-testid="ark-around-bond"/g) ?? []).length, 2);
    assert.match(html, /data-why="friend"[^>]*>(?:(?!<\/g>).)*stroke="#FF5C8A"/);
    // (A flood path is blue and a food path green, as on iOS; a flight stays amber.)
    assert.match(html, /data-reason="flood">(?:(?!<\/g>).)*stroke="#4FC3F7"/);
    assert.deepEqual(arkBondLineStyle(0), {width: 1.2, opacity: 0.45});
    assert.deepEqual(arkBondLineStyle(2), {width: 2.2, opacity: 0.75});
    assert.equal(arkBondLineStyle(9).width, 3.2);
    // No bond anywhere: no line, the radar exactly as before.
    assert.doesNotMatch(renderToStaticMarkup(createElement(ArkAroundRadar, {around: {...around, dots: [dot("a3")]}, words, locale: "en"})), /ark-around-bond/);
});

test("a friend's dot says how often they helped each other this week; none, nothing extra", () => {
    const friend = dot("a1", {tie: "friend", bond: true, helpedCount: 3});
    assert.equal(arkAroundDotLine(friend, words, "en"), "Neighbour \u00b7 Friend \u00b7 Helped each other this week: 3 \u00b7 20 m \u00b7 Within reach");
    assert.match(arkAroundDotSpoken(friend, words, "en"), /Friend, Helped each other this week: 3, 20 m/);
    assert.equal(arkAroundDotLine(dot("a2", {tie: "friend", bond: true}), words, "en"), "Neighbour \u00b7 Friend \u00b7 20 m \u00b7 Within reach");
});

test("the day track tells a friend's help by how it went; a lookout's call, or none, as before", () => {
    assert.equal(arkDayEventText({what: "saved_by_friend", how: "guard"}, words), "A friend stood guard for it");
    assert.equal(arkDayEventText({what: "saved_by_friend", how: "cover"}, words), "A friend let it hide in its burrow");
    assert.equal(arkDayEventText({what: "saved_by_friend", how: "smoke"}, words), "A friend saw the smoke and warned it");
    assert.equal(arkDayEventText({what: "saved_friend", how: "guard"}, words), "It stood guard for a friend");
    assert.equal(arkDayEventText({what: "saved_friend", how: "cover"}, words), "It let a friend hide in its burrow");
    assert.equal(arkDayEventText({what: "saved_friend", how: "smoke"}, words), "It warned a friend of the smoke");
    assert.equal(arkDayEventText({what: "saved_by_friend", how: "lookout"}, words), words.dayEvSavedByFriend);
    assert.equal(arkDayEventText({what: "saved_friend"}, words), words.dayEvSavedFriend);
    const day: ArkDayPlan = {
        nowHour: 12, now: null, nowWord: null, state: null, awake: null, huntDue: false, huntAt: null, huntHour: null,
        events: [{id: "e0", at: Date.parse("2026-12-19T05:00:00Z"), hour: 5, what: "saved_by_friend", speciesProfileId: null, how: "cover"}],
        orders: []
    } as unknown as ArkDayPlan;
    assert.match(renderToStaticMarkup(createElement(ArkDayTrack, {day, words, locale: "en"})), /A friend let it hide in its burrow/);
});

test("the focus rows' heart (a home move near a friend, or with one) draws a heart", () => {
    assert.equal(arkPerilFocusIcon("heart.fill"), "heart");
    assert.equal(arkPerilFocusIcon("figure.run"), "run");
});
