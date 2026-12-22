import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {
    countArkLives,
    decodeArkLivesPage,
    PROFILE_STATS_INFO_EN,
    profileArkLivesShown,
    profileCollectingInfo,
    profileStatsInfoWords
} from "./profile-stats-info";
import {COMPANION_WORDS_EN} from "./companion-bond";
import {proBenefitLines, proPlanDetail, type CreditsWords} from "./credits-words";
import {webStoreProBenefits, WEB_STORE_PRODUCTS} from "./web-store-catalog";
import {ARK_LIFE_WORDS_EN} from "./ark-capture-lives";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (n: number, status: string, extra: Record<string, unknown> = {}) => ({capture_id: id(n), status, sort_at: `2026-12-0${(n % 9) + 1}T10:00:00Z`, ...extra});

test("the Ark counts come from S1's rows only: alive (eggs are alive there), recovering, gone, revived; each card once", () => {
    const page = decodeArkLivesPage([
        row(1, "alive"),
        row(2, "alive", {revived_at: "2026-12-05T10:00:00Z", revived_by: "heart"}),
        row(3, "gone"),
        row(4, "recovering"),
        row(5, "not_aboard"),
        row(5, "not_aboard"),
        {status: "alive"}
    ]);
    assert.equal(page.rows, 7);
    assert.equal(page.next, null, "the last row has no id: no cursor");
    assert.deepEqual(countArkLives(page.lives), {cards: 5, alive: 2, recovering: 1, gone: 1, notAboard: 1, revived: 1});
    const next = decodeArkLivesPage([row(1, "alive"), row(9, "gone")]).next;
    assert.deepEqual(next, {before: row(9, "gone").sort_at, beforeId: id(9)}, "the pager's cursor is its last row");
    assert.equal(decodeArkLivesPage(null).rows, 0);
});

test("no Ark block without an animal aboard, or without a read", () => {
    assert.equal(profileArkLivesShown(null), false);
    assert.equal(profileArkLivesShown({cards: 3, alive: 0, recovering: 0, gone: 0, notAboard: 3, revived: 0}), false);
    assert.equal(profileArkLivesShown({cards: 3, alive: 0, recovering: 0, gone: 1, notAboard: 2, revived: 0}), true);
});

test("the collecting ⓘ says what Alive in the Ark counts only when that tile shows", () => {
    const w = PROFILE_STATS_INFO_EN;
    assert.equal(profileCollectingInfo(w, false).length, 2);
    assert.ok(!profileCollectingInfo(w, false).join(" ").includes(w.collectingAlive));
    assert.ok(profileCollectingInfo(w, true)[1].startsWith(w.collectingAlive));
    assert.equal(profileStatsInfoWords({alive: "Hidup", gone: ""}).gone, "Gone", "English under a missing word");
    assert.equal(profileStatsInfoWords({alive: "Hidup"}).alive, "Hidup");
    assert.deepEqual(COMPANION_WORDS_EN.ark.profileInfo, PROFILE_STATS_INFO_EN);
});

test("every language has the R13 words and the revive sheet's monthly line, English the same as the code's", () => {
    const root = path.join(process.cwd(), "src/data/locales");
    const english = JSON.parse(readFileSync(path.join(root, "en.json"), "utf8")).companions.ark;
    assert.deepEqual(english.profileInfo, PROFILE_STATS_INFO_EN);
    assert.equal(english.lives.reviveProMonthly, ARK_LIFE_WORDS_EN.reviveProMonthly);
    const files = ["id.json", ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
    assert.ok(files.length >= 44);
    for (const file of files) {
        const ark = JSON.parse(readFileSync(path.join(root, file), "utf8")).companions?.ark;
        for (const key of Object.keys(PROFILE_STATS_INFO_EN)) assert.ok(typeof ark?.profileInfo?.[key] === "string" && ark.profileInfo[key].trim(), `${file} profileInfo.${key}`);
        assert.ok(/\{credits[,}]/.test(String(ark?.lives?.reviveProMonthly ?? "")), `${file} lives.reviveProMonthly keeps {credits}`);
    }
});

test("R6: the revive sheet's line speaks of the monthly plan only", () => {
    assert.match(ARK_LIFE_WORDS_EN.reviveProMonthly, /monthly/i);
    assert.match(ARK_LIFE_WORDS_EN.reviveProMonthly, /\{credits[,}]/);
});

test("R6: the Credit store's Pro lines in the reader's words, English where a word is missing, numbers filled in", () => {
    const en = proBenefitLines(webStoreProBenefits("pro_upgrade"), {});
    assert.deepEqual(en.map((line) => line.title).slice(0, 3), ["Unlimited captures", "42 Credits every month", "100 messages a day with any animal"]);
    const words = {benefitCredits: "{credits} Kredit setiap bulan", benefitCreditsDetail: "Butuh {cost}.", benefitMessages: "benefitMessages"} as Partial<CreditsWords>;
    const id = proBenefitLines(webStoreProBenefits("pro_upgrade"), words);
    assert.equal(id[1].title, "42 Kredit setiap bulan");
    assert.equal(id[1].detail, "Butuh 5.");
    assert.equal(id[2].title, "100 messages a day with any animal", "a word that is its own key is missing");
    // Owner 2026-12-10: the yearly plan gets 42 Credits every month too.
    assert.ok(proBenefitLines(webStoreProBenefits("pro_annual"), words).some((line) => line.key === "credits" && line.title === "42 Kredit setiap bulan"), "monthly Credits on the yearly plan too");
    assert.equal(proPlanDetail("pro_annual", {}, WEB_STORE_PRODUCTS.pro_annual.detail), WEB_STORE_PRODUCTS.pro_annual.detail);
    assert.equal(proPlanDetail("pro_upgrade", {proDetailMonthly: "{credits} a month"} as Partial<CreditsWords>, "x"), "42 a month");
});
