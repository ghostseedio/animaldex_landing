import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";
import {test} from "node:test";
import {LIST_EXTRAS, listBlocks} from "@/data/list-extras";
import published from "@/data/published-seo-animal-pages.json";
import {getRankingPage, getSourcedRankingEntries} from "@/data/rankings";
import {getSourcedRanking, sourcedRankCopy, type UglyRank} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import {listPhotoSchemas} from "@/lib/list-photo-schema";
import {tierListCopy} from "@/lib/machine-copies/tier-lists";
import {answerProblems, photoProblems, sourceProblems, tableProblems} from "@/lib/sourced-content";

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
    const text = [page.description, page.quickAnswer, ...page.introduction, ...page.methodology, ...page.breakdown, ...(page.faq ?? []).map((item) => item.answer)].join(" ");

    assert.doesNotMatch(text, /structured ranking|reaction ranking|stat profile/i);
    assert.match(list.method.en, /Nobody can measure ugliness/);
});

test("ugliest animals: the tables and answers prove what they say", () => {
    const problems = listBlocks(LIST_EXTRAS["ugliest-animals"]).flatMap((block) =>
        block.kind === "table" ? tableProblems(block.table) : block.kind === "answers" ? block.items.flatMap(answerProblems) : []);


    assert.deepEqual(problems, []);
});

const isThere = (src: string) => existsSync(join(process.cwd(), "public", src));
const extras = LIST_EXTRAS["ugliest-animals"];
const photoBlock = extras.first?.[0];
const photos = photoBlock?.kind === "photos" ? photoBlock.items : [];

test("ugliest animals: the photos stand first, one for each of the first 25, in the list's order", () => {
    assert.equal(listBlocks(extras)[0], photoBlock);
    assert.equal(photos.length, 25);
    assert.deepEqual(
        photos.map((item) => item.speciesSlug),
        getSourcedRankingEntries(page, list.ranks, list.top).slice(0, 25).map((entry) => entry.speciesSlug)
    );
});

test("ugliest animals: every photo is there, openly licensed and credited, and its blobfish is named for what it is", () => {
    assert.equal(new Set(photos.map((item) => item.photo.src)).size, 25);
    assert.deepEqual(photos.flatMap((item) => [...photoProblems(item.photo, isThere), ...sourceProblems(item.heading, item.sources)]), []);
    assert.match(photos[0].photo.caption!, /blob sculpins/);
});

test("ugliest animals: each photo is in the page's structured data and in its text copy", () => {
    const schemas = listPhotoSchemas(extras);
    const copy = tierListCopy("ugliest-animals")!;

    assert.equal(schemas.length, 25);
    for (const [index, {photo}] of photos.entries()) {
        assert.ok(schemas[index].contentUrl.endsWith(photo.src));
        assert.equal(schemas[index].acquireLicensePage, photo.sourceUrl);
        assert.ok(copy.includes(photo.src), photo.src);
        assert.ok(copy.includes(photo.sourceUrl.replace(/\(/g, "%28").replace(/\)/g, "%29")), photo.sourceUrl);
    }
});
