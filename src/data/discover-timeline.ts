import "server-only";

import {getCatalogBehaviorPrincipleIndex, getUnifiedSpeciesEntries} from "@/data/database-species-pages";
import {getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {logDevPerfEvent} from "@/lib/dev-request-timing";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";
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
    DiscoverAnimalTrialItem,
    DiscoverCaptureItem,
    DiscoverChallengeItem,
    DiscoverFeaturedItem,
    DiscoverFusionItem,
    DiscoverMediaAsset,
    DiscoverTimelineBundle,
    DiscoverTimelineCursor,
    DiscoverTimelineItem,
    DiscoverTradeItem
} from "@/data/discover-types";
import {
    compatibilityFeedSelect,
    discoverMediaAssets,
    discoverTradeSelect,
    mapAlignmentRow,
    mapAnimalTrialRow,
    mapCaptureRow,
    mapFusionRow,
    mapTradeRow,
    mediaAssetKey,
    parseDate,
    type QueryRow,
    readString,
    richFeedSelect
} from "@/data/discover-cards";
import {speciesHrefOrDirectory} from "@/data/discover-public-posts";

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

type DiscoverSupabaseClient = NonNullable<
    ReturnType<typeof createSupabaseServerClient> | ReturnType<typeof createSupabasePublicClient>
>;

const DUPLICATE_CAPTURE_WINDOW_MS = 120_000;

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

function excludedCaptureIds(
    captures: DiscoverCaptureItem[],
    alignments: DiscoverAlignmentItem[],
    fusions: DiscoverFusionItem[]
) {
    const captureById = new Map(captures.map((item) => [item.captureId, item]));
    const excluded = new Set<string>();

    for (const proof of alignments) {
        const capture = captureById.get(proof.rewardedCaptureId);
        if (!capture) continue;
        if (Math.abs(parseDate(capture.date) - parseDate(proof.date)) < DUPLICATE_CAPTURE_WINDOW_MS) {
            excluded.add(proof.rewardedCaptureId);
        }
    }

    for (const fusion of fusions) {
        const capture = captureById.get(fusion.receiverCaptureId);
        if (!capture) continue;
        if (Math.abs(parseDate(capture.date) - parseDate(fusion.date)) < DUPLICATE_CAPTURE_WINDOW_MS) {
            excluded.add(fusion.receiverCaptureId);
        }
    }

    return excluded;
}

function buildDiscoverTimeline(
    captures: DiscoverCaptureItem[],
    alignments: DiscoverAlignmentItem[],
    fusions: DiscoverFusionItem[],
    challenges: DiscoverChallengeItem[],
    trades: DiscoverTradeItem[],
    limit = 60,
    animalTrials: DiscoverAnimalTrialItem[] = []
): DiscoverTimelineItem[] {
    const excluded = excludedCaptureIds(captures, alignments, fusions);
    const captureItems = captures
        .filter((item) => !excluded.has(item.captureId))
        .map((item) => item as DiscoverTimelineItem);

    const items: DiscoverTimelineItem[] = [
        ...captureItems,
        ...alignments,
        ...fusions,
        ...challenges,
        ...trades,
        ...animalTrials
    ];

    return items
        .sort((left, right) => {
            const leftDate = parseDate(left.date);
            const rightDate = parseDate(right.date);
            if (leftDate === rightDate) {
                if (left.sortRank !== right.sortRank) return left.sortRank - right.sortRank;
                return left.id.localeCompare(right.id);
            }
            return rightDate - leftDate;
        })
        .slice(0, limit);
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
    const itemDate = parseDate(item.date);
    const cursorDate = parseDate(cursor.date);
    if (itemDate !== cursorDate) return itemDate < cursorDate;
    if (item.sortRank !== cursor.sortRank) return item.sortRank > cursor.sortRank;
    return item.id.localeCompare(cursor.id) > 0;
}

