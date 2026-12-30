import {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import Link from "@/app/[locale]/_components/link";
import UniversalSearchField from "@/app/[locale]/(composited)/animals/_components/universal-search-field";
import UniversalSearchResults from "@/app/[locale]/(composited)/animals/_components/universal-search-results";
import {
    getStarterComparableAnimals,
    searchComparableAnimals
} from "@/data/comparison-animals";
import {fetchMostTalkedTo, normalizeSearchQuery} from "@/data/universal-search";
import {packNames} from "@/lib/compact-names";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getLocalePath} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";

type Props = {
    params: {locale: string};
    searchParams?: {q?: string | string[]};
};

function getQuery(searchParams?: Props["searchParams"]) {
    const raw = Array.isArray(searchParams?.q) ? searchParams?.q[0] : searchParams?.q;
    return normalizeSearchQuery(raw ?? "");
}

export async function generateMetadata({params, searchParams}: Props): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "animalSearch");
    const query = getQuery(searchParams);

    // Internal search results: useful to readers, not something to index.
    return {
        title: templateSafeTitle(query ? t("metaTitleQuery", {query}) : t("metaTitle")),
        description: t("metaDescription"),
        robots: {index: false, follow: true}
    };
}

export default async function AnimalSearchPage({params, searchParams}: Props) {
    const {locale} = params;
    const t = await getScopedTranslator(locale, "animalSearch");
    const query = getQuery(searchParams);

    const [suggestionCatalog, previewMatches, mostTalkedTo] = await Promise.all([
        getStarterComparableAnimals(40).catch(() => []),
        query ? searchComparableAnimals(query, 6).catch(() => []) : Promise.resolve([]),
        fetchMostTalkedTo(6).catch(() => [])
    ]);

    return (
        <div className="page flex flex-col gap-5">
            <header className="page-head">
                <nav aria-label="Breadcrumb"><Link href="/animals" className="link">{t("backToDirectory")}</Link></nav>
                <h1>{query ? t("titleQuery", {query}) : t("title")}</h1>
            </header>

            <div className="max-w-[48rem]">
                <UniversalSearchField
                    basePath={getLocalePath(locale, "/animals")}
                    locale={locale}
                    initialQuery={query}
                    catalogNames={packNames(suggestionCatalog.map((animal) => [animal.slug, animal.name] as const))}
                    mostTalkedTo={mostTalkedTo}
                    copy={{
                        placeholder: t("placeholder"),
                        searchLabel: t("searchLabel"),
                        voiceLabel: t("voiceLabel"),
                        voiceListening: t("voiceListening"),
                        recentTitle: t("recentTitle"),
                        clearAll: t("clearAll"),
                        seeMore: t("seeMore"),
                        mostTalkedToTitle: t("mostTalkedToTitle"),
                        peopleBadge: t("peopleBadge"),
                        suggestionsTitle: t("suggestionsTitle"),
                        submit: t("submit"),
                        filterDirectory: t("filterDirectory")
                    }}
                />
            </div>

            <div className="mt-5">
                {query ? (
                    <UniversalSearchResults
                        query={query}
                        locale={locale}
                        previewSpecies={previewMatches.map((animal) => ({
                            slug: animal.slug,
                            pageSlug: originalAnimalSlug(animal.slug),
                            name: animal.name,
                            scientificName: animal.scientificName,
                            category: animal.category
                        }))}
                        copy={{
                            loading: t("loading"),
                            loadingHint: t("loadingHint"),
                            errorTitle: t("errorTitle"),
                            errorBody: t("errorBody"),
                            rateLimited: t("rateLimited"),
                            emptyTitle: t("emptyTitle"),
                            emptyBody: t("emptyBody"),
                            retry: t("retry"),
                            previewTitle: t("previewTitle"),
                            speciesTitle: t("speciesTitle"),
                            comparisonsTitle: t("comparisonsTitle"),
                            locationsTitle: t("locationsTitle"),
                            learnTitle: t("learnTitle"),
                            factsTitle: t("factsTitle"),
                            helpTitle: t("helpTitle"),
                            viewOnMaps: t("viewOnMaps"),
                            poweredNote: t("poweredNote")
                        }}
                    />
                ) : (
                    <p className="text-ink-300">{t("emptyQueryPrompt")}</p>
                )}
            </div>
        </div>
    );
}
