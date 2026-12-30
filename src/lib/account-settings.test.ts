import assert from "node:assert/strict";
import test from "node:test";
import {
    accountStandingFooter,
    accountStandingStatusLine,
    accountStandingValue,
    convertFromUsd,
    decodeAccountStanding,
    decodeRecordPrivacy,
    normalizeLocationVisibility,
    passwordChangeFootnote,
    passwordChangeProblem,
    PUSH_PREFERENCE_ROWS,
    recordPrivacySummary,
    resolveDisplayCurrency,
    signInMethodLabels
} from "@/lib/account-settings";
import {SETTINGS_WORDS_EN} from "@/lib/settings-words";

test("sign-in methods read as iOS words them, once each", () => {
    assert.deepEqual(signInMethodLabels(["email", "google", "email", "apple"]), ["Email and password", "Google", "Sign in with Apple"]);
    assert.deepEqual(signInMethodLabels(["twitter", "azure"]), ["X", "Microsoft"]);
    assert.match(passwordChangeFootnote(["Sign in with Apple"]), /^This account uses Sign in with Apple/);
});

test("a password change is refused before it reaches the server when it cannot work", () => {
    assert.equal(passwordChangeProblem({current: "", next: "abcdefgh", confirm: "abcdefgh"}), "Enter your current password.");
    assert.match(passwordChangeProblem({current: "x", next: "short", confirm: "short"}) ?? "", /8–128/);
    assert.equal(passwordChangeProblem({current: "x", next: "abcdefgh", confirm: "abcdefgX"}), "New passwords don’t match.");
    assert.equal(passwordChangeProblem({current: "abcdefgh", next: "abcdefgh", confirm: "abcdefgh"}), "New password must be different from your current password.");
    assert.equal(passwordChangeProblem({current: "old-one", next: "abcdefgh", confirm: "abcdefgh"}), null);
});

test("account standing decodes the RPC and words each state", () => {
    const standing = decodeAccountStanding({standing: "at_risk", strikeCount: 1, maxStrikes: 3, strikes: [{id: "a", reason: "Fake location", createdAt: "2026-10-01T00:00:00Z"}]});
    assert.equal(accountStandingValue(standing), "1 of 3 strikes");
    assert.match(accountStandingFooter(standing), /Three strikes suspend/);
    assert.equal(accountStandingValue(decodeAccountStanding(null)), "Good standing");
    assert.equal(accountStandingFooter(decodeAccountStanding({standing: "suspended"})), "This account is suspended.");
});

test("location privacy falls back safely", () => {
    assert.equal(normalizeLocationVisibility("friends"), "friends");
    assert.equal(normalizeLocationVisibility("nobody"), "everyone");
});

test("display currency follows the iOS reference rates", () => {
    assert.equal(resolveDisplayCurrency("system", "GBP"), "GBP");
    assert.equal(resolveDisplayCurrency("eur", "GBP"), "EUR");
    assert.equal(resolveDisplayCurrency("XYZ", "XYZ"), "USD");
    assert.equal(convertFromUsd(100, "USD"), 100);
    assert.ok(Math.abs((convertFromUsd(117.33, "EUR") ?? 0) - 100) < 1e-9);
});

test("record privacy reads one audience as itself and a mix as Custom (iOS playRecordPrivacySummary)", () => {
    const all = decodeRecordPrivacy({powers_visibility: "friends", trials_visibility: "friends", battles_visibility: "friends"});
    assert.equal(recordPrivacySummary(all), "Friends");
    assert.equal(recordPrivacySummary(decodeRecordPrivacy({powers_visibility: "private", trials_visibility: "everyone"})), "Custom");
    assert.equal(recordPrivacySummary(decodeRecordPrivacy(null)), "Everyone");
});

test("alert types are iOS's four, Animal messages after Messages, no Credits", () => {
    assert.deepEqual(PUSH_PREFERENCE_ROWS.map((row) => row.title), ["Your captures", "Activity", "Messages", "Animal messages", "Your animals on the Ark"]);
});

test("every alert type has its words in the list that is translated", () => {
    // A row without them stayed English for everybody ("Your animals on the Ark" on the Indonesian page).
    for (const row of PUSH_PREFERENCE_ROWS) {
        const key = `push${row.id.charAt(0).toUpperCase()}${row.id.slice(1)}`;
        const words = SETTINGS_WORDS_EN as unknown as Record<string, string>;
        assert.deepEqual([words[key], words[`${key}Note`]], [row.title, row.subtitle], row.id);
    }
});

test("account standing says what iOS says, and keeps removed strikes apart", () => {
    assert.equal(accountStandingStatusLine(decodeAccountStanding(null)), "No strikes. Keep capturing real animals with your own camera.");
    assert.equal(accountStandingStatusLine(decodeAccountStanding({standing: "at_risk", strikeCount: 1, maxStrikes: 3})), "Two more strikes suspend your account.");
    assert.equal(accountStandingStatusLine(decodeAccountStanding({standing: "at_risk", strikeCount: 2, maxStrikes: 3})), "One more strike suspends your account.");
    assert.equal(accountStandingStatusLine(decodeAccountStanding({standing: "suspended", strikeCount: 3})), "New captures can't be identified while the account is suspended.");
    const standing = decodeAccountStanding({standing: "good", strikes: [], removedStrikes: [{id: "r", reason: "Screen photo", createdAt: "2026-10-01T00:00:00Z"}]});
    assert.equal(standing.strikes.length, 0);
    assert.equal(standing.removedStrikes.length, 1);
});
