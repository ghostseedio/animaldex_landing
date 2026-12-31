import {Metadata} from "next";
import TierListFilters from "@/app/[locale]/(composited)/rankings/_components/tier-list-filters";
import {
    FEATURED_TIER_LIST_SLUGS,
    getRankingHeadline,
    rankingPages,
    RANKING_CANONICAL_BASE_PATH,
    sortRankingPagesForHub
} from "@/data/rankings";
import {arkRankingImage, ARK_RANKING_SLUGS} from "@/data/ark-ranking-pages";
import {fastestBreeders} from "@/data/fastest-breeders";
import {sourcedLanguage} from "@/data/sourced-rankings";
import type {ArkRankingsWords} from "@/lib/ark-rankings-words";
import {arkListsTold} from "@/lib/ark-week/lists";
import {arkWeekIsOn, loadArkWeek} from "@/lib/ark-week/on";
import {getArkWords} from "@/loaders/ark-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {getScopedTranslator} from "@/loaders/translation";
import {localeConfig} from "@/i18n";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {contentThumb} from "@/data/content-thumbnails";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getTierListHubLanguageAlternates} from "@/data/tier-list-hub-translations";
import {
    buildTierListHubFaqSchema,
    getTierListHubAnswers,
    getTierListHubLeaders,
    TierListHubAnswer,
    TierListHubFaqItem,
    TierListHubFolds,
    TierListHubLanguageLinks,
    TierListHubQuickAnswers
} from "@/app/[locale]/(composited)/rankings/_components/tier-list-hub-sections";
import {ScopedTranslator} from "@/loaders/translation";
import PageOffer from "@/components/store/page-offer";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import RankingBreadcrumbs from "@/app/[locale]/(composited)/rankings/_components/ranking-breadcrumbs";
import {StatLessonsSection} from "@/app/[locale]/(composited)/rankings/_components/stat-lessons-section";
import {parsePageParam, tierListPagination as pagination} from "@/data/hub-pagination";
import {notFound, redirect} from "next/navigation";

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

/** The animal tier lists and the two Ark rankings (`data/ark-ranking-pages.ts`), which sit among them on the hub. */
const tierListHubPageCount = pagination.pageCount(rankingPages.length + ARK_RANKING_SLUGS.length);

type HubParams = {
    locale: string;
    /** Set on /tier-list/page/<n> only (tier-list/page/[page]/page.tsx re-exports this page). */
    page?: string;
};

/**
 * The hub page number from the route. /tier-list has none (page 1). A
 * /tier-list/page/<n> URL must be a canonical number within range, and /page/1
 * goes to the hub (next.config.js 308s it first; this is the fallback).
 */
function resolveHubPage(params: HubParams) {
    if (params.page === undefined) return 1;
    const page = parsePageParam(params.page);
    if (!page || page > tierListHubPageCount) notFound();
    if (page === 1) redirect(getLocalePath(params.locale, pagination.pagePath(1)));
    return page;
}

/**
 * Page 1 is the hub, with its Search-Console title and hreflang set. Later
 * pages are their own self-canonical URLs (/tier-list/page/<n>) with a plain
 * "page n" title, so they never compete with the hub for its queries.
 */
export async function generateMetadata({params}: {params: HubParams}): Promise<Metadata> {
    const locale = params.locale;
    const page = resolveHubPage(params);
    if (page > 1) {
        const t = await getScopedTranslator(locale, "rankings");
        const path = getLocalePath(locale, pagination.pagePath(page));
        const title = t("pageTitle", {page});
        const description = t("pageDescription", {page, pages: tierListHubPageCount});
        return {
            title,
            description,
            alternates: {canonical: path},
            openGraph: {type: "website", locale: getMetadataLocale(locale), title: `${title} | AnimalDex`, description, url: path}
        };
    }

    const messages = await loadLocaleMessages(locale);
    const t = await getScopedTranslator(locale, "rankings");
    const baseKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const title = messages.rankings?.metaTitle || "Animal Tier List: Fastest, Strongest & Smartest Animals";
    // The description names the current #1s, read from the same data as the lists.
    const description = messages.rankings?.metaDescription
        ? t("metaDescription", {...getTierListHubLeaders(getTierListHubAnswers())})
        : messages.meta?.description || "";

    return {
        title,
        description,
        // Not every list's own search phrases: that was 6 KB, twice in the page, and each list's page has its own.
        keywords: baseKeywords,
        alternates: {
            canonical: getLocalePath(locale, RANKING_CANONICAL_BASE_PATH),
            // en + id are next-intl locales; pt/es/fr are translated hub pages
            // (src/data/tier-list-hub-translations.ts), not site locales.
            languages: getTierListHubLanguageAlternates(),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(RANKING_CANONICAL_BASE_PATH) : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, RANKING_CANONICAL_BASE_PATH),
            images: [
                {
                    url: contentThumb("rankings-hub").src,
                    width: contentThumb("rankings-hub").width,
                    height: contentThumb("rankings-hub").height,
                    alt: contentThumb("rankings-hub").alt
                }
            ]
        },
        twitter: {
            card: "summary_large_image",
            title: `${title} | AnimalDex`,
            description,
            images: [contentThumb("rankings-hub").src]
        }
    };
}

