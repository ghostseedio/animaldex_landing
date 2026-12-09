import assert from "node:assert/strict";
import test from "node:test";
import {
    DISCOVER_FEED_ITEMS_FUNCTION,
    DISCOVER_SESSION_CLOCK_MARGIN_MS,
    FEED_MOMENT_ANCHOR_CHAIN,
    RANKED_MISSING,
    appendRenewedFeedItems,
    appendRenewedRankedPage,
    callRankedFeedWithOneRetry,
    captureRowsOfFeedItems,
    capturePostId,
    discoverFeedItemsArgs,
    feedMomentPageEntries,
    isRankedFeedFunctionMissing,
    parseFeedItemsV2,
    planRankedPage,
    composeRankedTimeline,
    discoverRankedFeedArgs,
    newDiscoverSessionAsOf,
    parseDiscoverSessionAsOf,
    rankedFeedHasMore,
    splitFeedItemsV2
} from "@/lib/discover-ranked-feed";

const NOW = Date.parse("2026-11-17T14:00:00.000Z");
const CURSOR = "33333333-3333-3333-3333-000000000007";

test("a new session starts a few seconds in the past and doubles as the seed", () => {
    const asOf = newDiscoverSessionAsOf(NOW);
    assert.equal(asOf, "2026-11-17T13:59:55.000Z");
    assert.equal(Date.parse(asOf), NOW - DISCOVER_SESSION_CLOCK_MARGIN_MS);
    const args = discoverRankedFeedArgs({asOf, limit: 24});
    assert.equal(args.p_seed, asOf);
    assert.equal(args.p_as_of, asOf);
    assert.equal(args.p_scope, "recommended");
    assert.equal("p_after_capture_id" in args, false, "the first page has no cursor");
});

test("every page of a session sends the same session and the cursor", () => {
    const asOf = newDiscoverSessionAsOf(NOW);
    const first = discoverRankedFeedArgs({asOf, limit: 8});
    const next = discoverRankedFeedArgs({asOf, limit: 8, afterCaptureId: CURSOR});
    assert.equal(next.p_as_of, first.p_as_of);
    assert.equal(next.p_seed, first.p_seed);
    assert.equal(next.p_after_capture_id, CURSOR);
});

test("the page size is clamped to what the server accepts", () => {
    assert.equal(discoverRankedFeedArgs({asOf: "x", limit: 500}).p_limit, 80);
    assert.equal(discoverRankedFeedArgs({asOf: "x", limit: 0}).p_limit, 1);
});

test("a session read back from a request is a past ISO date, or nothing", () => {
    assert.equal(parseDiscoverSessionAsOf("2026-11-17T13:59:55.000Z", NOW), "2026-11-17T13:59:55.000Z");
    assert.equal(parseDiscoverSessionAsOf("2026-11-17T13:59:55Z", NOW), "2026-11-17T13:59:55.000Z");
    assert.equal(parseDiscoverSessionAsOf("not a date", NOW), null);
    assert.equal(parseDiscoverSessionAsOf("", NOW), null);
    assert.equal(parseDiscoverSessionAsOf(null, NOW), null);
    assert.equal(parseDiscoverSessionAsOf("2027-01-01T00:00:00Z", NOW), null, "a session in the future is refused");
});

test("a page shorter than asked for is the end of the feed; an empty one always is", () => {
    assert.equal(rankedFeedHasMore(8, 8), true);
    assert.equal(rankedFeedHasMore(7, 8), false);
    assert.equal(rankedFeedHasMore(0, 8), false);
});

const item = (id: string, date: string) => ({id, date});

test("activity cards are slotted between captures, newest first, and keep the server order of captures", () => {
    const captures = Array.from({length: 13}, (_, i) => item(`c${i}`, `2026-11-0${(i % 9) + 1}T00:00:00Z`));
    const activity = [item("old", "2026-10-01T00:00:00Z"), item("new", "2026-11-16T00:00:00Z"), item("mid", "2026-11-01T00:00:00Z")];
    const merged = composeRankedTimeline(captures, activity, {every: 6, feedEnded: false});
    assert.deepEqual(merged.filter((entry) => entry.id.startsWith("c")).map((entry) => entry.id), captures.map((entry) => entry.id));
    assert.deepEqual(merged.slice(0, 8).map((entry) => entry.id), ["c0", "c1", "c2", "c3", "c4", "c5", "new", "c6"]);
    assert.equal(merged.filter((entry) => !entry.id.startsWith("c")).length, 2, "two slots for 13 captures; the third card waits");
});

