import test from "node:test";
import assert from "node:assert/strict";
import {ARK_LIFE_WORDS_EN, arkLifeTag, decodeArkCaptureLife} from "@/lib/ark-capture-lives";
import {
    arkIsReleased,
    arkPlaceTile,
    arkReleaseDetail,
    arkSheetLines,
    arkZooHome,
    decodeArkCapturePlace,
    type ArkCapturePlace
} from "@/lib/ark-capture-place";

/**
 * C34-LEVELS (web): "Alive · Zoo → Wild" for an animal released from the zoo (S7 v2 `released_at` / `released_from`), "Released
 * to the wild on {date}" in its sheet, and the zoo choices' states in the tag sheet (free week, kept, Pro, off).
 */

const ID = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const ANIMAL = "0b7c2b9e-2222-4a6b-8c3d-0123456789ab";
const NOW = Date.parse("2026-12-09T09:00:00Z");
const words = ARK_LIFE_WORDS_EN;

const life = decodeArkCaptureLife({capture_id: ID, animal_id: ANIMAL, status: "alive", hearts: 3, hearts_max: 3, ark_day_age: 800})!;

const zoo = (extra: Record<string, unknown> = {}): ArkCapturePlace => decodeArkCapturePlace({
    capture_id: ID, animal_id: ANIMAL, place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_free_days: 7, upkeep_period_days: 30,
    upkeep_due_at: "2026-12-16T09:00:00Z", upkeep_renews: false, release_credits: 0, release_available: true, release_reasons: [], pro: false, ...extra
})!;
const released = (extra: Record<string, unknown> = {}): ArkCapturePlace => decodeArkCapturePlace({
    capture_id: ID, animal_id: ANIMAL, place: "wild", area: null, release_credits: null, release_available: null, pro: false,
    released_at: "2026-12-08T12:00:00Z", released_from: "zoo", ...extra
})!;

test("ark_capture_place_v2: released_at and released_from are read, v1 rows have neither", () => {
    const place = released();
    assert.equal(place.releasedFrom, "zoo");
    assert.equal(place.releasedAt, "2026-12-08T12:00:00Z");
    assert.equal(arkIsReleased(place), true);
    // The route hands it on in camelCase: the same.
    assert.equal(decodeArkCapturePlace({captureId: ID, place: "wild", releasedAt: "2026-12-08T12:00:00Z", releasedFrom: "zoo"})?.releasedFrom, "zoo");
    const v1 = decodeArkCapturePlace({capture_id: ID, animal_id: ANIMAL, place: "wild"})!;
    assert.equal(v1.releasedFrom, null);
    assert.equal(v1.releasedAt, null);
    assert.equal(arkIsReleased(v1), false);
    // Only a living WILD animal is "Zoo → Wild"; a zoo animal is not, whatever the row says.
    assert.equal(arkIsReleased({place: "zoo", releasedFrom: "zoo"}), false);
    assert.equal(arkIsReleased(null), false);
    assert.equal(arkIsReleased(undefined), false);
    // Anything but "zoo" in released_from is nothing.
    assert.equal(decodeArkCapturePlace({capture_id: ID, place: "wild", released_from: "farm"})?.releasedFrom, null);
});

test("the tag: a released animal says 'Alive · Zoo → Wild' with its age words; the compact tag drops the age", () => {
    const plain = arkLifeTag(life, words, "en", NOW);
    assert.equal(plain.text, "Alive in the Ark · 2 years old");
    const tag = arkLifeTag(life, words, "en", NOW, true);
    assert.equal(tag.text, "Alive · Zoo → Wild · 2 years old");
    assert.equal(tag.short, "Alive · Zoo → Wild");
    assert.equal(tag.tone, "alive");
    // No age yet: just the place.
    assert.equal(arkLifeTag({...life, arkDayAge: null}, words, "en", NOW, true).text, "Alive · Zoo → Wild");
    // Not alive: released does not change it (S7 only sets it while living).
    assert.equal(arkLifeTag({...life, status: "gone", deathKind: "starved", diedAt: "2026-12-07T09:00:00Z"}, words, "en", NOW, true).tone, "gone");
});

