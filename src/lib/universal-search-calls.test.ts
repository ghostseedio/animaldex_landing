import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";

const read = (path: string) => readFileSync(`src/${path}`, "utf8");
const SEARCH = "app/[locale]/(composited)/animals";

test("nothing on the website asks the server for trending searches or tells it a search", () => {
    const files = (readdirSync("src", {recursive: true} as object) as unknown as string[]).filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));
    assert.ok(files.length > 1000);
    for (const file of files) assert.doesNotMatch(read(file), /get_trending_catalog_searches|record_catalog_search|fetchTrendingSearches|recordCatalogSearch/, file);
});

test("the search field keeps the person's own recent searches, on the device, and what others talk to", () => {
    const field = read(`${SEARCH}/_components/universal-search-field.tsx`);
    assert.match(field, /window\.localStorage\.setItem\(RECENT_STORAGE_KEY/);
    assert.match(field, /showDiscovery && recent\.length/);
    const page = read(`${SEARCH}/search/page.tsx`);
    assert.match(page, /mostTalkedTo=\{mostTalkedTo\}/);
    assert.match(page, /recentTitle: t\("recentTitle"\)/);
    assert.doesNotMatch(page, /trending/i);
});