function buildQuickAnswerItems(t: ScopedTranslator, answers: TierListHubAnswer[]) {
    return answers.map((answer) => ({
        slug: answer.slug,
        href: answer.href,
        label: t(`quickAnswers.${answer.slug}.label`),
        leader: answer.names[0],
        picture: speciesPictureSrc(answer.leaderSlug),
        followedBy: t("quickAnswerFollowedBy", {second: answer.names[1], third: answer.names[2]})
    }));
}

function buildFaqItems(t: ScopedTranslator, answers: TierListHubAnswer[]): TierListHubFaqItem[] {
    return [
        {
            question: t("hubFaqWhatIsQuestion"),
            answer: `${t("introParagraphOne")} ${t("introParagraphTwo")}`
        },
        {
            question: t("statLessons.faqQuestion"),
            answer: t("statLessons.faqAnswer")
        },
        ...answers.map((answer) => {
            const noteKey = `quickAnswers.${answer.slug}.note`;
            const note = t(noteKey);
            // English uses the #1 entry's own reason; other locales carry a
            // translated note so the answer does not switch language mid-way.
            const context = note === noteKey ? answer.leaderReason : note;

            return {
                question: t(`quickAnswers.${answer.slug}.question`),
                answer: `${t("hubFaqAnswer", {
                    first: answer.names[0],
                    second: answer.names[1],
                    third: answer.names[2],
                    list: t(`quickAnswers.${answer.slug}.list`)
                })} ${context}`
            };
        })
    ];
}

function formatMethodologyLabel(categoryLabel: string, statRankingKey?: string) {
    if (statRankingKey) {
        return `${statRankingKey.replace(/_/g, " ")} stat`;
    }

    return `${categoryLabel} signals`;
}

