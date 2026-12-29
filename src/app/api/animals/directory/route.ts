import {NextResponse} from "next/server";
import {readSpeciesDirectoryList} from "@/data/species-directory-list";
import {isNativeRangeRegionKey} from "@/data/native-range";
import {getLocationPage} from "@/data/locations";
import {
    getDefaultSpeciesDirectorySortOrder,
    isSpeciesDirectoryPageSize,
    SPECIES_DIRECTORY_PAGE_SIZE,
    isSpeciesDirectorySort,
    isSpeciesDirectorySortOrder,
    isSpeciesDirectoryTierFilter,
    type SpeciesRarityStatusKey
} from "@/data/species";
import {getAppCaptures} from "@/data/authenticated-app";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {buildCollectionDiscoveryIndex, isCatalogEntryDiscovered, latestCaptureForCatalogEntry} from "@/lib/collection-discovery";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createDevRequestTimer, finishDevRequestTimer, timeDevStep, serverTimingHeader} from "@/lib/dev-request-timing";

export const runtime = "nodejs";
export const revalidate = 86400;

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
    const place = locationParam ? getLocationPage(locationParam) : null;
    const location = place ? place.slug : "all";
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
    const [{directoryPage, imageState: directoryImageState, artworkUrls, pageSlugs}, captures] = await Promise.all([
        // The /animals page builds its first list with this same function.
        readSpeciesDirectoryList({
            query,
            letter,
            region,
            location,
            status,
            sort,
            order,
            tier,
            page: Number.isFinite(page) ? page : 1,
            pageSize: perPage
        }, (name, run) => timeDevStep(timer, name, run)),
        timeDevStep(timer, "captures", () => (signedIn ? getAppCaptures() : Promise.resolve([])))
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
        hasMore: directoryPage.currentPage < directoryPage.totalPages,
        // The name on the filter's chip: the page itself does not carry every place's name.
        ...(place ? {location: {slug: place.slug, name: place.name}} : {})
    }, {
        headers: {
            "Cache-Control": signedIn
                ? "private, no-store"
                : "public, s-maxage=3600, stale-while-revalidate=86400",
            ...serverTimingHeader(timer)
        }
    });
}
