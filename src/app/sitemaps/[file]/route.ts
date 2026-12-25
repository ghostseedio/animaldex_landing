import {isSitemapSection, LISTED_SECTIONS, SITEMAP_SECTIONS} from "@/lib/sitemap-sections";
import {sitemapSectionResponse} from "@/lib/sitemap-entries-cache";

// An hour, for the admin's pages: a build cannot read them, so the server adds them when it makes the file again.
export const revalidate = 3600;
export const dynamicParams = false;

/** Every section but those with a route of their own, beside this one (see LISTED_SECTIONS). */
export function generateStaticParams() {
    return SITEMAP_SECTIONS.filter((section) => !LISTED_SECTIONS.includes(section)).map((section) => ({file: `${section}.xml`}));
}

/** One section of the sitemap index (`/sitemaps/<section>.xml`); anything else is a 404. */
export async function GET(_request: Request, {params}: {params: {file: string}}) {
    const section = params.file.replace(/\.xml$/, "");
    if (!params.file.endsWith(".xml") || !isSitemapSection(section)) return new Response("Not found", {status: 404});
    return sitemapSectionResponse(section);
}
