import "server-only";
import {buildSitemapEntries, type SitemapUrls} from "@/lib/build-sitemap";
import {partitionSitemap, type SitemapSection} from "@/lib/sitemap-sections";
import {serializeSitemapXml} from "@/lib/sitemap-xml";

/**
 * One build of every sitemap URL per process per hour, shared by the index
 * (/sitemap.xml) and its section sitemaps (/sitemaps/<section>.xml), so a
 * crawler fetching all of them builds the list once.
 */
const TTL_MS = 3_600_000;
let memo: {at: number; promise: Promise<SitemapUrls>} | null = null;

export function cachedSitemapEntries(): Promise<SitemapUrls> {
    const now = Date.now();
    if (memo && now - memo.at < TTL_MS) return memo.promise;
    const promise = buildSitemapEntries().catch((error) => {
        memo = null;
        throw error;
    });
    memo = {at: now, promise};
    return promise;
}

/** The answer for one section sitemap. */
export async function sitemapSectionResponse(section: SitemapSection): Promise<Response> {
    const {entries, unread} = await cachedSitemapEntries();
    // (Only a build can be short of a list. Next keeps no error answer of a build, and leaves this file to the server, which makes it,
    // whole, when it is asked for: a deploy asks for every one.)
    if (unread.some((short) => short === section)) return new Response("Not made in this build", {status: 503});
    return new Response(serializeSitemapXml(partitionSitemap(entries)[section]), {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
            "CDN-Cache-Control": "max-age=3600, stale-while-revalidate=86400",
            "X-AnimalDex-Cache-Version": "cdn-v3"
        }
    });
}
