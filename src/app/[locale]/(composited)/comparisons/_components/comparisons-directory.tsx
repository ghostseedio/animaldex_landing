"use client";

import {type FormEvent, type MouseEvent, useEffect, useMemo, useRef, useState} from "react";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {requestComparisonLibrary, warmComparisonLibrary} from "@/app/[locale]/(composited)/comparisons/_components/comparison-library-request";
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
    type ComparisonSort,
    type LibraryComparison,
    type QuickCategory
} from "@/lib/comparison-directory";

type ComparisonsDirectoryProps = {
    /** This page's comparisons. Every other one is in /api/comparisons/library. */
    cards: ComparisonCard[];
    /** Every published comparison. */
    total: number;
    /** The page these are: 1 on the hub, n on /comparisons/page/<n>. */
    page: number;
    pageSize: number;
    /** /comparisons in the page's language. */
    basePath: string;
    locale: string;
    title: string;
    /** Without it (the later pages, which have a title of their own) the title is there for screen readers only. */
    intro?: string;
    quickCategories: Array<{key: QuickCategory; label: string}>;
    /** The names of the few kinds of comparison an address can ask for (?type=speed). */
    typeLabels: Record<string, string>;
    copy: {
        quickFiltersLabel: string;
        searchLabel: string;
        searchPlaceholder: string;
        sortLabel: string;
        sorts: Record<ComparisonSort, string>;
        clearFilters: string;
        /** Contains "{count}". */
        comparisonCount: string;
        comparisonCountOne: string;
        noResultsTitle: string;
        noResultsDescription: string;
        paginationLabel: string;
        previousPage: string;
        nextPage: string;
        /** "{animalA} and {animalB}" */
        pairTitle: string;
        loadFailed: string;
        retry: string;
    };
};

/** A pause this long after the last letter, and the list shows what was typed. */
const TYPING_PAUSE_MS = 250;

function getPageNumbers(currentPage: number, totalPages: number) {
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    return Array.from({length: end - start + 1}, (_, index) => start + index);
}

/** To the page before or after: a real link, so that a robot or a new tab opens it too. */
function PageChevron({href, rel, label, onClick}: {href: string; rel: "prev" | "next"; label: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void}) {
    return (
        <a href={href} rel={rel} aria-label={label} onClick={onClick} className="btn-icon">
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={rel === "prev" ? "M12.5 4 6.5 10l6 6" : "M7.5 4l6 6-6 6"} />
            </svg>
        </a>
    );
}

