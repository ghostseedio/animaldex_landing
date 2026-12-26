import "server-only";

import {getCatalogBehaviorPrincipleIndex, getUnifiedSpeciesEntries} from "@/data/database-species-pages";
import {getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {logDevPerfEvent} from "@/lib/dev-request-timing";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {fillPosterIndexedCounts, rememberPosterIndexedCounts} from "@/data/poster-indexed-counts";
import {
    DISCOVER_FEED_ITEMS_FUNCTION,
    RANKED_MISSING,
    appendRenewedFeedItems,
    callRankedFeedWithOneRetry,
    captureRowsOfFeedItems,
    composeRankedTimeline,
    discoverFeedItemsArgs,
    discoverRankedFeedArgs,
    feedMomentPageEntries,
    newDiscoverSessionAsOf,
    parseFeedItemsV2,
    planRankedPage,
    rankedFeedHasMore,
    splitFeedItemsV2,
    type FeedItemV2
} from "@/lib/discover-ranked-feed";
import {readUnseenActivity} from "@/lib/discover-activity";
import {getViewerUserId} from "@/lib/viewer";
import type {
    DiscoverAlignmentItem,
    DiscoverCaptureItem,
    DiscoverFeaturedItem,
    DiscoverFusionItem,
    DiscoverMediaAsset,
    DiscoverTimelineBundle,
    DiscoverTimelineCursor,
    DiscoverTimelineItem
} from "@/data/discover-types";
import {
    captureColumns,
    addedMediaAssets,
    discoverMediaAssets,
    mapAlignmentRow,
    mapAnimalTrialRow,
    mapCaptureRow,
    mapFusionRow,
    mapTradeRow,
    mediaAssetKey,
    olderCaptureColumns,
    parseDate,
    readString,
    tradeColumns,
    type QueryRow
} from "@/data/discover-cards";
import {getSpeciesHref} from "@/data/discover-public-posts";

export * from "@/data/discover-types";
export {
    getDiscoverAnimalTrialCohort,
    getDiscoverAnimalTrialEvidenceReference,
    getDiscoverCaptureById,
    getDiscoverCapturePostsForSitemap,
    getDiscoverPostById
} from "@/data/discover-public-posts";

/**
 * Discover for the person who is looking: their feed, the ranking strip under a post, and what belongs to their own card.
 * The entrance to the rest of Discover too: whoever wants a card's type or a shared post finds it here.
 */

/** The database as this reader may see it. */
type ReaderClient = NonNullable<ReturnType<typeof createSupabaseServerClient>>;
const rowsOf = (data: unknown) => (data ?? []) as QueryRow[];

/** Each capture once, where it first stands. */
function oncePerCapture<Item extends {captureId: string}>(items: Item[]) {
    const seen = new Set<string>();
    return items.filter(({captureId}) => !seen.has(captureId) && seen.add(captureId));
}

/** The AnimalDex number of every animal, by each name that a post may know it by. */
async function buildAnimalDexNumberIndex() {
    const entries = await getUnifiedSpeciesEntries();
    const index = new Map<string, number>();

    for (const entry of entries) {
        const number = getAnimalDexNumberFromEntry(entry);
        if (!number) continue;

        index.set(entry.slug.toLowerCase(), number);

        if (entry.normalizedIdentityKey) {
            index.set(entry.normalizedIdentityKey.toLowerCase(), number);
            index.set(entry.normalizedIdentityKey.toLowerCase().replace(/_/g, "-"), number);
        }

        if (entry.speciesProfileId) {
            index.set(entry.speciesProfileId.toLowerCase(), number);
        }
    }

    return index;
}

/** A capture is not shown beside the alignment or the fusion that it was made for, if they are of the same two minutes. */
const SAME_MOMENT_MS = 120_000;

function capturesShownByOthers(captures: DiscoverCaptureItem[], alignments: DiscoverAlignmentItem[], fusions: DiscoverFusionItem[]) {
    const dates = new Map(captures.map((item) => [item.captureId, parseDate(item.date)]));
    const others = [...alignments.map((item) => ({id: item.rewardedCaptureId, date: item.date})), ...fusions.map((item) => ({id: item.receiverCaptureId, date: item.date}))];
    return new Set(others.filter(({id, date}) => dates.has(id) && Math.abs(dates.get(id)! - parseDate(date)) < SAME_MOMENT_MS).map(({id}) => id));
}

/** The order of the unranked feed. Of one moment, the kinds in their own order. */
function newestFirst(left: DiscoverTimelineItem, right: DiscoverTimelineItem) {
    return parseDate(right.date) - parseDate(left.date) || left.sortRank - right.sortRank || left.id.localeCompare(right.id);
}

function timelineCursorForItem(item: DiscoverTimelineItem, afterCaptureId: string | null = null): DiscoverTimelineCursor {
    return {date: item.date, sortRank: item.sortRank, id: item.id, ...(afterCaptureId ? {afterCaptureId} : {})};
}

/** The last capture in a delivered page, which is where the next capture page starts. */
function lastDeliveredCaptureId(page: DiscoverTimelineItem[], previous: string | null) {
    for (let index = page.length - 1; index >= 0; index -= 1) {
        const item = page[index];
        if (item.kind === "capture") return item.captureId;
    }
    return previous;
}

function itemIsAfterTimelineCursor(item: DiscoverTimelineItem, cursor: DiscoverTimelineCursor) {
    return (parseDate(cursor.date) - parseDate(item.date) || item.sortRank - cursor.sortRank || item.id.localeCompare(cursor.id)) > 0;
}

const featuredItem = (item: DiscoverCaptureItem, kind: DiscoverFeaturedItem["kind"]): DiscoverFeaturedItem => ({
    captureId: item.captureId,
    animalName: item.animalName,
    imageSrc: item.imageSrc,
    href: item.href,
    kind,
    endorsementCount: item.endorsementCount,
    rarity: item.rarity
});

/** Above the feed: up to six of the most endorsed captures, then the rarest, twelve at most. */
function buildDiscoverFeatured(captures: DiscoverCaptureItem[]): DiscoverFeaturedItem[] {
    const oldestFirst = (left: DiscoverCaptureItem, right: DiscoverCaptureItem) => parseDate(left.date) - parseDate(right.date);
    const endorsed = captures
        .filter((item) => item.endorsementCount > 0)
        .sort((left, right) => right.endorsementCount - left.endorsementCount || right.rarity - left.rarity || oldestFirst(left, right))
        .slice(0, 6);
    const rare = [...captures]
        .sort((left, right) => right.rarity - left.rarity || right.endorsementCount - left.endorsementCount || oldestFirst(left, right))
        .slice(0, endorsed.length === 0 ? 10 : 8);

    return oncePerCapture([...endorsed.map((item) => featuredItem(item, "endorsed")), ...rare.map((item) => featuredItem(item, "rare"))]).slice(0, 12);
}

/**
 * One page of the ranked session feed: the items in the server's order, and what the server sent in all (the page is
 * "full" when that reaches the limit, captures and moments together). `fromFeedItems` is true when
 * `discover_feed_items_v2` answered (Ark moments ride inside the feed); false when it is the shipped v1 (captures only).
 */
type RankedFeedPage = {items: FeedItemV2[]; received: number; fromFeedItems: boolean};

/**
 * `discover_feed_items_v2` first: captures and Ark moments as one ranked list, the posts that were seen down-weighted (see
 * `src/lib/discover-ranked-feed.ts`). A server without it is asked for `discover_feed_ranked_v1`, which has no moments (the
 * page then reads them the old way). RANKED_MISSING when neither function is there; any other failure is retried once and
 * then thrown.
 */
async function fetchRankedDiscoverFeedPage(
    supabase: ReaderClient,
    limit: number,
    afterItemId: string | null,
    asOf: string
): Promise<RankedFeedPage | typeof RANKED_MISSING> {
    const answer = await callRankedFeedWithOneRetry<unknown>(
        async () => supabase.rpc(DISCOVER_FEED_ITEMS_FUNCTION, discoverFeedItemsArgs({asOf, limit, afterItemId})),
        {label: DISCOVER_FEED_ITEMS_FUNCTION}
    );
    if (answer !== RANKED_MISSING) return {...parseFeedItemsV2(answer), fromFeedItems: true};

    const older = await callRankedFeedWithOneRetry<unknown>(
        async () => supabase.rpc("discover_feed_ranked_v1", discoverRankedFeedArgs({asOf, limit, afterCaptureId: afterItemId})).select(captureColumns)
    );
    if (older === RANKED_MISSING) return RANKED_MISSING;
    const rows = rowsOf(older);
    return {items: rows.map((row) => ({kind: "capture" as const, id: readString(row, "capture_id") ?? "", row})), received: rows.length, fromFeedItems: false};
}

/** A page of the ranked feed as the reader gets it. `asOf`: the session it belongs to. `cursorItemId`: the item it continues after. */
type RankedPage = {items: FeedItemV2[]; fromFeedItems: boolean; hasMore: boolean; asOf: string; cursorItemId: string | null};

/** Null when the server does not have the ranked feed. */
async function readRankedPage(supabase: ReaderClient, limit: number, cursor: DiscoverTimelineCursor | null): Promise<RankedPage | null> {
    const {asOf, afterCaptureId: cursorItemId} = planRankedPage(cursor);
    const first = await fetchRankedDiscoverFeedPage(supabase, limit, cursorItemId, asOf);
    if (first === RANKED_MISSING) return null;
    // Judged on the items the server sent (captures and moments together), against the limit.
    const page = {items: first.items, fromFeedItems: first.fromFeedItems, hasMore: rankedFeedHasMore(first.received, limit), asOf, cursorItemId};
    if (!cursorItemId || page.hasMore) return page;

    // The session's list is exhausted: start one new session and append its first page.
    // Only when that has nothing either does the feed end ("You're caught up").
    const renewedAsOf = newDiscoverSessionAsOf();
    const renewed = await fetchRankedDiscoverFeedPage(supabase, limit, null, renewedAsOf);
    if (renewed === RANKED_MISSING) return page;
    return {...page, ...appendRenewedFeedItems(first, renewed, limit), fromFeedItems: first.fromFeedItems || renewed.fromFeedItems, asOf: renewedAsOf};
}

/** `discover_feed_shuffled_v1` clamps its page to this. */
const DISCOVER_FEED_RPC_MAX_LIMIT = 80;

/**
 * The unranked capture feed: newest first, with everything the reader has already scrolled past left out.
 *
 * `discover_feed_shuffled_v1` is the function iOS reads. Its name is history: since 20260905 it is a newest-first keyset
 * page over `discover_feed_v1` that excludes the viewer's `discover_feed_seen` rows, and for a signed-out viewer it returns
 * exactly what the view does. The seed is kept for its signature.
 *
 * Where it fails the view itself is read: a feed that repeats a post is better than no feed. Where that fails too, the older
 * columns alone: there are fewer of them to work out, and every database of ours has them.
 */
async function fetchNewestFeedRows(supabase: ReaderClient, limit: number, afterCaptureId: string | null): Promise<QueryRow[]> {
    const wanted = Math.max(limit, 24);
    const unseen = await supabase
        .rpc("discover_feed_shuffled_v1", {p_seed: "web", p_limit: Math.min(DISCOVER_FEED_RPC_MAX_LIMIT, wanted), p_after_capture_id: afterCaptureId})
        .select(captureColumns);
    if (!unseen.error) return rowsOf(unseen.data);
    logDevPerfEvent("discover.feed", "unseen rpc failed", {error: unseen.error.message});

    for (const columns of [captureColumns, olderCaptureColumns]) {
        const newest = await supabase.from("discover_feed_v1").select(columns).order("feed_activity_at", {ascending: false}).limit(wanted);
        if (!newest.error) return rowsOf(newest.data);
        logDevPerfEvent("discover.feed", "newest posts failed", {error: newest.error.message});
    }
    return [];
}

export async function getDiscoverTimelineBundle(limit = 60, cursor: DiscoverTimelineCursor | null = null): Promise<DiscoverTimelineBundle> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return {timeline: [], featured: [], nextCursor: null};

    // The ranked session feed is for signed-in readers (the RPC is not open to anon).
    const signedIn = Boolean(await getViewerUserId());
    let ranked: RankedPage | null = null;
    try {
        if (signedIn) ranked = await readRankedPage(supabase, limit, cursor);
    } catch (error) {
        // A failed ranked call (retried once) is an error, never a reason to continue a ranked
        // cursor in the shipped feed. The first page cannot throw into the page render: an empty feed.
        if (cursor) throw error;
        return {timeline: [], featured: [], nextCursor: null};
    }

    const afterCaptureId = cursor?.afterCaptureId?.trim() || null;
    // A keyset cursor reads the next captures directly. Without one, a cursor
    // page still has to over-read from the top and filter.
    const candidateLimit = cursor && !afterCaptureId ? Math.max(120, limit * 8) : Math.max(limit + 1, 24);
    const activityLimit = Math.max(12, Math.min(48, Math.ceil(Math.max(candidateLimit, cursor ? 96 : 0) / 2)));
    // (3.2's Debates replaced the battles: an old one has its link, and no place in the feed. The debates join it from `getDiscoverDebates`.)
    const readActivity = async (name: string, columns: string, orderColumn: string) =>
        rowsOf((await readUnseenActivity(supabase, `${name}_unseen_v1`, `${name}_v1`, columns, orderColumn, activityLimit, signedIn)).data);
    const [feedRows, alignmentRows, fusionRows, tradeRows, trialRows, animalDexNumbers, behaviorPrinciples, speciesHref] = await Promise.all([
        ranked ? captureRowsOfFeedItems(ranked.items) as QueryRow[] : fetchNewestFeedRows(supabase, candidateLimit, afterCaptureId),
        readActivity("discover_alignment_timeline", "*", "completed_at"),
        readActivity("discover_principle_fusion_timeline", "*", "created_at"),
        readActivity("discover_trade_history", tradeColumns, "completed_at"),
        readActivity("discover_animal_trial_timeline", "*", "completed_at"),
        buildAnimalDexNumberIndex(),
        getCatalogBehaviorPrincipleIndex(),
        getSpeciesHref()
    ]);

    // DISCOVER-INDEXED (as iOS): the poster's Indexed count rides only in `discover_feed_items_v2`. Note the counts it carried (the ranking strip under a post
    // reuses them); a page that came from the v1 feed has none, so one batched read fills it. A v2 page is not read again: a poster without a stats row is null
    // there by design.
    let captures = feedRows.map((row) => mapCaptureRow(row, animalDexNumbers, behaviorPrinciples));
    if (ranked?.fromFeedItems) rememberPosterIndexedCounts(captures);
    else captures = await fillPosterIndexedCounts(captures);
    const alignments = alignmentRows.map(mapAlignmentRow);
    const fusions = fusionRows.map(mapFusionRow);
    const activity: DiscoverTimelineItem[] = [...alignments, ...fusions, ...tradeRows.map(mapTradeRow), ...trialRows.map((row) => mapAnimalTrialRow(row, speciesHref))];
    const shownByOthers = capturesShownByOthers(captures, alignments, fusions);
    const shown: DiscoverTimelineItem[] = captures.filter((item) => !shownByOthers.has(item.captureId));
    const featured = buildDiscoverFeatured(captures);

    if (ranked) {
        // The server decided the order of the captures: keep it. Activity cards are slotted in
        // between. The feed has ended when the server sent fewer captures than asked for.
        const {items, hasMore, asOf, cursorItemId, fromFeedItems} = ranked;
        const timeline = composeRankedTimeline(shown, activity, {feedEnded: !hasMore});
        // The next page starts after the last ITEM the server sent: a capture, or a moment when the page ended on one.
        const lastItemId = items[items.length - 1]?.id;
        const last = timeline[timeline.length - 1];
        return {
            timeline,
            featured,
            nextCursor: hasMore && last && lastItemId ? {...timelineCursorForItem(last, lastItemId), asOf} : null,
            // Moments follow the nearest capture the page really shows (one dropped above is not an anchor).
            ...(fromFeedItems
                ? {arkMoments: feedMomentPageEntries(splitFeedItemsV2(items, {cursorItemId, keepCapture: (id) => !shownByOthers.has(id)}).moments), arkMomentsFromFeed: true}
                : {})
        };
    }

    // On a cursor page the activity lists are still read from the top, so the
    // merge has to be wide enough to hold the ones the cursor will discard;
    // otherwise they crowd the next captures out of the merged list.
    const merged = [...shown, ...activity].sort(newestFirst).slice(0, cursor ? candidateLimit + activityLimit * 4 : candidateLimit);
    const rest = cursor ? merged.filter((item) => itemIsAfterTimelineCursor(item, cursor)) : merged;
    const timeline = rest.slice(0, limit);
    return {
        timeline,
        featured,
        nextCursor: rest.length > limit && timeline.length
            ? timelineCursorForItem(timeline[timeline.length - 1], lastDeliveredCaptureId(timeline, afterCaptureId))
            : null
    };
}

