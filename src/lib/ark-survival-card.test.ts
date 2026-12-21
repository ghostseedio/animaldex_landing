import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkAroundRadar} from "@/components/ark/ark-around-radar";
import {ArkOldAgeCard, ArkSurvivalCard} from "@/components/ark/ark-survival-card";
import {decodeArkAroundMe, decodeArkSurvival, type ArkAroundDot, type ArkSurvival} from "@/lib/ark-around-me";
import {ARK_FOCUS_SECTIONS, emitArkChatRequest, onArkChatRequest} from "@/lib/ark-focus";
import {MATCH_WORDS_EN} from "@/lib/match-words";

// SURVIVAL-ODDS on the web (2026-12-19; iOS ArkSurvival.swift): the survival card, the far hunter's distance on the radar's rim, the one
// danger list in the focus panel, and the card first in the focus panel and the drawer's Right now.

(globalThis as {React?: typeof React}).React = React;

const read = (file: string) => readFileSync(path.join(__dirname, "..", file), "utf8");

function survival(over: Partial<ArkSurvival> = {}): ArkSurvival {
    const base = decodeArkSurvival({
        now: 0.9991, with_trial: 0.9941, reaching: 2, trial_counts: true,
        text: {
            title: "Chance of surviving the next Ark day", now: "About 99.9%", with_trial: "About 99.4% with a Trial today",
            reach: "Saltwater Crocodile, American Crocodile can reach it", cut: "A Trial today makes it about 29% harder for a hunter to catch it.",
            button: "Do a Trial \u00b7 29% safer", how: "How it is worked out.", ask: "Let's do a Trial together, so you're safer on the Ark."
        }
    });
    assert.ok(base);
    return {...base, ...over};
}

const OLD_AGE = {state: "chance" as const, now: 0.2071, habit: 0.7601, riskOneIn: 167, trialOneIn: 238, reachNames: ["Saltwater Crocodile", "American Crocodile"]};

test("the card says the chance of reaching old age, the Trials habit, who can reach it, the button and the small print; never the next Ark day's lines (SURVIVAL-ALL)", () => {
    const html = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({oldAge: OLD_AGE}), onTrial: () => undefined}));
    for (const line of ["Chance of reaching old age", "Around 21%", "Keep doing Trials: around 76%", "Right now: Saltwater Crocodile and American Crocodile can reach it \u00b7 risk 1 in 167", "Do a Trial \u00b7 29% safer", "A guide, not a promise."]) {
        assert.ok(html.includes(line), line);
    }
    assert.doesNotMatch(html, /About 99|next Ark day|ark-survival-with-trial|ark-survival-cut/);
    assert.match(html, /data-testid="ark-survival-trial"/);
    assert.match(html, /data-testid="ark-survival-reach" data-reaching="1"/);
    const order = ["ark-survival-now", "ark-survival-habit", "ark-survival-reach", "ark-survival-trial", "ark-survival-how"].map((id) => html.indexOf(`data-testid="${id}"`));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test("the card is tinted by its chance of reaching old age; past its longest age it says so in amber, with no lifespan on record in quiet", () => {
    const tone = (oldAge: ArkSurvival["oldAge"]) => renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({oldAge}), onTrial: null}));
    assert.match(tone({...OLD_AGE, now: 0.7}), /data-tone="good"/);
    assert.match(tone({...OLD_AGE, now: 0.45}), /data-tone="caution"/);
    assert.match(tone({...OLD_AGE, now: 0.1}), /data-tone="bad"/);
    const borrowed = tone({state: "borrowed", now: null, habit: null, riskOneIn: 80, trialOneIn: null, reachNames: ["Hawk"]});
    assert.match(borrowed, /Living on borrowed time/);
    assert.match(borrowed, /data-tone="caution"/);
    assert.match(borrowed, /Right now: Hawk can reach it \u00b7 risk 1 in 80/);
    assert.doesNotMatch(borrowed, /ark-survival-habit|ark-survival-how|%/, "no number, no habit, no small print about a number");
    const unknown = tone({state: "unknown", now: null, habit: null, riskOneIn: null, trialOneIn: null, reachNames: []});
    assert.match(unknown, /Lifespan not on record yet/);
    assert.match(unknown, /data-tone="quiet"/);
    const bare = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({oldAge: {...OLD_AGE, habit: 0.2075, reachNames: []}}), onTrial: null}));
    assert.doesNotMatch(bare, /ark-survival-habit/);
    assert.match(bare, /data-reaching="0"/);
    assert.match(bare, /Right now: no hunter can reach it/);
    assert.doesNotMatch(bare, /ark-survival-trial/, "no chat to send to: no button that cannot work");
});

test("with no old_age (the Ark's record unread) its owner's card is only the Trial button: never the next Ark day's number", () => {
    const html = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({oldAge: null}), onTrial: () => undefined}));
    assert.match(html, /data-view="trial-only"/);
    assert.match(html, /data-testid="ark-survival-trial"/);
    assert.doesNotMatch(html, /About 99|next Ark day|ark-survival-now|ark-survival-reach/);
});

