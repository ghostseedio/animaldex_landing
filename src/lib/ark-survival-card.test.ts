import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkAroundRadar} from "@/components/ark/ark-around-radar";
import {ArkSurvivalCard} from "@/components/ark/ark-survival-card";
import {decodeArkSurvival, type ArkAroundDot, type ArkSurvival} from "@/lib/ark-around-me";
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

test("the card says the chance, what a Trial adds, who can reach it, how a Trial helps, the button and the small print, all in the server's words", () => {
    const html = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival(), onTrial: () => undefined}));
    for (const line of ["Chance of surviving the next Ark day", "About 99.9%", "About 99.4% with a Trial today", "Saltwater Crocodile, American Crocodile can reach it", "A Trial today makes it about 29% harder for a hunter to catch it.", "Do a Trial \u00b7 29% safer", "How it is worked out."]) {
        assert.ok(html.includes(line), line);
    }
    assert.match(html, /data-testid="ark-survival-trial"/);
    assert.match(html, /data-testid="ark-survival-reach" data-reaching="1"/);
    // Title first, then the chance, the chance with a Trial, who can reach it, the button, the small print.
    const order = ["ark-survival-now", "ark-survival-with-trial", "ark-survival-reach", "ark-survival-cut", "ark-survival-trial", "ark-survival-how"].map((id) => html.indexOf(`data-testid="${id}"`));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.ok(html.indexOf("Chance of surviving the next Ark day") < order[0]);
});

test("the card is tinted by its chance, and draws only the lines the server sent", () => {
    assert.match(renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({now: 0.97}), onTrial: null})), /data-tone="good"/);
    assert.match(renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({now: 0.85}), onTrial: null})), /data-tone="caution"/);
    assert.match(renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({now: 0.4}), onTrial: null})), /data-tone="bad"/);
    const bare = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: survival({withTrialText: null, reachText: "No hunter can reach it today", reaching: 0, cutText: null, how: null}), onTrial: null}));
    assert.doesNotMatch(bare, /ark-survival-with-trial|ark-survival-cut|ark-survival-how/);
    assert.match(bare, /data-reaching="0"/);
    assert.match(bare, /No hunter can reach it today/);
    assert.doesNotMatch(bare, /ark-survival-trial/, "no chat to send to: no button that cannot work");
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
    assert.match(sections, /case "survival":\s*[^\n]*\n\s*return own \? <ArkSurvivalSection/, "its own animal only");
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
