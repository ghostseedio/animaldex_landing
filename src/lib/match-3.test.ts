import assert from "node:assert/strict";
import test from "node:test";
import {orderShowsAround} from "@/components/ask-animaldex/order-around-toggle";
import {arkCardHref} from "@/components/ask-animaldex/ark-card-block";
import {animalPostFriendLabel} from "@/lib/ark-animal-post";
import {ARK_POST_WORDS_EN} from "@/lib/ark-animal-post-words";
import {markedMoments} from "@/lib/ark-cards/order-text";
import {buildNextOptions, parseArkDangerOffer, type NextOptionsInput} from "@/lib/ask-animaldex/next";

// MATCH-3 (final parity pass, 2026-12-19): the small rules that came over from iOS.

test("a friend's label uses its nickname when it has one, as iOS (\"Lenny's Wisp\"), else the kind", () => {
    assert.equal(animalPostFriendLabel({kind: "Great Egret", ownerName: "Lenny", nickname: "Wisp"}, ARK_POST_WORDS_EN), "Lenny's Wisp");
    assert.equal(animalPostFriendLabel({kind: "Great Egret", ownerName: "Lenny", nickname: "  "}, ARK_POST_WORDS_EN), "Lenny's Great Egret");
    assert.equal(animalPostFriendLabel({kind: "Great Egret", ownerName: null, nickname: "Wisp"}, ARK_POST_WORDS_EN), "a Great Egret friend");
});

test("a replay's key moments: every kind the server sends (a friend's help included), earliest first, none dropped as unknown", () => {
    const list = markedMoments([
        {tMs: 9000, kind: "escape", label: "Got away"},
        {tMs: 4000, kind: "friend", label: "A friend called"},
        {tMs: 6000, kind: "other", label: "Something new"}
    ]);
    assert.deepEqual(list.map((marker) => marker.tMs), [4000, 6000, 9000]);
    assert.equal(markedMoments(Array.from({length: 20}, (_, index) => ({tMs: index, kind: "warning" as const, label: "w"}))).length, 12);
});

test("Who's around is offered on an order whose stakes name who is near, or whose act is one aimed at an animal (iOS)", () => {
    assert.equal(orderShowsAround({stakes: null, act: "befriend"}), true);
    assert.equal(orderShowsAround({stakes: null, act: "hunt"}), true);
    assert.equal(orderShowsAround({stakes: null, act: "spin"}), false);
    assert.equal(orderShowsAround({stakes: null}), false);
    assert.equal(orderShowsAround({stakes: {chips: [{key: "k", label: "Lion nearby", icon: null}]} as never, act: "spin"}), true);
});

test("an open order's Watch live opens the Ark on its animal; a guide goes live; an animal without an id goes to the Ark", () => {
    const watch = {type: "open_ark", label: "Watch live", text: null, url: null, animalId: null, captureId: null} as never;
    assert.equal(arkCardHref(watch, "ABC-1"), "/ark?focus=abc-1");
    assert.equal(arkCardHref(watch, null), "/ark");
    assert.equal(arkCardHref({type: "open_animal", label: "Open", animalId: "id-9"} as never, null), "/ark?focus=id-9");
    assert.equal(arkCardHref({type: "send_message", label: "x", text: "hi"} as never, "ABC-1"), null);
});

const options = (over: Partial<NextOptionsInput> = {}): NextOptionsInput => ({
    audience: "owner", holdsSpecies: true, greeting: false, call: false, aboutTrial: false, safety: false, openToAction: false, sensitive: false,
    teen: false, offersSteps: true, warmup: null, readyTrials: 3, letPass: [], ...over
});

test("after dangers the Trial is the one offer, with the real numbers, even when the read is not open to action; never in a hard moment or on a hello", () => {
    const danger = parseArkDangerOffer({hunters: ["Lion", "Lion", "Python"], now: 0.62, with_trial: 0.71, cut: 0.2});
    assert.deepEqual(danger, {hunters: ["Lion", "Python"], now: 0.62, withTrial: 0.71, cut: 0.2});
    assert.equal(parseArkDangerOffer({hunters: [], now: 0.5, with_trial: 0.6, cut: 0.1}), null);
    assert.equal(parseArkDangerOffer({hunters: ["Lion"], now: "x", with_trial: 0.6, cut: 0.1}), null);
    const trial = buildNextOptions(options({arkDanger: danger})).find((option) => option.type === "trial");
    assert.ok(trial);
    assert.match(trial.about, /Lion, Python/);
    assert.match(trial.about, /about 20% less likely/);
    assert.match(trial.about, /about 62% now, 71% with it/);
    assert.equal(buildNextOptions(options()).some((option) => option.type === "trial"), false, "no danger and not open to action: no Trial");
    assert.equal(buildNextOptions(options({arkDanger: danger, sensitive: true})).some((option) => option.type === "trial"), false);
    assert.equal(buildNextOptions(options({arkDanger: danger, greeting: true})).some((option) => option.type === "trial"), false);
    assert.equal(buildNextOptions(options({arkDanger: danger, readyTrials: 0})).some((option) => option.type === "trial"), false);
});
