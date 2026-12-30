import {Metadata} from "next";
import PageVideo from "@/app/[locale]/(composited)/_components/page-video/page-video";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import AnimalFusionView, {fusionMetadata, resolvePublishedFusion} from "@/app/[locale]/(composited)/animal-hybrids/[slug]/animal-fusion-view";
import PairHead from "@/app/[locale]/(composited)/animal-hybrids/[slug]/pair-head";
import HybridCardList from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-list";
import {hybridCardsOf} from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-pictures";
import {getAnimalFusionsForPair, getFusableSpecies, publishedAnimalFusions} from "@/data/animal-fusions";
import {
    ANIMAL_HYBRID_CANONICAL_BASE_PATH,
    animalHybridEntries,
    getAnimalHybrid,
    getRelatedAnimalHybrids
} from "@/data/animal-hybrids";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {englishOnlyLanguageAlternates} from "@/lib/content-metadata";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillHybrids, pageHybridsWords} from "@/lib/page-hybrids-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {templateSafeTitle} from "@/lib/brand-title";
import {articleAuthorship, ogCardImageUrl} from "@/lib/seo/structured-data";

type AnimalHybridDetailPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

// Curated hybrids and snapshot fusions, all prerendered. A pair fused since
// the snapshot shows in the hub's Fuse tool until the next refresh + deploy.
export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    return [
        ...animalHybridEntries.map((entry) => ({locale: "en", slug: entry.slug})),
        ...publishedAnimalFusions.map((entry) => ({locale: "en", slug: entry.slug}))
    ];
}

export async function generateMetadata({params}: AnimalHybridDetailPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const entry = getAnimalHybrid(slug);
    const words = pageHybridsWords((await loadLocaleMessages(locale)).pageHybrids);

    if (!entry) {
        const fusion = resolvePublishedFusion(slug);
        return fusion ? fusionMetadata(fusion, locale, words) : {};
    }

    return withOgCard({
        title: templateSafeTitle(fillHybrids(words.hybridPageTitle, {title: entry.title})),
        description: entry.quickAnswer,
        keywords: entry.searchIntents,
        alternates: englishOnlyLanguageAlternates(`${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`),
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: `${entry.title} | AnimalDex`,
            description: entry.quickAnswer,
            url: getLocalePath(locale, `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`)
        },
        twitter: {
            // The share card is 1200×630: the large card shows it whole.
            card: "summary_large_image",
            title: `${entry.title} | AnimalDex`,
            description: entry.quickAnswer
        }
    }, entry.title, "hybrid", entry.slug);
}

