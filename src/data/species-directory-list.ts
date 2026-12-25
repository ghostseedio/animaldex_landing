import "server-only";

import {getUnifiedSpeciesEntries} from "@/data/database-species-pages";
import {getSpeciesDirectoryPage, SPECIES_DIRECTORY_PAGE_SIZE, type SpeciesDirectoryPage} from "@/data/species";
import {getSpeciesArtworkDirectUrls} from "@/data/species-artwork-index";
import {buildSpeciesDirectoryImageState} from "@/data/species-images";
import {cachedPublicRead} from "@/lib/public-read-cache";
import {animalsWithPages} from "@/lib/published-animal-page";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
import type {DirectoryTileEntry} from "@/lib/species-directory-request";
import {getSpeciesImageRoute, type SpeciesDirectoryImageState} from "@/lib/species-image-public";

/**
 * The animal list, read in one place for the /animals page and for its API, so that both give the same animals in the
 * same order with the same pictures.
 */

/** Thumbnail size the species grid requests for its tiles. */
export const DIRECTORY_ARTWORK_THUMBNAIL_SIZE = 240;

const FIRST_LIST_KEY = "species-directory:first-list";
const FIRST_LIST_TTL_MS = 60 * 60 * 1000;

type DirectoryFilters = Omit<Parameters<typeof getSpeciesDirectoryPage>[0], "entries">;
type Step = <T>(name: string, run: () => T | Promise<T>) => Promise<T>;

export type SpeciesDirectoryList = {
    directoryPage: SpeciesDirectoryPage;
    imageState: Map<string, SpeciesDirectoryImageState>;
    artworkUrls: Map<string, string>;
    /** Slug of the entry -> slug of its page, for the ones whose page is not at their own slug. */
    pageSlugs: Map<string, string>;
};

/**
 * One page of the whole catalog, with what each tile's picture needs. Nothing in it depends on who asks.
 *
 * The catalog is live, the pages are not: an animal numbered since the last snapshot refresh has no page yet, so it
 * stays out (and out of the totals) until it has one instead of opening a 404.
 */
export async function readSpeciesDirectoryList(
    filters: DirectoryFilters,
    step: Step = async (_name, run) => run()
): Promise<SpeciesDirectoryList> {
    const {listed, pageSlugs} = animalsWithPages(await step("catalog", () => getUnifiedSpeciesEntries()));
    const directoryPage = await step("filter-sort-page", () => getSpeciesDirectoryPage({...filters, entries: listed}));
    const [imageState, artworkUrls] = await Promise.all([
        step("image-state", () => buildSpeciesDirectoryImageState(directoryPage.entries)),
        // Final storage URL per tile (same size the grid renders), so the client can skip the /api/species-artwork
        // 307 hop. Best effort: a tile without one keeps using the route.
        step("artwork", () => getSpeciesArtworkDirectUrls(
            directoryPage.entries.map((entry) => entry.slug),
            DIRECTORY_ARTWORK_THUMBNAIL_SIZE
        ).catch(() => new Map<string, string>()))
    ]);

    return {directoryPage, imageState, artworkUrls, pageSlugs};
}

/** The unfiltered first page, cut down to what the tiles and the page's structured data use. */
export type FirstSpeciesDirectoryList = {
    entries: DirectoryTileEntry[];
    headlines: Record<string, string>;
    speciesImages: Record<string, string>;
    publicCaptureSpecies: Record<string, boolean>;
    currentPage: number;
    totalPages: number;
    total: number;
};

export function toFirstSpeciesDirectoryList({directoryPage, imageState, artworkUrls, pageSlugs}: SpeciesDirectoryList): FirstSpeciesDirectoryList {
    const {entries, currentPage, totalPages, total} = directoryPage;

    return {
        entries: entries.map((entry) => {
            // A tile with a photo never shows the outline.
            const artworkUrl = imageState.get(entry.slug)?.hasPublicCapture ? undefined : artworkUrls.get(entry.slug);
            const pageSlug = pageSlugs.get(entry.slug);
            return {
                slug: entry.slug,
                name: entry.name,
                analysis: {scientificName: entry.analysis.scientificName},
                ...(entry.databaseSource ? {databaseSource: {animalDexNumber: entry.databaseSource.animalDexNumber}} : {}),
                ...(artworkUrl ? {artworkUrl} : {}),
                ...(pageSlug ? {pageSlug} : {})
            };
        }),
        headlines: Object.fromEntries(entries.map((entry) => [entry.slug, entry.heroTitle])),
        speciesImages: Object.fromEntries(entries.map((entry) => [
            entry.slug,
            getSpeciesImageRoute(entry.slug, imageState.get(entry.slug)?.captureId)
        ])),
        publicCaptureSpecies: Object.fromEntries(entries.map((entry) => [
            entry.slug,
            imageState.get(entry.slug)?.hasPublicCapture ?? false
        ])),
        currentPage,
        totalPages,
        total
    };
}

async function loadFirstList(): Promise<FirstSpeciesDirectoryList | null> {
    const list = toFirstSpeciesDirectoryList(await readSpeciesDirectoryList({
        sort: "number",
        page: 1,
        pageSize: SPECIES_DIRECTORY_PAGE_SIZE
    }));

    // Without the database the catalog is the local one, which has no numbers: not the list visitors should keep.
    return list.entries[0]?.databaseSource ? list : null;
}

/**
 * The list the /animals page carries. The page is stored, so this runs when it is stored, never per visitor, and the
 * answer is kept for an hour. Null when the catalog cannot be read: the page then shows the local catalog and the
 * browser asks the API, as it always did.
 */
export async function getFirstSpeciesDirectoryList(): Promise<FirstSpeciesDirectoryList | null> {
    if (isSeoSsgRemoteForbidden()) return null;

    return cachedPublicRead(
        FIRST_LIST_KEY,
        FIRST_LIST_TTL_MS,
        loadFirstList,
        // A list with no photo at all means the photos could not be read: it may be shown, never kept over a good one.
        (list) => !list || !Object.values(list.publicCaptureSpecies).some(Boolean)
    ).catch(() => null);
}
