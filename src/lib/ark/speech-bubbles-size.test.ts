import assert from "node:assert/strict";
import test from "node:test";
import {speechTextWidth} from "@/ark-scene/speech-bubbles";

// The card around the text adds 30 px (14 padding + 1 border each side); the layer clips at the view's edge, so the card
// plus a 10 px margin each side must fit.
const CARD = 30;

test("a bubble's text is 252 px at most, on any view", () => {
    for (const view of [320, 360, 390, 430, 768, 1280, 2560]) assert.ok(speechTextWidth(view) <= 252, `${view}`);
    assert.equal(speechTextWidth(1280), 252);
});

test("the card always fits inside the view with its margin", () => {
    for (const view of [280, 320, 360, 375, 390, 430, 600, 768]) {
        const text = speechTextWidth(view);
        assert.ok(text + CARD + 20 <= view || text === 72, `${view}: ${text}`);
    }
});

test("a narrow view still gets a readable column", () => {
    assert.ok(speechTextWidth(200) >= 72);
    assert.equal(speechTextWidth(0), 72);
});

test("it never grows when the view shrinks", () => {
    let last = Infinity;
    for (let view = 1200; view >= 200; view -= 25) {
        const text = speechTextWidth(view);
        assert.ok(text <= last, `${view}`);
        last = text;
    }
});
