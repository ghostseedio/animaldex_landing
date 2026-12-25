import "server-only";

import {getCaptureCardCatalogEnrichment} from "@/data/database-species-pages";
import {getCatalogLandingPageIndex} from "@/data/catalog-landing-pages";
import {parseDiscoverPostId, type ParsedDiscoverPostId} from "@/lib/discover-post";
import {createSupabasePublicClient} from "@/lib/supabase/server";
import {readSupabaseRows, retryRead} from "@/lib/supabase-http";
import type {DiscoverAnimalTrialItem, DiscoverCaptureItem, DiscoverTimelineItem} from "@/data/discover-types";
import {
    compatibilityFeedSelect,
    discoverChallengeSelect,
    discoverTradeSelect,
    hasVideoMedia,
    mapAlignmentRow,
    mapAnimalTrialRow,
    mapCaptureRow,
    mapChallengeRow,
    mapFusionRow,
    mapTradeRow,
    type QueryRow,
    readString,
    richFeedSelect,
    type SpeciesHrefResolver
} from "@/data/discover-cards";

/**
 * What anybody may read of Discover: a shared post, other people's Trials, and the sitemap's list. It is asked for as any
 * visitor would, never with somebody's session: the pages that show it are kept, and given to the next visitor.
 */

/** The id of a post is a uuid, whatever its kind. */
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** What Postgres says when it is asked for a column that it does not have. */
const UNKNOWN_COLUMN = "42703";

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
    "capture": {view: "discover_feed_v1", idColumn: "capture_id", columns: richFeedSelect, olderColumns: compatibilityFeedSelect, card: captureCard},
    "alignment": {view: "discover_alignment_timeline_v1", idColumn: "proof_id", columns: "*", card: mapAlignmentRow},
    "fusion": {view: "discover_principle_fusion_timeline_v1", idColumn: "fusion_id", columns: "*", card: mapFusionRow},
    // (3.2's Debates replaced the battles. The link of an old one still opens it.)
    "challenge": {view: "discover_challenge_history_v2", idColumn: "id", columns: discoverChallengeSelect, card: mapChallengeRow},
    "trade": {view: "discover_trade_history_v1", idColumn: "id", columns: discoverTradeSelect, card: mapTradeRow},
    "animal-trial": {view: "discover_animal_trial_timeline_v1", idColumn: "post_id", columns: "*", card: async (row) => mapAnimalTrialRow(row, await buildSpeciesHrefResolver())}
};

async function captureCard(row: QueryRow): Promise<DiscoverCaptureItem> {
    const known = (key: string) => [readString(row, key)].filter((value): value is string => value !== null);
    const {animalDexNumbers, behaviorPrinciples} = await getCaptureCardCatalogEnrichment({speciesProfileIds: known("species_profile_id"), identityKeys: known("normalized_identity_key")});
    return mapCaptureRow(row, animalDexNumbers, behaviorPrinciples);
}

/**
 * One post, or null when the database has none by that id. Only the database can say so: a read that failed throws, and
 * Next then leaves up the page that it has, where a "not found" would take its place for a day.
 *
 * Asked as any visitor would, without a time of its own (`{}`): a page keeps the answer as long as itself, and the pages
 * behind sign-in, which show the same posts, never get it from there.
 */
async function readPost(kind: ParsedDiscoverPostId["kind"], id: string): Promise<DiscoverTimelineItem | null> {
    if (!UUID_PATTERN.test(id)) return null;
    const {view, idColumn, columns, olderColumns, card} = POST_SOURCES[kind];
    const ask = (select: string) => retryRead(() => readSupabaseRows<QueryRow>(view, new URLSearchParams({select, [idColumn]: `eq.${id}`, limit: "1"}), {}));
    let read = await ask(columns);
    if (!read.ok && read.code === UNKNOWN_COLUMN && olderColumns) read = await ask(olderColumns);
    if (!read.ok) throw new Error(`The post ${kind}-${id} could not be read.`);
    return read.value.length ? card(read.value[0]) : null;
}

export async function getDiscoverCaptureById(captureId: string): Promise<DiscoverCaptureItem | null> {
    return await readPost("capture", captureId.trim()) as DiscoverCaptureItem | null;
}

const DISCOVER_POST_TTL_MS = 15_000;

