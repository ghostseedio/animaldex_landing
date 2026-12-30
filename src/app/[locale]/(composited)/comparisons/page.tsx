import {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {templateSafeTitle} from "@/lib/brand-title";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import PageOffer from "@/components/store/page-offer";
import {type ChallengeEntry, getChallengeComparisonTypeOptions} from "@/data/challenges";
import ComparisonBuilder, {type Pair} from "@/app/[locale]/(composited)/comparisons/_components/comparison-builder";
import ComparisonsDirectory from "@/app/[locale]/(composited)/comparisons/_components/comparisons-directory";
import {comparisonAnimalNames, getPublishedComparisons, POPULAR_COMPARISON_SLUGS, toComparisonCard} from "@/data/comparison-library";
import {comparisonsPagination as pagination, parsePageParam} from "@/data/hub-pagination";
import {comparisonPairTitle, QUICK_CATEGORIES} from "@/lib/comparison-directory";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillCompareHub, pageCompareHubWords} from "@/lib/page-compare-hub-words";
import {getScopedTranslator} from "@/loaders/translation";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {contentThumb} from "@/data/content-thumbnails";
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

const FAQ_KEYS = ["anyPair", "howItWorks", "accuracy", "missing"] as const;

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
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/comparisons")} as Record<string, string>),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes("/comparisons") : undefined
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
    const total = allEntries.length.toLocaleString(locale);
    // Visible titles say "{A} and {B}" (WEB-9).
    const pairTemplate = t("pairTitle", {animalA: "{animalA}", animalB: "{animalB}"});
    const pairTitle = (entry: ChallengeEntry) => comparisonPairTitle(pairTemplate, ...comparisonAnimalNames(entry));
    const pageEntries = pagination.slice(allEntries, hubPage);
    const rangeStart = (hubPage - 1) * pagination.perPage + 1;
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
    const directory = (intro?: string) => (
        <ComparisonsDirectory
            cards={pageEntries.map((entry) => toComparisonCard(entry, pairTemplate))}
            total={allEntries.length}
            page={hubPage}
            pageSize={pagination.perPage}
            basePath={getLocalePath(locale, pagination.basePath)}
            locale={locale}
            title={t("browseTitle")}
            intro={intro}
            quickCategories={QUICK_CATEGORIES.map((key) => ({key, label: t(`quickCategories.${key}`)}))}
            typeLabels={Object.fromEntries(getChallengeComparisonTypeOptions().map((option) => [option, t(`comparisonTypes.${option}`)]))}
            copy={{
                quickFiltersLabel: t("quickFiltersLabel"),
                searchLabel: t("searchLabel"),
                searchPlaceholder: t("searchPlaceholder"),
                sortLabel: t("sortLabel"),
                sorts: {popular: t("sorts.popular"), newest: t("sorts.newest"), az: t("sorts.az")},
                clearFilters: t("clearFilters"),
                comparisonCount: t("comparisonCount", {count: "{count}"}),
                comparisonCountOne: t("comparisonCountOne"),
                noResultsTitle: t("noResultsTitle"),
                noResultsDescription: t("noResultsDescription"),
                paginationLabel: t("paginationLabel"),
                previousPage: t("previousPage"),
                nextPage: t("nextPage"),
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
            <div className="page">
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />
                <header className="page-head mb-8">
                    <nav><Link href={pagination.basePath} className="link">{t("eyebrow")}</Link></nav>
                    <h1>{fillHubIndex(indexWords.comparisonsPageTitle, {page: hubPage})}</h1>
                    <p>{fillHubIndex(indexWords.comparisonsPageIntro, {from: rangeStart, to: rangeStart + pageEntries.length - 1, total})}</p>
                </header>
                {directory()}
            </div>
        );
    }

    const faqEntries = FAQ_KEYS.map((key) => ({
        question: t(`faqEntries.${key}.question`),
        answer: t(`faqEntries.${key}.answer`, {count: total})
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
    const recentEntries = [...allEntries]
        .sort((left, right) => (right.updatedAt || right.publishedAt).localeCompare(left.updatedAt || left.publishedAt))
        .slice(0, 4);
    // The picker opens on the best-known pair, and the Ask box speaks to the animal with the edge in
    // it, by the same rule the pair's own page uses (CC 2). Its words are the locale's; its data loads in the browser.
    const hubPair = popularPairs[0] ?? allEntries[0];
    const [nameA, nameB] = comparisonAnimalNames(hubPair);
    const opening: Pair = {
        slug: hubPair.slug,
        animals: [
            {slug: hubPair.animalASlug, name: nameA, picture: speciesPictureSrc(hubPair.animalASlug)},
            {slug: hubPair.animalBSlug, name: nameB, picture: speciesPictureSrc(hubPair.animalBSlug)}
        ]
    };
    const hubAsk = (() => {
        const animalA = getSpeciesBySlug(hubPair.animalASlug);
        const animalB = getSpeciesBySlug(hubPair.animalBSlug);
        if (!animalA || !animalB) return null;
        return comparisonAskTarget({
            animalA: {slug: animalA.slug, name: animalA.name},
            animalB: {slug: animalB.slug, name: animalB.name},
            scenarios: hubPair.scenarioBreakdown,
            stats: hubPair.statCategories
        });
    })();
    const askWords = hubAsk ? await getInlineAskWords(locale) : null;

    return (
        <div className="page flex flex-col gap-14 md:gap-20">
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

            <div>
                <header className="page-head">
                    <h1>{t("title")}</h1>
                    <p>{t("description")}</p>
                </header>

                <div className="mt-6 grid grid-cols-1 items-start gap-10 md:mt-8 lg:grid-cols-2 lg:gap-14">
                    <div className="min-w-0">
                        <ComparisonBuilder
                            opening={opening}
                            copy={{
                                animalA: t("builder.animalA"),
                                animalB: t("builder.animalB"),
                                change: t("builder.change"),
                                close: t("builder.close"),
                                searchPlaceholder: t("builder.searchPlaceholder"),
                                loading: t("builder.loading"),
                                loadFailed: indexWords.comparisonsLoadFailed,
                                noMatches: t("builder.noMatches"),
                                more: t("builder.more", {count: "{count}"}),
                                random: t("builder.random"),
                                compare: t("builder.compare")
                            }}
                        />
                        <nav aria-label={t("popularPairsLabel")} className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
                            {popularPairs.map((entry) => (
                                <Link key={entry.slug} href={`/comparisons/${entry.slug}`} className="chip chip-link shrink-0">
                                    {fillCompareHub(hubWords.pairChip, {animalA: comparisonAnimalNames(entry)[0], animalB: comparisonAnimalNames(entry)[1]})}
                                </Link>
                            ))}
                        </nav>
                    </div>

                    {hubAsk && askWords ? (
                        <InlineAskBox
                            slug={hubAsk.target.slug}
                            name={hubAsk.target.name}
                            question={hubAsk.question}
                            avatarUrl={speciesPictureSrc(hubAsk.target.slug)}
                            pageKind="comparisons_hub"
                            pageSlug={hubPair.slug}
                            words={askWords}
                        />
                    ) : null}
                </div>
            </div>

            {directory(t("browseDescription", {count: total}))}

            <PageOffer placement="page_comparisons" utmContent="hub" uiSource="matchup_hub_offer" language={locale} />

            <div className="grid grid-cols-1 gap-14 lg:grid-cols-2">
                <FaqList title={t("indexFaqTitle")} items={faqEntries} />
                <NextLinks title={t("recentlyAdded")} links={recentEntries.map((entry) => ({href: `/comparisons/${entry.slug}`, label: pairTitle(entry)}))} />
            </div>
        </div>
    );
}
