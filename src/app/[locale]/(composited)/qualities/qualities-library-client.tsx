"use client";

import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import Link from "@/app/[locale]/_components/link";

export type PrincipleCategory = "focus" | "social" | "survival" | "movement" | "protection" | "learning" | "emotion" | "creativity";

export type PrincipleLibraryItem = {
    principle: string;
    principleSlug: string;
    description: string;
    linkedAnimalCount: number;
    categories: PrincipleCategory[];
    /** One animal that has it: its picture's address and its name. */
    picture: {src: string; alt: string};
    /** Names of the first few animals with it. */
    previewAnimals: string[];
    /** All of them: the search finds a quality by the name of any. */
    subPrinciples: string[];
};

type Labels = {
    searchLabel: string;
    searchPlaceholder: string;
    categoryLabel: string;
    all: string;
    categories: Record<PrincipleCategory, string>;
    featuredTitle: string;
    featuredDescription: string;
    allTitle: string;
    allDescription: string;
    resultsCount: string;
    linkedAnimals: string;
    noResultsTitle: string;
    noResultsDescription: string;
    clearFilters: string;
    indexTitle: string;
};

type PrinciplesLibraryClientProps = {
    /** The quality with the most animals first. */
    items: PrincipleLibraryItem[];
    labels: Labels;
};

const categories: PrincipleCategory[] = ["focus", "social", "survival", "movement", "protection", "learning", "emotion", "creativity"];

/** Shown before anybody searches; all the others are in the list of names under them. */
const FIRST_ITEMS = 18;

const withCount = (template: string, count: number) => template.replace("{count}", String(count));

/** Search, themes, and one list of qualities; under it every quality by name. */
export default function QualitiesLibraryClient({items, labels}: PrinciplesLibraryClientProps) {
    const [query, setQuery] = useKept("q");
    const [picked, setTheme] = useKept("theme", "all");
    const theme = categories.find((category) => category === picked) ?? "all";

    const searched = query.trim().toLowerCase();
    const isFiltering = searched !== "" || theme !== "all";
    const matches = items.filter((item) => (theme === "all" || item.categories.includes(theme))
        && (!searched || [item.principle, item.description, ...item.previewAnimals, ...item.subPrinciples].join(" ").toLowerCase().includes(searched)));
    const byName = [...items].sort((left, right) => left.principle.localeCompare(right.principle, "en"));

    return (
        <>
            <form
                role="search"
                toolname="search_animal_qualities"
                tooldescription="Find an animal quality, such as patience or teamwork, by its name, a lesson or an animal that shows it"
                onSubmit={(event) => event.preventDefault()}
                className="max-w-3xl"
            >
                <label htmlFor="principle-search" className="label">{labels.searchLabel}</label>
                <input
                    id="principle-search"
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={labels.searchPlaceholder}
                    toolparamdescription="A quality, a lesson or an animal"
                    className="field mt-2"
                />
            </form>
            <div role="group" aria-label={labels.categoryLabel} className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="chip chip-link" aria-pressed={theme === "all"} onClick={() => setTheme("all")}>{labels.all}</button>
                {categories.map((category) => (
                    <button key={category} type="button" className="chip chip-link" aria-pressed={theme === category} onClick={() => setTheme(category)}>{labels.categories[category]}</button>
                ))}
            </div>

            <h2 className="part-title mt-10">{isFiltering ? labels.allTitle : labels.featuredTitle}</h2>
            <p className="part-intro" aria-live="polite">{isFiltering ? withCount(labels.resultsCount, matches.length) : labels.featuredDescription}</p>
            {matches.length > 0 ? (
                <ul className="picks mt-4 [&_p+p]:mt-1 [&_p+p]:text-[0.8125rem] [&_p+p]:leading-[1.125rem]">
                    {(isFiltering ? matches : items.slice(0, FIRST_ITEMS)).map((item) => (
                        <li key={item.principleSlug}>
                            <Link href={`/qualities/${item.principleSlug}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={item.picture.src} alt={item.picture.alt} width={64} height={64} loading="lazy" decoding="async" />
                                <div>
                                    <h3>{item.principle}</h3>
                                    <p>{item.description}</p>
                                    <p><b className="font-semibold text-ink-100">{withCount(labels.linkedAnimals, item.linkedAnimalCount)}</b> {item.previewAnimals.join(", ")}</p>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="mt-4">
                    <h3 className="part-title-sm">{labels.noResultsTitle}</h3>
                    <p className="part-intro">{labels.noResultsDescription}</p>
                    <button type="button" onClick={() => { setQuery(""); setTheme("all"); }} className="btn btn-second mt-5">{labels.clearFilters}</button>
                </div>
            )}

            <details className="fold mt-6 border-t border-white/10">
                <summary><h2>{labels.allTitle}</h2></summary>
                <div className="!max-w-none">
                    <p>{labels.allDescription}</p>
                    <h3 className="label mt-4">{labels.indexTitle}</h3>
                    <ul className="mt-1 columns-2 gap-x-6 sm:columns-3 lg:columns-5 [&_a:hover]:text-white [&_a]:block [&_a]:break-words [&_a]:py-1">
                        {byName.map((item) => <li key={item.principleSlug}><Link href={`/qualities/${item.principleSlug}`}>{item.principle}</Link></li>)}
                    </ul>
                </div>
            </details>
        </>
    );
}
