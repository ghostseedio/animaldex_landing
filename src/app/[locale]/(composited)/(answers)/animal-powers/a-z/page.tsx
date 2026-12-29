import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {lessonIndex, publishedLessonCount} from "@/data/lesson-index";
import {localeConfig} from "@/i18n";
import {packNames} from "@/lib/compact-names";
import {englishOnlyLanguageAlternates} from "@/lib/content-metadata";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {withOgCard} from "@/lib/og/og-image";
import {breadcrumbJsonLd} from "@/lib/seo/structured-data";
import {getAbsoluteUrl, getMetadataLocale} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import LessonIndexList from "./lesson-index-list";

/**
 * /animal-powers/a-z: every published animal lesson as a plain link, one line each, and the place the hub's search box
 * goes to. English only, like the lessons: /id/animal-powers/a-z goes to this address (src/lib/english-detail-routes.ts).
 */
export const revalidate = 86400;

const INDEX_PATH = "/animal-powers/a-z";

export function generateStaticParams() {
    return [];
}

type LessonIndexPageProps = {
    params: {locale: string};
};

export function generateMetadata({params}: LessonIndexPageProps): Metadata {
    const words = hubIndexWords(params.locale);
    const count = publishedLessonCount.toLocaleString(params.locale);
    const title = fillHubIndex(words.lessonsIndexMetaTitle, {count});
    const description = fillHubIndex(words.lessonsIndexDescription, {count});
    // No plain-text copy to announce: the address looks like a lesson's, but only the lessons themselves have one.
    const {canonical, languages} = englishOnlyLanguageAlternates(INDEX_PATH);

    return withOgCard({
        title,
        description,
        alternates: {canonical, languages},
        openGraph: {type: "website", locale: getMetadataLocale(params.locale), title: `${title} | AnimalDex`, description, url: canonical}
    }, "Animal lessons on AnimalDex", "page", "animal-powers");
}

export default async function LessonIndexPage({params}: LessonIndexPageProps) {
    const locale = params.locale;
    const words = hubIndexWords(locale);
    const t = await getScopedTranslator(locale, "animalLessons");
    const lessons = await lessonIndex();
    const count = lessons.length.toLocaleString(locale);
    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: words.lessonsIndexTitle,
        description: fillHubIndex(words.lessonsIndexDescription, {count}),
        url: getAbsoluteUrl(localeConfig.defaultLocale, INDEX_PATH),
        inLanguage: locale,
        mainEntity: {"@type": "ItemList", numberOfItems: lessons.length}
    };
    const breadcrumbs = breadcrumbJsonLd(localeConfig.defaultLocale, [
        {name: "AnimalDex", path: "/"},
        {name: t("eyebrow"), path: "/animal-powers"},
        {name: words.lessonsIndexTitle, path: INDEX_PATH}
    ]);

    return (
        <div className="mx-auto w-full max-w-[92rem] px-4 pb-20 pt-10 md:px-8 md:pb-28 md:pt-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([schema, breadcrumbs])}} />
            <header className="max-w-[46rem]">
                <Link href="/animal-powers" className="text-xs font-bold uppercase tracking-[0.24em] text-primary-200 underline-offset-4 hover:underline">{t("eyebrow")}</Link>
                <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-white md:text-5xl">{words.lessonsIndexTitle}</h1>
                <p className="mt-3 text-base leading-7 text-ink-200 md:text-lg">{fillHubIndex(words.lessonsIndexIntro, {count})}</p>
            </header>
            <LessonIndexList
                animals={packNames(lessons.map(([slug, animal]) => [slug, animal] as const))}
                lessons={lessons.map(([, , lesson]) => lesson.replace(/\|/g, " ")).join("|")}
                path={INDEX_PATH}
                words={{
                    searchLabel: t("searchLabel"),
                    searchPlaceholder: t("searchPlaceholder"),
                    searchButton: t("searchButton"),
                    letters: words.lessonsIndexLetters,
                    found: words.lessonsIndexFound,
                    none: words.lessonsIndexNone
                }}
            />
        </div>
    );
}
