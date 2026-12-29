import assert from "node:assert/strict";
import test from "node:test";
import {getListExtras, listBlocks} from "@/data/list-extras";
import {getExpandedRankingEntries, getRankingPage} from "@/data/rankings";
import {tableProblems} from "@/lib/sourced-content";

for (const [slug, many] of [["strongest-animals", 3], ["fastest-animals", 3]] as const) {
    test(`${slug}: the answer first, then ${many} top tens with a source in every row`, () => {
        const extras = getListExtras(slug);
        assert.ok(extras.answer);
        const tables = listBlocks(extras).flatMap((block) => (block.kind === "table" ? [block.table] : []));
        assert.equal(tables.length, many);
        for (const table of tables) {
            assert.deepEqual(tableProblems(table), []);
            assert.equal(table.rows.length, 10, table.id);
        }
    });
}

test("the strongest page names the blue whale and the elephant in its first sentence, and links the bite list", () => {
    const extras = getListExtras("strongest-animals");
    assert.match(extras.answer!, /blue whale.*elephant/);
    const bite = listBlocks(extras).find((block) => block.kind === "table" && block.table.id === "strongest-bite");
    assert.equal(bite?.kind === "table" && bite.more?.href, "/tier-list/animals-with-strongest-bite-force");
});

test("no short list of speed puts an animal above a faster figure in the full list", () => {
    const speeds = new Map(getExpandedRankingEntries(getRankingPage("fastest-animals")!).map((entry) => [entry.speciesSlug, (entry.sourced as {speedKmh: number}).speedKmh]));
    assert.equal(speeds.size, 100);
    // The first ten follow the same rule as the rest: nothing below them is faster than the last of them.
    const ordered = Array.from(speeds.values());
    assert.deepEqual(ordered, [...ordered].sort((a, b) => b - a));
});