test("someone else's animal: the same card with numbers only: no Trial button, no habit, no risk, its own small print (SURVIVAL-ALL)", () => {
    const decoded = decodeArkAroundMe({ok: true, survival: {old_age: {now: 0.35, remaining_ark_days: 900, hazard_per_ark_day: 0.0003, reach_names: ["Hawk"], reaching: 1}}});
    assert.equal(decoded?.survival, null, "no Trial card for an animal that is not the person's own");
    const old = decoded?.oldAge;
    assert.ok(old);
    assert.deepEqual([old.state, old.now, old.habit, old.riskOneIn], ["chance", 0.35, null, null]);
    const html = renderToStaticMarkup(createElement(ArkOldAgeCard, {old}));
    for (const line of ["Chance of reaching old age", "Around 35%", "Right now: Hawk can reach it", "record of animals of its kind taken by hunters. A guide, not a promise."]) assert.ok(html.includes(line), line);
    assert.doesNotMatch(html, /ark-survival-trial|ark-survival-habit|Keep doing Trials|risk 1 in|practice/);
    const past = decodeArkAroundMe({ok: true, survival: {old_age: {borrowed: true, reach_names: [], reaching: 0}}})?.oldAge;
    assert.equal(past?.state, "borrowed");
    assert.match(renderToStaticMarkup(createElement(ArkOldAgeCard, {old: past!})), /Living on borrowed time/);
    assert.equal(decodeArkAroundMe({ok: true, survival: {old_age: {unknown: true}}})?.oldAge?.state, "unknown");
    assert.equal(decodeArkAroundMe({ok: true})?.oldAge, undefined, "an older server, or a kept animal: nothing");
});

test("'Do a Trial' hands the server's own words to its chat as a message to send, and only the chat of that card takes it", () => {
    const card = "0b1c2d3e-0000-4000-8000-000000000002";
    const seen: string[] = [];
    const stop = onArkChatRequest((request) => {
        if (request.kind !== "send" || request.captureId !== card) return false;
        seen.push(request.text);
        return true;
    });
    assert.equal(emitArkChatRequest({kind: "send", captureId: "0b1c2d3e-0000-4000-8000-0000000000ff", text: "x"}), false);
    assert.equal(emitArkChatRequest({kind: "send", captureId: card, text: survival().ask}), true);
    assert.equal(emitArkChatRequest({kind: "idea", captureId: card, text: "go to the water"}), false, "an idea is not a send");
    stop();
    assert.deepEqual(seen, ["Let's do a Trial together, so you're safer on the Ark."]);
    const chat = read("components/ark/use-ark-chat-requests.ts");
    assert.match(chat, /request\.kind === "send"/);
    const conversation = read("components/ask-animaldex/ask-conversation.tsx");
    assert.match(conversation, /send: sendFromCard,/, "the chat sends it as the person's own message through the normal path");
});

test("a hunter past the view is drawn on the rim with its distance; one in view is not", () => {
    const hunter = (id: string, over: Partial<ArkAroundDot>): ArkAroundDot => ({id, speciesProfileId: null, kindName: "Saltwater Crocodile", name: null, captureId: null, isOwn: false, relation: "predator", tie: null, distanceM: 520, bearingDeg: 120, withinReach: false, isFar: true, count: 1, ...over});
    const html = renderToStaticMarkup(createElement(ArkAroundRadar, {
        around: {viewM: 120, reachM: 60, discM: 8, dots: [hunter("a7", {}), hunter("a8", {isFar: false, distanceM: 30})]},
        words: MATCH_WORDS_EN,
        locale: "en"
    }));
    assert.equal((html.match(/data-testid="ark-around-far-distance"/g) ?? []).length, 1);
    assert.match(html, /data-testid="ark-around-far-distance"[^>]*>.*?520 m/);
});

test("the focus panel puts the card first, and the drawer's Right now puts it above the needs", () => {
    assert.equal(ARK_FOCUS_SECTIONS[0], "survival");
    const sections = read("components/ark/ark-focus-sections.tsx");
    assert.match(sections, /return own \? <ArkSurvivalSection[^\n]*: <ArkOldAgeSection/, "its own animal's Trial card; any other animal's numbers only (SURVIVAL-ALL)");
    // "No hunters" is said only when the server's list is empty; the old list stays for an older server.
    assert.match(sections, /arkAroundDangerRows\(read\.dangers, read\.around\.dots\)/);
    assert.match(sections, /reaches=\{hunter\.canReach\}/);
    assert.match(sections, /const alert = reaches \?\? dot\.withinReach;/);
    const right = read("components/ark/ark-right-now.tsx");
    // (iOS order: the place line, the survival card, its open injuries, then the needs.)
    assert.ok(right.indexOf("{survival}\n                {injuries}\n                {rows ? (") > -1, "above the injuries and the needs");
    const sheet = read("components/ark/ark-life-sheet.tsx");
    assert.match(sheet, /onSurvivalTaken=\{onClose\}/);
});