function buildDiscoverFeatured(captures: DiscoverCaptureItem[]): DiscoverFeaturedItem[] {
    const topEndorsed = captures
        .filter((item) => item.endorsementCount > 0)
        .sort((left, right) => {
            if (left.endorsementCount !== right.endorsementCount) return right.endorsementCount - left.endorsementCount;
            if (left.rarity !== right.rarity) return right.rarity - left.rarity;
            return parseDate(left.date) - parseDate(right.date);
        })
        .map((item) => ({
            captureId: item.captureId,
            animalName: item.animalName,
            imageSrc: item.imageSrc,
            href: item.href,
            kind: "endorsed" as const,
            endorsementCount: item.endorsementCount,
            rarity: item.rarity
        }));

    const rareFinds = [...captures]
        .sort((left, right) => {
            if (left.rarity !== right.rarity) return right.rarity - left.rarity;
            if (left.endorsementCount !== right.endorsementCount) return right.endorsementCount - left.endorsementCount;
            return parseDate(left.date) - parseDate(right.date);
        })
        .map((item) => ({
            captureId: item.captureId,
            animalName: item.animalName,
            imageSrc: item.imageSrc,
            href: item.href,
            kind: "rare" as const,
            endorsementCount: item.endorsementCount,
            rarity: item.rarity
        }));

    const seen = new Set<string>();
    const result: DiscoverFeaturedItem[] = [];

    for (const item of topEndorsed.slice(0, 6)) {
        if (seen.has(item.captureId)) continue;
        seen.add(item.captureId);
        result.push(item);
    }

    const rareLimit = result.length === 0 ? 10 : 8;
    for (const item of rareFinds.slice(0, rareLimit)) {
        if (seen.has(item.captureId)) continue;
        seen.add(item.captureId);
        result.push(item);
        if (result.length >= 12) break;
    }

    return result;
}

/**
 * The session feed: `discover_feed_ranked_v1` ranks every post, the seen ones down-weighted (see
 * `src/lib/discover-ranked-feed.ts`). RANKED_MISSING when the function is not on the server yet; any
 * other failure is retried once and then thrown.
 */
async function fetchRankedDiscoverFeedRows(
    supabase: DiscoverSupabaseClient,
    limit: number,
    afterCaptureId: string | null,
    asOf: string
): Promise<QueryRow[] | typeof RANKED_MISSING> {
    const result = await callRankedFeedWithOneRetry(async () => {
        const {data, error} = await supabase
            .rpc("discover_feed_ranked_v1", discoverRankedFeedArgs({asOf, limit, afterCaptureId}))
            .select(richFeedSelect);
        return {data: (data ?? null) as unknown as QueryRow[] | null, error};
    });
    if (result === RANKED_MISSING) return RANKED_MISSING;
    return result;
}

/**
 * One page of the ranked session feed: the items in the server's order, and what the server sent in all (the page is
 * "full" when that reaches the limit, captures and moments together). `fromFeedItems` is true when
 * `discover_feed_items_v2` answered (Ark moments ride inside the feed); false when it is the shipped v1 (captures only).
 */
type RankedFeedPage = {items: FeedItemV2[]; received: number; fromFeedItems: boolean};

/**
 * `discover_feed_items_v2` first (captures and Ark moments as one ranked list); a server without it (PGRST202) is
 * answered by `discover_feed_ranked_v1` exactly as before, with no moments (the page then reads them the old way).
 * RANKED_MISSING when neither function is on the server; any other failure is retried once and then thrown.
 */
async function fetchRankedDiscoverFeedPage(
    supabase: DiscoverSupabaseClient,
    limit: number,
    afterItemId: string | null,
    asOf: string
): Promise<RankedFeedPage | typeof RANKED_MISSING> {
    const answer = await callRankedFeedWithOneRetry(
        async () => {
            const {data, error} = await supabase.rpc(DISCOVER_FEED_ITEMS_FUNCTION, discoverFeedItemsArgs({asOf, limit, afterItemId}));
            return {data: (data ?? null) as unknown, error};
        },
        {label: DISCOVER_FEED_ITEMS_FUNCTION}
    );
    if (answer !== RANKED_MISSING) {
        const parsed = parseFeedItemsV2(answer);
        return {...parsed, fromFeedItems: true};
    }
    const rows = await fetchRankedDiscoverFeedRows(supabase, limit, afterItemId, asOf);
    if (rows === RANKED_MISSING) return RANKED_MISSING;
    return {
        items: rows.map((row) => ({kind: "capture" as const, id: readString(row, "capture_id") ?? "", row})),
        received: rows.length,
        fromFeedItems: false
    };
}

/** `discover_feed_shuffled_v1` clamps its page to this. */
const DISCOVER_FEED_RPC_MAX_LIMIT = 80;

