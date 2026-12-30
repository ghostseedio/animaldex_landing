import {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import AnimalFuseTool from "@/app/[locale]/(composited)/animal-hybrids/animal-fuse-tool";
import AnimalHybridGrid from "@/app/[locale]/(composited)/animal-hybrids/animal-hybrid-grid";
import HybridCardList from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-list";
import {hybridCardsOf, withParentPictures} from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-pictures";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import {getAnimalHybridCards} from "@/data/animal-hybrid-cards";
import {ANIMAL_HYBRID_CANONICAL_BASE_PATH} from "@/data/animal-hybrids";
import {animalHybridsPagination as pagination, parsePageParam} from "@/data/hub-pagination";
import {localeConfig} from "@/i18n";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {fillHybrids, pageHybridsWords} from "@/lib/page-hybrids-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

type AnimalHybridsIndexPageProps = {
    params: {
        locale: string;
        /** Set on /animal-hybrids/page/<n> only (animal-hybrids/page/[page]/page.tsx re-exports this page). */
        page?: string;
    };
};

/** Real published fusions that show how a fusion works. */
const EXAMPLE_FUSION_SLUGS = [
    "burmese-python-learns-from-eurasian-tree-sparrow",
    "ostrich-learns-from-african-pygmy-hedgehog",
    "domestic-dog-learns-from-american-crow"
];

/**
 * The hub page from the route: /animal-hybrids is page 1; /animal-hybrids/page/<n>
 * must be a canonical number in range, and /page/1 goes to the hub
 * (next.config.js 308s it first; this is the fallback).
 */
function resolveHubPage(params: AnimalHybridsIndexPageProps["params"]) {
    if (params.page === undefined) return 1;
    const page = parsePageParam(params.page);
    if (!page || page > pagination.pageCount(getAnimalHybridCards().length)) notFound();
    if (page === 1) redirect(getLocalePath(params.locale, pagination.pagePath(1)));
    return page;
}

export async function generateMetadata({params}: AnimalHybridsIndexPageProps): Promise<Metadata> {
    const {locale} = params;
    const hubPage = resolveHubPage(params);
    const words = pageHybridsWords((await loadLocaleMessages(locale)).pageHybrids);
    const {title, description} = words;
    if (hubPage > 1) {
        // Later pages: self-canonical, a plain "page n" title, never competing with the hub.
        const path = getLocalePath(locale, pagination.pagePath(hubPage));
        const pageTitle = fillHybrids(words.pageTitle, {title, page: hubPage});
        const pageDescription = fillHybrids(words.pageDescription, {page: hubPage});
        return withOgCard({
            title: pageTitle,
            description: pageDescription,
            alternates: {canonical: path},
            openGraph: {type: "website", locale: getMetadataLocale(locale), title: `${pageTitle} | AnimalDex`, description: pageDescription, url: path}
        }, words.ogAlt, "page", "animal-hybrids");
    }

    return withOgCard({
        title,
        description,
        keywords: [
            "animal hybrids",
            "hypothetical animal hybrids",
            "zebra rhino hybrid",
            "animal cross ideas",
            "what would animal hybrids look like",
            "animal fusion",
            "fuse two animals"
        ],
        alternates: {
            canonical: getLocalePath(locale, ANIMAL_HYBRID_CANONICAL_BASE_PATH),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, ANIMAL_HYBRID_CANONICAL_BASE_PATH);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, ANIMAL_HYBRID_CANONICAL_BASE_PATH)
            } as Record<string, string>),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(ANIMAL_HYBRID_CANONICAL_BASE_PATH) : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, ANIMAL_HYBRID_CANONICAL_BASE_PATH)
        },
        twitter: {
            card: "summary",
            title: `${title} | AnimalDex`,
            description
        }
    }, words.ogAlt, "page", "animal-hybrids");
}

export default async function AnimalHybridsIndexPage({params}: AnimalHybridsIndexPageProps) {
    const {locale} = params;
    const hubPage = resolveHubPage(params);
    const messages = await loadLocaleMessages(locale);
    const words = pageHybridsWords(messages.pageHybrids);
    const {title, description} = words;
    const allCards = getAnimalHybridCards();
    const cards = pagination.slice(allCards, hubPage);
    const totalPages = pagination.pageCount(allCards.length);
    const rangeStart = (hubPage - 1) * pagination.perPage + 1;
    const pageUrl = getAbsoluteUrl(locale, pagination.pagePath(hubPage));
    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: hubPage > 1 ? fillHybrids(words.pageTitle, {title, page: hubPage}) : title,
        description,
        url: pageUrl,
        inLanguage: locale
    };
    // This page's cards; the other pages list their own.
    const itemListSchema = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: cards.map((card, index) => ({
            "@type": "ListItem",
            position: rangeStart + index,
            name: card.title,
            url: getAbsoluteUrl(locale, card.href)
        }))
    };
    const grid = (
        <AnimalHybridGrid
            id={pagination.anchor}
            title={(
                <>
                    <h2 className="part-title">{words.gridTitle}</h2>
                    {hubPage > 1 ? null : <p className="part-intro">{words.gridLead}</p>}
                </>
            )}
            words={words}
            cards={withParentPictures(cards)}
            total={allCards.length}
            rangeStart={rangeStart}
            pagination={<HubPaginationNav pagination={pagination} page={hubPage} totalPages={totalPages} locale={locale} label={words.pagesLabel} words={pageHubPaginationWords(messages.pageHubPagination)} />}
        />
    );

    const schemas = <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />;

    if (hubPage > 1) {
        return (
            <article className="page flex flex-col gap-10">
                {schemas}
                <header className="page-head">
                    <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 [&_a:hover]:text-white [&_a]:py-1">
                        <Link href={ANIMAL_HYBRID_CANONICAL_BASE_PATH}>{title}</Link>
                    </nav>
                    <h1>{fillHybrids(words.pageTitle, {title, page: hubPage})}</h1>
                    <p>{fillHybrids(words.pageIntro, {from: rangeStart, to: rangeStart + cards.length - 1, total: allCards.length})}</p>
                </header>
                {grid}
            </article>
        );
    }

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            {schemas}

            <div className="flex flex-col gap-6 md:gap-8">
                <header className="page-head">
                    <h1>{title}</h1>
                    <p>{description}</p>
                </header>
                <AnimalFuseTool words={words} />
            </div>

            {grid}

            <div className="border-t border-white/10">
                <details className="fold">
                    <summary><h2>{words.introTitle}</h2></summary>
                    <p>{words.introBody}</p>
                </details>
                <details className="fold">
                    <summary><h2>{words.explainerTitle}</h2></summary>
                    <div className="!max-w-none">
                        <p className="max-w-[44rem]">{words.explainerDescription}</p>
                        <HybridCardList cards={hybridCardsOf(EXAMPLE_FUSION_SLUGS)} words={words} long="always" />
                    </div>
                </details>
                <details className="fold">
                    <summary><h2>{words.explainedTitle}</h2></summary>
                    <dl className="[&_dd+dt]:mt-4 [&_dt]:font-semibold [&_dt]:text-white">
                        <dt>{words.explainedHybridTag}</dt>
                        <dd>{words.explainedHybridBody}</dd>
                        <dt>{words.explainedFusionTag}</dt>
                        <dd>{words.explainedFusionBody}</dd>
                    </dl>
                </details>
            </div>
        </article>
    );
}
