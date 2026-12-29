import assert from "node:assert/strict";
import test from "node:test";

import {getExpandedRankingEntries, rankingPages} from "@/data/rankings";
import {speciesEntries} from "@/data/species";

/*
 * /tier-list needs the rows of every list. Scoring all animals for all lists on every drawing took ten seconds of the
 * server's only thread, and nobody got an answer meanwhile.
 */
test("a list's rows are worked out once, however often a page is drawn", () => {
    for (const page of rankingPages) {
        const first = getExpandedRankingEntries(page);
        const second = getExpandedRankingEntries(page);
        assert.ok(first.length > 0, page.slug);
        assert.ok(second.every((row, index) => row === first[index]), `${page.slug} is worked out again`);
    }
});

test("whoever sorts or cuts the rows changes only their own", () => {
    const [page] = rankingPages;
    const before = getExpandedRankingEntries(page).map((row) => row.speciesSlug);
    getExpandedRankingEntries(page).reverse().splice(0, 5);
    assert.deepEqual(getExpandedRankingEntries(page).map((row) => row.speciesSlug), before);
});

test("kept rows are the rows a fresh reckoning gives", () => {
    // Other animals' objects, so nothing kept is used for them.
    const fresh = speciesEntries.map((entry) => ({...entry}));
    for (const page of rankingPages) assert.deepEqual(getExpandedRankingEntries(page), getExpandedRankingEntries(page, undefined, fresh), page.slug);
});