/**
 * The signed-in reader's capture feed: newest first, with everything they have
 * already scrolled past left out.
 *
 * `discover_feed_shuffled_v1` is the function iOS reads. Its name is history —
 * since 20260905 it is a newest-first keyset page over `discover_feed_v1` that
 * excludes the viewer's `discover_feed_seen` rows, and for a signed-out viewer
 * it returns exactly what the view does. The seed is kept for its signature.
 *
 * Returns null when the call fails, and the caller falls back to the view: a
 * feed that repeats a post is better than no feed.
 */
async function fetchUnseenDiscoverFeedRows(
    supabase: DiscoverSupabaseClient,
    limit: number,
    afterCaptureId: string | null
) {
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const requestedLimit = Math.min(DISCOVER_FEED_RPC_MAX_LIMIT, Math.max(limit, 24));
    const {data, error} = await supabase
        .rpc("discover_feed_shuffled_v1", {
            p_seed: "web",
            p_limit: requestedLimit,
            p_after_capture_id: afterCaptureId
        })
        .select(richFeedSelect);

    if (error) {
        if (process.env.NODE_ENV !== "production") {
            logDevPerfEvent("discover.feed", "unseen rpc failed", {requestedLimit, error: error.message});
        }
        return null;
    }

    const rows = (data ?? []) as unknown as QueryRow[];
    if (process.env.NODE_ENV !== "production") {
        const totalMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
        logDevPerfEvent("discover.feed", "unseen rpc", {
            requestedLimit,
            keyset: Boolean(afterCaptureId),
            rowCount: rows.length,
            totalMs: Math.round(totalMs)
        });
    }
    return rows;
}

async function fetchDiscoverFeedRows(supabase: DiscoverSupabaseClient, limit: number, afterCaptureId: string | null = null) {
    const unseenRows = await fetchUnseenDiscoverFeedRows(supabase, limit, afterCaptureId);
    if (unseenRows) return unseenRows;

    const requestedLimit = Math.max(limit, 24);
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const richResult = await supabase
        .from("discover_feed_v1")
        .select(richFeedSelect)
        .order("feed_activity_at", {ascending: false})
        .limit(requestedLimit);

    if (!richResult.error) {
        const rows = (richResult.data ?? []) as unknown as QueryRow[];
        if (process.env.NODE_ENV !== "production") {
            const totalMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
            logDevPerfEvent("discover.feed", "rich select", {requestedLimit, rowCount: rows.length, totalMs: Math.round(totalMs)});
        }
        return rows;
    }

    const fallbackResult = await supabase
        .from("discover_feed_v1")
        .select(compatibilityFeedSelect)
        .order("feed_activity_at", {ascending: false})
        .limit(requestedLimit);

    const rows = (fallbackResult.data ?? []) as unknown as QueryRow[];
    if (process.env.NODE_ENV !== "production") {
        const totalMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
        logDevPerfEvent("discover.feed", "fallback select", {
            requestedLimit,
            rowCount: rows.length,
            totalMs: Math.round(totalMs),
            error: richResult.error.message
        });
    }
    return rows;
}

