import {isSitemapSection, LISTED_SECTIONS, SITEMAP_SECTIONS} from "@/lib/sitemap-sections";
import {sitemapSectionResponse} from "@/lib/sitemap-entries-cache";

export const revalidate = 86400;
export const dynamicParams = false;

/** Every section but those with a route of their own, beside this one (see LISTED_SECTIONS). */
export function generateStaticParams() {
    const listed: readonly string[] = LISTED_SECTIONS;
    return SITEMAP_SECTIONS.filter((section) => !listed.includes(section)).map((section) => ({file: `${section}.xml`}));
}

/** One section of the sitemap index (`/sitemaps/<section>.xml`); anything else is a 404. */
export async function GET(_request: Request, {params}: {params: {file: string}}) {
    const section = params.file.replace(/\.xml$/, "");
    if (!params.file.endsWith(".xml") || !isSitemapSection(section)) return new Response("Not found", {status: 404});
    return sitemapSectionResponse(section);
}