test("leftover activity is shown only once the feed has ended", () => {
    const captures = [item("c0", "2026-11-01T00:00:00Z"), item("c1", "2026-11-01T00:00:00Z")];
    const activity = [item("a", "2026-11-16T00:00:00Z")];
    assert.deepEqual(composeRankedTimeline(captures, activity, {feedEnded: false}).map((entry) => entry.id), ["c0", "c1"]);
    assert.deepEqual(composeRankedTimeline(captures, activity, {feedEnded: true}).map((entry) => entry.id), ["c0", "c1", "a"]);
    assert.deepEqual(composeRankedTimeline([], activity, {feedEnded: false}).map((entry) => entry.id), ["a"], "no captures at all: the activity is the feed");
});

test("only a missing function is a reason to use the shipped feed", () => {
    assert.equal(isRankedFeedFunctionMissing({code: "PGRST202", message: "x"}), true);
    assert.equal(isRankedFeedFunctionMissing({status: 404}), true);
    assert.equal(isRankedFeedFunctionMissing({message: "Could not find the function public.discover_feed_ranked_v1(...)"}), true);
    assert.equal(isRankedFeedFunctionMissing({code: "57014", message: "canceling statement due to statement timeout"}), false);
    assert.equal(isRankedFeedFunctionMissing({status: 500}), false);
    assert.equal(isRankedFeedFunctionMissing(null), false);
});

test("a ranked call: a missing function is reported, other errors are retried once and then thrown", async () => {
    let calls = 0;
    assert.equal(await callRankedFeedWithOneRetry(async () => {
        calls += 1;
        return {data: null, error: {code: "PGRST202", message: "missing"}};
    }, {retryDelayMs: 0}), RANKED_MISSING);
    assert.equal(calls, 1, "a missing function is not retried");

    calls = 0;
    const healed = await callRankedFeedWithOneRetry(async () => {
        calls += 1;
        return calls === 1 ? {data: null, error: {code: "57014", message: "timeout"}} : {data: [1, 2, 3], error: null};
    }, {retryDelayMs: 0});
    assert.deepEqual(healed, [1, 2, 3]);
    assert.equal(calls, 2);

    calls = 0;
    await assert.rejects(callRankedFeedWithOneRetry(async () => {
        calls += 1;
        return {data: null, error: {code: "XX000", message: "boom"}};
    }, {retryDelayMs: 0}), /boom/);
    assert.equal(calls, 2, "tried once more, then the error: the shipped feed is not used");
});

test("a cursor continues its session only with both the last capture and the session; otherwise a new session starts", () => {
    const now = NOW;
    const continued = planRankedPage({afterCaptureId: CURSOR, asOf: "2026-11-17T13:59:00.000Z"}, now);
    assert.deepEqual(continued, {asOf: "2026-11-17T13:59:00.000Z", afterCaptureId: CURSOR, startsSession: false});
    for (const cursor of [null, {afterCaptureId: CURSOR}, {afterCaptureId: CURSOR, asOf: "garbage"}, {asOf: "2026-11-17T13:59:00.000Z"}, {afterCaptureId: null, asOf: null}]) {
        const plan = planRankedPage(cursor, now);
        assert.equal(plan.startsSession, true);
        assert.equal(plan.afterCaptureId, null, "no cursor call without a session");
        assert.equal(plan.asOf, newDiscoverSessionAsOf(now));
    }
});

test("an exhausted session starts one new session and appends its page; the feed ends when that is empty or short", () => {
    const id = (row: {id: string}) => row.id;
    const first = [{id: "a"}, {id: "b"}];
    const renewed = Array.from({length: 8}, (_, i) => ({id: i === 0 ? "b" : `n${i}`}));
    const merged = appendRenewedRankedPage(first, renewed, 8, id);
    assert.deepEqual(merged.rows.map(id), ["a", "b", "n1", "n2", "n3", "n4", "n5", "n6", "n7"], "rows already on the page are not repeated");
    assert.equal(merged.hasMore, true, "the new session has a full page: the feed goes on");
    assert.equal(appendRenewedRankedPage(first, [], 8, id).hasMore, false, "a new session with nothing ends the feed");
    assert.deepEqual(appendRenewedRankedPage(first, [], 8, id).rows.map(id), ["a", "b"]);
});

