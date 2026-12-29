import {Metadata} from "next";
import type {ReactNode} from "react";
import {notFound, redirect} from "next/navigation";
import {templateSafeTitle} from "@/lib/brand-title";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import PageOffer from "@/components/store/page-offer";
import {type ChallengeEntry, getChallengeComparisonTypeOptions} from "@/data/challenges";
import ComparisonBuilder from "@/app/[locale]/(composited)/comparisons/_components/comparison-builder";
import ComparisonsDirectory from "@/app/[locale]/(composited)/comparisons/_components/comparisons-directory";
import {
    comparisonAnimalNames,
    comparisonAnimals,
    getPublishedComparisons,
    POPULAR_COMPARISON_SLUGS,
    toComparisonCard
} from "@/data/comparison-library";
import {comparisonsPagination as pagination, parsePageParam} from "@/data/hub-pagination";
import {packNames} from "@/lib/compact-names";
import {comparisonPairTitle, type QuickCategory} from "@/lib/comparison-directory";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import type {ComparableAnimal} from "@/data/comparison-animals";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillCompareHub, pageCompareHubWords} from "@/lib/page-compare-hub-words";
import {getScopedTranslator} from "@/loaders/translation";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {contentThumb} from "@/data/content-thumbnails";
import {formatAnimalCount, ROUNDED_ANIMAL_COUNT} from "@/lib/animal-count";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import InlineAskBox from "@/components/ask-animaldex/inline-ask-box";
import {comparisonAskTarget} from "@/lib/tier-list-ask";
import {getInlineAskWords} from "@/loaders/inline-ask-words";


export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

type ComparisonsIndexPageProps = {
    params: {
        locale: string;
        /** Set on /comparisons/page/<n> only (comparisons/page/[page]/page.tsx re-exports this page). */
        page?: string;
    };
};

/**
 * The hub page number from the route. /comparisons has none (page 1). A
 * /comparisons/page/<n> address must be a canonical number within range, and
 * /page/1 goes to the hub.
 */
function resolveHubPage(params: ComparisonsIndexPageProps["params"]) {
    if (params.page === undefined) return 1;
    const page = parsePageParam(params.page);
    if (!page || page > pagination.pageCount(getPublishedComparisons().length)) notFound();
    if (page === 1) redirect(getLocalePath(params.locale, pagination.pagePath(1)));
    return page;
}

const HUB_STARTER_SLUGS = [
    "lion",
    "tiger",
    "grizzly-bear",
    "gorilla",
    "great-white-shark",
    "saltwater-crocodile",
    "african-elephant",
    "gray-wolf",
    "hippopotamus",
    "polar-bear",
    "king-cobra",
    "komodo-dragon",
    "cheetah",
    "jaguar",
    "leopard",
    "bald-eagle"
];

function toHubComparableAnimal(slug: string): ComparableAnimal | null {
    const entry = getSpeciesBySlug(slug);
    if (!entry) return null;
    return {
        slug: entry.slug,
        name: entry.name,
        category: entry.analysis.category,
        scientificName: entry.analysis.scientificName,
        animalDexNumber: getAnimalDexNumberFromEntry(entry),
        artworkUrl: speciesPictureSrc(entry.slug)
    };
}

const FAQ_KEYS = ["anyPair", "howItWorks", "accuracy", "missing"] as const;
const HOW_IT_WORKS_KEYS = ["pick", "generate", "read"] as const;
const QUICK_CATEGORIES: Array<{key: QuickCategory; icon: string}> = [
    {key: "popular", icon: "🐾"},
    {key: "predators", icon: "🦁"},
    {key: "reptiles", icon: "🐍"},
    {key: "mammals", icon: "🐻"},
    {key: "birds", icon: "🦅"},
    {key: "marine", icon: "🌊"},
    {key: "venomous", icon: "🦂"},
    {key: "fastest", icon: "⚡"},
    {key: "defence", icon: "🛡"},
    {key: "strength", icon: "💥"}
];

