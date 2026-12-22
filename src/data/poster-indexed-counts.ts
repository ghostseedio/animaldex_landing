import "server-only";

import {
    PosterIndexedCountCache, posterCountsFromRows, posterIdChunks, posterUserIdsToRead, withPosterIndexedCounts, type PosterCounted
} from "@/lib/poster-indexed-counts";
import {getSupabaseHeaders, getSupabasePublicKey, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";

/**
 * The poster's Indexed count for the posts that came without one (PARITY-GAPS; iOS `PosterIndexedCountReader`): one batched read of
 * `public_user_profile_stats_v1` (`user_id=in.(…)`, 80 a request) per page, cached per poster for 15 minutes in this server process. A failed
 * read is not an error and is not cached: the header shows the username alone, as before, and the next page asks again.
 */
const cache = new PosterIndexedCountCache();

/** Notes the counts the posts carry (the freshest there are) for later copies without one. */
export function rememberPosterIndexedCounts(items: readonly PosterCounted[]): void {
    cache.rememberFrom(items);
}

/** `items` with the poster's count filled in wherever it was missing: from the cache, else one batched read. */
export async function fillPosterIndexedCounts<T extends PosterCounted>(items: T[]): Promise<T[]> {
    if (items.length === 0) return items;
    cache.rememberFrom(items);
    const missing = posterUserIdsToRead(items, cache);
    if (missing.length > 0) await readCounts(missing);
    const counts = new Map<string, number>();
    for (const item of items) {
        if (item.collector.indexedCount != null) continue;
        const count = cache.count(item.collector.userId);
        if (count !== null) counts.set(item.collector.userId.trim().toLowerCase(), count);
    }
    return withPosterIndexedCounts(items, counts);
}

async function readCounts(userIds: string[]): Promise<void> {
    const url = getSupabaseUrl();
    // (The view is public: the anonymous key reads it.)
    const key = getSupabasePublicKey() ?? getSupabaseServerReadKey();
    if (!url || !key) return;
    for (const chunk of posterIdChunks(userIds)) {
        try {
            const params = new URLSearchParams({select: "user_id,indexed_species_count", user_id: `in.(${chunk.join(",")})`, limit: String(chunk.length)});
            const response = await fetch(`${url}/rest/v1/public_user_profile_stats_v1?${params}`, {headers: getSupabaseHeaders(key), cache: "no-store"});
            if (!response.ok) continue;
            const rows = await response.json();
            if (!Array.isArray(rows)) continue;
            cache.remember(posterCountsFromRows(chunk, rows as Array<{user_id?: unknown; indexed_species_count?: unknown}>));
        } catch {
            // Not cached: the next page asks again.
        }
    }
}