const discoverPostByIdCache = new Map<string, {expiresAt: number; value: Promise<DiscoverTimelineItem | null>}>();

/** The post at a shared address. A page and its metadata ask within one render: they share one read. */
export async function getDiscoverPostById(rawPostId: string): Promise<DiscoverTimelineItem | null> {
    const parsed = parseDiscoverPostId(rawPostId);
    if (!parsed) return null;

    const now = Date.now();
    const existing = discoverPostByIdCache.get(parsed.postId);
    if (existing && existing.expiresAt > now) return existing.value;

    const value = readPost(parsed.kind, parsed.entityId);
    discoverPostByIdCache.set(parsed.postId, {expiresAt: now + DISCOVER_POST_TTL_MS, value});
    // (What failed is asked for again by the next visitor. By then somebody else's read may stand here: that one stays.)
    value.catch(() => {
        if (discoverPostByIdCache.get(parsed.postId)?.value === value) discoverPostByIdCache.delete(parsed.postId);
    });
    if (discoverPostByIdCache.size > 64) {
        discoverPostByIdCache.forEach((entry, key) => {
            if (entry.expiresAt <= now) discoverPostByIdCache.delete(key);
        });
    }
    return value;
}

/** Species pages are keyed by slug; the Trial view carries only the profile id. Throws when the catalogue cannot be read. */
async function buildSpeciesHrefResolver(): Promise<SpeciesHrefResolver> {
    const index = await getCatalogLandingPageIndex();
    return (speciesProfileId) => {
        const status = index.resolve({species_profile_id: speciesProfileId});
        return status.hasPage && status.path ? status.path : "/animals";
    };
}

/** For a list, which nobody keeps: without the catalogue each Trial leads to the directory. */
export const speciesHrefOrDirectory = () => buildSpeciesHrefResolver().catch((): SpeciesHrefResolver => () => "/animals");

const ANIMAL_TRIAL_POST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const ids = Array.from(new Set(speciesProfileIds.map((id) => id.trim().toLowerCase()).filter((id) => ANIMAL_TRIAL_POST_ID_PATTERN.test(id))));
    if (!ids.length) return [];

    const supabase = createSupabasePublicClient();
    if (!supabase) return [];

    const pageSize = Math.max(1, Math.min(40, Math.floor(limit)));
    const start = Math.max(0, Math.floor(offset));
    let query = supabase
        .from("discover_animal_trial_timeline_v1")
        .select("*")
        .in("species_profile_id", ids);
    const normalizedFrequency = frequency?.trim().toUpperCase();
    if (normalizedFrequency && /^[A-Z]{3,12}$/.test(normalizedFrequency)) {
        query = query.eq("frequency", normalizedFrequency);
    }
    const [{data, error}, speciesHref] = await Promise.all([
        query
            .order("completed_at", {ascending: false})
            .order("post_id", {ascending: false})
            .range(start, start + pageSize - 1),
        speciesHrefOrDirectory()
    ]);
    if (error || !data?.length) return [];
    return (data as unknown as QueryRow[]).map((row) => mapAnimalTrialRow(row, speciesHref));
}

/**
 * Where a published post's evidence lives. The public view is the guard: a
 * still that is not on a shared, finished Trial is not in it, so nothing
 * private can be named here.
 */
export async function getDiscoverAnimalTrialEvidenceReference(postId: string): Promise<{bucket: string; path: string} | null> {
    const normalized = postId.trim().toLowerCase();
    if (!ANIMAL_TRIAL_POST_ID_PATTERN.test(normalized)) return null;

    const supabase = createSupabasePublicClient();
    if (!supabase) return null;

    const {data, error} = await supabase
        .from("discover_animal_trial_timeline_v1")
        .select("evidence_storage_bucket,evidence_storage_path")
        .eq("post_id", normalized)
        .limit(1);
    if (error || !data?.length) return null;

    const row = data[0] as unknown as QueryRow;
    const bucket = readString(row, "evidence_storage_bucket");
    const path = readString(row, "evidence_storage_path");
    return bucket && path ? {bucket, path} : null;
}

export type DiscoverSitemapPost = {
    postId: string;
    date: string;
    hasVideoMedia: boolean;
};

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

export async function getDiscoverCapturePostsForSitemap(limit = 500): Promise<DiscoverSitemapPost[]> {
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
