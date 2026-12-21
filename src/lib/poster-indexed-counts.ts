/**
 * DISCOVER-INDEXED on the web (PARITY-GAPS, owner 2026-12-21; iOS `PosterIndexedCounts.swift` / `PosterIndexedCountReader.swift`, app 8eabe6ae1): "@user · N indexed"
 * showed on some Discover posts and not on others. The count (`DiscoverCollectorRef.indexedCount`) rides only in `discover_feed_items_v2`; a post that came
 * from another read (the species ranking strip under a post, the v1 feed) has none, and the header then shows the username alone. These are the pure rules for
 * keeping and filling the number; the one batched read that fills it is `src/data/poster-indexed-counts.ts`. No server, no DOM.
 */

/** A count older than this is read again the next time a post without one needs it (iOS: 15 minutes). */
export const POSTER_INDEXED_COUNT_LIFETIME_MS = 15 * 60_000;
/** Posters per request: a UUID is 36 characters and the ids ride in the URL (iOS: 80). */
export const POSTER_INDEXED_COUNT_CHUNK = 80;

/** What a post must have for its poster's count to be kept or filled. */
export type PosterCounted = {collector: {userId: string; indexedCount?: number | null}};

const keyOf = (userId: string) => userId.trim().toLowerCase();

/**
 * How many species each poster has indexed, kept for a while so a post whose copy carried no count can still show it. A poster with no stats row is
 * stored as 0 (nothing indexed, nothing drawn), so it is asked for once. The clock is injectable for the tests.
 */
export class PosterIndexedCountCache {
    private readonly entries = new Map<string, {count: number; savedAt: number}>();

    constructor(readonly lifetimeMs: number = POSTER_INDEXED_COUNT_LIFETIME_MS, private readonly clock: () => number = Date.now) {}

    count(userId: string, now: number = this.clock()): number | null {
        const entry = this.entries.get(keyOf(userId));
        return entry && now - entry.savedAt <= this.lifetimeMs ? entry.count : null;
    }

    remember(counts: ReadonlyMap<string, number>, now: number = this.clock()): void {
        counts.forEach((count, userId) => {
            if (userId.trim()) this.entries.set(keyOf(userId), {count: Math.max(0, Math.floor(count)), savedAt: now});
        });
    }

    /** The counts the posts themselves carry are the freshest there are: keep them. */
    rememberFrom(items: readonly PosterCounted[], now: number = this.clock()): void {
        const counts = new Map<string, number>();
        for (const item of items) {
            const count = item.collector.indexedCount;
            if (typeof count === "number" && Number.isFinite(count) && item.collector.userId) counts.set(item.collector.userId, count);
        }
        this.remember(counts, now);
    }

    clear(): void {
        this.entries.clear();
    }
}

/** Posters, once each and in order, whose posts carry no count and that the cache does not know. */
export function posterUserIdsToRead(items: readonly PosterCounted[], cache: PosterIndexedCountCache, now?: number): string[] {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of items) {
        const id = item.collector.userId?.trim() ?? "";
        if (item.collector.indexedCount != null || !id) continue;
        const key = keyOf(id);
        if (seen.has(key) || cache.count(id, now) !== null) continue;
        seen.add(key);
        ids.push(id);
    }
    return ids;
}

/** The posts with the poster's count filled in wherever a post has none. A post that has one is untouched (the same object). */
export function withPosterIndexedCounts<T extends PosterCounted>(items: T[], counts: ReadonlyMap<string, number>): T[] {
    if (counts.size === 0) return items;
    return items.map((item) => {
        if (item.collector.indexedCount != null) return item;
        const count = counts.get(keyOf(item.collector.userId ?? ""));
        return count === undefined ? item : {...item, collector: {...item.collector, indexedCount: count}};
    });
}

/** The ids in requests of at most `size`. */
export function posterIdChunks(ids: readonly string[], size: number = POSTER_INDEXED_COUNT_CHUNK): string[][] {
    const chunks: string[][] = [];
    for (let at = 0; at < ids.length; at += size) chunks.push(ids.slice(at, at + size));
    return chunks;
}

/** What `public_user_profile_stats_v1` answered for `ids`: a poster with no row has indexed nothing (0). */
export function posterCountsFromRows(ids: readonly string[], rows: ReadonlyArray<{user_id?: unknown; indexed_species_count?: unknown}>): Map<string, number> {
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(keyOf(id), 0);
    for (const row of rows) {
        if (typeof row.user_id !== "string") continue;
        const count = typeof row.indexed_species_count === "number" && Number.isFinite(row.indexed_species_count) ? row.indexed_species_count : 0;
        counts.set(keyOf(row.user_id), Math.max(0, Math.floor(count)));
    }
    return counts;
}

/** The poster's count taken from another copy of the same poster's post when this one has none (iOS `keepingCount`). */
export function keepingPosterIndexedCount<T extends PosterCounted>(item: T, from: PosterCounted | null | undefined): T {
    if (item.collector.indexedCount != null || !from || keyOf(from.collector.userId ?? "") !== keyOf(item.collector.userId ?? "")) return item;
    const count = from.collector.indexedCount;
    return count == null ? item : {...item, collector: {...item.collector, indexedCount: count}};
}
