import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import QualitiesLibraryClient, {
    PrincipleCategory,
    PrincipleLibraryItem
} from "@/app/[locale]/(composited)/qualities/qualities-library-client";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getQualityHubIndex} from "@/data/species-behavior-lessons";
import {buildContentMetadata} from "@/lib/content-metadata";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {ogContentImage} from "@/lib/og/og-image";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getAbsoluteUrl} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

type PrinciplesIndexPageProps = {
    params: {
        locale: string;
    };
};

/** The themes by the words in a quality's own name: read from all its animals' texts, nearly every quality was in the first three. */
const categorySignals: Array<[PrincipleCategory, RegExp]> = [
    ["focus", /focus|precision|timing|observation|decision|clarity|discipline|patience|strategy|execution|prioriti|deep work|consisten|preparation|long-term|efficien/],
    ["social", /social|teamwork|collaboration|communication|leadership|family|loyalty|service|coordination|signal/],
    ["survival", /survival|adapt|resilien|endurance|persistence|uncertain|instinct|recovery|sustainable|independence|wealth|night work/],
    ["movement", /movement|speed|agility|pacing|navigation|direction|momentum|energy|endurance|timing|execution/],
    ["protection", /protection|boundar|defen|safety|camouflage|stealth|caution|self-trust|cunning|signal/],
    ["learning", /learning|memory|wisdom|intelligence|pattern|observation|curiosity|intuition|mystery|long-term/],
    ["emotion", /emotion|healing|sensitivity|presence|calm|self-|stress|nervous|patience|family/],
    ["creativity", /creativ|transformation|innovation|cunning|craft|hidden power|mystery/]
];

function categoriesForQuality(quality: string): PrincipleCategory[] {
    const matches = categorySignals.filter(([, pattern]) => pattern.test(quality.toLowerCase())).map(([category]) => category);
    return matches.length > 0 ? matches : ["survival"];
}

const examplePrinciples = [
    {slug: "barn-owl", animal: "Owl", principle: "Precision", lessonKey: "owl"},
    {slug: "wolf", animal: "Wolf", principle: "Teamwork", lessonKey: "wolf"},
    {slug: "elephant", animal: "Elephant", principle: "Memory", lessonKey: "elephant"},
    {slug: "spider", animal: "Spider", principle: "Patience", lessonKey: "spider"},
    {slug: "great-white-shark", animal: "Shark", principle: "Momentum", lessonKey: "shark"},
    {slug: "cat", animal: "Cat", principle: "Boundaries", lessonKey: "cat"},
    {slug: "dog", animal: "Dog", principle: "Loyalty", lessonKey: "dog"},
    {slug: "weasel", animal: "Weasel", principle: "Distraction", lessonKey: "weasel"},
    {slug: "honey-bee", animal: "Bee", principle: "Service", lessonKey: "bee"},
    {slug: "gorilla", animal: "Gorilla", principle: "Presence", lessonKey: "gorilla"}
];

export async function generateMetadata({params}: PrinciplesIndexPageProps): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "qualities");
    const title = t("metaTitle");
    const metadata = buildContentMetadata({
        locale: params.locale,
        pathname: "/qualities",
        title,
        description: t("metaDescription"),
        featuredImage: ogContentImage("Animal qualities on AnimalDex", "page", "qualities"),
        keywords: [
            "animal qualities",
            "animal survival strategies",
            "qualities from animal behavior",
            "animal teamwork memory precision",
            "biology-backed animal qualities"
        ]
    });

    return {...metadata, title: {absolute: title}};
}

