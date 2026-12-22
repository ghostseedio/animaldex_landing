import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {
    POSTER_INDEXED_COUNT_CHUNK, POSTER_INDEXED_COUNT_LIFETIME_MS, PosterIndexedCountCache, keepingPosterIndexedCount, posterCountsFromRows, posterIdChunks, posterUserIdsToRead,
    withPosterIndexedCounts
} from "@/lib/poster-indexed-counts";

// DISCOVER-INDEXED on the web (PARITY-GAPS): the cases of iOS PosterIndexedCountTests.

const post = (userId: string, indexedCount?: number | null, id = `p-${userId}`) => ({id, collector: {userId, name: userId, indexedCount}});
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

test("a count lives 15 minutes, then is read again; a poster with no stats row is remembered as 0", () => {
    assert.equal(POSTER_INDEXED_COUNT_LIFETIME_MS, 15 * 60_000);
    let now = 1_000_000;
    const cache = new PosterIndexedCountCache(POSTER_INDEXED_COUNT_LIFETIME_MS, () => now);
    cache.remember(new Map([["A1", 142], ["b2", 0]]));
    assert.equal(cache.count("a1"), 142, "ids are the same in any case");
    assert.equal(cache.count("b2"), 0);
    now += POSTER_INDEXED_COUNT_LIFETIME_MS;
    assert.equal(cache.count("a1"), 142, "at the limit it still stands");
    now += 1;
    assert.equal(cache.count("a1"), null, "past it, it is read again");
    assert.equal(cache.count("nobody"), null);
});

test("the counts the posts carry are kept as the freshest, and a negative or broken one is not believed", () => {
    const cache = new PosterIndexedCountCache();
    cache.rememberFrom([post("a", 7), post("b", null), post("c", undefined), post("d", Number.NaN)]);
    assert.equal(cache.count("a"), 7);
    assert.equal(cache.count("b"), null);
    assert.equal(cache.count("c"), null);
    assert.equal(cache.count("d"), null);
    cache.remember(new Map([["e", -4]]));
    assert.equal(cache.count("e"), 0);
});

test("the posters to read: once each, in order, only those with no count and that the cache does not know", () => {
    const cache = new PosterIndexedCountCache();
    cache.remember(new Map([["known", 3]]));
    const items = [post("a"), post("A", undefined, "again"), post("known"), post("withcount", 9), post("b", null), post("")];
    assert.deepEqual(posterUserIdsToRead(items, cache), ["a", "b"]);
    assert.deepEqual(posterUserIdsToRead([post("x", 1)], cache), []);
});

test("a post gets its poster's count where it has none; one that has a count is the same object", () => {
    const has = post("a", 5);
    const none = post("b");
    const filled = withPosterIndexedCounts([has, none, post("c")], new Map([["a", 99], ["b", 12]]));
    assert.equal(filled[0], has, "untouched");
    assert.equal(filled[1].collector.indexedCount, 12);
    assert.equal(none.collector.indexedCount, undefined, "the original is not changed");
    assert.equal(filled[2].collector.indexedCount, undefined, "no count known: none");
    const items = [none];
    assert.equal(withPosterIndexedCounts(items, new Map()), items, "nothing to fill: the same list");
});

test("a copy from a read without the count takes the same poster's count from the post it replaces, and only that poster's", () => {
    const seed = post("a", 40);
    assert.equal(keepingPosterIndexedCount(post("a", undefined, "copy"), seed).collector.indexedCount, 40);
    assert.equal(keepingPosterIndexedCount(post("a", 2, "copy"), seed).collector.indexedCount, 2, "its own count stands");
    assert.equal(keepingPosterIndexedCount(post("b", undefined, "copy"), seed).collector.indexedCount, undefined, "another poster");
    assert.equal(keepingPosterIndexedCount(post("a", undefined, "copy"), post("a")).collector.indexedCount, undefined, "the seed has none either");
    assert.equal(keepingPosterIndexedCount(post("a", undefined, "copy"), null).collector.indexedCount, undefined);
});

test("the read: rows in chunks of 80; a poster the view has no row for has indexed nothing", () => {
    assert.equal(POSTER_INDEXED_COUNT_CHUNK, 80);
    const ids = Array.from({length: 171}, (_, index) => `u${index}`);
    assert.deepEqual(posterIdChunks(ids).map((chunk) => chunk.length), [80, 80, 11]);
    assert.deepEqual(posterIdChunks([]), []);
    const counts = posterCountsFromRows(["A", "b", "c"], [{user_id: "a", indexed_species_count: 142}, {user_id: "b", indexed_species_count: null}, {user_id: 7}, {}]);
    assert.deepEqual(Array.from(counts.entries()).sort(), [["a", 142], ["b", 0], ["c", 0]]);
});

test("the ranking strip and the v1 feed fill the count with one batched read; a v2 page only notes it", () => {
    const timeline = read("src/data/discover-timeline.ts");
    assert.match(timeline, /const page = await fillPosterIndexedCounts\(deduped\.slice\(0, limit\)\)/);
    assert.match(timeline, /if \(rankedFromFeedItems\) rememberPosterIndexedCounts\(mappedCaptures\);\n\s+else captures = await fillPosterIndexedCounts\(mappedCaptures\);/);
    const reader = read("src/data/poster-indexed-counts.ts");
    assert.match(reader, /public_user_profile_stats_v1\?\$\{params\}/);
    assert.match(reader, /select: "user_id,indexed_species_count", user_id: `in\.\(\$\{chunk\.join\(","\)\}\)`/);
    const cards = read("src/app/[locale]/(authenticated)/app/discover-timeline-cards.tsx");
    assert.match(cards, /map\(\(sibling\) => keepingPosterIndexedCount\(sibling, seed\)\)/);
});
