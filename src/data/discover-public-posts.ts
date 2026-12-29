import "server-only";

import {getCaptureCardCatalogEnrichment} from "@/data/database-species-pages";
import {getCatalogLandingPageIndex} from "@/data/catalog-landing-pages";
import {parseDiscoverPostId, type ParsedDiscoverPostId} from "@/lib/discover-post";
import {originalAddress} from "@/lib/same-animal-pages";
import {readSupabaseRows, retryRead, UNKNOWN_COLUMN} from "@/lib/supabase-http";
import type {DiscoverAnimalTrialItem, DiscoverCaptureItem, DiscoverTimelineItem} from "@/data/discover-types";
import {
    olderCaptureColumns,
    battleColumns,
    tradeColumns,
    hasVideoMedia,
    mapAlignmentRow,
    mapAnimalTrialRow,
    mapCaptureRow,
    mapChallengeRow,
    mapFusionRow,
    mapTradeRow,
    type QueryRow,
    readString,
    captureColumns,
    type SpeciesHrefResolver
} from "@/data/discover-cards";

/**
 * What anybody may read of Discover: a shared post, other people's Trials, and the sitemap's list. It is asked for as any
 * visitor would, never with somebody's session: the pages that show it are kept, and given to the next visitor.
 */

/** The id of a post is a uuid, whatever its kind. */
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Somebody may be waiting: long enough for a short restart of the database, and no longer. */
const TRIES = 6, PATIENCE_MS = 6_000;

/**
 * Rows as any visitor would get them. Without a time of its own (`{}`) the answer is kept only for a page that is kept, and
 * for the time that the page names (a post's: a day). The pages behind sign-in and the routes ask the database every time.
 */
const ask = (view: string, query: Record<string, string>) => retryRead(() => readSupabaseRows<QueryRow>(view, new URLSearchParams(query), {}), TRIES, PATIENCE_MS);

type PostSource = {
    view: string;
    idColumn: string;
    columns: string;
    /** For a site that is ahead of its database: the columns to ask for while one of the newest is not there yet. */
    olderColumns?: string;
    card: (row: QueryRow) => DiscoverTimelineItem | Promise<DiscoverTimelineItem>;
};

/** Where a post of each kind is read, and the card that its row becomes. */
const POST_SOURCES: Record<ParsedDiscoverPostId["kind"], PostSource> = {
    "capture": {view: "discover_feed_v1", idColumn: "capture_id", columns: captureColumns, olderColumns: olderCaptureColumns, card: captureCard},
    "alignment": {view: "discover_alignment_timeline_v1", idColumn: "proof_id", columns: "*", card: mapAlignmentRow},
    "fusion": {view: "discover_principle_fusion_timeline_v1", idColumn: "fusion_id", columns: "*", card: mapFusionRow},
    // (3.2's Debates replaced the battles. The link of an old one still opens it.)
    "challenge": {view: "discover_challenge_history_v2", idColumn: "id", columns: battleColumns, card: mapChallengeRow},
    "trade": {view: "discover_trade_history_v1", idColumn: "id", columns: tradeColumns, card: mapTradeRow},
    "animal-trial": {view: "discover_animal_trial_timeline_v1", idColumn: "post_id", columns: "*", card: async (row) => mapAnimalTrialRow(row, await getSpeciesHref())}
};

async function captureCard(row: QueryRow): Promise<DiscoverCaptureItem> {
    const known = (key: string) => [readString(row, key)].filter((value): value is string => value !== null);
    const {animalDexNumbers, behaviorPrinciples} = await getCaptureCardCatalogEnrichment({speciesProfileIds: known("species_profile_id"), identityKeys: known("normalized_identity_key")});
    return mapCaptureRow(row, animalDexNumbers, behaviorPrinciples);
}

/**
 * One post, or null when the database has none by that id. Only the database can say so: a read that failed throws, and
 * Next then leaves up the page that it has. A "not found" would take its place for a day, and for search engines until the
 * next release: Next keeps the 404 even when the post is back.
 */
async function readPost(kind: ParsedDiscoverPostId["kind"], id: string): Promise<DiscoverTimelineItem | null> {
    if (!UUID_PATTERN.test(id)) return null;
    const {view, idColumn, columns, olderColumns, card} = POST_SOURCES[kind];
    const one = {[idColumn]: `eq.${id}`, limit: "1"};
    let read = await ask(view, {select: columns, ...one});
    if (!read.ok && read.code === UNKNOWN_COLUMN && olderColumns) read = await ask(view, {select: olderColumns, ...one});
    if (!read.ok) throw new Error(`The post ${kind}-${id} could not be read.`);
    return read.value.length ? card(read.value[0]) : null;
}

export async function getDiscoverCaptureById(captureId: string): Promise<DiscoverCaptureItem | null> {
    return await readPost("capture", captureId.trim()) as DiscoverCaptureItem | null;
}

const POST_KEPT_MS = 15_000;
/** Next makes its error page from the same post once more, and a browser may ask once more after it: they need not wait again. */
const FAILURE_KEPT_MS = 2_000;
const keptPosts = new Map<string, {expiresAt: number; value: Promise<DiscoverTimelineItem | null>}>();

