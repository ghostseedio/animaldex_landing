import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {ARK_LIFE_WORDS_EN} from "@/lib/ark-capture-lives";
import {
    arkCanOfferRelease,
    arkPlaceLine,
    arkPlaceTile,
    arkPlaceWord,
    arkZooUpkeepRow,
    arkZooUpkeepSummary,
    decodeArkCapturePlace,
    decodeArkCapturePlaces,
    type ArkCapturePlace
} from "@/lib/ark-capture-place";
import {PROFILE_STATS_INFO_EN} from "@/lib/profile-stats-info";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * C34-UPKEEPUI (web): zoo upkeep said where it matters. The wording is the lane's DESIGN.md, the numbers are S7's.
 * Dates are noon-ish UTC so the day is the same in any time zone the test runs in.
 */

const ID = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const ANIMAL = "0b7c2b9e-2222-4a6b-8c3d-0123456789ab";
const NOW = Date.parse("2026-12-09T09:00:00Z");
const day = (n: number) => new Date(NOW + n * 86_400_000 + 3_600_000).toISOString();

/** A free user's zoo animal in its free week, as S7 answers (8 / 7 / 30, renewal off, due at the end of the week). */
const FREE_ZOO: ArkCapturePlace = decodeArkCapturePlace({
    capture_id: ID, animal_id: ANIMAL, place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_free_days: 7, upkeep_period_days: 30,
    upkeep_due_at: "2026-12-16T09:00:00Z", upkeep_renews: false, release_credits: 15, release_available: true, release_reasons: [], pro: false
})!;
const words = ARK_LIFE_WORDS_EN;
const line = (place: ArkCapturePlace | null | undefined, moment: "reveal" | "dated", locale = "en") => arkPlaceLine(place, words, locale, moment);

test("reveal: a fresh zoo capture says its free week and its price, from S7's numbers", () => {
    assert.equal(line(FREE_ZOO, "reveal"), "Lives in the Ark zoo · free for 7 days, then 8 Credits a month");
    // The numbers are S7's: other numbers say other words.
    assert.equal(line({...FREE_ZOO, upkeepCredits: 12, upkeepFreeDays: 3}, "reveal"), "Lives in the Ark zoo · free for 3 days, then 12 Credits a month");
    assert.equal(line({...FREE_ZOO, upkeepCredits: 1, upkeepFreeDays: 1}, "reveal"), "Lives in the Ark zoo · free for 1 day, then 1 Credit a month");
    // No free days left to name: just the price.
    assert.equal(line({...FREE_ZOO, upkeepFreeDays: 0}, "reveal"), "Lives in the Ark zoo · 8 Credits a month");
    assert.equal(line({...FREE_ZOO, upkeepFreeDays: null}, "reveal"), "Lives in the Ark zoo · 8 Credits a month");
});

test("a period that is not a month says its days", () => {
    assert.equal(line({...FREE_ZOO, upkeepPeriodDays: 14}, "reveal"), "Lives in the Ark zoo · free for 7 days, then 8 Credits every 14 days");
    assert.equal(line({...FREE_ZOO, upkeepPeriodDays: 14, upkeepRenews: true}, "dated"), "Lives in the Ark zoo · 8 Credits every 14 days · next Dec 16");
});

test("card and chat header: with its date, renewing says 'next', not renewing says 'kept until'", () => {
    assert.equal(line({...FREE_ZOO, upkeepRenews: true}, "dated"), "Lives in the Ark zoo · 8 Credits a month · next Dec 16");
    assert.equal(line(FREE_ZOO, "dated"), "Lives in the Ark zoo · kept until Dec 16, then 8 Credits a month");
    // Renewal unknown reads as not renewing (it leaves unless the owner turns renewal on).
    assert.equal(line({...FREE_ZOO, upkeepRenews: null}, "dated"), "Lives in the Ark zoo · kept until Dec 16, then 8 Credits a month");
    // No date (shouldn't happen for a non-Pro owner): the reveal's wording.
    assert.equal(line({...FREE_ZOO, upkeepDueAt: null}, "dated"), "Lives in the Ark zoo · free for 7 days, then 8 Credits a month");
});

test("Pro: upkeep free, on every surface, with no price and no date", () => {
    const pro = {...FREE_ZOO, upkeepCredits: 0, upkeepDueAt: null, upkeepRenews: null, pro: true};
    assert.equal(line(pro, "reveal"), "Lives in the Ark zoo · upkeep free with Pro");
    assert.equal(line(pro, "dated"), "Lives in the Ark zoo · upkeep free with Pro");
    assert.equal(line({...pro, upkeepCredits: 0, pro: false}, "dated"), "Lives in the Ark zoo · upkeep free with Pro");
});

