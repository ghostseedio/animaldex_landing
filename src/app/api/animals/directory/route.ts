import {NextResponse} from "next/server";
import {getUnifiedSpeciesEntries} from "@/data/database-species-pages";
import {buildSpeciesDirectoryImageState} from "@/data/species-images";
import {isNativeRangeRegionKey} from "@/data/native-range";
import {getLocationPage} from "@/data/locations";
import {
    getDefaultSpeciesDirectorySortOrder,
    getSpeciesDirectoryPage,
    isSpeciesDirectoryPageSize,
    SPECIES_DIRECTORY_PAGE_SIZE,
    isSpeciesDirectorySort,
    isSpeciesDirectorySortOrder,
    isSpeciesDirectoryTierFilter,
    type SpeciesRarityStatusKey
} from "@/data/species";
import {getAppCaptures} from "@/data/authenticated-app";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {getSpeciesArtworkDirectUrls} from "@/data/species-artwork-index";
import {buildCollectionDiscoveryIndex, isCatalogEntryDiscovered, latestCaptureForCatalogEntry} from "@/lib/collection-discovery";
import {animalsWithPages} from "@/lib/published-animal-page";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createDevRequestTimer, finishDevRequestTimer, timeDevStep, serverTimingHeader} from "@/lib/dev-request-timing";

export const runtime = "nodejs";
export const revalidate = 86400;

/** Thumbnail size the species grid requests for its tiles. */
const DIRECTORY_ARTWORK_THUMBNAIL_SIZE = 240;

function getSingleParam(value: string | null) {
    return value?.trim() || "";
}

function isSpeciesRarityStatusKey(value: string): value is SpeciesRarityStatusKey {
    return ["very-rare", "rare", "uncommon", "relatively-common"].includes(value);
}

export async function GET(request: Request) {
    const signedIn = requestHasSupabaseAuthCookie(request.headers.get("cookie"));
    const url = new URL(request.url);
    const query = getSingleParam(url.searchParams.get("q"));
    const letter = getSingleParam(url.searchParams.get("letter")) || "all";
    const regionParam = getSingleParam(url.searchParams.get("region"));
    const region = regionParam && isNativeRangeRegionKey(regionParam) ? regionParam : "all";
    const locationParam = getSingleParam(url.searchParams.get("location"));
    const location = locationParam && getLocationPage(locationParam) ? locationParam : "all";
    const statusParam = getSingleParam(url.searchParams.get("status"));
    const status = statusParam && isSpeciesRarityStatusKey(statusParam) ? statusParam : "all";
    const sortParam = getSingleParam(url.searchParams.get("sort"));
    const sort = sortParam && isSpeciesDirectorySort(sortParam) ? sortParam : "number";
    const orderParam = getSingleParam(url.searchParams.get("order")).toLowerCase();
    const order = orderParam && isSpeciesDirectorySortOrder(orderParam)
        ? orderParam
        : getDefaultSpeciesDirectorySortOrder(sort);
    const tierParam = getSingleParam(url.searchParams.get("tier")).toUpperCase();
    const tier = tierParam && isSpeciesDirectoryTierFilter(tierParam) ? tierParam : "all";
    const page = Number.parseInt(getSingleParam(url.searchParams.get("page")) || "1", 10);
    const perPageParam = Number.parseInt(getSingleParam(url.searchParams.get("perPage")) || "", 10);
    const perPage = Number.isFinite(perPageParam) && isSpeciesDirectoryPageSize(perPageParam)
        ? perPageParam
        : SPECIES_DIRECTORY_PAGE_SIZE;

    const timer = createDevRequestTimer("animals.directory", {sort, page, tier, letter, status});
    const catalogEntries = await timeDevStep(timer, "catalog", () => getUnifiedSpeciesEntries());
    // The catalog is live, the pages are not: an animal numbered since the last snapshot refresh has no page yet, so
    // it stays out (and out of the totals) until it has one instead of opening a 404.
    const {listed, pageSlugs} = animalsWithPages(catalogEntries);
    const directoryPage = await timeDevStep(timer, "filter-sort-page", () => getSpeciesDirectoryPage({
        query,
        letter,
        region,
        location,
        status,
        sort,
        order,
        tier,
        page: Number.isFinite(page) ? page : 1,
        pageSize: perPage,
        entries: listed
    }));
    const [captures, directoryImageState, artworkUrls] = await Promise.all([
        timeDevStep(timer, "captures", () => (signedIn ? getAppCaptures() : Promise.resolve([]))),
        timeDevStep(timer, "image-state", () => buildSpeciesDirectoryImageState(directoryPage.entries)),
        // Final storage URL per tile (same size the grid renders), so the client
        // can skip the /api/species-artwork 307 hop. Best effort: a tile without
        // one keeps using the route.
        timeDevStep(timer, "artwork", () => getSpeciesArtworkDirectUrls(
            directoryPage.entries.map((entry) => entry.slug),
            DIRECTORY_ARTWORK_THUMBNAIL_SIZE
        ).catch(() => new Map<string, string>()))
    ]);
    // Undefined fields are left out of the JSON.
    const entries = directoryPage.entries.map((entry) => ({
        ...entry,
        artworkUrl: artworkUrls.get(entry.slug),
        pageSlug: pageSlugs.get(entry.slug)
    }));
    const discoveryIndex = buildCollectionDiscoveryIndex(captures);
    const capturedSpecies = Object.fromEntries(directoryPage.entries.map((entry) => [
        entry.slug,
        isCatalogEntryDiscovered({
            speciesProfileId: entry.speciesProfileId,
            normalizedIdentityKey: entry.normalizedIdentityKey
        }, discoveryIndex)
    ]));
    const speciesImages = Object.fromEntries(directoryPage.entries.map((entry) => {
        const capture = latestCaptureForCatalogEntry({
            speciesProfileId: entry.speciesProfileId,
            normalizedIdentityKey: entry.normalizedIdentityKey
        }, discoveryIndex);
        const publicCaptureId = directoryImageState.get(entry.slug)?.captureId ?? null;
        return [entry.slug, getSpeciesImageRoute(entry.slug, capture?.captureId ?? publicCaptureId)];
    }));
    const publicCaptureSpecies = Object.fromEntries(directoryPage.entries.map((entry) => [
        entry.slug,
        directoryImageState.get(entry.slug)?.hasPublicCapture ?? false
    ]));

    finishDevRequestTimer(timer, {entries: directoryPage.entries.length});

    return NextResponse.json({
        entries,
        capturedSpecies,
        speciesImages,
        publicCaptureSpecies,
        currentPage: directoryPage.currentPage,
        totalPages: directoryPage.totalPages,
        total: directoryPage.total,
        hasMore: directoryPage.currentPage < directoryPage.totalPages
    }, {
        headers: {
            "Cache-Control": signedIn
                ? "private, no-store"
                : "public, s-maxage=3600, stale-while-revalidate=86400",
            ...serverTimingHeader(timer)
        }
    });
}