export function seedTimelineWithFocusPost(
    timeline: DiscoverTimelineItem[],
    focusPost: DiscoverTimelineItem | null
) {
    if (!focusPost) return timeline;
    if (timeline.some((item) => item.id === focusPost.id)) return timeline;
    return [focusPost, ...timeline];
}

const RANKING_SIBLING_PAGE_SIZE = 10;

/** The other posts of a post's animal, by score: a page of the strip under it. */
export async function getDiscoverRankingSiblings(options: {
    captureId: string;
    speciesProfileId?: string | null;
    normalizedIdentityKey?: string | null;
    offset?: number;
    limit?: number;
}): Promise<{items: DiscoverCaptureItem[]; hasMore: boolean; nextOffset: number | null}> {
    const supabase = createSupabaseServerClient();
    const captureId = options.captureId.trim();
    const speciesProfileId = options.speciesProfileId?.trim() || null;
    const identityKey = options.normalizedIdentityKey?.trim().toLowerCase() || null;
    const offset = Math.max(0, options.offset ?? 0);
    const limit = Math.min(24, Math.max(1, options.limit ?? RANKING_SIBLING_PAGE_SIZE));

    if (!supabase || !captureId || (!speciesProfileId && !identityKey)) {
        return {items: [], hasMore: false, nextOffset: null};
    }

    const {data, error} = await supabase
        .from("discover_feed_v1")
        .select(captureColumns)
        .match(speciesProfileId ? {species_profile_id: speciesProfileId} : {normalized_identity_key: identityKey})
        .order("score", {ascending: false})
        .order("capture_created_at", {ascending: false})
        .range(offset, offset + limit);
    const rows = rowsOf(data);
    if (error || !rows.length) return {items: [], hasMore: false, nextOffset: null};

    const [animalDexNumbers, behaviorPrinciples] = await Promise.all([buildAnimalDexNumberIndex(), getCatalogBehaviorPrincipleIndex()]);
    const cards = oncePerCapture(rows.map((row) => mapCaptureRow(row, animalDexNumbers, behaviorPrinciples)));
    const hasMore = rows.length > limit;
    // DISCOVER-INDEXED (PARITY-GAPS, as iOS): these are `discover_feed_v1` rows, which do not carry the poster's Indexed count, so each collector's header
    // ("@user · N indexed") had none. One batched `public_user_profile_stats_v1` read fills the page, cached per poster for 15 minutes.
    const page = await fillPosterIndexedCounts(cards.slice(0, limit));

    // Pin the seed capture to the front on the first page so horizontal swipe starts on the focused post.
    if (offset === 0) {
        const seedIndex = page.findIndex((item) => item.captureId === captureId);
        if (seedIndex > 0) {
            const [seed] = page.splice(seedIndex, 1);
            page.unshift(seed);
        }
    }

    return {
        items: page,
        hasMore,
        nextOffset: hasMore ? offset + limit : null
    };
}