test("wild; at home; on a farm", () => {
    const wild = {...FREE_ZOO, place: "wild" as const, area: null, upkeepCredits: null, upkeepDueAt: null};
    assert.equal(line(wild, "reveal"), "Lives in the wild · finds its own food");
    assert.equal(line(wild, "dated"), "Lives in the wild · finds its own food");
    assert.equal(line({...FREE_ZOO, area: "house"}, "reveal"), "Lives at home in the Ark · free for 7 days, then 8 Credits a month");
    assert.equal(line({...FREE_ZOO, area: "farm", upkeepRenews: true}, "dated"), "Lives on a farm in the Ark · 8 Credits a month · next Dec 16");
});

test("nothing while S7 is missing, the card has no place, or the upkeep is switched off", () => {
    assert.equal(line(null, "reveal"), null);
    assert.equal(line(undefined, "dated"), null);
    assert.equal(line({...FREE_ZOO, place: null, area: null}, "dated"), null);
    // Upkeep switched off (S7's upkeep fields null): where it lives, nothing about a price.
    const off = {...FREE_ZOO, upkeepCredits: null, upkeepFreeDays: null, upkeepPeriodDays: null, upkeepDueAt: null, upkeepRenews: null};
    assert.equal(line(off, "reveal"), "Lives in the Ark zoo");
    assert.equal(line(off, "dated"), "Lives in the Ark zoo");
});

test("the date follows the reader's language", () => {
    const text = line({...FREE_ZOO, upkeepRenews: true}, "dated", "id");
    assert.match(text ?? "", /16 Des/);
});

test("S7 as the web route hands it on (camelCase) decodes again, as the sheet and the lines read it", () => {
    const rows = [{capture_id: ID, animal_id: ANIMAL, place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_free_days: 7, upkeep_period_days: 30,
        upkeep_due_at: "2026-12-16T09:00:00Z", upkeep_renews: true, release_credits: 15, release_available: true, release_reasons: ["a"], restore_credits: null, pro: false}];
    const once = decodeArkCapturePlaces(rows, [ID]);
    const twice = decodeArkCapturePlace(once[ID]);
    assert.deepEqual(twice, once[ID]);
    assert.equal(twice?.upkeepDueAt, "2026-12-16T09:00:00Z");
    assert.equal(twice?.releaseAvailable, true);
    assert.deepEqual(twice?.releaseReasons, ["a"]);
});

test("Release to the wild is offered only for a zoo animal that can go now, with its price read", () => {
    assert.equal(arkCanOfferRelease(FREE_ZOO), true);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, releaseAvailable: false}), false);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, releaseAvailable: null}), false);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, releaseCredits: null}), false);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, area: "house"}), false);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, area: "farm"}), false);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, place: "wild"}), false);
    assert.equal(arkCanOfferRelease({...FREE_ZOO, animalId: null}), false);
    assert.equal(arkCanOfferRelease(null), false);
});

test("My animals tile: Alive · Zoo / Alive · Wild; amber within 3 days of the date", () => {
    const tile = (place: ArkCapturePlace | null, status: "alive" | "recovering" | "gone" | "not_aboard" | null = "alive") => arkPlaceTile(place, status, words, "en", NOW);
    // More than 3 days away: the plain markers.
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: day(5)}), {text: "Alive · Zoo", warns: false});
    assert.deepEqual(tile({...FREE_ZOO, place: "wild", area: null, upkeepCredits: null, upkeepDueAt: null}), {text: "Alive · Wild", warns: false});
    // Within 3 days: renewing says upkeep, otherwise it leaves. Whole days rounded up, at least 1.
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: day(2), upkeepRenews: true}), {text: "Upkeep in 3 days", warns: true});
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: new Date(NOW + 2 * 86_400_000).toISOString(), upkeepRenews: true}), {text: "Upkeep in 2 days", warns: true});
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: new Date(NOW + 3 * 86_400_000).toISOString(), upkeepRenews: false}), {text: "Leaves in 3 days", warns: true});
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: new Date(NOW + 3 * 86_400_000 + 1000).toISOString(), upkeepRenews: false}), {text: "Alive · Zoo", warns: false});
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: new Date(NOW + 6 * 3_600_000).toISOString(), upkeepRenews: false}), {text: "Leaves in 1 day", warns: true});
    assert.deepEqual(tile({...FREE_ZOO, upkeepDueAt: new Date(NOW - 3_600_000).toISOString(), upkeepRenews: true}), {text: "Upkeep in 1 day", warns: true});
    // Pro never warns; upkeep switched off never warns; not alive / no place keeps the plain compact tag.
    assert.deepEqual(tile({...FREE_ZOO, upkeepCredits: 0, upkeepDueAt: null, pro: true}), {text: "Alive · Zoo", warns: false});
    assert.deepEqual(tile({...FREE_ZOO, upkeepCredits: null, upkeepDueAt: null}), {text: "Alive · Zoo", warns: false});
    assert.equal(tile(FREE_ZOO, "recovering"), null);
    assert.equal(tile(FREE_ZOO, "gone"), null);
    assert.equal(tile(FREE_ZOO, null), null);
    assert.equal(tile(null), null);
    assert.equal(tile({...FREE_ZOO, place: null, area: null}), null);
});

