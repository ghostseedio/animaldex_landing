"use client";

import {type ReactNode, useMemo} from "react";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import TierListCard, {TierListCardData} from "@/app/[locale]/(composited)/rankings/_components/tier-list-card";

type TierListFiltersProps = {
    items: TierListCardData[];
    allLabel: string;
    searchLabel: string;
    searchPlaceholder: string;
    resultSingularLabel: string;
    resultPluralLabel: string;
    /** The section's title and sentence. Without them the number of lists is its title. */
    title?: string;
    intro?: string;
    /** The picker's name; without one, the sentence above it. */
    categoryLabel?: string;
    /**
     * The lists on this hub page, in order. Unfiltered, only these show (they
     * are what the server rendered for this URL); a search or category covers
     * every list. Omitted: every list shows.
     */
    pageSlugs?: string[];
    /** The page links, shown under the unfiltered grid only. */
    pagination?: ReactNode;
    /** Scroll target for the page links. */
    id?: string;
};

const INTRO_ID = "tier-list-filter-intro";

export default function TierListFilters({
    items,
    allLabel,
    searchLabel,
    searchPlaceholder,
    resultSingularLabel,
    resultPluralLabel,
    title,
    intro,
    categoryLabel,
    pageSlugs,
    pagination,
    id
}: TierListFiltersProps) {
    const [query, setQuery] = useKept("q");
    const [pickedCategory, setCategory] = useKept("category", "all");
    const categories = useMemo(
        () => Array.from(new Map(items.map((item) => [item.category, item.categoryLabel]))).sort((left, right) => left[1].localeCompare(right[1])),
        [items]
    );
    const category = categories.some(([value]) => value === pickedCategory) ? pickedCategory : "all";
    const normalizedQuery = query.trim().toLowerCase();
    const filteredItems = items.filter((item) => {
        const matchesCategory = category === "all" || item.category === category;
        const matchesQuery = normalizedQuery.length === 0 || [
            item.title,
            item.description,
            item.categoryLabel,
            item.methodologyLabel
        ].join(" ").toLowerCase().includes(normalizedQuery);

        return matchesCategory && matchesQuery;
    });
    const isFiltering = category !== "all" || normalizedQuery.length > 0;
    const shownItems = useMemo(() => {
        if (isFiltering || !pageSlugs) return filteredItems;
        const bySlug = new Map(items.map((item) => [item.slug, item]));
        return pageSlugs.map((slug) => bySlug.get(slug)).filter((item): item is TierListCardData => Boolean(item));
    }, [filteredItems, isFiltering, items, pageSlugs]);
    const found = `${filteredItems.length} ${filteredItems.length === 1 ? resultSingularLabel : resultPluralLabel}`;

    return (
        <section id={id} className="flex scroll-mt-24 flex-col gap-5" aria-label={searchLabel}>
            {title ? (
                <div>
                    <h2 className="part-title">{title}</h2>
                    {intro ? <p id={INTRO_ID} className="part-intro">{intro}</p> : null}
                </div>
            ) : null}
            <form
                role="search"
                toolname="filter_tier_lists"
                tooldescription="Find an AnimalDex animal tier list by its name or by the trait it ranks"
                onSubmit={(event) => event.preventDefault()}
                className="flex max-w-3xl flex-wrap gap-2"
            >
                <input
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={searchLabel}
                    placeholder={searchPlaceholder}
                    toolparamdescription="A trait or a word of the list's name, such as speed or hunters"
                    className="field min-w-0 flex-[2_1_12rem]"
                />
                <select
                    name="category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    aria-label={categoryLabel}
                    aria-labelledby={categoryLabel ? undefined : INTRO_ID}
                    className="field min-w-0 flex-[1_1_8.5rem]"
                >
                    <option value="all">{allLabel}</option>
                    {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
            </form>
            {title ? <p className="label" aria-live="polite">{found}</p> : <h2 className="part-title-sm" aria-live="polite">{found}</h2>}
            <ul className="tiles tiles-photo md:grid-cols-3 lg:grid-cols-4 lg:gap-y-8 [&_p]:line-clamp-2">
                {shownItems.map((item) => <TierListCard key={item.slug} item={item} />)}
            </ul>
            {isFiltering ? null : pagination}
        </section>
    );
}
