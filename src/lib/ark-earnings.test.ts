import assert from "node:assert/strict";
import test from "node:test";
import {arkEarnLine, decodeArkCaptureEarnings, decodeArkCaptureEarningsRows, isMissingArkEarningsFunction} from "@/lib/ark-earnings";
import {ARK_EARN_WORDS_EN} from "@/lib/ark-phase2-words";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const row = (o: Record<string, unknown> = {}) => ({capture_id: "AAAAAAAA-0000-4000-8000-000000000001", today_points: 5, week_points: 12, total_points: 40,
    last_reasons: [{kind: "alive", points: 1}, {kind: "ate", points: 2}, {kind: "escaped", points: 2}, {kind: "bogus", points: 9}], last_day: "2026-12-09", ...o});

test("P2: decode", () => {
    const e = decodeArkCaptureEarnings(row())!;
    assert.equal(e.captureId, "aaaaaaaa-0000-4000-8000-000000000001");
    assert.deepEqual(e.lastReasons.map((r) => r.kind), ["alive", "ate", "escaped"]);
    assert.equal(e.lastDay, "2026-12-09");
    assert.equal(decodeArkCaptureEarnings(null), null);
    assert.deepEqual(Object.keys(decodeArkCaptureEarningsRows([row(), row({capture_id: "other"})], ["aaaaaaaa-0000-4000-8000-000000000001"])), ["aaaaaaaa-0000-4000-8000-000000000001"]);
});

test("P2: the sheet's line", () => {
    const e = decodeArkCaptureEarnings(row())!;
    assert.equal(arkEarnLine(e, "wild", ARK_EARN_WORDS_EN, "en", NOW), "Earned 5 Power points today · it ate and it escaped a predator");
    assert.equal(arkEarnLine({...e, todayPoints: 1, lastReasons: [{kind: "alive", points: 1}]}, "wild", ARK_EARN_WORDS_EN, "en", NOW), "Earned 1 Power point today");
    assert.equal(arkEarnLine({...e, todayPoints: 0}, "wild", ARK_EARN_WORDS_EN, "en", NOW), ARK_EARN_WORDS_EN.earnsDaily);
    assert.equal(arkEarnLine({...e, lastDay: "2026-12-08"}, "wild", ARK_EARN_WORDS_EN, "en", NOW), "Earned 5 Power points today");
    // C34-LEVELS: kept animals earn the zoo's daily XP (the server's weights); without them, no line.
    assert.equal(arkEarnLine(e, "zoo", ARK_EARN_WORDS_EN, "en", NOW, {zoo_day: 2, wild_day_cap: 25}), "Zoo animals earn 2 XP a day. Wild ones earn up to 25.");
    assert.equal(arkEarnLine(e, "zoo", ARK_EARN_WORDS_EN, "en", NOW), null);
    assert.equal(arkEarnLine(e, null, ARK_EARN_WORDS_EN, "en", NOW), null);
    const ru = {...ARK_EARN_WORDS_EN, earnedToday: "Сегодня {n, plural, one {# очко} few {# очка} many {# очков} other {# очка}} силы"};
    assert.equal(arkEarnLine({...e, todayPoints: 5, lastReasons: []}, "wild", ru, "ru", NOW), "Сегодня 5 очков силы");
    assert.equal(arkEarnLine({...e, todayPoints: 2, lastReasons: []}, "wild", ru, "ru", NOW), "Сегодня 2 очка силы");
});

test("P2: a missing read hides the line", () => {
    assert.equal(isMissingArkEarningsFunction({code: "PGRST202"}), true);
    assert.equal(isMissingArkEarningsFunction({code: "XX000", message: "boom"}), false);
});
