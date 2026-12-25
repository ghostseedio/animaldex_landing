import {sitemapSectionResponse} from "@/lib/sitemap-entries-cache";

// Made by the server, never in a build, which has no key for what the admin writes: a copy from the build missed all of it.
export const dynamic = "force-dynamic";

/** The videos' own pages (`/sitemaps/videos.xml`), in a route of their own: see LISTED_SECTIONS in src/lib/sitemap-sections.ts. */
export function GET() {
    return sitemapSectionResponse("videos");
}
