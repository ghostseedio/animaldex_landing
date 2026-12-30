import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {creditTransactionDelta, creditTransactionLabel, decodeCreditTransactions, type CreditTransaction} from "@/lib/credit-history";
import {creditReasonWords} from "@/lib/credit-reason-words";

const row = (delta: number, reason: string, metadata: CreditTransaction["metadata"] = null): CreditTransaction => ({id: "x", delta, reason, createdAt: "2026-11-06T00:00:00Z", metadata});

test("credit history lines read as iOS words them", () => {
    assert.equal(creditTransactionLabel(row(25, "purchase", {product_code: "purchase_25"})), "Purchased 25 credits");
    assert.equal(creditTransactionLabel(row(0, "purchase", {product_code: "pro_annual"})), "AnimalDex Pro");
    assert.equal(creditTransactionLabel(row(-2, "analysis")), "Scan");
    assert.equal(creditTransactionLabel(row(2, "analysis")), "Scan credit returned");
    assert.equal(creditTransactionLabel(row(5, "grant", {action: "mission_reward", mission_title: "First catch"})), "First catch");
    assert.equal(creditTransactionLabel(row(1, "grant", {action: "wild_unique_species_credit"})), "First wild capture");
    assert.equal(creditTransactionLabel(row(-1, "adjustment", {action: "stat_boost", stat: "top_speed"})), "Trained Top Speed");
    assert.equal(creditTransactionLabel(row(-1, "adjustment", {action: "animal_chat_message"})), "Animal chat");
    assert.equal(creditTransactionLabel(row(-3, "adjustment", {action: "capture_gift"})), "Sent a Gift");
    assert.equal(creditTransactionLabel(row(-5, "other", {action: "heart_heal"})), "Hearts");
    assert.equal(creditTransactionLabel(row(-4, "mystery")), "Credits used");
});

test("a movement says its reason, not \"Adjustment\" or \"Bonus granted\"", () => {
    const reasons: [number, string, string, string][] = [
        [10, "grant", "holiday_gift", "Holiday gift"],
        [2, "refund", "scan_analysis_refund", "Scan credit returned"],
        [40, "grant", "pro_monthly_credits", "Monthly Pro Credits"],
        [5, "grant", "ark_survival", "Earned in the Ark"],
        [-8, "adjustment", "ark_upkeep", "Zoo upkeep"],
        [-3, "adjustment", "ark_revive", "Hearts"],
        [-5, "adjustment", "wildlife_guide_purchase", "Bought a Wildlife Guide"],
        [5, "grant", "wildlife_guide_refund", "Wildlife Guide refunded"],
        [-1, "adjustment", "balance_reconciliation", "Balance corrected"],
        [-25, "refund", "app_store_refund", "Purchase refunded by the store"],
        [1, "grant", "debate_win", "Debate won"]
    ];
    for (const [delta, reason, action, line] of reasons) assert.equal(creditTransactionLabel(row(delta, reason, {action})), line, action);
    // One that is new to this page still says what kind it is.
    assert.equal(creditTransactionLabel(row(3, "grant", {action: "something_new"})), "Bonus granted");
    assert.equal(creditTransactionLabel(row(-3, "adjustment", {action: "something_new"})), "Adjustment");
});

test("the lines are in the reader's language", () => {
    const indonesian = creditReasonWords((JSON.parse(readFileSync("src/data/locales/id.json", "utf8")) as Record<string, unknown>).appCreditReasons);
    assert.equal(creditTransactionLabel(row(10, "grant", {action: "holiday_gift"}), indonesian), "Hadiah liburan");
    assert.equal(creditTransactionLabel(row(-1, "adjustment", {action: "stat_boost", stat: "top_speed"}), indonesian), "Melatih Top Speed");
    assert.equal(creditReasonWords(null).refund, "Refund");
});

test("the amount is signed, and a Pro purchase reads PRO", () => {
    assert.equal(creditTransactionDelta(row(25, "purchase")), "+25");
    assert.equal(creditTransactionDelta(row(-2, "analysis")), "-2");
    assert.equal(creditTransactionDelta(row(0, "purchase", {product_code: "pro_upgrade"})), "PRO");
});

test("rows without an id, a number or a date are dropped", () => {
    const decoded = decodeCreditTransactions([
        {id: "a", delta: 3, reason: "grant", created_at: "2026-11-06T00:00:00Z", metadata: {action: "signup_starter"}},
        {id: "b", delta: "x", reason: "grant", created_at: "2026-11-06T00:00:00Z"},
        {delta: 1, created_at: "2026-11-06T00:00:00Z"},
        null
    ]);
    assert.equal(decoded.length, 1);
    assert.equal(creditTransactionLabel(decoded[0]), "Starter credits");
});
