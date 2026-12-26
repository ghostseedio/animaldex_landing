// The order's card while the order is open (the owner, 26 December 2026): the map stands open by itself when a hunter is near, never an
// empty space, and the reason for "Do a Trial" stands above its link, both from one read.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {AnimalChatBlockContext, type AnimalChatBlockContextValue} from "@/components/ask-animaldex/animal-chat-blocks";
import OrderAroundToggle, {orderNamesHunter} from "@/components/ask-animaldex/order-around-toggle";
import {OrderCardView} from "@/components/ask-animaldex/order-card";
import OrderOpenActions, {orderTrialAction} from "@/components/ask-animaldex/order-open-actions";
import {ARK_AROUND_RETRIES_MS, arkAroundCard, loadArkAround} from "@/components/ark/use-ark-around";
import {decodeArkSurvival, type ArkSurvival} from "@/lib/ark-around-me";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {arkTrialReason} from "@/lib/ark-panel-lines";
import type {ArkCardAction, ArkOrderCard} from "@/lib/ark-cards/types";
import {MATCH_WORDS_EN} from "@/lib/match-words";

(globalThis as {React?: typeof React}).React = React;

const kept = new Map<string, string>();
(globalThis as {window?: unknown}).window = {localStorage: {getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value)}};

const ASK = "Let's do a Trial together, so you're safer on the Ark.";
const SURVIVAL = {
    now: 0.9991, with_trial: 0.9994, reaching: 2, trial_counts: true, old_age: {now: 0.2071, habit: 0.7601, reach_names: ["Lion"]},
    text: {title: "Chance of surviving the next Ark day", now: "About 99.9%", button: "Do a Trial \u00b7 29% safer", ask: ASK}
};
let cards = 0;
/** A new card's id, so that no test sees another's read. */
const card = () => `${String((cards += 1)).padStart(8, "0")}-0000-4000-8000-000000000000`;
/** Reads a card's surroundings as the page does: once, from the server's answer. */
async function answered(captureId: string, answer: unknown): Promise<number> {
    const before = globalThis.fetch;
    let asked = 0;
    globalThis.fetch = (async () => {
        asked += 1;
        if (answer instanceof Error) throw answer;
        return new Response(JSON.stringify(answer));
    }) as typeof fetch;
    await loadArkAround(arkAroundCard(captureId), "en", true);
    globalThis.fetch = before;
    return asked;
}
const inChat = (captureId: string | null, node: React.ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: {} as React.ContextType<typeof AppRouterContext>}, createElement(AnimalChatBlockContext.Provider, {value: {speciesProfileId: null, animalName: "Luna", captureId} as AnimalChatBlockContextValue}, node)));
const map = (captureId: string | null, hunter: boolean, orderId = captureId ?? "none") => inChat(captureId, createElement(OrderAroundToggle, {orderId, hunter}));
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const chips = (...icons: string[]) => ({title: "Right now", items: icons.map((icon) => ({key: icon, icon, text: icon}))}) as unknown as ArkOrderCard["order"]["stakes"];

test("the map stands open by itself when \"Right now\" names a hunter, folded in every other case", () => {
    assert.equal(orderNamesHunter({stakes: chips("energy", "claw")}), true);
    for (const stakes of [null, undefined, chips("energy", "herd"), chips()]) assert.equal(orderNamesHunter({stakes}), false);
    // While it is read: its grey box, and it can be folded.
    const open = map(card(), true);
    assert.match(open, /aria-expanded="true"/);
    assert.match(open, /data-testid="order-around-loading"/);
    const folded = map(card(), false);
    assert.match(folded, /aria-expanded="false"/);
    assert.doesNotMatch(folded, /order-around-panel|order-around-loading/);
    assert.equal(map(null, true), "", "only in the owner's own card chat");
});

test("folded by the person, it stays folded for that card, after a reload too, and for no other", () => {
    const id = card();
    kept.set("animaldex.arkCards.dismissed.v1", JSON.stringify(["around:48213"]));
    assert.match(map(id, true, "48213"), /aria-expanded="false"/);
    assert.match(map(id, true, "48214"), /aria-expanded="true"/);
    kept.clear();
    assert.match(readFileSync("src/components/ask-animaldex/order-around-toggle.tsx", "utf8"), /if \(open\) dismissArkCard\(store\(\), foldedKey\(orderId\)\);\s*setChoice\(!open\);/);
});

test("never an empty space: what cannot be read or has nothing to draw is one tap to read again, with no fold arrow", async () => {
    for (const answer of [{ok: false}, new TypeError("Failed to fetch"), {ok: true, around: null}]) {
        const id = card();
        await answered(id, answer);
        // Out of reach: asked again by itself, three times, behind the grey box; only then is it the person's tap.
        for (let failed = 1; answer instanceof Error && failed <= ARK_AROUND_RETRIES_MS.length; failed += 1) {
            assert.match(map(id, true), /data-testid="order-around-loading"/, `failure ${failed}: still being read`);
            assert.doesNotMatch(plain(map(id, true)), /Try again/);
            await answered(id, answer);
        }
        const html = map(id, true);
        assert.equal(plain(html), "Who's around \u00b7 Try again");
        assert.doesNotMatch(html, /aria-expanded|order-around-panel|m6 15 6-6 6 6|m6 9 6 6 6-6/);
        assert.match(map(id, false), /aria-expanded="false"/, "folded: as today, until it is opened");
    }
    // No map for a kept animal: the panel's own sentence is something to read.
    const kept = card();
    await answered(kept, {ok: true, around: null, around_reason: "kept"});
    assert.match(map(kept, true), /aria-expanded="true"[\s\S]*data-testid="order-around-panel"/);
});

