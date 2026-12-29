import {Metadata} from "next";
import {SHOWS_BATTLE_TIER_AND_POWER} from "@/lib/battle-visibility";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import LegendaryEarthBeastsHubGrid from "@/app/[locale]/(composited)/legendary-earth-beasts/_components/legendary-earth-beasts-hub-grid";
import {
    getLaunchPriorityLegendaryEarthBeasts,
    LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH,
    legendaryEarthBeastEntries
} from "@/data/legendary-earth-beasts";
import {contentThumb} from "@/data/content-thumbnails";
import {getSpeciesBySlug} from "@/data/species";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";
import {toLegendaryBeastCard} from "@/lib/legendary-beast-filters";
import {fillTopics, pageTopicsWords} from "@/lib/page-topics-words";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

type LegendaryEarthBeastsHubPageProps = {
    params: {
        locale: string;
    };
};

const hubFeaturedImage = legendaryEarthBeastEntries.find((beast) => beast.slug === "naga-snake")?.featuredImage || contentThumb("naga-snake");

export async function generateMetadata({params}: LegendaryEarthBeastsHubPageProps): Promise<Metadata> {
    const {locale} = params;
    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);

    return buildContentMetadata({
        locale,
        pathname: LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH,
        title: words.legendaryHubTitle,
        description: words.legendaryHubDescription,
        keywords: [
            "legendary earth beasts",
            "rocks that look like animals",
            "petrified animal rocks",
            "naga cave",
            "dragon head mountain",
            "elephant rock alula",
            "devils tower bear legend",
            "animal shaped rocks",
            "animaldex captures"
        ],
        featuredImage: hubFeaturedImage,
        publishedAt: "2026-07-06",
        updatedAt: "2026-07-06",
        tags: ["Legendary Earth Beasts", "Animal-Shaped Rocks", "AnimalDex"]
    });
}

export default async function LegendaryEarthBeastsHubPage({params}: LegendaryEarthBeastsHubPageProps) {
    const {locale} = params;
    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);
    const hubFaq = [1, 2, 3, 4, 5, 6].map((number) => ({
        question: words[`legendaryHubFaq${number}Q` as keyof typeof words],
        answer: words[`legendaryHubFaq${number}A` as keyof typeof words]
    }));
    const pageUrl = getAbsoluteUrl(locale, LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH);
    const launchBeasts = getLaunchPriorityLegendaryEarthBeasts(10);
    const linkedSpecies = Array.from(
        new Set(
            legendaryEarthBeastEntries
                .map((beast) => beast.speciesSlug)
                .filter((slug): slug is string => Boolean(slug))
        )
    )
        .map((slug) => getSpeciesBySlug(slug))
        .filter((entry): entry is NonNullable<ReturnType<typeof getSpeciesBySlug>> => Boolean(entry));

    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: words.legendaryHubTitle,
            description: words.legendaryHubDescription,
            url: pageUrl,
            inLanguage: locale
        },
        {
            "@context": "https://schema.org",
            "@type": "ItemList",
            itemListElement: legendaryEarthBeastEntries.map((beast, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: beast.legendaryFormName,
                url: getAbsoluteUrl(locale, `${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${beast.slug}`)
            }))
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: hubFaq.map((item) => ({
                "@type": "Question",
                name: item.question,
                acceptedAnswer: {
                    "@type": "Answer",
                    text: item.answer
                }
            }))
        }
    ];

    return (
        <article className="w-full max-w-[88rem] mx-auto px-4 md:px-8 py-16 md:py-24 flex flex-col gap-12">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="flex flex-col gap-6 text-center items-center max-w-5xl mx-auto">
                <p className="text-primary-200 font-medium uppercase tracking-[0.2em] text-sm">
                    {words.legendaryHubEyebrow}
                </p>
                <h1 className="font-display font-bold text-5xl md:text-6xl lg:text-7xl text-white leading-[0.95]">
                    {words.legendaryName}
                </h1>
                <p className="text-lg md:text-xl xl:text-2xl text-ink-200 leading-9">
                    {words.legendaryHubLead}
                </p>
            </header>

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4 max-w-5xl mx-auto w-full">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{SHOWS_BATTLE_TIER_AND_POWER ? words.legendaryHubRealTitleTier : words.legendaryHubRealTitle}</h2>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {words.legendaryHubRealBodyOne}
                </p>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {words.legendaryHubRealBodyTwo}
                </p>
            </section>

            <section className="flex flex-col gap-6">
                <div className="flex flex-col gap-3">
                    <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.legendaryHubAllTitle}</h2>
                    <p className="text-ink-300 text-lg md:text-xl max-w-4xl">
                        {words.legendaryHubAllNote}
                    </p>
                </div>
                <LegendaryEarthBeastsHubGrid beasts={legendaryEarthBeastEntries.map(toLegendaryBeastCard)} words={words} />
            </section>

            <section className="  border border-primary-500/30 bg-primary-900/10 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryHubPicksTitle}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {launchBeasts.map((beast, index) => (
                        <Link
                            key={beast.slug}
                            href={`${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${beast.slug}`}
                            className="rounded-2xl border border-line-300/80 bg-surface-900/70 px-4 py-4 hover:border-primary-500/40 transition-colors"
                        >
                            <span className="text-primary-200 text-xs uppercase tracking-[0.18em]">
                                {fillTopics(words.legendaryHubPickLabel, {number: index + 1})}
                            </span>
                            <span className="block font-display text-2xl font-bold text-white mt-1">
                                {beast.legendaryFormName}
                            </span>
                            <span className="block text-ink-300 mt-1">{beast.captureSite.split(",")[0]}</span>
                        </Link>
                    ))}
                </div>
            </section>

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-5">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryHubStartTitle}</h2>
                <p className="text-ink-200 text-lg md:text-xl leading-8 max-w-4xl">
                    {words.legendaryHubStartBody}
                </p>
                <div className="flex flex-wrap gap-3">
                    <Link
                        href="/capture-animals-app"
                        className="rounded-full border border-primary-500/40 bg-primary-500/10 px-5 py-3 text-primary-100 hover:bg-primary-500/20 transition-colors"
                    >
                        {words.legendaryHubCaptureApp}
                    </Link>
                    <Link
                        href="/best-animal-identification-app"
                        className="rounded-full border border-line-300 bg-surface-800/80 px-5 py-3 text-white hover:border-primary-500/30 transition-colors"
                    >
                        {words.legendaryHubIdApp}
                    </Link>
                </div>
                <StoreLinks variant="text" />
            </section>

            {linkedSpecies.length > 0 ? (
                <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.legendaryHubSpeciesTitle}</h2>
                    <p className="text-ink-200 text-lg md:text-xl">
                        {words.legendaryHubSpeciesBody}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {linkedSpecies.map((species) => (
                            <Link
                                key={species.slug}
                                href={`/animals/${species.slug}`}
                                className="rounded-full border border-primary-500/30 px-4 py-2 text-primary-200 hover:text-primary-100 text-sm"
                            >
                                {species.name}
                            </Link>
                        ))}
                    </div>
                </section>
            ) : null}

            <section id="faq" className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.faq}</h2>
                {hubFaq.map((item) => (
                    <div key={item.question} className="  border border-line-300/80 bg-surface-800/60 p-5">
                        <h3 className="text-white text-xl font-semibold">{item.question}</h3>
                        <p className="text-ink-200 text-base md:text-lg mt-2 leading-7">{item.answer}</p>
                    </div>
                ))}
            </section>
        </article>
    );
}