export async function getDiscoverTimelineBundle(limit = 60, cursor: DiscoverTimelineCursor | null = null): Promise<DiscoverTimelineBundle> {
    const supabase = createSupabaseServerClient();
    if (!supabase) {
        return {timeline: [] as DiscoverTimelineItem[], featured: [] as DiscoverFeaturedItem[], nextCursor: null as DiscoverTimelineCursor | null};
    }

    const afterCaptureId = cursor?.afterCaptureId?.trim() || null;
    // A keyset cursor reads the next captures directly. Without one, a cursor
    // page still has to over-read from the top and filter.
    const candidateLimit = cursor && !afterCaptureId ? Math.max(120, limit * 8) : Math.max(limit + 1, 24);
    const activityLimit = Math.max(12, Math.min(48, Math.ceil(Math.max(candidateLimit, cursor ? 96 : 0) / 2)));

    // The ranked session feed is for signed-in readers (the RPC is not open to anon).
    const viewerId = await getViewerUserId();
    const signedIn = Boolean(viewerId);
    // The ranked page's items in the server's order: captures, and (from `discover_feed_items_v2`) Ark moments.
    let rankedItems: FeedItemV2[] | null = null;
    let rankedFromFeedItems = false;
    let rankedHasMore = false;
    let sessionAsOf = "";
    // The item a cursor page continues after (null on a first page, and on a cursor that carries no session).
    let cursorItemId: string | null = null;
    if (viewerId) {
        const plan = planRankedPage(cursor);
        sessionAsOf = plan.asOf;
        cursorItemId = plan.afterCaptureId;
        try {
            const first = await fetchRankedDiscoverFeedPage(supabase, limit, plan.afterCaptureId, plan.asOf);
            if (first !== RANKED_MISSING) {
                rankedItems = first.items;
                rankedFromFeedItems = first.fromFeedItems;
                // Judged on the items the server sent (captures and moments together), against the limit.
                rankedHasMore = rankedFeedHasMore(first.received, limit);
                if (plan.afterCaptureId && !rankedHasMore) {
                    // The session's list is exhausted: start one new session and append its first page.
                    // Only when that has nothing either does the feed end ("You're caught up").
                    const renewedAsOf = newDiscoverSessionAsOf();
                    const renewed = await fetchRankedDiscoverFeedPage(supabase, limit, null, renewedAsOf);
                    if (renewed !== RANKED_MISSING) {
                        const merged = appendRenewedFeedItems(first, renewed, limit);
                        rankedItems = merged.items;
                        rankedFromFeedItems = first.fromFeedItems || renewed.fromFeedItems;
                        rankedHasMore = merged.hasMore;
                        sessionAsOf = renewedAsOf;
                    }
                }
            }
        } catch (error) {
            // A failed ranked call (retried once) is an error, never a reason to continue a ranked
            // cursor in the shipped feed. The first page cannot throw into the page render: an empty feed.
            if (cursor) throw error;
            return {timeline: [] as DiscoverTimelineItem[], featured: [] as DiscoverFeaturedItem[], nextCursor: null as DiscoverTimelineCursor | null};
        }
    }

    const [
        feedRows,
        alignmentResult,
        fusionResult,
        tradeResult,
        animalTrialResult,
        animalDexNumbers,
        behaviorPrinciples,
        speciesHref
    ] = await Promise.all([
        rankedItems ? Promise.resolve(captureRowsOfFeedItems(rankedItems) as QueryRow[]) : fetchDiscoverFeedRows(supabase, candidateLimit, afterCaptureId),
        readUnseenActivity(supabase, "discover_alignment_timeline_unseen_v1", "discover_alignment_timeline_v1", "*", "completed_at", activityLimit, signedIn),
        readUnseenActivity(supabase, "discover_principle_fusion_timeline_unseen_v1", "discover_principle_fusion_timeline_v1", "*", "created_at", activityLimit, signedIn),
        readUnseenActivity(supabase, "discover_trade_history_unseen_v1", "discover_trade_history_v1", discoverTradeSelect, "completed_at", activityLimit, signedIn),
        readUnseenActivity(supabase, "discover_animal_trial_timeline_unseen_v1", "discover_animal_trial_timeline_v1", "*", "completed_at", activityLimit, signedIn),
        buildAnimalDexNumberIndex(),
        getCatalogBehaviorPrincipleIndex(),
        speciesHrefOrDirectory()
    ]);

    const mappedCaptures = feedRows.map((row) => mapCaptureRow(row, animalDexNumbers, behaviorPrinciples));
    // DISCOVER-INDEXED (as iOS): the poster's Indexed count rides only in `discover_feed_items_v2`. Note the counts it carried (the ranking strip under a post reuses
    // them); a page that came from the v1 feed has none, so one batched read fills it. A v2 page is not read again: a poster without a stats row is null there by design.
    let captures = mappedCaptures;
    if (rankedFromFeedItems) rememberPosterIndexedCounts(mappedCaptures);
    else captures = await fillPosterIndexedCounts(mappedCaptures);
    const alignments = ((alignmentResult.data ?? []) as unknown as QueryRow[]).map(mapAlignmentRow);
    const fusions = ((fusionResult.data ?? []) as unknown as QueryRow[]).map(mapFusionRow);
    // 3.2 Debates replace battles: an old battle post is no longer in the feed
    // (its /p link still opens it, read only). Public debates join the feed
    // from `getDiscoverDebates`.
    const challenges: DiscoverChallengeItem[] = [];
    const trades = ((tradeResult.data ?? []) as unknown as QueryRow[]).map(mapTradeRow);
    const animalTrials = ((animalTrialResult.data ?? []) as unknown as QueryRow[]).map((row) => mapAnimalTrialRow(row, speciesHref));

    if (rankedItems) {
        // The server decided the order of the captures: keep it. Activity cards are slotted in
        // between. The feed has ended when the server sent fewer captures than asked for.
        const hasMore = rankedHasMore;
        const excluded = excludedCaptureIds(captures, alignments, fusions);
        const captureItems = captures
            .filter((item) => !excluded.has(item.captureId))
            .map((item) => item as DiscoverTimelineItem);
        const activity: DiscoverTimelineItem[] = [...alignments, ...fusions, ...challenges, ...trades, ...animalTrials];
        const page = composeRankedTimeline(captureItems, activity, {feedEnded: !hasMore});
        // The next page starts after the last ITEM the server sent: a capture, or a moment when the page ended on one.
        const lastCaptureId = rankedItems[rankedItems.length - 1]?.id || null;
        const lastItem = page[page.length - 1];
        return {
            timeline: page,
            featured: buildDiscoverFeatured(captures),
            nextCursor: hasMore && lastItem && lastCaptureId
                ? {...timelineCursorForItem(lastItem, lastCaptureId), asOf: sessionAsOf}
                : null,
            // Moments follow the nearest capture the page really shows (one dropped above is not an anchor).
            ...(rankedFromFeedItems
                ? {
                    arkMoments: feedMomentPageEntries(
                        splitFeedItemsV2(rankedItems, {cursorItemId, keepCapture: (id) => !excluded.has(id)}).moments
                    ),
                    arkMomentsFromFeed: true
                }
                : {})
        };
    }

    // On a cursor page the activity lists are still read from the top, so the
    // merge has to be wide enough to hold the ones the cursor will discard;
    // otherwise they crowd the next captures out of the merged list.
    const mergeLimit = cursor ? candidateLimit + activityLimit * 4 : candidateLimit;
    const timeline = buildDiscoverTimeline(captures, alignments, fusions, challenges, trades, mergeLimit, animalTrials);
    const filteredTimeline = cursor ? timeline.filter((item) => itemIsAfterTimelineCursor(item, cursor)) : timeline;
    const page = filteredTimeline.slice(0, limit);

    return {
        timeline: page,
        featured: buildDiscoverFeatured(captures),
        nextCursor: filteredTimeline.length > limit && page.length
            ? timelineCursorForItem(page[page.length - 1], lastDeliveredCaptureId(page, afterCaptureId))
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

    let query = supabase
        .from("discover_feed_v1")
        .select(richFeedSelect)
        .order("score", {ascending: false})
        .order("capture_created_at", {ascending: false})
        .range(offset, offset + limit);

    if (speciesProfileId) {
        query = query.eq("species_profile_id", speciesProfileId);
    } else if (identityKey) {
        query = query.eq("normalized_identity_key", identityKey);
    }

    const {data, error} = await query;
    if (error || !data?.length) {
        return {items: [], hasMore: false, nextOffset: null};
    }

    const [animalDexNumbers, behaviorPrinciples] = await Promise.all([
        buildAnimalDexNumberIndex(),
        getCatalogBehaviorPrincipleIndex()
    ]);

    const mapped = (data as unknown as QueryRow[])
        .map((row) => mapCaptureRow(row, animalDexNumbers, behaviorPrinciples))
        .filter((item) => Boolean(item.captureId));

    // Keep cohort identity tight when filtering by profile id alone.
    const cohort = identityKey
        ? mapped.filter((item) => {
            if (item.captureId === captureId) return true;
            const key = item.normalizedIdentityKey?.toLowerCase() ?? null;
            if (key && key === identityKey) return true;
            if (speciesProfileId && item.speciesProfileId === speciesProfileId) return true;
            return !speciesProfileId;
        })
        : mapped;

    const deduped: DiscoverCaptureItem[] = [];
    const seen = new Set<string>();
    for (const item of cohort) {
        if (seen.has(item.captureId)) continue;
        seen.add(item.captureId);
        deduped.push(item);
    }

    const hasMore = (data as unknown as QueryRow[]).length > limit;
    // DISCOVER-INDEXED (PARITY-GAPS, as iOS): these are `discover_feed_v1` rows, which do not carry the poster's Indexed count, so each collector's header
    // ("@user · N indexed") had none. One batched `public_user_profile_stats_v1` read fills the page, cached per poster for 15 minutes.
    const page = await fillPosterIndexedCounts(deduped.slice(0, limit));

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
 *
 * Lives at the end of the file on purpose: the public single-post loaders
 * above must never touch the signed-in client, and this is the one reader here
 * that has to.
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

    if (error || !data?.length) return [];

    const rows = data as unknown as QueryRow[];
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

// MARK: - Animal Trial posts
