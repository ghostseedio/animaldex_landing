import assert from "node:assert/strict";
import test from "node:test";
import {getExpandedRankingEntries, getRankingPage, getSourcedRankingEntries} from "@/data/rankings";
import {dangerShare, getSourcedRanking, SOURCED_LISTS_PUBLISHED, sourcedRankCopy, type BrainRank, type DangerRank, type SpeedRank} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import {tableProblems} from "@/lib/sourced-content";
import {getListExtras} from "@/data/list-extras";
import publishedPages from "@/data/published-seo-animal-pages.json";

const published = new Set((publishedPages as unknown as {entries: {slug: string}[]}).entries.map((entry) => entry.slug));
const LISTS = ["strongest-animals", "fastest-animals", "smartest-animals", "most-dangerous-animals"];

test("every list is switched on by itself: a list that is on has a source in every row, one that is off in none", () => {
    assert.deepEqual(Object.keys(SOURCED_LISTS_PUBLISHED), LISTS);

    for (const slug of LISTS) {
        const on = SOURCED_LISTS_PUBLISHED[slug];
        const without = getExpandedRankingEntries(getRankingPage(slug)!).filter((entry) => Boolean(entry.sourced) !== on);

        assert.equal(Boolean(getSourcedRanking(slug)), on, slug);
        assert.deepEqual(without.map((entry) => entry.speciesSlug), [], slug);
    }
});

