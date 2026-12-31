import {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import {publishedLessonCount} from "@/data/lesson-index";
import {getBehaviorLessonBySlug} from "@/data/species-behavior-lessons";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getBlogCards} from "@/lib/admin-content";
import {fetchAnimalCase} from "@/lib/animal-cases-server";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale, getSiteUrl} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {withOgCard} from "@/lib/og/og-image";

type AnimalSymbolismPageProps = {
    params: {
        locale: string;
    };
};

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

/** Every lesson as one line each, and where the search box leads. English only, like the lessons. */
const LESSON_INDEX_PATH = "/animal-powers/a-z";
/** Well-known animals whose lesson page tells what people have believed about them. The ones with a guide are in the list of guides. */
const TOLD_ANIMALS = [
    "northern-cardinal", "american-robin", "carrion-crow", "barn-owl", "mourning-dove", "eurasian-magpie",
    "mute-swan", "indian-peafowl", "great-white-pelican", "domestic-goose", "domestic-chicken", "wild-turkey",
    "white-tailed-deer", "red-squirrel", "european-rabbit", "domestic-dog", "domestic-horse", "domestic-cattle",
    "domestic-goat", "domestic-sheep", "asian-elephant", "bengal-tiger", "koi", "komodo-dragon",
    "western-honey-bee", "ladybug", "praying-mantis", "orb-weaver-spider", "snail", "common-house-gecko"
];

/** Each with a line from what people have told about it: "The night the dogs said nothing". */
async function readToldAnimals() {
    const animals = await Promise.all(TOLD_ANIMALS.map(async (slug) => {
        const [lesson, animalCase] = await Promise.all([getBehaviorLessonBySlug(slug), fetchAnimalCase(slug, {revalidate})]);
        const told = animalCase?.story.find((part) => part.key === "beliefs")?.title ?? animalCase?.parts.find((part) => part.key === "beliefs")?.blocks[0]?.clue;
        return lesson ? {slug, name: lesson.displayName, line: told ?? lesson.principleName} : null;
    }));
    return animals.flatMap((animal) => animal ?? []);
}

/** "Fox Symbolism: Clever Adaptation…": the animal first, and what it stands for after it in a quieter voice. */
function GuideTitle({title}: {title: string}) {
    const end = title.indexOf(": ");
    return <h3>{end > 0 ? <>{title.slice(0, end)}<i>: </i><span>{title.slice(end + 2)}</span></> : title}</h3>;
}

function getAnimalSymbolismPath(locale: string) {
    return locale === localeConfig.defaultLocale ? "/animal-symbolism" : getLocalePath(locale, "/animal-symbolism");
}

function getAnimalSymbolismUrl(locale: string) {
    return new URL(getAnimalSymbolismPath(locale), getSiteUrl()).toString();
}

export async function generateMetadata({params}: AnimalSymbolismPageProps): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "animalSymbolism");
    const canonicalUrl = getAnimalSymbolismPath(params.locale);

    return withOgCard({
        title: templateSafeTitle(t("metaTitle")),
        description: t("metaDescription"),
        keywords: ["animal symbolism", "what does an animal symbolize", "biology backed symbolism", "animal archetype meaning"],
        alternates: {
            canonical: canonicalUrl,
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getAnimalSymbolismPath(localeItem);
                return acc;
            }, {"x-default": "/animal-symbolism"} as Record<string, string>)
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(params.locale),
            title: t("metaTitle"),
            description: t("metaDescription"),
            url: canonicalUrl
        }
    }, "Animal symbolism on AnimalDex", "page", "animal-symbolism");
}

export default async function AnimalSymbolismPage({params}: AnimalSymbolismPageProps) {
    const t = await getScopedTranslator(params.locale, "animalSymbolism");
    const lessonWords = await getScopedTranslator(params.locale, "animalLessons");
    const symbolismPosts = (await getBlogCards()).filter((post) => post.slug.endsWith("-symbolism"));
    const toldAnimals = await readToldAnimals();
    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: getAnimalSymbolismUrl(params.locale),
        // The guides' descriptions and pictures are on the page, and in each guide's own data.
        hasPart: symbolismPosts.map((post) => ({
            "@type": "BlogPosting",
            headline: post.title,
            url: getAbsoluteUrl(params.locale, `/blog/${post.slug}`),
            datePublished: post.publishedAt,
            dateModified: post.updatedAt
        }))
    };

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([schema])}} />

            <header className="page-head">
                <h1>{t("title")}</h1>
                <p>{t("description")}</p>
            </header>

            <section>
                <h2 className="part-title">{t("guidesTitle")}</h2>
                {/* A guide's own line says the same as its title, so a phone shows the title only. */}
                <ul className="tiles tiles-photo mt-5 [&_h3>i]:sr-only [&_h3>span]:block [&_h3>span]:text-[0.9375rem] [&_h3>span]:font-normal [&_h3>span]:leading-5 [&_h3>span]:text-ink-200 [&_p]:hidden md:[&_p]:line-clamp-3">
                    {symbolismPosts.map((post, index) => (
                        <li key={post.slug}>
                            <Link href={`/blog/${post.slug}`}>
                                {/* A tile's width, so the picture comes in two sizes (one, and one for sharp screens), not in eight. */}
                                <Image src={post.featuredImage.src} alt={post.featuredImage.alt} width={224} height={168} priority={index < 2} />
                                <GuideTitle title={post.title} />
                                <p>{post.description}</p>
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>

            <section id="your-animal" className="scroll-mt-24">
                <h2 className="part-title">{t("yourAnimalTitle")}</h2>
                <p className="part-intro">{t("yourAnimalDescription")}</p>
                {/* A plain form: the list of every lesson finds the lines with this text (animal-powers/a-z). */}
                <form action={LESSON_INDEX_PATH} method="get" role="search" className="mt-5 flex max-w-3xl gap-2">
                    <input name="q" type="search" aria-label={lessonWords("searchLabel")} placeholder={t("yourAnimalPlaceholder")} className="field min-w-0 flex-1" />
                    <button type="submit" className="btn btn-main">{lessonWords("searchButton")}</button>
                </form>
                <ul className="picks mt-6">
                    {toldAnimals.map((animal) => (
                        <li key={animal.slug}>
                            <Link href={`/animal-powers/${animal.slug}#symbolism`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img loading="lazy" decoding="async" src={speciesPictureSrc(animal.slug)} alt="" width={64} height={64} />
                                <div>
                                    <h3>{animal.name}</h3>
                                    <p>{animal.line}</p>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
                <Link href={LESSON_INDEX_PATH} className="btn btn-second mt-6">
                    {fillHubIndex(hubIndexWords(params.locale).lessonsIndexLink, {count: publishedLessonCount.toLocaleString(params.locale)})}
                </Link>
            </section>

            <section className="max-w-3xl">
                <h2 className="part-title">{t("strategyTitle")}</h2>
                <p className="part-intro">{t("strategyDescription")}</p>
                <Link href="/qualities" className="btn btn-second mt-5">{t("strategyLink")}</Link>
            </section>

            <NextLinks
                title={t("exploreTitle")}
                links={[
                    {href: "/animals", label: t("exploreSpecies")},
                    {href: "/animal-powers", label: t("exploreLessons")}
                ]}
            />
        </article>
    );
}