test("one kept in a house says Pet and one on a farm Farm, on the tile and in Right now; never Zoo (26 December: a cat on its sofa)", () => {
    const kept = (area: "house" | "farm" | "zoo" | null): ArkCapturePlace => ({...FREE_ZOO, area, upkeepCredits: null, upkeepDueAt: null});
    assert.deepEqual((["house", "farm", "zoo", null] as const).map((area) => arkPlaceTile(kept(area), "alive", words, "en", NOW)?.text),
        ["Alive · Pet", "Alive · Farm", "Alive · Zoo", "Alive · Zoo"]);
    assert.equal(arkPlaceWord(kept("house"), words), "Pet");
    assert.equal(arkPlaceWord({...FREE_ZOO, place: "wild", area: null}, words), "Wild");
    assert.equal(arkPlaceWord({...FREE_ZOO, place: "wild", area: null, releasedFrom: "zoo"}, words), "Zoo → Wild");
    assert.equal(arkPlaceWord({...FREE_ZOO, place: null}, words), null);
    assert.equal(arkPlaceWord(null, words), null);
    // In no language is a pet's word the zoo's.
    for (const file of FILES) {
        const lives = bundle(file).companions.ark.lives;
        assert.notEqual(lives.tilePet, lives.tileZoo, file);
        assert.notEqual(lives.tileFarm, lives.tileZoo, file);
    }
});

test("Profile row: zoo animals that cost upkeep and the earliest date; hidden for Pro, none and without S7", () => {
    const animal = (over: Partial<ArkCapturePlace>): ArkCapturePlace => ({...FREE_ZOO, ...over});
    const summary = arkZooUpkeepSummary([
        animal({captureId: "a", upkeepDueAt: "2026-12-20T09:00:00Z"}),
        animal({captureId: "b", upkeepDueAt: "2026-12-16T09:00:00Z"}),
        animal({captureId: "c", upkeepDueAt: "2026-12-18T09:00:00Z"}),
        animal({captureId: "wild", place: "wild", area: null, upkeepCredits: null, upkeepDueAt: null}),
        animal({captureId: "nodate", upkeepDueAt: null})
    ]);
    assert.deepEqual(summary, {animals: 3, nextDueAt: "2026-12-16T09:00:00Z"});
    assert.equal(arkZooUpkeepRow(summary, PROFILE_STATS_INFO_EN, "en"), "Zoo upkeep: 3 animals · next due Dec 16");
    assert.equal(arkZooUpkeepRow({animals: 1, nextDueAt: "2026-12-16T09:00:00Z"}, PROFILE_STATS_INFO_EN, "en"), "Zoo upkeep: 1 animal · next due Dec 16");
    assert.equal(arkZooUpkeepRow(summary, PROFILE_STATS_INFO_EN, "en", "UTC"), "Zoo upkeep: 3 animals · next due Dec 16");
    // Pro (upkeep 0 / pro): nothing to say.
    assert.equal(arkZooUpkeepSummary([animal({upkeepCredits: 0, upkeepDueAt: null, pro: true}), animal({pro: true})]), null);
    assert.equal(arkZooUpkeepSummary([]), null);
    assert.equal(arkZooUpkeepRow(null, PROFILE_STATS_INFO_EN, "en"), null);
    assert.equal(arkZooUpkeepRow({animals: 0, nextDueAt: "2026-12-16T09:00:00Z"}, PROFILE_STATS_INFO_EN, "en"), null);
});

// MARK: The 45 bundles

