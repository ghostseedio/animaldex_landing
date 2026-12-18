import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {decodeArkCard, decodeArkCards, decodeArkCardsResponse, storedArkCards, threadArkCards} from "@/lib/ark-cards/decode";
import {OrderCardView} from "@/components/ask-animaldex/order-card";
import {ArkCircleBands, ArkCircleLink} from "@/components/ark/ark-circle";
import ArkCircleBand from "@/components/ark/ark-circle-band";
import {NeedsSheet, NeedsStrip} from "@/components/companions/bond-needs";
import {ArkReturnStack} from "@/components/ark/ark-return-stack";
import ArkStoryCardView from "@/components/ask-animaldex/ark-story-card";
import type {ArkCard} from "@/lib/ark-cards/types";

// A card that arrives in a shape nobody planned for (a field null, missing, the wrong type, a list where there is a word)
// must decode to a card that draws, or to nothing: never an exception, because an exception during a render takes the whole
// chat page down ("Application error: a client-side exception has occurred"). Every golden fixture, with every field in turn
// replaced by every odd value, decoded and drawn by the component of its variant.

const DIR = path.join(process.cwd(), "src/lib/ark-cards/__fixtures__");
const noop = () => undefined;

const ODD: Array<{label: string; value: unknown}> = [
    {label: "null", value: null},
    {label: "removed", value: undefined},
    {label: "zero", value: 0},
    {label: "negative", value: -1},
    {label: "huge", value: 1e15},
    {label: "NaN-ish text", value: "NaN"},
    {label: "empty text", value: ""},
    {label: "text", value: "x"},
    {label: "true", value: true},
    {label: "empty list", value: []},
    {label: "list of null", value: [null]},
    {label: "empty object", value: {}},
    {label: "object of null", value: {a: null}}
];

type Path = Array<string | number>;

function paths(value: unknown, at: Path = [], out: Path[] = []): Path[] {
    out.push(at);
    if (Array.isArray(value)) value.forEach((item, index) => paths(item, [...at, index], out));
    else if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) paths(item, [...at, key], out);
    return out;
}

function mutate(root: unknown, at: Path, replacement: unknown): unknown {
    if (at.length === 0) return replacement;
    const copy = structuredClone(root) as any;
    let node = copy;
    for (const key of at.slice(0, -1)) node = node[key];
    const last = at[at.length - 1];
    if (replacement === undefined) {
        if (Array.isArray(node)) node.splice(Number(last), 1);
        else delete node[last];
    } else node[last] = replacement;
    return copy;
}

const NOW = Date.parse("2026-12-18T10:00:00Z");

/** Draws one decoded card the way the chat does, in each of its states. */
function draw(card: ArkCard): void {
    switch (card.variant) {
        case "order":
            for (const net of ["ok", "offline", "error"] as const) {
                renderToStaticMarkup(createElement(OrderCardView, {card, now: NOW, net, replaysOn: true, onSend: noop, onShare: noop, onOpenReplay: noop, onRetry: noop}));
                renderToStaticMarkup(createElement(OrderCardView, {card, now: NOW + 3_600_000, net, replaysOn: true, replayOpen: false, onSend: noop}));
            }
            break;
        case "circle":
            renderToStaticMarkup(createElement(ArkCircleBands, {card, animalName: "Luna", now: NOW}));
            renderToStaticMarkup(createElement(ArkCircleBands, {card, animalName: "Luna", now: NOW, saved: true, onTalk: noop}));
            renderToStaticMarkup(createElement(ArkCircleBand, {card, load: "ok", saved: false, available: true, animalName: "Luna", expanded: false, onToggle: noop, onRetry: noop}));
            renderToStaticMarkup(createElement(ArkCircleBand, {card, load: "ok", saved: true, available: true, animalName: "Luna", expanded: true, onToggle: noop, onRetry: noop, onTalk: noop}));
            break;
        case "circle_link":
            renderToStaticMarkup(createElement(ArkCircleLink, {card, onOpen: noop}));
            renderToStaticMarkup(createElement(ArkCircleLink, {card, onOpen: null}));
            break;
        case "needs":
            renderToStaticMarkup(createElement(NeedsStrip, {card, open: false, onToggle: noop}));
            renderToStaticMarkup(createElement(NeedsSheet, {card, now: NOW, onTalk: noop}));
            break;
        case "return_stack":
            for (let startAt = 0; startAt <= card.items.length; startAt += 1) {
                renderToStaticMarkup(createElement(ArkReturnStack, {card, name: "Luna", onSeen: noop, onClose: noop, onTalk: noop, now: NOW, startAt}));
            }
            break;
        default:
            renderToStaticMarkup(createElement(ArkStoryCardView, {card, replaysOn: true, handlers: {onSend: noop, onLetDecide: noop, onOpenCircle: noop, onTalk: noop, arkHref: () => "/ark"}}));
            renderToStaticMarkup(createElement(ArkStoryCardView, {card, replaysOn: false, handlers: {}}));
    }
}

/** The card payload inside a fixture: a card itself, an RPC answer's `card`, or a done event's `cards`. */
function cardsIn(fixture: any): unknown[] {
    if (Array.isArray(fixture?.cards)) return fixture.cards;
    if (fixture?.card && typeof fixture.card === "object") return [fixture.card];
    if (fixture?.variant) return [fixture];
    return [];
}

const FIXTURES = readdirSync(DIR).filter((name) => name.endsWith(".json") && !name.startsWith("_")).sort();

for (const name of FIXTURES) {
    const fixture = JSON.parse(readFileSync(path.join(DIR, name), "utf8"));
    const cards = cardsIn(fixture);
    if (cards.length === 0) continue;
    test(`odd shapes never throw: ${name}`, () => {
        let drawn = 0;
        for (const [index, card] of cards.entries()) {
            for (const at of paths(card)) {
                for (const odd of ODD) {
                    const changed = mutate(card, at, odd.value);
                    const where = `${name} card ${index} at ${at.join(".") || "(root)"} -> ${odd.label}`;
                    let decoded: ArkCard | null = null;
                    assert.doesNotThrow(() => {
                        decoded = decodeArkCard(changed);
                    }, `decode: ${where}`);
                    assert.doesNotThrow(() => {
                        storedArkCards([changed]);
                        threadArkCards([changed]);
                        decodeArkCards([changed]);
                        decodeArkCardsResponse({ok: true, card: changed});
                        decodeArkCardsResponse({ok: true, cards: [changed]});
                    }, `stored/thread decode: ${where}`);
                    if (decoded) {
                        assert.doesNotThrow(() => draw(decoded!), `draw: ${where}`);
                        drawn += 1;
                    }
                }
            }
        }
        assert.ok(drawn > 0, `${name}: nothing was drawn`);
    });
}

test("odd whole answers never throw", () => {
    for (const odd of [null, undefined, 0, "", "x", [], [null], {}, {ok: true}, {ok: true, card: null}, {ok: true, cards: null}, {ok: true, cards: [null, 1, "x", [], {}]}, {ok: false}, {ok: false, code: 4}, [{ok: true, cards: []}]]) {
        assert.doesNotThrow(() => decodeArkCardsResponse(odd));
        assert.doesNotThrow(() => decodeArkCards(odd));
        assert.doesNotThrow(() => storedArkCards(odd));
        assert.doesNotThrow(() => threadArkCards(odd));
    }
});
