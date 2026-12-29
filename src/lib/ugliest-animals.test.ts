import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";
import {test} from "node:test";
import {LIST_EXTRAS, listBlocks} from "@/data/list-extras";
import published from "@/data/published-seo-animal-pages.json";
import {getRankingPage, getSourcedRankingEntries} from "@/data/rankings";
import {getSourcedRanking, sourcedRankCopy, type UglyRank} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import {answerProblems, sourceProblems, tableProblems} from "@/lib/sourced-content";

const page = getRankingPage("ugliest-animals")!;
const list = getSourcedRanking("ugliest-animals")!;
const rows = [...list.top ?? [], ...list.ranks] as UglyRank[];
const publishedSlugs = new Set((published as unknown as {entries: {slug: string}[]}).entries.map((entry) => entry.slug));

test("ugliest animals: a hundred different animals from our catalogue, the first ten as rankings.ts has them", () => {
    const entries = getSourcedRankingEntries(page, list.ranks, list.top);

    assert.equal(entries.length, 100);
    assert.equal(new Set(entries.map((entry) => entry.speciesSlug)).size, 100);
    assert.deepEqual(entries.slice(0, 10).map((entry) => entry.speciesSlug), page.entries.map((entry) => entry.speciesSlug));
    for (const entry of entries) {
        assert.ok(getSpeciesBySlug(entry.speciesSlug) || publishedSlugs.has(entry.speciesSlug), entry.speciesSlug);
    }
});

test("ugliest animals: every row says what people notice and one fact, with a source", () => {
    assert.equal(rows.length, 100);
    for (const row of rows) {
        const copy = sourcedRankCopy(row, "en");

        assert.ok(row.feature.trim() && row.fact.trim(), row.speciesSlug);
        assert.equal(copy.metric, row.feature, row.speciesSlug);
        assert.equal(copy.sources.length, 1, row.speciesSlug);
        assert.deepEqual(sourceProblems(row.speciesSlug, copy.sources), []);
        assert.doesNotMatch(row.feature + row.fact, /\{|undefined|badly made/i);
    }
});

test("ugliest animals: no page text promises a score or a formula", () => {
    const text = [page.description, page.quickAnswer, ...page.introduction, ...page.methodology, ...page.breakdown, ...page.faq.map((item) => item.answer)].join(" ");

    assert.doesNotMatch(text, /structured ranking|reaction ranking|stat profile/i);
    assert.match(list.method.en, /Nobody can measure ugliness/);
});

test("ugliest animals: the tables and answers prove what they say", () => {
    const problems = listBlocks(LIST_EXTRAS["ugliest-animals"]).flatMap((block) =>
        block.kind === "table" ? tableProblems(block.table) : block.kind === "answers" ? block.items.flatMap(answerProblems) : []);

    assert.deepEqual(problems, []);
});