export default async function RankingsIndexPage({params}: {params: HubParams}) {
    const locale = params.locale;
    const page = resolveHubPage(params);
    const [t, tAnimals, {words: arkWords}, messages] = await Promise.all([
        getScopedTranslator(locale, "rankings"),
        getScopedTranslator(locale, "animals"),
        getArkWords(locale),
        loadLocaleMessages(locale)
    ]);
    const arkRankings = await arkListsTold(arkWords.rankings as ArkRankingsWords, locale);

    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: page > 1 ? t("pageTitle", {page}) : t("title"),
        description: page > 1 ? t("pageDescription", {page, pages: tierListHubPageCount}) : t("description"),
        url: getAbsoluteUrl(locale, pagination.pagePath(page)),
        inLanguage: locale
    };
    const arkTitles = {"ark-survival": arkRankings.survival.title, "ark-fastest-breeders": arkRankings.breeders.title};
    const arkDescriptions = {"ark-survival": arkRankings.survival.description, "ark-fastest-breeders": arkRankings.breeders.description};
    // The Ark rankings follow the featured lists, so they stay on page 1.
    const hubOrder: Array<{slug: string; name: string}> = sortRankingPagesForHub(rankingPages).map((ranking) => ({slug: ranking.slug, name: getRankingHeadline(ranking)}));
    hubOrder.splice(FEATURED_TIER_LIST_SLUGS.length, 0, ...ARK_RANKING_SLUGS.map((slug) => ({slug, name: arkTitles[slug]})));
    // The hub names every list; a later page the ones it shows, each at its place among all of them.
    const placesBefore = (page - 1) * pagination.perPage;
    const itemListSchema = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: (page > 1 ? pagination.slice(hubOrder, page) : hubOrder).map((entry, index) => ({
            "@type": "ListItem",
            position: placesBefore + index + 1,
            url: getAbsoluteUrl(locale, `${RANKING_CANONICAL_BASE_PATH}/${entry.slug}`),
            name: entry.name
        }))
    };
    await loadArkWeek();
    const arkCards = ARK_RANKING_SLUGS.map((slug) => {
        // Since the weekly Ark the breeders are real animals: a list like the ones beside it, among those about having young.
        const isOfTheArk = slug === "ark-survival" || !arkWeekIsOn();
        return {
            slug,
            title: arkTitles[slug],
            description: arkDescriptions[slug],
            category: isOfTheArk ? "ark" : "reproduction",
            categoryLabel: isOfTheArk ? arkRankings.category : t("categories.reproduction"),
            image: arkRankingImage(slug),
            methodologyLabel: isOfTheArk ? arkRankings.cardMethod : fastestBreeders(sourcedLanguage(locale)).text.measure
        };
    });
    const animalCards = sortRankingPagesForHub(rankingPages).map((ranking) => {
        const categoryLabel = t(`categories.${ranking.category}`);

        return {
            slug: ranking.slug,
            title: getRankingHeadline(ranking),
            description: ranking.description,
            category: ranking.category,
            categoryLabel,
            image: {
                src: ranking.featuredImage.src,
                alt: ranking.featuredImage.alt,
                width: ranking.featuredImage.width,
                height: ranking.featuredImage.height
            },
            methodologyLabel: formatMethodologyLabel(categoryLabel, ranking.statRankingKey)
        };
    });
    const cards = [...animalCards.slice(0, FEATURED_TIER_LIST_SLUGS.length), ...arkCards, ...animalCards.slice(FEATURED_TIER_LIST_SLUGS.length)];
    const totalPages = tierListHubPageCount;
    const pageSlugs = pagination.slice(cards, page).map((card) => card.slug);
    const filterLabels = {
        allLabel: t("filterAll"),
        searchLabel: t("searchLabel"),
        searchPlaceholder: t("searchPlaceholder"),
        resultSingularLabel: t("resultSingular"),
        resultPluralLabel: t("resultPlural"),
        categoryLabel: tAnimals("category")
    };
    const pageLinks = (
        <HubPaginationNav pagination={pagination} page={page} totalPages={totalPages} locale={locale} label={t("paginationLabel")} words={pageHubPaginationWords(messages.pageHubPagination)} />
    );

    if (page > 1) {
        // Later pages: the lists and the way back. The hub's intro, answers and
        // FAQ live on page 1 only, so nothing here duplicates it.
        return (
            <div className="page flex flex-col gap-6">
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />
                <header className="page-head">
                    <RankingBreadcrumbs items={[{href: RANKING_CANONICAL_BASE_PATH, label: t("eyebrow")}]} />
                    <h1>{t("pageTitle", {page})}</h1>
                    <p>{t("pageDescription", {page, pages: totalPages})}</p>
                </header>
                <TierListFilters id={pagination.anchor} items={cards} pageSlugs={pageSlugs} pagination={pageLinks} {...filterLabels} />
            </div>
        );
    }

    const hubAnswers = getTierListHubAnswers();
    const quickAnswerItems = buildQuickAnswerItems(t, hubAnswers);
    const faqItems = buildFaqItems(t, hubAnswers);
    const faqSchema = buildTierListHubFaqSchema(faqItems, locale);

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema, faqSchema])}} />

            <div className="flex flex-col gap-6">
                <header className="page-head">
                    <h1>{t("title")}</h1>
                    <p>{t("description")}</p>
                </header>
                <TierListFilters id={pagination.anchor} items={cards} pageSlugs={pageSlugs} pagination={pageLinks} {...filterLabels} />
            </div>

            <PageOffer placement="page_tier-list" utmContent="hub" uiSource="list_hub_offer" language={locale} />

            {/* "The quick answers below", says the first of these, so they stand before them. */}
            <TierListHubFolds
                items={[
                    {title: t("introTitle"), paragraphs: [t("introParagraphOne"), t("introParagraphTwo")]},
                    {
                        title: t("methodologyOverviewTitle"),
                        paragraphs: [t("methodologyOverviewDescription")],
                        points: [t("methodSpeed"), t("methodStrength"), t("methodSize"), t("methodBiteForce"), t("methodCognition"), t("methodRisk")]
                    }
                ]}
            />

            <TierListHubQuickAnswers title={t("quickAnswersTitle")} description={t("quickAnswersDescription")} items={quickAnswerItems} />

            <StatLessonsSection t={t} />

            <FaqList title={t("hubFaqTitle")} items={faqItems} />

            <div className="flex flex-col gap-6">
                <NextLinks
                    title={t("relatedNavigationTitle")}
                    links={[
                        {href: "/animals", label: t("browseAnimals"), note: t("speciesGuides")},
                        {href: "/comparisons", label: t("compareAnimals")},
                        {href: "/locations", label: t("exploreHabitats")}
                    ]}
                />
                <TierListHubLanguageLinks label={t("otherLanguages")} current={locale} />
            </div>
        </div>
    );
}
