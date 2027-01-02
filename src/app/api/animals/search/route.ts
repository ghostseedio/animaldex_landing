import {NextResponse} from "next/server";
import type {ChallengeComparisonType} from "@/data/challenges";
import {publishedComparisonOf} from "@/data/comparison-library";
import {databaseSpeciesCanonicalSlug} from "@/data/database-species-pages";
import {
    normalizeSearchQuery,
    runUniversalSearch,
    type UniversalSearchComparisonHit
} from "@/data/universal-search";
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";
import {buildComparisonSlug, canonicalUnpublishedComparisonSlug, reversedComparisonSlug} from "@/lib/comparison-slug";
import {publishedAnimalPageSlug} from "@/lib/published-animal-page";
import {checkRateLimit, getRequestIdentifier} from "@/lib/rate-limit";

export const runtime = "nodejs";

// Every miss costs an AI round trip on the shared function.
const SEARCH_LIMIT = 20;
const SEARCH_WINDOW_MS = 10 * 60 * 1000;

/** The pair's own page, in either order; else /compare, which shows a pair written since the pages were last made. */
function comparisonPath(hit: UniversalSearchComparisonHit) {
    const type = (hit.comparison_type || "battle") as ChallengeComparisonType;
    const slug = buildComparisonSlug(hit.animal_a_slug, hit.animal_b_slug, type);
    const published = [slug, reversedComparisonSlug(slug)].find((item) => item && isPublishedClosedSeoSlug("comparisons", item))
        ?? publishedComparisonOf(hit.animal_a_slug, hit.animal_b_slug, type)?.slug;
    return published ? `/comparisons/${published}` : `/compare/${canonicalUnpublishedComparisonSlug(slug) ?? slug}`;
}

export async function POST(request: Request) {
    let body: {query?: string; locale?: string; latitude?: number; longitude?: number};
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return NextResponse.json({error: "invalid_request"}, {status: 400});
    }

    const query = normalizeSearchQuery(String(body.query ?? ""));
    if (!query) return NextResponse.json({error: "missing_query"}, {status: 400});

    const limit = checkRateLimit(
        `animal-search:${getRequestIdentifier(request)}`,
        SEARCH_LIMIT,
        SEARCH_WINDOW_MS
    );

    if (!limit.allowed) {
        return NextResponse.json(
            {error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds},
            {status: 429, headers: {"Retry-After": String(limit.retryAfterSeconds)}}
        );
    }

    const response = await runUniversalSearch({
        query,
        locale: typeof body.locale === "string" ? body.locale : "en",
        latitude: typeof body.latitude === "number" ? body.latitude : null,
        longitude: typeof body.longitude === "number" ? body.longitude : null
    });

    if (!response) {
        return NextResponse.json({error: "search_failed"}, {status: 502});
    }

    // The live catalog lists animals before their page is published; a hit without one is shown, not linked.
    const species = response.species.map((hit) => ({
        ...hit,
        page_slug: publishedAnimalPageSlug({
            slug: databaseSpeciesCanonicalSlug(hit),
            speciesProfileId: hit.species_profile_id
        })
    }));

    const comparisons = response.comparisons.map((hit) => ({...hit, page_path: comparisonPath(hit)}));

    return NextResponse.json({...response, species, comparisons}, {headers: {"Cache-Control": "no-store"}});
}
