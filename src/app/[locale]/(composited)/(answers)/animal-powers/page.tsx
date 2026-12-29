import {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import Link from "@/app/[locale]/_components/link";
import ExploreKnowledgeLinks from "@/app/[locale]/(composited)/_components/explore-knowledge-links";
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
    limit = 5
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
        uses: lesson.bestUseCases.slice(0, 2),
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
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/animal-powers")} as Record<string, string>)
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
    const principlesCount = new Set(lessons.map((lesson) => lesson.principleName)).size;
    const featuredCandidates = pickBySlugs(lessons, FEATURED_SLUGS);
    const featured = featuredCandidates[getDailyIndex(featuredCandidates.length)] || lessons[getDailyIndex(lessons.length)];
    const surpriseLesson = lessons[getDailyIndex(lessons.length, 19)] || featured;
    const popularLessons = pickBySlugs(lessons, POPULAR_SLUGS);
    const recentLessons = newestLessons(lessons, 3);
    const principleFrequency = lessons.reduce((counts, lesson) => counts.set(lesson.principleName, (counts.get(lesson.principleName) || 0) + 1), new Map<string, number>());
    const featuredPrinciple = Array.from(principleFrequency.entries()).sort((left, right) => right[1] - left[1])[0];
    const used = new Set<string>(featured ? [featured.slug] : []);
    const trendingLessons = popularLessons.filter((lesson) => !used.has(lesson.slug)).slice(0, 5);
    trendingLessons.forEach((lesson) => used.add(lesson.slug));
    const editorPicks = pickBySlugs(lessons, ["common-kingfisher", "dung-beetle", "fennec-fox", "rhinoceros-beetle", "rainbow-bee-eater"]).filter((lesson) => !used.has(lesson.slug));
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
        <div className="mx-auto w-full max-w-[92rem] px-4 pb-20 pt-10 md:px-8 md:pb-28 md:pt-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="max-w-[48rem]">
                <p className="text-xs font-bold uppercase tracking-[0.24em] text-primary-200">{t("eyebrow")}</p>
                <h1 className="mt-3 font-display text-4xl font-bold tracking-[-0.035em] text-white md:text-5xl">{t("title")}</h1>
                <p className="mt-5 text-sm font-semibold text-white">{t("lessonCount", {count: lessonCount})}</p>
            </header>

            <section className="mt-7 grid gap-3 sm:grid-cols-3">
                <div className="  border border-white/10 bg-white/[0.035] px-5 py-4"><strong className="block font-display text-2xl text-white">{lessonCount}</strong><span className="text-sm text-ink-300">{t("stats.animals")}</span></div>
                <div className="  border border-white/10 bg-white/[0.035] px-5 py-4"><strong className="block font-display text-2xl text-white">{principlesCount.toLocaleString(params.locale)}</strong><span className="text-sm text-ink-300">{t("stats.principles")}</span></div>
                <div className="  border border-white/10 bg-white/[0.035] px-5 py-4"><strong className="block font-display text-2xl text-white">100%</strong><span className="text-sm text-ink-300">{t("stats.biology")}</span></div>
            </section>

            {featured ? (
                <section className="relative mt-8 overflow-hidden  border border-white/10 light:border-line-200 bg-surface-900 shadow-2xl shadow-black/25 light:shadow-[0_24px_70px_rgba(12,26,17,0.08)]">
                    <SpeciesPicture
                        slug={featured.slug}
                        imageFile={featured.imageFile}
                        alt={getImageAlt(featured)}
                        priority
                        className="h-[24rem] w-full md:h-[34rem]"
                        sizes="(min-width: 1280px) 1400px, 100vw"
                        // Above the text on a phone; to the right of it from md up.
                        imageClassName="object-contain px-6 pb-64 pt-5 md:py-10 md:pl-[48%] md:pr-12"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/35 to-transparent light:from-surface-900 light:via-surface-900/60" />
                    <div className="absolute inset-x-0 bottom-0 max-w-3xl p-6 md:p-10">
                        <span className="rounded-full bg-primary-400 px-3 py-1 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-black">{t("featuredEyebrow")}</span>
                        <h2 className="mt-4 font-display text-4xl font-bold text-white md:text-6xl">{featured.displayName}</h2>
                        <p className="mt-3 text-xs font-bold uppercase tracking-[0.2em] text-primary-100">{t("learnLabel")} <AnimalPowerIcon svg={lessonIconSvg(icons, featured)} size="1.6em" gap="0.45em" />{featured.principleName}</p>
                        <p className="mt-3 line-clamp-2 max-w-2xl text-base leading-7 text-ink-100 md:text-lg">{featured.applicationExample || featured.coreLesson}</p>
                        <Link href={`/animal-powers/${featured.slug}`} className="mt-6 inline-flex rounded-full bg-white light:bg-primary-400 px-5 py-3 text-sm font-bold text-black transition hover:-translate-y-0.5 hover:bg-primary-100">{t("openLesson")} →</Link>
                    </div>
                </section>
            ) : null}

            <section className="mt-8">
                {/* A plain form: the list of every lesson finds the lines with this text (a-z/lesson-index-list.tsx). */}
                <form action={LESSON_INDEX_PATH} method="get" role="search" className="relative">
                    <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-xl text-ink-400" aria-hidden="true">⌕</span>
                    <input name="q" type="search" aria-label={t("searchLabel")} placeholder={t("searchPlaceholder")} className="h-16 w-full rounded-2xl border border-white/10 bg-white/[0.045] pl-14 pr-32 text-base text-white shadow-xl shadow-black/10 outline-none placeholder:text-ink-400 focus:border-primary-400/60 md:text-lg" />
                    <button type="submit" className="absolute right-2 top-2 h-12 rounded-xl bg-primary-400 px-6 text-sm font-bold text-black transition hover:bg-primary-300">{t("searchButton")}</button>
                </form>
                <nav aria-label={t("popularTagsLabel")} className="mt-3 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {themes.map((theme) => (
                        <Link key={theme.key} href={`/qualities/${theme.quality}`} className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm font-semibold text-ink-200 transition hover:border-white/25 hover:text-white"><span className="mr-2" aria-hidden="true">{theme.icon}</span>{t(`tags.${theme.key}`)}</Link>
                    ))}
                </nav>
            </section>

            <div className="mt-10 grid gap-12 xl:grid-cols-[minmax(0,1fr)_17rem]">
                <div>
                    <LessonCollections
                        collections={collections.map(({lessons: chosen, ...collection}) => ({...collection, lessons: chosen.map((lesson) => lessonCardRow(lesson, icons))}))}
                        readLabel={t("openLesson")}
                    />
                    <Link href={LESSON_INDEX_PATH} className="mt-12 inline-flex rounded-full bg-primary-400 px-5 py-3 text-sm font-bold text-black transition hover:bg-primary-300">
                        {fillHubIndex(words.lessonsIndexLink, {count: lessonCount})} →
                    </Link>
                </div>

                <aside className="hidden xl:block">
                    <div className="sticky top-24 space-y-7 border-l border-white/10 pl-6">
                        <div>
                            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("sidebar.trending")}</h2>
                            <ol className="mt-3 divide-y divide-white/10">{popularLessons.slice(0, 3).map((lesson, index) => <li key={lesson.slug}><Link href={`/animal-powers/${lesson.slug}`} className="flex gap-3 py-3 text-sm font-semibold text-ink-200 hover:text-primary-100"><span className="text-ink-500">0{index + 1}</span><span>{lesson.displayName}</span></Link></li>)}</ol>
                        </div>
                        <div>
                            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("sidebar.recent")}</h2>
                            <div className="mt-3 space-y-3">{recentLessons.map((lesson) => <Link key={lesson.slug} href={`/animal-powers/${lesson.slug}`} className="block text-sm font-semibold text-ink-200 hover:text-primary-100">{lesson.displayName}</Link>)}</div>
                        </div>
                        <div>
                            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("sidebar.mostViewed")}</h2>
                            <div className="mt-3 space-y-3">{popularLessons.slice(3, 6).map((lesson) => <Link key={lesson.slug} href={`/animal-powers/${lesson.slug}`} className="block text-sm font-semibold text-ink-200 hover:text-primary-100">{lesson.displayName}</Link>)}</div>
                        </div>
                        {featuredPrinciple ? <div className="  border border-primary-400/20 bg-primary-400/[0.06] p-4"><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary-200">{t("sidebar.featuredPrinciple")}</p><p className="mt-2 font-display text-xl font-bold text-white">{featuredPrinciple[0]}</p><p className="mt-1 text-sm text-ink-300">{t("sidebar.lessonCount", {count: featuredPrinciple[1]})}</p></div> : null}
                        {surpriseLesson ? <div><h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{t("sidebar.randomAnimal")}</h2><p className="mt-3 font-display text-xl font-bold text-white">{surpriseLesson.displayName}</p><p className="mt-1 text-sm text-ink-300"><AnimalPowerIcon svg={lessonIconSvg(icons, surpriseLesson)} className="text-primary-300" />{surpriseLesson.principleName}</p><Link href={`/animal-powers/${surpriseLesson.slug}`} className="mt-4 inline-flex rounded-full bg-primary-400 px-4 py-2 text-sm font-bold text-black">{t("sidebar.surpriseMe")} →</Link></div> : null}
                    </div>
                </aside>
            </div>

            <section className="mt-16  border border-white/10 bg-gradient-to-br from-white/[0.055] to-primary-400/[0.035] p-7 md:p-10">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary-200">{t("strategyEyebrow")}</p>
                <h2 className="mt-2 font-display text-3xl font-bold text-white">{t("strategyTitle")}</h2>
                <p className="mt-3 max-w-3xl text-ink-200">{t("strategyDescription")}</p>
                <Link href="/qualities" className="mt-5 inline-flex font-bold text-primary-200 hover:text-primary-100">{t("strategyLink")} →</Link>
            </section>

            <div className="mt-10">
                <ExploreKnowledgeLinks title={t("exploreTitle")} description={t("exploreDescription")} labels={{species: t("exploreSpecies"), lessons: t("exploreLessons"), symbolism: t("exploreSymbolism")}} />
            </div>
        </div>
    );
}
