import {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import AnimalFuseTool from "@/app/[locale]/(composited)/animal-hybrids/animal-fuse-tool";
import AnimalHybridGrid from "@/app/[locale]/(composited)/animal-hybrids/animal-hybrid-grid";
import {withParentPictures} from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-pictures";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import FusionExplainer, {type FusionExplainerItem} from "@/components/explainers/fusion-explainer";
import {getFusableSpecies, publishedAnimalFusions} from "@/data/animal-fusions";
import {getAnimalHybridCards} from "@/data/animal-hybrid-cards";
import {ANIMAL_HYBRID_CANONICAL_BASE_PATH} from "@/data/animal-hybrids";
import {animalHybridsPagination as pagination, parsePageParam} from "@/data/hub-pagination";
import {localeConfig} from "@/i18n";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {fillHybrids, hybridsStatLabel, pageHybridsWords, type PageHybridsWords} from "@/lib/page-hybrids-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";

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

/** Real published fusions for the explainer, in the order they play. */
const EXPLAINER_FUSION_SLUGS = [
    "burmese-python-learns-from-eurasian-tree-sparrow",
    "ostrich-learns-from-african-pygmy-hedgehog",
    "domestic-dog-learns-from-american-crow"
];

function buildExplainerItems(words: PageHybridsWords): FusionExplainerItem[] {
    return EXPLAINER_FUSION_SLUGS.flatMap((slug) => {
        const fusion = publishedAnimalFusions.find((item) => item.slug === slug);
        const receiver = fusion ? getFusableSpecies(fusion.receiverSlug) : null;
        const donor = fusion ? getFusableSpecies(fusion.donorSlug) : null;
        if (!fusion || !receiver || !donor) return [];
        return [{
            slug,
            href: `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${slug}`,
            receiver: {slug: receiver.slug, name: receiver.name, principle: fusion.receiverPrinciple},
            donor: {slug: donor.slug, name: donor.name, principle: fusion.donorPrinciple},
            name: fusion.name,
            expression: fusion.expression,
            boosts: [
                fusion.primaryStat && fusion.boostPrimary > 0 ? `+${fusion.boostPrimary} ${hybridsStatLabel(words, fusion.primaryStat)}` : null,
                fusion.secondaryStat && fusion.boostSecondary > 0 ? `+${fusion.boostSecondary} ${hybridsStatLabel(words, fusion.secondaryStat)}` : null
            ].filter((boost): boost is string => Boolean(boost))
        }];
    });
}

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
            } as Record<string, string>)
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
    const fusionExplainerItems = buildExplainerItems(words);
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
            words={words}
            cards={withParentPictures(cards)}
            total={allCards.length}
            rangeStart={rangeStart}
            pagination={<HubPaginationNav pagination={pagination} page={hubPage} totalPages={totalPages} locale={locale} label={words.pagesLabel} words={pageHubPaginationWords(messages.pageHubPagination)} />}
        />
    );

    if (hubPage > 1) {
        return (
            <article className="w-full max-w-[88rem] mx-auto px-4 md:px-8 py-16 md:py-20 flex flex-col gap-10">
                <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />
                <header className="flex flex-col gap-4 border-b border-line-300 pb-8">
                    <Link href={ANIMAL_HYBRID_CANONICAL_BASE_PATH} className="text-primary-200 font-medium uppercase tracking-[0.2em] text-sm underline-offset-4 hover:underline">
                        {title}
                    </Link>
                    <h1 className="font-display font-bold text-4xl md:text-5xl text-white">{fillHybrids(words.pageTitle, {title, page: hubPage})}</h1>
                    <p className="text-lg text-ink-200 max-w-3xl">
                        {fillHybrids(words.pageIntro, {from: rangeStart, to: rangeStart + cards.length - 1, total: allCards.length})}
                    </p>
                </header>
                {grid}
            </article>
        );
    }

    return (
        <article className="w-full max-w-[88rem] mx-auto px-4 md:px-8 py-16 md:py-24 flex flex-col gap-10">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />

            <section className="flex flex-col gap-5 text-center items-center">
                <p className="text-primary-200 font-medium uppercase tracking-[0.2em] text-sm">{words.eyebrow}</p>
                <h1 className="font-display font-bold text-5xl md:text-6xl lg:text-7xl text-white max-w-5xl">{title}</h1>
                <p className="text-lg md:text-xl xl:text-2xl text-ink-200 max-w-4xl">{description}</p>
            </section>

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.introTitle}</h2>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {words.introBody}
                </p>
            </section>

            <FusionExplainer items={fusionExplainerItems} words={words} />

            <section className="flex flex-col gap-5" aria-labelledby="hybrids-fusions-explained">
                <h2 id="hybrids-fusions-explained" className="font-display font-bold text-3xl md:text-4xl text-white">{words.explainedTitle}</h2>
                <div className="grid gap-px border border-line-300 bg-line-300 md:grid-cols-2">
                    <div className="flex flex-col gap-3 bg-canvas-950 p-6">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary-300">{words.explainedHybridTag}</p>
                        <p className="text-ink-200 leading-7">
                            {words.explainedHybridBody}
                        </p>
                    </div>
                    <div className="flex flex-col gap-3 bg-canvas-950 p-6">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary-300">{words.explainedFusionTag}</p>
                        <p className="text-ink-200 leading-7">
                            {words.explainedFusionBody}
                        </p>
                    </div>
                </div>
            </section>

            <AnimalFuseTool words={words} />

            <section className="flex flex-col gap-2">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.gridTitle}</h2>
                <p className="text-ink-200 text-lg">{words.gridLead}</p>
            </section>
            {grid}
        </article>
    );
}
