import {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import ExploreKnowledgeLinks from "@/app/[locale]/(composited)/_components/explore-knowledge-links";
import {blogPosts} from "@/data/blog";
import {publishedLessonCount} from "@/data/lesson-index";
import {getQualityHubIndex} from "@/data/species-behavior-lessons";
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

const symbolismPosts = blogPosts.filter((post) => post.slug.endsWith("-symbolism"));

/** What each guide's card looks like, said once on the list: there are over forty. */
const cardsLook = [
    "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3",
    "[&>article]:flex [&>article]:flex-col [&>article]:overflow-hidden [&>article]:rounded-lg [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/75 [&>article]:transition-colors [&>article:hover]:border-primary-400/50",
    "[&>article>a]:block [&>article>a]:border-b [&>article>a]:border-line-300 [&>article>a]:bg-surface-800/60",
    "[&_img]:aspect-[16/10] [&_img]:h-auto [&_img]:w-full [&_img]:object-cover [&_img]:transition-transform [&_img]:duration-500 [&>article:hover_img]:scale-[1.02]",
    "[&>article>div]:flex [&>article>div]:flex-1 [&>article>div]:flex-col [&>article>div]:gap-3 [&>article>div]:p-5",
    "[&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:leading-tight [&_h3]:text-white",
    "[&_h3+p]:text-base [&_h3+p]:leading-7 [&_h3+p]:text-ink-300",
    // The guide's subjects.
    "[&_ul]:flex [&_ul]:flex-wrap [&_ul]:gap-2 [&_ul]:text-xs [&_ul]:text-ink-200 [&_li]:rounded-md [&_li]:border [&_li]:border-line-300 [&_li]:bg-surface-800/65 [&_li]:px-3 [&_li]:py-1.5"
].join(" ");

const countsLook = "mt-8 grid gap-3 text-sm text-ink-300 sm:grid-cols-3 [&>div]:rounded-md [&>div]:border [&>div]:border-white/10 [&>div]:bg-canvas-950/35 [&>div]:p-3 [&_strong]:block [&_strong]:text-2xl [&_strong]:text-white";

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
    const featuredSymbolismPosts = symbolismPosts.slice(0, 3);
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
            url: post.canonicalUrl || getAbsoluteUrl(params.locale, `/blog/${post.slug}`),
            datePublished: post.publishedAt,
            dateModified: post.updatedAt
        }))
    };

    return (
        <article className="mx-auto flex w-full max-w-[88rem] flex-col gap-12 px-4 py-12 md:px-8 md:py-20">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([schema])}} />

            <header className="grid gap-8 overflow-hidden rounded-lg border border-line-300 bg-gradient-to-br from-primary-500/14 via-surface-900 to-canvas-900 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.72fr)]">
                <div className="p-6 md:p-10 lg:p-12">
                    <Link href="/" className="mb-6 inline-flex text-sm text-primary-200 transition-colors hover:text-primary-100" underline>
                        {t("eyebrow")}
                    </Link>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-200">{t("guidesEyebrow")}</p>
                    <h1 className="mt-4 max-w-4xl font-display text-4xl font-bold leading-[1.05] text-white md:text-6xl">{t("title")}</h1>
                    <p className="mt-5 max-w-3xl text-lg leading-8 text-ink-200 md:text-xl">{t("description")}</p>
                    <div className={countsLook}>
                        <div><strong>{symbolismPosts.length}</strong> Symbol guides</div>
                        <div><strong>{publishedLessonCount.toLocaleString("en-US")}</strong> Animal lessons</div>
                        <div><strong>{getQualityHubIndex().length}</strong> Animal qualities</div>
                    </div>
                </div>
                {featuredSymbolismPosts.length > 0 ? (
                    <div className="grid min-h-[24rem] gap-3 border-t border-line-300 bg-canvas-950/35 p-4 lg:border-l lg:border-t-0">
                        {featuredSymbolismPosts.map((post, index) => (
                            <Link key={post.slug} href={`/blog/${post.slug}`} className={`theme-dark group relative overflow-hidden rounded-md border border-white/10 bg-surface-800 ${index === 0 ? "min-h-[13rem]" : "min-h-[9rem]"}`}>
                                <Image
                                    src={post.featuredImage.src}
                                    alt={post.featuredImage.alt}
                                    fill
                                    sizes="(min-width: 1024px) 32rem, 100vw"
                                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                    priority={index === 0}
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                                <div className="absolute inset-x-0 bottom-0 p-4">
                                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-200">{post.tags[0] || t("guidesEyebrow")}</p>
                                    <h2 className="mt-1 line-clamp-2 text-lg font-bold leading-tight text-white md:text-xl">{post.title}</h2>
                                </div>
                            </Link>
                        ))}
                    </div>
                ) : null}
            </header>

            <section className="border-t border-line-300 pt-8">
                <div className="mb-6 max-w-5xl">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-200">{t("guidesEyebrow")}</p>
                    <h2 className="mt-2 font-display text-3xl font-bold text-white md:text-5xl">{t("guidesTitle")}</h2>
                    <p className="mt-3 text-lg leading-8 text-ink-200 md:text-xl">{t("guidesDescription")}</p>
                </div>

                <div className={cardsLook}>
                    {symbolismPosts.map((post) => (
                        <article key={post.slug}>
                            <Link href={`/blog/${post.slug}`}>
                                {/* A card's width, so the picture comes in two sizes (one, and one for sharp screens), not in eight. */}
                                <Image src={post.featuredImage.src} alt={post.featuredImage.alt} width={414} height={259} />
                            </Link>
                            <div>
                                <h3>{post.title}</h3>
                                <p>{post.description}</p>
                                <ul>{post.tags.slice(0, 3).map((tag) => <li key={tag}>{tag}</li>)}</ul>
                                <Link href={`/blog/${post.slug}`} underline className="mt-auto w-fit text-primary-200 hover:text-primary-100">
                                    {t("readGuide")}
                                </Link>
                            </div>
                        </article>
                    ))}
                </div>
            </section>

            <section className="grid gap-8 border-y border-line-300 py-10 lg:grid-cols-[0.7fr_1.3fr] lg:items-center">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-200">{t("strategyEyebrow")}</p>
                    <h2 className="mt-2 font-display text-3xl font-bold text-white md:text-5xl">{t("strategyTitle")}</h2>
                </div>
                <div>
                    <p className="text-lg leading-8 text-ink-200 md:text-xl">{t("strategyDescription")}</p>
                    <Link href="/qualities" underline className="mt-5 inline-flex text-primary-200 hover:text-primary-100">
                        {t("strategyLink")}
                    </Link>
                </div>
            </section>

            <ExploreKnowledgeLinks
                title={t("exploreTitle")}
                description={t("exploreDescription")}
                labels={{
                    species: t("exploreSpecies"),
                    lessons: t("exploreLessons"),
                    symbolism: t("exploreSymbolism")
                }}
            />
        </article>
    );
}
