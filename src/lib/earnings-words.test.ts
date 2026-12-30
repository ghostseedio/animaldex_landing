import test from "node:test";
import assert from "node:assert/strict";
import {earningStatusLabel, rewardReceiptLine} from "./earnings";
import {appMarketWords} from "./app-market-words";
import id from "@/data/locales/id.json";

/** Every state the database can give a reward or a payment (`creator_reward_user_facing_status`, the entry kinds' states). */
const STATES = ["pending", "available", "held", "paid", "adjustment", "reversed", "reversal", "under_review", "risk_review", "no_allocation", "not_eligible"];
const receipt = (status: string, amountMinor = 0) => ({status, amountMinor, currencyCode: "USD"});

test("every state has words of its own, in both languages, and never the database's", () => {
    const languages = [appMarketWords(null), appMarketWords((id as Record<string, unknown>).appMarket as Record<string, unknown>)];
    for (const words of languages) {
        for (const state of STATES) {
            const label = earningStatusLabel(state, words);
            assert.ok(label && label.length > 2, state);
            assert.doesNotMatch(label, /_/, state);
        }
    }
    assert.notEqual(earningStatusLabel("no_allocation", languages[0]), earningStatusLabel("no_allocation", languages[1]));
    assert.equal(earningStatusLabel("NO_ALLOCATION "), "No reward this period");
    // One this build does not know says nothing, rather than showing the word itself.
    assert.equal(earningStatusLabel("clawback_requested"), null);
});

test("a receipt says what became of the period, with an amount only where there is one", () => {
    assert.equal(rewardReceiptLine(receipt("no_allocation")), "No reward this period");
    assert.equal(rewardReceiptLine(receipt("not_eligible")), "Not eligible this period");
    assert.equal(rewardReceiptLine(receipt("available", 1250)), "Available · $12.50");
    assert.equal(rewardReceiptLine(receipt("paid", 500)), "Paid · $5.00");
    assert.equal(rewardReceiptLine(receipt("calculating")), "Being finalized · Not in Earnings yet");
    assert.equal(rewardReceiptLine(receipt("calculated", 900)), "Calculated · Not in Earnings yet");
    assert.equal(rewardReceiptLine(receipt("finalized")), "Reward confirmed · Not in Earnings yet");
    assert.equal(rewardReceiptLine(receipt("something_new", 700)), "$7.00");
});
