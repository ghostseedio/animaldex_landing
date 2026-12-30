import {Metadata} from "next";
import Image from "next/image";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import BeastTiles from "@/app/[locale]/(composited)/legendary-earth-beasts/_components/beast-tiles";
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
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {buildContentMetadata} from "@/lib/content-metadata";
import {toLegendaryBeastCard} from "@/lib/legendary-beast-filters";
import {getLegendaryCaptureRequirementMessage} from "@/lib/legendary-earth-beast-capture";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillTopics, pageTopicsWords} from "@/lib/page-topics-words";
import {TITLE_MAX} from "@/lib/brand-title";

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
        // Where the place has two names, the second is for the page itself.
        title: entry.title.length > TITLE_MAX ? entry.title.split(" / ")[0] : entry.title,
        description: entry.description,
        keywords: [...entry.searchIntents, entry.legendaryFormName, entry.displayName, entry.captureSite],
        featuredImage: entry.featuredImage,
        publishedAt: entry.publishedAt,
        updatedAt: entry.updatedAt,
        tags: [entry.legendaryType, entry.legendaryFormName, entry.region]
    });
}

/** The look of a list of facts: the name beside what it is, a hairline between them. */
const FACTS = "rows text-base leading-7 [&>div]:grid [&>div]:grid-cols-[7rem_minmax(0,1fr)] [&>div]:gap-4 [&>div]:py-3 md:[&>div]:grid-cols-[11rem_minmax(0,1fr)] [&_dd]:text-ink-100 [&_dt]:text-ink-300";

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
    const stats = statsResult?.stats;
    const statRows: Array<[string, number]> = stats ? [
        [words.legendaryStatsDominance, stats.dominance],
        [words.legendaryStatsSpeed, stats.speed],
        [words.legendaryStatsSize, stats.size],
        [words.legendaryStatsIntelligence, stats.intelligence],
        [words.legendaryStatsRarity, stats.rarity]
    ] : [];
    const ecologyRows: Array<[string, string]> = catalogSeed ? [
        [words.legendaryHabitat, catalogSeed.captureSite],
        [words.legendaryDiet, catalogSeed.dietSummary],
        [words.legendaryPredators, catalogSeed.predatorsSummary],
        [words.legendarySleep, catalogSeed.sleepPattern],
        [words.legendaryLifespan, catalogSeed.lifespanEstimate]
    ] : [];
    // "Open full species page — stats, field guide, and lessons": the button, and what it opens.
    const [speciesLinkWords, speciesLinkNote] = words.legendarySpeciesLink.split(" — ");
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
            image: getAbsoluteAssetUrl(entry.featuredImage.src)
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
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="grid items-start gap-x-12 gap-y-4 md:grid-cols-2">
                <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 md:col-span-2 [&_a:hover]:text-white [&_a]:py-1">
                    <Link href={LEGENDARY_EARTH_BEASTS_PILLAR_PATH}>{words.legendaryName}</Link>
                </nav>
                {/* First in the page, second on the screen: the title is read before the photo. */}
                <div className="order-last flex flex-col items-start gap-3">
                    <h1 className="page-title">{entry.legendaryFormName}</h1>
                    <p className="max-w-xl text-lg leading-8 text-ink-200">{entry.quickAnswer}</p>
                    {species ? (
                        <p className="mt-2 text-sm text-ink-300">
                            <Link href={`/animals/${species.slug}`} className="btn btn-main">{speciesLinkWords}</Link>
                            <span className="mt-2 block">{speciesLinkNote}</span>
                        </p>
                    ) : null}
                    <dl className={`mt-2 w-full max-w-xl ${FACTS}`}>
                        <div><dt>{SHOWS_BATTLE_TIER ? words.legendaryFactTier : words.legendaryFactType}</dt><dd>{SHOWS_BATTLE_TIER ? `${entry.tier} · ${entry.legendaryType}` : entry.legendaryType}</dd></div>
                        <div><dt>{words.legendaryFactScientific}</dt><dd><i>{entry.scientificName}</i></dd></div>
                        <div><dt>{words.legendaryFactLandmark}</dt><dd>{catalogSeed?.captureSite ?? entry.captureSite}</dd></div>
                    </dl>
                </div>
                <figure>
                    <Image
                        src={entry.featuredImage.src}
                        alt={entry.featuredImage.alt}
                        width={entry.featuredImage.width}
                        height={entry.featuredImage.height}
                        priority
                        sizes="(min-width: 768px) 45vw, 100vw"
                        className="h-auto w-full rounded-control"
                    />
                    {entry.featuredImage.caption ? <figcaption className="mt-2 text-sm text-ink-300">{entry.featuredImage.caption}</figcaption> : null}
                </figure>
            </header>

            <section className="max-w-3xl">
                <h2 className="part-title">{words.legendaryPower}: {entry.power}</h2>
                <blockquote className="mt-4 text-[1.375rem] font-semibold leading-8 text-white md:text-2xl md:leading-9">{entry.lesson}</blockquote>
                <p className="mt-3 text-base leading-7 text-ink-300">{words.legendaryBestFor} {entry.bestFor.join(", ")}</p>
            </section>

            {captureRequirement || entry.respectfulCaptureNote ? (
                <section className="box max-w-3xl [&_h2]:part-title-sm [&_p+h2]:mt-5 [&_p]:mt-1 [&_p]:leading-7 [&_p]:text-ink-200">
                    {captureRequirement ? <><h2>{words.legendaryLandmarkOnly}</h2><p>{captureRequirement}</p></> : null}
                    {entry.respectfulCaptureNote ? <><h2>{words.legendaryRespectfulTitle}</h2><p>{entry.respectfulCaptureNote}</p></> : null}
                </section>
            ) : null}

            <section className="max-w-3xl">
                <h2 className="part-title">{entry.captureSite}</h2>
                {entry.placeStory.map((paragraph) => <p key={paragraph} className="mt-3 text-lg leading-8 text-ink-200">{paragraph}</p>)}
            </section>

            <section className="flex max-w-3xl flex-col gap-4 text-lg leading-8 text-ink-200">
                <div className="flex items-center gap-4">
                    {species ? (
                        <SpeciesPicture
                            slug={species.slug}
                            alt={fillTopics(words.legendaryArtworkAlt, {name: species.name})}
                            className="h-[96px] w-[96px] shrink-0 rounded-control bg-white/[0.06]"
                            sizes="96px"
                            imageClassName="object-contain p-2"
                        />
                    ) : null}
                    <h2 className="part-title min-w-0">{words.legendaryAnimalEyebrow}</h2>
                </div>
                <p>{catalogSeed?.speciesSpotlight ?? entry.quickAnswer}</p>
                {catalogSeed ? (
                    <p className="text-base leading-7 text-ink-300">
                        {fillTopics(words.legendaryBiology, {name: catalogSeed.biologyDisplayName, scientific: catalogSeed.scientificName})}
                    </p>
                ) : null}
            </section>

            {statRows.length > 0 ? (
                <section className="max-w-3xl">
                    <h2 className="part-title">{fillTopics(words.legendaryStatsTitle, {name: entry.legendaryFormName})}</h2>
                    <p className="part-intro">{words.legendaryStatsLabelDescription}</p>
                    <dl className="mt-4 flex flex-col gap-3 text-ink-100 [&>div]:grid [&>div]:grid-cols-[7rem_minmax(0,1fr)] [&>div]:items-center [&>div]:gap-4 [&_dd]:grid [&_dd]:grid-cols-[minmax(0,1fr)_2rem] [&_dd]:items-center [&_dd]:gap-3 [&_dd]:tabular-nums">
                        {statRows.map(([label, value]) => (
                            <div key={label}>
                                <dt>{label}</dt>
                                <dd><meter className="meter" min={0} max={100} value={value} aria-label={label}>{value}/100</meter> {value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ) : null}

            {catalogSeed ? (
                <section className="flex max-w-3xl flex-col gap-5 [&_h3]:part-title-sm [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-lg [&_ul]:leading-8 [&_ul]:text-ink-200">
                    <h2 className="part-title">{words.legendaryFieldGuideTitle}</h2>
                    <div>
                        <h3>{words.legendaryTraits}</h3>
                        <ul>{catalogSeed.signatureTraits.map((trait) => <li key={trait}>{trait}</li>)}</ul>
                    </div>
                    <div>
                        <h3>{words.legendaryFacts}</h3>
                        <ul>{catalogSeed.interestingFacts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
                    </div>
                    <dl className={FACTS}>
                        {ecologyRows.map(([label, value]) => <div key={label}><dt>{label.replace(/:$/, "")}</dt><dd>{value}</dd></div>)}
                    </dl>
                </section>
            ) : null}

            <div>
                {entry.faq.length > 0 ? <FaqList title={words.faq} items={entry.faq} /> : null}
                <div className="max-w-3xl">
                    <details className="fold">
                        <summary><h2>{words.legendaryPetrifiedTitle}</h2></summary>
                        <div>
                            <p>{fillTopics(words.legendaryPetrifiedOne, {form: entry.legendaryFormName})}</p>
                            <p className="mt-3">{fillTopics(words.legendaryPetrifiedTwo, {form: entry.legendaryFormName, display: entry.displayName, scientific: entry.scientificName})}</p>
                        </div>
                    </details>
                    {entry.sources.length > 0 ? (
                        <details className="fold">
                            <summary><h2>{words.legendarySources}</h2></summary>
                            <ul className="flex flex-col gap-2">
                                {entry.sources.map((source) => (
                                    <li key={source.href}><a href={source.href} target="_blank" rel="noopener noreferrer" className="link">{source.label}</a></li>
                                ))}
                            </ul>
                        </details>
                    ) : null}
                </div>
            </div>

            <section>
                {relatedEntries.length > 0 ? (
                    <>
                        <h2 className="part-title">{words.legendaryRelated}</h2>
                        <BeastTiles beasts={relatedEntries.map(toLegendaryBeastCard)} words={words} className="mt-5 sm:grid-cols-3 lg:grid-cols-5" />
                    </>
                ) : null}
                <p className="mt-6 max-w-3xl text-base leading-7 text-ink-200">
                    {words.legendaryPillarNote}{" "}
                    <Link href={LEGENDARY_EARTH_BEASTS_PILLAR_PATH} className="link">{words.legendaryPillarLink}</Link>
                </p>
                <p className="mt-3 text-sm text-ink-300">{fillTopics(words.legendaryUpdated, {date: formatDate(locale, entry.updatedAt || entry.publishedAt)})}</p>
            </section>
        </article>
    );
}
