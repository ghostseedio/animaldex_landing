import {Metadata} from "next";
import {redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import TierListFilters from "@/app/[locale]/(composited)/rankings/_components/tier-list-filters";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import {
    buildTierListHubFaqSchema,
    getTierListHubAnswers,
    getTierListHubLeaders,
    TierListHubFaqItem,
    TierListHubFolds,
    TierListHubLanguageLinks,
    TierListHubQuickAnswers
} from "@/app/[locale]/(composited)/rankings/_components/tier-list-hub-sections";
import {
    getExpandedRankingEntries,
    getRankingHeadline,
    rankingPages,
    RANKING_CANONICAL_BASE_PATH,
    sortRankingPagesForHub
} from "@/data/rankings";
import {
    getTierListHubLanguageAlternates,
    getTranslatedTierListHub,
    getTranslatedTierListHubPath,
    TranslatedTierListHubLanguage
} from "@/data/tier-list-hub-translations";
import PageOffer from "@/components/store/page-offer";
import {contentThumb} from "@/data/content-thumbnails";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {localeConfig} from "@/i18n";
import {getAbsoluteAssetUrl} from "@/lib/site";
import {translatedListPath} from "@/lib/translated-lists";

/**
 * /pt/tier-list, /es/tier-list and /fr/tier-list are translated copies of the
 * hub only, not next-intl locales. next-intl's as-needed routing rewrites them
 * to the default locale (`/en/pt/tier-list`), so they live under [locale].
 * Any other locale prefix (`/id/pt/tier-list`, reachable from the header's
 * locale toggle) is sent to that locale's own hub.
 */
export function assertTranslatedHubLocale(locale: string) {
    if (locale !== localeConfig.defaultLocale) {
        redirect(`/${locale}${RANKING_CANONICAL_BASE_PATH}`);
    }
}

export function buildTranslatedTierListHubMetadata(language: TranslatedTierListHubLanguage): Metadata {
    const copy = getTranslatedTierListHub(language);
    const path = getTranslatedTierListHubPath(language);
    const description = copy.metaDescription(getTierListHubLeaders(getTierListHubAnswers()));
    const image = contentThumb("rankings-hub");

    return {
        // Without the template's " | AnimalDex", which made these three longer (72 to 75 characters) than a result shows.
        title: {absolute: copy.metaTitle},
        description,
        keywords: [copy.metaTitle, `tier list ${language === "fr" ? "animaux" : language === "es" ? "animales" : "animais"}`],
        alternates: {
            canonical: path,
            languages: getTierListHubLanguageAlternates()
        },
        openGraph: {
            type: "website",
            locale: copy.openGraphLocale,
            title: `${copy.metaTitle} | AnimalDex`,
            description,
            url: path,
            images: [{url: image.src, width: image.width, height: image.height, alt: image.alt}]
        },
        twitter: {
            card: "summary_large_image",
            title: `${copy.metaTitle} | AnimalDex`,
            description,
            images: [image.src]
        }
    };
}

export default function TranslatedTierListHub({language}: {language: TranslatedTierListHubLanguage}) {
    const copy = getTranslatedTierListHub(language);
    const pageUrl = getAbsoluteAssetUrl(getTranslatedTierListHubPath(language));
    const answers = getTierListHubAnswers();
    const quickAnswerItems = answers.map((answer) => ({
        slug: answer.slug,
        href: translatedListPath(answer.slug, language) ?? answer.href,
        label: copy.lists[answer.slug].label,
        leader: answer.names[0],
        picture: speciesPictureSrc(answer.leaderSlug),
        followedBy: copy.followedBy(answer.names[1], answer.names[2])
    }));
    const faqItems: TierListHubFaqItem[] = [
        {question: copy.introTitle, answer: copy.intro.join(" ")},
        ...answers.map((answer) => {
            const list = copy.lists[answer.slug];

            return {
                question: list.question,
                answer: `${copy.faqAnswer(answer.names[0], answer.names[1], answer.names[2], list.listName)} ${list.note}`
            };
        })
    ];
    const sortedPages = sortRankingPagesForHub(rankingPages);
    const cards = sortedPages.map((page) => {
        const categoryLabel = copy.categories[page.category] ?? page.category;
        const rankedSpeciesCount = page.statRankingKey
            ? page.statRankingLimit ?? getExpandedRankingEntries(page).length
            : getExpandedRankingEntries(page).length;

        return {
            slug: page.slug,
            // List titles stay English: each card opens the English list page.
            title: getRankingHeadline(page),
            description: copy.cardDescription(categoryLabel, rankedSpeciesCount),
            category: page.category,
            categoryLabel,
            image: {
                src: page.featuredImage.src,
                alt: getRankingHeadline(page),
                width: page.featuredImage.width,
                height: page.featuredImage.height
            },
            methodologyLabel: categoryLabel
        };
    });

    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: copy.title,
        description: copy.intro[0],
        url: pageUrl,
        inLanguage: copy.htmlLang
    };
    const itemListSchema = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: sortedPages.map((page, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: getAbsoluteAssetUrl(`${RANKING_CANONICAL_BASE_PATH}/${page.slug}`),
            name: getRankingHeadline(page)
        }))
    };
    const faqSchema = buildTierListHubFaqSchema(faqItems, copy.htmlLang);

    return (
        // The root layout owns <html lang> (it is the next-intl locale, "en"),
        // so the translated content declares its own language here.
        <div lang={copy.htmlLang} className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema, faqSchema])}} />

            <header className="page-head">
                <h1>{copy.title}</h1>
                <p>{copy.englishNotice}</p>
                {/* The lists that have a page of their own in this language. */}
                {Object.entries(copy.ownLists ?? {}).map(([slug, label]) => (
                    <p key={slug}><Link href={translatedListPath(slug, language)!} className="link">{label}</Link></p>
                ))}
            </header>

            <TierListFilters
                items={cards}
                title={copy.allListsTitle}
                intro={copy.allListsDescription}
                allLabel={copy.filterAll}
                searchLabel={copy.searchLabel}
                searchPlaceholder={copy.searchLabel}
                resultSingularLabel={copy.resultSingular}
                resultPluralLabel={copy.resultPlural}
            />

            <PageOffer placement="page_tier-list" utmContent="hub" uiSource="list_hub_offer" language={language} />

            <TierListHubFolds
                items={[
                    {title: copy.introTitle, paragraphs: copy.intro},
                    {title: copy.methodologyTitle, paragraphs: [copy.methodologyDescription]}
                ]}
            />

            <TierListHubQuickAnswers title={copy.quickAnswersTitle} description={copy.quickAnswersDescription} items={quickAnswerItems} />

            <FaqList title={copy.faqTitle} items={faqItems} />

            <TierListHubLanguageLinks label={copy.otherLanguages} current={language} />
        </div>
    );
}
