import test from "node:test";
import assert from "node:assert/strict";
import {ARK_LIFE_WORDS_EN, type ArkCaptureLife} from "@/lib/ark-capture-lives";
import {arkAgeExplainText, arkDaysPerRealDayRounded, arkLifeRank, arkSheetLines, decodeArkCapturePlace, decodeArkCapturePlaces, isMissingArkPlaceFunction, sortByArkLife} from "@/lib/ark-capture-place";
import {arkAgeExplainLine} from "@/lib/ark-time-left-dom";

const ID = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const ANIMAL = "0b7c2b9e-2222-4a6b-8c3d-0123456789ab";
// A production row (read-only, 2026-12-09), the shape S7 returns.
const ZOO_ROW = {capture_id: ID, animal_id: ANIMAL, place: "zoo", area: "zoo", not_aboard_reason: null, detail: null, upkeep_credits: 8, upkeep_free_days: 7,
    upkeep_period_days: 30, upkeep_due_at: "2026-12-11 09:17:12.074055+00", upkeep_renews: false, restore_credits: null, release_credits: 15,
    release_available: false, release_reasons: ["not_now", "predators_full"], pro: false, ark_days_per_real_day: "26.0714285714285714"};

const life = (over: Partial<ArkCaptureLife>): ArkCaptureLife => ({
    captureId: ID, animalId: ANIMAL, status: "alive", hearts: 3, heartsMax: 3, arkDayAge: 800, diedAt: null, deathKind: null, killerName: null,
    revivableByHeart: false, reviveCostCredits: 5, recatchEligible: false, recatchReason: "not_gone", revivedAt: null, revivedBy: null,
    revivedByCaptureId: null, revivedByCapturedAt: null, recoverCause: null, returnsAt: null, speciesProfileId: null, ...over
});

test("S7 rows decode, with the clock as a number; junk and others' ids are dropped", () => {
    const place = decodeArkCapturePlace(ZOO_ROW);
    assert.ok(place);
    assert.equal(place.place, "zoo");
    assert.equal(place.releaseCredits, 15);
    assert.deepEqual(place.releaseReasons, ["not_now", "predators_full"]);
    assert.equal(Math.round(place.arkDaysPerRealDay), 26);
    assert.equal(decodeArkCapturePlace({capture_id: "nope"}), null);
    assert.deepEqual(Object.keys(decodeArkCapturePlaces([ZOO_ROW, {...ZOO_ROW, capture_id: ANIMAL}], [ID])), [ID]);
    assert.equal(decodeArkCapturePlace({...ZOO_ROW, not_aboard_reason: "something_new"})?.notAboardReason, "unknown");
});

test("the sheet: zoo upkeep and the leaving date; wild; Pro", () => {
    const place = decodeArkCapturePlace(ZOO_ROW)!;
    const now = Date.parse("2026-12-09T12:00:00Z");
    const zoo = arkSheetLines(life({}), place, ARK_LIFE_WORDS_EN, "en", now);
    assert.equal(zoo.place?.title, ARK_LIFE_WORDS_EN.placeZoo);
    assert.equal(zoo.upkeep[0], "Upkeep: 8 Credits every 30 days, after 7 free days.");
    assert.match(zoo.upkeep[1], /leaves the Ark on Dec 11 /);
    assert.equal(zoo.age, "2 years old");
    const wild = arkSheetLines(life({}), {...place, place: "wild", area: null, upkeepCredits: null}, ARK_LIFE_WORDS_EN, "en", now);
    assert.equal(wild.place?.body, ARK_LIFE_WORDS_EN.placeWildBody);
    assert.deepEqual(wild.upkeep, []);
    const pro = arkSheetLines(life({}), {...place, pro: true, upkeepCredits: 0, upkeepDueAt: null}, ARK_LIFE_WORDS_EN, "en", now);
    assert.deepEqual(pro.upkeep, [ARK_LIFE_WORDS_EN.upkeepPro]);
    assert.equal(arkSheetLines(life({}), {...place, area: "house"}, ARK_LIFE_WORDS_EN, "en", now).place?.title, ARK_LIFE_WORDS_EN.placeHome);
});

test("the sheet: not aboard says why and what to do; without S7, S1's lines only", () => {
    const base = decodeArkCapturePlace({...ZOO_ROW, place: null, area: null, upkeep_credits: null, release_credits: null})!;
    const off = life({status: "not_aboard", arkDayAge: null});
    assert.deepEqual([arkSheetLines(off, {...base, notAboardReason: "upkeep_lapsed", restoreCredits: 8}, ARK_LIFE_WORDS_EN, "en").action], ["restore"]);
    assert.equal(arkSheetLines(off, {...base, notAboardReason: "pair_full"}, ARK_LIFE_WORDS_EN, "en").action, "catch_other");
    assert.equal(arkSheetLines(off, {...base, notAboardReason: "no_model"}, ARK_LIFE_WORDS_EN, "en").action, null);
    assert.equal(arkSheetLines(off, {...base, notAboardReason: "released_never"}, ARK_LIFE_WORDS_EN, "en").why, ARK_LIFE_WORDS_EN.whyNever);
    const bare = arkSheetLines(off, null, ARK_LIFE_WORDS_EN, "en");
    assert.equal(bare.why, ARK_LIFE_WORDS_EN.whyUnknown);
    assert.equal(bare.action, null);
    assert.equal(arkSheetLines(life({status: "gone"}), null, ARK_LIFE_WORDS_EN, "en").age, null);
});

test("R12: the Ark's clock in one line, from the server or the engine's constant", () => {
    assert.equal(arkDaysPerRealDayRounded(null), 26);
    assert.equal(arkAgeExplainText(ARK_LIFE_WORDS_EN, null), "The Ark runs faster than real life: one real day is about 26 Ark days, so animals live whole lives in weeks.");
    assert.match(arkAgeExplainLine(null), /about 26 Ark days/);
    assert.match(arkAgeExplainLine({ageExplain: "Satu hari nyata = {n} hari Ark."}), /^Satu hari nyata = 26 hari Ark\.$/);
});

test("R3: My animals order: alive, recovering, gone, not aboard, unread; newest first within each", () => {
    const items = [{id: "a", s: "gone"}, {id: "b", s: undefined}, {id: "c", s: "alive"}, {id: "d", s: "not_aboard"}, {id: "e", s: "recovering"}, {id: "f", s: "alive"}] as const;
    assert.deepEqual(sortByArkLife(items, (item) => item.s).map((item) => item.id), ["c", "f", "e", "a", "d", "b"]);
    assert.equal(arkLifeRank(null), 4);
});

test("missing function is recognised (PGRST202)", () => {
    assert.ok(isMissingArkPlaceFunction({code: "PGRST202", message: "Could not find the function public.ark_capture_place_v1"}));
    assert.ok(!isMissingArkPlaceFunction({code: "57014", message: "timeout"}));
});
