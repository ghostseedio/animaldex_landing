import {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import {getSpeciesBySlug} from "@/data/species";
import {getSpeciesImageAltText} from "@/data/species-images";
import {getLocalPrincipleSlugs, getPublicPrincipleHubBySlug} from "@/data/species-behavior-lessons";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getAbsoluteUrl} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import {ogContentImage} from "@/lib/og/og-image";
import {packNames} from "@/lib/compact-names";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {appWordsOfQualityPage} from "@/lib/quality-pages";
import MoreAnimals from "./more-animals";

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    return getLocalPrincipleSlugs().flatMap((slug) => [
        {locale: "en", slug},
        {locale: "id", slug}
    ]);
}

type PrinciplePageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

/** Shown with a picture; the animals after them are a list of names. */
const QUALITY_CARDS = 18;

/** One animal: its picture leads to the animal, its words to the lesson. Said once, on the list. */
const animalsLook = [
    "mt-3 grid grid-cols-1 gap-x-8 md:grid-cols-2 xl:grid-cols-3 [&>li]:flex [&>li]:gap-4 [&>li]:border-t [&>li]:border-white/10 [&>li]:py-4",
    "[&_h2]:font-sans [&_h2]:text-[1.0625rem] [&_h2]:font-semibold [&_h2]:leading-[1.375rem] [&_h2]:text-white",
    "[&_p]:mt-1 [&_p]:text-[0.9375rem] [&_p]:leading-[1.375rem] [&_p]:text-ink-200 [&_p:last-child]:text-ink-300"
].join(" ");

export async function generateMetadata({params}: PrinciplePageProps): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "qualities");
    const principle = await getPublicPrincipleHubBySlug(params.slug);

    if (!principle) {
        return {};
    }

    const basePath = `/qualities/${principle.principleSlug}`;
    const firstAnimals = principle.lessons.slice(0, 4).map((lesson) => lesson.displayName).join(", ");
    const more = principle.lessons.length - 4;

    return buildContentMetadata({
        locale: params.locale,
        pathname: basePath,
        title: t("detailMetaTitle", {principle: principle.principle}),
        description: t("detailMetaDescription", {
            principle: principle.principle,
            animals: more > 0 ? t("andMore", {animals: firstAnimals, count: more}) : firstAnimals
        }),
        featuredImage: ogContentImage(`${principle.principle} quality animals on AnimalDex`, "power", principle.principleSlug),
        keywords: [
            `${principle.principle.toLowerCase()} animal meaning`,
            `${principle.principle.toLowerCase()} animal symbolism`,
            `${principle.principle.toLowerCase()} animal quality`,
            "biology-backed animal qualities"
        ]
    });
}

export default async function PrincipleDetailPage({params}: PrinciplePageProps) {
    const t = await getScopedTranslator(params.locale, "qualities");
    const principle = await getPublicPrincipleHubBySlug(params.slug);

    if (!principle) {
        notFound();
    }

    const aboutKey = `descriptions.${principle.principleSlug}`;
    const about = t(aboutKey) === aboutKey ? t("descriptionFallback", {principle: principle.principle.toLowerCase()}) : t(aboutKey);
    const appWords = appWordsOfQualityPage(principle.principleSlug, principle.principle);
    const otherLessons = principle.lessons.slice(QUALITY_CARDS);
    const speciesItems = principle.lessons.slice(0, QUALITY_CARDS).map((lesson) => ({
        entry: getSpeciesBySlug(lesson.slug),
        lesson
    }));
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {
                "@type": "ListItem",
                position: 1,
                name: "Home",
                item: getAbsoluteUrl(params.locale)
            },
            {
                "@type": "ListItem",
                position: 2,
                name: "Qualities",
                item: getAbsoluteUrl(params.locale, "/qualities")
            },
            {
                "@type": "ListItem",
                position: 3,
                name: principle.principle,
                item: getAbsoluteUrl(params.locale, `/qualities/${principle.principleSlug}`)
            }
        ]
    };

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([breadcrumbSchema])}}
            />

            <div>
                <header className="page-head">
                    <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 [&_a:hover]:text-white [&_a]:py-1">
                        <Link href="/qualities">{t("eyebrow")}</Link>
                    </nav>
                    <h1>{principle.principle}</h1>
                    <p>{about}</p>
                </header>
                <p className="label mt-8">{t("speciesCount", {count: principle.speciesCount})}</p>
                <ul className={animalsLook}>
                    {speciesItems.map(({entry, lesson}, index) => (
                        <li key={lesson.slug}>
                            <Link href={isPublishedAnimalSlug(lesson.slug) ? `/animals/${lesson.slug}` : `/animal-powers/${lesson.slug}`} className="shrink-0">
                                <SpeciesPicture
                                    slug={lesson.slug}
                                    alt={entry ? getSpeciesImageAltText(entry, "thumbnail") : `${lesson.displayName} animal lesson image on AnimalDex`}
                                    imageFile={lesson.imageFile}
                                    priority={index < 3}
                                    className="h-[96px] w-[96px] rounded-control bg-white/[0.06]"
                                    sizes="96px"
                                />
                            </Link>
                            <Link href={`/animal-powers/${lesson.slug}`} className="min-w-0 flex-1">
                                <h2>{entry?.name ?? lesson.displayName}</h2>
                                <p className="font-semibold !text-ink-100">{t("speciesPrincipleLabel")}: {lesson.principleName}</p>
                                {lesson.shortMotto ? <p>{lesson.shortMotto}</p> : null}
                                <p>{lesson.coreLesson}</p>
                                {lesson.biologicalBasis ? <p className="line-clamp-2 md:line-clamp-none">{lesson.biologicalBasis}</p> : null}
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>

            {otherLessons.length > 0 ? (
                <section>
                    <h2 className="part-title">{t("moreAnimals", {principle: principle.principle})}</h2>
                    <MoreAnimals animals={packNames(otherLessons.map((lesson) => [lesson.slug, lesson.displayName] as const))} />
                </section>
            ) : null}

            <div className="flex max-w-2xl flex-col gap-3 leading-7 text-ink-300">
                <p>{t("clusterIntro")}</p>
                {appWords.length > 0 ? <p>{t("appWords", {names: appWords.join(", ")})}</p> : null}
            </div>

            <NextLinks
                title={t("relatedIndexesTitle")}
                links={[
                    {href: "/animals", label: t("relatedSpecies")},
                    {href: "/animal-powers", label: t("relatedLessons")},
                    {href: "/animal-symbolism", label: t("relatedSymbolism")}
                ]}
            />
        </div>
    );
}
