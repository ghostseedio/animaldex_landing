import {sitemapSectionResponse} from "@/lib/sitemap-entries-cache";

export const revalidate = 86400;

/** The newest shared posts (`/sitemaps/captures.xml`), in a route of their own: see LISTED_SECTIONS in src/lib/sitemap-sections.ts. */
export function GET() {
    return sitemapSectionResponse("captures");
}
