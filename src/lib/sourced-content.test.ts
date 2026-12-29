import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {getListExtras, LIST_EXTRAS, listBlocks} from "@/data/list-extras";
import {getRankingPage} from "@/data/rankings";
import {tierListCopy} from "@/lib/machine-copies/tier-lists";
import {answerProblems, photoProblems, sourceProblems, tableProblems, videoProblems, type CreditedPhoto, type SourcedTable} from "@/lib/sourced-content";

const isThere = (src: string) => existsSync(join(process.cwd(), "public", src));

test("the checks see a missing source, a missing cell, a front page, a closed licence and a note to ourselves", () => {
    const table: SourcedTable = {
        id: "weights",
        title: "Weights",
        columns: ["Animal", "Weight"],
        rows: [
            {cells: ["Lion", "190 kg"], sources: [{name: "Smithsonian", url: "https://nationalzoo.si.edu/animals/lion"}]},
            {cells: ["Tiger"], sources: [{name: "Zoo", url: "https://example.org/"}]},
            {cells: ["Bear", "TODO"]}
        ]
    };
    const photo: CreditedPhoto = {src: "/images/none.webp", alt: "A lion", width: 0, height: 10, author: "Somebody", licence: "CC BY-NC 4.0", sourceUrl: "https://example.org/photo"};

    assert.deepEqual(tableProblems({...table, rows: table.rows.slice(0, 1)}), []);
    assert.equal(tableProblems(table).length, 4);
    assert.equal(photoProblems(photo, () => false).length, 4);
    assert.equal(videoProblems({youtubeId: "short", title: "A film", channel: "A park", channelUrl: "https://www.youtube.com/@park"}).length, 1);
});

for (const [slug, extras] of Object.entries(LIST_EXTRAS)) {
    test(`${slug}: every short table and answer is whole and has its sources, on the page and in its text copy`, () => {
        assert.ok(getRankingPage(slug), slug);

        const blocks = listBlocks(extras);
        const copy = tierListCopy(slug)!;
        const ids = blocks.map((block) => (block.kind === "table" ? block.table.id : block.id));

        assert.equal(new Set(ids).size, ids.length, "two sections with one id");

        for (const block of blocks) {
            const problems = block.kind === "table" ? tableProblems(block.table) : block.kind === "answers" ? block.items.flatMap(answerProblems) : block.items.flatMap((item) => [...photoProblems(item.photo, isThere), ...sourceProblems(item.heading, item.sources)]);
            const title = block.kind === "table" ? block.table.title : block.title;

            assert.deepEqual(problems, []);
            assert.ok(copy.includes(`## ${title.replace(/[\\`*[\]]/g, "\\$&")}`), title);
        }

        assert.deepEqual(getListExtras(slug, "id"), {}, "English tables stay on the English page");
    });
}

test("a photo is on the site before a page names it", () => {
    assert.equal(isThere("/images/blog/petrified-giants/petrified-giants-hero.png"), true);
});