for (const slug of LISTS) {
    const page = getRankingPage(slug)!;
    const list = getSourcedRanking(slug, true)!;

    test(`${slug}: the top ten is untouched and ranks 11 to 100 follow, each animal once and in our catalogue`, () => {
        const entries = getSourcedRankingEntries(page, list.ranks, list.top);

        assert.equal(entries.length, 100);
        assert.deepEqual(entries.map((entry) => entry.rank), Array.from({length: 100}, (_, index) => index + 1));
        assert.deepEqual(entries.slice(0, 10).map((entry) => entry.speciesSlug), page.entries.map((entry) => entry.speciesSlug));
        assert.equal(new Set(entries.map((entry) => entry.speciesSlug)).size, 100);

        for (const entry of entries) {
            assert.ok(getSpeciesBySlug(entry.speciesSlug) || published.has(entry.speciesSlug), entry.speciesSlug);
        }
    });

    test(`${slug}: every row has a number and a linked source, in both languages`, () => {
        for (const rank of [...list.top ?? [], ...list.ranks]) {
            for (const language of ["en", "id"] as const) {
                const copy = sourcedRankCopy(rank, language);

                assert.match(copy.metric, /\d/, rank.speciesSlug);
                assert.ok(copy.sources.length > 0 && copy.sources.every((source) => source.name && source.url.startsWith("https://")), rank.speciesSlug);
                assert.doesNotMatch(copy.metric + copy.reason, /\{|undefined/);
            }

            const measured = "speedKmh" in rank ? rank.measured : "neuronsMillion" in rank ? rank.neuronBasis === "count" : "deaths" in rank ? rank.dangerBasis === "count" : Boolean(rank.test);
            assert.equal(sourcedRankCopy(rank, "en").status, measured ? "Measured" : "Estimate");
            assert.notEqual(sourcedRankCopy(rank, "en").metric, sourcedRankCopy(rank, "id").metric, rank.speciesSlug);
        }
    });
}

test("strongest-animals: ordered by weight alone, so an untested animal is never moved down", () => {
    const weights = getSourcedRanking("strongest-animals", true)!.ranks.map((rank) => ("weightKg" in rank && rank.weightKg) || 0);

    assert.deepEqual(weights, [...weights].sort((left, right) => right - left));
});

test("fastest-animals: ordered by speed alone, and a speed worked out from weight follows the study's formula", () => {
    const ranks = getSourcedRanking("fastest-animals", true)!.ranks.filter((rank): rank is SpeedRank => "speedKmh" in rank);
    const speeds = ranks.map((rank) => rank.speedKmh);

    assert.equal(ranks.length, 90);
    assert.deepEqual(speeds, [...speeds].sort((left, right) => right - left));

    for (const rank of ranks.filter((entry) => entry.speedBasis === "weight")) {
        const mass = rank.weightKg!;

        assert.equal(rank.measured, false, rank.speciesSlug);
        assert.ok(rank.weightSource, rank.speciesSlug);
        assert.ok(Math.abs(25.5 * mass ** 0.26 * (1 - Math.exp(-22 * mass ** -0.6)) - rank.speedKmh) <= 0.51, rank.speciesSlug);
    }
});

test("the page's line about how ranks are filled is the one the sourced sentence replaces", () => {
    for (const slug of LISTS) {
        const page = getRankingPage(slug)!;
        const {replacesFromEnd} = getSourcedRanking(slug, true)!;

        assert.ok(page.methodology.length >= replacesFromEnd && (page.rankingFactors ?? []).length >= replacesFromEnd, slug);
    }

    const fastest = getRankingPage("fastest-animals")!;
    assert.match(fastest.methodology.at(-getSourcedRanking("fastest-animals", true)!.replacesFromEnd)!, /speed profile score/);
});

test("smartest-animals: ordered by abilities shown, then by front-brain nerve cells, and the unchecked say so", () => {
    const list = getSourcedRanking("smartest-animals", true)!;
    const ranks = [...list.top ?? [], ...list.ranks].filter((rank): rank is BrainRank => "neuronsMillion" in rank);
    const shown = (rank: BrainRank) => Object.values(rank.findings ?? {}).filter((finding) => finding.result === "yes").length;
    const cells = (rank: BrainRank) => (rank.neuronBasis === "body" ? 0 : rank.neuronsMillion);

    assert.equal(ranks.length, 100);
    assert.ok(ranks.filter((rank) => rank.findings).length >= 40);

    ranks.slice(1).forEach((rank, index) => {
        const above = ranks[index];

        assert.ok(shown(above) > shown(rank) || (shown(above) === shown(rank) && cells(above) >= cells(rank)), rank.speciesSlug);
        // Nobody who was checked stands under one who was not.
        assert.ok(above.findings || !rank.findings, rank.speciesSlug);
    });

    for (const rank of ranks) {
        assert.equal(rank.neuronBasis === "brain", Boolean(rank.brainGrams && rank.brainSource), rank.speciesSlug);

        if (!rank.findings) assert.match(sourcedRankCopy(rank, "en").reason, /Not checked for the five abilities/);

        for (const finding of Object.values(rank.findings ?? {})) {
            const words = finding.en.split(/\s+/).length;

            assert.ok(words >= 2 && words <= 6 && finding.id && finding.source.url.startsWith("https://"), `${rank.speciesSlug}: ${finding.en}`);
        }
    }

    assert.match(getRankingPage("smartest-animals")!.methodology.at(-3)!, /intelligence profile score/);
});

test("smartest-animals: the table of thirty is the top of the ranking, every row with a source", () => {
    const [block] = getListExtras("smartest-animals").before!;
    assert.equal(block.kind, "table");
    if (block.kind !== "table") return;

    const entries = getExpandedRankingEntries(getRankingPage("smartest-animals")!);

    assert.deepEqual(block.table.rows.map((row) => row.speciesSlug), entries.slice(0, 30).map((entry) => entry.speciesSlug));
    assert.deepEqual(tableProblems(block.table), []);
});

test("most-dangerous-animals: ordered by the share that killed alone, and a borrowed or thin count says so", () => {
    const ranks = getSourcedRanking("most-dangerous-animals", true)!.ranks.filter((rank): rank is DangerRank => "deaths" in rank);
    const shares = ranks.map(dangerShare);

    assert.equal(ranks.length, 90);
    assert.deepEqual(shares, [...shares].sort((left, right) => right - left));

    const harmless = ranks.filter((rank) => rank.deaths === 0).map((rank) => rank.cases);
    assert.deepEqual(harmless, [...harmless].sort((left, right) => left - right));

    for (const rank of ranks) {
        assert.ok(Number.isInteger(rank.deaths) && Number.isInteger(rank.cases) && rank.deaths <= rank.cases, rank.speciesSlug);
        assert.equal(rank.dangerBasis === "group" || rank.dangerBasis === "relative", Boolean(rank.countedIn), rank.speciesSlug);
        if (rank.dangerBasis === "count") assert.ok(rank.cases >= 10, rank.speciesSlug);
        if (rank.dangerBasis === "few") assert.ok(rank.cases < 10, rank.speciesSlug);
        assert.doesNotMatch(sourcedRankCopy(rank, "en").metric, rank.deaths > 0 ? /^0%/ : /^[1-9]/, rank.speciesSlug);
    }

    assert.match(getRankingPage("most-dangerous-animals")!.methodology.at(-1)!, /dominance, size, and speed profiles/);
});