// ---- 3.4 P3c: discover_feed_items_v2

const cap = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mom = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const capRow = (n: number) => ({item_kind: "capture", item_id: cap(n), capture: {capture_id: cap(n), animal_name: `Animal ${n}`, media_assets: []}, moment: null});
const momRow = (n: number) => ({item_kind: "ark_moment", item_id: mom(n), capture: null, moment: {moment_id: mom(n), kind: "first_aboard", tier: "public", ark_day: 12, species_name: "Song Sparrow"}});

test("v2 takes the same arguments as v1 with the cursor named p_after_item_id", () => {
    assert.equal(DISCOVER_FEED_ITEMS_FUNCTION, "discover_feed_items_v2");
    const asOf = newDiscoverSessionAsOf(NOW);
    const first = discoverFeedItemsArgs({asOf, limit: 8});
    assert.deepEqual(first, {p_seed: asOf, p_limit: 8, p_as_of: asOf, p_scope: "recommended"});
    assert.equal("p_after_item_id" in first, false);
    const next = discoverFeedItemsArgs({asOf, limit: 8, afterItemId: CURSOR});
    assert.equal(next.p_after_item_id, CURSOR);
    assert.equal("p_after_capture_id" in next, false);
    assert.equal(discoverFeedItemsArgs({asOf, limit: 500}).p_limit, 80);
});

test("v2 rows become v1 capture rows and moments in the server's order; an unknown kind is skipped but counted", () => {
    const rows = [capRow(1), capRow(2), capRow(3), momRow(1), capRow(4), {item_kind: "ad", item_id: "x", capture: null, moment: null}, {item_kind: "capture", item_id: cap(9), capture: null}, null];
    const parsed = parseFeedItemsV2(rows);
    assert.equal(parsed.received, 8, "every row the server sent counts toward the limit");
    assert.deepEqual(parsed.items.map((item) => `${item.kind}:${item.id}`), [
        `capture:${cap(1)}`, `capture:${cap(2)}`, `capture:${cap(3)}`, `ark_moment:${mom(1)}`, `capture:${cap(4)}`
    ]);
    // The capture rows are the discover_feed_v1 rows (same keys), ready for the existing mapper.
    assert.deepEqual(captureRowsOfFeedItems(parsed.items).map((row) => row.capture_id), [cap(1), cap(2), cap(3), cap(4)]);
    assert.equal(captureRowsOfFeedItems(parsed.items)[0].animal_name, "Animal 1");
    // A row whose capture object lacks its id gets the item id.
    const bare = parseFeedItemsV2([{item_kind: "capture", item_id: cap(5), capture: {animal_name: "X"}, moment: null}]);
    assert.equal(captureRowsOfFeedItems(bare.items)[0].capture_id, cap(5));
    assert.deepEqual(parseFeedItemsV2(null), {items: [], received: 0});
    assert.deepEqual(parseFeedItemsV2({}), {items: [], received: 0});
});

test("a moment follows the nearest capture before it; captures dropped by the timeline are not anchors", () => {
    const {items} = parseFeedItemsV2([capRow(1), capRow(2), capRow(3), capRow(4), momRow(1), capRow(5), capRow(6)]);
    const all = splitFeedItemsV2(items);
    assert.equal(all.captureRows.length, 6);
    assert.equal(all.moments.length, 1);
    assert.equal(all.moments[0].afterCaptureId, cap(4));
    assert.deepEqual(all.moments[0].earlierCaptureIds, [cap(3), cap(2), cap(1)]);
    assert.equal(all.moments[0].row.moment_id, mom(1));
    // Capture 4 is dropped (an alignment card already shows it): the moment follows capture 3.
    const dropped = splitFeedItemsV2(items, {keepCapture: (id) => id !== cap(4)});
    assert.deepEqual(dropped.captureRows.map((row) => row.capture_id), [cap(1), cap(2), cap(3), cap(5), cap(6)]);
    assert.equal(dropped.moments[0].afterCaptureId, cap(3));
    assert.deepEqual(dropped.moments[0].earlierCaptureIds, [cap(2), cap(1)]);
    // The anchors the client gets are post ids.
    assert.equal(capturePostId(cap(4)), `capture-${cap(4)}`);
    assert.deepEqual(feedMomentPageEntries(all.moments)[0], {
        afterPostId: `capture-${cap(4)}`,
        earlierPostIds: [`capture-${cap(3)}`, `capture-${cap(2)}`, `capture-${cap(1)}`],
        row: all.moments[0].row
    });
});

