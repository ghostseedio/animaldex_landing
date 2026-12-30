import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {Suspense} from "react";
import Link from "@/app/[locale]/_components/link";
import {getSpeciesDirectoryPage, speciesEntries} from "@/data/species";
import {countIndexedSpecies, speciesSummary} from "@/data/species-index";
import {ANIMAL_GROUP_LABELS} from "@/data/place-animals";
import {getLegendaryEarthBeast} from "@/data/legendary-earth-beasts";
import {loadLocaleMessages} from "@/loaders/locale";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {DIRECTORY_NATIVE_RANGE_REGION_KEYS, getNativeRangeRegionLabel} from "@/data/native-range";
import {localeConfig} from "@/i18n";
import SpeciesDirectory from "./species-directory";
import UniversalSearchField from "@/app/[locale]/(composited)/animals/_components/universal-search-field";
import {getScopedTranslator} from "@/loaders/translation";
import {fetchMostTalkedTo} from "@/data/universal-search";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {getSpeciesArtworkDirectUrls, speciesPictureSrc} from "@/data/species-artwork-index";
import {DIRECTORY_ARTWORK_THUMBNAIL_SIZE, getFirstSpeciesDirectoryList, toFirstSpeciesDirectoryList} from "@/data/species-directory-list";
import {withOgCard} from "@/lib/og/og-image";
import {packNames} from "@/lib/compact-names";
import {animalsWithPages} from "@/lib/published-animal-page";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";

/* eslint-disable @next/next/no-img-element -- ready-made drawings from the site's own address */
const featuredAnimals = [
    {slug: "barn-owl", name: "Owl", lesson: "Precision and deep listening"},
    {slug: "wolf", name: "Wolf", lesson: "Cooperation and social intelligence"},
    {slug: "elephant", name: "Elephant", lesson: "Memory and family wisdom"},
    {slug: "great-white-shark", name: "Shark", lesson: "Momentum and sensory power"}
];

/** Written by hand: a few searches to try, not what people search most. */
const hubSearchesToTry = ["tiger", "lion", "wolf", "owl", "bird", "shark", "reptile", "endangered"];

const catalogQuickLinks = [
    {label: "Birds", href: "/animals?q=bird"},
    {label: "Pets", href: "/animals?q=domestic"},
    {label: "Fastest animals", href: "/animals?sort=speed"},
    {label: "Rarest animals", href: "/animals?sort=rarity"},
    {label: "Slowest animals", href: "/animals?sort=speed&order=asc"},
    {label: "Biggest animals", href: "/animals?sort=size"},
    {label: "Endangered animals", href: "/animals?q=endangered"},
    {label: "Reptiles", href: "/animals?q=reptile"}
];

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

type AnimalsIndexPageProps = {
    params: {locale: string};
};

export async function generateMetadata({params}: AnimalsIndexPageProps): Promise<Metadata> {
    const locale = params.locale;
    const messages = await loadLocaleMessages(locale);
    // The site's own short list. It used to add every search phrase of every species, 470 KB nobody reads.
    const metaKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const title = messages.animals?.metaTitle || "Animal Species Guides";
    const description = messages.animals?.metaDescription || messages.meta?.description || "";

    return withOgCard({
        title: templateSafeTitle(title),
        description,
        keywords: metaKeywords,
        alternates: {
            canonical: getLocalePath(locale, "/animals"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/animals");
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, "/animals")
            } as Record<string, string>),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes("/animals") : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(title),
            description,
            url: getLocalePath(locale, "/animals")
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(title),
            description
        }
    }, "Animal species guides on AnimalDex", "page", "animals");
}

/** The first page of the site's own species, with the final address of each drawing where it can be found out. */
async function localList() {
    const directoryPage = getSpeciesDirectoryPage({sort: "number", page: 1, entries: speciesEntries});
    const artworkUrls = await getSpeciesArtworkDirectUrls(directoryPage.entries.map((entry) => entry.slug), DIRECTORY_ARTWORK_THUMBNAIL_SIZE)
        .catch(() => new Map<string, string>());
    return toFirstSpeciesDirectoryList({directoryPage, imageState: new Map(), artworkUrls, pageSlugs: animalsWithPages(directoryPage.entries).pageSlugs});
}

