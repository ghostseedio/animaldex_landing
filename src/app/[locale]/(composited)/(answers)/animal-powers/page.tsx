import {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import Link from "@/app/[locale]/_components/link";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import {newestLessons, publishedLessons} from "@/data/lesson-index";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getLocalPrincipleSlugs, SpeciesBehaviorLesson} from "@/data/species-behavior-lessons";
import {getSpeciesBySlug} from "@/data/species";
import {getSpeciesImageAltText} from "@/data/species-images";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {withOgCard} from "@/lib/og/og-image";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";
import {type AnimalPowerIconIndex, fetchAnimalPowerIconIndex, resolveAnimalPowerIcon} from "@/lib/animal-power-icons-server";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import LessonCollections, {type LessonCardRow} from "./lesson-cards";

export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

type AnimalLessonsPageProps = {
    params: {locale: string};
};

type LessonCollection = {
    key: string;
    title: string;
    description: string;
    lessons: SpeciesBehaviorLesson[];
};

/** Every lesson as one line each. English only, like the lessons. */
const LESSON_INDEX_PATH = "/animal-powers/a-z";
const FEATURED_SLUGS = ["common-kingfisher", "octopus", "wolf", "honey-bee", "elephant", "barn-owl", "red-fox"];
const POPULAR_SLUGS = ["wolf", "barn-owl", "red-fox", "elephant", "octopus", "honey-bee", "common-kingfisher"];
/** The themes that have a page of their own among the qualities, by the name of that page. */
const THEMES = [
    {key: "leadership", icon: "🦁", quality: "leadership"},
    {key: "wisdom", icon: "🦉", quality: "wisdom"},
    {key: "teamwork", icon: "🐜", quality: "teamwork"},
    {key: "adaptation", icon: "🦎", quality: "adaptability"},
    {key: "focus", icon: "🦅", quality: "focus"},
    {key: "intelligence", icon: "🐙", quality: "intelligence"},
    {key: "cooperation", icon: "🐝", quality: "collaboration"},
    {key: "patience", icon: "🐢", quality: "patience"}
] as const;

const COLLECTION_PATTERNS = {
    leadership: /leadership|lead|authority|confidence|command|protect the group|decisive/,
    survival: /survival|resilien|endurance|danger|defen|protect|persist|risk/,
    engineering: /engineer|build|structure|design|architecture|tool|construct|system/
};

function lessonText(lesson: SpeciesBehaviorLesson) {
    return [
        lesson.displayName,
        lesson.slug,
        lesson.principleName,
        lesson.principleExpression,
        lesson.coreLesson,
        lesson.biologicalBasis,
        lesson.shortMotto,
        lesson.applicationExample,
        ...lesson.bestUseCases
    ].filter(Boolean).join(" ").toLowerCase();
}

function scoreLesson(lesson: SpeciesBehaviorLesson, pattern: RegExp) {
    const text = lessonText(lesson);
    const matches = text.match(new RegExp(pattern.source, "g"));
    return (matches?.length || 0) * 10 + lesson.bestUseCases.length + (lesson.applicationExample ? 2 : 0);
}

function getDailyIndex(length: number, offset = 0) {
    if (!length) return 0;
    const now = new Date();
    const day = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86_400_000);
    return (day + offset) % length;
}

function getImageAlt(lesson: SpeciesBehaviorLesson) {
    const species = getSpeciesBySlug(lesson.slug);
    return species ? getSpeciesImageAltText(species, "thumbnail") : `${lesson.displayName} animal lesson on AnimalDex`;
}

/** The lesson's Power icon: by the name this page shows, then by its species. */
function lessonIconSvg(icons: AnimalPowerIconIndex, lesson: SpeciesBehaviorLesson) {
    return resolveAnimalPowerIcon(icons, {
        principleName: lesson.principleName,
        speciesProfileId: getSpeciesBySlug(lesson.slug)?.speciesProfileId
    });
}

function pickBySlugs(lessons: SpeciesBehaviorLesson[], slugs: string[]) {
    return slugs.map((slug) => lessons.find((lesson) => lesson.slug === slug)).filter((lesson): lesson is SpeciesBehaviorLesson => Boolean(lesson));
}

function pickCollectionLessons(
    lessons: SpeciesBehaviorLesson[],
    used: Set<string>,
    pattern: RegExp,
    limit = 6
) {
    const selected = lessons
        .map((lesson) => ({lesson, score: scoreLesson(lesson, pattern)}))
        .filter(({lesson, score}) => score > lesson.bestUseCases.length && !used.has(lesson.slug))
        .sort((left, right) => right.score - left.score || left.lesson.displayName.localeCompare(right.lesson.displayName))
        .slice(0, limit)
        .map(({lesson}) => lesson);
    selected.forEach((lesson) => used.add(lesson.slug));
    return selected;
}