/**
 * The /comparisons library. The hub is a static page (no searchParams, see
 * public-route-architecture.test.ts) that carries its own comparisons and real links to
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
    title,
    intro,
    quickCategories,
    typeLabels,
    copy
}: ComparisonsDirectoryProps) {
    const [state, setState] = useState<ComparisonDirectoryState>({...COMPARISON_DEFAULT_STATE, page: initialPage});
    const [queryDraft, setQueryDraft] = useState("");
    const [library, setLibrary] = useState<{cards: LibraryComparison[]; animals: Map<string, string>} | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const libraryRef = useRef<HTMLElement>(null);
    const typing = useRef<number | undefined>(undefined);

    useEffect(() => {
        const sync = () => {
            const next = comparisonStateFromLocation(window.location.pathname, window.location.search);
            setState(next);
            setQueryDraft(next.query);
        };
        sync();
        window.addEventListener("popstate", sync);
        return () => {
            window.removeEventListener("popstate", sync);
            window.clearTimeout(typing.current);
        };
    }, []);

    // The page already holds this one view; any other comes from the library file.
    const isOwnPage = isUnfilteredComparisonState(state) && state.page === initialPage;

    useEffect(() => {
        if (isOwnPage || library) return undefined;
        let cancelled = false;
        requestComparisonLibrary().then((file) => {
            if (!cancelled) setLibrary({cards: readComparisonLibrary(file, copy.pairTitle), animals: new Map(file.animals)});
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

    const update = (patch: Partial<ComparisonDirectoryState>, {scroll = false, history = "push"}: {scroll?: boolean; history?: "push" | "replace"} = {}) => {
        window.clearTimeout(typing.current);
        // (Letters still waiting for their pause go along.)
        const next = {...state, query: queryDraft, ...patch};
        if (initialPage !== 1) {
            // The server wrote this page's number into its heading, so another view is another page.
            window.location.assign(comparisonHref(basePath, next));
            return;
        }
        setState(next);
        setLoadFailed(false);
        // The router's own entry travels with the new address. With an empty one, Back from a
        // comparison changed the address and left the comparison on the screen.
        window.history[history === "push" ? "pushState" : "replaceState"](window.history.state, "", comparisonHref(basePath, next));
        if (scroll) libraryRef.current?.scrollIntoView({block: "start"});
    };

    const directory = useMemo(() => {
        if (isOwnPage) return {entries: cards, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), currentPage: initialPage};
        return library ? comparisonDirectoryPage(library.cards, state, pageSize) : null;
    }, [cards, initialPage, isOwnPage, library, pageSize, state, total]);

    // While the file is on its way the last view stays up, dimmed, so nothing jumps.
    const lastDirectory = useRef(directory);
    useEffect(() => {
        if (directory) lastDirectory.current = directory;
    }, [directory]);
    const shown = directory ?? lastDirectory.current ?? {entries: cards, total, totalPages: 1, currentPage: initialPage};
    const isWaiting = !directory && !loadFailed;

    const search = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        update({page: 1});
    };
    const type = (words: string) => {
        setQueryDraft(words);
        window.clearTimeout(typing.current);
        // On a later page a search is a new page: there it waits for the Enter key.
        if (initialPage === 1) typing.current = window.setTimeout(() => update({query: words, page: 1}, {history: "replace"}), TYPING_PAUSE_MS);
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
        // From a later page, "1" is the whole hub, not only its first comparisons.
        if (page === 1 && initialPage !== 1 && isUnfilteredComparisonState(state)) return;
        event.preventDefault();
        update({page}, {scroll: true});
    };

    /** What an address asked for and no control here shows: one kind of comparison, or one animal. */
    const asked: Array<[label: string, patch: Partial<ComparisonDirectoryState>]> = [];
    if (state.comparisonType !== "all") asked.push([typeLabels[state.comparisonType] ?? state.comparisonType, {comparisonType: "all"}]);
    if (state.animal !== "all") asked.push([library?.animals.get(state.animal) ?? state.animal.replace(/-/g, " "), {animal: "all"}]);

    return (
        <section ref={libraryRef} aria-busy={isWaiting} onPointerEnter={warmComparisonLibrary} onFocus={warmComparisonLibrary} className="scroll-mt-24">
            <h2 className={intro ? "part-title" : "sr-only"}>{title}</h2>
            {intro ? <p className="part-intro">{intro}</p> : null}

            <form
                role="search"
                action={basePath}
                method="get"
                onSubmit={search}
                toolname="search_animal_comparisons"
                tooldescription="Search the published side-by-side comparisons of two animals on AnimalDex"
                className={`flex flex-col gap-3 sm:flex-row ${intro ? "mt-5" : ""}`}
            >
                <input
                    type="search"
                    name="q"
                    value={queryDraft}
                    onChange={(event) => type(event.target.value)}
                    aria-label={copy.searchLabel}
                    placeholder={copy.searchPlaceholder}
                    toolparamdescription="One or two animals, such as wolf or lion tiger"
                    autoComplete="off"
                    enterKeyHint="search"
                    className="field min-w-0 sm:flex-1"
                />
                <select
                    name="sort"
                    value={state.sort}
                    onChange={(event) => update({sort: event.target.value as ComparisonSort, page: 1})}
                    aria-label={copy.sortLabel}
                    className="field sm:w-auto"
                >
                    {COMPARISON_SORTS.map((sort) => <option key={sort} value={sort}>{copy.sorts[sort]}</option>)}
                </select>
            </form>

            <div role="group" aria-label={copy.quickFiltersLabel} className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                {quickCategories.map((category) => (
                    <button
                        key={category.key}
                        type="button"
                        onClick={() => update({quick: category.key, page: 1})}
                        aria-pressed={state.quick === category.key}
                        className="chip chip-link shrink-0"
                    >
                        {category.label}
                    </button>
                ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <p role="status" className="text-[0.9375rem] text-ink-300">{shown.total === 1 ? copy.comparisonCountOne : copy.comparisonCount.replace("{count}", shown.total.toLocaleString(locale))}</p>
                {asked.map(([label, patch]) => (
                    <button key={label} type="button" onClick={() => update({...patch, page: 1})} aria-label={`${copy.clearFilters}: ${label}`} className="chip chip-link">
                        {label}
                        <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m3 3 10 10M13 3 3 13" /></svg>
                    </button>
                ))}
            </div>

            {loadFailed ? (
                <div role="alert" className="mt-4 flex flex-wrap items-center gap-4">
                    <p className="font-semibold text-ink-100">{copy.loadFailed}</p>
                    <button type="button" onClick={retry} className="btn btn-second btn-sm">{copy.retry}</button>
                </div>
            ) : null}

            {shown.entries.length ? (
                <ul className={`tiles tiles-photo mt-4 transition-opacity md:grid-cols-3 md:gap-x-4 md:gap-y-7 xl:grid-cols-4 [&_img]:aspect-video ${isWaiting ? "opacity-50" : ""}`}>
                    {shown.entries.map((card) => (
                        <li key={card.slug}>
                            <Link href={`/comparisons/${card.slug}`}>
                                <Image src={card.image} alt={comparisonImageAlt(card.title)} width={COMPARISON_IMAGE_WIDTH} height={COMPARISON_IMAGE_HEIGHT} sizes="(min-width: 1280px) 20rem, (min-width: 768px) 32vw, 46vw" />
                                <h3>{card.title}</h3>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="mt-6">
                    <h3 className="part-title-sm">{copy.noResultsTitle}</h3>
                    <p className="part-intro">{copy.noResultsDescription}</p>
                    <button type="button" onClick={clear} className="btn btn-second mt-4">{copy.clearFilters}</button>
                </div>
            )}

            {shown.totalPages > 1 ? (
                <nav aria-label={copy.paginationLabel} className="mt-8 flex flex-wrap items-center justify-center gap-1">
                    {shown.currentPage > 1 ? <PageChevron href={pageHref(shown.currentPage - 1)} rel="prev" label={copy.previousPage} onClick={(event) => goToPage(event, shown.currentPage - 1)} /> : null}
                    {getPageNumbers(shown.currentPage, shown.totalPages).map((page) => (
                        <a
                            key={page}
                            href={pageHref(page)}
                            onClick={(event) => goToPage(event, page)}
                            aria-current={page === shown.currentPage ? "page" : undefined}
                            className="chip chip-link min-w-[2.5rem] justify-center text-[0.9375rem] tabular-nums"
                        >
                            {page}
                        </a>
                    ))}
                    {shown.currentPage < shown.totalPages ? <PageChevron href={pageHref(shown.currentPage + 1)} rel="next" label={copy.nextPage} onClick={(event) => goToPage(event, shown.currentPage + 1)} /> : null}
                </nav>
            ) : null}
        </section>
    );
}
