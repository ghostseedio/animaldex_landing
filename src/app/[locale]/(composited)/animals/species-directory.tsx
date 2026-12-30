"use client";

/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import {Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {usePathname, useSearchParams} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {useBeforePaint} from "@/app/[locale]/(composited)/_components/use-kept";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {getSpeciesImageAltText, SPECIES_NO_IMAGE_SRC} from "@/lib/species-image-public";
import {formatAnimalDexNumber, getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {
    asksForFirstList,
    buildDirectoryRequestUrl,
    parseDirectorySearch,
    withOwnCaptures,
    type DirectoryFilters,
    type DirectoryTileEntry
} from "@/lib/species-directory-request";
import {
    SPECIES_DIRECTORY_SORT_OPTIONS,
    SPECIES_DIRECTORY_PAGE_SIZES,
    getDefaultSpeciesDirectorySortOrder,
    type SpeciesDirectorySort,
    type SpeciesDirectorySortOrder,
    type SpeciesDirectoryPageSize,
    type SpeciesRarityStatusKey
} from "@/data/species-directory-options";
// Type-only: erased at build time, so the map of every region never reaches this chunk.
import type {NativeRangeRegionKey} from "@/data/native-range";

type SpeciesDirectoryCopy = {
    readSpecies: string;
    filtersButton: string;
    locationLabel: string;
    allRegions: string;
    statusLabel: string;
    alphabetLabel: string;
    sortLabel: string;
    sortAscendingLabel: string;
    sortDescendingLabel: string;
    filterAll: string;
    resultsSummary: string;
    perPageLabel: string;
    paginationLabel: string;
    paginationPrevious: string;
    paginationNext: string;
    paginationPage: string;
    noResultsTitle: string;
    noResultsDescription: string;
    clearFilters: string;
    sortTitles: Record<SpeciesDirectorySort, string>;
    rarityStatuses: Record<SpeciesRarityStatusKey, string>;
};

type SpeciesDirectoryProps = {
    /** The entries are the real first list, so it stays. False only when the page was stored without the database. */
    holdsFirstList: boolean;
    speciesEntries: DirectoryTileEntry[];
    totalPages: number;
    total: number;
    /** The regions to choose from, with their names. */
    regions: Array<[NativeRangeRegionKey, string]>;
    copy: SpeciesDirectoryCopy;
};

type DirectoryPageResponse = {
    entries: DirectoryTileEntry[];
    capturedSpecies: Record<string, boolean>;
    speciesImages: Record<string, string>;
    publicCaptureSpecies: Record<string, boolean>;
    currentPage: number;
    totalPages: number;
    total: number;
    hasMore: boolean;
    /** The place the list is filtered by, with the name its filter chip shows. */
    location?: {slug: string; name: string};
};

/**
 * De-duplicates concurrent requests for the same page. A prefetch and the
 * load-more it was warming can overlap, and React re-invokes effects on mount in
 * development, so without this the directory asks for the same page twice.
 */
const inFlightDirectoryRequests = new Map<string, Promise<DirectoryPageResponse>>();

/**
 * The last answers of this visit. Back from an animal shows the list the reader left at once, and not the first list until the
 * same answer has come again. It is asked again all the same, for what has changed since.
 */
const answered = new Map<string, DirectoryPageResponse>();
const ANSWERS_KEPT = 12;
/** An answer with a visitor's own photos counts only while they are signed in. */
const answerName = (url: string) => `${requestHasSupabaseAuthCookie(document.cookie) ? "own " : ""}${url}`;

function fetchDirectoryPage(url: string) {
    const existing = inFlightDirectoryRequests.get(url);
    if (existing) return existing;

    const name = answerName(url);
    const request = (async () => {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Failed to load animals (${response.status})`);
        }
        const payload = await response.json() as DirectoryPageResponse;
        answered.delete(name);
        answered.set(name, payload);
        if (answered.size > ANSWERS_KEPT) answered.delete(Array.from(answered.keys())[0]);
        return payload;
    })().finally(() => {
        inFlightDirectoryRequests.delete(url);
    });

    inFlightDirectoryRequests.set(url, request);
    return request;
}

/**
 * Page numbers to show: always the first and last, and a window around the
 * current page, with gaps marked by null. Fifty pages of species will not fit on
 * a phone, and a bare "next" gives no sense of where you are in the catalogue.
 */
function buildPageWindow(page: number, pageCount: number): Array<number | null> {
    if (pageCount <= 7) {
        return Array.from({length: pageCount}, (_, index) => index + 1);
    }

    const pages = new Set<number>([1, pageCount, page]);
    for (const offset of [-1, 1]) {
        const candidate = page + offset;
        if (candidate > 1 && candidate < pageCount) pages.add(candidate);
    }
    // Keep the window a constant width so the control does not resize as you page.
    if (page <= 3) [2, 3, 4].forEach((value) => pages.add(value));
    if (page >= pageCount - 2) [pageCount - 3, pageCount - 2, pageCount - 1].forEach((value) => pages.add(value));

    const ordered = Array.from(pages).filter((value) => value >= 1 && value <= pageCount).sort((a, b) => a - b);
    const withGaps: Array<number | null> = [];
    let previous: number | null = null;
    for (const value of ordered) {
        if (previous !== null && value - previous > 1) withGaps.push(null);
        withGaps.push(value);
        previous = value;
    }
    return withGaps;
}

function PageChevron({
    direction,
    label,
    disabled,
    onClick
}: {
    direction: "previous" | "next";
    label: string;
    disabled: boolean;
    onClick: () => void;
}) {
    return (
        <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="btn-icon disabled:pointer-events-none disabled:opacity-35">
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={direction === "previous" ? "M12.5 4 6.5 10l6 6" : "M7.5 4l6 6-6 6"} />
            </svg>
        </button>
    );
}

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const rarityOrder: SpeciesRarityStatusKey[] = ["relatively-common", "uncommon", "rare", "very-rare"];

/** One picker of the filter menu: the browser's own, with its name above it. */
function Picker({label, value, onChange, children}: {label: string; value: string; onChange: (value: string) => void; children: ReactNode}) {
    return (
        <label className="flex flex-col gap-1.5">
            <span className="label-sm">{label}</span>
            <select value={value} onChange={(event) => onChange(event.target.value)} className="field">{children}</select>
        </label>
    );
}

/** What the list is filtered by. A tap takes it away. */
function ActiveFilterChip({label, onRemove}: {label: string; onRemove: () => void}) {
    return (
        <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="chip chip-link max-w-full">
            <span className="min-w-0 truncate">{label}</span>
            <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m3 3 10 10M13 3 3 13" /></svg>
        </button>
    );
}

const SORT_STAT_KEYS = ["rarity", "dominance", "speed", "size", "intelligence"] as const;
type SortStatKey = (typeof SORT_STAT_KEYS)[number];

function isSortStatKey(sort: SpeciesDirectorySort): sort is SortStatKey {
    return (SORT_STAT_KEYS as readonly string[]).includes(sort);
}

function getCanonicalSortStatValue(entry: DirectoryTileEntry, sort: SortStatKey): number | null {
    const value = Number(entry.databaseSource?.canonicalGameStats?.[sort]);
    return Number.isFinite(value) ? value : null;
}

/**
 * Reports the live query string without dragging the directory out of server
 * rendering: `useSearchParams` marks its whole subtree client-only, so it is
 * confined to this leaf behind a Suspense boundary.
 */
function DirectorySearchParamsReader({onChange}: {onChange: (search: string) => void}) {
    const searchParams = useSearchParams();
    const search = searchParams.toString();

    useBeforePaint(() => {
        onChange(search);
    }, [onChange, search]);

    return null;
}

/** An animal's picture: its drawing, or the visitor's own photo of one they have caught. Without either, its first letter. */
function AnimalPicture({entry, ownPhoto}: {entry: DirectoryTileEntry; ownPhoto: string | null}) {
    const wanted = ownPhoto ?? entry.artworkUrl ?? getSpeciesArtworkRoute(entry.slug, 240);
    // A visitor's own photo arrives after the page. It is loaded first and then swapped in, so the tile is never empty.
    const [shown, setShown] = useState(wanted);
    // Kept by address, not as yes or no: a new picture gets its own chances.
    const [triedTwice, setTriedTwice] = useState<string | null>(null);
    const [failed, setFailed] = useState<string | null>(null);

    useEffect(() => {
        if (wanted === shown) return undefined;

        let cancelled = false;
        const preload = new window.Image();
        const swap = () => {
            if (!cancelled) setShown(wanted);
        };
        preload.onload = swap;
        preload.onerror = swap;
        preload.src = wanted;

        return () => {
            cancelled = true;
        };
    }, [wanted, shown]);

    if (failed === shown || shown === SPECIES_NO_IMAGE_SRC) {
        return <span aria-hidden="true" className="grid aspect-square place-items-center rounded-control bg-white/[0.06] font-display text-4xl font-bold text-ink-300">{entry.name.charAt(0)}</span>;
    }

    return (
        <img
            src={shown}
            alt={getSpeciesImageAltText(entry, "thumbnail")}
            // Lazy on every tile: an eager one is fetched ahead of the stylesheet, and 24 of them held back
            // the page's text. The tiles on the first screen start as soon as the page is laid out.
            loading="lazy"
            decoding="async"
            onError={(event) => {
                // Many tiles at once can be too much for the picture store: ask a second time before giving up.
                if (triedTwice === shown) {
                    setFailed(shown);
                    return;
                }
                setTriedTwice(shown);
                const image = event.currentTarget;
                window.setTimeout(() => {
                    image.src = `${shown}${shown.includes("?") ? "&" : "?"}retry=1`;
                }, 400);
            }}
            className={ownPhoto && shown === ownPhoto ? "!p-0 !object-cover" : undefined}
        />
    );
}

/** Which stat a tile shows under the name: the one the list is sorted by, or rarity while the list is filtered by it. */
function shownStat(sort: SpeciesDirectorySort, status: SpeciesRarityStatusKey | "all"): SortStatKey | null {
    if (isSortStatKey(sort)) return sort;
    return status === "all" ? null : "rarity";
}

/** Nothing caught: what the stored page knows of a visitor. */
function nothingCaught(entries: DirectoryTileEntry[]): Record<string, boolean> {
    return Object.fromEntries(entries.map((entry) => [entry.slug, false]));
}

const NO_FILTERS = parseDirectorySearch("");

export default function SpeciesDirectory({holdsFirstList, speciesEntries, totalPages, total, regions, copy}: SpeciesDirectoryProps) {
    const pathname = usePathname();
    // Null until the browser reports the query string. Reading useSearchParams here
    // would opt this whole subtree out of server rendering, so it lives in a child
    // behind its own boundary and the grid renders from props on the server.
    const [directorySearchKey, setDirectorySearchKey] = useState<string | null>(null);
    const [entries, setEntries] = useState(speciesEntries);
    const [capturedState, setCapturedState] = useState(() => nothingCaught(speciesEntries));
    const [speciesImageState, setSpeciesImageState] = useState<Record<string, string>>({});
    const [page, setPage] = useState(1);
    const [pageCount, setPageCount] = useState(totalPages);
    const [totalCount, setTotalCount] = useState(total);
    const [isApplyingFilters, setIsApplyingFilters] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    /** The place behind ?location=, named by the list's answer: the page does not carry every place's name. */
    const [filteredPlace, setFilteredPlace] = useState<DirectoryPageResponse["location"]>(undefined);
    // One-slot cache for the next page, warmed once the page buttons are near.
    const prefetchRef = useRef<{url: string; payload: Promise<DirectoryPageResponse>} | null>(null);
    const [chosen, setChosen] = useState<DirectoryFilters>(NO_FILTERS);
    /** Guards against a second page request while one is already in flight. */
    const requestLockRef = useRef(false);
    /** Last server-rendered page adopted, so re-renders do not reset client state. */
    const serverPageRef = useRef<string | null>(null);
    const directoryRequestIdRef = useRef(0);
    const gridRef = useRef<HTMLDivElement | null>(null);
    const pagerRef = useRef<HTMLElement | null>(null);
    /** The page buttons have been near the screen, so the next page may be asked for ahead. */
    const [pagerReached, setPagerReached] = useState(false);
    /** The list the page brought, kept so that clearing the filters or going back shows it again without a request. */
    const firstListRef = useRef({holdsFirstList, speciesEntries, totalPages, total});
    firstListRef.current = {holdsFirstList, speciesEntries, totalPages, total};
    // Memoised so the request URL it produces is referentially stable; the page
    // switch and the prefetch both depend on it.
    const activeFilters = useMemo<DirectoryFilters>(() => ({...chosen, page}), [chosen, page]);

    useBeforePaint(() => {
        // These props are fresh objects on every server render, so depending on their
        // identity meant any re-render threw away everything the client had loaded:
        // a later page collapsed back to the first, and a signed-in visitor's catches
        // were gone again. Only adopt the server's page when it actually describes a
        // new one.
        const serverPage = `${totalPages}|${total}|${speciesEntries.length}`;
        if (serverPageRef.current === serverPage) return;
        serverPageRef.current = serverPage;

        setEntries(speciesEntries);
        setCapturedState(nothingCaught(speciesEntries));
        setSpeciesImageState({});
        setPage(1);
        setPageCount(totalPages);
        setTotalCount(total);
        setLoadError(null);
        requestLockRef.current = false;
        directoryRequestIdRef.current += 1;
    }, [speciesEntries, totalPages, total]);

    const applyDirectoryFilters = useCallback(async (filters: DirectoryFilters) => {
        const requestId = directoryRequestIdRef.current + 1;
        directoryRequestIdRef.current = requestId;
        prefetchRef.current = null;

        const first = firstListRef.current;
        if (first.holdsFirstList && asksForFirstList(filters)) {
            const nothing = {capturedSpecies: nothingCaught(first.speciesEntries), speciesImages: {}};
            requestLockRef.current = false;
            setIsApplyingFilters(false);
            setEntries(first.speciesEntries);
            setCapturedState(nothing.capturedSpecies);
            setSpeciesImageState(nothing.speciesImages);
            setPage(1);
            setPageCount(first.totalPages);
            setTotalCount(first.total);
            setLoadError(null);

            // What this visitor has caught is the one thing the stored page cannot know: it brings their own photos and
            // leaves the list as it is. Without it the list is complete, so a failure is not shown.
            if (requestHasSupabaseAuthCookie(document.cookie)) {
                const url = buildDirectoryRequestUrl(filters, 1);
                const addOwn = (answer: DirectoryPageResponse | null | undefined) => {
                    if (!answer || requestId !== directoryRequestIdRef.current) return;
                    const own = withOwnCaptures(nothing, answer);
                    setCapturedState(own.capturedSpecies);
                    setSpeciesImageState(own.speciesImages);
                };
                addOwn(answered.get(answerName(url)));
                addOwn(await fetchDirectoryPage(url).catch(() => null));
            }
            return;
        }

        const adopt = (payload: DirectoryPageResponse) => {
            setEntries(payload.entries);
            setCapturedState(payload.capturedSpecies);
            setSpeciesImageState(payload.speciesImages);
            setFilteredPlace(payload.location);
            setPage(payload.currentPage);
            setPageCount(payload.totalPages);
            setTotalCount(payload.total);
            setLoadError(null);
        };
        const url = buildDirectoryRequestUrl(filters, filters.page);
        const known = answered.get(answerName(url));
        if (known) adopt(known);
        requestLockRef.current = true;
        setIsApplyingFilters(!known);

        try {
            const payload = await fetchDirectoryPage(url);
            if (requestId !== directoryRequestIdRef.current) {
                return;
            }
            adopt(payload);
        } catch (error) {
            // (A list that stands there already stays.)
            if (!known) throw error;
        } finally {
            // Never leave the lock or the pending flag set.
            requestLockRef.current = false;
            setIsApplyingFilters(false);
        }
    }, []);

    const showError = useCallback((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "Failed to load animals");
    }, []);

    /** The query the list was last asked for. What the router says of it afterwards is no news. */
    const askedRef = useRef<string | null>(null);

    // Before the paint: a list this visit has already shown stands there at once, and the reader lands where they were.
    useBeforePaint(() => {
        if (directorySearchKey === null || directorySearchKey === askedRef.current) return;
        askedRef.current = directorySearchKey;
        const filters = parseDirectorySearch(directorySearchKey ? `?${directorySearchKey}` : "");
        setChosen(filters);
        void applyDirectoryFilters(filters).catch(showError);
    }, [applyDirectoryFilters, directorySearchKey, showError]);

    /** Shows a list and writes its address into the bar, so that it can be shared and the back button works. */
    const show = (filters: DirectoryFilters, history: "push" | "replace") => {
        setChosen(filters);
        const params = new URLSearchParams(buildDirectoryRequestUrl(filters, filters.page).split("?")[1]);
        if (filters.page === 1) params.delete("page");
        const queryString = params.toString();
        askedRef.current = queryString;
        // The router's own entry travels with the new address, and the router is told of it. With an empty entry, Back from
        // an animal changed the address and left the animal on the screen, and Back to the page before did nothing.
        window.history[history === "push" ? "pushState" : "replaceState"](window.history.state, "", queryString ? `${pathname}?${queryString}` : pathname);
        window.dispatchEvent(new PopStateEvent("popstate", {state: window.history.state}));
        void applyDirectoryFilters(filters).catch(showError);
    };

    /**
     * Discrete pages rather than an endless append.
     *
     * The previous model relied on a sentinel that, with a ~2400px footer below
     * the grid, sat permanently inside its own trigger zone — so the grid could
     * dead-end with no way forward, and a reader had no idea where they were in
     * 2385 species. A page lives in the URL now, so it is shareable and the back
     * button works.
     */
    const goToPage = (nextPage: number) => {
        const target = Math.min(Math.max(1, nextPage), Math.max(1, pageCount));
        if (target === page || isApplyingFilters) return;
        gridRef.current?.scrollIntoView({block: "start"});
        show({...activeFilters, page: target}, "push");
    };

    // Any change of filter, order or size starts again at the first page: page 7 of the old list means nothing in the new one.
    const pushFilters = (change: Partial<DirectoryFilters>) => show({...activeFilters, ...change, page: 1}, "replace");
    const clearFilters = () => pushFilters({...NO_FILTERS, perPage: activeFilters.perPage});

    const hasPager = entries.length > 0 && pageCount > 1;
    useEffect(() => {
        const pager = pagerRef.current;
        if (!hasPager || pagerReached || !pager || typeof IntersectionObserver === "undefined") return undefined;

        const observer = new IntersectionObserver((records) => {
            if (records.some((record) => record.isIntersecting)) setPagerReached(true);
        }, {rootMargin: "200px 0px"});
        observer.observe(pager);
        return () => observer.disconnect();
    }, [hasPager, pagerReached]);

    // Warm the next page so the forward button feels instant, once the visitor has come down to it.
    useEffect(() => {
        if (!pagerReached || page >= pageCount || isApplyingFilters) return undefined;

        const url = buildDirectoryRequestUrl(activeFilters, page + 1);
        if (prefetchRef.current?.url === url) return undefined;

        let cancelled = false;
        const payload = new Promise<DirectoryPageResponse>((resolve, reject) => {
            window.setTimeout(() => {
                if (cancelled) {
                    reject(new Error("prefetch cancelled"));
                    return;
                }
                fetchDirectoryPage(url).then(resolve, reject);
            }, 150);
        });
        prefetchRef.current = {url, payload};
        void payload.catch(() => undefined);

        return () => {
            cancelled = true;
            if (prefetchRef.current?.payload === payload) prefetchRef.current = null;
        };
    }, [activeFilters, isApplyingFilters, page, pageCount, pagerReached]);

    const {query, letter, region, location, status, sort, order, tier, perPage} = activeFilters;
    const statKey = shownStat(sort, status);

    /** "Speed · High → low". The site's own order needs no direction. */
    const sortName = (option: SpeciesDirectorySort, direction: SpeciesDirectorySortOrder) => {
        if (option === "number" && direction === "asc") return copy.sortTitles.number;
        const words = option === "name"
            ? (direction === "asc" ? "A → Z" : "Z → A")
            : direction === "asc" ? copy.sortAscendingLabel : copy.sortDescendingLabel;
        return `${copy.sortTitles[option]} · ${words}`;
    };

    const activeFilterChips: Array<{key: string; label: string; clear: () => void}> = [];
    const addChip = (key: string, on: boolean, label: () => string, clear: Partial<DirectoryFilters>) => {
        if (on) activeFilterChips.push({key, label: label(), clear: () => pushFilters(clear)});
    };
    addChip("query", Boolean(query.trim()), () => query.trim(), {query: ""});
    addChip("letter", letter !== "all", () => `${copy.alphabetLabel}: ${letter}`, {letter: "all"});
    addChip("region", region !== "all", () => `${copy.locationLabel}: ${regions.find(([key]) => key === region)?.[1] ?? region}`, {region: "all"});
    // Until the answer is there: "costa-rica" as "Costa Rica".
    addChip("location", location !== "all", () => filteredPlace?.slug === location
        ? filteredPlace.name
        : location.replace(/-/g, " ").replace(/(^| )[a-z]/g, (first) => first.toUpperCase()), {location: "all"});
    addChip("status", status !== "all", () => `${copy.statusLabel}: ${copy.rarityStatuses[status as SpeciesRarityStatusKey]}`, {status: "all"});
    addChip("tier", tier !== "all", () => tier === "S" ? "Tier S · Legendary" : `Tier ${tier}`, {tier: "all"});

    return (
        <div className="flex flex-col gap-5">
            <Suspense fallback={null}>
                <DirectorySearchParamsReader onChange={setDirectorySearchKey} />
            </Suspense>

            <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
                    <span className="label-sm sr-only shrink-0 sm:not-sr-only">{copy.sortLabel}</span>
                    <select
                        value={`${sort}:${order}`}
                        onChange={(event) => {
                            const [nextSort, nextOrder] = event.target.value.split(":") as [SpeciesDirectorySort, SpeciesDirectorySortOrder];
                            pushFilters({sort: nextSort, order: nextOrder});
                        }}
                        className="field min-w-0 sm:w-auto"
                    >
                        {SPECIES_DIRECTORY_SORT_OPTIONS.flatMap(({id}) => {
                            const usual = getDefaultSpeciesDirectorySortOrder(id);
                            return [usual, usual === "asc" ? "desc" as const : "asc" as const].map((direction) => (
                                <option key={`${id}:${direction}`} value={`${id}:${direction}`}>{sortName(id, direction)}</option>
                            ));
                        })}
                    </select>
                </label>

                <div className="pop-box">
                    <button type="button" popovertarget="animal-filters" className="btn btn-second">
                        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <path d="M3.5 5h13M6 10h8M8.5 15h3" strokeLinecap="round" />
                        </svg>
                        {copy.filtersButton}
                    </button>
                    <div id="animal-filters" popover="auto" className="pop">
                        <div className="flex w-72 flex-col gap-4 p-4">
                            <Picker label={copy.locationLabel} value={region} onChange={(value) => pushFilters({region: value as DirectoryFilters["region"]})}>
                                <option value="all">{copy.allRegions}</option>
                                {regions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                            </Picker>
                            <Picker label={copy.statusLabel} value={status} onChange={(value) => pushFilters({status: value as DirectoryFilters["status"]})}>
                                <option value="all">{copy.filterAll}</option>
                                {rarityOrder.map((key) => <option key={key} value={key}>{copy.rarityStatuses[key]}</option>)}
                            </Picker>
                            <Picker label={copy.alphabetLabel} value={letter} onChange={(value) => pushFilters({letter: value})}>
                                <option value="all">{copy.filterAll}</option>
                                {alphabet.map((key) => <option key={key} value={key}>{key}</option>)}
                            </Picker>
                        </div>
                    </div>
                </div>

                <p role="status" className="w-full text-[0.9375rem] text-ink-300 sm:ml-auto sm:w-auto">
                    {copy.resultsSummary.replace("{count}", String(entries.length)).replace("{total}", String(totalCount))}
                </p>
            </div>

            {activeFilterChips.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                    {activeFilterChips.map((chip) => <ActiveFilterChip key={chip.key} label={chip.label} onRemove={chip.clear} />)}
                    <button type="button" onClick={clearFilters} className="btn btn-text btn-sm">{copy.clearFilters}</button>
                </div>
            ) : null}

            {entries.length > 0 ? (
                <div ref={gridRef} aria-busy={isApplyingFilters} className={`tiles tiles-small scroll-mt-28 transition-opacity ${isApplyingFilters ? "opacity-50" : ""}`}>
                    {entries.map((entry) => {
                        const number = getAnimalDexNumberFromEntry(entry);
                        const stat = statKey ? getCanonicalSortStatValue(entry, statKey) : null;
                        return (
                            <Link key={entry.slug} href={`/animals/${entry.pageSlug ?? entry.slug}`} aria-label={`${copy.readSpecies}: ${entry.name}`}>
                                <AnimalPicture entry={entry} ownPhoto={capturedState[entry.slug] ? speciesImageState[entry.slug] ?? null : null} />
                                <p>{entry.name}</p>
                                {statKey && stat != null
                                    ? <p>{copy.sortTitles[statKey]} {Number.isInteger(stat) ? stat : stat.toFixed(1)}</p>
                                    : number ? <p>{formatAnimalDexNumber(number)}</p> : null}
                            </Link>
                        );
                    })}
                </div>
            ) : (
                <div>
                    <h2 className="part-title-sm">{copy.noResultsTitle}</h2>
                    <p className="part-intro">{copy.noResultsDescription}</p>
                    <button type="button" onClick={clearFilters} className="btn btn-second mt-4">{copy.clearFilters}</button>
                </div>
            )}

            {hasPager ? (
                <nav ref={pagerRef} aria-label={copy.paginationLabel} className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4 pt-2">
                    <div className="flex max-w-full items-center gap-1">
                        <PageChevron
                            direction="previous"
                            label={copy.paginationPrevious}
                            disabled={page <= 1 || isApplyingFilters}
                            onClick={() => goToPage(page - 1)}
                        />

                        <ol className="flex min-w-0 flex-wrap items-center justify-center gap-1">
                            {buildPageWindow(page, pageCount).map((entryPage, index) => (
                                entryPage === null ? (
                                    <li key={`gap-${index}`} aria-hidden="true" className="px-0.5 text-ink-300">…</li>
                                ) : (
                                    <li key={entryPage}>
                                        <button
                                            type="button"
                                            onClick={() => goToPage(entryPage)}
                                            aria-current={entryPage === page ? "page" : undefined}
                                            disabled={isApplyingFilters}
                                            className="chip chip-link min-w-[2.5rem] justify-center text-[0.9375rem] tabular-nums"
                                        >
                                            {entryPage}
                                        </button>
                                    </li>
                                )
                            ))}
                        </ol>

                        <PageChevron
                            direction="next"
                            label={copy.paginationNext}
                            disabled={page >= pageCount || isApplyingFilters}
                            onClick={() => goToPage(page + 1)}
                        />
                    </div>

                    <label className="flex items-center gap-2">
                        <span className="label-sm">{copy.perPageLabel}</span>
                        <select
                            value={perPage}
                            onChange={(event) => pushFilters({perPage: Number(event.target.value) as SpeciesDirectoryPageSize})}
                            className="field w-auto"
                        >
                            {SPECIES_DIRECTORY_PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                        </select>
                    </label>

                    <p aria-live="polite" className="sr-only">
                        {copy.paginationPage.replace("{page}", String(page)).replace("{total}", String(pageCount))}
                    </p>
                </nav>
            ) : null}

            {loadError ? <p role="alert" className="font-semibold text-ink-100">{loadError}</p> : null}
        </div>
    );
}