function lessonCardRow(lesson: SpeciesBehaviorLesson, icons: AnimalPowerIconIndex): LessonCardRow {
    const icon = lessonIconSvg(icons, lesson);
    return {
        slug: lesson.slug,
        name: lesson.displayName,
        principle: lesson.principleName,
        line: lesson.shortMotto || lesson.coreLesson,
        picture: speciesPictureSrc(lesson.slug),
        alt: getImageAlt(lesson),
        ...(icon ? {icon} : {})
    };
}

export async function generateMetadata({params}: AnimalLessonsPageProps): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "animalLessons");
    const pageDescription = t("metaDescription");
    return withOgCard({
        title: templateSafeTitle(t("metaTitle")),
        description: pageDescription,
        keywords: ["animal lessons", "lessons from animals", "animal behavior lessons", "biology backed animal lessons"],
        alternates: {
            canonical: getLocalePath(params.locale, "/animal-powers"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/animal-powers");
                return acc;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/animal-powers")} as Record<string, string>),
            types: params.locale === localeConfig.defaultLocale ? markdownAlternateTypes("/animal-powers") : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(params.locale),
            title: t("metaTitle"),
            description: pageDescription,
            url: getLocalePath(params.locale, "/animal-powers")
        }
    }, "Animal lessons on AnimalDex", "page", "animal-powers");
}

