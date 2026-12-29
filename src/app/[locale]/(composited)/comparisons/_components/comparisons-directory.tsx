"use client";

import {type FormEvent, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState} from "react";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {unpackNames} from "@/lib/compact-names";
import {
    COMPARISON_DEFAULT_STATE,
    COMPARISON_IMAGE_HEIGHT,
    COMPARISON_IMAGE_WIDTH,
    COMPARISON_SORTS,
    comparisonDirectoryPage,
    comparisonHref,
    comparisonImageAlt,
    comparisonStateFromLocation,
    isUnfilteredComparisonState,
    readComparisonLibrary,
    type ComparisonCard,
    type ComparisonDirectoryState,
    type ComparisonLibraryFile,
    type ComparisonSort,
    type LibraryComparison,
    type QuickCategory
} from "@/lib/comparison-directory";

type Option = {value: string; label: string};

type ComparisonsDirectoryProps = {
    /** This page's cards. Every other card is in /api/comparisons/library. */
    cards: ComparisonCard[];
    /** Every published comparison. */
    total: number;
    /** The page these cards are: 1 on the hub, n on /comparisons/page/<n>. */
    page: number;
    pageSize: number;
    /** /comparisons in the page's language. */
    basePath: string;
    locale: string;
    featuredSlug: string | null;
    /** Server-rendered featured banner, shown only on the unfiltered first page. */
    featured: ReactNode;
    /** Server-rendered sidebar beside the results. */
    aside: ReactNode;
    quickCategories: Array<{key: QuickCategory; icon: string; label: string}>;
    typeOptions: Option[];
    /** The animal filter's choices, packed (src/lib/compact-names.ts). */
    animalNames: string;
    copy: {
        quickFiltersLabel: string;
        searchLabel: string;
        searchPlaceholder: string;
        comparisonTypeLabel: string;
        allTypes: string;
        animalLabel: string;
        allAnimals: string;
        sortLabel: string;
        sorts: Record<ComparisonSort, string>;
        applyFilters: string;
        clearFilters: string;
        libraryLabel: string;
        /** Contains "{count}". */
        resultsFound: string;
        noResultsTitle: string;
        noResultsDescription: string;
        paginationLabel: string;
        previousPage: string;
        nextPage: string;
        openComparison: string;
        /** "{animalA} and {animalB}" */
        pairTitle: string;
        loadFailed: string;
        retry: string;
    };
};

let libraryRequest: Promise<ComparisonLibraryFile> | null = null;

/** The library file, read once per visit. A read that failed is tried again the next time it is needed. */
function requestComparisonLibrary(): Promise<ComparisonLibraryFile> {
    if (!libraryRequest) {
        const request = fetch("/api/comparisons/library").then((response) => {
            if (!response.ok) throw new Error(`Comparison library: ${response.status}`);
            return response.json() as Promise<ComparisonLibraryFile>;
        });
        request.catch(() => {
            libraryRequest = null;
        });
        libraryRequest = request;
    }
    return libraryRequest;
}

/** Starts the read when a pointer or the keyboard reaches a control, so the answer is usually there by the click. */
function warmComparisonLibrary() {
    void requestComparisonLibrary().catch(() => undefined);
}

function getPageNumbers(currentPage: number, totalPages: number) {
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    return Array.from({length: end - start + 1}, (_, index) => start + index);
}

/**
 * The /comparisons library. The hub is a static page (no searchParams, see
 * public-route-architecture.test.ts) that carries its own cards and real links to
 * /comparisons/page/<n>. Searching, filtering, sorting and paging run here, in the
 * browser, over every published comparison, read once from /api/comparisons/library.
 * The address is kept in sync, so ?quick=reptiles, ?page=3 and /page/3 all land on the right view.
 */
