import assert from "node:assert/strict";
import test from "node:test";
import {getExpandedRankingEntries, getRankingPage, getSourcedRankingEntries} from "@/data/rankings";
import {getSourcedRanking, SOURCED_RANKS_PUBLISHED, sourcedRankCopy} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import publishedPages from "@/data/published-seo-animal-pages.json";

const published = new Set((publishedPages as unknown as {entries: {slug: string}[]}).entries.map((entry) => entry.slug));
const LISTS = ["strongest-animals"];

test("ranks 11 to 100 are not published until the owner has seen them", () => {
    assert.equal(SOURCED_RANKS_PUBLISHED, false);

    for (const slug of LISTS) {
        assert.equal(getSourcedRanking(slug), null);
        assert.ok(getExpandedRankingEntries(getRankingPage(slug)!).every((entry) => !entry.sourced));
    }
});

for (const slug of LISTS) {
    const page = getRankingPage(slug)!;
    const list = getSourcedRanking(slug, true)!;

    test(`${slug}: the top ten is untouched and ranks 11 to 100 follow, each animal once and in our catalogue`, () => {
        const entries = getSourcedRankingEntries(page, list.ranks);

        assert.equal(entries.length, 100);
        assert.deepEqual(entries.map((entry) => entry.rank), Array.from({length: 100}, (_, index) => index + 1));
        assert.deepEqual(entries.slice(0, 10).map((entry) => entry.speciesSlug), page.entries.map((entry) => entry.speciesSlug));
        assert.equal(new Set(entries.map((entry) => entry.speciesSlug)).size, 100);

        for (const entry of entries) {
            assert.ok(getSpeciesBySlug(entry.speciesSlug) || published.has(entry.speciesSlug), entry.speciesSlug);
        }
    });

    test(`${slug}: every row has a number and a linked source, in both languages`, () => {
        for (const rank of list.ranks) {
            for (const language of ["en", "id"] as const) {
                const copy = sourcedRankCopy(rank, language);

                assert.match(copy.metric, /\d/, rank.speciesSlug);
                assert.ok(copy.sources.length > 0 && copy.sources.every((source) => source.name && source.url.startsWith("https://")), rank.speciesSlug);
                assert.doesNotMatch(copy.metric + copy.reason, /\{|undefined/);
            }

            assert.equal(sourcedRankCopy(rank, "en").status, rank.test ? "Measured" : "Estimate");
            assert.notEqual(sourcedRankCopy(rank, "en").metric, sourcedRankCopy(rank, "id").metric, rank.speciesSlug);
        }
    });
}

test("strongest-animals: ordered by weight alone, so an untested animal is never moved down", () => {
    const weights = getSourcedRanking("strongest-animals", true)!.ranks.map((rank) => rank.weightKg);

    assert.deepEqual(weights, [...weights].sort((left, right) => right - left));
});