const says = (label: string, text: string): ArkCardAction => ({type: "send_message", label, text, captureId: null, orderId: null, token: null, animalId: null, url: null});
const watch = {...says("Watch live", ""), type: "open_ark", text: null} as ArkCardAction;
const trial = says("Do a Trial", ASK);
const buttons = (captureId: string | null, actions: ArkCardAction[], onSend: ((text: string) => void) | null = () => undefined) => inChat(captureId, createElement(OrderOpenActions, {actions, onSend, hrefOf: () => "/ark"}));

test("the reason stands above \"Do a Trial\": now and with Trials, and the link says how much safer; one read for it and the map", async () => {
    const id = card();
    assert.equal(await answered(id, {ok: true, around: null, around_reason: "no_map", survival: SURVIVAL}), 1);
    const html = buttons(id, [watch, trial]);
    assert.equal(plain(html), "Chance of reaching old age: around 21% Keep doing Trials: around 76% Watch live Do a Trial \u00b7 29% safer");
    assert.match(html, /<p class="[^"]*text-primary-400[^"]*">Keep doing Trials/, "the second in the accent");
    assert.match(html, /color:#FF6B5E/, "the heart in the panel's own colour for 21%");
    assert.match(map(id, true), /data-testid="order-around-panel"/, "the map draws from the same read");
    // Both ask through the one shared read, by the same card and language.
    for (const file of ["order-around-toggle", "order-open-actions"]) {
        const source = readFileSync(`src/components/ask-animaldex/${file}.tsx`, "utf8");
        assert.match(source, /const locale = useShellLocale\(\);/);
        assert.doesNotMatch(source, /fetch\(/);
    }
});

test("no read, no survival block or a Trial that no longer counts: today's plain link and no made-up number", async () => {
    const today = "Watch live Do a Trial";
    assert.equal(plain(buttons(card(), [watch, trial])), today, "while it is read");
    assert.equal(plain(buttons(null, [watch, trial])), today);
    for (const answer of [{ok: false}, {ok: true, survival: null}, {ok: true, survival: {...SURVIVAL, trial_counts: false}}]) {
        const id = card();
        await answered(id, answer);
        assert.equal(plain(buttons(id, [watch, trial])), today);
    }
    // No Trial on the card: no reason. A chat that cannot send: neither.
    const id = card();
    await answered(id, {ok: true, survival: SURVIVAL});
    assert.equal(plain(buttons(id, [watch])), "Watch live");
    assert.equal(plain(buttons(id, [watch, trial], null)), "Watch live");
    assert.equal(buttons(id, []), "");
});

test("which button is the Trial: the one with the read's own words, or the only one that says anything", () => {
    const hide = says("Hide", "Hide from the lion");
    assert.equal(orderTrialAction([watch, trial]), trial);
    assert.equal(orderTrialAction([hide, trial], ASK), trial);
    assert.equal(orderTrialAction([hide, trial]), null);
    assert.equal(orderTrialAction([watch]), null);
});

test("the two lines only from 2 points of difference; never 0 or 100; the language's own colon", () => {
    const survival = (old_age: unknown) => decodeArkSurvival({...SURVIVAL, old_age}) as ArkSurvival;
    const lines = (old_age: unknown, words = MATCH_WORDS_EN) => arkTrialReason(survival(old_age), words, "en")?.lines ?? null;
    assert.deepEqual(lines({now: 0.004, habit: 0.996}), {now: "Chance of reaching old age: under 1%", habit: "Keep doing Trials: over 99%", tone: "bad"});
    assert.ok(lines({now: 0.21, habit: 0.23}));
    assert.equal(lines({now: 0.21, habit: 0.229}), null);
    for (const none of [null, {now: 0.21}, {borrowed: true}, {unknown: true}]) assert.equal(lines(none), null);
    // Without the lines the link still says what the server says.
    assert.equal(arkTrialReason(survival(null), MATCH_WORDS_EN, "en")?.button, "Do a Trial \u00b7 29% safer");
    assert.equal(arkTrialReason(null, MATCH_WORDS_EN, "en"), null);
    assert.equal(lines({now: 0.21, habit: 0.76}, {...MATCH_WORDS_EN, oldAgeTitle: "T", oldAgeHabit: "H\u00a0: {percent}"})?.now, "T\u00a0: around 21%");
    assert.equal(lines({now: 0.21, habit: 0.76}, {...MATCH_WORDS_EN, oldAgeTitle: "T", oldAgeHabit: "H\uFF1A{percent}"})?.now, "T\uFF1Aaround 21%");
});

test("the card asks for the map with the order as it stands now, so a hunter that comes near later opens it", () => {
    const raw = JSON.parse(readFileSync("src/lib/ark-cards/__fixtures__/order_on_it.json", "utf8")) as {order: Record<string, unknown>};
    const stakes = {title: "Right now", items: [{key: "danger", icon: "claw", text: "Lion nearby"}]};
    const later = decodeArkCard({...raw, order: {...raw.order, stakes}}) as ArkOrderCard;
    const html = renderToStaticMarkup(createElement(OrderCardView, {card: later, aroundSlot: (order) => (orderNamesHunter(order) ? "open for the lion" : "folded")}));
    assert.match(html, /open for the lion/);
});
