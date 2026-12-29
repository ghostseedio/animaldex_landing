import {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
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

/** Shown as cards; the animals after them are a list of names. */
const QUALITY_CARDS = 18;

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
    const appWords = appWordsOfQualityPage(principle.principleSlug);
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
        <section className="w-full max-w-[88rem] mx-auto px-4 md:px-8 py-16 md:py-24 flex flex-col gap-10">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([breadcrumbSchema])}}
            />
            <Link href="/qualities" className="text-primary-200 hover:text-primary-100 transition-colors w-fit" underline>
                {t("back")}
            </Link>

            <div className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <p className="text-primary-200 font-medium uppercase tracking-[0.18em] text-sm">{t("eyebrow")}</p>
                <h1 className="font-display font-bold text-5xl md:text-6xl text-white">{principle.principle}</h1>
                <p className="text-ink-200 text-lg md:text-xl">{about}</p>
                <p className="text-ink-300">{t("clusterIntro")}</p>
                {appWords.length > 0 ? <p className="text-ink-300">{t("appWords", {names: appWords.join(", ")})}</p> : null}
                <p className="text-ink-300">{t("speciesCount", {count: principle.speciesCount})}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                {speciesItems.map(({entry, lesson}, index) => {
                    const detailHref = isPublishedAnimalSlug(lesson.slug) ? `/animals/${lesson.slug}` : `/animal-powers/${lesson.slug}`;
                    const displayName = entry?.name ?? lesson.displayName;
                    const imageAlt = entry
                        ? getSpeciesImageAltText(entry, "thumbnail")
                        : `${lesson.displayName} animal lesson image on AnimalDex`;
                    const principleName = lesson.principleName;
                    const motto = lesson.shortMotto;
                    const coreLesson = lesson.coreLesson;
                    const biologicalBasis = lesson.biologicalBasis;

                    return (
                        <article
                            key={lesson.slug}
                            className="  border border-line-300 bg-surface-900/80 backdrop-blur p-5 flex flex-col gap-4"
                        >
                            <Link href={detailHref} className="block">
                                <SpeciesPicture
                                    slug={lesson.slug}
                                    alt={imageAlt}
                                    imageFile={lesson.imageFile}
                                    priority={index < 3}
                                    className="aspect-[4/3]  border border-line-300"
                                    sizes="(min-width: 1536px) 27vw, (min-width: 768px) 42vw, 100vw"
                                />
                            </Link>
                            <div className="flex flex-col gap-3">
                                <h2 className="font-display font-bold text-2xl text-white">{displayName}</h2>
                                <p className="text-primary-200 text-sm uppercase tracking-[0.16em]">
                                    {t("speciesPrincipleLabel")}: {principleName}
                                </p>
                                {motto ? <p className="text-primary-200">{motto}</p> : null}
                                <p className="text-ink-200">{coreLesson}</p>
                                {biologicalBasis ? <p className="text-ink-300 text-sm">{biologicalBasis}</p> : null}
                            </div>
                            <div className="flex flex-wrap gap-3 mt-auto">
                                {isPublishedAnimalSlug(lesson.slug) ? (
                                    <Link
                                        href={`/animals/${lesson.slug}`}
                                        underline
                                        className="text-primary-200 hover:text-primary-100 transition-colors"
                                    >
                                        {t("openAnimal")}
                                    </Link>
                                ) : null}
                                <Link
                                    href={`/animal-powers/${lesson.slug}`}
                                    underline
                                    className="text-primary-200 hover:text-primary-100 transition-colors"
                                >
                                    {t("openLesson")}
                                </Link>
                            </div>
                        </article>
                    );
                })}
            </div>

            {otherLessons.length > 0 ? (
                <section>
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{t("moreAnimals", {principle: principle.principle})}</h2>
                    <MoreAnimals animals={packNames(otherLessons.map((lesson) => [lesson.slug, lesson.displayName] as const))} />
                </section>
            ) : null}

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{t("relatedIndexesTitle")}</h2>
                <div className="flex flex-wrap gap-3">
                    <Link href="/animals" className="rounded-full border border-primary-500/30 px-3 py-1 text-primary-200 hover:text-primary-100">
                        {t("relatedSpecies")}
                    </Link>
                    <Link href="/animal-powers" className="rounded-full border border-primary-500/30 px-3 py-1 text-primary-200 hover:text-primary-100">
                        {t("relatedLessons")}
                    </Link>
                    <Link href="/animal-symbolism" className="rounded-full border border-primary-500/30 px-3 py-1 text-primary-200 hover:text-primary-100">
                        {t("relatedSymbolism")}
                    </Link>
                </div>
            </section>
        </section>
    );
}
