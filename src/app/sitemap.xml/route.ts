import {getSiteUrl} from "@/lib/site";
import {partitionSitemap, serializeSitemapIndexXml} from "@/lib/sitemap-sections";
import {cachedSitemapEntries} from "@/lib/sitemap-entries-cache";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";

export const revalidate = 86400;

/**
 * The sitemap index (SEO lane S3): one section sitemap per family of pages
 * (`/sitemaps/<section>.xml`, src/lib/sitemap-sections.ts), so Search Console
 * reports each on its own. The same URLs as before, split.
 */
export async function GET() {
    const {entries, unread} = await cachedSitemapEntries();
    // On a server this refresh fails, and Next goes on serving the index it has. In a build the index is made all the same (a release
    // needs it): it names every section, and is only short of the dates that were not read.
    if (unread.length && !isSeoSsgRemoteForbidden()) throw new Error(`The lists for the sitemap's ${unread.join(" and ")} could not be read.`);

    return new Response(serializeSitemapIndexXml(getSiteUrl(), partitionSitemap(entries), unread), {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
            "CDN-Cache-Control": "max-age=3600, stale-while-revalidate=86400",
            "X-AnimalDex-Cache-Version": "cdn-v3"
        }
    });
}