const LOCALES = path.join(process.cwd(), "src/data/locales");
const FILES = ["en.json", "id.json", ...readdirSync(path.join(LOCALES, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
const bundle = (file: string) => JSON.parse(readFileSync(path.join(LOCALES, file), "utf8"));
const langOf = (file: string) => path.basename(file, ".json");

/** Keys whose English holes {name} every language must keep, and the sample values to fill them with. */
const SAMPLE = {days: 7, credits: 8, n: 3, free: "FREE", price: "PRICE", date: "DATE"};

test("every one of the 45 bundles has the upkeep words, placeholders kept, plurals resolved in its own language", () => {
    assert.ok(FILES.length >= 45, `45 bundles, got ${FILES.length}`);
    const lifeKeys = ["placeLineZoo", "placeLineHome", "placeLineFarm", "placeLineWild", "freeForDays", "creditsPerMonth", "creditsEveryDays", "upkeepFreeWithPro", "freeThenPrice", "keptUntilThen", "priceNext", "releaseWild", "tileUpkeepIn", "tileLeavesIn", "tileAlive", "tileZoo", "tilePet", "tileFarm", "tileWild"] as const;
    for (const file of FILES) {
        const ark = bundle(file).companions.ark;
        const lang = langOf(file);
        for (const key of lifeKeys) {
            const value = ark.lives[key];
            assert.ok(typeof value === "string" && value.trim(), `${file} lives.${key}`);
            // The English holes are kept ({free}, {price}, {date}, {credits}, {days}).
            for (const hole of (ARK_LIFE_WORDS_EN[key].match(/\{\w+\}/g) ?? [])) assert.ok(value.includes(hole), `${file} ${key} keeps ${hole}`);
        }
        for (const key of ["zooUpkeep", "zooUpkeepNext"] as const) {
            const value = ark.profileInfo[key];
            assert.ok(typeof value === "string" && value.trim(), `${file} profileInfo.${key}`);
            for (const hole of (PROFILE_STATS_INFO_EN[key].match(/\{\w+\}/g) ?? [])) assert.ok(value.includes(hole), `${file} ${key} keeps ${hole}`);
        }
        // Plurals resolve for 1, 2, 3, 5, 11, 21 and 100 in this language: no braces or # left, and the number is said (a language may say "one" in words).
        for (const [key, variable] of [["freeForDays", "days"], ["creditsPerMonth", "credits"], ["tileUpkeepIn", "n"], ["tileLeavesIn", "n"]] as const) {
            for (const n of [0, 1, 2, 3, 5, 11, 21, 100]) {
                const text = fillPluralWords(ark.lives[key], {[variable]: n}, lang);
                assert.ok(text.trim() && !/[{}#]/.test(text), `${file} ${key}(${n}) = ${text}`);
            }
        }
        for (const n of [0, 1, 2, 5, 11, 21, 100]) {
            const text = fillPluralWords(ark.profileInfo.zooUpkeep, {n}, lang);
            assert.ok(text.trim() && !/[{}#]/.test(text), `${file} zooUpkeep(${n}) = ${text}`);
        }
        const composed = fillPluralWords(ark.lives.freeThenPrice, {free: SAMPLE.free, price: SAMPLE.price}, lang);
        assert.ok(composed.includes("FREE") && composed.includes("PRICE"), `${file} freeThenPrice`);
        assert.ok(fillPluralWords(ark.lives.keptUntilThen, {date: SAMPLE.date, price: SAMPLE.price}, lang).includes("DATE"), `${file} keptUntilThen`);
        assert.ok(fillPluralWords(ark.lives.priceNext, {price: SAMPLE.price, date: SAMPLE.date}, lang).includes("DATE"), `${file} priceNext`);
        const every = fillPluralWords(ark.lives.creditsEveryDays, {credits: 8, days: 14}, lang);
        assert.ok(every.includes("8") && every.includes("14"), `${file} creditsEveryDays = ${every}`);
        // The plural says its number for the languages that use digits (Arabic and others may spell 1 and 2 in words).
        assert.ok(/\p{Nd}/u.test(fillPluralWords(ark.lives.freeForDays, {days: 7}, lang)), `${file} freeForDays(7) says 7`);
    }
});

test("the paywall sentence: Pro's monthly Credits detail says upkeep is free with Pro, in English and Indonesian", () => {
    const en = bundle("en.json").appCredits;
    const id = bundle("id.json").appCredits;
    assert.equal(en.benefitCreditsDetail, "Hearts keep your animals alive in the Ark, and zoo upkeep is free with Pro. Added every month, and unused Credits carry over.");
    assert.ok(id.benefitCreditsDetail.length > 40 && !id.benefitCreditsDetail.includes("{cost}"));
    assert.ok(!en.benefitCreditsDetail.includes("{cost}"));
});
