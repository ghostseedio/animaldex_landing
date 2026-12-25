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

test("a list written by hand is never called trending, popular or most viewed", () => {
    const claims = /trending|sedang tren|\bpopular\b|populer|most[- ](viewed|read)|paling banyak (dilihat|dibaca)/i;
    const said: string[] = [];
    const walk = (value: unknown, path: string) => {
        if (typeof value === "string") {
            if (claims.test(value)) said.push(path);
        } else if (value && typeof value === "object") {
            for (const [key, inner] of Object.entries(value)) walk(inner, `${path}.${key}`);
        }
    };
    for (const locale of ["en", "id"]) walk(JSON.parse(read(`data/locales/${locale}.json`)), locale);
    // Ten people's likes on one capture: counted.
    assert.deepEqual(said.filter((path) => !path.endsWith(".likes10Detail")), []);
    const hub = read(`${SEARCH}/page.tsx`);
    assert.match(hub, /trySearching=\{hubSearchesToTry\}/);
    assert.match(hub, /\["tiger", "lion", "wolf", "owl", "bird", "shark", "reptile", "endangered"\]/);
    for (const [locale, title] of [["en", "Try searching"], ["id", "Coba cari"]]) {
        assert.equal(JSON.parse(read(`data/locales/${locale}.json`)).animalSearch.trySearchingTitle, title);
    }
});
