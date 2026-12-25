import {NextRequest, NextResponse} from "next/server";
import {
    getDiscoverPostById,
    getDiscoverTimelineBundle,
    seedTimelineWithFocusPost,
    type DiscoverTimelineCursor
} from "@/data/discover-timeline";
import {parseDiscoverPostId} from "@/lib/discover-post";
import {parseDiscoverSessionAsOf} from "@/lib/discover-ranked-feed";
import {getViewerUserId} from "@/lib/viewer";

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 24;

function normalizedPositiveInteger(value: string | null, fallback: number, max: number) {
    const parsed = Number.parseInt(value ?? "", 10);
    if (!Number.isFinite(parsed) || parsed < 0) return fallback;
    return Math.min(parsed, max);
}

function readCursor(request: NextRequest): DiscoverTimelineCursor | null {
    const date = request.nextUrl.searchParams.get("cursorDate");
    const rank = Number.parseInt(request.nextUrl.searchParams.get("cursorRank") ?? "", 10);
    const id = request.nextUrl.searchParams.get("cursorId");

    if (!date || !id || !Number.isFinite(rank)) return null;
    const afterCaptureId = request.nextUrl.searchParams.get("cursorCapture")?.trim() ?? "";
    // The feed session the cursor belongs to; anything that is not a past date is dropped.
    const asOf = parseDiscoverSessionAsOf(request.nextUrl.searchParams.get("cursorAsOf"));
    return {
        date,
        sortRank: rank,
        id,
        // Passed to a uuid parameter, so anything that is not one is dropped
        // here rather than failing the whole page in the database.
        ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(afterCaptureId) ? {afterCaptureId} : {}),
        ...(asOf ? {asOf} : {})
    };
}

export async function GET(request: NextRequest) {
    const params = request.nextUrl.searchParams;
    const limit = normalizedPositiveInteger(params.get("limit"), DEFAULT_LIMIT, MAX_LIMIT);
    const cursor = readCursor(request);
    // `hydrate=1` is sent once by the static /p/[postId] shell (and only from a
    // real browser session) to turn a single shared post into the live feed —
    // the same thing the iOS deep link does when it scrolls the timeline to a
    // post. It also carries the viewer id so the action rail can light up.
    const hydrate = params.get("hydrate") === "1" && !cursor;
    const focusPostId = hydrate ? parseDiscoverPostId(params.get("focusPostId"))?.postId ?? null : null;

    const [bundle, focusPost, viewerUserId] = await Promise.all([
        getDiscoverTimelineBundle(limit, cursor),
        // (The page has this post already. The feed can go on without it.)
        focusPostId ? getDiscoverPostById(focusPostId).catch(() => null) : Promise.resolve(null),
        hydrate ? getViewerUserId() : Promise.resolve(null)
    ]);

    const timeline = hydrate ? seedTimelineWithFocusPost(bundle.timeline, focusPost) : bundle.timeline;

    return NextResponse.json({
        timeline,
        nextCursor: bundle.nextCursor,
        hasMore: Boolean(bundle.nextCursor),
        // 3.4 P3c: present only when `discover_feed_items_v2` answered; the client then takes its Ark moments from the pages
        // (appending each page's) and does not read them the old way. A server without v2 sends neither.
        ...(bundle.arkMomentsFromFeed ? {arkMoments: bundle.arkMoments ?? [], arkMomentsFromFeed: true} : {}),
        ...(hydrate ? {featured: bundle.featured, viewerUserId} : {})
    });
}

export const dynamic = "force-dynamic";
