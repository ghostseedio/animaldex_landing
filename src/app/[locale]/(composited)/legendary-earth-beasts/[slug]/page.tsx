import {Metadata} from "next";
import {SHOWS_BATTLE_TIER_AND_POWER} from "@/lib/battle-visibility";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ContentImageFigure from "@/app/[locale]/(composited)/_components/content-image-figure";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";
import SpeciesStatsSection from "@/app/[locale]/(composited)/animals/[slug]/species-stats-section";
import {getResolvedSpeciesBySlug} from "@/data/database-species-pages";
import {getLegendaryCatalogSeedByBeastSlug} from "@/data/legendary-earth-beasts-catalog-seed";
import {
    getLegendaryEarthBeast,
    getRelatedLegendaryEarthBeasts,
    legendaryEarthBeastEntries,
    LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH,
    LEGENDARY_EARTH_BEASTS_PILLAR_PATH
} from "@/data/legendary-earth-beasts";
import {resolveSpeciesStats} from "@/data/species-stats";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getLegendaryCaptureRequirementMessage} from "@/lib/legendary-earth-beast-capture";
import {getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillTopics, pageTopicsWords} from "@/lib/page-topics-words";

type LegendaryEarthBeastPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    return legendaryEarthBeastEntries.flatMap((entry) => [
        {locale: "en", slug: entry.slug},
        {locale: "id", slug: entry.slug}
    ]);
}

export async function generateMetadata({params}: LegendaryEarthBeastPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const entry = getLegendaryEarthBeast(slug);

    if (!entry) {
        return {};
    }

    return buildContentMetadata({
        locale,
        pathname: `${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${entry.slug}`,
        title: entry.title,
        description: entry.description,
        keywords: [...entry.searchIntents, entry.legendaryFormName, entry.displayName, entry.captureSite],
        featuredImage: entry.featuredImage,
        publishedAt: entry.publishedAt,
        updatedAt: entry.updatedAt,
        tags: [entry.legendaryType, entry.legendaryFormName, entry.region]
    });
}

function FactCard({label, value}: {label: string; value: string}) {
    return (
        <div className="  border border-line-300 bg-surface-900/80 px-5 py-5 flex flex-col gap-2">
            <p className="text-xs uppercase tracking-[0.18em] text-ink-400">{label}</p>
            <p className="text-white text-lg md:text-xl font-medium leading-7">{value}</p>
        </div>
    );
}

