import {NextResponse} from "next/server";
import {comparisonLibraryFile} from "@/data/comparison-library";

/**
 * Every published comparison in short form, for the search, filters and paging of /comparisons
 * (src/lib/comparison-directory.ts). The same file for every reader, made once with the site.
 */
export const dynamic = "force-static";

export function GET() {
    return NextResponse.json(comparisonLibraryFile(), {
        headers: {"Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400"}
    });
}
