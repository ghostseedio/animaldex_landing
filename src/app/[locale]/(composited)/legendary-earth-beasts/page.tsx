import {Metadata} from "next";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import LegendaryEarthBeastsHubGrid from "@/app/[locale]/(composited)/legendary-earth-beasts/_components/legendary-earth-beasts-hub-grid";
import {
    getLaunchPriorityLegendaryEarthBeasts,
    LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH,
    legendaryEarthBeastEntries
} from "@/data/legendary-earth-beasts";
import {contentThumb} from "@/data/content-thumbnails";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";
import {legendaryEarthBeastHubFilters, toLegendaryBeastCard, type LegendaryEarthBeastHubFilterId} from "@/lib/legendary-beast-filters";
import {pageTopicsWords, type PageTopicsWords} from "@/lib/page-topics-words";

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

/** The filter chip's words, by the filter's id (the data keeps the English label as a fallback). */
const FILTER_WORD_KEYS: Record<LegendaryEarthBeastHubFilterId, keyof PageTopicsWords> = {
    all: "legendaryFilterAll",
    mythic: "legendaryFilterMythic",
    geo: "legendaryFilterGeo",
    cultural: "legendaryFilterCultural",
    sacred: "legendaryFilterSacred",
    "dragon-serpent": "legendaryFilterDragonSerpent",
    "mammal-titans": "legendaryFilterMammalTitans",
    "ocean-beasts": "legendaryFilterOceanBeasts"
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
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <div className="flex flex-col gap-8 md:gap-10">
                <header className="page-head">
                    <h1>{words.legendaryName}</h1>
                    <p>{words.legendaryHubLead}</p>
                </header>
                <section>
                    <h2 className="part-title">{words.legendaryHubAllTitle}</h2>
                    <p id="beast-filters" className="part-intro">{words.legendaryHubAllNote}</p>
                    <LegendaryEarthBeastsHubGrid
                        beasts={legendaryEarthBeastEntries.map(toLegendaryBeastCard)}
                        filters={legendaryEarthBeastHubFilters.map(({id, label}) => ({id, label: words[FILTER_WORD_KEYS[id]] ?? label}))}
                        filtersNoteId="beast-filters"
                        showing={words.legendaryGridShowing}
                        words={{legendaryGridPower: words.legendaryGridPower, legendaryRespectful: words.legendaryRespectful, legendaryTypeTier: words.legendaryTypeTier}}
                    />
                </section>
            </div>

            {linkedSpecies.length > 0 ? (
                <section>
                    <h2 className="part-title">{words.legendaryHubSpeciesTitle}</h2>
                    <p className="part-intro">{words.legendaryHubSpeciesBody}</p>
                    <ul className="tiles tiles-small mt-5">
                        {linkedSpecies.map((species) => (
                            <li key={species.slug}>
                                <Link href={`/animals/${species.slug}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={speciesPictureSrc(species.slug)} alt="" width={128} height={128} loading="lazy" decoding="async" />
                                    <p>{species.name}</p>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            <div id="faq">
                <FaqList title={words.faq} items={hubFaq} />
                <div className="max-w-3xl">
                    <details className="fold">
                        <summary><h2>{SHOWS_BATTLE_TIER ? words.legendaryHubRealTitleTier : words.legendaryHubRealTitle}</h2></summary>
                        <div>
                            <p>{words.legendaryHubRealBodyOne}</p>
                            <p className="mt-3">{words.legendaryHubRealBodyTwo}</p>
                        </div>
                    </details>
                    <details className="fold">
                        <summary><h2>{words.legendaryHubPicksTitle}</h2></summary>
                        <ol className="list-decimal pl-6 [&_a:hover]:underline [&_a]:block [&_a]:py-1.5 [&_b]:font-semibold [&_b]:text-white">
                            {launchBeasts.map((beast) => (
                                <li key={beast.slug}>
                                    <Link href={`${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${beast.slug}`}><b>{beast.legendaryFormName}</b> {beast.captureSite.split(",")[0]}</Link>
                                </li>
                            ))}
                        </ol>
                    </details>
                </div>
            </div>

            <div>
                <NextLinks
                    title={words.legendaryHubStartTitle}
                    intro={words.legendaryHubStartBody}
                    links={[
                        {href: "/capture-animals-app", label: words.legendaryHubCaptureApp},
                        {href: "/best-animal-identification-app", label: words.legendaryHubIdApp}
                    ]}
                />
                <StoreLinks variant="text" className="-ml-4 !mt-4 !justify-start" />
            </div>
        </article>
    );
}