export default async function AnimalLessonsPage({params}: AnimalLessonsPageProps) {
    const t = await getScopedTranslator(params.locale, "animalLessons");
    // From the files in the repository, as the lesson pages: here and there an animal has the same lesson, on the first day of a release too.
    const lessons = await publishedLessons();
    const lessonCount = lessons.length.toLocaleString(params.locale);
    const icons = await fetchAnimalPowerIconIndex({revalidate});
    const servedQualities = new Set(getLocalPrincipleSlugs());
    const themes = THEMES.filter((theme) => servedQualities.has(theme.quality));
    const words = hubIndexWords(params.locale);
    const featuredCandidates = pickBySlugs(lessons, FEATURED_SLUGS);
    const featured = featuredCandidates[getDailyIndex(featuredCandidates.length)] || lessons[getDailyIndex(lessons.length)];
    const surpriseLesson = lessons[getDailyIndex(lessons.length, 19)] || featured;
    const popularLessons = pickBySlugs(lessons, POPULAR_SLUGS);
    const recentLessons = newestLessons(lessons, 3);
    const used = new Set<string>(featured ? [featured.slug] : []);
    const trendingLessons = popularLessons.filter((lesson) => !used.has(lesson.slug)).slice(0, 6);
    trendingLessons.forEach((lesson) => used.add(lesson.slug));
    const editorPicks = pickBySlugs(lessons, ["common-kingfisher", "dung-beetle", "fennec-fox", "rhinoceros-beetle", "rainbow-bee-eater", "emperor-penguin"]).filter((lesson) => !used.has(lesson.slug));
    editorPicks.forEach((lesson) => used.add(lesson.slug));
    const collections: LessonCollection[] = [
        {key: "trending", title: t("collections.trending.title"), description: t("collections.trending.description"), lessons: trendingLessons},
        {key: "editors", title: t("collections.editors.title"), description: t("collections.editors.description"), lessons: editorPicks},
        {key: "practical", title: t("collections.practical.title"), description: t("collections.practical.description"), lessons: pickCollectionLessons(lessons, used, /practical|daily|decision|work|planning|focus|patience|adapt|communicat/)},
        {key: "leadership", title: t("collections.leadership.title"), description: t("collections.leadership.description"), lessons: pickCollectionLessons(lessons, used, COLLECTION_PATTERNS.leadership)},
        {key: "problemSolving", title: t("collections.problemSolving.title"), description: t("collections.problemSolving.description"), lessons: pickCollectionLessons(lessons, used, /problem.solv|intelligen|strategy|creative|tool|learning|resourceful/)},
        {key: "engineering", title: t("collections.engineering.title"), description: t("collections.engineering.description"), lessons: pickCollectionLessons(lessons, used, COLLECTION_PATTERNS.engineering)},
        {key: "communication", title: t("collections.communication.title"), description: t("collections.communication.description"), lessons: pickCollectionLessons(lessons, used, /communicat|signal|social|cooperat|team|community/)},
        {key: "survival", title: t("collections.survival.title"), description: t("collections.survival.description"), lessons: pickCollectionLessons(lessons, used, COLLECTION_PATTERNS.survival)},
        {key: "family", title: t("collections.family.title"), description: t("collections.family.description"), lessons: pickCollectionLessons(lessons, used, /parent|child|young|family|teach|nurtur|care|protect the group/)},
        {key: "surprising", title: t("collections.surprising.title"), description: t("collections.surprising.description"), lessons: pickCollectionLessons(lessons, used, /unexpected|surpris|unusual|remarkable|hidden|ingenious|specialized/)}
    ];
    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: getAbsoluteUrl(params.locale, "/animal-powers"),
        mainEntity: {"@type": "ItemList", numberOfItems: lessons.length},
        hasPart: collections.flatMap((collection) => collection.lessons).map((lesson) => ({"@type": "Article", headline: t("detailHeroTitle", {animal: lesson.displayName}), description: lesson.coreLesson, url: getAbsoluteUrl(params.locale, `/animal-powers/${lesson.slug}`) }))
    };

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <div className="flex flex-col gap-6">
                <header className="page-head">
                    <h1>{t("title")}</h1>
                    <p>{t("description")}</p>
                </header>
                {/* A plain form: the list of every lesson finds the lines with this text (a-z/lesson-index-list.tsx). */}
                <form action={LESSON_INDEX_PATH} method="get" role="search" toolname="search_animal_lessons" tooldescription="Search every animal lesson on AnimalDex by animal or by lesson" className="flex max-w-3xl gap-2">
                    <input name="q" type="search" aria-label={t("searchLabel")} placeholder={t("searchPlaceholder")} toolparamdescription="An animal or a lesson, such as wolf or patience" className="field min-w-0 flex-1" />
                    <button type="submit" className="btn btn-main">{t("searchButton")}</button>
                </form>
                <nav aria-label={t("popularTagsLabel")} className="flex flex-wrap gap-2">
                    {themes.map((theme) => (
                        <Link key={theme.key} href={`/qualities/${theme.quality}`} className="chip chip-link"><span aria-hidden="true">{theme.icon}</span>{t(`tags.${theme.key}`)}</Link>
                    ))}
                </nav>
            </div>

            {/* The lesson of the day, with its animal. */}
            {featured ? (
                <section className="grid items-center gap-x-12 gap-y-6 md:grid-cols-2">
                    <Link href={`/animal-powers/${featured.slug}`} tabIndex={-1} aria-hidden="true" className="block">
                        <SpeciesPicture
                            slug={featured.slug}
                            imageFile={featured.imageFile}
                            alt={getImageAlt(featured)}
                            priority
                            className="aspect-[4/3] w-full rounded-control bg-white/[0.06]"
                            sizes="(min-width: 768px) 45vw, 100vw"
                            imageClassName="object-contain p-6"
                        />
                    </Link>
                    <div className="flex flex-col items-start gap-3">
                        <h2 className="page-title">{featured.displayName}</h2>
                        <p className="text-xl font-semibold text-white"><AnimalPowerIcon svg={lessonIconSvg(icons, featured)} size="1.3em" gap="0.4em" />{featured.principleName}</p>
                        <p className="max-w-xl text-lg leading-8 text-ink-200">{featured.applicationExample || featured.coreLesson}</p>
                        <Link href={`/animal-powers/${featured.slug}`} className="btn btn-second mt-2">{t("openLesson")}</Link>
                    </div>
                </section>
            ) : null}

            <LessonCollections
                collections={[...collections, {key: "recent", title: t("sidebar.recent"), description: "", lessons: recentLessons}]
                    .map(({lessons: chosen, ...collection}) => ({...collection, lessons: chosen.map((lesson) => lessonCardRow(lesson, icons))}))}
            />

            <div className="flex flex-wrap gap-2">
                <Link href={LESSON_INDEX_PATH} className="btn btn-main">{fillHubIndex(words.lessonsIndexLink, {count: lessonCount})}</Link>
                {surpriseLesson ? <Link href={`/animal-powers/${surpriseLesson.slug}`} className="btn btn-second">{t("sidebar.surpriseMe")}</Link> : null}
            </div>

            <NextLinks
                title={t("exploreTitle")}
                intro={t("exploreDescription")}
                links={[
                    {href: "/qualities", label: t("strategyLink"), note: t("strategyDescription")},
                    {href: "/animals", label: t("exploreSpecies")},
                    {href: "/animal-symbolism", label: t("exploreSymbolism")}
                ]}
            />
        </div>
    );
}
