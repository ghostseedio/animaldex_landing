import "server-only";
import {buildSitemapEntries, type SitemapUrls} from "@/lib/build-sitemap";

/**
 * One build of every sitemap URL per process per hour, shared by the index
 * (/sitemap.xml) and its section sitemaps (/sitemaps/<section>.xml), so a
 * crawler fetching all of them builds the list once.
 */
const TTL_MS = 3_600_000;
/** One that is short of a list is made again this soon. */
const UNREAD_TTL_MS = 30_000;
let memo: {until: number; urls: Promise<SitemapUrls>} | null = null;

export function cachedSitemapEntries(): Promise<SitemapUrls> {
    if (memo && Date.now() < memo.until) return memo.urls;
    const kept = {until: Date.now() + TTL_MS, urls: buildSitemapEntries()};
    memo = kept;
    kept.urls.then(({unread}) => {
        if (unread.length) kept.until = Date.now() + UNREAD_TTL_MS;
    }, () => {
        kept.until = 0;
    });
    return kept.urls;
}