/**
 * Every media row on a capture the signed-in person owns, in detail order.
 *
 * The owner's card has no public feed row to read media from — a private
 * capture has none at all — so it used to open with a single image however many
 * the capture held. Read with the viewer's own session, so row security decides
 * what comes back; any failure returns nothing and the card falls back to its
 * one primary image.
 */
export async function getOwnedCaptureMediaAssets(captureId: string): Promise<DiscoverMediaAsset[]> {
    const normalizedCaptureId = captureId.trim();
    if (!normalizedCaptureId) return [];

    const supabase = createSupabaseServerClient();
    if (!supabase) return [];

    const {data, error} = await supabase
        .from("capture_images")
        .select("capture_id,id,storage_bucket,storage_path,mime_type,media_kind,duration_ms,sort_order,created_at,poster_storage_bucket,poster_storage_path,observation_id")
        .eq("capture_id", normalizedCaptureId);

    const rows = rowsOf(data);
    if (error || !rows.length) return [];

    const {timeline, coverFirst} = discoverMediaAssets(
        {capture_id: normalizedCaptureId, media_assets: rows},
        normalizedCaptureId
    );
    const rowsById = new Map(rows.map((row) => [mediaAssetKey(row), row]));

    // What the owner needs in order to manage the media, which a feed card
    // never carries.
    return (coverFirst ?? timeline).map((asset) => {
        const row = rowsById.get(asset.id);
        const rowId = row ? readString(row, "id") : null;
        if (!row || !rowId) return asset;
        return {
            ...asset,
            mediaRowId: rowId,
            hasIndependentAnalysis: Boolean(readString(row, "observation_id")),
            createdAt: readString(row, "created_at")
        };
    });
}

/**
 * What somebody else added to the card that is open: the photos and films the server has checked (`card_added_media_v1`). Without an
 * answer the card has its own pages only.
 */
export async function getAddedCaptureMediaAssets(captureId: string): Promise<DiscoverMediaAsset[]> {
    const supabase = createSupabaseServerClient();
    if (!supabase || !captureId.trim()) return [];

    const {data, error} = await supabase.rpc("card_added_media_v1", {p_capture_id: captureId.trim()});
    return error ? [] : addedMediaAssets(captureId.trim(), rowsOf(data));
}

/** Whether the signed-in owner has marked this capture as one of their pets. */
export async function getOwnedCapturePetState(captureId: string): Promise<boolean> {
    const normalizedCaptureId = captureId.trim();
    if (!normalizedCaptureId) return false;

    const supabase = createSupabaseServerClient();
    if (!supabase) return false;

    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return false;

    const {data, error} = await supabase
        .from("profile_pets")
        .select("capture_id")
        .eq("user_id", user.id)
        .eq("capture_id", normalizedCaptureId)
        .limit(1);

    return !error && Boolean(data?.length);
}