export default async function AnimalsIndexPage({params}: AnimalsIndexPageProps) {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "animals");
    const pageUrl = getAbsoluteUrl(locale, "/animals");
    const ts = await getScopedTranslator(locale, "animalSearch");
    const [mostTalkedTo, storedList] = await Promise.all([
        // Beside the hub's trending searches, as in the apps' search (AnimalDex 47548e8f).
        fetchMostTalkedTo(6).catch(() => []),
        // Read when the page is stored, never per visitor.
        getFirstSpeciesDirectoryList()
    ]);
    // Without the database the site's own species stand in.
    const list = storedList ?? await localList();
    // The whole catalog in the page's own words, for whoever reads it without the directory's script.
    const indexWords = hubIndexWords(locale);
    const indexedCount = countIndexedSpecies().toLocaleString(locale);

    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: pageUrl,
        inLanguage: locale,
        hasPart: list.entries.map((entry) => ({
            "@type": "Article",
            headline: list.headlines[entry.slug],
            about: entry.name,
            url: getAbsoluteUrl(locale, `/animals/${entry.pageSlug ?? entry.slug}`)
        }))
    };

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <div className="flex flex-col gap-5">
                <header className="page-head">
                    <h1>{t("title")}</h1>
                    <p>{t("description")}</p>
                </header>

                <div className="max-w-[48rem]">
                    <UniversalSearchField
                        basePath={getLocalePath(locale, "/animals")}
                        locale={locale}
                        directoryFilterPath={getLocalePath(locale, "/animals")}
                        catalogNames={packNames(speciesEntries
                            .filter((entry) => !getLegendaryEarthBeast(entry.slug))
                            .slice(0, 400)
                            .map((entry) => [entry.slug, entry.name] as const))}
                        trySearching={hubSearchesToTry}
                        mostTalkedTo={mostTalkedTo}
                        copy={{
                            placeholder: ts("placeholder"),
                            searchLabel: ts("searchLabel"),
                            voiceLabel: ts("voiceLabel"),
                            voiceListening: ts("voiceListening"),
                            recentTitle: ts("recentTitle"),
                            clearAll: ts("clearAll"),
                            seeMore: ts("seeMore"),
                            trySearchingTitle: ts("trySearchingTitle"),
                            mostTalkedToTitle: ts("mostTalkedToTitle"),
                            peopleBadge: ts("peopleBadge"),
                            suggestionsTitle: ts("suggestionsTitle"),
                            submit: ts("submit"),
                            filterDirectory: ts("filterDirectory")
                        }}
                    />
                </div>
                {/* One line that slides under the finger on a phone. */}
                <ul className="-mx-4 -mt-2 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                    {catalogQuickLinks.map((item) => (
                        <li key={item.label} className="shrink-0">
                            <Link href={`${item.href}#all-animals`} className="chip chip-link">{item.label}</Link>
                        </li>
                    ))}
                </ul>

                <section id="all-animals" className="scroll-mt-20">
                    <h2 className="sr-only">{t("allGuidesTitle")}</h2>
                    {/* SpeciesDirectory reads useSearchParams; without this boundary Next
                        opts the whole route out of server rendering and ships an empty grid. */}
                    <Suspense fallback={<div className="min-h-screen" />}>
                        <SpeciesDirectory
                            holdsFirstList={storedList !== null}
                            speciesEntries={list.entries}
                            totalPages={list.totalPages}
                            total={list.total}
                            regions={DIRECTORY_NATIVE_RANGE_REGION_KEYS.map((region) => [region, getNativeRangeRegionLabel(region)])}
                            copy={{
                                readSpecies: t("readSpecies"),
                                filtersButton: t("filtersButton"),
                                locationLabel: t("locationLabel"),
                                allRegions: t("allRegions"),
                                statusLabel: t("statusLabel"),
                                alphabetLabel: t("alphabetLabel"),
                                sortLabel: t("sortLabel"),
                                sortAscendingLabel: t("sortAscendingLabel"),
                                sortDescendingLabel: t("sortDescendingLabel"),
                                filterAll: t("filterAll"),
                                resultsSummary: t("resultsSummary", {count: "{count}", total: "{total}"}),
                                perPageLabel: t("perPageLabel"),
                                paginationLabel: t("paginationLabel"),
                                paginationPrevious: t("paginationPrevious"),
                                paginationNext: t("paginationNext"),
                                paginationPage: t("paginationPage", {page: "{page}", total: "{total}"}),
                                noResultsTitle: t("noResultsTitle"),
                                noResultsDescription: t("noResultsDescription"),
                                clearFilters: t("clearFilters"),
                                sortTitles: {
                                    number: t("sortNumberTitle"),
                                    rarity: t("sortRarityTitle"),
                                    dominance: t("sortDominanceTitle"),
                                    speed: t("sortSpeedTitle"),
                                    size: t("sortSizeTitle"),
                                    intelligence: t("sortIntelligenceTitle"),
                                    name: t("sortNameTitle")
                                },
                                rarityStatuses: {
                                    "very-rare": t("rarityStatuses.veryRare"),
                                    "rare": t("rarityStatuses.rare"),
                                    "uncommon": t("rarityStatuses.uncommon"),
                                    "relatively-common": t("rarityStatuses.relativelyCommon")
                                }
                            }}
                        />
                    </Suspense>
                </section>
            </div>

            <section>
                <h2 className="part-title">{t("featuredTitle")}</h2>
                <p className="part-intro">{t("featuredDescription")}</p>
                <ul className="tiles mt-6 lg:grid-cols-4">
                    {featuredAnimals.map((animal) => (
                        <li key={animal.slug}>
                            <Link href={`/animals/${animal.slug}`}>
                                <img src={speciesPictureSrc(animal.slug)} alt={`${animal.name}: ${animal.lesson}`} loading="lazy" decoding="async" />
                                <h3>{animal.name}</h3>
                                <p>{animal.lesson}</p>
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>

            <section>
                <h2 className="part-title">{indexWords.speciesSummaryTitle}</h2>
                <p className="part-intro">{fillHubIndex(indexWords.speciesSummaryIntro, {count: indexedCount})}</p>
                <div className="mt-6 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-4">
                    {speciesSummary().map((group) => (
                        <div key={group.id} className="border-t border-white/10 py-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                                <h3 className="part-title-sm">
                                    {/* An ordinary link: the browser then goes to the group by itself. */}
                                    <a href={`/animals/a-z#${group.id}`} className="hover:text-primary-200">{ANIMAL_GROUP_LABELS[group.id][locale === "id" ? "id" : "en"]}</a>
                                </h3>
                                <p className="label-sm shrink-0">{fillHubIndex(indexWords.speciesSummaryCount, {count: group.count.toLocaleString(locale)})}</p>
                            </div>
                            <ul className="mt-1 flex flex-wrap gap-x-4 text-ink-200 [&_a:hover]:text-primary-200 [&_a]:inline-block [&_a]:py-1.5">
                                {group.examples.map(([slug, name]) => <li key={slug}><Link href={`/animals/${slug}`}>{name}</Link></li>)}
                            </ul>
                        </div>
                    ))}
                </div>
                <Link href="/animals/a-z" className="btn btn-second mt-6">{fillHubIndex(indexWords.speciesSummaryAll, {count: indexedCount})}</Link>
            </section>

            {/* The Pokémon counterparts page keeps its URL and sitemap entry, out of the hub (DECISIONS §8). */}
            <NextLinks
                title={t("exploreMoreTitle")}
                links={[
                    {href: "/comparisons", label: t("exploreSideBySide")},
                    {href: "/animal-hybrids", label: t("exploreHybrids")},
                    {href: "/tier-list", label: t("exploreTierLists")}
                ]}
            />

            <section>
                <h2 className="part-title">{t("ctaTitle")}</h2>
                <p className="part-intro">{t("ctaDescription")}</p>
                <StoreLinks className="!mt-5 !justify-start" />
            </section>
        </div>
    );
}