export default async function PrinciplesIndexPage({params}: PrinciplesIndexPageProps) {
    const t = await getScopedTranslator(params.locale, "qualities");
    // Only the qualities that have a page, each with the animals and the number its page has.
    const principles = getQualityHubIndex();
    // The animal in a quality's picture: the one the examples below name, else its first animal that no picture shows yet.
    const shownAnimals = new Set<string>();

    // Everything in here is written into the page once more for the browser, so each item holds what its card shows and
    // its filters read, no more.
    const libraryItems: PrincipleLibraryItem[] = principles.map((principle) => {
        const descriptionKey = `descriptions.${principle.principleSlug}`;
        const translatedDescription = t(descriptionKey);
        const description = translatedDescription === descriptionKey
            ? t("descriptionFallback", {principle: principle.principle.toLowerCase()})
            : translatedDescription;
        const previewAnimals = principle.lessons.slice(0, 4).map((lesson) => getSpeciesBySlug(lesson.slug)?.name ?? lesson.displayName);
        const example = examplePrinciples.find((item) => item.principle.toLowerCase() === principle.principleSlug);
        const pictured = principle.lessons.find((lesson) => lesson.slug === example?.slug)
            ?? principle.lessons.find((lesson) => !shownAnimals.has(lesson.slug))
            ?? principle.lessons[0];
        shownAnimals.add(pictured.slug);
        const subPrinciples = Array.from(new Set(principle.lessons.map((lesson) => lesson.principleName)))
            .sort((left, right) => left.localeCompare(right));

        return {
            principle: principle.principle,
            principleSlug: principle.principleSlug,
            description,
            linkedAnimalCount: principle.speciesCount,
            categories: categoriesForQuality(principle.principle),
            picture: {src: speciesPictureSrc(pictured.slug), alt: getSpeciesBySlug(pictured.slug)?.name ?? pictured.displayName},
            previewAnimals,
            subPrinciples
        };
    });

    const faqItems = [1, 2, 3, 4, 5, 6].map((number) => ({
        question: t(`faq.${number}.question`),
        answer: t(`faq.${number}.answer`)
    }));
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {
                "@type": "ListItem",
                position: 1,
                name: t("breadcrumbWisdom"),
                item: getAbsoluteUrl(params.locale, "/animal-wisdom")
            },
            {
                "@type": "ListItem",
                position: 2,
                name: t("eyebrow"),
                item: getAbsoluteUrl(params.locale, "/qualities")
            }
        ]
    };
    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: getAbsoluteUrl(params.locale, "/qualities"),
        hasPart: principles.map((principle) => ({
            "@type": "CollectionPage",
            name: principle.principle,
            url: getAbsoluteUrl(params.locale, `/qualities/${principle.principleSlug}`),
            mainEntity: {"@type": "ItemList", numberOfItems: principle.speciesCount}
        }))
    };
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqItems.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {"@type": "Answer", text: item.answer}
        }))
    };

    const clientLabels = {
        searchLabel: t("searchLabel"),
        searchPlaceholder: t("searchPlaceholder"),
        categoryLabel: t("categoryLabel"),
        all: t("filterAll"),
        categories: {
            focus: t("categories.focus"),
            social: t("categories.social"),
            survival: t("categories.survival"),
            movement: t("categories.movement"),
            protection: t("categories.protection"),
            learning: t("categories.learning"),
            emotion: t("categories.emotion"),
            creativity: t("categories.creativity")
        },
        featuredTitle: t("featuredTitle"),
        featuredDescription: t("featuredDescription"),
        allTitle: t("allTitle"),
        allDescription: t("allDescription"),
        resultsCount: t("resultsCount"),
        linkedAnimals: t("linkedAnimals"),
        noResultsTitle: t("noResultsTitle"),
        noResultsDescription: t("noResultsDescription"),
        clearFilters: t("clearFilters"),
        indexTitle: fillHubIndex(hubIndexWords(params.locale).qualitiesIndexTitle, {count: principles.length})
    };

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, faqSchema, breadcrumbSchema])}}
            />

            <div className="flex flex-col gap-6">
                <header className="page-head">
                    <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 [&_a:hover]:text-white [&_a]:py-1">
                        <Link href="/animal-wisdom">{t("breadcrumbWisdom")}</Link>
                    </nav>
                    <h1>{t("title")}</h1>
                    <p>{t("description")}</p>
                </header>
                <div id="principle-library" className="scroll-mt-28">
                    <QualitiesLibraryClient items={libraryItems} labels={clientLabels} />
                </div>
            </div>

            <section>
                <h2 className="part-title">{t("examplesTitle")}</h2>
                <ul className="picks mt-4 [&_h3+p]:text-ink-100">
                    {examplePrinciples.map((example) => {
                        const species = getSpeciesBySlug(example.slug);
                        const row = (
                            <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={speciesPictureSrc(example.slug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                                <div>
                                    <h3>{species?.name ?? example.animal}</h3>
                                    <p>{example.principle}</p>
                                    <p>{t(`exampleLessons.${example.lessonKey}`)}</p>
                                </div>
                            </>
                        );
                        return <li key={example.animal}>{species ? <Link href={`/animals/${originalAnimalSlug(species.slug)}`}>{row}</Link> : <div className="flex min-h-[5.5rem] items-center gap-4 py-3">{row}</div>}</li>;
                    })}
                </ul>
            </section>

            <div>
                <FaqList title={t("faqTitle")} items={faqItems} />
                <div className="max-w-3xl">
                    <details className="fold">
                        <summary><h2>{t("explainerTitle")}</h2></summary>
                        <div className="flex flex-col gap-3">
                            <p>{t("explainerBody")}</p>
                            <p>{t("descriptionSecondLine")}</p>
                        </div>
                    </details>
                    <details className="fold">
                        <summary><h2>{t("whyTitle")}</h2></summary>
                        <p>{t("whyBody")}</p>
                    </details>
                </div>
            </div>

            <NextLinks
                title={t("relatedTitle")}
                intro={t("relatedDescription")}
                links={[
                    {href: "/animal-powers", label: t("relatedLessons"), note: t("relatedLessonsDescription")},
                    {href: "/animal-symbolism", label: t("relatedSymbolism"), note: t("relatedSymbolismDescription")},
                    {href: "/animal-wisdom", label: t("animalWisdom"), note: t("animalWisdomDescription")},
                    {href: "/animals", label: t("animalEncyclopedia"), note: t("animalEncyclopediaDescription")}
                ]}
            />

            <section className="max-w-3xl">
                <h2 className="part-title">{t("ctaTitle")}</h2>
                <p className="part-intro">{t("ctaDescription")}</p>
                <StoreLinks className="!mt-5 !justify-start" />
            </section>
        </div>
    );
}
