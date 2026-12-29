/**
 * The /comparisons library: searching, filtering, sorting and paging every published comparison.
 *
 * The page's HTML carries one page of cards (/comparisons, then /comparisons/page/<n>). The other
 * thousand travel as one JSON file (/api/comparisons/library), which the browser reads the first time
 * somebody searches, filters, sorts or pages. Until Dec 2026 all of them were in the page itself,
 * 1.2 MB a robot had to read past.
 *
 * Pure functions, shared by the browser (comparisons-directory.tsx), the server
 * (src/data/comparison-library.ts) and comparison-directory.test.ts.
 */

export const COMPARISON_SORTS = ["popular", "newest", "az"] as const;
export type ComparisonSort = typeof COMPARISON_SORTS[number];

/** The quick filters in the order their buttons stand. "popular" is every comparison. */
export const QUICK_CATEGORIES = ["popular", "predators", "reptiles", "mammals", "birds", "marine", "venomous", "fastest", "defence", "strength"] as const;
export type QuickCategory = typeof QUICK_CATEGORIES[number];

/** Every comparison picture has this size. */
export const COMPARISON_IMAGE_WIDTH = 1672;
export const COMPARISON_IMAGE_HEIGHT = 941;

/** One card as the grid draws it. */
export type ComparisonCard = {
    slug: string;
    /** "Tiger and Lion", in the page's language. */
    title: string;
    comparisonType: string;
    image: string;
    statLabels: string[];
};

/** A card with what the filters read. */
export type LibraryComparison = ComparisonCard & {
    /** Lower-cased text the search box looks through. */
    search: string;
    quick: QuickCategory[];
    /** A higher number is a later date. */
    date: number;
    speciesSlugs: [string, string];
};

/**
 * One comparison in the file: its slug, its two animals and its type (positions in the file's lists),
 * its stats (positions; the first three show on the card), its quick filters (one bit each), its date
 * (higher is later), the search words not already in the slug, the names or the stats, and its picture
 * when that is not `comparisons/<slug>.webp`.
 */
export type ComparisonLibraryRow = [
    slug: string,
    animalA: number,
    animalB: number,
    type: number,
    stats: number[],
    quick: number,
    date: number,
    words: string,
    image?: string
];

/** /api/comparisons/library. One file for every language: names, not sentences. */
export type ComparisonLibraryFile = {
    imageBase: string;
    /** [slug, name] */
    animals: Array<[slug: string, name: string]>;
    types: string[];
    stats: string[];
    quick: QuickCategory[];
    /** In the hub's own order: the best known first. */
    cards: ComparisonLibraryRow[];
};

export type ComparisonDirectoryState = {
    query: string;
    comparisonType: string;
    animal: string;
    sort: ComparisonSort;
    quick: QuickCategory;
    page: number;
};

export const COMPARISON_DEFAULT_STATE: ComparisonDirectoryState = {
    query: "",
    comparisonType: "all",
    animal: "all",
    sort: "popular",
    quick: "popular",
    page: 1
};

/** "{animalA} and {animalB}" with the two names in it. */
export function comparisonPairTitle(template: string, animalA: string, animalB: string): string {
    return template.replace("{animalA}", () => animalA).replace("{animalB}", () => animalB);
}

/** The picture's own words. The page it stands on says the rest. */
export function comparisonImageAlt(title: string): string {
    return `${title} comparison image on AnimalDex`;
}

/** The file as cards, titled in the page's language ("{animalA} and {animalB}"). */
export function readComparisonLibrary(file: ComparisonLibraryFile, pairTitle: string): LibraryComparison[] {
    return file.cards.map(([slug, a, b, type, stats, quick, date, words, image]) => {
        const [slugA, nameA] = file.animals[a];
        const [slugB, nameB] = file.animals[b];
        const labels = stats.map((index) => file.stats[index]);
        // The names twice, so "lion tiger" finds the pair as well as "tiger lion".
        const names = `${nameA} ${nameB}`;
        return {
            slug,
            title: comparisonPairTitle(pairTitle, nameA, nameB),
            comparisonType: file.types[type],
            image: `${file.imageBase}${image ?? `comparisons/${slug}.webp`}`,
            statLabels: labels.slice(0, 3),
            search: [slug, names, names, words, ...labels].join(" ").toLowerCase(),
            quick: file.quick.filter((_, index) => (quick & (1 << index)) !== 0),
            date,
            speciesSlugs: [slugA, slugB]
        };
    });
}

/** Nothing searched, filtered or sorted: the views that have an address of their own. */
export function isUnfilteredComparisonState(state: ComparisonDirectoryState): boolean {
    return !state.query.trim()
        && state.comparisonType === "all"
        && state.animal === "all"
        && state.sort === "popular"
        && state.quick === "popular";
}

/** One page of the library for a state. A page past the end shows the last one. */
export function comparisonDirectoryPage(library: readonly LibraryComparison[], state: ComparisonDirectoryState, pageSize: number) {
    const query = state.query.trim().toLowerCase();
    const matches = library.filter((card) => {
        if (state.comparisonType !== "all" && card.comparisonType !== state.comparisonType) return false;
        if (state.animal !== "all" && !card.speciesSlugs.includes(state.animal)) return false;
        if (state.quick !== "popular" && !card.quick.includes(state.quick)) return false;
        return !query || card.search.includes(query);
    });
    // "popular" is the order the file already has.
    if (state.sort === "az") matches.sort((left, right) => left.title.localeCompare(right.title));
    if (state.sort === "newest") matches.sort((left, right) => right.date - left.date || left.title.localeCompare(right.title));

    const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
    const currentPage = Math.min(Math.max(1, state.page), totalPages);
    const start = (currentPage - 1) * pageSize;
    return {entries: matches.slice(start, start + pageSize) as ComparisonCard[], total: matches.length, totalPages, currentPage};
}

/** The view an address asks for: /comparisons, /comparisons/page/3, /comparisons?quick=birds&page=2, and the older ?page=3. */
export function comparisonStateFromLocation(pathname: string, search: string): ComparisonDirectoryState {
    const params = new URLSearchParams(search);
    const sort = params.get("sort") as ComparisonSort | null;
    const quick = params.get("quick") as QuickCategory | null;
    const pathPage = /\/page\/([1-9]\d*)\/?$/.exec(pathname)?.[1];
    const page = Number.parseInt(params.get("page") ?? pathPage ?? "1", 10);
    return {
        query: params.get("q") ?? "",
        comparisonType: params.get("type") || "all",
        animal: params.get("animal") || "all",
        sort: sort && COMPARISON_SORTS.includes(sort) ? sort : "popular",
        quick: quick && QUICK_CATEGORIES.includes(quick) ? quick : "popular",
        page: Number.isFinite(page) && page > 0 ? page : 1
    };
}

/** The address of a view. Plain pages have a page of their own; a search or a filter is a query on the hub. */
export function comparisonHref(basePath: string, state: ComparisonDirectoryState): string {
    if (isUnfilteredComparisonState(state)) {
        return state.page > 1 ? `${basePath}/page/${state.page}` : basePath;
    }
    const params = new URLSearchParams();
    if (state.query.trim()) params.set("q", state.query.trim());
    if (state.comparisonType !== "all") params.set("type", state.comparisonType);
    if (state.animal !== "all") params.set("animal", state.animal);
    if (state.sort !== "popular") params.set("sort", state.sort);
    if (state.quick !== "popular") params.set("quick", state.quick);
    if (state.page > 1) params.set("page", String(state.page));
    return `${basePath}?${params.toString()}`;
}