export default function ComparisonsDirectory({
    cards,
    total,
    page: initialPage,
    pageSize,
    basePath,
    locale,
    featuredSlug,
    featured,
    aside,
    quickCategories,
    typeOptions,
    animalNames,
    copy
}: ComparisonsDirectoryProps) {
    const [state, setState] = useState<ComparisonDirectoryState>({...COMPARISON_DEFAULT_STATE, page: initialPage});
    const [queryDraft, setQueryDraft] = useState("");
    const [library, setLibrary] = useState<LibraryComparison[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [animalOptions, setAnimalOptions] = useState<Array<[slug: string, name: string]>>([]);
    const libraryRef = useRef<HTMLElement>(null);

    useEffect(() => {
        const sync = () => {
            const next = comparisonStateFromLocation(window.location.pathname, window.location.search);
            setState(next);
            setQueryDraft(next.query);
        };
        sync();
        window.addEventListener("popstate", sync);
        return () => window.removeEventListener("popstate", sync);
    }, []);

    // Nearly 800 choices: written into the select here, not into the HTML.
    useEffect(() => setAnimalOptions(unpackNames(animalNames)), [animalNames]);

    // The page already holds this one view; any other comes from the library file.
    const isOwnPage = isUnfilteredComparisonState(state) && state.page === initialPage;

    useEffect(() => {
        if (isOwnPage || library) return undefined;
        let cancelled = false;
        requestComparisonLibrary().then((file) => {
            if (!cancelled) setLibrary(readComparisonLibrary(file, copy.pairTitle));
        }).catch(() => {
            if (cancelled) return;
            if (isUnfilteredComparisonState(state)) {
                // A plain page has an address of its own, so it opens without the file.
                const lastPage = Math.max(1, Math.ceil(total / pageSize));
                window.location.assign(comparisonHref(basePath, {...state, page: Math.min(state.page, lastPage)}));
                return;
            }
            setLoadFailed(true);
        });
        return () => {
            cancelled = true;
        };
    }, [basePath, copy.pairTitle, isOwnPage, library, pageSize, state, total]);

    const update = (patch: Partial<ComparisonDirectoryState>, options: {scroll?: boolean} = {}) => {
        const next = {...state, ...patch};
        if (initialPage !== 1) {
            // The server wrote this page's number into its heading, so another view is another page.
            window.location.assign(comparisonHref(basePath, next));
            return;
        }
        setState(next);
        setLoadFailed(false);
        // The router's own entry travels with the new address. With an empty one, Back from a
        // comparison changed the address and left the comparison on the screen.
        window.history.pushState(window.history.state, "", comparisonHref(basePath, next));
        if (options.scroll) {
            libraryRef.current?.scrollIntoView({behavior: "smooth", block: "start"});
        }
    };

    const directory = useMemo(() => {
        const found = isOwnPage
            ? {entries: cards, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), currentPage: initialPage}
            : library ? comparisonDirectoryPage(library, state, pageSize) : null;
        if (!found) return null;
        const showFeatured = Boolean(featuredSlug) && found.currentPage === 1 && !state.query.trim()
            && state.comparisonType === "all" && state.animal === "all" && state.quick === "popular";
        return {...found, showFeatured};
    }, [cards, featuredSlug, initialPage, isOwnPage, library, pageSize, state, total]);

    // While the file is on its way the last view stays up, dimmed, so nothing jumps.
    const lastDirectory = useRef(directory);
    useEffect(() => {
        if (directory) lastDirectory.current = directory;
    }, [directory]);
    const shown = directory ?? lastDirectory.current ?? {entries: cards, total, totalPages: 1, currentPage: initialPage, showFeatured: false};
    const isWaiting = !directory && !loadFailed;
    const gridEntries = shown.showFeatured ? shown.entries.filter((card) => card.slug !== featuredSlug) : shown.entries;
    const typeLabels = useMemo(() => new Map(typeOptions.map((option) => [option.value, option.label])), [typeOptions]);

    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        update({query: queryDraft, page: 1});
    };
    const clear = () => {
        setQueryDraft("");
        update({...COMPARISON_DEFAULT_STATE});
    };
    const retry = () => {
        setLoadFailed(false);
        setState((current) => ({...current}));
    };
    const pageHref = (page: number) => comparisonHref(basePath, {...state, page});
    const goToPage = (event: MouseEvent<HTMLAnchorElement>, page: number) => {
        // A new tab or window opens the real page behind the link.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        // From a later page, "1" is the whole hub, not only its first cards.
        if (page === 1 && initialPage !== 1 && isUnfilteredComparisonState(state)) return;
        event.preventDefault();
        update({page}, {scroll: true});
    };

    const pillClass = "rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-ink-200 hover:border-white/25 hover:text-white";

    return (
        <>
            {shown.showFeatured ? featured : null}

            <nav aria-label={copy.quickFiltersLabel} onPointerEnter={warmComparisonLibrary} onFocus={warmComparisonLibrary} className="mt-9 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {quickCategories.map((category) => {
                    const active = state.quick === category.key;
                    return (
                        <button
                            key={category.key}
                            type="button"
                            onClick={() => update({quick: category.key, page: 1})}
                            aria-pressed={active}
                            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${active ? "border-primary-400/60 bg-primary-400/15 text-primary-100" : "border-white/10 bg-white/[0.035] text-ink-200 hover:border-white/25 hover:text-white"}`}
                        >
                            <span className="mr-2" aria-hidden="true">{category.icon}</span>{category.label}
                        </button>
                    );
                })}
            </nav>

            <div onPointerEnter={warmComparisonLibrary} onFocus={warmComparisonLibrary} className="sticky top-3 z-30 mt-4  border border-white/10 bg-[#111713]/90 p-2 shadow-xl shadow-black/20 backdrop-blur-xl light:bg-surface-900/90 light:shadow-black/5 md:top-5">
                <form onSubmit={onSubmit} className="grid gap-2 md:grid-cols-[minmax(14rem,1.4fr)_repeat(3,minmax(9rem,0.65fr))_auto_auto]">
                    <label className="relative">
                        <span className="sr-only">{copy.searchLabel}</span>
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400" aria-hidden="true">⌕</span>
                        <input name="q" value={queryDraft} onChange={(event) => setQueryDraft(event.target.value)} placeholder={copy.searchPlaceholder} className="h-11 w-full rounded-xl border border-transparent bg-black/20 light:bg-surface-800 pl-10 pr-4 text-sm text-white outline-none placeholder:text-ink-400 focus:border-primary-400/60" />
                    </label>
                    <label>
                        <span className="sr-only">{copy.comparisonTypeLabel}</span>
                        <select name="type" value={state.comparisonType} onChange={(event) => update({comparisonType: event.target.value, page: 1})} className="h-11 w-full rounded-xl border border-transparent bg-black/20 light:bg-surface-800 px-3 text-sm text-white outline-none focus:border-primary-400/60">
                            <option value="all">{copy.allTypes}</option>
                            {typeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </label>
                    <label>
                        <span className="sr-only">{copy.animalLabel}</span>
                        <select name="animal" value={state.animal} onChange={(event) => update({animal: event.target.value, page: 1})} className="h-11 w-full rounded-xl border border-transparent bg-black/20 light:bg-surface-800 px-3 text-sm text-white outline-none focus:border-primary-400/60">
                            <option value="all">{copy.allAnimals}</option>
                            {animalOptions.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
                        </select>
                    </label>
                    <label>
                        <span className="sr-only">{copy.sortLabel}</span>
                        <select name="sort" value={state.sort} onChange={(event) => update({sort: event.target.value as ComparisonSort, page: 1})} className="h-11 w-full rounded-xl border border-transparent bg-black/20 light:bg-surface-800 px-3 text-sm text-white outline-none focus:border-primary-400/60">
                            {COMPARISON_SORTS.map((sort) => <option key={sort} value={sort}>{copy.sorts[sort]}</option>)}
                        </select>
                    </label>
                    <button type="submit" className="h-11 rounded-xl bg-primary-400 px-5 text-sm font-bold text-black transition hover:bg-primary-300">{copy.applyFilters}</button>
                    <button type="button" onClick={clear} className="flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold text-ink-300 transition hover:bg-white/5 hover:text-white">{copy.clearFilters}</button>
                </form>
            </div>

            <div className="mt-8 grid gap-10 xl:grid-cols-[minmax(0,1fr)_17rem]">
            <section ref={libraryRef} aria-busy={isWaiting} className="scroll-mt-24">
                <div className="mb-5 flex items-end justify-between gap-4">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{copy.libraryLabel}</p>
                        <h2 className="mt-1 font-display text-2xl font-bold text-white md:text-3xl">{copy.resultsFound.replace("{count}", shown.total.toLocaleString(locale))}</h2>
                    </div>
                </div>

                {loadFailed ? (
                    <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-white/[0.035] px-5 py-4 text-sm text-ink-200">
                        <p>{copy.loadFailed}</p>
                        <button type="button" onClick={retry} className="rounded-full bg-primary-400 px-5 py-2 text-sm font-bold text-black">{copy.retry}</button>
                    </div>
                ) : null}

                {gridEntries.length ? (
                    <div className={`grid grid-cols-1 gap-5 transition-opacity md:grid-cols-12 ${isWaiting ? "opacity-50" : ""}`}>
                        {gridEntries.map((card, index) => {
                            const wide = index % 6 === 0;
                            return (
                                <article key={card.slug} className={`group overflow-hidden  border border-white/10 bg-white/[0.035] transition duration-300 hover:-translate-y-1 hover:border-primary-400/35 hover:shadow-[0_20px_50px_rgba(0,0,0,0.32)] ${wide ? "md:col-span-12 xl:col-span-8" : "md:col-span-6 xl:col-span-4"}`}>
                                    <Link href={`/comparisons/${card.slug}`} className="theme-dark relative block overflow-hidden">
                                        <Image src={card.image} alt={comparisonImageAlt(card.title)} width={COMPARISON_IMAGE_WIDTH} height={COMPARISON_IMAGE_HEIGHT} sizes={wide ? "(min-width:1280px) 60vw, 100vw" : "(min-width:1280px) 30vw, (min-width:768px) 50vw, 100vw"} className={`w-full object-cover transition-transform duration-700 group-hover:scale-105 ${wide ? "h-72 md:h-96" : "h-64 md:h-72"}`} />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/5 to-black/30" />
                                        <span className="absolute left-4 top-4 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-white backdrop-blur">{typeLabels.get(card.comparisonType) ?? card.comparisonType}</span>
                                        <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
                                            <h3 className={`font-display font-bold leading-tight text-white ${wide ? "text-3xl md:text-4xl" : "text-2xl"}`}>{card.title}</h3>
                                        </div>
                                    </Link>
                                    <div className="flex items-center justify-between gap-3 px-5 py-4">
                                        <div className="flex min-w-0 gap-3 overflow-hidden text-xs font-semibold uppercase tracking-[0.12em] text-ink-300">
                                            {card.statLabels.map((label) => <span key={label} className="truncate">{label}</span>)}
                                        </div>
                                        <span className="shrink-0 text-sm font-bold text-primary-200 transition group-hover:translate-x-0.5">{copy.openComparison} →</span>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                ) : (
                    <div className="  border border-white/10 bg-white/[0.035] px-6 py-14 text-center">
                        <h2 className="font-display text-3xl font-bold text-white">{copy.noResultsTitle}</h2>
                        <p className="mt-3 text-ink-200">{copy.noResultsDescription}</p>
                        <button type="button" onClick={clear} className="mt-6 inline-flex rounded-full bg-primary-400 px-5 py-3 text-sm font-bold text-black">{copy.clearFilters}</button>
                    </div>
                )}

                {shown.totalPages > 1 ? (
                    <nav aria-label={copy.paginationLabel} onPointerEnter={warmComparisonLibrary} onFocus={warmComparisonLibrary} className="mt-9 flex flex-wrap items-center justify-center gap-2">
                        {shown.currentPage > 1 ? <a href={pageHref(shown.currentPage - 1)} rel="prev" onClick={(event) => goToPage(event, shown.currentPage - 1)} className={pillClass}>{copy.previousPage}</a> : null}
                        {getPageNumbers(shown.currentPage, shown.totalPages).map((page) => (
                            <a
                                key={page}
                                href={pageHref(page)}
                                onClick={(event) => goToPage(event, page)}
                                aria-current={page === shown.currentPage ? "page" : undefined}
                                className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${page === shown.currentPage ? "bg-primary-400 text-black" : "border border-white/10 text-ink-200 hover:border-white/25 hover:text-white"}`}
                            >
                                {page}
                            </a>
                        ))}
                        {shown.currentPage < shown.totalPages ? <a href={pageHref(shown.currentPage + 1)} rel="next" onClick={(event) => goToPage(event, shown.currentPage + 1)} className={pillClass}>{copy.nextPage}</a> : null}
                    </nav>
                ) : null}
            </section>
            {aside}
            </div>
        </>
    );
}