/** The share picture of the hub and of its later pages. */
const HUB_IMAGE = {
    url: contentThumb("comparisons-hub").src,
    width: contentThumb("comparisons-hub").width,
    height: contentThumb("comparisons-hub").height,
    alt: contentThumb("comparisons-hub").alt
};

export async function generateMetadata({params}: ComparisonsIndexPageProps): Promise<Metadata> {
    const locale = params.locale;
    const page = resolveHubPage(params);
    if (page > 1) {
        // Later pages: an address, a canonical and a plain "page n" title of their own, so they never compete with the hub.
        const words = hubIndexWords(locale);
        const total = getPublishedComparisons().length;
        const path = pagination.pagePath(page);
        const title = fillHubIndex(words.comparisonsPageTitle, {page});
        const description = fillHubIndex(words.comparisonsPageDescription, {
            page,
            pages: pagination.pageCount(total),
            from: (page - 1) * pagination.perPage + 1,
            to: Math.min(page * pagination.perPage, total),
            total: total.toLocaleString(locale)
        });
        return {
            title,
            description,
            alternates: {
                canonical: getLocalePath(locale, path),
                languages: localeConfig.locales.reduce((acc, localeItem) => {
                    acc[localeItem] = getLocalePath(localeItem, path);
                    return acc;
                }, {"x-default": getLocalePath(localeConfig.defaultLocale, path)} as Record<string, string>)
            },
            openGraph: {type: "website", locale: getMetadataLocale(locale), title: `${title} | AnimalDex`, description, url: getLocalePath(locale, path), images: [HUB_IMAGE]},
            twitter: {card: "summary_large_image", title: `${title} | AnimalDex`, description, images: [HUB_IMAGE.url]}
        };
    }

    const messages = await loadLocaleMessages(locale);
    // The site's own short list. It used to add every search phrase of every comparison, 32 KB nobody reads.
    const baseKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const title = messages.comparisons?.metaTitle || "Compare Any Two Animals | AnimalDex";
    const description = messages.comparisons?.metaDescription || messages.meta?.description || "";

    return {
        title: templateSafeTitle(title),
        description,
        keywords: baseKeywords,
        alternates: {
            canonical: getLocalePath(locale, "/comparisons"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/comparisons");
                return acc;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/comparisons")} as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title,
            description,
            url: getLocalePath(locale, "/comparisons"),
            images: [HUB_IMAGE]
        },
        twitter: {card: "summary_large_image", title, description, images: [HUB_IMAGE.url]}
    };
}

export default async function ComparisonsIndexPage({params}: ComparisonsIndexPageProps) {
    const locale = params.locale;
    const hubPage = resolveHubPage(params);
    const t = await getScopedTranslator(locale, "comparisons");
    const hubWords = pageCompareHubWords((await loadLocaleMessages(locale)).pageCompareHub);
    const indexWords = hubIndexWords(locale);
    // Hand-written pages plus published generated pairs from the build-time
    // snapshot; the hub stays static, no DB read. Best known first.
    const allEntries = getPublishedComparisons();
    // Visible titles say "{A} and {B}" (WEB-9).
    const pairTemplate = t("pairTitle", {animalA: "{animalA}", animalB: "{animalB}"});
    const pairTitle = (entry: ChallengeEntry) => comparisonPairTitle(pairTemplate, ...comparisonAnimalNames(entry));
    const pageEntries = pagination.slice(allEntries, hubPage);
    const rangeStart = (hubPage - 1) * pagination.perPage + 1;
    const comparisonTypeOptions = getChallengeComparisonTypeOptions();
    const starterAnimals = HUB_STARTER_SLUGS
        .map(toHubComparableAnimal)
        .filter((animal): animal is ComparableAnimal => Boolean(animal))
        .slice(0, 16);
    // Same catalog the picker searches and /animals lists.
    const comparableAnimalCount = publishedSeoSlugs.animals.length;
    const defaultAnimalA = toHubComparableAnimal("lion");
    const defaultAnimalB = toHubComparableAnimal("tiger");
    const speciesCount = new Set(allEntries.flatMap((entry) => entry.speciesSlugs)).size;
    const categoryCount = new Set(allEntries.map((entry) => entry.comparisonType)).size;
    const featuredCandidates = POPULAR_COMPARISON_SLUGS.map((slug) => allEntries.find((entry) => entry.slug === slug)).filter((entry): entry is ChallengeEntry => Boolean(entry));
    const featured = featuredCandidates[Math.floor(Math.random() * featuredCandidates.length)] || allEntries[0];
    const recentEntries = [...allEntries]
        .sort((left, right) => (right.updatedAt || right.publishedAt).localeCompare(left.updatedAt || left.publishedAt))
        .slice(0, 3);
    const mostViewed = POPULAR_COMPARISON_SLUGS.slice(0, 3).map((slug) => allEntries.find((entry) => entry.slug === slug)).filter((entry): entry is ChallengeEntry => Boolean(entry));
    const pageUrl = getAbsoluteUrl(locale, pagination.pagePath(hubPage));
    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: hubPage > 1 ? fillHubIndex(indexWords.comparisonsPageTitle, {page: hubPage}) : t("title"),
        description: t("description"),
        url: pageUrl,
        inLanguage: locale
    };
    const itemListSchema = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        numberOfItems: allEntries.length,
        // This page's pairs; the other pages list their own.
        itemListElement: pageEntries.map((entry, index) => ({
            "@type": "ListItem",
            position: rangeStart + index,
            url: getAbsoluteUrl(locale, `/comparisons/${entry.slug}`),
            name: pairTitle(entry)
        }))
    };
    const aside = (
        <aside className="hidden xl:block">
            <div className="sticky top-24 space-y-7 border-l border-white/10 pl-6">
                <div className="grid grid-cols-3 gap-2 xl:grid-cols-1">
                    <div><strong className="block font-display text-3xl text-white">{allEntries.length}</strong><span className="text-sm text-ink-300">{t("sidebarComparisons")}</span></div>
                    <div><strong className="block font-display text-3xl text-white">{speciesCount}</strong><span className="text-sm text-ink-300">{t("sidebarSpecies")}</span></div>
                    <div><strong className="block font-display text-3xl text-white">{categoryCount}</strong><span className="text-sm text-ink-300">{t("sidebarCategories")}</span></div>
                </div>
                <div>
                    <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("mostViewed")}</h2>
                    <ol className="mt-3 divide-y divide-white/10">
                        {mostViewed.map((entry, index) => <li key={entry.slug}><Link href={`/comparisons/${entry.slug}`} className="flex gap-3 py-3 text-sm font-semibold leading-5 text-ink-200 hover:text-primary-100"><span className="text-ink-500">0{index + 1}</span><span>{pairTitle(entry)}</span></Link></li>)}
                    </ol>
                </div>
                <div>
                    <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("recentlyAdded")}</h2>
                    <div className="mt-3 space-y-3">
                        {recentEntries.map((entry) => <Link key={entry.slug} href={`/comparisons/${entry.slug}`} className="block text-sm font-semibold leading-5 text-ink-200 hover:text-primary-100">{pairTitle(entry)}</Link>)}
                    </div>
                </div>
            </div>
        </aside>
    );
    const directory = (featuredEntry: ChallengeEntry | null, featuredBanner: ReactNode) => (
        <ComparisonsDirectory
            cards={pageEntries.map((entry) => toComparisonCard(entry, pairTemplate))}
            total={allEntries.length}
            page={hubPage}
            pageSize={pagination.perPage}
            basePath={getLocalePath(locale, pagination.basePath)}
            locale={locale}
            featuredSlug={featuredEntry?.slug ?? null}
            featured={featuredBanner}
            aside={aside}
            quickCategories={QUICK_CATEGORIES.map((category) => ({...category, label: t(`quickCategories.${category.key}`)}))}
            typeOptions={comparisonTypeOptions.map((option) => ({value: option, label: t(`comparisonTypes.${option}`)}))}
            animalNames={packNames(comparisonAnimals(allEntries))}
            copy={{
                quickFiltersLabel: t("quickFiltersLabel"),
                searchLabel: t("searchLabel"),
                searchPlaceholder: t("searchPlaceholder"),
                comparisonTypeLabel: t("comparisonTypeLabel"),
                allTypes: t("allTypes"),
                animalLabel: t("animalLabel"),
                allAnimals: t("allAnimals"),
                sortLabel: t("sortLabel"),
                sorts: {popular: t("sorts.popular"), newest: t("sorts.newest"), az: t("sorts.az")},
                applyFilters: t("applyFilters"),
                clearFilters: t("clearFilters"),
                libraryLabel: t("libraryLabel"),
                resultsFound: t("resultsFound", {count: "{count}"}),
                noResultsTitle: t("noResultsTitle"),
                noResultsDescription: t("noResultsDescription"),
                paginationLabel: t("paginationLabel"),
                previousPage: t("previousPage"),
                nextPage: t("nextPage"),
                openComparison: t("openComparison"),
                pairTitle: pairTemplate,
                loadFailed: indexWords.comparisonsLoadFailed,
                retry: indexWords.comparisonsRetry
            }}
        />
    );

    if (hubPage > 1) {
        // Later pages: the comparisons and the way back. The picker, the intro and
        // the FAQ stand on the hub only, so nothing here repeats it.
        return (
            <div className="mx-auto w-full max-w-[92rem] px-4 pb-20 pt-10 md:px-8 md:pb-28 md:pt-14">
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />
                <header className="max-w-[42rem]">
                    <Link href={pagination.basePath} className="text-xs font-bold uppercase tracking-[0.24em] text-primary-200 underline-offset-4 hover:underline">{t("eyebrow")}</Link>
                    <h1 className="mt-3 font-display text-4xl font-bold tracking-[-0.035em] text-white md:text-5xl">{fillHubIndex(indexWords.comparisonsPageTitle, {page: hubPage})}</h1>
                    <p className="mt-3 text-base leading-7 text-ink-200 md:text-lg">
                        {fillHubIndex(indexWords.comparisonsPageIntro, {
                            from: rangeStart,
                            to: rangeStart + pageEntries.length - 1,
                            total: allEntries.length.toLocaleString(locale)
                        })}
                    </p>
                </header>
                {directory(null, null)}
            </div>
        );
    }

    const featuredBanner = featured ? (
        <section className="theme-dark relative mt-9 overflow-hidden  border border-white/10 bg-surface-900 shadow-2xl shadow-black/25">
            <Image
                src={featured.featuredImage.src}
                alt={featured.featuredImage.alt}
                width={featured.featuredImage.width}
                height={featured.featuredImage.height}
                priority
                sizes="(min-width: 1280px) 1400px, 100vw"
                className="h-[23rem] w-full object-cover transition-transform duration-700 hover:scale-[1.015] md:h-[31rem]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-6 md:p-10 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-3xl">
                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-full bg-primary-400 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-black">{t("featuredLabel")}</span>
                    </div>
                    <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white md:text-5xl">{pairTitle(featured)}</h2>
                </div>
                <Link href={`/comparisons/${featured.slug}`} className="inline-flex w-fit items-center rounded-full bg-white px-5 py-3 text-sm font-bold text-black transition hover:-translate-y-0.5 hover:bg-primary-100">
                    {t("readChallenge")} <span className="ml-2" aria-hidden="true">→</span>
                </Link>
            </div>
        </section>
    ) : null;
    const faqEntries = FAQ_KEYS.map((key) => ({
        question: t(`faqEntries.${key}.question`, {count: comparableAnimalCount}),
        answer: t(`faqEntries.${key}.answer`, {count: comparableAnimalCount})
    }));
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqEntries.map((entry) => ({
            "@type": "Question",
            name: entry.question,
            acceptedAnswer: {"@type": "Answer", text: entry.answer}
        }))
    };
    const popularPairs = POPULAR_COMPARISON_SLUGS
        .map((slug) => allEntries.find((entry) => entry.slug === slug))
        .filter((entry): entry is ChallengeEntry => Boolean(entry))
        .slice(0, 6);
    // The inline Ask box (CC 2): the hub speaks to the animal with the edge
    // in the first of our picked pairs, by the same rule the
    // pair's own page uses. Its words are the locale's; its data loads in the browser.
    const hubPair = popularPairs[0] ?? null;
    const hubAsk = hubPair ? (() => {
        const animalA = getSpeciesBySlug(hubPair.animalASlug);
        const animalB = getSpeciesBySlug(hubPair.animalBSlug);
        if (!animalA || !animalB) return null;
        return comparisonAskTarget({
            animalA: {slug: animalA.slug, name: animalA.name},
            animalB: {slug: animalB.slug, name: animalB.name},
            scenarios: hubPair.scenarioBreakdown,
            stats: hubPair.statCategories
        });
    })() : null;
    const askWords = hubAsk ? await getInlineAskWords(locale) : null;

    return (
        <div className="mx-auto w-full max-w-[92rem] px-4 pb-20 pt-10 md:px-8 md:pb-28 md:pt-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema, faqSchema])}} />
            {hubAsk ? (
                <AskSubjectBridge
                    scope="species"
                    slug={hubAsk.target.slug}
                    name={hubAsk.target.name}
                    title={hubAsk.target.name}
                    avatarUrl={speciesPictureSrc(hubAsk.target.slug)}
                />
            ) : null}

            <section className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start lg:gap-12">
                <header className="max-w-[42rem]">
                    <p className="text-xs font-bold uppercase tracking-[0.24em] text-primary-200">{t("eyebrow")}</p>
                    <h1 className="mt-3 font-display text-4xl font-bold tracking-[-0.035em] text-white md:text-5xl">{t("title")}</h1>
                    <p className="mt-3 text-base leading-7 text-ink-200 md:text-lg">{t("description")}</p>
                    {hubAsk && askWords ? (
                        <div className="mt-6">
                            <InlineAskBox
                                slug={hubAsk.target.slug}
                                name={hubAsk.target.name}
                                question={hubAsk.question}
                                avatarUrl={speciesPictureSrc(hubAsk.target.slug)}
                                eyebrow={askWords.eyebrowHub}
                                pageKind="comparisons_hub"
                                pageSlug={hubPair?.slug ?? "comparisons"}
                                words={askWords}
                            />
                        </div>
                    ) : null}
                    <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
                        <div>
                            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-400">{t("statAnimals")}</dt>
                            <dd className="font-display text-2xl font-bold text-white">{formatAnimalCount(locale)}</dd>
                        </div>
                        <div>
                            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-400">{t("statComparisons")}</dt>
                            <dd className="font-display text-2xl font-bold text-white">{allEntries.length.toLocaleString(locale)}</dd>
                        </div>
                    </dl>
                </header>

                <div>
                    <ComparisonBuilder
                        basePath={getLocalePath(locale, "/comparisons")}
                        starterAnimals={starterAnimals}
                        defaultAnimalA={defaultAnimalA ?? starterAnimals[0] ?? null}
                        defaultAnimalB={defaultAnimalB ?? starterAnimals[1] ?? null}
                        // The same rounded count the stat above shows (WEB-29).
                        animalCount={ROUNDED_ANIMAL_COUNT}
                        copy={{
                            animalALabel: t("builder.animalA"),
                            animalBLabel: t("builder.animalB"),
                            choosePlaceholder: t("builder.choose"),
                            searchPlaceholder: t("builder.searchPlaceholder"),
                            searchingLabel: t("builder.searching"),
                            noMatchesLabel: t("builder.noMatches"),
                            swapLabel: t("builder.swap"),
                            randomLabel: t("builder.random"),
                            compareLabel: t("builder.compare"),
                            compareBusyLabel: t("builder.comparing"),
                            sameAnimalError: t("builder.sameAnimal"),
                            searchAllLabel: t("builder.searchAll", {count: "{count}"}),
                            popularLabel: t("builder.popular"),
                            resultsLabel: t("builder.results", {count: "{count}"}),
                            changeLabel: t("builder.change"),
                            doneLabel: t("builder.done"),
                        }}
                    />

                    {popularPairs.length ? (
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink-400">{t("popularPairsLabel")}</span>
                            {popularPairs.map((entry) => (
                                <Link
                                    key={entry.slug}
                                    href={`/comparisons/${entry.slug}`}
                                    className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-ink-200 transition hover:border-primary-400/50 hover:text-white"
                                >
                                    {fillCompareHub(hubWords.pairChip, {
                                        animalA: entry.animalADisplayName || entry.animalASlug.replace(/-/g, " "),
                                        animalB: entry.animalBDisplayName || entry.animalBSlug.replace(/-/g, " ")
                                    })}
                                </Link>
                            ))}
                        </div>
                    ) : null}

                    <ol className="mt-6 grid gap-3 sm:grid-cols-3">
                        {HOW_IT_WORKS_KEYS.map((key, index) => (
                            <li key={key} className="  border border-white/8 bg-white/[0.025] p-4">
                                <span className="font-display text-sm font-black text-primary-300">0{index + 1}</span>
                                <p className="mt-1.5 text-sm font-bold text-white">{t(`howItWorks.${key}.title`)}</p>
                                <p className="mt-1 text-xs leading-5 text-ink-300">{t(`howItWorks.${key}.detail`)}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            <PageOffer placement="page_comparisons" utmContent="hub" uiSource="matchup_hub_offer" language={locale} className="mt-10" />

            <div className="mt-14 flex items-end justify-between gap-4 border-t border-white/10 pt-10">
                <div>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("browseEyebrow")}</p>
                    <h2 className="mt-1 font-display text-3xl font-bold text-white md:text-4xl">{t("browseTitle")}</h2>
                    <p className="mt-2 max-w-[42rem] text-sm leading-6 text-ink-300">{t("browseDescription", {count: allEntries.length})}</p>
                </div>
            </div>

            {directory(featured ?? null, featuredBanner)}

            <section className="mt-16 grid gap-6 lg:grid-cols-[0.65fr_1.35fr]">
                <div>
                    <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("indexFaqTitle")}</h2>
                    <p className="mt-3 text-ink-200">{t("indexFaqDescription")}</p>
                </div>
                <div className="divide-y divide-white/10  border border-white/10 bg-white/[0.03] px-5 md:px-7">
                    {faqEntries.map((entry) => (
                        <details key={entry.question} className="group py-5">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-white marker:hidden">
                                {entry.question}
                                <span className="text-primary-300 transition group-open:rotate-45" aria-hidden="true">+</span>
                            </summary>
                            <p className="mt-3 max-w-3xl text-base leading-7 text-ink-200">{entry.answer}</p>
                        </details>
                    ))}
                </div>
            </section>

            <section className="mt-16  border border-white/10 bg-gradient-to-br from-white/[0.055] to-primary-400/[0.035] px-6 py-9 text-center md:px-10">
                <h2 className="font-display text-3xl font-bold text-white">{t("ctaAskBothTitle")}</h2>
                <p className="mx-auto mt-3 max-w-2xl text-base leading-7 text-ink-200">{t("ctaDescription")}</p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <Link href="/talk" className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary-400 px-6 font-bold text-canvas-950 transition-colors hover:bg-primary-300">{t("ctaButton")}</Link>
                </div>
            </section>
        </div>
    );
}
