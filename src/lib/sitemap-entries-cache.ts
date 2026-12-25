import "server-only";
import {buildSitemapEntries, type SitemapUrls} from "@/lib/build-sitemap";
import {partitionSitemap, type SitemapSection} from "@/lib/sitemap-sections";
import {serializeSitemapXml} from "@/lib/sitemap-xml";

/** The URLs of a file are put together at most once an hour in this process... */
const TTL_MS = 3_600_000;
/** ...and when that fails, the last ones go on being used for up to a day, and it is tried again every minute. */
const LAST_MS = 86_400_000, RETRY_MS = 60_000;
const kept = new Map<SitemapSection | "index", {urls: Promise<SitemapUrls>; made: number; until: number}>();

/** The URLs of one section (/sitemaps/<section>.xml), or of all of them for the index (/sitemap.xml). */
export function sitemapUrls(section?: SitemapSection): Promise<SitemapUrls> {
    const file = section ?? "index", now = Date.now(), last = kept.get(file);
    if (last && now < last.until) return last.urls;
    const urls = buildSitemapEntries(section).catch((error: unknown) => {
        // (A file that Next keeps is asked for again after a day: then this fails, and Next goes on with its own and soon tries again.)
        if (!last || now >= last.made + LAST_MS) {
            kept.delete(file);
            throw error;
        }
        console.warn(`[sitemap] ${file} goes on with its last list:`, error instanceof Error ? error.message : error);
        kept.set(file, {...last, until: now + RETRY_MS});
        return last.urls;
    });
    kept.set(file, {urls, made: now, until: now + TTL_MS});
    return urls;
}

/** The answer for one section sitemap. */
export async function sitemapSectionResponse(section: SitemapSection): Promise<Response> {
    const {entries, unread} = await sitemapUrls(section);
    // (Only a build can be short of a list. Next keeps no error answer of a build, and leaves this file to the server, which makes it,
    // whole, when it is asked for: a deploy asks for every one.)
    if (unread.length) return new Response("Not made in this build", {status: 503});
    return new Response(serializeSitemapXml(partitionSitemap(entries)[section]), {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
            "CDN-Cache-Control": "max-age=3600, stale-while-revalidate=86400",
            "X-AnimalDex-Cache-Version": "cdn-v3"
        }
    });
}
