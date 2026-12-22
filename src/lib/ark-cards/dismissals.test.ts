import assert from "node:assert/strict";
import test from "node:test";
import {ARK_CARD_DISMISSED_KEY, dismissArkCard, dismissedArkCards, isArkCardDismissed} from "@/lib/ark-cards/dismissals";

function memory() {
    const data = new Map<string, string>();
    return {getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value)};
}

test("a closed card stays closed: remembered once, newest last, the last 200 kept", () => {
    const store = memory();
    assert.equal(isArkCardDismissed(store, "card-1"), false);
    dismissArkCard(store, "card-1");
    dismissArkCard(store, "card-1");
    assert.deepEqual(dismissedArkCards(store), ["card-1"]);
    assert.equal(isArkCardDismissed(store, "card-1"), true);
    for (let index = 0; index < 250; index += 1) dismissArkCard(store, `c${index}`);
    const kept = dismissedArkCards(store);
    assert.equal(kept.length, 200);
    assert.equal(kept[kept.length - 1], "c249");
    assert.equal(isArkCardDismissed(store, "card-1"), false);
});

test("bad or missing storage reads as none and never throws", () => {
    assert.deepEqual(dismissedArkCards(null), []);
    const bad = {getItem: () => "{not json", setItem: () => { throw new Error("full"); }};
    assert.deepEqual(dismissedArkCards(bad), []);
    assert.doesNotThrow(() => dismissArkCard(bad, "x"));
    const wrong = memory();
    wrong.setItem(ARK_CARD_DISMISSED_KEY, JSON.stringify({a: 1}));
    assert.deepEqual(dismissedArkCards(wrong), []);
});
