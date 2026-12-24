import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {keepUnchangedDates} from "@/lib/content-dates";

test("an entry keeps its date until its content changes", () => {
    const before = {slug: "a", text: "one", list: [1, {b: 2}], updatedAt: "2026-09-01", publishedAt: "2026-08-01"};
    const rowTouched = {slug: "a", list: [1, {b: 2}], text: "one", updatedAt: "2026-12-24", publishedAt: "2026-12-24"};
    assert.equal(keepUnchangedDates(before, rowTouched, "2026-12-24").updatedAt, "2026-09-01");
    assert.equal(keepUnchangedDates(before, rowTouched, "2026-12-24").publishedAt, "2026-08-01");
    assert.equal(keepUnchangedDates(before, {...rowTouched, text: "two"}, "2026-12-24").updatedAt, "2026-12-24");
    assert.equal(keepUnchangedDates(undefined, {slug: "n"} as {slug: string; updatedAt?: string}, "2026-12-24").updatedAt, "2026-12-24");
    // A snapshot written before entries were dated: unchanged ones take its own day, not today.
    assert.equal(keepUnchangedDates<{slug: string; updatedAt?: string}>({slug: "a"}, {slug: "a"}, "2026-12-24", "2026-10-11").updatedAt, "2026-10-11");
});

test("the snapshot refresh dates entries by their content, and the sitemap says what the page says", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    const refresh = read("scripts/refreshPublishedSeoSnapshots.mts");
    assert.equal(refresh.match(/dated\(/g)?.length, 3, "animals, lessons and overlays go through dated()");
    assert.match(read("src/lib/build-sitemap.ts"), /speciesContentModifiedAt\(getPublishedSpeciesForContent\(slug\)!\)/);
});