export default async function LegendaryEarthBeastPage({params}: LegendaryEarthBeastPageProps) {
    const {locale, slug} = params;
    const entry = getLegendaryEarthBeast(slug);

    if (!entry) {
        notFound();
    }

    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);
    const species = await getResolvedSpeciesBySlug(entry.slug);
    const catalogSeed = getLegendaryCatalogSeedByBeastSlug(entry.slug);
    const statsResult = species ? await resolveSpeciesStats(species.slug, species) : null;
    const captureRequirement = getLegendaryCaptureRequirementMessage(entry.slug);
    const relatedEntries = getRelatedLegendaryEarthBeasts(entry.slug);
    const pageUrl = getAbsoluteUrl(locale, `${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${entry.slug}`);
    const pillarUrl = getAbsoluteUrl(locale, LEGENDARY_EARTH_BEASTS_PILLAR_PATH);

    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: entry.title,
            description: entry.description,
            url: pageUrl,
            datePublished: entry.publishedAt,
            dateModified: entry.updatedAt,
            inLanguage: locale,
            author: {"@type": "Organization", name: "AnimalDex"},
            publisher: {"@type": "Organization", name: "AnimalDex"},
            keywords: entry.searchIntents.join(", "),
            image: getAbsoluteUrl(locale, entry.featuredImage.src)
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: entry.faq.map((item) => ({
                "@type": "Question",
                name: item.question,
                acceptedAnswer: {
                    "@type": "Answer",
                    text: item.answer
                }
            }))
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
                {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(locale)},
                {"@type": "ListItem", position: 2, name: words.legendaryName, item: pillarUrl},
                {"@type": "ListItem", position: 3, name: entry.legendaryFormName, item: pageUrl}
            ]
        }
    ];

    return (
        <article className="w-full max-w-[82rem] mx-auto px-4 md:px-8 py-16 md:py-24 flex flex-col gap-10">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <Link href={LEGENDARY_EARTH_BEASTS_PILLAR_PATH} className="text-primary-200 hover:text-primary-100 transition-colors w-fit" underline>
                {words.legendaryBack}
            </Link>

            <section className="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-8 items-start">
                <div className="flex flex-col gap-5">
                    <p className="text-primary-200 font-medium uppercase tracking-[0.2em] text-sm">
                        {SHOWS_BATTLE_TIER_AND_POWER ? fillTopics(words.legendaryTypeTier, {type: entry.legendaryType, tier: entry.tier}) : entry.legendaryType}
                    </p>
                    <h1 className="font-display font-bold text-5xl md:text-6xl lg:text-7xl text-white leading-[0.95]">
                        {entry.legendaryFormName}
                    </h1>
                    <p className="text-lg md:text-xl xl:text-2xl text-ink-200 leading-9">
                        {entry.quickAnswer}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                        {entry.searchIntents.slice(0, 5).map((intent) => (
                            <span
                                key={intent}
                                className="rounded-full border border-primary-500/25 bg-primary-500/5 px-3 py-1 text-primary-200 text-xs"
                            >
                                {intent}
                            </span>
                        ))}
                    </div>
                </div>

                <ContentImageFigure image={entry.featuredImage} priority sizes="(min-width: 1024px) 40vw, 100vw" />
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <FactCard label={SHOWS_BATTLE_TIER_AND_POWER ? words.legendaryFactTier : words.legendaryFactType} value={SHOWS_BATTLE_TIER_AND_POWER ? `${entry.tier} · ${entry.legendaryType}` : entry.legendaryType} />
                <FactCard label={words.legendaryFactScientific} value={entry.scientificName} />
                <FactCard label={words.legendaryFactLandmark} value={catalogSeed?.captureSite ?? entry.captureSite} />
                <FactCard label={words.legendaryPower} value={entry.power} />
            </section>

            {captureRequirement ? (
                <section className="  border border-primary-500/30 bg-primary-500/10 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{words.legendaryCaptureSiteEyebrow}</p>
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryLandmarkOnly}</h2>
                    <p className="text-ink-100 text-lg md:text-xl leading-8">{captureRequirement}</p>
                </section>
            ) : null}

            {entry.respectfulCaptureNote ? (
                <section className="  border border-amber-400/30 bg-amber-500/10 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <p className="text-amber-200 text-sm uppercase tracking-[0.2em]">{words.legendaryRespectful}</p>
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryRespectfulTitle}</h2>
                    <p className="text-ink-100 text-lg md:text-xl leading-8">{entry.respectfulCaptureNote}</p>
                </section>
            ) : null}

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{words.legendaryPlaceEyebrow}</p>
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{entry.captureSite}</h2>
                    {entry.placeStory.map((paragraph) => (
                        <p key={paragraph} className="text-ink-200 text-lg md:text-xl leading-8">
                            {paragraph}
                        </p>
                    ))}
                </div>

                <div className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{words.legendaryAnimalEyebrow}</p>
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{entry.legendaryFormName}</h2>
                    {species ? (
                        <div className="overflow-hidden  border border-line-300">
                            <SpeciesArtworkImage
                                slug={species.slug}
                                alt={fillTopics(words.legendaryArtworkAlt, {name: species.name})}
                                className="aspect-[16/10] w-full"
                                sizes="(min-width: 1024px) 30vw, 100vw"
                            />
                        </div>
                    ) : null}
                    <p className="text-ink-200 text-lg md:text-xl leading-8">
                        {catalogSeed?.speciesSpotlight ?? entry.quickAnswer}
                    </p>
                    {species ? (
                        <Link href={`/animals/${species.slug}`} className="text-primary-200 hover:text-primary-100 w-fit" underline>
                            {words.legendarySpeciesLink}
                        </Link>
                    ) : null}
                    {catalogSeed ? (
                        <p className="text-ink-400 text-sm">
                            {fillTopics(words.legendaryBiology, {name: catalogSeed.biologyDisplayName, scientific: catalogSeed.scientificName})}
                        </p>
                    ) : null}
                </div>
            </section>

            {statsResult?.stats ? (
                <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{words.legendaryStatsEyebrow}</p>
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{fillTopics(words.legendaryStatsTitle, {name: entry.legendaryFormName})}</h2>
                    <SpeciesStatsSection
                        result={statsResult}
                        labels={{
                            title: words.legendaryStatsLabelTitle,
                            description: words.legendaryStatsLabelDescription,
                            sourceLabel: words.legendaryStatsSourceLabel,
                            dominance: words.legendaryStatsDominance,
                            speed: words.legendaryStatsSpeed,
                            size: words.legendaryStatsSize,
                            intelligence: words.legendaryStatsIntelligence,
                            rarity: words.legendaryStatsRarity,
                            sourceSpeciesProfile: words.legendaryStatsSourceSpeciesProfile,
                            sourceAnalysisBase: words.legendaryStatsSourceAnalysisBase,
                            sourceAnalysisEffective: words.legendaryStatsSourceAnalysisEffective,
                            sourceRawJson: words.legendaryStatsSourceRawJson,
                            sourceGenerated: words.legendaryStatsSourceGenerated,
                            sourceNone: words.legendaryStatsSourceNone,
                            unavailableTitle: words.legendaryStatsUnavailableTitle,
                            unavailableDescription: words.legendaryStatsUnavailableDescription
                        }}
                    />
                </section>
            ) : null}

            {catalogSeed ? (
                <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-6">
                    <div className="flex flex-col gap-3">
                        <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{words.legendaryFieldGuideEyebrow}</p>
                        <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryFieldGuideTitle}</h2>
                        <p className="text-ink-200 text-lg md:text-xl leading-8">
                            <span className="text-white">{words.legendaryHabitat}</span> {catalogSeed.captureSite}
                        </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="  border border-line-300/80 bg-surface-800/60 p-5">
                            <h3 className="text-white text-xl font-semibold">{words.legendaryTraits}</h3>
                            <ul className="mt-3 space-y-2 text-ink-200">
                                {catalogSeed.signatureTraits.map((trait) => (
                                    <li key={trait}>{trait}</li>
                                ))}
                            </ul>
                        </div>
                        <div className="  border border-line-300/80 bg-surface-800/60 p-5">
                            <h3 className="text-white text-xl font-semibold">{words.legendaryFacts}</h3>
                            <ul className="mt-3 space-y-2 text-ink-200">
                                {catalogSeed.interestingFacts.map((fact) => (
                                    <li key={fact}>{fact}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-ink-200">
                        <p><span className="text-white">{words.legendaryDiet}</span> {catalogSeed.dietSummary}</p>
                        <p><span className="text-white">{words.legendaryPredators}</span> {catalogSeed.predatorsSummary}</p>
                        <p><span className="text-white">{words.legendarySleep}</span> {catalogSeed.sleepPattern}</p>
                        <p><span className="text-white">{words.legendaryLifespan}</span> {catalogSeed.lifespanEstimate}</p>
                    </div>
                </section>
            ) : null}

            <section className="  border border-primary-500/40 bg-primary-900/10 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{words.legendaryPower}</p>
                <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{entry.power}</h2>
                <p className="text-ink-100 text-lg md:text-xl leading-8">
                    <span className="text-white">{words.legendaryLesson}</span> {entry.lesson}
                </p>
                <p className="text-ink-300 text-lg md:text-xl leading-8">
                    <span className="text-white">{words.legendaryBestFor}</span> {entry.bestFor.join(", ")}
                </p>
                <p className="text-ink-300 text-base md:text-lg leading-7">
                    <span className="text-white">{words.legendaryImageDirection}</span> {entry.imageDirection}
                </p>
            </section>

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryPetrifiedTitle}</h2>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {fillTopics(words.legendaryPetrifiedOne, {form: entry.legendaryFormName})}
                </p>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {fillTopics(words.legendaryPetrifiedTwo, {form: entry.legendaryFormName, display: entry.displayName, scientific: entry.scientificName})}
                </p>
            </section>

            {entry.faq.length > 0 ? (
                <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.faq}</h2>
                    {entry.faq.map((item) => (
                        <div key={item.question} className="  border border-line-300/80 bg-surface-800/60 p-5">
                            <h3 className="text-white text-xl font-semibold">{item.question}</h3>
                            <p className="text-ink-200 text-base md:text-lg mt-2 leading-7">{item.answer}</p>
                        </div>
                    ))}
                </section>
            ) : null}

            {entry.sources.length > 0 ? (
                <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendarySources}</h2>
                    <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {entry.sources.map((source) => (
                            <li key={source.href} className="list-none  border border-line-300/80 bg-surface-800/60 p-4">
                                <a
                                    href={source.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-primary-200 hover:text-primary-100 transition-colors underline underline-offset-4"
                                >
                                    {source.label}
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            {relatedEntries.length > 0 ? (
                <section className="flex flex-col gap-4">
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryRelated}</h2>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {relatedEntries.map((related) => (
                            <Link
                                key={related.slug}
                                href={`${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${related.slug}`}
                                className="rounded-3xl border border-line-300 bg-surface-900/80 px-5 py-5 hover:border-primary-500/60 transition-colors"
                            >
                                <span className="block text-primary-200 text-sm uppercase tracking-[0.2em]">{related.legendaryType}</span>
                                <span className="block font-display text-3xl font-bold text-white mt-2">{related.legendaryFormName}</span>
                                <span className="block text-ink-300 mt-2">{related.captureSite.split(",")[0]}</span>
                                <span className="block text-ink-400 mt-3 text-sm">{related.power}</span>
                            </Link>
                        ))}
                    </div>
                </section>
            ) : null}

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-3 text-center items-center">
                <p className="text-ink-300 text-sm uppercase tracking-[0.18em]">{fillTopics(words.legendaryUpdated, {date: formatDate(locale, entry.updatedAt || entry.publishedAt)})}</p>
                <p className="text-ink-200 text-lg md:text-xl max-w-3xl leading-8">
                    {words.legendaryPillarNote}
                </p>
                <Link href={LEGENDARY_EARTH_BEASTS_PILLAR_PATH} className="text-primary-200 hover:text-primary-100" underline>
                    {words.legendaryPillarLink}
                </Link>
            </section>
        </article>
    );
}
