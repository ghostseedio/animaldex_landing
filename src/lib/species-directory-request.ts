import type {NativeRangeRegionKey} from "@/data/native-range";
import {
    getDefaultSpeciesDirectorySortOrder,
    isSpeciesDirectoryPageSize,
    isSpeciesDirectoryTierFilter,
    SPECIES_DIRECTORY_PAGE_SIZE,
    type SpeciesDirectoryPageSize,
    type SpeciesDirectorySort,
    type SpeciesDirectorySortOrder,
    type SpeciesDirectoryTierFilter,
    type SpeciesRarityStatusKey
} from "@/data/species-directory-options";

/** What the animal list in the browser asks for, and when it need not ask at all. No catalog data in here. */

/** What a tile of the grid uses of a species. */
export type DirectoryTileEntry = {
    slug: string;
    name: string;
    analysis: {scientificName?: string | null};
    databaseSource?: {animalDexNumber: number; canonicalGameStats?: Record<string, number> | null};
    /** Final storage address of the outline, when known. */
    artworkUrl?: string;
    /** The slug of its page when that is not its own: renamed since the page was published. */
    pageSlug?: string;
};

export function parseDirectorySearch(search: string) {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const query = params.get("q")?.trim() ?? "";
    const letter = params.get("letter")?.trim() || "all";
    const region = (params.get("region")?.trim() || "all") as NativeRangeRegionKey | "all";
    const location = params.get("location")?.trim() || "all";
    const status = (params.get("status")?.trim() || "all") as SpeciesRarityStatusKey | "all";
    const sort = (params.get("sort")?.trim() || "number") as SpeciesDirectorySort;
    const orderParam = params.get("order")?.trim().toLowerCase();
    const order = (orderParam === "asc" || orderParam === "desc"
        ? orderParam
        : getDefaultSpeciesDirectorySortOrder(sort)) as SpeciesDirectorySortOrder;
    const rawTier = params.get("tier")?.trim().toUpperCase() || "all";
    const tier: SpeciesDirectoryTierFilter = isSpeciesDirectoryTierFilter(rawTier) ? rawTier : "all";
    const parsedPage = Number.parseInt(params.get("page") ?? "1", 10);
    const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const parsedPerPage = Number.parseInt(params.get("perPage") ?? "", 10);
    const perPage: SpeciesDirectoryPageSize = Number.isFinite(parsedPerPage) && isSpeciesDirectoryPageSize(parsedPerPage)
        ? parsedPerPage
        : SPECIES_DIRECTORY_PAGE_SIZE;
    return {query, letter, region, location, status, sort, order, tier, page, perPage};
}

export type DirectoryFilters = ReturnType<typeof parseDirectorySearch>;

/** One place that knows the directory query shape, so a prefetch and the real
 *  request produce byte-identical URLs and share the browser's HTTP cache. */
export function buildDirectoryRequestUrl(filters: DirectoryFilters, page: number) {
    const params = new URLSearchParams();
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.letter !== "all") params.set("letter", filters.letter);
    if (filters.region !== "all") params.set("region", filters.region);
    if (filters.location !== "all") params.set("location", filters.location);
    if (filters.status !== "all") params.set("status", filters.status);
    if (filters.sort !== "number") params.set("sort", filters.sort);
    if (filters.order !== getDefaultSpeciesDirectorySortOrder(filters.sort)) params.set("order", filters.order);
    if (filters.tier !== "all") params.set("tier", filters.tier);
    if (filters.perPage !== SPECIES_DIRECTORY_PAGE_SIZE) params.set("perPage", String(filters.perPage));
    params.set("page", String(page));
    return `/api/animals/directory?${params.toString()}`;
}

const FIRST_LIST_URL = buildDirectoryRequestUrl(parseDirectorySearch(""), 1);

/** True when nothing is filtered, sorted or paged: the list the page itself brings. */
export function asksForFirstList(filters: DirectoryFilters) {
    return buildDirectoryRequestUrl(filters, filters.page) === FIRST_LIST_URL;
}

type CaptureState = {capturedSpecies: Record<string, boolean>; speciesImages: Record<string, string>};

/** The first list with a signed-in visitor's own catches: their locks open and show their photo, nothing else changes. */
export function withOwnCaptures(shown: CaptureState, answer: CaptureState): CaptureState {
    const capturedSpecies = {...shown.capturedSpecies};
    const speciesImages = {...shown.speciesImages};

    for (const slug of Object.keys(shown.capturedSpecies)) {
        if (!answer.capturedSpecies[slug]) continue;
        capturedSpecies[slug] = true;
        speciesImages[slug] = answer.speciesImages[slug] ?? speciesImages[slug];
    }

    return {capturedSpecies, speciesImages};
}