test("the My animals tile: 'Alive · Zoo → Wild' for a released animal, 'Alive · Wild' for one that was always wild, 'Alive · Zoo' in the zoo", () => {
    assert.deepEqual(arkPlaceTile(released(), "alive", words, "en", NOW), {text: "Alive · Zoo → Wild", warns: false});
    assert.deepEqual(arkPlaceTile(released({released_from: null, released_at: null}), "alive", words, "en", NOW), {text: "Alive · Wild", warns: false});
    assert.deepEqual(arkPlaceTile(zoo({upkeep_due_at: "2026-12-30T09:00:00Z"}), "alive", words, "en", NOW), {text: "Alive · Zoo", warns: false});
    // Not alive: nothing.
    assert.equal(arkPlaceTile(released(), "recovering", words, "en", NOW), null);
});

test("its sheet: 'Released to the wild on Dec 8' under the Wild line, only for a released animal", () => {
    const lines = arkSheetLines(life, released(), words, "en", NOW);
    assert.equal(lines.place?.title, words.placeWild);
    assert.equal(lines.releasedOn, "Released to the wild on Dec 8");
    assert.equal(arkSheetLines(life, released({released_from: null}), words, "en", NOW).releasedOn, null);
    assert.equal(arkSheetLines(life, zoo(), words, "en", NOW).releasedOn, null);
    assert.equal(arkSheetLines(life, null, words, "en", NOW).releasedOn, null);
    // The reader's own language says the date.
    assert.match(arkSheetLines(life, released(), {...words, releasedOn: "Dilepas ke alam liar pada {date}"}, "id", NOW).releasedOn ?? "", /^Dilepas ke alam liar pada 8 Des/);
});

// MARK: The zoo choices

test("zoo choices: the free week (renewal off, its date ahead) offers the three choices, never a pre-set one", () => {
    assert.equal(arkZooHome(zoo(), NOW), "choose");
    // Renewal unknown reads as off (nothing is charged without the owner's yes).
    assert.equal(arkZooHome(zoo({upkeep_renews: null}), NOW), "choose");
});

test("zoo choices: renewal on is the kept state", () => {
    assert.equal(arkZooHome(zoo({upkeep_renews: true}), NOW), "kept");
});

test("zoo choices: Pro (or no upkeep to pay) is one line and the release below, no choices", () => {
    assert.equal(arkZooHome(zoo({pro: true, upkeep_credits: 0, upkeep_due_at: null, upkeep_renews: null}), NOW), "pro");
    assert.equal(arkZooHome(zoo({upkeep_credits: 0}), NOW), "pro");
    assert.equal(arkSheetLines(life, zoo({upkeep_credits: 0, pro: true}), words, "en", NOW).upkeep[0], "Upkeep is free with Pro.");
});

test("zoo choices: never for a house or a farm, a wild animal, a past date or upkeep switched off", () => {
    assert.equal(arkZooHome(zoo({area: "house"}), NOW), "none");
    assert.equal(arkZooHome(zoo({area: "farm"}), NOW), "none");
    assert.equal(arkZooHome(released(), NOW), "none");
    assert.equal(arkZooHome(zoo({upkeep_due_at: "2026-12-01T09:00:00Z"}), NOW), "none");
    assert.equal(arkZooHome(zoo({upkeep_credits: null, upkeep_due_at: null}), NOW), "none");
    assert.equal(arkZooHome(null, NOW), "none");
});

test("the release row: free says so, a reason when it cannot go now, a price only when release is not free", () => {
    const free = zoo();
    assert.equal(arkReleaseDetail(free, words, "en"), "Free · it finds its own food and earns more XP");
    assert.equal(arkReleaseDetail(zoo({release_available: false, release_reasons: ["cooldown_day"]}), words, "en"), words.releaseNotNow);
    assert.equal(arkReleaseDetail(zoo({release_credits: 15}), words, "en"), "Release · 15 Credits");
});
