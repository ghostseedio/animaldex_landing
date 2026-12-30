import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import {decodeProfileLevelsSummary, PROFILE_34_WORDS_EN, profileNextAction, profileSummaryLine, profileViewsHalves} from "@/lib/profile-34";
import {guideShopLine, withdrawState} from "@/lib/shop-34";

test("C34-PROFILE words: the code's English is en.json's, and every bundle has every key", () => {
    assert.deepEqual(COMPANION_WORDS_EN.ark.profile34, PROFILE_34_WORDS_EN);
    const root = path.join(process.cwd(), "src/data/locales");
    const files = ["en.json", "id.json", ...["de", "ja", "ar", "zh-Hant"].map((lang) => `ark/${lang}.json`)];
    for (const file of files) {
        const words = JSON.parse(readFileSync(path.join(root, file), "utf8")).companions.ark.profile34 as Record<string, string>;
        assert.deepEqual(Object.keys(words).sort(), Object.keys(PROFILE_34_WORDS_EN).sort(), file);
    }
});

test("S-P1 decodes, with the Trials split only when the server sends it; anything else is null (the fallback)", () => {
    assert.deepEqual(decodeProfileLevelsSummary({cards: 4, highest_level: 3, cards_level_5_plus: 0, cards_level_10_plus: 0, total_xp: 40}), {
        cards: 4, highestLevel: 3, cardsLevel5Plus: 0, cardsLevel10Plus: 0, totalXp: 40, trials: null
    });
    assert.deepEqual(decodeProfileLevelsSummary({cards: 4, highest_level: 3, trials_done: 5, trials_worked: 3, trials_partly: 1, trials_didnt_work: 1})?.trials, {done: 5, worked: 3, partly: 1, didntWork: 1});
    assert.equal(decodeProfileLevelsSummary(null), null);
    assert.equal(decodeProfileLevelsSummary({cards: "x"}), null);
});

test("the summary line drops zero parts except animals", () => {
    assert.equal(profileSummaryLine(PROFILE_34_WORDS_EN, {animals: 0, alive: 0, powers: null}, "en"), "0 animals");
    assert.equal(profileSummaryLine(PROFILE_34_WORDS_EN, {animals: 1, alive: 1, powers: 2}, "en"), "1 animal · 1 alive in the Ark · 2 lessons");
});

test("profile views: the week and the total are two halves in every language, so a phone shows both", () => {
    assert.deepEqual(profileViewsHalves(PROFILE_34_WORDS_EN, {week: "31", all: "1,480"}, "en"), {week: "31 this week", all: "1,480 in all"});
    const locales = path.join(process.cwd(), "src/data/locales");
    for (const file of ["en.json", "id.json", ...readdirSync(path.join(locales, "ark")).map((name) => `ark/${name}`)]) {
        const words = {...PROFILE_34_WORDS_EN, ...JSON.parse(readFileSync(path.join(locales, file), "utf8")).companions?.ark?.profile34};
        const {week, all} = profileViewsHalves(words, {week: "31", all: "1,480"}, "en");
        assert.ok(/31/.test(week) && all && /1,480/.test(all), file);
    }
});

test("one next action, own profile only: catch, then a Trial, then missions", () => {
    assert.equal(profileNextAction({isOwner: false, cards: 0, trialsDone: 0, hasTrialCard: false, hasMissions: true}), null);
    assert.equal(profileNextAction({isOwner: true, cards: 0, trialsDone: 0, hasTrialCard: false, hasMissions: true}), "catch");
    assert.equal(profileNextAction({isOwner: true, cards: 3, trialsDone: 0, hasTrialCard: true, hasMissions: true}), "trial");
    assert.equal(profileNextAction({isOwner: true, cards: 3, trialsDone: 2, hasTrialCard: true, hasMissions: true}), "missions");
});

const W = {nothing: "Nothing to withdraw yet.", minimum: "Minimum payout is {amount}.", notYet: "Payouts aren't open for your account yet."};
const corridor = {id: "c1", countryCode: "ID", currencyCode: "USD", enabledForSetup: true, minimumPayoutAmountMinor: 2000};

test("Withdraw: nothing available, under the corridor's minimum, the server's blocker, set up, or request", () => {
    assert.deepEqual(withdrawState({availableMinor: 0, currency: "USD", setup: null, words: W}), {action: null, reason: W.nothing});
    const done = {setupComplete: true, payoutsEnabled: true, canWithdraw: true, destinationCountry: "ID", destinationCurrency: "USD", corridors: [corridor]};
    assert.deepEqual(withdrawState({availableMinor: 1500, currency: "USD", setup: done, words: W}), {action: null, reason: "Minimum payout is $20.00."});
    assert.deepEqual(withdrawState({availableMinor: 2500, currency: "USD", setup: done, words: W}), {action: "request", reason: null});
    assert.deepEqual(withdrawState({availableMinor: 2500, currency: "USD", setup: {...done, canWithdraw: false, blockerTitle: "Your account is under review."}, words: W}), {action: null, reason: "Your account is under review."});
    assert.deepEqual(withdrawState({availableMinor: 2500, currency: "USD", setup: {setupProviderReady: true, corridors: [corridor]}, words: W}), {action: "setup", reason: null});
    assert.deepEqual(withdrawState({availableMinor: 2500, currency: "USD", setup: {setupProviderReady: false, blockerTitle: "Add a payout method"}, words: W}), {action: null, reason: W.notYet});
});

test("a guide's shop line: a price only while guide_sales is on and it is public", () => {
    const base = {amountMinor: 499, currencyCode: "USD", words: {forSale: "For sale · {price}", notForSale: "Not for sale", salesPaused: "Sales paused"}, price: (minor: number) => `$${(minor / 100).toFixed(2)}`};
    assert.equal(guideShopLine({...base, statusKey: "public", statusLabel: "Public", guideSales: true}), "For sale · $4.99");
    assert.equal(guideShopLine({...base, statusKey: "public", statusLabel: "Public", guideSales: false}), "Public");
    assert.equal(guideShopLine({...base, statusKey: "salesPaused", statusLabel: "Sales paused", guideSales: true}), "Sales paused");
    assert.equal(guideShopLine({...base, statusKey: "writing", statusLabel: "Writing", guideSales: true}), "Writing");
});
