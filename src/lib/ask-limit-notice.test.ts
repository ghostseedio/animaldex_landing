import assert from "node:assert/strict";
import test from "node:test";

import {askLimitOffer, askVoiceOffer} from "@/lib/ask-animaldex/limit-notice";

const plain = {available: true, cost: 1, balance: 12};
const bundle = {...plain, messages_per_credit: 2, is_pro: false, eligible: true};

test("without the bundle fields the limit notice offers what it did before", () => {
    assert.deepEqual(askLimitOffer({isPro: false, reason: "daily_limit_reached", overflow: null}), {rate: null, offer: null, seePro: false, notice: false});
    assert.deepEqual(askLimitOffer({isPro: false, reason: undefined, overflow: plain}), {rate: null, offer: "continue", seePro: false, notice: true});
    assert.deepEqual(askLimitOffer({isPro: true, reason: undefined, overflow: {available: false, cost: 1, balance: 0}}), {rate: null, offer: "get", seePro: false, notice: true});
    // A free account short of Credits keeps the app panel.
    assert.equal(askLimitOffer({isPro: false, reason: "insufficient_credits", overflow: null}).notice, false);
});

test("a free account with Credits sees the bundle offer and See Pro", () => {
    assert.deepEqual(askLimitOffer({isPro: false, reason: "daily_limit_reached", overflow: bundle}), {rate: 2, offer: "continue", seePro: true, notice: true});
    assert.deepEqual(
        askLimitOffer({isPro: false, reason: "daily_limit_reached", overflow: {...bundle, available: false, balance: 0}}),
        {rate: 2, offer: "get", seePro: true, notice: true}
    );
});

test("Pro is never offered Pro, and an account that may not pay keeps the app panel", () => {
    assert.equal(askLimitOffer({isPro: true, reason: undefined, overflow: {...bundle, is_pro: true}}).seePro, false);
    assert.deepEqual(
        askLimitOffer({isPro: false, reason: "daily_limit_reached", overflow: {...bundle, available: false, eligible: false, requires_pro: true}}),
        {rate: 2, offer: null, seePro: false, notice: false}
    );
});

test("one message per Credit is not called a bundle", () => {
    assert.equal(askLimitOffer({isPro: false, reason: undefined, overflow: {...bundle, messages_per_credit: 1}}).rate, null);
});

test("spoken replies: use Credits, get Credits, or today's words", () => {
    assert.equal(askVoiceOffer(null), null);
    assert.deepEqual(askVoiceOffer({...plain, voice_per_credit: 2}), {offer: "use", rate: 2});
    assert.deepEqual(askVoiceOffer({...plain, available: false, eligible: true}), {offer: "get", rate: null});
    assert.equal(askVoiceOffer({...plain, available: false, eligible: false}), null);
});
