import assert from "node:assert/strict";
import test from "node:test";
import {getExpandedRankingEntries, getRankingPage} from "@/data/rankings";
import {rarestRanks, rarestTop} from "@/data/rarest-animal-counts";
import {sourcedRankCopy} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import {getListExtras} from "@/data/list-extras";
import {answerProblems, tableProblems} from "@/lib/sourced-content";
import publishedPages from "@/data/published-seo-animal-pages.json";

const published = new Set((publishedPages as unknown as {entries: {slug: string}[]}).entries.map((entry) => entry.slug));
const counts = [...rarestTop, ...rarestRanks];

test("rarest animals: the page shows every counted animal, fewest first, each once and in our catalogue", () => {
    const entries = getExpandedRankingEntries(getRankingPage("rarest-animals")!);

    assert.ok(counts.length >= 60);
    assert.deepEqual(entries.map((entry) => entry.speciesSlug), counts.map((rank) => rank.speciesSlug));
    assert.deepEqual(entries.map((entry) => entry.rank), counts.map((_, index) => index + 1));
    assert.equal(new Set(counts.map((rank) => rank.speciesSlug)).size, counts.length);

    for (const rank of counts) assert.ok(getSpeciesBySlug(rank.speciesSlug) || published.has(rank.speciesSlug), rank.speciesSlug);

    const left = counts.map((rank) => rank.animalsLeft);
    assert.deepEqual(left, [...left].sort((first, second) => first - second));
    assert.ok(left.every((count) => count <= 25_000), "a list of rare animals holds no numerous ones");
});

test("rarest animals: every row has a year, a count nobody took from IUCN or BirdLife, and its IUCN page", () => {
    for (const rank of counts) {
        assert.ok(rank.year >= 2005 && rank.year <= 2026, `${rank.speciesSlug}: ${rank.year}`);
        assert.match(rank.countSource.url, /^https:\/\//, rank.speciesSlug);
        assert.doesNotMatch(rank.countSource.url, /iucnredlist\.org|birdlife\.org/i, rank.speciesSlug);
        assert.doesNotMatch(rank.countSource.name, /IUCN Red List|BirdLife/i, rank.speciesSlug);
        assert.match(rank.iucnUrl, /^https:\/\/www\.iucnredlist\.org\/species\/\d+\/\d+$/, rank.speciesSlug);

        const copy = sourcedRankCopy(rank, "en");
        assert.ok(copy.metric.includes(rank.printed) && copy.metric.includes(String(rank.year)), rank.speciesSlug);
        assert.ok(copy.reason.includes(rank.category), rank.speciesSlug);
        assert.deepEqual(copy.sources.map((source) => source.url), [rank.countSource.url, rank.iucnUrl]);
    }
});

test("rarest animals: the short answer names the first three of the list", () => {
    const {quickAnswer, entries} = getRankingPage("rarest-animals")!;
    const places = entries.slice(0, 3).map((entry) => quickAnswer.toLowerCase().indexOf(entry.speciesSlug.replace(/-/g, " ")));

    assert.ok(places.every((place) => place >= 0), places.join());
    assert.deepEqual(places, [...places].sort((first, second) => first - second));
});

test("rarest animals: the tables above and below are sound, and the first sentence carries numbers and years", () => {
    const extras = getListExtras("rarest-animals");

    assert.match(extras.answer!, /\b2\b.*2026.*Hawaiian crow.*5 birds.*2026/);

    for (const block of [...extras.before ?? [], ...extras.after ?? []]) {
        assert.deepEqual(block.kind === "table" ? tableProblems(block.table) : block.kind === "answers" ? block.items.flatMap(answerProblems) : [], []);
    }

    const [table] = extras.before!;
    assert.ok(table.kind === "table" && table.table.rows.length >= 12 && table.table.rows.length <= 15);
});