test("a moment with no capture before it on its page follows the cursor item, or nothing on a first page", () => {
    const {items} = parseFeedItemsV2([momRow(1), capRow(1)]);
    assert.equal(splitFeedItemsV2(items, {cursorItemId: cap(0)}).moments[0].afterCaptureId, cap(0));
    assert.equal(splitFeedItemsV2(items).moments[0].afterCaptureId, null);
    assert.deepEqual(feedMomentPageEntries(splitFeedItemsV2(items).moments)[0].afterPostId, null);
});

test("the fallback chain is bounded and nearest first", () => {
    const {items} = parseFeedItemsV2([...Array.from({length: 20}, (_, i) => capRow(i + 1)), momRow(1)]);
    const [moment] = splitFeedItemsV2(items).moments;
    assert.equal(moment.afterCaptureId, cap(20));
    assert.equal(moment.earlierCaptureIds.length, FEED_MOMENT_ANCHOR_CHAIN);
    assert.equal(moment.earlierCaptureIds[0], cap(19));
});

test("a page is full when the server sent the limit in ITEMS, moments included", () => {
    // 7 captures and 1 moment: 8 items = full page = there is more, though only 7 captures arrived.
    const full = parseFeedItemsV2([capRow(1), capRow(2), capRow(3), capRow(4), momRow(1), capRow(5), capRow(6), capRow(7)]);
    assert.equal(captureRowsOfFeedItems(full.items).length, 7);
    assert.equal(rankedFeedHasMore(full.received, 8), true);
    // 7 items (6 captures and a moment): short = the end, whatever the capture count.
    const short = parseFeedItemsV2([capRow(1), capRow(2), capRow(3), capRow(4), momRow(1), capRow(5), capRow(6)]);
    assert.equal(rankedFeedHasMore(short.received, 8), false);
});

test("an exhausted v2 session appends the new session's items, once each, and judges 'more' on the new session's items", () => {
    const first = parseFeedItemsV2([capRow(1), capRow(2)]);
    const renewedRows = [capRow(2), capRow(10), capRow(11), momRow(1), capRow(12), capRow(13), capRow(14), capRow(15)];
    const renewed = parseFeedItemsV2(renewedRows);
    const merged = appendRenewedFeedItems(first, renewed, 8);
    assert.deepEqual(merged.items.map((item) => item.id), [cap(1), cap(2), cap(10), cap(11), mom(1), cap(12), cap(13), cap(14), cap(15)]);
    assert.equal(merged.hasMore, true);
    // The moment follows the capture before it in the MERGED list, not one from the other session.
    assert.equal(splitFeedItemsV2(merged.items).moments[0].afterCaptureId, cap(11));
    // A repeated moment is not added twice.
    const again = appendRenewedFeedItems(parseFeedItemsV2([capRow(1), momRow(1)]), parseFeedItemsV2([momRow(1), capRow(3)]), 8);
    assert.deepEqual(again.items.map((item) => item.id), [cap(1), mom(1), cap(3)]);
    assert.equal(again.hasMore, false);
    assert.equal(appendRenewedFeedItems(first, parseFeedItemsV2([]), 8).hasMore, false, "a new session with nothing ends the feed");
});

test("a missing v2 function is reported as missing (the page then uses v1 and the old moments read)", async () => {
    let calls = 0;
    const answer = await callRankedFeedWithOneRetry(async () => {
        calls += 1;
        return {data: null, error: {code: "PGRST202", message: "Could not find the function public.discover_feed_items_v2(p_as_of, p_limit) in the schema cache"}};
    }, {retryDelayMs: 0, label: DISCOVER_FEED_ITEMS_FUNCTION});
    assert.equal(answer, RANKED_MISSING);
    assert.equal(calls, 1);
    await assert.rejects(callRankedFeedWithOneRetry(async () => ({data: null, error: {code: "XX000", message: "boom"}}), {retryDelayMs: 0, label: DISCOVER_FEED_ITEMS_FUNCTION}), /discover_feed_items_v2 failed: boom/);
});