export default async function AnimalHybridDetailPage({params}: AnimalHybridDetailPageProps) {
    const {locale, slug} = params;
    const entry = getAnimalHybrid(slug);
    const words = pageHybridsWords((await loadLocaleMessages(locale)).pageHybrids);

    if (!entry) {
        const fusion = resolvePublishedFusion(slug);
        if (!fusion) {
            notFound();
        }
        return <AnimalFusionView fusion={fusion} locale={locale} words={words} />;
    }

    const parentSpecies = entry.parents.map((parent) => getSpeciesBySlug(parent.slug));
    const relatedCards = hybridCardsOf(getRelatedAnimalHybrids(entry.slug).map((related) => related.slug));
    const pairFusions = getAnimalFusionsForPair(entry.parents[0].slug, entry.parents[1].slug);
    const pairFusable = Boolean(getFusableSpecies(entry.parents[0].slug) && getFusableSpecies(entry.parents[1].slug));
    const pageUrl = getAbsoluteUrl(locale, `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`);
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: fillHybrids(words.hybridPageTitle, {title: entry.title}),
            description: entry.quickAnswer,
            url: pageUrl,
            dateModified: entry.updatedAt,
            inLanguage: locale,
            image: ogCardImageUrl("hybrid", entry.slug),
            ...articleAuthorship(),
            keywords: entry.searchIntents.join(", ")
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: [
                {
                    "@type": "Question",
                    name: entry.seoQuestion,
                    acceptedAnswer: {
                        "@type": "Answer",
                        text: entry.quickAnswer
                    }
                },
                {
                    "@type": "Question",
                    name: fillHybrids(words.hybridFaqQuestion, {a: entry.parents[0].name, b: entry.parents[1].name}),
                    acceptedAnswer: {
                        "@type": "Answer",
                        text: entry.viability
                    }
                }
            ]
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
                {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(locale)},
                {"@type": "ListItem", position: 2, name: words.title, item: getAbsoluteUrl(locale, ANIMAL_HYBRID_CANONICAL_BASE_PATH)},
                {"@type": "ListItem", position: 3, name: entry.title, item: pageUrl}
            ]
        }
    ];

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <PairHead
                animals={parentSpecies.flatMap((species) => species ? [{slug: species.slug, name: species.name, picture: speciesPictureSrc(species.slug)}] : [])}
                artworkAlt={fillHybrids(words.hybridArtworkAlt, {title: entry.title})}
                back={ANIMAL_HYBRID_CANONICAL_BASE_PATH}
                title={entry.title}
                name={entry.hybridName}
                answer={entry.quickAnswer}
                words={words}
            />

            {locale === "en" ? (
                <div className="editorial empty:hidden [&>section]:mb-0">
                    <PageVideo
                        type="hybrid"
                        slug={entry.slug}
                        pageTitle={entry.title}
                        pageDescription={entry.quickAnswer}
                        pageUrl={pageUrl}
                        copy={{kicker: words.hybridVideoKicker, blurb: fillHybrids(words.hybridVideoBlurb, {name: entry.hybridName}), footnote: words.hybridVideoFootnote}}
                    />
                </div>
            ) : null}

            <div className="grid gap-x-12 gap-y-10 md:grid-cols-2 [&_p]:mt-3 [&_p]:text-lg [&_p]:leading-8 [&_p]:text-ink-200">
                <section>
                    <h2 className="part-title">{words.lookTitle}</h2>
                    <p>{entry.appearance}</p>
                </section>
                <section>
                    <h2 className="part-title">{words.behaveTitle}</h2>
                    <p>{entry.behaviorBlend}</p>
                </section>
                <section>
                    <h2 className="part-title">{words.ultimateAbility}: {entry.ultimateAbility.name}</h2>
                    <p>{entry.ultimateAbility.description}</p>
                    <p><b className="text-white">{words.trigger}</b> {entry.ultimateAbility.trigger}</p>
                </section>
                <section>
                    <h2 className="part-title">{words.roleTitle}</h2>
                    <p>{entry.habitatRole}</p>
                </section>
                <section>
                    <h2 className="part-title">{words.viabilityTitle}</h2>
                    <p>{entry.viability}</p>
                </section>
                <section>
                    <h2 className="part-title">{words.parentBehavior}</h2>
                    <ul className="rows mt-4">
                        {entry.parents.map((parent) => (
                            <li key={parent.slug}>
                                <Link href={`/animals/${parent.slug}`} className="row">
                                    <div>
                                        <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{parent.name}</h3>
                                        <span className="mt-0.5 block text-[0.9375rem] leading-5 text-ink-300">{parent.behavior}</span>
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            </div>

            {pairFusable || pairFusions.length > 0 ? (
                <section className="max-w-3xl">
                    <h2 className="part-title">{words.fuseThemTitle}</h2>
                    <p className="part-intro">{fillHybrids(words.fuseThemBody, {a: entry.parents[0].name, b: entry.parents[1].name})}</p>
                    <div className="mt-5 flex flex-wrap gap-3">
                        {pairFusions.map((fusion) => (
                            <Link key={fusion.slug} href={`${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${fusion.slug}`} className="btn btn-second">
                                {fillHybrids(words.fuseThemLearns, {receiver: getFusableSpecies(fusion.receiverSlug)?.name ?? "", name: fusion.name})}
                            </Link>
                        ))}
                        {pairFusable && pairFusions.length < 2 ? (
                            <Link
                                href={`${ANIMAL_HYBRID_CANONICAL_BASE_PATH}?receiver=${entry.parents[0].slug}&donor=${entry.parents[1].slug}#fuse`}
                                className="btn btn-main"
                            >
                                {fillHybrids(words.fuseThemButton, {a: entry.parents[0].name, b: entry.parents[1].name})}
                            </Link>
                        ) : null}
                    </div>
                </section>
            ) : null}

            {relatedCards.length > 0 ? (
                <section>
                    <h2 className="part-title">{words.relatedHybrids}</h2>
                    <HybridCardList cards={relatedCards} words={words} />
                </section>
            ) : null}
        </article>
    );
}