/** The post at a shared address. A page and its metadata ask within one render: they share one read. */
export async function getDiscoverPostById(rawPostId: string): Promise<DiscoverTimelineItem | null> {
    const parsed = parseDiscoverPostId(rawPostId);
    if (!parsed) return null;

    const now = Date.now();
    const kept = keptPosts.get(parsed.postId);
    if (kept && kept.expiresAt > now) return kept.value;

    const post = {expiresAt: now + POST_KEPT_MS, value: readPost(parsed.kind, parsed.entityId)};
    keptPosts.set(parsed.postId, post);
    post.value.catch(() => {
        post.expiresAt = Date.now() + FAILURE_KEPT_MS;
    });
    if (keptPosts.size > 64) {
        keptPosts.forEach((entry, key) => {
            if (entry.expiresAt <= now) keptPosts.delete(key);
        });
    }
    return post.value;
}

/**
 * From an animal's profile id, which is all that a Trial knows of it, to its page. While the catalogue cannot be read, to
 * the directory: better than no Trial, and its page is made again within the hour.
 */
export async function getSpeciesHref(): Promise<SpeciesHrefResolver> {
    try {
        const index = await getCatalogLandingPageIndex();
        return (speciesProfileId) => {
            const status = index.resolve({species_profile_id: speciesProfileId});
            return status.hasPage && status.path ? originalAddress(status.path) : "/animals";
        };
    } catch {
        return () => "/animals";
    }
}

/**
 * Other public Trial posts for the same index, newest first. The card pins the
 * post already on screen and pages through the rest, as the phone does.
 */
export async function getDiscoverAnimalTrialCohort(
    speciesProfileIds: string[],
    limit: number,
    offset = 0,
    /** One Trial's attempts only (`LOW`/`MID`/`HIGH`). The written route is its own frequency and never mixes in. */
    frequency: string | null = null
): Promise<DiscoverAnimalTrialItem[]> {
    const ids = Array.from(new Set(speciesProfileIds.map((id) => id.trim().toLowerCase()).filter((id) => UUID_PATTERN.test(id))));
    if (!ids.length) return [];

    const kind = frequency?.trim().toUpperCase();
    const [read, speciesHref] = await Promise.all([
        ask("discover_animal_trial_timeline_v1", {
            select: "*",
            species_profile_id: `in.(${ids.join(",")})`,
            ...(kind && /^[A-Z]{3,12}$/.test(kind) ? {frequency: `eq.${kind}`} : {}),
            order: "completed_at.desc,post_id.desc",
            offset: String(Math.max(0, Math.floor(offset))),
            limit: String(Math.max(1, Math.min(40, Math.floor(limit))))
        }),
        getSpeciesHref()
    ]);
    return read.ok ? read.value.map((row) => mapAnimalTrialRow(row, speciesHref)) : [];
}

/**
 * Where a published post's evidence lives. The public view is the guard: a
 * still that is not on a shared, finished Trial is not in it, so nothing
 * private can be named here.
 */
export async function getDiscoverAnimalTrialEvidenceReference(postId: string): Promise<{bucket: string; path: string} | null> {
    const id = postId.trim();
    if (!UUID_PATTERN.test(id)) return null;

    const read = await ask("discover_animal_trial_timeline_v1", {select: "evidence_storage_bucket,evidence_storage_path", post_id: `eq.${id}`, limit: "1"});
    const row = read.ok ? read.value[0] ?? {} : {};
    const bucket = readString(row, "evidence_storage_bucket");
    const path = readString(row, "evidence_storage_path");
    return bucket && path ? {bucket, path} : null;
}

/** How many days back the sitemap looks for its newest posts: further only when the nearer days hold too few (30 held 539 on 2026-12-24). */
const SITEMAP_FEED_DAYS = [30, 120, 480];

const DAY_MS = 86_400_000;

/**
 * The newest shared posts. The feed view works out every post before it sorts them, so "the newest 400" of all of them
 * ran past the database's limit in every build; of the last month only, it is a fraction of a second.
 * Throws when they cannot be read: an empty list would say that nobody has posted.
 */
async function readNewestPostsForSitemap(limit: number): Promise<QueryRow[]> {
    const wanted = Math.max(24, Math.min(limit, 500));
    const midnight = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    let newest: QueryRow[] = [];
    for (const days of SITEMAP_FEED_DAYS) {
        const query = new URLSearchParams({
            select: "capture_id,feed_activity_at,capture_created_at,media_assets",
            feed_activity_at: `gte.${new Date(midnight - days * DAY_MS).toISOString()}`,
            order: "feed_activity_at.desc",
            limit: String(wanted)
        });
        const read = await retryRead(() => readSupabaseRows<QueryRow>("discover_feed_v1", query, {next: {revalidate: 86_400, tags: ["discover-sitemap"]}}));
        if (read.ok) newest = read.value;
        else if (read.gap === "unconfigured") return [];
        // (Going further back failed: the nearer days' posts are fewer than asked for, but they are the newest.)
        else if (newest.length) return newest;
        else throw new Error("The newest shared posts could not be read.");
        if (newest.length >= wanted) break;
    }
    return newest;
}

export async function getDiscoverCapturePostsForSitemap(limit = 500): Promise<Array<{postId: string; date: string; hasVideoMedia: boolean}>> {
    const rows = await readNewestPostsForSitemap(limit);

    return rows.map((row) => {
        const captureId = readString(row, "capture_id") ?? "";
        return {
            postId: `capture-${captureId}`,
            date: readString(row, "feed_activity_at") ?? readString(row, "capture_created_at") ?? new Date(0).toISOString(),
            hasVideoMedia: hasVideoMedia(row)
        };
    });
}
