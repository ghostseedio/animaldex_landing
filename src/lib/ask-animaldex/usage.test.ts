import assert from "node:assert/strict";
import test from "node:test";
import {
    creditsLevel,
    fractionLeft,
    lowMessages,
    messagesLevel,
    resetIn,
    usageChipText,
    usageCost,
    usageLevel,
    usageRingLabel,
    usageWarning,
    usedFraction
} from "./usage";

test("the warning line is a fifth of the day, never under three", () => {
    assert.equal(lowMessages(30), 6);
    assert.equal(lowMessages(10), 3);
    assert.equal(lowMessages(100), 20);
    assert.equal(lowMessages(5), 3);
});

test("messages warn before they run out", () => {
    assert.equal(messagesLevel(18, 30), "calm");
    assert.equal(messagesLevel(6, 30), "low");
    assert.equal(messagesLevel(1, 30), "low");
    assert.equal(messagesLevel(0, 30), "out");
    assert.equal(messagesLevel(3, 10), "low");
    assert.equal(messagesLevel(4, 10), "calm");
    assert.equal(messagesLevel(21, 100), "calm");
    assert.equal(messagesLevel(20, 100), "low");
});

test("a small balance warns and an empty one only when it matters", () => {
    assert.equal(creditsLevel(12, false), "calm");
    assert.equal(creditsLevel(3, false), "low");
    assert.equal(creditsLevel(0, false), "calm");
    assert.equal(creditsLevel(0, true), "out");
    assert.equal(creditsLevel(null, true), "calm");
});

test("the chip takes the worst of the two", () => {
    assert.equal(usageLevel(12, {remaining: 18, limit: 30}), "calm");
    assert.equal(usageLevel(12, {remaining: 4, limit: 30}), "low");
    assert.equal(usageLevel(2, {remaining: 18, limit: 30}), "low");
    // A used-up day that Credits can still carry is a warning, not a wall.
    assert.equal(usageLevel(12, {remaining: 0, limit: 30}), "low");
    assert.equal(usageLevel(0, {remaining: 0, limit: 30}), "out");
    assert.equal(usageLevel(null, null), "calm");
});

test("the warning names the worst thing once", () => {
    assert.equal(usageWarning(12, {remaining: 18, limit: 30}), null);
    assert.equal(usageWarning(12, {remaining: 3, limit: 30}), "lowMessages");
    assert.equal(usageWarning(2, {remaining: 18, limit: 30}), "lowCredits");
    assert.equal(usageWarning(12, {remaining: 0, limit: 30}), "usedUp");
    assert.equal(usageWarning(0, {remaining: 0, limit: 30}), "outCredits");
    assert.equal(usageWarning(0, {remaining: 18, limit: 30}), null);
});

test("the chip reads credits then messages, either alone", () => {
    assert.equal(usageChipText({credits: "12 Credits", messages: "18 of 30 messages left today"}), "12 Credits · 18 of 30 messages left today");
    assert.equal(usageChipText({credits: null, messages: "18 of 30 messages left today"}), "18 of 30 messages left today");
    assert.equal(usageChipText({credits: "1 Credit", messages: null}), "1 Credit");
    assert.equal(usageChipText({credits: null, messages: null}), null);
});

test("a spending button says what it costs before it is pressed", () => {
    assert.deepEqual(usageCost({remaining: 18}, 1, false), {kind: "message"});
    assert.deepEqual(usageCost({remaining: 0}, 2, false), {kind: "credits", cost: 2});
    assert.deepEqual(usageCost({remaining: 5}, 2, true), {kind: "credits", cost: 2});
    assert.equal(usageCost({remaining: 0}, null, false), null);
    assert.equal(usageCost(null, null, false), null);
});

test("the bar holds the share left", () => {
    assert.equal(fractionLeft(15, 30), 0.5);
    assert.equal(fractionLeft(99, 30), 1);
    assert.equal(fractionLeft(-1, 30), 0);
    assert.equal(fractionLeft(5, 0), 0);
});

test("the reset reads hours and minutes, and nothing once past", () => {
    const now = Date.parse("2026-12-21T18:48:00Z");
    assert.deepEqual(resetIn("2026-12-22T00:00:00+00:00", now), {hours: 5, minutes: 12});
    assert.deepEqual(resetIn("2026-12-21T19:10:00Z", now), {hours: 0, minutes: 22});
    assert.equal(resetIn("2026-12-21T18:00:00Z", now), null);
    assert.equal(resetIn(null, now), null);
    assert.equal(resetIn("soon", now), null);
});

test("the ring fills as the day is used and speaks messages first", () => {
    assert.equal(usedFraction(30, 30), 0);
    assert.equal(usedFraction(15, 30), 0.5);
    assert.equal(usedFraction(0, 30), 1);
    assert.equal(usedFraction(5, 0), 1);
    assert.equal(usageRingLabel({credits: "12 Credits", messages: "18 of 30 messages left today"}), "18 of 30 messages left today · 12 Credits");
    assert.equal(usageRingLabel({credits: null, messages: "18 of 30 messages left today"}), "18 of 30 messages left today");
    assert.equal(usageRingLabel({credits: "1 Credit", messages: null}), "1 Credit");
    assert.equal(usageRingLabel({credits: null, messages: null}), null);
});
